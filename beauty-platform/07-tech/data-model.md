# 資料模型與帳號身分模型（Phase 0）

> 版本：v0.1｜日期：2026-12-04｜狀態：草案（概念 schema，非正式 migration）
> 資料庫：Postgres（Supabase），擴充：`postgis`、`btree_gist`、`pg_cron`、`pgcrypto`
> 相關：[`architecture.md`](./architecture.md)、[`booking-engine.md`](./booking-engine.md)

## 1. 設計原則

1. **一個人＝一個 `user`**。消費者、店主、店內設計師、獨立設計師、多店管理者都是同一個帳號上的不同「身分/關係」，不是不同帳號（專案總指令 §6）。
2. **設計師的「個人專業身分」（`provider_profiles`）獨立於任何店家**。離職只會結束 `membership`，個人檔案、作品（依授權規則）、評價、追蹤者都跟著人走。
3. **所有可預約的工作都發生在「組織 × 分店」脈絡中**。獨立設計師在開通時自動建立一個 `kind = 'solo'` 的個人工作室組織 + 一個分店。好處：預約、服務、排班、金流、報表只有一套邏輯。
4. **「人」不能同時在兩個地方**：防重複預約的約束以 `provider_profile_id`（人）為鍵，而非 `membership`（雇傭關係）——同一位設計師在兩家店兼職也不會被重複預約。
5. **快照（snapshot）**：預約成立時，價格、時長、取消政策、設計師歸屬都存快照；之後店家改價或設計師離職，不影響歷史紀錄與評價歸屬。
6. 金額：`bigint` 最小單位 + `currency`；時間：`timestamptz`（UTC）+ 分店 IANA 時區。
7. 軟刪除（`deleted_at`）+ 稽核（`audit_logs`）；交易相關表**不可硬刪**。

## 2. 身分與權限模型

```
user（人）
 ├─ 消費者身分：預設就有（bookings、reviews、favorites、follows）
 ├─ provider_profile（0..1）：個人專業檔案（作品集、技能、評價彙總、驗證狀態）
 └─ memberships（0..n）：與組織的關係（角色、權限、適用分店、起訖日）
        └─ organization（salon 品牌 / solo 個人工作室）
               └─ locations（分店）
```

### 2.1 角色與權限

| 角色 `role` | 典型對象 | 預設權限（可由 owner 調整 `permission_overrides`）|
|---|---|---|
| `owner` | 店主（每個組織至少 1 位）| 全部，含金流設定、刪除組織、轉移擁有權 |
| `manager` | 店長/多店管理者 | 分店設定、排班、服務與價格、員工邀請（不可改 owner）、看全店營收 |
| `stylist` | 店內設計師（受僱/抽成）| 自己的排班與預約、釋出空檔、自己的客人、自己的營收 |
| `front_desk` | 櫃台/助理 | 代客預約、報到、現場客（walk-in）、看全店行事曆，不看營收 |
| `chair_renter` | 租椅設計師 | 類似 stylist，但客人歸屬與金流可設定為歸個人（見 §6）|

權限採「角色預設 + 個別覆寫」：

```
permissions 範例（字串常數，共用於 App / RPC / RLS）：
org.settings.manage, org.billing.manage, org.members.manage,
location.manage, schedule.manage_all, schedule.manage_own,
booking.view_all, booking.manage_all, booking.manage_own,
service.manage, customer.view_all, customer.view_own, customer.export,
finance.view_all, finance.view_own, review.reply, portfolio.manage_org
```

RLS 與 RPC 共用一個函式：`has_org_permission(org_id, permission, location_id default null) returns boolean`，依目前 `auth.uid()` 查有效 membership（`status = 'active'` 且今日在 `start_date..end_date` 內）。

### 2.2 模式切換
App 的「業者模式」只是選擇一個 `active_context`（某個 membership 或個人 solo 組織），不需重新登入。前端把 `active_org_id` 放在請求參數；**伺服器每次都重新驗證權限，不信任前端傳的角色**。

## 3. ERD

```mermaid
erDiagram
  users ||--o| provider_profiles : "has (0..1)"
  users ||--o{ memberships : "joins"
  organizations ||--o{ memberships : "employs"
  organizations ||--|{ locations : "has"
  memberships ||--o{ membership_locations : "works at"
  locations ||--o{ membership_locations : ""
  provider_profiles ||--o{ memberships : "acts as"

  organizations ||--o{ services : "offers"
  services ||--o{ service_variants : "has"
  service_categories ||--o{ services : "classifies"
  memberships ||--o{ staff_services : "can perform"
  service_variants ||--o{ staff_services : ""
  locations ||--o{ resources : "has chairs/rooms"
  services ||--o{ service_resource_requirements : "needs"

  memberships ||--o{ shift_templates : "weekly pattern"
  memberships ||--o{ shifts : "concrete shifts"
  provider_profiles ||--o{ time_blocks : "busy/off"
  memberships ||--o{ availability_offers : "released slots"

  users ||--o{ bookings : "books (consumer)"
  locations ||--o{ bookings : "at"
  bookings ||--|{ booking_items : "contains"
  bookings ||--o{ booking_allocations : "occupies time"
  provider_profiles ||--o{ booking_allocations : "person busy"
  resources ||--o{ booking_allocations : "resource busy"
  bookings ||--o{ booking_events : "state history"

  bookings ||--o{ payments : "paid by"
  payments ||--o{ refunds : ""
  organizations ||--o{ payouts : "receives"
  payments ||--o{ ledger_entries : ""
  webhook_inbox }o--|| payments : "updates"

  bookings ||--o| reviews : "reviewed once"
  provider_profiles ||--o{ reviews : "attributed"
  locations ||--o{ reviews : "attributed"

  provider_profiles ||--o{ portfolio_items : "authored"
  organizations ||--o{ portfolio_items : "licensed display"

  organizations ||--o{ org_customers : "CRM"
  users ||--o{ org_customers : "may link"
  provider_profiles ||--o{ provider_followers : ""
  users ||--o{ provider_followers : "follows"
  users ||--o{ consents : "grants"
```

## 4. 主要資料表

> 欄位以「名稱 型別 — 說明」列出；所有表另有 `id uuid pk default gen_random_uuid()`、`created_at`、`updated_at`（除非註明）。

### 4.1 身分

**users**（對應 `auth.users`，公開資料放此表）
- `id uuid pk` = `auth.users.id`
- `display_name text`、`avatar_path text`
- `phone_e164 text unique null`、`phone_verified_at timestamptz`
- `email citext null`
- `locale text default 'zh-TW'`、`timezone text default 'Asia/Taipei'`、`country_code char(2)`
- `status text` — `active | suspended | deleted`
- `deleted_at timestamptz`（刪帳號：個資欄位清空、保留交易外鍵）
- `line_user_id text unique null` — Messaging API 推播用（使用者同意綁定後才寫入）

**consents** — 個資法同意紀錄
- `user_id`、`purpose text`（`terms`, `privacy`, `marketing_push`, `line_notify`, `share_with_stylist`）、`version text`、`granted_at`、`revoked_at`

**provider_profiles** — 設計師個人專業檔案（跟著人走）
- `user_id uuid unique fk users`
- `public_name text`、`slug citext unique`、`bio text`、`specialties text[]`、`years_experience int`
- `instagram_handle text`、`avatar_path`
- `identity_verification_status text` — `unverified | pending | verified | rejected`（身分驗證；獨立設計師必須 verified 才可接單）
- `independent_enabled boolean` — 是否開通個人接單
- `rating_avg numeric(3,2)`、`rating_count int`（由評價彙總，冗餘欄位）
- `reliability_score numeric(5,2)`（見 booking-engine §10）
- `status` — `active | hidden | suspended`

**verification_documents**（私有 bucket 參照，僅 platform admin 可讀）
- `subject_type` (`provider_profile | organization | location`)、`subject_id`、`doc_type`（身分證、營業登記、場地照片、租約…）、`storage_path`、`status`、`reviewed_by`、`reviewed_at`、`retention_until`

### 4.2 組織與分店

**organizations**
- `kind text` — `salon | solo`（solo＝獨立設計師個人工作室）
- `name text`、`slug citext unique`、`legal_name text null`、`tax_id text null`（統編）
- `country_code char(2)`、`default_currency char(3)`、`timezone text`
- `verification_status text`、`status text`
- `payout_account_ref text null`（金流商子商店/分帳帳戶 ID，不存銀行帳號明文）
- `customer_ownership_policy text` — 見 §6

**locations**（分店）
- `org_id fk`、`name`
- 地址：`country_code`, `postal_code`, `city`, `district`, `address_line1`, `address_line2`
- `geo geography(Point,4326)` — 精確座標（**RLS：僅組織成員與已確認預約的消費者可讀**）
- `geo_public geography(Point,4326)` — 公開座標；私宅＝隨機偏移 300–500m
- `is_private_residence boolean` — 私宅工作室
- `address_reveal_policy text` — `public | after_confirmed | hours_before:24`
- `timezone text`、`phone_e164`
- `default_booking_mode text` — `instant | request`
- `slot_granularity_min int default 15`、`min_lead_time_min int default 60`、`max_advance_days int default 60`
- `status`、`verification_status`
- 索引：`GIST(geo_public)`

**location_hours** — 營業時間（當地時間）：`location_id`, `weekday`, `opens time`, `closes time`；`location_closures`：`location_id`, `period tstzrange`, `reason`

**memberships**（人 ↔ 組織）
- `org_id fk`、`user_id fk`、`provider_profile_id fk null`（可被預約的人必填）
- `role text`、`permission_overrides jsonb`（`{"grant": [...], "revoke": [...]}`）
- `employment_type text` — `employee | commission | chair_rental | owner`
- `bookable boolean` — 是否出現在預約選人列表
- `start_date date`、`end_date date null`
- `status text` — `invited | active | suspended | ended`
- `invited_by uuid`、`ended_reason text`
- 約束：`UNIQUE (org_id, user_id) WHERE status IN ('invited','active')`；每個 org 至少一位 active owner（以觸發器檢查）

**membership_locations**：`membership_id`, `location_id`（設計師可在哪些分店服務）

### 4.3 服務與技能

**service_categories**（平台統一分類，可多語）：`code`（`hair_cut`, `hair_wash`, `nail_gel`, `lash`…）、`name jsonb`、`parent_id`、`default_booking_mode`

**services**（組織層級）
- `org_id`、`category_id`、`name`、`description`
- `duration_min int`、`buffer_before_min int`、`buffer_after_min int`（清潔/準備）
- `price_type text` — `fixed | from | range | quote`（`quote`＝需報價，強制 request 模式）
- `price_min bigint`、`price_max bigint null`、`currency char(3)`
- `booking_mode text null`（覆寫分店預設）
- `deposit_policy jsonb`（`{"type":"none|fixed|percent","value":..}`）
- `cancellation_policy_id fk`
- `is_active boolean`、`sort_order`

**service_variants**：`service_id`、`name`（短髮/中長髮/長髮、單色/造型）、`duration_min`、`price_min`、`price_max`、`is_active`

**staff_services**（技能對應＋個人價）
- `membership_id`、`service_variant_id`
- `price_override bigint null`、`duration_override_min int null`（資深設計師較快/較貴）
- `is_enabled boolean`
- PK `(membership_id, service_variant_id)`

**resources**（椅位/包廂/床/美甲桌/設備）
- `location_id`、`resource_type text`（`chair`, `wash_basin`, `room`, `bed`, `nail_station`）、`name`、`is_active`

**service_resource_requirements**：`service_id`、`resource_type`、`quantity int default 1`、`segment text null`（MVP 不分段，長期支援「洗頭佔洗頭台、剪髮佔椅位」）

**cancellation_policies**：`org_id`、`name`、`rules jsonb`（例：`[{"hours_before":24,"refund_pct":100},{"hours_before":0,"refund_pct":0}]`）、`no_show_fee`

### 4.4 排班與空檔

**shift_templates**（每週固定班）
- `membership_id`、`location_id`、`weekday smallint`、`start_local time`、`end_local time`、`effective_from date`、`effective_to date null`

**shifts**（展開後的具體班表；排程每晚滾動產生未來 N 天）
- `membership_id`、`provider_profile_id`（冗餘，方便查詢）、`location_id`
- `period tstzrange`、`source text`（`template | manual`）、`status`（`scheduled | cancelled`）
- 約束：同一人班表不重疊 `EXCLUDE USING gist (provider_profile_id WITH =, period WITH &&) WHERE (status='scheduled')`

**time_blocks**（不可接客的時間；**以人為鍵，跨組織生效**）
- `provider_profile_id`、`org_id null`、`period tstzrange`
- `kind text` — `time_off | break | personal | walk_in_busy | external_calendar`
- `source text` — `manual | device_calendar | google_calendar | system`
- `external_ref text null`

**availability_offers**（一鍵釋出空檔 / 主動曝光的時段）
- `membership_id`、`location_id`、`period tstzrange`
- `discount jsonb null`（MVP 不做折扣）
- `released_at`、`expires_at`（預設＝`lower(period) - min_lead_time`）
- `last_confirmed_at timestamptz`（新鮮度用）
- `status` — `open | booked | expired | withdrawn`

**provider_freshness**（每人每分店新鮮度快照，供搜尋排序）
- `membership_id`、`schedule_confirmed_at`、`last_active_at`、`freshness_score numeric`、`instant_eligible boolean`

### 4.5 預約

**bookings**
- `consumer_user_id fk users null`（現場客可無帳號）
- `org_customer_id fk org_customers null`
- `org_id`、`location_id`
- `provider_membership_id`、`provider_profile_id`（**快照：評價與作品歸屬用**）
- `mode text` — `instant | request`
- `status text` — 見 booking-engine 狀態機
- `starts_at timestamptz`、`ends_at timestamptz`（服務時間）
- `blocked_period tstzrange`（含 buffer）
- `currency`、`subtotal bigint`、`discount bigint`、`total bigint`、`deposit_amount bigint`
- `price_snapshot jsonb`、`cancellation_policy_snapshot jsonb`
- `source text` — `app | walk_in | phone | line | rebook`
- `hold_expires_at timestamptz null`、`request_expires_at timestamptz null`
- `confirmed_at`, `checked_in_at`, `completed_at`, `cancelled_at`, `cancelled_by text`, `cancel_reason text`
- `consumer_note text`、`reference_images text[]`
- `client_request_id uuid unique` — 客戶端產生的冪等鍵
- `version int` — 樂觀鎖

**booking_items**：`booking_id`、`service_variant_id`、`membership_id`、`starts_at`、`ends_at`、`price bigint`、`name_snapshot text`

**booking_allocations**（防重複預約的核心表）
- `booking_id`、`provider_profile_id null`、`resource_id null`
- `period tstzrange`
- `is_blocking boolean` — 狀態為 held / requested / confirmed / checked_in 時為 true
- `expires_at timestamptz null`（hold / request 的 TTL）
- `CHECK (num_nonnulls(provider_profile_id, resource_id) = 1)`
- `EXCLUDE USING gist (provider_profile_id WITH =, period WITH &&) WHERE (is_blocking AND provider_profile_id IS NOT NULL)`
- `EXCLUDE USING gist (resource_id WITH =, period WITH &&) WHERE (is_blocking AND resource_id IS NOT NULL)`
- （DDL 細節見 booking-engine §4）

**booking_events**（不可變的狀態歷史）：`booking_id`、`from_status`、`to_status`、`actor_user_id`、`actor_kind`（`consumer | provider | system | admin`）、`reason`、`created_at`

### 4.6 金流（平台不保管資金，紀錄金流商回報的事實）

**payments**
- `booking_id`、`payer_user_id`
- `purpose text` — `deposit | full | balance | no_show_fee | cancellation_fee`
- `gateway text`（`tappay | ecpay | newebpay`，待定）、`gateway_txn_id text`、`UNIQUE (gateway, gateway_txn_id)`
- `amount bigint`、`currency`
- `status text` — `pending | authorized | captured | failed | cancelled | refunded | partially_refunded`
- `idempotency_key text unique`
- `failure_code text`、`raw_last_event jsonb`

**refunds**：`payment_id`、`amount`、`reason`、`initiated_by`、`status`（`pending | succeeded | failed`）、`gateway_refund_id unique`、`idempotency_key unique`

**payouts**（金流商分帳/撥款紀錄）：`org_id`、`period daterange`、`gross bigint`、`platform_fee bigint`、`gateway_fee bigint`、`net bigint`、`status`、`gateway_ref`

**ledger_entries**（簡化複式記帳，供對帳與報表）
- `entry_group_id`、`account text`（`consumer_paid`, `merchant_receivable`, `platform_fee_revenue`, `gateway_fee`, `refund`）、`amount bigint`（借正貸負，同 group 合計為 0）、`currency`、`booking_id`、`payment_id`、`occurred_at`

**webhook_inbox**：`gateway`、`event_id`、`UNIQUE (gateway, event_id)`、`signature_valid boolean`、`payload jsonb`、`received_at`、`processed_at`、`process_error text`

**idempotency_keys**：`key`、`user_id`、`endpoint`、`request_hash`、`response jsonb`、`created_at`（保留 48h）

**invoices**（電子發票，平台服務費）：`org_id`、`payment_id null`、`invoice_number`、`carrier jsonb`、`amount`、`status` — 細節待 06-legal-risk

### 4.7 評價

**reviews**
- `booking_id unique`（**一筆預約最多一則評價；只能由該預約的消費者在 `completed` 後 14 天內建立**）
- `consumer_user_id`、`org_id`、`location_id`、`provider_profile_id`（取自預約快照）、`membership_id`
- `rating_overall smallint`、`rating_skill`、`rating_service`、`rating_environment`（1–5）
- `body text`、`photo_paths text[]`
- `status` — `published | pending_moderation | hidden | disputed`
- `provider_reply text`、`replied_by`、`replied_at`
- 歸屬規則：
  - **技術分（skill）→ 設計師個人**；**環境分（environment）→ 分店**；整體與服務分同時計入兩者。
  - 設計師離職後，評價**仍屬於設計師個人檔案**；店家頁面保留「於本店期間的評價」（因 `location_id` 不變），但標示「該設計師已不在本店」。

### 4.8 作品集與授權

**portfolio_items**
- `author_provider_profile_id`（作者＝設計師本人）
- `org_id null`、`location_id null`（作品發生在哪家店）
- `created_by_user_id`（可能是店家小編代上傳）
- `media jsonb`（多尺寸路徑）、`service_category_id`、`tags text[]`、`caption`
- `booking_id null`（由真實預約產生的作品，可標「已驗證作品」）
- `client_consent text` — `none | face_hidden | full`（顧客肖像同意）
- `org_display_license text` — `while_employed | perpetual_non_exclusive | none`
- `org_display_until timestamptz null`
- `visibility` — `public | org_only | private`
- `status` — `active | hidden | removed`

**作品歸屬規則（離職時）**
| 情境 | 設計師個人頁 | 原店家頁 |
|---|---|---|
| 設計師自己上傳、授權 `while_employed`（**預設**）| 保留 | `membership.end_date` + 30 天後自動下架 |
| 店家代上傳、雙方約定 `perpetual_non_exclusive` | 保留 | 可永久顯示，但必須標示作者姓名，不可移除署名 |
| 店家拍攝且著作權屬店家（合約約定）| 設計師可申請保留副本（顯示「作於 X 店」）| 保留 |
| 顧客撤回肖像同意 | 雙方都下架 | 雙方都下架 |

授權選項於上傳時明確選擇；雙方合約爭議由平台以「署名不可移除＋預設跟人走」為原則處理【需 06-legal-risk 確認著作權與肖像權用語】。

### 4.9 顧客 / CRM 歸屬

**org_customers**（店家的顧客名冊）
- `org_id`、`user_id null`（平台用戶連結）、`name`、`phone_e164 null`（現場客）、`tags text[]`、`notes text`（店家私有備註）
- `preferred_membership_id null`、`first_visit_at`、`last_visit_at`、`visit_count`、`total_spent`
- `created_via` — `platform_booking | walk_in | import`
- `UNIQUE (org_id, user_id)`

**provider_customer_notes**（設計師個人工作筆記，例：髮質、色號配方）
- `provider_profile_id`、`user_id`、`org_id`（在哪家店寫的）、`notes`、`share_with_org boolean`

**provider_followers**：`provider_profile_id`、`user_id`、`created_at`（消費者主動追蹤設計師）

**歸屬原則**
1. **消費者本人擁有自己的資料**；店家與設計師擁有的是「服務關係紀錄」。
2. 經平台產生的預約：`org_customers` 屬於該組織；設計師可看自己服務過的客人。
3. **設計師離職**：
   - 不能帶走 `org_customers` 名冊、店家備註、電話。
   - 可保留：`provider_followers`（消費者主動追蹤的關係）、自己寫且未標記為店家所有的 `provider_customer_notes`、以及在平台上「再次預約此設計師」的連結（消費者端會看到設計師新店家，由消費者決定）。
   - 消費者在下次開 App 時可看到「你的設計師 XX 已轉到 YY」，並選擇是否追蹤。這是平台留住雙邊的關鍵，同時不讓設計師私下匯出名單。
4. **租椅設計師（chair_renter）**：組織可設定 `customer_ownership_policy = 'stylist_owned'`，則客人關係歸設計師。
5. 匯出名冊需 `customer.export` 權限 + 稽核；不提供電話明文批次匯出（防跳單與個資外洩）。

### 4.10 其他
- **notification_outbox**：`channel`（`push | line | sms | email`）、`user_id`、`template`、`payload`、`dedupe_key unique`、`status`、`attempts`、`next_attempt_at`
- **device_tokens**：`user_id`、`expo_push_token`、`platform`、`last_seen_at`
- **audit_logs**：`actor_user_id`、`org_id`、`action`、`target_type`、`target_id`、`diff jsonb`、`ip`、`created_at`
- **platform_settings**：交易規則（平台費率、預設保留時間）— 修改需 admin + 稽核
- **favorites**：`user_id`、`target_type`、`target_id`

## 5. RLS 原則摘要

| 表 | 消費者 | 組織成員 | 平台 Admin |
|---|---|---|---|
| bookings | 只看自己的 | `booking.view_all` 看全組織；stylist 只看自己的 | 全部（經 Admin 角色）|
| locations.geo（精確座標）| 僅非私宅，或已確認預約且在揭露時間內 | 本組織 | 全部 |
| org_customers | 不可見 | `customer.view_all` / `view_own` | 全部 |
| payments | 自己的 | `finance.view_*` | 全部 |
| verification_documents | 不可見 | 不可見（上傳後即不可讀）| 僅 admin |
| booking_allocations | 不直接讀；透過 `get_available_slots()` 取得空檔 | 本組織 | 全部 |

寫入：bookings / allocations / payments / refunds / memberships 的角色欄位 → **只允許 RPC/Edge Function**（表層 revoke INSERT/UPDATE from `authenticated`）。

## 6. MVP 範圍
- MVP 實作：users、consents、provider_profiles、organizations(salon/solo)、locations、memberships（owner/manager/stylist/front_desk）、services、service_variants、staff_services、resources（僅 chair/room，單一需求）、shift_templates、shifts、time_blocks、availability_offers、bookings、booking_items、booking_allocations、booking_events、payments、refunds、webhook_inbox、idempotency_keys、reviews、portfolio_items、org_customers、provider_followers、notification_outbox、audit_logs。
- 延後：`chair_renter` 客戶歸屬、分段資源（洗頭台）、payouts 自動化（先依金流商報表）、ledger 完整報表、多幣別實際啟用、優惠/折扣、反向報價（指定需求）的 `quote_requests`/`quotes` 表（03-product 確定流程後設計）。
