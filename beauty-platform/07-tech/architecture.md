# 技術架構選型（Phase 0）

> 版本：v0.1｜日期：2026-12-04｜作者：技術架構代理｜狀態：草案，待創辦人核准
> 範圍：只做選型與架構，不寫產品程式碼、不開付費帳號（專案總指令 §19、§29）。
> 相關文件：[`data-model.md`](./data-model.md)、[`booking-engine.md`](./booking-engine.md)

## 證據標記說明

| 標記 | 意義 |
|---|---|
| 【已驗證】 | 2026-12-04 以網路搜尋取得官方頁面內容（附 URL）。注意：本次執行環境無法直接開啟官方網頁（網路白名單限制），數字取自搜尋引擎對官方頁面的摘要，**正式付費前需人工再開官方頁面確認一次**。 |
| 【第三方】 | 來自非官方文章，可信度中。 |
| 【推論】 | 依來源推算。 |
| 【假設】 | 未驗證假設，需 PoC 或實際使用量校正。 |

匯率假設：1 USD ≈ 32 TWD【假設】。

---

## 0. 結論先講（推薦方案）

| 層 | 推薦 | 一句話理由 |
|---|---|---|
| App | **React Native + Expo（TypeScript）**，單一 App、雙模式 | AI 寫碼最熟、單語言前後端共用型別、EAS 一條龍建置上架與 OTA 更新 |
| 後端 | **Supabase（Postgres + PostGIS + RLS + Auth + Storage + Realtime + Edge Functions）**，區域選 **東京 ap-northeast-1** | 預約一致性需要真正的關聯式資料庫交易與 exclusion constraint；Supabase 把 Auth/Storage/Realtime 一起給，單人可維護；底層是標準 Postgres，可搬家 |
| 業務邏輯 | Postgres 函式（RPC）處理預約/保留/狀態轉移；Edge Functions（Deno/TS）處理金流 webhook、LINE、第三方 API | 一致性規則放在資料庫最靠近資料的地方，AI 寫錯也會被約束擋下 |
| 內部 Web Admin | React（Vite）SPA + Supabase，部署 Cloudflare Pages，前面掛 Cloudflare Access | 只有內部人員使用，便宜、安全 |
| 圖片 | MVP：Supabase Storage（上傳前在手機端壓縮成多尺寸）；成長期：Cloudflare R2（零出站流量費）+ CDN | 作品集是流量大戶，出站費用是主要成本風險 |
| 地圖 | Google Maps SDK（行動原生地圖免費）+ Places Autocomplete 嚴格控量；地理搜尋走自家 PostGIS | 地圖顯示免費，貴的是 Places；自己做「附近可預約」搜尋 |
| 推播 | Expo Push Service（底層 FCM/APNs）| 免費、跨平台一個 API |
| LINE | LINE Login + Messaging API（只發關鍵通知）| 台灣用戶習慣；推播訊息要錢，要控量 |
| 分析/旗標 | PostHog（產品分析 + Feature Flags）| 免費額度大、一個工具兩用 |
| 當機回報 | Sentry（@sentry/react-native）| 業界標準、免費方案夠 MVP |
| CI/CD | EAS Build / Submit / Update + GitHub Actions（DB migration、測試）| 不需要 Fastlane/Codemagic |

**為什麼不是其他方案：**Firebase 的 NoSQL 模型做「同一設計師同一時段不可重複預約」與多分店權限、對帳報表都很吃力；自建 NestJS/Go + Cloud Run 要自己做 Auth、檔案、即時、權限，對單人＋AI 是多餘的維運負擔。Flutter UI 上限很高，但 AI 程式碼產出與生態（Supabase、Sentry、PostHog、LINE SDK 社群範例）以 TS/React 為多，且 Web Admin 可共用 TS 型別與商業邏輯。原生雙平台對單人不可行。

**月成本概估（USD，基礎設施＋第三方服務，不含金流手續費）**：0 MAU ≈ **$10**｜1k ≈ **$100**｜10k ≈ **$500**｜100k ≈ **$2,500–3,500**（細節見 §4）。

---

## 1. App 框架比較：Flutter vs React Native (Expo) vs 原生

評分 1–5（5 最好），針對「單人創辦人 + AI coding agent、雙平台、雙模式、商業級質感」。

| 面向 | Flutter | React Native + Expo | 原生（Swift + Kotlin）|
|---|---|---|---|
| AI 寫碼友善度 | 4：Dart 語法簡單，AI 產出品質不錯，但訓練語料遠少於 JS/TS | **5**：TS/React 為 AI 最熟語料；同語言寫 App、Edge Functions、Web Admin，型別共用 | 3：兩套程式碼，AI 要同時維護兩份、行為易不同步 |
| UI 質感上限 | **5**：自繪引擎，像素級一致、動效強；但要刻意做才「像 iOS」，預設 Material 感易被看出 | 4：使用原生元件（真實 iOS/Android 控制項），配 Reanimated / Gesture Handler / expo-image 可達商業級；跨平台像素一致性略低 | **5**：最原生、最貼 HIG / Material 3 |
| 效能 | 5：AOT 編譯、繪製穩定 | 4：New Architecture（Fabric/JSI）已是預設【第三方：[tech-insider](https://tech-insider.org/react-native-vs-flutter-2026/)】，預約類 App 完全足夠；長列表需用 FlashList | 5 |
| 招募（台灣/全球）| 3：Dart 開發者占比約 5.9%【第三方：[quashbugs 彙整 SO 2025 調查](https://quashbugs.com/blog/flutter-vs-react-native-statistics)】 | **5**：JS 約 66%、React 約 44.7% 開發者使用（同上來源）| 2：需兩種人 |
| 維護成本（單人）| 4：單一程式碼；升級偶有 breaking | **4**：Expo SDK 每年約 3 次升級，有升級工具；OTA 更新（EAS Update）可熱修 JS 層錯誤 | 1：兩套程式碼兩倍工作 |
| 生態整合（Supabase/LINE/地圖/金流）| 4：supabase_flutter 官方；台灣金流 SDK 多為原生或 RN/JS 範例 | 5：supabase-js 一等公民；LINE SDK 有 RN 套件；TapPay 等台灣金流有 Web/JS SDK | 5 |
| 內部 Web Admin 共用 | 2：Flutter Web 不適合後台 | **5**：同 TS，可共用 zod schema、型別、權限常數 | 1 |
| **總結** | 備選第一名 | **推薦** | 不建議 |

**推薦 Expo 的關鍵理由**
1. **一致性規則與型別共用**：資料庫 → `supabase gen types` → App/Admin/Edge Functions 全部同一份型別，AI 改 schema 後編譯器會把漏改的地方找出來。
2. **EAS Update（OTA）**：預約/金流畫面發現 bug 可在數小時內熱修，不用等商店審核（僅 JS 層；原生層變更仍需送審）。
3. **質感風險的對策**：UI 質感靠 Design System（08-design）與元件庫紀律，而非框架本身。具體：不用現成 UI Kit 的預設樣式；自建 tokens；使用 iOS 原生 sheet / context menu / haptics（expo-router 的 native stack、`expo-haptics`）。

**代價與替代**：若 08-design 的視覺方向要求大量自訂動畫/繪圖（例如作品牆的複雜轉場），Flutter 上限更高。替代方案＝Flutter + Supabase（後端選型不變），代價是 Web Admin 需另用 TS 寫、AI 產出品質略低。

---

## 2. 後端選項比較

| 面向 | **Supabase** | Firebase | 自建（NestJS/Go on Cloud Run + Cloud SQL Postgres）|
|---|---|---|---|
| 資料模型 | 關聯式 Postgres，支援交易、外鍵、CHECK、exclusion constraint | 文件型 NoSQL（Firestore）；跨文件一致性靠 transaction，無 range overlap 約束 | Postgres，全自由 |
| 防重複預約 | **資料庫層保證**：`tstzrange` + `btree_gist` exclusion constraint | 需自行用「時段格子文件」鎖定模擬，粒度固定、易出錯 | 同 Supabase，但自己維運 |
| 地理搜尋 | PostGIS（距離、多邊形、排序）| 需 geohash 套件，查詢受限 | PostGIS |
| 權限 | RLS（列級安全）+ JWT claims；多分店/多角色可在 SQL 表達 | Security Rules，複雜角色矩陣難維護 | 自寫中介層 |
| Auth | 內建：Email、Phone OTP、Apple、Google、匿名、MFA；SMS 可用 Send SMS Hook 接台灣簡訊商【假設：需 PoC】；LINE 需自訂整合（見 booking-engine §9）| 內建最完整（含電話）| 自建或 Auth0/Clerk（額外費用）|
| Storage / CDN | 內建 Storage（S3 相容）+ 圖片轉換 | Cloud Storage | GCS/R2 |
| Realtime | Postgres 變更推送 | 原生強項 | 自建 WebSocket |
| 報表/對帳 | SQL 直接做 | 需匯出 BigQuery | SQL |
| 台灣延遲 | 無台灣區，最近東京/新加坡/首爾【假設：台北→東京 RTT 約 30–50ms】| 有 asia-east1（彰化）| Cloud Run/Cloud SQL 有 asia-east1 |
| 單人維運負擔 | 低 | 低 | **高**（Auth、遷移、監控、備份、連線池全自理）|
| 成本可預測性 | 高：方案費 + 運算規格 + 少量超額 | 低：按讀寫次數計費，排班/空檔查詢讀取量大時難預測 | 中 |
| 鎖定程度 | 低～中：標準 Postgres，可 `pg_dump` 搬走；Auth 資料在 `auth` schema 可匯出 | **高**：Firestore 資料模型與 Rules 無法直接搬 | 低 |
| 合規 | SOC 2 Type 2、ISO 27001【已驗證：[Supabase SOC2](https://supabase.com/docs/guides/security/soc-2-compliance)、[ISO 27001](https://supabase.com/blog/supabase-is-now-iso-27001-certified)】| Google Cloud 完整合規 | 依雲端 |

**決定：Supabase。** 預約一致性、金流狀態、權限是不可妥協項，這三件事都是關聯式資料庫的強項。

**Supabase 的已知風險與緩解**
- 無台灣機房 → 東京區；行動端以「本地樂觀 UI + 伺服器確認」降低延遲感。個資跨境傳輸：個資法原則上允許（除主管機關限制外），隱私權政策需揭露儲存地點【需 06-legal-risk 確認】。
- Free 方案閒置會暫停 → 只在開發期用 Free，正式上線改 Pro。
- Edge Functions 有執行時間上限 → 長任務（批次對帳、報表）用 `pg_cron` + 資料庫函式，或日後加一個 Cloud Run 工作。
- 若規模超過 Supabase 單機能力（遠在 100k MAU 之後）→ 讀取副本、或遷移到自管 Postgres（因為是標準 Postgres，可行）。

---

## 3. 各項基礎服務

### 3.1 地圖與地點
| 項目 | 定價（Google Maps Platform，2025-03-01 新制）| 來源 |
|---|---|---|
| 計費制度 | 取消每月 $200 抵用額，改為「每個 SKU 每月免費額度」：Essentials 10,000 次、Pro 5,000 次、Enterprise 1,000 次 | 【已驗證】[Pricing categories](https://developers.google.com/maps/billing-and-pricing/pricing-categories)、[March 2025 changes](https://developers.google.com/maps/billing-and-pricing/march-2025) |
| Maps SDK（Android/iOS 原生地圖顯示）| **免費、不限量** | 【已驗證】[Pricing list](https://developers.google.com/maps/billing/pricing) |
| Geocoding | 免費 10,000 次後 $5.00 / 1,000 次（量大遞減）| 同上 |
| Places Autocomplete Requests | 免費 10,000 次後 $2.83 / 1,000（下一級 $2.27）；Autocomplete Session Usage 免費 | 同上 |
| Places Text Search Pro / Nearby Search Pro | 免費 5,000 次後 $32.00 / 1,000 | 同上 |
| 訂閱方案（替代）| Starter $100、Essentials $275、Pro $1,200 / 月（合併呼叫上限）| 【已驗證】[Pricing overview](https://developers.google.com/maps/billing/overview/) |

**設計原則（避免地圖帳單爆炸）**
1. 地圖「顯示」用原生 SDK（免費）。`react-native-maps` 在 Android 用 Google、iOS 可用 Apple Maps（免費）或 Google。
2. **「附近有空檔的店」搜尋完全用自家 PostGIS**，不呼叫 Places Search（$32/千次是最大成本陷阱）。
3. Places Autocomplete 只用在「業者填地址」與「消費者輸入地點」，帶 session token、debounce 300ms、至少 2 字元才查。
4. 業者地址在上架時 Geocode 一次並存座標，之後不再查。
5. 私宅工作室：資料庫存精確座標，對外只回傳「模糊座標（約 300–500m 偏移）」與區域名，確認預約後才揭露門牌（詳見 data-model）。

**替代方案**：Mapbox（行動 SDK 依 MAU 計費，免費額度請見 [Mapbox pricing](https://docs.mapbox.com/accounts/guides/pricing/)，本次搜尋未能確認具體數字【未驗證】）；Apple MapKit（iOS 免費）。台灣用戶對 Google 地圖熟悉度最高，MVP 不換。

### 3.2 圖片儲存 / CDN
- **MVP**：Supabase Storage。上傳前在手機端用 `expo-image-manipulator` 產出 3 種尺寸（例：320 / 800 / 1600px，WebP/JPEG，去除 EXIF GPS——**私宅位置隱私必要**）。避免依賴伺服器端即時轉圖費用【假設：Supabase 圖片轉換在 Pro 有額度限制，超額另計，需以官方頁面確認】。
- **成長期（>約 5k MAU 或出站流量逼近 250GB/月）**：作品集等公開圖片遷移到 **Cloudflare R2**：$0.015/GB-月、Class A $4.50/百萬、Class B $0.36/百萬、**出站流量免費**、每月免費 10GB 儲存【已驗證：[R2 pricing](https://developers.cloudflare.com/r2/pricing/)】。
- 對照：Supabase Pro 含 250GB 出站，超額 $0.09/GB【已驗證（搜尋摘要）：[Supabase billing](https://supabase.com/docs/guides/platform/billing-on-supabase)】。
- 敏感檔案（身分證件、營業登記）放**私有 bucket**，只能由 Admin 以短效簽名 URL 讀取；審核完成後依保存政策刪除或封存。

### 3.3 推播
- **Expo Push Service**（免費）→ 底層 FCM（Android）/ APNs（iOS）。日後若要擺脫 Expo 可直接改打 FCM HTTP v1（FCM 本身免費）。
- 推播送出走資料庫 **outbox 表**（見 booking-engine §7），確保「預約成功一定會通知」且不重送。
- 推播權限請求時機：完成第一筆預約後，而不是開 App 時（提高授權率）。

### 3.4 產品分析
- **PostHog Cloud**：每月免費 1M 事件、5K session replay，免費方案不需信用卡【已驗證：[PostHog pricing](https://posthog.com/pricing)】。
- 事件命名規範在 Phase 1 定義（例：`booking_hold_created`、`slot_released`）。漏斗指標見 04-gtm。
- 隱私：不送電話/姓名到分析工具；用內部 user id；歐盟/日本擴張時再評估 EU 區。

### 3.5 當機回報 / 監控
- **Sentry**（`@sentry/react-native` + Edge Functions）。免費 Developer 方案與 Team 方案價格本次未能以官方來源確認【未驗證：常見說法 Team 約 $26/月】，請於 Phase 1 確認 [sentry.io/pricing](https://sentry.io/pricing/)。
- 替代：EAS Observe（2026-08-20 GA，超額 $5/百萬事件）【已驗證（搜尋摘要）：[Expo changelog](https://expo.dev/changelog/eas-observe-moves-to-general-availability-on-august-20)】。
- 後端：Supabase 內建 log + 每日健康檢查 SQL（卡住的 hold、未處理 webhook、outbox 積壓）推到創辦人手機。

### 3.6 Feature Flags
- **PostHog Feature Flags**（與分析同一工具）。用途：按城市/類別開關功能、灰度釋出、緊急關閉某功能（kill switch，例如關閉即時確認、全部改待確認）。
- **交易規則類開關（費率、退款政策）不放 feature flag**，放資料庫設定表並有稽核紀錄（專案總指令 §21：AI 不得未經授權修改交易規則）。

### 3.7 CI/CD
| 工具 | 用途 | 費用 |
|---|---|---|
| EAS Build / Submit | iOS/Android 雲端建置與送審 | Free $0、Starter $19/月（含 $45 建置額度、EAS Update 3,000 MAU）、Production $199/月 + 用量【已驗證（搜尋摘要）：[expo.dev/pricing](https://expo.dev/pricing)、[EAS plans](https://docs.expo.dev/billing/plans/)】；超額單價本次未能以官方確認【第三方：Starter 超額約 $0.005/MAU】|
| EAS Update | OTA 熱更新，分 channel（preview / production）| 同上 |
| GitHub Actions | 型別檢查、單元測試、資料庫 migration（`supabase db push`）、pgTAP 測試 RLS 與預約約束 | 私有 repo 每月有免費分鐘數【假設】|
| Fastlane / Codemagic | **不需要**。EAS 已涵蓋。Codemagic 為若改用 Flutter 時的替代 | — |

**環境**：`dev`（Supabase Free 或本機 `supabase start`）→ `staging`（Phase 1 後期）→ `prod`。Migration 一律以 SQL 檔進版本控制，禁止在正式機 Dashboard 手動改 schema。

### 3.8 i18n / 多幣別 / 時區（為亞洲擴張預留，但 MVP 不做多語）
- **i18n**：從第一天起所有字串走 `i18next` + `expo-localization`，key-based；MVP 只出 `zh-TW`。日期/金額用 `Intl` 格式化。資料庫中「平台分類名稱」等可翻譯內容用 `jsonb`（`{"zh-TW": "...", "en": "..."}`）；業者自填內容不翻譯。
- **多幣別**：金額一律 `bigint` 存「最小單位」+ `currency char(3)`（ISO 4217）。TWD 實務上以元計價，但 ISO 定義小數 2 位——我們自建 `currencies` 表記錄「平台使用的小數位」（TWD=0），避免金流商換算錯誤。**不做跨幣別交易**：一筆預約只有一種幣別＝該分店幣別。
- **時區**：所有時間存 `timestamptz`（UTC）；每個 `location` 存 IANA 時區（`Asia/Taipei`）；班表模板以「當地時間」存，展開成具體時段時再換算，未來進入有夏令時間的市場不會錯。
- **地址**：結構化欄位 + `country_code`，不寫死台灣格式。
- **電話**：E.164（`+8869xxxxxxxx`）。

### 3.9 安全（不可妥協項）
1. **預設拒絕**：所有表啟用 RLS；沒有 policy 就讀不到。CI 以 pgTAP 測試「A 店員工讀不到 B 店資料」「消費者讀不到他人預約」。
2. **寫入路徑收斂**：預約、取消、付款、退款、角色變更**只能**透過資料庫函式（RPC）或 Edge Function；客戶端不可直接 INSERT/UPDATE 這些表。
3. **Service role key** 只存在 Edge Functions 環境變數，絕不進 App 或 Admin 前端。
4. **Admin**：Cloudflare Access（Email OTP / Google SSO）+ Supabase MFA（TOTP）+ `platform_admin` 角色；所有 Admin 動作寫 `audit_logs`。
5. **個資最小化**：私宅地址分級揭露；電話在業者端遮蔽（僅預約前後 24 小時可撥打/以 App 內訊息聯繫）【產品決策待 03-product 確認】；身分文件私有 bucket。
6. **濫用防護**：OTP 加 Captcha（Supabase Auth 支援 hCaptcha/Turnstile）；RPC 頻率限制；hold 建立每人同時最多 N 個。
7. **帳號刪除**：App 內可刪帳號（App Store 審核要求）；交易紀錄依法保存期限匿名化保留【需 06-legal-risk 確認保存年限】。
8. **金流**：不經手卡號（用金流商 tokenization / 託管頁）；webhook 驗簽 + 冪等；不自行保管資金（專案總指令 §17）。
9. **App Store 付款政策**：實體到店服務屬「在 App 外使用的商品/服務」，應使用 IAP 以外的付款方式（App Review Guideline 3.1.3(e)）【需 06-legal-risk 以最新條文確認】。**但若向業者收「訂閱費」且在 App 內購買，可能被要求走 IAP** → 業者訂閱金流方案由商業模式與法務代理決定。
10. **秘密管理**：`.env` 不進 git；GitHub secret scanning；依賴套件 Dependabot。

### 3.10 備份與災難復原
| 階段 | 措施 | 成本 |
|---|---|---|
| MVP（Pro）| Supabase Pro 每日自動備份（保留天數以官方為準）【假設：7 天】+ **每晚 GitHub Actions `pg_dump` 加密後存到 Cloudflare R2（異廠商）** | 幾乎 $0 |
| 開始收訂金後 | 開 PITR 7 天：**$100/月**；需至少 Small 運算規格；PITR 不受 Spend Cap 保護【已驗證：[PITR usage](https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery)、[Backups](https://supabase.com/docs/guides/platform/backups)】| $100/月 |
| 每月 | 還原演練：把備份還原到暫存專案，跑檢查 SQL | 少量 |
| Storage | R2/Storage 的公開圖片可重建性低 → 每週同步到另一 bucket | 少量 |

目標：RPO ≤ 24h（MVP）→ ≤ 5 分鐘（PITR 後）；RTO ≤ 4h。

### 3.11 供應商鎖定評估
| 元件 | 鎖定程度 | 出口策略 |
|---|---|---|
| Postgres 資料 + 函式 + RLS | 低 | 標準 SQL，`pg_dump` 到任何 Postgres（Cloud SQL、Neon、RDS）|
| Supabase Auth | 中 | `auth.users` 可匯出（含 bcrypt 雜湊）；社群登入可重綁；JWT 驗證邏輯集中於一處 |
| Edge Functions（Deno）| 低～中 | 業務邏輯寫成純 TS 模組，函式只是殼，可搬到 Cloud Run / Cloudflare Workers |
| Storage | 低 | S3 相容 API |
| Realtime | 中 | 僅用於「業者端新預約即時刷新」，可換成推播 + 輪詢 |
| Expo/EAS | 低 | 仍是 React Native 專案，可 `prebuild` 後改用任何 CI |
| Google Maps | 低～中 | 地圖元件抽象一層 |
| LINE | 中（市場性鎖定）| 通知管道抽象化：push / LINE / SMS / email 可互換 |

---

## 4. 月成本估算（USD/月）

**共同假設【假設】**
- MAU 含消費者與業者；每月預約數 ≈ MAU × 0.3（1k → 300 筆、10k → 3,000 筆、100k → 30,000 筆）。
- 每筆預約平均 3 則 LINE 推送訊息（確認、前一天提醒、評價邀請）；回覆訊息不計費。
- 新註冊用戶中約 50% 需要 SMS OTP（其餘用 LINE / Apple / Google 登入）；台灣簡訊約 NT$0.7–1.0 / 則【假設：需向三竹、EVERY8D 等詢價】。
- 每位 MAU 每月圖片流量約 50MB【假設】。
- 不含：金流手續費（屬變動交易成本，見 05-finance）、電子發票加值中心費、人力、行銷。
- 未含稅。

| 項目 | 0 MAU（開發期）| 1k MAU | 10k MAU | 100k MAU | 定價依據 |
|---|---|---|---|---|---|
| Supabase 方案 | $0（Free）| $25（Pro，含 $10 運算額度＝Micro）| $25 | $25 | Pro $25/月、含 100k MAU（超額 $0.00325/MAU）、250GB 出站【已驗證（搜尋摘要）】[billing](https://supabase.com/docs/guides/platform/billing-on-supabase) |
| Supabase 運算規格 | — | Micro（含）$0 | Medium ≈$60 − $10 額度 = **$50** | Large ≈$110 − $10 = **$100**（必要時 XL）| Micro≈$10、Small≈$15、Medium≈$60、Large≈$110【已驗證】[compute](https://supabase.com/docs/guides/platform/compute-and-disk) |
| Supabase PITR | — | — | $100（7 天）| $200（14 天）| [PITR](https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery) |
| Supabase 出站超額 | — | $0 | $0（圖片已移 R2）| ~$25 | $0.09/GB |
| Cloudflare R2（圖片）| $0 | $0（仍在 Supabase Storage）| ~$2 | ~$20 | [R2 pricing](https://developers.cloudflare.com/r2/pricing/) |
| Expo EAS | $0 | $19（Starter）| ~$55（Starter + Update 超額）【推論】| ~$300（Production $199 + 用量）【推論】| [expo.dev/pricing](https://expo.dev/pricing) |
| Google Maps | $0 | $0（皆在免費額度內）| ~$60（Autocomplete 約 30k 次）【推論】| $100–700（視 Autocomplete 控量）【推論】| [GMP pricing](https://developers.google.com/maps/billing/pricing) |
| LINE 官方帳號 | $0（輕用量 200 則）| ~$31（中用量）| ~$65（高用量 + 加購）【推論】| ~$500–650【推論】| 見下方 LINE 說明 |
| SMS OTP | $0 | ~$10 | ~$95 | ~$650 | 【假設】|
| Sentry | $0 | $0 | ~$26【未驗證】| ~$80【未驗證】| [sentry.io/pricing](https://sentry.io/pricing/) |
| PostHog | $0 | $0 | $0–50 | $200–450【推論】| [posthog.com/pricing](https://posthog.com/pricing) |
| Cloudflare Pages + Access（Admin）| $0 | $0 | $0 | $0（Access 免費版有人數上限）【假設】| — |
| Apple Developer（$99/年攤提）+ 網域 | ~$10 | ~$10 | ~$10 | ~$10 | Apple $99/年；Google Play 一次性 $25 |
| **合計（約）** | **≈ $10** | **≈ $95–100** | **≈ $500** | **≈ $2,500–3,500** | |
| 約合台幣 | ≈ NT$320 | ≈ NT$3,100 | ≈ NT$16,000 | ≈ NT$80,000–110,000 | |

**解讀**
- 100k MAU 時最大可控變數是 **LINE 推送、SMS、Google Places**——都是「通知/驗證/搜尋」而非資料庫。對策：App 推播優先、LINE 只發高價值訊息、鼓勵社群登入、自家 PostGIS 搜尋。
- 開發期與 Phase 0 **不需要任何付費帳號**（遵守 §29）。Phase 1 首筆付費：Apple Developer $99/年、Supabase Pro $25/月（上線前一個月）。
- 對照 Firebase：Firestore 標準版免費額度每日 5 萬讀、2 萬寫，超額按讀寫次數計費【已驗證（搜尋摘要）：[Firestore pricing](https://cloud.google.com/firestore/pricing)】；空檔計算是「讀取密集」工作，成本隨搜尋量線性上升且難預估。
- 對照自建：Cloud Run 有免費額度、Cloud SQL 最小規格約每月數十美元起【假設】，帳面基礎設施費接近，但 Auth/Storage/Realtime/權限的開發與維運時間是最大的隱藏成本。

**LINE 定價說明**：LINE 官方帳號為月費方案，僅「一對多」推送（push/broadcast/multicast/narrowcast）計入額度，reply 不計【已驗證：[LINE Messaging API pricing](https://developers.line.biz/en/docs/messaging-api/pricing/)】。台灣方案：輕用量 NT$0（200 則）、中用量 NT$800（3,000 則）、高用量 NT$1,200（6,000 則，可加購）；第三方來源指 2026-11-01 起中用量/高用量調為 NT$1,000 / NT$1,400【第三方：[imbee](https://www.imbee.io/resource/line-official-account)、[Omnichat 2026 調整](https://blog.omnichat.ai/tw/line-pricing-sep2026-zh/)；**未經 LINE 官方台灣頁確認**】。另：LINE Notify 已於 2025-03-31 終止服務，不可用於新系統。

---

## 5. 系統架構圖

```mermaid
flowchart LR
  subgraph Client
    APP["Expo App (iOS/Android)<br/>消費者模式 / 業者模式"]
    ADMIN["內部 Web Admin<br/>(Vite SPA, Cloudflare Pages + Access)"]
  end
  subgraph Supabase["Supabase (Tokyo)"]
    AUTH[Auth]
    PG[("Postgres<br/>PostGIS / btree_gist / pg_cron")]
    RPC["RPC 函式<br/>預約/保留/取消/權限"]
    EF["Edge Functions<br/>金流 webhook / LINE / 通知派送"]
    ST[Storage]
    RT[Realtime]
  end
  R2[("Cloudflare R2<br/>公開圖片 + 異地備份")]
  PAY["台灣金流商<br/>(TapPay/綠界/藍新 擇一)"]
  LINE["LINE Login /<br/>Messaging API"]
  PUSH["Expo Push → FCM/APNs"]
  GMP["Google Maps SDK /<br/>Places Autocomplete"]
  OBS["Sentry / PostHog"]

  APP --> AUTH
  APP --> RPC --> PG
  APP --> ST
  APP --> RT
  APP --> GMP
  ADMIN --> RPC
  EF --> PG
  PAY -- webhook --> EF
  APP -- 付款 token --> PAY
  EF --> LINE
  EF --> PUSH
  PG -- outbox --> EF
  APP --> OBS
  PG -- nightly pg_dump --> R2
  APP -. 圖片 .-> R2
```

---

## 6. MVP vs 長期

| 項目 | MVP（Phase 1–2）| 長期 |
|---|---|---|
| 後端 | Supabase 單一專案 + RPC + Edge Functions | 讀取副本；重度批次移到 Cloud Run worker |
| 圖片 | Supabase Storage + 手機端多尺寸 | R2 + 自訂網域 CDN；AI 作品標籤 |
| 地圖 | Google SDK + PostGIS 搜尋 | 區域熱力（供給/需求）於 Admin |
| 通知 | Expo Push + LINE 關鍵訊息 | 通知偏好中心、多語模板 |
| 分析 | PostHog | 資料倉儲（BigQuery/ClickHouse）+ 市場儀表板 |
| 拆 App | 單一 App、雙模式（路由群組 `(consumer)` / `(provider)` 完全分開）| 若需要可用同一 monorepo 輸出第二個 App（共用 packages）|

**Repo 結構建議（Phase 1）**：pnpm monorepo — `apps/mobile`、`apps/admin`、`packages/shared`（型別、zod schema、權限常數、價格計算）、`supabase/`（migrations、seed、tests、functions）。

---

## 7. 待決事項（需創辦人或其他代理決定）

1. 金流商選擇（TapPay / 綠界 / 藍新）與「代收代付/平台型分帳」模式 → 06-legal-risk、05-finance。
2. 業者訂閱費收取方式與 App Store IAP 規範 → 06-legal-risk。
3. 個資跨境儲存（東京區）揭露文字 → 06-legal-risk。
4. 台灣 SMS 供應商詢價（Phase 1，不在 Phase 0 聯繫）。
5. 08-design 若確定需要重度自訂動效，重新評估 Flutter。

## 來源（2026-12-04 查詢）
- Supabase：[pricing](https://supabase.com/pricing)、[billing](https://supabase.com/docs/guides/platform/billing-on-supabase)、[compute](https://supabase.com/docs/guides/platform/compute-and-disk)、[PITR](https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery)、[backups](https://supabase.com/docs/guides/platform/backups)、[SOC 2](https://supabase.com/docs/guides/security/soc-2-compliance)
- Google Maps Platform：[pricing list](https://developers.google.com/maps/billing/pricing)、[pricing categories](https://developers.google.com/maps/billing-and-pricing/pricing-categories)、[March 2025 changes](https://developers.google.com/maps/billing-and-pricing/march-2025)、[overview](https://developers.google.com/maps/billing/overview/)
- Expo：[pricing](https://expo.dev/pricing)、[plans](https://docs.expo.dev/billing/plans/)、[usage-based pricing](https://docs.expo.dev/billing/usage-based-pricing/)
- Cloudflare R2：[pricing](https://developers.cloudflare.com/r2/pricing/)
- PostHog：[pricing](https://posthog.com/pricing)
- Firebase / Firestore：[Firebase pricing](https://firebase.google.com/pricing)、[Firestore pricing](https://cloud.google.com/firestore/pricing)
- LINE：[Messaging API pricing](https://developers.line.biz/en/docs/messaging-api/pricing/)、[imbee（第三方）](https://www.imbee.io/resource/line-official-account)、[Omnichat（第三方）](https://blog.omnichat.ai/tw/line-pricing-sep2026-zh/)
- 框架統計（第三方）：[quashbugs](https://quashbugs.com/blog/flutter-vs-react-native-statistics)、[tech-insider](https://tech-insider.org/react-native-vs-flutter-2026/)
- Mapbox：[pricing guide](https://docs.mapbox.com/accounts/guides/pricing/)
