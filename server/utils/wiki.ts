import { parseWiki, type WikiContent, type WikiPublication } from '#shared/wiki'
import { wikiImageSources } from '#shared/wiki-markdown'
import { defaultWiki } from '../data/wiki'

const original = parseWiki(defaultWiki)
export const wikiImagePath = '/api/wiki/images/'

export function getWiki(): WikiPublication {
  const row = getDb().prepare('SELECT body, revision, updated_at FROM wiki WHERE id=1').get()
  if (!row) return { wiki: original, revision: 0, updatedAt: null }
  return { wiki: JSON.parse(String(row.body)), revision: Number(row.revision), updatedAt: String(row.updated_at) }
}

function referencedImages(wiki: WikiContent, origin: string) {
  const images = new Map<string, string>()
  for (const group of wiki.groups) {
    for (const page of group.pages) {
      for (const src of wikiImageSources(page.markdown)) {
        const url = URL.parse(src, origin + page.path)
        if (url?.origin === origin && url.pathname.startsWith(wikiImagePath)) {
          images.set(url.pathname.slice(wikiImagePath.length), page.title)
        }
      }
    }
  }
  return images
}

// A NULL private_since marks an image used by at least one published article.
function syncWikiImages(images: Map<string, string>, actorId: number) {
  const db = getDb()
  const visible = db.prepare('SELECT id FROM wiki_images WHERE private_since IS NULL').all()
  const removed = new Set(visible.map(row => String(row.id)))
  const publish = db.prepare('UPDATE wiki_images SET private_since=NULL WHERE id=? AND owner_id=?')
  for (const [id, title] of images) {
    if (removed.delete(id)) continue
    if (!publish.run(id, actorId).changes) fail('《' + title + '》中的图片不可用，请重新上传或移除')
  }
  const hide = db.prepare('UPDATE wiki_images SET private_since=? WHERE id=?')
  for (const id of removed) hide.run(Date.now(), id)
}

export function publishWiki(input: Record<string, unknown>, actorId: number, origin: string) {
  let wiki
  try {
    wiki = parseWiki(input.wiki)
  } catch (error) {
    fail((error as Error).message)
  }
  const images = referencedImages(wiki, origin)
  const db = getDb()
  return transaction(db, () => {
    const revision = Number(db.prepare('SELECT revision FROM wiki WHERE id=1').get()?.revision ?? 0)
    if (input.revision !== revision) fail('其他管理员已更新 Wiki，请先备份修改并重新加载最新版本', 409)
    syncWikiImages(images, actorId)
    const updatedAt = new Date().toISOString()
    db.prepare(
      `INSERT INTO wiki (id,body,revision,updated_at) VALUES(1,?,?,?)
      ON CONFLICT(id) DO UPDATE SET body=excluded.body,revision=excluded.revision,updated_at=excluded.updated_at`
    ).run(JSON.stringify(wiki), revision + 1, updatedAt)
    return { wiki, revision: revision + 1, updatedAt }
  })
}
