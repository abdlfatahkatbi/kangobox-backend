import { ConfigService } from '@nestjs/config';
import { PasswordResetEmailService } from './password-reset-email.service';

describe('PasswordResetEmailService', () => {
  const configValues: Record<string, string> = {
    SMTP_HOST: 'smtp.example.com',
    SMTP_PORT: '465',
    SMTP_SECURE: 'true',
    SMTP_USER: 'mailer@example.com',
    SMTP_PASS: 'mail-password',
    SMTP_FROM: 'Kan Go Box <no-reply@example.com>',
  };
  const config = {
    get: jest.fn((key: string) => configValues[key]),
  };
  const sendMail = jest.fn();
  const createTransport = jest.fn(() => ({ sendMail }));
  let service: PasswordResetEmailService;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(configValues, {
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: 'mailer@example.com',
      SMTP_PASS: 'mail-password',
      SMTP_FROM: 'Kan Go Box <no-reply@example.com>',
    });
    sendMail.mockResolvedValue({});
    service = new PasswordResetEmailService(
      config as unknown as ConfigService,
      createTransport,
    );
  });

  it('sends a reset message over the configured SMTP transport', async () => {
    const link = 'https://app.example.com/reset-password?token=abc123';

    await service.sendPasswordResetEmail('customer@example.com', link);

    expect(createTransport).toHaveBeenCalledWith({
      host: 'smtp.example.com',
      port: 465,
      secure: true,
      auth: { user: 'mailer@example.com', pass: 'mail-password' },
    });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Kan Go Box <no-reply@example.com>',
        to: 'customer@example.com',
        subject: 'Reset your Kan Go Box password',
        text: expect.stringContaining(link),
        html: expect.stringContaining(link),
      }),
    );
  });

  it('rejects incomplete SMTP configuration before creating a transport', async () => {
    delete configValues.SMTP_HOST;

    await expect(
      service.sendPasswordResetEmail(
        'customer@example.com',
        'https://app.example.com/reset-password?token=abc123',
      ),
    ).rejects.toThrow('SMTP_HOST is required');
    expect(createTransport).not.toHaveBeenCalled();
  });

  it('rejects invalid SMTP port and mismatched credentials', async () => {
    configValues.SMTP_PORT = 'not-a-port';
    await expect(
      service.sendPasswordResetEmail(
        'customer@example.com',
        'https://app.example.com/reset-password?token=abc123',
      ),
    ).rejects.toThrow('SMTP_PORT must be an integer');

    configValues.SMTP_PORT = '587';
    delete configValues.SMTP_PASS;
    await expect(
      service.sendPasswordResetEmail(
        'customer@example.com',
        'https://app.example.com/reset-password?token=abc123',
      ),
    ).rejects.toThrow('SMTP_USER and SMTP_PASS must be configured together');
  });
});
