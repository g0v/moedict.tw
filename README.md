# moedict.tw

萌典（moedict）前端重構專案，使用 React + TypeScript + Vite，部署於 Cloudflare Workers。

專案的 g0v 社群資訊收錄於根目錄 [`g0v.json`](./g0v.json)，依 [g0v.json v1 schema](https://github.com/g0v/g0v.json/blob/master/schemas/v1.json) 維護。該檔的 `licenses` 描述程式碼授權（CC0-1.0）；辭典內容另依教育部 CC BY-ND 3.0 TW 授權。

萌典自 2013 年「還文於民」到社群協作與後續重構的歷史，見共筆文件 [`History.md`](./History.md)，歡迎附上日期與來源一起補充。

## 社群協作（最需要）

目前最需要的協助是幫忙實測、發現 bug、提出 issue。  
字典牽涉四種語系與多種複雜功能，很多問題必須靠實際跑流才會發現。  
所以想參與協作，不一定要先建立完整開發環境；像啄木鳥一樣持續實測與提報錯誤，也非常有幫助。

- 正式上線頁面：https://www.moedict.tw/
- 錯誤回報頁面：https://github.com/g0v/moedict.tw/issues

### 回報問題

- 請先確認是否已有相同 issue。
- 問題描述請包含：重現步驟、預期結果、實際結果、截圖（可選）、瀏覽器與作業系統版本。
- 資料相關問題（如部首、詞條、分類）請盡量附上對應詞條與 URL。

### 提交程式碼

- 建議流程：
  1. Fork 專案並開新分支（例如：`fix/radical-qing`、`feat/sidebar-keyboard`）。
  2. 完成修改後送出 Pull Request。
  3. PR 內容請包含：變更摘要、測試方式、風險/相容性說明。

### PR 最低檢查

- `vp check`
- `vp run typecheck`

## 字圖與鏤空描寫

查詢未收錄的字詞時，字圖頁提供整詞字圖與分段字圖，可用滑鼠或觸控描寫。
重複出現的字各有獨立描寫區，筆跡不會寫到另一個同字；「清除描寫」會清空整詞及所有分段的筆跡。

雙區域指示符組成的旗幟在整詞字圖中佔一格；鏤空描寫仍分開顯示兩個字母，關閉時只收起這些字母。
旗圖取自 Twitter 與其他貢獻者的 [Twemoji](https://github.com/jdecked/twemoji/tree/50c7abfe6813680455781862f7b34305cd1eb9f5)
（v16.0.1），依 [CC BY 4.0](./public/Twemoji-CC-BY-4.0.txt) 使用。SVG 原檔以 Base64 隨程式打包，
繪圖時縮放後嵌入九宮格，不需即時向外部 CDN 請求。
用 `node scripts/import-emoji-flags.mjs <twemoji-checkout>` 可從該版重建旗圖資料。

## 使用自己的 Cloudflare R2 開發（必看）

本專案啟動前，**必須先將靜態資源與字典資料上傳到自己的 R2**。  
若未上傳，頁面會出現樣式缺失、查詢不到資料或 API 404。

### 1. 前置需求

- [Vite+](https://viteplus.dev/) 的全域 `vp` CLI（會管理 Node.js、Bun 與本專案工具鏈）
- rclone
- Cloudflare 帳號（可建立 R2 bucket 與 Worker）

### 2. 建立 R2 Buckets

可自訂名稱，以下為範例：

```bash
vp exec wrangler r2 bucket create <your-fonts-bucket>
vp exec wrangler r2 bucket create <your-fonts-bucket-preview>
vp exec wrangler r2 bucket create <your-assets-bucket>
vp exec wrangler r2 bucket create <your-assets-bucket-preview>
vp exec wrangler r2 bucket create <your-dictionary-bucket>
vp exec wrangler r2 bucket create <your-dictionary-bucket-preview>
```

### 3. 設定 rclone（remote 名稱建議 `r2`）

```bash
rclone config
```

完成後可先確認：

```bash
rclone listremotes
```

### 4. 先上傳資料（必要步驟）

#### 4.1 上傳所有靜態資源

```bash
rclone sync data/assets/ r2:<your-assets-bucket>/ \
  --progress --transfers=8 --checkers=16 --fast-list
```

#### 4.2 上傳所有字典資料

請先產生全文檢索索引，再同步整個 `data/dictionary`（不是只傳 `pack`）：

```bash
vp run build-search-index
```

接著上傳：

```bash
rclone sync data/dictionary/ r2:<your-dictionary-bucket>/ \
  --progress --transfers=16 --checkers=32 --fast-list
```

說明：

- `search-index/` 不是原始資料的一部分，而是由 `vp run build-search-index` 根據 `data/dictionary/*ck/*.txt` 動態產生。
- 專案會使用 `pack/pcck/phck/ptck`，也會讀取 `a/`、`c/` 與根目錄下 `@*.json`、`=*.json` 等檔案。
- 若未先產生 `search-index/` 就直接同步 `data/dictionary/`，正式環境的右上角全文搜尋會缺資料。
- 只上傳部分目錄會導致部首表、分類索引或搜尋功能不完整。
- 全文檢索索引現在會產生在 `data/dictionary/search-index/`，並由 Worker 透過 `/api/search-index/*.json` 從 `DICTIONARY` bucket 讀取。
- 因此部署前除了字典資料本體，也必須把 `search-index/` 一起上傳到 `DICTIONARY` bucket；若漏傳，右上角全文搜尋會失效。

### 5. 設定 `wrangler.jsonc`

專案根目錄已附帶 `wrangler.jsonc`，clone 後**不必**再從範本複製。預設已對應 g0v 萌典慣用的 bucket 名稱與公開網域；若你要用**自己的** R2 與網域，請只編輯該檔內：

1. `r2_buckets[*].bucket_name` 與 `preview_bucket_name`（含 `FONTS`、`ASSETS`、`DICTIONARY`）
2. `vars.ASSET_BASE_URL`
3. `vars.DICTIONARY_BASE_URL`

範例（僅示意需替換的欄位；完整結構以 repo 內檔案為準）：

```jsonc
{
  "r2_buckets": [
    {
      "binding": "FONTS",
      "bucket_name": "<your-fonts-bucket>",
      "preview_bucket_name": "<your-fonts-bucket-preview>",
      "remote": true,
    },
    {
      "binding": "ASSETS",
      "bucket_name": "<your-assets-bucket>",
      "preview_bucket_name": "<your-assets-bucket-preview>",
      "remote": true,
    },
    {
      "binding": "DICTIONARY",
      "bucket_name": "<your-dictionary-bucket>",
      "preview_bucket_name": "<your-dictionary-bucket-preview>",
      "remote": true,
    },
  ],
  "vars": {
    "ASSET_BASE_URL": "https://<your-assets-public-domain>",
    "DICTIONARY_BASE_URL": "https://<your-dictionary-public-domain>",
  },
}
```

### 6. 本機啟動與部署

一般前端/互動測試可直接使用本機資料啟動，不必先登入 Cloudflare：

```bash
vp install
vp run dev
```

補充：

- `vp run dev` 會以本機檔案系統提供 `data/assets/`、`data/dictionary/` 與 `data/dictionary/search-index/`，適合日常 UI 與互動除錯。
- 若你需要完整 Cloudflare Worker / R2 預覽環境，再執行：

```bash
vp exec wrangler login
vp run dev:remote
```

或完整worker預覽：

```bash
vp exec wrangler login
vp run preview
```

- `vp run dev`、`vp run dev:remote` 與 `vp run build` 都會先根據 `data/dictionary/*ck/*.txt` 自動產生 `data/dictionary/search-index/*.json`。
- `vp dev` / `vp build` 是 Vite+ built-in，不會執行上述 `predev` / `prebuild`；本專案請使用 `vp run` 版本。
- 這些索引檔不會打包進 Workers assets，避免單一檔案超過 Cloudflare Workers 靜態資產 25 MiB 限制。
- 正式部署前若字典資料有更新，請先執行 `vp run build-search-index`，再執行 `sh commands/upload_dictionary.sh` 上傳最新的 `search-index/`。

部署（零停機兩階段 rollout，先 staging 再 production；沒有裸 `wrangler deploy`）：

```bash
bun run deploy:staging   # build → 發布 R2 → 兩階段 rollout（0% smoke → 100% + 120秒 probe）
bun run deploy           # 需先通過 staging（同一 git SHA + manifest digest）才會放行
```

緊急復原（需明確目標 version UUID，不會自動猜「上一版」）：

```bash
bun run deploy:rollback -- <known-good-version-uuid>
```

完整協定、`CF_VERSION_METADATA`／R2 fallback 細節、失敗矩陣見
[`notes/零停機部署筆記.md`](./notes/零停機部署筆記.md)、
[`AGENTS.md`](./AGENTS.md#部署零停機兩階段-rollout這是規範不是建議) 與
[`docs/superpowers/recovery.md`](./docs/superpowers/recovery.md)（人工唯讀診斷
與 positional 復原指令）。

## 補充：現有上傳腳本

- `commands/upload_assets.sh`
- `commands/upload_dictionary.sh`

這兩支腳本可作為參考，但若你使用自訂 bucket 名稱，請先調整腳本中的 bucket 設定，或直接使用上面的 `rclone sync` 指令。
其中 `commands/upload_dictionary.sh` 目前也會一併上傳 `data/dictionary/search-index/`；若沒有先產生該目錄，腳本會提示先執行 `vp run build-search-index`。

## 資料更新提示

若未來要從教育部同步最新資料，建議先閱讀下列三個專案的 `README.md`，確認資料來源、處理流程與產物格式後再進行更新：

- https://github.com/g0v/moedict-webkit
- https://github.com/g0v/moedict-process
- https://github.com/g0v/moedict-data

建議更新順序可先從 `moedict-data`（原始/整理資料）→ `moedict-process`（資料轉換流程）→ `moedict-webkit`（前端與打包整合）開始檢查。

### GIF 缺字標記

華語原文中的 19 種 GIF 標記共出現 21 次。網頁和離線版顯示教育部原圖；點圖可查看來源、異體字號（如有）及朗讀該段。
檢索、複製與螢幕閱讀器用的是核實過的語義文字，不代表原圖字形與正字相同。請勿從檔名猜碼位或改寫 pack。

1. 從 `moedict-process/data/` 同步 `gif-markers.json`（原標記清冊）和 `gif-semantics.json`（原圖、校驗碼、來源及逐處語義）
   到 `data/sources/`。後者是語義依據，前者的 `unresolved` 表示不能直接把標記換成一般字。兩份檔案都不隨字典上傳。
2. 原圖須保留教育部 GIF 原始位元組。每處各自核對語言、詞目、讀音、欄位（`q` 或 `f`）、去除連結標記後的整句，以及
   `position`（從該句的第 0 個 GIF 起算）。原文有變就重新核實，不能連帶核准同名標記。
3. 重建查表和全文索引，一併提交。`vp run dev` 和 `vp run build` 會自動產生 `src/generated/gif-markers.json`；
   離線 App 從子模組直接使用已提交的版本，不需安裝證明工具。

```bash
vp run build-gif-markers
vp run build-search-index
vp test run --project unit tests/unit/gif-marker
```

這組測試隨 CI 的 `test:unit` 執行。它掃描四本辭典，按語言、詞目、欄位和出現次數核對清冊，重複標記也分開計算。
每個含標記的詞條都會用原文和遮住標記的對照組各呼叫一次 API，再依清冊比對完整回應。
`/api/` 的 `def`、`quote` 提供含詞條連結的語義文字。受影響的義項另附 `gifMarkers[]`：
`raw` 保留含標記的完整原句、`marker` 是原標記、`field` 是 `f` 或 `q`、`quoteIndex` 是引文陣列序號，
`position` 是原句中的 GIF 序位、`offset` 是移除連結後語義文字的 UTF-16 位移，皆從 0 起算。
`text` 是語義用字，`source` 指向教育部原圖，無對應異體字號時 `variantIds` 為空陣列。
語言相容路由與華語的 `/raw/`、`/uni/`、`/pua/` 均保留原標記。

## 自動測試

```bash
vp run test:unit
```

`vp test` 會一次執行 unit（happy-dom）與 integration（Miniflare）兩個 Vitest
project。若要連同 Playwright e2e 跑完整三層測試：

1. 先安裝 Playwright：

```bash
vp exec playwright install
```

2. 執行：

```bash
vp run test
```

## 匯出閱讀器字典檔（多格式、分語系）

請先區分程式與資料授權：

- 本專案根目錄 `LICENSE` 為 **CC0 1.0 Universal**，適用於本專案自行撰寫的程式碼、腳本與整理流程。
- 字典資料來自上游資料源，不應視為 CC0。特別是中華民國教育部《重編國語辭典修訂本》採 **CC BY-ND 3.0 TW** 創用 CC 授權，散布時需標示來源，且不得局部改作條目。

本腳本的用途是把既有字典資料轉為不同閱讀器可用的格式（如 StarDict 格式 與 Kindle `.mobi`）。若要對外散布產出檔，請依各上游資料來源的授權條款處理；這不是法律意見，若要商業大量散布，建議再由法律專業確認。

### 1) 安裝依賴

```bash
vp install
```

如果只要產生分語系 StarDict 格式：
`SKIP_MOBI=1 vp run build-reader-formats`

如果只要產生特定語系，可用逗號分隔：

```bash
READER_FORMAT_LANGS=h vp run build-reader-formats
READER_FORMAT_LANGS=a,t SKIP_MOBI=1 vp run build-reader-formats
```

如同步要產生 Kindle 格式，另外需安裝其中一種 `.mobi` 轉檔工具：

- `ebook-convert`（Calibre）
- `kindlegen`

安裝方式（擇一）：

```bash
# macOS（Homebrew）
brew install --cask calibre

# Windows（winget）
winget install calibre.calibre

# Windows（Chocolatey）
choco install calibre

# Ubuntu / Debian
sudo apt update
sudo apt install -y calibre
```

安裝後，重開終端機，先確認：

```bash
ebook-convert --version
```

補充：

- `kindlegen` 已停止維護，通常需自行下載舊版二進位檔；若無特殊需求，建議優先使用 `ebook-convert`。
- 若工具不在系統 PATH，可在執行時指定：

```bash
MOBI_CONVERTER=/path/to/ebook-convert vp run build-reader-formats
```

### 2) 產生字典檔（同一腳本輸出多格式）

```bash
vp run build-reader-formats
```

產出路徑（已在 `.gitignore` 排除）：

- StarDict 格式（每語系各三檔）：
  - `build/stardict/a/moedict-a-html.dict`
  - `build/stardict/a/moedict-a-html.idx`
  - `build/stardict/a/moedict-a-html.ifo`
  - `build/stardict/t/moedict-t-html.dict`
  - `build/stardict/t/moedict-t-html.idx`
  - `build/stardict/t/moedict-t-html.ifo`
  - `build/stardict/h/moedict-h-html.dict`
  - `build/stardict/h/moedict-h-html.idx`
  - `build/stardict/h/moedict-h-html.ifo`
  - `build/stardict/c/moedict-c-html.dict`
  - `build/stardict/c/moedict-c-html.idx`
  - `build/stardict/c/moedict-c-html.ifo`
- Kindle 格式 `.mobi`（每語系各一檔）：
  - `build/kindle/a/moedict-a-kindle.mobi`
  - `build/kindle/t/moedict-t-kindle.mobi`
  - `build/kindle/h/moedict-h-kindle.mobi`
  - `build/kindle/c/moedict-c-kindle.mobi`

### 3) 匯入閱讀器

- 有些相容StarDict格式之閱讀器，需要同一組檔案同目錄放置（至少 `.dict + .idx + .ifo`），請依需求選單一語系匯入（`a`/`t`/`h`/`c`）。
- Kindle 請直接使用對應語系的 `.mobi` 檔案匯入。
- macOS 內建「字典.app」使用的是 Apple Dictionary `.dictionary` bundle，不能直接匯入 StarDict 的 `.dict/.idx/.ifo`。若要支援 macOS 內建字典，需要另做 Apple Dictionary 專用匯出流程。
  若目標裝置要求壓縮版，可再自行把 `.dict` 轉為 `.dict.dz`（不影響 `.idx/.ifo` 結構）。
