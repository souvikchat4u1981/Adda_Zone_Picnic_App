import { formatDisplayDate } from '@/lib/dateFormat';
import {
  formatINR,
  getEffectiveHeads,
  type MemberBalance,
  type TransferSuggestion,
} from '@/lib/expenseEngine';
import type {
  Expense,
  ExpensePayer,
  Picnic,
  RSVP,
  Settlement,
  User,
} from '@/types/models';

export interface ReportInput {
  picnic?: Picnic;
  users: User[];
  rsvps: RSVP[];
  expenses: Expense[];
  payers: ExpensePayer[];
  settlements: Settlement[];
  balances: MemberBalance[];
  transfers: TransferSuggestion[];
  totalSpent: number;
}

function csvCell(val: string | number | undefined | null): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function csvRow(cells: Array<string | number | undefined | null>): string {
  return cells.map(csvCell).join(',');
}

function getUserName(users: User[], uid: string): string {
  return users.find((u) => u.id === uid)?.name ?? 'Member';
}

function getFamilyName(users: User[], uid: string): string {
  const u = users.find((x) => x.id === uid);
  return u?.family_name || u?.name || 'Member';
}

export function buildWhatsAppReport(input: ReportInput): string {
  const { picnic, users, rsvps, expenses, payers, settlements, balances, transfers, totalSpent } = input;
  const kidRatio = picnic?.kid_share_ratio ?? 0.5;
  const title = picnic?.title || 'Adda Zone Picnic';
  const dateStr = picnic?.event_date ? formatDisplayDate(picnic.event_date) : '';

  const goingList = users
    .map((u) => ({ user: u, rsvp: rsvps.find((r) => r.user_id === u.id) }))
    .filter((x) => x.rsvp?.status === 'going');
  const totalAdults = goingList.reduce(
    (a, x) => a + (Number(x.rsvp?.adults_count) || 0) + (Number(x.rsvp?.guests_count) || 0),
    0
  );
  const totalKids = goingList.reduce((a, x) => a + (Number(x.rsvp?.kids_count) || 0), 0);
  const payableHeads = goingList.reduce((a, x) => a + getEffectiveHeads(x.rsvp, kidRatio), 0);

  const advances = settlements.filter((s) =>
    String(s.note || '').toLowerCase().includes('advance')
  );
  const confirmedAdvances = advances.filter((s) => s.status === 'confirmed');
  const totalAdv = confirmedAdvances.reduce((a, s) => a + Number(s.amount || 0), 0);

  const collectorMap = new Map<string, { id: string; total: number; count: number }>();
  confirmedAdvances.forEach((s) => {
    const cur = collectorMap.get(s.to_user_id) ?? { id: s.to_user_id, total: 0, count: 0 };
    cur.total += Number(s.amount || 0);
    cur.count += 1;
    collectorMap.set(s.to_user_id, cur);
  });
  const collectors = Array.from(collectorMap.values()).sort((a, b) => b.total - a.total);

  const lines: string[] = [
    `🧺 *${title}*${dateStr ? ` (${dateStr})` : ''}`,
    `Status: ${picnic?.status === 'completed' ? 'CLOSED' : 'OPEN'}`,
    `Total Expense: *${formatINR(totalSpent)}*`,
    `Going: *${goingList.length} Families* (${totalAdults}A + ${totalKids}K = ${payableHeads} Payable Heads)`,
    `Kids Ratio: ${kidRatio}x`,
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '👥 *1. WHO IS GOING*',
    ...(goingList.length > 0
      ? goingList.map(({ user, rsvp }) => {
          const a = (Number(rsvp?.adults_count) || 0) + (Number(rsvp?.guests_count) || 0);
          const k = Number(rsvp?.kids_count) || 0;
          const h = getEffectiveHeads(rsvp, kidRatio);
          return `• ${user.family_name || user.name}: ${a}A, ${k}K (${h} heads)`;
        })
      : ['• No confirmed RSVPs yet']),
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    `💰 *2. ADVANCE POOL (${formatINR(totalAdv)})*`,
    ...(collectors.length > 0
      ? [
          ...collectors.map(
            (col) => `• *${getUserName(users, col.id)}* holds ${formatINR(col.total)} (${col.count} payment${col.count > 1 ? 's' : ''})`
          ),
          '',
          '_Details:_',
          ...advances.map((s) => {
            const from = getUserName(users, s.from_user_id);
            const to = getUserName(users, s.to_user_id);
            const label = s.from_user_id === s.to_user_id ? `${from} (Self-held)` : `${from} → ${to}`;
            return `  - ${label}: ${formatINR(s.amount)} (${s.method.toUpperCase()}, ${s.status})`;
          }),
        ]
      : ['• No advance payments recorded']),
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    `🧾 *3. EXPENSES (${expenses.length}) — ${formatINR(totalSpent)}*`,
    ...(expenses.length > 0
      ? expenses.map((e) => {
          const ep = payers
            .filter((p) => p.expense_id === e.id && Number(p.amount_paid) > 0)
            .map((p) => `${getUserName(users, p.user_id)} ${formatINR(p.amount_paid)}`)
            .join(', ');
          return `• ${e.title}: ${formatINR(e.total_amount)} [${e.category}]${ep ? ` — Paid by ${ep}` : ''}`;
        })
      : ['• No expenses yet']),
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '📊 *4. BALANCE SHEET*',
    ...balances.map((b) => {
      const parts = [`Paid ${formatINR(b.paid)}`];
      if (b.sentConfirmed > 0) parts.push(`Adv ${formatINR(b.sentConfirmed)}`);
      if (b.receivedConfirmed > 0) parts.push(`Held ${formatINR(b.receivedConfirmed)}`);
      parts.push(`Share ${formatINR(b.share)}`);
      return `• ${b.familyName}: *${b.net >= 0 ? '+' : ''}${formatINR(b.net)}* (${parts.join(' · ')})`;
    }),
    '',
    '━━━━━━━━━━━━━━━━━━━━',
    '🤝 *5. FINAL SETTLEMENT (WHO OWES WHOM)*',
    ...(transfers.length > 0
      ? transfers.map(
          (t) => `• ${getUserName(users, t.fromUserId)} → ${getUserName(users, t.toUserId)}: *${formatINR(t.amount)}*`
        )
      : ['✅ Everything is settled!']),
  ];

  return lines.join('\n');
}

export function buildCsvReport(input: ReportInput): string {
  const { picnic, users, rsvps, expenses, payers, settlements, balances, transfers, totalSpent } = input;
  const kidRatio = picnic?.kid_share_ratio ?? 0.5;
  const rows: string[] = [];

  rows.push(csvRow(['EVENT SUMMARY']));
  rows.push(csvRow(['Event', picnic?.title || 'Adda Zone Picnic']));
  rows.push(csvRow(['Date', picnic?.event_date ? formatDisplayDate(picnic.event_date) : '']));
  rows.push(csvRow(['Status', picnic?.status === 'completed' ? 'CLOSED' : 'OPEN']));
  rows.push(csvRow(['Kids Share Ratio', kidRatio]));
  rows.push(csvRow(['Total Expense (INR)', totalSpent]));
  rows.push('');

  rows.push(csvRow(['1. ATTENDEES (HEADCOUNT)']));
  rows.push(csvRow(['Family', 'Status', 'Adults', 'Kids', 'Guests', 'Payable Heads']));
  users.forEach((u) => {
    const r = rsvps.find((x) => x.user_id === u.id);
    const status = r?.status ?? 'pending';
    const adults = Number(r?.adults_count ?? 0);
    const kids = Number(r?.kids_count ?? 0);
    const guests = Number(r?.guests_count ?? 0);
    const payable = status === 'going' ? getEffectiveHeads(r, kidRatio) : 0;
    rows.push(csvRow([u.family_name || u.name, status, adults, kids, guests, payable]));
  });
  rows.push('');

  const advances = settlements.filter((s) =>
    String(s.note || '').toLowerCase().includes('advance')
  );
  rows.push(csvRow(['2. ADVANCE PAYMENTS']));
  rows.push(csvRow(['Paid By', 'Collected By (Treasurer)', 'Amount (INR)', 'Method', 'Status', 'Type', 'Note']));
  if (advances.length === 0) {
    rows.push(csvRow(['No advance payments']));
  } else {
    advances.forEach((s) => {
      rows.push(
        csvRow([
          getUserName(users, s.from_user_id),
          getUserName(users, s.to_user_id),
          s.amount,
          s.method.toUpperCase(),
          s.status,
          s.from_user_id === s.to_user_id ? 'Self-held' : 'Transfer',
          s.note || '',
        ])
      );
    });
  }
  rows.push('');

  rows.push(csvRow(['3. EXPENSES']));
  rows.push(csvRow(['Title', 'Category', 'Split Type', 'Date', 'Amount (INR)', 'Paid By']));
  if (expenses.length === 0) {
    rows.push(csvRow(['No expenses']));
  } else {
    expenses.forEach((e) => {
      const ep = payers
        .filter((p) => p.expense_id === e.id && Number(p.amount_paid) > 0)
        .map((p) => `${getUserName(users, p.user_id)} ${p.amount_paid}`)
        .join('; ');
      rows.push(csvRow([e.title, e.category, e.split_type, e.date, e.total_amount, ep]));
    });
  }
  rows.push(csvRow(['TOTAL', '', '', '', totalSpent, '']));
  rows.push('');

  rows.push(csvRow(['4. BALANCE SHEET']));
  rows.push(csvRow(['Family', 'Expense Paid', 'Advance Paid', 'Collected / Held', 'Share', 'Net Balance (+Receive / -Pay)']));
  balances.forEach((b) => {
    rows.push(csvRow([b.familyName, b.paid, b.sentConfirmed, b.receivedConfirmed, b.share, b.net]));
  });
  rows.push('');

  rows.push(csvRow(['5. FINAL SETTLEMENT (WHO OWES WHOM)']));
  rows.push(csvRow(['From (Payer)', 'To (Receiver)', 'Amount (INR)']));
  if (transfers.length === 0) {
    rows.push(csvRow(['All settled up', '', 0]));
  } else {
    transfers.forEach((t) => {
      rows.push(csvRow([getFamilyName(users, t.fromUserId), getFamilyName(users, t.toUserId), t.amount]));
    });
  }

  return rows.join('\n');
}

function escHtml(val: string | number | undefined | null): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildHtmlReport(input: ReportInput): string {
  const { picnic, users, rsvps, expenses, payers, settlements, balances, transfers, totalSpent } = input;
  const kidRatio = picnic?.kid_share_ratio ?? 0.5;
  const title = picnic?.title || 'Adda Zone Picnic';
  const dateStr = picnic?.event_date ? formatDisplayDate(picnic.event_date) : '';
  const statusLabel = picnic?.status === 'completed' ? 'CLOSED' : 'OPEN';

  const goingList = users
    .map((u) => ({ user: u, rsvp: rsvps.find((r) => r.user_id === u.id) }))
    .filter((x) => x.rsvp?.status === 'going');
  const totalAdults = goingList.reduce(
    (a, x) => a + (Number(x.rsvp?.adults_count) || 0) + (Number(x.rsvp?.guests_count) || 0),
    0
  );
  const totalKids = goingList.reduce((a, x) => a + (Number(x.rsvp?.kids_count) || 0), 0);
  const payableHeads = goingList.reduce((a, x) => a + getEffectiveHeads(x.rsvp, kidRatio), 0);

  const advances = settlements.filter((s) =>
    String(s.note || '').toLowerCase().includes('advance')
  );
  const confirmedAdvances = advances.filter((s) => s.status === 'confirmed');
  const totalAdv = confirmedAdvances.reduce((a, s) => a + Number(s.amount || 0), 0);

  const collectorMap = new Map<string, { id: string; total: number; count: number }>();
  confirmedAdvances.forEach((s) => {
    const cur = collectorMap.get(s.to_user_id) ?? { id: s.to_user_id, total: 0, count: 0 };
    cur.total += Number(s.amount || 0);
    cur.count += 1;
    collectorMap.set(s.to_user_id, cur);
  });
  const collectors = Array.from(collectorMap.values()).sort((a, b) => b.total - a.total);

  const goingRows = goingList.length
    ? goingList
        .map(({ user, rsvp }) => {
          const a = (Number(rsvp?.adults_count) || 0) + (Number(rsvp?.guests_count) || 0);
          const k = Number(rsvp?.kids_count) || 0;
          const h = getEffectiveHeads(rsvp, kidRatio);
          return `<tr><td>${escHtml(user.family_name || user.name)}</td><td class="num">${a}</td><td class="num">${k}</td><td class="num"><strong>${h}</strong></td></tr>`;
        })
        .join('')
    : `<tr><td colspan="4" class="muted">No confirmed RSVPs yet</td></tr>`;

  const collectorRows = collectors.length
    ? collectors
        .map(
          (col) =>
            `<tr><td><strong>${escHtml(getUserName(users, col.id))}</strong></td><td class="num">${col.count}</td><td class="num green"><strong>${escHtml(formatINR(col.total))}</strong></td></tr>`
        )
        .join('')
    : `<tr><td colspan="3" class="muted">No confirmed advances yet</td></tr>`;

  const advanceRows = advances.length
    ? advances
        .map((s) => {
          const from = getUserName(users, s.from_user_id);
          const to = getUserName(users, s.to_user_id);
          const type = s.from_user_id === s.to_user_id ? 'Self-held' : 'Transfer';
          return `<tr><td>${escHtml(from)}</td><td>${escHtml(to)}</td><td>${escHtml(type)}</td><td>${escHtml(s.method.toUpperCase())}</td><td>${escHtml(s.status.toUpperCase())}</td><td class="num">${escHtml(formatINR(s.amount))}</td></tr>`;
        })
        .join('')
    : `<tr><td colspan="6" class="muted">No advance payments recorded</td></tr>`;

  const expenseRows = expenses.length
    ? expenses
        .map((e) => {
          const ep = payers
            .filter((p) => p.expense_id === e.id && Number(p.amount_paid) > 0)
            .map((p) => `${getUserName(users, p.user_id)} (${formatINR(p.amount_paid)})`)
            .join(', ');
          return `<tr><td>${escHtml(e.title)}</td><td>${escHtml(e.category)}</td><td>${escHtml(e.date)}</td><td>${escHtml(ep)}</td><td class="num"><strong>${escHtml(formatINR(e.total_amount))}</strong></td></tr>`;
        })
        .join('')
    : `<tr><td colspan="5" class="muted">No expenses added yet</td></tr>`;

  const balanceRows = balances
    .map((b) => {
      const cls = b.net > 0 ? 'green' : b.net < 0 ? 'red' : '';
      return `<tr><td><strong>${escHtml(b.familyName)}</strong></td><td class="num">${escHtml(formatINR(b.paid))}</td><td class="num">${escHtml(formatINR(b.sentConfirmed))}</td><td class="num">${escHtml(formatINR(b.receivedConfirmed))}</td><td class="num">${escHtml(formatINR(b.share))}</td><td class="num ${cls}"><strong>${b.net > 0 ? '+' : ''}${escHtml(formatINR(b.net))}</strong></td></tr>`;
    })
    .join('');

  const transferRows = transfers.length
    ? transfers
        .map(
          (t) =>
            `<tr><td>${escHtml(getFamilyName(users, t.fromUserId))}</td><td>${escHtml(getFamilyName(users, t.toUserId))}</td><td class="num"><strong>${escHtml(formatINR(t.amount))}</strong></td></tr>`
        )
        .join('')
    : `<tr><td colspan="3" class="green"><strong>All settled up!</strong></td></tr>`;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1F2937; padding: 24px; font-size: 12px; }
    .header { background: #C2410C; color: #FFF; padding: 18px 20px; border-radius: 12px; margin-bottom: 18px; }
    .header h1 { margin: 0 0 4px 0; font-size: 20px; }
    .header p { margin: 0; font-size: 12px; opacity: 0.92; }
    .kpis { display: flex; gap: 10px; margin-bottom: 18px; }
    .kpi { flex: 1; background: #FAF3EC; border: 1px solid #E5D5C5; border-radius: 10px; padding: 10px 12px; }
    .kpi .lbl { font-size: 10px; color: #6B7280; text-transform: uppercase; font-weight: 700; }
    .kpi .val { font-size: 16px; font-weight: 800; color: #111827; margin-top: 2px; }
    h2 { font-size: 13px; color: #9A3412; margin: 18px 0 6px 0; border-bottom: 2px solid #FDBA74; padding-bottom: 3px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    th { background: #F3F4F6; text-align: left; padding: 6px 8px; font-size: 11px; border: 1px solid #E5E7EB; }
    td { padding: 6px 8px; border: 1px solid #E5E7EB; vertical-align: top; }
    .num { text-align: right; white-space: nowrap; }
    .green { color: #15803D; }
    .red { color: #B91C1C; }
    .muted { color: #6B7280; text-align: center; }
    .total-row td { background: #FFF7ED; font-weight: 800; }
    .footer { margin-top: 20px; font-size: 10px; color: #6B7280; text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <h1>${escHtml(title)} — Event Report</h1>
    <p>${dateStr ? `${escHtml(dateStr)} · ` : ''}Status: ${escHtml(statusLabel)} · Kids Share Ratio: ${kidRatio}x</p>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="lbl">Total Expense</div><div class="val">${escHtml(formatINR(totalSpent))}</div></div>
    <div class="kpi"><div class="lbl">Going Families</div><div class="val">${goingList.length}</div></div>
    <div class="kpi"><div class="lbl">Payable Heads</div><div class="val">${payableHeads} (${totalAdults}A+${totalKids}K)</div></div>
    <div class="kpi"><div class="lbl">Advance Pool</div><div class="val">${escHtml(formatINR(totalAdv))}</div></div>
  </div>

  <h2>1. Who Is Going (Headcount)</h2>
  <table>
    <thead><tr><th>Family</th><th class="num">Adults</th><th class="num">Kids</th><th class="num">Payable Heads</th></tr></thead>
    <tbody>${goingRows}</tbody>
  </table>

  <h2>2. Advance Pool — Treasurer Summary</h2>
  <table>
    <thead><tr><th>Treasurer</th><th class="num">Payments</th><th class="num">Total Collected</th></tr></thead>
    <tbody>${collectorRows}</tbody>
  </table>
  <table>
    <thead><tr><th>Paid By</th><th>Collected By</th><th>Type</th><th>Method</th><th>Status</th><th class="num">Amount</th></tr></thead>
    <tbody>${advanceRows}</tbody>
  </table>

  <h2>3. All Expenses</h2>
  <table>
    <thead><tr><th>Title</th><th>Category</th><th>Date</th><th>Paid By</th><th class="num">Amount</th></tr></thead>
    <tbody>
      ${expenseRows}
      <tr class="total-row"><td colspan="4">TOTAL EXPENSE</td><td class="num">${escHtml(formatINR(totalSpent))}</td></tr>
    </tbody>
  </table>

  <h2>4. Balance Sheet</h2>
  <table>
    <thead><tr><th>Family</th><th class="num">Paid</th><th class="num">Advance</th><th class="num">Held</th><th class="num">Share</th><th class="num">Net</th></tr></thead>
    <tbody>${balanceRows}</tbody>
  </table>

  <h2>5. Final Settlement (Who Owes Whom)</h2>
  <table>
    <thead><tr><th>From (Payer)</th><th>To (Receiver)</th><th class="num">Amount</th></tr></thead>
    <tbody>${transferRows}</tbody>
  </table>

  <div class="footer">Generated by Adda Zone Picnic App · ${escHtml(new Date().toLocaleString('en-IN'))}</div>
</body>
</html>`;
}
