import json
import sys

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.neighbors import NearestNeighbors


payload = json.load(sys.stdin)
inventory = payload["inventory"]
queries = payload["queries"]

inventory_prompts = [item["prompt"] for item in inventory]
query_prompts = [item["prompt"] for item in queries]

vectorizer = TfidfVectorizer(
    analyzer="char_wb",
    ngram_range=(2, 5),
    min_df=2,
    max_features=200_000,
    sublinear_tf=True,
    norm="l2",
)
inventory_matrix = vectorizer.fit_transform(inventory_prompts)
query_matrix = vectorizer.transform(query_prompts)

neighbor_count = min(100, len(inventory))
neighbors = NearestNeighbors(
    n_neighbors=neighbor_count,
    metric="cosine",
    algorithm="brute",
    n_jobs=-1,
)
neighbors.fit(inventory_matrix)
distances, indices = neighbors.kneighbors(query_matrix)

exact_users = {}
for item in inventory:
    exact_users.setdefault(item["prompt"], set()).add(item["user"])

scores = []
exact_cross_user = 0
for query_index, query in enumerate(queries):
    if any(
        user != query["user"]
        for user in exact_users.get(query["prompt"], set())
    ):
        exact_cross_user += 1

    best_score = 0.0
    for distance, inventory_index in zip(
        distances[query_index], indices[query_index]
    ):
        candidate = inventory[inventory_index]
        if candidate["user"] == query["user"]:
            continue
        best_score = max(0.0, 1.0 - float(distance))
        break
    scores.append(best_score)

thresholds = {}
for threshold in (0.95, 0.90, 0.85, 0.80, 0.70):
    count = sum(score >= threshold for score in scores)
    thresholds[f"{threshold:.2f}"] = {
        "count": count,
        "rate_pct": round(count * 100 / len(queries), 2) if queries else 0,
    }

score_array = np.array(scores, dtype=float)
output = {
    "inventory_user_prompt_pairs": len(inventory),
    "inventory_unique_prompts": len(set(inventory_prompts)),
    "query_submissions": len(queries),
    "query_users": len(set(item["user"] for item in queries)),
    "exact_cross_user": {
        "count": exact_cross_user,
        "rate_pct": round(exact_cross_user * 100 / len(queries), 2)
        if queries
        else 0,
    },
    "cross_user_lexical_similarity": {
        "method": "local TF-IDF character 2-5 grams + cosine similarity",
        "thresholds": thresholds,
        "score_p50": round(float(np.quantile(score_array, 0.50)), 4)
        if scores
        else None,
        "score_p75": round(float(np.quantile(score_array, 0.75)), 4)
        if scores
        else None,
        "score_p90": round(float(np.quantile(score_array, 0.90)), 4)
        if scores
        else None,
    },
    "warning": (
        "Lexical similarity is not semantic or visual equivalence. "
        "Threshold coverage is candidate recall, not safe automatic-reuse rate."
    ),
}
json.dump(output, sys.stdout, ensure_ascii=False)
