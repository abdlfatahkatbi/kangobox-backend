import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AppIoAdapter } from './common/adapters/app-io.adapter';
import { getAllowedOrigins } from './common/allowed-origins';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { createSwaggerDocument } from './swagger/swagger-document';

/**
 * Application bootstrap: enables security headers, CORS, strict DTO validation,
 * unified response/error formatting, and Swagger API docs.
 */
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Set secure HTTP headers (XSS, clickjacking, MIME sniffing protection)
  app.use(helmet());

  app.setGlobalPrefix('api/v1');

  // Behind ngrok or any reverse proxy the real client address arrives in
  // X-Forwarded-For. Without this Express keeps the proxy address, so every
  // caller would be counted as one IP and share a single rate-limit bucket.
  app.set('trust proxy', 1);

  // Comma-separated list so the API stays reachable from the dev server and
  // from a tunnelled origin at the same time.
  app.enableCors({
    origin: getAllowedOrigins(),
    credentials: true,
  });

  // Live order tracking (Socket.IO) shares the HTTP port and the CORS allow list.
  app.useWebSocketAdapter(new AppIoAdapter(app));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new AllExceptionsFilter());

  const document = createSwaggerDocument(app);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT || 3000;
  await app.listen(port);
  console.log(`Server running on http://localhost:${port}/api/v1`);
  console.log(`Swagger docs on http://localhost:${port}/api/docs`);
}
bootstrap().catch((error: unknown) => {
  console.error('Application failed to start:', error);
  process.exitCode = 1;
});
