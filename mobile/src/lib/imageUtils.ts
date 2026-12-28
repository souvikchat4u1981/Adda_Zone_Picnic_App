import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export interface CompressedPhoto {
  uri: string;
  base64: string;
  fileName: string;
  mimeType: string;
}

export async function pickAndCompressImage(options?: {
  maxWidth?: number;
  quality?: number;
  prefix?: string;
}): Promise<CompressedPhoto | null> {
  const maxWidth = options?.maxWidth ?? 1280;
  const quality = options?.quality ?? 0.68;
  const prefix = options?.prefix ?? 'photo';

  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Gallery permission is needed to pick photos.');
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 1,
  });

  if (result.canceled || !result.assets?.[0]) {
    return null;
  }

  const asset = result.assets[0];
  const manipulated = await ImageManipulator.manipulateAsync(
    asset.uri,
    [{ resize: { width: maxWidth } }],
    {
      compress: quality,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    }
  );

  return {
    uri: manipulated.uri,
    base64: manipulated.base64 ?? '',
    fileName: `${prefix}_${Date.now()}.jpg`,
    mimeType: 'image/jpeg',
  };
}
