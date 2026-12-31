# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 專案性質

個人靜態部落格與作品集：Jekyll + GitHub Pages，內容為 Markdown + Liquid 模板。
**沒有測試、沒有 lint、沒有前端建置工具**（無 npm / webpack / SCSS 編譯）；CSS 與 JS 都是直接手寫的靜態檔。

## 開發指令

本機沒有安裝 Ruby，**所有 Jekyll 操作一律透過 Docker 執行**（需先啟動 Docker Desktop）。這條只適用於作者的電腦；Claude Code 雲端環境有 Ruby 3.3，可以直接 `bundle install`、`bundle exec jekyll build`：

```bash
docker compose up          # 前景執行，Ctrl+C 停止；預覽 http://localhost:4000
```

```bash
docker compose up -d       # 背景執行
```

```bash
docker compose restart jekyll   # 改完 _config.yml 後必須執行
```

- 首次啟動要拉 `ruby:3.3` 並跑 `bundle install`（數分鐘）；結果存在具名 volume `bundle-cache`，之後很快。
- 手機實測用 `http://<本機區網 IP>:4000`（compose 已帶 `--host 0.0.0.0`）。
- 改 Markdown / CSS / layout 會自動重建；**只有 `_config.yml` 不會**，必須重啟容器。
- 驗證 CSS 改動時請在瀏覽器 DevTools 勾選 Network → Disable cache，否則容易誤判。

部署：推送到 `main` 即自動發版。GitHub Pages CDN 快取 `max-age=600`，剛推完會看到舊版，用 cache-buster 驗證：

```bash
curl -sL "https://myblog.shilvain.com/?cb=$(date +%s)" -H "Cache-Control: no-cache"
```

## 不可移除的設定

這四處都是踩過坑之後才加上的，改動前務必先確認：

- **`_config.yml` 的 `theme: null`** —— `github-pages` gem 會強制帶入 `jekyll-theme-primer`，其 `assets/css/style.scss` 編譯後與本站 `style.css` 撞到同一輸出路徑並整份覆蓋（線上不受影響，本地會失去所有自訂樣式）。快速檢查：
  `curl -s -o /dev/null -w "%{size_download}" http://localhost:4000/assets/css/style.css` 應等於 `assets/css/style.css` 檔案大小；若約 136000 就是主題又蓋回來了。
- **`docker-compose.yml` 的 `--force_polling`** —— Windows bind mount 不會把檔案變更事件傳進 Linux 容器，少了它存檔不會觸發重建。（Jekyll 啟動時的 Windows 警告可忽略。）
- **`Gemfile` 的 Jekyll 版本只由 `github-pages` gem 決定** —— 讓本地 Jekyll 版本與線上一致（目前 3.10.x），不要另外指定 `jekyll`。`webrick` 也不可移除：Ruby 3.0 起不再內建，少了它本機預覽伺服器起不來。要加 plugin 前先確認在 GitHub Pages 支援清單內。
- **`_config.yml` 的 `exclude` 需含 `CLAUDE.md`** —— 根目錄的 `.md` 會被 Jekyll 當成頁面解析，本檔內文的 Liquid 標記（例如未配對的 raw 標籤）會讓整個建置失敗。另外 `exclude` 一經寫出就是「取代」而非「附加」預設清單，所以 `Gemfile`、`vendor/` 等必須一併列出，否則會被複製進 `_site`。

## 架構

版型只有兩個，兩者結構幾乎相同（`.container` > header / `.main-content` / `.sidebar`），差別只在文章頁多包一層 `<article>` 與底部標籤列：

- `_layouts/default.html` —— 首頁與一般頁
- `_layouts/post.html` —— 文章頁

`_includes/head.html`、`_includes/header.html`、`_includes/sidebar.html` 為兩個版型共用。**`<head>` 的內容一律改 `_includes/head.html`，不要改回個別 layout** —— meta 標籤散在兩份 layout 時，加標籤要同步改兩處，漏掉一邊不會報錯、只會有一種頁面少了分享預覽。裡面包含 title、description、Open Graph / Twitter Card、canonical、favicon 與 CSS/JS 引入。

`head.html` 有三個不明顯的地方：

- **標題會去重** —— `page.title` 與 `site.title` 相同時只輸出一次，避免變成「站名 | 站名」。目前首頁的兩者不同，所以會串接成「Shilvain's Blog | Shilvain Hsieh | Senior Backend Engineer」。
- **描述是三層 fallback** —— `page.description` → `page.excerpt` → `site.description`。第二層是保險而非好結果，詳見下方「撰寫文章」。
- **描述用 `escape_once` 而非 `escape`** —— `page.excerpt` 是 HTML，裡面的 `>` 已經是 `&gt;`，再套 `escape` 會變成 `&amp;gt;` 而在卡片上顯示出字面的 `&gt;`。

改任何 Liquid 模板時共通的一個陷阱：**`comment` 區塊裡也不能寫出字面的 Liquid 標籤**。Liquid 連註解內部都會 tokenize，在說明文字裡寫一個標籤語法就會讓整份建置失敗（訊息形如 `Tag '...' was not properly terminated`）。要在註解裡提到某個標籤，改用文字描述它。
**內容大多由 `_data/` 驅動，改資料不必改模板**：`navigation.yml`（導覽列）、`socials.json`（側欄社群連結，需有 `name` + `url`，`external: true` 才開新分頁）、`projects.yml` + `skills.json`（`portfolio.md`）、`series.yml`（系列名稱）、`photo_sizes.yml`（照片尺寸）、`vocab.yml`（英文單字卡）。YAML 與 JSON 皆可，`site.data` 兩種都讀得到。

### 分類系統（改分類時最容易漏掉的一點）

文章以 front matter 的 `categories`（大分類，一篇一類）與 `tags`（細標籤，可多個）分類。現有分類：後端開發 / 基礎建設 / 工具與AI / 旅遊與美食 / 育兒與母嬰 / 生活。

- **分類名稱不可含空白** —— Jekyll 對字串形式的 `categories` 會以空白切分，所以是「工具與AI」而非「工具與 AI」。
- **顯示順序寫死在兩個地方，必須同步更新**：`blog.md` 與 `index.md` 開頭各有一行
  `{% assign ordered = "後端開發,基礎建設,工具與AI,旅遊與美食,育兒與母嬰,生活" | split: "," %}`。
  `site.categories` 沒有穩定排序，故明確指定；漏改不會出錯——未列入的分類自動補在後方，無分類文章歸入「未分類」，文章不會消失。
- **分類不影響網址** —— permalink 為 `/:year/:month/:day/:title.html`，不含 `:categories`，調整分類不會產生死連結。
- 首頁的分類卡片（篇數、最新文章）由 `site.categories` 自動帶入，新增文章不需回頭改 `index.md`。
- 首頁「精選文章」區塊預設隱藏，文章 front matter 加 `featured: true` 才出現（最多 5 篇）。

### 更新日期（`last_modified_at`）

- **只能手動填** —— 自動抓 git 時間的 `jekyll-last-modified-at` 不在 GitHub Pages 支援清單內。欄位名刻意用 `last_modified_at`，`jekyll-sitemap`（`<lastmod>`）與 `jekyll-feed`（`<updated>`）不必改程式碼就會讀它。
- **有效性規則只寫在 `_includes/updated-date.html`** —— 更新日期必須晚於發布日期才採用，否則視為填錯而忽略。文章頁的「更新：」、`head.html` 的 `article:modified_time`、排序全都呼叫它。sitemap 與 RSS 直接讀原始值，不受這條保護。
- **排序在 `_includes/updated-sort.html`** —— Liquid 的 `sort` 無法「沒填就退回另一個欄位」，因此自組「日期:倒數名次:索引」字串排序，呼叫端取最後一段轉成數字再回陣列取文章。用在 sidebar 的「最近更新」與首頁分類卡片的「最新：」。
- **只有上面兩處照更新日期排**；`blog.md` 文章列表與前一篇／後一篇維持照發布日期，刻意不改，避免列表順序隨修改跳動。
- 兩個 include 都靠「include 內 assign 的變數會留在呼叫端」把結果傳回（`updated_at`、`updated_keys`）。

### 系列文章

front matter 寫 `series`（代號）與 `series_order`（順序），文末就會由 `_includes/series-nav.html` 輸出系列導覽；同系列滿 2 篇才顯示。代號對應的顯示名稱在 `_data/series.yml`，新增系列要在那裡加一行，漏了只會顯示成「系列文章」。

### 照片（`_includes/photo.html`）

```liquid
{% include photo.html src="Travel/Taipei/Shilin/2026-12/shinshin_shoyu.jpg" caption="醬油拉麵" %}
```

- `src` 是 `assets/images/` 底下的相對路徑，`caption` 同時當作圖說與 `alt`。兩張並排外層包 `<div class="photo-pair">`，三張包 `<div class="photo-trio">`。
- **新增、搬移或換掉照片後，要重新產生 `_data/photo_sizes.yml`**（指令在該檔檔頭；資料夾多一層時指令也要補一層）。漏了不會報錯，只是少了 `width`／`height`，捲動時版面會跳動。
- 照片規格與 EXIF 處理見美食文章的 skill 與 rules，非美食文章也適用，但不會自動載入，要自己去讀。

### 英文單字卡（`_includes/vocab-cards.html`）

國小、國中兩篇單字文章的內容都在 `_data/vocab.yml`，以 `level`（`elementary`／`junior`）選擇，增減單字或主題只改資料檔。`yes`、`no`、`on`、`true` 這類字要加引號，否則 YAML 會讀成布林值。

### 網域

正式網域是 `myblog.shilvain.com`。換網域時 `CNAME`、`_config.yml` 的 `url`、`robots.txt` 的 Sitemap 三處要一起改。`robots.txt` 不能加 front matter，否則會被套上版型包成 HTML 而失效。

### assets/js/site.js

單一 IIFE，最後依序呼叫 `initTheme()` → `initNav()` → `initTables()` → `initScoreCards()` → `initAlerts()` → `initCategoryNav()` → `initPostToc()` → `initPostSwitcher()` → `initStars()` → `initFloatPager()` → `initMapLinks()` → `initLightbox()`，**前三者順序有相依性**：`initScoreCards` 會把控制列插到 `.table-scroll` 之外，前提是 `initTables` 已先包好容器。`initPostSwitcher` 也必須在 `initCategoryNav`、`initPostToc` 之後：它會把分類／目錄按鈕搬進同一排。

- `initTheme()` —— 白天／晚上模式的切換按鈕（`_includes/header.html` 的 `.theme-toggle`）。**載入時的模式不是它決定的**，而是 `_includes/head.html` 在 CSS 之前的內嵌腳本先設好 `html` 的 `data-theme`（light/dark）與 `data-theme-mode`（auto/light/dark），否則晚上會先閃一下白底。規則：localStorage 的 `theme` 有手動選的就照用，否則依訪客裝置時間 17:00–08:00 為深色（08:00 起淺色）。`initTheme` 負責按鈕循環（自動 → 與目前相反的手動模式 → 另一個手動模式 → 自動）、自動模式下每分鐘與分頁切回前景時重新判斷、跨分頁同步。**時間範圍寫在兩處**（`head.html` 內嵌腳本與 `site.js` 的 `THEME_DARK_FROM`／`THEME_DARK_UNTIL`），要改必須一起改。Mermaid 依載入當下的模式選主題，開著頁面切換不會重畫。
- `initAlerts()` —— 把 GitHub 警示框語法（`> [!NOTE]`、`[!TIP]`、`[!IMPORTANT]`、`[!WARNING]`、`[!CAUTION]`）轉成帶標題與顏色的提示框。kramdown 不認得這個語法，會輸出成一般引用並留著 `[!NOTE]` 字樣；文章維持 GitHub 的寫法即可，全站通用。
- `initCategoryNav()`、`initPostToc()` —— 文章列表頁的浮動分類清單與文章頁的目錄，兩者共用 `buildFloatNav()` 建構面板、開關與捲動高亮；目錄只抓 `h2`／`h3`。

- `initStars()` —— 推薦星級（`_includes/stars.html`）的動畫。星星預設就輸出最終星數，JS 只負責加 `stars--pending` 歸零、進入畫面後換 `stars--play` 逐顆亮起，滿分（`stars--full`）多一道掃光；不支援 IntersectionObserver 或開了減少動態效果時不介入。`stars.html` 的輸出**必須維持單行、星星之間不能有空白**：它嵌在 Markdown 段落中間，換行會被 kramdown 拆段；空白會讓灰、金兩層字寬不一致，半星切歪。
- `initFloatPager()` —— 文章頁右下角「目錄」上方的浮動前後篇按鈕（`_layouts/post.html` 的 `.float-pager`）。按鈕是純 HTML/CSS，沒有 JS 也能換篇；JS 只負責在底部的 `.post-pager` 捲進畫面時加 `is-hidden` 把它藏起來。位置靠 CSS 的 `bottom` 讓出目錄按鈕的高度，**改了 `.float-nav__toggle` 的尺寸或 `.float-nav` 的位置，要一併調整 `.float-pager` 的 `bottom`（桌機與手機各一處）**；沒有目錄的頁面用 `:has()` 降回底部。
- `initPostSwitcher()` —— **所有頁面**右下角的「文章」按鈕，與該頁既有的浮動按鈕並排在 `.float-nav__row`：文章頁是「目錄」、文章列表頁是「分類」，首頁、作品集、404 沒有就自建 `.float-nav`。面板含搜尋框（比對標題、標籤、分類名，搜尋中分類旁顯示符合篇數，Enter 開第一筆）與依分類分組的文章清單；文章頁會展開並標示目前這篇，其他頁面分類全部收合。**文章清單在第一次打開時 fetch 文章列表頁、解析 `.post-index__group` 而來，網址來自 `_includes/head.html` 的 `<meta name="post-index">`**（放在共用的 head 才每頁都有；人在文章列表頁時直接讀目前 DOM，不另發請求）。分類順序因此只維護在 `blog.md`，不要在 layout 裡另外用 Liquid 輸出一份清單；改了 `blog.md` 的 `.post-index__group`、`.post-index__link`、`.tag` 結構時要一併確認這裡。兩個面板一次只開一個。
- `initMapLinks()` —— 內容區（`.main-content`）裡連到 Google 地圖的連結自動加 `target="_blank"` 與 `rel="noopener"`，讀者看完位置可以回到文章。**依網址判斷，文章裡照一般 Markdown 連結寫即可，不必加 IAL**；其他外部連結刻意維持原分頁開啟。
- `initLightbox()` —— 照片檢視器。`_includes/photo.html` 的照片仍是連到圖檔的一般連結（沒有 JS、或 Ctrl／⌘ 點開新分頁時照舊），JS 攔下一般點擊，改在頁面上方開全螢幕檢視層，避免在 LINE 等 App 內建瀏覽器整頁換成圖檔後回不來。可用 ×、點空白處、Esc 或返回鍵關閉（開啟時 `history.pushState` 多記一筆，返回鍵只關檢視器）；左右按鈕、方向鍵、手機左右滑切換本頁所有照片。只抓 `.main-content .photo > a`，CUV 那篇的 `.shot` 插圖不受影響。
- `initTables()` —— Markdown 產生的 `<table>` 沒有容器，寬表格會撐破版面；純 CSS 解不掉（`min-width` 加在 table 上時捲軸會落在父層），故用 JS 包一層 `.table-scroll`。手機版的表格有 `min-width: 600px`，欄位少的表格（例如美食文章的價格表）在表格後加 `{: .table-fit}` 取消，照螢幕寬度排、最後一欄不換行。
- `initCategoryNav()` —— 文章列表頁右下角的浮動分類清單（只在頁面有 `.post-index` 時建立）。清單項目**從 DOM 上的 `.post-index__group h2[id]` 讀出**，刻意不再維護第四份分類表：`blog.md` 與 `index.md` 已各有一份寫死的 `ordered`，從 DOM 讀取可讓未列入 `ordered` 的分類與「未分類」自動出現。跳轉用原生錨點連結（無 JS 時仍可用），平滑捲動與固定頂欄的偏移交給 CSS 的 `scroll-behavior` / `scroll-margin-top`。
- `initScoreCards()` —— 「主觀評分表」的漸進增強。分數維護在文章 Markdown 表格裡（無 JS 時仍讀得到原始評分），滑桿與加權總分列由 JS 動態補上。用法：在 Markdown 表格後加一行 kramdown IAL `{: .score-card}`（範例見 `_posts/2026-09-06-2026年CUV大比拚.md`）。欄位角色**由表頭文字決定、不綁順序**：表頭「權重」= 權重欄（必要）、「說明」/「備註」= 純文字欄、第 1 欄 = 面向名稱、其餘每欄各為一個受評對象。權重欄填 `+` 的列是「加扣分項」，直接加到總分、不參與加權平均。

### 樣式

`assets/css/style.css`（單檔約 2,000 行），色彩與尺寸走 `:root` CSS 變數。

**內容區的顏色一律用 `:root` 的變數，不要寫死色碼**：每個變數在 `html[data-theme="dark"]` 都有對應的深色值，寫死的顏色在晚上模式會變成一塊白底或看不清的字。新增顏色時，在 `:root` 加變數並在深色區塊補上值。例外是左側 header、右側 sidebar 與右下角浮動按鈕／面板：它們本來就是深色面板（`--panel-bg`），兩種模式共用，裡面的 `#fff` 等色碼是刻意的。內文連結用 `:where(.main-content a)` 上色，權重為零，卡片標題、標籤等自訂顏色的連結不受影響。桌機為「固定左側 header + 固定右側 sidebar + 中間內容」三欄式；`@media (max-width: 768px)` 切換手機版：導覽列改漢堡選單、側邊欄改滿版頁尾、表格加橫向捲動容器。標籤樣式 `.tag` 由文章列表（`blog.md`）與文章頁底部（`_layouts/post.html` 的 `.post-tags`）共用。

## 撰寫文章

**個人評比美食的文章**（「旅遊與美食」分類的吃喝逛合集、麵包店筆記、餐廳心得）分成三層，依 Claude 架構師的分類各放一處：

- **流程** → skill `.claude/skills/food-review-post/SKILL.md`：判斷文章類型、動筆前要問使用者的資訊、照片處理步驟、更新既有文章的清單、完成前檢查。Claude 依 description 判斷是在寫美食文章時載入。
- **格式** → rules `.claude/rules/美食評比文章.md`：front matter、結構範本、評價句型、價格與日期、照片版面。只在讀寫 `paths` 列出的美食文章時自動載入；**新增檔名不符合這些樣式的美食文章，要把檔名加進 `paths`**。
- **強制** → hook `.claude/hooks/check-image-exif.sh`（`.claude/settings.json` 的 PreToolUse）：Claude 執行 `git commit` 前檢查要提交的 JPEG，含 EXIF（可能有拍攝位置）就擋下。不依賴 Python 或 jq，Windows 的 Git Bash 也能跑。

**評比類但不是美食的文章**（汽車保養廠、產後護理之家等）不在上述 `paths` 內，不會自動載入規則；星級、評價句型與照片寫法請比照美食規則，動筆前先讀那份檔案。

Jekyll 不處理 `.` 開頭的資料夾，這些檔案都不會被發布到網站。

```yaml
---
layout: post
title: "Swagger"
date: 2026-09-02
categories: [後端開發]
tags: [dotnet, api]
description: "在 .NET 專案導入 Swagger 的設定步驟，含 csproj 與 Program.cs 的調整。"
---
```

- **任何程式碼、指令、XML/YAML/JSON 一律放進 ` ``` ` 圍籬，沒有例外**，並標上語言（`bash` / `csharp` / `xml` / `yaml` / `json` / `powershell` / `text`）。這是本專案踩過最大的坑：2026-09 以前的文章把指令當一般段落寫，12 篇有 8 篇的內容在網頁上是壞的。裸寫會同時觸發四種破壞，而且**原始檔看起來完全正常，只有渲染後才看得出來**：
  - `<PropertyGroup>`、`<targets>`、`ILogger<Program>` 被當 HTML 標籤**整段吃掉**（NLog 那篇曾整份 34 行設定檔只剩一行）
  - `--global` → `–global`（kramdown 把雙減號轉成 en dash，指令無法執行）
  - `'字串'` → `‘字串’`（直引號轉彎引號，複製後語法錯誤）
  - `D:\path`、`\s+`、`\033[30m` 的反斜線被當跳脫字元**吃掉**
  
  前後兩項是內容真的遺失，不是顯示問題。檢查方式：改完後看渲染結果，不能只看原始碼。
- **新增或修改文章時，一定要檢查描述存在，而且是兩個地方**：front matter 的 `description`，以及正文標題之後要先有一段說明文字才進入程式碼／指令／表格。省略 `description` 不會讓建置失敗，摘要會 fallback 到 `page.excerpt`，但這個專案的技術筆記多半是「標題 → 直接上程式碼」，抓出來的摘要會是一段指令或 mermaid 語法。
- 別把含真實路徑、密鑰、內網位址的指令放在文章開頭 —— 沒寫 `description` 時那段會被送進 `<meta name="description">` 並被搜尋引擎索引。
- 大幅修改舊文章時，在 front matter 加 `last_modified_at: 2026-10-31 14:00:00 +0800`，文章頁會顯示更新日期，並排進 sidebar「最近更新」。同一天內要帶時間：只寫日期會被當成 00:00，可能早於當天帶時間的 `date` 而被忽略。
- 推薦星級用 `{% include stars.html score=4.5 %}`（0～5，可半星），可以直接寫在段落中間。不要手打 `★★★★★`：那只是靜態文字，給不了半星，螢幕閱讀器也會唸成五個符號。
- 想換某篇的分享縮圖，在 front matter 加 `image:`；縮圖只能是 jpg/png，`.ico` 不能用（那是 favicon 的格式）。
- 檔名必須是 `YYYY-MM-DD-標題.md`，否則不會被當成文章。
- **網址的日期取自 front matter 的 `date`，不是檔名**（例如 `2026-12-19-中山吃喝逛.md` 的 `date` 是 12-20，網址就是 `/2026/12/20/`）。文章發布後不要改 `date`，舊連結會失效。
- **`date` 晚於建置時間的文章不會產生**，也不會報錯。當天發文只寫日期最保險。
- 站內連到其他文章用 `{% post_url 2026-10-21-買新車 %}`，參數是檔名去掉 `.md`。改檔名時要同步改所有引用，否則整個建置會失敗。
- front matter 不可省略，缺少時標題會由檔名推導。
- **內容含 `{{ }}` 時要用 `{% raw %}` 包起來**（例如 Docker 的 `--format "table {{.Names}}"`），否則 Jekyll 會當成 Liquid 變數解析並輸出空字串。
- **Mermaid 圖表與數學公式要在 front matter 開啟才會渲染**：`mermaid: true` 會載入 Mermaid、`math: true` 會載入 KaTeX（`_includes/head.html`，從 jsDelivr 載入）。沒開的頁面，` ```mermaid ` 只會顯示成程式碼，公式只會是純文字。兩個函式庫都不小，所以是逐篇開啟而不是全站載入。kramdown 的公式寫法是 `$$…$$`（行內與區塊都是），跟 GitHub 的單個 `$` 不同。
- **要同時呈現「原始寫法」與「渲染結果」**（例如 `Markdown語法大全`），程式碼區塊後面接 `<div class="md-result" markdown="1">`，框裡的 Markdown 會被正常解析。示範標題大小時不要放真的 `#` 標題（會多出 h1、混進目錄），改用 `<p class="md-demo-h1">`～`md-demo-h6`。
