(function () {
  'use strict';

  /* ------------------------------------------------------------------
     手機版漢堡選單
     ------------------------------------------------------------------ */
  function initNav() {
    var header = document.querySelector('.site-header');
    var toggle = document.querySelector('.nav-toggle');
    if (!header || !toggle) return;

    function setOpen(open) {
      header.classList.toggle('is-nav-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? '關閉選單' : '開啟選單');
    }

    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(!header.classList.contains('is-nav-open'));
    });

    // 按 Esc 或點擊選單以外的區域即收合
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') setOpen(false);
    });
    document.addEventListener('click', function (e) {
      if (!header.contains(e.target)) setOpen(false);
    });
  }

  /* ------------------------------------------------------------------
     替內文表格加上可橫向捲動的外框

     Markdown 產生的 <table> 沒有容器，寬表格會把整頁撐破。
     單靠 CSS 無法解決：min-width 加在 table 自身時，捲軸會落在父層而非表格上，
     因此改由 JS 包一層 .table-scroll 作為捲動容器。
     ------------------------------------------------------------------ */
  function initTables() {
    var tables = document.querySelectorAll('.main-content table');
    Array.prototype.forEach.call(tables, function (table) {
      var parent = table.parentNode;
      if (parent && parent.classList && parent.classList.contains('table-scroll')) return;

      var wrapper = document.createElement('div');
      wrapper.className = 'table-scroll';
      parent.insertBefore(wrapper, table);
      wrapper.appendChild(table);
    });
  }

  /* ------------------------------------------------------------------
     主觀評分表：權重試算

     Markdown 只寫出「面向 / 預設權重 / 各對象分數」的表格（class 為
     .score-card），權重滑桿與加權總分列都在這裡動態補上。
     分數因此仍維護在文章本文，未啟用 JS 時也讀得到原始評分。

     欄位角色由表頭文字決定，不綁死順序：
       「權重」→ 權重欄（必要）；「說明」/「備註」→ 純文字欄；
       第 1 欄 → 面向名稱；其餘每一欄各代表一個受評對象。

     權重欄填 `+` 的列代表「加扣分項」：分數不是 0~5 的評分，而是直接加到
     總分上的調整值（例如市場驗證的加減分），因此不參與加權平均。
     ------------------------------------------------------------------ */
  var MAX_SCORE = 5;
  var BONUS_MARK = '+';

  function initScoreCards() {
    var tables = document.querySelectorAll('table.score-card');
    Array.prototype.forEach.call(tables, initScoreCard);
  }

  function initScoreCard(table) {
    var head = table.tHead && table.tHead.rows[0];
    var body = table.tBodies[0];
    if (!head || !body) return;

    var roles = [];
    var subjects = []; // 受評對象所在的欄索引
    var weightIndex = -1;

    Array.prototype.forEach.call(head.cells, function (cell, index) {
      var title = cell.textContent.trim();
      if (title === '權重') {
        roles[index] = 'weight';
        weightIndex = index;
      } else if (title === '說明' || title === '備註') {
        roles[index] = 'note';
      } else if (index === 0) {
        roles[index] = 'label';
      } else {
        roles[index] = 'subject';
        subjects.push(index);
      }
    });

    if (weightIndex < 0 || !subjects.length) return;

    // 逐列讀出分數，並把權重欄換成滑桿
    var items = [];
    Array.prototype.forEach.call(body.rows, function (row) {
      if (row.cells.length !== head.cells.length) return;

      var weightCell = row.cells[weightIndex];
      var raw = weightCell.textContent.trim();
      var isBonus = raw === BONUS_MARK;
      var weight = parseFloat(raw);

      // 權重沒填數字也不是加扣分標記的列（例如原本手寫的總分列）直接略過
      if (!isBonus && isNaN(weight)) return;

      var scores = subjects.map(function (column) {
        return parseFloat(row.cells[column].textContent) || 0;
      });

      if (isBonus) {
        weightCell.textContent = '直接加總';
        weightCell.className = 'score-card__bonus-mark';
        items.push({ bonus: true, scores: scores });
        return;
      }

      var input = document.createElement('input');
      input.type = 'range';
      input.min = '0';
      input.max = String(MAX_SCORE);
      input.step = '1';
      input.value = String(weight);
      input.setAttribute('aria-label', row.cells[0].textContent.trim() + ' 的權重');

      var readout = document.createElement('output');
      readout.textContent = String(weight);

      var control = document.createElement('span');
      control.className = 'score-card__weight';
      control.appendChild(input);
      control.appendChild(readout);

      weightCell.textContent = '';
      weightCell.appendChild(control);

      input.addEventListener('input', function () {
        readout.textContent = input.value;
        update();
      });

      items.push({ bonus: false, input: input, readout: readout, weight: weight, scores: scores });
    });

    if (!items.length) return;

    // 加權總分列：逐欄產生，說明欄留白才不會讓列寬對不齊
    var footRow = table.createTFoot().insertRow();
    var totalCells = [];

    roles.forEach(function (role) {
      if (role === 'label') {
        var labelCell = document.createElement('th');
        labelCell.scope = 'row';
        labelCell.textContent = '加權總分';
        footRow.appendChild(labelCell);
        return;
      }

      var cell = footRow.insertCell();
      if (role !== 'subject') return;

      var value = document.createElement('span');
      value.className = 'score-card__total';
      var bar = document.createElement('span');
      bar.className = 'score-card__bar';
      var fill = document.createElement('i');

      bar.appendChild(fill);
      cell.appendChild(value);
      cell.appendChild(bar);
      totalCells.push({ cell: cell, value: value, fill: fill });
    });

    function update() {
      var weightSum = 0;
      items.forEach(function (item) {
        if (!item.bonus) weightSum += Number(item.input.value);
      });

      // 權重全歸零時沒有可比較的基準，直接顯示破折號
      var totals = [];
      for (var s = 0; s < subjects.length; s++) {
        if (weightSum === 0) {
          totals.push(null);
          continue;
        }

        var weighted = 0;
        var bonus = 0;
        for (var r = 0; r < items.length; r++) {
          if (items[r].bonus) bonus += items[r].scores[s];
          else weighted += items[r].scores[s] * Number(items[r].input.value);
        }
        totals.push(weighted / weightSum + bonus);
      }

      var best = Math.max.apply(null, totals.map(function (total) {
        return total === null ? -Infinity : total;
      }));

      // 加扣分可能把總分推過滿分，長條圖的基準要跟著放大才不會全部頂到 100%
      var scale = Math.max(MAX_SCORE, best);

      totals.forEach(function (total, index) {
        var target = totalCells[index];
        var ratio = total === null ? 0 : Math.max(0, Math.min(1, total / scale));

        target.value.textContent = total === null ? '—' : total.toFixed(2);
        target.fill.style.width = ratio * 100 + '%';
        target.cell.classList.toggle('is-best', total !== null && total === best);
      });
    }

    var hint = document.createElement('p');
    hint.className = 'score-card-actions__hint';
    hint.textContent = '拖動「權重」欄的滑桿（0 = 不在意，' + MAX_SCORE +
      ' = 最在意），加權總分即時重算；標示「直接加總」的列不受權重影響。';

    var reset = document.createElement('button');
    reset.type = 'button';
    reset.className = 'score-card-actions__reset';
    reset.textContent = '回復預設權重';
    reset.addEventListener('click', function () {
      items.forEach(function (item) {
        if (item.bonus) return; // 加扣分列沒有滑桿
        item.input.value = String(item.weight);
        item.readout.textContent = String(item.weight);
      });
      update();
    });

    var actions = document.createElement('div');
    actions.className = 'score-card-actions';
    actions.appendChild(hint);
    actions.appendChild(reset);

    // initTables 已把表格包進 .table-scroll，控制列要放在捲動容器之外
    var host = table.parentNode.classList.contains('table-scroll') ? table.parentNode : table;
    host.parentNode.insertBefore(actions, host.nextSibling);

    update();
  }

  /* ------------------------------------------------------------------
     右下角的浮動導覽面板

     文章列表頁的分類清單與文章頁的目錄其實是同一種東西，只有資料來源與
     文案不同，因此共用這個建構函式：建立面板 DOM、開關互動，以及捲動時
     標示目前位置。

     預設收合成一顆按鈕：桌機的左右兩側都已被固定的 header/sidebar 佔滿，
     常駐面板一定會蓋到其中之一，所以展開與否交給使用者決定。

     跳轉用原生錨點連結，平滑捲動與固定頂欄的偏移都交給 CSS
     （scroll-behavior / scroll-margin-top）。
     ------------------------------------------------------------------ */
  var FLOAT_NAV_OFFSET = 120; // 判定「目前位置」時，標題距視窗頂端的界線

  function buildFloatNav(config) {
    var panelId = config.name + '-panel';

    var nav = document.createElement('nav');
    nav.className = 'float-nav';
    nav.setAttribute('aria-label', config.label);

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'float-nav__toggle';
    toggle.setAttribute('aria-controls', panelId);

    var icon = document.createElement('span');
    icon.className = 'float-nav__icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.appendChild(document.createElement('i'));
    icon.appendChild(document.createElement('i'));
    icon.appendChild(document.createElement('i'));

    var toggleText = document.createElement('span');
    toggleText.textContent = config.buttonText;

    toggle.appendChild(icon);
    toggle.appendChild(toggleText);

    var panel = document.createElement('div');
    panel.className = 'float-nav__panel';
    panel.id = panelId;

    var title = document.createElement('p');
    title.className = 'float-nav__title';
    title.textContent = config.panelTitle;

    var list = document.createElement('ul');
    list.className = 'float-nav__list';

    var items = [];
    config.items.forEach(function (item) {
      var name = document.createElement('span');
      name.className = 'float-nav__name';
      name.textContent = item.text;

      var link = document.createElement('a');
      link.href = '#' + encodeURIComponent(item.heading.id);
      if (item.sub) link.className = 'is-sub'; // 次層標題縮排
      link.appendChild(name);

      if (item.badge) {
        var badge = document.createElement('span');
        badge.className = 'float-nav__count';
        badge.textContent = item.badge;
        link.appendChild(badge);
      }

      link.addEventListener('click', function () {
        setOpen(false); // 點完就收起，才看得到跳過去的位置
      });

      var li = document.createElement('li');
      li.appendChild(link);
      list.appendChild(li);

      items.push({ link: link, heading: item.heading });
    });

    panel.appendChild(title);
    panel.appendChild(list);
    nav.appendChild(toggle);
    nav.appendChild(panel);
    document.body.appendChild(nav);

    function setOpen(open) {
      nav.classList.toggle('is-open', open);
      panel.hidden = !open;
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? config.collapseLabel : config.expandLabel);
    }

    // 與 initNav 的漢堡選單相同的收合慣例：Esc、點擊面板以外的區域
    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(!nav.classList.contains('is-open'));
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') setOpen(false);
    });

    document.addEventListener('click', function (e) {
      if (!nav.contains(e.target)) setOpen(false);
    });

    // 捲動時標示目前所在的位置
    function update() {
      var current = 0;
      for (var i = 0; i < items.length; i++) {
        if (items[i].heading.getBoundingClientRect().top - FLOAT_NAV_OFFSET > 0) break;
        current = i;
      }

      // 頁面捲到底時，最後幾項可能永遠碰不到判定線（例如網格排版下頁面只比
      // 視窗高一點），高亮會卡在中間某一項，因此到底就直接標最後一個。
      var atBottom = window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 2;
      if (atBottom) current = items.length - 1;

      items.forEach(function (item, i) {
        item.link.classList.toggle('is-current', i === current);
      });
    }

    var ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () {
        update();
        ticking = false;
      });
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);

    setOpen(false);
    update();
  }

  /* 文章列表頁的分類清單。

     項目直接從頁面上的 .post-index__group h2 生成，不另外維護一份分類表：
     blog.md 與 index.md 已各有一份寫死的分類順序（ordered 變數），再多一份
     就是第三個要同步的地方；改從 DOM 讀取，未列入 ordered 的分類與「未分類」
     也都會自動出現。 */
  function initCategoryNav() {
    var index = document.querySelector('.post-index');
    if (!index) return; // 只有文章列表頁需要

    var headings = index.querySelectorAll('.post-index__group h2[id]');
    if (headings.length < 2) return; // 只有一個分類時沒有跳轉的必要

    buildFloatNav({
      name: 'cat-nav',
      label: '分類快速跳轉',
      buttonText: '分類',
      panelTitle: '跳至分類',
      expandLabel: '展開分類清單',
      collapseLabel: '收合分類清單',
      items: Array.prototype.map.call(headings, function (heading) {
        var countEl = heading.querySelector('.post-index__count');
        return {
          heading: heading,
          text: heading.id, // id 就是分類名，不含「-N篇」
          badge: countEl ? countEl.textContent.replace(/[^0-9]/g, '') : ''
        };
      })
    });
  }

  /* 文章頁的目錄。

     kramdown 會替每個標題自動產生 id，直接拿來當錨點；萬一沒有（例如標題
     是純符號），就地補一個，否則連結會跳不動。 */
  function initPostToc() {
    var body = document.querySelector('.post-body');
    if (!body) return; // 只有文章頁需要

    var headings = body.querySelectorAll('h2, h3');
    if (headings.length < 3) return; // 標題太少的短文不需要目錄

    buildFloatNav({
      name: 'toc-nav',
      label: '文章目錄',
      buttonText: '目錄',
      panelTitle: '這篇的段落',
      expandLabel: '展開目錄',
      collapseLabel: '收合目錄',
      items: Array.prototype.map.call(headings, function (heading, i) {
        if (!heading.id) heading.id = 'section-' + (i + 1);
        return {
          heading: heading,
          text: heading.textContent.trim(),
          sub: heading.tagName === 'H3'
        };
      })
    });
  }

  /* ------------------------------------------------------------------
     GitHub 警示框（> [!NOTE]、> [!TIP] 等）

     kramdown 不認得這個 GitHub 擴充語法，會輸出成一般引用，第一行還留著
     「[!NOTE]」字樣。這裡把它轉成帶標題與顏色的提示框；文章維持 GitHub
     的寫法，搬到 GitHub 上一樣能用。
     ------------------------------------------------------------------ */
  var ALERT_TITLES = {
    NOTE: 'Note',
    TIP: 'Tip',
    IMPORTANT: 'Important',
    WARNING: 'Warning',
    CAUTION: 'Caution'
  };
  var ALERT_MARK = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/;

  function initAlerts() {
    var quotes = document.querySelectorAll('.main-content blockquote');
    Array.prototype.forEach.call(quotes, function (quote) {
      var first = quote.firstElementChild;
      if (!first || first.tagName !== 'P') return;

      var match = first.textContent.match(ALERT_MARK);
      if (!match) return;
      var type = match[1];

      // 標記在第一段開頭的文字節點裡；標記獨佔一段時，拿掉後整段刪除
      var node = first.firstChild;
      if (node && node.nodeType === 3) node.nodeValue = node.nodeValue.replace(ALERT_MARK, '');
      if (!first.textContent.trim()) first.parentNode.removeChild(first);

      var title = document.createElement('p');
      title.className = 'md-alert__title';
      title.textContent = ALERT_TITLES[type];
      quote.insertBefore(title, quote.firstChild);

      quote.classList.add('md-alert');
      quote.classList.add('md-alert--' + type.toLowerCase());
    });
  }

  /* ------------------------------------------------------------------
     推薦星級（_includes/stars.html）

     星星預設就顯示最終星數，這裡只負責「捲到畫面才逐顆亮起」的動畫：
     先加 stars--pending 把金色層歸零，進入畫面後換成 stars--play 播放。
     不支援 IntersectionObserver 或開了減少動態效果時直接不介入，
     讀者看到的就是靜態結果。每個評分只播一次，往回捲不重播。
     ------------------------------------------------------------------ */
  function initStars() {
    var stars = document.querySelectorAll('.stars');
    if (!stars.length || !('IntersectionObserver' in window)) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.remove('stars--pending');
        entry.target.classList.add('stars--play');
        observer.unobserve(entry.target);
      });
    }, { threshold: 1 }); // 整排都進到畫面才播，避免在視窗邊緣播完沒人看到

    Array.prototype.forEach.call(stars, function (el) {
      el.classList.add('stars--pending');
      observer.observe(el);
    });
  }

  /* ------------------------------------------------------------------
     浮動的前後篇按鈕（_layouts/post.html 的 .float-pager）

     按鈕本身是純 HTML/CSS，沒有 JS 也能換篇。這裡只做一件事：文章底部
     的前後篇連結（.post-pager）捲進畫面時，把浮動按鈕藏起來，避免同一個
     畫面出現兩組。不支援 IntersectionObserver 時不介入，按鈕維持常駐。
     ------------------------------------------------------------------ */
  function initFloatPager() {
    var floating = document.querySelector('.float-pager');
    var pager = document.querySelector('.post-pager');
    if (!floating || !pager || !('IntersectionObserver' in window)) return;

    new IntersectionObserver(function (entries) {
      floating.classList.toggle('is-hidden', entries[0].isIntersecting);
    }).observe(pager);
  }

  /* ------------------------------------------------------------------
     Google 地圖連結另開分頁

     店家筆記裡的地圖是「看完位置還要回來繼續讀」的連結，在原分頁打開
     會把讀者帶離文章。Markdown 連結無法統一指定 target，逐一加 kramdown
     IAL 又容易漏，所以在這裡依網址判斷，新文章不必多寫任何東西。
     只處理地圖；其他外部連結維持原分頁開啟。沒有 JS 時連結照樣能用。
     ------------------------------------------------------------------ */
  var MAP_LINK = /^(?:(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+\/|maps\.app\.goo\.gl\/|goo\.gl\/maps)/i;

  function initMapLinks() {
    var links = document.querySelectorAll('.main-content a[href^="http"]');
    Array.prototype.forEach.call(links, function (link) {
      if (!MAP_LINK.test(link.host + link.pathname)) return;

      link.target = '_blank';
      // 保留連結原有的 rel，只補上 noopener，讓新分頁無法操作原頁面
      if (!/\bnoopener\b/.test(link.rel)) link.rel = (link.rel + ' noopener').trim();
    });
  }

  /* ------------------------------------------------------------------
     文章切換面板（所有頁面右下角的「文章」按鈕）

     按鈕放在既有浮動按鈕的左邊同一排：文章頁是「目錄」（initPostToc）、
     文章列表頁是「分類」（initCategoryNav）。沿用它們建好的 .float-nav，
     把原本的按鈕包進 .float-nav__row 再插入「文章」按鈕；首頁、作品集這類
     沒有浮動按鈕的頁面就自己建一個 .float-nav。兩個面板疊在同一個容器裡，
     一次只開一個。

     文章清單在第一次打開時才讀取文章列表頁（head.html 的 meta post-index），
     從 .post-index__group 取分類、文章與標籤，分類順序因此只維護在 blog.md，
     不再多一份要同步的分類表；讀過一次就留著，不再重抓。人已經在文章列表頁
     時直接讀目前的頁面，不另外發請求。
     文章頁會標示並展開目前這篇；其他頁面沒有「目前這篇」，分類全部收合。
     沒有 JS 時不顯示（目錄、分類按鈕同樣需要 JS），導覽列的「文章列表」仍可用。
     ------------------------------------------------------------------ */
  function normalizePath(path) {
    try { path = decodeURIComponent(path); } catch (e) { /* 保留原字串 */ }
    return path.replace(/\.html$/, '').replace(/\/$/, '');
  }

  function initPostSwitcher() {
    var meta = document.querySelector('meta[name="post-index"]');
    if (!meta || !window.fetch || !window.DOMParser) return;
    var indexUrl = new URL(meta.getAttribute('content'), location.href).href;

    // 容器：頁面已有目錄或分類按鈕就共用，沒有就自建一個（位置、z-index 都沿用 .float-nav）
    var nav = document.querySelector('.float-nav');
    var siblingToggle = nav ? nav.querySelector('.float-nav__toggle') : null;
    if (!nav) {
      nav = document.createElement('nav');
      nav.className = 'float-nav';
      nav.setAttribute('aria-label', '切換文章');
      document.body.appendChild(nav);
    }

    var row = document.createElement('div');
    row.className = 'float-nav__row';
    nav.insertBefore(row, nav.firstChild); // column-reverse：第一個子元素在最下面

    var toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'float-nav__toggle';
    toggle.setAttribute('aria-controls', 'post-switcher-panel');
    toggle.innerHTML = '<span class="post-switcher__icon" aria-hidden="true"></span><span>文章</span>';
    row.appendChild(toggle);
    if (siblingToggle) row.appendChild(siblingToggle);

    var panel = document.createElement('div');
    panel.className = 'float-nav__panel post-switcher__panel';
    panel.id = 'post-switcher-panel';
    panel.innerHTML =
      '<div class="post-switcher__head">' +
      '<p class="float-nav__title">切換文章</p>' +
      '<input class="post-switcher__search" type="search" placeholder="搜尋標題或標籤…" aria-label="搜尋文章標題或標籤" autocomplete="off">' +
      '</div>' +
      '<div class="post-switcher__groups"></div>' +
      '<p class="post-switcher__status">載入中…</p>';
    nav.appendChild(panel);

    var search = panel.querySelector('.post-switcher__search');
    var groupsEl = panel.querySelector('.post-switcher__groups');
    var status = panel.querySelector('.post-switcher__status');
    var groups = []; // { open, button, list, items: [{ li, text }] }
    var loaded = false;
    var loading = false;

    function showStatus(text) {
      status.textContent = text;
      status.hidden = !text;
    }

    function setGroupOpen(group, open) {
      group.button.setAttribute('aria-expanded', open ? 'true' : 'false');
      group.list.hidden = !open;
    }

    function render(doc) {
      var here = normalizePath(location.pathname);
      var current = null;

      Array.prototype.forEach.call(doc.querySelectorAll('.post-index__group'), function (section) {
        var heading = section.querySelector('h2');
        var links = section.querySelectorAll('.post-index__link');
        if (!heading || !links.length) return;
        var name = heading.id || heading.firstChild.textContent.trim();

        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'post-switcher__cat';
        button.innerHTML = '<span class="post-switcher__caret" aria-hidden="true"></span>';
        var label = document.createElement('span');
        label.className = 'post-switcher__cat-name';
        label.textContent = name;
        var count = document.createElement('span');
        count.className = 'float-nav__count';
        count.textContent = links.length;
        button.appendChild(label);
        button.appendChild(count);

        var list = document.createElement('ul');
        list.className = 'float-nav__list';
        var group = { open: false, button: button, list: list, count: count, items: [] };

        Array.prototype.forEach.call(links, function (src) {
          var url = new URL(src.getAttribute('href'), indexUrl);
          var tags = Array.prototype.map.call(
            src.parentNode.querySelectorAll('.tag'), function (t) { return t.textContent.trim(); });

          var a = document.createElement('a');
          a.href = url.href;
          var title = document.createElement('span');
          title.className = 'float-nav__name';
          title.textContent = src.textContent.trim();
          a.appendChild(title);

          if (normalizePath(url.pathname) === here) {
            a.classList.add('is-current');
            a.setAttribute('aria-current', 'page');
            group.open = true;
            current = a;
          }

          var li = document.createElement('li');
          li.appendChild(a);
          list.appendChild(li);
          group.items.push({ li: li, link: a, text: (title.textContent + ' ' + tags.join(' ') + ' ' + name).toLowerCase() });
        });

        button.addEventListener('click', function () {
          group.open = !group.open;
          setGroupOpen(group, group.open);
        });

        var wrap = document.createElement('div');
        wrap.className = 'post-switcher__group';
        wrap.appendChild(button);
        wrap.appendChild(list);
        groupsEl.appendChild(wrap);
        group.wrap = wrap;
        setGroupOpen(group, group.open);
        groups.push(group);
      });

      loaded = true;
      showStatus(groups.length ? '' : '目前沒有其他文章。');
      if (current) scrollIntoPanel(current);
    }

    // 把目前這篇捲到清單可視範圍的中間（扣掉固定在頂端的標題與搜尋框）
    function scrollIntoPanel(el) {
      var head = panel.querySelector('.post-switcher__head').offsetHeight;
      var p = panel.getBoundingClientRect();
      var r = el.getBoundingClientRect();
      panel.scrollTop += (r.top - p.top - head) - (panel.clientHeight - head - r.height) / 2;
    }

    // 搜尋：每個關鍵字都要出現在標題、標籤或分類名裡；有輸入時展開所有分類
    function filter() {
      var terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      var shown = 0;
      groups.forEach(function (group) {
        var visible = 0;
        group.items.forEach(function (item) {
          var match = terms.every(function (t) { return item.text.indexOf(t) !== -1; });
          item.li.hidden = !match;
          if (match) visible++;
        });
        group.wrap.hidden = visible === 0;
        // 搜尋中顯示符合的篇數，清空後回到分類總篇數
        group.count.textContent = terms.length ? visible : group.items.length;
        setGroupOpen(group, terms.length ? visible > 0 : group.open);
        shown += visible;
      });
      if (loaded) showStatus(shown ? '' : '找不到符合的文章。');
    }

    function load() {
      if (loaded || loading) return;
      // 已經在文章列表頁：清單就在眼前，直接讀目前的頁面
      if (document.querySelector('.post-index__group')) {
        render(document);
        return;
      }
      loading = true;
      fetch(indexUrl)
        .then(function (res) {
          if (!res.ok) throw new Error(res.status);
          return res.text();
        })
        .then(function (html) {
          render(new DOMParser().parseFromString(html, 'text/html'));
          if (search.value) filter();
        })
        .catch(function () {
          status.innerHTML = '';
          status.appendChild(document.createTextNode('無法載入文章清單，請改用'));
          var link = document.createElement('a');
          link.href = indexUrl;
          link.textContent = '文章列表';
          status.appendChild(link);
          status.appendChild(document.createTextNode('。'));
          status.hidden = false;
        })
        .then(function () { loading = false; });
    }

    function isOpen() {
      return !panel.hidden;
    }

    function setOpen(open) {
      panel.hidden = !open;
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? '收合文章清單' : '展開文章清單');
      if (!open) return;

      load();
      // 一次只開一個面板：目錄或分類開著就收起來（走它自己的開關，狀態才一致）
      if (siblingToggle && siblingToggle.getAttribute('aria-expanded') === 'true') siblingToggle.click();
      // 有實體鍵盤的裝置直接可以打字；觸控裝置不自動聚焦，免得鍵盤彈出蓋住清單
      if (window.matchMedia && window.matchMedia('(hover: hover)').matches) search.focus();
      var current = panel.querySelector('.is-current');
      if (current) scrollIntoPanel(current);
    }

    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(!isOpen());
    });

    // 打開目錄或分類時把這個面板收起來。這個監聽在對方自己的監聽之後執行，
    // 此時 aria-expanded 已是新狀態；只在「對方被打開」時收，否則上面
    // setOpen(true) 替對方收合時也會連帶把自己關掉。
    if (siblingToggle) {
      siblingToggle.addEventListener('click', function () {
        if (siblingToggle.getAttribute('aria-expanded') === 'true') setOpen(false);
      });
    }

    search.addEventListener('input', filter);
    search.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var first = panel.querySelector('.float-nav__list li:not([hidden]) a');
      if (first && search.value.trim()) location.href = first.href; // Enter 直接開第一筆結果
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) {
        setOpen(false);
        toggle.focus();
      }
    });

    document.addEventListener('click', function (e) {
      if (isOpen() && !panel.contains(e.target) && !toggle.contains(e.target)) setOpen(false);
    });

    setOpen(false);
  }

  /* ------------------------------------------------------------------
     白天／晚上模式（header 的切換按鈕）

     頁面載入時的模式由 _includes/head.html 的內嵌腳本先決定好（避免白底閃一下），
     這裡負責三件事：
     1. 按鈕切換：自動 → 與目前相反的手動模式 → 另一個手動模式 → 自動。
        手動選的存在 localStorage，切回自動就刪掉。
     2. 自動模式下每分鐘重新判斷，開著頁面跨過 08:00／17:00 也會換；
        分頁切回前景時立刻判斷一次（背景分頁的計時器會被瀏覽器放慢）。
     3. 其他分頁改了模式時跟著同步。
     時間範圍與 head.html 的內嵌腳本相同，要改兩處一起改。
     ------------------------------------------------------------------ */
  var THEME_DARK_FROM = 17;  // 17:00 起深色
  var THEME_DARK_UNTIL = 8;  // 到隔天 08:00 為止，08:00 起淺色
  function hourText(h) {
    return ('0' + h).slice(-2) + ':00';
  }
  var THEME_LABELS = {
    auto: '自動（' + hourText(THEME_DARK_FROM) + '–' + hourText(THEME_DARK_UNTIL) + ' 深色）',
    light: '淺色',
    dark: '深色'
  };

  function autoTheme() {
    var hour = new Date().getHours();
    return hour >= THEME_DARK_FROM || hour < THEME_DARK_UNTIL ? 'dark' : 'light';
  }

  function initTheme() {
    var root = document.documentElement;
    var button = document.querySelector('.theme-toggle');

    function currentMode() {
      var mode = root.getAttribute('data-theme-mode');
      return mode === 'light' || mode === 'dark' ? mode : 'auto';
    }

    function apply(mode) {
      root.setAttribute('data-theme-mode', mode);
      root.setAttribute('data-theme', mode === 'auto' ? autoTheme() : mode);
      if (button) {
        var label = '顯示模式：' + THEME_LABELS[mode] + '，點一下切換';
        button.setAttribute('aria-label', label);
        button.title = label;
      }
    }

    function save(mode) {
      try {
        if (mode === 'auto') localStorage.removeItem('theme');
        else localStorage.setItem('theme', mode);
      } catch (e) { /* 存不了就只在這一頁生效 */ }
    }

    if (button) {
      button.addEventListener('click', function () {
        // 第一下一定會換成「看得出差別」的那個模式
        var now = autoTheme();
        var order = ['auto', now === 'dark' ? 'light' : 'dark', now];
        var next = order[(order.indexOf(currentMode()) + 1) % order.length];
        save(next);
        apply(next);
      });
    }

    function refresh() {
      if (currentMode() === 'auto') apply('auto');
    }

    window.setInterval(refresh, 60 * 1000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) refresh();
    });

    window.addEventListener('storage', function (e) {
      if (e.key === 'theme') apply(e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : 'auto');
    });

    apply(currentMode());
  }

  /* ------------------------------------------------------------------
     照片檢視器（_includes/photo.html 的 .photo 連結）

     照片原本是連到圖檔本身的一般連結，點了會整頁換成圖檔。在 LINE、
     Messenger 這類 App 內建瀏覽器沒有網址列也沒有上一頁，讀者就回不來了。
     這裡改成在文章上方開一層全螢幕檢視：
     - 關閉：右上角 ×、點照片外的空白處、Esc，或手機的「返回」
       （打開時用 history.pushState 多記一筆，返回鍵只會關掉檢視器，不會離開文章）
     - 切換：左右按鈕、鍵盤方向鍵、手機左右滑；範圍是這一頁的所有照片
     - 開啟時鎖住背景捲動，關閉後焦點回到原本點的那張照片
     連結本身保留：沒有 JS 或用 Ctrl／⌘ 點（開新分頁）時照舊看原圖。
     ------------------------------------------------------------------ */
  function initLightbox() {
    var links = Array.prototype.slice.call(document.querySelectorAll('.main-content .photo > a'));
    if (!links.length) return;

    var box = document.createElement('div');
    box.className = 'lightbox';
    box.hidden = true;
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', '照片檢視');
    box.innerHTML =
      '<button type="button" class="lightbox__close" aria-label="關閉">×</button>' +
      '<button type="button" class="lightbox__nav lightbox__nav--prev" aria-label="上一張">‹</button>' +
      '<figure class="lightbox__figure"><img class="lightbox__img" alt=""><figcaption class="lightbox__caption"></figcaption></figure>' +
      '<button type="button" class="lightbox__nav lightbox__nav--next" aria-label="下一張">›</button>' +
      '<p class="lightbox__count" aria-live="polite"></p>';
    document.body.appendChild(box);

    var img = box.querySelector('.lightbox__img');
    var caption = box.querySelector('.lightbox__caption');
    var count = box.querySelector('.lightbox__count');
    var prevBtn = box.querySelector('.lightbox__nav--prev');
    var nextBtn = box.querySelector('.lightbox__nav--next');
    var index = -1;
    var pushed = false; // 打開時是否多記了一筆瀏覽紀錄

    function captionOf(link) {
      var cap = link.parentNode.querySelector('figcaption');
      return cap ? cap.textContent.trim() : '';
    }

    function show(i) {
      index = (i + links.length) % links.length;
      var link = links[index];
      img.src = link.href;
      img.alt = link.querySelector('img') ? link.querySelector('img').alt : '';
      caption.textContent = captionOf(link);
      caption.hidden = !caption.textContent;
      count.textContent = links.length > 1 ? (index + 1) + ' / ' + links.length : '';
      // 預先載入前後兩張，切換時不用等
      [index - 1, index + 1].forEach(function (j) {
        var n = links[(j + links.length) % links.length];
        if (n) (new Image()).src = n.href;
      });
    }

    function open(i) {
      show(i);
      box.hidden = false;
      document.documentElement.classList.add('is-lightbox-open');
      box.querySelector('.lightbox__close').focus();
      if (window.history && history.pushState) {
        history.pushState({ lightbox: true }, '');
        pushed = true;
      }
    }

    // fromHistory：使用者按了瀏覽器／手機的返回，紀錄已經退掉，不能再退一次
    function close(fromHistory) {
      if (box.hidden) return;
      box.hidden = true;
      document.documentElement.classList.remove('is-lightbox-open');
      img.removeAttribute('src');
      if (links[index]) links[index].focus();
      if (pushed && !fromHistory) history.back();
      pushed = false;
    }

    box.classList.toggle('lightbox--single', links.length < 2);

    links.forEach(function (link, i) {
      link.addEventListener('click', function (e) {
        // Ctrl／⌘／Shift／中鍵：使用者想開新分頁或下載，照瀏覽器原本的行為
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        open(i);
      });
    });

    box.querySelector('.lightbox__close').addEventListener('click', function () { close(false); });
    prevBtn.addEventListener('click', function () { show(index - 1); });
    nextBtn.addEventListener('click', function () { show(index + 1); });

    // 點照片以外的空白處關閉（點照片本身不關，方便放大檢視時不誤觸）
    box.addEventListener('click', function (e) {
      if (e.target === box || e.target.classList.contains('lightbox__figure')) close(false);
    });

    document.addEventListener('keydown', function (e) {
      if (box.hidden) return;
      if (e.key === 'Escape') close(false);
      else if (e.key === 'ArrowLeft') show(index - 1);
      else if (e.key === 'ArrowRight') show(index + 1);
    });

    window.addEventListener('popstate', function () { close(true); });

    // 手機左右滑換張：水平位移夠大、而且明顯大於垂直位移才算（避免和上下捲動衝突）
    var startX = 0;
    var startY = 0;
    box.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }, { passive: true });
    box.addEventListener('touchend', function (e) {
      if (links.length < 2 || !e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - startX;
      var dy = e.changedTouches[0].clientY - startY;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) show(index + (dx < 0 ? 1 : -1));
    });
  }

  initTheme();
  initNav();
  initTables();
  initScoreCards();
  initAlerts();
  initCategoryNav();
  initPostToc();
  initPostSwitcher(); // 要在 initCategoryNav、initPostToc 之後：會把它們的按鈕搬進同一排
  initStars();
  initFloatPager();
  initMapLinks();
  initLightbox();
})();
