import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  formatChatTime,
  getSenderColor,
  type ChatTheme,
} from '@/lib/chatUtils';

interface ChatBubbleProps {
  text: string;
  imageUrl?: string;
  senderId: string;
  senderName: string;
  createdAt: string;
  isMine: boolean;
  showSender: boolean;
  isFirstInGroup: boolean;
  isPinned?: boolean;
  status?: 'sending' | 'sent' | 'read' | 'failed';
  replyTo?: { senderName: string; text: string } | null;
  theme: ChatTheme;
  isDark: boolean;
  onLongPress?: () => void;
  onImagePress?: (url: string) => void;
}

export function ChatBubble({
  text,
  imageUrl,
  senderId,
  senderName,
  createdAt,
  isMine,
  showSender,
  isFirstInGroup,
  isPinned,
  status = 'sent',
  replyTo,
  theme,
  isDark,
  onLongPress,
  onImagePress,
}: ChatBubbleProps) {
  const senderColor = getSenderColor(senderId, isDark);

  return (
    <Pressable
      onLongPress={onLongPress}
      delayLongPress={280}
      style={[
        styles.bubble,
        {
          alignSelf: isMine ? 'flex-end' : 'flex-start',
          backgroundColor: isMine ? theme.outBubble : theme.inBubble,
          marginTop: isFirstInGroup ? 8 : 2,
          borderTopRightRadius: isMine && isFirstInGroup ? 2 : 12,
          borderTopLeftRadius: !isMine && isFirstInGroup ? 2 : 12,
        },
      ]}
    >
      {showSender && !isMine ? (
        <Text style={[styles.sender, { color: senderColor }]} numberOfLines={1}>
          {senderName}
        </Text>
      ) : null}

      {replyTo ? (
        <View
          style={[
            styles.quoteBox,
            { backgroundColor: theme.quoteBg, borderLeftColor: theme.accent },
          ]}
        >
          <Text style={[styles.quoteName, { color: theme.accent }]} numberOfLines={1}>
            {replyTo.senderName}
          </Text>
          <Text style={[styles.quoteText, { color: theme.metaText }]} numberOfLines={2}>
            {replyTo.text}
          </Text>
        </View>
      ) : null}

      {imageUrl ? (
        <Pressable
          onPress={() => onImagePress?.(imageUrl)}
          style={styles.imageWrap}
        >
          <Image
            source={{ uri: imageUrl }}
            style={styles.chatImage}
            contentFit="cover"
          />
        </Pressable>
      ) : null}

      <View style={styles.bodyWrap}>
        {text ? (
          <Text style={[styles.msgText, { color: isMine ? theme.outText : theme.inText }]}>
            {text}
          </Text>
        ) : null}
        <View style={styles.metaRow}>
          {isPinned ? (
            <Ionicons name="pin" size={11} color={theme.metaText} />
          ) : null}
          <Text style={[styles.timeText, { color: theme.metaText }]}>
            {formatChatTime(createdAt)}
          </Text>
          {isMine ? (
            status === 'sending' ? (
              <Ionicons name="time-outline" size={13} color={theme.metaText} />
            ) : status === 'failed' ? (
              <Ionicons name="alert-circle-outline" size={14} color="#EF4444" />
            ) : status === 'read' ? (
              <Ionicons name="checkmark-done" size={14} color={theme.tickColor} />
            ) : (
              <Ionicons name="checkmark" size={14} color={theme.metaText} />
            )
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bubble: {
    maxWidth: '82%',
    minWidth: 84,
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: 5,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  sender: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  quoteBox: {
    borderLeftWidth: 3,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginBottom: 4,
  },
  quoteName: {
    fontSize: 11,
    fontWeight: '700',
  },
  quoteText: {
    fontSize: 12,
  },
  imageWrap: {
    borderRadius: 8,
    overflow: 'hidden',
    marginBottom: 4,
  },
  chatImage: {
    width: 220,
    height: 180,
    borderRadius: 8,
  },
  bodyWrap: {
    gap: 2,
  },
  msgText: {
    fontSize: 15,
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 3,
    marginTop: 1,
  },
  timeText: {
    fontSize: 10.5,
  },
});
