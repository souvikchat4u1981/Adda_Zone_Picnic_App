import type { DatabaseSnapshot, SyncConfig } from '@/types/models';

const GET_TIMEOUT_MS = 20000;
const POST_TIMEOUT_MS = 25000;
const UPLOAD_TIMEOUT_MS = 45000;

async function fetchWithTimeout(
  url: string,
  options: RequestInit | undefined,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Request timed out — Google Drive is slow right now. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function parseJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    throw new Error(`Server error (${res.status}). Please try again.`);
  }
  const text = await res.text();
  let json: { ok?: boolean; error?: string; data?: T };
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('Invalid response from Google Drive. Check your Apps Script URL.');
  }
  if (!json.ok) {
    throw new Error(json.error || 'Google Drive API error');
  }
  return json.data as T;
}

export async function pingDrive(config: SyncConfig): Promise<boolean> {
  const url = `${config.scriptUrl}?action=ping&apiKey=${encodeURIComponent(config.apiKey || '')}`;
  const res = await fetchWithTimeout(url, undefined, 10000);
  const data = await res.json();
  return Boolean(data.ok);
}

export async function fetchBootstrap(config: SyncConfig): Promise<DatabaseSnapshot> {
  const url = `${config.scriptUrl}?action=bootstrap&apiKey=${encodeURIComponent(config.apiKey || '')}`;
  const res = await fetchWithTimeout(url, undefined, GET_TIMEOUT_MS);
  return parseJson<DatabaseSnapshot>(res);
}

export async function postDriveAction<T = unknown>(
  config: SyncConfig,
  payload: Record<string, unknown>
): Promise<T> {
  const timeoutMs = payload.action === 'uploadPhoto' ? UPLOAD_TIMEOUT_MS : POST_TIMEOUT_MS;
  const res = await fetchWithTimeout(
    config.scriptUrl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight issues on web too
      body: JSON.stringify({ ...payload, apiKey: config.apiKey || '' }),
    },
    timeoutMs
  );
  return parseJson<T>(res);
}
