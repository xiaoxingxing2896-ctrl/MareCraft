import type { AuthUser } from './auth/types';
import { runtimeEnv } from './env';

export interface LatestPost {
  id: string;
  title: string;
  body: string;
  created_at: string;
  username: string;
  is_demo: number;
}

export interface PostRow {
  id: string;
  title: string;
  body: string;
  author_id: string;
  author_username: string;
  version: number;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface PostListRow extends PostRow {
  photo_count: number;
  cover_photo_id: string | null;
  cover_photo_hash: string | null;
  cover_width: number | null;
  cover_height: number | null;
}

export interface PostPhotoRow {
  id: string;
  post_id: string;
  object_key: string;
  content_type: string;
  width: number;
  height: number;
  byte_size: number;
  photo_hash: string;
  sort_order: number;
  created_at: string;
}

export interface PostPhotoView {
  id: string;
  postId: string;
  url: string;
  contentType: string;
  width: number;
  height: number;
  byteSize: number;
  sortOrder: number;
  createdAt: string;
}

export interface PostView {
  id: string;
  title: string;
  body: string;
  authorId: string;
  authorUsername: string;
  version: number;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PostListView extends PostView {
  photoCount: number;
  coverPhotoUrl: string | null;
  coverWidth: number | null;
  coverHeight: number | null;
}

export function postPhotoUrl(photo: Pick<PostPhotoRow, 'id' | 'photo_hash'>): string {
  return `/media/posts/${encodeURIComponent(photo.id)}?v=${encodeURIComponent(photo.photo_hash.slice(0, 16))}`;
}

export function serializePhoto(photo: PostPhotoRow): PostPhotoView {
  return {
    id: photo.id,
    postId: photo.post_id,
    url: postPhotoUrl(photo),
    contentType: photo.content_type,
    width: photo.width,
    height: photo.height,
    byteSize: photo.byte_size,
    sortOrder: photo.sort_order,
    createdAt: photo.created_at,
  };
}

export function serializePost(row: PostRow): PostView {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    authorId: row.author_id,
    authorUsername: row.author_username,
    version: row.version,
    isDemo: row.is_demo === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function serializePostList(row: PostListRow): PostListView {
  return {
    ...serializePost(row),
    photoCount: row.photo_count,
    coverPhotoUrl:
      row.cover_photo_id && row.cover_photo_hash
        ? postPhotoUrl({ id: row.cover_photo_id, photo_hash: row.cover_photo_hash })
        : null,
    coverWidth: row.cover_width,
    coverHeight: row.cover_height,
  };
}

export function canManagePost(
  post: Pick<PostRow, 'author_id'>,
  user: AuthUser | null,
): boolean {
  if (!user) return false;
  return user.id === post.author_id || user.role === 'admin' || user.role === 'owner';
}

export async function getLatestPosts(limit = 3): Promise<LatestPost[]> {
  const result = await runtimeEnv.DB.prepare(
    `SELECT p.id, p.title, p.body, p.created_at, p.is_demo, u.username
     FROM posts p
     JOIN users u ON u.id = p.author_id
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT ?`,
  )
    .bind(limit)
    .all<LatestPost>();
  return result.results ?? [];
}

const LIST_SELECT = `SELECT p.id, p.title, p.body, p.author_id, u.username AS author_username,
                            p.version, p.is_demo, p.created_at, p.updated_at,
                            (SELECT COUNT(*) FROM post_photos ph WHERE ph.post_id = p.id) AS photo_count,
                            (SELECT ph.id FROM post_photos ph WHERE ph.post_id = p.id
                             ORDER BY ph.sort_order ASC, ph.created_at ASC LIMIT 1) AS cover_photo_id,
                            (SELECT ph.photo_hash FROM post_photos ph WHERE ph.post_id = p.id
                             ORDER BY ph.sort_order ASC, ph.created_at ASC LIMIT 1) AS cover_photo_hash,
                            (SELECT ph.width FROM post_photos ph WHERE ph.post_id = p.id
                             ORDER BY ph.sort_order ASC, ph.created_at ASC LIMIT 1) AS cover_width,
                            (SELECT ph.height FROM post_photos ph WHERE ph.post_id = p.id
                             ORDER BY ph.sort_order ASC, ph.created_at ASC LIMIT 1) AS cover_height
                     FROM posts p
                     JOIN users u ON u.id = p.author_id`;

export async function countPosts(): Promise<number> {
  const row = await runtimeEnv.DB.prepare('SELECT COUNT(*) AS total FROM posts').first<{ total: number }>();
  return row?.total ?? 0;
}

export async function listPosts(
  page: number,
  pageSize: number,
): Promise<{ posts: PostListRow[]; total: number; page: number; totalPages: number }> {
  const total = await countPosts();
  const totalPages = total === 0 ? 1 : Math.ceil(total / pageSize);
  const result = await runtimeEnv.DB.prepare(
    `${LIST_SELECT}
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT ? OFFSET ?`,
  )
    .bind(pageSize, (page - 1) * pageSize)
    .all<PostListRow>();
  return { posts: result.results ?? [], total, page, totalPages };
}

export async function findPost(id: string): Promise<PostListRow | null> {
  return runtimeEnv.DB.prepare(`${LIST_SELECT} WHERE p.id = ?`).bind(id).first<PostListRow>();
}

export async function listPostPhotos(postId: string): Promise<PostPhotoRow[]> {
  const result = await runtimeEnv.DB.prepare(
    `SELECT id, post_id, object_key, content_type, width, height, byte_size, photo_hash, sort_order, created_at
     FROM post_photos
     WHERE post_id = ?
     ORDER BY sort_order ASC, created_at ASC`,
  )
    .bind(postId)
    .all<PostPhotoRow>();
  return result.results ?? [];
}

export async function countPostPhotos(postId: string): Promise<number> {
  const row = await runtimeEnv.DB.prepare(
    'SELECT COUNT(*) AS total FROM post_photos WHERE post_id = ?',
  )
    .bind(postId)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

export async function nextPhotoSortOrder(postId: string): Promise<number> {
  const row = await runtimeEnv.DB.prepare(
    'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM post_photos WHERE post_id = ?',
  )
    .bind(postId)
    .first<{ next_order: number }>();
  return row?.next_order ?? 0;
}

export async function findPhoto(id: string): Promise<PostPhotoRow | null> {
  return runtimeEnv.DB.prepare(
    `SELECT id, post_id, object_key, content_type, width, height, byte_size, photo_hash, sort_order, created_at
     FROM post_photos WHERE id = ?`,
  )
    .bind(id)
    .first<PostPhotoRow>();
}

export async function getPostDetail(
  id: string,
): Promise<{ post: PostRow; photos: PostPhotoRow[] } | null> {
  const row = await findPost(id);
  if (!row) return null;
  return { post: row, photos: await listPostPhotos(id) };
}

