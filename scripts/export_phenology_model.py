"""Reproduce the Random Forest from the PhenoMap ML delivery.

Install scikit-learn==1.8.0, then run:
    python scripts/export_phenology_model.py "PhenoMap - ML.zip"

The ZIP is read as data. Its pickle and notebooks are never executed.
"""

import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import sklearn
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split


NUMERIC_FIELDS = ("semana", "no_plantas", "hojas", "altura_cm", "diametro_tallo_mm")
TREATMENTS = ("azul", "rojo", "sin_saran", "verde")
TARGET = "etapa_fenologica"


def export_tree(tree):
    nodes = []
    for index in range(tree.node_count):
        left = int(tree.children_left[index])
        if left == -1:
            distribution = tree.value[index, 0]
            nodes.append({"probabilities": (distribution / distribution.sum()).tolist()})
        else:
            nodes.append({
                "feature": int(tree.feature[index]),
                "threshold": float(tree.threshold[index]),
                "left": left,
                "right": int(tree.children_right[index]),
            })
    return nodes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--verify-fixtures", type=Path, help="Write Python predictions for a parity check")
    args = parser.parse_args()
    if sklearn.__version__ != "1.8.0":
        parser.error("The PhenoMap ML delivery uses scikit-learn 1.8.0.")

    with ZipFile(args.archive) as archive:
        filename, = (name for name in archive.namelist() if name.endswith("/Data/dataset_jalapeno.csv"))
        source = archive.read(filename)
    rows = list(csv.DictReader(io.StringIO(source.decode("utf-8-sig")), delimiter=";"))
    features = np.array([
        [float(row[name]) for name in NUMERIC_FIELDS] + [int(row["color_saran"] == t) for t in TREATMENTS]
        for row in rows
    ])
    stages = [row[TARGET] for row in rows]
    train_x, test_x, train_y, test_y = train_test_split(features, stages, test_size=0.20, random_state=42)
    model = RandomForestClassifier(n_estimators=100, random_state=42).fit(train_x, train_y)

    model_path = Path(__file__).resolve().parents[1] / "src/features/analysis/phenologyForest.json"
    payload = {
        "sourceSha256": hashlib.sha256(source).hexdigest(),
        "classes": model.classes_.tolist(),
        "trees": [export_tree(estimator.tree_) for estimator in model.estimators_],
    }
    model_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{model_path.name}: {len(rows)} records, {sum(model.predict(test_x) == test_y)}/{len(test_y)} held-out matches")

    if args.verify_fixtures:
        # The original rows and interpolated inputs probe both the observed data and tree thresholds.
        extra = (features + np.roll(features, shift=4, axis=0)) / 2
        extra = extra[4:]
        extra[:, 0] = np.ceil(extra[:, 0])
        inputs = np.concatenate([features, extra])
        fixtures = {"inputs": inputs.tolist(), "predictions": model.predict(inputs).tolist(), "probabilities": model.predict_proba(inputs).tolist()}
        args.verify_fixtures.write_text(json.dumps(fixtures, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
