# SymptomMatch — an educational symptom-to-condition prototype

A small, end-to-end project: pick symptoms in a web app, get the conditions whose pattern matches them, ranked, with an honest match score. Everything runs in the browser, offline, with no server and no account.

**It is an educational demo. It is not a diagnosis, not triage, and not medical advice.** It knows 555 conditions, it says "not enough to go on" instead of guessing when the input is thin or ambiguous, and if you tick an emergency warning sign it refuses to rank anything and tells you to get urgent help.

**Try it live:** <https://khyyitt-pixel.github.io/symptommatch/> — the `app/` folder served as static files by GitHub Pages, installable from Chrome as an app on Android.

![The form](docs/screenshot-form.png)
![The results](docs/screenshot-results.png)

## Why it exists

A portfolio project for a junior AI/ML role that shows the parts that actually matter: a documented data source, a model whose every number can be traced, a real abstain rule, a working interface in two languages, and a privacy story you can verify by reading the code.

## What it does

1. You enter age and sex, and pick symptoms from a searchable list.
2. A naive-Bayes score over the **BODHI-S knowledge graph** ranks 555 conditions **in the browser**. Nothing is sent anywhere.
3. The screen leads with the **closest match** for the example and its **match score out of 100** (how closely the pattern fits that condition in the graph, not the chance anyone has it), then the other possibilities, then what the numbers mean.
4. You can **type symptoms in your own words**, in English, Modern Standard Arabic or Egyptian Arabic ("bad back pain and fever", "وجع في الضهر وحرارة", "بطني بتوجعني وترجيج"). Two offline matchers run: a hand-written phrase list for everyday wording, and a large vocabulary of 20,441 symptom terms. Both only ever offer suggestions you tap; what you type never reaches the scoring, the warning step or the abstain rule.
5. **Every suggestion says whether the model can use it.** A term that means one of the model's own symptoms is offered as that symptom ("counts as: fever"). A term the model has no symptom for is shown with "not used by the model", kept in its own list, and never counted in a score. It is never mapped onto a different symptom to fill the gap.
6. It abstains in three cases: fewer than 2 scored symptoms, best score under 30/100, or the top two within 5 points of each other.
7. Emergency warning signs short-circuit everything: no ranking, urgent-care guidance instead.

## Quick start (local)

```bash
cd app
python3 -m http.server 8137
# open http://localhost:8137
```

Any static file server works. Opening `index.html` from the file system does not, because the browser blocks `fetch` and service workers on `file://`.

## Install it as an app (PWA)

The app is a Progressive Web App: a manifest, a service worker, and icons. Once it is served over **https or localhost**, Chrome and Edge offer to install it, and it then opens full screen and works offline.

- **Android Chrome:** menu (three dots) → *Install app*.
- **Desktop Chrome/Edge:** install icon at the right end of the address bar.
- **iPhone/iPad:** Safari has no install prompt for websites; use Share → *Add to Home Screen*.
- **Firefox:** does not install web apps on desktop or Android.

**Installing on a phone needs HTTPS.** The published link above is HTTPS, so Chrome on Android offers **Install app** straight from it. A private free route from a Windows laptop to an Android phone (Tailscale Serve, tailnet-only) is written up in [docs/INSTALL-PHONE.md](docs/INSTALL-PHONE.md).

## How it is built

```
BODHI-S clinical knowledge graph (Eka Care, CC-BY-NC-4.0)
        │  data/bodhi/*.csv
        ▼
src/build_bodhi.py ──► app/data/bodhi.json      (555 conditions, 590 symptoms, 4,837 links)
        │              app/data/labels.ar.json  (Arabic names, keyed by SNOMED code)
        ▼
src/selfcheck.py  ──► app/data/metrics.json     (self-consistency numbers)
        │             tests/parity.json         (Python-vs-browser fixtures)

Human Phenotype Ontology release 2026-12-09 + its official Arabic translation
        │  data/hpo/hp.obo, data/hpo/hp-ar.babelon.tsv   (downloaded by the script, not committed)
        ▼
src/build_vocab.py ──► app/data/vocab.json      (20,441 search terms, loaded on first search)
                       app/data/vocab-meta.json (the counts and the release version, ~600 bytes)
```

Reproduce it:

```bash
python3 src/build_bodhi.py      # -> app/data/bodhi.json, app/data/labels.ar.json
python3 src/selfcheck.py        # -> app/data/metrics.json, tests/parity.json
python3 src/build_vocab.py      # -> app/data/vocab.json, app/data/vocab-meta.json (downloads HPO once)
node tests/parity.test.js       # browser engine must match the Python scorer to 1e-6
node tests/scoring.test.js      # a known case lands on the expected condition
node tests/i18n.test.js         # both languages carry the same strings, every name translated
node tests/freetext.test.js     # everyday phrasings reach the right symptom, both languages
node tests/vocab.test.js        # the large vocabulary finds, marks and refuses correctly
node tests/safety.test.js       # unmapped symptoms never score; a warning sign always wins
```

## Data

**BODHI-S** — a clinical condition/symptom knowledge graph published by Eka Care ([dataset](https://huggingface.co/datasets/ekacare/BODHI-S), [code](https://github.com/eka-care/BODHI)), licence **CC-BY-NC-4.0**: free for non-commercial use with attribution. The app keeps 555 of its conditions and 590 of its symptoms, with the graph's own likelihood tags (zero, rare, low, medium, high, very high) turned into P(symptom | condition). Each symptom also carries its presentation variants ("radiate to jaw", "severity severe") and a triage tag.

**Arabic names** for the 590 symptoms, the 555 conditions and the specialities come from `data/ar/*.json`. They are a working translation, not a clinically reviewed one; the app says so in the About sheet.

**The symptom vocabulary** is the [Human Phenotype Ontology](https://hpo.jax.org), release **2026-12-09** (`hp.obo`, 20,606 terms, 19,999 live), with the project's official **Arabic translation** (`hp-ar.babelon.tsv`). HPO's licence allows free use on three conditions, all met here: the HPO Consortium is credited, the release version is stated wherever the vocabulary appears (footer and About sheet), and no HPO file is altered or redistributed — `src/build_vocab.py` reads the release and writes our own search table.

What that gives the search:

| | Count |
|---|---|
| Search terms in `vocab.json` | 20,441 (the model's own 590 + 19,851 HPO terms) |
| Extra English search strings (synonyms, old names) | 9,484 |
| Terms with an Arabic name | 19,322 |
| Terms that reach a symptom the model scores | 727 (the 590 themselves + 137 HPO terms) |
| Terms marked "not used by the model" | 19,714 |
| `vocab.json` | 2.4 MB raw, **470 KB gzipped**, loaded on first search |
| Everything else the app loads | **113 KB gzipped** |

**How a term is mapped, and what is refused.** Mapping is deliberately strict, because a wrong mapping would silently change a score:

- the HPO term's name is word for word a BODHI-S symptom, or
- one of its exact synonyms is, or
- the same words in another form ("Vomiting" / "Vomit"), or
- the scored symptom's words are all in the term and every extra word only narrows it ("Chronic diarrhea" → diarrhea), or
- a hand-checked pair where the words differ but the finding is the same ("Dyspnea" → breathlessness). The list is in `data/vocab-overrides.json`, each entry with the reason.

Anything else stays unmapped and the app says so. A term whose name needs a meaning-changing word the person did not type ("decreased", "absent", "انخفاض") is kept out of the results entirely, so typing "fever" cannot answer with "hypothermia".

## Evaluation (honest version)

The graph is checked against itself: `src/selfcheck.py` samples symptom presentations from each condition's own links and asks the scorer to recover the condition. 1,665 simulated cases:

| | Result |
|---|---|
| Top-1 | 68.7% |
| Top-3 | 88.5% |
| Cases it answers (does not abstain) | 78.6% |

**What these numbers are not.** They measure how consistent the knowledge graph is with itself. They are not clinical accuracy and they say nothing about real patients: real people describe symptoms, they do not tick them, and base rates differ. The app labels them that way wherever they appear.

## Safety design

- **No diagnosis, no treatment.** The app never names a treatment, dose or test, and every result screen says a clinician diagnoses.
- **Emergency gate.** 14 warning signs (chest pain with sweating, stroke signs, severe breathlessness, fainting, seizure, heavy bleeding, stiff neck with fever and rash, anaphylaxis, self-harm thoughts, rigid abdomen, vomiting blood, thunderclap headache, infant under 3 months with fever, pregnancy bleeding). Any one of them suppresses the ranking completely. A warning sign wins over any symptom list.
- **Symptoms the graph tags as emergency** stop the ranking too.
- **Abstain before guessing.** Thin or ambiguous input gets "not enough to go on", not a low-confidence list.
- **Nothing is scored that the model cannot score.** An unmapped symptom is shown, marked, and kept out of the score; the results screen names it so nobody thinks it counted.
- **Match score, not probability.** The number is labelled as a score out of 100 everywhere it appears.
- **Bounded scope, stated.** 555 conditions, symptoms only.

## Languages

The interface ships in **English and Arabic**, switched with the button in the header. Switching keeps the case you built: symptoms, age, sex, the warning-sign answer and the current screen all survive the change, and the document's `lang` and `dir` attributes flip with it.

What is translated: every screen, the search, all 590 symptom labels, the body-area group names, all 555 condition names, the 14 warning signs, the result labels, the abstain text, the install and help text, and the limitations in the About sheet. The search understands both languages whichever one the interface is in.

What is not: the model. It reads symptom codes and two numbers, so the language on screen does not change a single score. **Localising the interface is not the same as supporting other languages in the model.**

Vocabulary terms have Arabic names where the HPO translation has them (19,322 of 20,441). Where only an English name exists, the row says "English name only" instead of showing a machine translation.

Numbers stay in Latin digits in both languages. Arabic-Indic digits were tried and dropped: at phone size ٥ reads as a zero.

## Privacy

No accounts, no analytics, no cookies, no storage. The page runs offline after the first load and the answers stay in memory until you close it. You can confirm all of that by reading `app/app.js`, `app/engine.js`, `app/lexicon.js` and `app/vocab.js`: there is no `fetch` to any server and no `localStorage`.

## Files

| Path | What it is |
|---|---|
| `app/index.html` | Markup for the three steps and the result views |
| `app/styles.css` | All styling, mobile-first, no framework |
| `app/engine.js` | Scoring, abstain rule, red flags. Pure functions, no DOM |
| `app/app.js` | UI wiring, search, examples, install flow, language switching |
| `app/lexicon.js` | Everyday-phrase matcher (English, MSA, Egyptian Arabic) |
| `app/vocab.js` | The large vocabulary: search, mapping labels, the "not scored" rule |
| `app/i18n.js` | Every display string; model features stay in the data files |
| `app/data/bodhi.json` | The knowledge graph the browser scores |
| `app/data/vocab.json` | 20,441 search terms, loaded on first search |
| `app/data/vocab-meta.json` | The vocabulary counts and the HPO release version |
| `app/sw.js`, `app/manifest.webmanifest`, `app/icons/` | What makes it installable |
| `src/build_bodhi.py` | Builds the browser data from the graph CSVs and the Arabic labels |
| `src/score_reference.py` | The same arithmetic in Python, for parity |
| `src/selfcheck.py` | Simulated presentations, metrics, parity fixtures |
| `src/build_vocab.py` | Builds the vocabulary and the mappings from HPO |
| `data/vocab-overrides.json` | The hand-checked mappings, each with its reason |
| `tests/*.test.js` | Parity, scoring, i18n, free text, vocabulary, safety |

**Suggested reading order to understand the code:** `engine.js` (the whole decision logic) → `app.js` (how the UI drives it) → `vocab.js` (how a typed symptom becomes a scored one, or is refused) → `lexicon.js` → `src/build_vocab.py` (what gets mapped and why) → `src/build_bodhi.py`.

## Licence

Code MIT. BODHI-S data CC-BY-NC-4.0, attribution: Eka Care, *BODHI* (<https://github.com/eka-care/BODHI>). If this ever earns money, the graph has to be replaced or licensed.

Human Phenotype Ontology, release 2026-12-09, used with attribution to the HPO Consortium and the release version stated, without altering HPO files. This service/product uses the Human Phenotype Ontology (2026-12-09). Find out more at <http://www.human-phenotype-ontology.org>.

## Citations

Köhler S, et al. *The Human Phenotype Ontology in 2024*. Nucleic Acids Research (2024). doi:10.1093/nar/gkae1010
