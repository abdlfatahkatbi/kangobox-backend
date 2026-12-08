import { ConfigService } from '@nestjs/config';

// this function
export function getRequiredSecret(
  configService: ConfigService,
  key: 'JWT_SECRET' | 'JWT_REFRESH_SECRET',
): string {
  const value = configService.get<string>(key);
  if (!value?.trim()) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}
