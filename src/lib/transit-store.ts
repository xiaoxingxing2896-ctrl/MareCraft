import type { AuthUser } from './auth/types';
import { runtimeEnv } from './env';
import {
  demoTransitDocument,
  validateTransitDocument,
  type TransitDocument,
} from './transit-schema';

export interface TransitStored {
  document: TransitDocument;
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

interface TransitRow {
  data_json: string;
  version: number;
  updated_at: string;
  updated_by_username: string | null;
}

async function readRow(): Promise<TransitRow | null> {
  return runtimeEnv.DB.prepare(
    `SELECT d.data_json, d.version, d.updated_at, u.username AS updated_by_username
     FROM transit_documents d
     LEFT JOIN users u ON u.id = d.updated_by
     WHERE d.id = 1`,
  ).first<TransitRow>();
}

function parseRow(row: TransitRow): TransitStored {
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.data_json);
  } catch {
    throw new Error('Stored transit document is not valid JSON.');
  }
  const validation = validateTransitDocument(parsed);
  if (!validation.value) {
    throw new Error(`Stored transit document is invalid: ${validation.errors.join('; ')}`);
  }
  return {
    document: validation.value,
    version: row.version,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by_username,
  };
}

export async function getTransitDocument(): Promise<TransitStored> {
  const row = await readRow();
  if (!row) {
    return {
      document: demoTransitDocument,
      version: 0,
      updatedAt: null,
      updatedBy: null,
    };
  }
  return parseRow(row);
}

export type TransitSaveResult =
  | {
      status: 'ok';
      stored: TransitStored;
    }
  | {
      status: 'invalid';
      errors: string[];
    }
  | {
      status: 'conflict';
      currentVersion: number;
      stored: TransitStored;
    };

export async function saveTransitDocument(
  input: { version: number; data: unknown },
  user: AuthUser,
): Promise<TransitSaveResult> {
  const validation = validateTransitDocument(input.data);
  if (!validation.value) return { status: 'invalid', errors: validation.errors };
  const dataJson = JSON.stringify(validation.value);
  const now = new Date().toISOString();
  const current = await readRow();

  if (!current) {
    if (input.version !== 0) {
      return { status: 'conflict', currentVersion: 0, stored: await getTransitDocument() };
    }
    try {
      await runtimeEnv.DB.prepare(
        `INSERT INTO transit_documents (id, data_json, version, updated_by, updated_at)
         VALUES (1, ?, 1, ?, ?)`,
      )
        .bind(dataJson, user.id, now)
        .run();
    } catch (error) {
      console.error('Transit initial save conflicted', error);
      return { status: 'conflict', currentVersion: 0, stored: await getTransitDocument() };
    }
    return {
      status: 'ok',
      stored: { document: validation.value, version: 1, updatedAt: now, updatedBy: user.username },
    };
  }

  if (input.version !== current.version) {
    return { status: 'conflict', currentVersion: current.version, stored: parseRow(current) };
  }

  const result = await runtimeEnv.DB.prepare(
    `UPDATE transit_documents
     SET data_json = ?, version = version + 1, updated_by = ?, updated_at = ?
     WHERE id = 1 AND version = ?`,
  )
    .bind(dataJson, user.id, now, input.version)
    .run();
  if (!result.meta.changes) {
    const latest = await readRow();
    return {
      status: 'conflict',
      currentVersion: latest?.version ?? input.version,
      stored: latest ? parseRow(latest) : await getTransitDocument(),
    };
  }
  return {
    status: 'ok',
    stored: { document: validation.value, version: input.version + 1, updatedAt: now, updatedBy: user.username },
  };
}

