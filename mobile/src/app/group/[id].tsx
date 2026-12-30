import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatBubble } from '@/components/ChatBubble';
import { EmojiStickerPicker } from '@/components/EmojiStickerPicker';
import { GroupLiveMap, type MapPin } from '@/components/GroupLiveMap';
import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import {
  formatChatDayLabel,
  getChatDateKey,
  getChatTheme,
} from '@/lib/chatUtils';
import {
  callPhone,
  openInMaps,
  openWhatsApp,
  timeAgo,
} from '@/lib/locationUtils';

export default function SubGroupDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  const c = usePalette();
  const theme = getChatTheme(isDark);
  const insets = useSafeAreaInsets();
  const {
    db,
    currentUser,
    sendGroupMessage,
    deleteGroupMessage,
    toggleGroupMember,
    pingUser,
    addReminder,
    isConnected,
    refreshFromDrive,
    getSetting,
    pendingMessageIds,
    failedMessageIds,
    markChatRead,
  } = useApp();

  const scrollRef = useRef<any>(null);
  const prevCountRef = useRef(0);
  const lastMarkedReadRef = useRef('');
  const [tab, setTab] = useState<'chat' | 'members'>('chat');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [calling, setCalling] = useState(false);
  const [showEmojiTray, setShowEmojiTray] = useState(false);

  const group = (db.Sub_Groups || []).find((g) => g.id === id);
  const messages = [...(db.Group_Messages || [])]
    .filter((m) => m.group_id === id)
    .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));

  useEffect(() => {
    if (!isConnected) return;
    const timer = setInterval(() => {
      refreshFromDrive();
    }, 8000);
    return () => clearInterval(timer);
  }, [isConnected, refreshFromDrive]);

  useEffect(() => {
    if (tab === 'chat' && messages.length > prevCountRef.current) {
      const animated = prevCountRef.current > 0;
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated }), 60);
    }
    prevCountRef.current = messages.length;
  }, [messages.length, tab]);

  useEffect(() => {
    if (tab !== 'chat' || messages.length === 0 || !currentUser?.id) return;
    const latestIso = messages[messages.length - 1]?.created_at || '';
    if (!latestIso || lastMarkedReadRef.current === latestIso) return;
    lastMarkedReadRef.current = latestIso;
    void markChatRead('group', id, latestIso);
  }, [currentUser?.id, id, markChatRead, messages, tab]);

  if (!group) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: c.bg }}>
        <Text style={{ color: c.text }}>Group not found.</Text>
      </View>
    );
  }

  const memberIds: string[] = JSON.parse(group.member_ids_json || '[]');
  const userName = (uid: string) => db.Users.find((u) => u.id === uid)?.name ?? 'Friend';

  const getMessageReaders = (m: { sender_id: string; created_at: string }): string[] => {
    const msgMs = new Date(m.created_at).getTime();
    if (Number.isNaN(msgMs)) return [];
    return db.Users.filter((u) => {
      if (u.id === m.sender_id || !memberIds.includes(u.id)) return false;
      const wm = getSetting(`read_g_${id}_${u.id}`, '');
      if (!wm) return false;
      const wmMs = new Date(wm).getTime();
      return !Number.isNaN(wmMs) && wmMs >= msgMs;
    }).map((u) => u.name);
  };

  const getMessageStatus = (m: { id: string; sender_id: string; created_at: string }): 'sending' | 'sent' | 'read' | 'failed' => {
    if (pendingMessageIds.includes(m.id)) return 'sending';
    if (failedMessageIds.includes(m.id)) return 'failed';
    if (getMessageReaders(m).length > 0) return 'read';
    return 'sent';
  };

  const handleSend = async () => {
    if (!text.trim() || sending) return;
    const msg = text.trim();
    setText('');
    setSending(true);
    try {
      await sendGroupMessage(id, msg);
    } finally {
      setSending(false);
    }
  };

  const handleMessageLongPress = (m: { id: string; sender_id: string; text: string; created_at: string }) => {
    const canDelete = m.sender_id === currentUser?.id || currentUser?.role === 'admin';
    const readers = getMessageReaders(m);
    const preview = m.text.length > 80 ? `${m.text.slice(0, 80)}…` : m.text;
    const buttons: Array<{ text: string; style?: 'cancel' | 'destructive' | 'default'; onPress?: () => void }> = [
      {
        text: `Read info (${readers.length})`,
        onPress: () => {
          Alert.alert(
            'Message Info',
            readers.length > 0
              ? `Read by (${readers.length}):\n${readers.join(', ')}`
              : pendingMessageIds.includes(m.id)
                ? 'Still saving to Google Sheet…'
                : failedMessageIds.includes(m.id)
                  ? 'Failed to save to Google Sheet.'
                  : 'Saved in Google Sheet.\nNot read by anyone yet.'
          );
        },
      },
    ];
    if (canDelete) {
      buttons.push({
        text: 'Delete message',
        style: 'destructive',
        onPress: () => {
          Alert.alert('Delete message?', preview, [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: () => deleteGroupMessage(m.id),
            },
          ]);
        },
      });
    }
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(userName(m.sender_id), preview, buttons);
  };

  const handlePing = async (targetUserId: string, name: string) => {
    await pingUser(targetUserId, `Hey ${name}, ${group.name}-e kothay achis?`, '', group.id);
    Alert.alert('Ping Sent!', `Sent quick nudge to ${name}.`);
  };

  const handleCallAll = async () => {
    if (calling) return;
    setCalling(true);
    try {
      const memberNames = memberIds.map((uid) => userName(uid)).join(', ');
      const callText = `📢 @all — Cholo sobai ${group.name}-e chole esho!`;
      await addReminder({
        picnic_id: '',
        group_id: group.id,
        type: 'meetup',
        target_user_id: '',
        title: `${group.emoji || '👥'} ${group.name} Call`,
        message: callText,
        remind_at: new Date().toISOString(),
        location: '',
        map_url: '',
        created_by: currentUser?.id || 'u1',
        is_broadcast: true,
      });
      await sendGroupMessage(group.id, callText);
      await Share.share({
        message: `${group.emoji || '👥'} *${group.name}*\n${callText}\nMembers: ${memberNames}`,
      });
    } finally {
      setCalling(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 80}
    >
      <View style={[styles.headerCard, { backgroundColor: c.card, borderBottomColor: c.border }]}>
        <Text style={{ fontSize: 30 }}>{group.emoji || '👥'}</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 18 }}>{group.name}</Text>
          <Text style={{ color: c.textSecondary, fontSize: 12 }}>
            {memberIds.length} members {group.description ? `· ${group.description}` : ''}
          </Text>
        </View>
        <Pressable
          disabled={calling}
          onPress={handleCallAll}
          style={[styles.toggleBtn, { backgroundColor: c.amberSoft, minWidth: 86, alignItems: 'center' }]}
        >
          {calling ? (
            <ActivityIndicator size="small" color={c.amber} />
          ) : (
            <Text style={{ color: c.amber, fontWeight: '800', fontSize: 12 }}>📢 Call All</Text>
          )}
        </Pressable>
      </View>

      <View style={[styles.tabRow, { backgroundColor: c.card, borderBottomColor: c.border }]}>
        {(['chat', 'members'] as const).map((t) => {
          const active = tab === t;
          return (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[
                styles.tabBtn,
                { borderBottomColor: active ? c.primary : 'transparent', borderBottomWidth: 2 },
              ]}
            >
              <Text style={{ color: active ? c.primary : c.textMuted, fontWeight: '700' }}>
                {t === 'chat' ? `Mini Chat (${messages.length})` : `Members & Location (${memberIds.length})`}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'chat' ? (
        <View style={{ flex: 1, backgroundColor: theme.wallpaper }}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[
              styles.chatContainer,
              { paddingBottom: 14 },
            ]}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          >
            {messages.length === 0 ? (
              <View style={[styles.dayPill, { backgroundColor: theme.dayPillBg, marginTop: 24 }]}>
                <Text style={{ color: theme.dayPillText, fontSize: 12 }}>
                  No messages yet — say hi!
                </Text>
              </View>
            ) : (
              messages.map((m, idx) => {
                const prev = idx > 0 ? messages[idx - 1] : null;
                const dayKey = getChatDateKey(m.created_at);
                const prevDayKey = prev ? getChatDateKey(prev.created_at) : '';
                const showDayPill = dayKey !== prevDayKey;
                const isFirstInGroup = showDayPill || !prev || prev.sender_id !== m.sender_id;
                const mine = m.sender_id === currentUser?.id;

                return (
                  <React.Fragment key={m.id}>
                    {showDayPill && formatChatDayLabel(m.created_at) ? (
                      <View style={[styles.dayPill, { backgroundColor: theme.dayPillBg }]}>
                        <Text style={{ color: theme.dayPillText, fontSize: 11.5, fontWeight: '600' }}>
                          {formatChatDayLabel(m.created_at)}
                        </Text>
                      </View>
                    ) : null}
                    <ChatBubble
                      text={m.text}
                      senderId={m.sender_id}
                      senderName={userName(m.sender_id)}
                      createdAt={m.created_at}
                      isMine={mine}
                      showSender={isFirstInGroup}
                      isFirstInGroup={isFirstInGroup}
                      status={mine ? getMessageStatus(m) : 'sent'}
                      theme={theme}
                      isDark={isDark}
                      onLongPress={() => handleMessageLongPress(m)}
                    />
                  </React.Fragment>
                );
              })
            )}
          </ScrollView>
          <View
            style={[
              styles.composerOuter,
              {
                backgroundColor: theme.composerBg,
                paddingBottom: Platform.OS === 'android' ? Math.max(insets.bottom, 18) + 14 : Math.max(insets.bottom, 10),
              },
            ]}
          >
            {showEmojiTray ? (
              <EmojiStickerPicker
                theme={theme}
                isDark={isDark}
                onSelectEmoji={(em) => setText((prev) => prev + em)}
                onSelectSticker={async (st) => {
                  setShowEmojiTray(false);
                  await sendGroupMessage(id, st);
                }}
                onBackspace={() => setText((prev) => Array.from(prev).slice(0, -1).join(''))}
              />
            ) : null}
            <View style={styles.composerRow}>
              <View style={[styles.inputPill, { backgroundColor: theme.inputBg }]}>
                <Pressable
                  onPress={() => setShowEmojiTray((v) => !v)}
                  hitSlop={6}
                  style={styles.iconBtn}
                >
                  <Ionicons
                    name={showEmojiTray ? 'keypad-outline' : 'happy-outline'}
                    size={22}
                    color={showEmojiTray ? theme.accent : c.textMuted}
                  />
                </Pressable>
                <TextInput
                  placeholder={`Message ${group.name}...`}
                  placeholderTextColor={c.textMuted}
                  value={text}
                  onChangeText={setText}
                  multiline
                  maxLength={1000}
                  style={[styles.msgInput, { color: c.text }]}
                />
              </View>
              <Pressable
                disabled={sending || !text.trim()}
                onPress={async () => {
                  setShowEmojiTray(false);
                  await handleSend();
                }}
                style={[styles.sendBtn, { backgroundColor: theme.sendBg, opacity: sending || !text.trim() ? 0.55 : 1 }]}
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Ionicons name="send" size={18} color="#fff" />
                )}
              </Pressable>
            </View>
          </View>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.chatContainer,
            { paddingBottom: Math.max(insets.bottom, 16) + 20 },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <GroupLiveMap
            height={230}
            pins={(db.Live_Locations || [])
              .filter((l) => l.is_sharing && memberIds.includes(l.user_id))
              .map((l): MapPin => {
                const u = db.Users.find((x) => x.id === l.user_id);
                return {
                  id: l.id,
                  name: u?.name || 'Friend',
                  lat: l.lat,
                  lng: l.lng,
                  status: l.status_note,
                  updatedLabel: timeAgo(l.updated_at),
                  isMe: l.user_id === currentUser?.id,
                };
              })}
          />
          {db.Users.map((u) => {
            const inGroup = memberIds.includes(u.id);
            const loc = (db.Live_Locations || []).find((l) => l.user_id === u.id && l.is_sharing);
            return (
              <View
                key={u.id}
                style={[styles.memberCard, { backgroundColor: c.card, borderColor: c.border }]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>
                    {u.name} {inGroup ? '' : '(Not in group)'}
                  </Text>
                  {loc ? (
                    <Text style={{ color: c.green, fontSize: 12 }}>
                      📍 {loc.status_note || 'Sharing live'} · {timeAgo(loc.updated_at)}
                    </Text>
                  ) : (
                    <Text style={{ color: c.textMuted, fontSize: 12 }}>Location not shared</Text>
                  )}
                  <View style={styles.actionsRow}>
                    {loc ? (
                      <Pressable
                        onPress={() => openInMaps(loc.lat, loc.lng, u.name)}
                        style={[styles.miniBtn, { backgroundColor: c.greenSoft }]}
                      >
                        <Text style={{ color: c.green, fontWeight: '700', fontSize: 11 }}>Map ↗</Text>
                      </Pressable>
                    ) : null}
                    {u.phone ? (
                      <Pressable
                        onPress={() => callPhone(u.phone)}
                        style={[styles.miniBtn, { backgroundColor: c.blueSoft }]}
                      >
                        <Text style={{ color: c.blue, fontWeight: '700', fontSize: 11 }}>Call</Text>
                      </Pressable>
                    ) : null}
                    {u.phone ? (
                      <Pressable
                        onPress={() => openWhatsApp(u.phone, `Hey ${u.name}, ${group.name} update!`)}
                        style={[styles.miniBtn, { backgroundColor: c.greenSoft }]}
                      >
                        <Text style={{ color: c.green, fontWeight: '700', fontSize: 11 }}>WA</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => handlePing(u.id, u.name)}
                      style={[styles.miniBtn, { backgroundColor: c.amberSoft }]}
                    >
                      <Text style={{ color: c.amber, fontWeight: '700', fontSize: 11 }}>Ping</Text>
                    </Pressable>
                  </View>
                </View>

                <Pressable
                  onPress={() => toggleGroupMember(group.id, u.id)}
                  style={[
                    styles.toggleBtn,
                    { backgroundColor: inGroup ? c.redSoft : c.primarySoft },
                  ]}
                >
                  <Text style={{ color: inGroup ? c.red : c.primary, fontWeight: '700', fontSize: 12 }}>
                    {inGroup ? 'Remove' : 'Add'}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderBottomWidth: 1,
  },
  tabRow: { flexDirection: 'row', borderBottomWidth: 1 },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  chatContainer: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 14 },
  dayPill: {
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 8,
    marginVertical: 8,
    elevation: 1,
  },
  bubble: { maxWidth: '82%', paddingHorizontal: 13, paddingVertical: 9, borderRadius: 14 },
  composerOuter: {
    paddingHorizontal: 8,
    paddingTop: 6,
    gap: 6,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  inputPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: 22,
    paddingHorizontal: 8,
  },
  iconBtn: {
    paddingHorizontal: 6,
    paddingBottom: 10,
  },
  msgInput: {
    flex: 1,
    paddingHorizontal: 6,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 15,
    maxHeight: 110,
  },
  sendBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  memberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  miniBtn: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  toggleBtn: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10 },
});
