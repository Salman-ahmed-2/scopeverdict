#!/usr/bin/env bash
set -euo pipefail

PORT_FORWARD_PID=
cleanup() {
  if [[ -n "$PORT_FORWARD_PID" ]]; then
    kill "$PORT_FORWARD_PID" 2>/dev/null || true
    wait "$PORT_FORWARD_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT

check_service() {
  local service=$1
  local local_port=$2
  local service_port=$3
  local path=$4
  local url="http://127.0.0.1:${local_port}${path}"
  kubectl port-forward "svc/${service}" "${local_port}:${service_port}" -n idea-validator &
  PORT_FORWARD_PID=$!

  for attempt in $(seq 1 30); do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then
      printf '%s: ' "$service"
      curl -fsS --max-time 2 "$url"
      echo
      kill "$PORT_FORWARD_PID" 2>/dev/null || true
      wait "$PORT_FORWARD_PID" 2>/dev/null || true
      PORT_FORWARD_PID=
      return 0
    fi
    if ! kill -0 "$PORT_FORWARD_PID" 2>/dev/null; then
      wait "$PORT_FORWARD_PID" || true
      PORT_FORWARD_PID=
      echo "Port-forward for ${service} exited before becoming ready." >&2
      return 1
    fi
    sleep 1
  done

  echo "Service ${service} did not respond at ${path} within 30 seconds." >&2
  return 1
}

check_service gateway 3080 80 /api/ready
check_service orchestrator 3081 8001 /api/ready
check_service tools 3082 8002 /api/ready
check_service kb 3083 8003 /api/ready
check_service scorer 3084 8004 /ready
check_service verdict 3085 8006 /api/health
check_service agentops 3086 8007 /api/ready
echo "All application service smoke checks passed."
