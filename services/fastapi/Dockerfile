# FastAPI model server. Build context is the repository root.

# The shipped model was serialized with scikit-learn 1.9.0, which requires Python 3.11+.
FROM python:3.11-slim

WORKDIR /app

COPY services/fastapi/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY services/fastapi/runtime.py services/fastapi/model.joblib services/fastapi/postal_codes.json ./
COPY services/fastapi/app.py ./

RUN useradd -u 1001 -g 0 -d /app -s /sbin/nologin appuser && \
    chgrp -R 0 /app && chmod -R g=u /app

ENV HOME=/tmp
USER 1001

EXPOSE 8000

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
