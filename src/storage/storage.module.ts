import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { CLOUDINARY_CLIENT } from './storage.constants';
import { StorageService } from './storage.service';

export function validateCloudinaryConfiguration(
  cloudName?: string,
  apiKey?: string,
  apiSecret?: string,
) {
  const credentials = {
    cloudName: cloudName?.trim(),
    apiKey: apiKey?.trim(),
    apiSecret: apiSecret?.trim(),
  };

  if (!credentials.cloudName || !credentials.apiKey || !credentials.apiSecret) {
    throw new Error(
      'Cloudinary configuration is incomplete. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.',
    );
  }

  return credentials;
}

@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: CLOUDINARY_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const credentials = validateCloudinaryConfiguration(
          config.get<string>('CLOUDINARY_CLOUD_NAME'),
          config.get<string>('CLOUDINARY_API_KEY'),
          config.get<string>('CLOUDINARY_API_SECRET'),
        );

        cloudinary.config({
          cloud_name: credentials.cloudName,
          api_key: credentials.apiKey,
          api_secret: credentials.apiSecret,
          secure: true,
        });

        return cloudinary;
      },
    },
    StorageService,
  ],
  exports: [StorageService],
})
export class StorageModule {}
