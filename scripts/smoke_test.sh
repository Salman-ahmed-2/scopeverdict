#!/usr/bin/env bash
set -euo pipefail
kubectl port-forward svc/gateway 3080:80 -n idea-validator &
PF_PID=$!
trap "kill $PF_PID || true" EXIT
sleep 3
curl -fsS http://127.0.0.1:3080/api/health
curl -fsS http://127.0.0.1:3080/api/ready
echo "Smoke test passed."
