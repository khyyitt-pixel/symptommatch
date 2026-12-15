# BODHI-S source files

These CSVs are the symptom side of **BODHI-S**, the condition-symptom knowledge graph
published by Eka Care:

- Dataset: <https://huggingface.co/datasets/ekacare/BODHI-S>
- All formats (CSV, Neo4j, RDF, PyG): <https://github.com/eka-care/BODHI>
- Licence: **CC-BY-NC-4.0** — non-commercial use only, with attribution.

| File | Rows | What it holds |
|---|---|---|
| `nodes_condition.csv` | 779 | conditions with triage level, overall likelihood, sex and age-cohort likelihoods |
| `nodes_symptom.csv` | 4037 | symptom presentation variants (590 distinct SNOMED root concepts) with triage level |
| `nodes_speciality.csv` | 39 | specialities |
| `edges_present_in.csv` | 10352 | symptom → condition links with `likelihood_symptom_given_condition`, `likelihood_condition_given_symptom`, strong-predictor flag |
| `edges_treated_by.csv` | 1558 | condition → speciality links |

`src/download_bodhi.py` re-fetches them; `src/build_bodhi.py` turns them into
`app/data/bodhi.json` and `app/data/labels.ar.json`.
