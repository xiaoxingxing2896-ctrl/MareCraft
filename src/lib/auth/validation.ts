const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_PATTERN = /^[\p{L}\p{N}_.-]{3,24}$/u;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizeUsername(value: string): string {
  return value.trim();
}

export function validateEmail(value: string): boolean {
  return value.length >= 5 && value.length <= 254 && EMAIL_PATTERN.test(value);
}

export function validateUsername(value: string): boolean {
  return USERNAME_PATTERN.test(value);
}

export function validatePassword(value: string): boolean {
  return (
    value.length >= 8 &&
    value.length <= 128 &&
    /[a-z]/.test(value) &&
    /[A-Z]/.test(value) &&
    /\d/.test(value)
  );
}

export function isRole(value: unknown): value is 'user' | 'admin' | 'owner' {
  return value === 'user' || value === 'admin' || value === 'owner';
}

