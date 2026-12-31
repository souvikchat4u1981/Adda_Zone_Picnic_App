import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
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

import { EVENT_TYPE_META } from '@/constants/palette';
import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import { pickAndCompressImage, type CompressedPhoto } from '@/lib/imageUtils';
import type { EventType } from '@/types/models';

const KID_PRESETS = [
  { label: 'Free (0x)', value: '0' },
  { label: 'Half (0.5x)', value: '0.5' },
  { label: 'Full (1x)', value: '1' },
];

function formatDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatTime12h(d: Date): string {
  let hrs = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, '0');
  const ampm = hrs >= 12 ? 'PM' : 'AM';
  hrs = hrs % 12 || 12;
  return `${String(hrs).padStart(2, '0')}:${mins} ${ampm}`;
}

export default function NewPicnicScreen() {
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { db, createPicnic, updatePicnic, uploadPhoto, currentUser, getSetting } = useApp();

  const existing = editId ? db.Picnics.find((p) => p.id === editId) : undefined;

  const initialDate = (() => {
    const d = new Date();
    let dateSet = false;
    if (existing?.event_date) {
      const rawDate = String(existing.event_date).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        const [y, m, day] = rawDate.split('-').map(Number);
        d.setFullYear(y, m - 1, day);
        dateSet = true;
      } else {
        const parsed = new Date(rawDate);
        if (!Number.isNaN(parsed.getTime())) {
          d.setFullYear(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
          dateSet = true;
        }
      }
    }
    if (!dateSet) {
      d.setDate(d.getDate() + 7);
    }

    let timeSet = false;
    if (existing?.meet_time) {
      const rawTime = String(existing.meet_time).trim();
      const match12 = rawTime.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
      if (match12) {
        let hrs = Number(match12[1]);
        const mins = Number(match12[2]);
        const ampm = match12[3].toUpperCase();
        if (ampm === 'PM' && hrs < 12) hrs += 12;
        if (ampm === 'AM' && hrs === 12) hrs = 0;
        d.setHours(hrs, mins, 0, 0);
        timeSet = true;
      } else {
        const parsedTime = new Date(rawTime);
        if (!Number.isNaN(parsedTime.getTime())) {
          d.setHours(parsedTime.getHours(), parsedTime.getMinutes(), 0, 0);
          timeSet = true;
        }
      }
    }
    if (!timeSet) {
      d.setHours(7, 0, 0, 0);
    }
    return Number.isNaN(d.getTime()) ? new Date() : d;
  })();

  const [eventType, setEventType] = useState<EventType>(existing?.event_type ?? 'picnic');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [dateObj, setDateObj] = useState<Date>(initialDate);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [spotName, setSpotName] = useState(existing?.spot_name ?? '');
  const [mapUrl, setMapUrl] = useState(existing?.map_url ?? '');
  const [kidRatio, setKidRatio] = useState(
    existing ? String(existing.kid_share_ratio) : getSetting('default_kid_share_ratio', '0.5')
  );
  const [status, setStatus] = useState<'planning' | 'confirmed' | 'completed'>(
    existing?.status ?? 'planning'
  );
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [cover, setCover] = useState<CompressedPhoto | null>(null);
  const [saving, setSaving] = useState(false);

  const eventDate = formatDateISO(dateObj);
  const meetTime = formatTime12h(dateObj);

  const onChangeDate = (_event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') setShowDatePicker(false);
    if (selected) {
      const next = new Date(dateObj);
      next.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
      setDateObj(next);
    }
  };

  const onChangeTime = (_event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') setShowTimePicker(false);
    if (selected) {
      const next = new Date(dateObj);
      next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
      setDateObj(next);
    }
  };

  const handlePickCover = async () => {
    try {
      const img = await pickAndCompressImage({ maxWidth: 1280, quality: 0.7, prefix: 'cover' });
      if (img) setCover(img);
    } catch (err) {
      Alert.alert('Photo Error', err instanceof Error ? err.message : 'Could not pick photo.');
    }
  };

  const handleCreate = async () => {
    if (!title.trim()) {
      Alert.alert('Title needed', 'Give your picnic or activity a title.');
      return;
    }
    setSaving(true);
    try {
      const year = Number((eventDate || '').slice(0, 4)) || new Date().getFullYear();

      if (existing) {
        await updatePicnic(existing.id, {
          year,
          event_type: eventType,
          title: title.trim(),
          event_date: eventDate.trim(),
          meet_time: meetTime.trim(),
          spot_name: spotName.trim(),
          map_url: mapUrl.trim(),
          status,
          kid_share_ratio: Math.max(0, Number(kidRatio) || 0),
          notes: notes.trim(),
        });
        if (cover) {
          await uploadPhoto({
            picnic_id: existing.id,
            type: 'cover',
            base64: cover.base64,
            localUri: cover.uri,
            fileName: cover.fileName,
            mimeType: cover.mimeType,
            caption: 'Cover photo',
          });
        }
        router.back();
        return;
      }

      const created = await createPicnic({
        year,
        event_type: eventType,
        title: title.trim(),
        event_date: eventDate.trim(),
        meet_time: meetTime.trim(),
        spot_name: spotName.trim(),
        map_url: mapUrl.trim(),
        status,
        kid_share_ratio: Math.max(0, Number(kidRatio) || 0),
        cover_url: '',
        notes: notes.trim(),
        created_by: currentUser?.id || 'u1',
      });

      if (cover) {
        await uploadPhoto({
          picnic_id: created.id,
          type: 'cover',
          base64: cover.base64,
          localUri: cover.uri,
          fileName: cover.fileName,
          mimeType: cover.mimeType,
          caption: 'Cover photo',
        });
      }

      router.replace(`/picnic/${created.id}`);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not save plan.');
    } finally {
      setSaving(false);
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
      <Text style={[styles.label, { color: c.textSecondary }]}>Plan Type</Text>
      <View style={styles.chipWrap}>
        {(Object.keys(EVENT_TYPE_META) as EventType[]).map((type) => {
          const meta = EVENT_TYPE_META[type];
          const active = eventType === type;
          return (
            <Pressable
              key={type}
              onPress={() => setEventType(type)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? c.primarySoft : c.card,
                  borderColor: active ? c.primary : c.border,
                },
              ]}
            >
              <Text style={{ color: active ? c.primary : c.text, fontWeight: '600', fontSize: 13 }}>
                {meta.emoji} {meta.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        onPress={handlePickCover}
        style={[styles.coverBox, { backgroundColor: c.card, borderColor: c.border }]}
      >
        {cover ? (
          <Image source={{ uri: cover.uri }} style={styles.coverImg} contentFit="cover" />
        ) : (
          <View style={{ alignItems: 'center', gap: 6 }}>
            <Text style={{ fontSize: 30 }}>🖼️</Text>
            <Text style={{ color: c.primary, fontWeight: '700' }}>Pick Cover Photo (auto-compressed)</Text>
          </View>
        )}
      </Pressable>

      <Text style={[styles.label, { color: c.textSecondary }]}>Title *</Text>
      <TextInput
        placeholder="e.g. Taki Winter Picnic 2027"
        placeholderTextColor={c.textMuted}
        value={title}
        onChangeText={setTitle}
        style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.card }]}
      />

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.label, { color: c.textSecondary }]}>Date</Text>
          <Pressable
            onPress={() => setShowDatePicker(true)}
            style={[styles.input, { borderColor: c.border, backgroundColor: c.card, justifyContent: 'center' }]}
          >
            <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>📅 {eventDate}</Text>
          </Pressable>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.label, { color: c.textSecondary }]}>Meet Time</Text>
          <Pressable
            onPress={() => setShowTimePicker(true)}
            style={[styles.input, { borderColor: c.border, backgroundColor: c.card, justifyContent: 'center' }]}
          >
            <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>⏰ {meetTime}</Text>
          </Pressable>
        </View>
      </View>

      {showDatePicker && (
        <DateTimePicker
          value={dateObj}
          mode="date"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={onChangeDate}
        />
      )}
      {showTimePicker && (
        <DateTimePicker
          value={dateObj}
          mode="time"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          onChange={onChangeTime}
        />
      )}

      <Text style={[styles.label, { color: c.textSecondary }]}>Spot / Venue</Text>
      <TextInput
        placeholder="e.g. Taki Eco Park"
        placeholderTextColor={c.textMuted}
        value={spotName}
        onChangeText={setSpotName}
        style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.card }]}
      />

      <Text style={[styles.label, { color: c.textSecondary }]}>Google Maps Link (optional)</Text>
      <TextInput
        placeholder="https://maps.google.com/..."
        placeholderTextColor={c.textMuted}
        autoCapitalize="none"
        value={mapUrl}
        onChangeText={setMapUrl}
        style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.card }]}
      />

      <Text style={[styles.label, { color: c.textSecondary }]}>
        Kid Share Rule (for this plan)
      </Text>
      <View style={styles.row}>
        {KID_PRESETS.map((p) => {
          const active = kidRatio === p.value;
          return (
            <Pressable
              key={p.value}
              onPress={() => setKidRatio(p.value)}
              style={[
                styles.chip,
                {
                  flex: 1,
                  alignItems: 'center',
                  backgroundColor: active ? c.greenSoft : c.card,
                  borderColor: active ? c.green : c.border,
                },
              ]}
            >
              <Text style={{ color: active ? c.green : c.text, fontWeight: '700', fontSize: 12 }}>
                {p.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.label, { color: c.textSecondary }]}>Status</Text>
      <View style={styles.row}>
        {(['planning', 'confirmed', 'completed'] as const).map((st) => {
          const active = status === st;
          return (
            <Pressable
              key={st}
              onPress={() => setStatus(st)}
              style={[
                styles.chip,
                {
                  flex: 1,
                  alignItems: 'center',
                  backgroundColor: active ? c.primarySoft : c.card,
                  borderColor: active ? c.primary : c.border,
                },
              ]}
            >
              <Text style={{ color: active ? c.primary : c.text, fontWeight: '700', fontSize: 12, textTransform: 'capitalize' }}>
                {st}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.label, { color: c.textSecondary }]}>Notes</Text>
      <TextInput
        placeholder="Menu, meeting gate, things to carry..."
        placeholderTextColor={c.textMuted}
        multiline
        numberOfLines={3}
        value={notes}
        onChangeText={setNotes}
        style={[
          styles.input,
          { color: c.text, borderColor: c.border, backgroundColor: c.card, minHeight: 80 },
        ]}
      />

      <Pressable
        onPress={handleCreate}
        disabled={saving}
        style={[styles.primaryBtn, { backgroundColor: c.primary, opacity: saving ? 0.6 : 1 }]}
      >
        <Text style={{ color: c.primaryText, fontWeight: '800', fontSize: 16 }}>
          {saving ? 'Saving...' : existing ? 'Save Event Changes' : 'Create Plan & Drive Folder'}
        </Text>
      </Pressable>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 36 },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  coverBox: {
    height: 150,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverImg: { width: '100%', height: '100%' },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, fontSize: 15 },
  row: { flexDirection: 'row', gap: 10 },
  primaryBtn: { paddingVertical: 14, borderRadius: 14, alignItems: 'center', marginTop: 6 },
});
