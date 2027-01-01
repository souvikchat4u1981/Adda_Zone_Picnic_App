import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EVENT_TYPE_META } from '@/constants/palette';
import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import { formatDisplayDate, formatDisplayTime } from '@/lib/dateFormat';
import { formatINR, getEffectiveHeads } from '@/lib/expenseEngine';
import { pickAndCompressImage } from '@/lib/imageUtils';
import type { RsvpStatus } from '@/types/models';

export default function PicnicDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { db, currentUser, syncing, refreshFromDrive, saveRsvp, uploadPhoto, updatePicnic, deletePicnic } = useApp();
  const [uploadingCover, setUploadingCover] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);

  const picnic = db.Picnics.find((p) => p.id === id);
  if (!picnic) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: c.bg }}>
        <Text style={{ color: c.text }}>Plan not found.</Text>
      </View>
    );
  }

  const meta = EVENT_TYPE_META[picnic.event_type] ?? EVENT_TYPE_META.picnic;
  const rsvps = db.RSVPs.filter((r) => r.picnic_id === picnic.id);
  const myRsvp = rsvps.find((r) => r.user_id === currentUser?.id);
  const goingRsvps = rsvps.filter((r) => r.status === 'going');
  const totalAdults = goingRsvps.reduce((a, r) => a + r.adults_count + r.guests_count, 0);
  const totalKids = goingRsvps.reduce((a, r) => a + r.kids_count, 0);
  const effectiveHeads = goingRsvps.reduce((a, r) => a + getEffectiveHeads(r, picnic.kid_share_ratio), 0);
  const totalSpent = db.Expenses.filter((e) => e.picnic_id === picnic.id).reduce(
    (a, e) => a + Number(e.total_amount || 0),
    0
  );
  const photoCount = db.Photos.filter((p) => p.picnic_id === picnic.id && p.type !== 'chat').length;
  const activityCount = db.Activities.filter((a) => a.picnic_id === picnic.id).length;
  const msgCount = db.Messages.filter((m) => m.picnic_id === picnic.id).length;

  const myStatus: RsvpStatus = myRsvp?.status ?? 'maybe';
  const myAdults = myRsvp?.adults_count ?? currentUser?.default_adults ?? 1;
  const myKids = myRsvp?.kids_count ?? currentUser?.default_kids ?? 0;

  const handleRsvpUpdate = async (patch: Partial<{ status: RsvpStatus; adults_count: number; kids_count: number }>) => {
    if (!currentUser) return;
    Haptics.selectionAsync().catch(() => {});
    await saveRsvp({
      picnic_id: picnic.id,
      user_id: currentUser.id,
      status: patch.status ?? myStatus,
      adults_count: Math.max(0, patch.adults_count ?? myAdults),
      kids_count: Math.max(0, patch.kids_count ?? myKids),
      guests_count: myRsvp?.guests_count ?? 0,
    });
  };

  const handleChangeCover = async () => {
    try {
      const img = await pickAndCompressImage({ maxWidth: 1280, quality: 0.7, prefix: 'cover' });
      if (!img) return;
      setUploadingCover(true);
      await uploadPhoto({
        picnic_id: picnic.id,
        type: 'cover',
        base64: img.base64,
        localUri: img.uri,
        fileName: img.fileName,
        mimeType: img.mimeType,
        caption: 'Cover',
      });
    } catch (err) {
      Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setUploadingCover(false);
    }
  };

  const cycleKidRatio = async () => {
    Haptics.selectionAsync().catch(() => {});
    const next = picnic.kid_share_ratio === 0 ? 0.5 : picnic.kid_share_ratio === 0.5 ? 1 : 0;
    await updatePicnic(picnic.id, { kid_share_ratio: next });
  };

  const activeLocCount = (db.Live_Locations || []).filter((l) => l.is_sharing).length;

  const quickNav = [
    { label: 'Expenses', sub: formatINR(totalSpent), icon: 'wallet-outline', path: `/picnic/${picnic.id}/expenses`, color: c.primary },
    { label: 'Live Map', sub: `${activeLocCount} sharing`, icon: 'locate-outline', path: `/picnic/${picnic.id}/live-map`, color: c.green },
    { label: 'Schedule', sub: `${activityCount} items`, icon: 'list-outline', path: `/picnic/${picnic.id}/activities`, color: c.blue },
    { label: 'Call All', sub: 'Alerts & WA', icon: 'megaphone-outline', path: `/picnic/${picnic.id}/reminders`, color: c.amber },
    { label: 'Gallery', sub: `${photoCount} photos`, icon: 'images-outline', path: `/picnic/${picnic.id}/gallery`, color: c.green },
    { label: 'Chat', sub: `${msgCount} msgs`, icon: 'chatbubbles-outline', path: `/picnic/${picnic.id}/chat`, color: c.primary },
  ] as const;

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[styles.container, { paddingBottom: Math.max(insets.bottom, 20) + 28 }]}
      refreshControl={
        <RefreshControl refreshing={syncing} onRefresh={refreshFromDrive} tintColor={c.primary} />
      }
    >
      {/* Cover Banner */}
      <View style={[styles.coverCard, { backgroundColor: c.card, borderColor: c.border }]}>
        {picnic.cover_url ? (
          <Image source={{ uri: picnic.cover_url }} style={styles.coverImg} contentFit="cover" />
        ) : (
          <View style={[styles.coverPlaceholder, { backgroundColor: c.primarySoft }]}>
            <Text style={{ fontSize: 48 }}>{meta.emoji}</Text>
          </View>
        )}
        <Pressable
          onPress={handleChangeCover}
          style={[styles.coverBtn, { backgroundColor: 'rgba(0,0,0,0.62)' }]}
        >
          <Ionicons name="camera-outline" size={16} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>
            {uploadingCover ? 'Uploading...' : 'Cover'}
          </Text>
        </Pressable>

        <View style={{ padding: 16, gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text style={[styles.title, { color: c.text }]}>{picnic.title}</Text>
            {picnic.status === 'completed' && (
              <View style={{ backgroundColor: c.cardMuted, borderWidth: 1, borderColor: c.border, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 }}>
                <Text style={{ color: c.textSecondary, fontSize: 10.5, fontWeight: '800' }}>🔒 CLOSED</Text>
              </View>
            )}
          </View>
          <Text style={{ color: c.textSecondary, fontSize: 13 }}>
            📅 {formatDisplayDate(picnic.event_date)} · ⏰ {formatDisplayTime(picnic.meet_time)}
          </Text>
          <View style={styles.rowBetween}>
            <Text style={{ color: c.textSecondary, fontSize: 13, flex: 1 }}>
              📍 {picnic.spot_name || 'Spot TBD'}
            </Text>
            {picnic.map_url ? (
              <Pressable onPress={() => Linking.openURL(picnic.map_url)}>
                <Text style={{ color: c.blue, fontWeight: '700', fontSize: 13 }}>Open Map ↗</Text>
              </Pressable>
            ) : null}
          </View>
          {picnic.notes ? (
            <Text style={{ color: c.textMuted, fontSize: 13, marginTop: 4 }}>{picnic.notes}</Text>
          ) : null}

          <View style={styles.rowBetween}>
            <Pressable
              onPress={cycleKidRatio}
              style={[styles.ratioPill, { backgroundColor: c.greenSoft }]}
            >
              <Text style={{ color: c.green, fontWeight: '700', fontSize: 12 }}>
                Kids Share: {picnic.kid_share_ratio === 0 ? 'Free (0x)' : `${picnic.kid_share_ratio}x`} (tap)
              </Text>
            </Pressable>
            <Pressable
              onPress={() => router.push(`/picnic/new?editId=${picnic.id}` as never)}
              style={[styles.ratioPill, { backgroundColor: c.blueSoft }]}
            >
              <Text style={{ color: c.blue, fontWeight: '700', fontSize: 12 }}>
                ✏️ Edit Event
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Quick Action Grid */}
      <View style={styles.navGrid}>
        {quickNav.map((item) => (
          <Pressable
            key={item.label}
            onPress={() => router.push(item.path)}
            style={({ pressed }) => [
              styles.navTile,
              { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <Ionicons name={item.icon} size={22} color={item.color} />
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>{item.label}</Text>
            <Text style={{ color: c.textMuted, fontSize: 11 }}>{item.sub}</Text>
          </Pressable>
        ))}
      </View>

      {/* My RSVP & Family Headcount */}
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>My RSVP & Family Heads</Text>
        <View style={styles.row}>
          {(['going', 'maybe', 'not_going'] as RsvpStatus[]).map((st) => {
            const active = myStatus === st;
            const bg = active
              ? st === 'going'
                ? c.greenSoft
                : st === 'maybe'
                  ? c.amberSoft
                  : c.redSoft
              : c.cardMuted;
            const fg = active
              ? st === 'going'
                ? c.green
                : st === 'maybe'
                  ? c.amber
                  : c.red
              : c.textSecondary;
            return (
              <Pressable
                key={st}
                onPress={() => handleRsvpUpdate({ status: st })}
                style={[styles.rsvpChip, { backgroundColor: bg, borderColor: active ? fg : c.border }]}
              >
                <Text style={{ color: fg, fontWeight: '700', fontSize: 13 }}>
                  {st === 'going' ? 'Going' : st === 'maybe' ? 'Maybe' : 'Skip'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.row}>
          <View style={[styles.counterBox, { backgroundColor: c.cardMuted }]}>
            <Text style={{ color: c.textSecondary, fontSize: 12, fontWeight: '600' }}>Adults</Text>
            <View style={styles.counterControls}>
              <Pressable onPress={() => handleRsvpUpdate({ adults_count: myAdults - 1 })} style={styles.stepBtn}>
                <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>−</Text>
              </Pressable>
              <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>{myAdults}</Text>
              <Pressable onPress={() => handleRsvpUpdate({ adults_count: myAdults + 1 })} style={styles.stepBtn}>
                <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>+</Text>
              </Pressable>
            </View>
          </View>
          <View style={[styles.counterBox, { backgroundColor: c.cardMuted }]}>
            <Text style={{ color: c.textSecondary, fontSize: 12, fontWeight: '600' }}>Kids</Text>
            <View style={styles.counterControls}>
              <Pressable onPress={() => handleRsvpUpdate({ kids_count: myKids - 1 })} style={styles.stepBtn}>
                <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>−</Text>
              </Pressable>
              <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>{myKids}</Text>
              <Pressable onPress={() => handleRsvpUpdate({ kids_count: myKids + 1 })} style={styles.stepBtn}>
                <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>+</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>

      {/* Group Headcount Summary — Tap any row to edit their RSVP & headcount */}
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>
          Who Is Coming ({goingRsvps.length} Families)
        </Text>
        <Text style={{ color: c.textSecondary, fontSize: 13 }}>
          Total Confirmed: {totalAdults} Adults + {totalKids} Kids ={' '}
          <Text style={{ color: c.primary, fontWeight: '800' }}>{effectiveHeads} Payable Heads</Text>
        </Text>
        <Text style={{ color: c.textMuted, fontSize: 11 }}>
          Tap any family below to edit their status or headcount.
        </Text>
        {db.Users.map((u) => {
          const r = rsvps.find((x) => x.user_id === u.id);
          const status: RsvpStatus | 'pending' = r?.status ?? 'pending';
          const adultsVal = r?.adults_count ?? u.default_adults ?? 1;
          const kidsVal = r?.kids_count ?? u.default_kids ?? 0;
          const badgeColor =
            status === 'going' ? c.green : status === 'maybe' ? c.amber : status === 'not_going' ? c.red : c.textMuted;
          const isEditing = editingUserId === u.id;

          const updateMemberRsvp = async (
            patch: Partial<{ status: RsvpStatus; adults_count: number; kids_count: number }>
          ) => {
            await saveRsvp({
              picnic_id: picnic.id,
              user_id: u.id,
              status: patch.status ?? (status === 'pending' ? 'going' : status),
              adults_count: Math.max(0, patch.adults_count ?? adultsVal),
              kids_count: Math.max(0, patch.kids_count ?? kidsVal),
              guests_count: r?.guests_count ?? 0,
            });
          };

          return (
            <View key={u.id} style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: 10, gap: 8 }}>
              <Pressable
                onPress={() => setEditingUserId(isEditing ? null : u.id)}
                style={{ flexDirection: 'row', alignItems: 'center' }}
              >
                <Text style={{ color: c.text, fontWeight: '600', flex: 1 }}>
                  {u.family_name || u.name}
                </Text>
                <Text style={{ color: c.textSecondary, fontSize: 12, marginRight: 8 }}>
                  {r ? `${r.adults_count}A · ${r.kids_count}K` : 'No reply'}
                </Text>
                <Text style={{ color: badgeColor, fontWeight: '700', fontSize: 12, textTransform: 'uppercase' }}>
                  {status === 'not_going' ? 'SKIP' : status} {isEditing ? '▲' : '✎'}
                </Text>
              </Pressable>

              {isEditing && (
                <View style={{ backgroundColor: c.cardMuted, padding: 10, borderRadius: 12, gap: 8 }}>
                  <View style={styles.row}>
                    {(['going', 'maybe', 'not_going'] as RsvpStatus[]).map((st) => {
                      const active = status === st;
                      return (
                        <Pressable
                          key={st}
                          onPress={() => updateMemberRsvp({ status: st })}
                          style={[
                            styles.rsvpChip,
                            {
                              paddingVertical: 7,
                              backgroundColor: active ? c.primarySoft : c.card,
                              borderColor: active ? c.primary : c.border,
                            },
                          ]}
                        >
                          <Text style={{ color: active ? c.primary : c.textSecondary, fontWeight: '700', fontSize: 12 }}>
                            {st === 'going' ? 'Going' : st === 'maybe' ? 'Maybe' : 'Skip'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <View style={styles.row}>
                    <View style={[styles.counterBox, { backgroundColor: c.card, paddingVertical: 6 }]}>
                      <Text style={{ color: c.textSecondary, fontSize: 11, fontWeight: '600' }}>Adults</Text>
                      <View style={styles.counterControls}>
                        <Pressable onPress={() => updateMemberRsvp({ adults_count: adultsVal - 1 })} hitSlop={8} style={styles.stepBtn}>
                          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>−</Text>
                        </Pressable>
                        <Text style={{ color: c.text, fontSize: 16, fontWeight: '800' }}>{adultsVal}</Text>
                        <Pressable onPress={() => updateMemberRsvp({ adults_count: adultsVal + 1 })} hitSlop={8} style={styles.stepBtn}>
                          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>+</Text>
                        </Pressable>
                      </View>
                    </View>
                    <View style={[styles.counterBox, { backgroundColor: c.card, paddingVertical: 6 }]}>
                      <Text style={{ color: c.textSecondary, fontSize: 11, fontWeight: '600' }}>Kids</Text>
                      <View style={styles.counterControls}>
                        <Pressable onPress={() => updateMemberRsvp({ kids_count: kidsVal - 1 })} hitSlop={8} style={styles.stepBtn}>
                          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>−</Text>
                        </Pressable>
                        <Text style={{ color: c.text, fontSize: 16, fontWeight: '800' }}>{kidsVal}</Text>
                        <Pressable onPress={() => updateMemberRsvp({ kids_count: kidsVal + 1 })} hitSlop={8} style={styles.stepBtn}>
                          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>+</Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                </View>
              )}
            </View>
          );
        })}
      </View>

      {/* Delete Event (Admin only) */}
      {currentUser?.role === 'admin' && (
        <Pressable
          onPress={() =>
            Alert.alert(
              'Delete Event?',
              `Delete "${picnic.title}" and all its expenses, RSVPs & notes?`,
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete Event',
                  style: 'destructive',
                  onPress: async () => {
                    await deletePicnic(picnic.id);
                    router.replace('/(tabs)');
                  },
                },
              ]
            )
          }
          style={[
            styles.rsvpChip,
            { backgroundColor: c.redSoft, borderColor: c.red, paddingVertical: 13 },
          ]}
        >
          <Text style={{ color: c.red, fontWeight: '800', fontSize: 14 }}>🗑️ Delete Event</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 36 },
  coverCard: { borderRadius: 20, overflow: 'hidden', borderWidth: 1 },
  coverImg: { width: '100%', height: 195 },
  coverPlaceholder: { width: '100%', height: 150, alignItems: 'center', justifyContent: 'center' },
  coverBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  title: { fontSize: 22, fontWeight: '800' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ratioPill: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, marginTop: 4 },
  navGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  navTile: {
    width: '31.2%',
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 4,
  },
  card: { borderRadius: 16, padding: 16, borderWidth: 1, gap: 12 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 10 },
  rsvpChip: { flex: 1, paddingVertical: 10, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  counterBox: { flex: 1, borderRadius: 14, padding: 10, alignItems: 'center', gap: 6 },
  counterControls: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  stepBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  memberRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 10, borderTopWidth: 1 },
});
