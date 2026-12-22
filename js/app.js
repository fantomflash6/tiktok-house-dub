/* ==========================================================================
   Tik Tok House — общая логика сайта (без сборщиков и библиотек)
   Работает на двух страницах:
     • index.html  (body[data-page="catalog"]) — каталог тайтлов;
     • anime.html  (body[data-page="anime"])   — страница тайтла с плеером.

   Все пути относительные (data/anime.json, data/episodes/<slug>.json,
   covers/...), поэтому сайт корректно работает на GitHub Pages
   по адресу username.github.io/repo/.
   ========================================================================== */

(function () {
  "use strict";

  var SITE_NAME = "Tik Tok House";
  var DATA_URL = "data/anime.json";          // список тайтлов
  var EPISODES_DIR = "data/episodes/";       // папка с файлами серий

  /* ---------- Иконки (инлайновые SVG, чтобы не тянуть библиотеку) ---------- */
  var ICONS = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5z"/></svg>',
    tv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12.5" rx="3"/><path d="m8.5 2.8 3.5 3.2 3.5-3.2"/><path d="M9 22h6"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2 2.6 19.5a1 1 0 0 0 .87 1.5h17.06a1 1 0 0 0 .87-1.5L12 3.2z"/><path d="M12 9.5v4.5"/><path d="M12 17.4h.01"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/><path d="M8.5 11h5"/></svg>'
  };

  /* ---------- Мелкие утилиты ---------- */

  // Создать элемент с классом и (необязательным) текстом
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function safeText(value) {
    return value === null || value === undefined ? "" : String(value);
  }

  // Путь к обложке всегда должен быть относительным: убираем ведущие «/»
  function normalizeCoverPath(value) {
    return safeText(value).trim().replace(/^\/+/, "");
  }

  // Русское склонение: plural(3, "серия", "серии", "серий") → "серии"
  function plural(n, one, few, many) {
    var abs = Math.abs(n) % 100;
    var last = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (last > 1 && last < 5) return few;
    if (last === 1) return one;
    return many;
  }

  function progress(a,n) {
    return a.totalEpisodes && a.totalEpisodes >= n ? n + ' из ' + a.totalEpisodes + ' ' + plural(a.totalEpisodes,'серии','серий','серий') : n ? episodesLabel(n) : 'Серий пока нет';
  }
  function episodesLabel(n) {
    return n + " " + plural(n, "серия", "серии", "серий");
  }

  function prefersReducedMotion() {
    return typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  // Нормализация строки для поиска: нижний регистр, «ё» → «е», лишние пробелы
  function normalizeSearch(value) {
    return safeText(value).toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
  }

  // Статус в человекочитаемом виде: "ongoing" | "done" | "other" | ""
  function statusKind(status) {
    var s = safeText(status).trim().toLowerCase();
    if (!s) return "";
    if (s.indexOf("заверш") === 0 || s === "completed" || s === "done" || s === "вышло") return "done";
    if (s.indexOf("выход") === 0 || s === "ongoing" || s === "онгоинг") return "ongoing";
    return "other";
  }

  /* ---------- Загрузка JSON с понятными ошибками ---------- */

  function LoadError(code, message) {
    this.name = "LoadError";
    this.code = code;       // "network" | "not-found" | "http" | "parse" | "format"
    this.message = message;
  }
  LoadError.prototype = Object.create(Error.prototype);
  LoadError.prototype.constructor = LoadError;

  async function fetchJSON(url) {
    var res;
    try {
      // cache: "no-cache" — просим браузер проверить, не обновился ли файл
      res = await fetch(url, { cache: "no-cache" });
    } catch (err) {
      throw new LoadError("network", "нет соединения с сервером");
    }
    if (res.status === 404) {
      throw new LoadError("not-found", "файл не найден: " + url);
    }
    if (!res.ok) {
      throw new LoadError("http", "ошибка загрузки (" + res.status + "): " + url);
    }
    try {
      return await res.json();
    } catch (err) {
      throw new LoadError("parse", "файл повреждён — это не корректный JSON: " + url);
    }
  }

  /* ---------- Нормализация данных ---------- */

  function normalizeAnime(item) {
    var yearNum = (item.year === null || item.year === undefined || String(item.year).trim() === "")
      ? NaN : Number(item.year);
    var countNum = (item.episodeCount === null || item.episodeCount === undefined || String(item.episodeCount).trim() === "")
      ? 0 : Number(item.episodeCount);
    return {
      slug: safeText(item.slug).trim(),
      title: safeText(item.title).trim() || safeText(item.slug).trim() || "Без названия",
      originalTitle: safeText(item.originalTitle).trim(),
      description: safeText(item.description),
      cover: normalizeCoverPath(item.cover),
      year: Number.isFinite(yearNum) ? yearNum : null,
      status: safeText(item.status).trim(),
      genres: Array.isArray(item.genres)
        ? item.genres.map(function (g) { return safeText(g).trim(); }).filter(Boolean)
        : [],
      totalEpisodes: Number(item.totalEpisodes),
      manualCount: Number.isInteger(item.manualCount) && item.manualCount>=0 ? item.manualCount : null,
      episodeCount: Number.isFinite(countNum) ? Math.max(0, Math.floor(countNum)) : 0,
      addedAt: safeText(item.addedAt).trim() // необязательное поле для сортировки «сначала новые»
    };
  }

  function normalizeAnimeList(data) {
    if (!Array.isArray(data)) return [];
    return data
      .filter(function (item) { return item && typeof item === "object" && item.slug; })
      .map(normalizeAnime)
      .filter(function (item) { return item.slug; });
  }

  function normalizeEpisodes(data) {
    if (!Array.isArray(data)) return [];
    var seen = {};
    return data
      .filter(function (e) {
        return e && typeof e === "object" &&
          e.number !== null && e.number !== undefined &&
          String(e.number).trim() !== "" && Number.isFinite(Number(e.number));
      })
      .map(function (e) {
        return {
          number: Number(e.number),
          title: safeText(e.title).trim(),
          ru: rutube(e.url), mp4: mp4(e.url), vk: vkVideo(e.url),
          youtubeId: extractYouTubeId(e.url) || extractYouTubeId(e.youtubeId),
          duration: safeText(e.duration).trim(),
          addedAt: safeText(e.addedAt).trim()
        };
      })
      .sort(function (a, b) { return a.number - b.number; })
      .filter(function (e) {
        // защита от дублей с одинаковым номером серии
        if ((!e.youtubeId && !e.vk && !e.ru && !e.mp4) || !Number.isInteger(e.number) || e.number<1 || seen[e.number]) return false;
        seen[e.number] = true;
        return true;
      });
  }

  /* ---------- Универсальные блоки-сообщения ---------- */

  function renderMessage(container, opts) {
    clear(container);
    var box = el("div", "state");
    if (opts.icon) {
      var icon = el("div", "state__icon");
      icon.innerHTML = opts.icon;
      box.appendChild(icon);
    }
    box.appendChild(el("h2", "state__title", opts.title || ""));
    if (opts.text) box.appendChild(el("p", "state__text", opts.text));
    if (opts.actionLabel && typeof opts.onAction === "function") {
      var btn = el("button", "btn btn--primary", opts.actionLabel);
      btn.type = "button";
      btn.addEventListener("click", opts.onAction);
      box.appendChild(btn);
    }
    container.appendChild(box);
  }

  /* ======================================================================
     СТРАНИЦА 1. КАТАЛОГ (index.html)
     ====================================================================== */

  function initCatalog() {
    var grid = document.getElementById("anime-grid");
    var searchInput = document.getElementById("search-input");
    var sortSelect = document.getElementById("sort-select");
    var toolbar = document.getElementById("catalog-toolbar");
    var statusEl = document.getElementById("catalog-status");
    if (!grid) return;

    var all = [];                 // все тайтлы из anime.json
    var query = "";               // строка поиска
    var sortMode = sortSelect ? sortSelect.value : "new";

    if (searchInput) {
      searchInput.addEventListener("input", function () {
        query = searchInput.value;
        if (all.length) renderGrid();
      });
    }
    if (sortSelect) {
      sortSelect.addEventListener("change", function () {
        sortMode = sortSelect.value;
        if (all.length) renderGrid();
      });
    }

    load();

    function setToolbarVisible(visible) {
      if (toolbar) toolbar.hidden = !visible;
    }

    function showSkeleton() {
      setToolbarVisible(false);
      if (statusEl) statusEl.textContent = "";
      clear(grid);
      var frag = document.createDocumentFragment();
      for (var i = 0; i < 10; i++) {
        var s = el("div", "card card--skeleton");
        s.innerHTML = '<div class="skeleton skeleton--cover"></div>' +
          '<div class="skeleton skeleton--line"></div>' +
          '<div class="skeleton skeleton--line skeleton--short"></div>';
        frag.appendChild(s);
      }
      grid.appendChild(frag);
    }

    async function load() {
      grid.setAttribute("aria-busy", "true");
      showSkeleton();
      try {
        var data = await fetchJSON(DATA_URL);
        if (!Array.isArray(data)) {
          throw new LoadError("format", "файл data/anime.json должен начинаться с [ и заканчиваться ] — это массив тайтлов");
        }
        all = normalizeAnimeList(data);
        await Promise.all(all.map(async function(a){
          if(a.manualCount !== null){a.episodeCount=a.manualCount;return;}
          try {
            var rows=await fetchJSON(EPISODES_DIR+encodeURIComponent(a.slug)+'.json');
            if(Array.isArray(rows)) a.episodeCount=normalizeEpisodes(rows).length;
          } catch(err){if(err.code==='not-found') a.episodeCount=0;}
        }));
        grid.setAttribute("aria-busy", "false");

        if (all.length === 0) {
          setToolbarVisible(false);
          renderMessage(grid, {
            icon: ICONS.tv,
            title: "Каталог пока пуст",
            text: "Добавьте первый тайтл в файл data/anime.json — и он появится здесь."
          });
          return;
        }
        setToolbarVisible(true);
        renderGrid();
      } catch (err) {
        grid.setAttribute("aria-busy", "false");
        setToolbarVisible(false);
        renderMessage(grid, {
          icon: ICONS.alert,
          title: "Не удалось загрузить каталог",
          text: "Проверьте файл data/anime.json: он должен быть загружен на сайт и не содержать ошибок в JSON. " +
            (err && err.message ? "Подробность: " + err.message + "." : ""),
          actionLabel: "Попробовать снова",
          onAction: load
        });
      }
    }

    function sortItems(list, mode) {
      if (mode === "alpha") {
        return list.sort(function (a, b) {
          return a.title.localeCompare(b.title, "ru", { sensitivity: "base" });
        });
      }
      // "new": по дате добавления (если не указана — по году), затем по алфавиту
      return list.sort(function (a, b) {
        if (a.addedAt !== b.addedAt) return b.addedAt.localeCompare(a.addedAt);
        var ya = a.year || 0;
        var yb = b.year || 0;
        if (ya !== yb) return yb - ya;
        return a.title.localeCompare(b.title, "ru", { sensitivity: "base" });
      });
    }

    function renderGrid() {
      var normalizedQuery = normalizeSearch(query);

      var filtered = all.filter(function (a) {
        if (!normalizedQuery) return true;
        var haystack = normalizeSearch(a.title + " " + a.originalTitle + " " + a.genres.join(" "));
        return haystack.indexOf(normalizedQuery) !== -1;
      });

      var sorted = sortItems(filtered.slice(), sortMode);

      clear(grid);
      if (sorted.length === 0) {
        renderMessage(grid, {
          icon: ICONS.search,
          title: "Ничего не найдено",
          text: "По запросу «" + query.trim() + "» ничего нет. Попробуйте изменить название или очистить поиск."
        });
      } else {
        var frag = document.createDocumentFragment();
        sorted.forEach(function (a) { frag.appendChild(createCard(a)); });
        grid.appendChild(frag);
      }

      if (statusEl) {
        statusEl.textContent = normalizedQuery
          ? "Найдено: " + sorted.length + " из " + all.length
          : "Всего тайтлов: " + all.length;
      }
    }

    function createCard(a) {
      var card = el("article", "card");
      var link = el("a", "card__link");
      link.href = "anime.html?id=" + encodeURIComponent(a.slug);
      link.setAttribute("aria-label", a.title + " — открыть страницу тайтла");

      // Обложка (при ошибке загрузки останется градиент + первая буква)
      var cover = el("div", "card__cover");
      cover.appendChild(el("span", "cover-letter", (a.title.trim().charAt(0) || "?").toUpperCase()));
      if (a.cover) {
        var img = document.createElement("img");
        img.src = a.cover;
        img.alt = "Обложка: " + a.title;
        img.loading = "lazy";
        img.decoding = "async";
        img.addEventListener("error", function () { img.remove(); });
        cover.appendChild(img);
      }

      // Плашка статуса поверх обложки
      var kind = statusKind(a.status);
      if (a.status) {
        cover.appendChild(el("span", "card__status" + (kind ? " is-" + kind : ""), a.status));
      }

      // Текстовая часть карточки
      var body = el("div", "card__body");
      var title = el("h3", "card__title", a.title);
      title.title = a.title;
      body.appendChild(title);

      var meta = el("div", "card__meta");
      var eps = el("span", "card__eps" + (a.episodeCount > 0 ? "" : " is-empty"),
        progress(a,a.episodeCount));
      meta.appendChild(eps);
      if (a.year) meta.appendChild(el("span", "card__year", String(a.year)));
      body.appendChild(meta);

      link.appendChild(cover);
      link.appendChild(body);
      card.appendChild(link);
      return card;
    }
  }

  /* ======================================================================
     СТРАНИЦА 2. ТАЙТЛ + ПЛЕЕР (anime.html?id=<slug>&ep=<номер>)
     ====================================================================== */

  // Достаём ID видео из чего угодно: чистый ID, watch?v=..., youtu.be/...,
  // shorts/..., embed/..., live/...

function rutube(value){try{
 let s=String(value).trim().replace(/&amp;/gi,'&');
 if(/^<iframe\s/i.test(s)){let match=s.match(/\ssrc\s*=\s*(["'])(.*?)\1/i);if(!match)return null;s=match[2]}
 const u=new URL(s.startsWith('//')?'https:'+s:s);
 if(!/^https?:$/.test(u.protocol)||!['rutube.ru','www.rutube.ru','m.rutube.ru'].includes(u.hostname)||u.username||u.password||u.port)return null;
 const m=u.pathname.match(/^\/(video(?:\/private)?|play\/embed|shorts)\/([a-z0-9_-]{6,80})\/?$/i);if(!m)return null;
 const key=u.searchParams.get('p');if(m[1]==='video/private'&&!key)return null;
 const extra=key?'?p='+encodeURIComponent(key):'';
 return {embed:'https://rutube.ru/play/embed/'+m[2]+extra,link:'https://rutube.ru/'+m[1]+'/'+m[2]+'/'+extra};
}catch{return null}}
function mp4(s){try{const u=new URL(s);return u.protocol==='https:'&&/\.mp4$/i.test(u.pathname)?u.href:''}catch{return ''}}
function vkVideo(input){try{
 let s=String(input||'').trim();
 if(/^<iframe\s/i.test(s)){const m=s.match(/\ssrc\s*=\s*(["'])(.*?)\1/i);if(!m)return null;s=m[2]}
 s=s.replace(/&(?:amp|#38|#x26);/gi,'&');
 const u=new URL(s.startsWith('//')?'https:'+s:s),host=u.hostname.replace(/^(www|m)\./,'');
 if(!['vk.com','vk.ru','vkvideo.ru'].includes(host)||!/^https?:$/.test(u.protocol)||u.port||u.username||u.password)return null;
 u.protocol='https:';const q=u.searchParams,ext=u.pathname==='/video_ext.php';
 const m=(ext?'video'+q.get('oid')+'_'+q.get('id'):q.get('z')||u.pathname).match(/^\/?video(-?\d+)_(\d+)(?:[/?#]|$)/);if(!m)return null;
 const link='https://vkvideo.ru/video'+m[1]+'_'+m[2];
 if(ext)return {embed:u.href,link,official:true};
 const params=new URLSearchParams({oid:m[1],id:m[2]});if(q.get('hash'))params.set('hash',q.get('hash'));
 return {embed:'https://vkvideo.ru/video_ext.php?'+params,link:u.href,official:false};
}catch{return null}}
  function extractYouTubeId(value) {
    var s = safeText(value).trim();
    if (!s) return "";

    function valid(id) {
      return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
    }

    // Уже похоже на сам ID
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;

    try {
      var url = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
      var host = url.hostname.replace(/^www\./i, "").replace(/^m\./i, "").toLowerCase();

      if (host === "youtu.be") {
        return valid(url.pathname.split("/").filter(Boolean)[0]);
      }
      if (host === "youtube.com" || host === "youtube-nocookie.com" || host.slice(-12) === ".youtube.com") {
        var v = url.searchParams.get("v");
        if (v) return valid(v);
        var parts = url.pathname.split("/").filter(Boolean);
        // /embed/ID, /shorts/ID, /live/ID, /v/ID
        if (parts.length >= 2 && ["embed", "shorts", "live", "v"].indexOf(parts[0]) !== -1) {
          return valid(parts[1]);
        }
      }
    } catch (err) {
      // не получилось распарсить — значит, это не ссылка и не ID
    }
    return "";
  }

  function initAnimePage() {
    function byId(id) { return document.getElementById(id); }

    var loadingEl = byId("anime-loading");
    var messageEl = byId("anime-message");
    var stubEl = byId("anime-stub");
    var contentEl = byId("anime-content");
    var stage = byId("player-stage");
    var bar = byId("episodes-bar");
    var episodesWrap = byId("episodes-wrap");
    var episodesNotice = byId("episodes-notice");
    var nowTitleEl = byId("player-now-title");
    var prevBtn = byId("prev-ep");
    var nextBtn = byId("next-ep");

    var params = new URLSearchParams(window.location.search);
    var slug = (params.get("id") || "").trim();

    var anime = null;        // текущий тайтл
    var episodes = [];       // серии (отсортированы по номеру)
    var currentIndex = -1;   // индекс выбранной серии в массиве episodes

    /* ----- Переключение видимых состояний страницы ----- */

    function hideAllStates() {
      loadingEl.hidden = true;
      messageEl.hidden = true;
      stubEl.hidden = true;
      contentEl.hidden = true;
    }

    function showLoading() {
      hideAllStates();
      loadingEl.hidden = false;
    }

    // Заглушка: заголовок, текст, кнопка «На главную» уже в HTML,
    // сюда можно передать вторую кнопку { label, onClick }
    function showStub(title, text, action) {
      hideAllStates();
      byId("stub-title").textContent = title;
      byId("stub-text").textContent = text || "";
      var extra = byId("stub-extra");
      clear(extra);
      if (action && action.label && typeof action.onClick === "function") {
        var btn = el("button", "btn btn--ghost", action.label);
        btn.type = "button";
        btn.addEventListener("click", action.onClick);
        extra.appendChild(btn);
      }
      stubEl.hidden = false;
      document.title = title + " — " + SITE_NAME;
    }

    function showLoadError(err) {
      hideAllStates();
      messageEl.hidden = false;
      renderMessage(messageEl, {
        icon: ICONS.alert,
        title: "Не удалось загрузить данные",
        text: "Файл data/anime.json не найден или содержит ошибку. Если вы только что правили JSON, подождите минуту и попробуйте снова." +
          (err && err.message ? " Подробность: " + err.message + "." : ""),
        actionLabel: "Попробовать снова",
        onAction: start
      });
      document.title = "Ошибка загрузки — " + SITE_NAME;
    }

    /* ----- Шапка тайтла ----- */

    function fillHeader(a, headerCount) {
      byId("anime-title").textContent = a.title;

      var origEl = byId("anime-original");
      if (a.originalTitle) {
        origEl.textContent = a.originalTitle;
        origEl.hidden = false;
      } else {
        origEl.hidden = true;
      }

      var coverImg = byId("anime-cover");
      byId("anime-cover-letter").textContent = (a.title.trim().charAt(0) || "?").toUpperCase();
      coverImg.alt = "Обложка: " + a.title;
      coverImg.addEventListener("error", function () { coverImg.style.display = "none"; });
      if (a.cover) {
        coverImg.style.display = "";
        coverImg.src = a.cover;
      } else {
        coverImg.style.display = "none";
      }

      var chips = byId("anime-chips");
      clear(chips);
      var kind = statusKind(a.status);
      if (a.status) chips.appendChild(el("span", "chip chip--status" + (kind ? " is-" + kind : ""), a.status));
      if (a.year) chips.appendChild(el("span", "chip", String(a.year)));
      chips.appendChild(el("span", "chip", progress(a,headerCount)));
      a.genres.forEach(function (g) { chips.appendChild(el("span", "chip chip--genre", g)); });

      var desc = byId("anime-description");
      if (a.description && a.description.trim()) {
        desc.textContent = a.description.trim();
        desc.hidden = false;
      } else {
        desc.hidden = true;
      }

      document.title = a.title + " — " + SITE_NAME;
    }

    /* ----- Плеер ----- */

    // Заглушка-«обложка» с кнопкой Play. Видео (iframe) НЕ создаётся,
    // пока зритель не нажмёт — это и есть ленивая загрузка.
    let dispose=()=>{};
    function localPlayer(ep){
      const video=el('video'), tools=el('div'), note=el('span'),key='tth:'+anime.slug+':'+ep.number;
      video.playsInline=true;video.controls=true;video.style.cssText='position:absolute;inset:0;width:100%;height:100%;background:black;object-fit:contain';
      video.setAttribute('aria-label','Серия '+ep.number);stage.classList.add('is-playing');stage.append(video);
      tools.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0;font-size:14px';stage.after(tools);
      tools.append(el('strong','','TTH ▶'));
      function button(label,fn){const b=el('button','',label);b.type='button';b.style.cssText='border:1px solid #ffffff30;color:white;background:#29263d;border-radius:10px;padding:8px 12px;cursor:pointer';b.onclick=fn;tools.append(b)}
      for(const n of [-10,10])button(n<0?'−10 с':'+10 с',()=>{if(video.readyState)video.currentTime=Math.max(0,Math.min(video.duration,video.currentTime+n))});
      const speed=el('select');speed.setAttribute('aria-label','Скорость');speed.style.cssText='color:white;background:#29263d;padding:8px;border-radius:10px';for(const x of [.5,.75,1,1.25,1.5,1.75,2])speed.add(new Option(x+'×',x,false,x===1));speed.onchange=()=>video.playbackRate=+speed.value;tools.append(speed);
      const auto=el('input'),label=el('label');auto.type='checkbox';label.append(auto,' Следующая автоматически');tools.append(label,note);try{auto.checked=localStorage.tthAuto==='1'}catch{}auto.onchange=()=>{try{localStorage.tthAuto=auto.checked?'1':'0'}catch{}};
      function save(){try{if(video.ended)localStorage.removeItem(key);else if(video.readyState&&video.currentTime>0)localStorage.setItem(key,String(video.currentTime))}catch{}}
      video.onloadedmetadata=()=>{try{const at=Number(localStorage.getItem(key));if(at>3&&at<video.duration-4)video.currentTime=at}catch{}};
      video.onpause=save;window.addEventListener('pagehide',save);const tick=setInterval(save,5000);
      video.onended=()=>{save();if(auto.checked)goRelative(1)};
      video.onerror=()=>note.textContent='Не удалось открыть MP4. Проверьте доступ к файлу и формат видео.';
      dispose=()=>{save();clearInterval(tick);window.removeEventListener('pagehide',save);video.onpause=video.onended=video.onerror=video.onloadedmetadata=null;video.pause();video.removeAttribute('src');video.load();tools.remove();dispose=()=>{}};
      video.src=ep.mp4;video.play().catch(e=>{if(e.name==='NotAllowedError')note.textContent='Нажмите ▶ для запуска'});
    }
    function showFacade(ep) {
      dispose();clear(stage);
      stage.classList.remove("is-playing");

      var facade = el("button", "player-facade");
      facade.type = "button";
      facade.setAttribute("aria-label", "Запустить видео: серия " + ep.number);

      if (anime && anime.cover) {
        var bg = el("div", "player-facade__bg");
        bg.style.backgroundImage = 'url("' + anime.cover.replace(/["\\\n\r]/g, "") + '")';
        facade.appendChild(bg);
      }
      facade.appendChild(el("div", "player-facade__shade"));

      var play = el("span", "player-facade__play");
      play.innerHTML = ICONS.play;
      facade.appendChild(play);

      facade.appendChild(el("span", "player-facade__caption", "Смотреть серию " + ep.number));

      facade.addEventListener("click", function () { loadVideo(ep); });
      stage.appendChild(facade);
    }

    // Создаёт iframe YouTube или VK Видео и запускает видео
    function loadVideo(ep) {
      dispose();clear(stage);
      if(ep.mp4)return localPlayer(ep);
      var id = extractYouTubeId(ep.youtubeId);

      if (!id && !ep.vk && !ep.ru) {
        stage.classList.remove("is-playing");
        var box = el("div", "player-message");
        var icon = el("span", "player-message__icon");
        icon.innerHTML = ICONS.alert;
        box.appendChild(icon);
        box.appendChild(el("div", "player-message__title", "Видео недоступно"));
        box.appendChild(el("div", "player-message__text",
          "У серии " + ep.number + " не указан корректный youtubeId. Проверьте файл " +
          EPISODES_DIR + anime.slug + ".json на GitHub."));
        stage.appendChild(box);
        return;
      }

      var iframe = document.createElement("iframe");
      iframe.className = "player-iframe";
      iframe.src = ep.ru ? ep.ru.embed : ep.vk ? ep.vk.embed : "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) +
        "?autoplay=1&rel=0&modestbranding=1";
      iframe.title = "Видео: серия " + ep.number + (ep.title ? " — " + ep.title : "");
      iframe.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share");
      iframe.setAttribute("allowfullscreen", "");
      iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      stage.appendChild(iframe);
      stage.classList.add("is-playing");
    }

    // «Серий пока нет» — файла серий нет или он пустой
    function showEmptyEpisodes() {
      if (episodesWrap) episodesWrap.hidden = true;
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      nowTitleEl.textContent = "Серий пока нет";
      dispose();clear(stage);
      stage.classList.remove("is-playing");
      var box = el("div", "player-message");
      box.innerHTML = ICONS.tv +
        '<div class="player-message__title">Серий пока нет</div>' +
        '<div class="player-message__text">Озвучка ещё в работе. Загляните позже — новые серии появятся здесь автоматически.</div>';
      stage.appendChild(box);
    }

    /* ----- Серии ----- */

    // Ссылка на конкретную серию: anime.html?id=slug&ep=2 (без перезагрузки)
    function updateEpisodeUrl(epNumber) {
      try {
        var url = new URL(window.location.href);
        url.searchParams.set("id", anime.slug);
        url.searchParams.set("ep", String(epNumber));
        window.history.replaceState(null, "", url.pathname + "?" + url.searchParams.toString() + url.hash);
      } catch (err) {
        // очень старый браузер — просто не обновляем адрес
      }
    }

    function scrollButtonIntoView(btn) {
      var behavior = prefersReducedMotion() ? "auto" : "smooth";
      var target = btn.offsetLeft - (bar.clientWidth - btn.offsetWidth) / 2;
      if (target < 0) target = 0;
      if (typeof bar.scrollTo === "function") {
        bar.scrollTo({ left: target, behavior: behavior });
      } else {
        bar.scrollLeft = target;
      }
    }

    // opts.updateUrl  — обновлять ли адрес (?ep=N), по умолчанию да
    // opts.loadPlayer — false: показать заглушку с Play вместо запуска iframe
    function selectEpisode(index, opts) {
      opts = opts || {};
      var ep = episodes[index];
      if (!ep) return;
      currentIndex = index;

      // Подсветка активной кнопки
      var buttons = bar.children;
      for (var i = 0; i < buttons.length; i++) {
        var isActive = i === index;
        buttons[i].classList.toggle("is-active", isActive);
        buttons[i].setAttribute("aria-pressed", isActive ? "true" : "false");
        if (isActive) scrollButtonIntoView(buttons[i]);
      }

      var sourceLink=byId('source-link');
      if(!sourceLink){sourceLink=el('a');sourceLink.id='source-link';sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';sourceLink.style.cssText='display:inline-block;margin:8px 0;color:inherit;text-decoration:underline';stage.after(sourceLink)}
      sourceLink.style.display=ep.mp4?'none':'inline-block';sourceLink.href=ep.ru?ep.ru.link:ep.vk?ep.vk.link:'https://youtu.be/'+ep.youtubeId;
      sourceLink.textContent=ep.ru?'Открыть на RUTUBE ↗':ep.vk?'Открыть в VK Видео ↗':'Открыть на YouTube ↗';
      nowTitleEl.textContent = "Серия " + ep.number +
        (ep.title ? " — " + ep.title : "") +
        (ep.duration ? " · " + ep.duration : "");

      prevBtn.disabled = index === 0;
      nextBtn.disabled = index === episodes.length - 1;

      document.title = "Серия " + ep.number +
        (ep.title ? ": " + ep.title : "") +
        " — " + anime.title + " — " + SITE_NAME;

      if (opts.updateUrl !== false) updateEpisodeUrl(ep.number);
      if (opts.loadPlayer === false) showFacade(ep);
      else loadVideo(ep);
    }

    /* ----- Основной сценарий загрузки страницы ----- */

    async function start() {
      showLoading();

      if (!slug) {
        showStub("Тайтл не указан", "В адресе страницы нет параметра id. Вернитесь в каталог и выберите аниме.");
        return;
      }

      // 1. Загружаем список тайтлов
      var list;
      try {
        list = await fetchJSON(DATA_URL);
      } catch (err) {
        showLoadError(err);
        return;
      }
      if (!Array.isArray(list)) {
        showLoadError(new LoadError("format", "файл data/anime.json должен быть массивом [ ... ]"));
        return;
      }

      var all = normalizeAnimeList(list);
      anime = all.find(function (a) { return a.slug === slug; }) || null;
      if (!anime) {
        showStub("Аниме не найдено",
          "Тайтла «" + slug + "» нет в каталоге. Возможно, ссылка устарела или в адресе опечатка.");
        return;
      }

      // 2. Загружаем серии. Отсутствие файла — это нормально («Серий пока нет»),
      //    а вот сломанный JSON стоит показать предупреждением.
      var episodesBroken = false;
      var episodesFileOk = false;
      try {
        var raw = await fetchJSON(EPISODES_DIR + encodeURIComponent(anime.slug) + ".json");
        if (Array.isArray(raw)) {
          episodes = normalizeEpisodes(raw);
          episodesFileOk = true;
        } else {
          episodesBroken = true;
        }
      } catch (err) {
        if (err && err.code === "not-found") {
          episodes = [];
          episodesFileOk = true; // файла нет — серий ноль, это не ошибка
        } else {
          episodesBroken = true;
          console.warn("Tik Tok House: не удалось загрузить серии —", err);
        }
      }

      // 3. Показываем страницу
      fillHeader(anime, episodesFileOk ? episodes.length : anime.episodeCount);
      hideAllStates();
      contentEl.hidden = false;

      if (episodesBroken) {
        episodesNotice.textContent = "Не удалось прочитать список серий (" + EPISODES_DIR +
          anime.slug + ".json). Проверьте, что файл существует и это корректный JSON-массив.";
        episodesNotice.hidden = false;
      }

      if (episodes.length === 0) {
        showEmptyEpisodes();
        return;
      }
      if (episodesWrap) episodesWrap.hidden = false;

      // 4. Кнопки серий («1», «2», «3»…) с горизонтальной прокруткой
      clear(bar);
      episodes.forEach(function (ep, index) {
        var btn = el("button", "ep-btn", String(ep.number));
        btn.type = "button";
        btn.title = "Серия " + ep.number + (ep.title ? " — " + ep.title : "");
        btn.setAttribute("aria-pressed", "false");
        btn.addEventListener("click", function () {
          // повторный клик по играющей серии ничего не делает
          if (index === currentIndex && stage.classList.contains("is-playing")) return;
          selectEpisode(index);
        });
        bar.appendChild(btn);
      });

      // 5. Стартовая серия из адреса (?ep=N)
      var epRaw = params.get("ep");
      var startIndex = 0;
      if (epRaw !== null && epRaw.trim() !== "") {
        var wanted = Number(epRaw);
        var idx = episodes.findIndex(function (e) { return e.number === wanted; });
        if (idx === -1) {
          var available = episodes.map(function (e) { return e.number; }).join(", ");
          showStub("Серия не найдена",
            "У тайтла «" + anime.title + "» нет серии №" + epRaw.trim() +
            ". Доступные серии: " + available + ".",
            {
              label: "К первой серии",
              onClick: function () {
                stubEl.hidden = true;
                contentEl.hidden = false;
                selectEpisode(0, { updateUrl: true, loadPlayer: false });
              }
            });
          return;
        }
        startIndex = idx;
      }

      // Показываем заглушку с Play — iframe создастся только по клику
      selectEpisode(startIndex, { updateUrl: false, loadPlayer: false });
    }

    /* ----- Кнопки «предыдущая / следующая», клавиши ← → ----- */

    function goRelative(delta) {
      if (currentIndex === -1) return;
      var next = currentIndex + delta;
      if (next < 0 || next >= episodes.length) return;
      selectEpisode(next);
    }

    prevBtn.addEventListener("click", function () { goRelative(-1); });
    nextBtn.addEventListener("click", function () { goRelative(1); });

    document.addEventListener("keydown", function (e) {
      if (contentEl.hidden || episodes.length === 0) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      var t = e.target;if(t&&t.tagName==='VIDEO')return;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.key === "ArrowLeft") {
        if (currentIndex > 0) { e.preventDefault(); goRelative(-1); }
      } else if (e.key === "ArrowRight") {
        if (currentIndex > -1 && currentIndex < episodes.length - 1) { e.preventDefault(); goRelative(1); }
      }
    });

    start();
  }

  /* ---------- Точка входа: выбираем страницу по body[data-page] ---------- */

  var page = document.body ? document.body.getAttribute("data-page") : "";
  if (page === "catalog") {
    initCatalog();
  } else if (page === "anime") {
    initAnimePage();
  }
})();
