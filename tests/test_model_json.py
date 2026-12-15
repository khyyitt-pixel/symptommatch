"""Sanity checks on the exported browser model. Run: python tests/test_model_json.py"""
import json, math, os, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
model = json.load(open(os.path.join(root, "app", "model.json")))
metrics = json.load(open(os.path.join(root, "models", "metrics.json")))

fails = []
def check(cond, msg):
    if not cond:
        fails.append(msg)

n_sym = len(model["symptoms"])
n_cond = len(model["conditions"])
check(n_sym == 96, f"expected 96 symptoms, got {n_sym}")
check(n_cond == 14, f"expected 14 conditions, got {n_cond}")
check(len(model["coef"]) == n_cond, "one coefficient row per condition")
check(all(len(r) == n_sym + 2 for r in model["coef"]), "each row has 96 symptoms + age + sex")
check(len(model["intercept"]) == n_cond, "one intercept per condition")
check(len({s["code"] for s in model["symptoms"]}) == n_sym, "symptom codes are unique")
check(all(s["label"] and s["group"] for s in model["symptoms"]), "every symptom has a label and a group")
check(all(math.isfinite(v) for row in model["coef"] for v in row), "coefficients are finite")
check(model["meta"]["synthetic"] is True, "model must declare synthetic training data")
check(0 <= metrics["top1_accuracy"] <= 1 and 0 <= metrics["abstain_rate"] <= 1, "metrics in range")
check(metrics["test_rows"] == model["meta"]["test_rows"], "metrics and meta agree on test size")

# a softmax sanity check on one hand-made case: scores must sum to 1 and be positive
import random
random.seed(0)
x = [1 if random.random() < 0.06 else 0 for _ in range(n_sym)] + [0.3, 1.0]
logits = [model["intercept"][c] + sum(model["coef"][c][i] * x[i] for i in range(n_sym + 2)) for c in range(n_cond)]
m = max(logits)
exps = [math.exp(v - m) for v in logits]
s = sum(exps)
probs = [e / s for e in exps]
check(abs(sum(probs) - 1) < 1e-9, "probabilities sum to 1")
check(all(p >= 0 for p in probs), "probabilities are non-negative")

print("checks failed:", len(fails))
for f in fails:
    print(" -", f)
sys.exit(1 if fails else 0)
