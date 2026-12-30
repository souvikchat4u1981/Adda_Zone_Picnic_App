/**
 * Adda Zone Picnic App — Google Apps Script Backend
 * Storage: Google Sheets (Adda_Zone_DB) + Google Drive (per-event compressed photo folders)
 * Concurrency: LockService prevents overwrite bugs when multiple friends save at once.
 */

const CONFIG = {
  ROOT_FOLDER_ID: '1fwDDKIrqBGVycWXkFR_dAaAutyiMERWT', // Default shared Drive folder
  ROOT_FOLDER_NAME: 'Adda_Zone_Picnic',
  SHEET_NAME: 'Adda_Zone_DB',
  API_KEY: 'CHANGE_ME_TO_A_GROUP_SECRET', // Optional shared secret; leave '' to disable check
};

const TABLES = {
  Settings: [
    'key', 'value', 'updated_at',
  ],
  Users: [
    'id', 'name', 'family_name', 'email', 'phone',
    'role', 'default_adults', 'default_kids', 'pin', 'push_token', 'created_at',
  ],
  Picnics: [
    'id', 'year', 'event_type', 'title', 'event_date', 'meet_time',
    'spot_name', 'map_url', 'status', 'kid_share_ratio',
    'drive_folder_id', 'cover_file_id', 'cover_url', 'notes', 'created_by', 'created_at',
  ],
  RSVPs: [
    'id', 'picnic_id', 'user_id', 'status',
    'adults_count', 'kids_count', 'guests_count', 'updated_at',
  ],
  Expenses: [
    'id', 'picnic_id', 'title', 'category', 'total_amount',
    'split_type', 'receipt_url', 'date', 'notes', 'created_by', 'created_at',
  ],
  Expense_Payers: [
    'id', 'expense_id', 'picnic_id', 'user_id', 'amount_paid',
  ],
  Expense_Splits: [
    'id', 'expense_id', 'picnic_id', 'user_id', 'share_amount',
  ],
  Settlements: [
    'id', 'picnic_id', 'from_user_id', 'to_user_id', 'amount',
    'method', 'status', 'note', 'paid_at', 'confirmed_at',
  ],
  Photos: [
    'id', 'picnic_id', 'type', 'drive_file_id', 'url',
    'thumb_url', 'caption', 'uploaded_by', 'uploaded_at',
  ],
  Messages: [
    'id', 'picnic_id', 'sender_id', 'text', 'image_url',
    'reply_to_id', 'is_pinned', 'created_at',
  ],
  Polls: [
    'id', 'picnic_id', 'question', 'options_json', 'votes_json',
    'created_by', 'is_closed', 'created_at',
  ],
  Activities: [
    'id', 'picnic_id', 'title', 'time_slot', 'assigned_to',
    'category', 'status', 'notes', 'created_by', 'created_at',
  ],
  Reminders: [
    'id', 'picnic_id', 'group_id', 'type', 'target_user_id', 'title', 'message',
    'remind_at', 'location', 'map_url', 'created_by', 'is_broadcast', 'created_at',
  ],
  Live_Locations: [
    'id', 'user_id', 'picnic_id', 'group_id', 'lat', 'lng',
    'accuracy', 'status_note', 'is_sharing', 'expires_at', 'updated_at',
  ],
  Sub_Groups: [
    'id', 'name', 'category', 'emoji', 'description',
    'member_ids_json', 'created_by', 'created_at',
  ],
  Group_Messages: [
    'id', 'group_id', 'sender_id', 'text', 'image_url', 'is_pinned', 'created_at',
  ],
  Activity_Log: [
    'id', 'picnic_id', 'actor_id', 'actor_name', 'action', 'details', 'created_at',
  ],
};

// -------------------- ONE-TIME SETUP --------------------

function setup() {
  const root = getOrCreateRootFolder_();
  const ss = getOrCreateSpreadsheet_(root);
  Object.keys(TABLES).forEach((name) => {
    getOrCreateSheet_(ss, name, TABLES[name]);
  });
  // Store Drive path/folder metadata inside the Settings tab itself
  upsertRow_('Settings', { key: 'root_folder_name', value: root.getName(), updated_at: new Date().toISOString() }, ['key']);
  upsertRow_('Settings', { key: 'root_folder_id', value: root.getId(), updated_at: new Date().toISOString() }, ['key']);
  upsertRow_('Settings', { key: 'root_folder_url', value: root.getUrl(), updated_at: new Date().toISOString() }, ['key']);
  upsertRow_('Settings', { key: 'sheet_id', value: ss.getId(), updated_at: new Date().toISOString() }, ['key']);
  upsertRow_('Settings', { key: 'sheet_url', value: ss.getUrl(), updated_at: new Date().toISOString() }, ['key']);
  upsertRow_('Settings', { key: 'group_name', value: 'Adda Zone', updated_at: new Date().toISOString() }, ['key']);
  upsertRow_('Settings', { key: 'default_kid_share_ratio', value: '0.5', updated_at: new Date().toISOString() }, ['key']);

  return {
    rootFolderId: root.getId(),
    rootFolderUrl: root.getUrl(),
    sheetId: ss.getId(),
    sheetUrl: ss.getUrl(),
  };
}

/**
 * One-time helper: Run `cleanupActivityLog` from Apps Script editor
 * to clean up old messy/duplicate rows in the Activity_Log tab.
 */
function cleanupActivityLog() {
  _reqRootFolder = null;
  _reqSpreadsheet = null;
  _reqSheets = {};

  const sheet = getCachedSheet_('Activity_Log');
  const headers = TABLES.Activity_Log;
  const rows = readTable_('Activity_Log');
  if (rows.length === 0) return { before: 0, after: 0 };

  const users = readTable_('Users');
  const expenses = readTable_('Expenses');
  const picnics = readTable_('Picnics');
  const groups = readTable_('Sub_Groups');
  const polls = readTable_('Polls');
  const activities = readTable_('Activities');

  const nameMap = {};
  users.forEach((u) => { nameMap[String(u.id)] = String(u.name || 'Member'); });
  const expMap = {};
  expenses.forEach((e) => { expMap[String(e.id)] = String(e.title || 'Expense') + (e.total_amount !== undefined ? ' (₹' + e.total_amount + ')' : ''); });
  const picnicMap = {};
  picnics.forEach((p) => { picnicMap[String(p.id)] = String(p.title || 'Event'); });
  const groupMap = {};
  groups.forEach((g) => { groupMap[String(g.id)] = String(g.name || 'Group'); });
  const pollMap = {};
  polls.forEach((pl) => { pollMap[String(pl.id)] = String(pl.question || 'Poll'); });
  const actMap = {};
  activities.forEach((a) => { actMap[String(a.id)] = String(a.title || 'Activity'); });

  const normalizeRow = (r) => {
    let actorId = String(r.actor_id || '');
    let actorName = String(r.actor_name || 'Member');
    if (actorId && nameMap[actorId]) actorName = nameMap[actorId];

    let action = String(r.action || '').trim();
    let details = String(r.details || '').trim();

    // Strip legacy "TableName: " prefixes
    const prefixMatch = details.match(/^(Users|Picnics|RSVPs|Expenses|Settlements|Photos|Polls|Activities|Reminders|Sub_Groups):\s*(.*)$/);
    const tableHint = prefixMatch ? prefixMatch[1] : '';
    let body = prefixMatch ? prefixMatch[2].trim() : details;

    if (tableHint === 'RSVPs') {
      body = body.replace(/^RSVP:\s*/i, '');
      body = body.replace(/(\d+)A,\s*(\d+)K/i, '$1 Adults, $2 Kids');
      action = 'updated RSVP';
      details = actorName !== 'Member' ? (actorName + ': ' + body) : body;
    } else if (tableHint === 'Expenses') {
      if (action === 'deleted expense' && /^e_/.test(body)) {
        details = expMap[body] || 'Expense';
      } else {
        details = body;
      }
    } else if (tableHint === 'Users') {
      if (action === 'added') action = 'added member';
      if (action === 'edited') action = 'updated member';
      if (action === 'deleted') {
        action = 'removed member';
        details = nameMap[body] || (body.indexOf('u_') === 0 ? 'Member' : body);
      } else {
        details = body;
      }
    } else if (tableHint === 'Picnics') {
      if (action === 'edited') action = 'updated event';
      if (action === 'deleted') {
        action = 'deleted event';
        details = picnicMap[body] || (body.indexOf('p_') === 0 ? 'Event' : body);
      } else {
        details = body;
      }
    } else if (tableHint === 'Sub_Groups') {
      if (action === 'added') action = 'created group';
      if (action === 'edited') action = 'updated group';
      details = groupMap[body] || body;
    } else if (tableHint === 'Polls') {
      if (action === 'added') action = 'created poll';
      if (action === 'edited') action = 'voted in poll';
      details = pollMap[body] || body;
    } else if (tableHint === 'Activities') {
      if (action === 'added') action = 'added plan';
      if (action === 'edited') action = 'updated plan';
      if (action === 'deleted') action = 'removed plan';
      details = actMap[body] || body;
    } else if (tableHint === 'Settlements') {
      if (action === 'added') action = 'recorded payment';
      if (action === 'edited') action = 'confirmed payment';
      details = body.indexOf('st_') === 0 ? 'Payment' : body;
    } else if (tableHint === 'Photos') {
      details = body === 'cover' ? 'cover photo' : body === 'spot' ? 'spot photo' : body === 'gallery' ? 'gallery photo' : body;
    } else {
      details = body;
    }

    return {
      id: r.id || Utilities.getUuid(),
      picnic_id: r.picnic_id || '',
      actor_id: actorId,
      actor_name: actorName,
      action: action,
      details: details,
      created_at: r.created_at || new Date().toISOString(),
    };
  };

  const cleaned = [];
  for (let i = 0; i < rows.length; i++) {
    const curr = normalizeRow(rows[i]);
    const currTime = new Date(curr.created_at).getTime() || 0;

    // Collapse "deleted expense" followed within 90s by "added expense" into one "re-split expenses"
    if (cleaned.length > 0) {
      const prev = cleaned[cleaned.length - 1];
      const prevTime = new Date(prev.created_at).getTime() || 0;
      const withinWindow = Math.abs(currTime - prevTime) < 90000;

      if (
        withinWindow &&
        prev.action === 'deleted expense' &&
        curr.action === 'added expense'
      ) {
        cleaned[cleaned.length - 1] = {
          id: curr.id,
          picnic_id: curr.picnic_id || prev.picnic_id,
          actor_id: curr.actor_id || prev.actor_id,
          actor_name: curr.actor_name !== 'Member' ? curr.actor_name : prev.actor_name,
          action: 're-split expenses',
          details: 'Re-split ' + curr.details,
          created_at: curr.created_at,
        };
        continue;
      }

      // Skip duplicate identical log within 60s
      if (
        Math.abs(currTime - prevTime) < 60000 &&
        prev.actor_name === curr.actor_name &&
        prev.action === curr.action &&
        prev.details === curr.details
      ) {
        continue;
      }

      // Skip repeated same expense re-split or duplicate add within 5 minutes
      if (
        Math.abs(currTime - prevTime) < 300000 &&
        prev.details === curr.details &&
        (prev.action === 're-split expenses' && curr.action === 're-split expenses' ||
         prev.action === 'added expense' && curr.action === 'added expense')
      ) {
        continue;
      }
    }

    cleaned.push(curr);
  }

  // Rewrite sheet cleanly in one bulk call
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  if (cleaned.length > 0) {
    const matrix = cleaned.map((rowObj) =>
      headers.map((h) => (rowObj[h] !== undefined && rowObj[h] !== null ? rowObj[h] : ''))
    );
    sheet.getRange(2, 1, matrix.length, headers.length).setValues(matrix);
  }

  return { before: rows.length, after: cleaned.length };
}

// -------------------- HTTP ENTRYPOINTS --------------------

function doGet(e) {
  try {
    const params = e.parameter || {};
    checkAuth_(params.apiKey);
    const action = params.action || 'ping';

    if (action === 'ping') {
      return jsonOut_({ ok: true, service: 'Adda Zone Picnic DB', ts: new Date().toISOString() });
    }
    if (action === 'bootstrap') {
      return jsonOut_({ ok: true, data: readAllTables_(params.picnicId) });
    }
    if (action === 'list') {
      const table = params.table;
      assertTable_(table);
      const rows = readTable_(table);
      const filtered = params.picnicId
        ? rows.filter((r) => String(r.picnic_id) === String(params.picnicId))
        : rows;
      return jsonOut_({ ok: true, data: filtered });
    }
    return jsonOut_({ ok: false, error: 'Unknown GET action: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err.message || err) });
  }
}

// Per-request caches to avoid repeated Drive lookups inside one execution
var _reqRootFolder = null;
var _reqSpreadsheet = null;
var _reqSheets = {};

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    _reqRootFolder = null;
    _reqSpreadsheet = null;
    _reqSheets = {};
    const body = JSON.parse((e.postData && e.postData.contents) || '{}');
    checkAuth_(body.apiKey);
    const action = body.action;
    const actorId = body.actorId || '';

    switch (action) {
      case 'setup':
        return jsonOut_({ ok: true, data: setup() });

      case 'insert': {
        assertTable_(body.table);
        const inserted = insertRow_(body.table, body.row || {});
        if (body.table === 'Reminders') {
          try { dispatchReminderPush_(inserted); } catch (_) {}
        } else if (body.table === 'Messages' || body.table === 'Group_Messages') {
          try { dispatchChatPush_(body.table, inserted); } catch (_) {}
        }
        try {
          const skip = ['Activity_Log', 'Live_Locations', 'Messages', 'Group_Messages', 'Expense_Payers', 'Expense_Splits'];
          if (skip.indexOf(body.table) === -1) {
            const msg = describeInsert_(body.table, inserted);
            const resolvedActor = actorId || inserted.created_by || inserted.user_id || inserted.uploaded_by || inserted.id || '';
            logActivity_(resolvedActor, msg.action, msg.details, inserted.picnic_id || '');
          }
        } catch (_) {}
        return jsonOut_({ ok: true, data: inserted });
      }

      case 'upsert': {
        assertTable_(body.table);
        const upserted = upsertRow_(body.table, body.row || {}, body.matchKeys || ['id']);
        try {
          if (body.table !== 'Live_Locations' && body.table !== 'Settings' && body.table !== 'Activity_Log') {
            if (body.table === 'RSVPs') {
              const statusLabel = String(upserted.status || 'updated').replace('_', ' ');
              const headText = upserted.adults_count !== undefined
                ? ' (' + (upserted.adults_count || 0) + ' Adults, ' + (upserted.kids_count || 0) + ' Kids)'
                : '';
              const targetName = getUserName_(upserted.user_id);
              const detailText = targetName ? (targetName + ': ' + statusLabel + headText) : (statusLabel + headText);
              logActivity_(actorId || upserted.user_id || '', "updated RSVP", detailText, upserted.picnic_id || '');
            } else {
              logActivity_(actorId || upserted.user_id || upserted.created_by || '', 'updated', String(upserted.name || upserted.title || upserted.id || ''), upserted.picnic_id || '');
            }
          }
        } catch (_) {}
        return jsonOut_({ ok: true, data: upserted });
      }

      case 'update': {
        assertTable_(body.table);
        const patchObj = body.patch || {};
        const patchKeys = Object.keys(patchObj);
        const isOnlyPushToken = patchKeys.length === 1 && patchKeys[0] === 'push_token';
        const updated = updateRow_(body.table, body.id, patchObj);
        try {
          if (body.table !== 'Live_Locations' && body.table !== 'Activity_Log' && !isOnlyPushToken) {
            const msg = describeUpdate_(body.table, updated, patchObj);
            logActivity_(actorId || updated.created_by || updated.user_id || '', msg.action, msg.details, updated.picnic_id || '');
          }
        } catch (_) {}
        return jsonOut_({ ok: true, data: updated });
      }

      case 'delete': {
        assertTable_(body.table);
        let label = '';
        let picnicId = '';
        try {
          const rows = readTable_(body.table);
          const found = rows.find((r) => String(r.id) === String(body.id));
          if (found) {
            label = String(found.title || found.name || found.question || found.text || '');
            picnicId = String(found.picnic_id || '');
            // Move physical photo file in Google Drive to Trash when deleted from Photos
            if (body.table === 'Photos' && found.drive_file_id) {
              try {
                DriveApp.getFileById(String(found.drive_file_id)).setTrashed(true);
              } catch (_) {}
            }
            // When deleting a chat message with an image, also remove matching Photos row + trash Drive file
            if ((body.table === 'Messages' || body.table === 'Group_Messages') && found.image_url) {
              try {
                const imgUrl = String(found.image_url);
                const idMatch = imgUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/) || imgUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
                const imgFileId = idMatch ? idMatch[1] : '';
                const allPhotos = readTable_('Photos');
                allPhotos.forEach((p) => {
                  const pId = String(p.drive_file_id || '');
                  const matches =
                    (imgFileId && pId === imgFileId) ||
                    String(p.url || '') === imgUrl ||
                    String(p.thumb_url || '') === imgUrl;
                  if (matches) {
                    if (pId) {
                      try { DriveApp.getFileById(pId).setTrashed(true); } catch (_) {}
                    }
                    try { deleteRow_('Photos', p.id); } catch (_) {}
                  }
                });
                if (imgFileId) {
                  try { DriveApp.getFileById(imgFileId).setTrashed(true); } catch (_) {}
                }
              } catch (_) {}
            }
          }
        } catch (_) {}
        const deleted = deleteRow_(body.table, body.id);
        try {
          if (body.table !== 'Activity_Log') {
            const msg = describeDelete_(body.table, label || String(body.id || 'item'));
            logActivity_(actorId, msg.action, msg.details, picnicId);
          }
        } catch (_) {}
        return jsonOut_({ ok: true, data: deleted });
      }

      case 'createPicnic': {
        const createdPicnic = createPicnicWithFolder_(body.picnic || {});
        try {
          logActivity_(actorId || createdPicnic.created_by || '', 'created event', String(createdPicnic.title || 'New Event'), createdPicnic.id || '');
        } catch (_) {}
        return jsonOut_({ ok: true, data: createdPicnic });
      }

      case 'addExpense': {
        const addedExp = addExpenseBundle_(body.expense, body.payers || [], body.splits || []);
        try {
          const title = (body.expense && body.expense.title) || 'Expense';
          const amt = (body.expense && body.expense.total_amount) || 0;
          logActivity_(actorId || (body.expense && body.expense.created_by) || '', 'added expense', title + ' (₹' + amt + ')', (body.expense && body.expense.picnic_id) || '');
        } catch (_) {}
        return jsonOut_({ ok: true, data: addedExp });
      }

      case 'updateExpense': {
        const updatedExp = updateExpenseBundle_(body.expense, body.payers || [], body.splits || []);
        try {
          const title = (body.expense && body.expense.title) || 'Expense';
          const amt = (body.expense && body.expense.total_amount) || 0;
          logActivity_(actorId || (body.expense && body.expense.created_by) || '', 'updated expense', title + ' (₹' + amt + ')', (body.expense && body.expense.picnic_id) || '');
        } catch (_) {}
        return jsonOut_({ ok: true, data: updatedExp });
      }

      case 'updateSplits': {
        const splitRes = updateSplitsBundle_(body.items || []);
        try {
          const items = body.items || [];
          const count = items.length;
          const firstTitle = (items[0] && items[0].title) || '';
          const detail = count === 1 && firstTitle
            ? ('Re-split "' + firstTitle + '"')
            : ('Re-split ' + count + ' expense' + (count === 1 ? '' : 's') + ' across all members');
          logActivity_(actorId, 're-split expenses', detail, (items[0] && items[0].picnic_id) || '');
        } catch (_) {}
        return jsonOut_({ ok: true, data: splitRes });
      }

      case 'deleteExpense': {
        let expTitle = '';
        let expAmt = '';
        let expPicnicId = '';
        try {
          const exps = readTable_('Expenses');
          const found = exps.find((x) => String(x.id) === String(body.expenseId));
          if (found) {
            expTitle = String(found.title || '');
            expAmt = found.total_amount !== undefined ? ' (₹' + found.total_amount + ')' : '';
            expPicnicId = String(found.picnic_id || '');
          }
        } catch (_) {}
        const delExp = deleteExpenseBundle_(body.expenseId);
        try {
          logActivity_(actorId, 'deleted expense', (expTitle || 'Expense') + expAmt, expPicnicId);
        } catch (_) {}
        return jsonOut_({ ok: true, data: delExp });
      }

      case 'uploadPhoto': {
        const uploadedPh = uploadPhotoToDrive_(body);
        try {
          const typeLabel = body.type === 'cover' ? 'cover photo' : body.type === 'spot' ? 'spot photo' : 'gallery photo';
          logActivity_(actorId || body.uploaded_by || '', 'uploaded photo', typeLabel + (body.caption ? (' — ' + body.caption) : ''), body.picnic_id || '');
        } catch (_) {}
        return jsonOut_({ ok: true, data: uploadedPh });
      }

      case 'saveSettings':
        return jsonOut_({ ok: true, data: saveSettings_(body.settings || {}) });

      default:
        return jsonOut_({ ok: false, error: 'Unknown POST action: ' + action });
    }
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

// -------------------- SPECIAL OPERATIONS --------------------

function createPicnicWithFolder_(picnic) {
  const root = getActiveRootFolder_();
  const year = picnic.year || new Date().getFullYear();
  const safeTitle = String(picnic.title || 'Picnic').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
  const folderName = year + '_' + safeTitle;
  const folder = root.createFolder(folderName);
  folder.createFolder('spots');
  folder.createFolder('gallery');

  const row = Object.assign({}, picnic, {
    id: picnic.id || Utilities.getUuid(),
    year: year,
    drive_folder_id: folder.getId(),
    status: picnic.status || 'planning',
    kid_share_ratio: picnic.kid_share_ratio !== undefined ? Number(picnic.kid_share_ratio) : 0.5,
    created_at: new Date().toISOString(),
  });
  return insertRow_('Picnics', row);
}

function addExpenseBundle_(expense, payers, splits) {
  const expenseId = expense.id || Utilities.getUuid();
  const picnicId = expense.picnic_id;
  const savedExpense = insertRow_('Expenses', Object.assign({}, expense, {
    id: expenseId,
    created_at: expense.created_at || new Date().toISOString(),
  }));

  const payerRows = (payers || []).map((p) => ({
    id: p.id || Utilities.getUuid(),
    expense_id: expenseId,
    picnic_id: picnicId,
    user_id: p.user_id,
    amount_paid: Number(p.amount_paid || 0),
  }));
  const savedPayers = insertRows_('Expense_Payers', payerRows);

  const splitRows = (splits || []).map((s) => ({
    id: s.id || Utilities.getUuid(),
    expense_id: expenseId,
    picnic_id: picnicId,
    user_id: s.user_id,
    share_amount: Number(s.share_amount || 0),
  }));
  const savedSplits = insertRows_('Expense_Splits', splitRows);

  return { expense: savedExpense, payers: savedPayers, splits: savedSplits };
}

function updateExpenseBundle_(expense, payers, splits) {
  const expenseId = expense.id;
  if (!expenseId) throw new Error('Missing expense.id');
  const picnicId = expense.picnic_id;
  const savedExpense = upsertRow_('Expenses', Object.assign({}, expense, {
    id: expenseId,
    created_at: expense.created_at || new Date().toISOString(),
  }), ['id']);

  deleteWhere_('Expense_Payers', 'expense_id', expenseId);
  deleteWhere_('Expense_Splits', 'expense_id', expenseId);

  const payerRows = (payers || []).map((p) => ({
    id: p.id || Utilities.getUuid(),
    expense_id: expenseId,
    picnic_id: picnicId,
    user_id: p.user_id,
    amount_paid: Number(p.amount_paid || 0),
  }));
  const savedPayers = insertRows_('Expense_Payers', payerRows);

  const splitRows = (splits || []).map((s) => ({
    id: s.id || Utilities.getUuid(),
    expense_id: expenseId,
    picnic_id: picnicId,
    user_id: s.user_id,
    share_amount: Number(s.share_amount || 0),
  }));
  const savedSplits = insertRows_('Expense_Splits', splitRows);

  return { expense: savedExpense, payers: savedPayers, splits: savedSplits };
}

function updateSplitsBundle_(items) {
  const allNewSplits = [];
  (items || []).forEach((item) => {
    const expId = item.expense_id;
    if (!expId) return;
    deleteWhere_('Expense_Splits', 'expense_id', expId);
    (item.splits || []).forEach((s) => {
      allNewSplits.push({
        id: s.id || Utilities.getUuid(),
        expense_id: expId,
        picnic_id: item.picnic_id || '',
        user_id: s.user_id,
        share_amount: Number(s.share_amount || 0),
      });
    });
  });
  const saved = insertRows_('Expense_Splits', allNewSplits);
  return { updatedExpenses: (items || []).length, splitsCount: saved.length };
}

function deleteExpenseBundle_(expenseId) {
  deleteRow_('Expenses', expenseId);
  deleteWhere_('Expense_Payers', 'expense_id', expenseId);
  deleteWhere_('Expense_Splits', 'expense_id', expenseId);
  return { deleted: expenseId };
}

function saveSettings_(settingsMap) {
  const updated = [];
  const now = new Date().toISOString();
  Object.keys(settingsMap).forEach((k) => {
    updated.push(upsertRow_('Settings', { key: k, value: String(settingsMap[k]), updated_at: now }, ['key']));
  });
  return updated;
}

function getSettingMap_() {
  try {
    const rows = readTable_('Settings');
    const map = {};
    rows.forEach((r) => {
      if (r.key) map[String(r.key)] = String(r.value || '');
    });
    return map;
  } catch (_) {
    return {};
  }
}

function uploadPhotoToDrive_(body) {
  // body: { picnic_id, type ('cover'|'spot'|'gallery'), fileName, mimeType, base64, caption, uploaded_by }
  const picnics = readTable_('Picnics');
  const picnic = picnics.find((p) => String(p.id) === String(body.picnic_id));
  if (!picnic) throw new Error('Picnic not found: ' + body.picnic_id);

  let folder = picnic.drive_folder_id
    ? DriveApp.getFolderById(picnic.drive_folder_id)
    : getActiveRootFolder_();

  if (body.type === 'spot') {
    folder = getOrCreateChildFolder_(folder, 'spots');
  } else if (body.type === 'gallery') {
    folder = getOrCreateChildFolder_(folder, 'gallery');
  } else if (body.type === 'chat') {
    folder = getOrCreateChildFolder_(folder, 'chat');
  }

  const mimeType = body.mimeType || 'image/jpeg';
  const fileName = body.fileName || (body.type + '_' + Date.now() + '.jpg');
  const bytes = Utilities.base64Decode(body.base64);
  const blob = Utilities.newBlob(bytes, mimeType, fileName);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  const fileId = file.getId();
  const url = 'https://drive.google.com/uc?export=view&id=' + fileId;
  const thumbUrl = 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w800';

  if (body.type === 'cover') {
    updateRow_('Picnics', picnic.id, { cover_file_id: fileId, cover_url: thumbUrl });
  }

  return insertRow_('Photos', {
    id: Utilities.getUuid(),
    picnic_id: picnic.id,
    type: body.type || 'gallery',
    drive_file_id: fileId,
    url: url,
    thumb_url: thumbUrl,
    caption: body.caption || '',
    uploaded_by: body.uploaded_by || '',
    uploaded_at: new Date().toISOString(),
  });
}

// -------------------- SHEET HELPERS --------------------

function readAllTables_(picnicId) {
  const result = {};
  Object.keys(TABLES).forEach((name) => {
    const rows = readTable_(name);
    if (picnicId && name !== 'Users' && name !== 'Picnics') {
      result[name] = rows.filter((r) => String(r.picnic_id) === String(picnicId));
    } else {
      result[name] = rows;
    }
  });
  return result;
}

function getCachedRootFolder_() {
  if (_reqRootFolder) return _reqRootFolder;
  _reqRootFolder = getOrCreateRootFolder_();
  return _reqRootFolder;
}

function getCachedSpreadsheet_() {
  if (_reqSpreadsheet) return _reqSpreadsheet;
  _reqSpreadsheet = getOrCreateSpreadsheet_(getCachedRootFolder_());
  return _reqSpreadsheet;
}

function getCachedSheet_(tableName) {
  if (_reqSheets[tableName]) return _reqSheets[tableName];
  const sheet = getOrCreateSheet_(getCachedSpreadsheet_(), tableName, TABLES[tableName]);
  _reqSheets[tableName] = sheet;
  return sheet;
}

function readTable_(tableName) {
  const sheet = getCachedSheet_(tableName);
  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) return [];
  const headers = values[0];
  return values.slice(1).map((row) => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = row[i];
    });
    return obj;
  });
}

function insertRow_(tableName, obj) {
  const headers = TABLES[tableName];
  const sheet = getCachedSheet_(tableName);
  const rowObj = Object.assign({}, obj);
  if (!rowObj.id) rowObj.id = Utilities.getUuid();
  const rowValues = headers.map((h) => (rowObj[h] !== undefined && rowObj[h] !== null ? rowObj[h] : ''));
  sheet.appendRow(rowValues);
  return rowObj;
}

function insertRows_(tableName, rows) {
  if (!rows || rows.length === 0) return [];
  const headers = TABLES[tableName];
  const sheet = getCachedSheet_(tableName);
  const out = rows.map((obj) => {
    const rowObj = Object.assign({}, obj);
    if (!rowObj.id) rowObj.id = Utilities.getUuid();
    return rowObj;
  });
  const matrix = out.map((rowObj) =>
    headers.map((h) => (rowObj[h] !== undefined && rowObj[h] !== null ? rowObj[h] : ''))
  );
  const startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, matrix.length, headers.length).setValues(matrix);
  return out;
}

function upsertRow_(tableName, obj, matchKeys) {
  const headers = TABLES[tableName];
  const sheet = getCachedSheet_(tableName);
  const values = sheet.getDataRange().getValues();

  for (let r = 1; r < values.length; r++) {
    const existing = {};
    headers.forEach((h, i) => (existing[h] = values[r][i]));
    const isMatch = matchKeys.every((k) => String(existing[k]) === String(obj[k]));
    if (isMatch) {
      const merged = Object.assign({}, existing, obj);
      const nextRow = headers.map((h) => (merged[h] !== undefined && merged[h] !== null ? merged[h] : ''));
      sheet.getRange(r + 1, 1, 1, headers.length).setValues([nextRow]);
      return merged;
    }
  }
  return insertRow_(tableName, obj);
}

function updateRow_(tableName, id, patch) {
  const headers = TABLES[tableName];
  const sheet = getCachedSheet_(tableName);
  const values = sheet.getDataRange().getValues();
  const idIdx = headers.indexOf('id');

  for (let r = 1; r < values.length; r++) {
    if (String(values[r][idIdx]) === String(id)) {
      const existing = {};
      headers.forEach((h, i) => (existing[h] = values[r][i]));
      const merged = Object.assign({}, existing, patch);
      const nextRow = headers.map((h) => (merged[h] !== undefined && merged[h] !== null ? merged[h] : ''));
      sheet.getRange(r + 1, 1, 1, headers.length).setValues([nextRow]);
      return merged;
    }
  }
  throw new Error('Row not found in ' + tableName + ': ' + id);
}

function deleteRow_(tableName, id) {
  return deleteWhere_(tableName, 'id', id);
}

function deleteWhere_(tableName, column, value) {
  const headers = TABLES[tableName];
  const sheet = getCachedSheet_(tableName);
  const values = sheet.getDataRange().getValues();
  const idx = headers.indexOf(column);
  let deleted = 0;

  for (let r = values.length - 1; r >= 1; r--) {
    if (String(values[r][idx]) === String(value)) {
      sheet.deleteRow(r + 1);
      deleted++;
    }
  }
  return { deleted };
}

// -------------------- DRIVE HELPERS --------------------

function getActiveRootFolder_() {
  const settings = getSettingMap_();
  if (settings.root_folder_id) {
    try {
      return DriveApp.getFolderById(settings.root_folder_id);
    } catch (_) {}
  }
  if (settings.root_folder_name) {
    const it = DriveApp.getFoldersByName(settings.root_folder_name);
    if (it.hasNext()) return it.next();
    return DriveApp.createFolder(settings.root_folder_name);
  }
  return getOrCreateRootFolder_();
}

function getOrCreateRootFolder_() {
  if (CONFIG.ROOT_FOLDER_ID) {
    try {
      return DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
    } catch (_) {}
  }
  const it = DriveApp.getFoldersByName(CONFIG.ROOT_FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(CONFIG.ROOT_FOLDER_NAME);
}

function getOrCreateChildFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function getOrCreateSpreadsheet_(rootFolder) {
  const it = rootFolder.getFilesByName(CONFIG.SHEET_NAME);
  if (it.hasNext()) {
    return SpreadsheetApp.openById(it.next().getId());
  }
  const ss = SpreadsheetApp.create(CONFIG.SHEET_NAME);
  const file = DriveApp.getFileById(ss.getId());
  file.moveTo(rootFolder);
  return ss;
}

function getUserName_(userId) {
  if (!userId) return '';
  try {
    const users = readTable_('Users');
    const u = users.find((x) => String(x.id) === String(userId));
    return u && u.name ? String(u.name) : '';
  } catch (_) {
    return '';
  }
}

function describeInsert_(table, row) {
  switch (table) {
    case 'Users':
      return { action: 'added member', details: String(row.name || 'New member') + (row.family_name ? ' (' + row.family_name + ')' : '') };
    case 'Settlements': {
      const fromName = getUserName_(row.from_user_id) || 'Someone';
      const toName = getUserName_(row.to_user_id) || 'Someone';
      return { action: 'recorded payment', details: fromName + ' paid ' + toName + ' ₹' + (row.amount || 0) };
    }
    case 'Polls':
      return { action: 'created poll', details: String(row.question || 'New poll') };
    case 'Activities':
      return { action: 'added plan', details: String(row.title || 'Activity') };
    case 'Reminders':
      return { action: 'sent alert', details: String(row.title || row.message || 'Group alert') };
    case 'Sub_Groups':
      return { action: 'created group', details: String(row.name || 'New group') };
    default:
      return { action: 'added', details: String(row.title || row.name || table) };
  }
}

function describeUpdate_(table, row, patch) {
  switch (table) {
    case 'Users':
      if (patch && Object.keys(patch).length === 1 && patch.pin !== undefined) {
        return { action: 'set PIN', details: String(row.name || 'Member') + "'s account" };
      }
      return { action: 'updated member', details: String(row.name || 'Member') };
    case 'Picnics':
      return { action: 'updated event', details: String(row.title || 'Event') };
    case 'Settlements': {
      const fromName = getUserName_(row.from_user_id) || 'Someone';
      const toName = getUserName_(row.to_user_id) || 'Someone';
      return { action: 'confirmed payment', details: fromName + ' → ' + toName + ' ₹' + (row.amount || 0) };
    }
    case 'Polls':
      return { action: 'voted in poll', details: String(row.question || 'Poll') };
    case 'Activities':
      return { action: row.status === 'done' ? 'completed plan' : 'updated plan', details: String(row.title || 'Activity') };
    case 'Sub_Groups':
      return { action: 'updated group', details: String(row.name || 'Group') };
    case 'Messages':
      return { action: row.is_pinned ? 'pinned message' : 'unpinned message', details: String(row.text || '').slice(0, 60) };
    default:
      return { action: 'updated', details: String(row.title || row.name || table) };
  }
}

function describeDelete_(table, label) {
  switch (table) {
    case 'Users': return { action: 'removed member', details: label };
    case 'Picnics': return { action: 'deleted event', details: label };
    case 'Activities': return { action: 'removed plan', details: label };
    case 'Reminders': return { action: 'removed alert', details: label };
    case 'Sub_Groups': return { action: 'deleted group', details: label };
    default: return { action: 'deleted', details: label };
  }
}

function logActivity_(actorId, action, details, picnicId) {
  const actorName = getUserName_(actorId) || 'Member';
  const finalDetails = String(details || '');

  // Skip exact duplicate log within 60 seconds
  try {
    const existing = readTable_('Activity_Log');
    const last = existing.length > 0 ? existing[existing.length - 1] : null;
    if (
      last &&
      String(last.actor_name) === actorName &&
      String(last.action) === String(action || '') &&
      String(last.details) === finalDetails &&
      last.created_at &&
      (Date.now() - new Date(last.created_at).getTime()) < 60000
    ) {
      return;
    }
  } catch (_) {}

  insertRow_('Activity_Log', {
    id: Utilities.getUuid(),
    picnic_id: picnicId || '',
    actor_id: actorId || '',
    actor_name: actorName,
    action: String(action || ''),
    details: finalDetails,
    created_at: new Date().toISOString(),
  });
}

function dispatchChatPush_(table, msg) {
  const users = readTable_('Users');
  const sender = users.find((u) => String(u.id) === String(msg.sender_id));
  const senderName = sender ? String(sender.name || 'Friend') : 'Friend';

  let title = senderName;
  let targetUsers = [];

  if (table === 'Group_Messages') {
    const groups = readTable_('Sub_Groups');
    const g = groups.find((x) => String(x.id) === String(msg.group_id));
    title = g ? `${g.emoji || '💬'} ${g.name} · ${senderName}` : senderName;
    const memberIds = g ? JSON.parse(g.member_ids_json || '[]').map(String) : [];
    targetUsers = users.filter(
      (u) => memberIds.indexOf(String(u.id)) !== -1 && String(u.id) !== String(msg.sender_id)
    );
  } else {
    const picnics = readTable_('Picnics');
    const p = picnics.find((x) => String(x.id) === String(msg.picnic_id));
    title = p ? `💬 ${p.title} · ${senderName}` : `💬 ${senderName}`;
    targetUsers = users.filter((u) => String(u.id) !== String(msg.sender_id));
  }

  const tokens = targetUsers
    .map((u) => String(u.push_token || '').trim())
    .filter((t) => t.indexOf('ExponentPushToken[') === 0 || t.indexOf('ExpoPushToken[') === 0);

  if (tokens.length === 0) return;

  const messages = tokens.map((to) => ({
    to: to,
    sound: 'default',
    priority: 'high',
    channelId: 'alerts',
    title: title,
    body: String(msg.text || (msg.image_url ? '📷 Sent a photo' : 'Sent a message')),
    data: {
      picnic_id: msg.picnic_id || '',
      group_id: msg.group_id || '',
      type: 'chat',
    },
  }));

  UrlFetchApp.fetch('https://exp.host/--/api/v2/push/send', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(messages),
    muteHttpExceptions: true,
  });
}

function dispatchReminderPush_(reminder) {
  const users = readTable_('Users');
  let targetUsers = [];

  if (reminder.target_user_id) {
    // Direct ping to one person
    targetUsers = users.filter((u) => String(u.id) === String(reminder.target_user_id));
  } else if (reminder.group_id) {
    // Sub-group "Call All"
    const groups = readTable_('Sub_Groups');
    const g = groups.find((x) => String(x.id) === String(reminder.group_id));
    const memberIds = g ? JSON.parse(g.member_ids_json || '[]') : [];
    targetUsers = users.filter(
      (u) => memberIds.indexOf(String(u.id)) !== -1 && String(u.id) !== String(reminder.created_by)
    );
  } else if (reminder.is_broadcast) {
    // Event "Call Everyone"
    targetUsers = users.filter((u) => String(u.id) !== String(reminder.created_by));
  }

  const tokens = targetUsers
    .map((u) => String(u.push_token || '').trim())
    .filter((t) => t.indexOf('ExponentPushToken[') === 0 || t.indexOf('ExpoPushToken[') === 0);

  if (tokens.length === 0) return;

  const messages = tokens.map((to) => ({
    to: to,
    sound: 'default',
    priority: 'high',
    channelId: 'alerts',
    title: String(reminder.title || 'Adda Zone Picnic'),
    body: String(reminder.message || 'Tap to view alert'),
    data: {
      picnic_id: reminder.picnic_id || '',
      group_id: reminder.group_id || '',
      type: reminder.type || 'meetup',
    },
  }));

  UrlFetchApp.fetch('https://exp.host/--/api/v2/push/send', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(messages),
    muteHttpExceptions: true,
  });
}

function getOrCreateSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    return sheet;
  }
  // Auto-append any newly added columns (e.g. push_token) without losing existing rows
  const lastCol = sheet.getLastColumn();
  if (lastCol > 0) {
    const existing = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
    headers.forEach((h) => {
      if (existing.indexOf(h) === -1) {
        sheet.getRange(1, sheet.getLastColumn() + 1).setValue(h);
      }
    });
  }
  return sheet;
}

function assertTable_(tableName) {
  if (!TABLES[tableName]) throw new Error('Invalid table: ' + tableName);
}

function checkAuth_(key) {
  if (CONFIG.API_KEY && CONFIG.API_KEY !== 'CHANGE_ME_TO_A_GROUP_SECRET' && key !== CONFIG.API_KEY) {
    throw new Error('Unauthorized API key');
  }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
