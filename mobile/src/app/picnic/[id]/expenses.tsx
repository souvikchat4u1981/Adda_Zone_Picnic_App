import { Ionicons } from '@expo/vector-icons';
import { File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import * as Print from 'expo-print';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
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
import { formatDisplayDate } from '@/lib/dateFormat';
import {
  computeBalances,
  computeMinimumTransfers,
  formatINR,
  getEffectiveHeads,
  getSplitMemberIds,
} from '@/lib/expenseEngine';
import { buildCsvReport, buildHtmlReport, buildWhatsAppReport } from '@/lib/expenseReport';

export default function ExpensesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const {
    db,
    currentUser,
    syncing,
    refreshFromDrive,
    updatePicnic,
    deleteExpense,
    addSettlement,
    confirmSettlement,
    deleteSettlement,
    recalculateAllPicnicSplits,
    recalculateExpenseSplits,
  } = useApp();
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [expandedCollectorId, setExpandedCollectorId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'balances' | 'expenses' | 'settle'>('balances');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Record Advance / Pool Payment modal state (supports multiple treasurers)
  const [showAdvanceModal, setShowAdvanceModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [advFromId, setAdvFromId] = useState('');
  const [advToId, setAdvToId] = useState('');
  const [advAmount, setAdvAmount] = useState('500');
  const [advMethod, setAdvMethod] = useState<'upi' | 'cash'>('upi');
  const [advNote, setAdvNote] = useState('Advance');
  const [advConfirmed, setAdvConfirmed] = useState(true);
  const [openDropdown, setOpenDropdown] = useState<'from' | 'to' | null>(null);
  const [memberSearch, setMemberSearch] = useState('');

  const runBusy = async (key: string, fn: () => Promise<void>) => {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await fn();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusyKey(null);
    }
  };

  const picnic = db.Picnics.find((p) => p.id === id);
  const isClosed = picnic?.status === 'completed';
  const isAdmin = currentUser?.role === 'admin';
  const expenses = db.Expenses.filter((e) => e.picnic_id === id);
  const payers = db.Expense_Payers.filter((p) => p.picnic_id === id);
  const splits = db.Expense_Splits.filter((s) => s.picnic_id === id);
  const settlements = db.Settlements.filter((s) => s.picnic_id === id);

  const rsvps = db.RSVPs.filter((r) => r.picnic_id === id);
  const activeMemberIds = getSplitMemberIds(db.Users, rsvps).filter((uid) => {
    const r = rsvps.find((x) => x.user_id === uid);
    return !r || (r.status !== 'not_going' && getEffectiveHeads(r, picnic?.kid_share_ratio ?? 0.5) > 0);
  });
  const balances = computeBalances({ users: db.Users, payers, splits, settlements });
  const transfers = computeMinimumTransfers(balances);
  const totalSpent = expenses.reduce((a, e) => a + Number(e.total_amount || 0), 0);

  const hasOutdatedSplit = expenses.some((e) => {
    if (e.split_type === 'custom' || e.split_type === 'selected') return false;
    const splitUsers = new Set(splits.filter((s) => s.expense_id === e.id).map((s) => s.user_id));
    if (activeMemberIds.some((uid) => !splitUsers.has(uid))) return true;
    const activeSet = new Set(activeMemberIds);
    return Array.from(splitUsers).some((uid) => !activeSet.has(uid));
  });

  const userName = (uid: string) => {
    const u = db.Users.find((x) => x.id === uid);
    return u?.name ?? 'Member';
  };

  // Multi-treasurer pool summary: group confirmed payments containing "advance" by collector
  const advanceEntries = settlements.filter(
    (s) => s.status === 'confirmed' && String(s.note || '').toLowerCase().includes('advance')
  );
  const totalAdvanceCollected = advanceEntries.reduce((sum, s) => sum + Number(s.amount || 0), 0);
  const collectorMap = new Map<string, { collectorId: string; total: number; count: number }>();
  advanceEntries.forEach((s) => {
    const existing = collectorMap.get(s.to_user_id) ?? {
      collectorId: s.to_user_id,
      total: 0,
      count: 0,
    };
    existing.total += Number(s.amount || 0);
    existing.count += 1;
    collectorMap.set(s.to_user_id, existing);
  });
  const collectorsSummary = Array.from(collectorMap.values()).sort((a, b) => b.total - a.total);

  // Admins first so picking a treasurer is fast, but any member can collect
  const sortedUsersForCollector = [...db.Users].sort((a, b) => {
    if (a.role === 'admin' && b.role !== 'admin') return -1;
    if (a.role !== 'admin' && b.role === 'admin') return 1;
    return a.name.localeCompare(b.name);
  });

  const openAdvanceModal = () => {
    const defaultFrom = currentUser?.id || db.Users[0]?.id || '';
    const defaultAdmin = sortedUsersForCollector.find((u) => u.id !== defaultFrom);
    const defaultTo = defaultAdmin?.id || db.Users.find((u) => u.id !== defaultFrom)?.id || '';
    setAdvFromId(defaultFrom);
    setAdvToId(defaultTo);
    setAdvAmount('500');
    setAdvMethod('upi');
    setAdvNote('Advance');
    setAdvConfirmed(currentUser?.role === 'admin' || currentUser?.id === defaultTo);
    setOpenDropdown(null);
    setMemberSearch('');
    setShowAdvanceModal(true);
  };

  const handleSaveAdvance = async () => {
    const amt = Number(advAmount);
    if (!advFromId || !advToId) {
      Alert.alert('Select Members', 'Choose both who paid and which treasurer collected it.');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      Alert.alert('Invalid Amount', 'Enter an amount greater than 0.');
      return;
    }
    const cleanNote = advNote.trim() || 'Advance';
    const finalNote = cleanNote.toLowerCase().includes('advance') ? cleanNote : `Advance · ${cleanNote}`;
    await runBusy('add_advance', async () => {
      await addSettlement({
        picnic_id: id,
        from_user_id: advFromId,
        to_user_id: advToId,
        amount: amt,
        method: advMethod,
        status: advConfirmed ? 'confirmed' : 'pending',
        note: finalNote,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setShowAdvanceModal(false);
    });
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredBalances = q
    ? balances.filter(
        (b) =>
          b.familyName.toLowerCase().includes(q) ||
          b.name.toLowerCase().includes(q)
      )
    : balances;
  const filteredTransfers = q
    ? transfers.filter(
        (t) =>
          userName(t.fromUserId).toLowerCase().includes(q) ||
          userName(t.toUserId).toLowerCase().includes(q)
      )
    : transfers;
  const filteredSettlements = q
    ? settlements.filter(
        (s) =>
          userName(s.from_user_id).toLowerCase().includes(q) ||
          userName(s.to_user_id).toLowerCase().includes(q)
      )
    : settlements;

  const handleMarkPaid = async (fromUserId: string, toUserId: string, amount: number) => {
    await runBusy(`pay_${fromUserId}_${toUserId}`, async () => {
      await addSettlement({
        picnic_id: id,
        from_user_id: fromUserId,
        to_user_id: toUserId,
        amount,
        method: 'upi',
        status: 'pending',
        note: 'Marked via app',
      });
      Alert.alert('Recorded', 'Marked as paid. Receiver can confirm it below.');
    });
  };

  const getReportInput = () => ({
    picnic,
    users: db.Users,
    rsvps,
    expenses,
    payers,
    settlements,
    balances,
    transfers,
    totalSpent,
  });

  const safeFileSlug = (picnic?.title || 'Adda_Zone_Event')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40) || 'Adda_Zone_Event';

  const handleShareWhatsApp = async () => {
    setShowShareModal(false);
    await Share.share({ message: buildWhatsAppReport(getReportInput()) });
  };

  const handleShareCsvFile = async () => {
    await runBusy('export_csv', async () => {
      const csv = '\uFEFF' + buildCsvReport(getReportInput());
      const file = new File(Paths.cache, `${safeFileSlug}_Report.csv`);
      if (file.exists) file.delete();
      file.create();
      file.write(csv);
      setShowShareModal(false);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'text/csv',
          dialogTitle: 'Share CSV Report (Excel / Sheets)',
        });
      } else {
        await Share.share({ message: buildCsvReport(getReportInput()) });
      }
    });
  };

  const handleSharePdfFile = async () => {
    await runBusy('export_pdf', async () => {
      const html = buildHtmlReport(getReportInput());
      const { uri } = await Print.printToFileAsync({ html });
      setShowShareModal(false);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'Share Event Report PDF',
        });
      } else {
        Alert.alert('Saved', `PDF created at: ${uri}`);
      }
    });
  };

  const handleShareSummary = () => {
    setShowShareModal(true);
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[styles.container, { paddingBottom: Math.max(insets.bottom, 20) + 28 }]}
      refreshControl={
        <RefreshControl refreshing={syncing} onRefresh={refreshFromDrive} tintColor={c.primary} />
      }
    >
      {/* Summary Header */}
      <View style={[styles.summaryCard, { backgroundColor: c.primary }]}>
        <Text style={{ color: '#FFEDD5', fontSize: 13, fontWeight: '600' }}>Total Spend</Text>
        <Text style={{ color: '#FFFFFF', fontSize: 32, fontWeight: '800' }}>{formatINR(totalSpent)}</Text>
        <Text style={{ color: '#FFEDD5', fontSize: 12 }}>
          {expenses.length} expense{expenses.length !== 1 ? 's' : ''} · Kids ratio:{' '}
          {picnic?.kid_share_ratio ?? 0.5}x
        </Text>
        <View style={[styles.row, { marginTop: 8 }]}>
          {isClosed ? (
            <View style={[styles.heroBtn, { backgroundColor: 'rgba(255,255,255,0.22)' }]}>
              <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>🔒 Event Closed</Text>
            </View>
          ) : (
            <Pressable
              onPress={() => router.push(`/picnic/${id}/add-expense`)}
              style={[styles.heroBtn, { backgroundColor: '#FFFFFF' }]}
            >
              <Text style={{ color: c.primary, fontWeight: '800' }}>+ Add Expense</Text>
            </Pressable>
          )}
          <Pressable
            onPress={handleShareSummary}
            style={[styles.heroBtn, { backgroundColor: 'rgba(255,255,255,0.2)' }]}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Share WA ↗</Text>
          </Pressable>
        </View>
        {isAdmin && (
          <Pressable
            disabled={busyKey !== null}
            onPress={() => {
              if (isClosed) {
                Alert.alert(
                  'Reopen Event?',
                  'Members will be able to add/edit expenses and advances again.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Reopen',
                      onPress: () =>
                        runBusy('toggle_lock', async () => {
                          await updatePicnic(id, { status: 'confirmed' });
                          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                        }),
                    },
                  ]
                );
              } else {
                const msg =
                  transfers.length === 0
                    ? 'All balances are settled. Lock this event so no new expenses or advances can be added? You can reopen anytime.'
                    : `Warning: ${transfers.length} pending settlement(s) remain. Still close & lock this event?`;
                Alert.alert('Close & Lock Event?', msg, [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Close Event',
                    style: 'destructive',
                    onPress: () =>
                      runBusy('toggle_lock', async () => {
                        await updatePicnic(id, { status: 'completed' });
                        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                      }),
                  },
                ]);
              }
            }}
            style={[
              styles.heroBtn,
              {
                marginTop: 6,
                paddingVertical: 8,
                backgroundColor: isClosed ? '#FFFFFF' : 'rgba(0,0,0,0.22)',
              },
            ]}
          >
            <Text style={{ color: isClosed ? c.green : '#FFFFFF', fontWeight: '800', fontSize: 12.5 }}>
              {isClosed ? '🔓 Reopen Event (Admin)' : '🔒 Close & Lock Event (Admin)'}
            </Text>
          </Pressable>
        )}
      </View>

      {isClosed && (
        <View style={[styles.card, { backgroundColor: c.cardMuted, borderColor: c.border, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
          <Ionicons name="lock-closed" size={20} color={c.textSecondary} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 13 }}>
              This event is closed & locked
            </Text>
            <Text style={{ color: c.textMuted, fontSize: 12 }}>
              New expenses, advances, edits & settlements are disabled.{isAdmin ? ' Tap Reopen above to unlock.' : ''}
            </Text>
          </View>
        </View>
      )}

      {/* Alert when a new member was added after expenses existed */}
      {!isClosed && hasOutdatedSplit && (
        <Pressable
          disabled={busyKey !== null}
          onPress={() =>
            runBusy('resplit_all', async () => {
              await recalculateAllPicnicSplits(id);
              Alert.alert('Updated!', `All auto-split expenses now match the ${activeMemberIds.length} active going families.`);
            })
          }
          style={[
            styles.card,
            { backgroundColor: c.amberSoft, borderColor: c.amber, flexDirection: 'row', alignItems: 'center', opacity: busyKey === 'resplit_all' ? 0.7 : 1 },
          ]}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: c.amber, fontWeight: '800', fontSize: 13 }}>
              Splits out of sync with RSVP
            </Text>
            <Text style={{ color: c.text, fontSize: 12 }}>
              Tap here to re-split across {activeMemberIds.length} active going families.
            </Text>
          </View>
          {busyKey === 'resplit_all' ? (
            <ActivityIndicator size="small" color={c.amber} />
          ) : (
            <Text style={{ color: c.amber, fontWeight: '800', fontSize: 13 }}>↻ Update</Text>
          )}
        </Pressable>
      )}

      {/* Tab Switcher */}
      <View style={[styles.tabBar, { backgroundColor: c.card, borderColor: c.border }]}>
        {(
          [
            { key: 'balances', label: `Balances` },
            { key: 'expenses', label: `Expenses (${expenses.length})` },
            { key: 'settle', label: `Settle (${transfers.length})` },
          ] as const
        ).map((t) => {
          const active = activeTab === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setActiveTab(t.key);
              }}
              style={[
                styles.tabBtn,
                active && { backgroundColor: c.primary },
              ]}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: active ? '#FFFFFF' : c.textSecondary,
                  fontWeight: '700',
                  fontSize: 12.5,
                }}
              >
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Search bar for Balances & Settle */}
      {(activeTab === 'balances' || activeTab === 'settle') && (
        <View style={[styles.searchBox, { backgroundColor: c.card, borderColor: c.border }]}>
          <Ionicons name="search-outline" size={18} color={c.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={
              activeTab === 'balances'
                ? 'Search family or member...'
                : 'Search payer or receiver...'
            }
            placeholderTextColor={c.textMuted}
            style={[styles.searchInput, { color: c.text }]}
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
          {searchQuery.length > 0 ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={c.textMuted} />
            </Pressable>
          ) : null}
        </View>
      )}

      {/* Multi-Treasurer Advance Pool Summary */}
      {activeTab === 'settle' && (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.sectionTitle, { color: c.text }]}>Advance Pool</Text>
              <Text style={{ color: c.textMuted, fontSize: 12 }}>
                {collectorsSummary.length > 0
                  ? `${formatINR(totalAdvanceCollected)} collected across ${collectorsSummary.length} treasurer${collectorsSummary.length > 1 ? 's' : ''}`
                  : 'Record ₹500 (or any) advance paid to any treasurer.'}
              </Text>
            </View>
            {!isClosed && (
              <Pressable
                onPress={openAdvanceModal}
                style={[styles.smallBtn, { backgroundColor: c.primary, paddingVertical: 8 }]}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 12 }}>+ Advance</Text>
              </Pressable>
            )}
          </View>
          {collectorsSummary.length > 0 && (
            <View style={{ gap: 6 }}>
              {collectorsSummary.map((col) => {
                const isOpen = expandedCollectorId === col.collectorId;
                const colEntries = advanceEntries.filter((s) => s.to_user_id === col.collectorId);
                return (
                  <View
                    key={col.collectorId}
                    style={{
                      backgroundColor: c.cardMuted,
                      borderRadius: 10,
                      overflow: 'hidden',
                    }}
                  >
                    <Pressable
                      onPress={() => setExpandedCollectorId(isOpen ? null : col.collectorId)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingHorizontal: 12,
                        paddingVertical: 9,
                      }}
                    >
                      <Text style={{ color: c.text, fontWeight: '700', fontSize: 13 }}>
                        {userName(col.collectorId)}{' '}
                        <Text style={{ color: c.textMuted, fontWeight: '500', fontSize: 12 }}>
                          ({col.count} payment{col.count > 1 ? 's' : ''}) {isOpen ? '▲' : '▼'}
                        </Text>
                      </Text>
                      <Text style={{ color: c.green, fontWeight: '800', fontSize: 13.5 }}>
                        {formatINR(col.total)}
                      </Text>
                    </Pressable>
                    {isOpen && (
                      <View
                        style={{
                          paddingHorizontal: 12,
                          paddingBottom: 9,
                          paddingTop: 4,
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: c.border,
                          gap: 5,
                        }}
                      >
                        {colEntries.map((s) => (
                          <View
                            key={`col_${s.id}`}
                            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
                          >
                            <Text style={{ color: c.textSecondary, fontSize: 12, flex: 1 }}>
                              • {userName(s.from_user_id)}
                              {s.from_user_id === s.to_user_id ? ' (Self-held)' : ''} · {s.method.toUpperCase()}
                            </Text>
                            <Text style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>
                              {formatINR(s.amount)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </View>
      )}

      {/* Settle Up Suggestions */}
      {activeTab === 'settle' && (
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>Who Owes Whom</Text>
        {transfers.length === 0 ? (
          <Text style={{ color: c.green, fontWeight: '600' }}>✅ All settled up!</Text>
        ) : filteredTransfers.length === 0 ? (
          <Text style={{ color: c.textMuted, fontSize: 13 }}>No matching transfers for "{searchQuery.trim()}".</Text>
        ) : (
          filteredTransfers.map((t, idx) => (
            <View key={idx} style={[styles.transferRow, { borderTopColor: c.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 14 }}>
                  {userName(t.fromUserId)} → {userName(t.toUserId)}
                </Text>
                <Text style={{ color: c.primary, fontWeight: '800', fontSize: 15 }}>
                  {formatINR(t.amount)}
                </Text>
              </View>
              {!isClosed && (
                <Pressable
                  disabled={busyKey !== null}
                  onPress={() => handleMarkPaid(t.fromUserId, t.toUserId, t.amount)}
                  style={[styles.smallBtn, { backgroundColor: c.greenSoft, minWidth: 82, alignItems: 'center' }]}
                >
                  {busyKey === `pay_${t.fromUserId}_${t.toUserId}` ? (
                    <ActivityIndicator size="small" color={c.green} />
                  ) : (
                    <Text style={{ color: c.green, fontWeight: '700', fontSize: 12 }}>Mark Paid</Text>
                  )}
                </Pressable>
              )}
            </View>
          ))
        )}
      </View>
      )}

      {/* Pending / Confirmed Settlements & Advances */}
      {activeTab === 'settle' && filteredSettlements.length > 0 && (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.sectionTitle, { color: c.text }]}>Advances & Repayments Log</Text>
          {filteredSettlements.map((s) => {
            const isAdv = String(s.note || '').toLowerCase().includes('advance');
            const canDelete =
              currentUser?.role === 'admin' ||
              currentUser?.id === s.from_user_id ||
              currentUser?.id === s.to_user_id;
            return (
              <View key={s.id} style={[styles.transferRow, { borderTopColor: c.border }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: c.text, fontWeight: '600', fontSize: 14 }}>
                    {s.from_user_id === s.to_user_id
                      ? `${userName(s.from_user_id)} (Self-held) (${formatINR(s.amount)})`
                      : `${userName(s.from_user_id)} → ${userName(s.to_user_id)} (${formatINR(s.amount)})`}
                  </Text>
                  <Text style={{ color: c.textMuted, fontSize: 12 }}>
                    {isAdv ? 'ADVANCE · ' : ''}
                    {s.method.toUpperCase()} · {s.status.toUpperCase()}
                    {s.note && !isAdv ? ` · ${s.note}` : ''}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {s.status === 'pending' && !isClosed ? (
                    <Pressable
                      disabled={busyKey !== null}
                      onPress={() => runBusy(`confirm_${s.id}`, () => confirmSettlement(s.id))}
                      style={[styles.smallBtn, { backgroundColor: c.primarySoft, minWidth: 72, alignItems: 'center' }]}
                    >
                      {busyKey === `confirm_${s.id}` ? (
                        <ActivityIndicator size="small" color={c.primary} />
                      ) : (
                        <Text style={{ color: c.primary, fontWeight: '700', fontSize: 12 }}>Confirm</Text>
                      )}
                    </Pressable>
                  ) : s.status === 'confirmed' ? (
                    <Ionicons name="checkmark-circle" size={22} color={c.green} />
                  ) : null}
                  {canDelete && !isClosed ? (
                    <Pressable
                      disabled={busyKey !== null}
                      hitSlop={8}
                      onPress={() =>
                        Alert.alert(
                          'Delete entry?',
                          s.from_user_id === s.to_user_id
                            ? `${userName(s.from_user_id)} (Self-held) (${formatINR(s.amount)})`
                            : `${userName(s.from_user_id)} → ${userName(s.to_user_id)} (${formatINR(s.amount)})`,
                          [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: 'Delete',
                              style: 'destructive',
                              onPress: () => runBusy(`del_st_${s.id}`, () => deleteSettlement(s.id)),
                            },
                          ]
                        )
                      }
                    >
                      <Ionicons name="trash-outline" size={17} color={c.red} />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Member Balance Breakdown — Tap any member to see where they spent */}
      {activeTab === 'balances' && (
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[styles.sectionTitle, { color: c.text }]}>
            Balance Sheet ({balances.length}/{db.Users.length})
          </Text>
          {!isClosed && (
            <Pressable
              disabled={busyKey !== null}
              onPress={() =>
                runBusy('resplit_all', async () => {
                  await recalculateAllPicnicSplits(id);
                  Alert.alert('Updated!', `Re-split all expenses across ${activeMemberIds.length} active going families.`);
                })
              }
              style={[styles.smallBtn, { backgroundColor: c.blueSoft, minWidth: 96, alignItems: 'center' }]}
            >
              {busyKey === 'resplit_all' ? (
                <ActivityIndicator size="small" color={c.blue} />
              ) : (
                <Text style={{ color: c.blue, fontWeight: '700', fontSize: 12 }}>↻ Re-split All</Text>
              )}
            </Pressable>
          )}
        </View>
        <Text style={{ color: c.textMuted, fontSize: 11, marginTop: -6 }}>
          Tap any person to see every expense they paid & their share.
        </Text>
        {filteredBalances.length === 0 ? (
          <Text style={{ color: c.textMuted, fontSize: 13, paddingVertical: 8 }}>
            {q ? `No family found for "${searchQuery.trim()}".` : 'No balances yet.'}
          </Text>
        ) : null}
        {filteredBalances.map((b) => {
          const isOpen = expandedUserId === b.userId;
          const paidItems = payers
            .filter((p) => p.user_id === b.userId && Number(p.amount_paid) > 0)
            .map((p) => ({
              expense: expenses.find((e) => e.id === p.expense_id),
              amount: Number(p.amount_paid),
            }))
            .filter((x) => x.expense);
          const shareItems = splits
            .filter((s) => s.user_id === b.userId && Number(s.share_amount) > 0)
            .map((s) => ({
              expense: expenses.find((e) => e.id === s.expense_id),
              amount: Number(s.share_amount),
            }))
            .filter((x) => x.expense);

          return (
            <View key={b.userId} style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: 10, gap: 8 }}>
              <Pressable
                onPress={() => setExpandedUserId(isOpen ? null : b.userId)}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>
                    {b.familyName} {isOpen ? '▲' : '▼'}
                  </Text>
                  <Text style={{ color: c.textMuted, fontSize: 12 }}>
                    Paid {formatINR(b.paid)}
                    {b.sentConfirmed > 0 ? ` · Adv ${formatINR(b.sentConfirmed)}` : ''}
                    {b.receivedConfirmed > 0 ? ` · Held ${formatINR(b.receivedConfirmed)}` : ''}
                    {` · Share ${formatINR(b.share)}`}
                  </Text>
                </View>
                <Text
                  style={{
                    color: b.net > 0 ? c.green : b.net < 0 ? c.red : c.textMuted,
                    fontWeight: '800',
                    fontSize: 15,
                  }}
                >
                  {b.net > 0 ? '+' : ''}
                  {formatINR(b.net)}
                </Text>
              </Pressable>

              {isOpen && (
                <View style={{ backgroundColor: c.cardMuted, borderRadius: 12, padding: 10, gap: 6 }}>
                  <Text style={{ color: c.green, fontWeight: '700', fontSize: 12 }}>
                    Paid For ({paidItems.length}):
                  </Text>
                  {paidItems.length === 0 ? (
                    <Text style={{ color: c.textMuted, fontSize: 12 }}>No payments yet</Text>
                  ) : (
                    paidItems.map((it, i) => (
                      <View key={`p_${i}`} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ color: c.text, fontSize: 12, flex: 1 }}>
                          • {it.expense?.title} ({it.expense?.category})
                        </Text>
                        <Text style={{ color: c.green, fontWeight: '700', fontSize: 12 }}>
                          {formatINR(it.amount)}
                        </Text>
                      </View>
                    ))
                  )}

                  <Text style={{ color: c.textSecondary, fontWeight: '700', fontSize: 12, marginTop: 4 }}>
                    Share Breakdown ({shareItems.length}):
                  </Text>
                  {shareItems.length === 0 ? (
                    <Text style={{ color: c.textMuted, fontSize: 12 }}>No shares yet</Text>
                  ) : (
                    shareItems.map((it, i) => (
                      <View key={`s_${i}`} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ color: c.textSecondary, fontSize: 12, flex: 1 }}>
                          • {it.expense?.title}
                        </Text>
                        <Text style={{ color: c.textSecondary, fontWeight: '700', fontSize: 12 }}>
                          {formatINR(it.amount)}
                        </Text>
                      </View>
                    ))
                  )}
                  {b.sentConfirmed > 0 || b.receivedConfirmed > 0 ? (
                    <View style={{ gap: 2, marginTop: 4 }}>
                      {b.sentConfirmed > 0 ? (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ color: c.blue, fontSize: 12, fontWeight: '700' }}>
                            Advance / Paid Out (Confirmed)
                          </Text>
                          <Text style={{ color: c.blue, fontSize: 12, fontWeight: '700' }}>
                            +{formatINR(b.sentConfirmed)}
                          </Text>
                        </View>
                      ) : null}
                      {b.receivedConfirmed > 0 ? (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ color: c.amber, fontSize: 12, fontWeight: '700' }}>
                            Collected / Held (Confirmed)
                          </Text>
                          <Text style={{ color: c.amber, fontSize: 12, fontWeight: '700' }}>
                            -{formatINR(b.receivedConfirmed)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              )}
            </View>
          );
        })}
      </View>
      )}

      {/* Expense List */}
      {activeTab === 'expenses' && (
      <View style={{ gap: 10 }}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>All Expenses ({expenses.length})</Text>
        {expenses.length === 0 ? (
          <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, alignItems: 'center', paddingVertical: 24 }]}>
            <Text style={{ color: c.textMuted, fontSize: 13 }}>No expenses added yet.</Text>
          </View>
        ) : null}
        {expenses.map((e) => {
          const ep = payers.filter((p) => p.expense_id === e.id);
          const paidText = ep.map((p) => `${userName(p.user_id)} ${formatINR(p.amount_paid)}`).join(', ');
          return (
            <View
              key={e.id}
              style={[styles.expCard, { backgroundColor: c.card, borderColor: c.border }]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{e.title}</Text>
                <Text style={{ color: c.textSecondary, fontSize: 12 }}>
                  {e.category} · {e.split_type.replace('_', ' ')} · {formatDisplayDate(e.date)}
                </Text>
                <Text style={{ color: c.textMuted, fontSize: 12 }}>Paid by: {paidText}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Text style={{ color: c.primary, fontWeight: '800', fontSize: 16 }}>
                  {formatINR(e.total_amount)}
                </Text>
                {!isClosed && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Pressable
                      onPress={() =>
                        router.push(`/picnic/${id}/add-expense?expenseId=${e.id}` as never)
                      }
                    >
                      <Ionicons name="pencil-outline" size={16} color={c.primary} />
                    </Pressable>
                    {e.split_type !== 'custom' && e.split_type !== 'selected' && (
                      <Pressable
                        disabled={busyKey !== null}
                        onPress={() =>
                          runBusy(`split_${e.id}`, async () => {
                            await recalculateExpenseSplits(e.id);
                            Alert.alert('Re-split Done', `"${e.title}" updated for all current members.`);
                          })
                        }
                      >
                        {busyKey === `split_${e.id}` ? (
                          <ActivityIndicator size="small" color={c.blue} />
                        ) : (
                          <Ionicons name="refresh-outline" size={16} color={c.blue} />
                        )}
                      </Pressable>
                    )}
                    <Pressable
                      onPress={() =>
                        Alert.alert('Delete Expense?', e.title, [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Delete', style: 'destructive', onPress: () => deleteExpense(e.id) },
                        ])
                      }
                    >
                      <Ionicons name="trash-outline" size={16} color={c.red} />
                    </Pressable>
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </View>
      )}

      {/* Record Advance / Pool Payment Modal (Multi-Treasurer) */}
      <Modal
        visible={showAdvanceModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAdvanceModal(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View
            style={{
              backgroundColor: c.card,
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
              padding: 18,
              paddingBottom: Math.max(insets.bottom, 16) + 12,
              maxHeight: '88%',
              gap: 12,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>
                Record Advance Payment
              </Text>
              <Pressable onPress={() => setShowAdvanceModal(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={c.textMuted} />
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
              {/* Paid By (Member) — Searchable Dropdown */}
              <View style={{ gap: 6 }}>
                <Text style={{ color: c.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Paid By (Member)
                </Text>
                <Pressable
                  onPress={() => {
                    setOpenDropdown((prev) => (prev === 'from' ? null : 'from'));
                    setMemberSearch('');
                  }}
                  style={[
                    styles.searchBox,
                    {
                      backgroundColor: c.cardMuted,
                      borderColor: openDropdown === 'from' ? c.primary : c.border,
                      justifyContent: 'space-between',
                      paddingVertical: 11,
                    },
                  ]}
                >
                  <Text style={{ color: advFromId ? c.text : c.textMuted, fontWeight: '700', fontSize: 14, flex: 1 }}>
                    {advFromId ? userName(advFromId) : 'Select member...'}
                  </Text>
                  <Ionicons
                    name={openDropdown === 'from' ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={c.textMuted}
                  />
                </Pressable>
                {openDropdown === 'from' && (() => {
                  const mq = memberSearch.trim().toLowerCase();
                  const list = [...db.Users]
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .filter(
                      (u) =>
                        !mq ||
                        u.name.toLowerCase().includes(mq) ||
                        (u.family_name || '').toLowerCase().includes(mq)
                    );
                  return (
                    <View
                      style={{
                        borderWidth: 1,
                        borderColor: c.border,
                        borderRadius: 12,
                        backgroundColor: c.bg,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          borderBottomWidth: 1,
                          borderBottomColor: c.border,
                        }}
                      >
                        <Ionicons name="search-outline" size={16} color={c.textMuted} />
                        <TextInput
                          value={memberSearch}
                          onChangeText={setMemberSearch}
                          placeholder="Search member..."
                          placeholderTextColor={c.textMuted}
                          style={{ flex: 1, color: c.text, fontSize: 13.5, paddingVertical: 0 }}
                          autoCorrect={false}
                        />
                        {memberSearch.length > 0 && (
                          <Pressable onPress={() => setMemberSearch('')} hitSlop={8}>
                            <Ionicons name="close-circle" size={16} color={c.textMuted} />
                          </Pressable>
                        )}
                      </View>
                      <ScrollView style={{ maxHeight: 170 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                        {list.length === 0 ? (
                          <Text style={{ color: c.textMuted, fontSize: 13, padding: 12, textAlign: 'center' }}>
                            No member found
                          </Text>
                        ) : (
                          list.map((u) => {
                            const active = advFromId === u.id;
                            return (
                              <Pressable
                                key={`from_${u.id}`}
                                onPress={() => {
                                  setAdvFromId(u.id);
                                  setOpenDropdown(null);
                                  setMemberSearch('');
                                }}
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  paddingHorizontal: 12,
                                  paddingVertical: 10,
                                  backgroundColor: active ? c.primarySoft : 'transparent',
                                  borderBottomWidth: StyleSheet.hairlineWidth,
                                  borderBottomColor: c.border,
                                }}
                              >
                                <Text style={{ color: active ? c.primary : c.text, fontWeight: active ? '800' : '600', fontSize: 13.5 }}>
                                  {u.name}
                                </Text>
                                {active && <Ionicons name="checkmark" size={16} color={c.primary} />}
                              </Pressable>
                            );
                          })
                        )}
                      </ScrollView>
                    </View>
                  );
                })()}
              </View>

              {/* Collected By (Treasurer) — Searchable Dropdown */}
              <View style={{ gap: 6 }}>
                <Text style={{ color: c.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Collected By (Treasurer — same person allowed for self-held)
                </Text>
                <Pressable
                  onPress={() => {
                    setOpenDropdown((prev) => (prev === 'to' ? null : 'to'));
                    setMemberSearch('');
                  }}
                  style={[
                    styles.searchBox,
                    {
                      backgroundColor: c.cardMuted,
                      borderColor: openDropdown === 'to' ? c.green : c.border,
                      justifyContent: 'space-between',
                      paddingVertical: 11,
                    },
                  ]}
                >
                  <Text style={{ color: advToId ? c.text : c.textMuted, fontWeight: '700', fontSize: 14, flex: 1 }}>
                    {advToId
                      ? `${userName(advToId)}${advToId === advFromId ? ' (Self-held)' : ''}`
                      : 'Select treasurer...'}
                  </Text>
                  <Ionicons
                    name={openDropdown === 'to' ? 'chevron-up' : 'chevron-down'}
                    size={18}
                    color={c.textMuted}
                  />
                </Pressable>
                {openDropdown === 'to' && (() => {
                  const mq = memberSearch.trim().toLowerCase();
                  const list = sortedUsersForCollector.filter(
                    (u) =>
                      !mq ||
                      u.name.toLowerCase().includes(mq) ||
                      (u.family_name || '').toLowerCase().includes(mq)
                  );
                  return (
                    <View
                      style={{
                        borderWidth: 1,
                        borderColor: c.border,
                        borderRadius: 12,
                        backgroundColor: c.bg,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          borderBottomWidth: 1,
                          borderBottomColor: c.border,
                        }}
                      >
                        <Ionicons name="search-outline" size={16} color={c.textMuted} />
                        <TextInput
                          value={memberSearch}
                          onChangeText={setMemberSearch}
                          placeholder="Search treasurer..."
                          placeholderTextColor={c.textMuted}
                          style={{ flex: 1, color: c.text, fontSize: 13.5, paddingVertical: 0 }}
                          autoCorrect={false}
                        />
                        {memberSearch.length > 0 && (
                          <Pressable onPress={() => setMemberSearch('')} hitSlop={8}>
                            <Ionicons name="close-circle" size={16} color={c.textMuted} />
                          </Pressable>
                        )}
                      </View>
                      <ScrollView style={{ maxHeight: 170 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                        {list.length === 0 ? (
                          <Text style={{ color: c.textMuted, fontSize: 13, padding: 12, textAlign: 'center' }}>
                            No member found
                          </Text>
                        ) : (
                          list.map((u) => {
                            const active = advToId === u.id;
                            return (
                              <Pressable
                                key={`to_${u.id}`}
                                onPress={() => {
                                  setAdvToId(u.id);
                                  setOpenDropdown(null);
                                  setMemberSearch('');
                                }}
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  paddingHorizontal: 12,
                                  paddingVertical: 10,
                                  backgroundColor: active ? c.greenSoft : 'transparent',
                                  borderBottomWidth: StyleSheet.hairlineWidth,
                                  borderBottomColor: c.border,
                                }}
                              >
                                <Text style={{ color: active ? c.green : c.text, fontWeight: active ? '800' : '600', fontSize: 13.5 }}>
                                  {u.name}{u.role === 'admin' ? ' ★' : ''}{u.id === advFromId ? ' (Self)' : ''}
                                </Text>
                                {active && <Ionicons name="checkmark" size={16} color={c.green} />}
                              </Pressable>
                            );
                          })
                        )}
                      </ScrollView>
                    </View>
                  );
                })()}
              </View>

              <View style={{ gap: 6 }}>
                <Text style={{ color: c.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Amount (₹)
                </Text>
                <TextInput
                  value={advAmount}
                  onChangeText={setAdvAmount}
                  keyboardType="decimal-pad"
                  placeholder="500"
                  placeholderTextColor={c.textMuted}
                  style={[styles.searchBox, { backgroundColor: c.cardMuted, borderColor: c.border, color: c.text, fontSize: 18, fontWeight: '800' }]}
                />
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ color: c.textSecondary, fontSize: 12, fontWeight: '700' }}>Method</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {(['upi', 'cash'] as const).map((m) => (
                      <Pressable
                        key={m}
                        onPress={() => setAdvMethod(m)}
                        style={[
                          styles.tabBtn,
                          {
                            backgroundColor: advMethod === m ? c.blue : c.cardMuted,
                            borderWidth: 1,
                            borderColor: advMethod === m ? c.blue : c.border,
                          },
                        ]}
                      >
                        <Text style={{ color: advMethod === m ? '#FFFFFF' : c.text, fontWeight: '700', fontSize: 12 }}>
                          {m.toUpperCase()}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ color: c.textSecondary, fontSize: 12, fontWeight: '700' }}>Status</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {([
                      { val: true, label: 'Confirmed' },
                      { val: false, label: 'Pending' },
                    ] as const).map((st) => (
                      <Pressable
                        key={st.label}
                        onPress={() => setAdvConfirmed(st.val)}
                        style={[
                          styles.tabBtn,
                          {
                            backgroundColor: advConfirmed === st.val ? c.green : c.cardMuted,
                            borderWidth: 1,
                            borderColor: advConfirmed === st.val ? c.green : c.border,
                          },
                        ]}
                      >
                        <Text style={{ color: advConfirmed === st.val ? '#FFFFFF' : c.text, fontWeight: '700', fontSize: 11.5 }}>
                          {st.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <Text style={{ color: c.textSecondary, fontSize: 12, fontWeight: '700' }}>Note</Text>
                <TextInput
                  value={advNote}
                  onChangeText={setAdvNote}
                  placeholder="Advance"
                  placeholderTextColor={c.textMuted}
                  style={[styles.searchBox, { backgroundColor: c.cardMuted, borderColor: c.border, color: c.text }]}
                />
              </View>

              <Pressable
                disabled={busyKey !== null}
                onPress={handleSaveAdvance}
                style={[styles.heroBtn, { backgroundColor: c.primary, paddingVertical: 14, marginTop: 4 }]}
              >
                {busyKey === 'add_advance' ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}>
                    Save Advance ({formatINR(Number(advAmount) || 0)})
                  </Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Share Report Modal (WhatsApp / CSV File / PDF File) */}
      <Modal
        visible={showShareModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowShareModal(false)}
      >
        <Pressable
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }}
          onPress={() => setShowShareModal(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: c.card,
              borderTopLeftRadius: 22,
              borderTopRightRadius: 22,
              padding: 18,
              paddingBottom: Math.max(insets.bottom, 16) + 12,
              gap: 10,
            }}
          >
            <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>Share Event Report</Text>
            <Text style={{ color: c.textMuted, fontSize: 12, marginTop: -6 }}>
              Includes headcount, advance pool (by treasurer), expenses, balance sheet & settlements.
            </Text>

            <Pressable
              disabled={busyKey !== null}
              onPress={handleSharePdfFile}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                backgroundColor: c.cardMuted,
                padding: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: c.border,
              }}
            >
              {busyKey === 'export_pdf' ? (
                <ActivityIndicator size="small" color={c.red} />
              ) : (
                <Ionicons name="document-text-outline" size={22} color={c.red} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 14.5 }}>PDF Report (.pdf)</Text>
                <Text style={{ color: c.textMuted, fontSize: 12 }}>Formatted tables — best for WhatsApp & print</Text>
              </View>
            </Pressable>

            <Pressable
              disabled={busyKey !== null}
              onPress={handleShareCsvFile}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                backgroundColor: c.cardMuted,
                padding: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: c.border,
              }}
            >
              {busyKey === 'export_csv' ? (
                <ActivityIndicator size="small" color={c.green} />
              ) : (
                <Ionicons name="grid-outline" size={22} color={c.green} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 14.5 }}>Excel / CSV File (.csv)</Text>
                <Text style={{ color: c.textMuted, fontSize: 12 }}>Opens directly in Microsoft Excel & Google Sheets</Text>
              </View>
            </Pressable>

            <Pressable
              disabled={busyKey !== null}
              onPress={handleShareWhatsApp}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                backgroundColor: c.cardMuted,
                padding: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: c.border,
              }}
            >
              <Ionicons name="logo-whatsapp" size={22} color="#16A34A" />
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 14.5 }}>WhatsApp Summary (Text)</Text>
                <Text style={{ color: c.textMuted, fontSize: 12 }}>Quick readable message with all 5 sections</Text>
              </View>
            </Pressable>

            <Pressable
              onPress={() => setShowShareModal(false)}
              style={{ alignItems: 'center', paddingVertical: 10 }}
            >
              <Text style={{ color: c.textMuted, fontWeight: '700', fontSize: 14 }}>Cancel</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 36 },
  summaryCard: { borderRadius: 20, padding: 16, gap: 4 },
  tabBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  row: { flexDirection: 'row', gap: 10 },
  heroBtn: { flex: 1, paddingVertical: 11, borderRadius: 12, alignItems: 'center' },
  card: { borderRadius: 16, padding: 15, borderWidth: 1, gap: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  transferRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 10,
  },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  expCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
});
