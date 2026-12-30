/**
 * Compare simple dotted version strings (e.g. "2.1" vs "2.2" or "2.1.0").
 * Returns true if `latest` is strictly newer than `current`.
 */
export function isNewerVersion(current: string, latest: string): boolean {
  const c = String(current || '').trim();
  const l = String(latest || '').trim();
  if (!l || l === c) return false;
  const cp = c.split('.').map((n) => parseInt(n, 10) || 0);
  const lp = l.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(cp.length, lp.length);
  for (let i = 0; i < len; i++) {
    const a = cp[i] ?? 0;
    const b = lp[i] ?? 0;
    if (b > a) return true;
    if (b < a) return false;
  }
  return false;
}

/**
 * Converts a Google Drive share link (`/file/d/<ID>/view`) into a direct download link
 * that bypasses the virus-scan warning page.
 */
export function normalizeApkDownloadUrl(rawUrl: string): string {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  const match = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return `https://drive.usercontent.google.com/download?id=${match[1]}&export=download&confirm=t`;
  }
  const idParam = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (url.includes('drive.google.com') && idParam && idParam[1]) {
    return `https://drive.usercontent.google.com/download?id=${idParam[1]}&export=download&confirm=t`;
  }
  return url;
}
