import os
from pathlib import Path

import kfp

from training.pipeline import housing_price_training_pipeline

DATA_FILE = "13mu_20261201-121615.csv"
DEFAULT_MLFLOW_TRACKING_URI = "http://mlflow.mlflow.svc.cluster.local:5000"
DEFAULT_MLFLOW_S3_ENDPOINT_URL = (
    "http://mlflow-minio-service.mlflow.svc.cluster.local:9000"
)


def main() -> None:
    repository = os.environ["GITHUB_REPOSITORY"]
    commit_hash = os.environ["GITHUB_SHA"]
    github_run_id = os.environ["GITHUB_RUN_ID"]
    csv_path = Path("training/data") / DATA_FILE
    if not csv_path.is_file():
        raise FileNotFoundError(
            f"Missing training data: {csv_path}. Add the CSV as described in "
            "training/data/README.md."
        )

    data_url = (
        f"https://raw.githubusercontent.com/{repository}/{commit_hash}/"
        f"training/data/{DATA_FILE}"
    )
    tracking_uri = os.environ.get(
        "CLUSTER_MLFLOW_TRACKING_URI", DEFAULT_MLFLOW_TRACKING_URI
    )
    s3_endpoint_url = os.environ.get(
        "CLUSTER_MLFLOW_S3_ENDPOINT_URL", DEFAULT_MLFLOW_S3_ENDPOINT_URL
    )
    namespace = os.environ.get("KUBEFLOW_NAMESPACE", "kubeflow-user-example-com")
    client = kfp.Client(host=os.environ.get("KFP_ENDPOINT", "http://127.0.0.1:8080"))
    run_name = f"housing-{commit_hash[:7]}-{github_run_id}"

    result = client.create_run_from_pipeline_func(
        pipeline_func=housing_price_training_pipeline,
        arguments={
            "data_url": data_url,
            "mlflow_tracking_uri": tracking_uri,
            "mlflow_s3_endpoint_url": s3_endpoint_url,
            "experiment_name": "hel_housing_hunter_13mu",
            "github_repository": repository,
            "git_commit_hash": commit_hash,
            "github_run_id": github_run_id,
        },
        run_name=run_name,
        experiment_name="hel_housing_hunter_13mu",
        enable_caching=False,
        namespace=namespace,
    )
    print(f"Submitted Kubeflow run: {result.run_id}")

    completed = client.wait_for_run_completion(result.run_id, timeout=7200)
    status = completed.state
    if status is None or status.lower() != "succeeded":
        run_error = getattr(completed, "error", None)
        error_message = getattr(run_error, "message", None)
        error_detail = f" Backend error: {error_message}" if error_message else ""
        raise RuntimeError(
            f"Kubeflow run {result.run_id} ended with status {status!r}."
            f"{error_detail}"
        )
    print(f"Kubeflow run {result.run_id} completed successfully.")


if __name__ == "__main__":
    main()
