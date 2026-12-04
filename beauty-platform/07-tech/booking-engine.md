# 即時預約引擎設計（Phase 0）

> 版本：v0.1｜日期：2026-12-04｜狀態：草案
> 相關：[`architecture.md`](./architecture.md)、[`data-model.md`](./data-model.md)
> 核心承諾：**同一位設計師、同一個資源，在同一時間只會有一筆有效預約——由資料庫保證，不靠程式小心。**

## 0. 一頁摘要

| 問題 | 設計 | MVP? |
|---|---|---|
| 即時確認 vs 待確認 | 依「服務類型 × 設計師新鮮度/可靠度」動態決定 | ✅ |
| 空檔計算 | Postgres 函式：班表 − 已占用 − 封鎖時間，含 buffer 與資源檢查（multirange 運算）| ✅ |
| 防重複預約 | `booking_allocations` + `tstzrange` + `btree_gist` exclusion constraint，以「人」與「資源」為鍵 | ✅ |
| 暫時保留 | hold 列也在同一張表、有 TTL；過期在下一次寫入時與每分鐘排程清除 | ✅ |
| 付款失敗 | hold 到期自動釋放；晚到的付款成功 → 嘗試重新占位，失敗自動退款 | ✅（若 MVP 啟用訂金）|
| 冪等 | 客戶端 `client_request_id`、`idempotency_keys` 表、`webhook_inbox` 唯一鍵、條件式狀態轉移 | ✅ |
| 空檔新鮮度 | 新鮮度分數衰減、每日一鍵確認、釋出空檔自動到期 | ✅（簡版）|
| 一鍵釋出空檔 | 業者首頁按鈕 → 建立 `availability_offers` | ✅ |
| 現場客 | 「快速登記」與「忙碌中」按鈕；弱網路排隊重送；衝突提示 | ✅（線上優先，非完整離線同步）|
| Google 行事曆 | MVP：寫入手機行事曆 + ICS 訂閱；長期：Google Calendar API 雙向 | 部分 |
| LINE | LINE Login + Messaging API 關鍵通知（控量）| ✅ |
| 可靠度分數 | 接單率、回覆時間、業者取消、空檔不實；低分自動降為待確認 | ✅（簡版）|

---

## 1. 預約模式：即時確認 vs 待確認

### 1.1 依服務類型的預設

| 服務類型 | 預設模式 | 理由 |
|---|---|---|
| 洗髮、洗吹、剪髮（標準）、單色凝膠、手部保養、修眉 | **即時確認** | 時長固定、規格標準、最符合「臨時變美」情境 |
| 染髮、燙髮、結構式護髮 | 即時確認（但需選「長度」variant）；若需評估髮況 → 待確認 | 時長受髮長/髮況影響 |
| 美甲造型（設計款）、接睫毛（款式多）| 即時確認 + 參考圖上傳；或待確認 | 時長差異大 |
| 報價型（`price_type = quote`）、新娘造型、指定需求 | **強制待確認** | 需要業者先看需求 |
| 獨立設計師私宅工作室 | 首 N 筆（例 3 筆）**強制待確認** | 安全與雙方信任（私宅安全，專案總指令 §17）|

### 1.2 動態降級（關鍵設計）
即時確認不是業者勾一個選項就永遠有效。**系統依新鮮度與可靠度決定是否允許即時確認**（§9、§10）：
- `instant_eligible = freshness_score ≥ 0.6 AND reliability_score ≥ 70 AND schedule_confirmed_at 在 7 天內`
- 不符合時，該設計師的空檔在消費者端顯示為「需店家確認，通常 X 分鐘內回覆」。
- 消費者端搜尋「現在有空」預設只顯示 instant 空檔（最符合核心承諾）。

### 1.3 待確認（request-to-book）規則
- 送出請求時**同樣占位**（allocation `is_blocking = true`，帶 `expires_at`），避免兩人同時請求同一時段、業者接受後才發現衝突。
- 回覆期限：`request_expires_at = LEAST(now() + 30 分鐘（營業中）/ 下次營業開始 + 30 分鐘（非營業時間）, starts_at − 2 小時)`。【假設：數值待 03-product 驗證】
- 逾期未回覆 → `expired`，自動釋放、通知消費者並推薦其他有空的設計師；計入業者可靠度。

---

## 2. 預約狀態機

```mermaid
stateDiagram-v2
  [*] --> held: 建立保留（需付訂金）
  [*] --> requested: 送出待確認請求
  [*] --> confirmed: 即時確認且免訂金（單一交易）
  held --> confirmed: 付款成功 (webhook)
  held --> expired: TTL 到期 / 付款失敗
  held --> cancelled_by_consumer: 消費者放棄
  requested --> confirmed: 業者接受（免訂金）
  requested --> awaiting_payment: 業者接受（需訂金）
  awaiting_payment --> confirmed: 付款成功
  awaiting_payment --> expired: 付款逾時
  requested --> declined: 業者婉拒
  requested --> expired: 業者逾時未回覆
  confirmed --> checked_in: 報到
  confirmed --> cancelled_by_consumer
  confirmed --> cancelled_by_provider
  confirmed --> no_show: 開始後 N 分鐘未到（業者標記）
  checked_in --> completed: 服務完成
  completed --> [*]
  expired --> [*]
  declined --> [*]
  cancelled_by_consumer --> [*]
  cancelled_by_provider --> [*]
  no_show --> [*]
```

- **占位狀態**（allocation `is_blocking = true`）：`held`、`requested`、`awaiting_payment`、`confirmed`、`checked_in`。
- 所有轉移只透過 RPC `transition_booking(booking_id, to_status, expected_version, reason)`：
  `UPDATE bookings SET status = $to, version = version + 1 WHERE id = $id AND status = ANY($allowed_from) AND version = $expected_version` — 影響 0 列即回傳衝突；同一交易內同步更新 allocations 與寫入 `booking_events`、`notification_outbox`。
- 現場客（walk-in）直接建立為 `checked_in`（或 `confirmed`），`source = 'walk_in'`。
- 改期（reschedule）＝在同一交易內「新 allocation 插入成功 → 舊 allocation 釋放」，失敗則原預約不變。

---

## 3. 空檔計算

### 3.1 公式
```
某設計師在某分店某日的可預約起點 =
  { s | [s − buffer_before, s + duration + buffer_after) ⊆
        ( 班表 shifts ∩ 分店營業時間
          − 有效 allocations（含他店的！以 provider_profile_id 查）
          − time_blocks（休假/休息/外部行事曆/現場忙碌） )
     且 s ≥ now() + min_lead_time
     且 s 對齊 slot_granularity（15 分鐘）
     且 存在一個所需類型的 resource 在該區間空閒 }
```

### 3.2 Postgres 實作草稿（使用 PG14+ multirange）

```sql
-- 概念草稿，Phase 1 實作時需加上權限檢查、參數驗證與測試
create function get_available_slots(
  p_location uuid, p_variant uuid, p_membership uuid,
  p_from timestamptz, p_to timestamptz
) returns table (slot_start timestamptz)
language sql stable security definer set search_path = public as $$
with params as (
  select v.duration_min, s.buffer_before_min bb, s.buffer_after_min ba,
         l.slot_granularity_min g, l.min_lead_time_min lead,
         m.provider_profile_id pp
  from service_variants v join services s on s.id = v.service_id
  join locations l on l.id = p_location
  join memberships m on m.id = p_membership
  where v.id = p_variant
),
win as (select tstzrange(greatest(p_from, now()), p_to) w),
shift_mr as (
  select coalesce(range_agg(sh.period * win.w), '{}'::tstzmultirange) mr
  from shifts sh, win, params
  where sh.provider_profile_id = params.pp and sh.location_id = p_location
    and sh.status = 'scheduled' and sh.period && win.w
),
busy_mr as (
  select coalesce(range_agg(b.period), '{}'::tstzmultirange) mr from (
    select a.period from booking_allocations a, win, params
     where a.provider_profile_id = params.pp and a.is_blocking
       and (a.expires_at is null or a.expires_at > now())   -- 過期 hold 視為空閒
       and a.period && win.w
    union all
    select t.period from time_blocks t, win, params
     where t.provider_profile_id = params.pp and t.period && win.w
  ) b
),
free as (select (shift_mr.mr - busy_mr.mr) mr from shift_mr, busy_mr)
select gs
from free, params, unnest(free.mr) r,
     generate_series(
       -- 向上對齊到格點（origin 為 UTC 整點，對 UTC+8 等整點時區成立）
       date_bin(make_interval(mins => params.g),
                lower(r) + make_interval(mins => params.bb + params.g) - interval '1 microsecond',
                timestamptz '2000-01-01 00:00+00'),
       upper(r) - make_interval(mins => params.duration_min + params.ba),
       make_interval(mins => params.g)) gs
where gs >= now() + make_interval(mins => params.lead)
  and (
    -- 服務不需要資源
    not exists (select 1 from service_resource_requirements q
                join service_variants v on v.service_id = q.service_id
                where v.id = p_variant)
    -- 或：至少一個所需類型的資源在 [gs-bb, gs+d+ba) 空閒
    or exists (
      select 1 from resources rs
      join service_resource_requirements q on q.resource_type = rs.resource_type
      join service_variants v on v.service_id = q.service_id and v.id = p_variant
      where rs.location_id = p_location and rs.is_active
        and not exists (
          select 1 from booking_allocations a2
          where a2.resource_id = rs.id and a2.is_blocking
            and (a2.expires_at is null or a2.expires_at > now())
            and a2.period && tstzrange(gs - make_interval(mins => params.bb),
                                       gs + make_interval(mins => params.duration_min + params.ba))))
  );
$$;
```
> 此為概念草稿（MVP 每個服務最多需要 1 種資源 × 1 個；分店營業時間交集與 `location_closures` 省略未寫），Phase 1 實作時以 pgTAP 測試覆蓋邊界：跨日、buffer 落在班表外、DST（未來市場）、班表相鄰拼接。

### 3.3 「不指定設計師」與搜尋
- 「不指定」= 對該分店所有可做此服務的 `staff_services` 成員計算後聯集，回傳時帶候選設計師。
- 「附近現在有空」搜尋：不即時對每家店算完整空檔。改由**物化表** `slot_cache(location_id, membership_id, service_category_id, next_free_start, freshness_score, geo_public)`，在班表/預約/封鎖變動時以觸發器排入重算（`pg_cron` 每分鐘處理佇列），搜尋時 PostGIS `ST_DWithin` + `next_free_start <= now()+2h` 排序。
- **空檔顯示只是「建議」，真正的保證在 §4 的寫入約束**。消費者點選時才建立 hold；若失敗即時回「剛被訂走」並推薦下一個時段。

---

## 4. 防重複預約：Exclusion Constraint

```sql
create extension if not exists btree_gist;

create table booking_allocations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id),
  provider_profile_id uuid references provider_profiles(id),
  resource_id uuid references resources(id),
  period tstzrange not null check (not isempty(period) and lower_inc(period) and not upper_inc(period)),
  is_blocking boolean not null default true,
  expires_at timestamptz,               -- hold / request 的 TTL；confirmed 後設為 null
  created_at timestamptz not null default now(),
  check (num_nonnulls(provider_profile_id, resource_id) = 1)
);

-- 同一個「人」不可同時有兩個占位（跨組織、跨分店皆適用）
alter table booking_allocations add constraint no_double_booking_person
  exclude using gist (provider_profile_id with =, period with &&)
  where (is_blocking and provider_profile_id is not null);

-- 同一個資源（椅位/包廂）不可重疊
alter table booking_allocations add constraint no_double_booking_resource
  exclude using gist (resource_id with =, period with &&)
  where (is_blocking and resource_id is not null);
```

**為什麼 `expires_at` 不直接寫進約束？** 約束條件不能用 `now()`（非 immutable）。因此過期 hold 需要被「實際」改成 `is_blocking = false`，做法有兩道：
1. **寫入時就地清除**：`create_hold()` 在插入前，於同一交易中把「與目標區間重疊且 `expires_at < now()`」的 allocation 設為 `is_blocking = false`、對應 booking 轉為 `expired`。→ 過期 hold 永遠不會擋住新預約。
2. **`pg_cron` 每分鐘清掃**：處理其他過期 hold/request，觸發通知與 slot_cache 重算。

**`create_hold` 流程（單一交易）**
1. 冪等：若 `client_request_id` 已存在且屬於同一使用者 → 直接回傳原結果。
2. 驗證：服務啟用、設計師可做此 variant、在班表內、符合提前時間、消費者同時 hold 數 ≤ 2、帳號狀態正常。
3. 就地釋放重疊的過期 hold。
4. `INSERT bookings (status='held' | 'requested' | 'confirmed')`。
5. `INSERT booking_allocations`（人 + 資源）。資源採「依序嘗試候選資源」，每次嘗試包在子交易（`BEGIN … EXCEPTION WHEN exclusion_violation`）中，第一個成功者勝出。
6. 若人或所有資源都衝突 → 拋出 `SLOT_TAKEN`（App 顯示「剛被訂走」＋下一個可用時段）。
7. 寫 `booking_events`、`notification_outbox`。

**驗收測試（Phase 1 必過）**：以 50 個並行連線同時對同一時段呼叫 `create_hold`，恰好 1 筆成功、49 筆 `SLOT_TAKEN`；跨兩個組織以同一 `provider_profile_id` 下單亦同。

---

## 5. 暫時保留（Hold）與 TTL

| 情境 | TTL【假設，待 PoC】|
|---|---|
| 需付訂金的即時預約 | 10 分鐘（金流頁面 + 3D 驗證所需）|
| 待確認請求 | 見 §1.3 |
| 業者接受後等待付款（awaiting_payment）| 30 分鐘，且不晚於開始前 2 小時 |
| 免訂金即時預約 | 無 hold，單一交易直接 `confirmed` |

- App 端顯示倒數計時；剩 2 分鐘提示。
- 一位消費者同時最多 2 個有效 hold（防止惡意占位）；同一裝置/帳號短時間大量 hold → 頻率限制與風控旗標。

---

## 6. 付款失敗與釋放

```mermaid
sequenceDiagram
  participant App
  participant RPC as Postgres RPC
  participant EF as Edge Function
  participant PG as 金流商
  App->>RPC: create_hold(client_request_id)
  RPC-->>App: booking_id, hold_expires_at
  App->>EF: create_payment(booking_id, Idempotency-Key)
  EF->>PG: 建立交易 (merchant order no = payment.id)
  PG-->>App: 付款頁 / Apple Pay / Google Pay
  PG->>EF: webhook (event_id, 簽章)
  EF->>EF: 驗簽 → INSERT webhook_inbox ON CONFLICT DO NOTHING
  EF->>RPC: apply_payment_event(payment_id, status)
  alt 付款成功且 hold 仍有效
    RPC-->>EF: booking → confirmed（allocation.expires_at = null）
  else 付款成功但 hold 已過期
    RPC->>RPC: 嘗試重新占位同一時段
    alt 成功
      RPC-->>EF: confirmed
    else 時段已被占
      RPC-->>EF: booking → expired，排入自動全額退款（idempotency_key = refund:orphan:{payment_id}）
    end
  else 付款失敗
    RPC-->>EF: hold 立即釋放（不必等 TTL），通知消費者可重試
  end
```

**對帳保險**：`pg_cron` 每 5 分鐘找出 `pending` 超過 15 分鐘的 payment，主動向金流商查詢狀態（防 webhook 遺失）。每日一次與金流商對帳報表比對，差異寫入 Admin 待辦。

**MVP 建議【推薦，待 05-finance/06-legal-risk 決定】**：Phase 1 首批上線先做「**免訂金即時確認 + 到店付款**」，把金流與代收代付的法規風險延後；訂金機制（上表流程）在 Phase 1b 依 no-show 數據與金流商合約到位後開啟。資料模型與狀態機已預留，不需改 schema。

---

## 7. 冪等（Idempotency）

| 層 | 機制 |
|---|---|
| 建立預約 | App 每次「確認預約」產生 `client_request_id`（UUID v4），重試沿用同一個；`bookings.client_request_id UNIQUE` |
| 建立付款/退款 | HTTP `Idempotency-Key` 標頭 → `idempotency_keys(key, user_id, endpoint, request_hash, response)`；同 key 不同 request_hash → 422 |
| 金流商 | 商店訂單編號＝`payment.id`（金流商端也會拒絕重複訂單號）；`UNIQUE(gateway, gateway_txn_id)` |
| Webhook | `webhook_inbox UNIQUE(gateway, event_id)`；先落地、後處理；處理失敗可重放 |
| 狀態轉移 | 條件式 UPDATE（`WHERE status = ANY(allowed_from)`）——重複事件不會重複轉移 |
| 通知 | `notification_outbox.dedupe_key UNIQUE`（例：`booking:{id}:confirmed:push`）；派送 worker at-least-once，靠 dedupe 防重送 |

---

## 8. 現場客（Walk-in）與弱網路

**不做完整離線同步**（會讓單人維護成本暴增）。採「線上優先 + 弱網路排隊重送」：

1. **「忙碌中」按鈕**：一鍵封鎖接下來 30/60/90 分鐘（`time_blocks.kind = walk_in_busy`）。請求極小，弱網路也易成功。最常見情境（客人走進來）只需按這個。
2. **「快速登記現場客」**：選服務（預設上次常用）、可選填姓名/電話 → 建立 `source = walk_in`、`status = checked_in` 的預約，自動算時長。
3. **離線時**：動作存入本地佇列（MMKV/SQLite），帶 `client_request_id`，網路恢復自動送出；UI 明確顯示「尚未同步」。
4. **衝突**：若送出時該時段已被線上預約占走（exclusion constraint 拒絕），App 立即顯示：「14:00 已有線上預約 王小姐」，提供「改期並通知」「改由其他設計師」「我會照常服務（兩位都接）」選項。選擇最後一項時會以 `time_blocks` 記錄並計入可靠度事件（不扣分，僅追蹤頻率）。
5. 為降低衝突：業者模式首頁常駐顯示「下一位線上客人」與倒數。

---

## 9. 空檔新鮮度（Freshness）

**問題**：業者忘記更新班表 → 消費者訂到不存在的空檔 → 平台信任崩潰（空檔準確性是核心，專案總指令 §12）。

### 9.1 新鮮度分數
```
freshness_score = 0.5 · e^(−Δ_schedule_confirm / 3天)
                + 0.3 · e^(−Δ_last_active / 2天)
                + 0.2 · (reliability_score / 100)
```
- `Δ_schedule_confirm`：距業者最後一次「確認班表正確」的時間。
- `Δ_last_active`：距業者最後一次開啟業者模式的時間。
- 權重與半衰期為【假設】，上線後以「預約後被業者以『其實沒空』取消的比率」校正。

### 9.2 用途
| 分數 | 消費者端呈現 |
|---|---|
| ≥ 0.6 且可靠度達標 | 即時確認、可進「現在有空」列表 |
| 0.3–0.6 | 顯示空檔但需店家確認 |
| < 0.3 | 不顯示空檔，只能「詢問可預約時間」；並推播提醒業者 |

### 9.3 保持新鮮的機制（降低業者負擔，而不是要求他們更勤勞）
1. **每日早上一鍵確認**（推播，免費）：「今天你有 3 個空檔：14:00、15:30、17:00。都正確嗎？」→ [都正確] / [調整]。按「都正確」即更新 `schedule_confirmed_at`。
2. **釋出空檔自動到期**：`availability_offers.expires_at = 開始時間 − 最短提前時間`，過期自動 `expired`，不會留下過時資料。
3. **任何業者端操作**（接受預約、登記現場客、調整班表）都會自動刷新新鮮度。
4. **未來 7 天班表未確認** → 週日晚上推播「下週班表確認」。
5. 消費者回報「到店發現沒開/沒空」→ 人工查核後計入可靠度。

---

## 10. 一鍵釋出空檔

業者首頁大按鈕「釋出空檔」：
1. 系統自動列出今天（及明天）班表中尚未被預約的空檔區間，預設全選。
2. 業者一鍵確認 → 建立 `availability_offers`，同時刷新 `schedule_confirmed_at`、`last_confirmed_at`。
3. 可選「只到幾點」「只接哪些服務」（MVP：服務限制可選，折扣不做）。
4. 被釋出的空檔在搜尋中有「剛釋出」標記與排序加權。
5. 「暫停接單」開關：一鍵把今天剩餘時間寫入 `time_blocks`，並撤回所有 open offers。

> 未來（成長期）：離峰空檔折扣、推播給收藏此店且在附近的消費者（需同意行銷推播）。

---

## 11. 業者可靠度分數

近 90 天、貝氏平滑（新業者先驗 80 分、相當於 10 筆預約的權重）【假設】：

| 指標 | 權重 | 說明 |
|---|---|---|
| 業者端取消率（confirmed 後由業者取消）| 高 | 最傷消費者信任 |
| 「空檔不實」事件（即時預約後以沒空為由取消/婉拒）| 高 | 直接衝擊核心承諾 |
| 待確認請求接受率 | 中 | |
| 回覆中位時間 | 中 | 15 分鐘內滿分 |
| 業者未到/遲到（消費者回報＋查核）| 高 | |
| 每日確認習慣 | 低 | 正向加分 |

**後果（規則透明、寫在業者條款中）**：< 70 自動降為待確認模式；< 50 搜尋降權並由營運人工聯繫；連續改善 14 天自動恢復。**分數只影響曝光與模式，不自動停權**（停權需人工審核，專案總指令 §21 精神）。

消費者端同樣有 no-show 紀錄 → 決定是否要求訂金（Phase 1b）。

---

## 12. 外部行事曆同步（Google Calendar）可行性

| 方案 | 做法 | 優點 | 缺點 | 建議 |
|---|---|---|---|---|
| A. 寫入手機行事曆 | `expo-calendar` 把確認的預約寫進業者手機的行事曆（該行事曆若是 Google/iCloud 帳號會自動同步）| 不需 OAuth、不需 Google 審核、立即 | 單向；換手機需重新授權 | **MVP** |
| B. ICS 訂閱連結 | 每位業者一個含隨機 token 的唯讀 `.ics` URL（Edge Function 產生）| 任何行事曆都能訂閱 | 單向；Google 對訂閱行事曆的刷新頻率可能長達數小時【假設】，不適合即時 | MVP 次要選項 |
| C. 讀取手機行事曆忙碌時間 | App 開啟時讀取業者選定的個人行事曆，轉成 `time_blocks (source=device_calendar)` | 不需 OAuth | 只有開 App 時才同步，背景不可靠 | 成長期，可選 |
| D. Google Calendar API 雙向 | OAuth（`calendar.events` 或 freeBusy）+ push notifications（watch channel）即時收到變更 | 真雙向、近即時 | 屬 Google「敏感範圍」需 OAuth 應用驗證【假設：敏感而非受限範圍，不需第三方安全評估，需以官方文件確認】；watch channel 需定期續訂；維運成本高 | 規模化階段 |

**結論**：MVP 做 A（+B）。很多台灣小店實際用紙本或 LINE 記事，行事曆雙向同步不是 MVP 的瓶頸，「每日一鍵確認」對空檔準確性的效益更大。

---

## 13. LINE 整合

### 13.1 LINE Login
- 免費。基於 OAuth 2.0 / OpenID Connect，可取得 `id_token`；取得 email 需另向 LINE 申請權限【需以官方文件確認】。
- 登入時加 `bot_prompt=aggressive` 可同時引導加入平台官方帳號好友 → 取得推播資格。
- **LINE Login channel 與 Messaging API channel 必須在同一個 LINE「Provider」底下**，取得的 `userId` 才會一致，才能用登入取得的 userId 發推播。
- **Supabase Auth 不內建 LINE**【假設：需以 Supabase 官方文件確認是否已支援自訂 OIDC provider】。PoC 方案：App 以 `expo-auth-session`（PKCE）取得 code → Edge Function 向 LINE 換 token、驗 `id_token` → 以 admin API 建立/連結使用者並簽發 Supabase session。**此為 Phase 1 第一週的技術 PoC 項目**。

### 13.2 Messaging API 通知
- 定價：月費方案，只有 push / multicast / broadcast / narrowcast 計入額度，reply 不計【已驗證：[LINE Messaging API pricing](https://developers.line.biz/en/docs/messaging-api/pricing/)，2026-12-04】。台灣：輕用量 NT$0（200 則/月）、中用量（3,000 則）、高用量（6,000 則，可加購）；2026-11 起價格疑似調整為 NT$1,000 / NT$1,400【第三方：[imbee](https://www.imbee.io/resource/line-official-account)、[Omnichat](https://blog.omnichat.ai/tw/line-pricing-sep2026-zh/)；未經官方確認】。
- **LINE Notify 已於 2025-03-31 停止服務**，不可採用。
- 控量策略：
  | 通知 | 管道 |
  |---|---|
  | 預約成立、業者接受/婉拒、前一天提醒 | App 推播 + LINE（使用者同意時）|
  | 開始前 2 小時提醒 | App 推播（LINE 僅在推播未授權時）|
  | 評價邀請、行銷 | 只用 App 推播 |
  | 業者端新預約 | App 推播（免費）+ Realtime；LINE 選配 |
- 單筆預約 LINE 成本上限 ≈ 2 則；100k MAU / 3 萬筆預約 → 約 6 萬則/月，成本見 architecture §4。
- 通知管道抽象化（`notification_outbox.channel`），日後可換或加 SMS/email。

### 13.3 不做的事
- 不做「在 LINE 裡完成預約」的 LIFF 全流程（MVP）。可在長期評估 LIFF 讓業者分享「預約連結」到自己的 LINE 官方帳號，作為供給端導流工具（成長期）。

---

## 14. MVP vs 長期

| 能力 | MVP（Phase 1）| 長期 |
|---|---|---|
| 預約模式 | 即時（免訂金）+ 待確認；服務類型預設 + 動態降級 | 訂金/卡片預授權、no-show 費 |
| 空檔計算 | 單一設計師 × 單一資源類型；15 分鐘格點 | 多段資源（洗頭台→椅位）、多人協作服務、套餐 |
| 搜尋 | `slot_cache` + PostGIS | 個人化排序、需求預測、動態定價 |
| 防重複 | exclusion constraint（人 + 資源）| 同左（這是永久設計）|
| hold | TTL + 就地清除 + pg_cron | 同左 |
| 金流 | 到店付款（推薦）；架構預留 | 訂金、分帳、自動撥款 |
| 新鮮度/可靠度 | 簡版公式 + 每日確認推播 | 以實際「空檔不實率」回歸校正權重 |
| 現場客 | 忙碌中按鈕 + 快速登記 + 弱網路佇列 | 完整離線模式（若數據顯示需要）|
| 行事曆 | 寫入手機行事曆 + ICS | Google Calendar 雙向 |
| LINE | Login + 關鍵通知 | LIFF 預約連結、業者官方帳號導流 |
| 等候清單 | 不做 | 「有人取消就通知我」 |

## 15. Phase 1 驗收（技術）
1. 50 並行同時段下單：恰好 1 成功（含跨組織同一設計師）。
2. hold 到期後 1 秒內即可被他人預約（就地清除驗證）。
3. 同一 webhook 重送 10 次：付款與預約狀態只轉移一次、通知只發一次。
4. 付款成功但 hold 已過期且時段被占：自動退款流程觸發且冪等。
5. RLS：pgTAP 覆蓋跨組織讀寫拒絕、離職員工（membership ended）立即失去存取。
6. 弱網路（模擬 3G/斷線）下現場客登記：恢復連線後正確同步或正確提示衝突。

## 來源（2026-12-04）
- LINE：[Messaging API pricing](https://developers.line.biz/en/docs/messaging-api/pricing/)、[訊息計算方式](https://developers.line.biz/en/tips/2026/05/28/how-to-count-messages/)、[imbee（第三方）](https://www.imbee.io/resource/line-official-account)、[Omnichat 2026 調整（第三方）](https://blog.omnichat.ai/tw/line-pricing-sep2026-zh/)
- PostgreSQL：[Range types & multirange](https://www.postgresql.org/docs/current/rangetypes.html)、[Exclusion constraints](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-EXCLUSION)、[btree_gist](https://www.postgresql.org/docs/current/btree-gist.html)
- 其餘定價來源見 [`architecture.md`](./architecture.md#來源2026-12-04-查詢)
