#!/usr/bin/env python3
"""Self-consistency check and parity fixtures.

Simulates presentations by sampling symptoms from each condition's own links in the
knowledge graph, then asks the reference scorer to recover the condition. That measures
how consistent the graph is with itself; it is not clinical accuracy and is labelled that
way wherever the number appears.

Outputs:
  app/data/metrics.json   top-1, top-3, abstain rate for the About sheet
  tests/parity.json       cases with the reference posterior, for the browser engine to match
"""
import json, os, random, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from score_reference import load, Scorer, P, MIN_SYMPTOMS, TOP_MIN, GAP_MIN

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    data = load()
    sc = Scorer(data)
    rng = random.Random(20261216)

    def sample(ci):
        links = sc.links[ci]
        weights = [P[l] for _, l in links]
        k = min(rng.choice([2, 3, 3, 4, 4, 5]), len(links))
        chosen = set()
        for _ in range(300):
            if len(chosen) >= k:
                break
            chosen.add(rng.choices([s for s, _ in links], weights=weights)[0])
        if rng.random() < 0.33:
            chosen.add(rng.randrange(sc.n_sym))
        return sorted(chosen)

    cases = []
    top1 = top3 = answered = n = 0
    for ci in range(sc.n_cond):
        for _ in range(3):
            sel = sample(ci)
            post = sc.scores(sel)
            order = sorted(range(sc.n_cond), key=lambda i: -post[i])
            true_code = data["conditions"][ci]["c"]
            rank = [data["conditions"][i]["c"] for i in order].index(true_code)
            n += 1
            top1 += rank == 0
            top3 += rank < 3
            top = post[order[0]]
            second = post[order[1]]
            if top >= TOP_MIN and top - second >= GAP_MIN:
                answered += 1

    metrics = {
        "cases": n,
        "top1": round(top1 / n, 4),
        "top3": round(top3 / n, 4),
        "answers": round(answered / n, 4),
        "conditions": len(data["conditions"]),
        "symptoms": len(data["symptoms"]),
        "note": "simulated presentations sampled from the same knowledge graph; not clinical accuracy",
    }
    with open(os.path.join(ROOT, "app", "data", "metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, ensure_ascii=False, indent=1)

    # parity fixtures: the browser must reproduce these posteriors exactly
    rng2 = random.Random(7)
    fixtures = []
    for _ in range(30):
        k = rng2.choice([2, 3, 4, 5])
        sel = sorted(rng2.sample(range(sc.n_sym), k))
        age = rng2.choice([3, 17, 25, 30, 44, 55, 70])
        sex = rng2.choice(["F", "M"])
        post = sc.scores(sel, age, sex)
        order = sorted(range(sc.n_cond), key=lambda i: -post[i])[:25]
        fixtures.append({
            "selected": sel,
            "age": age,
            "sex": sex,
            "top": [[i, post[i]] for i in order],
        })
    with open(os.path.join(ROOT, "tests", "parity.json"), "w", encoding="utf-8") as f:
        json.dump({"conditions": len(data["conditions"]), "cases": fixtures}, f, ensure_ascii=False)

    print("cases %d  top1 %.1f%%  top3 %.1f%%  answered %.1f%%" % (
        n, 100 * top1 / n, 100 * top3 / n, 100 * answered / n))
    print("wrote app/data/metrics.json and tests/parity.json")


if __name__ == "__main__":
    main()
