# 惠宇禮仁｜社區經理工作日誌系統（GitHub Pages 版）

這套專案將原本執行於 Google Apps Script iframe 的「惠宇禮仁社區經理工作日誌系統」搬遷至 **GitHub Pages**，保留原本完整的 **Google Drive 自動同步**能力，同時帶來：

- 乾淨獨立的 HTTPS 網址，沒有 Google Apps Script 頂部橫幅
- 支援手機 PWA「加入主畫面」圖示與原生 **LINE 分頁 JPG 圖片分享**
- 與電腦版／Google Drive 共用同一份 `惠宇禮仁社區管理資料庫/經理工作日誌APP/data/logs.json`
- 自動上傳巡檢照片至 `經理工作日誌APP/data/photos/`、瀏覽 `09_巡檢及照片資料庫/賴下載圖片`、一鍵匯出 JPG & Word 至 `01_每日工作日誌`
- 內建離線快取（IndexedDB），地下室無訊號時也能先填寫不遺失

---

## 檔案結構

```text
.
├── index.html        # GitHub Pages 前端主程式（含 200 DPI JPG / Word .docx 匯出與雲端同步設定）
├── config.js         # 選填：預設 Google Apps Script API 網址
├── manifest.json     # 手機 PWA 設定檔
├── icon.svg          # 應用程式圖示
├── .nojekyll         # 停用 GitHub Pages Jekyll 處理
└── gas/
    └── Code.gs       # 升級版 Google Apps Script 後端（新增 doPost/doGet JSON API 與安全密鑰）
```

---

## 首次啟用 Google Drive 雲端同步（只要做一次）

1. 開啟你的 Google Apps Script 專案（`惠宇禮仁經理工作`）。
2. 將本專案內 [`gas/Code.gs`](./gas/Code.gs) 的全部內容覆蓋貼入 `Code.gs`（建議在 `CONFIG.API_TOKEN` 設定一組自訂密鑰，例如 `'Liren2026'`）並按存檔。
3. 點右上角 **部署** → **新增部署作業**（或管理部署作業 → 建立新版本）：
   - 類型：**網頁應用程式**
   - 執行身分：**我**
   - 誰可以存取：**所有人**
4. 複製產生的「網頁應用程式網址」（`https://script.google.com/macros/s/.../exec`）。
5. 打開你的 **GitHub Pages** 網址，點擊上方 **「☁️ 雲端設定」**（或狀態列膠囊），貼上該網址與密鑰並按 **「測試並連線」**。
6. **手機快速配對**：在電腦版「☁️ 雲端設定」中點選 **「📱 產生手機免設定 QR Code」**，用手機掃描即可自動完成連線設定！
