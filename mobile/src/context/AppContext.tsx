import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { DEFAULT_WORKSPACE } from '@/constants/config';
import { createEmptyDb, DEMO_DB } from '@/lib/demoData';
import { fetchBootstrap, postDriveAction } from '@/lib/driveApi';
import { computeSplits, getSplitMemberIds, round2 } from '@/lib/expenseEngine';
import { registerForExpoPushToken } from '@/lib/notifications';
import type {
  ActivityItem,
  DatabaseSnapshot,
  Expense,
  ExpensePayer,
  ExpenseSplit,
  GroupMessage,
  LiveLocation,
  Message,
  Photo,
  Picnic,
  Poll,
  RSVP,
  ReminderItem,
  Settlement,
  SubGroup,
  SubGroupCategory,
  SyncConfig,
  User,
  Workspace,
} from '@/types/models';

const STORAGE_DB_PREFIX = '@adda_zone_db_ws_v2_';
const STORAGE_USER_KEY = '@adda_zone_user_id_v2';
const STORAGE_SYNC_KEY = '@adda_zone_sync_config_v2';
const STORAGE_WORKSPACES_KEY = '@adda_zone_workspaces_v2';
const STORAGE_ACTIVE_WS_KEY = '@adda_zone_active_ws_v2';

const makeId = (prefix: string) =>
  `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

function safeParseJson<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface AppContextValue {
  ready: boolean;
  syncing: boolean;
  syncStatus: 'idle' | 'syncing' | 'saved' | 'error';
  syncPendingCount: number;
  lastError: string | null;
  db: DatabaseSnapshot;
  currentUser: User | null;
  syncConfig: SyncConfig;
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  isConnected: boolean;
  addWorkspace: (ws: Omit<Workspace, 'id' | 'lastSyncedAt'>) => Promise<Workspace>;
  switchWorkspace: (workspaceId: string) => Promise<void>;
  removeWorkspace: (workspaceId: string) => Promise<void>;
  clearDemoData: () => Promise<void>;
  loginAs: (userId: string) => Promise<void>;
  logout: () => Promise<void>;
  registerUser: (user: Omit<User, 'id' | 'created_at'>) => Promise<User>;
  updateUser: (id: string, patch: Partial<Omit<User, 'id' | 'created_at'>>) => Promise<void>;
  deleteUser: (id: string) => Promise<void>;
  saveSyncConfig: (config: SyncConfig) => Promise<void>;
  saveDriveSettings: (settings: Record<string, string>) => Promise<void>;
  getSetting: (key: string, fallback?: string) => string;
  refreshFromDrive: () => Promise<void>;
  createPicnic: (picnic: Omit<Picnic, 'id' | 'created_at' | 'drive_folder_id' | 'cover_file_id'>) => Promise<Picnic>;
  updatePicnic: (id: string, patch: Partial<Picnic>) => Promise<void>;
  deletePicnic: (id: string) => Promise<void>;
  saveRsvp: (rsvp: Omit<RSVP, 'id' | 'updated_at'>) => Promise<void>;
  addExpense: (
    expense: Omit<Expense, 'id' | 'created_at'>,
    payers: Array<{ user_id: string; amount_paid: number }>,
    splits: Array<{ user_id: string; share_amount: number }>
  ) => Promise<void>;
  updateExpense: (
    expenseId: string,
    expensePatch: Omit<Expense, 'id' | 'created_at'>,
    payers: Array<{ user_id: string; amount_paid: number }>,
    splits: Array<{ user_id: string; share_amount: number }>
  ) => Promise<void>;
  deleteExpense: (expenseId: string) => Promise<void>;
  recalculateExpenseSplits: (expenseId: string) => Promise<void>;
  recalculateAllPicnicSplits: (picnicId: string) => Promise<void>;
  addSettlement: (settlement: Omit<Settlement, 'id' | 'paid_at' | 'confirmed_at'>) => Promise<void>;
  confirmSettlement: (settlementId: string) => Promise<void>;
  deleteSettlement: (settlementId: string) => Promise<void>;
  uploadPhoto: (params: {
    picnic_id: string;
    type: 'cover' | 'spot' | 'gallery' | 'chat';
    base64: string;
    localUri: string;
    fileName: string;
    mimeType: string;
    caption?: string;
  }) => Promise<Photo>;
  deletePhoto: (photoId: string) => Promise<void>;
  sendMessage: (picnic_id: string, text: string, is_pinned?: boolean, reply_to_id?: string, image_url?: string) => Promise<void>;
  deleteMessage: (messageId: string) => Promise<void>;
  togglePinMessage: (messageId: string) => Promise<void>;
  pendingMessageIds: string[];
  failedMessageIds: string[];
  markChatRead: (scope: 'picnic' | 'group', scopeId: string, latestIso: string) => Promise<void>;
  createPoll: (picnic_id: string, question: string, options: string[]) => Promise<void>;
  votePoll: (pollId: string, optionIndex: number) => Promise<void>;
  addActivity: (item: Omit<ActivityItem, 'id' | 'created_at'>) => Promise<void>;
  toggleActivityStatus: (activityId: string) => Promise<void>;
  deleteActivity: (activityId: string) => Promise<void>;
  addReminder: (item: Omit<ReminderItem, 'id' | 'created_at'>) => Promise<void>;
  deleteReminder: (reminderId: string) => Promise<void>;
  updateMyLocation: (params: {
    picnic_id?: string;
    group_id?: string;
    lat: number;
    lng: number;
    accuracy: number;
    status_note?: string;
  }) => Promise<void>;
  stopSharingLocation: () => Promise<void>;
  createSubGroup: (params: {
    name: string;
    category: SubGroupCategory;
    emoji: string;
    description: string;
    memberIds: string[];
  }) => Promise<SubGroup>;
  toggleGroupMember: (groupId: string, userId: string) => Promise<void>;
  sendGroupMessage: (groupId: string, text: string) => Promise<void>;
  deleteGroupMessage: (messageId: string) => Promise<void>;
  pingUser: (targetUserId: string, message: string, picnicId?: string, groupId?: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'saved' | 'error'>('idle');
  const [syncPendingCount, setSyncPendingCount] = useState(0);
  const [pendingMessageIds, setPendingMessageIds] = useState<string[]>([]);
  const [failedMessageIds, setFailedMessageIds] = useState<string[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);
  const pendingWritesRef = useRef(0);
  const writeVersionRef = useRef(0);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bootedRef = useRef(false);
  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const activeWsIdRef = useRef<string>(DEFAULT_WORKSPACE.id);
  const [db, setDb] = useState<DatabaseSnapshot>(DEMO_DB);
  const dbRef = useRef<DatabaseSnapshot>(DEMO_DB);
  const [userId, setUserId] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([DEFAULT_WORKSPACE]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(DEFAULT_WORKSPACE.id);
  const [syncConfig, setSyncConfig] = useState<SyncConfig>({
    scriptUrl: DEFAULT_WORKSPACE.scriptUrl,
    apiKey: DEFAULT_WORKSPACE.apiKey,
  });

  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  useEffect(() => {
    activeWsIdRef.current = activeWorkspaceId;
  }, [activeWorkspaceId]);

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? DEFAULT_WORKSPACE;
  const isConnected = Boolean(syncConfig.scriptUrl.trim());
  const currentUser = db.Users.find((u) => u.id === userId) ?? null;

  const schedulePersist = useCallback((snapshot: DatabaseSnapshot, targetWs: string) => {
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
    }
    persistTimerRef.current = setTimeout(() => {
      AsyncStorage.setItem(`${STORAGE_DB_PREFIX}${targetWs}`, JSON.stringify(snapshot)).catch(() => {});
    }, 150);
  }, []);

  const persistDb = useCallback(
    async (next: DatabaseSnapshot, wsId?: string) => {
      const targetWs = wsId ?? activeWsIdRef.current;
      dbRef.current = next;
      setDb(next);
      schedulePersist(next, targetWs);
    },
    [schedulePersist]
  );

  // Functional updater prevents stale-closure data loss when user taps fast
  const updateDb = useCallback(
    (updater: (prev: DatabaseSnapshot) => DatabaseSnapshot, wsId?: string): DatabaseSnapshot => {
      const targetWs = wsId ?? activeWsIdRef.current;
      const next = updater(dbRef.current);
      dbRef.current = next;
      setDb(next);
      schedulePersist(next, targetWs);
      return next;
    },
    [schedulePersist]
  );

  const persistWorkspaces = useCallback(async (next: Workspace[]) => {
    setWorkspaces(next);
    await AsyncStorage.setItem(STORAGE_WORKSPACES_KEY, JSON.stringify(next));
  }, []);

  const runSync = useCallback(async (task: () => Promise<unknown>) => {
    if (savedTimerRef.current) {
      clearTimeout(savedTimerRef.current);
      savedTimerRef.current = null;
    }
    pendingWritesRef.current += 1;
    writeVersionRef.current += 1;
    setSyncPendingCount(pendingWritesRef.current);
    setSyncStatus('syncing');
    setLastError(null);
    try {
      await task();
      pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
      setSyncPendingCount(pendingWritesRef.current);
      if (pendingWritesRef.current === 0) {
        setSyncStatus('saved');
        savedTimerRef.current = setTimeout(() => {
          setSyncStatus('idle');
        }, 2000);
      }
    } catch (err) {
      pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
      setSyncPendingCount(pendingWritesRef.current);
      setLastError(err instanceof Error ? err.message : 'Sync failed');
      setSyncStatus('error');
      savedTimerRef.current = setTimeout(() => {
        setSyncStatus((curr) => (curr === 'error' ? 'idle' : curr));
      }, 6000);
    }
  }, []);

  const refreshFromDriveWithConfig = useCallback(
    async (cfg: SyncConfig, wsId?: string) => {
      if (!cfg.scriptUrl.trim()) return;
      // Don't overwrite optimistic local state while a write is still saving to Google Sheets
      if (pendingWritesRef.current > 0) return;
      // Deduplicate concurrent bootstrap requests
      if (refreshInFlightRef.current) return refreshInFlightRef.current;

      const versionAtStart = writeVersionRef.current;
      const targetWs = wsId ?? activeWsIdRef.current;
      setSyncing(true);
      setLastError(null);

      const promise = (async () => {
        try {
          const remote = await fetchBootstrap(cfg);
          // If user performed a write while this GET was in flight, skip stale snapshot
          if (pendingWritesRef.current > 0 || writeVersionRef.current !== versionAtStart) {
            return;
          }
          await persistDb(remote, targetWs);
          setWorkspaces((prev) => {
            const updated = prev.map((w) =>
              w.id === targetWs ? { ...w, lastSyncedAt: new Date().toISOString() } : w
            );
            AsyncStorage.setItem(STORAGE_WORKSPACES_KEY, JSON.stringify(updated)).catch(() => {});
            return updated;
          });
        } catch (err) {
          setLastError(err instanceof Error ? err.message : 'Sync failed');
        } finally {
          setSyncing(false);
          refreshInFlightRef.current = null;
        }
      })();

      refreshInFlightRef.current = promise;
      return promise;
    },
    [persistDb]
  );

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    (async () => {
      try {
        const [rawWs, rawActiveWs, rawUser, rawCfg] = await Promise.all([
          AsyncStorage.getItem(STORAGE_WORKSPACES_KEY),
          AsyncStorage.getItem(STORAGE_ACTIVE_WS_KEY),
          AsyncStorage.getItem(STORAGE_USER_KEY),
          AsyncStorage.getItem(STORAGE_SYNC_KEY),
        ]);
        const loadedWs: Workspace[] = rawWs ? safeParseJson<Workspace[]>(rawWs, [DEFAULT_WORKSPACE]) : [DEFAULT_WORKSPACE];
        const loadedActiveId = rawActiveWs || loadedWs[0]?.id || DEFAULT_WORKSPACE.id;
        activeWsIdRef.current = loadedActiveId;
        setWorkspaces(loadedWs);
        setActiveWorkspaceId(loadedActiveId);

        const rawWsDb = await AsyncStorage.getItem(`${STORAGE_DB_PREFIX}${loadedActiveId}`);
        if (rawWsDb) {
          const parsedDb = safeParseJson<DatabaseSnapshot | null>(rawWsDb, null);
          if (parsedDb && typeof parsedDb === 'object' && Array.isArray(parsedDb.Users)) {
            dbRef.current = parsedDb;
            setDb(parsedDb);
          } else {
            const fallback =
              loadedActiveId === DEFAULT_WORKSPACE.id
                ? DEMO_DB
                : createEmptyDb(loadedWs.find((w) => w.id === loadedActiveId)?.name);
            dbRef.current = fallback;
            setDb(fallback);
          }
        } else {
          const fallback =
            loadedActiveId === DEFAULT_WORKSPACE.id
              ? DEMO_DB
              : createEmptyDb(loadedWs.find((w) => w.id === loadedActiveId)?.name);
          dbRef.current = fallback;
          setDb(fallback);
        }

        if (rawUser) setUserId(rawUser);

        const activeWsObj = loadedWs.find((w) => w.id === loadedActiveId) ?? DEFAULT_WORKSPACE;
        const parsedCfg: SyncConfig = rawCfg
          ? safeParseJson<SyncConfig>(rawCfg, { scriptUrl: activeWsObj.scriptUrl, apiKey: activeWsObj.apiKey })
          : { scriptUrl: activeWsObj.scriptUrl, apiKey: activeWsObj.apiKey };
        setSyncConfig(parsedCfg);
        if (parsedCfg.scriptUrl) {
          void refreshFromDriveWithConfig(parsedCfg, loadedActiveId);
        }
      } finally {
        setReady(true);
      }
    })();
  }, [refreshFromDriveWithConfig]);

  const refreshFromDrive = useCallback(
    () => refreshFromDriveWithConfig(syncConfig),
    [refreshFromDriveWithConfig, syncConfig]
  );

  const loginAs = useCallback(async (id: string) => {
    setUserId(id);
    await AsyncStorage.setItem(STORAGE_USER_KEY, id);
  }, []);

  const logout = useCallback(async () => {
    setUserId(null);
    await AsyncStorage.removeItem(STORAGE_USER_KEY);
  }, []);

  const saveSyncConfig = useCallback(
    async (cfg: SyncConfig) => {
      setSyncConfig(cfg);
      await AsyncStorage.setItem(STORAGE_SYNC_KEY, JSON.stringify(cfg));
      const updatedWs = workspaces.map((w) =>
        w.id === activeWorkspaceId
          ? { ...w, scriptUrl: cfg.scriptUrl, apiKey: cfg.apiKey }
          : w
      );
      await persistWorkspaces(updatedWs);
      if (cfg.scriptUrl.trim()) {
        await refreshFromDriveWithConfig(cfg, activeWorkspaceId);
      }
    },
    [activeWorkspaceId, persistWorkspaces, refreshFromDriveWithConfig, workspaces]
  );

  const switchWorkspace = useCallback(
    async (workspaceId: string) => {
      const target = workspaces.find((w) => w.id === workspaceId);
      if (!target) return;
      setActiveWorkspaceId(workspaceId);
      await AsyncStorage.setItem(STORAGE_ACTIVE_WS_KEY, workspaceId);

      const nextCfg: SyncConfig = { scriptUrl: target.scriptUrl, apiKey: target.apiKey };
      setSyncConfig(nextCfg);
      await AsyncStorage.setItem(STORAGE_SYNC_KEY, JSON.stringify(nextCfg));

      const rawWsDb = await AsyncStorage.getItem(`${STORAGE_DB_PREFIX}${workspaceId}`);
      if (rawWsDb) {
        setDb(JSON.parse(rawWsDb));
      } else {
        setDb(workspaceId === DEFAULT_WORKSPACE.id ? DEMO_DB : createEmptyDb(target.name));
      }

      if (nextCfg.scriptUrl.trim()) {
        await refreshFromDriveWithConfig(nextCfg, workspaceId);
      }
    },
    [refreshFromDriveWithConfig, workspaces]
  );

  const addWorkspace = useCallback(
    async (input: Omit<Workspace, 'id' | 'lastSyncedAt'>): Promise<Workspace> => {
      const ws: Workspace = {
        ...input,
        id: makeId('ws'),
        lastSyncedAt: '',
      };
      const nextList = [...workspaces, ws];
      await persistWorkspaces(nextList);
      await AsyncStorage.setItem(
        `${STORAGE_DB_PREFIX}${ws.id}`,
        JSON.stringify(createEmptyDb(ws.name))
      );
      setActiveWorkspaceId(ws.id);
      await AsyncStorage.setItem(STORAGE_ACTIVE_WS_KEY, ws.id);
      const nextCfg: SyncConfig = { scriptUrl: ws.scriptUrl, apiKey: ws.apiKey };
      setSyncConfig(nextCfg);
      await AsyncStorage.setItem(STORAGE_SYNC_KEY, JSON.stringify(nextCfg));
      setDb(createEmptyDb(ws.name));
      if (nextCfg.scriptUrl.trim()) {
        await refreshFromDriveWithConfig(nextCfg, ws.id);
      }
      return ws;
    },
    [persistWorkspaces, refreshFromDriveWithConfig, workspaces]
  );

  const removeWorkspace = useCallback(
    async (workspaceId: string) => {
      if (workspaceId === DEFAULT_WORKSPACE.id) return;
      const nextList = workspaces.filter((w) => w.id !== workspaceId);
      await persistWorkspaces(nextList);
      if (activeWorkspaceId === workspaceId) {
        await switchWorkspace(nextList[0]?.id || DEFAULT_WORKSPACE.id);
      }
    },
    [activeWorkspaceId, persistWorkspaces, switchWorkspace, workspaces]
  );

  const clearDemoData = useCallback(async () => {
    await persistDb(createEmptyDb(activeWorkspace.name), activeWorkspaceId);
  }, [activeWorkspace.name, activeWorkspaceId, persistDb]);

  const getSetting = useCallback(
    (key: string, fallback = '') => {
      const row = db.Settings?.find((s) => String(s.key) === key);
      if (row === undefined || row.value === undefined || row.value === null) return fallback;
      return String(row.value);
    },
    [db.Settings]
  );

  const saveDriveSettings = useCallback(
    async (settings: Record<string, string>) => {
      const now = new Date().toISOString();
      updateDb((prev) => {
        const nextSettings = [...(prev.Settings || [])];
        Object.entries(settings).forEach(([key, value]) => {
          const idx = nextSettings.findIndex((s) => s.key === key);
          if (idx >= 0) {
            nextSettings[idx] = { key, value, updated_at: now };
          } else {
            nextSettings.push({ key, value, updated_at: now });
          }
        });
        return { ...prev, Settings: nextSettings };
      });
      if (isConnected) {
        void runSync(() => postDriveAction(syncConfig, { action: 'saveSettings', settings }));
      }
    },
    [isConnected, runSync, syncConfig, updateDb]
  );

  const registerUser = useCallback(
    async (input: Omit<User, 'id' | 'created_at'>): Promise<User> => {
      const role = db.Users.length === 0 ? 'admin' : input.role;
      const user: User = {
        ...input,
        role,
        id: makeId('u'),
        created_at: new Date().toISOString(),
      };
      await persistDb({ ...db, Users: [...db.Users, user] });
      if (!userId) {
        await loginAs(user.id);
      }
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'insert',
            table: 'Users',
            row: user,
            actorId: currentUser?.id || user.id,
          })
        );
      }
      return user;
    },
    [currentUser?.id, db, isConnected, loginAs, persistDb, runSync, syncConfig, userId]
  );

  const updateUser = useCallback(
    async (id: string, patch: Partial<Omit<User, 'id' | 'created_at'>>) => {
      const nextUsers = db.Users.map((u) => (u.id === id ? { ...u, ...patch } : u));
      await persistDb({ ...db, Users: nextUsers });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'update',
            table: 'Users',
            id,
            patch,
            actorId: currentUser?.id || id,
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const deleteUser = useCallback(
    async (id: string) => {
      await persistDb({
        ...db,
        Users: db.Users.filter((u) => u.id !== id),
        RSVPs: db.RSVPs.filter((r) => r.user_id !== id),
      });
      if (userId === id) {
        await logout();
      }
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'delete',
            table: 'Users',
            id,
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, logout, persistDb, runSync, syncConfig, userId]
  );

  // Auto-register Expo Push Token when a user logs in (remote lock-screen alerts)
  useEffect(() => {
    if (!currentUser || !isConnected) return;
    let active = true;
    (async () => {
      const token = await registerForExpoPushToken();
      if (!active || !token) return;
      if (String(currentUser.push_token || '') === token) return;
      await updateUser(currentUser.id, { push_token: token });
    })();
    return () => {
      active = false;
    };
  }, [currentUser?.id, isConnected]);

  // Silent last-seen heartbeat in Settings tab (no Apps Script change needed)
  useEffect(() => {
    if (!currentUser?.id || !isConnected) return;
    const key = `last_seen_${currentUser.id}`;
    const sendHeartbeat = () => {
      const now = new Date().toISOString();
      setDb((prev) => {
        const nextSettings = [...(prev.Settings || [])];
        const idx = nextSettings.findIndex((s) => String(s.key) === key);
        if (idx >= 0) {
          nextSettings[idx] = { key, value: now, updated_at: now };
        } else {
          nextSettings.push({ key, value: now, updated_at: now });
        }
        return { ...prev, Settings: nextSettings };
      });
      postDriveAction(syncConfig, {
        action: 'saveSettings',
        settings: { [key]: now },
      }).catch(() => {});
    };
    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 2 * 60 * 1000);
    return () => clearInterval(timer);
  }, [currentUser?.id, isConnected, syncConfig]);

  const createPicnic = useCallback(
    async (
      input: Omit<Picnic, 'id' | 'created_at' | 'drive_folder_id' | 'cover_file_id'>
    ): Promise<Picnic> => {
      let picnic: Picnic = {
        ...input,
        id: makeId('p'),
        drive_folder_id: '',
        cover_file_id: '',
        created_at: new Date().toISOString(),
      };
      if (isConnected) {
        const saved = await postDriveAction<Picnic>(syncConfig, {
          action: 'createPicnic',
          picnic,
        });
        picnic = saved;
      }
      await persistDb({ ...db, Picnics: [picnic, ...db.Picnics] });
      return picnic;
    },
    [db, isConnected, persistDb, syncConfig]
  );

  const updatePicnic = useCallback(
    async (id: string, patch: Partial<Picnic>) => {
      updateDb((prev) => ({
        ...prev,
        Picnics: prev.Picnics.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      }));
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'update',
            table: 'Picnics',
            id,
            patch,
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, isConnected, runSync, syncConfig, updateDb]
  );

  const deletePicnic = useCallback(
    async (id: string) => {
      updateDb((prev) => ({
        ...prev,
        Picnics: prev.Picnics.filter((p) => p.id !== id),
        RSVPs: prev.RSVPs.filter((r) => r.picnic_id !== id),
        Expenses: prev.Expenses.filter((e) => e.picnic_id !== id),
        Expense_Payers: prev.Expense_Payers.filter((e) => e.picnic_id !== id),
        Expense_Splits: prev.Expense_Splits.filter((e) => e.picnic_id !== id),
        Settlements: prev.Settlements.filter((s) => s.picnic_id !== id),
        Photos: prev.Photos.filter((p) => p.picnic_id !== id),
        Messages: prev.Messages.filter((m) => m.picnic_id !== id),
        Polls: prev.Polls.filter((pl) => pl.picnic_id !== id),
        Activities: prev.Activities.filter((a) => a.picnic_id !== id),
        Reminders: prev.Reminders.filter((r) => r.picnic_id !== id),
      }));
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'delete',
            table: 'Picnics',
            id,
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, isConnected, runSync, syncConfig, updateDb]
  );

  const saveRsvp = useCallback(
    async (input: Omit<RSVP, 'id' | 'updated_at'>) => {
      const existing = db.RSVPs.find(
        (r) => r.picnic_id === input.picnic_id && r.user_id === input.user_id
      );
      const row: RSVP = {
        ...input,
        id: existing?.id ?? makeId('r'),
        updated_at: new Date().toISOString(),
      };
      const nextRsvps = existing
        ? db.RSVPs.map((r) => (r.id === existing.id ? row : r))
        : [...db.RSVPs, row];

      // Auto re-split non-custom expenses for this picnic using updated headcount & all going members
      const picnic = db.Picnics.find((p) => p.id === input.picnic_id);
      const picnicRsvps = nextRsvps.filter((r) => r.picnic_id === input.picnic_id);
      const memberIds = getSplitMemberIds(db.Users, picnicRsvps);

      const targetExpenses = db.Expenses.filter(
        (e) =>
          e.picnic_id === input.picnic_id &&
          e.split_type !== 'custom' &&
          e.split_type !== 'selected'
      );
      const updatedIds = new Set(targetExpenses.map((e) => e.id));
      const newSplits: ExpenseSplit[] = [];
      const payloadItems: Array<{
        expense_id: string;
        picnic_id: string;
        title: string;
        splits: Array<{ user_id: string; share_amount: number }>;
      }> = [];
      targetExpenses.forEach((exp) => {
        const computed = computeSplits({
          totalAmount: Number(exp.total_amount || 0),
          splitType: exp.split_type,
          memberIds,
          rsvps: picnicRsvps,
          kidShareRatio: picnic?.kid_share_ratio ?? 0.5,
        });
        computed.forEach((s) => {
          newSplits.push({
            id: makeId('es'),
            expense_id: exp.id,
            picnic_id: input.picnic_id,
            user_id: s.user_id,
            share_amount: round2(s.share_amount),
          });
        });
        payloadItems.push({
          expense_id: exp.id,
          picnic_id: input.picnic_id,
          title: exp.title,
          splits: computed,
        });
      });

      await persistDb({
        ...db,
        RSVPs: nextRsvps,
        Expense_Splits:
          targetExpenses.length > 0
            ? [...db.Expense_Splits.filter((s) => !updatedIds.has(s.expense_id)), ...newSplits]
            : db.Expense_Splits,
      });
      if (isConnected) {
        void runSync(async () => {
          await postDriveAction(syncConfig, {
            action: 'upsert',
            table: 'RSVPs',
            row,
            matchKeys: ['picnic_id', 'user_id'],
            actorId: currentUser?.id || input.user_id,
          });
          if (payloadItems.length > 0) {
            await postDriveAction(syncConfig, {
              action: 'updateSplits',
              actorId: currentUser?.id || input.user_id,
              items: payloadItems,
            });
          }
        });
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const addExpense = useCallback(
    async (
      expenseInput: Omit<Expense, 'id' | 'created_at'>,
      payersInput: Array<{ user_id: string; amount_paid: number }>,
      splitsInput: Array<{ user_id: string; share_amount: number }>
    ) => {
      const expenseId = makeId('e');
      const expense: Expense = {
        ...expenseInput,
        id: expenseId,
        created_at: new Date().toISOString(),
      };
      const payers: ExpensePayer[] = payersInput.map((p) => ({
        id: makeId('ep'),
        expense_id: expenseId,
        picnic_id: expense.picnic_id,
        user_id: p.user_id,
        amount_paid: p.amount_paid,
      }));
      const splits: ExpenseSplit[] = splitsInput.map((s) => ({
        id: makeId('es'),
        expense_id: expenseId,
        picnic_id: expense.picnic_id,
        user_id: s.user_id,
        share_amount: s.share_amount,
      }));
      await persistDb({
        ...db,
        Expenses: [expense, ...db.Expenses],
        Expense_Payers: [...db.Expense_Payers, ...payers],
        Expense_Splits: [...db.Expense_Splits, ...splits],
      });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'addExpense',
            expense,
            payers,
            splits,
            actorId: currentUser?.id || expense.created_by || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const updateExpense = useCallback(
    async (
      expenseId: string,
      expenseInput: Omit<Expense, 'id' | 'created_at'>,
      payersInput: Array<{ user_id: string; amount_paid: number }>,
      splitsInput: Array<{ user_id: string; share_amount: number }>
    ) => {
      const existing = db.Expenses.find((e) => e.id === expenseId);
      const expense: Expense = {
        ...expenseInput,
        id: expenseId,
        created_at: existing?.created_at || new Date().toISOString(),
      };
      const payers: ExpensePayer[] = payersInput.map((p) => ({
        id: makeId('ep'),
        expense_id: expenseId,
        picnic_id: expense.picnic_id,
        user_id: p.user_id,
        amount_paid: p.amount_paid,
      }));
      const splits: ExpenseSplit[] = splitsInput.map((s) => ({
        id: makeId('es'),
        expense_id: expenseId,
        picnic_id: expense.picnic_id,
        user_id: s.user_id,
        share_amount: s.share_amount,
      }));
      await persistDb({
        ...db,
        Expenses: db.Expenses.map((e) => (e.id === expenseId ? expense : e)),
        Expense_Payers: [...db.Expense_Payers.filter((p) => p.expense_id !== expenseId), ...payers],
        Expense_Splits: [...db.Expense_Splits.filter((s) => s.expense_id !== expenseId), ...splits],
      });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'updateExpense',
            expense,
            payers,
            splits,
            actorId: currentUser?.id || expense.created_by || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const deleteExpense = useCallback(
    async (expenseId: string) => {
      await persistDb({
        ...db,
        Expenses: db.Expenses.filter((e) => e.id !== expenseId),
        Expense_Payers: db.Expense_Payers.filter((p) => p.expense_id !== expenseId),
        Expense_Splits: db.Expense_Splits.filter((s) => s.expense_id !== expenseId),
      });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'deleteExpense',
            expenseId,
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const recalculateExpenseSplits = useCallback(
    async (expenseId: string) => {
      const expense = db.Expenses.find((e) => e.id === expenseId);
      if (!expense || expense.split_type === 'custom' || expense.split_type === 'selected') return;
      const picnic = db.Picnics.find((p) => p.id === expense.picnic_id);
      const rsvps = db.RSVPs.filter((r) => r.picnic_id === expense.picnic_id);

      const newSplitsRaw = computeSplits({
        totalAmount: Number(expense.total_amount || 0),
        splitType: expense.split_type,
        memberIds: getSplitMemberIds(db.Users, rsvps),
        rsvps,
        kidShareRatio: picnic?.kid_share_ratio ?? 0.5,
      });

      const newSplits: ExpenseSplit[] = newSplitsRaw.map((s) => ({
        id: makeId('es'),
        expense_id: expenseId,
        picnic_id: expense.picnic_id,
        user_id: s.user_id,
        share_amount: round2(s.share_amount),
      }));

      await persistDb({
        ...db,
        Expense_Splits: [
          ...db.Expense_Splits.filter((s) => s.expense_id !== expenseId),
          ...newSplits,
        ],
      });

      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'updateSplits',
            actorId: currentUser?.id || '',
            items: [
              {
                expense_id: expense.id,
                picnic_id: expense.picnic_id,
                title: expense.title,
                splits: newSplitsRaw,
              },
            ],
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const recalculateAllPicnicSplits = useCallback(
    async (picnicId: string) => {
      const picnic = db.Picnics.find((p) => p.id === picnicId);
      const rsvps = db.RSVPs.filter((r) => r.picnic_id === picnicId);
      const activeMembers = getSplitMemberIds(db.Users, rsvps);
      const targetExpenses = db.Expenses.filter(
        (e) => e.picnic_id === picnicId && e.split_type !== 'custom' && e.split_type !== 'selected'
      );
      if (targetExpenses.length === 0) return;

      const updatedIds = new Set(targetExpenses.map((e) => e.id));
      const newSplits: ExpenseSplit[] = [];
      const payloadItems: Array<{
        expense_id: string;
        picnic_id: string;
        title: string;
        splits: Array<{ user_id: string; share_amount: number }>;
      }> = [];

      for (const expense of targetExpenses) {
        const computed = computeSplits({
          totalAmount: Number(expense.total_amount || 0),
          splitType: expense.split_type,
          memberIds: activeMembers,
          rsvps,
          kidShareRatio: picnic?.kid_share_ratio ?? 0.5,
        });
        computed.forEach((s) => {
          newSplits.push({
            id: makeId('es'),
            expense_id: expense.id,
            picnic_id: picnicId,
            user_id: s.user_id,
            share_amount: round2(s.share_amount),
          });
        });
        payloadItems.push({
          expense_id: expense.id,
          picnic_id: picnicId,
          title: expense.title,
          splits: computed,
        });
      }

      // Instant local update first
      await persistDb({
        ...db,
        Expense_Splits: [
          ...db.Expense_Splits.filter((s) => !updatedIds.has(s.expense_id)),
          ...newSplits,
        ],
      });

      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'updateSplits',
            actorId: currentUser?.id || '',
            items: payloadItems,
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const addSettlement = useCallback(
    async (input: Omit<Settlement, 'id' | 'paid_at' | 'confirmed_at'>) => {
      const row: Settlement = {
        ...input,
        id: makeId('st'),
        paid_at: new Date().toISOString(),
        confirmed_at: input.status === 'confirmed' ? new Date().toISOString() : '',
      };
      await persistDb({ ...db, Settlements: [row, ...db.Settlements] });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'insert',
            table: 'Settlements',
            row,
            actorId: currentUser?.id || input.from_user_id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const confirmSettlement = useCallback(
    async (settlementId: string) => {
      const patch = { status: 'confirmed' as const, confirmed_at: new Date().toISOString() };
      await persistDb({
        ...db,
        Settlements: db.Settlements.map((s) => (s.id === settlementId ? { ...s, ...patch } : s)),
      });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'update',
            table: 'Settlements',
            id: settlementId,
            patch,
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const deleteSettlement = useCallback(
    async (settlementId: string) => {
      updateDb((prev) => ({
        ...prev,
        Settlements: prev.Settlements.filter((s) => s.id !== settlementId),
      }));
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'delete',
            table: 'Settlements',
            id: settlementId,
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, isConnected, runSync, syncConfig, updateDb]
  );

  const uploadPhoto = useCallback(
    async (params: {
      picnic_id: string;
      type: 'cover' | 'spot' | 'gallery' | 'chat';
      base64: string;
      localUri: string;
      fileName: string;
      mimeType: string;
      caption?: string;
    }): Promise<Photo> => {
      if (isConnected) {
        const saved = await postDriveAction<Photo>(syncConfig, {
          action: 'uploadPhoto',
          picnic_id: params.picnic_id,
          type: params.type,
          fileName: params.fileName,
          mimeType: params.mimeType,
          base64: params.base64,
          caption: params.caption || '',
          uploaded_by: currentUser?.id || '',
        });
        const nextPicnics =
          params.type === 'cover'
            ? db.Picnics.map((p) =>
                p.id === params.picnic_id
                  ? { ...p, cover_file_id: saved.drive_file_id, cover_url: saved.thumb_url }
                  : p
              )
            : db.Picnics;
        await persistDb({ ...db, Picnics: nextPicnics, Photos: [saved, ...db.Photos] });
        return saved;
      }

      const localPhoto: Photo = {
        id: makeId('ph'),
        picnic_id: params.picnic_id,
        type: params.type,
        drive_file_id: '',
        url: params.localUri,
        thumb_url: params.localUri,
        caption: params.caption || '',
        uploaded_by: currentUser?.id || '',
        uploaded_at: new Date().toISOString(),
      };
      const nextPicnics =
        params.type === 'cover'
          ? db.Picnics.map((p) =>
              p.id === params.picnic_id ? { ...p, cover_url: params.localUri } : p
            )
          : db.Picnics;
      await persistDb({ ...db, Picnics: nextPicnics, Photos: [localPhoto, ...db.Photos] });
      return localPhoto;
    },
    [currentUser?.id, db, isConnected, persistDb, syncConfig]
  );

  const deletePhoto = useCallback(
    async (photoId: string) => {
      const target = db.Photos.find((p) => p.id === photoId);
      const nextPhotos = db.Photos.filter((p) => p.id !== photoId);
      const nextPicnics =
        target?.type === 'cover'
          ? db.Picnics.map((pc) =>
              pc.id === target.picnic_id && pc.cover_file_id === target.drive_file_id
                ? { ...pc, cover_file_id: '', cover_url: '' }
                : pc
            )
          : db.Picnics;
      await persistDb({ ...db, Photos: nextPhotos, Picnics: nextPicnics });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'delete',
            table: 'Photos',
            id: photoId,
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const sendMessage = useCallback(
    async (picnic_id: string, text: string, is_pinned = false, reply_to_id = '', image_url = '') => {
      const msg: Message = {
        id: makeId('m'),
        picnic_id,
        sender_id: currentUser?.id || 'u1',
        text: text.trim(),
        image_url,
        reply_to_id,
        is_pinned,
        created_at: new Date().toISOString(),
      };
      await persistDb({ ...db, Messages: [...db.Messages, msg] });
      if (isConnected) {
        setPendingMessageIds((prev) => [...prev, msg.id]);
        setFailedMessageIds((prev) => prev.filter((x) => x !== msg.id));
        void runSync(async () => {
          try {
            await postDriveAction(syncConfig, { action: 'insert', table: 'Messages', row: msg });
            setPendingMessageIds((prev) => prev.filter((x) => x !== msg.id));
          } catch (err) {
            setPendingMessageIds((prev) => prev.filter((x) => x !== msg.id));
            setFailedMessageIds((prev) => [...prev, msg.id]);
            throw err;
          }
        });
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const markChatRead = useCallback(
    async (scope: 'picnic' | 'group', scopeId: string, latestIso: string) => {
      if (!currentUser?.id || !scopeId || !latestIso) return;
      const latestMs = new Date(latestIso).getTime();
      if (Number.isNaN(latestMs)) return;

      const key = `${scope === 'picnic' ? 'read_p' : 'read_g'}_${scopeId}_${currentUser.id}`;
      const existing = db.Settings?.find((s) => String(s.key) === key);
      const prevMs = existing?.value ? new Date(String(existing.value)).getTime() : 0;
      if (Number.isFinite(prevMs) && prevMs >= latestMs) return;

      const now = new Date().toISOString();
      const nextSettings = [...(db.Settings || [])];
      const idx = nextSettings.findIndex((s) => String(s.key) === key);
      if (idx >= 0) {
        nextSettings[idx] = { key, value: latestIso, updated_at: now };
      } else {
        nextSettings.push({ key, value: latestIso, updated_at: now });
      }
      await persistDb({ ...db, Settings: nextSettings });
      if (isConnected) {
        postDriveAction(syncConfig, {
          action: 'saveSettings',
          settings: { [key]: latestIso },
        }).catch(() => {});
      }
    },
    [currentUser?.id, db, isConnected, persistDb, syncConfig]
  );

  const deleteMessage = useCallback(
    async (messageId: string) => {
      const targetMsg = db.Messages.find((m) => m.id === messageId);
      const matchingPhotos = targetMsg?.image_url
        ? db.Photos.filter(
            (p) =>
              p.picnic_id === targetMsg.picnic_id &&
              (p.url === targetMsg.image_url || p.thumb_url === targetMsg.image_url)
          )
        : [];
      const photoIds = new Set(matchingPhotos.map((p) => p.id));

      await persistDb({
        ...db,
        Messages: db.Messages.filter((m) => m.id !== messageId),
        Photos: photoIds.size > 0 ? db.Photos.filter((p) => !photoIds.has(p.id)) : db.Photos,
      });
      if (isConnected) {
        void runSync(async () => {
          await postDriveAction(syncConfig, {
            action: 'delete',
            table: 'Messages',
            id: messageId,
            actorId: currentUser?.id || '',
          });
          for (const p of matchingPhotos) {
            await postDriveAction(syncConfig, {
              action: 'delete',
              table: 'Photos',
              id: p.id,
              actorId: currentUser?.id || '',
            });
          }
        });
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const togglePinMessage = useCallback(
    async (messageId: string) => {
      const target = db.Messages.find((m) => m.id === messageId);
      if (!target) return;
      const is_pinned = !target.is_pinned;
      await persistDb({
        ...db,
        Messages: db.Messages.map((m) => (m.id === messageId ? { ...m, is_pinned } : m)),
      });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'update',
            table: 'Messages',
            id: messageId,
            patch: { is_pinned },
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const createPoll = useCallback(
    async (picnic_id: string, question: string, options: string[]) => {
      const poll: Poll = {
        id: makeId('pl'),
        picnic_id,
        question: question.trim(),
        options_json: JSON.stringify(options),
        votes_json: JSON.stringify({}),
        created_by: currentUser?.id || 'u1',
        is_closed: false,
        created_at: new Date().toISOString(),
      };
      await persistDb({ ...db, Polls: [poll, ...db.Polls] });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'insert',
            table: 'Polls',
            row: poll,
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const votePoll = useCallback(
    async (pollId: string, optionIndex: number) => {
      const uid = currentUser?.id || 'u1';
      const target = db.Polls.find((p) => p.id === pollId);
      if (!target) return;
      const votes = safeParseJson<Record<string, number>>(target.votes_json, {});
      votes[uid] = optionIndex;
      const votes_json = JSON.stringify(votes);
      await persistDb({
        ...db,
        Polls: db.Polls.map((p) => (p.id === pollId ? { ...p, votes_json } : p)),
      });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'update',
            table: 'Polls',
            id: pollId,
            patch: { votes_json },
            actorId: uid,
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const addActivity = useCallback(
    async (input: Omit<ActivityItem, 'id' | 'created_at'>) => {
      const row: ActivityItem = {
        ...input,
        id: makeId('act'),
        created_at: new Date().toISOString(),
      };
      await persistDb({ ...db, Activities: [...db.Activities, row] });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'insert',
            table: 'Activities',
            row,
            actorId: currentUser?.id || input.created_by || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const toggleActivityStatus = useCallback(
    async (activityId: string) => {
      const target = db.Activities.find((a) => a.id === activityId);
      if (!target) return;
      const status = target.status === 'done' ? 'planned' : 'done';
      await persistDb({
        ...db,
        Activities: db.Activities.map((a) => (a.id === activityId ? { ...a, status } : a)),
      });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'update',
            table: 'Activities',
            id: activityId,
            patch: { status },
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const deleteActivity = useCallback(
    async (activityId: string) => {
      await persistDb({
        ...db,
        Activities: db.Activities.filter((a) => a.id !== activityId),
      });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'delete',
            table: 'Activities',
            id: activityId,
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const addReminder = useCallback(
    async (input: Omit<ReminderItem, 'id' | 'created_at'>) => {
      const row: ReminderItem = {
        ...input,
        id: makeId('rm'),
        created_at: new Date().toISOString(),
      };
      await persistDb({ ...db, Reminders: [row, ...db.Reminders] });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'insert',
            table: 'Reminders',
            row,
            actorId: currentUser?.id || input.created_by || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const deleteReminder = useCallback(
    async (reminderId: string) => {
      await persistDb({
        ...db,
        Reminders: db.Reminders.filter((r) => r.id !== reminderId),
      });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'delete',
            table: 'Reminders',
            id: reminderId,
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const updateMyLocation = useCallback(
    async (params: {
      picnic_id?: string;
      group_id?: string;
      lat: number;
      lng: number;
      accuracy: number;
      status_note?: string;
    }) => {
      const uid = currentUser?.id || 'u1';
      const now = new Date().toISOString();
      const expires = new Date(Date.now() + 6 * 3600 * 1000).toISOString();
      const row: LiveLocation = {
        id: `loc_${uid}`,
        user_id: uid,
        picnic_id: params.picnic_id || '',
        group_id: params.group_id || '',
        lat: params.lat,
        lng: params.lng,
        accuracy: params.accuracy,
        status_note: params.status_note || '',
        is_sharing: true,
        expires_at: expires,
        updated_at: now,
      };
      updateDb((prev) => {
        const list = prev.Live_Locations || [];
        const exists = list.some((l) => l.user_id === uid);
        return {
          ...prev,
          Live_Locations: exists ? list.map((l) => (l.user_id === uid ? row : l)) : [row, ...list],
        };
      });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'upsert',
            table: 'Live_Locations',
            row,
            matchKeys: ['user_id'],
          })
        );
      }
    },
    [currentUser?.id, isConnected, runSync, syncConfig, updateDb]
  );

  const stopSharingLocation = useCallback(async () => {
    const uid = currentUser?.id || 'u1';
    const list = dbRef.current.Live_Locations || [];
    const target = list.find((l) => l.user_id === uid);
    if (!target) return;
    const updated: LiveLocation = { ...target, is_sharing: false, updated_at: new Date().toISOString() };
    updateDb((prev) => ({
      ...prev,
      Live_Locations: (prev.Live_Locations || []).map((l) => (l.user_id === uid ? updated : l)),
    }));
    if (isConnected) {
      void runSync(() =>
        postDriveAction(syncConfig, {
          action: 'update',
          table: 'Live_Locations',
          id: target.id,
          patch: { is_sharing: false, updated_at: updated.updated_at },
        })
      );
    }
  }, [currentUser?.id, isConnected, runSync, syncConfig, updateDb]);

  const createSubGroup = useCallback(
    async (params: {
      name: string;
      category: SubGroupCategory;
      emoji: string;
      description: string;
      memberIds: string[];
    }): Promise<SubGroup> => {
      const uid = currentUser?.id || 'u1';
      const uniqueMembers = Array.from(new Set([uid, ...params.memberIds]));
      const row: SubGroup = {
        id: makeId('sg'),
        name: params.name.trim(),
        category: params.category,
        emoji: params.emoji,
        description: params.description.trim(),
        member_ids_json: JSON.stringify(uniqueMembers),
        created_by: uid,
        created_at: new Date().toISOString(),
      };
      await persistDb({ ...db, Sub_Groups: [row, ...(db.Sub_Groups || [])] });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'insert',
            table: 'Sub_Groups',
            row,
            actorId: uid,
          })
        );
      }
      return row;
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const toggleGroupMember = useCallback(
    async (groupId: string, memberUserId: string) => {
      const target = (db.Sub_Groups || []).find((g) => g.id === groupId);
      if (!target) return;
      const currentIds = safeParseJson<string[]>(target.member_ids_json, []);
      const nextIds = currentIds.includes(memberUserId)
        ? currentIds.filter((x) => x !== memberUserId)
        : [...currentIds, memberUserId];
      const member_ids_json = JSON.stringify(nextIds);
      await persistDb({
        ...db,
        Sub_Groups: (db.Sub_Groups || []).map((g) =>
          g.id === groupId ? { ...g, member_ids_json } : g
        ),
      });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'update',
            table: 'Sub_Groups',
            id: groupId,
            patch: { member_ids_json },
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const sendGroupMessage = useCallback(
    async (groupId: string, text: string) => {
      const row: GroupMessage = {
        id: makeId('gm'),
        group_id: groupId,
        sender_id: currentUser?.id || 'u1',
        text: text.trim(),
        image_url: '',
        is_pinned: false,
        created_at: new Date().toISOString(),
      };
      await persistDb({ ...db, Group_Messages: [...(db.Group_Messages || []), row] });
      if (isConnected) {
        setPendingMessageIds((prev) => [...prev, row.id]);
        setFailedMessageIds((prev) => prev.filter((x) => x !== row.id));
        void runSync(async () => {
          try {
            await postDriveAction(syncConfig, { action: 'insert', table: 'Group_Messages', row });
            setPendingMessageIds((prev) => prev.filter((x) => x !== row.id));
          } catch (err) {
            setPendingMessageIds((prev) => prev.filter((x) => x !== row.id));
            setFailedMessageIds((prev) => [...prev, row.id]);
            throw err;
          }
        });
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const deleteGroupMessage = useCallback(
    async (messageId: string) => {
      await persistDb({
        ...db,
        Group_Messages: (db.Group_Messages || []).filter((m) => m.id !== messageId),
      });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'delete',
            table: 'Group_Messages',
            id: messageId,
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const pingUser = useCallback(
    async (targetUserId: string, message: string, picnicId = '', groupId = '') => {
      const target = db.Users.find((u) => u.id === targetUserId);
      const row: ReminderItem = {
        id: makeId('ping'),
        picnic_id: picnicId,
        group_id: groupId,
        type: 'direct_ping',
        target_user_id: targetUserId,
        title: `Ping to ${target?.name || 'Friend'}`,
        message: message.trim(),
        remind_at: new Date().toISOString(),
        location: '',
        map_url: '',
        created_by: currentUser?.id || 'u1',
        is_broadcast: false,
        created_at: new Date().toISOString(),
      };
      await persistDb({ ...db, Reminders: [row, ...(db.Reminders || [])] });
      if (isConnected) {
        void runSync(() =>
          postDriveAction(syncConfig, {
            action: 'insert',
            table: 'Reminders',
            row,
            actorId: currentUser?.id || '',
          })
        );
      }
    },
    [currentUser?.id, db, isConnected, persistDb, runSync, syncConfig]
  );

  const contextValue = useMemo<AppContextValue>(
    () => ({
      ready,
      syncing,
      syncStatus,
      syncPendingCount,
      lastError,
      db,
      currentUser,
      syncConfig,
      workspaces,
      activeWorkspace,
      isConnected,
      addWorkspace,
      switchWorkspace,
      removeWorkspace,
      clearDemoData,
      loginAs,
      logout,
      registerUser,
      updateUser,
      deleteUser,
      saveSyncConfig,
      saveDriveSettings,
      getSetting,
      refreshFromDrive,
      createPicnic,
      updatePicnic,
      deletePicnic,
      saveRsvp,
      addExpense,
      updateExpense,
      deleteExpense,
      recalculateExpenseSplits,
      recalculateAllPicnicSplits,
      addSettlement,
      confirmSettlement,
      deleteSettlement,
      uploadPhoto,
      deletePhoto,
      sendMessage,
      deleteMessage,
      togglePinMessage,
      pendingMessageIds,
      failedMessageIds,
      markChatRead,
      createPoll,
      votePoll,
      addActivity,
      toggleActivityStatus,
      deleteActivity,
      addReminder,
      deleteReminder,
      updateMyLocation,
      stopSharingLocation,
      createSubGroup,
      toggleGroupMember,
      sendGroupMessage,
      deleteGroupMessage,
      pingUser,
    }),
    [
      ready,
      syncing,
      syncStatus,
      syncPendingCount,
      lastError,
      db,
      currentUser,
      syncConfig,
      workspaces,
      activeWorkspace,
      isConnected,
      addWorkspace,
      switchWorkspace,
      removeWorkspace,
      clearDemoData,
      loginAs,
      logout,
      registerUser,
      updateUser,
      deleteUser,
      saveSyncConfig,
      saveDriveSettings,
      getSetting,
      refreshFromDrive,
      createPicnic,
      updatePicnic,
      deletePicnic,
      saveRsvp,
      addExpense,
      updateExpense,
      deleteExpense,
      recalculateExpenseSplits,
      recalculateAllPicnicSplits,
      addSettlement,
      confirmSettlement,
      deleteSettlement,
      uploadPhoto,
      deletePhoto,
      sendMessage,
      deleteMessage,
      togglePinMessage,
      pendingMessageIds,
      failedMessageIds,
      markChatRead,
      createPoll,
      votePoll,
      addActivity,
      toggleActivityStatus,
      deleteActivity,
      addReminder,
      deleteReminder,
      updateMyLocation,
      stopSharingLocation,
      createSubGroup,
      toggleGroupMember,
      sendGroupMessage,
      deleteGroupMessage,
      pingUser,
    ]
  );

  return <AppContext.Provider value={contextValue}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
