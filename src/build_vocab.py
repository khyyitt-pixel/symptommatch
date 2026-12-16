"""Build app/data/vocab.json: the large symptom search vocabulary.

Source: the Human Phenotype Ontology (HPO) release named in the file header of hp.obo,
plus its official Arabic translation file from the HPO project's hpo-translations repo.
HPO is free to use under three conditions: acknowledge and cite the HPO Consortium, state
the release date/version wherever an HPO file is shown publicly, and do not alter HPO
content or its logical relationships. This script never writes into the HPO files; it
reads them and produces our own derived table (a search index) that carries the release
version and the attribution. The HPO files themselves are not redistributed here.

Mapping rule (deliberately strict, accuracy over coverage):
  1. the HPO term's name is exactly a BODHI-S symptom name, or
  2. one of the term's EXACT synonyms is exactly a BODHI-S symptom name, or
  3. the BODHI-S symptom's words are all present in the HPO term's name and every extra
     word is a qualifier that only narrows the same symptom (chronic, left, distal ...).
     No meaning-changing word is allowed to be "extra" (normal, absent, decreased ...).
Anything else stays unmapped and the app says so instead of scoring it.

Run: python3 src/build_vocab.py
"""
import json
import os
import re
import sys
import unicodedata
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "data", "hpo")
HP_OBO = "https://purl.obolibrary.org/obo/hp.obo"
HP_AR = "https://raw.githubusercontent.com/obophenotype/hpo-translations/main/babelon/hp-ar.babelon.tsv"
OUT = os.path.join(ROOT, "app", "data", "vocab.json")
OVERRIDES = os.path.join(ROOT, "data", "vocab-overrides.json")

STOP = {"of", "the", "a", "an", "in", "on", "with", "and", "or", "to", "from", "by",
        "abnormal", "abnormality", "abnormalities", "finding"}

# Extra words that only narrow the same symptom, so a more specific term is an honest
# match for the general scored symptom.
QUALIFIER = {
    "dorsal", "volar", "radial", "ulnar", "medial", "lateral", "anterior", "posterior",
    "superior", "inferior", "proximal", "distal", "generalized", "localized", "episodic",
    "mild", "moderate", "severe", "acute", "chronic", "recurrent", "persistent",
    "progressive", "intermittent", "bilateral", "unilateral", "right", "left", "upper",
    "lower", "complete", "partial", "superficial", "deep", "diffuse", "focal", "multiple",
    "few", "small", "large", "continuous", "slight", "marked", "extreme", "sudden",
    "gradual", "infantile", "juvenile", "adult", "congenital", "familial",
}

# Words that change what the symptom means: if one of them is the extra word, the term is
# not the same symptom and must stay unmapped.
CHANGES_MEANING = {
    "normal", "increased", "decreased", "reduced", "absent", "loss", "lack", "no", "not",
    "low", "high", "excessive", "impaired", "delayed", "premature", "abnormal",
    "abnormality", "abnormalities", "involvement", "susceptibility", "predisposition",
}


def norm(text):
    s = unicodedata.normalize("NFKD", text or "").lower()
    s = re.sub(r"[^\w\s]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def stem(word):
    """Light English stemming, only used to compare words inside a name."""
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 5 and word.endswith("ing"):
        return word[:-3]
    if len(word) > 4 and word.endswith("ed"):
        return word[:-2]
    if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def words(text):
    return [stem(w) for w in norm(text).split() if w not in STOP]


def download(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 1000:
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    print("fetching", url)
    with urllib.request.urlopen(url, timeout=180) as r, open(path, "wb") as f:
        f.write(r.read())
    return path


def parse_obo(path):
    terms, cur, version = [], None, None
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.rstrip("\n")
            if line.startswith("data-version: "):
                version = line.split("hp/releases/")[-1].strip()
            if line == "[Term]":
                if cur:
                    terms.append(cur)
                cur = {"id": None, "name": None, "syn": [], "obsolete": False, "replaced": None}
            elif cur is not None:
                if line.startswith("id: "):
                    cur["id"] = line[4:]
                elif line.startswith("name: "):
                    cur["name"] = line[6:]
                elif line.startswith("synonym: "):
                    m = re.match(r'synonym: "(.*?)" (\w+) (\w+)(?: \[.*\])?$', line)
                    if m:
                        cur["syn"].append((m.group(1).replace('\\"', '"'), m.group(2), m.group(3)))
                elif line.startswith("is_obsolete: true"):
                    cur["obsolete"] = True
                elif line.startswith("replaced_by: "):
                    cur["replaced"] = line[13:]
    if cur:
        terms.append(cur)
    return terms, version


def parse_arabic(path):
    """HP:xxxx -> Arabic label / Arabic exact synonyms from the official translation file."""
    labels, syns = {}, {}
    with open(path, encoding="utf-8") as f:
        header = f.readline().rstrip("\n").split("\t")
        idx = {k: i for i, k in enumerate(header)}
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) <= idx["translation_value"]:
                continue
            hp = parts[idx["subject_id"]].strip()
            value = parts[idx["translation_value"]].strip()
            predicate = parts[idx["predicate_id"]].strip()
            status = parts[idx.get("translation_status", 0)].strip() if "translation_status" in idx else ""
            if not hp.startswith("HP:") or not value:
                continue
            if status and status.upper() not in ("OFFICIAL", "APPROVED"):
                continue
            if predicate.endswith("label"):
                labels.setdefault(hp, value)
            elif "ExactSynonym" in predicate:
                syns.setdefault(hp, []).append(value)
    return labels, syns


def main():
    obo = download(HP_OBO, os.path.join(CACHE, "hp.obo"))
    ar = download(HP_AR, os.path.join(CACHE, "hp-ar.babelon.tsv"))
    terms, version = parse_obo(obo)
    hpo_ar_labels, ar_syns = parse_arabic(ar)

    bodhi = json.load(open(os.path.join(ROOT, "app", "data", "bodhi.json"), encoding="utf-8"))
    symptoms = bodhi["symptoms"]

    by_name = {}
    for i, s in enumerate(symptoms):
        by_name.setdefault(norm(s["n"]), i)

    live = [t for t in terms if not t["obsolete"] and t["name"] and t["id"]]
    by_id = {t["id"]: t for t in live}

    # aliases carried over from obsolete terms to their replacement: the old name still
    # finds the term it was folded into.
    obsolete_alias = {}
    for t in terms:
        if t["obsolete"] and t["name"] and t["replaced"] in by_id:
            obsolete_alias.setdefault(t["replaced"], []).append(t["name"])

    mapped, how = {}, {}
    for t in live:
        hit = by_name.get(norm(t["name"]))
        if hit is not None:
            mapped[t["id"]] = hit
            how[t["id"]] = "name"
            continue
        for text, scope, kind in t["syn"]:
            if scope != "EXACT":
                continue
            hit = by_name.get(norm(text))
            if hit is not None:
                mapped[t["id"]] = hit
                how[t["id"]] = "synonym"
                break

    sym_sets = []
    for i, s in enumerate(symptoms):
        ws = frozenset(words(s["n"]))
        if ws:
            sym_sets.append((i, ws))
    for t in live:
        if t["id"] in mapped:
            continue
        term_words = set(words(t["name"]))
        if not term_words:
            continue
        for i, sym_words in sym_sets:
            if not sym_words <= term_words:
                continue
            extra = term_words - sym_words
            if not extra:
                continue
            if extra & CHANGES_MEANING:
                continue
            if not extra <= QUALIFIER:
                continue
            mapped[t["id"]] = i
            how[t["id"]] = "narrower"
            break

    # Same words, different word form ("Vomiting" / "Vomit", "Headaches" / "Headache").
    by_wordset = {}
    for i, s in enumerate(symptoms):
        ws = frozenset(words(s["n"]))
        if ws:
            by_wordset.setdefault(ws, i)
    for t in live:
        if t["id"] in mapped:
            continue
        ws = frozenset(words(t["name"]))
        if ws and ws in by_wordset:
            mapped[t["id"]] = by_wordset[ws]
            how[t["id"]] = "wordform"

    # Hand-checked pairs where the HPO term and the scored symptom are the same clinical
    # thing under different words, read against the HPO term name and definition.
    if os.path.exists(OVERRIDES):
        rules = json.load(open(OVERRIDES, encoding="utf-8"))
        index = {s["n"]: i for i, s in enumerate(symptoms)}
        for rule in rules:
            hp, name = rule["hpo_id"], rule["symptom"]
            if hp not in by_id:
                sys.exit("override for unknown or obsolete HPO term: " + hp)
            if name not in index:
                sys.exit("override for unknown symptom: " + name)
            mapped[hp] = index[name]
            how[hp] = "curated"

    out = []
    synonym_count = 0
    model_ar = json.load(open(os.path.join(ROOT, "app", "data", "labels.ar.json"), encoding="utf-8"))

    # The model's own 590 symptoms come first, so every symptom the model scores can be
    # found in the same search panel and is offered as itself.
    model_entry = {}
    for i, s in enumerate(symptoms):
        ar_name = model_ar["symptoms"].get(s["c"], "")
        out.append([s["n"], ar_name, "", i, [], "model"])
        model_entry[i] = out[-1]

    for t in live:
        en = t["name"]
        syns = []
        seen = {norm(en)}
        for text, scope, kind in t["syn"]:
            key = norm(text)
            if key in seen:
                continue
            seen.add(key)
            syns.append(text)
        for old in obsolete_alias.get(t["id"], []):
            key = norm(old)
            if key in seen:
                continue
            seen.add(key)
            syns.append(old)
        si = mapped.get(t["id"], -1)
        # An HPO term that is word for word a model symptom is folded into that symptom's
        # entry instead of being listed twice.
        if si >= 0 and norm(en) == norm(symptoms[si]["n"]):
            entry = model_entry[si]
            if not entry[1]:
                entry[1] = hpo_ar_labels.get(t["id"], "")
            entry[4].extend([x for x in syns if norm(x) != norm(entry[0])])
            entry[2] = t["id"]
            continue
        synonym_count += len(syns)
        out.append([en, hpo_ar_labels.get(t["id"], ""), t["id"] if si >= 0 else "", si, syns, how.get(t["id"], "")])

    out.sort(key=lambda e: e[0].lower())

    meta = {
        "hpo_version": version,
        "hpo_release_file": "hp.obo",
        "hpo_source": "https://hpo.jax.org",
        "hpo_licence": "HPO is free to use; cite the HPO Consortium and state the release version; do not alter HPO files.",
        "arabic_source": "HPO Arabic translation, hpo-translations/babelon/hp-ar.babelon.tsv",
        "terms": len(out),
        "model_terms": len(symptoms),
        "arabic_terms": sum(1 for e in out if e[1]),
        "hpo_terms_in_file": sum(1 for e in out if e[2]),
        "synonyms": synonym_count,
        "mapped": sum(1 for e in out if e[3] >= 0),
        "unscored": sum(1 for e in out if e[3] < 0),
        "mapped_by_name": sum(1 for v in how.values() if v == "name"),
        "mapped_by_synonym": sum(1 for v in how.values() if v == "synonym"),
        "mapped_as_narrower": sum(1 for v in how.values() if v == "narrower"),
        "mapped_as_wordform": sum(1 for v in how.values() if v == "wordform"),
        "mapped_curated": sum(1 for v in how.values() if v == "curated"),
        "built": "2026-12-16",
        "model_symptoms": len(symptoms),
        "scored_symptoms_reached": len(set(mapped.values())),
    }
    payload = {"meta": meta, "terms": out}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(ROOT, "app", "data", "vocab-meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, separators=(",", ":"))
    size = os.path.getsize(OUT)
    print(json.dumps(meta, indent=2))
    print("wrote", OUT, size, "bytes")


if __name__ == "__main__":
    main()
