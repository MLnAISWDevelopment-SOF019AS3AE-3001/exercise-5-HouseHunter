# Housing-price agent API.
# Build context is the repository root; this service lives under services/agent/.

FROM python:3.12-slim

LABEL description="Helsinki housing-price agent API"

WORKDIR /app

COPY --from=ghcr.io/astral-sh/uv:latest /uv /bin/uv

COPY services/agent/api/requirements.txt .

RUN uv pip install --system --no-cache -r requirements.txt

COPY services/agent/api/ .

RUN useradd -u 1001 -g 0 -d /app -s /sbin/nologin appuser && \
    chgrp -R 0 /app && chmod -R g=u /app

ENV HOME=/app

USER 1001

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
