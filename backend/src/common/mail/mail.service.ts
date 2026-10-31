import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: nodemailer.Transporter;
  private readonly from: string;
  private readonly appUrl: string;

  constructor(config: ConfigService) {
    this.transporter = nodemailer.createTransport({
      host: config.get('SMTP_HOST', 'mailpit'),
      port: Number(config.get('SMTP_PORT', 1025)),
      secure: config.get('SMTP_SECURE') === 'true',
      auth: config.get('SMTP_USER')
        ? { user: config.get('SMTP_USER'), pass: config.get('SMTP_PASSWORD') }
        : undefined,
    });
    this.from = config.get('MAIL_FROM', 'SocialCommerce <no-reply@socialcommerce.local>');
    // First entry of the comma-separated FRONTEND_URL list, used to build links in emails
    this.appUrl = (config.get<string>('APP_URL') || config.get<string>('FRONTEND_URL', 'http://localhost').split(',')[0]).trim().replace(/\/$/, '');
  }

  link(path: string, token: string): string {
    return `${this.appUrl}${path}?token=${encodeURIComponent(token)}`;
  }

  // Mail failures must never break the request that triggered them
  async send(
    to: string, subject: string, html: string, text: string,
    attachments?: Array<{ filename: string; content: string; contentType: string }>,
  ): Promise<void> {
    try {
      await this.transporter.sendMail({ from: this.from, to, subject, html, text, attachments });
    } catch (err) {
      this.logger.warn(`Could not send "${subject}" email: ${(err as Error).message}`);
    }
  }

  sendPasswordReset(to: string, name: string, token: string) {
    const url = this.link('/reset-password', token);
    return this.send(
      to,
      'Reset your password',
      `<p>Hi ${escapeHtml(name)},</p><p>Use the link below to choose a new password. It expires in 1 hour.</p><p><a href="${url}">Reset password</a></p><p>If you did not ask for this, you can ignore this email.</p>`,
      `Hi ${name},\n\nReset your password (valid for 1 hour): ${url}\n\nIf you did not ask for this, ignore this email.`,
    );
  }

  sendEmailVerification(to: string, name: string, token: string) {
    const url = this.link('/verify-email', token);
    return this.send(
      to,
      'Verify your email address',
      `<p>Welcome ${escapeHtml(name)}!</p><p>Please confirm your email address. The link expires in 24 hours.</p><p><a href="${url}">Verify email</a></p>`,
      `Welcome ${name}!\n\nConfirm your email (valid for 24 hours): ${url}`,
    );
  }
}
