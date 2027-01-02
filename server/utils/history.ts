import { z } from 'zod'
import type { AuthUser } from '#shared/auth'
import { HISTORY_MAX_FILES, HISTORY_PAGE_SIZE, type HistoryPage, type HistoryPost } from '#shared/history'

const postSchema = z.object({
  title: z.string().trim().min(1).max(80),
  body: z.string().max(5000).default(''),
  images: z.array(z.uuid()).max(HISTORY_MAX_FILES).default([]),
  revision: z.number().int().nonnegative().optional()
})

export function historyId(value: unknown) {
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id < 1) fail('记录编号无效')
  return id
}

function readHistory(id: number, scope: 'page' | 'single') {
  const db = getDb()
  const posts = db
    .prepare(
      `
    SELECT p.id, p.title, p.body, p.author_id AS authorId, u.username AS author, u.avatar,
      p.created_at AS createdAt, p.updated_at AS updatedAt, p.revision
    FROM history_posts p JOIN users u ON u.id=p.author_id
    WHERE p.id ${scope === 'single' ? '=' : '<'} ? ORDER BY p.id DESC LIMIT ?
  `
    )
    .all(id, scope === 'single' ? 1 : HISTORY_PAGE_SIZE + 1) as unknown as HistoryPost[]
  const photos = db.prepare('SELECT id, name, width, height FROM history_images WHERE post_id=? ORDER BY position')
  for (const post of posts) post.images = photos.all(post.id) as unknown as HistoryPost['images']
  return posts
}

export function listHistory(before = Number.MAX_SAFE_INTEGER): HistoryPage {
  const db = getDb()
  const items = readHistory(before, 'page')
  const more = items.length > HISTORY_PAGE_SIZE
  if (more) items.pop()
  const total = Number(db.prepare('SELECT COUNT(*) AS total FROM history_posts').get()!.total)
  return { total, items, more }
}

export function checkHistoryOwner(id: number, actor: AuthUser, revision: unknown) {
  const post = getDb().prepare('SELECT author_id, revision FROM history_posts WHERE id=?').get(id)
  if (!post) fail('记录不存在或已删除', 404)
  if (post.author_id !== actor.id && actor.role !== 'admin') fail('只能管理自己发布的记录', 403)
  if (post.revision !== revision) fail('这篇记录有新版本，请刷新后再试', 409)
}

export function saveHistory(actor: AuthUser, input: unknown, id?: number) {
  const parsed = postSchema.safeParse(input)
  if (!parsed.success) fail('标题需为 1–80 个字符，正文最多 5000 个字符，图片最多 12 张')
  const { title, body, images, revision } = parsed.data
  if (new Set(images).size !== images.length) fail('图片重复')
  const db = getDb()
  const now = new Date().toISOString()
  return transaction(db, () => {
    let postId = id
    if (postId) {
      checkHistoryOwner(postId, actor, revision)
      db.prepare('UPDATE history_posts SET title=?, body=?, updated_at=?, revision=revision+1 WHERE id=?').run(
        title,
        body,
        now,
        postId
      )
    } else {
      const result = db
        .prepare('INSERT INTO history_posts(author_id,title,body,created_at) VALUES(?,?,?,?)')
        .run(actor.id, title, body, now)
      postId = Number(result.lastInsertRowid)
    }
    // Keep already published photos or attach a fresh upload owned by this editor.
    const attach = db.prepare(`UPDATE history_images SET post_id=?, position=?
      WHERE id=? AND (post_id=? OR (post_id IS NULL AND owner_id=?))`)
    for (const [position, photo] of images.entries()) {
      if (!attach.run(postId, position, photo, postId, actor.id).changes) fail('图片不可用，请移除后重新上传')
    }
    const existing = db.prepare('SELECT id FROM history_images WHERE post_id=?').all(postId)
    for (const photo of existing) {
      if (!images.includes(String(photo.id))) db.prepare('DELETE FROM history_images WHERE id=?').run(String(photo.id))
    }
    return readHistory(postId, 'single')[0]!
  })
}
