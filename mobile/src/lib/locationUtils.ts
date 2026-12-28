import * as Location from 'expo-location';
import { Linking } from 'react-native';

export interface GeoFix {
  lat: number;
  lng: number;
  accuracy: number;
}

export async function getCurrentLocationFix(): Promise<GeoFix> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') {
    throw new Error('Location permission is required to share your live position.');
  }
  const pos = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    accuracy: Math.round(pos.coords.accuracy ?? 0),
  };
}

export function openInMaps(lat: number, lng: number, label?: string) {
  const q = encodeURIComponent(label || `${lat},${lng}`);
  const url = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}&query_place_id=${q}`;
  Linking.openURL(url);
}

export function callPhone(phone: string | number) {
  const cleaned = String(phone ?? '').replace(/[^\d+]/g, '');
  if (!cleaned) return;
  Linking.openURL(`tel:${cleaned}`);
}

export function openWhatsApp(phone: string | number, text?: string) {
  let digits = String(phone ?? '').replace(/\D/g, '');
  if (!digits) return;
  if (digits.length === 10) digits = `91${digits}`;
  const msg = text ? `?text=${encodeURIComponent(text)}` : '';
  Linking.openURL(`https://wa.me/${digits}${msg}`);
}

export function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}
