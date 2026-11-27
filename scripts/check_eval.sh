#!/usr/bin/env bash
set -euo pipefail
kubectl wait --for=condition=complete job/eval-harness -n idea-validator --timeout=180s
kubectl logs job/eval-harness -n idea-validator
