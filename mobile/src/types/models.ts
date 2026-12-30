export type EventType =
  | 'picnic'
  | 'trip'
  | 'dinner'
  | 'movie'
  | 'sports'
  | 'birthday'
  | 'adda'
  | 'other';

export type EventStatus = 'planning' | 'confirmed' | 'completed';
export type RsvpStatus = 'going' | 'maybe' | 'not_going';
export type SplitType =
  | 'equal_family'
  | 'per_head'
  | 'adults_only'
  | 'selected'
  | 'custom';

export type ExpenseCategory =
  | 'Transport'
  | 'Food'
  | 'Spot Booking'
  | 'Drinks'
  | 'Snacks'
  | 'Other';

export type PhotoType = 'cover' | 'spot' | 'gallery' | 'chat';
export type ActivityCategory = 'game' | 'food' | 'travel' | 'task' | 'other';
export type ReminderType =
  | 'event'
  | 'meetup'
  | 'payment'
  | 'rsvp'
  | 'direct_ping'
  | 'custom';

export type SubGroupCategory = 'badminton' | 'cricket' | 'trip' | 'adda' | 'other';

export interface User {
  id: string;
  name: string;
  family_name: string;
  email: string;
  phone: string;
  role: 'admin' | 'member';
  default_adults: number;
  default_kids: number;
  pin?: string;
  push_token?: string;
  created_at: string;
}

export interface Picnic {
  id: string;
  year: number;
  event_type: EventType;
  title: string;
  event_date: string;
  meet_time: string;
  spot_name: string;
  map_url: string;
  status: EventStatus;
  kid_share_ratio: number;
  drive_folder_id: string;
  cover_file_id: string;
  cover_url: string;
  notes: string;
  created_by: string;
  created_at: string;
}

export interface RSVP {
  id: string;
  picnic_id: string;
  user_id: string;
  status: RsvpStatus;
  adults_count: number;
  kids_count: number;
  guests_count: number;
  updated_at: string;
}

export interface Expense {
  id: string;
  picnic_id: string;
  title: string;
  category: ExpenseCategory;
  total_amount: number;
  split_type: SplitType;
  receipt_url: string;
  date: string;
  notes: string;
  created_by: string;
  created_at: string;
}

export interface ExpensePayer {
  id: string;
  expense_id: string;
  picnic_id: string;
  user_id: string;
  amount_paid: number;
}

export interface ExpenseSplit {
  id: string;
  expense_id: string;
  picnic_id: string;
  user_id: string;
  share_amount: number;
}

export interface Settlement {
  id: string;
  picnic_id: string;
  from_user_id: string;
  to_user_id: string;
  amount: number;
  method: 'upi' | 'cash' | 'bank';
  status: 'pending' | 'confirmed';
  note: string;
  paid_at: string;
  confirmed_at: string;
}

export interface Photo {
  id: string;
  picnic_id: string;
  type: PhotoType;
  drive_file_id: string;
  url: string;
  thumb_url: string;
  caption: string;
  uploaded_by: string;
  uploaded_at: string;
}

export interface Message {
  id: string;
  picnic_id: string;
  sender_id: string;
  text: string;
  image_url: string;
  reply_to_id: string;
  is_pinned: boolean;
  created_at: string;
}

export interface Poll {
  id: string;
  picnic_id: string;
  question: string;
  options_json: string;
  votes_json: string;
  created_by: string;
  is_closed: boolean;
  created_at: string;
}

export interface ActivityItem {
  id: string;
  picnic_id: string;
  title: string;
  time_slot: string;
  assigned_to: string;
  category: ActivityCategory;
  status: 'planned' | 'done';
  notes: string;
  created_by: string;
  created_at: string;
}

export interface ReminderItem {
  id: string;
  picnic_id: string;
  group_id?: string;
  type: ReminderType;
  target_user_id?: string;
  title: string;
  message: string;
  remind_at: string;
  location: string;
  map_url: string;
  created_by: string;
  is_broadcast: boolean;
  created_at: string;
}

export interface LiveLocation {
  id: string;
  user_id: string;
  picnic_id: string;
  group_id: string;
  lat: number;
  lng: number;
  accuracy: number;
  status_note: string;
  is_sharing: boolean;
  expires_at: string;
  updated_at: string;
}

export interface SubGroup {
  id: string;
  name: string;
  category: SubGroupCategory;
  emoji: string;
  description: string;
  member_ids_json: string;
  created_by: string;
  created_at: string;
}

export interface GroupMessage {
  id: string;
  group_id: string;
  sender_id: string;
  text: string;
  image_url: string;
  is_pinned: boolean;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  picnic_id: string;
  actor_id: string;
  actor_name: string;
  action: string;
  details: string;
  created_at: string;
}

export interface SettingRow {
  key: string;
  value: string;
  updated_at: string;
}

export interface DatabaseSnapshot {
  Settings: SettingRow[];
  Users: User[];
  Picnics: Picnic[];
  RSVPs: RSVP[];
  Expenses: Expense[];
  Expense_Payers: ExpensePayer[];
  Expense_Splits: ExpenseSplit[];
  Settlements: Settlement[];
  Photos: Photo[];
  Messages: Message[];
  Polls: Poll[];
  Activities: ActivityItem[];
  Reminders: ReminderItem[];
  Live_Locations: LiveLocation[];
  Sub_Groups: SubGroup[];
  Group_Messages: GroupMessage[];
  Activity_Log?: ActivityLog[];
}

export interface SyncConfig {
  scriptUrl: string;
  apiKey: string;
}

export interface Workspace {
  id: string;
  name: string;
  scriptUrl: string;
  apiKey: string;
  driveFolderId: string;
  driveFolderUrl: string;
  lastSyncedAt: string;
}
