#!/usr/bin/env bash
set -euo pipefail
TAG=${1:-latest}
REGISTRY=${DOCKER_REGISTRY:-localhost:5000}
for svc in gateway orchestrator tools kb scorer verdict agentops; do
  docker push "${REGISTRY}/scopeverdict-${svc}:${TAG}"
done
