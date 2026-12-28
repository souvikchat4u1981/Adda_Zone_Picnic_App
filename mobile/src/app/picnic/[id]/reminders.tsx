import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import { sendInstantLocalAlert } from '@/lib/notifications';

const QUICK_PINGS = [
  'Sobai spot-e chole esho! 🧺',
  'Bus 15 minute-e charbe, taratari aso! 🚌',
  'Lunch ready — sobai eksathe chole aso! 🍛',
  'Group photo time! Spot gate-e joro hao 📸',
];

export default function RemindersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { db, currentUser, addReminder, deleteReminder } = useApp();

  const picnic = db.Picnics.find((p) => p.id === id);
  const reminders = db.Reminders.filter((r) => r.picnic_id === id);

  const [title, setTitle] = useState('Meet-up Call');
  const [message, setMessage] = useState('');
  const [location, setLocation] = useState(picnic?.spot_name || '');

  const handleBroadcast = async (msgText: string, shareWa = false) => {
    const clean = msgText.trim();
    if (!clean) {
      Alert.alert('Message needed', 'Write a message or tap a quick ping.');
      return;
    }
    await addReminder({
      picnic_id: id,
      type: 'meetup',
      title: title.trim() || 'Call Everyone',
      message: clean,
      remind_at: new Date().toISOString(),
      location: location.trim(),
      map_url: picnic?.map_url || '',
      created_by: currentUser?.id || 'u1',
      is_broadcast: true,
    });
    await sendInstantLocalAlert(`📢 ${picnic?.title || 'Adda Zone'}`, clean);
    setMessage('');

    if (shareWa) {
      const shareBody = [
        `📢 *${picnic?.title || 'Adda Zone Picnic'}*`,
        clean,
        location.trim() ? `📍 ${location.trim()}` : '',
        picnic?.map_url ? `🗺️ ${picnic.map_url}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      await Share.share({ message: shareBody });
    } else {
      Alert.alert('Pinned!', 'Alert posted to the group home banner.');
    }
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
      {/* Call Everyone Composer */}
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>
          📢 Call Everyone Together
        </Text>
        <Text style={{ color: c.textSecondary, fontSize: 12 }}>
          Post an in-app banner alert and optionally blast it straight to your WhatsApp group.
        </Text>

        <View style={styles.chipWrap}>
          {QUICK_PINGS.map((q) => (
            <Pressable
              key={q}
              onPress={() => setMessage(q)}
              style={[styles.chip, { backgroundColor: c.amberSoft, borderColor: c.amber }]}
            >
              <Text style={{ color: c.amber, fontWeight: '600', fontSize: 12 }}>{q}</Text>
            </Pressable>
          ))}
        </View>

        <TextInput
          placeholder="Alert Title"
          placeholderTextColor={c.textMuted}
          value={title}
          onChangeText={setTitle}
          style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
        />
        <TextInput
          placeholder="Write message (e.g. Cholo sobai 8 tay Gate-2 te)..."
          placeholderTextColor={c.textMuted}
          multiline
          value={message}
          onChangeText={setMessage}
          style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg, minHeight: 70 }]}
        />
        <TextInput
          placeholder="Meeting Location"
          placeholderTextColor={c.textMuted}
          value={location}
          onChangeText={setLocation}
          style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
        />

        <View style={styles.row}>
          <Pressable
            onPress={() => handleBroadcast(message, false)}
            style={[styles.btn, { flex: 1, backgroundColor: c.primary }]}
          >
            <Text style={{ color: '#fff', fontWeight: '700' }}>Post Alert</Text>
          </Pressable>
          <Pressable
            onPress={() => handleBroadcast(message, true)}
            style={[styles.btn, { flex: 1, backgroundColor: c.green }]}
          >
            <Text style={{ color: '#fff', fontWeight: '700' }}>Post + WhatsApp ↗</Text>
          </Pressable>
        </View>
      </View>

      {/* Active Reminders & Alerts */}
      <Text style={[styles.sectionTitle, { color: c.text }]}>
        Saved Reminders & Pings ({reminders.length})
      </Text>
      {reminders.length === 0 ? (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, alignItems: 'center' }]}>
          <Text style={{ color: c.textMuted }}>No reminders yet.</Text>
        </View>
      ) : (
        reminders.map((r) => (
          <View
            key={r.id}
            style={[styles.alertRow, { backgroundColor: c.card, borderColor: c.border }]}
          >
            <Text style={{ fontSize: 22 }}>{r.is_broadcast ? '📢' : '⏰'}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{r.title}</Text>
              <Text style={{ color: c.textSecondary, fontSize: 13 }}>{r.message}</Text>
              {r.location ? (
                <Text style={{ color: c.textMuted, fontSize: 12 }}>📍 {r.location}</Text>
              ) : null}
            </View>
            <Pressable
              onPress={() =>
                Share.share({
                  message: `📢 ${r.title}\n${r.message}${r.location ? `\n📍 ${r.location}` : ''}`,
                })
              }
              style={{ padding: 6 }}
            >
              <Ionicons name="share-social-outline" size={20} color={c.blue} />
            </Pressable>
            <Pressable onPress={() => deleteReminder(r.id)} style={{ padding: 6 }}>
              <Ionicons name="trash-outline" size={18} color={c.red} />
            </Pressable>
          </View>
        ))
      )}
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  card: { borderRadius: 16, padding: 15, borderWidth: 1, gap: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  row: { flexDirection: 'row', gap: 10 },
  btn: { paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
  },
});
