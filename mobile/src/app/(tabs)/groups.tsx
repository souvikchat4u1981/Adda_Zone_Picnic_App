import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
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
import type { SubGroupCategory } from '@/types/models';

const GROUP_CATS: Array<{ key: SubGroupCategory; label: string; emoji: string }> = [
  { key: 'badminton', label: 'Badminton', emoji: '🏸' },
  { key: 'cricket', label: 'Cricket', emoji: '🏏' },
  { key: 'trip', label: 'Ride / Trip', emoji: '🏍️' },
  { key: 'adda', label: 'Tea / Adda', emoji: '☕' },
  { key: 'other', label: 'Other', emoji: '✨' },
];

export default function GroupsScreen() {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { db, syncing, refreshFromDrive, createSubGroup } = useApp();

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState<SubGroupCategory>('badminton');
  const [selectedIds, setSelectedIds] = useState<string[]>(db.Users.map((u) => u.id));

  const groups = db.Sub_Groups || [];

  const toggleMember = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const handleCreate = async () => {
    if (!name.trim()) {
      Alert.alert('Group name needed', 'Give your sub-group a name.');
      return;
    }
    const meta = GROUP_CATS.find((x) => x.key === category) ?? GROUP_CATS[4];
    const g = await createSubGroup({
      name: name.trim(),
      category,
      emoji: meta.emoji,
      description: desc.trim(),
      memberIds: selectedIds,
    });
    setName('');
    setDesc('');
    setCreating(false);
    router.push(`/group/${g.id}` as never);
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[styles.container, { paddingBottom: Math.max(insets.bottom, 20) + 28 }]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl refreshing={syncing} onRefresh={refreshFromDrive} tintColor={c.primary} />
      }
    >
      <View style={styles.rowBetween}>
        <Text style={[styles.title, { color: c.text }]}>Sub-Groups ({groups.length})</Text>
        <Pressable
          onPress={() => setCreating((v) => !v)}
          style={[styles.btnSmall, { backgroundColor: c.primary }]}
        >
          <Text style={{ color: '#fff', fontWeight: '700' }}>
            {creating ? 'Close' : '+ New Group'}
          </Text>
        </Pressable>
      </View>

      {creating && (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={styles.chipWrap}>
            {GROUP_CATS.map((cat) => {
              const active = category === cat.key;
              return (
                <Pressable
                  key={cat.key}
                  onPress={() => setCategory(cat.key)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? c.primarySoft : c.bg,
                      borderColor: active ? c.primary : c.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? c.primary : c.text, fontWeight: '600', fontSize: 12 }}>
                    {cat.emoji} {cat.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <TextInput
            placeholder="Group Name (e.g. Badminton Squad) *"
            placeholderTextColor={c.textMuted}
            value={name}
            onChangeText={setName}
            style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
          />
          <TextInput
            placeholder="Short description"
            placeholderTextColor={c.textMuted}
            value={desc}
            onChangeText={setDesc}
            style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
          />
          <Text style={{ color: c.textSecondary, fontSize: 12, fontWeight: '700' }}>
            Add Members:
          </Text>
          <View style={styles.chipWrap}>
            {db.Users.map((u) => {
              const active = selectedIds.includes(u.id);
              return (
                <Pressable
                  key={u.id}
                  onPress={() => toggleMember(u.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? c.greenSoft : c.bg,
                      borderColor: active ? c.green : c.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? c.green : c.text, fontWeight: '600', fontSize: 12 }}>
                    {active ? '✓ ' : ''}{u.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable onPress={handleCreate} style={[styles.primaryBtn, { backgroundColor: c.primary }]}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>Create Sub-Group</Text>
          </Pressable>
        </View>
      )}

      {groups.map((g) => {
        let memberIds: string[] = [];
        try {
          memberIds = JSON.parse(g.member_ids_json || '[]');
        } catch {
          memberIds = [];
        }
        const msgCount = (db.Group_Messages || []).filter((m) => m.group_id === g.id).length;
        const activeLocs = (db.Live_Locations || []).filter(
          (l) => l.is_sharing && memberIds.includes(l.user_id)
        ).length;

        return (
          <Pressable
            key={g.id}
            onPress={() => router.push(`/group/${g.id}` as never)}
            style={({ pressed }) => [
              styles.groupCard,
              { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.9 : 1 },
            ]}
          >
            <View style={[styles.iconBox, { backgroundColor: c.primarySoft }]}>
              <Text style={{ fontSize: 26 }}>{g.emoji || '👥'}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>{g.name}</Text>
              {g.description ? (
                <Text style={{ color: c.textSecondary, fontSize: 12 }} numberOfLines={1}>
                  {g.description}
                </Text>
              ) : null}
              <Text style={{ color: c.textMuted, fontSize: 12 }}>
                {memberIds.length} members · {msgCount} msgs · {activeLocs} sharing location
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 20, fontWeight: '800' },
  btnSmall: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  primaryBtn: { paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  groupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  iconBox: { width: 50, height: 50, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
});
