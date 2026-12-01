import { logger } from '../config/logger';

export interface EmailMessage {
  to: string;
  subject: string;
  body: string;
}

const sandboxOutbox: Array<EmailMessage & { sentAt: string }> = [];

export async function sendEmail(message: EmailMessage): Promise<{ delivered: boolean; mode: string }> {
  const record = { ...message, sentAt: new Date().toISOString() };
  sandboxOutbox.push(record);
  logger.info({ to: message.to, subject: message.subject }, 'Sandbox email dispatched');
  return { delivered: true, mode: 'sandbox' };
}

export function getSandboxOutbox() {
  return [...sandboxOutbox];
}
