# Design System 規劃 v0.1 + 視覺方向 + 品牌命名方向

> 日期：2026-12-04｜狀態：Phase 0 規劃（未進入正式開發）
> 原則（charter §20）：國際商業級質感、非 AI 模板感；高級、乾淨、溫暖、**不過度女性化**；遵循 iOS HIG 與 Material 3；無障礙；完整狀態。
> 所有對比度數值皆以 WCAG 2.x 相對亮度公式實際計算（腳本計算，四捨五入至小數第二位）。

---

## 0. 設計原則（決策時的排序）

1. **時間第一**：任何畫面先回答「什麼時候有空」。
2. **作品是主角，UI 退後**：介面用中性色，色彩留給作品照片。
3. **一屏一件事**：每屏 1 個主 CTA。
4. **單手可用**：主操作在螢幕下半部（拇指熱區）。
5. **信任可見**：價格、訂金、取消規則、驗證狀態永遠不藏。
6. **原生感**：iOS 用 iOS 的元件語法，Android 用 M3 語法；品牌靠色彩、字重、圖片、文案，而不是自製怪異控制項。

---

## 1. Token 架構

三層：**Primitive（原始值）→ Semantic（語意）→ Component（元件）**。程式碼只能引用 Semantic / Component token。

```
color.clay.600 = #9A4A2C            (primitive)
color.action.primary = {clay.600}   (semantic, light)
color.action.primary = {clay.300}   (semantic, dark)
button.primary.bg = {action.primary} (component)
```
- 格式：W3C Design Tokens（JSON）；在 Figma Variables 管理（Light / Dark 兩 mode，另加「Consumer / Provider」mode 只換強調色）。
- 命名：`category.role.variant.state`，例：`color.text.secondary`、`color.surface.raised`、`color.status.instant`。

### 1.1 Semantic 色彩角色（各視覺方向填入不同值）

| Token | 用途 |
|---|---|
| `bg.canvas` | App 背景 |
| `bg.surface` / `bg.surface.raised` | 卡片 / 浮層 |
| `text.primary` / `text.secondary` / `text.disabled` | 文字 |
| `text.onAction` | 主按鈕上文字 |
| `action.primary` / `.pressed` / `.disabled` | 主操作 |
| `action.secondary` | 次要操作邊框/文字 |
| `border.subtle` / `border.strong` | 分隔線 / 輸入框 |
| `status.instant` | ⚡ 即時確認 |
| `status.pending` | ⏳ 需確認 |
| `status.success` / `warning` / `error` / `info` | 系統狀態 |
| `mode.provider.accent` | 業者模式識別色（導覽列細條、身分標題） |
| `overlay.scrim` | 遮罩 |

系統狀態色（三方向共用，白底對比已計算）：
- success `#2E7D4F`（5.05:1）、warning `#9A6400`（5.00:1）、error `#B3261E`（6.54:1）。
- **狀態一律搭配圖示 + 文字**，不只靠顏色。

### 1.2 字體（繁體中文考量）

| 平台 | 中文 | 拉丁/數字 | 說明 |
|---|---|---|---|
| iOS | **PingFang TC**（系統） | SF Pro（系統） | 使用系統字型 = 自動支援 Dynamic Type、無需打包 |
| Android | **Noto Sans CJK TC / 思源黑體**（多數裝置系統內建；部分廠牌 ROM 可能替換為自家字型【需實機】） | Roboto（系統） | 若要跨裝置一致，可打包 Noto Sans TC（SIL OFL 授權，可商用），但會增加 App 體積（變數字型為數 MB 級，需實測），且需做子集化 |
| 品牌展示（選用） | 不打包中文展示字型（體積與授權成本高） | 可選一款有授權的拉丁展示字型僅用於 Logo、大數字（營收、價格） | 品牌感主要靠字重對比與留白 |

**建議**：MVP 內文一律系統字型（PingFang TC / 系統 Noto CJK）。品牌識別放在 Logo 與數字字型。

**中文排版規則**
- 內文行高 1.5–1.6（中文比英文需要更高行高）；標題 1.3。
- 不對中文使用負字距、斜體、全大寫概念；中英混排時英數前後由系統處理，不手動加空格以外的字元。
- 價格、時間使用**等寬數字**（tabular figures：iOS `monospacedDigit()`，Android `fontFeatureSettings "tnum"`），避免倒數或列表跳動。
- 中文最小字級 12pt/12sp（11 只用於純英數標籤）。
- 標點使用全形（，。、「」），金額用「NT$ 1,000」或「$1,000」，全站一致（建議列表用「$1,000」、結帳用「NT$ 1,000」）。
- 避免一行超過 22 個中文字（閱讀寬度）。

**字級階層（6 級，對應 iOS Text Style / M3 type scale）**

| Token | iOS 對應 | Android 對應 | 尺寸/行高 (pt/sp) | 字重 |
|---|---|---|---|---|
| `type.display` | Large Title | Headline Small | 28 / 36 | Semibold |
| `type.title` | Title 2 | Title Large | 22 / 30 | Semibold |
| `type.headline` | Headline | Title Medium | 17 / 24 | Semibold |
| `type.body` | Body | Body Large | 17 / 26（Android 16 / 24） | Regular |
| `type.callout` | Subheadline | Body Medium | 15 / 22 | Regular / Medium |
| `type.caption` | Footnote | Label Medium | 13 / 18 | Regular / Medium |

全部以平台 Text Style 為基準，隨 Dynamic Type / 字體縮放等比放大。

### 1.3 間距（4/8 grid）
`space.0=0, 1=4, 2=8, 3=12, 4=16, 5=20, 6=24, 8=32, 10=40, 12=48, 16=64`
- 畫面左右邊距 16（小螢幕）/ 20（≥ 390pt 寬）。
- 卡片內距 16；列表項目最小高度 56（含觸控目標）。
- 元件間垂直節奏 8 的倍數；只有圖示與文字之間允許 4。

### 1.4 圓角
`radius.xs=6`（chip 內小標籤）、`radius.sm=10`（輸入框、時段 chip）、`radius.md=14`（卡片）、`radius.lg=20`（bottom sheet 頂角）、`radius.full`（頭像、膠囊按鈕）。
iOS 卡片建議使用連續曲率（continuous corner）。作品圖片圓角 = `radius.md`，不做過大圓角（避免「可愛」感）。

### 1.5 Elevation（最多 3 級）
| Token | 用途 | 淺色 | 深色 |
|---|---|---|---|
| `elev.0` | 平面 | 無陰影，用 `border.subtle` | 無 |
| `elev.1` | 卡片 | y2 blur8 黑 6% | 改用 surface 亮一階（不靠陰影） |
| `elev.2` | Sheet、浮動按鈕、Toast | y8 blur24 黑 12% | surface 再亮一階 + 細邊框 |
Android 端對應 M3 tonal elevation。

### 1.6 動效
| Token | 時長 | 用途 |
|---|---|---|
| `motion.instant` | 100ms | 按壓回饋、chip 選取 |
| `motion.quick` | 200ms | Toast、展開收合、tab 切換內容淡入 |
| `motion.standard` | 300ms | 頁面推入、sheet、**模式切換過場** |
| `motion.slow` | 400ms | 預約成功勾勾、首次上線慶祝（一次性） |

- Easing：標準 `cubic-bezier(0.2, 0, 0, 1)`（M3 emphasized 系）；進場 `cubic-bezier(0.05, 0.7, 0.1, 1)`；離場 `cubic-bezier(0.3, 0, 0.8, 0.15)`。iOS 優先用系統 spring（如 `.snappy` / `.smooth`）。
- 「減少動態效果」開啟時：位移改為淡入淡出、取消慶祝動畫。
- 禁止：無意義的 loading 動畫插畫、彈跳過度的 spring、視差捲動。

### 1.7 觸覺（Haptics）
| 事件 | iOS | Android |
|---|---|---|
| 選取時段 chip | `UISelectionFeedbackGenerator` | `HapticFeedbackConstants.CLOCK_TICK` / `SEGMENT_TICK` |
| 預約成功 / 接受請求 / 釋出空檔 | `.success`（Notification） | `CONFIRM` |
| 錯誤（時段被搶走、付款失敗） | `.error` | `REJECT` |
| 模式切換 | Impact `.medium` | `CONTEXT_CLICK` |
| 長按行事曆空白 | Impact `.light` | `LONG_PRESS` |
原則：只在「狀態改變」時震動，不在每次 tap 震動；尊重系統觸覺設定。

---

## 2. 元件清單（Component inventory）

| 類別 | 元件 | 變體／狀態 | 備註 |
|---|---|---|---|
| 導覽 | Tab bar（消費者 / 業者兩組） | 有徽章 | iOS 原生 TabView / M3 NavigationBar |
| | Top bar | 大標題、內嵌、透明（作品頁） | |
| | Mode banner | 業者模式細條 + 身分切換器 | |
| | Segmented control / Tabs | | 篩選「待確認/訊息」 |
| 動作 | Button | primary / secondary / tertiary / destructive；default/pressed/disabled/loading | 高度 48（iOS 50 可接受）；全寬黏底 CTA |
| | Icon button | 44/48 觸控框 | |
| | FAB（僅 Android 業者「＋作品」可選） | | iOS 用 toolbar 按鈕 |
| 選擇 | **Time slot chip** | instant ⚡ / pending ⏳ / selected / unavailable / held | 核心元件；含 a11y label |
| | Date strip | 有空/無空/選取/今天 | |
| | Filter chip、Category chip | | |
| | Toggle、Checkbox、Radio、Stepper | | |
| 輸入 | Text field、Search field、Price field（等寬數字）、OTP、Address autocomplete | error/helper | |
| 內容 | **Provider card**（橫向/直向/列表）| 含最早時段 | |
| | **Portfolio tile**（4:5）| 收藏、長按預覽 | |
| | Booking card（消費者/業者）| upcoming/pending/completed/cancelled/no-show | |
| | **Next client card**（業者）| | |
| | **Stat tile**（今日營收、待確認） | | 數字等寬 |
| | **Release slots card** | 有未開放/全開放/無空檔 | 一鍵釋出 |
| | Day timeline（業者行事曆） | booked/open/blocked/hold | |
| | Review item、Rating summary | | |
| | Price breakdown | | |
| | Verification badge | 身分/地點/證照/審核中 | |
| | Avatar、Avatar stack | | |
| 回饋 | Skeleton、Empty state、Error state、Toast（含復原）、Banner（離線/審核中）、Hold countdown | | |
| 浮層 | Bottom sheet（3 段）、Dialog、Action sheet、Photo viewer | | |
| 地圖 | Map pin（顯示最早時間）、Cluster、Privacy area circle | | |
| 流程 | Progress（onboarding x/10）、Step header | | |

每個元件文件需包含：用途、何時不用、anatomy、token 對照、狀態、a11y label 範例、iOS/Android 差異。

---

## 3. 無障礙規則（強制）

1. **對比**：內文 ≥ 4.5:1；大字（≥ 18pt 或 ≥ 14pt 粗）與 UI 元件/圖示 ≥ 3:1；禁止在照片上直接放文字，需加 scrim 並保證對比。
2. **觸控目標**：iOS ≥ 44×44pt、Android ≥ 48×48dp；相鄰目標間距 ≥ 8。
3. **Dynamic Type / 字體縮放**：支援到 iOS AX5 / Android 200%；版面在大字級時由橫排改直排；Tab bar 標籤允許只顯示圖示 + 長按放大（iOS Large Content Viewer）。
4. **螢幕閱讀器**：所有圖示按鈕有 label；時段 chip 讀為「12 月 4 日 下午 2 點 30 分，可即時確認，按兩下選取」；作品圖片需 alt（業者上傳時可自動帶服務名稱）。
5. **非顏色編碼**：⚡/⏳、可約/已滿、業者模式，皆有圖示或文字。
6. **動效**：尊重減少動態效果；無自動播放影片（或預設靜音且可停）。
7. **時間限制**：時段保留倒數需可延長一次，並以讀屏宣告剩餘時間（1 分鐘時）。
8. **表單**：錯誤訊息具體（「手機號碼少一碼」），焦點移至錯誤欄位。
9. **語言**：App 語言標記為 zh-Hant-TW，確保讀屏使用台灣發音。

---

## 4. 深色模式立場

**建議**：Token 從第一天就以 Light/Dark 雙 mode 建立；**MVP 跟隨系統支援深色模式**，但列為「若截圖矩陣未通過可延後至 v1.1」的可降級項目。
- 理由：作品照片在深色背景下表現佳；夜間（20:00 後）臨時預約情境；iOS/Android 使用者期待。
- 代價：QA 與截圖矩陣加倍。
- 規則：深色不是反轉；背景用暖黑（非 #000，OLED 拖影與刺眼）；主色在深色模式改用較亮階（見各方向）；陰影改為表面亮度階層。

---

## 5. 三個視覺方向

> 三方向共用相同 IA 與元件結構，只換 token 值、圖像與圖示風格。

### 方向 A「暖陶 Warm Clay」——**推薦**
- **情緒**：像一間好的日系/台式選物店或咖啡館：溫暖、安靜、成熟、可信賴；不是粉色系。
- **色票（Light）**

| 角色 | Hex | 對比 |
|---|---|---|
| bg.canvas（米白） | `#FAF7F2` | — |
| bg.surface | `#FFFFFF` | — |
| text.primary（墨） | `#1F1B16` | 16.02:1 on canvas |
| text.secondary | `#6B6258` | 5.59:1 on canvas ✔ |
| action.primary（陶土） | `#9A4A2C` | 5.80:1 on canvas；白字於其上 6.19:1 ✔ |
| accent / provider mode（深苔綠） | `#3E5C50` | 6.89:1 on canvas ✔ |
| border.subtle | `#E7E0D5` | 裝飾用，非資訊 |

- **Dark**：canvas `#17140F`、text `#F2ECE3`（15.64:1）、primary `#E08A66`（6.99:1 on canvas；其上用深色文字）。
- **字體**：系統字（PingFang TC / Noto Sans CJK TC），標題 Semibold；數字可搭配一款溫和的人文無襯線拉丁字（需授權確認）。
- **圖像**：自然光、暖色溫、真實店內質地（木、布、石材）、手部與髮絲細節；不用棚拍網美照。
- **圖示**：1.5pt 線性、圓角端點，SF Symbols / Material Symbols Rounded 為基底。
- **吸引誰**：25–45 歲、重視品質與信任的上班族（男女皆可）；有質感的獨立工作室業者。
- **風險**：陶土色若過飽和會偏「咖啡館品牌」；需靠作品照片撐起時尚感；在一片暖色中，錯誤紅需與主色區分（error `#B3261E` 偏冷紅，並搭配圖示）。

### 方向 B「城市編輯 Urban Editorial」
- **情緒**：時尚雜誌、理髮廳文化、俐落；黑白為主 + 一個強烈的鈷藍；最中性、最不女性化。
- **色票（Light）**

| 角色 | Hex | 對比 |
|---|---|---|
| bg.canvas | `#F4F4F1` | — |
| text.primary | `#111111` | 17.14:1 |
| text.secondary | `#5E5E5A` | 5.91:1 ✔ |
| action.primary（鈷藍） | `#2E46D6` | 6.43:1 on canvas；白字其上 7.09:1 ✔ |
| highlight（朱紅，僅大字/標記） | `#D2452B` | 4.12:1 on canvas → **只可用於 ≥18pt 或圖形**，不可作內文 |
| 主按鈕替代（黑） | `#111111` | 白字 18.88:1 |

- **Dark**：canvas `#0F0F10`、text `#F4F4F1`、primary 改 `#7D8CFF`（需於實作時再驗證對比）。
- **字體**：系統字，標題用 Bold + 大尺寸對比；拉丁大數字可用窄體/Grotesk（需授權）。
- **圖像**：高對比、閃光燈感、街頭與理髮廳；黑白作品濾鏡為選項。
- **圖示**：2pt 直角端點，幾何感。
- **吸引誰**：18–35 歲、男性理容與潮流族群、重視風格的設計師。
- **風險**：偏冷、可能讓美甲/美睫/護膚業者覺得「不是我」；鈷藍與科技/金融 App 撞色；黑白介面若處理不好會像模板化「極簡」。

### 方向 C「晨光 Soft Daylight」
- **情緒**：清晨、清爽、健康、護理感；松綠 + 杏色點綴；親切、溫和。
- **色票（Light）**

| 角色 | Hex | 對比 |
|---|---|---|
| bg.canvas | `#F5F6F1` | — |
| text.primary | `#1E2B26` | 13.53:1 |
| text.secondary | `#56625C` | 5.86:1 ✔ |
| action.primary（松綠） | `#2C6652` | 6.18:1；白字其上 6.71:1 ✔ |
| accent（杏色，僅填色底） | `#E7B46A` | 於 canvas 僅 1.74:1 → **不可作文字或唯一邊界**；其上放深色文字 7.79:1 ✔ |
| soft（灰粉，僅裝飾） | `#D8A698` | 1.97:1 → 純裝飾 |

- **Dark**：canvas `#121815`、text `#E9EEE9`、primary `#7FC3A8`（實作時驗證）。
- **字體**：系統字，Medium 為主、較少 Bold；行高偏鬆。
- **圖像**：明亮、高調、柔和陰影、植物與自然光；護膚與美睫特寫。
- **圖示**：1.5pt 線性、圓潤。
- **吸引誰**：護膚、美睫、頭皮護理消費者；重視乾淨與衛生感的族群。
- **風險**：綠色系與健康/醫療/植物品牌高度重疊，辨識度低；杏色與灰粉若比例失控會變「女性化」；與部分台灣美業競品的柔色調可能相近【需競品截圖比對】。

### 比較與推薦

| 評估面 | A 暖陶 | B 城市編輯 | C 晨光 |
|---|---|---|---|
| 高級感 | ●●●● | ●●●● | ●●● |
| 溫暖 | ●●●●● | ●● | ●●●● |
| 不過度女性化 | ●●●● | ●●●●● | ●●● |
| 讓作品照片突出 | ●●●● | ●●●●● | ●●● |
| 跨服務類別適配（髮/甲/睫/膚） | ●●●●● | ●●● | ●●●● |
| 差異化 / 不像模板 | ●●●● | ●●● | ●● |
| 擴展至亞洲（日韓審美） | ●●●● | ●●●● | ●●● |

**推薦 A「暖陶」**：最能同時滿足「溫暖 + 高級 + 不過度女性化」並覆蓋所有服務類別。
**替代**：若 01-market 研究顯示首波主力是男士理容/剪髮，改採 B（代價：美甲/美睫業者共鳴較低）。
**可混合**：A 的色彩 + B 的字重對比與編輯式排版（大數字、強層級）——這也是線框中業者「今日」的建議做法。
**驗證**：Phase 1 偏好測試（ux-research.md §6.3）後定案。

---

## 6. 品牌命名方向（**僅為候選，未經任何查核**）

> ⚠️ 以下全部為**命名風格示例**，非建議定案。**未檢查**：台灣經濟部智慧財產局商標（第 35、41、44 類等）、國際商標（日韓星馬）、App Store / Google Play 同名、.com / .tw 網域、IG / LINE 官方帳號。不得宣稱任何名稱可用。部分常見詞（如「拾光」「Bloom」）極可能已被大量使用，列出是為說明風格。

### 6.1 命名方向
1. **時間/空檔型**：直接表達「有空就約」核心價值，好記、利於地推口語。
2. **動作型**：一個動詞，表達「去變美」的輕鬆感。
3. **場所/意象型**：一張椅子、一個位置，暗示「為你留的位子」，國際化友善。
4. **造字型**：兩字組合，商標較易取得，但需較多行銷成本建立意義。

### 6.2 中文候選（示例）
| # | 名稱 | 方向 | 說明 |
|---|---|---|---|
| 1 | 有空 | 時間型 | 最直白；常見詞，商標取得難度高 |
| 2 | 得空 | 時間型 | 帶點文雅與台語/粵語語感 |
| 3 | 剛好 | 時間型 | 「剛好有空、剛好適合」 |
| 4 | 今約 | 時間型 | 今天就約；易讀 |
| 5 | 空檔 | 時間型 | 精準但偏功能性、少情感 |
| 6 | 順約 | 動作型 | 順手就約好 |
| 7 | 整整 | 動作型 | 「整理一下」口語、疊字親切；需留意歧義 |
| 8 | 一席 | 場所型 | 為你留一個位子；偏雅 |
| 9 | 位子 | 場所型 | 口語、親切 |
| 10 | 近好 | 造字型 | 附近 + 好看；需測試理解度 |
| 11 | 理所 | 造字型 | 理容之所；文字遊戲，需測試 |

### 6.3 英文候選（示例）
| # | 名稱 | 方向 | 說明 |
|---|---|---|---|
| 1 | Opening | 時間型 | 「空檔」＝opening；常見詞，商標難 |
| 2 | Openchair | 場所型 | 空出來的椅子；可能已有同名業者，須查 |
| 3 | Free Hour | 時間型 | 直白 |
| 4 | Nowish | 時間型 | 輕鬆口語，「差不多現在」 |
| 5 | Sitting | 場所型 | 一次「坐下來」的服務 |
| 6 | Seat | 場所型 | 極短；幾乎必然有衝突 |
| 7 | Kept | 動作型 | 「為你保留」；短、中性 |
| 8 | Tidy | 動作型 | 整理一下；中性不女性化 |
| 9 | Gapday | 造字型 | 有空檔的一天 |
| 10 | Hourline | 造字型 | 時間軸意象，呼應業者行事曆 |
| 11 | Kōji / Koji | 外來語 | 日語「好時」意象；需確認語意與既有品牌（如食品/AI 公司同名風險） |

**避免**：`-ly / -fy / -sy` 結尾（Slotly、Beautify 類，模板感且與 Booksy 類似）、含 Beauty/Glam/Bella 等過度女性化字、中文過度諧音梗。

### 6.4 命名驗證流程（Phase 1，需創辦人核准）
1. 短名單 5 個 → 2. 智慧局商標檢索系統初篩 + Google/App Store/IG 搜尋 → 3. 網域查詢 → 4. 目標使用者 10 人「聽一次能否拼寫/記得」測試 → 5. 律師/商標代理人正式檢索與申請（費用另列 05-finance）。
