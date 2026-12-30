import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { APP_VERSION } from '@/constants/config';
import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import { isNewerVersion, normalizeApkDownloadUrl } from '@/lib/appUpdate';
import { pingDrive } from '@/lib/driveApi';

export default function SettingsScreen() {
  const c = usePalette();
  const {
    currentUser,
    logout,
    syncConfig,
    saveSyncConfig,
    workspaces,
    activeWorkspace,
    addWorkspace,
    switchWorkspace,
    removeWorkspace,
    clearDemoData,
    getSetting,
    saveDriveSettings,
    refreshFromDrive,
    syncing,
    lastError,
    isConnected,
  } = useApp();

  const isAdmin = !currentUser || currentUser.role === 'admin';
  const [scriptUrl, setScriptUrl] = useState(syncConfig.scriptUrl);
  const [apiKey, setApiKey] = useState(syncConfig.apiKey);
  const [rootFolderName, setRootFolderName] = useState(getSetting('root_folder_name', 'Adda_Zone_Picnic'));
  const [rootFolderId, setRootFolderId] = useState(
    getSetting('root_folder_id', activeWorkspace.driveFolderId)
  );
  const [groupName, setGroupName] = useState(getSetting('group_name', activeWorkspace.name));
  const [defaultKidRatio, setDefaultKidRatio] = useState(getSetting('default_kid_share_ratio', '0.5'));

  // App Update (published via Sheet Settings tab)
  const [latestAppVersion, setLatestAppVersion] = useState(getSetting('latest_app_version', ''));
  const [apkDownloadUrl, setApkDownloadUrl] = useState(getSetting('apk_download_url', ''));
  const [updateNotes, setUpdateNotes] = useState(getSetting('update_notes', ''));
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      await refreshFromDrive();
      const latest = getSetting('latest_app_version', '').trim();
      const url = normalizeApkDownloadUrl(getSetting('apk_download_url', ''));
      if (latest && url && isNewerVersion(APP_VERSION, latest)) {
        Alert.alert(
          `Update Available (v${latest})`,
          getSetting('update_notes', 'Tap Download to install the latest version.'),
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Download APK', onPress: () => Linking.openURL(url) },
          ]
        );
      } else {
        Alert.alert('Up to date', `You are running the latest version (v${APP_VERSION}).`);
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handlePublishUpdate = async () => {
    if (!latestAppVersion.trim() || !apkDownloadUrl.trim()) {
      Alert.alert('Required', 'Enter both latest version (e.g. 2.2) and Google Drive APK link.');
      return;
    }
    await saveDriveSettings({
      latest_app_version: latestAppVersion.trim(),
      apk_download_url: apkDownloadUrl.trim(),
      update_notes: updateNotes.trim(),
    });
    Alert.alert('Published!', `Users below v${latestAppVersion.trim()} will see the update popup.`);
  };

  // New Workspace form
  const [addingWs, setAddingWs] = useState(false);
  const [wsName, setWsName] = useState('');
  const [wsFolderUrl, setWsFolderUrl] = useState('');
  const [wsScriptUrl, setWsScriptUrl] = useState('');
  const [wsApiKey, setWsApiKey] = useState('');

  useEffect(() => {
    setScriptUrl(syncConfig.scriptUrl);
    setApiKey(syncConfig.apiKey);
  }, [syncConfig.scriptUrl, syncConfig.apiKey]);

  useEffect(() => {
    setRootFolderName(getSetting('root_folder_name', 'Adda_Zone_Picnic'));
    setRootFolderId(getSetting('root_folder_id', activeWorkspace.driveFolderId));
    setGroupName(getSetting('group_name', activeWorkspace.name));
    setDefaultKidRatio(getSetting('default_kid_share_ratio', '0.5'));
  }, [getSetting, activeWorkspace.driveFolderId, activeWorkspace.name]);

  const handleAddWorkspace = async () => {
    if (!wsName.trim()) {
      Alert.alert('Name required', 'Give this Drive workspace a name (e.g. Personal).');
      return;
    }
    const idMatch = wsFolderUrl.match(/folders\/([a-zA-Z0-9_-]+)/);
    await addWorkspace({
      name: wsName.trim(),
      driveFolderId: idMatch ? idMatch[1] : wsFolderUrl.trim(),
      driveFolderUrl: wsFolderUrl.trim(),
      scriptUrl: wsScriptUrl.trim(),
      apiKey: wsApiKey.trim(),
    });
    setWsName('');
    setWsFolderUrl('');
    setWsScriptUrl('');
    setWsApiKey('');
    setAddingWs(false);
    Alert.alert('Workspace Switched', 'New Drive workspace created with its own history cache.');
  };

  const handleSaveConnection = async () => {
    const cleanUrl = scriptUrl.trim();
    if (!cleanUrl) {
      await saveSyncConfig({ scriptUrl: '', apiKey: '' });
      Alert.alert('Demo Mode', 'Cleared Drive URL. Running on local cache.');
      return;
    }
    try {
      const ok = await pingDrive({ scriptUrl: cleanUrl, apiKey: apiKey.trim() });
      if (!ok) {
        Alert.alert('Failed', 'Could not reach the Google Apps Script Web App.');
        return;
      }
      await saveSyncConfig({ scriptUrl: cleanUrl, apiKey: apiKey.trim() });
      Alert.alert('Connected!', 'Google Drive & Sheet synced successfully.');
    } catch (err) {
      Alert.alert('Connection Error', err instanceof Error ? err.message : 'Check URL and access.');
    }
  };

  const handleSaveDrivePath = async () => {
    try {
      await saveDriveSettings({
        group_name: groupName.trim() || 'Adda Zone',
        root_folder_name: rootFolderName.trim() || 'Adda_Zone_Picnic',
        root_folder_id: rootFolderId.trim(),
        default_kid_share_ratio: defaultKidRatio.trim() || '0.5',
      });
      Alert.alert('Saved to Sheet!', 'Google Drive folder path saved inside the Settings tab.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not save settings.');
    }
  };

  const sheetUrl = getSetting('sheet_url', '');
  const rootFolderUrl = getSetting('root_folder_url', '');

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      {/* Active User */}
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>Logged-in Profile</Text>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>
          {currentUser?.family_name || currentUser?.name || 'Guest'}
        </Text>
        <Text style={{ color: c.textMuted, fontSize: 12 }}>
          Role: {currentUser?.role ?? 'member'} · Default: {currentUser?.default_adults ?? 1}A /{' '}
          {currentUser?.default_kids ?? 0}K
        </Text>
        <Pressable
          onPress={() => router.push('/activity-log' as never)}
          style={[styles.outlineBtn, { borderColor: c.primary, backgroundColor: c.primarySoft }]}
        >
          <Text style={{ color: c.primary, fontWeight: '700' }}>
            📋 View Activity Log (Who Did What)
          </Text>
        </Pressable>
        <Pressable
          onPress={async () => {
            await logout();
            router.replace('/login');
          }}
          style={[styles.outlineBtn, { borderColor: c.border }]}
        >
          <Text style={{ color: c.text, fontWeight: '600' }}>Switch Profile</Text>
        </Pressable>
      </View>

      {/* Saved Workspaces (Group + Personal with separate history) */}
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[styles.sectionTitle, { color: c.text }]}>
            Saved Drive Workspaces
          </Text>
          <Pressable onPress={() => setAddingWs((v) => !v)}>
            <Text style={{ color: c.primary, fontWeight: '700', fontSize: 13 }}>
              {addingWs ? 'Close' : '+ Add New'}
            </Text>
          </Pressable>
        </View>
        <Text style={{ color: c.textMuted, fontSize: 12 }}>
          Switch between group & personal Drives — each keeps its own separate cached history.
        </Text>

        {workspaces.map((ws) => {
          const active = ws.id === activeWorkspace.id;
          return (
            <Pressable
              key={ws.id}
              onPress={() => switchWorkspace(ws.id)}
              style={[
                styles.outlineBtn,
                {
                  borderColor: active ? c.primary : c.border,
                  backgroundColor: active ? c.primarySoft : c.bg,
                  paddingHorizontal: 12,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: active ? c.primary : c.text, fontWeight: '700' }}>
                  {active ? '● ' : ''}{ws.name}
                </Text>
                <Text style={{ color: c.textMuted, fontSize: 11 }} numberOfLines={1}>
                  Folder: {ws.driveFolderId || 'Not set'} ·{' '}
                  {ws.scriptUrl ? 'API Connected' : 'Demo / Local'}
                </Text>
              </View>
              {ws.id !== 'adda_zone_default' && (
                <Pressable
                  onPress={() =>
                    Alert.alert('Remove Workspace?', ws.name, [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Remove', style: 'destructive', onPress: () => removeWorkspace(ws.id) },
                    ])
                  }
                >
                  <Text style={{ color: c.red, fontWeight: '700', fontSize: 12 }}>Remove</Text>
                </Pressable>
              )}
            </Pressable>
          );
        })}

        {addingWs && (
          <View style={{ gap: 8, paddingTop: 6 }}>
            <TextInput
              placeholder="Workspace Name (e.g. Personal Trips) *"
              placeholderTextColor={c.textMuted}
              value={wsName}
              onChangeText={setWsName}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <TextInput
              placeholder="Google Drive Folder URL or ID (optional)"
              placeholderTextColor={c.textMuted}
              autoCapitalize="none"
              value={wsFolderUrl}
              onChangeText={setWsFolderUrl}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <TextInput
              placeholder="Apps Script Web App URL (/exec, optional)"
              placeholderTextColor={c.textMuted}
              autoCapitalize="none"
              value={wsScriptUrl}
              onChangeText={setWsScriptUrl}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <TextInput
              placeholder="Optional API Key"
              placeholderTextColor={c.textMuted}
              autoCapitalize="none"
              value={wsApiKey}
              onChangeText={setWsApiKey}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <Pressable
              onPress={handleAddWorkspace}
              style={[styles.primaryBtn, { backgroundColor: c.primary }]}
            >
              <Text style={{ color: '#fff', fontWeight: '700' }}>Create & Switch Workspace</Text>
            </Pressable>
          </View>
        )}

        {isAdmin && (
          <Pressable
            onPress={() =>
              Alert.alert(
                'Clear Dummy / Local Data?',
                `This clears local demo rows for "${activeWorkspace.name}" so you can start empty.`,
                [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Clear', style: 'destructive', onPress: clearDemoData },
                ]
              )
            }
            style={[styles.outlineBtn, { borderColor: c.red }]}
          >
            <Text style={{ color: c.red, fontWeight: '700', fontSize: 13 }}>
              Clear Demo / Start Fresh
            </Text>
          </Pressable>
        )}
      </View>

      {/* Google Apps Script Connection (Admin only) */}
      {isAdmin && (
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>Google Drive Backend</Text>
        <Text style={{ color: c.textSecondary, fontSize: 12, lineHeight: 18 }}>
          Paste your deployed Google Apps Script Web App URL (from backend/SETUP.md).
        </Text>
        <TextInput
          placeholder="https://script.google.com/macros/s/.../exec"
          placeholderTextColor={c.textMuted}
          autoCapitalize="none"
          value={scriptUrl}
          onChangeText={setScriptUrl}
          style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
        />
        <TextInput
          placeholder="Optional Group API Key"
          placeholderTextColor={c.textMuted}
          autoCapitalize="none"
          value={apiKey}
          onChangeText={setApiKey}
          style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
        />
        {lastError ? <Text style={{ color: c.red, fontSize: 12 }}>Error: {lastError}</Text> : null}
        <View style={styles.row}>
          <Pressable
            onPress={handleSaveConnection}
            style={[styles.primaryBtn, { flex: 1, backgroundColor: c.primary }]}
          >
            <Text style={{ color: c.primaryText, fontWeight: '700' }}>
              {isConnected ? 'Reconnect' : 'Connect Drive'}
            </Text>
          </Pressable>
          {isConnected && (
            <Pressable
              onPress={refreshFromDrive}
              disabled={syncing}
              style={[styles.outlineBtn, { flex: 1, borderColor: c.primary }]}
            >
              <Text style={{ color: c.primary, fontWeight: '700' }}>
                {syncing ? 'Syncing...' : 'Sync Now'}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
      )}

      {/* Drive Path Stored INSIDE Google Sheet */}
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>
          Drive Path (Stored in Sheet)
        </Text>
        <Text style={{ color: c.textSecondary, fontSize: 12 }}>
          These values live in the `Settings` tab of `Adda_Zone_DB` so the Drive folder path is
          always backed by the DB.
        </Text>
        <Text style={[styles.label, { color: c.textSecondary }]}>Group Name</Text>
        <TextInput
          value={groupName}
          onChangeText={setGroupName}
          style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
        />
        <Text style={[styles.label, { color: c.textSecondary }]}>Root Drive Folder Name</Text>
        <TextInput
          value={rootFolderName}
          onChangeText={setRootFolderName}
          style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
        />
        <Text style={[styles.label, { color: c.textSecondary }]}>
          Root Folder ID (optional override)
        </Text>
        <TextInput
          placeholder="Auto-filled by setup()"
          placeholderTextColor={c.textMuted}
          value={rootFolderId}
          onChangeText={setRootFolderId}
          style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
        />
        <Text style={[styles.label, { color: c.textSecondary }]}>Default Kid Share Ratio</Text>
        <TextInput
          placeholder="0, 0.5, or 1"
          placeholderTextColor={c.textMuted}
          keyboardType="decimal-pad"
          value={defaultKidRatio}
          onChangeText={setDefaultKidRatio}
          style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
        />
        <Pressable
          onPress={handleSaveDrivePath}
          style={[styles.primaryBtn, { backgroundColor: c.green }]}
        >
          <Text style={{ color: '#fff', fontWeight: '700' }}>Save Path to Settings Tab</Text>
        </Pressable>

        {(rootFolderUrl || sheetUrl) ? (
          <View style={styles.row}>
            {rootFolderUrl ? (
              <Pressable
                onPress={() => Linking.openURL(rootFolderUrl)}
                style={[styles.outlineBtn, { flex: 1, borderColor: c.border }]}
              >
                <Text style={{ color: c.text, fontWeight: '600', fontSize: 12 }}>Open Drive Folder</Text>
              </Pressable>
            ) : null}
            {sheetUrl ? (
              <Pressable
                onPress={() => Linking.openURL(sheetUrl)}
                style={[styles.outlineBtn, { flex: 1, borderColor: c.border }]}
              >
                <Text style={{ color: c.text, fontWeight: '600', fontSize: 12 }}>Open Google Sheet</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* App Update */}
      <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[styles.sectionTitle, { color: c.text }]}>
          App Update (v{APP_VERSION})
        </Text>
        <Pressable
          disabled={checkingUpdate}
          onPress={handleCheckUpdate}
          style={[styles.outlineBtn, { borderColor: c.primary }]}
        >
          <Text style={{ color: c.primary, fontWeight: '700' }}>
            {checkingUpdate ? 'Checking…' : 'Check for Update'}
          </Text>
        </Pressable>

        {isAdmin && (
          <View style={{ gap: 8, marginTop: 6 }}>
            <Text style={[styles.label, { color: c.textSecondary }]}>
              Publish New APK (Admin)
            </Text>
            <TextInput
              placeholder="Latest Version (e.g. 2.2)"
              placeholderTextColor={c.textMuted}
              value={latestAppVersion}
              onChangeText={setLatestAppVersion}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <TextInput
              placeholder="Google Drive APK share link"
              placeholderTextColor={c.textMuted}
              autoCapitalize="none"
              value={apkDownloadUrl}
              onChangeText={setApkDownloadUrl}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <TextInput
              placeholder="What's new (optional)"
              placeholderTextColor={c.textMuted}
              value={updateNotes}
              onChangeText={setUpdateNotes}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
            />
            <Pressable
              onPress={handlePublishUpdate}
              style={[styles.primaryBtn, { backgroundColor: c.primary }]}
            >
              <Text style={{ color: c.primaryText, fontWeight: '700' }}>Publish Update</Text>
            </Pressable>
          </View>
        )}
      </View>

      <Text style={{ color: c.textMuted, fontSize: 12, textAlign: 'center', marginTop: 4 }}>
        Adda Zone Picnic · Version {APP_VERSION}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14, paddingBottom: 36 },
  card: { padding: 16, borderRadius: 16, borderWidth: 1, gap: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  label: { fontSize: 12, fontWeight: '600', marginBottom: -4 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  row: { flexDirection: 'row', gap: 10 },
  primaryBtn: { paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  outlineBtn: { paddingVertical: 11, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
});
