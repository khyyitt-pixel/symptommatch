/* The large vocabulary has one job: let someone find their symptom, in Arabic or English,
   and say plainly whether the model can use it. These tests hold it to that, and to the
   rule that a term meaning something different is never offered as a match. */
const fs = require("fs");
const path = require("path");
require(path.join(__dirname, "..", "app", "vocab.js"));
const V = globalThis.SymptomMatchVocab;

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "vocab.json"), "utf8"));
const meta = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "vocab-meta.json"), "utf8"));
const bodhi = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "bodhi.json"), "utf8"));
V.buildFromData(data);

const fails = [];
const isArabic = (q) => /[\u0600-\u06FF]/.test(q);
const results = (q) => V.search(q, 6, isArabic(q) ? "ar" : "en");
const names = (q) => results(q).map((t) => t.en);
const symptomOf = (t) => (t.si >= 0 ? bodhi.symptoms[t.si].n : null);

/* 1. Everyday wording, both languages, must reach the scored symptom that means it. */
const everyday = [
  ["fever", "Fever"], ["cough", "Cough"], ["headache", "Headache"], ["vomiting", "Vomit"],
  ["diarrhea", "Diarrhea"], ["nausea", "Nausea"], ["itching", "Itching"], ["chest pain", "Chest pain"],
  ["back pain", "Back pain"], ["sore throat", "Throat pain"], ["dizziness", "Dizziness"],
  ["breathlessness", "Breathlessness"], ["short of breath", "Breathlessness"],
  ["blurred vision", "Blurring of visual image"], ["hearing loss", "Decreased hearing"],
  ["runny nose", "Catarrhal nasal discharge"], ["night sweats", "Night sweats"],
  ["toothache", "Toothache"], ["cramp", "Cramp"], ["bloating", "Abdominal bloating"],
  ["tired", "Fatigue"], ["anxiety", "Anxiety"], ["palpitations", "Palpitations"],
  ["صداع", "Headache"], ["حرارة", "Fever"], ["دوخة", "Dizziness"], ["غثيان", "Nausea"],
  ["إسهال", "Diarrhea"], ["حكة", "Itching"], ["تنميل", "Numbness"],
  ["ألم في الصدر", "Chest pain"], ["كحة", "Cough"], ["تعب", "Fatigue"]
];
everyday.forEach(([q, expected]) => {
  const got = results(q).map(symptomOf);
  if (got.indexOf(expected) < 0) {
    fails.push("'" + q + "' did not reach " + expected + " (got " + (got.filter(Boolean).join(", ") || "nothing scored") + ")");
  }
});

/* 2. A symptom the model cannot score is shown and marked, never quietly mapped. */
const insomnia = results("insomnia");
if (!insomnia.length) fails.push("'insomnia' found nothing at all");
if (!insomnia.some((t) => t.si < 0)) fails.push("'insomnia' should be offered as a term the model does not score");
const rare = results("prelingual sensorineural hearing impairment");
if (!rare.length || rare[0].si >= 0) fails.push("a rare clinical term must be marked as not scored");

/* 3. A term that means something different is not offered: "fever" must not answer with
      hypothermia, and the Arabic for fever must not answer with a fall in temperature. */
names("fever").forEach((n) => {
  const lower = n.toLowerCase();
  ["hypothermia", "decreased", "absence of", "no fever"].forEach((bad) => {
    if (lower.indexOf(bad) >= 0) fails.push("'fever' answered with " + n);
  });
});
results("حرارة").forEach((t) => {
  if (t.ar && t.ar.indexOf("انخفاض") >= 0) fails.push("'حرارة' answered with " + t.ar);
});

/* 4. Every mapping points at a real scored symptom, and one symptom is offered once. */
data.terms.forEach((row) => {
  const si = row[3];
  if (si >= 0 && !bodhi.symptoms[si]) fails.push("mapping points at a symptom that does not exist: " + row[0]);
});
results("pain").forEach((t, i, all) => {
  const seen = all.slice(0, i).map((x) => x.si).filter((x) => x >= 0);
  if (t.si >= 0 && seen.indexOf(t.si) >= 0) fails.push("the same scored symptom was offered twice");
});

/* 5. The counts in the small meta file are the real counts in the big file. */
if (meta.terms !== data.terms.length) fails.push("meta.terms does not match the file");
if (meta.mapped + meta.unscored !== meta.terms) fails.push("mapped + unscored is not the term count");
const arabic = data.terms.filter((r) => r[1]).length;
if (meta.arabic_terms !== arabic) fails.push("meta.arabic_terms does not match the file");
const scored = data.terms.filter((r) => r[3] >= 0).length;
if (meta.mapped !== scored) fails.push("meta.mapped does not match the file");

/* 6. Arabic is shown where it exists, and an English-only name is flagged as such. */
const withArabic = data.terms.find((r) => r[1]);
const withoutArabic = data.terms.find((r) => !r[1]);
const labelFor = (row) => {
  const idx = data.terms.indexOf(row);
  return V.label(V.byIndex(idx), "ar");
};
if (!labelFor(withArabic).text || labelFor(withArabic).englishOnly) fails.push("an Arabic name was not shown for a term that has one");
if (!labelFor(withoutArabic).englishOnly) fails.push("an English-only term was not flagged as English only");

/* 7. The model's own 590 symptoms are all findable in this same vocabulary. */
bodhi.symptoms.forEach((s) => {
  const row = data.terms.find((r) => r[0] === s.n && r[3] >= 0);
  if (!row) fails.push("model symptom missing from the vocabulary: " + s.n);
});

console.log("vocab: " + meta.terms + " terms, " + meta.arabic_terms + " with Arabic, " +
  meta.mapped + " reach a scored symptom, " + meta.unscored + " marked not scored");
if (fails.length) { console.log(fails.slice(0, 20).join("\n")); console.log("FAIL " + fails.length); process.exit(1); }
console.log("ok");
