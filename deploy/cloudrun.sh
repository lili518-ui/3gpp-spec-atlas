#!/bin/bash
# Deploy the Atlas MCP server to Google Cloud Run as a public, read-only HTTPS endpoint.
#
# Usage (from the repository root, after `gcloud auth login` and `gcloud config set project ...`):
#   bash deploy/cloudrun.sh
# Optional overrides: PROJECT=my-project REGION=us-east1 SERVICE=atlas-mcp bash deploy/cloudrun.sh
#
# What it does: enables the three APIs it needs, builds the image with Cloud Build from the
# Dockerfile (the database is built from index.html and validated inside the build), deploys it
# with hard cost caps, keeps only the two newest images, and checks the live service.
set -euo pipefail

command -v gcloud >/dev/null || { echo "gcloud is not installed: see the README section 'Deploy to Cloud Run'."; exit 1; }
cd "$(dirname "$0")/.."
[ -f Dockerfile ] && [ -f index.html ] || { echo "Run this from the 3gpp-spec-atlas repository."; exit 1; }

PROJECT="${PROJECT:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${REGION:-us-central1}"     # the region Cloud Run's free tier is priced on
SERVICE="${SERVICE:-atlas-mcp}"
[ -n "$PROJECT" ] || { echo "No project set: run  gcloud config set project YOUR_PROJECT_ID"; exit 1; }
ACCOUNT="$(gcloud config get-value account 2>/dev/null)"
[ -n "$ACCOUNT" ] || { echo "Not signed in: run  gcloud auth login"; exit 1; }

echo "Project $PROJECT, region $REGION, service $SERVICE, account $ACCOUNT"

echo "== Enabling Cloud Run, Cloud Build and Artifact Registry (no-op if already on)"
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  --project "$PROJECT"

echo "== Building and deploying (Cloud Build, about 3 to 5 minutes)"
# Cost caps: scale to zero when idle, at most 2 instances, 20 requests per instance, 60 s per request.
gcloud run deploy "$SERVICE" \
  --source . \
  --project "$PROJECT" \
  --region "$REGION" \
  --allow-unauthenticated \
  --port 8080 \
  --cpu 1 \
  --memory 1Gi \
  --concurrency 20 \
  --min-instances 0 \
  --max-instances 2 \
  --timeout 60 \
  --cpu-boost \
  --labels app=atlas-mcp \
  --quiet

echo "== Keeping only the two newest images (Artifact Registry stores 0.5 GB free)"
POLICY="$(mktemp)"
cat > "$POLICY" <<'EOF'
[
  {"name": "keep-two-newest", "action": {"type": "Keep"}, "mostRecentVersions": {"keepCount": 2}},
  {"name": "delete-older", "action": {"type": "Delete"}, "condition": {"olderThan": "1d"}}
]
EOF
gcloud artifacts repositories set-cleanup-policies cloud-run-source-deploy \
  --project "$PROJECT" --location "$REGION" --policy "$POLICY" --no-dry-run --quiet >/dev/null \
  || echo "   (could not set the cleanup policy; old images can be deleted by hand in Artifact Registry)"
rm -f "$POLICY"

URL="$(gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format 'value(status.url)')"
echo "== Checking $URL"
curl -fsS "$URL/healthz" && echo
curl -fsS "$URL/" && echo

cat <<EOF

Deployed. MCP endpoint (streamable HTTP):
  $URL/mcp

Add it to Claude Code (user scope, any folder):
  claude mcp add -s user --transport http atlas-cloud $URL/mcp
EOF
