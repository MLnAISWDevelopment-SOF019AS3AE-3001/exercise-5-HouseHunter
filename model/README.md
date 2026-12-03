# Model files

`scaler.pkl` remembers how the measurements were adjusted before training.

`model.pkl` is the model trained on those adjusted numbers.

A model file is often too large to keep in git. MLflow stores those files in separate storage, such as S3. These two files are small, so this exercise commits them. The branch can then be built as it is, and the committed files can be compared with the run that saved them.

The copies in this folder on `main` are a stand-in, so the image can build. On your branch, replace both with the two files from your own week 2 run. Find that run by the git commit of the week 2 push: the Kubeflow run name ends with your branch and the first 7 characters of that commit, and MLflow stores the same commit as `git_commit_hash`. Do not take the files from another person's run. The week 3 run is not the pair you deploy.

`runtime.py` loads them. Both images copy them. The images install scikit-learn 1.0.2, the version that saved the Exercise 1 files.

`scripts/train_baseline_model.py` is how the stand-in pair was produced. It is not your Exercise 1 run.
