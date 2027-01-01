import type {
  ExpensePayer,
  ExpenseSplit,
  RSVP,
  Settlement,
  SplitType,
  User,
} from '@/types/models';

export interface MemberBalance {
  userId: string;
  name: string;
  familyName: string;
  paid: number;
  share: number;
  sentConfirmed: number;
  receivedConfirmed: number;
  net: number; // + receivable, - payable
}

export interface TransferSuggestion {
  fromUserId: string;
  toUserId: string;
  amount: number;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getEffectiveHeads(rsvp: RSVP | undefined, kidShareRatio: number): number {
  if (!rsvp || rsvp.status === 'not_going') return 0;
  const adults = Number(rsvp.adults_count) || 0;
  const guests = Number(rsvp.guests_count) || 0;
  const kids = Number(rsvp.kids_count) || 0;
  const ratio = Number(kidShareRatio);
  return adults + guests + kids * (Number.isFinite(ratio) ? ratio : 0.5);
}

export function getSplitMemberIds(users: User[], rsvps: RSVP[]): string[] {
  const goingIds = users
    .filter((u) => {
      const r = rsvps.find((x) => x.user_id === u.id);
      return r && r.status === 'going';
    })
    .map((u) => u.id);
  return goingIds.length > 0 ? goingIds : users.map((u) => u.id);
}

export function computeSplits(params: {
  totalAmount: number;
  splitType: SplitType;
  memberIds: string[];
  rsvps: RSVP[];
  kidShareRatio: number;
  customShares?: Record<string, number>;
}): Array<{ user_id: string; share_amount: number }> {
  const { totalAmount, splitType, memberIds, rsvps, kidShareRatio, customShares } = params;
  const total = round2(totalAmount);
  if (memberIds.length === 0 || total <= 0) return [];

  if (splitType === 'custom' && customShares) {
    return memberIds
      .map((uid) => ({ user_id: uid, share_amount: round2(Number(customShares[uid] || 0)) }))
      .filter((s) => s.share_amount > 0);
  }

  let weights: Array<{ userId: string; weight: number }> = [];

  if (splitType === 'selected') {
    weights = memberIds.map((userId) => ({ userId, weight: 1 }));
  } else if (splitType === 'equal_family') {
    weights = memberIds.map((userId) => {
      const r = rsvps.find((x) => x.user_id === userId);
      if (r && r.status === 'not_going') return { userId, weight: 0 };
      const totalHeads =
        r
          ? (Number(r.adults_count) || 0) +
            (Number(r.guests_count) || 0) +
            (Number(r.kids_count) || 0)
          : 1;
      return { userId, weight: totalHeads > 0 ? 1 : 0 };
    });
  } else if (splitType === 'adults_only') {
    weights = memberIds.map((userId) => {
      const r = rsvps.find((x) => x.user_id === userId);
      if (!r) return { userId, weight: 1 };
      if (r.status === 'not_going') return { userId, weight: 0 };
      const w = (Number(r.adults_count) || 0) + (Number(r.guests_count) || 0);
      return { userId, weight: Math.max(w, 0) };
    });
  } else {
    // per_head using per-picnic kid_share_ratio
    weights = memberIds.map((userId) => {
      const r = rsvps.find((x) => x.user_id === userId);
      if (!r) return { userId, weight: 1 };
      const w = getEffectiveHeads(r, kidShareRatio);
      return { userId, weight: w > 0 ? w : 0 };
    });
  }

  const activeWeights = weights.filter((w) => w.weight > 0);
  const totalWeight = activeWeights.reduce((acc, w) => acc + w.weight, 0);
  if (totalWeight <= 0) return [];

  let allocated = 0;
  return activeWeights.map((w, idx) => {
    const share =
      idx === activeWeights.length - 1
        ? round2(total - allocated)
        : round2((total * w.weight) / totalWeight);
    allocated = round2(allocated + share);
    return { user_id: w.userId, share_amount: share };
  });
}

export function computeBalances(params: {
  users: User[];
  payers: ExpensePayer[];
  splits: ExpenseSplit[];
  settlements: Settlement[];
}): MemberBalance[] {
  const { users, payers, splits, settlements } = params;
  const map = new Map<string, MemberBalance>();

  users.forEach((u) => {
    map.set(u.id, {
      userId: u.id,
      name: u.name,
      familyName: u.family_name || u.name,
      paid: 0,
      share: 0,
      sentConfirmed: 0,
      receivedConfirmed: 0,
      net: 0,
    });
  });

  payers.forEach((p) => {
    const row = map.get(p.user_id);
    if (row) row.paid = round2(row.paid + Number(p.amount_paid || 0));
  });

  splits.forEach((s) => {
    const row = map.get(s.user_id);
    if (row) row.share = round2(row.share + Number(s.share_amount || 0));
  });

  settlements.forEach((st) => {
    if (st.status !== 'confirmed') return;
    const from = map.get(st.from_user_id);
    const to = map.get(st.to_user_id);
    const amt = Number(st.amount || 0);
    if (from) from.sentConfirmed = round2(from.sentConfirmed + amt);
    if (to) to.receivedConfirmed = round2(to.receivedConfirmed + amt);
  });

  return Array.from(map.values())
    .map((b) => ({
      ...b,
      // Sending money reduces debt (+); receiving money reduces credit (-)
      net: round2(b.paid - b.share + b.sentConfirmed - b.receivedConfirmed),
    }))
    .filter(
      (b) => b.paid !== 0 || b.share !== 0 || b.sentConfirmed !== 0 || b.receivedConfirmed !== 0
    )
    .sort((a, b) => b.net - a.net);
}

/**
 * Greedy minimum-transfer algorithm (Splitwise style)
 */
export function computeMinimumTransfers(balances: MemberBalance[]): TransferSuggestion[] {
  const debtors = balances
    .filter((b) => b.net < -0.5)
    .map((b) => ({ userId: b.userId, amount: Math.abs(b.net) }))
    .sort((a, b) => b.amount - a.amount);

  const creditors = balances
    .filter((b) => b.net > 0.5)
    .map((b) => ({ userId: b.userId, amount: b.net }))
    .sort((a, b) => b.amount - a.amount);

  const transfers: TransferSuggestion[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const amt = round2(Math.min(d.amount, c.amount));
    if (amt > 0.5) {
      transfers.push({ fromUserId: d.userId, toUserId: c.userId, amount: amt });
    }
    d.amount = round2(d.amount - amt);
    c.amount = round2(c.amount - amt);
    if (d.amount <= 0.5) i++;
    if (c.amount <= 0.5) j++;
  }

  return transfers;
}

export function formatINR(amount: number): string {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '₹0';
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  return `${sign}₹${abs.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}
