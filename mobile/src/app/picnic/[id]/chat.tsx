import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatBubble } from '@/components/ChatBubble';
import { EmojiStickerPicker } from '@/components/EmojiStickerPicker';
import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import {
  formatChatDayLabel,
  formatChatTime,
  getChatDateKey,
  getChatTheme,
} from '@/lib/chatUtils';
import { pickAndCompressImage } from '@/lib/imageUtils';
import type { Message } from '@/types/models';

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  const c = usePalette();
  const theme = getChatTheme(isDark);
  const insets = useSafeAreaInsets();
  const {
    db,
    currentUser,
    sendMessage,
    deleteMessage,
    uploadPhoto,
    togglePinMessage,
    createPoll,
    votePoll,
    isConnected,
    refreshFromDrive,
    getSetting,
    pendingMessageIds,
    failedMessageIds,
    markChatRead,
  } = useApp();

  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const scrollRef = useRef<any>(null);
  const viewerListRef = useRef<FlatList<Message> | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [showEmojiTray, setShowEmojiTray] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [selectedMsg, setSelectedMsg] = useState<Message | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [showPollForm, setShowPollForm] = useState(false);
  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState('Option 1, Option 2');
  const [showScrollDown, setShowScrollDown] = useState(false);

  const messages = [...db.Messages]
    .filter((m) => m.picnic_id === id)
    .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
  const imageMessages = messages.filter((m) => Boolean(m.image_url));
  const activeImageMsg =
    viewerIndex !== null && imageMessages[viewerIndex] ? imageMessages[viewerIndex] : null;
  const pinned = messages.filter((m) => m.is_pinned);
  const polls = db.Polls.filter((p) => p.picnic_id === id);

  const openImageViewer = (msgId: string, url: string) => {
    const byId = imageMessages.findIndex((m) => m.id === msgId);
    if (byId >= 0) {
      setViewerIndex(byId);
      return;
    }
    const byUrl = imageMessages.findIndex((m) => m.image_url === url);
    if (byUrl >= 0) setViewerIndex(byUrl);
  };

  const scrollViewerTo = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= imageMessages.length) return;
    setViewerIndex(nextIdx);
    viewerListRef.current?.scrollToIndex({ index: nextIdx, animated: true });
  };

  const handleViewerScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetX = e.nativeEvent.contentOffset.x;
    const nextIdx = Math.round(offsetX / Math.max(screenWidth, 1));
    if (nextIdx >= 0 && nextIdx < imageMessages.length) {
      setViewerIndex(nextIdx);
    }
  };

  const prevCountRef = useRef(0);
  const lastMarkedReadRef = useRef('');

  useEffect(() => {
    if (!isConnected) return;
    const timer = setInterval(() => {
      refreshFromDrive();
    }, 8000);
    return () => clearInterval(timer);
  }, [isConnected, refreshFromDrive]);

  useEffect(() => {
    if (messages.length === 0 || !currentUser?.id) return;
    const latestIso = messages[messages.length - 1]?.created_at || '';
    if (!latestIso || lastMarkedReadRef.current === latestIso) return;
    lastMarkedReadRef.current = latestIso;
    void markChatRead('picnic', id, latestIso);
  }, [currentUser?.id, id, markChatRead, messages]);

  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      const animated = prevCountRef.current > 0;
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated });
      }, 60);
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  const userName = (uid: string) => db.Users.find((u) => u.id === uid)?.name ?? 'Friend';

  const getMessageReaders = (m: Message): string[] => {
    const msgMs = new Date(m.created_at).getTime();
    if (Number.isNaN(msgMs)) return [];
    return db.Users.filter((u) => {
      if (u.id === m.sender_id) return false;
      const wm = getSetting(`read_p_${id}_${u.id}`, '');
      if (!wm) return false;
      const wmMs = new Date(wm).getTime();
      return !Number.isNaN(wmMs) && wmMs >= msgMs;
    }).map((u) => u.name);
  };

  const getMessageStatus = (m: Message): 'sending' | 'sent' | 'read' | 'failed' => {
    if (pendingMessageIds.includes(m.id)) return 'sending';
    if (failedMessageIds.includes(m.id)) return 'failed';
    if (getMessageReaders(m).length > 0) return 'read';
    return 'sent';
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    setShowScrollDown(distanceFromBottom > 180);
  };

  const handleSend = async () => {
    if (!text.trim() || sending) return;
    const content = text.trim();
    const replyId = replyTo?.id || '';
    setText('');
    setReplyTo(null);
    setShowEmojiTray(false);
    setSending(true);
    try {
      await sendMessage(id, content, false, replyId);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    } finally {
      setSending(false);
    }
  };

  const handleSendSticker = async (sticker: string) => {
    if (sending) return;
    setShowEmojiTray(false);
    setSending(true);
    try {
      await sendMessage(id, sticker, false, replyTo?.id || '');
      setReplyTo(null);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    } finally {
      setSending(false);
    }
  };

  const handleSendPhoto = async () => {
    if (uploadingImg) return;
    try {
      const img = await pickAndCompressImage({ maxWidth: 1080, quality: 0.68, prefix: 'chat' });
      if (!img) return;
      setUploadingImg(true);
      const caption = text.trim();
      setText('');
      const saved = await uploadPhoto({
        picnic_id: id,
        type: 'chat',
        base64: img.base64,
        localUri: img.uri,
        fileName: img.fileName,
        mimeType: img.mimeType,
        caption,
      });
      await sendMessage(id, caption, false, replyTo?.id || '', saved.thumb_url || saved.url || img.uri);
      setReplyTo(null);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      Alert.alert('Photo Error', err instanceof Error ? err.message : 'Could not send photo.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleMessageLongPress = (m: Message) => {
    setSelectedMsg(m);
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
      style={{ flex: 1, backgroundColor: theme.wallpaper }}
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 80}
    >
      {/* Compact Pinned + Poll Top Bar */}
      {pinned.length > 0 ? (
        <View style={[styles.pinBox, { backgroundColor: isDark ? '#182229' : '#FFFBEB', borderBottomColor: c.border }]}>
          <Ionicons name="pin" size={14} color={c.amber} />
          <Text numberOfLines={1} style={{ color: c.text, fontSize: 12.5, flex: 1 }}>
            <Text style={{ fontWeight: '700', color: c.amber }}>Pinned: </Text>
            {pinned[pinned.length - 1].text}
          </Text>
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        onScroll={handleScroll}
        scrollEventThrottle={64}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          if (prevCountRef.current === messages.length && !showScrollDown) {
            scrollRef.current?.scrollToEnd({ animated: false });
          }
        }}
      >
        {/* Quick Poll Toggle */}
        <Pressable
          onPress={() => setShowPollForm((v) => !v)}
          style={[styles.pollToggle, { backgroundColor: theme.inBubble, borderColor: c.border }]}
        >
          <Ionicons name="stats-chart-outline" size={14} color={theme.accent} />
          <Text style={{ color: theme.accent, fontWeight: '700', fontSize: 12.5 }}>
            {showPollForm ? 'Close Poll Form' : 'Create Quick Poll (Date / Spot / Menu)'}
          </Text>
        </Pressable>

        {showPollForm && (
          <View style={[styles.card, { backgroundColor: theme.inBubble, borderColor: c.border }]}>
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
            <Pressable onPress={handleCreatePoll} style={[styles.btn, { backgroundColor: theme.sendBg }]}>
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
            <View key={pl.id} style={[styles.card, { backgroundColor: theme.inBubble, borderColor: c.border }]}>
              <Text style={{ color: c.text, fontWeight: '800', fontSize: 14 }}>
                📊 {pl.question}
              </Text>
              {opts.map((opt, idx) => {
                const count = Object.values(votes).filter((v) => v === idx).length;
                const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                const active = myVote === idx;
                return (
                  <Pressable
                    key={idx}
                    onPress={() => votePoll(pl.id, idx)}
                    style={[
                      styles.pollOpt,
                      {
                        backgroundColor: active ? (isDark ? '#0B3A32' : '#E7F8F3') : c.cardMuted,
                        borderColor: active ? theme.accent : c.border,
                      },
                    ]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: active ? theme.accent : c.text, fontWeight: '600' }}>
                        {active ? '✓ ' : ''}{opt}
                      </Text>
                      <View style={[styles.barTrack, { backgroundColor: c.border }]}>
                        <View
                          style={[
                            styles.barFill,
                            { width: `${pct}%`, backgroundColor: active ? theme.accent : c.textMuted },
                          ]}
                        />
                      </View>
                    </View>
                    <Text style={{ color: c.textSecondary, fontWeight: '700', fontSize: 12 }}>
                      {count}
                    </Text>
                  </Pressable>
                );
              })}
              <Text style={{ color: c.textMuted, fontSize: 11 }}>{totalVotes} total vote{totalVotes === 1 ? '' : 's'}</Text>
            </View>
          );
        })}

        {/* Messages with Day Dividers & Grouping */}
        {messages.length === 0 ? (
          <View style={[styles.dayPill, { backgroundColor: theme.dayPillBg, marginTop: 24 }]}>
            <Text style={{ color: theme.dayPillText, fontSize: 12 }}>
              No messages yet — say hi to the group!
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
            const repliedMsg = m.reply_to_id
              ? messages.find((x) => x.id === m.reply_to_id)
              : null;

            return (
              <React.Fragment key={m.id}>
                {showDayPill && formatChatDayLabel(m.created_at) ? (
                  <View style={[styles.dayPill, { backgroundColor: theme.dayPillBg }]}>
                    <Text style={[styles.dayPillText, { color: theme.dayPillText }]}>
                      {formatChatDayLabel(m.created_at)}
                    </Text>
                  </View>
                ) : null}
                <ChatBubble
                  text={m.text}
                  imageUrl={m.image_url}
                  senderId={m.sender_id}
                  senderName={userName(m.sender_id)}
                  createdAt={m.created_at}
                  isMine={mine}
                  showSender={isFirstInGroup}
                  isFirstInGroup={isFirstInGroup}
                  isPinned={m.is_pinned}
                  status={mine ? getMessageStatus(m) : 'sent'}
                  replyTo={
                    repliedMsg
                      ? { senderName: userName(repliedMsg.sender_id), text: repliedMsg.text || '📷 Photo' }
                      : null
                  }
                  theme={theme}
                  isDark={isDark}
                  onLongPress={() => handleMessageLongPress(m)}
                  onImagePress={(url) => openImageViewer(m.id, url)}
                />
              </React.Fragment>
            );
          })
        )}
      </ScrollView>

      {/* Jump to bottom button */}
      {showScrollDown ? (
        <Pressable
          onPress={() => scrollRef.current?.scrollToEnd({ animated: true })}
          style={[
            styles.scrollDownBtn,
            {
              backgroundColor: theme.inBubble,
              bottom: Math.max(insets.bottom, Platform.OS === 'android' ? 28 : 10) + (replyTo ? 124 : 76),
            },
          ]}
        >
          <Ionicons name="chevron-down" size={20} color={c.textSecondary} />
        </Pressable>
      ) : null}

      {/* Composer */}
      <View
        style={[
          styles.composerOuter,
          {
            backgroundColor: theme.composerBg,
            paddingBottom: Platform.OS === 'android' ? Math.max(insets.bottom, 18) + 14 : Math.max(insets.bottom, 10),
          },
        ]}
      >
        {replyTo ? (
          <View style={[styles.replyPreview, { backgroundColor: theme.inputBg, borderLeftColor: theme.accent }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.accent, fontWeight: '700', fontSize: 12 }}>
                Replying to {userName(replyTo.sender_id)}
              </Text>
              <Text numberOfLines={1} style={{ color: c.textSecondary, fontSize: 12 }}>
                {replyTo.text}
              </Text>
            </View>
            <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
              <Ionicons name="close" size={18} color={c.textMuted} />
            </Pressable>
          </View>
        ) : null}

        {showEmojiTray ? (
          <EmojiStickerPicker
            theme={theme}
            isDark={isDark}
            onSelectEmoji={(em) => setText((prev) => prev + em)}
            onSelectSticker={handleSendSticker}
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
              placeholder="Message"
              placeholderTextColor={c.textMuted}
              value={text}
              onChangeText={setText}
              multiline
              maxLength={1000}
              style={[styles.msgInput, { color: c.text }]}
            />
            <Pressable
              disabled={uploadingImg}
              onPress={handleSendPhoto}
              hitSlop={6}
              style={styles.iconBtn}
            >
              {uploadingImg ? (
                <ActivityIndicator size="small" color={theme.accent} />
              ) : (
                <Ionicons name="image-outline" size={22} color={c.textMuted} />
              )}
            </Pressable>
          </View>
          <Pressable
            disabled={sending || !text.trim()}
            onPress={handleSend}
            style={[
              styles.sendBtn,
              { backgroundColor: theme.sendBg, opacity: sending || !text.trim() ? 0.55 : 1 },
            ]}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Ionicons name="send" size={18} color="#fff" />
            )}
          </Pressable>
        </View>
      </View>

      {/* Message action sheet (avoids Android Alert 3-button limit) */}
      <Modal
        visible={Boolean(selectedMsg)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedMsg(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setSelectedMsg(null)}>
          {selectedMsg ? (() => {
            const m = selectedMsg;
            const canDelete = m.sender_id === currentUser?.id || currentUser?.role === 'admin';
            const readers = getMessageReaders(m);
            const preview = m.text
              ? m.text.length > 90
                ? `${m.text.slice(0, 90)}…`
                : m.text
              : '📷 Photo';
            return (
              <Pressable
                style={[
                  styles.sheetCard,
                  { backgroundColor: c.card, borderColor: c.border, paddingBottom: Math.max(insets.bottom, 14) },
                ]}
                onPress={(e) => e.stopPropagation()}
              >
                <Text style={[styles.sheetTitle, { color: c.text }]}>{userName(m.sender_id)}</Text>
                <Text style={{ color: c.textMuted, fontSize: 12, marginBottom: 8 }} numberOfLines={2}>
                  {preview}
                </Text>

                <Pressable
                  style={styles.sheetRow}
                  onPress={() => {
                    setSelectedMsg(null);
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
                  }}
                >
                  <Ionicons name="checkmark-done-outline" size={20} color="#3B82F6" />
                  <Text style={[styles.sheetRowText, { color: c.text }]}>
                    Read info ({readers.length})
                  </Text>
                </Pressable>

                <Pressable
                  style={styles.sheetRow}
                  onPress={() => {
                    setReplyTo(m);
                    setSelectedMsg(null);
                  }}
                >
                  <Ionicons name="arrow-undo-outline" size={20} color={c.text} />
                  <Text style={[styles.sheetRowText, { color: c.text }]}>Reply</Text>
                </Pressable>

                <Pressable
                  style={styles.sheetRow}
                  onPress={() => {
                    setSelectedMsg(null);
                    togglePinMessage(m.id);
                  }}
                >
                  <Ionicons name="pin-outline" size={20} color={c.text} />
                  <Text style={[styles.sheetRowText, { color: c.text }]}>
                    {m.is_pinned ? 'Unpin message' : 'Pin message'}
                  </Text>
                </Pressable>

                {canDelete ? (
                  <Pressable
                    style={styles.sheetRow}
                    onPress={() => {
                      setSelectedMsg(null);
                      Alert.alert('Delete message?', 'This will remove the message for everyone.', [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: () => {
                            if (replyTo?.id === m.id) setReplyTo(null);
                            deleteMessage(m.id);
                          },
                        },
                      ]);
                    }}
                  >
                    <Ionicons name="trash-outline" size={20} color="#EF4444" />
                    <Text style={[styles.sheetRowText, { color: '#EF4444', fontWeight: '700' }]}>
                      Delete message
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  style={[styles.sheetRow, { justifyContent: 'center', marginTop: 4 }]}
                  onPress={() => setSelectedMsg(null)}
                >
                  <Text style={{ color: c.textMuted, fontWeight: '700', fontSize: 14 }}>Cancel</Text>
                </Pressable>
              </Pressable>
            );
          })() : null}
        </Pressable>
      </Modal>

      {/* Swipeable Full-Screen Photo Viewer (WhatsApp style) */}
      <Modal
        visible={viewerIndex !== null && imageMessages.length > 0}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerIndex(null)}
      >
        <View style={styles.viewerBackdrop}>
          <View style={[styles.viewerTopBar, { paddingTop: Math.max(insets.top, 16) + 8 }]}>
            <Pressable
              onPress={() => setViewerIndex(null)}
              hitSlop={10}
              style={styles.viewerIconBtn}
            >
              <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
            </Pressable>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={styles.viewerCounter}>
                {viewerIndex !== null ? `${viewerIndex + 1} / ${imageMessages.length}` : ''}
              </Text>
              {activeImageMsg ? (
                <Text style={styles.viewerMeta} numberOfLines={1}>
                  {userName(activeImageMsg.sender_id)}
                  {formatChatDayLabel(activeImageMsg.created_at)
                    ? ` · ${formatChatDayLabel(activeImageMsg.created_at)}`
                    : ''}
                  {` · ${formatChatTime(activeImageMsg.created_at)}`}
                </Text>
              ) : null}
            </View>
            <View style={styles.viewerIconBtn} />
          </View>

          {viewerIndex !== null ? (
            <FlatList
              ref={viewerListRef}
              data={imageMessages}
              keyExtractor={(item) => item.id}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              initialScrollIndex={Math.min(viewerIndex, Math.max(imageMessages.length - 1, 0))}
              getItemLayout={(_, index) => ({
                length: screenWidth,
                offset: screenWidth * index,
                index,
              })}
              onMomentumScrollEnd={handleViewerScrollEnd}
              renderItem={({ item }) => (
                <View
                  style={{
                    width: screenWidth,
                    height: screenHeight - 160,
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                >
                  <Image
                    source={{ uri: item.image_url }}
                    style={{ width: screenWidth, height: '100%' }}
                    contentFit="contain"
                    transition={120}
                  />
                </View>
              )}
            />
          ) : null}

          {viewerIndex !== null && viewerIndex > 0 ? (
            <Pressable
              onPress={() => scrollViewerTo(viewerIndex - 1)}
              style={[styles.navArrow, { left: 10 }]}
              hitSlop={10}
            >
              <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
            </Pressable>
          ) : null}
          {viewerIndex !== null && viewerIndex < imageMessages.length - 1 ? (
            <Pressable
              onPress={() => scrollViewerTo(viewerIndex + 1)}
              style={[styles.navArrow, { right: 10 }]}
              hitSlop={10}
            >
              <Ionicons name="chevron-forward" size={26} color="#FFFFFF" />
            </Pressable>
          ) : null}

          <View style={[styles.viewerBottomBar, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
            {activeImageMsg?.text ? (
              <Text style={styles.viewerCaption}>{activeImageMsg.text}</Text>
            ) : (
              <Text style={styles.viewerHint}>Swipe left or right to browse chat photos</Text>
            )}
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 14 },
  pinBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pollToggle: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  card: { padding: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, gap: 8, marginBottom: 8 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 },
  btn: { paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  pollOpt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  barTrack: { height: 4, borderRadius: 2, overflow: 'hidden', marginTop: 3 },
  barFill: { height: 4, borderRadius: 2 },
  dayPill: {
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 8,
    marginVertical: 8,
    elevation: 1,
  },
  dayPillText: { fontSize: 11.5, fontWeight: '600' },
  scrollDownBtn: {
    position: 'absolute',
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  composerOuter: {
    paddingHorizontal: 8,
    paddingTop: 6,
    gap: 6,
  },
  replyPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderLeftWidth: 3,
    marginHorizontal: 2,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  emojiTray: {
    borderRadius: 12,
    paddingVertical: 6,
    gap: 6,
  },
  emojiRow: {
    paddingHorizontal: 8,
    gap: 6,
    alignItems: 'center',
  },
  emojiBtn: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  stickerChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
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
  viewerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.96)',
    justifyContent: 'space-between',
  },
  viewerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingBottom: 10,
    backgroundColor: 'rgba(0,0,0,0.45)',
    zIndex: 10,
  },
  viewerIconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerCounter: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  viewerMeta: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 12,
    marginTop: 1,
  },
  navArrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  viewerBottomBar: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
  },
  viewerCaption: {
    color: '#FFFFFF',
    fontSize: 14,
    textAlign: 'center',
  },
  viewerHint: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 12,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 14,
  },
  sheetTitle: { fontSize: 15, fontWeight: '800', marginBottom: 2 },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  sheetRowText: { fontSize: 15, fontWeight: '600' },
});
