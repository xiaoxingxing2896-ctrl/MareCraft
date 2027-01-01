// Generates clearly labelled DEMO map tiles (PNG) and seeds local D1 rows.
// Only Node built-ins are used for image generation. No real map data is implied.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { demoFacilities, wikiPages, wikiSections } from './wiki-demo-data.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = path.join(root, '.wrangler', 'temp');
const outDir = path.join(root, '.wrangler', 'demo-tiles');
fs.mkdirSync(temp, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

const remote = process.argv.includes('--remote');
const bucket = 'marecraft-media';
const worlds = ['overworld', 'nether', 'end'];
const baseCoords = [
  [-1024, -1024],
  [0, -1024],
  [-1024, 0],
  [0, 0],
];
const overlayCoord = [0, 0];
const worldSeed = { overworld: 11, nether: 37, end: 71 };

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    signature,
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function hash2(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise(worldX, worldZ, scale, seed) {
  const fx = worldX / scale;
  const fz = worldZ / scale;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = smooth(fx - x0);
  const tz = smooth(fz - z0);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

function terrainColor(world, n, detail) {
  if (world === 'overworld') {
    if (n < 0.34) {
      const t = n / 0.34;
      return [18 + t * 20, 66 + t * 58, 96 + t * 58];
    }
    if (n < 0.39) return [184, 167, 116];
    if (n < 0.68) return [38 + detail * 30, 95 + detail * 48, 54 + detail * 24];
    return [72 + detail * 34, 112 + detail * 40, 70 + detail * 22];
  }
  if (world === 'nether') {
    if (n < 0.3) return [236 + detail * 14, 92 + detail * 46, 28];
    if (n < 0.64) return [92 + detail * 42, 30 + detail * 18, 34 + detail * 12];
    return [58 + detail * 24, 24 + detail * 12, 30 + detail * 10];
  }
  if (n < 0.48) return [10 + detail * 10, 8 + detail * 10, 26 + detail * 16];
  return [188 + detail * 36, 178 + detail * 34, 136 + detail * 30];
}

function renderTerrain(world, originX, originZ, size = 1024) {
  const low = size / 2;
  const lowBuffer = Buffer.alloc(low * low * 4);
  for (let py = 0; py < low; py += 1) {
    for (let px = 0; px < low; px += 1) {
      const worldX = originX + (px + 0.5) * 2;
      const worldZ = originZ + (py + 0.5) * 2;
      const seed = worldSeed[world];
      const broad = valueNoise(worldX, worldZ, 212, seed);
      const fine = valueNoise(worldX - 91, worldZ + 57, 53, seed + 5);
      const n = broad * 0.68 + fine * 0.32;
      const detail = valueNoise(worldX + 17, worldZ - 23, 27, seed + 19);
      const [r, g, b] = terrainColor(world, n, detail);

      // Subtle sample grid every 128 blocks, including across tile seams.
      const onGridX = Math.abs(((worldX % 128) + 128) % 128) < 1.6;
      const onGridZ = Math.abs(((worldZ % 128) + 128) % 128) < 1.6;
      const grid = onGridX || onGridZ ? 14 : 0;
      const offset = (py * low + px) * 4;
      lowBuffer[offset] = Math.max(0, Math.min(255, Math.round(r + grid)));
      lowBuffer[offset + 1] = Math.max(0, Math.min(255, Math.round(g + grid)));
      lowBuffer[offset + 2] = Math.max(0, Math.min(255, Math.round(b + grid)));
      lowBuffer[offset + 3] = 255;
    }
  }

  // Upscale 2x with a soft 2x2 blend to keep the map readable at overview zoom.
  const rgba = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py += 1) {
    const sy = Math.min(low - 1, py >> 1);
    for (let px = 0; px < size; px += 1) {
      const sx = Math.min(low - 1, px >> 1);
      const src = (sy * low + sx) * 4;
      const dst = (py * size + px) * 4;
      rgba[dst] = lowBuffer[src];
      rgba[dst + 1] = lowBuffer[src + 1];
      rgba[dst + 2] = lowBuffer[src + 2];
      rgba[dst + 3] = 255;
    }
  }
  return rgba;
}

function renderBase(world, originX, originZ, size = 1024) {
  return encodePng(size, size, renderTerrain(world, originX, originZ, size));
}

const font = {
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
};

function renderOverlay(world, originX, originZ, size = 1024) {
  // Effective overlay tiles replace the base tile at the same coordinate, so
  // each DEMO overlay is an opaque complete map with survey lines on top.
  const rgba = renderTerrain(world, originX, originZ, size);
  const accent = world === 'overworld' ? [238, 213, 168] : world === 'nether' ? [255, 188, 115] : [208, 180, 255];
  const put = (px, py, alpha) => {
    if (px < 0 || py < 0 || px >= size || py >= size) return;
    const i = (py * size + px) * 4;
    const mix = alpha / 255;
    rgba[i] = Math.round(rgba[i] * (1 - mix) + accent[0] * mix);
    rgba[i + 1] = Math.round(rgba[i + 1] * (1 - mix) + accent[1] * mix);
    rgba[i + 2] = Math.round(rgba[i + 2] * (1 - mix) + accent[2] * mix);
    rgba[i + 3] = 255;
  };

  // Survey grid every 128 blocks.
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const wx = originX + px;
      const wz = originZ + py;
      const gx = Math.abs(((wx % 128) + 128) % 128);
      const gz = Math.abs(((wz % 128) + 128) % 128);
      if (gx < 2 || gz < 2) put(px, py, 86);
      if ((gx < 5 && gz < 5) || (gx < 5 && gz > 122) || (gx > 122 && gz < 5) || (gx > 122 && gz > 122)) {
        put(px, py, 170);
      }
    }
  }

  // DEMO watermark in the overlay tile so screenshots never look like real cartography.
  const scale = 16;
  const word = 'DEMO';
  const width = word.length * 5 * scale + (word.length - 1) * scale;
  let cursorX = Math.floor((size - width) / 2);
  const cursorY = Math.floor(size / 2);
  for (const letter of word) {
    const rows = font[letter];
    for (let ry = 0; ry < 7; ry += 1) {
      for (let rx = 0; rx < 5; rx += 1) {
        if (rows[ry][rx] !== '1') continue;
        for (let dy = 0; dy < scale; dy += 1) {
          for (let dx = 0; dx < scale; dx += 1) {
            put(cursorX + rx * scale + dx, cursorY + ry * scale + dy, 205);
          }
        }
      }
    }
    cursorX += 6 * scale;
  }
  return encodePng(size, size, rgba);
}

function quote(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp },
    shell: process.platform === 'win32',
  });
  if ((result.status ?? 1) !== 0) {
    console.error(`Command failed: ${command} ${args.join(' ')}`);
    process.exit(result.status ?? 1);
  }
}

const now = new Date().toISOString();
const sql = [];
const uploads = [];

for (const world of worlds) {
  for (const [x, z] of baseCoords) {
    const id = `demo-tile-${world}-base-${x}-${z}`;
    const key = `tiles/demo/${world}/base/x${x}_z${z}.png`;
    const png = renderBase(world, x, z);
    const file = path.join(outDir, `${world}-base-${x}-${z}.png`);
    fs.writeFileSync(file, png);
    const etag = crypto.createHash('sha256').update(png).digest('hex').slice(0, 20);
    uploads.push({ key, file });
    sql.push(
      `INSERT OR IGNORE INTO tiles (id, world, layer, x, z, object_key, etag, width, height, uploaded_by, is_demo, created_at, updated_at)
       VALUES (${quote(id)}, ${quote(world)}, 'base', ${x}, ${z}, ${quote(key)}, ${quote(etag)}, 1024, 1024,
               (SELECT id FROM users WHERE email = 'owner@test.local'), 1, ${quote(now)}, ${quote(now)});`,
      `UPDATE tiles SET object_key = ${quote(key)}, etag = ${quote(etag)}, width = 1024, height = 1024,
         updated_at = ${quote(now)} WHERE id = ${quote(id)} AND is_demo = 1;`,
    );
  }

  const [ox, oz] = overlayCoord;
  const overlayId = `demo-tile-${world}-overlay-${ox}-${oz}`;
  const overlayKey = `tiles/demo/${world}/overlay/x${ox}_z${oz}.png`;
  const overlayPng = renderOverlay(world, ox, oz);
  const overlayFile = path.join(outDir, `${world}-overlay-${ox}-${oz}.png`);
  fs.writeFileSync(overlayFile, overlayPng);
  const overlayEtag = crypto.createHash('sha256').update(overlayPng).digest('hex').slice(0, 20);
  uploads.push({ key: overlayKey, file: overlayFile });
  sql.push(
    `INSERT OR IGNORE INTO tiles (id, world, layer, x, z, object_key, etag, width, height, uploaded_by, is_demo, created_at, updated_at)
     VALUES (${quote(overlayId)}, ${quote(world)}, 'overlay', ${ox}, ${oz}, ${quote(overlayKey)}, ${quote(overlayEtag)}, 1024, 1024,
             (SELECT id FROM users WHERE email = 'owner@test.local'), 1, ${quote(now)}, ${quote(now)});`,
    `UPDATE tiles SET object_key = ${quote(overlayKey)}, etag = ${quote(overlayEtag)}, width = 1024, height = 1024,
       updated_at = ${quote(now)} WHERE id = ${quote(overlayId)} AND is_demo = 1;`,
  );
}

const markers = [
  ['demo-marker-overworld-spawn', 'overworld', 'spawn', 0, 0, 'DEMO · 主世界出生点', '示例标注：主世界出生点位于地图中心附近，用于演示标记与地图联动。', 'owner@test.local', 1],
  ['demo-marker-overworld-building', 'overworld', 'building', 320, -180, 'DEMO · 示例木屋', '示例建筑标注；不是服务器真实建筑记录。', 'owner@test.local', 1],
  ['demo-marker-overworld-farm', 'overworld', 'farm', -420, 260, 'DEMO · 示例农场', '示例农场标注，用于演示分类筛选与搜索。', 'owner@test.local', 1],
  ['demo-marker-overworld-mine', 'overworld', 'mine', 560, 420, 'DEMO · 示例矿洞', '示例矿洞标注，位于地图东南方向。', 'owner@test.local', 1],
  ['demo-marker-overworld-landmark', 'overworld', 'landmark', -300, -640, 'DEMO · 示例地标', '示例地标，用于演示公开标注和公开/私有状态。', 'owner@test.local', 1],
  ['demo-marker-overworld-private-base', 'overworld', 'base', 620, -380, 'DEMO · 玩家的私有基地', '这是 user 账号拥有的示例私有标注，用于验证私有标注仅作者与管理员可见。', 'user@test.local', 0],
  ['demo-marker-nether-spawn', 'nether', 'spawn', 0, 0, 'DEMO · 下界出生点', '示例标注：下界出生点。', 'owner@test.local', 1],
  ['demo-marker-nether-landmark', 'nether', 'landmark', -260, 170, 'DEMO · 下界地标', '示例标注：下界地标。', 'owner@test.local', 1],
  ['demo-marker-nether-base', 'nether', 'base', 340, -220, 'DEMO · 下界基地', '示例标注：下界基地。', 'owner@test.local', 1],
  ['demo-marker-end-spawn', 'end', 'spawn', 0, 0, 'DEMO · 末地出生点', '示例标注：末地出生点。', 'owner@test.local', 1],
  ['demo-marker-end-landmark', 'end', 'landmark', 220, 180, 'DEMO · 末地地标', '示例标注：末地地标。', 'owner@test.local', 1],
  ['demo-marker-end-island', 'end', 'landmark', -310, -240, 'DEMO · 末地浮岛', '示例标注：末地外围浮岛。', 'owner@test.local', 1],
];

for (const [id, world, category, x, z, title, description, email, isPublic] of markers) {
  sql.push(
    `INSERT INTO markers (id, world, x, z, title, description, category, icon, is_public, owner_id, is_demo, created_at, updated_at)
     VALUES (${quote(id)}, ${quote(world)}, ${x}, ${z}, ${quote(title)}, ${quote(description)}, ${quote(category)}, '',
             ${isPublic},
             (SELECT id FROM users WHERE email = ${quote(email)}), 1, ${quote(now)}, ${quote(now)})
     ON CONFLICT(id) DO UPDATE SET
       world = excluded.world, x = excluded.x, z = excluded.z, title = excluded.title,
       description = excluded.description, category = excluded.category,
       is_public = excluded.is_public, owner_id = excluded.owner_id, is_demo = 1,
       updated_at = excluded.updated_at;`,
  );
}

const transitDemo = JSON.parse(fs.readFileSync(path.join(root, 'data', 'transit-demo.json'), 'utf8'));
sql.push(
  `INSERT OR IGNORE INTO transit_documents (id, data_json, version, updated_by, updated_at)
   VALUES (1, ${quote(JSON.stringify(transitDemo))}, 1,
           (SELECT id FROM users WHERE email = 'owner@test.local'), ${quote(now)});`,
);

for (const section of wikiSections) {
  sql.push(
    `INSERT OR IGNORE INTO wiki_sections (key, label, short_label, tag, sort_order)
     VALUES (${quote(section.key)}, ${quote(section.label)}, ${quote(section.short_label)}, ${quote(section.tag)}, ${section.sort_order});`,
  );
}
for (const page of wikiPages) {
  sql.push(
    `INSERT OR IGNORE INTO wiki_pages
       (id, section_key, slug, title, nav_label, nav_short, body_md, version, is_demo, sort_order, created_at, updated_at)
     VALUES (${quote(`demo-wiki-${page.slug}`)}, ${quote(page.section)}, ${quote(page.slug)}, ${quote(page.title)},
             ${quote(page.nav_label)}, ${quote(page.nav_short)}, ${quote(page.body_md)}, 1, 1, ${page.sort_order},
             ${quote(now)}, ${quote(now)});`,
  );
}
for (const facility of demoFacilities) {
  sql.push(
    `INSERT OR IGNORE INTO facilities
       (id, code, name, page_slug, region, x, y, z, status, output, manager, note, map_x, map_y, sort_order, is_demo)
     VALUES (${quote(facility.id)}, ${quote(facility.code)}, ${quote(facility.name)}, ${quote(facility.page_slug)},
             ${quote(facility.region)}, ${facility.x}, ${facility.y}, ${facility.z}, ${quote(facility.status)},
             ${quote(facility.output)}, ${quote(facility.manager)}, ${quote(facility.note)},
             ${facility.map_x}, ${facility.map_y}, ${facility.sort_order}, 1);`,
  );
}

for (const { key, file } of uploads) {
  run('npx.cmd', [
    'wrangler',
    'r2',
    'object',
    'put',
    `${bucket}/${key}`,
    '--file',
    file,
    remote ? '--remote' : '--local',
    '--content-type',
    'image/png',
  ]);
}

const sqlPath = path.join(root, '.wrangler', 'seed-demo.sql');
fs.writeFileSync(sqlPath, sql.join('\n') + '\n', 'utf8');
run('npx.cmd', ['wrangler', 'd1', 'execute', 'DB', remote ? '--remote' : '--local', '--file', sqlPath]);

console.log(
  `Seeded ${uploads.length} DEMO tiles, ${markers.length} DEMO markers, 9 DEMO transit lines, ${wikiPages.length} DEMO wiki pages and ${demoFacilities.length} DEMO facilities (${remote ? 'remote' : 'local'}).`,
);
