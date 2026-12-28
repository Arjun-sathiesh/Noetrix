"""Pluggable classification model registry (sklearn + optional GBDT libs)."""

from __future__ import annotations

from sklearn.ensemble import (
    AdaBoostClassifier,
    ExtraTreesClassifier,
    HistGradientBoostingClassifier,
    RandomForestClassifier,
)
from sklearn.linear_model import LogisticRegression
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

from app.ml_registry.base import ModelSpec


def get_classification_models() -> list[ModelSpec]:
    specs: list[ModelSpec] = [
        ModelSpec(
            key="logistic_regression",
            name="Logistic Regression",
            family="Linear",
            library="scikit-learn",
            builder=lambda p: LogisticRegression(**p),
            default_params={"max_iter": 250, "random_state": 42},
        ),
        ModelSpec(
            key="decision_tree_cls",
            name="Decision Tree",
            family="Tree",
            library="scikit-learn",
            builder=lambda p: DecisionTreeClassifier(**p),
            default_params={"max_depth": 8, "random_state": 42},
        ),
        ModelSpec(
            key="random_forest_cls",
            name="Random Forest",
            family="Ensemble",
            library="scikit-learn",
            builder=lambda p: RandomForestClassifier(**p),
            default_params={"n_estimators": 80, "random_state": 42, "n_jobs": 1},
        ),
        ModelSpec(
            key="extra_trees_cls",
            name="Extra Trees",
            family="Ensemble",
            library="scikit-learn",
            builder=lambda p: ExtraTreesClassifier(**p),
            default_params={"n_estimators": 80, "random_state": 42, "n_jobs": 1},
        ),
        ModelSpec(
            key="gradient_boosting_cls",
            name="Hist Gradient Boosting",
            family="Boosting",
            library="scikit-learn",
            builder=lambda p: HistGradientBoostingClassifier(**p),
            default_params={
                "max_iter": 60,
                "max_depth": 5,
                "early_stopping": True,
                "random_state": 42,
            },
        ),
        ModelSpec(
            key="adaboost_cls",
            name="AdaBoost",
            family="Boosting",
            library="scikit-learn",
            builder=lambda p: AdaBoostClassifier(**p),
            default_params={"n_estimators": 50, "random_state": 42},
        ),
        ModelSpec(
            key="knn_cls",
            name="K-Nearest Neighbors",
            family="Instance",
            library="scikit-learn",
            builder=lambda p: KNeighborsClassifier(**p),
            default_params={"n_neighbors": 7},
            max_rows=10000,
        ),
        ModelSpec(
            key="svc",
            name="Support Vector Machine (RBF)",
            family="Kernel",
            library="scikit-learn",
            builder=lambda p: SVC(**p),
            default_params={"probability": True, "cache_size": 500, "random_state": 42},
            max_rows=10000,
        ),
        ModelSpec(
            key="naive_bayes",
            name="Gaussian Naive Bayes",
            family="Probabilistic",
            library="scikit-learn",
            builder=lambda p: GaussianNB(**p),
        ),
        ModelSpec(
            key="mlp_cls",
            name="Neural Net (MLP)",
            family="Neural",
            library="scikit-learn",
            builder=lambda p: MLPClassifier(**p),
            default_params={
                "hidden_layer_sizes": (32,),
                "early_stopping": True,
                "max_iter": 120,
                "random_state": 42,
            },
            max_rows=10000,
        ),
    ]

    # Auto-register optional GBDT libraries if installed
    try:
        from xgboost import XGBClassifier

        specs.append(
            ModelSpec(
                key="xgboost_cls",
                name="XGBoost",
                family="Boosting",
                library="xgboost",
                builder=lambda p: XGBClassifier(**p),
                default_params={
                    "n_estimators": 120,
                    "max_depth": 5,
                    "eval_metric": "logloss",
                    "random_state": 42,
                    "n_jobs": 1,
                },
            )
        )
    except ImportError:
        pass

    try:
        from lightgbm import LGBMClassifier

        specs.append(
            ModelSpec(
                key="lightgbm_cls",
                name="LightGBM",
                family="Boosting",
                library="lightgbm",
                builder=lambda p: LGBMClassifier(**p),
                default_params={
                    "n_estimators": 120,
                    "num_leaves": 31,
                    "random_state": 42,
                    "n_jobs": 1,
                    "verbose": -1,
                },
            )
        )
    except ImportError:
        pass

    try:
        from catboost import CatBoostClassifier

        specs.append(
            ModelSpec(
                key="catboost_cls",
                name="CatBoost",
                family="Boosting",
                library="catboost",
                builder=lambda p: CatBoostClassifier(**p),
                default_params={"iterations": 200, "random_seed": 42, "verbose": 0},
            )
        )
    except ImportError:
        pass

    return specs
