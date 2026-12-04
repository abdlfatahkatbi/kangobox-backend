import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';

/**
 * Application bootstrap: enables security headers, CORS, strict DTO validation,
 * unified response/error formatting, and Swagger API docs.
 */
async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Set secure HTTP headers (XSS, clickjacking, MIME sniffing protection)
  app.use(helmet());

  app.setGlobalPrefix('api/v1');

  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new AllExceptionsFilter());

  const config = new DocumentBuilder()
    .setTitle('Kan Go Box API')
    .setDescription(
      'Kan Go Box API. Start by browsing the services and estimating a booking. For protected endpoints, call POST /api/v1/auth/login and paste the accessToken into the Authorize dialog without adding the word Bearer. Booking requires a CUSTOMER account; admin and mover operations require the corresponding role. Use actual IDs returned by list endpoints instead of the illustrative UUIDs in examples. Example data is for local testing only.',
    )
    .setVersion('1.2')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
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
