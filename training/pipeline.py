from kfp import dsl
from kfp.dsl import Dataset, Model, Output


@dsl.component(
    base_image="python:3.11-slim",
    packages_to_install=[
        "boto3>=1.26,<2",
        "joblib>=1.3,<2",
        "mlflow>=2.4.1,<4",
        "numpy>=1.24,<3",
        "pandas>=2.0,<3",
        "scikit-learn==1.9.0",
    ],
)
def train_housing_model(
    data_url: str,
    mlflow_tracking_uri: str,
    mlflow_s3_endpoint_url: str,
    experiment_name: str,
    github_repository: str,
    git_commit_hash: str,
    github_run_id: str,
    exercise_5_househunter_model: Output[Model],
    exercise_5_househunter_postal_codes: Output[Dataset],
) -> str:
    import json
    import os
    import platform
    from pathlib import Path

    import joblib
    import mlflow
    import numpy as np
    import pandas as pd
    import sklearn
    from mlflow.tracking import MlflowClient
    from sklearn.compose import ColumnTransformer
    from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
    from sklearn.linear_model import Ridge
    from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
    from sklearn.model_selection import train_test_split
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import OneHotEncoder

    required_columns = {
        "Vuosi",
        "Postinumero",
        "Talotyyppi",
        "Neliöhinta (EUR/m2)",
    }
    df = pd.read_csv(data_url, encoding="utf-8-sig")
    missing_columns = required_columns.difference(df.columns)
    if missing_columns:
        raise ValueError(f"Training CSV is missing columns: {sorted(missing_columns)}")

    df = df[
        df["Postinumero"]
        .astype("string")
        .str.contains("(Helsinki)", regex=False, na=False)
    ].copy()
    target = "Neliöhinta (EUR/m2)"
    df[target] = pd.to_numeric(df[target], errors="coerce")
    df["Vuosi"] = pd.to_numeric(df["Vuosi"], errors="coerce")
    features = ["Vuosi", "Postinumero", "Talotyyppi"]
    df = df.dropna(subset=[*features, target])
    if len(df) < 2:
        raise ValueError("Training CSV must contain at least two valid Helsinki rows.")

    X = df[features]
    y = df[target].astype(float)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )

    preprocessor = ColumnTransformer(
        transformers=[
            ("cat", OneHotEncoder(handle_unknown="ignore"), ["Postinumero", "Talotyyppi"]),
            ("num", "passthrough", ["Vuosi"]),
        ]
    )
    candidates = [
        ("Ridge_alpha_1.0", Ridge(alpha=1.0)),
        (
            "RandomForest_n200_d15",
            RandomForestRegressor(
                n_estimators=200, max_depth=15, random_state=42
            ),
        ),
        (
            "GradientBoosting_lr0.1_d4",
            GradientBoostingRegressor(
                learning_rate=0.1,
                max_depth=4,
                n_estimators=200,
                random_state=42,
            ),
        ),
    ]

    os.environ["MLFLOW_S3_ENDPOINT_URL"] = mlflow_s3_endpoint_url
    mlflow.set_tracking_uri(mlflow_tracking_uri)
    mlflow.set_experiment(experiment_name)
    client = MlflowClient(tracking_uri=mlflow_tracking_uri)

    best_rmse = float("inf")
    best_pipe = None
    best_run_id = None

    for run_name, model in candidates:
        with mlflow.start_run(run_name=run_name) as run:
            pipe = Pipeline([("prep", preprocessor), ("model", model)])
            pipe.fit(X_train, y_train)
            predictions = pipe.predict(X_test)

            rmse = float(np.sqrt(mean_squared_error(y_test, predictions)))
            mae = float(mean_absolute_error(y_test, predictions))
            r2 = float(r2_score(y_test, predictions))

            mlflow.set_tags(
                {
                    "git_commit_hash": git_commit_hash,
                    "github_repository": github_repository,
                    "github_run_id": github_run_id,
                    "selected_model": "false",
                }
            )
            mlflow.log_param("model_type", type(model).__name__)
            mlflow.log_param("features", ",".join(features))
            mlflow.log_param("python_version", platform.python_version())
            mlflow.log_param("scikit_learn_version", sklearn.__version__)
            mlflow.log_param("joblib_version", joblib.__version__)
            mlflow.log_param("mlflow_version", mlflow.__version__)
            mlflow.log_metric("rmse", rmse)
            mlflow.log_metric("mae", mae)
            mlflow.log_metric("r2", r2)
            print(f"{run_name} -> RMSE: {rmse:.2f} | MAE: {mae:.2f} | R2: {r2:.4f}")

            if rmse < best_rmse:
                best_rmse = rmse
                best_pipe = pipe
                best_run_id = run.info.run_id

    if best_pipe is None or best_run_id is None:
        raise RuntimeError("Training completed without selecting a model.")

    postal_map = {
        postal_code.split()[0]: postal_code
        for postal_code in sorted(df["Postinumero"].dropna().unique().tolist())
    }
    model_path = Path(exercise_5_househunter_model.path)
    postal_codes_path = Path(exercise_5_househunter_postal_codes.path)
    model_path.parent.mkdir(parents=True, exist_ok=True)
    postal_codes_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(best_pipe, model_path)
    postal_codes_path.write_text(
        json.dumps(postal_map, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    client.set_tag(best_run_id, "selected_model", "true")
    client.log_artifact(best_run_id, str(model_path), artifact_path="serving")
    client.log_artifact(best_run_id, str(postal_codes_path), artifact_path="serving")
    exercise_5_househunter_model.name = "exercise-5-househunter-model"
    exercise_5_househunter_model.metadata["framework"] = "scikit-learn"
    exercise_5_househunter_model.metadata["serialization_format"] = "joblib"
    exercise_5_househunter_postal_codes.name = (
        "exercise-5-househunter-postal-codes"
    )

    print(
        f"Selected run {best_run_id} with RMSE {best_rmse:.2f}; "
        "wrote KFP outputs and logged serving files as MLflow run artifacts."
    )
    return best_run_id


@dsl.pipeline(
    name="hel-housing-price-training",
    description="Train and compare Helsinki housing price regressors.",
)
def housing_price_training_pipeline(
    data_url: str,
    mlflow_tracking_uri: str,
    mlflow_s3_endpoint_url: str,
    experiment_name: str,
    github_repository: str,
    git_commit_hash: str,
    github_run_id: str,
):
    from kfp import kubernetes

    train_task = train_housing_model(
        data_url=data_url,
        mlflow_tracking_uri=mlflow_tracking_uri,
        mlflow_s3_endpoint_url=mlflow_s3_endpoint_url,
        experiment_name=experiment_name,
        github_repository=github_repository,
        git_commit_hash=git_commit_hash,
        github_run_id=github_run_id,
    )
    kubernetes.use_secret_as_env(
        task=train_task,
        secret_name="aws-secret",
        secret_key_to_env={
            "AWS_ACCESS_KEY_ID": "AWS_ACCESS_KEY_ID",
            "AWS_SECRET_ACCESS_KEY": "AWS_SECRET_ACCESS_KEY",
        },
    )
