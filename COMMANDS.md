# Adda Zone Picnic — Build & Run Commands (PowerShell)

## 1. Start Dev Server (Expo Go)
```powershell
cd e:\Projects\Adda_Zone_Picnic\mobile
npx expo start -c
```

## 2. Local Android APK Build (No EAS / No Cloud)
```powershell
cd e:\Projects\Adda_Zone_Picnic\mobile
npx expo prebuild --platform android --clean
cd android
.\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a
```

**Output APK:**
`e:\Projects\Adda_Zone_Picnic\mobile\android\app\build\outputs\apk\release\app-release.apk`

> **Note:** If you ever run `expo prebuild --clean` again, re-add inside `mobile\android\app\build.gradle`:
> - Under `android {`: `externalNativeBuild { cmake { buildStagingDirectory = file("E:/azp_cxx") } }`
> - Under `defaultConfig {`: `externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=120" } }`
> This permanently prevents Windows Ninja's 260-char path limit error.

## 3. Direct USB Install & Run (USB Debugging ON)
```powershell
cd e:\Projects\Adda_Zone_Picnic\mobile
npx expo run:android --variant release
```

## 4. Clean Rebuild / Fix Locked Files (If Android Build Errors)
```powershell
cd e:\Projects\Adda_Zone_Picnic\mobile\android
.\gradlew.bat --stop
Remove-Item -Recurse -Force E:\Projects\Adda_Zone_Picnic\mobile\android\app\.cxx -ErrorAction SilentlyContinue
.\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a
```

## 5. Upload Firebase Push Key (One-Time, FCM V1)
```powershell
cd e:\Projects\Adda_Zone_Picnic\mobile
npx eas-cli credentials
```
*(Select: Android → Google Service Account → Push Notifications (FCM V1))*

## 6. TypeScript Check
```powershell
cd e:\Projects\Adda_Zone_Picnic\mobile
npx tsc --noEmit
```

## 7. Key Files & Live Backend
- **App Config (Default Drive Folder & Web App URL):** `mobile\src\constants\config.ts`
- **Google Apps Script Backend:** `backend\Code.gs`
- **Easy Setup Guide:** `backend\SETUP.md`
- **Project Plan:** `PLAN.md`
- **App Icon:** `mobile\assets\images\icon.png`
