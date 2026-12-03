# FastAPI model server. Build context is the repository root.

# Python 3.10 matches the Exercise 1 training image, which saved the model with scikit-learn 1.0.2.
FROM python:3.10-slim

WORKDIR /app

COPY services/fastapi/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# The image must contain the wrapper and both pickle files.
# The model was fit on scaled columns, so scaler.pkl has to travel with model.pkl.
COPY services/fastapi/runtime.py services/fastapi/contract.json ./
COPY services/fastapi/model/scaler.pkl services/fastapi/model/model.pkl ./model/
COPY services/fastapi/app.py ./

RUN useradd -u 1001 -g 0 -d /app -s /sbin/nologin appuser && \
    chgrp -R 0 /app && chmod -R g=u /app

ENV HOME=/tmp
USER 1001

EXPOSE 8000

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
