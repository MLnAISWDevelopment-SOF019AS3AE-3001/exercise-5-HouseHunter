# Housing-price MCP server. Build context is the repository root.
FROM python:3.12-slim

LABEL description="Exercise 5 housing-price MCP server"

WORKDIR /app

COPY services/mcp/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY services/mcp/ .

RUN useradd -u 1001 -g 0 -d /app -s /sbin/nologin appuser && \
    chgrp -R 0 /app && chmod -R g=u /app

USER 1001

EXPOSE 8000

CMD ["python", "server.py"]
