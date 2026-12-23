import { afterEach, describe, expect, it } from 'vitest';
import {
  decryptApiKey,
  encryptApiKey,
  formatMaskedKey,
  getKeyLast4,
} from '@/lib/aiKeyCrypto';
import {
  deleteUserAiSettings,
  isOwnerEmail,
  resolveUserAiConfig,
  saveUserAiSettings,
  validateOpenAiBaseUrl,
} from '@/lib/userAiConfig';

const ORIGINAL_SECRET = process.env.AI_KEY_ENCRYPTION_SECRET;
const ORIGINAL_OWNERS = process.env.TEACHER_OWNER_EMAILS;
const ORIGINAL_GEMINI = process.env.GEMINI_API_KEY;

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) delete process.env.AI_KEY_ENCRYPTION_SECRET;
  else process.env.AI_KEY_ENCRYPTION_SECRET = ORIGINAL_SECRET;
  if (ORIGINAL_OWNERS === undefined) delete process.env.TEACHER_OWNER_EMAILS;
  else process.env.TEACHER_OWNER_EMAILS = ORIGINAL_OWNERS;
  if (ORIGINAL_GEMINI === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = ORIGINAL_GEMINI;
});

describe('aiKeyCrypto', () => {
  it('encrypts and decrypts API keys round-trip with AES-256-GCM', () => {
    process.env.AI_KEY_ENCRYPTION_SECRET = 'test-secret-key-at-least-32-chars-long';
    const plain = 'AIzaSyDemoKeyValue1234567890';
    const encrypted = encryptApiKey(plain);
    expect(encrypted).not.toContain(plain);
    expect(encrypted.split(':')).toHaveLength(3);
    expect(decryptApiKey(encrypted)).toBe(plain);
    expect(formatMaskedKey(getKeyLast4(plain))).toBe('••••7890');
  });
});

describe('userAiConfig', () => {
  it('validates OpenAI-compatible base URLs against SSRF', () => {
    expect(validateOpenAiBaseUrl('https://api.openai.com/v1/')).toBe(
      'https://api.openai.com/v1'
    );
    expect(validateOpenAiBaseUrl('https://api.groq.com/openai/v1')).toBe(
      'https://api.groq.com/openai/v1'
    );
    expect(validateOpenAiBaseUrl('http://api.openai.com/v1')).toBeNull();
    expect(validateOpenAiBaseUrl('https://localhost:3000/v1')).toBeNull();
    expect(validateOpenAiBaseUrl('https://127.0.0.1/v1')).toBeNull();
    expect(validateOpenAiBaseUrl('https://169.254.169.254/latest')).toBeNull();
    expect(validateOpenAiBaseUrl('https://10.0.0.1/v1')).toBeNull();
  });

  it('allows owner fallback to server GEMINI_API_KEY but strictly blocks non-owners', async () => {
    process.env.TEACHER_OWNER_EMAILS = 'owner@example.com';
    process.env.GEMINI_API_KEY = 'server-gemini-test-key';

    expect(isOwnerEmail('OWNER@example.com')).toBe(true);
    expect(isOwnerEmail('other@example.com')).toBe(false);

    const ownerCfg = await resolveUserAiConfig('u-owner', 'owner@example.com');
    expect(ownerCfg.mode).toBe('gemini');
    if (ownerCfg.mode === 'gemini') {
      expect(ownerCfg.source).toBe('owner_env');
      expect(ownerCfg.apiKey).toBe('server-gemini-test-key');
    }

    const otherCfg = await resolveUserAiConfig('u-other', 'other@example.com');
    expect(otherCfg.mode).toBe('none');
  });

  it('uses a non-owner user key when saved (gemini or openai_compatible) and clears on delete', async () => {
    process.env.TEACHER_OWNER_EMAILS = 'owner@example.com';
    process.env.GEMINI_API_KEY = 'server-gemini-test-key';

    const saved = await saveUserAiSettings({
      userId: 'u-byok',
      userEmail: 'student@example.com',
      provider: 'openai_compatible',
      apiKey: 'sk-student-key-9999',
      baseUrl: 'https://api.groq.com/openai/v1',
      model: 'llama-3.3-70b-versatile',
    });
    expect(saved.ok).toBe(true);

    const resolved = await resolveUserAiConfig('u-byok', 'student@example.com');
    expect(resolved.mode).toBe('openai_compatible');
    if (resolved.mode === 'openai_compatible') {
      expect(resolved.source).toBe('user');
      expect(resolved.baseUrl).toBe('https://api.groq.com/openai/v1');
      expect(resolved.model).toBe('llama-3.3-70b-versatile');
    }

    await deleteUserAiSettings('u-byok', 'student@example.com');
    const afterDelete = await resolveUserAiConfig('u-byok', 'student@example.com');
    expect(afterDelete.mode).toBe('none');
  });
});
