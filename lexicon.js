/* SymptomMatch free-text understanding. Offline, deterministic, no network, no model.
   Maps everyday phrasings (English, MSA and Egyptian Arabic) onto the 590 BODHI-S
   symptom concepts. It only ever returns suggestions for the person to tap: it never
   scores a case, never touches the warning step and never changes the abstain rules.

   English is matched against the graph's own symptom names and its 4,036 presentation
   variants ("radiate to jaw", "severity severe"), so a typed phrase reaches the same
   symptom the graph uses. Arabic is matched against the Arabic symptom names plus a
   hand-written Egyptian colloquial list (data/ar/colloquial.json); the phrase lists are
   data for the matcher only and are never printed in the interface. */
(function (global) {
  "use strict";

  const AR_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
  const AR_PREFIX = ["وال", "بال", "كال", "فال", "ال", "لل", "ب"];
  const AR_SUFFIX = ["ها", "هم", "هن", "نا", "كم", "كن", "ني", "ات", "ين", "ون", "ه", "ي", "ك"];
  const NEGATION = ["مش", "مفيش", "بدون", "من غير", "مافيش", "لا", "not", "no", "without", "never"];
  const STOP = ["في", "من", "على", "عن", "مع", "و", "او", "أو", "اني", "انه", "انه", "حاسس", "عندي", "فيه", "فيها",
    "the", "a", "an", "and", "or", "of", "in", "on", "with", "my", "i", "have", "has", "is", "it", "feel", "feeling"];

  let INDEX = null;   // [{code, si, tokens:[[...]]}] per symptom
  let BY_CODE = null;

  function normalize(text) {
    let s = String(text || "").toLowerCase();
    s = s.replace(/can\s*'?\s*not\b/g, "cant").replace(/cannot/g, "cant");
    s = s.replace(AR_DIACRITICS, "");
    s = s.replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ة/g, "ه");
    s = s.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
    return s;
  }

  function stem(tok) {
    if (!/[\u0600-\u06FF]/.test(tok)) {
      // light English stemming
      if (tok.length > 4 && /ies$/.test(tok)) return tok.slice(0, -3) + "y";
      if (tok.length > 4 && /(ing|ed)$/.test(tok)) return tok.slice(0, tok.length - (/ing$/.test(tok) ? 3 : 2));
      if (tok.length > 3 && /s$/.test(tok) && !/ss$/.test(tok)) return tok.slice(0, -1);
      return tok;
    }
    // suffix first, then prefix: "بطني" is بطن+ي, not ب+طني (which would match طنين).
    // A leading و is the conjunction "and" ("وكحة"), so drop it before anything else.
    let t = tok;
    if (t.length > 3 && t.charAt(0) === "و") t = t.slice(1);
    for (let i = 0; i < AR_SUFFIX.length; i++) {
      const x = AR_SUFFIX[i];
      if (t.length - x.length >= 3 && t.slice(-x.length) === x) { t = t.slice(0, -x.length); break; }
    }
    for (let i = 0; i < AR_PREFIX.length; i++) {
      const p = AR_PREFIX[i];
      if (t.length - p.length >= 3 && t.indexOf(p) === 0) { t = t.slice(p.length); break; }
    }
    return t;
  }

  function tokens(text) {
    const out = [];
    normalize(text).split(" ").forEach(function (w) {
      if (!w || STOP.indexOf(w) >= 0) return;
      out.push(stem(w));
    });
    return out;
  }

  function sameToken(a, b) {
    if (a === b) return true;
    const short = a.length < b.length ? a : b;
    const long = a.length < b.length ? b : a;
    if (long.indexOf(short) !== 0) return false;
    const extra = long.length - short.length;
    return (short.length >= 4 && extra <= 2) || (short.length === 3 && extra <= 1);
  }

  /* Build the searchable phrase list once, at boot. */
  function build(data, arabicLabels, colloquial) {
    BY_CODE = {};
    INDEX = [];
    const ar = (arabicLabels && arabicLabels.symptoms) || {};
    data.symptoms.forEach(function (sym, si) {
      const phrases = [];
      phrases.push(sym.n);
      (sym.v || []).slice(0, 10).forEach(function (v) { if (v) phrases.push(sym.n + " " + v); });
      if (ar[sym.c]) phrases.push(ar[sym.c]);
      const extra = colloquial[sym.c] || {};
      (extra.ar || []).forEach(function (p) { phrases.push(p); });
      (extra.en || []).forEach(function (p) { phrases.push(p); });
      const entry = { code: sym.c, si: si, name: sym.n, phrases: [] };
      phrases.forEach(function (p) {
        const tk = tokens(p);
        if (tk.length) entry.phrases.push(tk);
      });
      BY_CODE[sym.c] = entry;
      INDEX.push(entry);
    });
    return INDEX.length;
  }

  function negatedAt(inToks, pos) {
    for (let i = Math.max(0, pos - 2); i < pos; i++) {
      if (NEGATION.indexOf(inToks[i]) >= 0) return true;
    }
    return false;
  }

  /* Score every symptom against the typed text; returns [{code, si, score, terms}]. */
  function rank(text, limit) {
    const inToks = tokens(text);
    if (!inToks.length) return [];
    const scored = [];
    INDEX.forEach(function (entry) {
      let best = 0;
      let bestPhrase = null;
      let bestPos = -1;
      entry.phrases.forEach(function (phrase) {
        let hit = 0;
        let firstPos = -1;
        let ok = true;
        for (let i = 0; i < phrase.length; i++) {
          let found = -1;
          for (let j = 0; j < inToks.length; j++) {
            if (sameToken(phrase[i], inToks[j])) { found = j; break; }
          }
          if (found < 0) { ok = false; break; }
          if (firstPos < 0 || found < firstPos) firstPos = found;
          hit++;
        }
        if (!ok) return;
        if (negatedAt(inToks, firstPos)) return;
        const coverage = hit / phrase.length;
        // longer phrases that are fully matched beat short partial ones
        const score = coverage * (1 + 0.06 * Math.min(6, phrase.length - 1));
        if (score > best) { best = score; bestPhrase = phrase; bestPos = firstPos; }
      });
      if (best > 0) scored.push({ code: entry.code, si: entry.si, score: best, term: bestPhrase ? bestPhrase.join(" ") : "" });
    });
    scored.sort(function (a, b) { return b.score - a.score || a.si - b.si; });
    return scored.slice(0, limit || 5);
  }

  const MATCH_MIN = 0.75;
  const NEAR_MIN = 0.4;
  const MAX_SUGGESTIONS = 5;
  /* A second symptom is only worth showing when it is nearly as strong as the first.
     Without this, a phrase like "my period is irregular" came back with "irregular
     periods" and a stray "vertigo" that had matched one word weakly. */
  const RUNNER_UP = 0.93;

  /* kind: "match" (a phrase was understood), "near" (closest symptoms), "none". */
  function suggest(text, limit) {
    if (!INDEX) return { kind: "none", suggestions: [] };
    const ranked = rank(text, MAX_SUGGESTIONS);
    if (!ranked.length) return { kind: "none", suggestions: [] };
    const all = ranked.filter(function (r) { return r.score >= MATCH_MIN; });
    const best = ranked[0].score;
    const strong = all.filter(function (r) { return r.score >= best * RUNNER_UP; });
    const list = strong.length ? strong : ranked.filter(function (r) { return r.score >= NEAR_MIN; });
    if (!list.length) return { kind: "none", suggestions: [] };
    return {
      kind: strong.length ? "match" : "near",
      suggestions: list.slice(0, limit || MAX_SUGGESTIONS).map(function (r) {
        return { code: r.code, si: r.si, score: r.score };
      })
    };
  }

  /* A calm pointer to the warning card for wording that could describe an emergency.
     It never ticks anything and never changes the decision the engine makes. */
  const WARN = ["صدر", "chest", "اغماء", "إغماء", "فقدت", "تشنج", "نزيف", "شلل", "faint", "seizure",
    "bleed", "droop", "unconscious", "انتحار", "suicide", "ضيق", "نفس", "تنفس", "breath"];

  function mentionsWarning(text) {
    const t = normalize(text);
    return WARN.some(function (w) { return t.indexOf(normalize(w)) >= 0; });
  }

  global.SymptomMatchText = {
    build: build,
    suggest: suggest,
    rank: rank,
    normalize: normalize,
    tokens: tokens,
    mentionsWarning: mentionsWarning,
    MAX_SUGGESTIONS: MAX_SUGGESTIONS
  };
})(typeof window !== "undefined" ? window : globalThis);
