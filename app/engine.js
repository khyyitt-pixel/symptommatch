/* SymptomMatch engine: pure functions, no DOM, no network.
   Runs the exported multinomial logistic regression in the browser. */
(function (global) {
  "use strict";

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

  const MIN_SYMPTOMS = 2;
  const TOP_MIN = 0.30;
  const GAP_MIN = 0.05;
  const MAX_RESULTS = 5;

  function softmax(logits) {
    const max = Math.max.apply(null, logits);
    const exps = logits.map(function (v) { return Math.exp(v - max); });
    const sum = exps.reduce(function (a, b) { return a + b; }, 0);
    return exps.map(function (v) { return v / sum; });
  }

  /* model: parsed model.json. selected: array of symptom codes. */
  function scoreCase(model, selected, age, sex) {
    const codes = model.symptoms.map(function (s) { return s.code; });
    const x = codes.map(function (c) { return selected.indexOf(c) >= 0 ? 1 : 0; });
    x.push(Math.max(0, Math.min(110, Number(age) || 0)) / 100);
    x.push(sex === "M" ? 1 : 0);

    const logits = model.coef.map(function (row, ci) {
      let s = model.intercept[ci];
      for (let i = 0; i < row.length; i++) s += row[i] * x[i];
      return s;
    });
    const probs = softmax(logits);

    const results = model.conditions.map(function (cond, ci) {
      const contributions = [];
      for (let i = 0; i < codes.length; i++) {
        if (x[i] === 1) {
          const w = model.coef[ci][i];
          if (w > 0) contributions.push({ code: codes[i], weight: w });
        }
      }
      contributions.sort(function (a, b) { return b.weight - a.weight; });
      return {
        key: cond.key,
        name: cond.name,
        description: cond.description,
        score: probs[ci],
        why: contributions.slice(0, 3).map(function (c) { return c.code; })
      };
    });

    results.sort(function (a, b) { return b.score - a.score; });
    return results;
  }

  /* Full decision: emergency > insufficient > uncertain > ranked matches.
     Returns codes, never prose: the UI owns the wording in every language. */
  function evaluate(model, input) {
    const selected = input.selected || [];
    const redFlags = input.redFlags || [];

    if (redFlags.length > 0) {
      return { status: "emergency", redFlags: redFlags.slice() };
    }
    if (selected.length < MIN_SYMPTOMS) {
      return { status: "abstain", reason: "insufficient", count: selected.length, min: MIN_SYMPTOMS };
    }

    const results = scoreCase(model, selected, input.age, input.sex);
    const top = results[0].score;
    const second = results[1] ? results[1].score : 0;

    if (top < TOP_MIN || top - second < GAP_MIN) {
      return { status: "abstain", reason: "uncertain", top: top, second: second };
    }

    return { status: "ok", results: results.slice(0, MAX_RESULTS), top: top, second: second };
  }

  function pct(v) {
    return Math.round(v * 1000) / 10 + "%";
  }

  global.SymptomMatchEngine = {
    RED_FLAGS: RED_FLAGS,
    MIN_SYMPTOMS: MIN_SYMPTOMS,
    TOP_MIN: TOP_MIN,
    GAP_MIN: GAP_MIN,
    scoreCase: scoreCase,
    evaluate: evaluate,
    pct: pct
  };
})(typeof window !== "undefined" ? window : globalThis);
