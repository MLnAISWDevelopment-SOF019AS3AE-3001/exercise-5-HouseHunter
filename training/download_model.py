import hashlib
import json
import os
import shutil
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

from mlflow.tracking import MlflowClient


def main() -> None:
    repository = os.environ["GITHUB_REPOSITORY"]
    github_run_id = os.environ["GITHUB_RUN_ID"]
    tracking_uri = os.environ.get("MLFLOW_CLIENT_TRACKING_URI", "http://127.0.0.1:5000")
    experiment_name = "hel_housing_hunter_13mu"
    output_dir = Path(os.environ.get("MODEL_OUTPUT_DIR", "training-output"))
    output_dir.mkdir(parents=True, exist_ok=True)

    client = MlflowClient(tracking_uri=tracking_uri)
    experiment = client.get_experiment_by_name(experiment_name)
    if experiment is None:
        raise RuntimeError(f"MLflow experiment {experiment_name!r} was not found.")

    runs = client.search_runs(
        experiment_ids=[experiment.experiment_id],
        filter_string=(
            f"tags.github_repository = '{repository}' "
            f"and tags.github_run_id = '{github_run_id}' "
            "and tags.selected_model = 'true'"
        ),
        order_by=["attributes.start_time DESC"],
        max_results=1,
    )
    if not runs:
        raise RuntimeError(
            "No selected housing model was found for this GitHub Actions run. "
            "Check the Kubeflow run and MLflow artifact-proxy configuration."
        )

    selected_run = runs[0]
    run_id = selected_run.info.run_id
    hashes = {}
    artifacts = (
        ("exercise_5_househunter_model", "model.joblib"),
        ("exercise_5_househunter_postal_codes", "postal_codes.json"),
    )
    for source_name, artifact_name in artifacts:
        artifact_url = (
            f"{tracking_uri.rstrip('/')}/get-artifact?"
            f"{urlencode({'run_id': run_id, 'path': f'serving/{source_name}'})}"
        )
        destination = output_dir / artifact_name
        with urlopen(artifact_url, timeout=120) as response:
            with destination.open("wb") as file:
                shutil.copyfileobj(response, file)
        hashes[artifact_name] = hashlib.sha256(destination.read_bytes()).hexdigest()

    tags = selected_run.data.tags
    params = selected_run.data.params
    manifest = {
        "format_version": 1,
        "source": {
            "repository": repository,
            "commit": tags.get("git_commit_hash"),
            "github_run_id": github_run_id,
        },
        "release_tag": os.environ.get("MODEL_RELEASE_TAG"),
        "mlflow": {
            "experiment": experiment_name,
            "run_id": run_id,
            "run_name": tags.get("mlflow.runName"),
        },
        "model": {
            "type": params.get("model_type"),
            "metrics": {
                name: float(selected_run.data.metrics[name])
                for name in ("rmse", "mae", "r2")
                if name in selected_run.data.metrics
            },
            "training_environment": {
                name: params[name]
                for name in (
                    "python_version",
                    "scikit_learn_version",
                    "joblib_version",
                    "mlflow_version",
                )
                if name in params
            },
        },
        "files_sha256": hashes,
    }
    (output_dir / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (output_dir / "SHA256SUMS").write_text(
        "".join(f"{digest}  {name}\n" for name, digest in hashes.items()),
        encoding="utf-8",
    )

    print(f"Downloaded selected model from MLflow run {run_id} to {output_dir}.")


if __name__ == "__main__":
    main()
