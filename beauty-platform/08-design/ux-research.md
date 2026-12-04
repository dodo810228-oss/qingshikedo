# UI/UX 研究：模式研究、工具評估、設計流程、驗收標準

> 版本：v0.1（Phase 0）｜日期：2026-12-04｜作者：Product Design / Mobile UI-UX lead agent
> 適用：單一 App 雙角色（消費者模式／業者模式），業者端 Mobile Only。
> 證據標記（依 charter §25–26）：
> - **【事實】** 已由官方文件／官方發布驗證（附來源）
> - **【推論】** 有來源支持的推論
> - **【假設】** 未驗證假設，需原型測試驗證
> - **【需訪談】** 必須實地訪談店家／消費者確認
>
> 重要限制：本次研究以公開網頁、官方文件、App Store 說明為主，**未實際下載操作各競品 App**；凡描述競品畫面細節者，除非附來源，均屬【推論】或【假設】，Phase 1 前需由創辦人以實機截圖補齊「競品畫面庫」（見 §5.1）。

---

## 0. 一頁結論

1. **核心差異化畫面是「即時空檔」而非作品牆**。作品探索（IG/Pinterest 型）是入口，但成交取決於「現在/今天哪裡有空、多少錢、多遠」。首頁第一屏必須回答這三件事。
2. **借 Uber 的「時間優先」、借 Airbnb 的「信任與價格透明」、借 Pinterest 的「視覺探索」、借 Fresha/Booksy 的「服務→時段→確認」三步預約、借 Hot Pepper Beauty 的「篩選密度與優惠券思維」、借 minimo 的「指名個人設計師 + 事前訊息」、借小雞上工/Airbnb 的「單一 App 雙角色切換」**。
3. **要避免**：Instagram 式無限滑動造成決策癱瘓、Hot Pepper 式資訊過載與文字牆、Uber 式「價格浮動」（美業信任脆弱）、Fresha 式把業者後台塞進手機的密集表格。
4. **工具建議**：Figma（設計源頭）+ Figma MCP（設計→程式碼上下文）為主幹；Claude Code 端採 Anthropic `frontend-design` skill 作為 HTML 原型風格守則、`mobile-app-design` / `swiftui-app-design` plugin（本環境已有）做 HIG review；**Maestro**（含官方 MCP）做 E2E + 多尺寸截圖；視框架擇一做元件快照（Flutter → Alchemist golden；RN/Expo → Storybook + Chromatic 或 Maestro 截圖 diff）。「UI UX Pro Max」skill 僅作靈感參考，不作設計決策來源（理由見 §3）。
5. **驗收**：每個核心畫面需交付 5 種狀態 × 3 尺寸 × 淺/深色（深色見 design-system 立場）× 最大字級的截圖矩陣，並由創辦人實機操作確認。

---

## 1. 參考產品：各自值得學什麼

| 產品 | 核心可借鏡 | 要避免 | 證據 |
|---|---|---|---|
| **Uber** | 「目的 → 時間 → 確認」極短路徑；地圖+底部抽屜（bottom sheet）；即時狀態追蹤；一次付款設定、之後無感付款 | 動態加價（surge）在美業會破壞信任；過度以地圖為主（美業決策主因是作品與時段，不是距離） | 【推論】公開產品認知 |
| **Airbnb** | 分類列（category bar）+大圖卡片；總價透明（含費用顯示）；評價拆解維度；Menu 內一鍵切換「旅行 / 接待」模式；房東端獨立的 Today 首頁 | 篩選器過多一次全展開；搜尋輸入表單式（地點/日期/人數）對「臨時想去」太慢 | 【事實】2024 夏季發布「A shortcut from hosting to traveling」位於 Menu 分頁一鍵切換（[Airbnb 2024 Summer Release](https://www.airbnb.com/release/host/2024-summer)）；2025 改版擴展至 Services（[Airbnb News](https://news.airbnb.com/product-releases/airbnb-2025-summer-release/)） |
| **Pinterest** | 瀑布流作品探索；「相似作品」延伸；收藏板（Board）＝消費者的「想做的造型」清單；以圖搜圖 | 瀑布流沒有價格與可預約資訊會變成純娛樂；廣告混入作品 | 【推論】 |
| **Instagram** | 作品格狀頁（Grid）＝設計師作品集的心智模型；限時動態＝業者發布「今日空檔」的潛在形式；單手拇指操作 | 無限滑動、Reels 式全螢幕自動播放耗流量且難比較；按讚數成為社會壓力 | 【推論】 |
| **Fresha** | 消費者端：服務清單 → 選人員 → 時段 → 付款確認；預約即確認；付款政策（訂金/卡片擔保）在下單時清楚說明；Marketplace 新客才抽成 | 業者端功能過多（偏桌機思維）；我們必須 Mobile Only | 【事實】即時確認與付款政策（[Fresha Marketplace](https://www.fresha.com/for-business/features/marketplace)、[Payment policy](https://www.fresha.com/help-center/knowledge-base/payments/613-payment-policy-overview)） |
| **Booksy** | 消費端「選服務 → 看空檔 → 秒鎖定」；被普遍認為 client-side 易用 | Boost 付費曝光讓排序不透明 | 【事實/引述】官方行銷頁「pick a service, view open slots, and lock in your spot in seconds」（[Booksy](https://biz.booksy.com/features/customer-app)）；易用性評價來自第三方比較文（[Pabau](https://pabau.com/blog/fresha-vs-booksy/)），可信度中 |
| **minimo** | 以「個人設計師」為主角而非店；設計師頁含作品、擅長、年資、評價、收藏數；預約前可與設計師訊息溝通 | 訊息溝通若無結構，會回到 LINE 詢價地獄（業者痛點） | 【事實】App Store 說明與評測站（[App Store JP](https://apps.apple.com/jp/app/id719858778)）；空檔 UI 細節未查到【需實機】 |
| **Hot Pepper Beauty** | 篩選維度完整（地區、站點、價格、優惠券、指名）；優惠券＝價格錨點；營業時間外也可預約 | 資訊密度過高、文字牆、廣告感強；版型偏 2010 年代 | 【事實】可線上查空位並預約（[matcha-jp](https://matcha-jp.com/jp/9969)）；「今日空位」篩選細節未查到【需實機】 |
| **小雞上工** | 台灣使用者熟悉「同一 App 既是雇主也是打工者」；快速建檔（官方宣稱一分鐘履歷） | 角色切換 UI 細節**未查到公開資料** | 【事實】一分鐘快建履歷（[數位時代](https://www.bnext.com.tw/article/49446/app-fast-safety-job-title-matchmaking)）；切換 UI【需實機】 |

---

## 2. 各畫面類型：模式研究、借鏡、避免

### 2.1 首頁（消費者）
- **借鏡**：Uber 首頁的「下一步是什麼」單一主問題；Airbnb 分類列；Booksy「附近可約」。
- **建議結構**：①「現在／今天／這週」時間切換 chip（預設「今天」）②服務類別列（洗髮、剪髮、美甲、美睫、染燙、護膚…以圖示+文字，非粉紅插畫）③「今天還有空」橫向卡片（每卡顯示：作品主圖、最早可約時間、起價、距離、評分）④「再約一次」（回訪用戶）⑤作品探索入口。
- **避免**：首頁 Banner 輪播（AI 模板感 + 廣告感）；首屏放超過 2 種卡片樣式；用愛心/蝴蝶結等過度女性化裝飾。
- 【假設】「今天」預設比「現在」好：臨時需求多為 1–6 小時內，需原型測試。

### 2.2 地圖搜尋
- **借鏡**：Airbnb/Uber 的「地圖 + 可拖曳 bottom sheet（三段：收合/半展/全展）」；地圖標記直接顯示「最早可約時間」而不是價格（我們的差異）。
- **規則**：列表為預設、地圖為切換（美業決策以作品/時段為主）；標記聚合（cluster）；私宅工作室只顯示**約略區域圓圈**，不顯示精確點位（charter §6 隱私）。
- **避免**：地圖全螢幕無列表；標記上同時塞價格+評分+時間。

### 2.3 空檔（Availability）顯示
- **借鏡**：Booksy/通用最佳實務——先顯示「最早可約」，再按上午/下午/晚上分組（[Appy Pie booking UX](https://www.appypie.com/blog/booking-app-ux-patterns)，可信度中）；日期列顯示「有空的天」才可點。
- **規則**：
  - 時段 chip 最小 44×44pt（iOS）/48×48dp（Android）。
  - 每個時段需區分「即時確認 ⚡」vs「需店家確認 ⏳」（charter §11–12）——用圖示+文字，不只靠顏色。
  - 顯示「資料更新於 X 分鐘前」或即時鎖定（hold）倒數，建立空檔準確性信任。
  - 設計師未指定時提供「不指定，最早的人」。
- **避免**：顯示整天所有灰掉的時段（雜訊）；月曆格狀作為預設（臨時需求用不到月曆）。

### 2.4 作品探索（Portfolio feed）
- **借鏡**：Pinterest 瀑布流 + Instagram 作品格；長按預覽；「找類似風格」。
- **差異化規則**：每張作品卡底部固定一行「設計師名 · 起價 · 最早可約」→ 作品即入口，點入作品頁有「約這個造型」主按鈕（帶入服務與參考圖）。
- **避免**：按讚數顯示（改用私人收藏）；影片自動播放預設開啟；未經同意的前後對比照（法規與信任，見 06-legal-risk）。

### 2.5 設計師頁（Stylist page）
- **借鏡**：minimo 個人頁（擅長、年資、作品、評價、收藏）；Airbnb 房東頁信任徽章；IG 個人頁格狀。
- **結構**：頭像+姓名+驗證徽章（身分已驗證/地點已驗證）→ 3 個關鍵數字（評分、完成預約數、回覆時間）→ 主 CTA「查看空檔」黏底 → 作品格 → 服務價目 → 評價 → 所屬店家（可多個）→ 工作地點（私宅只顯示區域）。
- **避免**：讓「私訊」成為主 CTA（會導向詢價而非預約）；私訊次要且有結構化模板（上傳參考圖 + 選服務）。

### 2.6 店家頁（Salon page）
- **借鏡**：Fresha 店家頁（照片、服務、團隊、評價、營業時間、地圖）。
- **規則**：團隊成員橫向頭像可篩選該店空檔；店內設計師連到其**個人帳號**頁（charter §6：個人帳號獨立存在）。
- **避免**：頂部大 Hero 輪播；把營業資訊放在首屏占位。

### 2.7 預約與付款
- **借鏡**：Fresha「付款完成即確認、餘款到店付」；Airbnb 總價透明；Uber 一次設定、之後無感。
- **目標**：從選時段到確認 ≤ 60–90 秒（業界基準，[Rework](https://resources.rework.com/libraries/beauty-center-growth/online-booking-optimization)，二手引用、可信度中）；我們內部目標：回訪用戶 ≤ 30 秒、首次 ≤ 90 秒（含註冊）。
- **規則**：單頁確認（服務、人、時間、地點、總價、訂金/取消規則摘要、付款方式）；Apple Pay / Google Pay / LINE Pay 等以**金流商串接**（不自行保管資金，見 06-legal-risk 與 07-tech）；取消規則以「X 小時前免費取消」白話呈現。
- **避免**：多步驟 wizard 每頁只一個欄位；到最後一步才揭露訂金；強迫註冊才看得到空檔。

### 2.8 消費者 Onboarding
- **借鏡**：Airbnb/Uber「先逛後登入」；Sign in with Apple / Google / LINE（台灣普及）。
- **規則**：首次開啟不擋登入；位置權限在使用者點「附近」時才請求（情境式權限）；通知權限在**第一次預約成功後**才請求（提醒到店）。
- **避免**：3–5 頁說明輪播；開場一次要所有權限。

### 2.9 業者申請（Provider application）
- **目標**：現場 ≤10 分鐘（不含人工審核，charter §20）。
- **借鏡**：小雞上工「一分鐘履歷」心智；Airbnb 房源建立的分段進度條與「稍後完成」。
- **規則**：拍照即建檔（作品 3 張即可上線）、服務用**模板**（類別預設價格帶可改）、營業時間用「每週模板 + 例外」、身分驗證可上線後 48 小時內補件（審核狀態清楚）。逐步秒數見 information-architecture.md §5。
- **避免**：長表單一次填完；上線前強制填完整價目表。

### 2.10 角色切換
- **借鏡**：Airbnb Menu 一鍵切換（【事實】）；小雞上工雙角色（【需實機】確認位置）。
- **建議**：①「我的」分頁頂部固定切換卡（「切換到業者模式」）；②業者模式「更多」分頁同位置「切回消費者」；③切換有 300ms 過場 + 不同導覽列配色強調，避免誤以為還在同一模式；④不重新登入（charter §5）；⑤擁有多身分者（店主+獨立設計師）切換後先選「以哪個身分經營」。
- **避免**：把切換放在 Tab bar（佔用寶貴位置）；搖一搖等隱藏手勢。

### 2.11 業者行事曆
- **借鏡**：Fresha / Booksy 日視圖（時間軸 + 預約色塊）；Google Calendar 拖曳。
- **Mobile Only 規則**：預設「今日」日視圖（時間軸垂直）；週視圖只顯示密度（熱度條）而非全部細節；空白時段直接長按 →「釋出為可約」或「封鎖」；拖曳改時間需二次確認並通知客人。
- **避免**：桌機式週格線塞滿手機螢幕。

### 2.12 通知
- **規則**：分三級——①行動必要（新預約待確認、客人遲到、取消）→ Push + App 內徽章；②資訊（評價、付款入帳）→ App 內；③行銷 → 預設關閉、需同意。業者待確認請求 Push 可直接「接受/婉拒」（iOS Notification actions / Android action buttons）→ 支援 ≤3 tap 接單。
- **避免**：一天多次行銷推播；通知中顯示客人完整電話等個資。

---

## 3. Claude Code UI/UX Skills / MCP / 工具評估

> 評估日期：2026-12-04。**未安裝任何工具**。權限欄位描述其需要的存取範圍。

| 工具 | 類型 | 存在/來源 | 維護 | 授權 | 權限/風險 | 建議 |
|---|---|---|---|---|---|---|
| **Anthropic `frontend-design` skill** | Claude Skill | 【事實】`anthropics/skills` repo `skills/frontend-design/SKILL.md`（[mcpservers.org 索引](https://mcpservers.org/agent-skills/anthropic/frontend-design)、[skills.sh](https://www.skills.sh/anthropics/claude-code/frontend-design)） | Anthropic 官方 | Apache-2.0（LICENSE.txt 在 skill 資料夾內；第三方來源轉述，Phase 1 前直接讀檔確認） | 純指示文字，無網路/無執行檔；低風險 | **採用**：HTML 原型與行銷頁時避免「AI 模板感」的風格守則。注意它偏 Web 前端，非行動原生。 |
| **UI UX Pro Max** | Claude Skill + CLI | 【事實】`github.com/nextlevelbuilder/ui-ux-pro-max-skill`（[GitHub](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)） | 社群活躍；版本快速迭代，各來源功能數不一致（風格 57/79、色票 95/97） | MIT | 含 Python 搜尋腳本與 CLI（`uipro init`）；會執行本機程式碼 → 需先審程式碼；大量鏡像/分支存在，須只用官方 repo | **僅作靈感參考，不作決策來源**：其預設風格庫是通用模板集合，正是 charter 禁止的「AI 模板感」來源之一。可在 Phase 1 以唯讀方式查色票/字型配對。 |
| **`mobile-app-design` / `swiftui-app-design` plugins** | Claude Skills（本環境已列） | 【事實】本 session 可用（ios-review、ios-flows、ios-screens 等）；其 UXKIN 參考庫 MCP 本次連線失敗（proxy 403） | 未知（第三方 plugin） | 未查證 | 參考庫需外部連線 | **採用於 review 階段**：每個畫面以 `ios-review` 做 HIG/觸控/Dynamic Type/狀態檢查清單。Android 端仍需另以 M3 檢查清單補。 |
| **Figma MCP Server（Remote）** | MCP | 【事實】官方 `https://mcp.figma.com/mcp`，`claude mcp add --transport http figma …`（[Figma Dev Docs](https://developers.figma.com/docs/figma-mcp-server/remote-server-installation)、[Help Center](https://help.figma.com/hc/en-us/articles/35281350665623)） | Figma 官方，持續更新；另有官方 Claude Code plugin（含 Agent Skills） | 商業服務（Figma ToS） | OAuth 讀取設計檔；**限額**：Starter / View / Collab 席位每月 6 次 tool call；Dev/Full 席位（Professional 等）每日 200 次 + 每分鐘上限（[Rate limits](https://developers.figma.com/docs/figma-mcp-server/rate-limits-access/)）。社群回報升級席位後限額未更新等問題 | **建議 Phase 1 採用**，但需付費 Dev 或 Full 席位（Phase 0 不得建立付費帳號 → 待創辦人核准；價格未查證）。替代：免費方案手動匯出 token JSON。 |
| **Figma Desktop MCP（Dev Mode MCP）** | MCP（本機） | 【事實】需 Dev/Full 付費席位，官方建議多數用戶改用 Remote | 官方 | 同上 | 本機桌面 App | 不建議（Remote 已涵蓋）。 |
| **Maestro + Maestro MCP** | E2E 測試 / MCP | 【事實】`mobile-dev-inc/maestro`；MCP 內建於 CLI，工具含 `take_screenshot`、`inspect_screen`、`run`、`list_devices`（[Maestro docs](https://docs.maestro.dev/get-started/maestro-mcp)、[maestro.dev/mcp](https://maestro.dev/mcp)） | 官方活躍 | 開源（CLI 為 Apache-2.0【推論，需確認 repo LICENSE】）；Maestro Cloud 為付費 | 需 Java 17+、控制本機模擬器/實機；安裝腳本 `curl | bash`（需審） | **強烈建議**：跨 iOS/Android/Flutter/RN 的流程測試與多尺寸截圖，YAML 易讀，創辦人可看懂。避免使用名稱相似的社群版 MCP（luxury-labs、slapglif 等）。 |
| **Expo MCP Server** | MCP（若選 RN/Expo） | 【事實】`https://mcp.expo.dev/mcp` 或 `claude plugin install expo@claude-plugins-official`；截圖/UI 自動化需 SDK 54+ 與 dev server；免費方案有月額度（[Expo docs](https://docs.expo.dev/eas/ai/mcp)） | 官方 | 商業服務（EAS） | OAuth Expo 帳號 | 若 07-tech 選 Expo → 採用。 |
| **Dart & Flutter MCP Server** | MCP（若選 Flutter） | 【事實】官方 `dart mcp-server`（Dart 3.9+），含 `get_widget_tree` 等 widget inspector 工具；**官方標示 experimental**（[Flutter docs](https://docs.flutter.dev/ai/mcp-server)） | Dart 團隊 | BSD-3【推論，Dart 慣例】 | 本機 stdio、連接執行中 App | 若選 Flutter → 採用，但接受 experimental 風險。 |
| **swift-snapshot-testing** | 快照測試（原生 iOS） | 【事實】pointfreeco，MIT（[README](https://cdn.jsdelivr.net/gh/pointfreeco/swift-snapshot-testing@main/README.md)） | 活躍 | MIT | 無 | 僅原生 SwiftUI 時採用；跨平台框架不適用。 |
| **Alchemist（Flutter golden）** | 快照測試 | 【事實】Very Good Ventures + Betterment，MIT（[pub.dev](https://pub.dev/packages/alchemist)）；golden_toolkit 已於 2024-09 停止維護 | 活躍 | MIT | 無 | 選 Flutter 時採用：元件 × 主題 × 字級矩陣。 |
| **Roborazzi**（Android/Compose 截圖） | 快照測試 | 本次搜尋**未能驗證**來源 | — | — | — | 僅原生 Android 時再評估；目前不列入。 |
| **Chromatic / Percy / Applitools** | 視覺回歸 SaaS | 【事實】Chromatic 綁 Storybook、偏元件層；App Percy 真機截圖，付費方案起價約 US$599/月（第三方引述）（[Percy blog](https://percy.io/blog/best-mobile-visual-testing-tools)、[DEV](https://dev.to/drizzdev/mobile-visual-regression-testing-in-2026-why-vision-ai-catches-what-script-based-tools-miss-2bfm)） | 商業 | 商業 | 上傳截圖至第三方雲 → 不可含真實客戶個資 | **MVP 不採用**（成本不符 ≤NT$10 萬）；以 Maestro 截圖 + 開源 diff（框架內 golden）替代。 |

**結論**：MVP 期採「Figma（設計）→ token JSON → 程式碼主題」+「Maestro（流程+截圖）」+「框架原生 golden/快照測試」+「Claude Code review skills」。付費 SaaS 視覺回歸延後至有 2 名以上開發者時再評估。

---

## 4. 推薦設計流程（單人 + AI）

```
① 研究與定義（本文件）
   └→ ② 資訊架構 + 線框（IA 文件 / wireframes.html）
        └→ ③ 三種視覺方向 → 創辦人 + 5 位目標使用者偏好測試（各 5 分鐘，見 §6.3）
             └→ ④ Design System v1（Figma Variables = tokens 單一真相來源）
                  └→ ⑤ 核心畫面高保真（Figma，含 5 種狀態）
                       └→ ⑥ 可點擊原型 → 可用性測試（店家 5 人 + 消費者 5 人）
                            └→ ⑦ token 匯出 JSON → 程式碼主題（Figma MCP 輔助）
                                 └→ ⑧ 元件快照測試 + Maestro 流程截圖矩陣
                                      └→ ⑨ Claude review skill 檢查 + 創辦人實機驗收
```

- **單一真相來源**：tokens 在 Figma Variables 定義，匯出 JSON（W3C Design Tokens 格式）進 repo；程式碼不得出現寫死色碼（lint 規則）。
- **AI 使用邊界**：AI 可產生元件程式碼、變體、文案草稿、狀態畫面；**不得**自行決定品牌色、價格/訂金/取消規則文案（charter §21）。
- **每週節奏（Phase 1 建議）**：週一定義 → 週三原型 → 週五實機測試 + 截圖審查。

---

## 5. UI 品質驗收標準

### 5.1 「非 AI 模板感」檢核（可操作化）
| # | 檢核項 | 不合格例子 |
|---|---|---|
| Q1 | 不使用紫藍漸層、玻璃擬態大面積、發光陰影 | 典型 AI landing page 漸層 |
| Q2 | 不使用通用 3D 插畫人物、emoji 當圖示 | 空狀態放卡通人 |
| Q3 | 字級層級 ≤ 6 級，全部來自 token | 任意 15px / 17px 混用 |
| Q4 | 每屏主 CTA 只有 1 個 | 兩個同權重填色按鈕 |
| Q5 | 圖片為真實作品／真實店家，比例統一（4:5 作品、1:1 頭像） | 圖庫照片、比例混亂 |
| Q6 | 圓角、陰影只來自 token（最多 3 級 elevation） | 每卡不同圓角 |
| Q7 | 文案是台灣日常繁中口吻，非直譯 | 「立即開始您的美麗旅程」 |
| Q8 | 與競品畫面庫並排比較時，創辦人能說出 3 個差異 | — |

### 5.2 平台規範與無障礙（強制）
- 觸控目標 ≥ 44×44pt（iOS）/ 48×48dp（Android）。
- 文字對比 ≥ 4.5:1（一般）、≥ 3:1（≥ 18pt 或 14pt 粗體、圖示與控制項邊框）。
- Dynamic Type / Android 字體縮放到 200% 時不截斷關鍵資訊（價格、時間、按鈕），版面可改直排。
- VoiceOver / TalkBack：所有圖示按鈕有標籤；時段 chip 讀出「下午 2 點 30 分，可即時確認」。
- 不只用顏色傳達狀態（即時/待確認、可約/已滿）。
- 支援「減少動態效果」設定。
- 返回手勢：iOS 邊緣滑動、Android 系統返回鍵皆正確。

### 5.3 完整狀態矩陣（每個資料畫面）
Loading（Skeleton，> 300ms 才顯示）／Empty（有下一步行動）／Error（白話原因 + 重試）／Success（確認回饋 + 觸覺）／Partial（部分資料載入失敗）／Offline（業者端必須：今日預約可離線查看）。

### 5.4 效能體感
- 冷啟動到首頁可互動 ≤ 2.5 秒（中階 Android，4G）。
- 列表滑動 60fps；圖片漸進載入、有佔位色。
- 時段點選到鎖定回應 ≤ 500ms（否則顯示進度）。

### 5.5 任務成功指標（可用性測試）
| 任務 | 目標 |
|---|---|
| 消費者：找到今天 3 小時內可剪髮並完成預約 | 首次 ≤ 90 秒、成功率 ≥ 80% |
| 消費者：從作品進入並預約該設計師 | ≤ 4 次點擊到時段頁 |
| 業者：現場完成上架 | ≤ 10 分鐘（中位數），無需協助比例 ≥ 70% |
| 業者：接受一筆待確認預約 | ≤ 3 tap |
| 業者：釋出一個空檔 | 1 tap（+ 1 次復原機會） |
| 業者：上傳一張作品 | ≤ 30 秒 |
| SUS 分數 | ≥ 75 |

---

## 6. 視覺與可用性測試策略

### 6.1 截圖矩陣（Maestro 產出）
- **裝置尺寸（最低集）**：iPhone SE（3rd，4.7"，最小）、iPhone 16/17（6.1"）、iPhone Pro Max（6.9"）、Android 小（~360dp 寬）、Android Pixel 中、Android 大/摺疊（展開態只檢查不崩版）。
- **變因**：淺色 / 深色（若 MVP 支援）、預設字級 / 最大字級、繁中長字串（店名 20 字）、網路慢。
- **產出**：每個核心畫面 × 每狀態 一張圖，命名 `screen_state_device_theme_font.png`，存 repo 供 PR 比對。

### 6.2 元件快照（golden）
- 所有 Design System 元件 × 變體 × 主題 × 字級，CI 中自動比對；差異需人工批准。

### 6.3 偏好測試（視覺方向）
- 對象：新竹 18–40 歲消費者 5 人（含男性至少 2 人，驗證「不過度女性化」）、業者 5 人（含男性理髮師）。
- 方法：三方向同一畫面並排 → 5 秒第一印象（形容詞）→ 信任度 1–5 → 「你會用這個預約嗎」。【需訪談】
- **Phase 0 限制**：不得聯絡店家（charter §29）→ 此測試排入 Phase 1。

### 6.4 可用性測試
- 每輪 5+5 人，可點擊原型；觀察、放聲思考；記錄 §5.5 指標。
- 業者測試必須在**真實店內情境**（站著、單手、有客人在旁）進行。【需訪談】

### 6.5 驗收流程（每個 Release）
1. 自動：快照測試通過、Maestro 流程通過、無障礙 lint 通過。
2. AI review：`ios-review` 類 skill 產出問題清單，P0/P1 修完。
3. 人工：創辦人用自己手機（iOS + 一台 Android）走完 §5.5 任務，簽核。

---

## 來源
- [Airbnb 2024 Summer Release（Host）](https://www.airbnb.com/release/host/2024-summer)
- [Airbnb 2025 Summer Release](https://news.airbnb.com/product-releases/airbnb-2025-summer-release/)
- [Fresha Marketplace](https://www.fresha.com/for-business/features/marketplace)、[Fresha Payment policy](https://www.fresha.com/help-center/knowledge-base/payments/613-payment-policy-overview)
- [Booksy customer app](https://biz.booksy.com/features/customer-app)、[Pabau: Fresha vs Booksy](https://pabau.com/blog/fresha-vs-booksy/)
- [minimo App Store（JP）](https://apps.apple.com/jp/app/id719858778)
- [Hot Pepper Beauty 使用說明（matcha-jp）](https://matcha-jp.com/jp/9969)
- [小雞上工（數位時代）](https://www.bnext.com.tw/article/49446/app-fast-safety-job-title-matchmaking)
- [Rework: Online booking optimization](https://resources.rework.com/libraries/beauty-center-growth/online-booking-optimization)、[Appy Pie: Booking app UX patterns](https://www.appypie.com/blog/booking-app-ux-patterns)
- [UI UX Pro Max（GitHub）](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)
- [Anthropic frontend-design skill（索引）](https://mcpservers.org/agent-skills/anthropic/frontend-design)
- [Figma MCP remote installation](https://developers.figma.com/docs/figma-mcp-server/remote-server-installation)、[Figma MCP rate limits](https://developers.figma.com/docs/figma-mcp-server/rate-limits-access/)、[Figma Help](https://help.figma.com/hc/en-us/articles/35281350665623)
- [Maestro MCP docs](https://docs.maestro.dev/get-started/maestro-mcp)、[maestro.dev/mcp](https://maestro.dev/mcp)
- [Expo MCP docs](https://docs.expo.dev/eas/ai/mcp)
- [Dart & Flutter MCP server](https://docs.flutter.dev/ai/mcp-server)
- [swift-snapshot-testing README](https://cdn.jsdelivr.net/gh/pointfreeco/swift-snapshot-testing@main/README.md)、[Alchemist](https://pub.dev/packages/alchemist)
- [Percy: mobile visual testing tools](https://percy.io/blog/best-mobile-visual-testing-tools)、[DEV: mobile visual regression 2026](https://dev.to/drizzdev/mobile-visual-regression-testing-in-2026-why-vision-ai-catches-what-script-based-tools-miss-2bfm)
