"""Download the DDXPlus (English) release from figshare into data/raw.

Dataset: DDXPlus, NeurIPS 2022 Datasets and Benchmarks track, CC BY 4.0.
DOI: 10.6084/m9.figshare.22687585
"""
import argparse, os, urllib.request

FILES = {
    "release_evidences.json": "https://ndownloader.figshare.com/files/40278013",
    "release_conditions.json": "https://ndownloader.figshare.com/files/62561569",
    "release_test_patients.zip": "https://ndownloader.figshare.com/files/40278016",
    "release_validate_patients.zip": "https://ndownloader.figshare.com/files/40278022",
    "release_train_patients.zip": "https://ndownloader.figshare.com/files/40278019",
}

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/raw")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    for name, url in FILES.items():
        dest = os.path.join(args.out, name)
        if os.path.exists(dest) and os.path.getsize(dest) > 1000:
            print("have", name, os.path.getsize(dest))
            continue
        print("downloading", name)
        urllib.request.urlretrieve(url, dest)
        print("  ->", os.path.getsize(dest), "bytes")

if __name__ == "__main__":
    main()
