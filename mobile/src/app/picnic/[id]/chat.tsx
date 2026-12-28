import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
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

import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { db, currentUser, sendMessage, togglePinMessage, createPoll, votePoll, isConnected, refreshFromDrive } =
    useApp();

  const [text, setText] = useState('');
  const [showPollForm, setShowPollForm] = useState(false);
  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState('Option 1, Option 2');

  useEffect(() => {
    if (!isConnected) return;
    const timer = setInterval(() => {
      refreshFromDrive();
    }, 8000);
    return () => clearInterval(timer);
  }, [isConnected, refreshFromDrive]);

  const messages = db.Messages.filter((m) => m.picnic_id === id);
  const pinned = messages.filter((m) => m.is_pinned);
  const polls = db.Polls.filter((p) => p.picnic_id === id);

  const userName = (uid: string) => db.Users.find((u) => u.id === uid)?.name ?? 'Friend';

  const handleSend = async () => {
    if (!text.trim()) return;
    const content = text.trim();
    setText('');
    await sendMessage(id, content);
  };

  const handleCreatePoll = async () => {
    const opts = pollOpts
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!pollQ.trim() || opts.length < 2) {
      Alert.alert('Poll error', 'Enter a question and at least 2 comma-separated options.');
      return;
    }
    await createPoll(id, pollQ.trim(), opts);
    setPollQ('');
    setPollOpts('Option 1, Option 2');
    setShowPollForm(false);
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 80}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        {/* Pinned Banner */}
        {pinned.length > 0 && (
          <View style={[styles.pinBox, { backgroundColor: c.amberSoft, borderColor: c.amber }]}>
            <Text style={{ color: c.amber, fontWeight: '700', fontSize: 11 }}>📌 PINNED</Text>
            <Text style={{ color: c.text, fontSize: 13 }}>{pinned[pinned.length - 1].text}</Text>
          </View>
        )}

        {/* Quick Poll Toggle */}
        <Pressable
          onPress={() => setShowPollForm((v) => !v)}
          style={[styles.pollToggle, { backgroundColor: c.card, borderColor: c.border }]}
        >
          <Text style={{ color: c.primary, fontWeight: '700', fontSize: 13 }}>
            {showPollForm ? 'Close Poll Form' : '📊 + Create Quick Poll (Date / Spot / Menu)'}
          </Text>
        </Pressable>

        {showPollForm && (
          <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <TextInput
              placeholder="Poll question..."
              placeholderTextColor={c.textMuted}
              value={pollQ}
              onChangeText={setPollQ}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <TextInput
              placeholder="Options separated by comma"
              placeholderTextColor={c.textMuted}
              value={pollOpts}
              onChangeText={setPollOpts}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <Pressable onPress={handleCreatePoll} style={[styles.btn, { backgroundColor: c.primary }]}>
              <Text style={{ color: '#fff', fontWeight: '700' }}>Post Poll</Text>
            </Pressable>
          </View>
        )}

        {/* Polls */}
        {polls.map((pl) => {
          const opts: string[] = JSON.parse(pl.options_json || '[]');
          const votes: Record<string, number> = JSON.parse(pl.votes_json || '{}');
          const totalVotes = Object.keys(votes).length;
          const myVote = currentUser ? votes[currentUser.id] : undefined;
          return (
            <View key={pl.id} style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
              <Text style={{ color: c.text, fontWeight: '800', fontSize: 14 }}>
                📊 {pl.question}
              </Text>
              {opts.map((opt, idx) => {
                const count = Object.values(votes).filter((v) => v === idx).length;
                const active = myVote === idx;
                return (
                  <Pressable
                    key={idx}
                    onPress={() => votePoll(pl.id, idx)}
                    style={[
                      styles.pollOpt,
                      {
                        backgroundColor: active ? c.primarySoft : c.cardMuted,
                        borderColor: active ? c.primary : c.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? c.primary : c.text, fontWeight: '600', flex: 1 }}>
                      {opt}
                    </Text>
                    <Text style={{ color: c.textSecondary, fontWeight: '700', fontSize: 12 }}>
                      {count} vote{count !== 1 ? 's' : ''}
                    </Text>
                  </Pressable>
                );
              })}
              <Text style={{ color: c.textMuted, fontSize: 11 }}>{totalVotes} total votes</Text>
            </View>
          );
        })}

        {/* Messages */}
        {messages.map((m) => {
          const mine = m.sender_id === currentUser?.id;
          return (
            <Pressable
              key={m.id}
              onLongPress={() => togglePinMessage(m.id)}
              style={[
                styles.msgBubble,
                mine
                  ? { alignSelf: 'flex-end', backgroundColor: c.primary }
                  : { alignSelf: 'flex-start', backgroundColor: c.card, borderColor: c.border, borderWidth: 1 },
              ]}
            >
              {!mine && (
                <Text style={{ color: c.primary, fontWeight: '700', fontSize: 11, marginBottom: 2 }}>
                  {userName(m.sender_id)}
                </Text>
              )}
              <Text style={{ color: mine ? '#fff' : c.text, fontSize: 14 }}>{m.text}</Text>
              <Text style={{ color: mine ? '#FFEDD5' : c.textMuted, fontSize: 10, marginTop: 3 }}>
                {m.is_pinned ? '📌 ' : ''}Long-press to pin
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Input Bar */}
      <View
        style={[
          styles.composer,
          {
            backgroundColor: c.card,
            borderTopColor: c.border,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        <TextInput
          placeholder="Message the group..."
          placeholderTextColor={c.textMuted}
          value={text}
          onChangeText={setText}
          style={[styles.msgInput, { color: c.text, backgroundColor: c.bg, borderColor: c.border }]}
        />
        <Pressable onPress={handleSend} style={[styles.sendBtn, { backgroundColor: c.primary }]}>
          <Ionicons name="send" size={18} color="#fff" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 10, paddingBottom: 20 },
  pinBox: { padding: 10, borderRadius: 12, borderWidth: 1, gap: 2 },
  pollToggle: { paddingVertical: 10, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  card: { padding: 12, borderRadius: 14, borderWidth: 1, gap: 8 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 },
  btn: { paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  pollOpt: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  msgBubble: { maxWidth: '82%', paddingHorizontal: 13, paddingVertical: 9, borderRadius: 14 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderTopWidth: 1,
  },
  msgInput: { flex: 1, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, fontSize: 14 },
  sendBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
