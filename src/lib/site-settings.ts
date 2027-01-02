import { site } from '../data/site';
import { runtimeEnv } from './env';

export interface SiteAddressSettings {
  region: string;
  host: string;
  note?: string;
}

export interface SiteModSettings {
  name: string;
  url: string;
}

export interface SiteSettings {
  name: string;
  eyebrow: string;
  tagline: string;
  description: string;
  server: {
    address: string;
    version: string;
    joinUrl: string;
    addresses: SiteAddressSettings[];
    mods: SiteModSettings[];
  };
  community: {
    qqGroupNumber: string;
    qqGroupJoinUrl: string;
  };
}

export const defaultSiteSettings: SiteSettings = {
  name: site.name,
  eyebrow: site.eyebrow,
  tagline: site.tagline,
  description: site.description,
  server: {
    address: site.server.address,
    version: site.server.version,
    joinUrl: site.server.joinUrl,
    addresses: site.server.addresses.map((node) => ({
      region: node.region,
      host: node.host,
      ...('note' in node ? { note: node.note } : {}),
    })),
    mods: site.server.mods.map((mod) => ({ name: mod.name, url: mod.url })),
  },
  community: {
    qqGroupNumber: site.community.qqGroupNumber,
    qqGroupJoinUrl: site.community.qqGroupJoinUrl,
  },
};

interface SettingsRecord {
  data_json?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function normalizeAddresses(value: unknown, fallback: SiteAddressSettings[]): SiteAddressSettings[] {
  if (!Array.isArray(value)) return fallback.map((node) => ({ ...node }));
  return value.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.region !== 'string' || typeof entry.host !== 'string') return [];
    const node: SiteAddressSettings = {
      region: entry.region.slice(0, 20),
      host: entry.host.slice(0, 253),
    };
    if (typeof entry.note === 'string' && entry.note.trim()) node.note = entry.note.slice(0, 40);
    return [node];
  });
}

function normalizeMods(value: unknown, fallback: SiteModSettings[]): SiteModSettings[] {
  if (!Array.isArray(value)) return fallback.map((mod) => ({ ...mod }));
  return value.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.name !== 'string' || typeof entry.url !== 'string') return [];
    return [{ name: entry.name.slice(0, 60), url: entry.url.slice(0, 600) }];
  });
}

export function normalizeSiteSettings(value: unknown): SiteSettings {
  if (!isRecord(value)) return defaultSiteSettings;
  const server = isRecord(value.server) ? value.server : {};
  const community = isRecord(value.community) ? value.community : {};
  return {
    name: text(value.name, defaultSiteSettings.name),
    eyebrow: text(value.eyebrow, defaultSiteSettings.eyebrow),
    tagline: text(value.tagline, defaultSiteSettings.tagline),
    description: text(value.description, defaultSiteSettings.description),
    server: {
      address: text(server.address, defaultSiteSettings.server.address),
      version: text(server.version, defaultSiteSettings.server.version),
      joinUrl: text(server.joinUrl, defaultSiteSettings.server.joinUrl),
      addresses: normalizeAddresses(server.addresses, defaultSiteSettings.server.addresses),
      mods: normalizeMods(server.mods, defaultSiteSettings.server.mods),
    },
    community: {
      qqGroupNumber: text(community.qqGroupNumber, defaultSiteSettings.community.qqGroupNumber),
      qqGroupJoinUrl: text(community.qqGroupJoinUrl, defaultSiteSettings.community.qqGroupJoinUrl),
    },
  };
}

export async function getSiteSettings(): Promise<SiteSettings> {
  try {
    const row = await runtimeEnv.DB.prepare('SELECT data_json FROM site_settings WHERE id = 1').first<SettingsRecord>();
    if (!row || typeof row.data_json !== 'string') return defaultSiteSettings;
    return normalizeSiteSettings(JSON.parse(row.data_json));
  } catch (error) {
    console.error('Site settings load failed', error);
    return defaultSiteSettings;
  }
}

export async function saveSiteSettings(settings: SiteSettings, actorId: string): Promise<void> {
  const now = new Date().toISOString();
  await runtimeEnv.DB.prepare(
    `INSERT INTO site_settings (id, data_json, version, updated_by, updated_at)
     VALUES (1, ?, 1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       data_json = excluded.data_json,
       version = site_settings.version + 1,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`,
  )
    .bind(JSON.stringify(settings), actorId, now)
    .run();
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function isJoinUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mqqapi:';
  } catch {
    return false;
  }
}

function parseAddressLines(raw: string): { nodes: SiteAddressSettings[]; error?: string } {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 12) return { nodes: [], error: '地区节点最多 12 个。' };
  const nodes: SiteAddressSettings[] = [];
  for (const line of lines) {
    const parts = line.split('|').map((part) => part.trim());
    const region = parts[0] ?? '';
    const host = parts[1] ?? '';
    const note = parts.slice(2).join('|').trim();
    if (!region || region.length > 20) return { nodes: [], error: '地区名称不能为空，且不超过 20 个字符。' };
    if (!host || host.length > 253 || !/^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(host)) {
      return { nodes: [], error: '节点域名格式无效（每行格式：地区|域名|备注）。' };
    }
    if (note.length > 40) return { nodes: [], error: '节点备注不能超过 40 个字符。' };
    nodes.push({ region, host, ...(note ? { note } : {}) });
  }
  return { nodes };
}

function parseModLines(raw: string): { mods: SiteModSettings[]; error?: string } {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 12) return { mods: [], error: '必备 Mod 最多 12 个。' };
  const mods: SiteModSettings[] = [];
  for (const line of lines) {
    const separator = line.indexOf('|');
    if (separator === -1) return { mods: [], error: '每行格式必须为：中文名|Modrinth 链接。' };
    const name = line.slice(0, separator).trim();
    const url = line.slice(separator + 1).trim();
    if (!name || name.length > 60) return { mods: [], error: 'Mod 中文名不能为空，且不超过 60 个字符。' };
    if (!url || url.length > 600 || !isHttpUrl(url)) {
      return { mods: [], error: 'Mod 链接必须是 http:// 或 https:// 开头的有效地址。' };
    }
    mods.push({ name, url });
  }
  return { mods };
}

export interface SiteSettingsInput {
  name: string;
  eyebrow: string;
  tagline: string;
  description: string;
  serverAddress: string;
  serverVersion: string;
  serverJoinUrl: string;
  addresses: string;
  mods: string;
  qqGroupNumber: string;
  qqGroupJoinUrl: string;
}

export function parseSiteSettingsInput(input: SiteSettingsInput): {
  settings?: SiteSettings;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};
  const name = input.name.trim();
  const eyebrow = input.eyebrow.trim();
  const tagline = input.tagline.trim();
  const description = input.description.trim();
  const serverAddress = input.serverAddress.trim();
  const serverVersion = input.serverVersion.trim();
  const serverJoinUrl = input.serverJoinUrl.trim();
  const qqGroupNumber = input.qqGroupNumber.trim();
  const qqGroupJoinUrl = input.qqGroupJoinUrl.trim();

  if (!name || name.length > 80) errors.name = '站点名称不能为空，且不超过 80 个字符。';
  if (!eyebrow || eyebrow.length > 120) errors.eyebrow = '顶部眉标不能为空，且不超过 120 个字符。';
  if (!tagline || tagline.length > 160) errors.tagline = '站点标语不能为空，且不超过 160 个字符。';
  if (!description || description.length > 500) errors.description = '站点简介不能为空，且不超过 500 个字符。';
  if (serverAddress.length > 253) errors.serverAddress = '服务器地址不能超过 253 个字符。';
  if (serverVersion.length > 80) errors.serverVersion = '版本信息不能超过 80 个字符。';
  if (serverJoinUrl.length > 500) errors.serverJoinUrl = '加入链接不能超过 500 个字符。';
  if (!/^\d{5,15}$/.test(qqGroupNumber)) errors.qqGroupNumber = 'QQ 群号必须是 5–15 位数字。';
  if (!qqGroupJoinUrl || qqGroupJoinUrl.length > 600 || !isJoinUrl(qqGroupJoinUrl)) {
    errors.qqGroupJoinUrl = 'QQ 加群链接必须是有效的 mqqapi://、http:// 或 https:// 地址。';
  }

  const addresses = parseAddressLines(input.addresses);
  if (addresses.error) errors.addresses = addresses.error;
  const mods = parseModLines(input.mods);
  if (mods.error) errors.mods = mods.error;

  if (Object.keys(errors).length > 0) return { errors };

  return {
    settings: {
      name,
      eyebrow,
      tagline,
      description,
      server: {
        address: serverAddress,
        version: serverVersion,
        joinUrl: serverJoinUrl,
        addresses: addresses.nodes,
        mods: mods.mods,
      },
      community: { qqGroupNumber, qqGroupJoinUrl },
    },
    errors,
  };
}
