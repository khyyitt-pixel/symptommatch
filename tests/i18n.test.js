/* i18n test: both dictionaries must carry the same UI keys, and no display number
   may use Arabic-Indic digits (5 reads as a zero on a phone). */
const fs = require("fs");
const path = require("path");
require(path.join(__dirname, "..", "app", "i18n.js"));
const I = globalThis.SymptomMatchI18N;

const fails = [];
const en = I.LANGS.en.strings, ar = I.LANGS.ar.strings;
const enKeys = Object.keys(en).sort(), arKeys = Object.keys(ar).sort();
enKeys.forEach((k) => { if (!(k in ar)) fails.push("missing in ar: " + k); });
arKeys.forEach((k) => { if (!(k in en)) fails.push("missing in en: " + k); });
enKeys.forEach((k) => { if (!String(en[k]).trim()) fails.push("empty en: " + k); });
arKeys.forEach((k) => { if (!String(ar[k]).trim()) fails.push("empty ar: " + k); });

const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/;
const scan = (dict, name) => Object.keys(dict).forEach((k) => {
  if (ARABIC_INDIC.test(String(dict[k]))) fails.push(name + " has arabic-indic digits: " + k);
});
scan(en, "en strings"); scan(ar, "ar strings");
scan(I.LANGS.ar.redFlags, "ar redFlags");
scan(I.LANGS.ar.symptoms, "ar symptoms");
scan(I.LANGS.ar.groups, "ar groups");
Object.keys(I.LANGS.ar.conditions).forEach((k) => {
  I.LANGS.ar.conditions[k].forEach((v, i) => { if (ARABIC_INDIC.test(v)) fails.push("ar condition digits: " + k + "[" + i + "]"); });
});

const model = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "model.json"), "utf8"));
model.symptoms.forEach((s) => {
  if (!I.LANGS.ar.symptoms[s.code]) fails.push("no arabic label for symptom " + s.code);
});
model.conditions.forEach((c) => {
  if (!I.LANGS.ar.conditions[c.key]) fails.push("no arabic label for condition " + c.key);
});
const enFlags = I.LANGS.en.redFlags, arFlags = I.LANGS.ar.redFlags;
Object.keys(enFlags).forEach((k) => { if (!arFlags[k]) fails.push("no arabic warning sign " + k); });

// every {placeholder} in the English string must also be in the Arabic one
enKeys.forEach((k) => {
  const holes = (s) => (String(s).match(/\{[a-z0-9]+\}/gi) || []).sort().join(",");
  if (holes(en[k]) !== holes(ar[k])) fails.push("placeholder mismatch: " + k + " en=" + holes(en[k]) + " ar=" + holes(ar[k]));
});

console.log("ui strings:", enKeys.length, "en /", arKeys.length, "ar; arabic symptoms:",
  Object.keys(I.LANGS.ar.symptoms).length, "; failures:", fails.length);
fails.forEach((f) => console.log(" -", f));
process.exit(fails.length ? 1 : 0);
