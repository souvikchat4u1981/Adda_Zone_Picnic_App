/**
 * Formats dates/times cleanly even when Google Sheets auto-converts them
 * into ISO UTC timestamps (e.g. `2027-01-02T18:30:00.000Z` or `1899-12-30T01:38:50.000Z`).
 */

export function formatDisplayDate(raw?: string | number | null): string {
  if (!raw) return 'TBD';
  const str = String(raw).trim();
  if (!str) return 'TBD';

  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return str;

  return parsed.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDisplayTime(raw?: string | number | null): string {
  if (!raw) return 'TBD';
  const str = String(raw).trim();
  if (!str) return 'TBD';

  // Already human readable like "07:00 AM"
  if (/^\d{1,2}:\d{2}\s*(AM|PM)$/i.test(str)) {
    return str.toUpperCase();
  }

  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return str;

  return parsed.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).toUpperCase();
}
