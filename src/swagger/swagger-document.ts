import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function createSwaggerConfig() {
  return new DocumentBuilder()
    .setTitle('Kan Go Box API')
    .setDescription(
      'Kan Go Box API. Start by browsing the services and estimating a booking. For protected endpoints, call POST /api/v1/auth/login and paste the accessToken into the Authorize dialog without adding the word Bearer. Booking requires a CUSTOMER account; admin and mover operations require the corresponding role. Use actual IDs returned by list endpoints instead of the illustrative UUIDs in examples. Example data is for local testing only.',
    )
    .setVersion('1.2')
    .addBearerAuth()
    .build();
}

export function createSwaggerDocument(app: INestApplication) {
  return SwaggerModule.createDocument(app, createSwaggerConfig());
}
