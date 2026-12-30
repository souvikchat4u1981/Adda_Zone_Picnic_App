import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { ChatTheme } from '@/lib/chatUtils';

interface EmojiCategory {
  id: string;
  icon: string;
  label: string;
  emojis: string[];
}

const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'smileys',
    icon: '😀',
    label: 'Smileys',
    emojis: [
      '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂',
      '🙂', '😉', '😊', '😇', '🥰', '😍', '🤩', '😘',
      '😋', '😛', '😜', '🤪', '😝', '🤑', '🤗', '🤭',
      '🤫', '🤔', '🤐', '🤨', '😐', '😑', '😶', '😏',
      '😒', '🙄', '😬', '😌', '😔', '😪', '😴', '😷',
      '🤒', '🤕', '🤢', '🥵', '🥶', '🥴', '😵', '🤯',
      '🤠', '🥳', '😎', '🤓', '🧐', '😕', '😟', '😮',
      '😲', '😳', '🥺', '😦', '😧', '😭', '😱', '😖',
    ],
  },
  {
    id: 'hands',
    icon: '👍',
    label: 'Hands',
    emojis: [
      '👍', '👎', '👌', '🤌', '🤏', '✌️', '🤞', '🤟',
      '🤘', '🤙', '👈', '👉', '👆', '👇', '☝️', '👋',
      '🤚', '🖐️', '✋', '👏', '🙌', '👐', '🤲', '🤝',
      '🙏', '💪', '🫶', '🫡', '✍️', '💅', '🤦', '🤷',
    ],
  },
  {
    id: 'picnic',
    icon: '🎉',
    label: 'Fun',
    emojis: [
      '🎉', '🎊', '🎈', '🎁', '🎂', '🎵', '🎶', '🎤',
      '🎸', '🥁', '🎲', '🃏', '🎯', '🏏', '⚽', '🏸',
      '🏐', '🏓', '🪁', '🏆', '🥇', '📸', '📷', '🎬',
      '🔥', '✨', '🌟', '⭐', '🌈', '☀️', '🌤️', '⛅',
      '🌧️', '❄️', '🌊', '🏖️', '🏕️', '🌳', '🌴', '🌸',
    ],
  },
  {
    id: 'food',
    icon: '🍗',
    label: 'Food',
    emojis: [
      '🍗', '🍖', '🍔', '🍟', '🍕', '🌭', '🥪', '🌮',
      '🍛', '🍚', '🍜', '🍲', '🥘', '🍳', '🥚', '🥗',
      '🍎', '🍌', '🍉', '🍇', '🥭', '🍍', '🥥', '🍓',
      '🍰', '🧁', '🍩', '🍪', '🍫', '🍬', '🍦', '🍨',
      '☕', '🍵', '🥤', '🧃', '🍺', '🍻', '🥂', '💧',
    ],
  },
  {
    id: 'travel',
    icon: '🚗',
    label: 'Travel',
    emojis: [
      '🚗', '🚕', '🚙', '🚌', '🚐', '🏍️', '🛵', '🚲',
      '🚂', '🚆', '✈️', '⛵', '🚤', '⛽', '🚦', '🗺️',
      '📍', '📌', '🧭', '⏰', '⌚', '📅', '🗓️', '💰',
      '💵', '💳', '🧾', '📱', '🔋', '🔦', '☂️', '🎒',
    ],
  },
  {
    id: 'hearts',
    icon: '❤️',
    label: 'Hearts',
    emojis: [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍',
      '💔', '❣️', '💕', '💞', '💓', '💗', '💖', '💘',
      '💝', '💯', '✅', '❌', '❗', '❓', '⚠️', '🔔',
      '📢', '💬', '👀', '👑', '💎', '🚀', '⚡', '🕊️',
    ],
  },
];

const QUICK_STICKERS = [
  '🧺 Picnic Time!',
  '🍗 Khabo!',
  '🚗 Berie porlam',
  '📍 Ekhane esho',
  '☕ Chai break',
  '🙌 Ready!',
  '⏰ Time e esho',
  '📸 Group selfie!',
  '💰 Hisab dao',
  '🎶 Gaan bajao',
  '😂 Darun moja!',
  '🙏 Dhonnobad',
];

interface EmojiStickerPickerProps {
  theme: ChatTheme;
  isDark: boolean;
  onSelectEmoji: (emoji: string) => void;
  onSelectSticker: (sticker: string) => void;
  onBackspace: () => void;
}

export function EmojiStickerPicker({
  theme,
  isDark,
  onSelectEmoji,
  onSelectSticker,
  onBackspace,
}: EmojiStickerPickerProps) {
  const [activeTab, setActiveTab] = useState<string>('smileys');
  const activeCat = EMOJI_CATEGORIES.find((c) => c.id === activeTab);
  const subText = isDark ? '#8696A0' : '#667781';

  return (
    <View style={[styles.container, { backgroundColor: theme.inputBg }]}>
      {/* Category Tabs */}
      <View style={[styles.tabRow, { borderBottomColor: isDark ? '#2F3E46' : '#E2E8F0' }]}>
        {EMOJI_CATEGORIES.map((cat) => {
          const active = activeTab === cat.id;
          return (
            <Pressable
              key={cat.id}
              onPress={() => setActiveTab(cat.id)}
              style={[
                styles.tabBtn,
                active && { borderBottomColor: theme.accent, borderBottomWidth: 2.5 },
              ]}
            >
              <Text style={{ fontSize: 18 }}>{cat.icon}</Text>
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => setActiveTab('stickers')}
          style={[
            styles.tabBtn,
            activeTab === 'stickers' && { borderBottomColor: theme.accent, borderBottomWidth: 2.5 },
          ]}
        >
          <Ionicons
            name="albums-outline"
            size={19}
            color={activeTab === 'stickers' ? theme.accent : subText}
          />
        </Pressable>
        <Pressable onPress={onBackspace} style={styles.tabBtn} hitSlop={6}>
          <Ionicons name="backspace-outline" size={20} color={subText} />
        </Pressable>
      </View>

      {/* Grid Body */}
      <ScrollView
        style={styles.gridScroll}
        contentContainerStyle={styles.gridWrap}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {activeTab === 'stickers' ? (
          <View style={styles.stickerGrid}>
            {QUICK_STICKERS.map((st) => (
              <Pressable
                key={st}
                onPress={() => onSelectSticker(st)}
                style={[styles.stickerChip, { backgroundColor: theme.outBubble }]}
              >
                <Text style={{ color: theme.outText, fontSize: 13.5, fontWeight: '700' }}>
                  {st}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          (activeCat?.emojis || []).map((em, i) => (
            <Pressable
              key={`${activeCat?.id}_${i}`}
              onPress={() => onSelectEmoji(em)}
              style={styles.emojiCell}
            >
              <Text style={{ fontSize: 25 }}>{em}</Text>
            </Pressable>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 14,
    overflow: 'hidden',
    height: 220,
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridScroll: {
    flex: 1,
  },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  emojiCell: {
    width: '12.5%',
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    padding: 8,
  },
  stickerChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
  },
});
