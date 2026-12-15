"""Train the prototype, evaluate it honestly, and export the browser model.

Split discipline: fit on the official train split, look at the official validation
split only to compare two estimators, report the official test split once.
Nothing about the test split is used to pick the model.
"""
import argparse, datetime, json, os, pickle
import numpy as np
import scipy.sparse as sp
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, log_loss, top_k_accuracy_score
from sklearn.preprocessing import MultiLabelBinarizer
from labels import CONDITIONS, LABELS

MIN_SYMPTOMS, TOP_MIN, GAP_MIN = 2, 0.30, 0.05

def build(df, mlb, bin_codes):
    X = mlb.transform(df["sym"])
    age = df[["AGE"]].to_numpy(dtype=np.float32) / 100.0
    sex = (df["SEX"] == "M").to_numpy(dtype=np.float32).reshape(-1, 1)
    return sp.hstack([sp.csr_matrix(X), sp.csr_matrix(age), sp.csr_matrix(sex)]).tocsr()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--prepared", default="data/prepared.pkl")
    ap.add_argument("--app-model", default="app/model.json")
    ap.add_argument("--metrics", default="models/metrics.json")
    ap.add_argument("--parity", default="tests/parity.json")
    ap.add_argument("--compare-hgb", action="store_true", help="also fit gradient boosting (slower) for the README table")
    args = ap.parse_args()

    d = pickle.load(open(args.prepared, "rb"))
    bin_codes, conds = d["BIN"], list(CONDITIONS)
    mlb = MultiLabelBinarizer(classes=bin_codes).fit([])

    Xtr, ytr = build(d["train"], mlb, bin_codes), d["train"]["PATHOLOGY"].to_numpy()
    Xva, yva = build(d["val"], mlb, bin_codes), d["val"]["PATHOLOGY"].to_numpy()
    Xte, yte = build(d["test"], mlb, bin_codes), d["test"]["PATHOLOGY"].to_numpy()

    def scores(model, X):
        p = model.predict_proba(X)
        cls = model.classes_
        return p, cls

    logreg = LogisticRegression(max_iter=1000, C=1.0, n_jobs=-1).fit(Xtr, ytr)
    pv, cls = scores(logreg, Xva)
    print("validation: top1 %.4f top3 %.4f macroF1 %.4f" % (
        accuracy_score(yva, cls[pv.argmax(1)]),
        top_k_accuracy_score(yva, pv, k=3, labels=cls),
        f1_score(yva, cls[pv.argmax(1)], average="macro")))

    if args.compare_hgb:
        hgb = HistGradientBoostingClassifier(max_iter=200, learning_rate=0.1, random_state=42).fit(Xtr.toarray(), ytr)
        pv2 = hgb.predict_proba(Xva.toarray())
        print("validation hgb: top1 %.4f top3 %.4f" % (
            accuracy_score(yva, hgb.classes_[pv2.argmax(1)]),
            top_k_accuracy_score(yva, pv2, k=3, labels=hgb.classes_)))

    pt, cls = scores(logreg, Xte)
    pred = cls[pt.argmax(1)]
    n_sym = np.asarray(Xte[:, :len(bin_codes)].sum(axis=1)).ravel()
    top1 = pt.max(axis=1)
    second = np.sort(pt, axis=1)[:, -2]
    abstain = (n_sym < MIN_SYMPTOMS) | (top1 < TOP_MIN) | ((top1 - second) < GAP_MIN)
    covered = ~abstain
    metrics = {
        "evaluated_on": "DDXPlus English v2 official test split, restricted to the 14 conditions in this prototype",
        "test_rows": int(len(yte)),
        "top1_accuracy": round(float((pred == yte).mean()), 4),
        "top3_accuracy": round(float(np.mean([yte[i] in cls[np.argsort(-pt[i])[:3]] for i in range(len(yte))])), 4),
        "macro_f1": round(float(f1_score(yte, pred, average="macro")), 4),
        "log_loss": round(float(log_loss(yte, pt, labels=cls)), 4),
        "abstain_rule": {"min_symptoms": MIN_SYMPTOMS, "top_score_below": TOP_MIN, "top_minus_second_below": GAP_MIN},
        "abstain_rate": round(float(abstain.mean()), 4),
        "coverage": round(float(covered.mean()), 4),
        "accuracy_on_covered": round(float((pred[covered] == yte[covered]).mean()), 4),
        "accuracy_on_abstained": round(float((pred[abstain] == yte[abstain]).mean()), 4) if abstain.any() else None,
        "mean_symptoms_per_patient": round(float(n_sym.mean()), 2),
    }
    print(json.dumps(metrics, indent=1))

    model = {
        "meta": {
            "name": "SymptomMatch (educational prototype)",
            "created": datetime.date.today().isoformat(),
            "dataset": "DDXPlus (English), NeurIPS 2022 Datasets and Benchmarks track",
            "dataset_doi": "10.6084/m9.figshare.22687585",
            "license": "CC BY 4.0 (dataset); MIT (code)",
            "synthetic": True,
            "conditions": len(cls), "symptoms": len(bin_codes),
            "training_rows": int(len(ytr)), "validation_rows": int(len(yva)), "test_rows": int(len(yte)),
            "estimator": "multinomial logistic regression, C=1.0",
            "note": "Scores are model match scores on synthetic training data. They are not probabilities of disease.",
        },
        "symptoms": [{"code": c, "label": LABELS[c][0], "group": LABELS[c][1]} for c in bin_codes],
        "conditions": [{"key": k, "name": CONDITIONS[k][0], "description": CONDITIONS[k][1]} for k in cls],
        "coef": [[round(float(v), 6) for v in row] for row in logreg.coef_],
        "intercept": [round(float(v), 6) for v in logreg.intercept_],
        "metrics": metrics,
    }
    os.makedirs(os.path.dirname(args.app_model) or ".", exist_ok=True)
    json.dump(model, open(args.app_model, "w"), ensure_ascii=False, indent=1)
    os.makedirs(os.path.dirname(args.metrics) or ".", exist_ok=True)
    json.dump(metrics, open(args.metrics, "w"), indent=1)

    rng = np.random.default_rng(7)
    idx = rng.choice(len(yte), 30, replace=False)
    cases = [{"symptoms": list(d["test"]["sym"].iloc[i]), "age": float(d["test"]["AGE"].iloc[i]),
              "sex": str(d["test"]["SEX"].iloc[i]),
              "expected_scores": [round(float(v), 8) for v in pt[i]],
              "true_condition": str(yte[i])} for i in idx]
    json.dump({"conditions": list(cls), "cases": cases}, open(args.parity, "w"), indent=1)
    print("wrote", args.app_model, args.metrics, args.parity)

if __name__ == "__main__":
    main()
