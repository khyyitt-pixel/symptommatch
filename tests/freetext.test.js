/* Free-text test: everyday phrasings must reach the right symptom, in both languages, and
   the matcher must never add anything on its own. */
const fs = require("fs");
const path = require("path");
require(path.join(__dirname, "..", "app", "lexicon.js"));
const T = globalThis.SymptomMatchText;

const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "bodhi.json"), "utf8"));
const labels = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "labels.ar.json"), "utf8"));
const lex = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "app", "data", "lexicon.json"), "utf8"));
T.build(data, labels, lex);

const fails = [];
const nameOf = (code) => (data.symptoms.find((s) => s.c === code) || {}).n;
const byName = {};
data.symptoms.forEach((s) => { byName[s.n] = s.c; });
const check = (text, expected) => {
  const res = T.suggest(text);
  const got = res.suggestions.map((s) => nameOf(s.code));
  const missing = expected.filter((e) => got.indexOf(e) < 0);
  if (missing.length) fails.push(JSON.stringify(text) + " -> " + got.join(", ") + " (missing " + missing.join(", ") + ")");
};

/* Arabic, including Egyptian colloquial */
check("وجع في الضهر وحرارة", ["Low back pain", "Fever"]);
check("بطني بتوجعني وترجيع", ["Abdominal pain", "Vomit"]);
check("عندي كحة وبلغم", ["Cough"]);
check("صداع شديد ودوخة", ["Headache", "Dizziness"]);
check("حرارة وكحة والتهاب في الزور", ["Fever", "Cough", "Throat pain"]);
check("حرقة في البول", ["Dysuria"]);
check("هرش في جسمي", ["Itching"]);
check("حاسس بتنميل في ايديا", ["Numbness"]);
check("تعبان ومفيش شهية", ["Fatigue", "Loss of appetite"]);
check("دورتي مش منتظمة", ["Irregular periods"]);

/* English */
check("bad back pain and fever", ["Back pain", "Fever"]);
check("sore throat and runny nose", ["Throat pain", "Catarrhal nasal discharge"]);
check("burning when I pee", ["Dysuria"]);
check("my knee hurts and it is swollen", ["Knee pain"]);
check("heart racing", ["Palpitations"]);
check("i keep throwing up", ["Vomit"]);

/* the interface must never print the phrase lists */
const appSrc = fs.readFileSync(path.join(__dirname, "..", "app", "app.js"), "utf8");
if (/lexicon\.json|colloquial/.test(appSrc) && /sug-terms|terms\.join/.test(appSrc)) fails.push("app.js prints the phrase lists");
if (/state\.selected\.add/.test(appSrc) && /refreshText/.test(appSrc) && /setSymptom\(/.test(appSrc) === false) fails.push("text path bypasses setSymptom");

/* nonsense returns no suggestion rather than a wrong one */
const junk = T.suggest("qqqq zzzz");
if (junk.suggestions.length) fails.push("nonsense produced suggestions: " + junk.suggestions.length);

console.log("freetext: " + (lex && Object.keys(lex).length) + " symptoms with phrase lists");
if (fails.length) { console.log(fails.join("\n")); console.log("FAIL " + fails.length); process.exit(1); }
console.log("ok");
