import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { test } from 'node:test'
import sharp from 'sharp'
import { setTimeout as wait } from 'node:timers/promises'

const host = '127.0.0.1'
async function listen(server) {
  server.listen(0, host)
  await once(server, 'listening')
  return server.address().port
}

async function start(siteDir) {
  const socket = createServer()
  const port = await listen(socket)
  await new Promise(resolve => socket.close(resolve))
  const base = `http://${host}:${port}`
  const app = spawn(process.execPath, [resolve('.output/server/index.mjs')], {
    cwd: siteDir,
    env: { ...process.env, HOST: host, PORT: String(port), NITRO_HOST: host, NITRO_PORT: String(port) },
    stdio: ['ignore', 'ignore', 'inherit']
  })
  for (let attempt = 0; attempt < 100; attempt++) {
    if (app.exitCode !== null) throw Error('Run bun run build before starting integration tests')
    const ready = await fetch(base + '/api/auth/me').catch(() => null)
    if (ready?.ok) {
      await ready.json()
      return { base, app }
    }
    await wait(100)
  }
  app.kill()
  throw Error('Test server startup timed out')
}

function client(base) {
  let cookie = ''
  return async (path, method = 'GET', body, status = 200) => {
    const form = body instanceof FormData
    const headers = { origin: base, cookie }
    if (!form && body) headers['content-type'] = 'application/json'
    const response = await fetch(base + '/api/' + path, {
      headers,
      method,
      body: form ? body : JSON.stringify(body),
      redirect: 'manual'
    })
    const result =
      response.headers.get('content-type') === 'image/webp'
        ? Buffer.from(await response.arrayBuffer())
        : await response.json()
    assert.equal(response.status, status, `${method} ${path} returned ${response.status} ${result.message || ''}`)
    const session = response.headers.getSetCookie().find(value => value.startsWith('marecraft_session='))
    if (session) {
      if (result.user) assert.match(session, /HttpOnly/i)
      cookie = session.split(';')[0]
    }
    return result
  }
}

test('MareCraft site integration', async t => {
  const siteDir = await mkdtemp(join(tmpdir(), 'marecraft-test-'))
  let { app, base } = await start(siteDir)
  async function stop() {
    const exited = once(app, 'exit')
    app.kill()
    await exited
  }
  t.after(async () => {
    if (app.exitCode === null && !app.signalCode) await stop()
    await rm(siteDir, { recursive: true, force: true })
  })
  const admin = client(base)
  const member = client(base)
  const guest = client(base)
  const owner = { username: 'test_admin', password: 'testing-admin', email: 'admin@example.test' }
  const user = { username: 'member', password: 'testing-user', email: 'user@example.test' }

  await t.test('public map and first administrator', async () => {
    for (const path of [
      '/',
      '/account',
      '/transit/',
      '/admin/transit',
      '/admin/map',
      '/map',
      '/history/',
      '/wiki/',
      '/admin/wiki'
    ]) {
      const result = await fetch(base + path, { redirect: 'manual' })
      assert.equal(result.status, 302)
      assert.equal(result.headers.get('location'), '/setup')
    }
    assert.equal((await fetch(base + '/setup')).status, 200)
    await guest('admin/users', 'GET', undefined, 401)
    await guest('auth/register', 'POST', user, 409)
    await guest('setup', 'POST', { ...owner, password: 'short' }, 400)
    await admin('setup', 'POST', owner)
    await guest('setup', 'POST', owner, 409)
    assert.equal((await fetch(base + '/setup', { redirect: 'manual' })).headers.get('location'), '/')
    const { map } = await guest('transit')
    assert.equal(map.lines.length, 9)
    assert.equal(map.nodes.length, 57)
    const html = await (await fetch(base + '/transit/')).text()
    assert.match(html, /地狱交通/)
    assert.match(html, /site-header/)
    assert.doesNotMatch(html, /mmap\.worldeternal\.xyz/)
    for (const [path, name] of [
      ['/wiki', '服务器 Wiki'],
      ['/wiki/', '设施分布图'],
      ['/wiki/ne/line', '站点概况'],
      ['/history/', '历程记录'],
      ['/map', '世界地图']
    ]) {
      const page = await fetch(base + path)
      assert.equal(page.status, 200, path)
      assert.ok((await page.text()).includes(name), path)
    }
    assert.equal((await fetch(base + '/wiki/unknown')).status, 404)
    assert.equal((await admin('auth/me')).user.role, 'admin')
    assert.equal((await admin('admin/overview')).stats.total, 1)
  })

  await t.test('registration, profile, avatar and password changes', async () => {
    const { user: created } = await member('auth/register', 'POST', { ...user, role: 'admin', emailVerified: true })
    assert.equal(created.role, 'user')
    assert.equal(created.emailVerified, false)
    await member('admin/users', 'GET', undefined, 403)
    await member('admin/transit', 'PUT', {}, 403)
    await guest('auth/register', 'POST', { ...user, username: 'MEMBER' }, 409)
    const another = client(base)
    await another('auth/login', 'POST', { identifier: user.email, password: user.password })
    await member('auth/profile', 'PUT', { username: 'renamed', email: user.email })
    const avatar = new FormData()
    avatar.set(
      'file',
      new Blob(
        [
          await sharp({ create: { width: 16, height: 16, channels: 3, background: 'blue' } })
            .jpeg()
            .toBuffer()
        ],
        { type: 'image/jpeg' }
      ),
      'avatar.jpg'
    )
    const { user: updated } = await member('auth/avatar', 'POST', avatar)
    const image = await fetch(base + updated.avatar)
    assert.equal(image.headers.get('content-type'), 'image/webp')
    await image.arrayBuffer()
    await member('auth/avatar', 'DELETE')
    assert.equal((await fetch(base + updated.avatar)).status, 404)
    const change = { currentPassword: user.password, newPassword: 'changed-pass', confirmPassword: 'changed-pass' }
    await member('auth/password', 'PUT', { ...change, currentPassword: 'incorrect' }, 401)
    await member('auth/password', 'PUT', change)
    assert.equal((await another('auth/me')).user, null)
    assert.equal((await member('auth/me')).user.username, 'renamed')
  })

  async function imageForm(size) {
    const form = new FormData()
    const pixel = await sharp({ create: { width: size, height: size, channels: 3, background: 'blue' } })
      .png()
      .toBuffer()
    form.set('file', new Blob([pixel], { type: 'image/png' }), 'test.png')
    return form
  }

  await t.test('history attachments, publication, ownership and paging', async () => {
    assert.deepEqual(await guest('history'), { total: 0, items: [], more: false })
    await guest('history', 'POST', { title: 'test' }, 401)
    await member('history', 'POST', { title: '   ' }, 400)
    const photo = await member('history/images', 'POST', await imageForm(32))
    const url = base + '/api/history/images/' + photo.id
    assert.equal((await fetch(url)).status, 404)
    const post = { title: '晨光中的建筑', body: '第一段\n第二段', images: [photo.id] }
    await admin('history', 'POST', post, 400)
    await member('history', 'POST', { ...post, images: [photo.id, photo.id] }, 400)
    const { id } = await member('history', 'POST', post)
    const published = (await guest('history')).items[0]
    assert.equal(published.id, id)
    assert.equal(published.body, post.body)
    assert.equal(published.author, 'renamed')
    assert.deepEqual(published.images, [photo])
    for (const path of [url, url + '?thumb=1']) {
      const image = await fetch(path)
      assert.equal(image.headers.get('content-type'), 'image/webp')
      const info = await sharp(Buffer.from(await image.arrayBuffer())).metadata()
      assert.equal(info.width, 32)
    }
    const update = { ...post, title: '晨光中的建筑 2', revision: published.revision }
    await member('history/' + id, 'PUT', update)
    assert.equal((await guest('history')).items[0].title, update.title)
    await member('history/' + id, 'PUT', update, 409)
    await admin('history/' + id + '?revision=1', 'DELETE')
    assert.equal((await fetch(url)).status, 404)
    const other = await admin('history', 'POST', { title: '管理员记录' })
    await member('history/' + other.id, 'PUT', update, 403)
    await member('history/' + other.id + '?revision=0', 'DELETE', undefined, 403)
    for (let i = 0; i < 12; i++) await member('history', 'POST', { title: '记录 ' + i })
    const page = await guest('history')
    assert.equal(page.total, 13)
    assert.equal(page.more, true)
    assert.equal(page.items[0].title, '记录 11')
    const next = await guest('history?before=' + page.items.at(-1).id)
    assert.equal(next.items.length, 1)
    assert.equal(next.items[0].id, other.id)
    assert.equal(next.more, false)
  })

  await t.test('world marker permissions and dimensions', async () => {
    const marker = { x: 20, z: -35, world: 'nether', category: 'farm', isPublic: false, title: 'private', icon: '🌾' }
    await guest('map/markers', 'POST', marker, 401)
    await member('map/markers', 'POST', { ...marker, world: 'unknown' }, 400)
    const { id } = await member('map/markers', 'POST', marker)
    const path = 'map/markers/' + id
    const nether = 'map/markers?world=nether'
    assert.equal((await member(nether))[0].title, 'private')
    for (const visitor of [guest, admin]) assert.deepEqual(await visitor(nether), [])
    assert.deepEqual(await member('map/markers'), [])
    await admin(path + '?revision=0', 'DELETE', undefined, 404)
    const published = { ...marker, title: 'public', isPublic: true, revision: 0 }
    await member(path, 'PUT', published)
    await member(path, 'PUT', published, 409)
    assert.equal((await guest(nether))[0].title, 'public')
    await admin(path + '?revision=1', 'DELETE')
    const main = await admin('map/markers', 'POST', { ...published, world: 'overworld' })
    await member('map/markers/' + main.id, 'PUT', published, 403)
    assert.deepEqual(await guest(nether), [])
  })

  await t.test('public default, local tile publishing, conflicts and source switching', async () => {
    const path = 'admin/map/tiles?world=overworld&x=-512&z=-512'
    const tile = await imageForm(1024)
    const source = value => admin('admin/map', 'PUT', { source: value })
    const markers = await guest('map/markers')
    assert.equal(markers.length, 1)
    await guest('admin/map', 'GET', undefined, 401)
    await member('admin/map', 'PUT', { source: 'local' }, 403)
    await member(path, 'POST', tile, 403)
    await admin('admin/map', 'PUT', { source: 'other' }, 400)
    assert.deepEqual(await admin('admin/map'), { source: 'public', tiles: [] })
    await admin(path, 'POST', await imageForm(32), 400)
    const first = await admin(path, 'POST', tile)
    assert.equal((await fetch(base + '/api/map/tiles/' + first.id)).status, 404)
    await admin(path, 'POST', tile, 409)
    const second = await admin(path + '&replace=' + first.id, 'POST', tile)
    await admin(path + '&replace=' + first.id, 'POST', tile, 409)
    await source('local')
    assert.deepEqual(await guest('map/tiles?world=end'), { source: 'local', tiles: [] })
    assert.deepEqual(await guest('map/markers'), markers)
    const index = await guest('map/tiles')
    assert.equal(index.source, 'local')
    assert.deepEqual(index.tiles, [{ x: -512, z: -512, url: '/api/map/tiles/' + second.id }])
    const url = base + index.tiles[0].url
    const image = await fetch(url)
    assert.equal(image.headers.get('content-type'), 'image/png')
    assert.equal((await sharp(Buffer.from(await image.arrayBuffer())).metadata()).width, 1024)
    await source('public')
    assert.equal((await fetch(url)).status, 404)
    assert.equal((await admin('admin/map')).tiles.length, 1)
    assert.deepEqual(await guest('map/markers'), markers)
    await source('local')
    await admin('admin/map/tiles/' + second.id, 'DELETE')
    assert.equal((await fetch(url)).status, 404)
    assert.deepEqual((await guest('map/tiles')).tiles, [])
    await source('public')
  })

  await t.test('only admins can publish Wiki changes and new Markdown articles render on the server', async () => {
    const original = await guest('wiki')
    assert.equal(original.revision, 0)
    assert.equal(original.wiki.groups.flatMap(group => group.pages).length, 29)
    await guest('admin/wiki', 'PUT', original, 401)
    await member('admin/wiki', 'PUT', original, 403)
    const update = structuredClone(original)
    const page = {
      path: '/wiki/test/new',
      title: '新文章',
      description: '测试简介',
      widget: 'article',
      markdown: '## 章节\n\n**欢迎**\n\n- 清单\n\n~~~\n/home\n~~~\n\n<script>alert(1)</script>'
    }
    update.wiki.groups[0].pages.push(page)
    update.wiki.points[0].path = page.path
    update.wiki.facilities[0].path = page.path
    for (const path of ['https://example.test', '/wiki/start', '/wiki/../oops', '/wiki/x?test', '/wiki/']) {
      page.path = path
      await admin('admin/wiki', 'PUT', update, 400)
    }
    page.path = '/wiki/test/new'
    update.wiki.reportPath = '/wiki/missing'
    await admin('admin/wiki', 'PUT', update, 400)
    update.wiki.reportPath = page.path
    assert.deepEqual(await guest('wiki'), original)
    const result = await admin('admin/wiki', 'PUT', update)
    assert.equal(result.revision, 1)
    await admin('admin/wiki', 'PUT', original, 409)
    assert.deepEqual((await guest('wiki')).wiki, update.wiki)
    const html = await (await fetch(base + page.path)).text()
    assert.match(html, /<strong>欢迎<\/strong>/)
    assert.match(html, /<h2 id="章节">/)
    assert.match(html, /<li>清单<\/li>/)
    assert.match(html, /aria-label="复制示例"/)
    assert.match(html, /&lt;script&gt;/)
    assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/)
    assert.match(html, /地图定位/)
    assert.match(await (await fetch(base + '/wiki')).text(), /href="\/wiki\/test\/new"/)
  })

  await t.test('Wiki uploads require admin access and valid image data', async () => {
    const path = 'admin/wiki/images'
    const form = await imageForm(24)
    await guest(path, 'POST', form, 401)
    await member(path, 'POST', form, 403)
    await admin(path, 'POST', {}, 415)
    form.set('file', new Blob(['<svg/>'], { type: 'image/svg+xml' }), 'bad.svg')
    await admin(path, 'POST', form, 415)
    form.set('file', new Blob(['not an image'], { type: 'image/png' }), 'bad.png')
    await admin(path, 'POST', form, 400)
    form.set('file', new Blob([Buffer.alloc(10 * 1024 * 1024 + 1)], { type: 'image/png' }), 'large.png')
    await admin(path, 'POST', form, 413)
  })

  await t.test('administrator editing, version conflicts and session revocation', async () => {
    const { items } = await admin('admin/users?role=user&search=renamed')
    assert.equal(items.length, 1)
    const account = items[0]
    assert.equal(account.password_hash, undefined)
    const path = 'admin/users/' + account.id
    const { user: disabled } = await admin(path, 'PUT', { ...account, disabled: true })
    assert.equal((await member('auth/me')).user, null)
    await member('auth/login', 'POST', { identifier: user.email, password: 'changed-pass' }, 401)
    await admin(path, 'PUT', account, 409)
    const { user: enabled } = await admin(path, 'PUT', { ...disabled, disabled: false })
    await member('auth/login', 'POST', { identifier: 'renamed', password: 'changed-pass' })
    await admin(path + '/password', 'PUT', {
      revision: enabled.revision,
      password: 'new-user-pass',
      confirmPassword: 'new-user-pass'
    })
    assert.equal((await member('auth/me')).user, null)
    const current = (await admin('admin/users?role=admin')).items[0]
    await admin('admin/users/' + current.id, 'PUT', { ...current, role: 'user' }, 400)
    const newMember = {
      ...user,
      username: 'created',
      email: 'new@example.test',
      confirmPassword: user.password,
      disabled: false,
      emailVerified: false,
      role: 'user'
    }
    await admin('admin/users', 'POST', newMember)
    assert.equal((await admin('admin/users?pageSize=1')).stats.total, 3)
  })

  await t.test('Wiki images follow publication, draft ownership and the last article using them', async () => {
    const editor = client(base)
    await admin('admin/users', 'POST', {
      username: 'another_admin',
      email: '',
      emailVerified: false,
      role: 'admin',
      disabled: false,
      password: 'editor-pass',
      confirmPassword: 'editor-pass'
    })
    await editor('auth/login', 'POST', { identifier: 'another_admin', password: 'editor-pass' })
    const { url } = await admin('admin/wiki/images', 'POST', await imageForm(36))
    assert.match(url, /^\/api\/wiki\/images\/[0-9a-f-]+$/)
    const path = url.slice('/api/'.length)
    const image = await admin(path)
    const metadata = await sharp(image).metadata()
    assert.equal(metadata.width, 36)
    assert.equal(metadata.format, 'webp')
    await guest(path, 'GET', undefined, 404)
    await editor(path, 'GET', undefined, 404)

    const draft = await admin('wiki')
    const pages = draft.wiki.groups[0].pages
    const article = pages.at(-1)
    const markup = '![示意图](' + url + ')'
    article.markdown = markup
    await editor('admin/wiki', 'PUT', draft, 400)
    await admin('admin/wiki', 'PUT', { ...draft, revision: 0 }, 409)
    article.markdown += '\n\n![缺失](/api/wiki/images/missing)'
    await admin('admin/wiki', 'PUT', draft, 400)
    await guest(path, 'GET', undefined, 404)

    article.markdown = markup
    pages[0].markdown = '![图片][id]\n\n[id]: ' + url
    const published = await admin('admin/wiki', 'PUT', draft)
    assert.deepEqual(await guest(path), image)
    const html = await (await fetch(base + article.path)).text()
    assert.ok(html.includes('<img src="' + url + '" alt="示意图"'))
    published.wiki.groups[0].pages.at(-1).markdown = '~~~\n' + markup + '\n~~~'
    const shared = await editor('admin/wiki', 'PUT', published)
    assert.deepEqual(await guest(path), image)
    shared.wiki.groups[0].pages[0].markdown = '移除图片'
    const removed = await editor('admin/wiki', 'PUT', shared)
    await guest(path, 'GET', undefined, 404)
    removed.wiki.groups[0].pages.at(-1).markdown = markup
    await admin('admin/wiki', 'PUT', removed)
  })

  await t.test('map data validation and persistent publishing', async () => {
    const publication = await guest('transit')
    const broken = structuredClone(publication)
    broken.map.routes[0].via[0] = 'missing_station'
    await admin('admin/transit', 'PUT', broken, 400)
    publication.map.nodes[0].name = '测试站'
    const published = await admin('admin/transit', 'PUT', publication)
    assert.equal(published.revision, 1)
    await admin('admin/transit', 'PUT', publication, 409)
    assert.equal((await guest('transit')).map.nodes[0].name, '测试站')
    await admin('auth/logout', 'POST')
    assert.equal((await admin('auth/me')).user, null)
  })

  await t.test('Nuxt preview reads the project database when run from .output', async () => {
    const output = join(siteDir, '.output')
    await stop()
    await mkdir(output)
    ;({ app, base } = await start(output))
    const visitor = client(base)
    const page = (await visitor('wiki')).wiki.groups[0].pages.at(-1)
    assert.equal(page.title, '新文章')
    const url = page.markdown.match(/\((\/api\/wiki\/images\/[^)]+)\)/)[1]
    assert.equal((await fetch(base + url)).headers.get('content-type'), 'image/webp')
    assert.equal((await visitor('transit')).map.nodes[0].name, '测试站')
    assert.equal((await visitor('auth/me')).initialized, true)
    assert.equal(existsSync(join(output, '.data')), false)
  })

  await t.test('mail verification and third-party settings', async () => {
    const manager = client(base)
    await manager('auth/login', 'POST', { identifier: owner.username, password: owner.password })
    const smtp = createServer(socket => {
      socket.setEncoding('utf8')
      socket.write('220 localhost\r\n')
      socket.on('data', line => {
        if (/^QUIT/i.test(line)) socket.end('221 bye\r\n')
        else socket.write('250 localhost\r\n')
      })
    })
    const port = await listen(smtp)
    try {
      const settings = {
        host,
        port,
        username: '',
        password: '',
        fromName: 'MareCraft',
        fromEmail: 'site@example.test',
        security: 'none',
        revision: 0
      }
      await manager('admin/smtp/test', 'POST', settings)
      await manager('admin/smtp', 'PUT', settings)
      assert.equal((await manager('auth/me')).emailVerification, true)
      await client(base)(
        'auth/register',
        'POST',
        { ...user, username: 'unverified', email: 'unverified@example.test' },
        400
      )
      await manager('auth/profile', 'PUT', { username: owner.username, email: 'another@example.test' }, 400)
    } finally {
      smtp.close()
    }
    const oauth = await manager('admin/oauth', 'PUT', {
      revision: 0,
      baseUrl: base,
      providers: {
        google: { enabled: true, clientId: 'test-only', clientSecret: 'test-only' },
        vk: { enabled: false, clientId: '' }
      }
    })
    assert.equal(oauth.providers[0].clientSecret, undefined)
    assert.equal(oauth.providers[0].ready, true)
    const response = await fetch(base + '/api/auth/oauth/google/start', { redirect: 'manual' })
    assert.equal(response.status, 302)
    assert.equal(
      new URL(response.headers.get('location')).searchParams.get('redirect_uri'),
      base + '/api/auth/oauth/google/callback'
    )
  })
})
