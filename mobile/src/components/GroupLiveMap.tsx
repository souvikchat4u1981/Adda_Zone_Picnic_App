import React, { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { usePalette } from '@/hooks/usePalette';

export interface MapPin {
  id: string;
  name: string;
  lat: number;
  lng: number;
  status?: string;
  updatedLabel?: string;
  isMe?: boolean;
  color?: string;
}

interface GroupLiveMapProps {
  pins: MapPin[];
  height?: number;
}

function buildLeafletHtml(pins: MapPin[]): string {
  const safePins = JSON.stringify(pins);
  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #f1efea; font-family: system-ui, -apple-system, sans-serif; }
    .pin-wrap { display: flex; flex-direction: column; align-items: center; transform: translate(-50%, -100%); }
    .pin-dot { width: 32px; height: 32px; border-radius: 999px; color: #fff; font-weight: 800; font-size: 13px; display: flex; align-items: center; justify-content: center; border: 2.5px solid #fff; box-shadow: 0 2px 8px rgba(0,0,0,0.3); }
    .pin-label { margin-top: 2px; background: rgba(28,25,23,0.88); color: #fff; font-size: 10px; font-weight: 700; padding: 1px 6px; border-radius: 999px; white-space: nowrap; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    const pins = ${safePins};
    const defaultCenter = [22.5726, 88.3639]; // Kolkata fallback
    const map = L.map('map', { zoomControl: true }).setView(defaultCenter, 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);

    const bounds = [];
    pins.forEach((p) => {
      if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return;
      const color = p.color || (p.isMe ? '#EA580C' : '#15803D');
      const initial = (p.name || 'F').slice(0, 1).toUpperCase();
      const icon = L.divIcon({
        className: '',
        html: '<div class="pin-wrap"><div class="pin-dot" style="background:' + color + '">' + initial + '</div><div class="pin-label">' + p.name + '</div></div>',
        iconSize: [0, 0]
      });
      const marker = L.marker([p.lat, p.lng], { icon }).addTo(map);
      const popup = '<b>' + p.name + '</b>' +
        (p.status ? '<br/>' + p.status : '') +
        (p.updatedLabel ? '<br/><small style="color:#666">' + p.updatedLabel + '</small>' : '');
      marker.bindPopup(popup);
      bounds.push([p.lat, p.lng]);
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [46, 46], maxZoom: 15 });
    }
  </script>
</body>
</html>`;
}

export function GroupLiveMap({ pins, height = 290 }: GroupLiveMapProps) {
  const c = usePalette();
  const html = useMemo(() => buildLeafletHtml(pins), [pins]);

  if (pins.length === 0) {
    return (
      <View
        style={[
          styles.empty,
          { height: 150, backgroundColor: c.cardMuted, borderColor: c.border },
        ]}
      >
        <Text style={{ fontSize: 28 }}>🗺️</Text>
        <Text style={{ color: c.textSecondary, fontWeight: '600', fontSize: 13 }}>
          No active live pins to display on the map yet.
        </Text>
      </View>
    );
  }

  if (Platform.OS === 'web') {
    return (
      <View
        style={[
          styles.empty,
          { height: 150, backgroundColor: c.cardMuted, borderColor: c.border },
        ]}
      >
        <Text style={{ color: c.textSecondary, fontWeight: '600', fontSize: 13, textAlign: 'center' }}>
          Shared live map shows all {pins.length} pins together on Android/iOS Expo Go & APK.
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { height, borderColor: c.border }]}>
      <WebView
        originWhitelist={['*']}
        source={{ html }}
        style={{ flex: 1 }}
        javaScriptEnabled
        domStorageEnabled
        startInLoadingState
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
  },
  empty: {
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 16,
  },
});
