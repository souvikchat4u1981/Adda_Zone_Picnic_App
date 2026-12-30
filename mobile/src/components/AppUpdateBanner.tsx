import React, { useState } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { APP_VERSION } from '@/constants/config';
import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import { isNewerVersion, normalizeApkDownloadUrl } from '@/lib/appUpdate';

export function AppUpdateBanner() {
  const { getSetting } = useApp();
  const c = usePalette();
  const [dismissedVersion, setDismissedVersion] = useState<string>('');

  const latestVersion = String(getSetting('latest_app_version', '') ?? '').trim();
  const rawApkUrl = String(getSetting('apk_download_url', '') ?? '').trim();
  const updateNotes = String(getSetting('update_notes', '') ?? '').trim();
  const downloadUrl = normalizeApkDownloadUrl(rawApkUrl);

  const hasUpdate =
    Boolean(latestVersion) &&
    Boolean(downloadUrl) &&
    isNewerVersion(APP_VERSION, latestVersion) &&
    dismissedVersion !== latestVersion;

  if (!hasUpdate) return null;

  return (
    <Modal
      visible={hasUpdate}
      transparent
      animationType="fade"
      onRequestClose={() => setDismissedVersion(latestVersion)}
    >
      <View style={styles.backdrop}>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={{ fontSize: 34, textAlign: 'center' }}>🚀</Text>
          <Text style={[styles.title, { color: c.text }]}>
            Update Available (v{latestVersion})
          </Text>
          <Text style={{ color: c.textSecondary, fontSize: 13, textAlign: 'center' }}>
            You are using v{APP_VERSION}. Download the latest APK to get new features.
          </Text>
          {updateNotes ? (
            <View style={[styles.notesBox, { backgroundColor: c.cardMuted, borderColor: c.border }]}>
              <Text style={{ color: c.text, fontSize: 12.5, lineHeight: 18 }}>
                {updateNotes}
              </Text>
            </View>
          ) : null}
          <View style={styles.row}>
            <Pressable
              onPress={() => setDismissedVersion(latestVersion)}
              style={[styles.btn, { flex: 1, backgroundColor: c.cardMuted, borderColor: c.border, borderWidth: 1 }]}
            >
              <Text style={{ color: c.text, fontWeight: '700' }}>Later</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setDismissedVersion(latestVersion);
                Linking.openURL(downloadUrl);
              }}
              style={[styles.btn, { flex: 1.5, backgroundColor: c.primary }]}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Download APK ↓</Text>
            </Pressable>
          </View>
          <Text style={{ color: c.textMuted, fontSize: 11, textAlign: 'center' }}>
            After download completes, tap the APK notification to install.
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  notesBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  btn: {
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
