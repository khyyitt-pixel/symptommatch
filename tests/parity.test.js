/* Parity test: the browser engine must reproduce the Python reference posteriors exactly. */
const fs = require("fs");
const path = require("path");
require(path.join(__dirname, "..", "app", "engine.js"));
const E = globalThis.SymptomMatchEngine;

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "bodhi.json"), "utf8"));
const fixtures = JSON.parse(fs.readFileSync(path.join(__dirname, "parity.json"), "utf8"));
const prep = E.prepare(data);

let worst = 0;
let failures = 0;
fixtures.cases.forEach((c, i) => {
  const post = E.posterior(prep, c.selected, c.age, c.sex);
  c.top.forEach(([ci, expected]) => {
    const got = post[ci];
    const diff = Math.abs(got - expected);
    worst = Math.max(worst, diff);
    if (diff > 1e-9) {
      failures++;
      if (failures < 6) console.log("MISMATCH case", i, "condition", data.conditions[ci].n, got, expected);
    }
  });
  // the posterior must still be a distribution over every condition
  const total = post.reduce((a, b) => a + b, 0);
  if (Math.abs(total - 1) > 1e-9) { failures++; console.log("posterior does not sum to 1 in case", i, total); }
});

if (data.conditions.length !== fixtures.conditions) {
  failures++;
  console.log("fixture/condition count mismatch", fixtures.conditions, data.conditions.length);
}

console.log("parity: " + fixtures.cases.length + " cases, worst difference " + worst.toExponential(2));
if (failures) { console.log("FAIL " + failures); process.exit(1); }
console.log("ok");
