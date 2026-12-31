import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useApp } from '@/context/AppContext';
import { usePalette } from '@/hooks/usePalette';
import { pickAndCompressImage } from '@/lib/imageUtils';
import type { Photo, PhotoType } from '@/types/models';

type ViewMode = 'grid' | 'list' | 'details';

const VIEW_MODES: { key: ViewMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'grid', label: 'Grid', icon: 'grid-outline' },
  { key: 'list', label: 'List', icon: 'list-outline' },
  { key: 'details', label: 'Details', icon: 'albums-outline' },
];

function formatPhotoTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function GalleryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const { db, currentUser, uploadPhoto, deletePhoto, isConnected } = useApp();
  const isAdmin = currentUser?.role === 'admin';

  const [tab, setTab] = useState<PhotoType>('gallery');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [uploading, setUploading] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const viewerListRef = useRef<FlatList<Photo>>(null);

  const photos = useMemo(
    () => db.Photos.filter((p) => p.picnic_id === id && p.type === tab),
    [db.Photos, id, tab]
  );

  const userMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of db.Users) map.set(u.id, u.name);
    return map;
  }, [db.Users]);

  const getUploader = (userId?: string) => (userId ? userMap.get(userId) || 'Member' : 'Member');

  // Close or clamp viewer if photos change (e.g. after deleting)
  useEffect(() => {
    if (viewerIndex === null) return;
    if (photos.length === 0) {
      setViewerIndex(null);
    } else if (viewerIndex >= photos.length) {
      const next = photos.length - 1;
      setViewerIndex(next);
      viewerListRef.current?.scrollToIndex({ index: next, animated: false });
    }
  }, [photos.length, viewerIndex]);

  const activePhoto = viewerIndex !== null ? photos[viewerIndex] : undefined;

  const confirmDelete = (ph: Photo) => {
    Alert.alert('Delete photo?', 'Remove this photo from the event gallery?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deletePhoto(ph.id),
      },
    ]);
  };

  const scrollViewerTo = (index: number) => {
    if (index < 0 || index >= photos.length) return;
    setViewerIndex(index);
    viewerListRef.current?.scrollToIndex({ index, animated: true });
  };

  const handleViewerScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetX = e.nativeEvent.contentOffset.x;
    const nextIdx = Math.round(offsetX / screenWidth);
    if (nextIdx >= 0 && nextIdx < photos.length) {
      setViewerIndex(nextIdx);
    }
  };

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

  const canDeletePhoto = (ph: Photo) =>
    isAdmin || ph.uploaded_by === currentUser?.id || !ph.uploaded_by;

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
              onPress={() => {
                setTab(t);
                setViewerIndex(null);
              }}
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
          {uploading
            ? 'Compressing & Uploading...'
            : `Upload ${tab === 'spot' ? 'Spot' : tab === 'cover' ? 'Cover' : 'Picnic'} Photo`}
        </Text>
      </Pressable>

      <Text style={{ color: c.textMuted, fontSize: 12, textAlign: 'center' }}>
        Photos are auto-resized (max 1280px, JPEG compressed) before saving to this event’s Drive folder.
      </Text>

      {/* View Mode Switcher + Photo Count */}
      {photos.length > 0 ? (
        <View style={styles.toolbarRow}>
          <Text style={{ color: c.textSecondary, fontWeight: '700', fontSize: 13 }}>
            {photos.length} {photos.length === 1 ? 'photo' : 'photos'}
          </Text>
          <View style={[styles.modeToggle, { backgroundColor: c.card, borderColor: c.border }]}>
            {VIEW_MODES.map((m) => {
              const active = viewMode === m.key;
              return (
                <Pressable
                  key={m.key}
                  onPress={() => setViewMode(m.key)}
                  style={[
                    styles.modeBtn,
                    active ? { backgroundColor: c.primary } : null,
                  ]}
                >
                  <Ionicons
                    name={m.icon}
                    size={15}
                    color={active ? '#FFFFFF' : c.textSecondary}
                  />
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: active ? '#FFFFFF' : c.textSecondary,
                    }}
                  >
                    {m.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {photos.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={{ fontSize: 40 }}>📸</Text>
          <Text style={{ color: c.textSecondary, fontWeight: '600' }}>No photos here yet</Text>
        </View>
      ) : viewMode === 'grid' ? (
        <View style={styles.grid}>
          {photos.map((ph, idx) => {
            const canDelete = canDeletePhoto(ph);
            return (
              <Pressable
                key={ph.id}
                onPress={() => setViewerIndex(idx)}
                style={[styles.photoTile, { backgroundColor: c.card, borderColor: c.border }]}
              >
                <Image
                  source={{ uri: ph.thumb_url || ph.url }}
                  style={styles.img}
                  contentFit="cover"
                  transition={120}
                />
                {canDelete ? (
                  <Pressable
                    onPress={() => confirmDelete(ph)}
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
      ) : viewMode === 'list' ? (
        <View style={styles.listWrap}>
          {photos.map((ph, idx) => {
            const canDelete = canDeletePhoto(ph);
            return (
              <Pressable
                key={ph.id}
                onPress={() => setViewerIndex(idx)}
                style={[styles.listRow, { backgroundColor: c.card, borderColor: c.border }]}
              >
                <Image
                  source={{ uri: ph.thumb_url || ph.url }}
                  style={styles.listThumb}
                  contentFit="cover"
                  transition={120}
                />
                <View style={styles.listMeta}>
                  <Text style={[styles.listTitle, { color: c.text }]} numberOfLines={1}>
                    {ph.caption || `Photo ${idx + 1}`}
                  </Text>
                  <Text style={[styles.listSub, { color: c.textSecondary }]} numberOfLines={1}>
                    By {getUploader(ph.uploaded_by)}
                  </Text>
                  {ph.uploaded_at ? (
                    <Text style={[styles.listTime, { color: c.textMuted }]} numberOfLines={1}>
                      {formatPhotoTime(ph.uploaded_at)}
                    </Text>
                  ) : null}
                </View>
                {canDelete ? (
                  <Pressable
                    onPress={() => confirmDelete(ph)}
                    hitSlop={8}
                    style={styles.listDeleteBtn}
                  >
                    <Ionicons name="trash-outline" size={18} color="#DC2626" />
                  </Pressable>
                ) : (
                  <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
                )}
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={styles.detailsWrap}>
          {photos.map((ph, idx) => {
            const canDelete = canDeletePhoto(ph);
            return (
              <Pressable
                key={ph.id}
                onPress={() => setViewerIndex(idx)}
                style={[styles.detailCard, { backgroundColor: c.card, borderColor: c.border }]}
              >
                <View style={styles.detailImgWrap}>
                  <Image
                    source={{ uri: ph.thumb_url || ph.url }}
                    style={styles.detailImg}
                    contentFit="contain"
                    transition={120}
                  />
                </View>
                <View style={styles.detailFooter}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.listTitle, { color: c.text }]} numberOfLines={2}>
                      {ph.caption || `Photo ${idx + 1} · ${getUploader(ph.uploaded_by)}`}
                    </Text>
                    <Text style={[styles.listTime, { color: c.textSecondary }]}>
                      Uploaded by {getUploader(ph.uploaded_by)}
                      {ph.uploaded_at ? ` · ${formatPhotoTime(ph.uploaded_at)}` : ''}
                    </Text>
                  </View>
                  {canDelete ? (
                    <Pressable
                      onPress={() => confirmDelete(ph)}
                      hitSlop={8}
                      style={styles.listDeleteBtn}
                    >
                      <Ionicons name="trash-outline" size={18} color="#DC2626" />
                    </Pressable>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Swipeable Full-Screen Photo Viewer (WhatsApp / Gallery style) */}
      <Modal
        visible={viewerIndex !== null && photos.length > 0}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerIndex(null)}
      >
        <View style={styles.viewerBackdrop}>
          {/* Top Bar */}
          <View style={[styles.viewerTopBar, { paddingTop: Math.max(insets.top, 16) + 8 }]}>
            <Pressable
              onPress={() => setViewerIndex(null)}
              hitSlop={10}
              style={styles.viewerIconBtn}
            >
              <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
            </Pressable>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={styles.viewerCounter}>
                {viewerIndex !== null ? `${viewerIndex + 1} / ${photos.length}` : ''}
              </Text>
              {activePhoto ? (
                <Text style={styles.viewerMeta} numberOfLines={1}>
                  {getUploader(activePhoto.uploaded_by)}
                  {activePhoto.uploaded_at ? ` · ${formatPhotoTime(activePhoto.uploaded_at)}` : ''}
                </Text>
              ) : null}
            </View>
            {activePhoto && canDeletePhoto(activePhoto) ? (
              <Pressable
                onPress={() => confirmDelete(activePhoto)}
                hitSlop={10}
                style={styles.viewerIconBtn}
              >
                <Ionicons name="trash-outline" size={22} color="#FCA5A5" />
              </Pressable>
            ) : (
              <View style={styles.viewerIconBtn} />
            )}
          </View>

          {/* Horizontal Paged Gallery */}
          {viewerIndex !== null ? (
            <FlatList
              ref={viewerListRef}
              data={photos}
              keyExtractor={(item) => item.id}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              initialScrollIndex={Math.min(viewerIndex, Math.max(photos.length - 1, 0))}
              getItemLayout={(_, index) => ({
                length: screenWidth,
                offset: screenWidth * index,
                index,
              })}
              onMomentumScrollEnd={handleViewerScrollEnd}
              renderItem={({ item }) => (
                <View style={{ width: screenWidth, height: screenHeight - 160, justifyContent: 'center', alignItems: 'center' }}>
                  <Image
                    source={{ uri: item.url || item.thumb_url }}
                    style={{ width: screenWidth, height: '100%' }}
                    contentFit="contain"
                    transition={120}
                  />
                </View>
              )}
            />
          ) : null}

          {/* Prev / Next Arrows */}
          {viewerIndex !== null && viewerIndex > 0 ? (
            <Pressable
              onPress={() => scrollViewerTo(viewerIndex - 1)}
              style={[styles.navArrow, { left: 10 }]}
              hitSlop={10}
            >
              <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
            </Pressable>
          ) : null}
          {viewerIndex !== null && viewerIndex < photos.length - 1 ? (
            <Pressable
              onPress={() => scrollViewerTo(viewerIndex + 1)}
              style={[styles.navArrow, { right: 10 }]}
              hitSlop={10}
            >
              <Ionicons name="chevron-forward" size={26} color="#FFFFFF" />
            </Pressable>
          ) : null}

          {/* Caption Bottom Bar */}
          <View style={[styles.viewerBottomBar, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
            {activePhoto?.caption ? (
              <Text style={styles.viewerCaption}>{activePhoto.caption}</Text>
            ) : (
              <Text style={styles.viewerHint}>Swipe left or right to browse photos</Text>
            )}
          </View>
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
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  modeToggle: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 10,
    padding: 3,
    gap: 2,
  },
  modeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 7,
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
  listWrap: { gap: 8 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  listThumb: {
    width: 64,
    height: 64,
    borderRadius: 10,
  },
  listMeta: { flex: 1, gap: 2 },
  listTitle: { fontSize: 14, fontWeight: '700' },
  listSub: { fontSize: 12.5, fontWeight: '600' },
  listTime: { fontSize: 11.5 },
  listDeleteBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(220, 38, 38, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailsWrap: { gap: 12 },
  detailCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  detailImgWrap: {
    width: '100%',
    height: 260,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  detailImg: {
    width: '100%',
    height: '100%',
  },
  detailFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
  },
  viewerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.96)',
    justifyContent: 'space-between',
  },
  viewerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingBottom: 10,
    gap: 8,
    zIndex: 10,
  },
  viewerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerCounter: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  viewerMeta: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    marginTop: 1,
  },
  navArrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  viewerBottomBar: {
    paddingHorizontal: 18,
    paddingTop: 8,
    alignItems: 'center',
  },
  viewerCaption: {
    color: '#FFFFFF',
    fontSize: 14,
    textAlign: 'center',
  },
  viewerHint: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 12,
  },
});
