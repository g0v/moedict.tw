# AGENTS.md — cf-moedict-webkit-neo（moedict.tw）

這裡是萌典主站 `www.moedict.tw`（React 19、react-router-dom v7、TypeScript 7、Vite 8、Cloudflare Workers、R2）。
改動架構時同步更新本檔。保留會影響下一次操作的規則，流程細節連到手冊，實作細節留在原始碼。

## 工作契約（agent）

從使用者這次的意圖與本檔推斷範圍，偏向行動，做到完成。使用者說「可以幫我…」「我想…」「幫我…」就是要做：不要停在承認能力、出計畫或問要不要繼續。

遵照當下生效的系統／developer／user 層級。使用者這次的要求覆蓋本檔的流程預設（例如要不要開 PR、從哪層測試起手），不覆蓋本檔明文的安全與驗收閘門（部署 orchestrator、授權紅線、coverage 地板、永遠不要 `git add -A`）。不要用本檔的預設當理由停工或改題。若本檔讓你暫停、請示或偏離使用者意圖，引用本檔確切段落，並說明那是明文閘門還是流程預設。

問授權之前，先做完語境已授權、能讓對方審查具體結果的工作。可逆、唯讀、修 bug、本機驗證不必問。永遠不要 `git add -A`——只 stage 自己改的路徑。辭典釋義屬 CC BY-ND，不能在資料層改作（見「授權紅線」），問了也不行。下列不可逆動作只問一次，且問的是具體可審查結果：production `bun run deploy`、正式站 R2 上傳、未受指示就 push `main`／開 PR。不要為假想風險加免責清單或第二輪確認。`deploy:staging` 與 `deploy` 是兩條獨立 script（見「部署」）；不要自行串起來跳過人工 gate。

能平行且不踩別人 working tree 時才委派。這個 repo 常有其他 agent 的未提交變更，委派寫入前先對齊所有權。給其他 agent 的訊息要人讀得懂。

對使用者用清楚短段落；技術細節只寫到能說明你做了什麼或對方要判斷什麼。清單只用於真正平行或序列的項目。

驗證要對得上改動：改 Worker 路由或 wrangler 必跑 e2e；新增 handler 分支必加 direct-call 並守 coverage 地板。小而可逆的改動跑對應那一層即可，通過後不要為「更安心」重跑全套，也不要為實作鏡像補測試。

這棵的本機 dev 是「預設無 Worker／`dev:remote` 才有 Worker」（見「本機 dev 的兩種模式」）；未命中詞條的 entry shell 是 404（見「未命中詞條的 HTTP 狀態」）。不要用其他 moedict worktree 的 Miniflare 預設或「HTML 絕不回 404」覆寫這兩條。

## 授權紅線

- **本 repo 程式碼**：CC0 1.0（見 `LICENSE`）。
- **辭典內容**（MOE 資料）：**CC BY-ND 3.0 TW**——禁止改作。內容修正只能
  回報上游（dict.revised.moe.edu.tw／sutian.moe.edu.tw），不能在資料層自行改寫釋義。
- **`revised-dict.woff`**（教育部 PUA 變體字頭字型）：MOE **未另行公布字型授權**；
  本專案在 owner 明確承擔風險下**原封不動**託管（見 `src/index.css:39-50` 與
  `public/fonts/revised-dict.LICENSE.txt`）。專案政策：**不可 subset、不可轉 WOFF2**、
  不可任何再編碼——保持原檔 byte-identical。
- 字圖 PNG 產生器的 fallback 字型 Tauhu Oo（豆腐烏，**SIL OFL 1.1**，
  `data/assets/fonts/`）授權乾淨，可自由處理。
- 字圖 Emoji 使用未修改的單色 `public/fonts/NotoEmoji.ttf`（**SIL OFL 1.1**，
  同目錄附 `NotoEmoji.OFL.txt`；來源為 `google/fonts@b979dba` 的 `ofl/notoemoji/NotoEmoji[wght].ttf`）。
  字型隨 `SITE_ASSETS` 與版本化 R2 fallback 發版，不需另上傳字型桶。
  `🫩`（U+1FAE9）另外使用 GNU Unifont Upper 17.0.03 的單字子集
  `public/fonts/UnifontUpper-1FAE9.otf`；同目錄的 `UnifontUpper-1FAE9.OFL.txt` 記錄 SIL OFL 1.1、來源與分割方式。
- 字圖國旗使用未修改的 Twemoji v16.0.1 SVG（**CC BY 4.0**，全文見 `public/Twemoji-CC-BY-4.0.txt`），
  以 Base64 存於 `src/generated/emoji-flags.json`。須保留 README 的出處標示；勿手改 JSON，
  更新用 `scripts/import-emoji-flags.mjs` 重建，並遞增 `EMOJI_GLYPH_VERSION`。

## 專案定位

- 主站 Worker 是 `cf-moedict-webkit-neo`。線上驗證用 `www.moedict.tw`；裸網域 `moedict.tw` 會 301 轉址。
- `www.moedict.org` 是凍結的 GitHub Pages 舊站（`~/w/moedict-webkit` 的 `gh-pages`），只收安全修正。
  移植 UI 或修迴歸先讀 `~/w/moedict-webkit/view.ls`，以舊版行為為準。
- Capacitor 離線 App 在 `~/w/moedict-app`，共用本 repo 的 `data/dictionary/`。有 Capacitor bridge 或設 `VITE_MOEDICT_OFFLINE_APP=1`
  就啟用 `src/offline-api.ts`，讀取隨附的 `/dictionary`、`/search-index`、`/assets-legacy`。App 的 Vite dev/build 要設此旗標，主站不要設。

## 語言代碼（四本字典）

| 代碼 | 字典               | Hash 前綴 | 路由 | pack 目錄 |
| ---- | ------------------ | --------- | ---- | --------- |
| `a`  | 華語（國語辭典）   | `#`       | `/`  | `pack/`   |
| `t`  | 臺灣台語（閩南語） | `#'`      | `/'` | `ptck/`   |
| `h`  | 臺灣客語           | `#:`      | `/:` | `phck/`   |
| `c`  | 兩岸詞典           | `#~`      | `/~` | `pcck/`   |

## 技術棧與目錄結構

- 前端：`src/pages/`（詞條頁 `DictionaryPage.tsx`）、`src/components/`、`src/hooks/`、`src/utils/`。
- 請求：`worker/index.ts` 的 `dispatch()` 分派到 `src/api/`、`src/oembed/`；`src/ssr/head.ts` 注入頁首。
- 資料：`data/dictionary/` 放字典，`data/assets/` 放舊站資產，`data/sources/` 存來源與核准清單。
  `scripts/` 建索引、檢查資料與發布版本，`commands/` 同步 R2 和筆順語料。

## 常用指令

Vite+ 管理 Bun（`bun.lock`）。指令見 [package.json](./package.json)，Vite、Vitest、Oxlint、Oxfmt 共用 [vite.config.ts](./vite.config.ts)。

```bash
vp install              # 安裝相依套件
vp run dev              # 本機字典，無 Worker
bun run dev:remote      # 真 Worker + 遠端 R2，需登入 Wrangler
vp run build            # 重建缺字查表與索引、tsc -b、建置前端與 Worker
vp check                # Oxfmt、type-aware Oxlint、逐檔 TS 診斷
vp run typecheck        # tsc -b --noEmit，專案參照的正式檢查
```

用 `vp run dev`／`vp run build`。裸 `vp dev`／`vp build` 會跳過 `predev`／`prebuild` 的缺字查表與索引重建，後者還會漏掉 `tsc -b`。

### 本機 dev 的兩種模式

- **預設**：`localDataAssetsPlugin()` 先於 `server.proxy`。`serveLocalDictionaryApi` 用本機檔案重用 `handleDictionaryAPI`、`handleListAPI`，
  詞條、清單、部首、分類、index、search-index、xref 直接反映本機資料（`no-store`）。缺檔就 `next()`。
  純 Emoji 的 `.png` 也由本機 middleware 用隨專案附的單色字型與同一套字圖渲染流程產生；dev 字圖頁使用同源 PNG。
  `public/` 已有的檔案優先；其餘如 `/api/config`、CNS、oEmbed、舊 CSS 由 `VITE_DEV_API_ORIGIN`
  （預設 `https://www.moedict.tw`）承接。JSON／CSS 收到 HTML 時先查 middleware 順序與 proxy，可能落到 SPA fallback。
  要載入遠端字型用 5173、3000 或 8787 埠（`commands/r2-assets-cors.json`）。
- **遠端**：`dev:remote` 設 `VITE_CLOUDFLARE_REMOTE_DEV=1` 才掛 `cloudflare()`。三個 R2 binding 都是 `remote: true`。
  要驗證 HTML、404、快取標頭或 `/api/config`，用這個模式；離線則跑 `vp run build && bun run serve:e2e`，
  由 Miniflare 載入 `tests/helpers/fixtures.ts` 的測試資料。

## 測試架構重點

- **改 Worker 路由或 wrangler 設定必跑** `vp run test:e2e`（Playwright Chromium）。`@romanization` 另跑 WebKit，見「UI 慣例與結構性防護」。
- **新增 handler 分支必加** direct-call unit test：`tests/unit/api-handlers-direct.test.ts` 或 `worker-dispatch*.test.ts`。
  Vitest 收不到 workerd isolate 的 coverage，`src/api/**` 與 `worker/index.ts` 靠 direct-call 計入。
  `test.coverage.thresholds` 四項地板都是 **100%**，只升不降。`/* v8 ignore */` 總數上限 20（`scripts/check-v8-ignore-count.mjs`）。
- **驗證範圍跟改動走**：上列「必跑／必加」是該類改動的契約，不是每次都跑三層 + visual + coverage。註解或未碰路由的小修，用對應的 unit 或 `vp run typecheck` 即可；通過後不要重跑。不要為實作鏡像補測試。
- `vp test` 跑 unit 與 integration；分開跑用 `vp run test:unit`（happy-dom）、`vp run test:integration`（Miniflare + R2 fixtures）。
  裸 `bun test` 會漏掉 Vitest 的 projects、setup 與 alias。
- `vp run test` 跑上述三層；`vp run test:coverage` 合併到 `coverage/combined/`。發布腳本另有 `vp run test:coverage:release`。
- `vp run test:e2e:visual` 另跑截圖，只提交 `*-chromium-linux.png` baseline。已有同版 build 可用 `E2E_SKIP_BUILD=1`；
  `PW_REUSE_EXISTING_SERVER=1` 可單獨覆寫 CI 的 server 重用設定。
- push `main` 觸發 [CI](./.github/workflows/ci.yml)，static job 另查部署腳本、資料、台語注音（`vp run check:trs`）與舊版 CSS。

## 開發慣例

- 不碰他人未提交的變更。
- Commit 前綴慣例 `fix:`/`feat:`。`main` 設有 branch protection（要求 PR 與
  簽章）；除非使用者明確指示直接推送且你的憑證可過，否則走 PR。
  大改動先在 worktree 分支做完再合。
- 使用者這次的明確指示覆蓋本節的流程預設（例如「直接 push」）；覆蓋不了「授權紅線」、他人未提交的變更，以及「部署」裡的安全 orchestrator。不要把同一件事問第二次。
- Commit message 含反引號時用 `git commit -F <file>`（heredoc 會觸發指令替換）。
- 搜尋中文檔名用 `git -c core.quotePath=false` 或 `-z`，避免八進位跳脫。
- TypeScript 7 搭配 Vite+ 的 Oxlint。規則在 `vite.config.ts` 的 `lint` 區塊（含 `no-shadow`），不要恢復舊版 typescript-eslint。
  `vp check` 也檢查 tests 和工具腳本。逐條處理型別與 lint 問題，勿批次加 `void` 或 disable。
  跨 plugin 同名規則寫 `<plugin>/<rule>`。確有例外時先寫理由，緊接程式碼的最後一行用 `// oxlint-disable-next-line <rule>`。
  `fmt.ignorePatterns` 排除 `data/**`、建置輸出、coverage 和 worktrees。

## 路由與 HTTP 狀態

用 [src/utils/dictionary-route.ts](./src/utils/dictionary-route.ts) 的 `classifyRoute` 分類頁面，`stripLangPrefix` 拆語言前綴
（API 另接受 `!` 代表 `t`）。`@`、`=`、`=*`、`/<數字>` 等文法只在這裡定義，禁止另寫 if-chain。
request 路徑只能用 `tryDecodeURIComponent`，勿裸呼 `decodeURIComponent`。壞編碼回 `null`，呼叫端拒絕或保留原字串。

- `App.tsx` 新增靜態頁時，同步補 `classifyRoute` 的 kind、`resolveHeadByPath`、`resolveMiddlePointTarget` 與
  `MiddlePoint` 的 `<Navigate>`。漏了 kind 就會當詞條查詢，參考 `tests/unit/worker-dispatch-edges.test.ts` 的 `/privacy` 案例。
- 詞條頁請求 `/api/{前綴}{詞}.json`，`fillBucket` 從 pack 取單一 key。
  `/{a,t,h,c,raw,uni,pua}/<詞>.json` 也是[公開 API](./README.md)，改格式要顧相容性。

### 未命中詞條的 HTTP 狀態

只有 `entry` 路徑且查詢已確認無詞條才由 `notFoundShellResponse` 回 **404 + SPA shell + `no-store`**。
命中（含 NFKC fallback）回 200；資料層無法判定時仍回 200 SPA shell，但不快取。首頁、靜態頁、部首、分類、清單與壞編碼不查詞。
若 shell 本身取不到，確定查無此詞回空 body 的 404，其餘回 503；兩者都 `no-store`。

兩種未命中 404 都加 `X-Robots-Tag: noindex`。有 shell 時，`injectMissHeadMetadata` 用首頁 head 加 robots noindex，
不得把查詢字串寫入 `<title>` 或 `og:*`。SPA 共用同一份 document，轉到非詞條頁或 `DictionaryPage` 查到詞條時，
用 `src/ssr/head.ts` 的 `clearMissRobotsMeta()` 移除該 meta。

### 詞條正文 SSR 與 Sitemap

詞條 GET 用 `resolveDictionaryEntry` 一次查詢取得正文、head 與首屏 JSON；HEAD 只探測存在狀態。
只在命中時注入 canonical，去除 `/<數字>` 並使用實際命中鍵。React 用 JSON 初始化首屏，之後從原有 API 的
`X-Moedict-Headword`（UTF-8 percent encoding）讀命中鍵，不改 JSON 格式；
詞條 HTML 不使用共用 shell 的 ETag。正文沿用既有 HTML 白名單，將 `./#` 互見連結轉成同站可爬取路徑，
不改 pack 或公開 API。

`vp run build` 最後從四語數字 pack shard 產生 `dist/client/sitemap.xml` 和各語分卷，
跟隨 SITE_ASSETS 及發版 R2 fallback 發布；`vp run build-sitemap` 可單獨重建檢查。
`robots.txt` 公告 sitemap，但繼續排除 `/api/`、JSON 與字圖：首屏閱讀不靠 API。
只更新 R2 字典不會重建 sitemap，詞目增刪於下一次網站發布反映。

## UI 慣例與結構性防護

`DictionaryPage.tsx` 與 `MiddlePoint.tsx` 以 e2e 驗證。調整詞條頁時對照 `tests/e2e/dictionary.spec.ts` 和 `visual-invariants.spec.ts`。

- **標題順序**：`src/components/TitlePronunciation.tsx` 統一管理 `h1.title` 裡的 ruby（children）→ youyin → audioBlock → alternative。
  對照 `view.ls:132-158` 與 `tests/unit/title-pronunciation.test.tsx`。
- **控制項**：`src/index.css` 的 `.entry-control-stack` 在桌機（≥768px）靠右浮動，上排部首與筆順，下排複製、異體字與星號。
  手機用 `.entry-heading` 的 grid（`minmax(0, 1fr) max-content`），部首列不換行，星號／異體字／複製由上而下排在右側 44px 單欄。
  標題可見字數 ≤3 時，`DictionaryPage.tsx` 加 `.entry-compact-title`，按鈕改橫排。
  `.entry-copy-status` 在手機上絕對定位、向左延伸，**保留 8rem** 且不撐寬右欄。驗證 320／390px 的預留盒與無水平溢出（R8），以及空白鍵複製時的零位移。
- **羅馬拼音**：`ru[annotation]::before` 畫字；同位置放 `span.romanization-selectable`（透明、絕對定位、`user-select: text`、
  `aria-hidden="true"`）提供可拖選的 Unicode。zhuyin／none 時設 `display: none`。不要恢復複製按鈕或改回 `<rt>`：
  WebKit 會強制 `<rt>` 回排版流，撐高標題。`@romanization` 的選取、複製、ARIA、幾何與偏好要測兩個引擎：
  `vp run test:e2e` 之外另跑 `vp exec playwright test --project=webkit-romanization`。
- **正式站幾何比對**：`tests/e2e/prod-parity-allowlist.json` 只列已確認與正式站相同的量測。新增附理由，刻意改版時在同一 PR 說明並移除對應項目。
  `vp run refresh:prod-parity` 會連正式站並覆寫數值；與 spec 共用 `scripts/lib/prod-parity-measure.mjs`。固定盒用 `absolute-px`，
  受字型影響用同頁 `ratio`。目前 `provisional: false`，差值超標即失敗。暫定值須在與 CI 相同的 Linux 字型環境重測才能轉正式；選擇器消失一律失敗。

## 舊版樣式（data/assets/styles.css）

`data/assets/styles.css` 是就地維護的 vendor 檔，不從舊 Sass 重建。**只做排版時**僅改空白、換行與註解，
不得重排、合併或刪除規則與宣告。改前後跑 `vp run check:css-equivalence [ref]`（預設 HEAD，依序比對 AST）。

- 新增 id 跑 `vp run check:css-ids`，舊 `#id` 會蓋過新元件甚至 `:host`。確定要沿用才附理由加入 allowlist。
  `vp run lint:css` 預期 exit 2；CI 用 `vp run check:css-lint` 核對既有 16 errors、2 warnings 的規則與等級，不可順手消掉。
- `AssetLoader.tsx` 由 `/api/config` 取得 `ASSET_BASE_URL`，直連 R2；`About.tsx` 用同源 `/assets/styles.css`，失敗不互換。
  兩者共用 `src/utils/media-cdn.ts` 的 `LEGACY_STYLESHEET_VERSION`。只改 CSS 時上傳物件並設 `Cache-Control: public, max-age=300`；
  不必重部署。只有急需跳過舊快取才改 `?v=`。
- **一般 e2e 截圖沒有舊 CSS**：`_fixtures.ts` 擋測試網域，Miniflare 也沒播種該檔。要驗證 cascade，攔截兩條網址（含查詢參數）注入實檔，
  參考 `console-load-errors.spec.ts`、`prod-parity.spec.ts`。比對排版要逐項讀 `getComputedStyle`，包括 `::before`、`::after`（Chromium 的 `.cssText` 為空）：

```bash
LEGACY_CSS_BASELINE_REF=HEAD vp exec playwright test --project=chromium tests/e2e/legacy-styles-regression.spec.ts
```

## 字典資料格式（pack 檔）

`moedict-data` → `moedict-process` → `data/dictionary/` → 建搜尋與拼音索引 → R2。
部首與分類讀 `{lang}/@…`、`{lang}/=…`。根目錄的 `@*.json`、`=*.json` 已與正式資料分歧，不要改那份。

- 每個 pack 是一個 JSON 物件，一行一詞條：首行 `{"key":{…}`，後續 `,"key":{…}`，末行 `}`。
  每個值用 compact `JSON.stringify`，保持欄位與詞條順序。含 `=.txt` 都必須能 `JSON.parse`。
- key 用 JS `escape()`（`%uXXXX`）。`bucketOf` 取 `charCodeAt(0)`，補充平面字元取低代理減 `0xDC00`；
  `a` 對 1024 取餘數，`t/h/c` 對 128。`@`、`=` 開頭直接用該符號。
- 欄位查 [handleDictionaryAPI.ts](./src/api/handleDictionaryAPI.ts) 的 `KEY_MAP`：`t` 詞目、`h` 音讀陣列、`_` id、`=` audio_id、
  `T` 羅馬字、`d` 義項、`f` 釋義、`e` 例句、`r` 部首、`c/n` 總／部首外筆畫、`s/a` 同／反義、`B` 異用字、`D` 方言音。
- **ptck 的 T 欄**：同一音讀的又音以 `/` 分隔，`decorateRuby()` 拆主讀音與又音。逐段用 `normalize('NFC')` 比對去重，
  寫回一律 **NFD**，由 `vp run check:data` 把關。只處理此欄，勿全域 normalize 詞目 key、釋義或其他欄位。

## 上游資料管線與現況

GIF 缺字標記保留原圖，文字只供語義用途。同步 `moedict-process` 的 `gif-markers.json`、`gif-semantics.json` 到 `data/sources/`，
用 `vp run build-gif-markers`、`vp run build-search-index` 重建並一併提交 `src/generated/gif-markers.json` 和搜尋索引（離線 App 直接引用本專案 `src/`）。
不可用檔名推算碼位、全域替換或改 pack。更新與驗證見 [README](./README.md#gif-缺字標記)。

台語 CSV 來自 `g0v/moedict-data-twblg/uni/`。`詞目總檔.csv` 屬性 2（無義項音讀）只追加到既有 ptck 詞條：
`{T, d: [], reading?}`，不複製主編碼（前端會把 `_` 當音檔 ID）。**沒有 pack 的詞目只收在 `t/index.json`，禁止批次回填。**

唯一例外是逐筆核實的 pin（如「長褲」）：

1. 確認已列在 `t/index.json`、ptck 無此 key，且 `sutian.moe.edu.tw` 的詞目、音讀、無義項標記都相符，`/tshiau/` 只有一筆完全符合。
2. 在 [pinned-no-definition.json](./data/sources/twblg-overrides/pinned-no-definition.json) 記錄 `source_entry_url`、`source_search_url`、
   `source_note`、`verified`（YYYY-MM-DD）。跑 `vp run twblg-pins:inject`，只建立一筆 `{"T":"…","d":[]}`，不加 `_`、`reading` 或音檔。
3. `vp run twblg-pins:check` 已納入 `vp run check:data`。連網核實用 `vp run twblg-pins:verify-upstream`（可加 `--update-verified`），
   只在每週排程或手動執行，**不可加入 PR／push CI**。`data/sources/` 不隨字典上傳。

`又音.csv` 依主編碼對 `_` 追加到 `T`；類型 2（俗唸作）、3（合音唸作）已合併，不保留類別。
`x-異用字.json` （上游 `437588d`）由 `scripts/inject-twblg-variants.py` 按 id 注入 `B`，只在 `t` 顯示。
`語音方言差.csv` 僅部分進 `D`，UI 未顯示；整詞替代的 `詞彙方言差.csv` 尚未整合。

## R2 buckets 與資料上傳

| Binding    | Production         | Staging/Preview            |
| ---------- | ------------------ | -------------------------- |
| DICTIONARY | moedict-dictionary | moedict-dictionary-preview |
| ASSETS     | moedict-assets     | moedict-assets-preview     |
| FONTS      | moedict-fonts      | moedict-fonts-preview      |

字典與筆順的上傳語意不同：**字典覆寫原物件，筆順先完成整版驗證才切換指標**。改 `src/` 或 `worker/` 另須走部署流程。

### 字典上傳

1. 改 pack 後跑 `vp run build-search-index`、`vp run build-pinyin-lookup`，連同重建的 `search-index/`、`lookup/pinyin/` 一起上傳，勿手改衍生檔。
   跑 `vp run check:data`（`scripts/check-dictionary-data.mjs`）。`{a,t,h,c}/xref-by-id.json` 都必須存在且為 JSON 物件；`t` 必須非空，`a/h/c` 的 `{}` 對應 API fallback。
   這是跨語言音讀 id 索引，與 `B` 不同，查不到個別 id 屬正常情形。
2. `sh commands/upload_dictionary.sh` 用 rclone **sync**，預設 `r2:moedict-dictionary-preview`；正式站須先獲授權，設 `R2_BUCKET=moedict-dictionary`。
   同步範圍含四個 pack、四個語言目錄、搜尋與拼音索引、`translation-data/`。CNS 全字庫另用 `UPLOAD_SCOPE=cns`。
3. **本機缺檔會刪遠端物件**。先看 dry-run；任何未核准的刪除都要中止。先更新並審閱 PATH inventory，才能改
   [dictionary-deletion-allowlist.txt](./data/sources/dictionary-deletion-allowlist.txt)。每行精確列出 `<remote>:<bucket>/<scope>/<relative-path>`，
   不接受 basename、glob、regex 或萬用字元。
4. Cloudflare API 實測全帳號約 1,100 次／5 分鐘。批量操作並發 **≤8**；429（971）用指數退避重試，驗證 GET 也要處理限流。
   未設定 rclone 時，單一物件可用 `wrangler r2 object put <bucket>/<key> --file=… --remote`，授權規則相同。

字典同步後才寫 `dictionary-corpora/<digest>/manifest.json` 與 `dictionary-corpus/current.json`。
清單的 SHA-256 只用於快取失效。同步期間可能新舊混讀，**退回舊指標不能還原已覆寫的資料**。更新字典無須重部署 Worker。

## 筆順 JSON（`/api/stroke-json`）與 6,063 字語料管線（atomic corpus model）

操作範例與完整驗證流程見 [README_CDN.md 第三節](./README_CDN.md)。字集只認教育部 `stroke-order.learningweb.moe.edu.tw/download/6063png.zip` 的 6,063 個不重複檔名，
禁止猜 ID 或 Big5 範圍。單字用 `commands/fetch-moe-stroke.mjs` 讀 `dictView.jsp?ID=<十進位碼位>` 的 XML。
勿提交 `.moe-stroke-corpus/`、`.moe-stroke-fetch/` 產物。

### 上傳與驗證

- `commands/sync-moe-stroke-corpus.mjs` 只用目標環境當次建置的 `dist/cf_moedict_webkit_neo/wrangler.json` 核對 ASSETS 桶。
  先用 `CLOUDFLARE_ENV=staging vp run build`，搭配 `CLOUDFLARE_ENV=staging` 跑 `--upload=staging`。
  全量驗證通過、指標推進後，獲授權才可清掉 `CLOUDFLARE_ENV`，重建 production 並跑 `--upload=production`。
  **語料與 Worker 各自必須先 staging 再 production。**
- **同一桶一次只能有一個上傳程序**。開始與推進前比對兩次 pointer，發現別人已推進就中止；比對與寫入之間仍有競態，並非 CAS。
  上傳不接受 `--limit`、`--allow-partial`、`--skip-verify`。
- `runAtomicCorpusUpload` 用排序後的 hex:sha256 計算 digest。先把全套 `stroke-json/<小寫 hex>.json` 寫到
  `stroke-corpora/<corpusDigest>/`，再寫 `manifest.json`。不可覆寫舊版或清掉舊前綴。用認證 GET 重讀清單與每個物件，核對 bytes、SHA-256；
  全過才記錄舊指標（`scripts/lib/stroke-corpus-state.mjs` 每環境保留 20 筆）並更新 `stroke-corpus/current.json`。失敗保留原指標。
- 唯讀全量核驗只在操作者明確要求時跑 `--verify-only=staging` 或 `--verify-only=production`（約 53 分鐘，無續跑）。
  上傳／驗證暫態重試預設 5／8 次，讀 pointer 沿用驗證策略，確定不存在（404）直接回 `null`。

### 請求處理

`/api/stroke-json/<cp>.json` 的 GET／HEAD 由 `src/api/handleStrokeAPI.ts` 驗證 pointer、manifest、digest、筆數與碼位白名單，再串流版本化物件。
以 `Access-Control-Expose-Headers` 公開 ETag，支援 `If-None-Match` 與 304。缺指標、清單、應有的物件或校驗失敗，一律 **503 no-store**，不可退回扁平 key 或公開 CDN。
每個 isolate 對同一 ASSETS binding 記住指標與清單結果 10 分鐘（含失敗）；白名單外的碼位僅記在記憶體（512 筆／5 分鐘）。
GET 經 `peekStrokeCorpusDigest` 取得 digest，內部快取 key 加 `__moedict_stroke_digest`；取不到就跳過快取讀寫。

## 邊緣快取（src/api/cache.ts）

| 內容              | browser / Worker-edge TTL（`caches.default`） |
| ----------------- | --------------------------------------------- |
| 詞條 JSON（dict） | 300s / **86400s** + SWR 7d                    |
| index / lookup    | 60s / 300s                                    |
| /api/config       | 60s / 300s                                    |
| search-index      | 3600s / 7d                                    |
| HTML shell        | 0 / 60s                                       |
| 字圖 PNG          | 1d / 1y                                       |

Emoji 字圖使用獨立的 Worker 快取版本 `EMOJI_GLYPH_VERSION`，不讀舊的叉號圖；
頁面字圖 URL 也帶 `?emoji=<版本>`。新的 Emoji PNG 回應不進 Zone CDN；首次發布後，
曾在 Zone CDN 快取的無版本 PNG URL 仍需在發布窗口另行清除 Zone 快取。

1. **Worker Cache API**：看 `X-Moedict-Edge-Cache`。`dispatch()` 只存 GET 200、有正 `s-maxage` 的非 HTML 回應，
   排除 `no-store`、`private`、`Set-Cookie`。先將保留完整 `s-maxage` 的 clone 寫入 `caches.default`。HTML shell 即使有 TTL 也不進此層。
2. **Zone CDN**：看 `cf-cache-status`／`Age`。`shouldBypassZoneCdn` 涵蓋字典、清單、搜尋、xref、筆順、CNS 與相容 JSON 路徑；
   排除 HTML、hashed assets、`/api/config`。命中與未命中都只對外送回應套 `applyZoneCdnBypassHeaders`：
   `Cloudflare-CDN-Cache-Control`、`CDN-Cache-Control` 設 `no-store`，移除 `s-maxage` 與 `stale-while-revalidate`（SWR），保留瀏覽器 `max-age`。
   舊 Worker 快取在過期前仍可能帶舊版本標頭。

**改路由或資料時，先確認失效方式：**

- `worker/index.ts` 的 `isEntryRoutePath` 預設把未知 `/api/*` 放入字典 digest 命名空間。新 API 必須納入字典 inventory 或明確排除，
  現有例外為 `/api/stroke-json/*`、`/api/cns/*`、`/api/cache/purge`、`/api/config`。digest 只進內部 key，不外洩到公開 URL 或標頭。
- `src/api/r2-json-cache.ts` 對 pack、xref 等做 10 分鐘 isolate memo。**僅 production 設 `DICTIONARY_PUBLIC_READS="1"`**：
  `fetchDictionaryObjectText` 對 pack、xref、search-index、index 使用 `DICTIONARY_BASE_URL/<key>?v=<digest>`（一天）。
  缺有效指標、URL 或 fetch，遇例外或非 200／404 時改讀 binding。`cfdict.xml`／`cfdict.txt` 保持 binding 串流。
- CNS 用原 URL，沒有 digest。`POST /api/cache/purge` 需 `CACHE_PURGE_TOKEN`（Bearer 或 `X-Cache-Purge-Token`）和核准的 tags；Zone Cache-Tag purge **清不掉 `caches.default`**。
  CNS 上傳後可能仍須等 86400 秒加 SWR。`r2-assets` 靜態物件也不隨字典或筆順 digest 失效。
- `src/utils/image-generation.ts` 的字型 probe、glyph SVG、TW-Kai、Tauhu、Fira Sans 依序查 isolate、`src/utils/edge-object-cache.ts`、R2。
  colo 快取含 404，TTL 30 天，快取不可用時直讀 R2。失效須遞增 `FONT_OBJECT_CACHE_VERSION`。維持每請求與 isolate 各 2 個分片上限、每請求 20 MB 字型預算。

## 部署（零停機兩階段 rollout，這是規範不是建議）

**禁止裸 `wrangler deploy`。** 依[零停機部署筆記](./notes/零停機部署筆記.md)使用 [package.json](./package.json) 的兩條獨立指令，禁止串接或跳過人工審核。

1. `bun run deploy:staging`：只上 staging（`https://cf-moedict-webkit-neo-staging.audreyt.workers.dev`）。
   final smoke 通過後自動記錄 git SHA 與 client manifest digest，無須手動存 approval。
2. **先看 staging 證據並取得 production 授權**，再執行 `bun run deploy`。正式環境重建的 SHA 與 digest 必須與 approval 一致，否則停止。
   `release-deploy.mjs` 在變更 Worker 前核對；此時 `release-publish.mjs` 已先發布 R2，不能靠這道檢查攔截 R2 寫入。

### 建置與環境隔離

- 每個環境一次 `vp run build` → `scripts/release-publish.mjs` → `scripts/release-deploy.mjs`，**publish 與 rollout 之間絕不重建**。
  只發布 R2 用 `deploy:publish-only:staging`／`deploy:publish-only`，仍須遵守正式站授權。
- 環境在建置時決定。staging 每段設 `CLOUDFLARE_ENV=staging`，production 每段用 `env -u CLOUDFLARE_ENV`。
  兩個腳本讀同一份 generated config，若 Worker 名稱、桶或 `targetEnvironment` 不符，從該環境的建置重新開始，不要混用舊產物。
- 在 `wrangler.jsonc` 的 `env.staging` 重列 `vars`、`r2_buckets`、`kv_namespaces`、`durable_objects`、`services`、`version_metadata` 等不繼承的設定。
  兩邊都要 `CF_VERSION_METADATA`，不可加 `type`。staging 綁 preview 桶，但 `ASSET_BASE_URL`、`DICTIONARY_BASE_URL` 仍指向正式公開網址，
  不能用公開網址驗證 preview 物件。正式站 secrets 為 `CACHE_PURGE_TOKEN`、`CLOUDFLARE_API_TOKEN`，勿記錄值。
- publish 與 rollout 各自在寫入前跑 `scripts/lib/stroke-corpus-preflight.mjs`。只讀筆順 pointer 和 manifest，核對 schema、6,063 筆、
  總 bytes、digest 並從清單重算雜湊。任一不符就中止該階段。這不驗證物件內容，不要把全量核驗接進部署。

### 發布、診斷與復原

- `X-Moedict-Version` 是 `CF_VERSION_METADATA.id`（UUID）；`X-Moedict-Release` 是非空 `.tag`（短 git SHA + `-` + digest 前 12 碼）。
  `dist/client/` 發布到 `releases/<release-id>/`，hashed assets 另存 `immutable/assets/`。
  先讀 `SITE_ASSETS` 再讀 R2 release；資產還可查 immutable 和 legacy fallback。shell 缺失見「未命中詞條的 HTTP 狀態」。
- 新版 **0%**、舊版 100%，等 30 秒做 override smoke；只有已知舊版可逐路由每 10 秒再試，最多 6 次。
  通過才切新版 **100%**、舊版 0%，等 30 秒後需連續健康 **至少 120 秒**。只在單一 60 秒寬限期容許舊版，每見一次重算健康時間。
  逾期、非 200、缺標頭、第三版或網路錯誤即失敗並回滾，通過才 finalize。線上驗證加 `_probe` 避開 HTML 短期快取。
- 緊急復原（`scripts/release-rollback.mjs`）見[人工復原手冊](./docs/superpowers/recovery.md)。用 `bun run deploy:rollback:staging -- <known-good-version-uuid>`
  或 `bun run deploy:rollback -- <known-good-version-uuid>`，明確指定已知良好的 UUID，不能猜上一版。rollback 不做筆順 preflight。
  切換後等 30 秒，檢查 `/`、`/api/config`、`/api/萌.json`（不依賴 hashed assets）；失敗自動還原原版本，還原也失敗時一併回報。

## 延伸參考

- [跨 session 架構筆記](./memory/MEMORY.md)：新舊版對照、CDN 位址。
- [台語羅馬拼音索引施工計畫](./台語羅馬拼音索引施工計畫.md)：pinyin lookup 設計。
