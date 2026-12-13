# 補償刀時間軸換算

公主連結戰隊戰補償刀時間軸換算工具：貼上完整 1:30 的時間軸，輸入補償刀秒數，自動扣秒並刪除來不及操作的軸。

網址：https://mangochu.github.io/pcr-cb-timecalc/

## 功能

- 依補償刀秒數換算時間軸（`>` 開頭的行跟著上一個時間點一起保留或刪除；CR、全自動打法等說明行原樣保留）
- 截圖 OCR（PaddleOCR PP-OCRv6，在瀏覽器內執行，支援繁中／簡中／日文／英文），並自動修正 O/X、時間格式的常見誤判
- 近期換算紀錄存在瀏覽器 localStorage（最多 30 筆）

## 開發

```bash
pnpm install
pnpm dev       # 開發伺服器
pnpm test      # 單元測試
pnpm build     # 打包到 dist/
```

### 角色資料

`src/data/units.json`（角色名稱、站位值）和 `public/units/icons/`（頭像）是用腳本產生的，不要手改：

```bash
pnpm units            # master.db 有更新才重新產生
pnpm units --force    # 強制重新產生
```

- GitHub Actions（`.github/workflows/update-units.yml`）每天日本時間 13:15 自動跑一次，資料有變就 commit 到 `main` 並重新部署；結果（新角色、還缺中文名的角色）在該次執行的 Summary 頁面。也可以在 Actions 頁面手動執行
- 資料來源：[Expugn/priconne-database](https://github.com/Expugn/priconne-database)（日服、台服、國服 master.db；上游的國服資料比遊戲晚幾個月更新）、[redive.estertion.win](https://redive.estertion.win/)（頭像）
- 新版 master.db 的表名、欄位名都加密過，而且每次更新都會變，腳本是拿 `scripts/units/fingerprint.json`（日服、台服從最後一版沒加密的資料庫產生；國服沒有沒加密的版本，用錨點角色從加密的資料庫找出來）比對內容找出角色表；對不上就會直接失敗，不會寫出錯的資料
- 台服還沒出的角色沒有正式譯名，暫譯名、簡稱手動寫在 `src/data/unitAliases.json`，格式是 `{ "角色 ID": ["名稱", ...] }`；跑腳本時會列出還沒有中文名的角色

推送到 `main` 後，GitHub Actions（`.github/workflows/deploy.yml`）會自動測試、打包並部署到 GitHub Pages。
