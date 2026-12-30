import React from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import { formatDisplayDate, formatDisplayTime } from '@/lib/dateFormat';
import { timeAgo } from '@/lib/locationUtils';

function actionEmoji(action: string): string {
  const a = action.toLowerCase();
  if (a.includes('delete') || a.includes('removed')) return '🗑️';
  if (a.includes('re-split') || a.includes('split')) return '⚖️';
  if (a.includes('payment')) return '💸';
  if (a.includes('expense')) return '💰';
  if (a.includes('rsvp')) return '🙋';
  if (a.includes('photo')) return '📸';
  if (a.includes('event')) return '🧺';
  if (a.includes('poll')) return '📊';
  if (a.includes('group')) return '👥';
  if (a.includes('alert') || a.includes('ping')) return '📢';
  if (a.includes('member')) return '👤';
  if (a.includes('pin')) return '📌';
  if (a.includes('plan')) return '🗓️';
  if (a.includes('edit') || a.includes('update')) return '✏️';
  return '✅';
}

export default function ActivityLogScreen() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { db, syncing, refreshFromDrive } = useApp();

  const logs = [...(db.Activity_Log || [])].sort((a, b) =>
    String(b.created_at || '').localeCompare(String(a.created_at || ''))
  );

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[
        styles.container,
        { paddingBottom: Math.max(insets.bottom, 20) + 28 },
      ]}
      refreshControl={
        <RefreshControl refreshing={syncing} onRefresh={refreshFromDrive} tintColor={c.primary} />
      }
    >
      <Text style={[styles.subtitle, { color: c.textSecondary }]}>
        Recent edits, expenses, RSVPs, photos & deletions (pull down to refresh).
      </Text>

      {logs.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={{ fontSize: 36 }}>📋</Text>
          <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>
            No activity logged yet
          </Text>
          <Text style={{ color: c.textMuted, fontSize: 12, textAlign: 'center' }}>
            Once the updated Code.gs is deployed, every change will appear here automatically.
          </Text>
        </View>
      ) : (
        logs.map((item) => (
          <View
            key={item.id}
            style={[styles.rowCard, { backgroundColor: c.card, borderColor: c.border }]}
          >
            <Text style={{ fontSize: 22 }}>{actionEmoji(item.action)}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: c.text, fontSize: 14, fontWeight: '700' }}>
                {item.actor_name || 'Member'}{' '}
                <Text style={{ color: c.primary, fontWeight: '700' }}>{item.action}</Text>
              </Text>
              {item.details ? (
                <Text style={{ color: c.textSecondary, fontSize: 13 }}>{item.details}</Text>
              ) : null}
              <Text style={{ color: c.textMuted, fontSize: 11 }}>
                {item.created_at
                  ? `${timeAgo(item.created_at)} · ${formatDisplayDate(item.created_at)} ${formatDisplayTime(item.created_at)}`
                  : ''}
              </Text>
            </View>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10 },
  subtitle: { fontSize: 12, marginBottom: 4 },
  emptyCard: {
    padding: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
  },
});
