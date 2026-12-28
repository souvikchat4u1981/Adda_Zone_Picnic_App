import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GroupLiveMap, type MapPin } from '@/components/GroupLiveMap';
import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import {
  callPhone,
  getCurrentLocationFix,
  openInMaps,
  openWhatsApp,
  timeAgo,
} from '@/lib/locationUtils';

export default function LiveMapScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const {
    db,
    currentUser,
    isConnected,
    refreshFromDrive,
    updateMyLocation,
    stopSharingLocation,
    pingUser,
  } = useApp();

  const picnic = db.Picnics.find((p) => p.id === id);
  const locations = db.Live_Locations || [];
  const subGroups = db.Sub_Groups || [];
  const myLoc = locations.find((l) => l.user_id === currentUser?.id);

  const [statusNote, setStatusNote] = useState(myLoc?.status_note || '');
  const [updating, setUpdating] = useState(false);
  const [filterGroupId, setFilterGroupId] = useState<string>('all');

  // Smart 30s polling while on the live location screen (safe for Google Sheets quota)
  useEffect(() => {
    if (!isConnected) return;
    const timer = setInterval(() => {
      refreshFromDrive();
    }, 30000);
    return () => clearInterval(timer);
  }, [isConnected, refreshFromDrive]);

  const handleShareNow = async () => {
    setUpdating(true);
    try {
      const fix = await getCurrentLocationFix();
      await updateMyLocation({
        picnic_id: id,
        lat: fix.lat,
        lng: fix.lng,
        accuracy: fix.accuracy,
        status_note: statusNote.trim(),
      });
      Alert.alert('Location Updated', 'Your live pin is now visible to participants.');
    } catch (err) {
      Alert.alert('Location Error', err instanceof Error ? err.message : 'Enable GPS and try again.');
    } finally {
      setUpdating(false);
    }
  };

  const handlePing = async (uid: string, name: string) => {
    await pingUser(uid, `Hey ${name}, kothay achis? (${picnic?.title || 'Picnic'})`, id);
    Alert.alert('Ping Sent!', `Sent direct nudge to ${name}.`);
  };

  const allSharing = locations.filter((l) => l.is_sharing);
  const selectedGroup = subGroups.find((g) => g.id === filterGroupId);
  const selectedGroupMemberIds: string[] = selectedGroup
    ? JSON.parse(selectedGroup.member_ids_json || '[]')
    : [];

  const activeSharing =
    filterGroupId === 'all'
      ? allSharing
      : allSharing.filter((l) => selectedGroupMemberIds.includes(l.user_id));

  const mapPins: MapPin[] = activeSharing.map((loc) => {
    const u = db.Users.find((x) => x.id === loc.user_id);
    return {
      id: loc.id,
      name: u?.name || 'Friend',
      lat: loc.lat,
      lng: loc.lng,
      status: loc.status_note,
      updatedLabel: timeAgo(loc.updated_at),
      isMe: loc.user_id === currentUser?.id,
    };
  });

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 80}
    >
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[styles.container, { paddingBottom: Math.max(insets.bottom, 20) + 28 }]}
      keyboardShouldPersistTaps="handled"
    >
      {/* Group Filter Chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Pressable
          onPress={() => setFilterGroupId('all')}
          style={[
            styles.miniBtn,
            {
              backgroundColor: filterGroupId === 'all' ? c.primary : c.card,
              borderColor: filterGroupId === 'all' ? c.primary : c.border,
              borderWidth: 1,
              paddingVertical: 7,
              paddingHorizontal: 14,
            },
          ]}
        >
          <Text style={{ color: filterGroupId === 'all' ? '#fff' : c.text, fontWeight: '700', fontSize: 12 }}>
            All Members ({allSharing.length})
          </Text>
        </Pressable>
        {subGroups.map((g) => {
          const active = filterGroupId === g.id;
          const mIds: string[] = JSON.parse(g.member_ids_json || '[]');
          const count = allSharing.filter((l) => mIds.includes(l.user_id)).length;
          return (
            <Pressable
              key={g.id}
              onPress={() => setFilterGroupId(g.id)}
              style={[
                styles.miniBtn,
                {
                  backgroundColor: active ? c.primary : c.card,
                  borderColor: active ? c.primary : c.border,
                  borderWidth: 1,
                  paddingVertical: 7,
                  paddingHorizontal: 14,
                },
              ]}
            >
              <Text style={{ color: active ? '#fff' : c.text, fontWeight: '700', fontSize: 12 }}>
                {g.emoji} {g.name} ({count})
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Same Interactive Map Showing All Selected Members Together */}
      <GroupLiveMap pins={mapPins} height={290} />

      {/* My Sharing Control */}
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>📍 My Live Location</Text>
        <Text style={{ color: c.textSecondary, fontSize: 12 }}>
          Opt-in only. Updates sync every 30s when Drive is connected (or tap Update Now).
        </Text>
        <TextInput
          placeholder="Status note (e.g. Crossing Barasat, 20 mins away)"
          placeholderTextColor={c.textMuted}
          value={statusNote}
          onChangeText={setStatusNote}
          style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
        />
        <View style={styles.row}>
          <Pressable
            onPress={handleShareNow}
            disabled={updating}
            style={[styles.btn, { flex: 1, backgroundColor: c.green }]}
          >
            {updating ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Ionicons name="navigate-outline" size={18} color="#fff" />
            )}
            <Text style={{ color: '#fff', fontWeight: '800' }}>
              {myLoc?.is_sharing ? 'Update Now' : 'Share My Location'}
            </Text>
          </Pressable>
          {myLoc?.is_sharing && (
            <Pressable
              onPress={stopSharingLocation}
              style={[styles.stopBtn, { backgroundColor: c.redSoft }]}
            >
              <Text style={{ color: c.red, fontWeight: '700' }}>Stop</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Active Participant Pins */}
      <Text style={[styles.sectionTitle, { color: c.text }]}>
        Who Is Where ({activeSharing.length} active)
      </Text>

      {activeSharing.length === 0 ? (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, alignItems: 'center' }]}>
          <Text style={{ color: c.textMuted }}>Nobody is sharing live location right now.</Text>
        </View>
      ) : (
        activeSharing.map((loc) => {
          const u = db.Users.find((x) => x.id === loc.user_id);
          const name = u?.name || 'Friend';
          return (
            <View
              key={loc.id}
              style={[styles.locCard, { backgroundColor: c.card, borderColor: c.border }]}
            >
              <View style={[styles.dot, { backgroundColor: c.green }]} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: c.text, fontWeight: '800', fontSize: 15 }}>
                  {u?.family_name || name}
                </Text>
                {loc.status_note ? (
                  <Text style={{ color: c.textSecondary, fontSize: 13 }}>{loc.status_note}</Text>
                ) : null}
                <Text style={{ color: c.textMuted, fontSize: 11 }}>
                  {loc.lat.toFixed(4)}, {loc.lng.toFixed(4)} · updated {timeAgo(loc.updated_at)}
                </Text>
                <View style={styles.actionsRow}>
                  <Pressable
                    onPress={() => openInMaps(loc.lat, loc.lng, name)}
                    style={[styles.miniBtn, { backgroundColor: c.greenSoft }]}
                  >
                    <Text style={{ color: c.green, fontWeight: '700', fontSize: 12 }}>Open Map ↗</Text>
                  </Pressable>
                  {u?.phone ? (
                    <Pressable
                      onPress={() => callPhone(u.phone)}
                      style={[styles.miniBtn, { backgroundColor: c.blueSoft }]}
                    >
                      <Text style={{ color: c.blue, fontWeight: '700', fontSize: 12 }}>Call</Text>
                    </Pressable>
                  ) : null}
                  {u?.phone ? (
                    <Pressable
                      onPress={() => openWhatsApp(u.phone, `Hey ${name}, kothay achis?`)}
                      style={[styles.miniBtn, { backgroundColor: c.greenSoft }]}
                    >
                      <Text style={{ color: c.green, fontWeight: '700', fontSize: 12 }}>WA</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => handlePing(loc.user_id, name)}
                    style={[styles.miniBtn, { backgroundColor: c.amberSoft }]}
                  >
                    <Text style={{ color: c.amber, fontWeight: '700', fontSize: 12 }}>Ping</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  card: { padding: 15, borderRadius: 16, borderWidth: 1, gap: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  row: { flexDirection: 'row', gap: 10 },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
  },
  stopBtn: { paddingHorizontal: 18, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  locCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 6 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  miniBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
});
