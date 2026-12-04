# 交接筆記（給接手的 Claude 工作階段）

> 新的工作階段請先讀這份，再讀 `FINAL-REPORT.md`、`03-product/feature-spec-v1.md`、`app/README.md`、`app/mobile/README.md`。

## 創辦人的工作規則（一定要遵守）
- 一律用**繁體中文**回覆，簡短、白話、不講技術術語。
- **每一段開工前先確認**，例如先給 UI 設計稿看；可以舉一反三提出建議，但要先問過。
- **寫完要驗證功能正常**（自動測試＋實際畫面截圖），驗證過才交付。
- 不得擅自購買服務、投放廣告、聯絡店家、開付費帳號；不得自行修改交易規則、價格、金流、安全政策，也不得對外發布。
- 不保管消費者的錢（金流走綠界平台商分帳）；不捏造資料；法律問題要找專業人士確認。
- 不刪除、不覆蓋 repo 裡原本的「輕食刻度」網站檔案（`index.html`、`CNAME`、`README.md`）。
- 開發分支：`claude/beauty-matching-phase-0-9sauxt`。除非創辦人要求，不要開 PR。

## 已決定的事
- 品牌：**Beavia 美途**。先在新竹市＋竹北上線，涵蓋所有美業品類。
- 同一個 App 有消費者／業者兩種模式，切換不用重新登入；業者的功能全部在手機上，網頁版只給內部管理用。
- 收費：平台帶來的新客收 **20%，每筆上限 NT$500**；熟客、店家專屬連結進來的客人、店家自己登記的客人都收 0%。上線後前 3 個月免收（`platform_settings.fee_free_until`，上線時再設定日期）。
- 已確認的 5 條規則：價格不能寫「面議」、有預約才能傳訊息、班表 7 天沒更新自動改成要設計師確認、有健康風險的服務要顯示注意事項、設計師離開店家時客人資料的歸屬規則。
- 之後的收入：進階訂閱（有 100 家以上活躍店家後）、付費曝光。
- 金流用綠界，Google Play 帳號（US$25）等創辦人同意再申請。

## 目前進度
| 項目 | 狀態 |
|---|---|
| 研究、設計稿（`08-design/hifi/`） | 完成，創辦人已核准「暖陶」風格 |
| 資料庫與預約核心（`app/supabase/`） | 完成，24 項測試通過，已套用到雲端 Supabase 專案 `beavia`（東京，ref `wouqsbamqcylvpcrzzpx`） |
| App 骨架（`app/mobile/`） | 完成：登入（Email 連結、Apple）、消費者 5 個分頁、業者 5 個分頁、模式切換、成為業者第 1 步；畫面見 `app/mobile/docs/screens-v0.1.png` |
| Expo 專案 | 已連結到 Expo 帳號 `beavia`（`app.json` → `extra.eas.projectId`） |

## 下一步
1. **把 App 裝到創辦人的 iPhone**：用 Mac 上已登入的 Xcode，`cd app/mobile && npm install && npx expo run:ios --device --configuration Release`；或在 Xcode 用 Archive 上傳到 TestFlight。
2. **業者開店流程**：基本資料、地址（私人工作室只公開到路名）、服務價目、每週班表，然後送審。開工前先畫設計稿給創辦人確認。
3. 再來是消費者預約流程（選時段 → 確認 → 綠界訂金），再接著做作品集、評價、通知。

## 送 App Store 審核前必須補上
- 刪除帳號功能（Apple 規定）。
- 換成自己的寄信服務（Supabase 內建的寄信每小時只能寄 2 封，信件內容是英文、不能改）＋網域。
- 業者看到的客人名字：目前看不到別人的姓名，要用安全的方式開放。
- 服務條款、隱私權政策（要找專業人士確認）。

## 金鑰與安全
- App 裡只放 Supabase 的公開金鑰（publishable key）。伺服器金鑰（secret）絕對不能進 repo 或 App。
- 雲端資料庫要改結構時：在 `app/supabase/migrations/` 新增檔案 → 本機跑 `npm test` 通過 → 再套用到雲端。
