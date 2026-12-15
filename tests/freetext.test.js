/* Free-text test: everyday phrasings must reach the right symptom code, in both
   languages, without ever adding anything on its own. */
const fs = require("fs");
const path = require("path");
require(path.join(__dirname, "..", "app", "lexicon.js"));
const T = globalThis.SymptomMatchText;

const model = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "model.json"), "utf8"));
const codes = model.symptoms.map((s) => s.code);
const fails = [];
const fail = (m) => fails.push(m);

const suggest = (text) => T.suggest(text);
const got = (text) => suggest(text).suggestions.map((s) => s.code);

/* ---------- structure: all 96 symptoms, several ways to say each ---------- */
const lexCodes = Object.keys(T.LEXICON);
codes.forEach((code) => {
  const e = T.LEXICON[code];
  if (!e) return fail("no lexicon entry for " + code);
  if (!e.ar || e.ar.length < 3) fail("fewer than 3 arabic phrasings for " + code);
  if (!e.en || e.en.length < 3) fail("fewer than 3 english phrasings for " + code);
});
lexCodes.forEach((code) => { if (codes.indexOf(code) < 0) fail("lexicon code not in the model: " + code); });
const phraseCount = lexCodes.reduce((n, c) => n + T.LEXICON[c].ar.length + T.LEXICON[c].en.length, 0);

/* ---------- the interface must never print the synonym lists ---------- */
const appSrc = fs.readFileSync(path.join(__dirname, "..", "app", "app.js"), "utf8");
if (/LEXICON/.test(appSrc)) fail("app.js reaches into the lexicon; the UI must only show matched symptom labels");

/* ---------- arabic, including egyptian colloquial ---------- */
const arCases = [
  ["وجع في الظهر شديد", ["E_53"]],
  ["ضهري بيوجعني من امبارح", ["E_53"]],
  ["عندى وجع فى الضهر", ["E_53"]],
  ["حرارة وكحة", ["E_91", "E_201"]],
  ["سخونية عالية", ["E_91"]],
  ["زوري بيوجعني", ["E_97"]],
  ["حلقي ملتهب", ["E_97"]],
  ["بكح وبلغم اخضر", ["E_201"]],
  ["ضيق نفس ونهجان", ["E_66"]],
  ["مش قادر اتنفس", ["E_66"]],
  ["دوخة وصداع", ["E_82", "E_53"]],
  ["ترجيع واسهال", ["E_211", "E_51"]],
  ["قشعريرة وحرارة", ["E_94", "E_91"]],
  ["مناخيري مسدودة", ["E_181"]],
  ["حرقة في المعدة", ["E_173"]],
  ["تنميل في رجلي", ["E_93"]],
  ["عيني بتحكني", ["E_170"]],
  ["بطني منتفخة", ["E_30"]],
  ["بصحي مختنق", ["E_67"]],
  ["قلبي بيدق بسرعة", ["E_155"]],
  ["تعبان و جسمي مكسر", ["E_175", "E_144"]],
  ["حاسس بخنقة", ["E_75"]],
  ["كلامي متلخبط", ["E_63"]],
  ["رقبتي متيبسة", ["E_192"]],
  ["مفيش شهية", ["E_161"]],
  ["وزني بينزل", ["E_162"]],
  ["كحة ببلغم اصفر من اسبوع", ["E_77"]],
  ["حاسس اني هغمى", ["E_82"]],
  ["وجع في الضرس", ["E_53"]]
];
arCases.forEach(([text, want]) => {
  const have = got(text);
  want.forEach((code) => { if (have.indexOf(code) < 0) fail("ar: " + text + " -> " + have.join(",") + " (wanted " + code + ")"); });
});

/* ---------- english ---------- */
const enCases = [
  ["my back hurts and I have a fever", ["E_53", "E_91"]],
  ["my chest hurts when I breathe", ["E_220"]],
  ["I have a runny nose and a sore throat", ["E_181", "E_97"]],
  ["I keep coughing at night", ["E_201"]],
  ["I feel dizzy", ["E_82"]],
  ["vomiting and diarrhea", ["E_211", "E_51"]],
  ["blurred double vision", ["E_52"]],
  ["my eyes are red", ["E_74"]],
  ["heartburn after eating", ["E_173"]],
  ["I cannot swallow", ["E_65"]],
  ["stiff neck and fever", ["E_192", "E_91"]],
  ["I feel like throwing up", ["E_211"]]
];
enCases.forEach(([text, want]) => {
  const have = got(text);
  want.forEach((code) => { if (have.indexOf(code) < 0) fail("en: " + text + " -> " + have.join(",") + " (wanted " + code + ")"); });
});

/* ---------- spelling variants must reach the same code ---------- */
const variants = [
  ["حرارة", "حراره", "الحرارة", "حَرَارَة"],
  ["ألم", "الم", "الألم", "آلام"],
  ["ضهري", "ضهرى", "الضهر", "الظهر"],
  ["كحة", "كحه", "الكحة"],
  ["إسهال", "اسهال", "الإسهال"]
];
variants.forEach((group) => {
  const first = got(group[0]).join(",");
  if (!first) fail("variant group has no match: " + group[0]);
  group.forEach((v) => { if (got(v).join(",") !== first) fail("variant mismatch: " + v + " -> " + got(v).join(",") + " vs " + group[0] + " -> " + first); });
});

/* ---------- negation must not suggest what the person says they do not have ---------- */
["مش عندي حرارة", "مفيش حرارة", "من غير كحة", "I have no fever", "no cough"].forEach((text) => {
  const res = suggest(text);
  const bad = res.suggestions.filter((s) => s.code === "E_91" || s.code === "E_201");
  if (bad.length) fail("negation ignored: " + text + " -> " + res.suggestions.map((s) => s.code).join(","));
});
const mixed = got("عندي كحة بس مفيش حرارة");
if (mixed.indexOf("E_201") < 0) fail("negation swallowed the positive symptom: " + mixed.join(","));
if (mixed.indexOf("E_91") >= 0) fail("negated symptom still suggested: " + mixed.join(","));

/* ---------- never a dead end, never a silent add ---------- */
const vague = suggest("حاجة غريبة مش فاهمها");
if (vague.kind !== "near" || !vague.suggestions.length) fail("vague text did not fall back to nearest symptoms");
const vagueEn = suggest("something feels off and I do not know why");
if (vagueEn.suggestions.length > 3) fail("nearest fallback returned too many suggestions");
if (suggest("").suggestions.length) fail("empty text produced suggestions");

/* suggestions carry the person's own words, and a code the model knows */
suggest("وجع في الظهر شديد").suggestions.forEach((s) => {
  if (codes.indexOf(s.code) < 0) fail("suggestion outside the model: " + s.code);
  if (!s.terms.length) fail("suggestion without the words it understood: " + s.code);
});

/* pure: same input twice, nothing remembered between calls */
const a = JSON.stringify(suggest("حرارة وكحة وضيق نفس"));
const b = JSON.stringify(suggest("حرارة وكحة وضيق نفس"));
if (a !== b) fail("suggest() is not deterministic");

/* capped */
const many = suggest("حرارة وكحة وضيق نفس وصداع وترجيع واسهال ودوخة وتنميل");
if (many.suggestions.length > T.MAX_SUGGESTIONS) fail("more than " + T.MAX_SUGGESTIONS + " suggestions");

/* ---------- the warning pointer is a pointer, not a decision ---------- */
if (!T.mentionsWarning("ألم شديد في الصدر")) fail("chest pain did not raise the warning pointer");
if (!T.mentionsWarning("ضيق نفس شديد")) fail("breathlessness did not raise the warning pointer");
if (!T.mentionsWarning("I cannot breathe")) fail("english breathlessness did not raise the warning pointer");
if (T.mentionsWarning("وجع في الظهر")) fail("back pain raised the warning pointer");

console.log("phrases:", phraseCount, "codes:", lexCodes.length, "ar cases:", arCases.length, "en cases:", enCases.length, "failures:", fails.length);
fails.forEach((f) => console.log(" -", f));
process.exit(fails.length ? 1 : 0);
