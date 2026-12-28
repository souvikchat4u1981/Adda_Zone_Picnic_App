# Adda Zone Picnic App — Finalized Plan (Expo Android + Google Drive Only)

## 1. Confirmed Choices & DB Comparison
- **Platform:** Android app built with **Expo (React Native + Expo Router + TypeScript)**
- **Database:** **Google Drive only** — Google Sheets (as structured DB) inside a shared Drive folder, accessed safely through a lightweight **Google Apps Script Web App** (uses `LockService` so 2 friends editing at the same time won't overwrite data)
- **Photos:** Compressed before upload, stored in **one Google Drive folder per event/picnic**
- **Kid share rule:** Configured **per event/picnic** (`0` free / `0.5` half / `1.0` full / custom ratio)

### Google Sheet vs Real DB (Supabase) — Quick Answer
| Criteria | Google Sheet + Apps Script | Real DB (Supabase Free) |
| :--- | :--- | :--- |
| **Setup speed** | Very fast (paste 1 `Code.gs` file) | Medium (create project + keys) |
| **App response speed** | Slow–Medium (~1–2s per request) | Very fast (<200ms) |
| **Chat & alerts** | Polling every 5–8s | Instant real-time + push |
| **Best for** | 10–30 friends, Drive-only backup | Instant chat, heavy use, future growth |

> Currently planned with **Google Sheet + Drive only** (easy setup & 100% in your shared Drive). Switching to Supabase later is easy because all API calls live in one service layer.

---

## 2. Google Drive Folder Structure
Ekta common shared root folder thakbe (e.g. `Adda_Zone_Picnic`):

```text
Adda_Zone_Picnic/
├── Adda_Zone_DB (Google Sheet)          <-- All tables as tabs
├── 2026_Taki_Picnic/                    <-- Auto-created per picnic
│   ├── cover.jpg                        <-- Picnic cover image
│   ├── spots/                           <-- Shortlisted spot photos
│   └── gallery/                         <-- Compressed picnic photos
└── 2027_Mandarmani_Picnic/
    ├── cover.jpg
    ├── spots/
    └── gallery/
```

- New picnic create korle app **auto** `YYYY_<Picnic_Name>` folder + `spots/` + `gallery/` subfolder create kore nebe.
- `expo-image-manipulator` diye upload-er age sob photo resize (`max 1280px` width) & compress (`JPEG ~0.7` quality) kora hobe — ~200–400 KB per photo, tai 15 GB free Google Drive-e bochor-er por bochor cholbe.

---

## 3. Google Sheets Database Schema (`Adda_Zone_DB`)
Prottek tab ekta table:

| Tab Name | Key Columns |
| :--- | :--- |
| `Users` | `id`, `name`, `family_name`, `email`, `phone`, `role` (`admin`/`member`), `default_adults`, `default_kids`, `pin`, `push_token`, `created_at` |
| `Picnics` | `id`, `year`, `event_type` (`picnic`/`trip`/`dinner`/`movie`/`sports`/`birthday`/`adda`/`other`), `title`, `event_date`, `meet_time`, `spot_name`, `map_url`, `status` (`planning`/`confirmed`/`completed`), `kid_share_ratio`, `drive_folder_id`, `cover_file_id`, `cover_url`, `notes`, `created_by` |
| `RSVPs` | `id`, `picnic_id`, `user_id`, `status` (`going`/`maybe`/`not_going`), `adults_count`, `kids_count`, `guests_count`, `updated_at` |
| `Expenses` | `id`, `picnic_id`, `title`, `category`, `total_amount`, `split_type` (`equal_family`/`per_head`/`adults_only`/`custom`/`selected`), `receipt_url`, `date`, `notes`, `created_by`, `created_at` |
| `Expense_Payers` | `id`, `expense_id`, `user_id`, `amount_paid` |
| `Expense_Splits` | `id`, `expense_id`, `user_id`, `share_amount` |
| `Settlements` | `id`, `picnic_id`, `from_user_id`, `to_user_id`, `amount`, `method` (`upi`/`cash`/`bank`), `status` (`pending`/`confirmed`), `paid_at`, `confirmed_at` |
| `Photos` | `id`, `picnic_id`, `type` (`cover`/`spot`/`gallery`), `drive_file_id`, `url`, `thumb_url`, `caption`, `uploaded_by`, `uploaded_at` |
| `Messages` | `id`, `picnic_id`, `sender_id`, `text`, `image_url`, `reply_to_id`, `is_pinned`, `created_at` |
| `Polls` | `id`, `picnic_id`, `question`, `options_json`, `votes_json`, `created_by`, `is_closed`, `created_at` |
| `Activities` | `id`, `picnic_id`, `title`, `time_slot`, `assigned_to`, `category` (`game`/`food`/`travel`/`task`/`other`), `status` (`planned`/`done`), `notes`, `created_by` |
| `Reminders` | `id`, `picnic_id`, `group_id`, `type` (`event`/`meetup`/`payment`/`rsvp`/`direct_ping`/`custom`), `target_user_id`, `title`, `message`, `remind_at`, `location`, `map_url`, `created_by`, `is_broadcast` |
| `Live_Locations` | `id`, `user_id`, `picnic_id`, `group_id`, `lat`, `lng`, `accuracy`, `status_note`, `is_sharing`, `expires_at`, `updated_at` |
| `Sub_Groups` | `id`, `name`, `category` (`badminton`/`cricket`/`trip`/`adda`/`other`), `emoji`, `description`, `member_ids_json`, `created_by`, `created_at` |
| `Group_Messages` | `id`, `group_id`, `sender_id`, `text`, `image_url`, `is_pinned`, `created_at` |

### Why Apps Script in between?
- **No overwrite bugs:** `LockService.getScriptLock()` queue kore dey concurrent writes (ek sathe 5 jon expense/chat save korleo safe).
- **Easy Android auth:** Friend circle-er prottek member-ke alada Drive API permission debugging korte hoy na — shared group token / email allowlist diye secure thake.
- **Zero cost:** Full free Google Apps Script + Google Sheets + Google Drive.
- **Offline-friendly:** App local cache (`AsyncStorage` / `expo-sqlite`) rakhe, internet thakle auto sync kore.

*(Chat polling: Chat screen khola thakle prottek 5–8 second-e auto refresh + pull-to-refresh + instant optimistic UI.)*

---

## 4. Expense & Settlement Engine Rules
1. **Per-picnic Kid Share Ratio:** `effective_heads = adults + (kids * kid_share_ratio) + guests`
2. **All Split Types:**
   - Equal per family
   - Equal per head (uses picnic's `kid_share_ratio`)
   - Adults only
   - Selected members only (e.g., drinks / extra cab)
   - Custom exact amount (e.g., paying for someone else's ticket)
3. **Multiple Payers:** Ekta bill 2–3 jon mile pay korte pare.
4. **Pay-on-behalf & Settlement:**
   - Net balance = `Total Paid - Total Share - Confirmed Sent + Confirmed Received`
   - Minimum-transfer algorithm shows shortest **"Ke Kake Koto Debe"** list.
   - Sender clicks `Mark Paid` (UPI/Cash) → Receiver clicks `Confirm` → Balance updates automatically.
5. **WhatsApp Share Summary:** One-click formatted text copy/share for the friend group.

---

## 5. Other Activities, Reminders & "Gather Everyone"
### A. Other Activity / Event Planning
- Sudhu yearly picnic na — jekono group plan create kora jabe: `Picnic`, `Day Trip`, `Dinner / Adda`, `Movie`, `Cricket / Sports`, `Birthday`, `Other`.
- **Event Schedule & Task Checklist:**
  - Time-wise plan (e.g., `7:00 AM — Meet at Sealdah`, `10:00 AM — Breakfast`, `12:00 PM — Cricket`, `2:00 PM — Lunch`).
  - Task assign (e.g., `Rahul — Drinking water`, `Suman — Sound box`).
  - Status toggle (`Planned` → `Done`).

### B. Reminders & Call Everyone Together ("Sobai Ke Ek Jaygay Daka")
- **Local Scheduled Reminders** (`expo-notifications`):
  - Auto event reminders (1 day before, 2 hours before).
  - RSVP deadline reminder (jara ekhono response dey ni).
  - Payment / Settle-up reminder (jar kache taka baki ache).
- **One-Tap "Call Everyone" / Meet-Up Ping:**
  - Preset messages (`"Cholo sobai spot-e chole esho!"`, `"Bus 15 mins-e charbe"`, `"Lunch ready!"`, custom message + Google Maps pin).
  - Shows a **highlighted banner + alert** inside the app/chat for everyone.
  - **One-tap WhatsApp / Share** button to instantly broadcast the same message + location link to the friend circle WhatsApp group.
  - *(Note: True background push notifications when the app is closed need Expo Push / FCM or Supabase later; with Drive-only, local scheduled alerts + in-app broadcast + WhatsApp share work immediately for free.)*

### C. Live Location Sharing (Participants)
- **Opt-in Sharing Toggle:** Only participants who tap **Share My Location** appear on the map (with optional auto-stop timer: `2h`, `6h`, `End of Day`).
- **Map & Distance View:** Shows each active participant's pin, `last updated` time, optional status note (e.g., `"Crossing Barasat"`), and distance from the picnic spot.
- **Open Directions:** Tap any person → open their pin directly in Google Maps for navigation.
- *Drive-only sync note:* To stay fast and within Google Apps Script limits, location updates run every **30–60 seconds** (or manual `"Update Now"` tap) using `upsert` on the `Live_Locations` tab. For smooth 1–2s Uber-style tracking later, switch to Supabase Realtime.

### D. Sub-Groups (Small Hobby / Activity Groups)
- Main friend circle-er baire je keu chhoto sub-group create korte parbe: e.g., **Badminton Group**, **Cricket Group**, **Morning Walk**, **Bike Ride**.
- Each sub-group gets:
  - Member list (join / invite / leave)
  - Dedicated mini **Group Chat** (`Group_Messages` tab)
  - Sub-group **Live Location** view (ke kothay ache dekhte parbe)
  - Quick meet-up call for just that sub-group

### E. Call / Ping an Individual Person
- From Event RSVP list, Circle members, Sub-groups, or Live Location pins:
  - **Direct Phone Call** (`tel:` dialer)
  - **WhatsApp Direct Message** (`wa.me` link)
  - **In-app Nudge / Ping** (`"Kothay achis?"`, `"Eshe gechi"`, `"5 mins wait kor"`, custom text) stored with `target_user_id` in `Reminders` tab.

### F. Remote Push Notifications (Future Phase — Expo Push + FCM V1, ₹0 Free)
- **Goal:** Phone lock ba app bondho thakleo `Ping` / `Call All` / Event Reminder-e **sound + lock-screen notification** bajbe.
- **Cost:** ₹0 (Firebase FCM free + Expo Push `exp.host` free + Apps Script `UrlFetchApp` free).
- **One-Time Setup:**
  1. Firebase project create kore Android app (`com.addazone.picnic`) add → `google-services.json` download → `mobile/google-services.json` e rakho.
  2. Firebase **Service accounts → Generate new private key** (JSON).
  3. Run `npx eas-cli credentials` → Android → **Push Notifications (FCM V1)** → JSON key upload.
  4. `app.json` e `"googleServicesFile": "./google-services.json"` add.
  5. `Users` tab-e `push_token` column add + app login-e Expo Push Token Sheet-e save.
  6. `Code.gs` e `Ping` / `Call All` save hole `UrlFetchApp.fetch('https://exp.host/--/api/v2/push/send', ...)` trigger.
  7. Standalone APK build kore test (remote Android push Expo Go-te chole na).

---

## 6. Expo App Screens & Structure
```text
app/
├── (auth)/
│   └── login.tsx               # Name/Family + email/PIN login (matched with Users tab)
├── (tabs)/
│   ├── index.tsx               # Home: Active picnic/event hero card + upcoming reminders + past archive
│   ├── groups.tsx              # Sub-groups (Badminton, Cricket, etc.) + Create Group
│   ├── members.tsx             # Global Friend Circle / Family list + Call/WA/Ping individual
│   └── settings.tsx            # Profile, Google Drive backend & path stored in Sheet
├── group/[id].tsx              # Sub-group detail: mini chat, members, live location & meet-up ping
├── picnic/
│   ├── new.tsx                 # Create picnic/activity + event type + cover + kid_share_ratio
│   └── [id]/
│       ├── index.tsx           # Overview (cover, date, spot, map, RSVP, heads, "Call Everyone" button)
│       ├── live-map.tsx        # Opt-in live location map + participant pins + individual call/ping
│       ├── activities.tsx      # Schedule, games, task checklist & assignments
│       ├── reminders.tsx       # Create reminders + broadcast meet-up ping + WhatsApp share
│       ├── expenses.tsx        # Expenses list, filters, Settle Up summary
│       ├── add-expense.tsx     # Multi-payer + all split modes + receipt photo
│       ├── gallery.tsx         # Spot photos + Picnic gallery + compressed upload
│       └── chat.tsx            # Community chat + pinned msg + quick polls
```

### Key Packages
- `expo-router` — file-based navigation
- `expo-notifications` — local scheduled event, RSVP & payment reminders
- `expo-image-picker` + `expo-image-manipulator` — pick & compress photos before Drive upload
- `expo-image` — fast cached rendering of Drive images
- `@react-native-async-storage/async-storage` — local cache & offline persistence
- `expo-haptics` — crisp touch feedback
- `react-native-safe-area-context` / native UI styling

---

## 7. Build Phases
1. **Phase 1 — Google Drive Backend Script:**
   - Ready-to-paste `Code.gs` file (auto creates `Adda_Zone_DB` tabs incl. `Activities` & `Reminders`, per-picnic Drive folders, compressed image upload, CRUD endpoints, `LockService`).
2. **Phase 2 — Expo Project Scaffold & Theme:**
   - Initialize Expo + TypeScript + Expo Router inside `e:\Projects\Adda_Zone_Picnic`, configure theme, login & API sync client.
3. **Phase 3 — Events, Cover Photo, RSVP & Activities:**
   - Year-wise picnic & activity cards, auto Drive folder creation, compressed cover upload, family headcount + per-event `kid_share_ratio`, schedule/task checklist.
4. **Phase 4 — Expense Splitting & Settle Up:**
   - Full split engine, multi-payer, pay-on-behalf, minimum-transfer calculator, double-confirm settlements, WhatsApp summary share.
5. **Phase 5 — Reminders, "Call Everyone", Gallery & Chat:**
   - Local reminders, one-tap meet-up broadcast + WhatsApp blast, compressed multi-photo upload (`spots/` & `gallery/`), polling group chat & polls.
6. **Phase 6 — Android Build (APK):**
   - EAS Build profile for direct shareable Android `.apk` (no Play Store needed for friend circle).
