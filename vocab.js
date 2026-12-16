/* SymptomMatch search vocabulary. Offline, deterministic, no network after one lazy fetch.
   It answers "is this a symptom?" over a large free vocabulary (the Human Phenotype
   Ontology release named in data/vocab.json, with its official Arabic translation) plus
   the model's own 590 symptoms, and it says for every term whether the model can score it.

   It never scores anything itself. A term that maps to one of the model's own symptoms is
   offered as that symptom; a term with no honest mapping is marked "not used by the model"
   and is never counted in the score, and never mapped onto some other symptom to fill the
   gap. A term whose name carries a meaning-changing word the query does not have
   ("decreased", "absent", "انخفاض") is kept out of the results, so "fever" cannot answer
   with "hypothermia". */
(function (global) {
  "use strict";

  const AR_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
  const STOP = ["في", "من", "على", "عن", "مع", "و", "او", "أو", "اني", "انه", "حاسس", "عندي", "فيه", "فيها",
    "the", "a", "an", "and", "or", "of", "in", "on", "with", "my", "i", "have", "has", "is", "it", "feel",
    "feeling", "abnormal", "abnormality", "abnormalities", "finding"];

  /* Words that change what a symptom means. If a term needs one of them and the person did
     not type it, the term is a different finding, not a match. */
  const MEANING_WORDS = [
    "normal", "increased", "decreased", "reduced", "absent", "loss", "lack", "no", "not", "low",
    "high", "excessive", "impaired", "delayed", "premature", "involvement", "susceptibility",
    "predisposition", "طبيعي", "زياده", "انخفاض", "نقص", "عدم", "فقدان", "ارتفاع", "مفرط", "غير",
    "بلا", "انعدام", "استسقاء"
  ];

  const state = { terms: null, meta: null };

  function normalize(text) {
    let s = String(text || "").toLowerCase();
    s = s.replace(AR_DIACRITICS, "");
    s = s.replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ة/g, "ه");
    s = s.replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
    return s;
  }

  function stem(tok) {
    if (!/[\u0600-\u06FF]/.test(tok)) {
      if (tok.length > 6 && /ness$/.test(tok)) return tok.slice(0, -4);
      if (tok.length > 4 && /ies$/.test(tok)) return tok.slice(0, -3) + "y";
      if (tok.length > 5 && /ing$/.test(tok)) return tok.slice(0, -3);
      if (tok.length > 4 && /ed$/.test(tok)) return tok.slice(0, -2);
      if (tok.length > 3 && /s$/.test(tok) && !/ss$/.test(tok)) return tok.slice(0, -1);
      return tok;
    }
    let t = tok;
    if (t.length > 3 && t.charAt(0) === "و") t = t.slice(1);
    for (const suf of ["ها", "هم", "هن", "نا", "كم", "ات", "ين", "ون", "ه", "ي"]) {
      if (t.length - suf.length >= 3 && t.slice(-suf.length) === suf) { t = t.slice(0, -suf.length); break; }
    }
    for (const pre of ["وال", "بال", "كال", "فال", "ال", "لل"]) {
      if (t.length - pre.length >= 3 && t.indexOf(pre) === 0) { t = t.slice(pre.length); break; }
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

  function hasMeaningWord(tokenList, queryTokens) {
    for (let i = 0; i < tokenList.length; i++) {
      const t = tokenList[i];
      if (MEANING_WORDS.indexOf(t) < 0) continue;
      if (queryTokens.indexOf(t) < 0) return true;
    }
    return false;
  }

  function buildFromData(data) {
    const terms = [];
    const raw = (data && data.terms) || [];
    for (let i = 0; i < raw.length; i++) {
      const row = raw[i];
      const en = row[0];
      const ar = row[1] || "";
      const tEn = tokens(en);
      const tAr = ar ? tokens(ar) : [];
      terms.push({
        i: i,
        en: en,
        ar: ar,
        nEn: normalize(en),
        nAr: ar ? normalize(ar) : "",
        tEn: tEn,
        tAr: tAr,
        hp: row[2] || "",
        si: typeof row[3] === "number" ? row[3] : -1,
        syn: (row[4] || []).map(function (s) { return { n: normalize(s), t: tokens(s) }; }),
        how: row[5] || ""
      });
    }
    state.terms = terms;
    state.meta = (data && data.meta) || {};
    return terms.length;
  }

  function tokenHit(termToken, queryToken) {
    if (termToken === queryToken) return true;
    if (queryToken.length >= 4 && termToken.indexOf(queryToken) === 0 && termToken.length - queryToken.length <= 2) return true;
    if (termToken.length >= 4 && queryToken.indexOf(termToken) === 0 && queryToken.length - termToken.length <= 2) return true;
    return false;
  }

  function coverage(queryTokens, termTokens) {
    let hit = 0;
    for (let i = 0; i < queryTokens.length; i++) {
      for (let j = 0; j < termTokens.length; j++) {
        if (tokenHit(termTokens[j], queryTokens[i])) { hit++; break; }
      }
    }
    return hit / queryTokens.length;
  }

  /* Score one name (the term in one language). Tiers, highest first:
     the whole name is the query, the name is the query's words, the name starts with the
     query, the name contains all the query's words. */
  function scoreName(nameStr, nameTokens, queryStr, queryTokens) {
    if (!nameStr) return 0;
    if (nameStr === queryStr) return 1000;
    if (nameTokens.length === queryTokens.length && coverage(queryTokens, nameTokens) === 1) {
      return hasMeaningWord(nameTokens, queryTokens) ? 300 : 950;
    }
    if (queryStr.length >= 3 && nameStr.indexOf(queryStr) === 0) {
      return 880 - Math.min(80, nameStr.length - queryStr.length);
    }
    if (coverage(queryTokens, nameTokens) === 1) {
      if (hasMeaningWord(nameTokens, queryTokens)) return 300;
      return 820 - Math.min(300, 40 * (nameTokens.length - queryTokens.length));
    }
    if (queryStr.length >= 4 && nameStr.indexOf(queryStr) > 0) return 520;
    return 0;
  }

  function scoreSynonym(syn, queryStr, queryTokens) {
    if (syn.n === queryStr) return 700;
    if (syn.t.length === queryTokens.length && coverage(queryTokens, syn.t) === 1) {
      return hasMeaningWord(syn.t, queryTokens) ? 250 : 660;
    }
    if (queryStr.length >= 3 && syn.n.indexOf(queryStr) === 0) return 500;
    if (coverage(queryTokens, syn.t) === 1) {
      return hasMeaningWord(syn.t, queryTokens) ? 250 : 560;
    }
    return 0;
  }

  const MIN_SCORE = 350;

  function search(query, limit, lang) {
    if (!state.terms) return [];
    const q = normalize(query);
    if (!q) return [];
    const qt = tokens(query);
    if (!qt.length) return [];
    const found = [];
    for (let i = 0; i < state.terms.length; i++) {
      const term = state.terms[i];
      let score = scoreName(term.nEn, term.tEn, q, qt);
      if (term.nAr) score = Math.max(score, scoreName(term.nAr, term.tAr, q, qt) * 0.98);
      if (score < 700) {
        for (let s = 0; s < term.syn.length; s++) {
          const syn = scoreSynonym(term.syn[s], q, qt);
          if (syn > score) { score = syn; break; }
        }
      }
      // a term the model can actually score is the more useful answer at equal relevance
      if (score >= MIN_SCORE) found.push({ term: term, score: score + (term.si >= 0 ? 40 : 0) });
    }
    found.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      const la = (lang === "ar" && a.term.nAr ? a.term.nAr : a.term.nEn).length;
      const lb = (lang === "ar" && b.term.nAr ? b.term.nAr : b.term.nEn).length;
      if (la !== lb) return la - lb;
      return a.term.en < b.term.en ? -1 : 1;
    });
    const out = [];
    const used = {};
    for (let i = 0; i < found.length && out.length < (limit || 6); i++) {
      const term = found[i].term;
      // two terms that reach the same scored symptom are the same answer to the person
      if (term.si >= 0) {
        if (used[term.si]) continue;
        used[term.si] = true;
      }
      out.push(term);
    }
    return out;
  }

  /* The best label for a term in the current interface language, plus whether the label is
     English because the vocabulary has no Arabic for it. */
  function label(term, lang) {
    if (!term) return { text: "", englishOnly: false };
    if (lang === "ar" && term.ar) return { text: term.ar, englishOnly: false };
    return { text: term.en, englishOnly: lang === "ar" };
  }

  global.SymptomMatchVocab = {
    buildFromData: buildFromData,
    search: search,
    label: label,
    loaded: function () { return !!state.terms; },
    meta: function () { return state.meta || {}; },
    count: function () { return state.terms ? state.terms.length : 0; },
    byIndex: function (i) { return state.terms ? state.terms[i] : null; },
    normalize: normalize,
    tokens: tokens
  };
})(typeof window !== "undefined" ? window : globalThis);
