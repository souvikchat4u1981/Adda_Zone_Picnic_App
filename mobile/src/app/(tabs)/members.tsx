import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import { callPhone, openInMaps, openWhatsApp, timeAgo } from '@/lib/locationUtils';

export default function MembersScreen() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { db, currentUser, syncing, refreshFromDrive, getSetting, registerUser, updateUser, deleteUser, pingUser } = useApp();
  const isAdmin = currentUser?.role === 'admin';
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [family, setFamily] = useState('');
  const [phone, setPhone] = useState('');
  const [adults, setAdults] = useState('2');
  const [kids, setKids] = useState('0');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredUsers = db.Users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      String(u.name ?? '').toLowerCase().includes(q) ||
      String(u.family_name ?? '').toLowerCase().includes(q) ||
      String(u.phone ?? '').toLowerCase().includes(q)
    );
  });

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setFamily('');
    setPhone('');
    setAdults('2');
    setKids('0');
    setPin('');
    setRole('member');
    setAdding(false);
  };

  const handleEditStart = (u: (typeof db.Users)[number]) => {
    setEditingId(u.id);
    setName(u.name);
    setFamily(u.family_name || '');
    setPhone(u.phone || '');
    setAdults(String(u.default_adults ?? 1));
    setKids(String(u.default_kids ?? 0));
    setPin(String(u.pin || ''));
    setRole(u.role);
    setAdding(true);
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    const cleanFamily = family.trim() || `${cleanName} & Family`;
    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanName) {
      Alert.alert('Required', 'Please enter a member name.');
      return;
    }

    const dup = db.Users.find((u) => {
      if (editingId && String(u.id) === String(editingId)) return false;
      const sameName = String(u.name ?? '').trim().toLowerCase() === cleanName.toLowerCase();
      const sameFamily =
        String(u.family_name ?? '').trim().toLowerCase() === cleanFamily.toLowerCase();
      const uPhone = String(u.phone ?? '').replace(/\D/g, '');
      const samePhone = Boolean(cleanPhone && uPhone && cleanPhone === uPhone);
      return sameName || sameFamily || samePhone;
    });
    if (dup) {
      Alert.alert(
        'Duplicate Entry',
        `"${dup.family_name || dup.name}" already exists in Circle. Use Edit instead.`
      );
      return;
    }

    const payload = {
      name: cleanName,
      family_name: cleanFamily,
      email: '',
      phone: phone.trim(),
      role: isAdmin ? role : editingId ? (db.Users.find((u) => u.id === editingId)?.role ?? 'member') : 'member',
      default_adults: Math.max(1, Number(adults) || 1),
      default_kids: Math.max(0, Number(kids) || 0),
      ...(pin.trim() ? { pin: pin.trim() } : {}),
    };
    if (editingId) {
      await updateUser(editingId, payload);
    } else {
      await registerUser(payload);
    }
    resetForm();
  };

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
      refreshControl={
        <RefreshControl refreshing={syncing} onRefresh={refreshFromDrive} tintColor={c.primary} />
      }
    >
      <View style={styles.rowBetween}>
        <Text style={[styles.title, { color: c.text }]}>
          Friend Circle ({db.Users.length})
        </Text>
        <Pressable
          onPress={() => (adding ? resetForm() : setAdding(true))}
          style={[styles.btnSmall, { backgroundColor: c.primary }]}
        >
          <Text style={{ color: c.primaryText, fontWeight: '700' }}>
            {adding ? 'Close' : '+ Add Family'}
          </Text>
        </Pressable>
      </View>

      {adding && (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>
            {editingId ? 'Edit Member / Family' : 'Add Member / Family'}
          </Text>
          <TextInput
            placeholder="Name *"
            placeholderTextColor={c.textMuted}
            value={name}
            onChangeText={setName}
            style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
          />
          <TextInput
            placeholder="Family Label (e.g. Raja & Family)"
            placeholderTextColor={c.textMuted}
            value={family}
            onChangeText={setFamily}
            style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
          />
          <TextInput
            placeholder="Phone"
            placeholderTextColor={c.textMuted}
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
            style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TextInput
              placeholder="Adults"
              placeholderTextColor={c.textMuted}
              keyboardType="number-pad"
              value={adults}
              onChangeText={setAdults}
              style={[styles.input, { flex: 1, color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <TextInput
              placeholder="Kids"
              placeholderTextColor={c.textMuted}
              keyboardType="number-pad"
              value={kids}
              onChangeText={setKids}
              style={[styles.input, { flex: 1, color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
          </View>
          <TextInput
            placeholder="4-digit PIN (optional lock)"
            placeholderTextColor={c.textMuted}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
            value={pin}
            onChangeText={(v) => setPin(v.replace(/\D/g, '').slice(0, 4))}
            style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
          />
          {isAdmin && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['member', 'admin'] as const).map((r) => {
                const active = role === r;
                return (
                  <Pressable
                    key={r}
                    onPress={() => setRole(r)}
                    style={[
                      styles.input,
                      {
                        flex: 1,
                        alignItems: 'center',
                        borderColor: active ? c.green : c.border,
                        backgroundColor: active ? c.greenSoft : c.bg,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? c.green : c.textSecondary, fontWeight: '700' }}>
                      {r === 'admin' ? '👑 Admin' : 'Member'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          <Pressable onPress={handleSave} style={[styles.primaryBtn, { backgroundColor: c.primary }]}>
            <Text style={{ color: c.primaryText, fontWeight: '700' }}>
              {editingId ? 'Save Changes' : 'Save Member'}
            </Text>
          </Pressable>
        </View>
      )}

      <View
        style={[
          styles.searchWrap,
          { backgroundColor: c.card, borderColor: c.border },
        ]}
      >
        <TextInput
          placeholder="Search friend, family or phone..."
          placeholderTextColor={c.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={[styles.searchInput, { color: c.text }]}
        />
        {searchQuery ? (
          <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
            <Text style={{ color: c.textMuted, fontWeight: '700', fontSize: 15 }}>✕</Text>
          </Pressable>
        ) : null}
      </View>

      {filteredUsers.map((u) => {
        const loc = (db.Live_Locations || []).find((l) => l.user_id === u.id && l.is_sharing);
        const isMe = currentUser?.id === u.id;
        const lastSeenIso = getSetting(`last_seen_${u.id}`, '');
        const lastSeenMs = lastSeenIso ? new Date(lastSeenIso).getTime() : 0;
        const hasLastSeen = Boolean(lastSeenIso) && !Number.isNaN(lastSeenMs) && lastSeenMs > 0;
        const isOnlineNow = isMe || (hasLastSeen && Date.now() - lastSeenMs < 10 * 60 * 1000);
        const tokenStr = String(u.push_token || '').trim();
        const hasRealPushToken =
          tokenStr.startsWith('ExponentPushToken[') || tokenStr.startsWith('ExpoPushToken[');
        const hasJoined = Boolean(String(u.pin || '').trim() || hasRealPushToken);
        const statusLabel = isOnlineNow
          ? '🟢 Active'
          : hasLastSeen
            ? `🟢 ${timeAgo(lastSeenIso)}`
            : hasJoined
              ? '🟡 Joined'
              : '⚪ Not logged in';
        const statusBg = isOnlineNow || hasLastSeen
          ? c.greenSoft
          : hasJoined
            ? c.amberSoft
            : c.cardMuted;
        const statusColor = isOnlineNow || hasLastSeen
          ? c.green
          : hasJoined
            ? c.amber
            : c.textMuted;
        return (
          <View
            key={u.id}
            style={[styles.memberCard, { backgroundColor: c.card, borderColor: c.border }]}
          >
            <View style={[styles.avatar, { backgroundColor: c.primarySoft }]}>
              <Text style={{ color: c.primary, fontWeight: '800', fontSize: 17 }}>
                {u.name.slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>
                  {u.family_name || u.name}
                </Text>
                <View style={{ backgroundColor: statusBg, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 }}>
                  <Text style={{ color: statusColor, fontSize: 10, fontWeight: '700' }}>
                    {statusLabel}
                  </Text>
                </View>
              </View>
              <Text style={{ color: c.textSecondary, fontSize: 12 }}>
                Default: {u.default_adults} Adult{u.default_adults !== 1 ? 's' : ''}
                {u.default_kids > 0 ? `, ${u.default_kids} Kid${u.default_kids !== 1 ? 's' : ''}` : ''}
              </Text>
              {loc ? (
                <Text style={{ color: c.green, fontSize: 11, fontWeight: '600' }}>
                  📍 {loc.status_note || 'Live'} · {timeAgo(loc.updated_at)}
                </Text>
              ) : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {u.phone ? (
                  <Pressable
                    onPress={() => callPhone(u.phone)}
                    style={[styles.badge, { backgroundColor: c.blueSoft }]}
                  >
                    <Text style={{ color: c.blue, fontSize: 11, fontWeight: '700' }}>📞 Call</Text>
                  </Pressable>
                ) : null}
                {u.phone ? (
                  <Pressable
                    onPress={() => openWhatsApp(u.phone, `Hey ${u.name}!`)}
                    style={[styles.badge, { backgroundColor: c.greenSoft }]}
                  >
                    <Text style={{ color: c.green, fontSize: 11, fontWeight: '700' }}>💬 WA</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={async () => {
                    await pingUser(u.id, `Hey ${u.name}, kothay achis?`);
                    Alert.alert('Ping Sent!', `Nudged ${u.name}.`);
                  }}
                  style={[styles.badge, { backgroundColor: c.amberSoft }]}
                >
                  <Text style={{ color: c.amber, fontSize: 11, fontWeight: '700' }}>👋 Ping</Text>
                </Pressable>
                {loc ? (
                  <Pressable
                    onPress={() => openInMaps(loc.lat, loc.lng, u.name)}
                    style={[styles.badge, { backgroundColor: c.greenSoft }]}
                  >
                    <Text style={{ color: c.green, fontSize: 11, fontWeight: '700' }}>Map ↗</Text>
                  </Pressable>
                ) : null}
                {(isAdmin || currentUser?.id === u.id) && (
                  <Pressable
                    onPress={() => handleEditStart(u)}
                    style={[styles.badge, { backgroundColor: c.cardMuted }]}
                  >
                    <Text style={{ color: c.text, fontSize: 11, fontWeight: '700' }}>✏️ Edit</Text>
                  </Pressable>
                )}
                {isAdmin && currentUser?.id !== u.id && (
                  <Pressable
                    onPress={() =>
                      Alert.alert('Delete Member?', `Remove ${u.family_name || u.name}?`, [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Delete', style: 'destructive', onPress: () => deleteUser(u.id) },
                      ])
                    }
                    style={[styles.badge, { backgroundColor: c.redSoft }]}
                  >
                    <Text style={{ color: c.red, fontSize: 11, fontWeight: '700' }}>Delete</Text>
                  </Pressable>
                )}
              </View>
            </View>
            {u.role === 'admin' && (
              <View style={[styles.badge, { backgroundColor: c.greenSoft }]}>
                <Text style={{ color: c.green, fontSize: 11, fontWeight: '700' }}>👑 Admin</Text>
              </View>
            )}
          </View>
        );
      })}
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 20, fontWeight: '800' },
  btnSmall: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 10 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 14 },
  primaryBtn: { paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  memberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
});
