#!/usr/bin/env python3
"""Build the browser data files from BODHI-S (Eka Care) plus the Arabic labels.

Inputs (see data/bodhi/README.md for where they come from):
  data/bodhi/nodes_condition.csv
  data/bodhi/nodes_symptom.csv
  data/bodhi/nodes_speciality.csv
  data/bodhi/edges_present_in.csv
  data/bodhi/edges_treated_by.csv
  data/ar/symptoms_*.json   {"English name": "الاسم العربي"}
  data/ar/conditions_*.json
  data/ar/specialities.json

Outputs:
  app/data/bodhi.json      compact model data the browser loads and scores on
  app/data/labels.ar.json  Arabic labels keyed by SNOMED code
"""
import csv, json, glob, os, collections, datetime, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from groups import group_of, GROUP_ORDER

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
B = os.path.join(ROOT, "data", "bodhi")
OUT = os.path.join(ROOT, "app", "data")

# likelihood categories -> P(symptom present | condition)
P = {"zero": 0.004, "rare": 0.05, "low": 0.18, "medium": 0.40, "high": 0.65, "very_high": 0.90}
CODE = {"zero": 0, "rare": 1, "low": 2, "medium": 3, "high": 4, "very_high": 5}
# overall_likelihood -> relative prior weight
PRIOR = {"rare": 0.4, "low": 1.0, "medium": 2.0, "high": 4.0, "very_high": 8.0}


def norm_like(v, default="medium"):
    v = (v or "").strip().lower()
    return v if v in P else default


def load_ar(pattern):
    out = {}
    for f in sorted(glob.glob(os.path.join(ROOT, pattern))):
        part = json.load(open(f, encoding="utf-8"))
        clash = [k for k in part if k in out]
        if clash:
            raise SystemExit("duplicate Arabic key in %s: %s" % (f, clash[:3]))
        out.update(part)
    return out


def variant_suffix(name, root):
    """'Chest pain <radiate> to jaw' -> 'radiate to jaw'; the root name is already searchable."""
    s = name.replace("<", " ").replace(">", " ")
    s = " ".join(s.split())
    if s.lower().startswith(root.lower()):
        s = s[len(root):].strip()
    return s


def main():
    cond = list(csv.DictReader(open(os.path.join(B, "nodes_condition.csv"), encoding="utf-8")))
    sym = list(csv.DictReader(open(os.path.join(B, "nodes_symptom.csv"), encoding="utf-8")))
    spec = {r["id"]: r["name"] for r in csv.DictReader(open(os.path.join(B, "nodes_speciality.csv"), encoding="utf-8"))}
    edges = list(csv.DictReader(open(os.path.join(B, "edges_present_in.csv"), encoding="utf-8")))
    treat = list(csv.DictReader(open(os.path.join(B, "edges_treated_by.csv"), encoding="utf-8")))

    ar_sym = load_ar("data/ar/symptoms_*.json")
    ar_cond = load_ar("data/ar/conditions_*.json")
    ar_spec = json.load(open(os.path.join(ROOT, "data", "ar", "specialities.json"), encoding="utf-8"))

    # ---- symptom roots -------------------------------------------------------
    roots = {}          # root snomed id -> {"name":..., "variants":[...], "triage":Counter}
    uuid_to_root = {}
    for s in sym:
        if not (s["root_snomed_id"] or s["snomed_id"]) or not (s["root_snomed_name"] or s["name"]).strip():
            continue  # one blank padding row in the published CSV
        rid = s["root_snomed_id"] or s["snomed_id"]
        uuid_to_root[s["uuid"]] = rid
        r = roots.setdefault(rid, {"name": s["root_snomed_name"] or s["name"], "variants": [], "triage": collections.Counter()})
        if s["triage_level"]:
            r["triage"][s["triage_level"]] += 1
        suf = variant_suffix(s["name"], r["name"])
        if suf and suf.lower() not in [v.lower() for v in r["variants"]]:
            r["variants"].append(suf)

    # A root is "emergency" only when most of its presentations are tagged emergency:
    # plain "chest pain" is not the same warning as "chest pain radiating to the jaw".
    SEV = {"opd_managed": 0, "worrisome": 1, "emergency": 2}
    for r in roots.values():
        c = r["triage"]
        total = sum(c.values()) or 1
        r["triage_level"] = "emergency" if c["emergency"] / total >= 0.5 else ("worrisome" if (c["worrisome"] + c["emergency"]) / total >= 0.5 else "opd_managed")

    order = sorted(roots, key=lambda rid: roots[rid]["name"].lower())
    sidx = {rid: i for i, rid in enumerate(order)}

    # ---- conditions ----------------------------------------------------------
    cond = [c for c in cond if c["snomed_id"]]
    cond.sort(key=lambda c: c["name"].lower())
    cidx = {c["snomed_id"]: i for i, c in enumerate(cond)}

    spec_of = collections.defaultdict(list)
    for t in treat:
        spec_of[t["condition_snomed_id"]].append(spec.get(t["speciality_id"], ""))

    # ---- edges: one per (root, condition), best likelihood wins --------------
    best = {}
    for e in edges:
        rid = uuid_to_root.get(e["symptom_uuid"])
        cid = e["condition_snomed_id"]
        if rid is None or cid not in cidx:
            continue
        lsgc = norm_like(e["likelihood_symptom_given_condition"])
        lcgs = norm_like(e["likelihood_condition_given_symptom"], "low")
        strong = 1 if (e.get("strong_predictor") or "").strip() == "1" else 0
        key = (rid, cid)
        cur = best.get(key)
        if cur is None or CODE[lsgc] > CODE[cur[0]] or (CODE[lsgc] == CODE[cur[0]] and strong > cur[2]):
            best[key] = (lsgc, lcgs, strong)

    # drop conditions nothing points at (they can never be reached by scoring)
    reachable = {cid for (_, cid) in best}
    dropped = [c["name"] for c in cond if c["snomed_id"] not in reachable]
    cond = [c for c in cond if c["snomed_id"] in reachable]
    cidx = {c["snomed_id"]: i for i, c in enumerate(cond)}

    missing_sym = [roots[r]["name"] for r in order if roots[r]["name"] not in ar_sym]
    missing_cond = [c["name"] for c in cond if c["name"] not in ar_cond]
    if missing_sym or missing_cond:
        raise SystemExit("missing Arabic: %d symptoms %s / %d conditions %s" % (
            len(missing_sym), missing_sym[:5], len(missing_cond), missing_cond[:5]))

    symptoms = []
    for rid in order:
        r = roots[rid]
        symptoms.append({
            "c": rid,
            "n": r["name"],
            "t": r["triage_level"],
            "g": group_of(r["name"]),
            "v": r["variants"],
        })

    conditions = []
    for c in cond:
        specs = [s for s in spec_of.get(c["snomed_id"], []) if s]
        conditions.append({
            "c": c["snomed_id"],
            "n": c["name"],
            "t": c["triage_level"] or "opd_managed",
            "y": c["type_condition"],
            "p": round(PRIOR.get((c["overall_likelihood"] or "").strip().lower(), 2.0), 2),
            "x": [float(c["likelihood_male"] or 1), float(c["likelihood_female"] or 1)],
            "a": [c["likelihood_age_0_1"], c["likelihood_age_1_5"], c["likelihood_age_6_12"], c["likelihood_age_13_18"],
                  c["likelihood_age_19_30"], c["likelihood_age_30_45"], c["likelihood_age_45_60"], c["likelihood_age_60_plus"]],
            "s": specs[0] if specs else "",
        })

    edge_rows = []
    for (rid, cid), (lsgc, lcgs, strong) in sorted(best.items(), key=lambda kv: (sidx[kv[0][0]], cidx[kv[0][1]])):
        if cid not in cidx:
            continue
        edge_rows.append([sidx[rid], cidx[cid], CODE[lsgc], CODE[lcgs], strong])

    # background probability of each symptom under the condition prior: used by the
    # engine's likelihood ratios and to pick the "common symptoms" shortcuts.
    wsum = sum(c["p"] for c in conditions)
    bg = [0.0] * len(symptoms)
    for s_i, c_i, lsgc, _lcgs, _strong in edge_rows:
        bg[s_i] += conditions[c_i]["p"] / wsum * P[[k for k, v in CODE.items() if v == lsgc][0]]
    COMMON_NAMES = ["Fever", "Cough", "Headache", "Abdominal pain", "Fatigue", "Throat pain",
                    "Catarrhal nasal discharge", "Breathlessness", "Nausea", "Vomit", "Diarrhea",
                    "Dizziness", "Low back pain", "Joint pain", "Skin rash", "Itching", "Insomnia", "Chest pain"]
    by_name = {x["n"]: i for i, x in enumerate(symptoms)}
    common = [by_name[n] for n in COMMON_NAMES if n in by_name]
    common += [i for i in sorted(range(len(symptoms)), key=lambda i: -bg[i]) if i not in common][:max(0, 16 - len(common))]

    # Arabic colloquial phrases, keyed by symptom code, for the offline matcher
    coll = json.load(open(os.path.join(ROOT, "data", "ar", "colloquial.json"), encoding="utf-8"))
    name2code = {x["n"]: x["c"] for x in symptoms}
    unknown = [k for k in coll if k not in name2code]
    if unknown:
        print("note: colloquial entries with no matching symptom, skipped: %s" % unknown[:5])
    coll = {k: v for k, v in coll.items() if k in name2code}
    coll_en = json.load(open(os.path.join(ROOT, "data", "en", "colloquial.json"), encoding="utf-8"))
    legacy = json.load(open(os.path.join(ROOT, "data", "lexicon-legacy.json"), encoding="utf-8"))
    legacy_map = json.load(open(os.path.join(ROOT, "data", "lexicon-legacy-map.json"), encoding="utf-8"))
    lex = {}
    for name, phrases in coll.items():
        lex.setdefault(name2code[name], {}).setdefault("ar", []).extend(phrases)
    unknown_en = [k for k in coll_en if k not in name2code]
    if unknown_en:
        print("note: english colloquial entries with no matching symptom, skipped: %s" % unknown_en[:5])
    for name, phrases in coll_en.items():
        if name in name2code:
            lex.setdefault(name2code[name], {}).setdefault("en", []).extend(phrases)
    for old_code, new_name in legacy_map.items():
        if new_name not in name2code or old_code not in legacy:
            continue
        entry = legacy[old_code]
        code = name2code[new_name]
        for lang in ("ar", "en"):
            bucket = lex.setdefault(code, {}).setdefault(lang, [])
            for ph in entry.get(lang, []):
                if ph not in bucket:
                    bucket.append(ph)

    meta = {
        "conditions": len(conditions),
        "symptoms": len(symptoms),
        "variants": sum(len(s["v"]) for s in symptoms) + len(symptoms),
        "edges": len(edge_rows),
        "dataset": "BODHI-S",
        "dataset_full": "BODHI-S clinical condition-symptom knowledge graph, Eka Care",
        "dataset_url": "https://huggingface.co/datasets/ekacare/BODHI-S",
        "dataset_github": "https://github.com/eka-care/BODHI",
        "licence": "CC-BY-NC-4.0",
        "built": datetime.date.today().isoformat(),
        "dropped_conditions": len(dropped),
        "groups": GROUP_ORDER,
        "common": [symptoms[i]["c"] for i in common],
    }

    os.makedirs(OUT, exist_ok=True)
    data = {"meta": meta, "symptoms": symptoms, "conditions": conditions, "edges": edge_rows}
    path = os.path.join(OUT, "bodhi.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))

    labels = {
        "meta": {"licence": "CC-BY-NC-4.0", "source": "BODHI-S, Eka Care"},
        "symptoms": {s["c"]: ar_sym[s["n"]] for s in symptoms},
        "conditions": {c["c"]: ar_cond[c["n"]] for c in conditions},
        "specialities": {k: ar_spec.get(k, k) for k in sorted({c["s"] for c in conditions if c["s"]})},
    }
    lpath = os.path.join(OUT, "labels.ar.json")
    with open(lpath, "w", encoding="utf-8") as f:
        json.dump(labels, f, ensure_ascii=False, separators=(",", ":"))

    lexpath = os.path.join(OUT, "lexicon.json")
    with open(lexpath, "w", encoding="utf-8") as f:
        json.dump(lex, f, ensure_ascii=False, separators=(",", ":"))

    print("lexicon.json %d symptoms with colloquial phrases, %.1f KB" % (len(lex), os.path.getsize(lexpath) / 1024))
    print("conditions %d (dropped %d unreachable)" % (len(conditions), len(dropped)))
    print("symptoms %d, variants %d, edges %d" % (len(symptoms), meta["variants"], len(edge_rows)))
    print("bodhi.json %.1f KB" % (os.path.getsize(path) / 1024))
    print("labels.ar.json %.1f KB" % (os.path.getsize(lpath) / 1024))
    if dropped:
        print("dropped:", dropped[:10])


if __name__ == "__main__":
    main()
