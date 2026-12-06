# Atlas MCP server for Cloud Run (or any container host).
# The database is built from index.html at image build time and checked against the page,
# so every image carries data that matches the published Atlas exactly.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/mcp \
    PORT=8080

WORKDIR /app/mcp
RUN pip install --no-cache-dir "mcp==2.3.0" "pyyaml>=6"

COPY mcp/atlas_core ./atlas_core
COPY mcp/atlas_mcp ./atlas_mcp
COPY mcp/lexicon ./lexicon
COPY mcp/routes ./routes
COPY index.html /tmp/index.html

RUN python -m atlas_core.build --page /tmp/index.html --out dist \
 && python -m atlas_core.validate \
 && rm /tmp/index.html \
 && useradd --system --no-create-home atlas

USER atlas
EXPOSE 8080
CMD ["python", "-m", "atlas_mcp.server", "--http"]
