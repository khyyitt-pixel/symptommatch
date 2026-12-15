/* SymptomMatch engine: pure functions, no DOM, no network.
   Scores the BODHI-S knowledge graph in the browser with naive Bayes over likelihood
   ratios. Every condition's own linked symptoms contribute evidence when they are
   selected; nothing is scored from symptoms the graph does not link to a condition.

   score(c) = log prior(c) + Σ over selected symptoms linked to c: log P(s|c) / P(s)
   then a softmax over every condition turns the scores into a relative match score.

   The arithmetic here is mirrored exactly by src/score_reference.py; tests/parity.json
   is generated from that file and compared number for number. */
(function (global) {
  "use strict";

  /* BODHI-S likelihood category -> P(symptom present | condition). */
  const P = [0.004, 0.05, 0.18, 0.40, 0.65, 0.90]; // zero, rare, low, medium, high, very_high

  const MIN_SYMPTOMS = 2;
  const TOP_MIN = 0.30;
  const GAP_MIN = 0.05;
  const MAX_RESULTS = 5;

  const RED_FLAGS = [
    { id: "chest", label: "Chest pain or pressure, especially with sweating, nausea, or pain spreading to the arm, jaw or back" },
    { id: "breath", label: "Severe trouble breathing, or lips or face turning blue" },
    { id: "stroke", label: "Sudden face drooping, arm weakness, slurred speech or sudden confusion" },
    { id: "faint", label: "Fainting, or someone cannot be woken properly" },
    { id: "seizure", label: "A seizure or convulsion now, or in the last few minutes" },
    { id: "bleed", label: "Heavy bleeding that will not stop" },
    { id: "neck", label: "Stiff neck together with high fever and a rash" },
    { id: "allergy", label: "Swelling of the lips, tongue or throat, or difficulty swallowing" },
    { id: "selfharm", label: "Thoughts of harming yourself or ending your life" },
    { id: "abdomen", label: "Severe belly pain with a hard, rigid belly" },
    { id: "vomitblood", label: "Vomiting blood, or black stools together with feeling very unwell" },
    { id: "headache", label: "A sudden, extremely severe headache, the worst of your life" },
    { id: "infant", label: "A baby under 3 months old with a fever" },
    { id: "pregnancy", label: "Pregnancy with bleeding or severe belly pain" }
  ];

  const AGE_BANDS = [1, 6, 13, 19, 30, 45, 60];
  const SEX_PENALTY = Math.log(0.02);
  const AGE_PENALTY = Math.log(0.5);

  function ageIndex(age) {
    const a = Math.max(0, Math.min(120, Number(age) || 0));
    for (let i = 0; i < AGE_BANDS.length; i++) if (a < AGE_BANDS[i]) return i;
    return 7;
  }

  /* One-off preparation: adjacency, priors, and the background rate of each symptom.
     P(s) is the prior-weighted share of conditions that list the symptom, which is what
     makes "fever" weak evidence and "thunderclap headache" strong evidence. */
  function prepare(data) {
    const nCond = data.conditions.length;
    const nSym = data.symptoms.length;
    const links = [];
    for (let i = 0; i < nCond; i++) links.push([]);
    for (let e = 0; e < data.edges.length; e++) {
      const edge = data.edges[e];
      links[edge[1]].push([edge[0], edge[2]]);
    }
    let wsum = 0;
    for (let i = 0; i < nCond; i++) wsum += data.conditions[i].p;
    const prior = new Array(nCond);
    for (let i = 0; i < nCond; i++) prior[i] = data.conditions[i].p / wsum;

    const bg = new Array(nSym).fill(0);
    for (let ci = 0; ci < nCond; ci++) {
      for (let k = 0; k < links[ci].length; k++) {
        bg[links[ci][k][0]] += prior[ci] * P[links[ci][k][1]];
      }
    }
    for (let s = 0; s < nSym; s++) bg[s] = Math.min(0.95, Math.max(1e-4, bg[s]));

    const logPrior = prior.map(Math.log);
    const logRatio = P.map(function (p, code) { return [code, 0]; }); // placeholder, filled per use
    return { data: data, links: links, logPrior: logPrior, bg: bg, nCond: nCond, nSym: nSym, _unused: logRatio };
  }

  /* Posterior over every condition for a set of selected symptom indices. */
  function posterior(prep, selected, age, sex) {
    const ai = ageIndex(age);
    const sel = {};
    for (let i = 0; i < selected.length; i++) sel[selected[i]] = true;
    const logScore = new Array(prep.nCond);
    let max = -Infinity;
    for (let ci = 0; ci < prep.nCond; ci++) {
      const cond = prep.data.conditions[ci];
      let s = prep.logPrior[ci];
      const row = prep.links[ci];
      for (let k = 0; k < row.length; k++) {
        const si = row[k][0];
        if (sel[si]) s += Math.log(P[row[k][1]] / prep.bg[si]);
      }
      if (cond.x[0] === 0 && sex === "M") s += SEX_PENALTY;
      if (cond.x[1] === 0 && sex === "F") s += SEX_PENALTY;
      const a = cond.a && cond.a[ai];
      if (a === "0" || a === "0.0") s += AGE_PENALTY;
      logScore[ci] = s;
      if (s > max) max = s;
    }
    let sum = 0;
    const ex = new Array(prep.nCond);
    for (let ci = 0; ci < prep.nCond; ci++) { ex[ci] = Math.exp(logScore[ci] - max); sum += ex[ci]; }
    const out = new Array(prep.nCond);
    for (let ci = 0; ci < prep.nCond; ci++) out[ci] = ex[ci] / sum;
    return out;
  }

  /* Ranked conditions with the symptoms that carried them. */
  function scoreCase(prep, selected, age, sex) {
    const post = posterior(prep, selected, age, sex);
    const order = [];
    for (let ci = 0; ci < prep.nCond; ci++) order.push(ci);
    order.sort(function (a, b) { return post[b] - post[a] || a - b; });
    const sel = {};
    for (let i = 0; i < selected.length; i++) sel[selected[i]] = true;
    return order.map(function (ci) {
      const hits = prep.links[ci].filter(function (r) { return sel[r[0]]; });
      hits.sort(function (a, b) { return b[1] - a[1] || a[0] - b[0]; });
      return {
        index: ci,
        code: prep.data.conditions[ci].c,
        name: prep.data.conditions[ci].n,
        triage: prep.data.conditions[ci].t,
        speciality: prep.data.conditions[ci].s,
        score: post[ci],
        why: hits.slice(0, 3).map(function (r) { return r[0]; })
      };
    });
  }

  /* Full decision: emergency > insufficient > uncertain > ranked matches.
     Returns codes, never prose: the UI owns the wording in every language. */
  function evaluate(prep, input) {
    const selected = input.selected || [];
    const redFlags = input.redFlags || [];

    if (redFlags.length > 0) return { status: "emergency", cause: "redflag", redFlags: redFlags.slice() };

    /* BODHI-S tags each symptom presentation with a triage level. When the symptoms
       this case selected are tagged emergency, the app stops and says so instead of
       ranking: a match score must never look like a triage decision. */
    const urgent = selected.filter(function (si) { return prep.data.symptoms[si].t === "emergency"; });
    if (urgent.length > 0) return { status: "emergency", cause: "triage", urgent: urgent.slice() };

    if (selected.length < MIN_SYMPTOMS) {
      return { status: "abstain", reason: "insufficient", count: selected.length, min: MIN_SYMPTOMS };
    }

    const results = scoreCase(prep, selected, input.age, input.sex);
    const top = results[0].score;
    const second = results[1] ? results[1].score : 0;
    if (top < TOP_MIN || top - second < GAP_MIN) {
      return { status: "abstain", reason: "uncertain", top: top, second: second, near: results.slice(0, 3) };
    }
    return { status: "ok", results: results.slice(0, MAX_RESULTS), top: top, second: second };
  }

  function pct(v) { return Math.round(v * 1000) / 10 + "%"; }

  global.SymptomMatchEngine = {
    P: P,
    RED_FLAGS: RED_FLAGS,
    MIN_SYMPTOMS: MIN_SYMPTOMS,
    TOP_MIN: TOP_MIN,
    GAP_MIN: GAP_MIN,
    MAX_RESULTS: MAX_RESULTS,
    ageIndex: ageIndex,
    prepare: prepare,
    posterior: posterior,
    scoreCase: scoreCase,
    evaluate: evaluate,
    pct: pct
  };
})(typeof window !== "undefined" ? window : globalThis);
