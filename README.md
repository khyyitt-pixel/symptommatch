# SymptomMatch — an educational symptom-to-condition prototype

A small, end-to-end machine-learning project: pick symptoms in a web app, get the conditions whose pattern matches yours, ranked, with an honest match score.

**It is an educational demo. It is not a diagnosis, not triage, and not medical advice.** It knows 14 conditions, its training data is synthetic, and it says "not enough to go on" instead of guessing when the input is thin or ambiguous. If you tick an emergency warning sign it refuses to rank anything and tells you to get urgent help.

**Try it live:** <https://khyyitt-pixel.github.io/symptommatch/> — the `app/` folder served as static files by GitHub Pages, installable from Chrome as an app on Android.

![The form](docs/screenshot-form.png)
![The results](docs/screenshot-results.png)

## Why it exists

A portfolio project for a junior AI/ML role that shows the parts that actually matter: a documented data source, a clean train/validation/test split, a model that can be explained, a real abstain rule, a working interface, and a privacy story you can verify by reading the code.

## What it does

1. You enter age and sex, and tick symptoms from a searchable list of 96 yes/no questions.
2. A multinomial logistic regression, trained in Python and exported as JSON, scores 14 common conditions **in the browser**. Nothing is sent anywhere.
3. The screen leads with the model's **closest match** for the example and its **match score out of 100** (how closely the pattern fits that condition in the training data, not the chance anyone has it), then the other possibilities, then what the numbers mean.
4. You can also **type symptoms in your own words** ("bad back pain and fever", "وجع في الضهر وحرارة", "ضهري بيوجعني وترجيع"). A small offline lexicon maps everyday English and Egyptian/MSA Arabic phrasings onto the model's own 96 symptom codes and offers what it recognised as a suggestion you tap; nothing is added on its own, and the typed text never reaches the scoring, the warning gate or the abstain rule. When nothing is recognised it shows the closest symptoms instead of a dead end.
5. It abstains in three cases: fewer than 2 symptoms, best score under 30/100, or the top two within 5 points of each other.
6. Emergency warning signs short-circuit everything: no ranking, urgent-care guidance instead.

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
- **iPhone/iPad:** Safari has no install prompt for websites; use Share → *Add to Home Screen*. Chrome and Firefox on iOS cannot install web apps.
- **Firefox:** does not install web apps on desktop or Android.

This is a web app installed from the browser, **not** a native app in the App Store or Google Play. The in-app Install button uses the browser's real install prompt when the browser offers one, and otherwise shows these instructions rather than pretending.

**Installing on a phone needs HTTPS.** The published link above is HTTPS, so Chrome on Android offers **Install app** straight from it. If you would rather keep it off the public internet, a private free route from a Windows laptop to an Android phone — Tailscale Serve, tailnet-only — is written up step by step in [docs/INSTALL-PHONE.md](docs/INSTALL-PHONE.md), including what stays working offline.

## How it is built

```
DDXPlus (figshare, CC BY 4.0)
        │  src/download_data.py
        ▼
data/raw/*  ──src/prepare_data.py──►  data/prepared.pkl   (14 conditions, 96 binary symptoms)
                                          │
                                   src/train.py
                                          ├──► models/metrics.json     (evaluation)
                                          ├──► tests/parity.json       (Python-vs-browser fixtures)
                                          └──► app/model.json          (weights + vocabulary, ~27 KB)
                                                   │
                                            app/engine.js  (softmax + abstain + red flags)
                                                   │
                                              app/app.js   (UI)
```

Reproduce it:

```bash
pip install -r requirements.txt
python src/download_data.py          # ~180 MB from figshare into data/raw
python src/prepare_data.py           # -> data/prepared.pkl
python src/train.py                  # -> app/model.json, models/metrics.json
node tests/parity.test.js            # browser engine must match Python to 1e-6
node tests/i18n.test.js              # both languages carry the same strings
python tests/test_model_json.py      # sanity checks on the exported weights
```

`src/train.py --compare-hgb` also fits gradient boosting for the comparison in the table below (slower).

## Data

**DDXPlus (English release, v2)** — 1.3M synthetic patients, 49 pathologies, 223 evidences. Published in the NeurIPS 2022 Datasets and Benchmarks track. Licence **CC BY 4.0**. DOI [10.6084/m9.figshare.22687585](https://doi.org/10.6084/m9.figshare.22687585).

The patients are **synthetic**: generated from a medical knowledge base and a rule-based system, not collected from real people. That is why this project can be public at all, and also why its accuracy numbers say nothing about real patients.

What this prototype keeps:

- **14 conditions:** common cold, viral sore throat, flu, laryngitis, acute sinusitis, allergic sinusitis, middle-ear infection, bronchitis, pneumonia, asthma flare-up, COPD flare-up, acid reflux, anemia, cluster headache.
- **96 binary symptom questions** (the dataset's yes/no, non-antecedent evidences), plus age and sex.
- The 113 antecedent questions (smoking, chronic disease history, etc.) are **not** used, because the app only asks about current symptoms.

**Why not a Kaggle dataset?** The popular Kaggle "Disease Symptom Prediction" files are republished copies with no clear provenance: the original upload shows no licence, and copies of the same rows claim CC BY-SA 4.0 and Apache 2.0. A Kaggle mirror of DDXPlus exists too, with no description and a CC0 label that contradicts the upstream CC BY 4.0. Neither is a licence you can put your name behind, so the training source of record is the figshare release.

## Evaluation (honest version)

Official test split, restricted to these 14 conditions, 56,325 synthetic patients. The model was chosen on the validation split; the test split was touched once.

| Model | Top-1 | Top-3 | Macro-F1 | Log loss |
|---|---|---|---|---|
| Logistic regression (shipped) | **91.8%** | **99.7%** | 0.915 | 0.174 |
| Gradient boosting (comparison) | 92.5% | 99.7% | 0.920 | 0.166 |

Gradient boosting is about 0.7 points better. Logistic regression ships because its weights can be exported to a 27 KB JSON file and read by the browser with no server, and because every prediction can be explained by the symptoms that pushed it. That trade is deliberate and worth being able to defend in an interview.

**Abstain behaviour** (same test split): the app declines on 3.4% of cases, where the top two scores are within 5 points or the best score is under 30/100. On the 96.6% it answers, top-1 accuracy is 93.3%; on the cases it declines, it would have been right about half the time. That is the point of abstaining.

**What these numbers are not.** They come from synthetic patients drawn from the same generator as the training data. Real patients are messier: symptoms are described, not ticked, and the base rates differ. No real-world accuracy is claimed or measured here. Per-condition recall ranges from about 0.64 (middle-ear infection) to 1.00 (anemia, cluster headache, allergic sinusitis).

## Safety design

- **No diagnosis, no treatment.** The app never names a treatment, dose or test, and every result screen says a clinician diagnoses.
- **Emergency gate.** 14 warning signs (chest pain with sweating, stroke signs, severe breathlessness, fainting, seizure, heavy bleeding, stiff neck with fever and rash, anaphylaxis, self-harm thoughts, rigid abdomen, vomiting blood, thunderclap headache, infant under 3 months with fever, pregnancy bleeding). Any one of them suppresses the ranking completely.
- **Abstain before guessing.** Thin or ambiguous input gets "not enough to go on", not a low-confidence list.
- **Match score, not probability.** The number is labelled as a score out of 100 everywhere it appears, because the training set's class balance is artificial and a softmax over it is not a person's risk.
- **Bounded scope, stated.** 14 conditions, symptoms only, English only, adults and children mixed.

## Languages

The interface ships in **English and Arabic**, switched with the button in the header. Switching keeps the case you built: symptoms, age, sex, the warning-sign answer and the current screen all survive the change, and the document's `lang` and `dir` attributes flip with it.

What is translated: every screen, the search, all 96 symptom labels, the 12 body-area group names, all 14 condition names and descriptions, the 14 warning signs, the result labels, the abstain text, the install and help text, and the limitations in the about sheet.

What is not: the model. It reads symptom codes and two numbers, so the language on screen does not change a single score. The model does not read free text in any language, and it was trained on English-coded data. **Localising the interface is not the same as supporting other languages in the model.**

The Arabic text is a working translation, not a clinically reviewed one; the app says so in the about sheet and the English wording is the reference if they differ.

Numbers stay in Latin digits in both languages, including the score, the selected count and the percentages. Arabic-Indic digits were tried first and dropped: at phone size ٥ reads as a zero, and a count that looks wrong is worse than a typographic mismatch.

Adding a language is a data change, not a code change: add a dictionary to `app/i18n.js` (`strings`, `symptoms` keyed by the DDXPlus evidence code, `groups`, `conditions`, `redFlags`), and it appears in the toggle. A missing key falls back to English rather than breaking the page. `tests/ui_probe.py` checks the `lang`/`dir` switch, that state survives it, Arabic search, and the Arabic warning gate.

## Privacy

No accounts, no analytics, no cookies, no storage, no network calls after the page loads. The model runs in the browser and the symptom list lives in memory until the tab closes. You can confirm all of that by reading `app/app.js` and `app/engine.js`: there is no `fetch` to any server and no `localStorage`.

## Files

| Path | What it is |
|---|---|
| `app/index.html` | Markup for the three steps and the result views |
| `app/styles.css` | All styling, mobile-first, no framework |
| `app/engine.js` | Scoring, abstain rule, red flags. Pure functions, no DOM |
| `app/app.js` | UI wiring, search, examples, install flow, language switching |
| `app/i18n.js` | Every display string and translated label; model features stay in `model.json` |
| `app/model.json` | Exported weights, symptom vocabulary, condition text, metrics |
| `app/sw.js`, `app/manifest.webmanifest`, `app/icons/` | What makes it installable |
| `src/labels.py` | The 96 plain-language labels, their body-area groups, condition text |
| `src/download_data.py` | Fetches the dataset |
| `src/prepare_data.py` | Parses raw CSVs into the training frame |
| `src/train.py` | Trains, evaluates, exports |
| `tests/parity.test.js` | Proves the browser reproduces the Python model |
| `tests/i18n.test.js` | Both dictionaries have the same keys, no Arabic-Indic digits, every symptom and condition translated |
| `tests/ui_probe.py` | Bilingual end-to-end run in a headless browser, with screenshots |
| `docs/INSTALL-PHONE.md` | The private HTTPS route for installing it on an Android phone |
| `tests/test_model_json.py` | Sanity checks on the exported model |
| `notebook/symptommatch_kaggle.ipynb` | The same pipeline as a Kaggle notebook |

**Suggested reading order to understand the code:** `engine.js` (the whole decision logic is ~120 lines) → `app.js` (how the UI drives it) → `i18n.js` (the strings, and how a language is added) → `src/train.py` (how the weights were made) → `src/prepare_data.py` → `app/sw.js`.

## Running it on Kaggle

`notebook/symptommatch_kaggle.ipynb` is written to run on Kaggle with internet enabled: it downloads DDXPlus from figshare, prepares the data, trains, evaluates, and writes `model.json` you can download from the notebook output. It does not depend on a Kaggle dataset, because no suitably licensed one exists. Nothing has been published to Kaggle; the notebook is a reproducible artefact you can upload or fork yourself.

## Licence

Code MIT. Dataset CC BY 4.0, attribution required: Fansi Tchango, Goel, Wen, Martel and Ghosn, *DDXPlus: A New Dataset for Automatic Medical Diagnosis*, NeurIPS 2022 Datasets and Benchmarks.

## Citation

```bibtex
@inproceedings{tchango2022ddxplus,
  title={DDXPlus: A New Dataset for Automatic Medical Diagnosis},
  author={Fansi Tchango, Arsene and Goel, Rishab and Wen, Zhi and Martel, Julien and Ghosn, Joumana},
  booktitle={Thirty-sixth Conference on Neural Information Processing Systems Datasets and Benchmarks Track},
  year={2022}
}
```
