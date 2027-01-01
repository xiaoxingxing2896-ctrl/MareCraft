import type { AuthSession, AuthUser } from './lib/auth/types';

declare global {
  namespace App {
    interface Locals {
      user: AuthUser | null;
      session: AuthSession | null;
    }
  }
}

export {};

