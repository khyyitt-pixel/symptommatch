#!/usr/bin/env python3
"""Re-download the BODHI-S CSVs used by build_bodhi.py (needs network, no account)."""
import os, urllib.request

BASE = "https://raw.githubusercontent.com/eka-care/BODHI/main/bodhi-s/csv/"
FILES = ["nodes_condition.csv", "nodes_symptom.csv", "nodes_speciality.csv",
         "edges_present_in.csv", "edges_treated_by.csv"]
DEST = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "bodhi")

def main():
    os.makedirs(DEST, exist_ok=True)
    for f in FILES:
        url = BASE + f
        print("fetching", url)
        with urllib.request.urlopen(url) as r, open(os.path.join(DEST, f), "wb") as out:
            out.write(r.read())
    print("done ->", DEST)

if __name__ == "__main__":
    main()
