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

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const body = JSON.parse((e.postData && e.postData.contents) || '{}');
    checkAuth_(body.apiKey);
    const action = body.action;

    switch (action) {
      case 'setup':
        return jsonOut_({ ok: true, data: setup() });

      case 'insert':
        assertTable_(body.table);
        const inserted = insertRow_(body.table, body.row || {});
        if (body.table === 'Reminders') {
          try { dispatchReminderPush_(inserted); } catch (_) {}
        } else if (body.table === 'Messages' || body.table === 'Group_Messages') {
          try { dispatchChatPush_(body.table, inserted); } catch (_) {}
        }
        try {
          if (body.table !== 'Activity_Log' && body.table !== 'Live_Locations' && body.table !== 'Messages' && body.table !== 'Group_Messages') {
            logActivity_(inserted.created_by || inserted.user_id || '', 'added', body.table, inserted.title || inserted.name || inserted.text || inserted.id, inserted.picnic_id || '');
          }
        } catch (_) {}
        return jsonOut_({ ok: true, data: inserted });

      case 'upsert':
        assertTable_(body.table);
        const upserted = upsertRow_(body.table, body.row || {}, body.matchKeys || ['id']);
        try {
          if (body.table !== 'Live_Locations' && body.table !== 'Settings' && body.table !== 'Activity_Log') {
            logActivity_(upserted.user_id || upserted.created_by || '', 'updated', body.table, upserted.status ? ('RSVP: ' + upserted.status) : (upserted.id || ''), upserted.picnic_id || '');
          }
        } catch (_) {}
        return jsonOut_({ ok: true, data: upserted });

      case 'update':
        assertTable_(body.table);
        const updated = updateRow_(body.table, body.id, body.patch || {});
        try {
          if (body.table !== 'Live_Locations' && body.table !== 'Activity_Log') {
            logActivity_(body.actorId || updated.created_by || updated.user_id || '', 'edited', body.table, updated.title || updated.name || updated.id, updated.picnic_id || '');
          }
        } catch (_) {}
        return jsonOut_({ ok: true, data: updated });

      case 'delete':
        assertTable_(body.table);
        const deleted = deleteRow_(body.table, body.id);
        try {
          if (body.table !== 'Activity_Log') {
            logActivity_(body.actorId || '', 'deleted', body.table, String(body.id || ''), '');
          }
        } catch (_) {}
        return jsonOut_({ ok: true, data: deleted });

      case 'createPicnic':
        const createdPicnic = createPicnicWithFolder_(body.picnic || {});
        try { logActivity_(createdPicnic.created_by || '', 'created event', 'Picnics', createdPicnic.title || '', createdPicnic.id || ''); } catch (_) {}
        return jsonOut_({ ok: true, data: createdPicnic });

      case 'addExpense':
        const addedExp = addExpenseBundle_(body.expense, body.payers || [], body.splits || []);
        try { logActivity_((body.expense && body.expense.created_by) || '', 'added expense', 'Expenses', ((body.expense && body.expense.title) || '') + ' (₹' + ((body.expense && body.expense.total_amount) || 0) + ')', (body.expense && body.expense.picnic_id) || ''); } catch (_) {}
        return jsonOut_({ ok: true, data: addedExp });

      case 'deleteExpense':
        const delExp = deleteExpenseBundle_(body.expenseId);
        try { logActivity_(body.actorId || '', 'deleted expense', 'Expenses', String(body.expenseId || ''), ''); } catch (_) {}
        return jsonOut_({ ok: true, data: delExp });

      case 'uploadPhoto':
        const uploadedPh = uploadPhotoToDrive_(body);
        try { logActivity_(body.uploaded_by || '', 'uploaded photo', 'Photos', body.type || 'gallery', body.picnic_id || ''); } catch (_) {}
        return jsonOut_({ ok: true, data: uploadedPh });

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
    created_at: new Date().toISOString(),
  }));

  const savedPayers = payers.map((p) =>
    insertRow_('Expense_Payers', {
      id: p.id || Utilities.getUuid(),
      expense_id: expenseId,
      picnic_id: picnicId,
      user_id: p.user_id,
      amount_paid: Number(p.amount_paid || 0),
    })
  );

  const savedSplits = splits.map((s) =>
    insertRow_('Expense_Splits', {
      id: s.id || Utilities.getUuid(),
      expense_id: expenseId,
      picnic_id: picnicId,
      user_id: s.user_id,
      share_amount: Number(s.share_amount || 0),
    })
  );

  return { expense: savedExpense, payers: savedPayers, splits: savedSplits };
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

function readTable_(tableName) {
  const ss = getOrCreateSpreadsheet_(getOrCreateRootFolder_());
  const sheet = getOrCreateSheet_(ss, tableName, TABLES[tableName]);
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
  const ss = getOrCreateSpreadsheet_(getOrCreateRootFolder_());
  const sheet = getOrCreateSheet_(ss, tableName, headers);
  const rowObj = Object.assign({}, obj);
  if (!rowObj.id) rowObj.id = Utilities.getUuid();
  const rowValues = headers.map((h) => (rowObj[h] !== undefined && rowObj[h] !== null ? rowObj[h] : ''));
  sheet.appendRow(rowValues);
  return rowObj;
}

function upsertRow_(tableName, obj, matchKeys) {
  const headers = TABLES[tableName];
  const ss = getOrCreateSpreadsheet_(getOrCreateRootFolder_());
  const sheet = getOrCreateSheet_(ss, tableName, headers);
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
  const ss = getOrCreateSpreadsheet_(getOrCreateRootFolder_());
  const sheet = getOrCreateSheet_(ss, tableName, headers);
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
  const ss = getOrCreateSpreadsheet_(getOrCreateRootFolder_());
  const sheet = getOrCreateSheet_(ss, tableName, headers);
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

function logActivity_(actorId, action, table, details, picnicId) {
  let actorName = 'Member';
  if (actorId) {
    const users = readTable_('Users');
    const u = users.find((x) => String(x.id) === String(actorId));
    if (u && u.name) actorName = String(u.name);
  }
  insertRow_('Activity_Log', {
    id: Utilities.getUuid(),
    picnic_id: picnicId || '',
    actor_id: actorId || '',
    actor_name: actorName,
    action: String(action || ''),
    details: String(table ? (table + ': ' + (details || '')) : (details || '')),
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
    body: String(msg.text || 'Sent a message'),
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
