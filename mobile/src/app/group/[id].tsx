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

import { GroupLiveMap, type MapPin } from '@/components/GroupLiveMap';
import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import {
  callPhone,
  openInMaps,
  openWhatsApp,
  timeAgo,
} from '@/lib/locationUtils';

export default function SubGroupDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { db, currentUser, sendGroupMessage, toggleGroupMember, pingUser, addReminder } = useApp();

  const [tab, setTab] = useState<'chat' | 'members'>('chat');
  const [text, setText] = useState('');

  const group = (db.Sub_Groups || []).find((g) => g.id === id);
  if (!group) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: c.bg }}>
        <Text style={{ color: c.text }}>Group not found.</Text>
      </View>
    );
  }

  const memberIds: string[] = JSON.parse(group.member_ids_json || '[]');
  const messages = (db.Group_Messages || []).filter((m) => m.group_id === id);
  const userName = (uid: string) => db.Users.find((u) => u.id === uid)?.name ?? 'Friend';

  const handleSend = async () => {
    if (!text.trim()) return;
    const msg = text.trim();
    setText('');
    await sendGroupMessage(id, msg);
  };

  const handlePing = async (targetUserId: string, name: string) => {
    await pingUser(targetUserId, `Hey ${name}, ${group.name}-e kothay achis?`, '', group.id);
    Alert.alert('Ping Sent!', `Sent quick nudge to ${name}.`);
  };

  const handleCallAll = async () => {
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
          onPress={handleCallAll}
          style={[styles.toggleBtn, { backgroundColor: c.amberSoft }]}
        >
          <Text style={{ color: c.amber, fontWeight: '800', fontSize: 12 }}>📢 Call All</Text>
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
        <>
          <ScrollView
          contentContainerStyle={[
            styles.chatContainer,
            { paddingBottom: Math.max(insets.bottom, 16) + 20 },
          ]}
          keyboardShouldPersistTaps="handled"
        >
            {messages.length === 0 ? (
              <Text style={{ color: c.textMuted, textAlign: 'center', marginTop: 20 }}>
                No messages yet — say hi!
              </Text>
            ) : (
              messages.map((m) => {
                const mine = m.sender_id === currentUser?.id;
                return (
                  <View
                    key={m.id}
                    style={[
                      styles.bubble,
                      mine
                        ? { alignSelf: 'flex-end', backgroundColor: c.primary }
                        : { alignSelf: 'flex-start', backgroundColor: c.card, borderColor: c.border, borderWidth: 1 },
                    ]}
                  >
                    {!mine && (
                      <Text style={{ color: c.primary, fontWeight: '700', fontSize: 11 }}>
                        {userName(m.sender_id)}
                      </Text>
                    )}
                    <Text style={{ color: mine ? '#fff' : c.text, fontSize: 14 }}>{m.text}</Text>
                  </View>
                );
              })
            )}
          </ScrollView>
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
              placeholder={`Message ${group.name}...`}
              placeholderTextColor={c.textMuted}
              value={text}
              onChangeText={setText}
              style={[styles.msgInput, { color: c.text, backgroundColor: c.bg, borderColor: c.border }]}
            />
            <Pressable onPress={handleSend} style={[styles.sendBtn, { backgroundColor: c.primary }]}>
              <Ionicons name="send" size={18} color="#fff" />
            </Pressable>
          </View>
        </>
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
  chatContainer: { padding: 14, gap: 10, paddingBottom: 24 },
  bubble: { maxWidth: '82%', paddingHorizontal: 13, paddingVertical: 9, borderRadius: 14 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderTopWidth: 1,
  },
  msgInput: { flex: 1, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, fontSize: 14 },
  sendBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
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
