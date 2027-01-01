import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/lib/auth/password';
import {
  normalizeEmail,
  validateEmail,
  validatePassword,
  validateUsername,
} from '../../src/lib/auth/validation';

describe('password hashing', () => {
  it('hashes and verifies a password without storing the plaintext', async () => {
    const password = 'McMapTest123';
    const encoded = await hashPassword(password);
    expect(encoded).not.toContain(password);
    expect(encoded.startsWith('pbkdf2_sha512$210000$')).toBe(true);
    await expect(verifyPassword(password, encoded)).resolves.toBe(true);
    await expect(verifyPassword('WrongPass9', encoded)).resolves.toBe(false);
  });

  it('uses a random salt per hash', async () => {
    const first = await hashPassword('McMapTest123');
    const second = await hashPassword('McMapTest123');
    expect(first).not.toBe(second);
  });

  it('rejects malformed hashes', async () => {
    await expect(verifyPassword('McMapTest123', 'plain-text')).resolves.toBe(false);
    await expect(verifyPassword('McMapTest123', 'pbkdf2_sha512$1$bad$bad')).resolves.toBe(false);
  });
});

describe('input validation', () => {
  it('normalizes mail and checks the basic shape', () => {
    expect(normalizeEmail('  Owner@Test.Local ')).toBe('owner@test.local');
    expect(validateEmail('owner@test.local')).toBe(true);
    expect(validateEmail('not-an-email')).toBe(false);
  });

  it('accepts the documented usernames', () => {
    expect(validateUsername('test_owner')).toBe(true);
    expect(validateUsername('中文名')).toBe(true);
    expect(validateUsername('ab')).toBe(false);
  });

  it('requires mixed case and digits in passwords', () => {
    expect(validatePassword('McMapTest123')).toBe(true);
    expect(validatePassword('onlylowercase1')).toBe(false);
    expect(validatePassword('ALLUPPERCASE1')).toBe(false);
    expect(validatePassword('NoDigitsHere')).toBe(false);
  });
});

