# Beavia 美途 — 手機 App（iOS／Android 同一套程式）

React Native + Expo（SDK 58）＋ Expo Router。後端是 `../supabase`。

## 在自己的電腦上跑（Mac）

```bash
cd beauty-platform/app/mobile
npm install
npx expo start          # 用 iPhone 的 Expo Go 掃 QR code（Email 登入可用）
npx expo run:ios        # 用 Xcode 模擬器／接上的 iPhone 跑（Apple 登入要用這個）
```

## 測試

```bash
npm run typecheck                     # TypeScript 型別檢查
npm test                              # 邏輯單元測試
SUPABASE_SECRET=<伺服器金鑰> node test/cloud.e2e.mjs   # 雲端整合測試（會建立並刪除臨時帳號）
```

## 打包

- iOS 測試版（TestFlight）：`npx eas-cli build -p ios --profile production` 然後 `npx eas-cli submit -p ios`
- Android 安裝檔（APK）：`npx eas-cli build -p android --profile preview`

## 結構

| 路徑 | 內容 |
|---|---|
| `src/app/(auth)/` | 歡迎頁、Email 登入 |
| `src/app/(consumer)/` | 消費者：今天、探索、預約、收件匣、我的 |
| `src/app/provider/` | 業者：今日、行事曆、收件匣、作品、更多 |
| `src/app/become-provider.tsx` | 成為業者（選身分） |
| `src/lib/session.tsx` | 登入狀態、個人資料、業者身分、模式切換 |
| `src/theme.ts` | 色彩與字級（設計稿「暖陶」） |

App 內只放 Supabase 的公開金鑰（publishable key）；伺服器金鑰絕不放進 App 或程式庫。
