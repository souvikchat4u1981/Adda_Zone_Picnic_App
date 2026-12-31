import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EVENT_TYPE_META } from '@/constants/palette';
import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import { formatDisplayDate, formatDisplayTime } from '@/lib/dateFormat';
import { formatINR, getEffectiveHeads } from '@/lib/expenseEngine';

function formatSyncAge(iso?: string): string {
  if (!iso) return 'Drive Synced';
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 'Drive Synced';
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'Synced just now';
  if (min < 60) return `Synced ${min}m ago`;
  const hrs = Math.floor(min / 60);
  return `Synced ${hrs}h ago`;
}

export default function EventsHomeScreen() {
  const c = usePalette();
  const { db, currentUser, syncing, isConnected, activeWorkspace, refreshFromDrive } = useApp();

  const sortedPicnics = [...db.Picnics].sort((a, b) =>
    (b.event_date || '').localeCompare(a.event_date || '')
  );
  const activePicnic = sortedPicnics.find((p) => p.status !== 'completed') ?? sortedPicnics[0];
  const otherPicnics = sortedPicnics.filter((p) => p.id !== activePicnic?.id);
  const broadcasts = db.Reminders.filter((r) => r.is_broadcast).slice(0, 2);

  const getStats = (picnicId: string, kidRatio: number) => {
    const rsvps = db.RSVPs.filter((r) => r.picnic_id === picnicId && r.status === 'going');
    const adults = rsvps.reduce((a, r) => a + r.adults_count + r.guests_count, 0);
    const kids = rsvps.reduce((a, r) => a + r.kids_count, 0);
    const effective = rsvps.reduce((a, r) => a + getEffectiveHeads(r, kidRatio), 0);
    const spent = db.Expenses.filter((e) => e.picnic_id === picnicId).reduce(
      (a, e) => a + Number(e.total_amount || 0),
      0
    );
    return { families: rsvps.length, adults, kids, effective, spent };
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: c.bg }]}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl refreshing={syncing} onRefresh={refreshFromDrive} tintColor={c.primary} />
        }
      >
        {/* Top Header */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.brand, { color: c.text }]}>Adda Zone</Text>
            <Text style={{ color: c.textMuted, fontSize: 13 }}>
              Hi {currentUser?.name ?? 'Friend'} · {isConnected ? (syncing ? 'Syncing…' : formatSyncAge(activeWorkspace.lastSyncedAt)) : 'Demo Mode'}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/picnic/new')}
            style={({ pressed }) => [
              styles.newBtn,
              { backgroundColor: c.primary, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Ionicons name="add" size={18} color={c.primaryText} />
            <Text style={{ color: c.primaryText, fontWeight: '700', fontSize: 14 }}>New Plan</Text>
          </Pressable>
        </View>

        {/* Active Broadcast / Call Everyone Banner */}
        {broadcasts.length > 0 && (
          <Pressable
            onPress={() => {
              const b = broadcasts[0];
              if (b.picnic_id) {
                router.push(`/picnic/${b.picnic_id}/reminders`);
              } else if (b.group_id) {
                router.push(`/group/${b.group_id}` as never);
              }
            }}
            style={[styles.alertCard, { backgroundColor: c.amberSoft, borderColor: c.amber }]}
          >
            <Text style={{ fontSize: 20 }}>📢</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.amber, fontWeight: '700', fontSize: 13 }}>
                {broadcasts[0].title}
              </Text>
              <Text style={{ color: c.text, fontSize: 13 }} numberOfLines={2}>
                {broadcasts[0].message}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.amber} />
          </Pressable>
        )}

        {/* Active Picnic Hero Card */}
        {activePicnic ? (
          (() => {
            const meta = EVENT_TYPE_META[activePicnic.event_type] ?? EVENT_TYPE_META.picnic;
            const st = getStats(activePicnic.id, activePicnic.kid_share_ratio);
            return (
              <Pressable
                onPress={() => router.push(`/picnic/${activePicnic.id}`)}
                style={({ pressed }) => [
                  styles.heroCard,
                  { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.94 : 1 },
                ]}
              >
                {activePicnic.cover_url ? (
                  <Image
                    source={{ uri: activePicnic.cover_url }}
                    style={styles.heroCover}
                    contentFit="cover"
                  />
                ) : (
                  <View style={[styles.heroCoverPlaceholder, { backgroundColor: c.primarySoft }]}>
                    <Text style={{ fontSize: 48 }}>{meta.emoji}</Text>
                    <Text style={{ color: c.primary, fontWeight: '700', fontSize: 13 }}>
                      Tap to open & upload cover photo
                    </Text>
                  </View>
                )}

                <View style={styles.heroBody}>
                  <View style={styles.pillRow}>
                    <View style={[styles.pill, { backgroundColor: c.primarySoft }]}>
                      <Text style={{ color: c.primary, fontWeight: '700', fontSize: 11 }}>
                        {meta.emoji} {meta.label.toUpperCase()} · {activePicnic.year}
                      </Text>
                    </View>
                    <View style={[styles.pill, { backgroundColor: c.greenSoft }]}>
                      <Text style={{ color: c.green, fontWeight: '700', fontSize: 11 }}>
                        {activePicnic.status.toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  <Text style={[styles.heroTitle, { color: c.text }]}>{activePicnic.title}</Text>
                  <Text style={{ color: c.textSecondary, fontSize: 13 }}>
                    📅 {formatDisplayDate(activePicnic.event_date)} · ⏰ {formatDisplayTime(activePicnic.meet_time)}
                  </Text>
                  <Text style={{ color: c.textSecondary, fontSize: 13 }}>
                    📍 {activePicnic.spot_name || 'Spot to be decided'}
                  </Text>

                  <View style={[styles.statsRow, { borderTopColor: c.border }]}>
                    <View style={styles.statBox}>
                      <Text style={[styles.statVal, { color: c.text }]}>{st.families}</Text>
                      <Text style={[styles.statLbl, { color: c.textMuted }]}>Families</Text>
                    </View>
                    <View style={styles.statBox}>
                      <Text style={[styles.statVal, { color: c.text }]}>
                        {st.adults}+{st.kids}k
                      </Text>
                      <Text style={[styles.statLbl, { color: c.textMuted }]}>Heads</Text>
                    </View>
                    <View style={styles.statBox}>
                      <Text style={[styles.statVal, { color: c.primary }]}>{formatINR(st.spent)}</Text>
                      <Text style={[styles.statLbl, { color: c.textMuted }]}>Total Spend</Text>
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          })()
        ) : (
          <View style={[styles.emptyCard, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={{ fontSize: 40 }}>🧺</Text>
            <Text style={[styles.sectionTitle, { color: c.text }]}>No plans yet</Text>
            <Text style={{ color: c.textMuted, textAlign: 'center' }}>
              Create your first picnic, dinner, trip, or adda plan!
            </Text>
          </View>
        )}

        {/* Past & Other Plans */}
        {otherPicnics.length > 0 && (
          <View style={{ gap: 10 }}>
            <Text style={[styles.sectionTitle, { color: c.text }]}>Past & Other Plans</Text>
            {otherPicnics.map((p) => {
              const meta = EVENT_TYPE_META[p.event_type] ?? EVENT_TYPE_META.other;
              const st = getStats(p.id, p.kid_share_ratio);
              return (
                <Pressable
                  key={p.id}
                  onPress={() => router.push(`/picnic/${p.id}`)}
                  style={({ pressed }) => [
                    styles.listCard,
                    { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.9 : 1 },
                  ]}
                >
                  <View style={[styles.listIcon, { backgroundColor: c.cardMuted }]}>
                    <Text style={{ fontSize: 24 }}>{meta.emoji}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{p.title}</Text>
                    <Text style={{ color: c.textMuted, fontSize: 12 }}>
                      {formatDisplayDate(p.event_date)} · {p.spot_name || meta.label}
                    </Text>
                    <Text style={{ color: c.textSecondary, fontSize: 12 }}>
                      {st.families} families · {formatINR(st.spent)}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 16, gap: 16, paddingBottom: 32 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { fontSize: 26, fontWeight: '800' },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
  },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  heroCard: { borderRadius: 20, overflow: 'hidden', borderWidth: 1 },
  heroCover: { width: '100%', height: 185 },
  heroCoverPlaceholder: {
    width: '100%',
    height: 155,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroBody: { padding: 16, gap: 6 },
  pillRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  heroTitle: { fontSize: 22, fontWeight: '800' },
  statsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    marginTop: 10,
    paddingTop: 12,
  },
  statBox: { flex: 1, alignItems: 'center' },
  statVal: { fontSize: 16, fontWeight: '800' },
  statLbl: { fontSize: 11, fontWeight: '600' },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  listCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  listIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  emptyCard: { padding: 28, borderRadius: 18, borderWidth: 1, alignItems: 'center', gap: 8 },
});
