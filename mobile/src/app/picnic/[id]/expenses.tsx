import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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

export default function ExpensesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { db, syncing, refreshFromDrive, deleteExpense, addSettlement, confirmSettlement, recalculateAllPicnicSplits, recalculateExpenseSplits } = useApp();
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'balances' | 'expenses' | 'settle'>('balances');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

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

  const handleShareSummary = async () => {
    const lines = [
      `🧺 ${picnic?.title || 'Adda Zone Picnic'} — Expense Summary`,
      `Total Spent: ${formatINR(totalSpent)}`,
      '',
      'Settlements (Minimum Transfers):',
      ...(transfers.length > 0
        ? transfers.map((t) => `• ${userName(t.fromUserId)} → ${userName(t.toUserId)}: ${formatINR(t.amount)}`)
        : ['✅ Everything is settled!']),
      '',
      'Member Balances:',
      ...balances.map((b) => `• ${b.name}: ${b.net >= 0 ? '+' : ''}${formatINR(b.net)} (Paid ${formatINR(b.paid)})`),
    ];
    await Share.share({ message: lines.join('\n') });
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
          <Pressable
            onPress={() => router.push(`/picnic/${id}/add-expense`)}
            style={[styles.heroBtn, { backgroundColor: '#FFFFFF' }]}
          >
            <Text style={{ color: c.primary, fontWeight: '800' }}>+ Add Expense</Text>
          </Pressable>
          <Pressable
            onPress={handleShareSummary}
            style={[styles.heroBtn, { backgroundColor: 'rgba(255,255,255,0.2)' }]}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Share WA ↗</Text>
          </Pressable>
        </View>
      </View>

      {/* Alert when a new member was added after expenses existed */}
      {hasOutdatedSplit && (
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
            </View>
          ))
        )}
      </View>
      )}

      {/* Pending / Confirmed Settlements */}
      {activeTab === 'settle' && filteredSettlements.length > 0 && (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.sectionTitle, { color: c.text }]}>Repayments Log</Text>
          {filteredSettlements.map((s) => (
            <View key={s.id} style={[styles.transferRow, { borderTopColor: c.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '600', fontSize: 14 }}>
                  {userName(s.from_user_id)} paid {userName(s.to_user_id)} ({formatINR(s.amount)})
                </Text>
                <Text style={{ color: c.textMuted, fontSize: 12 }}>
                  {s.method.toUpperCase()} · {s.status.toUpperCase()}
                </Text>
              </View>
              {s.status === 'pending' ? (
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
              ) : (
                <Ionicons name="checkmark-circle" size={22} color={c.green} />
              )}
            </View>
          ))}
        </View>
      )}

      {/* Member Balance Breakdown — Tap any member to see where they spent */}
      {activeTab === 'balances' && (
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[styles.sectionTitle, { color: c.text }]}>
            Balance Sheet ({balances.length}/{db.Users.length})
          </Text>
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
                    Paid {formatINR(b.paid)} · Share {formatINR(b.share)}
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
              </View>
            </View>
          );
        })}
      </View>
      )}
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
