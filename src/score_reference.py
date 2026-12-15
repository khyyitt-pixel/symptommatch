#!/usr/bin/env python3
"""Reference scorer for app/data/bodhi.json.

The browser engine (app/engine.js) implements exactly this arithmetic; tests/parity.json
is generated from here so the two can be compared number for number.

Scoring is naive Bayes over likelihood ratios:
    score(c) = log prior(c) + Σ over selected symptoms linked to c: log P(s|c) / P(s)
    P(s|c)  = BODHI-S likelihood_symptom_given_condition category mapped to a probability
    P(s)    = prior-weighted share of conditions that list the symptom (background rate)
    + a sex adjustment when the condition is not applicable to that sex
    + an age adjustment when the condition is not applicable to that age band
A softmax over every condition turns the scores into a relative match score.
"""
import json, math, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "app", "data", "bodhi.json")

P = [0.004, 0.05, 0.18, 0.40, 0.65, 0.90]   # zero, rare, low, medium, high, very_high
MIN_SYMPTOMS = 2
TOP_MIN = 0.30
GAP_MIN = 0.05
MAX_RESULTS = 5
AGE_BANDS = [1, 6, 13, 19, 30, 45, 60]
SEX_PENALTY = math.log(0.02)
AGE_PENALTY = math.log(0.5)


def age_index(age):
    a = max(0, min(120, int(age or 0)))
    for i, edge in enumerate(AGE_BANDS):
        if a < edge:
            return i
    return 7


def load(path=DATA):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


class Scorer:
    def __init__(self, data):
        self.data = data
        self.n_cond = len(data["conditions"])
        self.n_sym = len(data["symptoms"])
        self.links = [[] for _ in range(self.n_cond)]
        for s, c, lsgc, _lcgs, _strong in data["edges"]:
            self.links[c].append((s, lsgc))
        wsum = sum(c["p"] for c in data["conditions"])
        prior = [c["p"] / wsum for c in data["conditions"]]
        self.log_prior = [math.log(x) for x in prior]
        bg = [0.0] * self.n_sym
        for ci in range(self.n_cond):
            for si, lsgc in self.links[ci]:
                bg[si] += prior[ci] * P[lsgc]
        self.bg = [min(0.95, max(1e-4, b)) for b in bg]

    def scores(self, selected, age=30, sex="F"):
        sel = set(selected)
        ai = age_index(age)
        out = []
        for ci, cond in enumerate(self.data["conditions"]):
            s = self.log_prior[ci]
            for si, lsgc in self.links[ci]:
                if si in sel:
                    s += math.log(P[lsgc] / self.bg[si])
            if cond["x"][0] == 0 and sex == "M":
                s += SEX_PENALTY
            if cond["x"][1] == 0 and sex == "F":
                s += SEX_PENALTY
            a = cond["a"][ai] if cond["a"] else ""
            if a in ("0", "0.0"):
                s += AGE_PENALTY
            out.append(s)
        m = max(out)
        ex = [math.exp(v - m) for v in out]
        tot = sum(ex)
        return [v / tot for v in ex]

    def rank(self, selected, age=30, sex="F"):
        post = self.scores(selected, age, sex)
        order = sorted(range(len(post)), key=lambda i: -post[i])
        return [(self.data["conditions"][i]["c"], post[i]) for i in order]

    def why(self, cond_index, selected):
        sel = set(selected)
        hits = [(s, l) for s, l in self.links[cond_index] if s in sel]
        hits.sort(key=lambda x: -x[1])
        return [self.data["symptoms"][s]["c"] for s, _ in hits[:3]]


if __name__ == "__main__":
    d = load()
    sc = Scorer(d)
    print("conditions", sc.n_cond, "symptoms", sc.n_sym, "edges", len(d["edges"]))
