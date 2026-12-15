/* i18n test: both dictionaries carry the same UI keys, every symptom and condition has an
   Arabic label, and no display number uses Arabic-Indic digits (5 reads as a zero on a phone). */
const fs = require("fs");
const path = require("path");
require(path.join(__dirname, "..", "app", "i18n.js"));
const I = globalThis.SymptomMatchI18N;

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "bodhi.json"), "utf8"));
const labels = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "labels.ar.json"), "utf8"));

const fails = [];
const en = I.LANGS.en.strings, ar = I.LANGS.ar.strings;
Object.keys(en).sort().forEach((k) => { if (!(k in ar)) fails.push("missing in ar: " + k); });
Object.keys(ar).sort().forEach((k) => { if (!(k in en)) fails.push("missing in en: " + k); });
Object.keys(en).forEach((k) => { if (!String(en[k]).trim()) fails.push("empty en: " + k); });
Object.keys(ar).forEach((k) => { if (!String(ar[k]).trim()) fails.push("empty ar: " + k); });

const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/;
const scan = (obj, name) => Object.keys(obj).forEach((k) => {
  if (ARABIC_INDIC.test(String(obj[k]))) fails.push(name + " has arabic-indic digits: " + k);
});
scan(en, "en strings"); scan(ar, "ar strings");
scan(I.LANGS.ar.redFlags, "ar redFlags");
scan(I.LANGS.ar.groups, "ar groups");
scan(labels.symptoms, "ar symptom labels");
scan(labels.conditions, "ar condition labels");
scan(labels.specialities, "ar speciality labels");

data.symptoms.forEach((s) => {
  if (!labels.symptoms[s.c]) fails.push("no arabic label for symptom " + s.c + " " + s.n);
  if (!(s.g in I.LANGS.ar.groups)) fails.push("no arabic group name for " + s.g);
  if (!(s.g in I.LANGS.en.groups)) fails.push("no english group name for " + s.g);
});
data.conditions.forEach((c) => {
  if (!labels.conditions[c.c]) fails.push("no arabic label for condition " + c.c + " " + c.n);
});
I.SymptomMatchEngine = null;

console.log("i18n: " + Object.keys(en).length + " UI strings, " + data.symptoms.length + " symptoms, " +
  data.conditions.length + " conditions, " + Object.keys(labels.specialities).length + " specialities");
if (fails.length) { console.log(fails.slice(0, 20).join("\n")); console.log("FAIL " + fails.length); process.exit(1); }
console.log("ok");
