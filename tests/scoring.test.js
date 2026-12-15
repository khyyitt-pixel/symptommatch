/* Scoring test: hand-checked cases, the abstain rules, and the emergency triage stop. */
const fs = require("fs");
const path = require("path");
require(path.join(__dirname, "..", "app", "engine.js"));
const E = globalThis.SymptomMatchEngine;

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "bodhi.json"), "utf8"));
const prep = E.prepare(data);
const byName = {};
data.symptoms.forEach((s, i) => { byName[s.n] = i; });
const sel = (...names) => names.map((n) => {
  if (byName[n] == null) throw new Error("no symptom named " + n);
  return byName[n];
});
const top = (names, age, sex) => {
  const r = E.scoreCase(prep, sel(...names), age || 30, sex || "F");
  return r.slice(0, 3).map((x) => x.name + " " + (x.score * 100).toFixed(1));
};

const fails = [];
const expectTop = (label, names, wanted, age, sex) => {
  const t = top(names, age, sex);
  if (t[0].indexOf(wanted) !== 0) fails.push(label + ": got " + t.join(" | ") + " (wanted " + wanted + ")");
};

expectTop("urinary", ["Dysuria", "Increased frequency of urination"], "UTI");
expectTop("gastro", ["Abdominal pain", "Diarrhea", "Vomit"], "Food poisoning");
expectTop("meningitis", ["Headache", "Photophobia", "Vomit"], "Meningitis");
expectTop("rash", ["Itching", "Skin rash"], "Urticaria");

/* emergency: a symptom the graph tags emergency stops the ranking */
const r1 = E.evaluate(prep, { selected: sel("Seizure", "Fever"), redFlags: [] });
if (r1.status !== "emergency" || r1.cause !== "triage") fails.push("emergency triage did not fire on Seizure: " + JSON.stringify(r1.status));

/* red flags stop everything, even with no symptoms */
const r2 = E.evaluate(prep, { selected: [], redFlags: ["chest"] });
if (r2.status !== "emergency" || r2.cause !== "redflag") fails.push("red flag did not fire");

/* abstain: one symptom is not enough */
const r3 = E.evaluate(prep, { selected: sel("Cough"), redFlags: [] });
if (r3.status !== "abstain" || r3.reason !== "insufficient") fails.push("one symptom did not abstain");

/* abstain: a vague pair should not produce a confident ranking */
const r4 = E.evaluate(prep, { selected: sel("Fatigue", "Malaise"), redFlags: [] });
if (r4.status === "ok" && r4.top > 0.5) fails.push("vague pair produced a confident top score " + r4.top);

/* sex adjustment: pregnancy-related conditions must not lead for a male case */
const male = E.scoreCase(prep, sel("Abdominal pain", "Nausea"), 30, "M").slice(0, 8);
if (male.some((x) => /Pregnan|Ectopic|Placenta|Eclampsia|Abruptio/i.test(x.name))) {
  fails.push("pregnancy condition ranked for a male case: " + male.map((x) => x.name).join(", "));
}

/* the score is a distribution, and every result carries the graph's triage level */
const post = E.posterior(prep, sel("Cough", "Fever"), 30, "F");
const total = post.reduce((a, b) => a + b, 0);
if (Math.abs(total - 1) > 1e-9) fails.push("posterior does not sum to 1");
const r5 = E.scoreCase(prep, sel("Cough", "Fever", "Throat pain"), 30, "F")[0];
if (!r5.triage) fails.push("result without triage level");

console.log("scoring: urinary -> " + top(["Dysuria", "Increased frequency of urination"]).join(" | "));
console.log("scoring: gastro  -> " + top(["Abdominal pain", "Diarrhea", "Vomit"]).join(" | "));
if (fails.length) { console.log(fails.join("\n")); console.log("FAIL " + fails.length); process.exit(1); }
console.log("ok");
