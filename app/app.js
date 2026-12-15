/* SymptomMatch UI. Vanilla JS, no build step, no network calls after load, no storage.
   All display text comes from i18n.js; model features stay keyed by symptom code. */
(function () {
  "use strict";
  const E = window.SymptomMatchEngine;
  const I = window.SymptomMatchI18N;
  const T = window.SymptomMatchText;
  const GROUP_ORDER = ["General", "Head and nerves", "Throat and mouth", "Nose and sinuses", "Eyes",
    "Chest and breathing", "Heart", "Stomach and gut", "Skin", "Muscles and joints", "Mood and sleep", "Other"];
  const COMMON = ["E_91", "E_201", "E_97", "E_181", "E_89", "E_148", "E_51", "E_220", "E_66", "E_82", "E_144", "E_53"];
  const EXAMPLES = {
    cold: ["E_91", "E_97", "E_201", "E_181", "E_9"],
    chest: ["E_201", "E_77", "E_220", "E_91", "E_64"],
    reflux: ["E_173", "E_215", "E_148", "E_53"]
  };

  const state = {
    model: null, lang: I.defaultLang, selected: new Set(), redFlags: new Set(),
    age: 30, sex: "F", view: "form", gate: false, lastResult: null
  };

  const $ = (sel) => document.querySelector(sel);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const t = (key, vars) => I.t(state.lang, key, vars);
  const AR_DIGITS = ["٠","١","٢","٣","٤","٥","٦","٧","٨","٩"];
  /* Numbers stay in Latin digits in both languages: in Arabic-Indic, 5 (٥) is easily
     misread as a zero, and the counts here matter too much for that ambiguity. */
  function num(v) {
    return String(v);
  }

  function labelOf(sym) {
    const dict = (I.LANGS[state.lang] || I.LANGS.en).symptoms;
    return (dict && dict[sym.code]) || sym.label;
  }
  function groupOf(name) {
    const dict = (I.LANGS[state.lang] || I.LANGS.en).groups;
    return (dict && dict[name]) || name;
  }
  function conditionText(cond) {
    const dict = (I.LANGS[state.lang] || I.LANGS.en).conditions;
    const hit = dict && dict[cond.key];
    return hit ? { name: hit[0], description: hit[1] } : { name: cond.name, description: cond.description };
  }

  /* ---------------- language ---------------- */
  function applyLanguage() {
    const lang = I.LANGS[state.lang] || I.LANGS.en;
    document.documentElement.lang = state.lang;
    document.documentElement.dir = lang.dir;
    $("#langBtn").textContent = lang.switchTo;
    $("#langBtn").setAttribute("aria-label", t("lang.aria"));
    document.querySelectorAll("[data-i18n]").forEach((node) => { node.textContent = t(node.dataset.i18n); });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => { node.placeholder = t(node.dataset.i18nPlaceholder); });
    renderSymptoms();
    renderRedFlags();
    updateCount();
    refreshText();
    if (state.view === "results" && state.lastResult) renderResults(state.lastResult);
    if (!$("#sheet").hidden) renderAbout();
  }

  function setLang(lang) {
    if (!I.LANGS[lang] || lang === state.lang) return;
    state.lang = lang;
    applyLanguage();
  }

  /* ---------------- model ---------------- */
  async function boot() {
    try {
      const res = await fetch("model.json", { cache: "no-cache" });
      state.model = await res.json();
    } catch (err) {
      $("#symptomGroups").appendChild(el("p", "empty", "Could not load the model file. Serve this folder over http (not file://)."));
      return;
    }
    applyLanguage();
    wireEvents();
    registerServiceWorker();
    window.__smReady = true;
  }

  /* ---------------- symptoms ---------------- */
  function chipFor(sym) {
    const b = el("button", "chip");
    b.type = "button";
    b.dataset.code = sym.code;
    b.dataset.label = (labelOf(sym) + " " + groupOf(sym.group) + " " + sym.label + " " + sym.group).toLowerCase();
    b.setAttribute("aria-pressed", state.selected.has(sym.code) ? "true" : "false");
    b.appendChild(el("span", "dot"));
    b.appendChild(el("span", null, labelOf(sym)));
    b.addEventListener("click", () => toggleSymptom(sym.code, b));
    return b;
  }

  function groupSection(title, symptoms, openByDefault) {
    const section = el("div", "group");
    const head = el("button", "group-head");
    head.type = "button";
    head.setAttribute("aria-expanded", openByDefault ? "true" : "false");
    head.appendChild(el("span", "group-title", title));
    const right = el("span", "group-right");
    right.appendChild(el("span", "group-count", String(symptoms.length)));
    right.appendChild(el("span", "chevron"));
    head.appendChild(right);
    const chips = el("div", "chips");
    symptoms.forEach((s) => chips.appendChild(chipFor(s)));
    section.appendChild(head);
    section.appendChild(chips);
    if (!openByDefault) section.classList.add("closed");
    head.addEventListener("click", () => {
      const closed = section.classList.toggle("closed");
      head.setAttribute("aria-expanded", String(!closed));
    });
    return section;
  }

  function renderSymptoms() {
    const wrap = $("#symptomGroups");
    if (!wrap || !state.model) return;
    wrap.innerHTML = "";
    const byGroup = new Map();
    state.model.symptoms.forEach((s) => {
      if (!byGroup.has(s.group)) byGroup.set(s.group, []);
      byGroup.get(s.group).push(s);
    });
    const byCode = new Map(state.model.symptoms.map((s) => [s.code, s]));
    wrap.appendChild(groupSection(t("step2.common"), COMMON.map((c) => byCode.get(c)).filter(Boolean), true));
    GROUP_ORDER.filter((g) => byGroup.has(g)).forEach((group) => {
      wrap.appendChild(groupSection(groupOf(group), byGroup.get(group), false));
    });
    refreshText();
  }

  function toggleSymptom(code, btn) {
    // the same symptom can appear in the "common" shortcut list and in its body-area group
    setSymptom(code, !state.selected.has(code));
  }

  function updateCount() {
    const n = state.selected.size;
    const flags = state.redFlags.size;
    $("#countBadge").textContent = t("step2.badge", { n: num(n) });
    const btn = $("#matchBtn");
    if (flags > 0) { btn.disabled = false; btn.textContent = t("cta.urgent"); return; }
    btn.textContent = n === 0 ? t("cta.pick") : t("cta.score");
    btn.disabled = n === 0 || !state.gate;
  }

  function filterSymptoms(q, codes) {
    const needle = (q || "").trim().toLowerCase();
    const only = codes && codes.length ? new Set(codes) : null;
    let anyVisible = false;
    if (needle) {
      document.querySelectorAll("#symptomGroups .group").forEach((g) => {
        g.classList.remove("closed");
        const h = g.querySelector(".group-head");
        if (h) h.setAttribute("aria-expanded", "true");
      });
    }
    document.querySelectorAll("#symptomGroups .group").forEach((group) => {
      let visible = 0;
      group.querySelectorAll(".chip").forEach((chip) => {
        const hit = only ? only.has(chip.dataset.code) : (!needle || chip.dataset.label.indexOf(needle) >= 0);
        chip.style.display = hit ? "" : "none";
        if (hit) visible++;
      });
      group.style.display = visible ? "" : "none";
      if (visible) anyVisible = true;
    });
    $("#noResults").hidden = anyVisible;
  }

  /* ---------------- free text ----------------
     The lexicon only ever suggests. A suggestion becomes a selected symptom when
     the person taps it, through the same path as a chip; scoring, the warning
     gate and the abstain rules never see the typed text. */
  function setSymptom(code, on) {
    if (on) state.selected.add(code); else state.selected.delete(code);
    document.querySelectorAll('#symptomGroups .chip[data-code="' + code + '"]')
      .forEach((c) => c.setAttribute("aria-pressed", String(on)));
    updateCount();
  }

  function suggestionRow(sug) {
    const sym = state.model.symptoms.find((s) => s.code === sug.code);
    const name = sym ? labelOf(sym) : sug.code;
    const on = state.selected.has(sug.code);
    const btn = el("button", "sug");
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(on));
    const main = el("span", "sug-main");
    main.appendChild(el("span", "sug-label", name));
    if (sug.terms && sug.terms.length) {
      main.appendChild(el("span", "sug-terms", t("freetext.terms", { terms: sug.terms.join(" · ") })));
    }
    btn.appendChild(main);
    btn.appendChild(el("span", "sug-mark", on ? "✓" : "+"));
    btn.setAttribute("aria-label", name + " — " + t(on ? "freetext.added" : "freetext.add"));
    btn.addEventListener("click", () => {
      setSymptom(sug.code, !state.selected.has(sug.code));
      refreshText();
    });
    return btn;
  }

  /* Reads the search box, fills the suggestion panel and narrows the chip list.
     Returns the codes the text pointed at, or null. */
  function refreshText() {
    const input = $("#searchInput");
    const panel = $("#textPanel");
    if (!input || !panel || !T) return null;
    const raw = input.value.trim();
    panel.innerHTML = "";
    if (!raw) {
      panel.hidden = true;
      filterSymptoms("");
      return null;
    }
    const res = T.suggest(raw);
    const codes = res.suggestions.map((s) => s.code);
    if (res.suggestions.length) {
      panel.appendChild(el("p", "text-panel-head", t(res.kind === "match" ? "freetext.head" : "freetext.nearTitle")));
      res.suggestions.forEach((sug) => panel.appendChild(suggestionRow(sug)));
      if (res.kind === "match") {
        const missing = res.suggestions.filter((sug) => !state.selected.has(sug.code));
        if (missing.length > 1) {
          const all = el("button", "sug-all", t("freetext.addAll", { n: num(missing.length) }));
          all.type = "button";
          all.addEventListener("click", () => {
            missing.forEach((sug) => setSymptom(sug.code, true));
            refreshText();
          });
          panel.appendChild(all);
        }
      }
      if (T.mentionsWarning(raw)) panel.appendChild(el("p", "text-panel-warn", t("freetext.safety")));
      panel.appendChild(el("p", "text-panel-note", t("freetext.note")));
      panel.hidden = false;
      filterSymptoms("", codes);
      return codes;
    }
    // Nothing recognised: say so and leave the full list in view instead of a dead end.
    panel.appendChild(el("p", "text-panel-head", t("freetext.noneTitle")));
    panel.hidden = false;
    filterSymptoms("");
    return null;
  }

  /* ---------------- red flags + gate ---------------- */
  function renderRedFlags() {
    const list = $("#redFlagList");
    if (!list) return;
    list.innerHTML = "";
    const dict = (I.LANGS[state.lang] || I.LANGS.en).redFlags;
    E.RED_FLAGS.forEach((flag) => {
      const btn = el("button", "redflag");
      btn.type = "button";
      btn.dataset.flag = flag.id;
      btn.setAttribute("role", "checkbox");
      btn.setAttribute("aria-checked", state.redFlags.has(flag.id) ? "true" : "false");
      btn.appendChild(el("span", "box"));
      btn.appendChild(el("span", null, (dict && dict[flag.id]) || flag.label));
      btn.addEventListener("click", () => {
        const on = btn.getAttribute("aria-checked") !== "true";
        btn.setAttribute("aria-checked", String(on));
        if (on) state.redFlags.add(flag.id); else state.redFlags.delete(flag.id);
        updateCount();
      });
      list.appendChild(btn);
    });
  }

  /* ---------------- views ---------------- */
  function show(view) {
    state.view = view;
    document.querySelectorAll("[data-view]").forEach((s) => { s.hidden = s.dataset.view !== view; });
    window.scrollTo(0, 0);
  }

  function runMatch() {
    const result = E.evaluate(state.model, {
      selected: Array.from(state.selected),
      redFlags: Array.from(state.redFlags),
      age: Number($("#ageInput").value),
      sex: state.sex
    });
    state.lastResult = result;
    if (result.status === "emergency") { show("emergency"); return; }
    if (result.status === "abstain") {
      $("#abstainReason").textContent = result.reason === "insufficient"
        ? t(result.count === 1 ? "abstain.insufficient" : "abstain.insufficient_plural", { n: num(result.count), min: num(result.min) })
        : t("abstain.uncertain", { top: num(Math.round(result.top * 100)), second: num(Math.round(result.second * 100)) });
      show("abstain");
      return;
    }
    renderResults(result);
    show("results");
  }

  function scoreText(score) {
    const raw = score * 100;
    return raw < 1 ? "<" + num(1) : num(Math.round(raw));
  }

  function whyBlock(codes) {
    const wrap = el("div", "why");
    wrap.appendChild(el("span", "why-label", t("results.matchedOn")));
    codes.forEach((code) => {
      const sym = state.model.symptoms.find((s) => s.code === code);
      wrap.appendChild(el("span", "why-chip", sym ? labelOf(sym) : code));
    });
    return wrap;
  }

  /* The best match leads the screen on its own: name, score, plain note.
     The rest are listed under "other possibilities", then the explanation. */
  function renderResults(result) {
    const first = result.results[0];
    const topText = conditionText(first);
    $("#topKicker").textContent = t("results.topKicker", { n: num(state.selected.size) });
    $("#topName").textContent = topText.name;
    $("#topScore").textContent = scoreText(first.score);
    $("#topDesc").textContent = topText.description;
    const topWhy = $("#topWhy");
    topWhy.innerHTML = "";
    if (first.why.length) topWhy.appendChild(whyBlock(first.why));
    const topFill = $("#topBarFill");
    requestAnimationFrame(() => { topFill.style.width = Math.max(2, Math.round(first.score * 100)) + "%"; });

    const rest = result.results.slice(1);
    const list = $("#resultsList");
    list.innerHTML = "";
    $("#otherTitle").hidden = rest.length === 0;
    rest.forEach((r, i) => {
      const text = conditionText(r);
      const li = el("li", "result");
      const head = el("div", "result-head");
      const nameWrap = el("span", "result-name");
      nameWrap.appendChild(el("span", "rank", num(i + 2)));
      nameWrap.appendChild(el("span", "result-label", text.name));
      head.appendChild(nameWrap);
      const scoreWrap = el("span", "result-score");
      scoreWrap.appendChild(el("b", null, scoreText(r.score)));
      scoreWrap.appendChild(el("i", "unit", "/" + num(100)));
      head.appendChild(scoreWrap);
      li.appendChild(head);
      li.appendChild(el("p", "result-desc", text.description));
      const bar = el("div", "bar");
      const fill = document.createElement("i");
      bar.appendChild(fill);
      li.appendChild(bar);
      if (r.why.length) li.appendChild(whyBlock(r.why));
      list.appendChild(li);
      requestAnimationFrame(() => { fill.style.width = Math.max(2, Math.round(r.score * 100)) + "%"; });
    });

    const m = state.model.metrics;
    $("#resultsExplain").textContent = t("results.explain", {
      top1: num(Math.round(m.top1_accuracy * 1000) / 10),
      top3: num(Math.round(m.top3_accuracy * 1000) / 10),
      abstain: num(Math.round(m.abstain_rate * 1000) / 10)
    });
  }

  /* ---------------- about sheet ---------------- */
  function renderAbout() {
    const m = state.model.metrics;
    const meta = state.model.meta;
    const pct = (v) => num(Math.round(v * 1000) / 10) + "%";
    const body = $("#sheetBody");
    body.innerHTML = "";
    const add = (html) => { const d = document.createElement("div"); d.innerHTML = html; body.appendChild(d); };

    add("<h3>" + t("about.whatTitle") + "</h3><p>" + t("about.what", { conditions: num(meta.conditions) }) + "</p>");
    add("<h3>" + t("about.dataTitle") + "</h3><p>" + t("about.data", { dataset: meta.dataset, doi: meta.dataset_doi, symptoms: num(meta.symptoms) }) + "</p>");
    add("<h3>" + t("about.howTitle") + "</h3><p>" + t("about.how", { rows: num(meta.training_rows.toLocaleString("en-US")) }) + "</p>");
    add("<h3>" + t("about.numbersTitle", { rows: num(m.test_rows.toLocaleString("en-US")) }) + "</h3>" +
      '<div class="metric-grid">' +
      '<div class="metric"><b>' + pct(m.top1_accuracy) + "</b><span>" + t("about.top1") + "</span></div>" +
      '<div class="metric"><b>' + pct(m.top3_accuracy) + "</b><span>" + t("about.top3") + "</span></div>" +
      '<div class="metric"><b>' + pct(m.coverage) + "</b><span>" + t("about.coverage") + "</span></div>" +
      '<div class="metric"><b>' + pct(m.accuracy_on_covered) + "</b><span>" + t("about.accCovered") + "</span></div>" +
      "</div><p>" + t("about.abstainNote", {
        abstain: num(Math.round(m.abstain_rate * 1000) / 10), gap: num(Math.round(E.GAP_MIN * 100)), top: num(Math.round(E.TOP_MIN * 100))
      }) + "</p>");
    add("<h3>" + t("about.cannotTitle") + "</h3><ul><li>" + t("about.c1") + "</li><li>" + t("about.c2") +
      "</li><li>" + t("about.c3") + "</li><li>" + t("about.c4") + "</li></ul>");
    add("<h3>" + t("about.langTitle") + "</h3><p>" + t("about.lang") + "</p><p><em>" + t("about.langNote") + "</em></p>");
    add("<h3>" + t("about.privacyTitle") + "</h3><p>" + t("about.privacy") + "</p>");
    add("<h3>" + t("about.licenceTitle") + "</h3><p>" + t("about.licence") + "</p>");
  }

  function openSheet() { $("#sheet").hidden = false; }
  function closeSheet() { $("#sheet").hidden = true; }

  /* ---------------- install ---------------- */
  let deferredPrompt = null;
  const installBtn = $("#installBtn");

  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.dataset.ready = "1";
  });
  window.addEventListener("appinstalled", () => {
    installBtn.textContent = t("install.installed");
    installBtn.disabled = true;
  });

  async function onInstallClick() {
    if (isStandalone()) return;
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      deferredPrompt = null;
      installBtn.dataset.ready = "";
      if (choice.outcome === "accepted") { installBtn.textContent = t("install.installed"); installBtn.disabled = true; }
      return;
    }
    showInstallHelp();
  }

  function showInstallHelp() {
    const ua = navigator.userAgent;
    const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/.test(ua);
    let html;
    if (isIOS) {
      html = "<p>" + t("install.ios") + "</p><ol><li>" + t("install.ios1") + "</li><li>" + t("install.ios2") +
        "</li><li>" + t("install.ios3") + "</li></ol><p>" + t("install.ios4") + "</p>";
    } else if (isAndroid) {
      html = "<p>" + t("install.android") + "</p><ol><li>" + t("install.android1") + "</li><li>" + t("install.android2") +
        "</li><li>" + t("install.android3") + "</li></ol><p>" + t("install.android4") + "</p>";
    } else {
      html = "<p>" + t("install.desktop") + "</p><ol><li>" + t("install.desktop1") + "</li><li>" +
        t("install.desktop2") + "</li></ol><p>" + t("install.desktop3") + "</p>";
    }
    $("#sheetTitle").textContent = t("install.title");
    $("#sheetBody").innerHTML = html + "<h3>" + t("install.whatTitle") + "</h3><p>" + t("install.what") + "</p>";
    openSheet();
  }

  /* ---------------- service worker ---------------- */
  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    if (location.protocol === "file:") return;
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }

  /* ---------------- events ---------------- */
  function wireEvents() {
    $("#searchInput").addEventListener("input", () => refreshText());
    $("#ageInput").addEventListener("input", (e) => { state.age = Number(e.target.value); });
    document.querySelectorAll(".segmented button").forEach((b) => {
      b.addEventListener("click", () => {
        state.sex = b.dataset.sex;
        document.querySelectorAll(".segmented button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      });
    });
    document.querySelectorAll(".example-btn").forEach((b) => b.addEventListener("click", () => applyExample(b.dataset.example)));
    $("#matchBtn").addEventListener("click", runMatch);
    document.querySelectorAll("[data-back]").forEach((b) => b.addEventListener("click", () => show("form")));
    $("#aboutBtn").addEventListener("click", () => { $("#sheetTitle").textContent = t("about.button"); renderAbout(); openSheet(); });
    $("#sheetClose").addEventListener("click", closeSheet);
    $("#sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") closeSheet(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });
    $("#gateBtn").addEventListener("click", () => {
      state.gate = !state.gate;
      $("#gateBtn").setAttribute("aria-checked", String(state.gate));
      updateCount();
    });
    $("#langBtn").addEventListener("click", () => setLang(state.lang === "en" ? "ar" : "en"));
    installBtn.addEventListener("click", onInstallClick);
    if (isStandalone()) { installBtn.textContent = t("install.installed"); installBtn.disabled = true; }
  }

  function applyExample(key) {
    state.selected.clear();
    document.querySelectorAll("#symptomGroups .chip").forEach((c) => c.setAttribute("aria-pressed", "false"));
    (EXAMPLES[key] || []).forEach((code) => {
      state.selected.add(code);
      document.querySelectorAll('#symptomGroups .chip[data-code="' + code + '"]')
        .forEach((c) => c.setAttribute("aria-pressed", "true"));
    });
    document.querySelectorAll("#symptomGroups .group").forEach((g) => {
      if (g.querySelector('.chip[aria-pressed="true"]')) {
        g.classList.remove("closed");
        const h = g.querySelector(".group-head");
        if (h) h.setAttribute("aria-expanded", "true");
      }
    });
    updateCount();
    document.getElementById("searchInput").value = "";
    refreshText();
  }

  boot();
})();
