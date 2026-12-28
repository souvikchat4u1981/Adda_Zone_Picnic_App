import { EventType } from '@/types/models';

export const Palette = {
  light: {
    bg: '#F8F7F4',
    card: '#FFFFFF',
    cardMuted: '#F1EFEA',
    border: '#E6E2DA',
    text: '#1C1917',
    textSecondary: '#57534E',
    textMuted: '#78716C',
    primary: '#EA580C',
    primarySoft: '#FFEDD5',
    primaryText: '#FFFFFF',
    green: '#15803D',
    greenSoft: '#DCFCE7',
    amber: '#B45309',
    amberSoft: '#FEF3C7',
    red: '#DC2626',
    redSoft: '#FEE2E2',
    blue: '#2563EB',
    blueSoft: '#DBEAFE',
    tabBar: '#FFFFFF',
  },
  dark: {
    bg: '#111110',
    card: '#1C1B19',
    cardMuted: '#262421',
    border: '#32302C',
    text: '#FAFAF9',
    textSecondary: '#D6D3D1',
    textMuted: '#A8A29E',
    primary: '#F97316',
    primarySoft: '#431407',
    primaryText: '#FFFFFF',
    green: '#22C55E',
    greenSoft: '#052E16',
    amber: '#F59E0B',
    amberSoft: '#451A03',
    red: '#EF4444',
    redSoft: '#450A0A',
    blue: '#60A5FA',
    blueSoft: '#172554',
    tabBar: '#171614',
  },
} as const;

export const EVENT_TYPE_META: Record<EventType, { label: string; emoji: string }> = {
  picnic: { label: 'Picnic', emoji: '🧺' },
  trip: { label: 'Day Trip', emoji: '🚗' },
  dinner: { label: 'Dinner / Adda', emoji: '🍽️' },
  movie: { label: 'Movie', emoji: '🎬' },
  sports: { label: 'Cricket / Sports', emoji: '🏏' },
  birthday: { label: 'Birthday', emoji: '🎂' },
  adda: { label: 'Adda', emoji: '☕' },
  other: { label: 'Other', emoji: '✨' },
};

export const EXPENSE_CATEGORIES = [
  'Food',
  'Transport',
  'Spot Booking',
  'Drinks',
  'Snacks',
  'Other',
] as const;

export const ACTIVITY_CATEGORIES = [
  { key: 'travel', label: 'Travel', emoji: '🚌' },
  { key: 'food', label: 'Food', emoji: '🍛' },
  { key: 'game', label: 'Game', emoji: '🏏' },
  { key: 'task', label: 'Task', emoji: '✅' },
  { key: 'other', label: 'Other', emoji: '⭐' },
] as const;
