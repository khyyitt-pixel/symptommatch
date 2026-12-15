"""Export the trained model to JSON so the browser can run it with no server."""
import json, pickle, sys, datetime
import numpy as np
sys.path.insert(0, '/downloads/symptommatch/src')
from labels import LABELS, CONDITIONS

MIN_SYMPTOMS, TOP_MIN, GAP_MIN = 2, 0.30, 0.05

d = pickle.load(open('/downloads/build/prepared.pkl','rb'))
m = pickle.load(open('/downloads/build/models.pkl','rb'))
lr = m['logreg']
BIN, CONDS = d['BIN'], list(lr.classes_)
coef, intercept = lr.coef_, lr.intercept_

test = d['test']
X = np.zeros((len(test), len(BIN)), dtype=np.float64)
pos = {c:i for i,c in enumerate(BIN)}
for i, syms in enumerate(test['sym'].values):
    for s in syms:
        X[i, pos[s]] = 1.0
age = test['AGE'].to_numpy(dtype=float)/100.0
sex = (test['SEX']=='M').to_numpy(dtype=float)
Xs = np.hstack([X, age[:,None], sex[:,None]])
logits = Xs @ coef.T + intercept
logits -= logits.max(axis=1, keepdims=True)
p = np.exp(logits); p /= p.sum(axis=1, keepdims=True)
y = test['PATHOLOGY'].to_numpy()
top1 = p.max(axis=1); second = np.sort(p, axis=1)[:, -2]
CONDS_A = np.array(CONDS)
pred = CONDS_A[p.argmax(axis=1)]
n_sym = X.sum(axis=1)
abstain = (n_sym < MIN_SYMPTOMS) | (top1 < TOP_MIN) | ((top1 - second) < GAP_MIN)
covered = ~abstain
top3 = np.mean([y[i] in CONDS_A[np.argsort(-p[i])[:3]] for i in range(len(y))])
metrics = {
  "evaluated_on": "DDXPlus English v2 official test split, restricted to the 14 conditions in this prototype",
  "test_rows": int(len(test)),
  "top1_accuracy": round(float((pred==y).mean()), 4),
  "top3_accuracy": round(float(top3), 4),
  "abstain_rule": {"min_symptoms": MIN_SYMPTOMS, "top_score_below": TOP_MIN, "top_minus_second_below": GAP_MIN},
  "abstain_rate": round(float(abstain.mean()), 4),
  "coverage": round(float(covered.mean()), 4),
  "accuracy_on_covered": round(float((pred[covered]==y[covered]).mean()), 4),
  "accuracy_on_abstained": round(float((pred[abstain]==y[abstain]).mean()), 4) if abstain.any() else None,
  "mean_symptoms_per_patient": round(float(n_sym.mean()), 2),
}
model = {
  "meta": {
    "name": "SymptomMatch (educational prototype)",
    "created": datetime.date.today().isoformat(),
    "dataset": "DDXPlus (English), NeurIPS 2022 Datasets & Benchmarks track",
    "dataset_doi": "10.6084/m9.figshare.22687585",
    "license": "CC BY 4.0 (dataset); MIT (code)",
    "synthetic": True,
    "conditions": len(CONDS),
    "symptoms": len(BIN),
    "training_rows": int(len(d['train'])),
    "validation_rows": int(len(d['val'])),
    "test_rows": int(len(d['test'])),
    "estimator": "multinomial logistic regression, C=1.0",
    "note": "Scores are model match scores on synthetic training data. They are not probabilities of disease."
  },
  "symptoms": [{"code": c, "label": LABELS[c][0], "group": LABELS[c][1]} for c in BIN],
  "conditions": [{"key": k, "name": CONDITIONS[k][0], "description": CONDITIONS[k][1]} for k in CONDS],
  "coef": [[round(float(v), 6) for v in row] for row in coef],
  "intercept": [round(float(v), 6) for v in intercept],
  "metrics": metrics,
}
json.dump(model, open('/downloads/symptommatch/app/model.json','w'), ensure_ascii=False, indent=1)
json.dump(metrics, open('/downloads/symptommatch/models/metrics.json','w'), indent=1)

rng = np.random.default_rng(7)
idx = rng.choice(len(test), 30, replace=False)
fixtures = []
for i in idx:
    row = test.iloc[i]
    fixtures.append({"symptoms": list(row['sym']), "age": float(row['AGE']), "sex": str(row['SEX']),
                     "expected_scores": [round(float(v), 8) for v in p[i]],
                     "true_condition": str(row['PATHOLOGY'])})
json.dump({"conditions": CONDS, "cases": fixtures}, open('/downloads/symptommatch/tests/parity.json','w'), indent=1)
print(json.dumps(metrics, indent=1))
print("model.json bytes", len(open('/downloads/symptommatch/app/model.json','rb').read()))
