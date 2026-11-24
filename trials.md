# Trials

Record one turn in each mode. The prompt is yours. Paste the trace and the answer from the chat page, and write what changed because of what that mode could use.

## Notes

Prompt: 
What does residual sugar measure, and is it the same thing as the quality score?

Trace:
```json
[
  {
    "tool": "search_notes",
    "arguments": {
      "query": "residual sugar"
    },
    "result": "[measurements, page 4] Residual sugar\nResidual sugar is the sugar left after fermentation, recorded in grams per litre. A dry wine has little residual sugar. A sweet wine has more. Residual sugar is a laboratory measurement. It is not the same thing as the quality score. Dropping this column, as one Exercise 1 option does, changes the inputs of the prediction model. It does not redefine quality.\n\n[examples, page 1] North cellar sample A\nSample A is a red wine. The lab sheet lists residual sugar at 2.1 grams per litre, so the notes call it dry. Alcohol is 9.4 percent by volume. Volatile acidity is 0.70 grams per litre, which the measurement notes treat as high. The sheet does not give a quality score.\n\n[examples, page 3] How to read a sheet\nRead the measurement, then use the measurement notes to say what the number refers to. A sweet sample and a dry sample can both be well or poorly regarded by tasters. Sweetness is residual sugar. Regard is the quality score. The notes keep those apart.\n\n[examples, page 2] South cellar sample B\nSample B is a white wine. Residual sugar is 12.6 grams per litre, so the notes call it sweet. Alcohol is 11.2 percent by volume. Citric acid is 0.49 grams per litre. The sheet does not give a quality score."
  },
  {
    "tool": "search_notes",
    "arguments": {
      "query": "quality score"
    },
    "result": "[dataset, page 2] The quality score\nQuality is a sensory score given by tasters. It is not computed from residual sugar, alcohol, or any other laboratory column. A later exercise asks a deployed model to estimate that score from the measurements. This assistant only explains the notes. It does not estimate a quality score, and it must say so when someone asks for one.\n\n[examples, page 2] South cellar sample B\nSample B is a white wine. Residual sugar is 12.6 grams per litre, so the notes call it sweet. Alcohol is 11.2 percent by volume. Citric acid is 0.49 grams per litre. The sheet does not give a quality score.\n\n[examples, page 1] North cellar sample A\nSample A is a red wine. The lab sheet lists residual sugar at 2.1 grams per litre, so the notes call it dry. Alcohol is 9.4 percent by volume. Volatile acidity is 0.70 grams per litre, which the measurement notes treat as high. The sheet does not give a quality score.\n\n[examples, page 3] How to read a sheet\nRead the measurement, then use the measurement notes to say what the number refers to. A sweet sample and a dry sample can both be well or poorly regarded by tasters. Sweetness is residual sugar. Regard is the quality score. The notes keep those apart."
  }
]
```

Answer:
Residual sugar measures the sugar left after fermentation, and it is recorded in grams per litre [measurements, page 4].

It is not the same thing as the quality score [measurements, page 4]. While residual sugar is a laboratory measurement of sweetness, the quality score is a sensory score given by tasters [dataset, page 2, examples, page 3].

What this mode changed:
This mode only allows the search_notes tool.

## Estimate

Prompt: 
Estimate the wine quality score from these lab measurements: fixed acidity 7.4, volatile acidity 0.70, citric acid 0.00, residual sugar 1.9, chlorides 0.076, free sulfur dioxide 11, total sulfur dioxide 34, density 0.9978, pH 3.51, sulphates 0.56, and alcohol 9.4.

Trace:
```json
[
  {
    "tool": "predict_quality",
    "arguments": {
      "alcohol": 9.4,
      "chlorides": 0.076,
      "citric acid": 0,
      "density": 0.9978,
      "fixed acidity": 7.4,
      "free sulfur dioxide": 11,
      "pH": 3.51,
      "residual sugar": 1.9,
      "sulphates": 0.56,
      "total sulfur dioxide": 34,
      "volatile acidity": 0.7
    },
    "result": "{\"quality\": 5.530252221640511}"
  }
]
```

Answer:
The estimated wine quality score based on the provided laboratory measurements is 5.53.

What this mode changed: 
This mode only allows the predict_quality tool.

## Both

Prompt: 
Estimate the wine quality score from these lab measurements: fixed acidity 7.4, volatile acidity 0.70, citric acid 0.00, residual sugar 1.9, chlorides 0.076, free sulfur dioxide 11, total sulfur dioxide 34, density 0.9978, pH 3.51, sulphates 0.56, and alcohol 9.4. Explain the most important measurement given.

Trace:
```json
[
  {
    "tool": "predict_quality",
    "arguments": {
      "alcohol": 9.4,
      "chlorides": 0.076,
      "citric acid": 0,
      "density": 0.9978,
      "fixed acidity": 7.4,
      "free sulfur dioxide": 11,
      "pH": 3.51,
      "residual sugar": 1.9,
      "sulphates": 0.56,
      "total sulfur dioxide": 34,
      "volatile acidity": 0.7
    },
    "result": "{\"quality\": 5.530252221640511}"
  },
  {
    "tool": "search_notes",
    "arguments": {
      "query": "most important measurement for wine quality"
    },
    "result": "[measurements, page 5] Chlorides\nChlorides estimate the salt in the wine, recorded in grams per litre.\n\n[measurements, page 3] Citric acid\nCitric acid is one acid in the wine, recorded in grams per litre. It can add freshness. It is not a score of how good the wine is.\n\n[measurements, page 7] Density\nDensity is the mass of the wine relative to water. Residual sugar and alcohol both move this number.\n\n[examples, page 1] North cellar sample A\nSample A is a red wine. The lab sheet lists residual sugar at 2.1 grams per litre, so the notes call it dry. Alcohol is 9.4 percent by volume. Volatile acidity is 0.70 grams per litre, which the measurement notes treat as high. The sheet does not give a quality score."
  },
  {
    "tool": "search_notes",
    "arguments": {
      "query": "important measurement quality"
    },
    "result": "[examples, page 3] How to read a sheet\nRead the measurement, then use the measurement notes to say what the number refers to. A sweet sample and a dry sample can both be well or poorly regarded by tasters. Sweetness is residual sugar. Regard is the quality score. The notes keep those apart.\n\n[dataset, page 2] The quality score\nQuality is a sensory score given by tasters. It is not computed from residual sugar, alcohol, or any other laboratory column. A later exercise asks a deployed model to estimate that score from the measurements. This assistant only explains the notes. It does not estimate a quality score, and it must say so when someone asks for one.\n\n[measurements, page 9] Sulphates\nSulphates are a preservative measurement, recorded in grams per litre. They are not the same column as sulfur dioxide.\n\n[examples, page 1] North cellar sample A\nSample A is a red wine. The lab sheet lists residual sugar at 2.1 grams per litre, so the notes call it dry. Alcohol is 9.4 percent by volume. Volatile acidity is 0.70 grams per litre, which the measurement notes treat as high. The sheet does not give a quality score."
  }
]
```

Answer:
The estimated wine quality score for these measurements is 5.530252221640511. 

Regarding the measurements provided, the measurement notes treat a volatile acidity of 0.70 grams per litre as high [examples, page 1].


What this mode changed: 
This mode allows both search_notes and predict_quality tools.

## Model alone

Prompt: 
What does residual sugar measure? Give some examples of residual sugar.

Trace:
```json
[]
```

Answer:
Residual sugar is a laboratory measurement that determines the amount of natural grape sugar remaining in the wine after the fermentation process has concluded. It is typically measured in grams per liter (g/L).

Examples of residual sugar levels include:
* **Dry wines:** Very low levels of residual sugar (typically less than 4 g/L).
* **Off-dry or medium-dry wines:** Moderate levels of residual sugar (typically between 4 and 12 g/L).
* **Sweet or dessert wines:** High levels of residual sugar (typically exceeding 45 g/L).

What this mode changed: 
This mode does not allow any tools.
