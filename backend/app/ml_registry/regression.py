"""Pluggable regression model registry (sklearn + optional GBDT libs)."""

from __future__ import annotations

from sklearn.ensemble import (
    ExtraTreesRegressor,
    HistGradientBoostingRegressor,
    RandomForestRegressor,
)
from sklearn.linear_model import ElasticNet, Lasso, LinearRegression, Ridge
from sklearn.neighbors import KNeighborsRegressor
from sklearn.neural_network import MLPRegressor
from sklearn.svm import SVR
from sklearn.tree import DecisionTreeRegressor

from app.ml_registry.base import ModelSpec


def get_regression_models() -> list[ModelSpec]:
    specs: list[ModelSpec] = [
        ModelSpec(
            key="linear_regression",
            name="Linear Regression",
            family="Linear",
            library="scikit-learn",
            builder=lambda p: LinearRegression(**p),
        ),
        ModelSpec(
            key="ridge",
            name="Ridge Regression",
            family="Linear",
            library="scikit-learn",
            builder=lambda p: Ridge(**p),
            default_params={"alpha": 1.0, "random_state": 42},
        ),
        ModelSpec(
            key="lasso",
            name="Lasso Regression",
            family="Linear",
            library="scikit-learn",
            builder=lambda p: Lasso(**p),
            default_params={"alpha": 0.1, "max_iter": 2000, "random_state": 42},
        ),
        ModelSpec(
            key="elasticnet",
            name="ElasticNet",
            family="Linear",
            library="scikit-learn",
            builder=lambda p: ElasticNet(**p),
            default_params={"alpha": 0.1, "max_iter": 2000, "random_state": 42},
        ),
        ModelSpec(
            key="decision_tree_reg",
            name="Decision Tree",
            family="Tree",
            library="scikit-learn",
            builder=lambda p: DecisionTreeRegressor(**p),
            default_params={"max_depth": 8, "random_state": 42},
        ),
        ModelSpec(
            key="random_forest_reg",
            name="Random Forest",
            family="Ensemble",
            library="scikit-learn",
            builder=lambda p: RandomForestRegressor(**p),
            default_params={"n_estimators": 100, "random_state": 42, "n_jobs": 1},
        ),
        ModelSpec(
            key="extra_trees_reg",
            name="Extra Trees",
            family="Ensemble",
            library="scikit-learn",
            builder=lambda p: ExtraTreesRegressor(**p),
            default_params={"n_estimators": 100, "random_state": 42, "n_jobs": 1},
        ),
        ModelSpec(
            key="gradient_boosting_reg",
            name="Hist Gradient Boosting",
            family="Boosting",
            library="scikit-learn",
            builder=lambda p: HistGradientBoostingRegressor(**p),
            default_params={"max_iter": 100, "max_depth": 6, "random_state": 42},
        ),
        ModelSpec(
            key="knn_reg",
            name="K-Nearest Neighbors",
            family="Instance",
            library="scikit-learn",
            builder=lambda p: KNeighborsRegressor(**p),
            default_params={"n_neighbors": 7},
            max_rows=15000,
        ),
        ModelSpec(
            key="svr",
            name="Support Vector Regressor",
            family="Kernel",
            library="scikit-learn",
            builder=lambda p: SVR(**p),
            default_params={"cache_size": 500},
            max_rows=10000,
        ),
        ModelSpec(
            key="mlp_reg",
            name="Neural Net (MLP)",
            family="Neural",
            library="scikit-learn",
            builder=lambda p: MLPRegressor(**p),
            default_params={"hidden_layer_sizes": (64, 32), "max_iter": 300, "random_state": 42},
            max_rows=20000,
        ),
    ]

    try:
        from xgboost import XGBRegressor

        specs.append(
            ModelSpec(
                key="xgboost_reg",
                name="XGBoost",
                family="Boosting",
                library="xgboost",
                builder=lambda p: XGBRegressor(**p),
                default_params={
                    "n_estimators": 120,
                    "max_depth": 5,
                    "random_state": 42,
                    "n_jobs": 1,
                },
            )
        )
    except ImportError:
        pass

    try:
        from lightgbm import LGBMRegressor

        specs.append(
            ModelSpec(
                key="lightgbm_reg",
                name="LightGBM",
                family="Boosting",
                library="lightgbm",
                builder=lambda p: LGBMRegressor(**p),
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
        from catboost import CatBoostRegressor

        specs.append(
            ModelSpec(
                key="catboost_reg",
                name="CatBoost",
                family="Boosting",
                library="catboost",
                builder=lambda p: CatBoostRegressor(**p),
                default_params={"iterations": 200, "random_seed": 42, "verbose": 0},
            )
        )
    except ImportError:
        pass

    return specs
