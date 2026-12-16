/* The standard this app is held to: accuracy over coverage. A symptom the model cannot
   score must never produce a condition list, thin evidence must abstain, and a warning
   sign must win over any set of symptoms. */
const fs = require("fs");
const path = require("path");
require(path.join(__dirname, "..", "app", "engine.js"));
const E = globalThis.SymptomMatchEngine;

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "bodhi.json"), "utf8"));
const vocab = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "vocab.json"), "utf8"));
const prep = E.prepare(data);
const byName = {};
data.symptoms.forEach((s, i) => { byName[s.n] = i; });
const si = (name) => {
  if (byName[name] == null) throw new Error("test names a symptom that is not in the model: " + name);
  return byName[name];
};
const fails = [];
const check = (cond, message) => { if (!cond) fails.push(message); };

/* 1. Nothing scored, nothing answered. Unmapped symptoms are not symptoms the model can use,
      so a case built only from them has zero scored symptoms and must abstain. */
let r = E.evaluate(prep, { selected: [], redFlags: [], age: 30, sex: "F" });
check(r.status === "abstain" && r.reason === "insufficient", "an empty case must abstain, got " + r.status);

/* 2. One symptom is never enough. */
r = E.evaluate(prep, { selected: [si("Fever")], redFlags: [], age: 30, sex: "F" });
check(r.status === "abstain", "one symptom must abstain, got " + r.status + " " + (r.results ? r.results[0].name : ""));

/* 3. Two vague symptoms are not enough either: fever plus fatigue fits far too much. */
r = E.evaluate(prep, { selected: [si("Fever"), si("Fatigue")], redFlags: [], age: 30, sex: "F" });
check(r.status === "abstain", "two vague symptoms must abstain, got " + r.status);

/* 4. A warning sign beats any symptom list, however strong the pattern. */
r = E.evaluate(prep, {
  selected: [si("Fever"), si("Cough"), si("Throat pain"), si("Catarrhal nasal discharge")],
  redFlags: ["chest"], age: 55, sex: "M"
});
check(r.status === "emergency", "a red flag must stop the ranking, got " + r.status);

/* 5. A symptom the graph tags as an emergency presentation stops the ranking too. */
const emergencySymptom = data.symptoms.find((s) => s.t === "emergency");
if (emergencySymptom) {
  r = E.evaluate(prep, { selected: [si(emergencySymptom.n), si("Fever")], redFlags: [], age: 30, sex: "F" });
  check(r.status === "emergency", "an emergency-tagged symptom must stop the ranking, got " + r.status);
}

/* 6. A normal case still answers, so the rules above are not just refusing everything. */
r = E.evaluate(prep, {
  selected: [si("Fever"), si("Cough"), si("Throat pain"), si("Catarrhal nasal discharge")],
  redFlags: [], age: 30, sex: "F"
});
check(r.status === "ok" && r.results.length > 0, "a clear cold-like case should still be ranked, got " + r.status);

/* 7. The UI can only score symptoms it holds as scored symptoms. app.js passes exactly
      state.selected to the engine, and an unmapped term goes to its own list instead. */
const appSrc = fs.readFileSync(path.join(__dirname, "..", "app", "app.js"), "utf8");
const evaluateCalls = appSrc.match(/E\.evaluate\(/g) || [];
check(evaluateCalls.length === 1, "the engine should be called from exactly one place, found " + evaluateCalls.length);
check(/E\.evaluate\(state\.prep, \{\s*selected: Array\.from\(state\.selected\)/.test(appSrc),
  "the engine must be given the scored selection and nothing else");
check(/if \(mapped\) setSymptom\(term\.si, !state\.selected\.has\(term\.si\)\);\s*else toggleUnmapped\(term\);/.test(appSrc),
  "a term the model cannot score must go to the unmapped list, not into the scored selection");

/* 8. An unmapped term never has a scored symptom index in the vocabulary data. */
const scoredTerms = vocab.terms.filter((row) => row[3] >= 0);
check(scoredTerms.every((row) => typeof row[3] === "number" && row[3] >= 0 && row[3] < data.symptoms.length),
  "a vocabulary mapping points outside the model's symptoms");

console.log("safety: " + data.symptoms.length + " symptoms, " + scoredTerms.length + " scored search terms");
if (fails.length) { console.log(fails.join("\n")); console.log("FAIL " + fails.length); process.exit(1); }
console.log("ok");
