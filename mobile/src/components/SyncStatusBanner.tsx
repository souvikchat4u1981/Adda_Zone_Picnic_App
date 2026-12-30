import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';

export function SyncStatusBanner() {
  const { syncStatus, syncPendingCount, lastError } = useApp();
  const c = usePalette();
  const insets = useSafeAreaInsets();

  if (syncStatus === 'idle') return null;

  const isSyncing = syncStatus === 'syncing';
  const isError = syncStatus === 'error';
  const bg = isError ? c.red : isSyncing ? c.primary : c.green;
  const label = isError
    ? lastError || 'Sync failed — saved locally'
    : isSyncing
      ? syncPendingCount > 1
        ? `Saving ${syncPendingCount} updates…`
        : 'Saving…'
      : 'Saved ✓';

  return (
    <View
      pointerEvents="none"
      style={[
        styles.wrap,
        { top: Math.max(insets.top, 8) + 4 },
      ]}
    >
      <View style={[styles.pill, { backgroundColor: bg }]}>
        {isSyncing ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
        <Text numberOfLines={1} style={styles.text}>
          {label}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 9999,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5,
    maxWidth: '88%',
  },
  text: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
