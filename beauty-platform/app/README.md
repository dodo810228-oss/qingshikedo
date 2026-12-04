# App 程式碼

| 資料夾 | 內容 |
|---|---|
| `supabase/migrations/` | 資料庫結構與預約核心（依檔名順序套用到 Supabase） |
| `supabase/tests/` | 自動測試（24 項，含 50 人同時搶同一時段的壓力測試） |
| `supabase/local/` | 本機測試用的 Supabase 模擬層（正式環境不要執行） |
| `mobile/` | iOS／Android App（React Native + Expo），見 `mobile/README.md` |

## 跑測試（開發者用）

需要本機 PostgreSQL 16 + PostGIS，監聽 `/tmp` 的 54329 埠：

```bash
cd supabase && npm install && npm test
```

## 資料庫設計重點

- **防重複預約**：`booking_allocations` 的 exclusion constraint 以「人」為鍵，同一位設計師即使在兩家店也不可能被重複預約。
- **所有預約寫入只能透過 RPC**（`create_booking`、`provider_respond`、`cancel_booking`…），函式內重新驗證權限；資料表本身不開放直接寫入。
- **RLS**：預設拒絕；公開資料只經由 `public_locations`、`public_providers` 兩個安全檢視。私人工作室不公開門牌，公開座標偏移 300–500 公尺。
- **成交費**：平台帶來的新客 20%、單筆上限 NT$500（`platform_settings`），熟客、專屬連結客、線下登記 0%；種子期免收（`fee_free_until`）。
- **空檔新鮮度**：7 天沒確認班表自動改為「需確認」。
- 與 `07-tech/data-model.md` 的差異：MVP 先不做 `service_variants`（不同長度、款式直接建成不同服務）、`resources`（座位資源）與金流表，資料結構保留擴充空間。
