import importlib.util
import json
import sys
import types
import unittest
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import parse_qs, urlparse
from unittest.mock import patch


def load_download_model_module():
    mlflow_module = types.ModuleType("mlflow")
    tracking_module = types.ModuleType("mlflow.tracking")
    tracking_module.MlflowClient = object
    mlflow_module.tracking = tracking_module

    module_path = Path(__file__).parents[1] / "download_model.py"
    spec = importlib.util.spec_from_file_location(
        "download_model_under_test",
        module_path,
    )
    module = importlib.util.module_from_spec(spec)
    with patch.dict(
        sys.modules,
        {"mlflow": mlflow_module, "mlflow.tracking": tracking_module},
    ):
        spec.loader.exec_module(module)
    return module


class DownloadModelTest(unittest.TestCase):
    def test_downloads_kfp_output_names_to_release_filenames(self):
        module = load_download_model_module()
        requested_paths = []
        run = types.SimpleNamespace(
            info=types.SimpleNamespace(run_id="run-id"),
            data=types.SimpleNamespace(
                tags={"git_commit_hash": "commit", "mlflow.runName": "run"},
                params={"model_type": "Ridge"},
                metrics={"rmse": 1.0, "mae": 2.0, "r2": 0.5},
            ),
        )

        class FakeMlflowClient:
            def __init__(self, tracking_uri):
                self.tracking_uri = tracking_uri

            def get_experiment_by_name(self, name):
                return types.SimpleNamespace(experiment_id="experiment-id")

            def search_runs(self, **kwargs):
                return [run]

        module.MlflowClient = FakeMlflowClient

        def fake_urlopen(url, timeout):
            parsed_url = urlparse(url)
            query = parse_qs(parsed_url.query)
            self.assertEqual(parsed_url.path, "/get-artifact")
            self.assertEqual(query["run_id"], ["run-id"])
            requested_paths.append(query["path"][0])
            return BytesIO(requested_paths[-1].encode())

        module.urlopen = fake_urlopen
        with TemporaryDirectory() as output_dir, patch.dict(
            "os.environ",
            {
                "GITHUB_REPOSITORY": "owner/repo",
                "GITHUB_RUN_ID": "123",
                "MODEL_OUTPUT_DIR": output_dir,
            },
        ):
            module.main()

            output_path = Path(output_dir)
            self.assertEqual(
                requested_paths,
                [
                    "serving/exercise_5_househunter_model",
                    "serving/exercise_5_househunter_postal_codes",
                ],
            )
            self.assertEqual(
                (output_path / "model.joblib").read_bytes(),
                b"serving/exercise_5_househunter_model",
            )
            self.assertEqual(
                (output_path / "postal_codes.json").read_bytes(),
                b"serving/exercise_5_househunter_postal_codes",
            )
            manifest = json.loads((output_path / "manifest.json").read_text())
            self.assertEqual(
                set(manifest["files_sha256"]),
                {"model.joblib", "postal_codes.json"},
            )


if __name__ == "__main__":
    unittest.main()
