/* Урокер — пробная версия. Один файл логики без сторонних библиотек.
   Разделы: главная, «Начать урок» (класс → предмет → тема), урок (презентация, аудио, тест), «Мои уроки», «Как это работает».
   Всё, что вводит учитель (классы, сохранённые уроки), хранится только в его браузере (localStorage). */
(function () {
  "use strict";

  var app = document.getElementById("app");
  var toastEl = document.getElementById("toast");
  var printRoot = document.getElementById("print-root");
  var CAT = null;            // каталог: предметы, классы, темы
  var CFG = {};              // оператор, почта, версия
  var LESSONS = {};          // загруженные уроки
  var PROGRAM = {};          // программа на год по классам, грузится по запросу
  var audio = new Audio();   // один проигрыватель на всё приложение
  audio.preload = "none";

  /* ---------- помощники ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }
  function plural(n, one, few, many) {
    var a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return one;
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
    return many;
  }
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffled(arr, rand) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function mmss(sec) { sec = Math.max(0, Math.round(sec || 0)); return Math.floor(sec / 60) + ":" + ("0" + (sec % 60)).slice(-2); }
  var toastTimer;
  function toast(text) {
    var host = document.fullscreenElement || document.body;
    if (toastEl.parentNode !== host) host.appendChild(toastEl);
    toastEl.textContent = text; toastEl.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 3200);
  }
  var ICONS = {
    play: '<path d="M7 4v16l13-8z"/>', pause: '<path d="M7 4h4v16H7zM14 4h4v16h-4z"/>',
    left: '<path d="m14 6-6 6 6 6"/>', right: '<path d="m10 6 6 6-6 6"/>',
    full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
    print: '<path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7"/>',
    slides: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    audio: '<path d="M4 14v-3a8 8 0 0 1 16 0v3"/><rect x="2.5" y="13" width="5" height="7" rx="2"/><rect x="16.5" y="13" width="5" height="7" rx="2"/>',
    test: '<path d="M6 3h12v18H6z"/><path d="m9 8 1.5 1.5L13 7M9 13h6M9 17h6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="m5 12 5 5 9-10"/>', save: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/>', shuffle: '<path d="M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3"/>',
    board: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="m8 21 4-4 4 4"/>'
  };
  function icon(name, size) {
    var s = size || 22;
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + "</svg>";
  }

  /* ---------- сохранение в браузере ---------- */
  var KEY = "uroker-trial-v1";
  function readState() {
    var st = { classes: [], last: null, teacher: "", theme: "auto" };
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved && Array.isArray(saved.classes)) {
        st.last = typeof saved.last === "string" ? saved.last : null;
        st.teacher = typeof saved.teacher === "string" ? saved.teacher.slice(0, 40) : "";
        st.theme = typeof saved.theme === "string" ? saved.theme : "auto";
        st.classes = saved.classes.filter(function (c) { return c && typeof c.id === "string" && typeof c.name === "string"; }).map(function (c) {
          return { id: c.id, name: c.name.slice(0, 12), grade: +c.grade >= 1 && +c.grade <= 9 ? +c.grade : 1,
                   lessons: (Array.isArray(c.lessons) ? c.lessons : []).filter(function (l) { return l && typeof l.id === "string"; }).map(function (l) { return { id: l.id, done: !!l.done }; }) };
        });
      }
    } catch (e) { /* без сохранения тоже работаем */ }
    return st;
  }
  var S = readState();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ничего */ } }
  function uid() { return "c" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }

  /* состояние экрана (не сохраняется) */
  var U = { grade: null, subj: null, tab: "slides", slide: 0, reveal: {}, blank: false, follow: false, addFor: null, modal: null,
            test: { vars: 2, per: 8, open: true, seed: 1, key: false }, quiz: null, print: "one" };

  /* ---------- данные ---------- */
  function getJSON(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(url + " " + r.status); return r.json(); });
  }
  function lessonMeta(id) {
    var p = id.split("-"); var g = p[0].slice(1), s = p[1];
    var list = (CAT.grades[g] || {})[s] || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return { grade: +g, subj: s, n: list[i].n, pn: list[i].pn || 0, title: list[i].title, section: list[i].section, dur: list[i].dur, list: list };
    return null;
  }
  function loadLesson(id) {
    if (LESSONS[id]) return Promise.resolve(LESSONS[id]);
    return getJSON(id + ".json").then(function (d) { LESSONS[id] = d; return d; });
  }
  function subjName(s, g) {
    var x = CAT.subjects[s] || {};
    return s === "lit" && +g >= 5 ? "Литература" : (x.name || s);
  }
  function subjTag(s, g) {
    var x = CAT.subjects[s] || {};
    return '<span class="subj"><i class="dot" style="background:' + (x.color || "#888") + '"></i>' + esc(subjName(s, g)) + "</span>";
  }
  function gradeSubjects(g) {
    var have = CAT.grades[g] || {}, cnt = (CAT.counts || {})[g] || {};
    return (CAT.order || Object.keys(CAT.subjects)).filter(function (k) { return (have[k] && have[k].length) || cnt[k]; });
  }
  function loadProgram(g) {
    if (PROGRAM[g]) return Promise.resolve(PROGRAM[g]);
    return getJSON("program-g" + g + ".json").then(function (d) { PROGRAM[g] = d; return d; });
  }

  /* ---------- маршруты ---------- */
  function route() {
    var h = (location.hash || "#/").replace(/^#\/?/, "");
    var p = h.split("/");
    return { name: p[0] || "home", arg: p[1] || "" };
  }
  function go(to) { if (location.hash === "#/" + to) render(); else location.hash = "#/" + to; }
  window.addEventListener("hashchange", function () { stopAudio(); U.quiz = null; U.modal = null; U.slide = 0; U.reveal = {}; U.blank = false; if (route().name !== "start") U.addFor = null; document.documentElement.classList.remove("no-scroll"); render(); window.scrollTo(0, 0); });
  window.addEventListener("storage", function (e) {
    if (e.key !== KEY) return;
    S = readState();
    var el = document.activeElement;
    if (!(el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) && !U.quiz && audio.paused) render();
  });
  window.addEventListener("resize", function () { if (document.getElementById("board")) paintBoard(); });

  /* ---------- общий каркас ---------- */
  function shell(active, body) {
    var nav = [["start", "Начать урок", "cta", "Начать"], ["my", "Мои уроки", "", "Мои уроки"], ["how", "Как это работает", "", "Помощь"]].map(function (n) {
      return '<a href="#/' + n[0] + '" class="' + n[2] + (active === n[0] && !n[2] ? " on" : "") + '"' + (active === n[0] ? ' aria-current="page"' : "") + ' aria-label="' + n[1] + '"><span class="l">' + n[1] + '</span><span class="s" aria-hidden="true">' + n[3] + "</span></a>";
    }).join("");
    return '<div class="trial-flag">Пробная версия: <b>1–9 классы · ' + CAT.total + " " + plural(CAT.total, "готовый урок", "готовых урока", "готовых уроков") + ' · программа на год</b>. Всё бесплатно, регистрация не нужна.</div>' +
      '<header class="top"><div class="wrap top-in"><a class="brand" href="#/"><img src="logo-96.png" alt="" width="44" height="44"><span>Урокер</span></a><nav class="nav" aria-label="Разделы">' + nav + "</nav></div></header>" +
      '<main><div class="wrap">' + body + "</div></main>" + footer();
  }
  function footer() {
    var op = CFG.operator ? esc(CFG.operator) : "данные оператора будут указаны до открытия регистрации";
    var mail = CFG.email ? ' · <a href="mailto:' + esc(CFG.email) + '">' + esc(CFG.email) + "</a>" : "";
    return '<footer class="foot"><div class="wrap"><div class="foot-grid"><div class="stack tight"><div class="row"><img src="logo-96.png" alt="" width="40" height="40" style="border-radius:10px"><b style="font-family:var(--font-display);color:#fff;font-size:18px">Урокер</b></div>' +
      "<p>Готовые материалы к урокам для учителей 1–9 классов: презентация, аудио и тест к каждой теме.</p><p>Пробная версия. Оплата не принимается, договоры не заключаются.</p></div>" +
      '<div><h3>Разделы</h3><ul><li><a href="#/start">Начать урок</a></li><li><a href="#/my">Мои уроки</a></li><li><a href="#/how">Как это работает</a></li></ul></div>' +
      '<div><h3>Документы</h3><ul><li><a href="terms.html">Условия использования</a></li><li><a href="privacy.html">Персональные данные</a></li><li>Оператор сервиса: ' + op + mail + "</li></ul></div></div>" +
      '<div class="fine"><span>Данные, которые вы вводите (классы и сохранённые уроки), хранятся только в вашем браузере и не передаются на сервер. Счётчиков посещений и рекламы на сайте нет.</span>' +
      "<span>Сервис не является образовательной организацией, не реализует образовательные программы и не связан с Министерством просвещения РФ. Материалы составлены с опорой на ФГОС и федеральные рабочие программы начального и основного общего образования.</span>" +
      "<span>Материалы пробной версии подготовлены с помощью нейросети и ещё не прошли проверку методиста. Перед уроком просмотрите их сами.</span>" +
      '<span class="row" style="justify-content:space-between"><span>© Урокер, 2026 · ' + esc(CFG.version || "пробная версия") + '</span><span class="age" title="Возрастная категория">0+</span></span></div></div></footer>';
  }

  /* ---------- главная ---------- */
  function viewHome() {
    var cont = "";
    if (S.last && lessonMeta(S.last)) {
      var m = lessonMeta(S.last);
      cont = '<div class="card lift row between" style="margin-bottom:28px"><div class="stack tight"><span class="pill violet">Вы остановились здесь</span><b>' + esc(m.title) + "</b>" +
        '<span class="muted small">' + m.grade + " класс · " + esc(subjName(m.subj, m.grade)) + '</span></div><a class="btn primary" href="#/lesson/' + S.last + '">Продолжить</a></div>';
    }
    var hello;
    if (S.teacher && !U.nameEdit) hello = '<div class="hello"><span>Здравствуйте, <b>' + esc(S.teacher) + '</b>! Что ведём сегодня?</span><button class="linkbtn" data-act="nameEdit">изменить имя</button></div>';
    else hello = '<form class="card hello-form" id="name-form" style="margin-bottom:20px"><div class="field"><label for="teacher-name">Как к вам обращаться?</label><input id="teacher-name" type="text" maxlength="40" placeholder="Например, Марина Ивановна" autocomplete="off" value="' + esc(S.teacher || "") + '"></div><button class="btn primary" type="submit">Запомнить</button><span class="muted small" style="flex-basis:100%">Имя хранится только в этом браузере и нужно для приветствия.</span></form>';
    var strip = '<section class="section"><div class="section-head"><span class="eyebrow">Быстрый выбор</span><h2>Какой у вас класс?</h2></div><div class="grade-strip">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) {
      var ready = 0, gs = CAT.grades[n] || {}; Object.keys(gs).forEach(function (k) { ready += gs[k].length; });
      return '<button data-act="homeGrade" data-g="' + n + '"><b>' + n + '</b><span class="muted small">класс</span><span class="muted small">' + ready + " " + plural(ready, "урок", "урока", "уроков") + "</span></button>";
    }).join("") + '</div><div class="subj-cloud" style="margin-top:14px">' + (CAT.order || Object.keys(CAT.subjects)).map(function (k) { var x = CAT.subjects[k]; return "<span>" + (x.icon || "") + " " + esc(x.name) + "</span>"; }).join("") + "</div></section>";
    var what = [["slides", "Презентация", "От 10 до 18 ярких слайдов на тему: правила, схемы, таблицы, задания. Семь оформлений на выбор. Можно распечатать."],
                ["audio", "Аудио", "Диктор объясняет тему по слайдам. Включите классу или послушайте сами перед уроком."],
                ["test", "Тест", "Банк из 18 вопросов. Сайт сам собирает варианты: набор и порядок вопросов в них разные."]];
    var faq = [
      ["Нужно ли что-то устанавливать или регистрироваться?", "Нет. Сайт открывается в браузере на компьютере, ноутбуке и телефоне. В пробной версии вход не нужен."],
      ["По какой программе сделаны уроки?", "Темы взяты из федеральных рабочих программ для 1–9 классов. В разделе «Начать урок» виден весь список тем на год. Готовые уроки открываются сразу, остальные помечены «готовится» и добавляются партиями."],
      ["Можно ли поменять вид слайдов?", "Да. Над презентацией есть ряд «Оформление»: ночь, конфетти, тетрадь, школьная доска, комикс, космос и природа. Выбор запоминается в вашем браузере."],
      ["Кто пишет материалы?", "В пробной версии материалы подготовлены с помощью нейросети по федеральной программе. Методист их ещё не проверял, поэтому перед уроком просмотрите слайды и тест."],
      ["Можно ли распечатать?", "Да. У презентации и у теста есть кнопка «Печать». Слайды печатаются по одному, по два или по четыре на лист."],
      ["Где хранятся мои классы и уроки?", "Только в вашем браузере на этом устройстве. На сервер ничего не отправляется. Если открыть сайт на другом компьютере, список классов там будет пустым."],
      ["Что будет дальше?", "Мы собираем замечания учителей и по ним решаем, что добавить, а что убрать. Напишите, чего вам не хватило."]
    ];
    return hello + cont + '<section class="hero"><div class="stack"><span class="pill mint">Для учителей 1–9 классов</span><h1>Готовы к уроку <span class="grad-text">ещё до его начала</span></h1>' +
      '<p class="lead">Выберите класс, предмет и тему. Презентация, аудио и тест уже готовы: открывайте и ведите урок.</p>' +
      '<div class="row"><a class="btn primary big" href="#/start">' + icon("play", 22) + 'Начать урок</a><a class="btn big ghost" href="#/how">Как это работает</a></div></div>' +
      '<div class="hero-art" aria-hidden="true"><span class="glow"></span><img class="hero-logo" src="logo-512.png" alt="" width="512" height="512">' +
      '<div class="glass g1">' + icon("slides", 26) + '<b>Презентация</b></div><div class="glass g2">' + icon("audio", 26) + '<b>Аудио</b><span class="wave"><i></i><i></i><i></i><i></i><i></i></span></div>' +
      '<div class="glass g3">' + icon("test", 26) + "<b>Тест</b></div></div></section>" + strip +
      '<section class="section what"><div class="section-head"><span class="eyebrow">Что вы получаете</span><h2>Три материала к каждому уроку</h2></div><div class="grid c3">' +
      what.map(function (w) { return '<div class="card stack tight"><span class="ico">' + icon(w[0], 28) + "</span><h3>" + w[1] + '</h3><p class="muted">' + w[2] + "</p></div>"; }).join("") + "</div></section>" +
      '<section class="section"><div class="band"><div class="grid c2" style="align-items:center;gap:32px"><div class="stack"><h2 style="color:#fff">Три нажатия до урока</h2><p class="muted">Без поиска по папкам и без запросов к нейросети. Материалы собраны заранее, вам остаётся выбрать тему.</p><div><a class="btn mint" href="#/start">Выбрать урок</a></div></div>' +
      '<ul class="checklist"><li>Выберите класс: с 1 по 9</li><li>Выберите предмет: от математики и русского языка до физики, химии и истории</li><li>Выберите тему, и урок откроется</li><li>Сохраните урок в свой класс, чтобы найти его завтра</li></ul></div></div></section>' +
      '<section class="section"><div class="section-head"><span class="eyebrow">Вопросы</span><h2>Коротко о главном</h2></div>' +
      faq.map(function (f) { return '<details class="faq"><summary>' + f[0] + "</summary><p>" + f[1] + "</p></details>"; }).join("") + "</section>";
  }

  /* ---------- начать урок ---------- */
  function viewStart() {
    var g = U.grade, s = U.subj;
    var addCls = U.addFor ? S.classes.filter(function (c) { return c.id === U.addFor; })[0] : null;
    if (addCls) g = U.grade = addCls.grade;
    if (g && s && gradeSubjects(g).indexOf(s) < 0) s = U.subj = null;
    var grades = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) {
      return '<button class="opt grade' + (g === n ? " on" : "") + '" data-act="grade" data-g="' + n + '"' + (addCls && addCls.grade !== n ? " disabled" : "") + '><span class="big">' + n + '</span><span class="muted small">класс</span></button>';
    }).join("");
    var subs = g ? gradeSubjects(g).map(function (k) {
      var x = CAT.subjects[k], ready = ((CAT.grades[g] || {})[k] || []).length, all = ((CAT.counts || {})[g] || {})[k] || 0;
      return '<button class="opt' + (s === k ? " on" : "") + '" data-act="subj" data-s="' + k + '"><span class="row" style="gap:8px"><span class="s-ico" aria-hidden="true">' + (x.icon || "") + "</span>" + esc(subjName(k, g)) + '</span><span class="muted small">' +
        ready + " " + plural(ready, "урок готов", "урока готовы", "уроков готовы") + (all ? " · в программе " + all : "") + "</span></button>";
    }).join("") : "";
    var topics = "", prog = "";
    if (g && s) {
      var list = (CAT.grades[g] || {})[s] || [];
      topics = list.map(function (t) {
        var act = addCls ? '<span class="go">' + icon("plus", 18) + "В класс " + esc(addCls.name) + "</span>" : '<span class="go">Открыть' + icon("right", 18) + "</span>";
        return '<button class="topic" data-act="' + (addCls ? "addToClass" : "open") + '" data-id="' + t.id + '"><span class="n">' + t.n + "</span><span>" + esc(t.title) + (t.fmt === 2 ? '<span class="tag">новый формат</span>' : "") +
          "<small>" + esc(t.section) + (t.slides ? " · " + t.slides + " " + plural(t.slides, "слайд", "слайда", "слайдов") : "") + (t.dur ? " · аудио " + mmss(t.dur) : "") + "</small></span>" + act + "</button>";
      }).join("");
      var all = ((CAT.counts || {})[g] || {})[s] || 0;
      if (all) {
        if (!U.showProg) prog = '<div class="prog"><div class="row between"><div class="stack tight"><h3>Программа на год: ' + all + " " + plural(all, "тема", "темы", "тем") + '</h3><span class="muted small">Темы взяты из федеральной рабочей программы. Готовые уроки открываются, остальные добавляются партиями.</span></div><button class="btn" data-act="prog">Показать всю программу</button></div></div>';
        else if (!PROGRAM[g]) prog = '<div class="prog"><p class="muted" id="prog-wait">Загружаю программу…</p></div>';
        else {
          var byPn = {}; list.forEach(function (t) { if (t.pn) byPn[t.pn] = t; });
          var sec = null, rows = (PROGRAM[g][s] || []).map(function (r) {
            var head = "";
            if (r.section && r.section !== sec) { sec = r.section; head = '<div class="prog-sec">' + esc(sec) + "</div>"; }
            var rd = byPn[r.n], st;
            if (rd) st = addCls ? '<button class="btn sm" data-act="addToClass" data-id="' + rd.id + '">В класс</button>' : '<a href="#/lesson/' + rd.id + '">Открыть урок</a>';
            else st = r.type === "control" ? "контрольная работа" : r.type === "reserve" ? "резерв" : "готовится";
            return head + '<div class="prow' + (rd ? " ready" : "") + (r.type !== "lesson" ? " ctrl" : "") + '"><span class="n">' + r.n + '</span><span class="t">' + esc(r.title) + '</span><span class="st">' + st + "</span></div>";
          }).join("");
          prog = '<div class="prog"><div class="row between"><h3>Программа на год: ' + all + " " + plural(all, "тема", "темы", "тем") + '</h3><button class="btn sm" data-act="prog">Свернуть</button></div><div class="prog-list">' + rows + "</div></div>";
        }
      }
    }
    var head = addCls ? '<div class="note" style="margin-bottom:16px"><b>Добавляем урок в класс ' + esc(addCls.name) + '.</b><span>Выберите предмет и тему. <button class="btn sm" data-act="cancelAdd">Отменить</button></span></div>' : "";
    return '<div class="page-head"><div><h2>Начать урок</h2><p>Три шага: класс, предмет, тема. Урок откроется сразу.</p></div></div>' + head +
      '<div class="card"><div class="pick-step"><span class="step-n">1</span><div><h3>Какой класс?</h3><div class="opt-grid g9">' + grades + "</div></div></div>" +
      '<div class="pick-step' + (g ? "" : " off") + '"><span class="step-n">2</span><div><h3>Какой предмет?</h3>' + (subs ? '<div class="opt-grid">' + subs + "</div>" : '<p class="muted">Сначала выберите класс.</p>') + "</div></div>" +
      '<div class="pick-step' + (g && s ? "" : " off") + '" id="step-topics"><span class="step-n">3</span><div><h3>Какая тема?</h3>' +
      (g && s ? (topics ? '<div class="topics">' + topics + "</div>" : '<p class="muted">Готовых уроков по этому предмету пока нет. Ниже видно, какие темы есть в программе.</p>') + prog : '<p class="muted">Сначала выберите класс и предмет.</p>') + "</div></div></div>";
  }

  /* ---------- слайды ---------- */
  var THEMES = [["auto", "Авто"], ["night", "Ночь"], ["candy", "Конфетти"], ["paper", "Тетрадь"], ["chalk", "Доска"], ["pop", "Комикс"], ["cosmos", "Космос"], ["nature", "Природа"]];
  function themeFor(les) {
    var ok = THEMES.some(function (t) { return t[0] === S.theme; });
    if (ok && S.theme !== "auto") return S.theme;
    var s = les.subject;
    if (les.grade <= 4) return { mat: "candy", rus: "paper", lit: "pop", okr: "nature" }[s] || "candy";
    return { mat: "paper", alg: "paper", gem: "paper", prb: "pop", rus: "night", lit: "chalk", his: "chalk", soc: "night", geo: "nature", bio: "nature", phy: "cosmos", chm: "cosmos", inf: "night" }[s] || "night";
  }
  var WIDE = { compare: 1, table: 1, timeline: 1, scheme: 1, objects: 1, terms: 1, truefalse: 1, steps: 1 };
  function iconCount(str) {
    try { if (window.Intl && Intl.Segmenter) { var n = 0, it = new Intl.Segmenter("ru", { granularity: "grapheme" }).segment(str)[Symbol.iterator](); while (!it.next().done) n++; return n; } } catch (e) { /* ничего */ }
    return str.length > 3 ? 2 : 1;
  }
  function slideInner(sl, forPrint) {
    var b = "", t = sl.t, h = sl.h ? "<h2>" + esc(sl.h) + "</h2>" : "", open = !forPrint && U.reveal[U.slide];
    var kick = function (x) { return '<div class="kicker">' + x + "</div>"; };
    var lis = function (arr) { return (arr || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join(""); };
    if (t === "title") b = kick(esc(sl.sub || "")) + h;
    else if (t === "question") b = kick("Подумаем вместе") + h + "<p>" + esc(sl.text) + "</p>";
    else if (t === "rule") b = kick("Новое") + h + "<p>" + esc(sl.text) + "</p>" + (sl.example ? '<div class="big">' + esc(sl.example) + "</div>" : "");
    else if (t === "fact") b = kick("Факт") + h + '<div class="fact-big">' + esc(sl.big) + "</div><p>" + esc(sl.text) + "</p>";
    else if (t === "objects") {
      b = h + (sl.rows || []).map(function (r) {
        var gs = ""; for (var i = 0; i < r.groups; i++) { var inner = ""; for (var j = 0; j < r.count; j++) inner += r.emoji; gs += '<span class="group">' + esc(inner) + "</span>"; }
        return '<div class="groups">' + gs + "</div>";
      }).join("") + (sl.caption ? '<div class="big">' + esc(sl.caption) + "</div>" : "");
    } else if (t === "compare") {
      var col = function (c) { return '<div class="col"><h3>' + esc(c.h) + "</h3><ul>" + lis(c.items) + "</ul></div>"; };
      b = h + '<div class="cols">' + col(sl.left) + col(sl.right) + "</div>";
    } else if (t === "list" || t === "summary") b = (t === "summary" ? kick("Итог урока") : "") + h + "<ul>" + lis(sl.items) + "</ul>";
    else if (t === "steps") b = kick("По шагам") + h + '<ol class="steps">' + (sl.items || []).map(function (x) { return "<li><span>" + esc(x) + "</span></li>"; }).join("") + "</ol>";
    else if (t === "terms") b = kick("Понятия") + h + '<div class="terms">' + (sl.cards || []).map(function (c) { return '<div class="term"><b>' + esc(c.w) + "</b><span>" + esc(c.d) + "</span></div>"; }).join("") + "</div>";
    else if (t === "table") b = h + '<table class="tbl"><thead><tr>' + (sl.cols || []).map(function (c) { return "<th>" + esc(c) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      (sl.rows || []).map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>";
    else if (t === "quote") b = (sl.h ? h : kick("Цитата")) + '<blockquote class="quote">' + esc(sl.text) + '</blockquote><div class="quote-by">' + esc(sl.by) + "</div>";
    else if (t === "scheme") b = kick("Схема") + h + '<div class="scheme"><div class="center">' + esc(sl.center) + '</div><div class="parts">' + (sl.parts || []).map(function (x) { return "<span>" + esc(x) + "</span>"; }).join("") + "</div></div>";
    else if (t === "timeline") b = kick("Лента времени") + h + '<div class="tl">' + (sl.points || []).map(function (x) { return '<div class="pt"><b>' + esc(x.d) + "</b><span>" + esc(x.t) + "</span></div>"; }).join("") + "</div>";
    else if (t === "truefalse") {
      b = kick("Верно или неверно?") + h + '<div class="tf">' + (sl.items || []).map(function (x) {
        return "<div><span>" + esc(x.s) + "</span>" + (open ? '<b class="' + (x.a ? "y" : "n") + '">' + (x.a ? "верно" : "неверно") + "</b>" : '<b class="q">?</b>') + "</div>";
      }).join("") + "</div>";
      if (!forPrint && !open) b += '<button class="reveal" data-act="reveal">Показать ответы</button>';
    } else if (t === "task") {
      b = kick("Задание") + h + '<div class="task-text">' + esc(sl.text) + "</div>";
      if (!forPrint) b += open ? '<div class="big answer">' + esc(sl.answer) + "</div>" : '<button class="reveal" data-act="reveal">Показать ответ</button>';
    }
    return b;
  }
  /* если текст слайда не помещается по высоте, уменьшаем его целиком, пока не войдёт */
  function fitSlide(box) {
    var sl = box.querySelector(".slide"); if (!sl) return;
    sl.style.zoom = "";
    for (var n = 20; n >= 10; n--) {
      var k = n / 20;
      sl.style.zoom = k === 1 ? "" : String(k);
      var b = box.getBoundingClientRect(), kids = sl.children, top = Infinity, bot = -Infinity, wide = false;
      for (var i = 0; i < kids.length; i++) { var r = kids[i].getBoundingClientRect(); if (r.height) { top = Math.min(top, r.top); bot = Math.max(bot, r.bottom); } if (kids[i].scrollWidth > sl.clientWidth + 2) wide = true; }
      if (top >= b.top + 4 && bot <= b.bottom - 4 && !wide) break;
    }
  }
  function paintBoard() {
    var les = curLesson(); var box = document.getElementById("board"); if (!les || !box) return;
    var n = les.slides.length, i = Math.min(U.slide, n - 1), sl = les.slides[i];
    var ic = sl.icon || (sl.t === "title" ? (CAT.subjects[les.subject] || {}).icon : "") || "", wide = !!WIDE[sl.t];
    box.className = "board th-" + themeFor(les);
    box.innerHTML = '<div class="deco" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="slide t-' + sl.t + (ic ? (wide ? " icon-sm" : " has-icon") : "") + '">' + slideInner(sl) + "</div>" +
      (ic ? '<div class="sticker' + (wide ? " sm" : "") + (iconCount(ic) > 1 ? " two" : "") + '" aria-hidden="true">' + esc(ic) + "</div>" : "") + '<div class="slide-logo">Урокер</div><div class="slide-no">' + (i + 1) + " / " + n + "</div>" +
      (U.blank ? '<button class="blank" data-act="blank"><b>Экран погашен</b><span>Работаем в тетради. Нажмите, чтобы вернуть слайд.</span></button>' : "");
    fitSlide(box);
    var dots = document.getElementById("dots");
    if (dots) dots.innerHTML = les.slides.map(function (_, k) { return '<button class="' + (k === i ? "on" : "") + '" data-act="slide" data-i="' + k + '" aria-label="Слайд ' + (k + 1) + '"></button>'; }).join("");
    var prev = document.getElementById("b-prev"), next = document.getElementById("b-next");
    if (prev) prev.disabled = i === 0; if (next) next.disabled = i === n - 1;
    var say = document.getElementById("say-text"); if (say) say.textContent = sl.say || "";
    var cues = document.querySelectorAll(".cue"); for (var c = 0; c < cues.length; c++) cues[c].classList.toggle("on", c === i);
  }
  function boardBlock(withSay) {
    return '<div class="board-wrap" id="board-wrap"><div class="board" id="board"></div><div class="board-bar"><div class="row"><button class="btn sm" id="b-prev" data-act="prev">' + icon("left", 18) + 'Назад</button><button class="btn sm primary" id="b-next" data-act="next">Дальше' + icon("right", 18) + "</button>" +
      '<button class="btn sm mint" data-act="playToggle" id="b-play" aria-label="Озвучка: включить или поставить на паузу">' + icon("play", 18) + '<span>С озвучкой</span></button></div><div class="dots" id="dots"></div><div class="row"><button class="btn sm" data-act="blank">Погасить экран</button><button class="btn sm" data-act="full" id="b-full" aria-label="На весь экран: открыть или закрыть">' + icon("full", 18) + "<span>На весь экран</span></button></div></div>" +
      (withSay ? '<div class="say"><b>Текст диктора:</b><span id="say-text"></span></div>' : "") + "</div>";
  }

  /* ---------- урок ---------- */
  function curLesson() { var r = route(); return r.name === "lesson" ? LESSONS[r.arg] : null; }
  function viewLesson(id) {
    var m = lessonMeta(id);
    if (!m) return '<div class="card empty"><h3>Такого урока нет</h3><a class="btn primary" href="#/start">Выбрать урок</a></div>';
    var les = LESSONS[id];
    var idx = m.list.map(function (x) { return x.id; }).indexOf(id);
    var prev = m.list[idx - 1], next = m.list[idx + 1];
    var head = '<div class="crumbs"><a href="#/start">Начать урок</a><span>›</span><span>' + m.grade + " класс</span><span>›</span>" + subjTag(m.subj, m.grade) + "<span>›</span><span>" + (m.pn ? "урок " + m.pn + " по программе" : "тема " + m.n + " из " + m.list.length) + "</span></div>" +
      '<div class="lesson-head"><div><h2>' + esc(m.title) + "</h2>" + (les ? "<p>" + esc(les.goal) + "</p>" : "") + '<p style="margin-top:8px"><span class="pill warn">Пробный материал: методист ещё не проверял</span></p></div><div class="row"><button class="btn" data-act="saveAsk">' + icon("save", 20) + "Сохранить в мой класс</button></div></div>";
    if (!les) return head + '<div class="card empty" id="loading"><h3>Открываю урок…</h3><p class="muted">Если урок не появился за несколько секунд, проверьте интернет.</p><button class="btn" data-act="reload">Попробовать ещё раз</button></div>';
    var tabs = [["slides", "Презентация", les.slides.length + " " + plural(les.slides.length, "слайд", "слайда", "слайдов")],
                ["audio", "Аудио", les.audio ? mmss(les.audio.dur) : "скоро"], ["test", "Тест", les.bank.length + " вопросов в банке"]].map(function (t) {
      return '<button class="tab' + (U.tab === t[0] ? " on" : "") + '" data-act="tab" data-t="' + t[0] + '">' + icon(t[0], 24) + "<span>" + t[1] + "</span><small>" + t[2] + "</small></button>";
    }).join("");
    var body = U.tab === "slides" ? tabSlides(les) : U.tab === "audio" ? tabAudio(les) : tabTest(les);
    var nav = '<div class="row between" style="margin-top:28px">' + (prev ? '<a class="btn" href="#/lesson/' + prev.id + '">' + icon("left", 18) + "Предыдущая тема</a>" : "<span></span>") +
      (next ? '<a class="btn" href="#/lesson/' + next.id + '">Следующая тема' + icon("right", 18) + "</a>" : "<span></span>") + "</div>";
    return head + '<div class="tabs">' + tabs + "</div>" + body + nav;
  }
  function tabSlides(les) {
    var lim = les.grade === 4 ? "до 15 минут за урок на интерактивной панели и до 30 на доске с проектором" : "до 10 минут за урок на интерактивной панели и до 20 на доске с проектором";
    var cur = THEMES.some(function (t) { return t[0] === S.theme; }) ? S.theme : "auto";
    var themes = '<div class="themes" role="group" aria-label="Оформление слайдов"><span class="muted small">Оформление:</span>' + THEMES.map(function (t) {
      return '<button class="th-btn th-' + t[0] + (cur === t[0] ? " on" : "") + '" data-act="theme" data-v="' + t[0] + '"' + (cur === t[0] ? ' aria-pressed="true"' : "") + "><i></i>" + t[1] + "</button>";
    }).join("") + "</div>";
    var norm = les.grade <= 4 ? "Норма экрана для " + les.grade + " класса: " + lim + " (СанПиН 1.2.3685-21). " : "";
    var modes = [["one", "1 на лист"], ["two", "2 на лист"], ["four", "4 на лист"]].map(function (m) { return '<button class="' + (U.print === m[0] ? "on" : "") + '" data-act="printMode" data-m="' + m[0] + '">' + m[1] + "</button>"; }).join("");
    return themes + boardBlock(true) + '<p class="muted small" style="margin-top:10px">' + norm + "Кнопка «Погасить экран» помогает делать паузы." + (les.audio ? " Аудио к уроку идёт " + mmss(les.audio.dur) + "." : "") + "</p>" +
      '<div class="card row between" style="margin-top:14px"><div class="stack tight"><h3>Распечатать слайды</h3><span class="muted small">Печать светлая, без заливки. Детям в руки: 1 или 2 слайда на лист. 4 на лист подойдёт как конспект учителя.</span></div>' +
      '<div class="row"><div class="seg">' + modes + "</div>" +
      '<button class="btn primary" data-act="printSlides">' + icon("print", 20) + "Печать</button></div></div>" +
      '<div class="card stack tight" style="margin-top:14px"><h3>Новые слова урока</h3><div class="row">' + les.words.map(function (w) { return '<span class="pill violet">' + esc(w) + "</span>"; }).join("") + "</div></div>";
  }
  function tabAudio(les) {
    if (!les.audio) return '<div class="card empty"><h3>Аудио к этому уроку готовится</h3><p class="muted">Пока можно открыть презентацию и прочитать текст диктора под слайдами.</p></div>';
    var cues = les.slides.map(function (sl, i) {
      return '<button class="cue' + (i === U.slide ? " on" : "") + '" data-act="seek" data-i="' + i + '"><span class="t num">' + mmss(les.audio.cues[i]) + "</span><span><b>" + esc(sl.h) + '</b><span class="muted small">' + esc(sl.say) + "</span></span></button>";
    }).join("");
    return '<div class="card lift stack"><div class="player"><button class="play-big" data-act="playToggle" id="a-play" aria-label="Слушать">' + icon(audio.paused ? "play" : "pause", 36) + "</button>" +
      '<div class="stack tight"><b>Аудио к уроку: ' + mmss(les.audio.dur) + '</b><input class="seek" id="a-seek" type="range" min="0" max="' + Math.ceil(les.audio.dur) + '" step="1" value="' + Math.floor(audio.currentTime || 0) + '" aria-label="Перемотка">' +
      '<div class="row between"><span class="muted num" id="a-time">' + mmss(audio.currentTime) + " из " + mmss(les.audio.dur) + '</span><div class="row"><span class="muted small">Скорость</span><div class="seg">' +
      [0.8, 1, 1.2].map(function (v) { return '<button class="' + ((U.rate || 1) === v ? "on" : "") + '" data-act="rate" data-v="' + v + '">' + (v === 1 ? "обычная" : v === 0.8 ? "медленнее" : "быстрее") + "</button>"; }).join("") + "</div></div></div></div></div>" +
      '<p class="muted small">Озвучка в пробной версии сделана синтезатором речи. Включите звук на доске, и слайды будут переключаться сами.</p></div>' +
      '<div style="margin-top:18px">' + boardBlock(false) + '</div><h3 style="margin:24px 0 12px">Текст по слайдам</h3><div class="cue-list">' + cues + "</div>";
  }

  /* ---------- тест ---------- */
  var LET = ["А", "Б", "В", "Г"];
  function buildVariants(les, quizSeed) {
    var T = U.test, out = [], count = quizSeed ? 1 : T.vars, seed = quizSeed ? 500000 + quizSeed : T.seed;
    for (var v = 0; v < count; v++) {
      var rand = rng(seed * 7919 + v * 104729 + les.n * 31 + les.grade);
      var qs = shuffled(les.bank, rand).slice(0, Math.min(T.per, les.bank.length)).map(function (q) {
        var order = shuffled([0, 1, 2, 3], rand);
        return { q: q.q, opts: order.map(function (o) { return q.opts[o]; }), right: order.indexOf(q.right) };
      });
      var open = T.open ? shuffled(les.open, rand).slice(0, 2) : [];
      out.push({ qs: qs, open: open });
    }
    return out;
  }
  function variantHtml(les, vr, i, cls, showKey) {
    var items = vr.qs.map(function (q) {
      var short = q.opts.every(function (o) { return String(o).length <= 11; });
      return "<li>" + esc(q.q) + '<div class="o' + (short ? " o4" : "") + '">' + q.opts.map(function (o, k) { return '<span class="' + (showKey && k === q.right ? "r" : "") + '">' + LET[k] + ") " + esc(o) + "</span>"; }).join("") + "</div></li>";
    }).join("") + vr.open.map(function (o) { return "<li>" + esc(o.q) + '<span class="write"></span>' + (showKey ? '<span class="muted small">Образец: ' + esc(o.a) + "</span>" : "") + "</li>"; }).join("");
    return '<div class="' + cls + '"><h4><span>' + esc(les.title) + " · вариант " + (i + 1) + "</span><span>Фамилия, имя ______________</span></h4><ol>" + items + "</ol></div>";
  }
  function tabTest(les) {
    if (U.quiz) return quizHtml(les);
    var T = U.test, vars = buildVariants(les);
    var seg = function (act, list, cur, fmt) { return '<div class="seg">' + list.map(function (v) { return '<button class="' + (cur === v ? "on" : "") + '" data-act="' + act + '" data-v="' + v + '">' + (fmt ? fmt(v) : v) + "</button>"; }).join("") + "</div>"; };
    var key = T.key ? '<div class="card keybox"><h3 style="margin-bottom:8px">Ключ для учителя</h3>' + vars.map(function (vr, i) {
      return "<div>Вариант " + (i + 1) + ": " + vr.qs.map(function (q, k) { return (k + 1) + LET[q.right]; }).join("  ") + "</div>";
    }).join("") + "</div>" : "";
    var g1 = les.grade === 1 ? '<div class="note" style="margin-bottom:16px"><b>1 класс:</b><span>в первом классе принято работать без отметок. Читайте вопросы вслух и используйте тест как устную проверку или игру на доске.</span></div>' : "";
    return g1 + '<div class="card stack"><div class="grid c3"><div class="field"><span>Сколько вариантов</span>' + seg("tVars", [1, 2, 4, 6, 8], T.vars) + '</div><div class="field"><span>Вопросов в варианте</span>' + seg("tPer", [5, 8, 10], T.per) +
      '</div><div class="field"><span>Задания без вариантов ответа</span>' + seg("tOpen", [1, 0], T.open ? 1 : 0, function (v) { return v ? "добавить 2" : "не нужно"; }) + "</div></div>" +
      '<div class="row between"><div class="row"><button class="btn" data-act="tShuffle">' + icon("shuffle", 20) + 'Собрать другие вопросы</button><button class="btn" data-act="tKey">' + (T.key ? "Скрыть ключ" : "Показать ключ") + "</button></div>" +
      '<div class="row"><button class="btn dark" data-act="quizStart">' + icon("board", 20) + 'Провести на доске</button><button class="btn primary" data-act="printTest">' + icon("print", 20) + "Печать</button></div></div>" +
      '<p class="muted small">Вопросы для каждого варианта сайт выбирает случайно из банка в ' + les.bank.length + " вопросов и перемешивает ответы. Ключ печатается отдельным листом.</p></div>" +
      '<div style="margin-top:16px">' + key + '</div><div class="stack" style="margin-top:16px">' + vars.map(function (vr, i) { return variantHtml(les, vr, i, "variant", T.key); }).join("") + "</div>";
  }
  function quizHtml(les) {
    var Q = U.quiz, total = Q.qs.length;
    if (Q.i >= total) {
      return '<div class="quiz"><span class="pill mint">Игра окончена</span><div class="qtext">Верных ответов: ' + Q.score + " из " + total + '</div><div class="row"><button class="btn mint" data-act="quizStart">Сыграть ещё раз</button><button class="btn" data-act="quizStop">Вернуться к тесту</button></div></div>';
    }
    var q = Q.qs[Q.i];
    return '<div class="quiz"><div class="row between"><span class="pill mint">Вопрос ' + (Q.i + 1) + " из " + total + '</span><button class="btn sm" data-act="quizStop">' + icon("x", 18) + 'Закрыть</button></div><div class="qtext">' + esc(q.q) + '</div><div class="opts">' +
      q.opts.map(function (o, k) {
        var cls = Q.pick == null ? "" : k === q.right ? "right" : k === Q.pick ? "wrong" : "";
        return '<button class="' + cls + '" data-act="quizPick" data-k="' + k + '"' + (Q.pick != null ? " disabled" : "") + ">" + LET[k] + ") " + esc(o) + "</button>";
      }).join("") + "</div>" + (Q.pick != null ? '<div><button class="btn mint big" data-act="quizNext">Дальше' + icon("right", 20) + "</button></div>" : '<span class="muted" style="color:#C3CCF0">Класс отвечает хором или по рядам. Нажмите на выбранный ответ.</span>') + "</div>";
  }

  /* ---------- мои уроки ---------- */
  function viewMy() {
    var form = '<form class="card stack" id="class-form"><h3>Добавить класс</h3><div class="grid c2"><div class="field"><label for="class-name">Название класса</label><input id="class-name" type="text" maxlength="12" placeholder="Например, 3 В" autocomplete="off" required></div>' +
      '<div class="field"><label for="class-grade">Параллель</label><select id="class-grade">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<option value="' + n + '"' + (n === 3 ? " selected" : "") + ">" + n + " класс</option>"; }).join("") + "</select></div></div>" +
      '<div class="row"><button class="btn primary" type="submit">' + icon("plus", 20) + 'Добавить класс</button><span class="muted small">Доступны 1–9 классы.</span></div></form>';
    if (!S.classes.length) {
      return '<div class="page-head"><div><h2>Мои уроки</h2><p>Здесь будут ваши классы и уроки, которые вы для них сохранили.</p></div></div>' +
        '<div class="card empty" style="margin-bottom:16px"><img src="logo-192.png" alt="" width="96" height="96"><h3>Пока нет ни одного класса</h3><p class="muted" style="max-width:32em">Добавьте класс, который вы ведёте, например 3 В. Потом в него можно складывать готовые уроки: презентацию, аудио и тест.</p></div>' + form;
    }
    var cards = S.classes.map(function (c) {
      var rows = c.lessons.map(function (l) {
        var m = lessonMeta(l.id); if (!m) return "";
        return '<div class="saved' + (l.done ? " done" : "") + '"><div class="stack tight">' + subjTag(m.subj, m.grade) + "<b>" + esc(m.title) + '</b></div><div class="row"><a class="btn sm primary" href="#/lesson/' + l.id + '">Открыть</a>' +
          '<button class="btn sm" data-act="lessonDone" data-c="' + c.id + '" data-id="' + l.id + '">' + (l.done ? icon("check", 18) + "Проведён" : "Отметить проведённым") + "</button>" +
          '<button class="btn sm" data-act="lessonDel" data-c="' + c.id + '" data-id="' + l.id + '" aria-label="Убрать урок из класса">' + icon("trash", 18) + "</button></div></div>";
      }).join("");
      var done = c.lessons.filter(function (l) { return l.done; }).length;
      return '<div class="class-card"><header><div class="row"><span class="class-badge">' + esc(c.name) + '</span><span class="muted">' + c.grade + " класс · " + c.lessons.length + " " + plural(c.lessons.length, "урок", "урока", "уроков") + (c.lessons.length ? ", проведено " + done : "") + "</span></div>" +
        '<div class="row"><button class="btn sm primary" data-act="addLesson" data-c="' + c.id + '">' + icon("plus", 18) + 'Добавить урок</button><button class="btn sm" data-act="classDel" data-c="' + c.id + '">' + (U.modal === "del-" + c.id ? "Точно удалить?" : "Удалить класс") + "</button></div></header>" +
        (rows || '<div class="saved"><span class="muted">В этом классе пока нет уроков. Нажмите «Добавить урок» и выберите тему.</span><span></span></div>') + "</div>";
    }).join("");
    return '<div class="page-head"><div><h2>Мои уроки</h2><p>Ваши классы и сохранённые уроки. Список хранится в этом браузере.</p></div></div><div class="stack">' + cards + form + "</div>";
  }
  function saveModal() {
    var id = route().arg, m = lessonMeta(id); if (!m) return "";
    var list = S.classes.filter(function (c) { return c.grade === m.grade; });
    var rows = list.map(function (c) {
      var has = c.lessons.some(function (l) { return l.id === id; });
      return '<button class="btn" data-act="saveTo" data-c="' + c.id + '"' + (has ? " disabled" : "") + ">" + esc(c.name) + (has ? " · уже сохранён" : "") + "</button>";
    }).join("");
    return '<div class="overlay" data-act="closeModal"><div class="modal" data-stop><div class="row between"><h3>Сохранить урок в класс</h3><button class="btn sm" data-act="closeModal" aria-label="Закрыть">' + icon("x", 18) + "</button></div>" +
      (rows ? '<div class="stack tight">' + rows + "</div>" : '<p class="muted">У вас пока нет ' + m.grade + "-го класса. Создайте его здесь:</p>") +
      '<form id="quick-class" class="row"><div class="field" style="flex:1"><label for="quick-name">Новый ' + m.grade + ' класс</label><input id="quick-name" type="text" maxlength="12" placeholder="Например, ' + m.grade + ' В" autocomplete="off" required></div><button class="btn primary" type="submit" style="align-self:flex-end">Создать и сохранить</button></form></div></div>';
  }

  /* ---------- как это работает ---------- */
  function viewHow() {
    var steps = [["Нажмите «Начать урок»", "Большая кнопка есть на главной странице и вверху каждого экрана."],
                 ["Выберите класс, предмет и тему", "Три вопроса на одном экране: классы с 1 по 9, все основные предметы. Под готовыми уроками можно раскрыть программу на весь год."],
                 ["Откройте презентацию", "В ряду «Оформление» выберите вид слайдов: от тетради в клетку до космоса. Кнопка «На весь экран» раскрывает слайды на доске. Листайте кнопками или стрелками на клавиатуре. Кнопка «С озвучкой» включает диктора, и слайды переключаются сами."],
                 ["Включите аудио", "На вкладке «Аудио» весь текст диктора по слайдам. Нажмите на любую строку, чтобы начать с этого места."],
                 ["Соберите тест", "На вкладке «Тест» выберите число вариантов и вопросов. Сайт сам подберёт вопросы из банка и перемешает ответы. Можно распечатать или провести на доске."],
                 ["Распечатайте", "У слайдов и у теста есть кнопка «Печать». Слайды печатаются по одному или по четыре на лист, ключ к тесту выходит отдельным листом."],
                 ["Сохраните урок в свой класс", "В разделе «Мои уроки» добавьте класс, например 3 В, и складывайте в него уроки. Проведённые можно отмечать."]];
    return '<div class="page-head"><div><h2>Как это работает</h2><p>Семь шагов. На первый урок уйдёт около пяти минут.</p></div><a class="btn primary" href="#/start">Начать урок</a></div>' +
      '<div class="card"><ol class="help-list">' + steps.map(function (s) { return '<li><div class="stack tight"><h3>' + s[0] + '</h3><p class="muted">' + s[1] + "</p></div></li>"; }).join("") + "</ol></div>" +
      '<div class="grid c2" style="margin-top:16px"><div class="card stack tight"><h3>Что есть в пробной версии</h3><ul class="checklist"><li>' + CAT.total + ' готовых уроков для 1–9 классов и список всех тем года по федеральной программе</li><li>К каждому уроку: презентация до 18 слайдов, аудио и банк из 18 вопросов</li><li>Семь оформлений слайдов на выбор</li><li>Печать слайдов и тестов, тест на доске</li><li>Свои классы и сохранённые уроки</li></ul></div>' +
      '<div class="card stack tight"><h3>Чего пока нет</h3><ul class="checklist"><li>Регистрации и оплаты: всё открыто и бесплатно</li><li>Проверки методистом: материалы подготовлены нейросетью, просмотрите их перед уроком</li><li>Живого диктора: озвучка сделана синтезатором</li><li>Уроков по всем темам года: они добавляются партиями</li><li>Проверки заданий по фото и видеоуроков</li></ul></div></div>' +
      '<div class="note" style="margin-top:16px"><b>Это проба.</b><span>Мы хотим понять, что удобно, а что мешает. Расскажите, что добавить и что убрать, тому, кто прислал вам эту ссылку.</span></div>';
  }

  /* ---------- аудио ---------- */
  function setAudio(les) {
    var src = les && les.audio ? les.audio.src : "";
    if (!src) { audio.removeAttribute("src"); audio.removeAttribute("data-id"); pendingSeek = null; return; }
    if (audio.getAttribute("data-id") !== les.id) { pendingSeek = null; audio.src = src; audio.setAttribute("data-id", les.id); }
    audio.defaultPlaybackRate = U.rate || 1; audio.playbackRate = U.rate || 1;
  }
  /* перемотка: если файл ещё не начал грузиться, ждём его описание и только потом ставим время */
  var pendingSeek = null, dragging = false;
  function seekTo(t) {
    if (audio.readyState >= 1) { pendingSeek = null; try { audio.currentTime = t; } catch (e) { /* ничего */ } return; }
    pendingSeek = t;
    /* если звук уже запущен, файл грузится сам: повторный load() оборвал бы воспроизведение */
    if (audio.paused && audio.networkState !== 2) { try { audio.load(); } catch (e) { /* ничего */ } }
  }
  audio.addEventListener("loadedmetadata", function () {
    if (pendingSeek == null) return;
    var t = pendingSeek; pendingSeek = null;
    try { audio.currentTime = t; } catch (e) { /* ничего */ }
  });
  function slideAt(les, t) {
    var cues = les.audio.cues, idx = 0;
    for (var i = 0; i < cues.length; i++) if (t + 0.05 >= cues[i]) idx = i;
    return idx;
  }
  function stopAudio() { try { audio.pause(); } catch (e) { /* ничего */ } U.follow = false; }
  function paintPlay() {
    var playing = !audio.paused;
    var a = document.getElementById("a-play"); if (a) a.innerHTML = icon(playing ? "pause" : "play", 36);
    var b = document.getElementById("b-play"); if (b) b.innerHTML = icon(playing ? "pause" : "play", 18) + "<span>" + (playing ? "Пауза" : "С озвучкой") + "</span>";
  }
  audio.addEventListener("play", paintPlay);
  audio.addEventListener("pause", paintPlay);
  audio.addEventListener("ended", function () { U.follow = false; paintPlay(); });
  audio.addEventListener("error", function () {
    if (!audio.getAttribute("src")) return;
    try { audio.pause(); } catch (e) { /* ничего */ }
    U.follow = false; pendingSeek = null; paintPlay();
    toast("Не получилось загрузить аудио. Проверьте интернет.");
  });
  audio.addEventListener("timeupdate", function () {
    var les = curLesson(); if (!les || !les.audio) return;
    var t = audio.currentTime, idx = slideAt(les, t);
    var seek = document.getElementById("a-seek"); if (seek && !dragging) seek.value = Math.floor(t);
    var tm = document.getElementById("a-time"); if (tm) tm.textContent = mmss(t) + " из " + mmss(les.audio.dur);
    if (U.follow && idx !== U.slide) { U.slide = idx; paintBoard(); }
  });

  /* ---------- печать ---------- */
  function doPrint(html, landscape) {
    printRoot.innerHTML = html;
    document.documentElement.classList.add("print-own");
    var st = document.getElementById("page-rule");
    if (!st) { st = document.createElement("style"); st.id = "page-rule"; document.head.appendChild(st); }
    st.textContent = "@page { size: A4 " + (landscape ? "landscape" : "portrait") + "; margin: 12mm; }";
    setTimeout(function () { try { window.print(); } catch (e) { toast("Печать недоступна в этом окне. Откройте сайт в обычном браузере."); } }, 80);
  }
  function printSlides(les) {
    var total = les.slides.length;
    var slides = les.slides.map(function (sl, i) { return '<div class="p-slide">' + slideInner(sl, true) + (sl.icon ? '<span class="p-ico" aria-hidden="true">' + esc(sl.icon) + "</span>" : "") + '<span class="pno">' + (i + 1) + " / " + total + " · Урокер</span></div>"; }).join("");
    var head = U.print !== "one" ? '<div class="p-head"><span>' + esc(les.title) + "</span><span>" + les.grade + " класс · " + esc(subjName(les.subject, les.grade)) + "</span></div>" : "";
    doPrint(head + '<div class="p-' + U.print + '">' + slides + "</div>", U.print !== "two");
  }
  function printTest(les) {
    var vars = buildVariants(les);
    var body = vars.map(function (vr, i) { return variantHtml(les, vr, i, "p-variant" + (vars.length > 1 && U.test.per >= 8 ? " page" : ""), false); }).join("");
    var key = '<div class="p-key"><h4>Ключ для учителя · ' + esc(les.title) + "</h4>" + vars.map(function (vr, i) {
      return "<p><b>Вариант " + (i + 1) + ":</b> " + vr.qs.map(function (q, k) { return (k + 1) + LET[q.right]; }).join("   ") + (vr.open.length ? "<br>" + vr.open.map(function (o, k) { return (vr.qs.length + k + 1) + ") " + esc(o.a); }).join(" · ") : "") + "</p>";
    }).join("") + "</div>";
    doPrint('<div class="p-test p-g' + les.grade + '">' + body + "</div>" + key, false);
  }
  window.addEventListener("afterprint", function () {
    printRoot.innerHTML = ""; document.documentElement.classList.remove("print-own");
    var st = document.getElementById("page-rule"); if (st) st.textContent = "";
  });

  /* ---------- сборка экрана ---------- */
  function render() {
    if (!CAT) return;
    var r = route(), html;
    var now = r.name === "lesson" ? LESSONS[r.arg] : null;
    if (now && U.shown !== now.id) { U.shown = now.id; U.rate = now.grade <= 2 ? 0.8 : 1; audio.playbackRate = U.rate; U.test.per = now.grade === 1 ? 5 : 8; U.test.seed = 1; U.test.key = false; }
    if (r.name === "home") html = shell("home", viewHome());
    else if (r.name === "start") html = shell("start", viewStart());
    else if (r.name === "my") html = shell("my", viewMy());
    else if (r.name === "how") html = shell("how", viewHow());
    else if (r.name === "lesson") html = shell("start", viewLesson(r.arg));
    else html = shell("home", viewHome());
    if (U.modal === "save") html += saveModal();
    app.innerHTML = html;
    if (r.name === "lesson") {
      var les = LESSONS[r.arg];
      if (les) { setAudio(les); paintBoard(); paintPlay(); if (S.last !== les.id) { S.last = les.id; save(); } }
      else if (lessonMeta(r.arg)) {
        loadLesson(r.arg).then(function (d) {
          if (route().arg !== d.id) return;
          render();
        }).catch(function () { var box = document.getElementById("loading"); if (box) box.querySelector("h3").textContent = "Не получилось открыть урок"; });
      }
    }
    document.title = r.name === "lesson" && lessonMeta(r.arg) ? lessonMeta(r.arg).title + " — Урокер" : "Урокер — готовые уроки для учителя";
  }
  function moveSlide(d) {
    var les = curLesson(); if (!les) return;
    var i = Math.max(0, Math.min(les.slides.length - 1, U.slide + d));
    if (i === U.slide) return;
    U.slide = i;
    if (!audio.paused && les.audio) seekTo(les.audio.cues[i]);
    paintBoard();
  }
  function saveLessonTo(cid, lid) {
    var c = S.classes.filter(function (x) { return x.id === cid; })[0]; if (!c) return false;
    if (c.lessons.some(function (l) { return l.id === lid; })) { toast("Этот урок уже есть в классе " + c.name); return false; }
    c.lessons.push({ id: lid, done: false }); save(); toast("Урок сохранён в класс " + c.name); return true;
  }

  function fullLabel(on) {
    var b = document.getElementById("b-full"); if (b) b.innerHTML = icon(on ? "x" : "full", 18) + "<span>" + (on ? "Закрыть" : "На весь экран") + "</span>";
  }
  /* для iPhone и встроенных браузеров, где настоящего полноэкранного режима нет */
  function fakeFull(on) {
    var w = document.getElementById("board-wrap"); if (!w) return;
    w.classList.toggle("fake-full", on); document.documentElement.classList.toggle("no-scroll", on);
    fullLabel(on); paintBoard();
  }
  var ACT = {
    grade: function (d) { U.grade = +d.g; U.showProg = false; render(); },
    homeGrade: function (d) { U.grade = +d.g; U.subj = null; U.showProg = false; go("start"); },
    prog: function () {
      U.showProg = !U.showProg; render();
      if (U.showProg && U.grade && !PROGRAM[U.grade]) {
        var g = U.grade;
        loadProgram(g).then(function () { if (route().name === "start" && U.grade === g) render(); }).catch(function () { U.showProg = false; render(); toast("Не получилось загрузить программу. Проверьте интернет."); });
      }
    },
    theme: function (d) { S.theme = d.v; save(); var top = window.scrollY; render(); window.scrollTo(0, top); },
    nameEdit: function () { U.nameEdit = true; render(); var i = document.getElementById("teacher-name"); if (i) i.focus(); },
    subj: function (d) { U.subj = d.s; render();
      if (U.showProg && U.grade && !PROGRAM[U.grade]) { var g2 = U.grade; loadProgram(g2).then(function () { if (route().name === "start" && U.grade === g2) render(); }).catch(function () { U.showProg = false; render(); }); } var el = document.getElementById("step-topics"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "nearest" }); },
    open: function (d) { U.tab = "slides"; go("lesson/" + d.id); },
    cancelAdd: function () { U.addFor = null; go("my"); },
    addToClass: function (d) { var cid = U.addFor; U.addFor = null; saveLessonTo(cid, d.id); go("my"); },
    reload: function () { render(); },
    tab: function (d) { U.tab = d.t; U.quiz = null; if (d.t === "test") stopAudio(); render(); },
    prev: function () { moveSlide(-1); },
    next: function () { moveSlide(1); },
    slide: function (d) { var les = curLesson(); U.slide = +d.i; if (les && les.audio && !audio.paused) seekTo(les.audio.cues[U.slide]); paintBoard(); },
    reveal: function () { U.reveal[U.slide] = true; paintBoard(); },
    blank: function () { U.blank = !U.blank; if (U.blank && !audio.paused) audio.pause(); paintBoard(); },
    full: function () {
      var w = document.getElementById("board-wrap"); if (!w) return;
      if (document.fullscreenElement) { document.exitFullscreen(); return; }
      if (w.classList.contains("fake-full")) { fakeFull(false); return; }
      if (w.requestFullscreen) { var p = w.requestFullscreen(); if (p && p.catch) p.catch(function () { fakeFull(true); }); } else fakeFull(true);
    },
    playToggle: function () {
      var les = curLesson(); if (!les) return;
      if (!les.audio) { toast("Аудио к этому уроку ещё готовится"); return; }
      if (audio.paused) {
        U.follow = true;
        if (audio.error) { try { audio.load(); } catch (e) { /* ничего */ } }
        var cues = les.audio.cues, from = cues[U.slide], to = U.slide + 1 < cues.length ? cues[U.slide + 1] : Infinity;
        var at = pendingSeek != null ? pendingSeek : audio.currentTime;
        if (audio.ended || at < from - 0.5 || at >= to) seekTo(from);
        var p = audio.play(); if (p && p.catch) p.catch(function () { toast("Браузер не дал включить звук. Нажмите ещё раз."); });
      } else audio.pause();
    },
    seek: function (d) { var les = curLesson(); if (!les || !les.audio) return; U.slide = +d.i; U.follow = true; seekTo(les.audio.cues[U.slide]); paintBoard(); var p = audio.play(); if (p && p.catch) p.catch(function () {}); },
    rate: function (d) { U.rate = +d.v; audio.playbackRate = U.rate; render(); },
    printMode: function (d) { U.print = d.m; render(); },
    printSlides: function () { var les = curLesson(); if (les) printSlides(les); },
    printTest: function () { var les = curLesson(); if (les) printTest(les); },
    tVars: function (d) { U.test.vars = +d.v; render(); },
    tPer: function (d) { U.test.per = +d.v; render(); },
    tOpen: function (d) { U.test.open = d.v === "1"; render(); },
    tShuffle: function () { U.test.seed++; render(); toast("Собраны другие вопросы"); },
    tKey: function () { U.test.key = !U.test.key; render(); },
    quizStart: function () { var les = curLesson(); if (!les) return; U.quizSeed = (U.quizSeed || 0) + 1; var v = buildVariants(les, U.quizSeed)[0]; U.quiz = { qs: v.qs, i: 0, score: 0, pick: null }; render(); },
    quizStop: function () { U.quiz = null; render(); },
    quizPick: function (d) { var Q = U.quiz; if (!Q || Q.pick != null) return; Q.pick = +d.k; if (Q.pick === Q.qs[Q.i].right) Q.score++; render(); },
    quizNext: function () { var Q = U.quiz; if (!Q) return; Q.i++; Q.pick = null; render(); },
    saveAsk: function () { U.modal = "save"; render(); var i = document.getElementById("quick-name"); if (i && !S.classes.length) i.focus(); },
    saveTo: function (d) { saveLessonTo(d.c, route().arg); U.modal = null; render(); },
    closeModal: function () { U.modal = null; render(); },
    addLesson: function (d) { U.addFor = d.c; U.subj = null; go("start"); },
    lessonDone: function (d) { var c = S.classes.filter(function (x) { return x.id === d.c; })[0]; if (!c) return; c.lessons.forEach(function (l) { if (l.id === d.id) l.done = !l.done; }); save(); render(); },
    lessonDel: function (d) { var c = S.classes.filter(function (x) { return x.id === d.c; })[0]; if (!c) return; c.lessons = c.lessons.filter(function (l) { return l.id !== d.id; }); save(); render(); toast("Урок убран из класса"); },
    classDel: function (d) {
      if (U.modal !== "del-" + d.c) { U.modal = "del-" + d.c; render(); return; }
      S.classes = S.classes.filter(function (x) { return x.id !== d.c; }); U.modal = null; save(); render(); toast("Класс удалён");
    }
  };

  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]"); if (!el) return;
    var stop = e.target.closest("[data-stop]");
    if (stop && el.contains(stop) && el !== stop) return;
    if (el.disabled) return;
    var fn = ACT[el.dataset.act]; if (fn) { e.preventDefault(); fn(el.dataset, el); }
  });
  document.addEventListener("submit", function (e) {
    e.preventDefault();
    if (e.target.id === "name-form") {
      var tn = document.getElementById("teacher-name").value.trim().slice(0, 40);
      S.teacher = tn; U.nameEdit = false; save(); render();
      toast(tn ? "Запомнил: " + tn : "Имя убрано");
    }
    if (e.target.id === "class-form") {
      var name = document.getElementById("class-name").value.trim(); var grade = +document.getElementById("class-grade").value;
      if (!name) return;
      S.classes.push({ id: uid(), name: name.slice(0, 12), grade: grade, lessons: [] }); save(); render(); toast("Класс " + name + " добавлен");
    }
    if (e.target.id === "quick-class") {
      var m = lessonMeta(route().arg); var nm = document.getElementById("quick-name").value.trim(); if (!m || !nm) return;
      var c = { id: uid(), name: nm.slice(0, 12), grade: m.grade, lessons: [] }; S.classes.push(c); save(); saveLessonTo(c.id, route().arg); U.modal = null; render();
    }
  });
  document.addEventListener("input", function (e) {
    if (e.target.id === "a-seek") {
      var les = curLesson(); if (!les || !les.audio) return;
      var t = +e.target.value; seekTo(t);
      var idx = slideAt(les, t); if (idx !== U.slide) { U.slide = idx; paintBoard(); }
      var tm = document.getElementById("a-time"); if (tm) tm.textContent = mmss(t) + " из " + mmss(les.audio.dur);
    }
    if (e.target.id === "class-name") {
      var m = e.target.value.match(/[1-9]/); var sel = document.getElementById("class-grade");
      if (m && sel) sel.value = m[0];
    }
  });
  document.addEventListener("pointerdown", function (e) { if (e.target.id === "a-seek") dragging = true; });
  ["pointerup", "pointercancel", "change"].forEach(function (ev) { document.addEventListener(ev, function () { dragging = false; }); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { var w = document.getElementById("board-wrap"); if (w && w.classList.contains("fake-full")) fakeFull(false); else if (U.modal) ACT.closeModal(); return; }
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (!curLesson() || U.tab === "test") return;
    if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); moveSlide(1); }
    if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); moveSlide(-1); }
    if (e.key === " " && document.fullscreenElement) { e.preventDefault(); moveSlide(1); }
  });
  document.addEventListener("fullscreenchange", function () {
    setTimeout(paintBoard, 60);
    fullLabel(!!document.fullscreenElement);
  });

  /* ---------- запуск ---------- */
  Promise.all([getJSON("catalog.json"), getJSON("config.json").catch(function () { return {}; })]).then(function (res) {
    CAT = res[0]; CFG = res[1] || {}; render();
  }).catch(function () {
    app.innerHTML = '<div class="wrap" style="padding:48px 16px"><div class="card empty"><h3>Не получилось загрузить список уроков</h3><p class="muted">Проверьте интернет и обновите страницу.</p><button class="btn primary" onclick="location.reload()">Обновить</button></div></div>';
  });
})();
