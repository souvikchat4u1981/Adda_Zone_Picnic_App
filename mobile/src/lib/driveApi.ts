import type { DatabaseSnapshot, SyncConfig } from '@/types/models';

async function parseJson<T>(res: Response): Promise<T> {
  const json = await res.json();
  if (!json.ok) {
    throw new Error(json.error || 'Google Drive API error');
  }
  return json.data as T;
}

export async function pingDrive(config: SyncConfig): Promise<boolean> {
  const url = `${config.scriptUrl}?action=ping&apiKey=${encodeURIComponent(config.apiKey || '')}`;
  const res = await fetch(url);
  const data = await res.json();
  return Boolean(data.ok);
}

export async function fetchBootstrap(config: SyncConfig): Promise<DatabaseSnapshot> {
  const url = `${config.scriptUrl}?action=bootstrap&apiKey=${encodeURIComponent(config.apiKey || '')}`;
  const res = await fetch(url);
  return parseJson<DatabaseSnapshot>(res);
}

export async function postDriveAction<T = unknown>(
  config: SyncConfig,
  payload: Record<string, unknown>
): Promise<T> {
  const res = await fetch(config.scriptUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight issues on web too
    body: JSON.stringify({ ...payload, apiKey: config.apiKey || '' }),
  });
  return parseJson<T>(res);
}
