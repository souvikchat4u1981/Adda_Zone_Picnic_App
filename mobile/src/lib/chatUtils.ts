const LIGHT_SENDER_COLORS = [
  '#0284C7',
  '#B45309',
  '#7C3AED',
  '#0F766E',
  '#BE185D',
  '#15803D',
  '#C2410C',
  '#4338CA',
];

const DARK_SENDER_COLORS = [
  '#38BDF8',
  '#FBBF24',
  '#C084FC',
  '#2DD4BF',
  '#F472B6',
  '#4ADE80',
  '#FB923C',
  '#818CF8',
];

export function getSenderColor(userId: string, isDark: boolean): string {
  const palette = isDark ? DARK_SENDER_COLORS : LIGHT_SENDER_COLORS;
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  }
  return palette[Math.abs(hash) % palette.length];
}

export function getChatDateKey(iso: string): string {
  if (!iso) return 'unknown';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatChatDayLabel(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const todayKey = getChatDateKey(now.toISOString());
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const yestKey = getChatDateKey(yest.toISOString());
  const key = getChatDateKey(iso);
  if (key === todayKey) return 'Today';
  if (key === yestKey) return 'Yesterday';
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function formatChatTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export interface ChatTheme {
  wallpaper: string;
  outBubble: string;
  inBubble: string;
  outText: string;
  inText: string;
  metaText: string;
  dayPillBg: string;
  dayPillText: string;
  quoteBg: string;
  accent: string;
  sendBg: string;
  tickColor: string;
  composerBg: string;
  inputBg: string;
}

export function getChatTheme(isDark: boolean): ChatTheme {
  if (isDark) {
    return {
      wallpaper: '#0B141A',
      outBubble: '#005C4B',
      inBubble: '#202C33',
      outText: '#E9EDEF',
      inText: '#E9EDEF',
      metaText: 'rgba(233,237,239,0.65)',
      dayPillBg: '#182229',
      dayPillText: '#8696A0',
      quoteBg: 'rgba(0,0,0,0.22)',
      accent: '#00A884',
      sendBg: '#00A884',
      tickColor: '#53BDEB',
      composerBg: '#1F2C34',
      inputBg: '#2A3942',
    };
  }
  return {
    wallpaper: '#EFEAE2',
    outBubble: '#D9FDD3',
    inBubble: '#FFFFFF',
    outText: '#111B21',
    inText: '#111B21',
    metaText: '#667781',
    dayPillBg: '#E1F2FB',
    dayPillText: '#4B5E6B',
    quoteBg: 'rgba(0,0,0,0.05)',
    accent: '#008069',
    sendBg: '#00A884',
    tickColor: '#53BDEB',
    composerBg: '#F0F2F5',
    inputBg: '#FFFFFF',
  };
}
