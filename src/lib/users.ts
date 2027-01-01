import type { Role } from './auth/types';
import { runtimeEnv } from './env';

export interface AdminUserRow {
  id: string;
  email: string;
  username: string;
  role: Role;
  email_verified: number;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export function serializeAdminUser(row: AdminUserRow) {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    role: row.role,
    emailVerified: row.email_verified === 1,
    isDemo: row.is_demo === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const USER_COLUMNS =
  'id, email, username, role, email_verified, is_demo, created_at, updated_at';

export async function listUsersForAdmin(): Promise<AdminUserRow[]> {
  const result = await runtimeEnv.DB.prepare(
    `SELECT ${USER_COLUMNS}
     FROM users
     ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
              created_at ASC, id ASC`,
  ).all<AdminUserRow>();
  return result.results ?? [];
}

export async function findAdminUser(id: string): Promise<AdminUserRow | null> {
  return runtimeEnv.DB.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`)
    .bind(id)
    .first<AdminUserRow>();
}

export async function countOwners(): Promise<number> {
  const row = await runtimeEnv.DB.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'owner'").first<{
    count: number;
  }>();
  return row?.count ?? 0;
}
