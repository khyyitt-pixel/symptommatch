/* Parity test: the browser engine must reproduce the Python model's scores exactly. */
const fs = require("fs");
const path = require("path");
require(path.join(__dirname, "..", "app", "engine.js"));
const E = globalThis.SymptomMatchEngine;

const model = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "model.json"), "utf8"));
const fixtures = JSON.parse(fs.readFileSync(path.join(__dirname, "parity.json"), "utf8"));

let worst = 0, failures = 0;
fixtures.cases.forEach((c, i) => {
  const res = E.scoreCase(model, c.symptoms, c.age, c.sex);
  const byKey = Object.fromEntries(res.map((r) => [r.key, r.score]));
  fixtures.conditions.forEach((cond, j) => {
    const got = byKey[cond];
    const exp = c.expected_scores[j];
    const diff = Math.abs(got - exp);
    worst = Math.max(worst, diff);
    if (diff > 1e-6) { failures++; console.log("MISMATCH case", i, cond, got, exp); }
  });
});

// ranking agreement
let rankOk = 0;
fixtures.cases.forEach((c) => {
  const res = E.scoreCase(model, c.symptoms, c.age, c.sex);
  if (res[0].key === c.true_condition) rankOk++;
});

console.log("cases:", fixtures.cases.length, "max abs diff:", worst.toExponential(2), "failures:", failures,
  "top1 on fixtures:", rankOk + "/" + fixtures.cases.length);
process.exit(failures === 0 ? 0 : 1);
