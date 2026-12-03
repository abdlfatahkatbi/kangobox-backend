import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';

export const SMTP_TRANSPORT_FACTORY = Symbol('SMTP_TRANSPORT_FACTORY');

interface SmtpOptions {
  host: string;
  port: number;
  secure: boolean;
  auth?: { user: string; pass: string };
}

interface PasswordResetMessage {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}

interface MailTransport {
  sendMail(message: PasswordResetMessage): Promise<unknown>;
}

type SmtpTransportFactory = (options: SmtpOptions) => MailTransport;

@Injectable()
export class PasswordResetEmailService {
  constructor(
    private readonly configService: ConfigService,
    @Inject(SMTP_TRANSPORT_FACTORY)
    private readonly createTransport: SmtpTransportFactory,
  ) {}

  async sendPasswordResetEmail(email: string, resetLink: string): Promise<void> {
    const options = this.getSmtpOptions();
    const from = this.configService.get<string>('SMTP_FROM')?.trim();
    if (!from) {
      throw new Error('SMTP_FROM is required to send password reset emails.');
    }

    const transporter = this.createTransport(options);
    const safeLink = this.escapeHtml(resetLink);

    await transporter.sendMail({
      from,
      to: email,
      subject: 'Reset your Kan Go Box password',
      text: `Use this link to reset your password. It expires in 15 minutes:\n\n${resetLink}`,
      html: `<p>Use the link below to reset your Kan Go Box password. It expires in 15 minutes.</p><p><a href="${safeLink}">Reset password</a></p>`,
    });
  }

  private getSmtpOptions(): SmtpOptions {
    const host = this.configService.get<string>('SMTP_HOST')?.trim();
    if (!host) {
      throw new Error('SMTP_HOST is required to send password reset emails.');
    }

    const portValue = this.configService.get<string>('SMTP_PORT')?.trim() || '587';
    const port = Number(portValue);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('SMTP_PORT must be an integer between 1 and 65535.');
    }

    const secureValue = this.configService
      .get<string>('SMTP_SECURE')
      ?.trim()
      .toLowerCase();
    if (secureValue && secureValue !== 'true' && secureValue !== 'false') {
      throw new Error('SMTP_SECURE must be either true or false.');
    }

    const user = this.configService.get<string>('SMTP_USER')?.trim();
    const pass = this.configService.get<string>('SMTP_PASS');
    if (Boolean(user) !== Boolean(pass)) {
      throw new Error('SMTP_USER and SMTP_PASS must be configured together.');
    }

    return {
      host,
      port,
      secure: secureValue === 'true',
      ...(user && pass ? { auth: { user, pass } } : {}),
    };
  }

  private escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, (character) => {
      const entities: Record<string, string> = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      };
      return entities[character];
    });
  }
}

export const createSmtpTransport: SmtpTransportFactory = (options) =>
  nodemailer.createTransport(options);
