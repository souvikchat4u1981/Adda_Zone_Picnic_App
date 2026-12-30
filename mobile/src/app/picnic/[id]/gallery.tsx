import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import { pickAndCompressImage } from '@/lib/imageUtils';
import type { PhotoType } from '@/types/models';

export default function GalleryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { db, currentUser, uploadPhoto, deletePhoto, isConnected } = useApp();
  const isAdmin = currentUser?.role === 'admin';

  const [tab, setTab] = useState<PhotoType>('gallery');
  const [uploading, setUploading] = useState(false);
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);

  const photos = db.Photos.filter((p) => p.picnic_id === id && p.type === tab);

  const handleUpload = async () => {
    try {
      const img = await pickAndCompressImage({ maxWidth: 1280, quality: 0.68, prefix: tab });
      if (!img) return;
      setUploading(true);
      await uploadPhoto({
        picnic_id: id,
        type: tab,
        base64: img.base64,
        localUri: img.uri,
        fileName: img.fileName,
        mimeType: img.mimeType,
        caption: '',
      });
      Alert.alert(
        'Uploaded!',
        isConnected
          ? `Compressed photo saved inside this event's Google Drive ${tab === 'spot' ? 'spots/' : 'gallery/'} folder.`
          : 'Saved locally in Demo Mode (connect Google Drive in Settings to sync).'
      );
    } catch (err) {
      Alert.alert('Upload Failed', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[styles.container, { paddingBottom: Math.max(insets.bottom, 20) + 28 }]}
    >
      {/* Sub-tabs */}
      <View style={styles.row}>
        {(['gallery', 'spot', 'cover'] as PhotoType[]).map((t) => {
          const active = tab === t;
          return (
            <Pressable
              key={t}
              onPress={() => setTab(t)}
              style={[
                styles.tabBtn,
                {
                  backgroundColor: active ? c.primary : c.card,
                  borderColor: active ? c.primary : c.border,
                },
              ]}
            >
              <Text style={{ color: active ? '#fff' : c.text, fontWeight: '700', fontSize: 13 }}>
                {t === 'gallery' ? 'Gallery' : t === 'spot' ? 'Spot Photos' : 'Cover'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        onPress={handleUpload}
        disabled={uploading}
        style={[styles.uploadBtn, { backgroundColor: c.green }]}
      >
        {uploading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Ionicons name="cloud-upload-outline" size={20} color="#fff" />
        )}
        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>
          {uploading ? 'Compressing & Uploading...' : `Upload ${tab === 'spot' ? 'Spot' : tab === 'cover' ? 'Cover' : 'Picnic'} Photo`}
        </Text>
      </Pressable>

      <Text style={{ color: c.textMuted, fontSize: 12, textAlign: 'center' }}>
        Photos are auto-resized (max 1280px, JPEG compressed) before saving to this event’s Drive folder.
      </Text>

      {photos.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={{ fontSize: 40 }}>📸</Text>
          <Text style={{ color: c.textSecondary, fontWeight: '600' }}>No photos here yet</Text>
        </View>
      ) : (
        <View style={styles.grid}>
          {photos.map((ph) => {
            const canDelete = isAdmin || ph.uploaded_by === currentUser?.id || !ph.uploaded_by;
            return (
              <Pressable
                key={ph.id}
                onPress={() => setViewerUrl(ph.thumb_url || ph.url)}
                style={[styles.photoTile, { backgroundColor: c.card, borderColor: c.border }]}
              >
                <Image source={{ uri: ph.thumb_url || ph.url }} style={styles.img} contentFit="cover" />
                {canDelete ? (
                  <Pressable
                    onPress={() =>
                      Alert.alert('Delete photo?', 'Remove this photo from the event gallery?', [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: () => deletePhoto(ph.id),
                        },
                      ])
                    }
                    hitSlop={8}
                    style={styles.deleteBtn}
                  >
                    <Ionicons name="trash-outline" size={16} color="#fff" />
                  </Pressable>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      )}

      <Modal
        visible={Boolean(viewerUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerUrl(null)}
      >
        <View style={styles.viewerBackdrop}>
          <Pressable onPress={() => setViewerUrl(null)} style={styles.viewerClose}>
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </Pressable>
          {viewerUrl ? (
            <Image source={{ uri: viewerUrl }} style={styles.viewerImage} contentFit="contain" />
          ) : null}
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  row: { flexDirection: 'row', gap: 8 },
  tabBtn: { flex: 1, paddingVertical: 10, borderRadius: 999, borderWidth: 1, alignItems: 'center' },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 14,
  },
  emptyCard: {
    padding: 36,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  photoTile: {
    width: '48.6%',
    aspectRatio: 1,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
  },
  img: { width: '100%', height: '100%' },
  deleteBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(220, 38, 38, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  viewerClose: {
    position: 'absolute',
    top: 48,
    right: 18,
    zIndex: 10,
    padding: 8,
  },
  viewerImage: {
    width: '100%',
    height: '80%',
  },
});
