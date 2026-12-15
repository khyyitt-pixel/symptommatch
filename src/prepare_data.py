"""Turn the raw DDXPlus files into one compact pickle of parsed patients.

Keeps only the 14 conditions in labels.CONDITIONS and the 96 binary, non-antecedent
symptom questions, so the app vocabulary and the training vocabulary cannot drift.
"""
import argparse, ast, json, os, pickle, re
import pandas as pd
from labels import CONDITIONS

CODE_RE = re.compile(r"E_\d+(?:_@_V_\d+)?")

def load_split(path, bin_codes, conds, cap=None, chunksize=120000):
    keep = set(bin_codes)
    parts = []
    for chunk in pd.read_csv(path, usecols=["AGE", "SEX", "PATHOLOGY", "EVIDENCES"], chunksize=chunksize):
        chunk = chunk[chunk["PATHOLOGY"].isin(conds)]
        if chunk.empty:
            continue
        syms = chunk["EVIDENCES"].fillna("").map(lambda s: [c for c in CODE_RE.findall(s) if c in keep])
        parts.append(pd.DataFrame({
            "AGE": chunk["AGE"].values, "SEX": chunk["SEX"].values,
            "PATHOLOGY": chunk["PATHOLOGY"].values, "sym": syms.values,
        }))
    df = pd.concat(parts, ignore_index=True)
    if cap:
        df = df.groupby("PATHOLOGY", group_keys=False).apply(
            lambda d: d.sample(min(len(d), cap), random_state=42)).reset_index(drop=True)
    return df

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw-dir", default="data/raw")
    ap.add_argument("--out", default="data/prepared.pkl")
    ap.add_argument("--cap-per-condition", type=int, default=15000)
    args = ap.parse_args()

    ev = json.load(open(os.path.join(args.raw_dir, "release_evidences.json")))
    bin_codes = [k for k, v in ev.items() if v["data_type"] == "B" and not v["is_antecedent"]]
    conds = list(CONDITIONS)

    train = load_split(os.path.join(args.raw_dir, "release_train_patients"), bin_codes, conds, args.cap_per_condition)
    val = load_split(os.path.join(args.raw_dir, "release_validate_patients"), bin_codes, conds)
    test = load_split(os.path.join(args.raw_dir, "release_test_patients"), bin_codes, conds)
    print("rows", len(train), len(val), len(test))

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    pickle.dump({"train": train, "val": val, "test": test, "BIN": bin_codes, "CONDS": conds}, open(args.out, "wb"))
    print("wrote", args.out)

if __name__ == "__main__":
    main()
