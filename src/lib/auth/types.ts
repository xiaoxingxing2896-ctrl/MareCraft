export type Role = 'user' | 'admin' | 'owner';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  role: Role;
  emailVerified: boolean;
}

export interface AuthSession {
  tokenHash: string;
  csrfToken: string;
  expiresAt: string;
}

export interface SessionResult {
  user: AuthUser;
  session: AuthSession;
}

