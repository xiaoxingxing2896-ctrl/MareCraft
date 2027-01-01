import { runtimeEnv } from './env';

export interface LatestPost {
  id: string;
  title: string;
  body: string;
  created_at: string;
  username: string;
  is_demo: number;
}

export async function getLatestPosts(limit = 3): Promise<LatestPost[]> {
  const result = await runtimeEnv.DB.prepare(
    `SELECT p.id, p.title, p.body, p.created_at, p.is_demo, u.username
     FROM posts p
     JOIN users u ON u.id = p.author_id
     ORDER BY p.created_at DESC
     LIMIT ?`,
  )
    .bind(limit)
    .all<LatestPost>();
  return result.results ?? [];
}

