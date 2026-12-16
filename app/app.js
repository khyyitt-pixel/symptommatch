/* SymptomMatch UI. Vanilla JS, no build step, no network calls after load, no storage.
   Display text comes from i18n.js and data/labels.ar.json; the model stays keyed by
   SNOMED codes and symptom indices. */
(function () {
  "use strict";
  const E = window.SymptomMatchEngine;
  const I = window.SymptomMatchI18N;
  const T = window.SymptomMatchText;
  const VB = window.SymptomMatchVocab;

  const EXAMPLES = {
    cold: ["Fever", "Cough", "Throat pain", "Catarrhal nasal discharge"],
    chest: ["Cough", "Breathlessness", "Fever", "Wheezing"],
    reflux: ["Heartburn", "Regurgitation", "Nausea"]
  };

  const state = {
    data: null, labels: null, metrics: null, prep: null,
    lang: I.defaultLang, selected: new Set(), redFlags: new Set(),
    age: 30, sex: "F", view: "form", gate: false, lastResult: null,
    unmapped: new Map(), vocabMeta: null
  };

  const $ = (sel) => document.querySelector(sel);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const t = (key, vars) => I.t(state.lang, key, vars);
  const num = (v) => String(v);
  const listSep = () => (state.lang === "ar" ? "، " : ", ");

  function symptomName(si) {
    const sym = state.data.symptoms[si];
    if (!sym) return "";
    if (state.lang === "ar" && state.labels && state.labels.symptoms[sym.c]) return state.labels.symptoms[sym.c];
    return sym.n;
  }
  function conditionName(ci) {
    const cond = state.data.conditions[ci];
    if (state.lang === "ar" && state.labels && state.labels.conditions[cond.c]) return state.labels.conditions[cond.c];
    return cond.n;
  }
  function specialityName(name) {
    if (!name) return "";
    if (state.lang === "ar" && state.labels && state.labels.specialities[name]) return state.labels.specialities[name];
    return name;
  }
  function triageLabel(level) { return t("triage." + (level || "opd_managed")); }
  function groupName(key) {
    const dict = (I.LANGS[state.lang] || I.LANGS.ar).groups;
    return (dict && dict[key]) || key;
  }

  /* ---------------- language ---------------- */
  function applyLanguage() {
    const lang = I.LANGS[state.lang] || I.LANGS.ar;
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
    renderUnmapped();
    if (state.view === "results" && state.lastResult) renderResults(state.lastResult);
    if (state.view === "abstain" && state.lastResult) renderAbstain(state.lastResult);
    if (state.view === "emergency" && state.lastResult) renderEmergency(state.lastResult);
    if (!$("#sheet").hidden) renderAbout();
  }

  function setLang(lang) {
    if (!I.LANGS[lang] || lang === state.lang) return;
    state.lang = lang;
    applyLanguage();
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    try {
      const [data, labels, lex, metrics, vocabMeta] = await Promise.all([
        fetch("data/bodhi.json", { cache: "no-cache" }).then((r) => r.json()),
        fetch("data/labels.ar.json", { cache: "no-cache" }).then((r) => r.json()),
        fetch("data/lexicon.json", { cache: "no-cache" }).then((r) => r.json()),
        fetch("data/metrics.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => null),
        fetch("data/vocab-meta.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => null)
      ]);
      state.data = data;
      state.labels = labels;
      state.metrics = metrics;
      state.vocabMeta = vocabMeta;
      state.prep = E.prepare(data);
      T.build(data, labels, lex);
      state.byName = {};
      data.symptoms.forEach((s, i) => { state.byName[s.n] = i; });
    } catch (err) {
      $("#symptomGroups").appendChild(el("p", "empty", "Could not load the data files. Serve this folder over http (not file://)."));
      return;
    }
    applyLanguage();
    wireEvents();
    registerServiceWorker();
    creditVocabulary();
    window.__smReady = true;
  }

  /* The vocabulary's credit and release version belong on screen even before the big
     file is loaded: the HPO licence asks for the release date wherever it is shown. */
  function creditVocabulary() {
    const node = $("#hpoCredit");
    const meta = state.vocabMeta;
    if (!node || !meta || !meta.hpo_version) return;
    node.textContent = "Human Phenotype Ontology " + meta.hpo_version;
  }

  /* ---------------- symptoms ---------------- */
  function chipFor(si) {
    const b = el("button", "chip");
    b.type = "button";
    b.dataset.si = String(si);
    b.setAttribute("aria-pressed", state.selected.has(si) ? "true" : "false");
    b.appendChild(el("span", "dot"));
    b.appendChild(el("span", null, symptomName(si)));
    b.addEventListener("click", () => toggleSymptom(si));
    return b;
  }

  function groupSection(title, indices, openByDefault) {
    const section = el("div", "group");
    const head = el("button", "group-head");
    head.type = "button";
    head.setAttribute("aria-expanded", openByDefault ? "true" : "false");
    head.appendChild(el("span", "group-title", title));
    const right = el("span", "group-right");
    right.appendChild(el("span", "group-count", String(indices.length)));
    right.appendChild(el("span", "chevron"));
    head.appendChild(right);
    const chips = el("div", "chips");
    indices.forEach((si) => chips.appendChild(chipFor(si)));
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
    if (!wrap || !state.data) return;
    wrap.innerHTML = "";
    const groups = {};
    state.data.symptoms.forEach((s, si) => {
      (groups[s.g] = groups[s.g] || []).push(si);
    });
    const common = (state.data.meta.common || []).map((code) => state.data.symptoms.findIndex((s) => s.c === code)).filter((i) => i >= 0);
    wrap.appendChild(groupSection(t("step2.common"), common, true));
    (state.data.meta.groups || []).forEach((key) => {
      if (!groups[key] || !groups[key].length) return;
      wrap.appendChild(groupSection(groupName(key), groups[key], false));
    });
    refreshText();
  }

  function setSymptom(si, on) {
    if (on) state.selected.add(si); else state.selected.delete(si);
    document.querySelectorAll('#symptomGroups .chip[data-si="' + si + '"]')
      .forEach((c) => c.setAttribute("aria-pressed", String(on)));
    updateCount();
  }

  function toggleSymptom(si) { setSymptom(si, !state.selected.has(si)); }

  function urgentSelected() {
    return Array.from(state.selected).filter((si) => state.data.symptoms[si].t === "emergency");
  }

  function updateCount() {
    const n = state.selected.size;
    const flags = state.redFlags.size;
    $("#countBadge").textContent = t("step2.badge", { n: num(n) });
    const btn = $("#matchBtn");
    const urgent = urgentSelected();
    const note = $("#triageNote");
    if (urgent.length) {
      note.hidden = false;
      note.textContent = t("step3.triage", { list: urgent.map(symptomName).join("، ") });
    } else {
      note.hidden = true;
    }
    if (flags > 0) { btn.disabled = false; btn.textContent = t("cta.urgent"); return; }
    btn.textContent = n === 0 ? t("cta.pick") : t("cta.score");
    btn.disabled = n === 0 || !state.gate;
  }

  function filterSymptoms(q, indices) {
    const needle = T.normalize(q || "");
    const only = indices && indices.length ? new Set(indices) : null;
    let anyVisible = false;
    if (needle || only) {
      document.querySelectorAll("#symptomGroups .group").forEach((g) => {
        g.classList.remove("closed");
        const h = g.querySelector(".group-head");
        if (h) h.setAttribute("aria-expanded", "true");
      });
    }
    document.querySelectorAll("#symptomGroups .group").forEach((group) => {
      let visible = 0;
      group.querySelectorAll(".chip").forEach((chip) => {
        const si = Number(chip.dataset.si);
        let hit;
        if (only) hit = only.has(si);
        else if (!needle) hit = true;
        else {
          const sym = state.data.symptoms[si];
          const hay = T.normalize(sym.n + " " + (state.labels.symptoms[sym.c] || ""));
          hit = hay.indexOf(needle) >= 0;
        }
        chip.style.display = hit ? "" : "none";
        if (hit) visible++;
      });
      group.style.display = visible ? "" : "none";
      if (visible) anyVisible = true;
    });
    $("#noResults").hidden = anyVisible;
  }

  /* ---------------- free text ----------------
     The matcher only ever suggests. A suggestion becomes a selected symptom when the
     person taps it; scoring, the warning step and the abstain rules never see the text. */
  function suggestionRow(sug) {
    const on = state.selected.has(sug.si);
    const btn = el("button", "sug");
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(on));
    const main = el("span", "sug-main");
    main.appendChild(el("span", "sug-label", symptomName(sug.si)));
    btn.appendChild(main);
    btn.appendChild(el("span", "sug-mark", on ? "✓" : "+"));
    btn.setAttribute("aria-label", symptomName(sug.si) + " — " + t(on ? "freetext.added" : "freetext.add"));
    btn.addEventListener("click", () => {
      setSymptom(sug.si, !state.selected.has(sug.si));
      refreshText();
    });
    return btn;
  }

  function refreshText() {
    const input = $("#searchInput");
    const panel = $("#textPanel");
    if (!input || !panel || !T) return null;
    const raw = input.value.trim();
    panel.innerHTML = "";
    if (!raw) {
      panel.hidden = true;
      filterSymptoms("");
      renderUnmapped();
      return null;
    }
    const res = T.suggest(raw);
    const indices = res.suggestions.map((s) => s.si);
    if (res.suggestions.length) {
      panel.appendChild(el("p", "text-panel-head", t(res.kind === "match" ? "freetext.head" : "freetext.nearTitle")));
      res.suggestions.forEach((sug) => panel.appendChild(suggestionRow(sug)));
      if (res.kind === "match") {
        const missing = res.suggestions.filter((sug) => !state.selected.has(sug.si));
        if (missing.length > 1) {
          const all = el("button", "sug-all", t("freetext.addAll", { n: num(missing.length) }));
          all.type = "button";
          all.addEventListener("click", () => {
            missing.forEach((sug) => setSymptom(sug.si, true));
            refreshText();
          });
          panel.appendChild(all);
        }
      }
      if (T.mentionsWarning(raw)) panel.appendChild(el("p", "text-panel-warn", t("freetext.safety")));
    }

    /* The large vocabulary answers a second question: is this a symptom at all, and can
       the model use it? A term the model cannot use is shown, marked, and never scored. */
    const terms = vocabMatches(raw, indices);
    if (terms.length) {
      panel.appendChild(el("p", "text-panel-head", t("vocab.head")));
      terms.forEach((term) => panel.appendChild(vocabRow(term)));
      const meta = VB.meta();
      panel.appendChild(el("p", "text-panel-note", t("vocab.note", {
        version: meta.hpo_version || "", n: num(meta.model_terms || state.data.symptoms.length)
      })));
    } else if (!VB.loaded()) {
      ensureVocab();
      panel.appendChild(el("p", "text-panel-note", t("vocab.loading")));
    }

    if (!res.suggestions.length && !terms.length) {
      panel.appendChild(el("p", "text-panel-head", t("freetext.noneTitle")));
    }
    panel.appendChild(el("p", "text-panel-note", t("freetext.note")));
    panel.hidden = false;
    filterSymptoms("", indices);
    renderUnmapped();
    return indices;
  }

  /* ---------------- the large vocabulary ---------------- */
  let vocabPromise = null;

  function ensureVocab() {
    if (!VB || vocabPromise || VB.loaded()) return vocabPromise;
    vocabPromise = fetch("data/vocab.json", { cache: "no-cache" })
      .then((r) => r.json())
      .then((data) => {
        VB.buildFromData(data);
        if (state.view === "form") refreshText();
        if (!$("#sheet").hidden) renderAbout();
      })
      .catch(() => { vocabPromise = null; });
    return vocabPromise;
  }

  function vocabMatches(raw, exclude) {
    if (!VB || !VB.loaded()) return [];
    const skip = new Set(exclude || []);
    return VB.search(raw, 6, state.lang).filter((term) => !(term.si >= 0 && skip.has(term.si)));
  }

  function vocabRow(term) {
    const lbl = VB.label(term, state.lang);
    const mapped = term.si >= 0;
    const on = mapped ? state.selected.has(term.si) : state.unmapped.has(term.i);
    const btn = el("button", "sug");
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(on));
    const main = el("span", "sug-main");
    main.appendChild(el("span", "sug-label", lbl.text));
    if (mapped) main.appendChild(el("span", "sug-terms", t("vocab.mapsTo", { name: symptomName(term.si) })));
    else main.appendChild(el("span", "sug-tag", t("vocab.unscoredTag")));
    if (lbl.englishOnly) main.appendChild(el("span", "sug-terms", t("vocab.englishOnly")));
    btn.appendChild(main);
    btn.appendChild(el("span", "sug-mark", on ? "✓" : "+"));
    btn.addEventListener("click", () => {
      if (mapped) setSymptom(term.si, !state.selected.has(term.si));
      else toggleUnmapped(term);
      refreshText();
      updateCount();
    });
    return btn;
  }

  function toggleUnmapped(term) {
    if (state.unmapped.has(term.i)) state.unmapped.delete(term.i);
    else state.unmapped.set(term.i, term);
    renderUnmapped();
  }

  /* Symptoms the person picked that the model has no scored symptom for. They are kept
     apart from the scored list on purpose: they must never look like they counted. */
  function renderUnmapped() {
    const box = $("#unmappedBox");
    if (!box) return;
    box.innerHTML = "";
    if (!state.unmapped.size) { box.hidden = true; return; }
    box.appendChild(el("p", "unmapped-title", t("unmapped.title", { n: num(state.unmapped.size) })));
    box.appendChild(el("p", "unmapped-body", t("unmapped.body")));
    const chips = el("div", "unmapped-chips");
    state.unmapped.forEach((term) => {
      const lbl = VB.label(term, state.lang);
      const chip = el("button", "chip chip-off");
      chip.type = "button";
      chip.appendChild(el("span", null, lbl.text));
      chip.appendChild(el("span", "chip-x", "×"));
      chip.setAttribute("aria-label", t("unmapped.remove", { name: lbl.text }));
      chip.addEventListener("click", () => {
        state.unmapped.delete(term.i);
        renderUnmapped();
        refreshText();
        updateCount();
      });
      chips.appendChild(chip);
    });
    box.appendChild(chips);
    box.hidden = false;
  }

  function unmappedLine(target) {
    const node = $(target);
    if (!node) return;
    if (!state.unmapped.size) { node.hidden = true; node.textContent = ""; return; }
    const names = Array.from(state.unmapped.values()).map((term) => VB.label(term, state.lang).text);
    node.textContent = t(names.length === 1 ? "results.unmapped_one" : "results.unmapped",
      { n: num(names.length), list: names.join(listSep()) });
    node.hidden = false;
  }

  /* ---------------- red flags + gate ---------------- */
  function renderRedFlags() {
    const list = $("#redFlagList");
    if (!list) return;
    list.innerHTML = "";
    const dict = (I.LANGS[state.lang] || I.LANGS.ar).redFlags;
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
    const result = E.evaluate(state.prep, {
      selected: Array.from(state.selected),
      redFlags: Array.from(state.redFlags),
      age: Number($("#ageInput").value),
      sex: state.sex
    });
    state.lastResult = result;
    if (result.status === "emergency") { renderEmergency(result); show("emergency"); return; }
    if (result.status === "abstain") { renderAbstain(result); show("abstain"); return; }
    renderResults(result);
    show("results");
  }

  function scoreText(score) {
    const raw = score * 100;
    return raw < 1 ? "<" + num(1) : num(Math.round(raw));
  }

  function whyBlock(indices) {
    const wrap = el("div", "why");
    wrap.appendChild(el("span", "why-label", t("results.matchedOn")));
    indices.forEach((si) => wrap.appendChild(el("span", "why-chip", symptomName(si))));
    return wrap;
  }

  function metaLine(cond) {
    const bits = [];
    const spec = specialityName(cond.s);
    if (spec) bits.push(t("results.speciality", { s: spec }));
    return bits.join(" · ");
  }

  function triageBadge(level) {
    const b = el("span", "triage triage-" + (level || "opd_managed"), triageLabel(level));
    return b;
  }

  function renderResults(result) {
    const first = result.results[0];
    const cond = state.data.conditions[first.index];
    $("#topKicker").textContent = t("results.topKicker", { n: num(state.selected.size) });
    $("#topName").textContent = conditionName(first.index);
    $("#topScore").textContent = scoreText(first.score);
    $("#topDesc").textContent = metaLine(cond);
    const badgeWrap = $("#topBadge");
    badgeWrap.innerHTML = "";
    badgeWrap.appendChild(triageBadge(cond.t));
    const topWhy = $("#topWhy");
    topWhy.innerHTML = "";
    if (first.why.length) topWhy.appendChild(whyBlock(first.why));
    const topFill = $("#topBarFill");
    topFill.style.width = "0%";
    requestAnimationFrame(() => { topFill.style.width = Math.max(2, Math.round(first.score * 100)) + "%"; });

    const rest = result.results.slice(1);
    const list = $("#resultsList");
    list.innerHTML = "";
    $("#otherTitle").hidden = rest.length === 0;
    rest.forEach((r, i) => {
      const c = state.data.conditions[r.index];
      const li = el("li", "result");
      const head = el("div", "result-head");
      const nameWrap = el("span", "result-name");
      nameWrap.appendChild(el("span", "rank", num(i + 2)));
      nameWrap.appendChild(el("span", "result-label", conditionName(r.index)));
      head.appendChild(nameWrap);
      const scoreWrap = el("span", "result-score");
      scoreWrap.appendChild(el("b", null, scoreText(r.score)));
      scoreWrap.appendChild(el("i", "unit", "/" + num(100)));
      head.appendChild(scoreWrap);
      li.appendChild(head);
      const meta = el("p", "result-desc");
      meta.appendChild(triageBadge(c.t));
      const spec = specialityName(c.s);
      if (spec) meta.appendChild(el("span", "result-spec", " · " + t("results.speciality", { s: spec })));
      li.appendChild(meta);
      const bar = el("div", "bar");
      const fill = document.createElement("i");
      bar.appendChild(fill);
      li.appendChild(bar);
      if (r.why.length) li.appendChild(whyBlock(r.why));
      list.appendChild(li);
      fill.style.width = "0%";
      requestAnimationFrame(() => { fill.style.width = Math.max(2, Math.round(r.score * 100)) + "%"; });
    });

    const m = state.metrics;
    $("#resultsExplain").textContent = t("results.explain", {
      symptoms: num(state.data.meta.symptoms),
      conditions: num(state.data.meta.conditions),
      top1: m ? num(Math.round(m.top1 * 1000) / 10) : "—",
      top3: m ? num(Math.round(m.top3 * 1000) / 10) : "—"
    });
    unmappedLine("#resultsUnmapped");
  }

  function renderAbstain(result) {
    let text;
    if (result.reason === "insufficient") {
      text = t(result.count === 1 ? "abstain.insufficient" : "abstain.insufficient_plural",
        { n: num(result.count), min: num(result.min) });
    } else {
      const names = (result.near || []).map((r) => conditionName(r.index)).join("، ");
      text = t("abstain.uncertain", {
        top: num(Math.round(result.top * 100)),
        second: num(Math.round(result.second * 100)),
        names: names
      });
    }
    $("#abstainReason").textContent = text;
    unmappedLine("#abstainUnmapped");
  }

  function renderEmergency(result) {
    const lede = $("#emergencyLede");
    if (result.cause === "triage") {
      lede.textContent = t("emergency.triageLede", { list: (result.urgent || []).map(symptomName).join("، ") });
    } else {
      lede.textContent = t("emergency.lede");
    }
  }

  /* ---------------- about sheet ---------------- */
  function renderAbout() {
    const meta = state.data.meta;
    const m = state.metrics;
    const pct = (v) => num(Math.round(v * 1000) / 10) + "%";
    const body = $("#sheetBody");
    body.innerHTML = "";
    const add = (html) => { const d = document.createElement("div"); d.innerHTML = html; body.appendChild(d); };

    add("<h3>" + t("about.whatTitle") + "</h3><p>" + t("about.what", {
      conditions: num(meta.conditions), symptoms: num(meta.symptoms)
    }) + "</p>");
    add("<h3>" + t("about.dataTitle") + "</h3><p>" + t("about.data", {
      dataset: meta.dataset, dataset_full: meta.dataset_full, licence: meta.licence,
      nodes: num(meta.conditions + meta.dropped_conditions), symptoms: num(meta.symptoms),
      variants: num(meta.variants), conditions: num(meta.conditions),
      links: "10,352", edges: num(meta.edges)
    }) + '</p><p><a href="' + meta.dataset_url + '" target="_blank" rel="noopener">' + meta.dataset_url + "</a> · " +
      '<a href="' + meta.dataset_github + '" target="_blank" rel="noopener">' + meta.dataset_github + "</a></p>");
    add("<h3>" + t("about.howTitle") + "</h3><p>" + t("about.how", {
      kb: num(Math.round(JSON.stringify(state.data).length / 1024))
    }) + "</p>");
    add("<h3>" + t("about.numbersTitle") + "</h3>" +
      '<div class="metric-grid">' +
      (m ? '<div class="metric"><b>' + pct(m.top1) + "</b><span>" + t("about.top1") + "</span></div>" +
           '<div class="metric"><b>' + pct(m.top3) + "</b><span>" + t("about.top3") + "</span></div>" : "") +
      '<div class="metric"><b>' + num(meta.conditions) + "</b><span>" + t("about.coverage") + "</span></div>" +
      '<div class="metric"><b>' + num(meta.symptoms) + "</b><span>" + t("about.symptoms") + "</span></div>" +
      "</div>" + (m ? "<p>" + t("about.numbersNote", { n: num(m.cases) }) + "</p>" : ""));
    add("<h3>" + t("about.cannotTitle") + "</h3><ul><li>" + t("about.c1") + "</li><li>" + t("about.c2") +
      "</li><li>" + t("about.c3") + "</li><li>" + t("about.c4") + "</li></ul>");
    add("<h3>" + t("about.langTitle") + "</h3><p>" + t("about.lang") + "</p><p><em>" + t("about.langNote") + "</em></p>");
    const vmeta = VB && VB.loaded() ? VB.meta() : state.vocabMeta;
    if (vmeta && vmeta.terms) {
      add("<h3>" + t("about.vocabTitle") + "</h3><p>" + t("about.vocab", {
        terms: num(vmeta.terms), model: num(vmeta.model_terms || meta.symptoms),
        version: vmeta.hpo_version || "", arabic: num(vmeta.arabic_terms || 0),
        mapped: num(vmeta.mapped || 0), unscored: num(vmeta.unscored || 0)
      }) + "</p><p><em>" + t("about.vocabLicence", { version: vmeta.hpo_version || "" }) + "</em></p>");
    } else {
      add("<h3>" + t("about.vocabTitle") + "</h3><p>" + t("about.vocabLazy") + "</p>");
    }
    add("<h3>" + t("about.creditsTitle") + "</h3><p>" + t("about.credits", { licence: meta.licence }) + "</p>");
    add("<h3>" + t("about.privacyTitle") + "</h3><p>" + t("about.privacy") + "</p>");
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
    $("#searchInput").addEventListener("input", () => { ensureVocab(); refreshText(); });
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
    state.unmapped.clear();
    renderUnmapped();
    (EXAMPLES[key] || []).forEach((name) => {
      const si = state.byName[name];
      if (si != null) state.selected.add(si);
    });
    document.querySelectorAll("#symptomGroups .chip").forEach((c) => {
      c.setAttribute("aria-pressed", String(state.selected.has(Number(c.dataset.si))));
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
