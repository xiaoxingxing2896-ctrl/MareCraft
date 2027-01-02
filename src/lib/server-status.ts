import type { SiteAddressSettings } from './site-settings';

export type ServerNodeState = 'online' | 'offline' | 'unavailable';

export interface ServerNodeStatus {
  region: string;
  note?: string;
  state: ServerNodeState;
  online: boolean;
  latencyMs: number | null;
  playersOnline: number | null;
  playersMax: number | null;
  playersSample: string[];
}

export interface ServerStatusSnapshot {
  checkedAt: string;
  nodes: ServerNodeStatus[];
  playersOnline: number | null;
  playersMax: number | null;
  playersRegion: string | null;
  playersSample: string[];
}

interface ResolvedNode {
  ip: string;
  port: number;
}

interface DohAnswer {
  type: number;
  data: string;
}

interface DohResponse {
  Status?: number;
  Answer?: DohAnswer[];
}

interface RainStatusResponse {
  code?: number;
  online?: boolean;
  latency_ms?: number | null;
  players_online?: number | null;
  players_max?: number | null;
  players_sample?: Array<{ name?: string } | string> | null;
  message?: string;
}

const RAIN_API = 'https://rainapi.top/api/mc_server';
const STATUS_TTL_MS = 45_000;
const DNS_TTL_MS = 10 * 60_000;
const DNS_TIMEOUT_MS = 2_000;
const STATUS_TIMEOUT_MS = 4_000;
const RAIN_TIMEOUT_MS = 3_000;

const dohProviders = [
  (name: string, type: string) =>
    `https://dns.alidns.com/resolve?name=${encodeURIComponent(name)}&type=${type}`,
  (name: string, type: string) =>
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
  (name: string, type: string) =>
    `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`,
];

const dnsCache = new Map<string, { value: ResolvedNode | null; expiresAt: number }>();
let statusCache: { snapshot: ServerStatusSnapshot; expiresAt: number } | null = null;
let statusInFlight: Promise<ServerStatusSnapshot> | null = null;

async function fetchDoh(provider: (name: string, type: string) => string, name: string, type: string): Promise<DohResponse | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DNS_TIMEOUT_MS);
  try {
    const response = await fetch(provider(name, type), {
      headers: { accept: 'application/dns-json' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as DohResponse;
    return data.Status === 0 && data.Answer?.length ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveDns(name: string, type: 'SRV' | 'A'): Promise<DohResponse | null> {
  const race = await new Promise<DohResponse | null>((resolve) => {
    let pending = dohProviders.length;
    let settled = false;
    for (const provider of dohProviders) {
      void fetchDoh(provider, name, type)
        .then((result) => {
          if (!settled && result) {
            settled = true;
            resolve(result);
          }
        })
        .finally(() => {
          pending -= 1;
          if (pending === 0 && !settled) resolve(null);
        });
    }
  });
  if (race) return race;
  // A transient SERVFAIL from one resolver should not make a node disappear for a full cache window.
  return fetchDoh(dohProviders[0], name, type);
}

async function resolveNode(host: string): Promise<ResolvedNode | null> {
  const cached = dnsCache.get(host);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  let resolved: ResolvedNode | null = null;
  try {
    let target = host;
    let port = 25565;
    const srv = await resolveDns(`_minecraft._tcp.${host}`, 'SRV');
    const srvRecord = srv?.Answer?.find((answer) => answer.type === 33);
    if (srvRecord) {
      const parts = srvRecord.data.trim().split(/\s+/);
      const parsedPort = Number(parts[2]);
      const parsedTarget = parts[3]?.replace(/\.$/, '');
      if (Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 && parsedTarget) {
        port = parsedPort;
        target = parsedTarget;
      }
    }
    const a = await resolveDns(target, 'A');
    const aRecord = a?.Answer?.find((answer) => answer.type === 1 && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(answer.data));
    if (aRecord) resolved = { ip: aRecord.data, port };
  } catch {
    resolved = null;
  }

  const value = resolved ?? cached?.value ?? null;
  dnsCache.set(host, {
    value,
    expiresAt: Date.now() + (resolved ? DNS_TTL_MS : 15_000),
  });
  return value;
}

function normalizePlayers(sample: RainStatusResponse['players_sample']): string[] {
  if (!Array.isArray(sample)) return [];
  return sample
    .map((player) => (typeof player === 'string' ? player : player?.name ?? ''))
    .map((name) => name.trim().slice(0, 40))
    .filter((name) => name.length > 0)
    .slice(0, 20);
}

async function queryNode(node: SiteAddressSettings): Promise<ServerNodeStatus> {
  const base: ServerNodeStatus = {
    region: node.region,
    ...(node.note ? { note: node.note } : {}),
    state: 'unavailable',
    online: false,
    latencyMs: null,
    playersOnline: null,
    playersMax: null,
    playersSample: [],
  };
  const resolved = await resolveNode(node.host);
  if (!resolved) {
    return { ...base, state: 'unavailable' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STATUS_TIMEOUT_MS);
  try {
    const url = `${RAIN_API}?server=${encodeURIComponent(resolved.ip)}&port=${resolved.port}&timeout=${RAIN_TIMEOUT_MS}`;
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: controller.signal,
    });
    const data = (await response.json().catch(() => null)) as RainStatusResponse | null;
    if (!response.ok || !data) {
      return {
        ...base,
        state: 'unavailable',
      };
    }
    const online = Boolean(data.online);
    const latency =
      online && typeof data.latency_ms === 'number' && Number.isFinite(data.latency_ms)
        ? Math.round(data.latency_ms)
        : null;
    return {
      ...base,
      state: online ? 'online' : 'offline',
      online,
      latencyMs: latency,
      playersOnline:
        typeof data.players_online === 'number' && Number.isFinite(data.players_online)
          ? data.players_online
          : null,
      playersMax:
        typeof data.players_max === 'number' && Number.isFinite(data.players_max) ? data.players_max : null,
      playersSample: normalizePlayers(data.players_sample),
    };
  } catch {
    return base;
  } finally {
    clearTimeout(timer);
  }
}

async function buildSnapshot(addresses: SiteAddressSettings[]): Promise<ServerStatusSnapshot> {
  const nodes = await Promise.all(addresses.map((node) => queryNode(node)));
  const playersNode = nodes.find((node) => node.online && node.playersOnline != null) ?? null;
  return {
    checkedAt: new Date().toISOString(),
    nodes,
    playersOnline: playersNode?.playersOnline ?? null,
    playersMax: playersNode?.playersMax ?? null,
    playersRegion: playersNode?.region ?? null,
    playersSample: playersNode?.playersSample ?? [],
  };
}

export async function getServerStatus(addresses: SiteAddressSettings[]): Promise<ServerStatusSnapshot> {
  const now = Date.now();
  if (statusCache && statusCache.expiresAt > now) return statusCache.snapshot;
  if (statusInFlight) return statusInFlight;

  statusInFlight = buildSnapshot(addresses)
    .then((snapshot) => {
      statusCache = { snapshot, expiresAt: Date.now() + STATUS_TTL_MS };
      return snapshot;
    })
    .catch(() => {
      const nodes: ServerNodeStatus[] = addresses.map((node) => ({
        region: node.region,
        ...(node.note ? { note: node.note } : {}),
        state: 'unavailable',
        online: false,
        latencyMs: null,
        playersOnline: null,
        playersMax: null,
        playersSample: [],
      }));
      return {
        checkedAt: new Date().toISOString(),
        nodes,
        playersOnline: null,
        playersMax: null,
        playersRegion: null,
        playersSample: [],
      };
    })
    .finally(() => {
      statusInFlight = null;
    });

  return statusInFlight;
}
