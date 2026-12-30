# Adda Zone Picnic

Friend-circle picnic, outing & activity planner Android app built with **Expo (React Native)** and powered by **Google Drive + Google Sheets** as a zero-cost shared backend.

## Features
- **Events & Activities:** Plan annual picnics, day trips, dinners, movies, cricket/sports matches, birthdays & adda. Includes cover photo, native **Date & Time Picker**, venue + Google Maps link, status (`planning` / `confirmed` / `completed`), schedule & task checklist.
- **RSVP & Family Headcount:** Track `Going` / `Maybe` / `Skip`, adults & kids count, editable for every family by organizers. Per-event **kid share rule** (`0x`, `0.5x`, `1x`).
- **Smart Expense Split & Settle Up:** Single or multi-payer, `per_head` / `equal_family` / `adults_only` / `selected` / `custom` splits, auto re-split when RSVPs change, manual **`↻ Re-split All`**, expandable per-person **Balance Sheet** (where everyone spent & their share), Splitwise-style **Who Owes Whom**, `Mark Paid` → `Confirm`, and WhatsApp summary share.
- **Compressed Photos in Google Drive:** Auto-resizes (`max 1280px` JPEG) and stores cover, spot & gallery photos in **one Drive folder per event** (`YYYY_<Event>/spots/`, `gallery/`).
- **Community Chat, Polls & Reminders:** Pinned messages, voting polls, **"Call Everyone"** broadcast banner + WhatsApp share, and local notifications.
- **Sub-Groups:** Create small hobby/activity groups (`Badminton`, `Cricket`, `Ride`, `Tea / Adda`) with mini chat, member list, **`📢 Call All`**, and shared live map.
- **Shared Live Location Map:** Opt-in live GPS sharing (`expo-location`) displayed together on one interactive **Leaflet + OpenStreetMap** map (zero API key required), with filter chips for **All Members** or any sub-group, plus direct **Call**, **WhatsApp**, and **Ping** buttons.
- **Multi-Workspace Drive Sync:** Default group workspace pre-configured in `mobile/src/constants/config.ts`. Switch between group & personal Google Drive folders while keeping separate cached history per workspace.
- **First-Time PIN & Admin Controls:** Profiles prompt users to set a **4-digit PIN** on first login; Admin-only controls for promoting/demoting admins, deleting members/events, and editing Drive backend settings.

## Tech Stack
- **Mobile:** Expo SDK 58, React Native, Expo Router, TypeScript
- **Backend / Storage:** Google Apps Script Web App (`LockService`) + Google Sheets (`Adda_Zone_DB`) + Google Drive
- **Maps:** Leaflet + OpenStreetMap via `react-native-webview`
- **Media & Device:** `expo-image-picker`, `expo-image-manipulator`, `expo-location`, `expo-notifications`, `@react-native-community/datetimepicker`, `@react-native-async-storage/async-storage`

## Project Structure
```text
Adda_Zone_Picnic/
├── backend/
│   ├── Code.gs         # Google Apps Script API + Drive/Sheet setup
│   └── SETUP.md        # One-time admin deploy guide (zero setup for friends)
├── mobile/             # Expo Router Android app
│   ├── assets/images/  # App icon & splash assets
│   └── src/
│       ├── app/        # Screens (login, tabs, picnic/*, group/*)
│       ├── components/ # Shared GroupLiveMap component
│       ├── constants/  # Palette & config.ts (default Drive folder & Web App URL)
│       ├── context/    # AppContext (multi-workspace cache & sync)
│       ├── lib/        # Expense engine, Drive API, date format, location, image utils
│       └── types/      # TypeScript models
├── COMMANDS.md         # Dev server, local APK build & USB run commands
└── PLAN.md             # Full architecture & feature plan
```

## Quick Start
See [COMMANDS.md](COMMANDS.md) for all PowerShell commands:
```powershell
cd mobile
npx expo start -c
```

For local Android APK build (no EAS required):
```powershell
cd mobile
npx expo prebuild --platform android
cd android
.\gradlew.bat assembleRelease
```

## How to Release a New Version (APK Update)
1. **Bump version in 3 files:**
   - `mobile/src/constants/config.ts` → `APP_VERSION = '2.3'`
   - `mobile/app.json` → `"version": "2.3.0"`
   - `mobile/android/app/build.gradle` → increment `versionCode` by `1` (e.g. `2` → `3`) and set `versionName "2.3.0"`
2. **Build the release APK locally (PowerShell):**
   ```powershell
   cd E:\Projects\Adda_Zone_Picnic\mobile\android
   .\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a
   ```
   Output: `mobile\android\app\build\outputs\apk\release\app-release.apk`
3. **Upload to Google Drive:**
   - Upload the APK into the `App_Releases` subfolder inside the shared Drive folder (e.g. `AddaZonePicnic-v2.3.apk`).
   - Right-click → **Share** → **Anyone with the link** (Viewer) → **Copy link**.
4. **Publish inside the app (Admin only):**
   - Open **Drive & Profile → App Update → Publish New APK**.
   - Enter the new **Latest Version**, paste the Google Drive share link, add a short **What's new** note, and save.
   - Everyone on an older version will automatically see the update popup.

## Backend Setup
See [backend/SETUP.md](backend/SETUP.md). Friends need **zero setup** — install the APK, pick/join their profile, set a 4-digit PIN on first login, and start planning.
