import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;

function getEncryptionKeyBuffer(): Buffer {
  const secret =
    process.env.AI_KEY_ENCRYPTION_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    '';

  if (!secret || secret.length < 16) {
    throw new Error(
      'AI_KEY_ENCRYPTION_SECRET no está configurado en el servidor.'
    );
  }

  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

export function encryptApiKey(plainKey: string): string {
  const trimmed = plainKey.trim();
  if (!trimmed) {
    throw new Error('La API key no puede estar vacía.');
  }
  const key = getEncryptionKeyBuffer();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(trimmed, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptApiKey(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Formato de API key cifrada inválido.');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(dataB64, 'base64');
  const key = getEncryptionKeyBuffer();
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function getKeyLast4(plainKey: string): string {
  const trimmed = plainKey.trim();
  if (trimmed.length <= 4) return '••••';
  return trimmed.slice(-4);
}

export function formatMaskedKey(last4: string | null | undefined): string | null {
  if (!last4) return null;
  return `••••${last4}`;
}
