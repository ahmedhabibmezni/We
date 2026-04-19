import crypto from 'crypto';

export function generateOTP(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export function sha256(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function formatTND(amount: number): string {
  return `${amount.toFixed(3)} TND`;
}
