import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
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

import { ACTIVITY_CATEGORIES } from '@/constants/palette';
import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import type { ActivityCategory } from '@/types/models';

export default function ActivitiesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { db, currentUser, addActivity, toggleActivityStatus, deleteActivity } = useApp();

  const [title, setTitle] = useState('');
  const [timeSlot, setTimeSlot] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [category, setCategory] = useState<ActivityCategory>('game');
  const [showForm, setShowForm] = useState(false);

  const items = db.Activities.filter((a) => a.picnic_id === id);

  const handleAdd = async () => {
    if (!title.trim()) {
      Alert.alert('Required', 'Enter an activity or task name.');
      return;
    }
    await addActivity({
      picnic_id: id,
      title: title.trim(),
      time_slot: timeSlot.trim() || 'Anytime',
      assigned_to: assignedTo.trim() || 'Everyone',
      category,
      status: 'planned',
      notes: '',
      created_by: currentUser?.id || 'u1',
    });
    setTitle('');
    setTimeSlot('');
    setAssignedTo('');
    setShowForm(false);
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
    >
      <View style={styles.rowBetween}>
        <Text style={[styles.title, { color: c.text }]}>
          Schedule & Tasks ({items.length})
        </Text>
        <Pressable
          onPress={() => setShowForm((v) => !v)}
          style={[styles.btnSmall, { backgroundColor: c.primary }]}
        >
          <Text style={{ color: c.primaryText, fontWeight: '700' }}>
            {showForm ? 'Close' : '+ Add Item'}
          </Text>
        </Pressable>
      </View>

      {showForm && (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={styles.chipWrap}>
            {ACTIVITY_CATEGORIES.map((cat) => {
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
            placeholder="Activity / Task (e.g. Sound box, Cricket match) *"
            placeholderTextColor={c.textMuted}
            value={title}
            onChangeText={setTitle}
            style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TextInput
              placeholder="Time (e.g. 11:30 AM)"
              placeholderTextColor={c.textMuted}
              value={timeSlot}
              onChangeText={setTimeSlot}
              style={[styles.input, { flex: 1, color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <TextInput
              placeholder="Assigned to"
              placeholderTextColor={c.textMuted}
              value={assignedTo}
              onChangeText={setAssignedTo}
              style={[styles.input, { flex: 1, color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
          </View>
          <Pressable onPress={handleAdd} style={[styles.primaryBtn, { backgroundColor: c.primary }]}>
            <Text style={{ color: c.primaryText, fontWeight: '700' }}>Add to Schedule</Text>
          </Pressable>
        </View>
      )}

      {items.length === 0 ? (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, alignItems: 'center' }]}>
          <Text style={{ color: c.textMuted }}>No activities or tasks yet.</Text>
        </View>
      ) : (
        items.map((item) => {
          const cat = ACTIVITY_CATEGORIES.find((x) => x.key === item.category) ?? ACTIVITY_CATEGORIES[4];
          const done = item.status === 'done';
          return (
            <View
              key={item.id}
              style={[styles.itemCard, { backgroundColor: c.card, borderColor: c.border }]}
            >
              <Pressable onPress={() => toggleActivityStatus(item.id)} style={{ padding: 4 }}>
                <Ionicons
                  name={done ? 'checkmark-circle' : 'ellipse-outline'}
                  size={24}
                  color={done ? c.green : c.textMuted}
                />
              </Pressable>
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  style={{
                    color: done ? c.textMuted : c.text,
                    fontWeight: '700',
                    fontSize: 15,
                    textDecorationLine: done ? 'line-through' : 'none',
                  }}
                >
                  {cat.emoji} {item.title}
                </Text>
                <Text style={{ color: c.textSecondary, fontSize: 12 }}>
                  ⏰ {item.time_slot} · 👤 {item.assigned_to}
                </Text>
              </View>
              <Pressable onPress={() => deleteActivity(item.id)} style={{ padding: 4 }}>
                <Ionicons name="trash-outline" size={18} color={c.red} />
              </Pressable>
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
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 19, fontWeight: '800' },
  btnSmall: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, gap: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  primaryBtn: { paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
});
