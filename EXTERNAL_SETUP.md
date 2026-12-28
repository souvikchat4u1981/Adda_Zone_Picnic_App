# Adda Zone Picnic — External Config & Setup Guide

> **Security Note:** Never commit `google-services.json`, `*-firebase-adminsdk-*.json`, or `.apk`/`.keystore` files to Git. They are already listed in `.gitignore`.

---

## 1. Google Drive Shared Folder
- **Purpose:** Stores the Google Sheet database (`Adda_Zone_DB`) and per-event compressed photo folders (`YYYY_<Event>/spots/`, `YYYY_<Event>/gallery/`).
- **Default Shared Folder ID:** `1fwDDKIrqBGVycWXkFR_dAaAutyiMERWT`
- **Configured in:**
  - `backend/Code.gs` → `CONFIG.ROOT_FOLDER_ID`
  - `mobile/src/constants/config.ts` → `DEFAULT_DRIVE_FOLDER_ID` / `DEFAULT_DRIVE_FOLDER_URL`
  - Google Sheet `Settings` tab → `root_folder_id`, `root_folder_url`, `root_folder_name`

---

## 2. Google Apps Script Web App (Backend API)
- **Purpose:** Free API layer using `LockService` (prevents overwrite bugs), creates per-event Drive folders, compresses/saves photos, and triggers Expo Push notifications.
- **Deployment Settings:**
  - URL: [script.google.com](https://script.google.com)
  - Source: paste `backend/Code.gs`
  - Run `setup` once (auto-creates/updates all tabs without deleting existing rows)
  - **Deploy → New deployment → Type: Web app**
  - **Execute as:** `Me`
  - **Who has access:** `Anyone`
- **Updating Later:** Paste latest `backend/Code.gs` → run `setup` (if new columns/tabs added) → **Deploy → Manage deployments → Edit → Version: New version → Deploy** *(keeps the same `/exec` URL).*
- **Live URL configured in:** `mobile/src/constants/config.ts` → `DEFAULT_WORKSPACE.scriptUrl`

---

## 3. Firebase Project (Push Notifications — FCM V1, Free)
- **Purpose:** Enables lock-screen sound notifications even when the app is closed or phone is locked (for `Ping`, `Call All`, Sub-Group `Call All`, Event Chat, and Sub-Group Chat).
- **Project ID:** `adda-zone-picnic`
- **Android Package Name:** `com.addazone.picnic`
- **Required Files (keep local only, ignored by Git):**
  1. `mobile/google-services.json`
     - Downloaded from Firebase Console → **Project Settings → General → Your apps (Android)**
     - Referenced in `mobile/app.json` under `expo.android.googleServicesFile`
  2. `adda-zone-picnic-firebase-adminsdk-*.json` (Service Account Private Key)
     - Downloaded from Firebase Console → **Project Settings → Service accounts → Generate new private key**
- **Note:** No manual `build.gradle.kts` edit is needed — Expo handles Firebase config automatically during `prebuild` / build.

---

## 4. Expo / EAS Project (Push Token & FCM V1 Key)
- **Expo Account:** `chimpoo` (Personal)
- **EAS Project Slug:** `@chimpoo/adda-zone-picnic`
- **EAS Project ID:** saved in `mobile/app.json` under `expo.extra.eas.projectId`
- **Credentials Setup (One-Time):**
  ```powershell
  cd E:\Projects\Adda_Zone_Picnic\mobile
  npx eas-cli credentials
  ```
  - Select **Android → Google Service Account → Set up a Google Service Account Key for Push Notifications (FCM V1)**
  - Upload your local `adda-zone-picnic-firebase-adminsdk-*.json` file.
- **How Push Works:**
  1. When a user logs into the standalone APK, the app registers an `ExponentPushToken[...]` and saves it to the `Users` tab (`push_token` column).
  2. When a `Reminder`, `Ping`, `Call All`, `Messages`, or `Group_Messages` row is inserted, `backend/Code.gs` calls `https://exp.host/--/api/v2/push/send` with `priority: 'high'`, `sound: 'default'`, and `channelId: 'alerts'`.

---

## 5. Local Android Build Notes (Windows)
- **Requirements:** OpenJDK 17 + Android SDK (`ANDROID_HOME`)
- **Build Command:**
  ```powershell
  cd E:\Projects\Adda_Zone_Picnic\mobile\android
  .\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a
  ```
- **Windows 260-char CMake Path Fix** (already applied in `mobile/android/app/build.gradle`):
  - Inside `android {`: `externalNativeBuild { cmake { buildStagingDirectory = file("E:/azp_cxx") } }`
  - Inside `defaultConfig {`: `externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=120" } }`
- **Output APK:** `mobile\android\app\build\outputs\apk\release\app-release.apk`
- **Important:** Remote Android push notifications do **not** work in Expo Go — always test on the standalone APK.

---

## 6. External Packages With No API Key Needed
- **Maps (`GroupLiveMap.tsx`):** Leaflet + OpenStreetMap via `react-native-webview` (free, zero API key).
- **Direct Call / WhatsApp:** Native `tel:` and `https://wa.me/` links (no third-party SDK/key).
