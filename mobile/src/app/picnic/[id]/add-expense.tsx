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

import { EXPENSE_CATEGORIES } from '@/constants/palette';
import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import { computeSplits, round2 } from '@/lib/expenseEngine';
import type { ExpenseCategory, SplitType } from '@/types/models';

const SPLIT_OPTIONS: Array<{ key: SplitType; label: string }> = [
  { key: 'per_head', label: 'Per Head' },
  { key: 'equal_family', label: 'Equal Family' },
  { key: 'adults_only', label: 'Adults Only' },
  { key: 'selected', label: 'Selected Only' },
  { key: 'custom', label: 'Custom Exact' },
];

export default function AddExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { db, currentUser, addExpense } = useApp();

  const picnic = db.Picnics.find((p) => p.id === id);
  const rsvps = db.RSVPs.filter((r) => r.picnic_id === id);

  const [title, setTitle] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Food');
  const [splitType, setSplitType] = useState<SplitType>('per_head');
  const [notes, setNotes] = useState('');

  // Multi-payer support: map userId -> amount string
  const [multiPayer, setMultiPayer] = useState(false);
  const [singlePayerId, setSinglePayerId] = useState(currentUser?.id || db.Users[0]?.id || '');
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});

  // Selected members for split
  const [selectedIds, setSelectedIds] = useState<string[]>(db.Users.map((u) => u.id));
  const [customShares, setCustomShares] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const toggleMember = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]
    );
  };

  const handleSave = async () => {
    const amount = round2(Number(totalAmount) || 0);
    if (!title.trim() || amount <= 0) {
      Alert.alert('Missing info', 'Enter a title and amount greater than 0.');
      return;
    }

    const payers = multiPayer
      ? db.Users.map((u) => ({
          user_id: u.id,
          amount_paid: round2(Number(payerAmounts[u.id]) || 0),
        })).filter((p) => p.amount_paid > 0)
      : [{ user_id: singlePayerId, amount_paid: amount }];

    const paidSum = round2(payers.reduce((a, p) => a + p.amount_paid, 0));
    if (Math.abs(paidSum - amount) > 1) {
      Alert.alert(
        'Payer total mismatch',
        `Total paid (₹${paidSum}) must equal expense amount (₹${amount}).`
      );
      return;
    }

    const customMap: Record<string, number> = {};
    if (splitType === 'custom') {
      db.Users.forEach((u) => {
        customMap[u.id] = round2(Number(customShares[u.id]) || 0);
      });
    }

    const splits = computeSplits({
      totalAmount: amount,
      splitType,
      memberIds: splitType === 'custom' ? db.Users.map((u) => u.id) : selectedIds,
      rsvps,
      kidShareRatio: picnic?.kid_share_ratio ?? 0.5,
      customShares: splitType === 'custom' ? customMap : undefined,
    });

    if (splits.length === 0) {
      Alert.alert('Split error', 'Select at least one member to split the expense.');
      return;
    }

    const splitSum = round2(splits.reduce((a, s) => a + s.share_amount, 0));
    if (splitType === 'custom' && Math.abs(splitSum - amount) > 1) {
      Alert.alert(
        'Split mismatch',
        `Custom shares (₹${splitSum}) must equal ₹${amount}.`
      );
      return;
    }

    setSaving(true);
    try {
      await addExpense(
        {
          picnic_id: id,
          title: title.trim(),
          category,
          total_amount: amount,
          split_type: splitType,
          receipt_url: '',
          date: new Date().toISOString().slice(0, 10),
          notes: notes.trim(),
          created_by: currentUser?.id || singlePayerId,
        },
        payers,
        splits
      );
      router.back();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not save expense.');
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
      <TextInput
        placeholder="Expense title (e.g. Bus booking, Chicken, Cold drinks)"
        placeholderTextColor={c.textMuted}
        value={title}
        onChangeText={setTitle}
        style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.card }]}
      />
      <TextInput
        placeholder="Total Amount (₹)"
        placeholderTextColor={c.textMuted}
        keyboardType="decimal-pad"
        value={totalAmount}
        onChangeText={setTotalAmount}
        style={[
          styles.input,
          { color: c.text, borderColor: c.border, backgroundColor: c.card, fontSize: 20, fontWeight: '800' },
        ]}
      />

      {/* Category */}
      <Text style={[styles.label, { color: c.textSecondary }]}>Category</Text>
      <View style={styles.chipWrap}>
        {EXPENSE_CATEGORIES.map((cat) => {
          const active = category === cat;
          return (
            <Pressable
              key={cat}
              onPress={() => setCategory(cat)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? c.primarySoft : c.card,
                  borderColor: active ? c.primary : c.border,
                },
              ]}
            >
              <Text style={{ color: active ? c.primary : c.text, fontWeight: '600', fontSize: 12 }}>
                {cat}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Paid By */}
      <View style={styles.rowBetween}>
        <Text style={[styles.label, { color: c.textSecondary }]}>Paid By</Text>
        <Pressable onPress={() => setMultiPayer((v) => !v)}>
          <Text style={{ color: c.blue, fontWeight: '700', fontSize: 12 }}>
            {multiPayer ? 'Switch to Single Payer' : 'Multiple Payers?'}
          </Text>
        </Pressable>
      </View>

      {!multiPayer ? (
        <View style={styles.chipWrap}>
          {db.Users.map((u) => {
            const active = singlePayerId === u.id;
            return (
              <Pressable
                key={u.id}
                onPress={() => setSinglePayerId(u.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? c.greenSoft : c.card,
                    borderColor: active ? c.green : c.border,
                  },
                ]}
              >
                <Text style={{ color: active ? c.green : c.text, fontWeight: '700', fontSize: 13 }}>
                  {u.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          {db.Users.map((u) => (
            <View key={u.id} style={styles.splitRow}>
              <Text style={{ color: c.text, fontWeight: '600', flex: 1 }}>{u.name}</Text>
              <TextInput
                placeholder="₹ 0"
                placeholderTextColor={c.textMuted}
                keyboardType="decimal-pad"
                value={payerAmounts[u.id] ?? ''}
                onChangeText={(v) => setPayerAmounts((prev) => ({ ...prev, [u.id]: v }))}
                style={[styles.numInput, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
              />
            </View>
          ))}
        </View>
      )}

      {/* Split Rule */}
      <Text style={[styles.label, { color: c.textSecondary }]}>
        Split Rule (Kids ratio: {picnic?.kid_share_ratio ?? 0.5}x)
      </Text>
      <View style={styles.chipWrap}>
        {SPLIT_OPTIONS.map((opt) => {
          const active = splitType === opt.key;
          return (
            <Pressable
              key={opt.key}
              onPress={() => setSplitType(opt.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? c.primarySoft : c.card,
                  borderColor: active ? c.primary : c.border,
                },
              ]}
            >
              <Text style={{ color: active ? c.primary : c.text, fontWeight: '700', fontSize: 12 }}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Member Selection or Custom Exact Amounts */}
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        {db.Users.map((u) => {
          const isSelected = selectedIds.includes(u.id);
          return (
            <View key={u.id} style={styles.splitRow}>
              {splitType === 'custom' ? (
                <>
                  <Text style={{ color: c.text, fontWeight: '600', flex: 1 }}>
                    {u.family_name || u.name}
                  </Text>
                  <TextInput
                    placeholder="₹ 0"
                    placeholderTextColor={c.textMuted}
                    keyboardType="decimal-pad"
                    value={customShares[u.id] ?? ''}
                    onChangeText={(v) => setCustomShares((prev) => ({ ...prev, [u.id]: v }))}
                    style={[styles.numInput, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
                  />
                </>
              ) : (
                <Pressable
                  onPress={() => toggleMember(u.id)}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}
                >
                  <Text style={{ color: c.text, fontWeight: '600' }}>
                    {u.family_name || u.name}
                  </Text>
                  <Text style={{ color: isSelected ? c.green : c.textMuted, fontWeight: '800' }}>
                    {isSelected ? '✓ Included' : 'Excluded'}
                  </Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </View>

      <TextInput
        placeholder="Notes (optional — e.g. Paid for Amit's ticket)"
        placeholderTextColor={c.textMuted}
        value={notes}
        onChangeText={setNotes}
        style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.card }]}
      />

      <Pressable
        onPress={handleSave}
        disabled={saving}
        style={[styles.primaryBtn, { backgroundColor: c.primary, opacity: saving ? 0.6 : 1 }]}
      >
        <Text style={{ color: c.primaryText, fontWeight: '800', fontSize: 16 }}>
          {saving ? 'Saving...' : 'Save Expense'}
        </Text>
      </Pressable>
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 36 },
  label: { fontSize: 12, fontWeight: '700', marginBottom: -4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  card: { borderRadius: 14, padding: 12, borderWidth: 1, gap: 8 },
  splitRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, fontSize: 15 },
  numInput: { width: 100, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, textAlign: 'right' },
  primaryBtn: { paddingVertical: 14, borderRadius: 14, alignItems: 'center', marginTop: 4 },
});
