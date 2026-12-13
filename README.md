# 楓之谷知識庫

使用 VitePress 預設主題的繁體中文個人知識庫。首頁在 [`docs/index.md`](docs/index.md)，導覽與搜尋設定在 [`docs/.vitepress/config.mts`](docs/.vitepress/config.mts)。

## 本地開發

使用 Node.js 22 以上與 npm，在本專案根目錄執行 `npm ci` 安裝相依套件。

| 指令 | 用途 |
| --- | --- |
| `npm run docs:dev` | 啟動開發網站，預設為 <http://127.0.0.1:5173/>。 |
| `npm run docs:build` | 建置靜態網站至 `docs/.vitepress/dist/`。 |
| `npm run docs:preview` | 預覽建置成果，預設為 <http://127.0.0.1:4173/>。 |

預覽前先完成正式建置。若 Windows PowerShell 阻擋 `npm.ps1`，可使用 `npm.cmd` 執行相同指令。

## 新增專欄

依使用者選定的主題，在 `docs/` 新增一份 Markdown，並在網站組態的側欄加入連結。文章內使用二級或三級標題即可產生本頁目錄。
