# Adda Zone Picnic — Easy Setup

## Friend-der Jonno (Zero Setup!)
1. APK install koro.
2. App khule nijer naam select koro ba **+ New Friend / Family** diye join koro.
3. Done! Konoi Google Script ba technical kaj korte hobe na.

---

## Sudhu Admin-er Jonno (Matro 1-bar, 3 minute)
*Tomar friend circle-e sudhu **1 jon (admin)** ei kaj ta ekbar korbe. Tarpor sobai direct app use korbe.*

1. [script.google.com](https://script.google.com) khulo → **New project**.
2. `backend/Code.gs` file-er puro code copy kore paste koro → Save.
3. **Run** → **`setup`** click kore permission dao.
   - Ete tomar Google Drive folder-e (`1fwDDKIrqBGVycWXkFR_dAaAutyiMERWT`) **auto** `Adda_Zone_DB` Sheet ar sob tab toiri hoye jabe.
4. **Deploy** → **New deployment** → Type: **Web app** → Execute as: **Me** → Access: **Anyone** → **Deploy**.
5. Je **Web App URL** (`.../exec`) ta pabe, seta `mobile/src/constants/config.ts` er `scriptUrl`-e bosiye APK build kore sobai ke share kore dao.

## Onno Keu Nijer Drive Folder Use Korte Chaile
- Admin-er Gmail ke nijer Google Drive folder-ta **Editor** access diye share korlei hobe.
- App-e **Drive & Profile → Saved Drive Workspaces → + Add New** e giye sudhu folder link ta paste korlei hobe (notun Script deploy lagbe na!).
