"""Pluggable clustering model registry."""

from __future__ import annotations

from sklearn.cluster import AgglomerativeClustering, DBSCAN, KMeans
from sklearn.mixture import GaussianMixture

from app.ml_registry.base import ModelSpec


def get_clustering_models() -> list[ModelSpec]:
    return [
        ModelSpec(
            key="kmeans_3",
            name="K-Means (k=3)",
            family="Centroid",
            library="scikit-learn",
            builder=lambda p: KMeans(**p),
            default_params={"n_clusters": 3, "n_init": 10, "random_state": 42},
        ),
        ModelSpec(
            key="kmeans_4",
            name="K-Means (k=4)",
            family="Centroid",
            library="scikit-learn",
            builder=lambda p: KMeans(**p),
            default_params={"n_clusters": 4, "n_init": 10, "random_state": 42},
        ),
        ModelSpec(
            key="kmeans_5",
            name="K-Means (k=5)",
            family="Centroid",
            library="scikit-learn",
            builder=lambda p: KMeans(**p),
            default_params={"n_clusters": 5, "n_init": 10, "random_state": 42},
        ),
        ModelSpec(
            key="agglomerative_3",
            name="Agglomerative (k=3)",
            family="Hierarchical",
            library="scikit-learn",
            builder=lambda p: AgglomerativeClustering(**p),
            default_params={"n_clusters": 3},
            max_rows=10000,
        ),
        ModelSpec(
            key="gmm_3",
            name="Gaussian Mixture (k=3)",
            family="Probabilistic",
            library="scikit-learn",
            builder=lambda p: GaussianMixture(**p),
            default_params={"n_components": 3, "random_state": 42},
            max_rows=15000,
        ),
        ModelSpec(
            key="dbscan",
            name="DBSCAN",
            family="Density",
            library="scikit-learn",
            builder=lambda p: DBSCAN(**p),
            default_params={"eps": 0.9, "min_samples": 5},
            max_rows=10000,
        ),
    ]
