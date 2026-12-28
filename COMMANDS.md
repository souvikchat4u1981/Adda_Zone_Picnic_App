# Adda Zone Picnic — Build & Run Commands (PowerShell)

## 1. Start Dev Server (Expo Go)
```powershell
cd e:\Projects\Adda_Zone_Picnic\mobile
npx expo start -c
```

## 2. Local Android APK Build (No EAS / No Cloud)
```powershell
cd e:\Projects\Adda_Zone_Picnic\mobile
npx expo prebuild --platform android
cd android
.\gradlew.bat assembleRelease
```
**Output APK:**
`e:\Projects\Adda_Zone_Picnic\mobile\android\app\build\outputs\apk\release\app-release.apk`

## 3. Direct USB Install & Run (USB Debugging ON)
```powershell
cd e:\Projects\Adda_Zone_Picnic\mobile
npx expo run:android --variant release
```

## 4. Clean Rebuild (If Android Build Errors)
```powershell
cd e:\Projects\Adda_Zone_Picnic\mobile\android
.\gradlew.bat clean
.\gradlew.bat assembleRelease
```

## 5. TypeScript Check
```powershell
cd e:\Projects\Adda_Zone_Picnic\mobile
npx tsc --noEmit
```

## 6. Key Files & Live Backend
- **App Config (Default Drive Folder & Web App URL):** `mobile\src\constants\config.ts`
- **Google Apps Script Backend:** `backend\Code.gs`
- **Easy Setup Guide:** `backend\SETUP.md`
- **Project Plan:** `PLAN.md`
- **App Icon:** `mobile\assets\images\icon.png`
