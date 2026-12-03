const { spawn, spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');

function getDatabaseUrl() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  const envFile = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envFile)) {
    throw new Error('Set DATABASE_URL or provide it in the local .env file.');
  }

  const assignment = fs
    .readFileSync(envFile, 'utf8')
    .split(/\r?\n/)
    .find((line) => /^\s*DATABASE_URL\s*=/.test(line));

  if (!assignment) {
    throw new Error('DATABASE_URL is missing from the local .env file.');
  }

  return assignment
    .slice(assignment.indexOf('=') + 1)
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2');
}

function runNodeScript(script, args, env) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: process.cwd(),
    env,
    stdio: 'inherit',
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`${path.basename(script)} failed with exit code ${result.status}.`);
  }
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForServer(server, url) {
  const deadline = Date.now() + 60_000;

  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error('The isolated E2E API server exited before becoming ready.');
    }

    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      await response.body?.cancel();
      if (response.ok) {
        return;
      }
      await wait(250);
    } catch {
      await wait(500);
    }
  }

  throw new Error('The isolated E2E API server did not become ready in time.');
}

async function main() {
  const sourceUrl = new URL(getDatabaseUrl());
  if (sourceUrl.protocol !== 'postgresql:' && sourceUrl.protocol !== 'postgres:') {
    throw new Error('The full-flow E2E runner requires a PostgreSQL DATABASE_URL.');
  }

  const databaseName = `kangobox_e2e_${process.pid}_${randomBytes(4).toString('hex')}`;
  if (!/^kangobox_e2e_\d+_[a-f0-9]+$/.test(databaseName)) {
    throw new Error('Refusing to use an unexpected temporary database name.');
  }

  const adminUrl = new URL(sourceUrl);
  adminUrl.pathname = '/postgres';
  const testUrl = new URL(sourceUrl);
  testUrl.pathname = `/${databaseName}`;

  const admin = new PrismaClient({
    datasources: { db: { url: adminUrl.toString() } },
  });
  let databaseCreated = false;
  let server;
  let exitCode = 0;

  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${databaseName}"`);
    databaseCreated = true;
    console.log('Created an isolated temporary PostgreSQL database for E2E.');

    const env = {
      ...process.env,
      DATABASE_URL: testUrl.toString(),
      CLOUDINARY_CLOUD_NAME: 'e2e-test-cloud',
      CLOUDINARY_API_KEY: 'e2e-test-api-key',
      CLOUDINARY_API_SECRET: 'e2e-test-api-secret',
      JWT_SECRET: 'isolated-full-flow-e2e-secret',
    };
    const prismaCli = path.join(
      process.cwd(),
      'node_modules',
      'prisma',
      'build',
      'index.js',
    );
    const nestCli = path.join(
      process.cwd(),
      'node_modules',
      '@nestjs',
      'cli',
      'bin',
      'nest.js',
    );
    const jestCli = path.join(
      process.cwd(),
      'node_modules',
      'jest',
      'bin',
      'jest.js',
    );

    runNodeScript(prismaCli, ['migrate', 'deploy'], env);
    runNodeScript(prismaCli, ['db', 'seed'], env);

    const seedDatabase = new PrismaClient({
      datasources: { db: { url: testUrl.toString() } },
    });
    try {
      await seedDatabase.pricingConfig.upsert({
        where: { id: 'default' },
        create: { id: 'default', boxRentalPrice: '50.00' },
        update: { boxRentalPrice: '50.00' },
      });
    } finally {
      await seedDatabase.$disconnect();
    }

    runNodeScript(nestCli, ['build'], env);

    const port = 30000 + randomBytes(2).readUInt16BE(0) % 20000;
    const baseUrl = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, [path.join('dist', 'main.js')], {
      cwd: process.cwd(),
      env: { ...env, PORT: String(port) },
      stdio: 'inherit',
    });
    await waitForServer(server, `${baseUrl}/api/docs-json`);

    runNodeScript(
      jestCli,
      [
        '--config',
        './test/jest-e2e.json',
        '--runInBand',
        '--no-cache',
        '--runTestsByPath',
        './test/full-order-flow.e2e-spec.ts',
      ],
      { ...env, E2E_BASE_URL: baseUrl },
    );
  } catch (error) {
    exitCode = 1;
    console.error(error.message);
  } finally {
    if (server && server.exitCode === null) {
      const serverExit = new Promise((resolve) => server.once('exit', resolve));
      server.kill();
      const stopped = await Promise.race([
        serverExit.then(() => true),
        wait(5000).then(() => false),
      ]);
      if (!stopped) {
        server.kill('SIGKILL');
        await Promise.race([serverExit, wait(5000)]);
      }
    }

    if (databaseCreated) {
      try {
        await admin.$executeRawUnsafe(
          `DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`,
        );
        console.log('Removed the isolated temporary E2E database.');
      } catch {
        exitCode = 1;
        console.error(
          `Could not remove the isolated test database "${databaseName}".`,
        );
      }
    }

    await admin.$disconnect();
  }

  process.exitCode = exitCode;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
