import { DEFAULT_DRIVE_FOLDER_ID, DEFAULT_DRIVE_FOLDER_URL } from '@/constants/config';
import type { DatabaseSnapshot } from '@/types/models';

export function createEmptyDb(groupName = 'Adda Zone'): DatabaseSnapshot {
  const now = new Date().toISOString();
  return {
    Settings: [
      { key: 'group_name', value: groupName, updated_at: now },
      { key: 'root_folder_name', value: 'Adda_Zone_Picnic', updated_at: now },
      { key: 'root_folder_id', value: DEFAULT_DRIVE_FOLDER_ID, updated_at: now },
      { key: 'root_folder_url', value: DEFAULT_DRIVE_FOLDER_URL, updated_at: now },
      { key: 'sheet_id', value: '', updated_at: now },
      { key: 'sheet_url', value: '', updated_at: now },
      { key: 'default_kid_share_ratio', value: '0.5', updated_at: now },
    ],
    Users: [],
    Picnics: [],
    RSVPs: [],
    Expenses: [],
    Expense_Payers: [],
    Expense_Splits: [],
    Settlements: [],
    Photos: [],
    Messages: [],
    Polls: [],
    Activities: [],
    Reminders: [],
    Live_Locations: [],
    Sub_Groups: [],
    Group_Messages: [],
    Activity_Log: [],
  };
}

export const DEMO_DB: DatabaseSnapshot = createEmptyDb('Adda Zone');
