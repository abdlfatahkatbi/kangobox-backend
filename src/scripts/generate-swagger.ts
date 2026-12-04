import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { createSwaggerDocument } from '../swagger/swagger-document';

function ensureSwaggerGenerationEnvironment() {
  process.env.SKIP_DB_CONNECT = process.env.SKIP_DB_CONNECT || 'true';
  process.env.CLOUDINARY_CLOUD_NAME =
    process.env.CLOUDINARY_CLOUD_NAME || 'swagger-placeholder-cloud';
  process.env.CLOUDINARY_API_KEY =
    process.env.CLOUDINARY_API_KEY || 'swagger-placeholder-key';
  process.env.CLOUDINARY_API_SECRET =
    process.env.CLOUDINARY_API_SECRET || 'swagger-placeholder-secret';
}

async function generateSwagger() {
  ensureSwaggerGenerationEnvironment();

  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');

  const document = createSwaggerDocument(app);
  const outputPath = resolve(process.cwd(), 'swagger.json');
  await writeFile(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');

  await app.close();
  console.log(`Generated ${outputPath}`);
}

generateSwagger().catch((error: unknown) => {
  console.error('Failed to generate swagger.json:', error);
  process.exitCode = 1;
});
