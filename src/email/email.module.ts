import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  createSmtpTransport,
  PasswordResetEmailService,
  SMTP_TRANSPORT_FACTORY,
} from './password-reset-email.service';

@Module({
  imports: [ConfigModule],
  providers: [
    PasswordResetEmailService,
    {
      provide: SMTP_TRANSPORT_FACTORY,
      useValue: createSmtpTransport,
    },
  ],
  exports: [PasswordResetEmailService],
})
export class EmailModule {}
