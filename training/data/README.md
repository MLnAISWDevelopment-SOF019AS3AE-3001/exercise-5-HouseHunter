# Training data

Place the Statistics Finland `13mu` CSV here as
`13mu_20261201-121615.csv`. The Kubeflow pipeline reads the file from the exact
Git commit being trained, so the CSV must be committed with the training code.

The file is expected to be semicolon-delimited UTF-8 (optionally with a BOM)
and contain `Vuosi`, `Postinumero`, `Talotyyppi`, and `Neliöhinta (EUR/m2)`
columns. Do not put credentials or private customer data in this directory.
