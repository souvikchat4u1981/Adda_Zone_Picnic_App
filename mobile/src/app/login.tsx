import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useState } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';

import { APP_VERSION } from '@/constants/config';
import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';

export default function LoginScreen() {
  const c = usePalette();
  const { db, loginAs, registerUser, updateUser, isConnected, syncing, lastError, refreshFromDrive } = useApp();
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [name, setName] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [phone, setPhone] = useState('');
  const [adults, setAdults] = useState('2');
  const [kids, setKids] = useState('0');
  const [pinPromptUserId, setPinPromptUserId] = useState<string | null>(null);
  const [pinMode, setPinMode] = useState<'set' | 'verify'>('verify');
  const [enteredPin, setEnteredPin] = useState('');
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

  const handleSelect = async (userId: string) => {
    const target = db.Users.find((u) => u.id === userId);
    if (!target) return;
    setPinPromptUserId(userId);
    setEnteredPin('');
    setPinMode(target.pin && String(target.pin).trim().length > 0 ? 'verify' : 'set');
  };

  const handleVerifyOrSetPin = async () => {
    const target = db.Users.find((u) => u.id === pinPromptUserId);
    if (!target) return;
    const cleanPin = enteredPin.trim();
    if (cleanPin.length < 4) {
      Alert.alert('PIN required', 'Please enter at least 4 digits.');
      return;
    }

    if (pinMode === 'set') {
      await updateUser(target.id, { pin: cleanPin });
      setPinPromptUserId(null);
      setEnteredPin('');
      Haptics.selectionAsync().catch(() => {});
      await loginAs(target.id);
      router.replace('/(tabs)');
      return;
    }

    if (String(target.pin).trim() !== cleanPin) {
      Alert.alert('Wrong PIN', 'Please enter the correct PIN.');
      return;
    }
    setPinPromptUserId(null);
    setEnteredPin('');
    Haptics.selectionAsync().catch(() => {});
    await loginAs(target.id);
    router.replace('/(tabs)');
  };

  const handleJoin = async () => {
    const cleanName = name.trim();
    const cleanFamily = familyName.trim() || `${cleanName} & Family`;
    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanName) {
      Alert.alert('Name required', 'Enter your name to join the group.');
      return;
    }
    const dup = db.Users.find((u) => {
      const sameName = String(u.name ?? '').trim().toLowerCase() === cleanName.toLowerCase();
      const sameFamily =
        String(u.family_name ?? '').trim().toLowerCase() === cleanFamily.toLowerCase();
      const uPhone = String(u.phone ?? '').replace(/\D/g, '');
      const samePhone = Boolean(cleanPhone && uPhone && cleanPhone === uPhone);
      return sameName || sameFamily || samePhone;
    });
    if (dup) {
      Alert.alert(
        'Already Exists',
        `"${dup.family_name || dup.name}" is already in the group. Pick your existing profile to login.`
      );
      setCreating(false);
      return;
    }
    if (joining) return;
    setJoining(true);
    try {
      await registerUser({
        name: cleanName,
        family_name: cleanFamily,
        email: '',
        phone: phone.trim(),
        role: 'member',
        default_adults: Math.max(1, Number(adults) || 1),
        default_kids: Math.max(0, Number(kids) || 0),
        pin: '',
      });
      router.replace('/(tabs)');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not join.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: c.bg }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 20 : 0}
      >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          <Image
            source={require('@/assets/images/icon.png')}
            style={{ width: 92, height: 92, borderRadius: 24 }}
            contentFit="cover"
          />
          <Text style={[styles.title, { color: c.text }]}>Adda Zone Picnic</Text>
          <Text style={[styles.subtitle, { color: c.textSecondary }]}>
            Plans, headcount, expense split, photos & chat — all synced with Google Drive.
          </Text>
          <View
            style={[
              styles.badge,
              { backgroundColor: isConnected ? c.greenSoft : c.amberSoft },
            ]}
          >
            <Text style={{ color: isConnected ? c.green : c.amber, fontWeight: '600', fontSize: 12 }}>
              {isConnected ? '● Google Drive Connected' : '● Local Demo Mode (connect Drive in Settings)'}
            </Text>
          </View>
        </View>

        {isConnected && syncing && db.Users.length === 0 ? (
          <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, alignItems: 'center', paddingVertical: 36 }]}>
            <ActivityIndicator size="large" color={c.primary} />
            <Text style={[styles.sectionTitle, { color: c.text, marginTop: 6 }]}>
              Loading group profiles…
            </Text>
            <Text style={{ color: c.textSecondary, fontSize: 13, textAlign: 'center' }}>
              Fetching members from Google Drive. Please wait a moment before adding a new profile.
            </Text>
          </View>
        ) : isConnected && lastError && db.Users.length === 0 && !creating ? (
          <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, alignItems: 'center', paddingVertical: 28 }]}>
            <Text style={{ fontSize: 32 }}>⚠️</Text>
            <Text style={[styles.sectionTitle, { color: c.text }]}>Could not load profiles</Text>
            <Text style={{ color: c.textSecondary, fontSize: 13, textAlign: 'center' }}>
              {lastError}
            </Text>
            <Pressable
              onPress={() => refreshFromDrive()}
              style={[styles.primaryBtn, { backgroundColor: c.primary, width: '100%' }]}
            >
              <Text style={{ color: '#fff', fontWeight: '700' }}>↻ Retry Loading</Text>
            </Pressable>
            <Pressable onPress={() => setCreating(true)} style={styles.textBtn}>
              <Text style={{ color: c.textSecondary, fontWeight: '600' }}>Create New Profile Instead</Text>
            </Pressable>
          </View>
        ) : !creating && db.Users.length > 0 ? (
          <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.text }]}>Pick Your Profile</Text>
            {pinPromptUserId ? (
              <View style={{ gap: 10 }}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>
                  {pinMode === 'set'
                    ? `First-time setup: Set PIN for ${db.Users.find((u) => u.id === pinPromptUserId)?.name || 'Profile'}`
                    : `Enter PIN for ${db.Users.find((u) => u.id === pinPromptUserId)?.name || 'Profile'}`}
                </Text>
                <TextInput
                  placeholder={pinMode === 'set' ? 'Create 4-digit PIN' : 'Enter 4-digit PIN'}
                  placeholderTextColor={c.textMuted}
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={4}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={handleVerifyOrSetPin}
                  value={enteredPin}
                  onChangeText={(v) => setEnteredPin(v.replace(/\D/g, '').slice(0, 4))}
                  style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
                />
                <View style={styles.row}>
                  <Pressable
                    onPress={() => setPinPromptUserId(null)}
                    style={[styles.outlineBtn, { flex: 1, borderColor: c.border, marginTop: 0 }]}
                  >
                    <Text style={{ color: c.text, fontWeight: '700' }}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={handleVerifyOrSetPin}
                    style={[styles.primaryBtn, { flex: 1, backgroundColor: c.primary }]}
                  >
                    <Text style={{ color: '#fff', fontWeight: '700' }}>
                      {pinMode === 'set' ? 'Save PIN & Enter →' : 'Unlock →'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                <View
                  style={[
                    styles.searchWrap,
                    { backgroundColor: c.bg, borderColor: c.border },
                  ]}
                >
                  <TextInput
                    placeholder="Search your name, family or phone..."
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

                {filteredUsers.length === 0 ? (
                  <Text style={{ color: c.textMuted, fontSize: 13, textAlign: 'center', paddingVertical: 12 }}>
                    No profile matched "{searchQuery}". Tap below to create a new one.
                  </Text>
                ) : (
                  filteredUsers.map((u) => (
                  <Pressable
                    key={u.id}
                    onPress={() => handleSelect(u.id)}
                    style={[styles.userRow, { backgroundColor: c.cardMuted, borderColor: c.border }]}
                  >
                    <View style={[styles.avatar, { backgroundColor: c.primarySoft }]}>
                      <Text style={{ color: c.primary, fontWeight: '700', fontSize: 16 }}>
                        {u.name.slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.userName, { color: c.text }]}>
                        {u.family_name || u.name} {u.pin ? '🔒' : ''}
                      </Text>
                      <Text style={{ color: c.textMuted, fontSize: 12 }}>
                        {u.default_adults} Adult{u.default_adults !== 1 ? 's' : ''}
                        {u.default_kids > 0 ? ` · ${u.default_kids} Kid${u.default_kids !== 1 ? 's' : ''}` : ''}
                        {u.role === 'admin' ? ' · 👑 Admin' : ''}
                      </Text>
                    </View>
                    <Text style={{ color: c.primary, fontWeight: '700' }}>Enter →</Text>
                  </Pressable>
                  ))
                )}

                <Pressable
                  onPress={() => setCreating(true)}
                  style={[styles.outlineBtn, { borderColor: c.primary }]}
                >
                  <Text style={{ color: c.primary, fontWeight: '700' }}>+ New Friend / Family</Text>
                </Pressable>
              </>
            )}
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.text }]}>Join Adda Zone</Text>
            <TextInput
              placeholder="Your Name *"
              placeholderTextColor={c.textMuted}
              value={name}
              onChangeText={setName}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <TextInput
              placeholder="Family Label (e.g. Raja & Family)"
              placeholderTextColor={c.textMuted}
              value={familyName}
              onChangeText={setFamilyName}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <TextInput
              placeholder="Phone Number (optional)"
              placeholderTextColor={c.textMuted}
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: c.textSecondary }]}>Default Adults</Text>
                <TextInput
                  keyboardType="number-pad"
                  value={adults}
                  onChangeText={setAdults}
                  style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: c.textSecondary }]}>Default Kids</Text>
                <TextInput
                  keyboardType="number-pad"
                  value={kids}
                  onChangeText={setKids}
                  style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
                />
              </View>
            </View>
            <Pressable
              disabled={joining}
              onPress={handleJoin}
              style={[styles.primaryBtn, { backgroundColor: c.primary, opacity: joining ? 0.65 : 1 }]}
            >
              {joining ? (
                <ActivityIndicator size="small" color={c.primaryText} />
              ) : (
                <Text style={{ color: c.primaryText, fontWeight: '700', fontSize: 15 }}>Join & Continue</Text>
              )}
            </Pressable>
            <Pressable onPress={() => setCreating(false)} style={styles.textBtn}>
              <Text style={{ color: c.textSecondary, fontWeight: '600' }}>← Back to profiles</Text>
            </Pressable>
          </View>
        )}

        <Text style={{ color: c.textMuted, fontSize: 12, textAlign: 'center' }}>
          Version {APP_VERSION}
        </Text>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { padding: 20, gap: 20 },
  hero: { alignItems: 'center', gap: 8, paddingTop: 18 },
  heroEmoji: { fontSize: 52 },
  title: { fontSize: 28, fontWeight: '800' },
  subtitle: { fontSize: 14, textAlign: 'center', lineHeight: 20, maxWidth: 320 },
  badge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, marginTop: 4 },
  card: { borderRadius: 18, padding: 16, borderWidth: 1, gap: 12 },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  userName: { fontSize: 15, fontWeight: '700' },
  outlineBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtn: { paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  textBtn: { paddingVertical: 10, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 14 },
  row: { flexDirection: 'row', gap: 12 },
  label: { fontSize: 12, fontWeight: '600', marginBottom: 4 },
});
