import type { Workspace } from '@/types/models';

export const APP_VERSION = '2.2';
export const DEFAULT_DRIVE_FOLDER_ID = '1fwDDKIrqBGVycWXkFR_dAaAutyiMERWT';
export const DEFAULT_DRIVE_FOLDER_URL =
  'https://drive.google.com/drive/folders/1fwDDKIrqBGVycWXkFR_dAaAutyiMERWT?usp=sharing';

/**
 * Default group workspace shipped inside the APK.
 * After deploying backend/Code.gs as a Web App, paste its /exec URL below
 * before building the final APK for your friend circle.
 */
export const DEFAULT_WORKSPACE: Workspace = {
  id: 'adda_zone_default',
  name: 'Adda Zone',
  scriptUrl:
    'https://script.google.com/macros/s/AKfycbziy_JlWrfbgBj0kzPdRbeY8BS5x928Nhz46mnaQ3eIh2n-aic8tYh_grPuwk8eNKZ7/exec',
  apiKey: '',
  driveFolderId: DEFAULT_DRIVE_FOLDER_ID,
  driveFolderUrl: DEFAULT_DRIVE_FOLDER_URL,
  lastSyncedAt: '',
};
