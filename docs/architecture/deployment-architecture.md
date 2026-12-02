# Deployment Architecture and Current Readiness

## Summary

The verified application topology is a single Node.js gateway process that
serves both the API and React frontend. Docker Compose, per-module images,
Kubernetes manifests, GitHub Actions, and Jenkins describe deployment
experiments around that application, but do not establish a working distributed
service architecture. In particular, the app does not connect to Redis or
PostgreSQL and does not issue service-to-service HTTP calls.

## Local and container operation

### Node development

`npm run dev` starts `server.ts`, which mounts Express and Vite development
middleware. `npm run build` produces `dist/`; `npm start` starts the same
TypeScript server in production mode and expects that build output.

### Docker Compose

`docker-compose.yml` declares:

- Redis 7 with a health check and host port 6379.
- One `gateway` image built from `services/gateway/Dockerfile`, published on
  host port 3000.
- Named volumes for gateway data and trace files.

The gateway process uses SQLite and the local TTL cache. The compose file passes
`REDIS_URL`, but no app code consumes it, so Redis is not currently a backend
cache. The Docker gateway image builds the SPA and copies the runtime source,
migrations, configuration, rubrics, prompts, evaluation assets, and docs.

### Module-specific image builds

`services/orchestrator`, `tools`, `kb`, and `agentops` Dockerfiles copy selected
TypeScript module directories and start those files with `tsx`; the verdict
image bundles its TypeScript module at build time. Those module files are
library implementations, not standalone HTTP services with request listeners.
`services/scorer` starts a FastAPI example that returns a fixed rubric-style
score; it does not load a trained adapter. These images should be treated as
build artifacts for an incomplete decomposition, not as an independently
validated cluster stack.

Node runtime image stages install npm 12.2.3 because the npm bundled in the
Node 22 Alpine base image contains a critical vulnerable `cross-spawn` release.
The root esbuild dependency matches Vite's supported peer range, so npm can
resolve the image dependencies without bypassing peer checks.

## Kubernetes manifests

The `idea-validator` namespace includes manifests for a gateway deployment and
service, gateway HPA, tool layer, verdict engine, model server, PostgreSQL
StatefulSet with a PVC, ingress, default-deny egress policy, an evaluation job,
and scheduled jobs. Some deployments refer to image tags such as
`sha-placeholder`; the Jenkins pipeline is expected to replace the gateway
image with a built tag.

Manifest review notes:

- The application has no Postgres adapter or initialization wiring. The
  database container in the manifest is therefore not a usable persistence
  backend for the shipped gateway.
- There is no Redis deployment in the listed Kubernetes workload, and the
  application cache is process-local.
- The TypeScript module containers do not expose the HTTP service interfaces
  that a microservice gateway would need.
- The default-deny policy permits DNS and broad pod-to-pod egress within the
  namespace. The tool-layer policy allows outbound TCP 443 to broad public IP
  ranges except the listed private ranges; it does not constrain egress to the
  M5 hostname allow-list.
- A NetworkPolicy only has the intended effect with a supporting Kubernetes
  network plugin; this repository does not verify a live cluster or policy
  enforcement.
- The gateway expects configuration in `verdict-config`, but its manifest
  environment settings and application configuration loader are not a complete
  secret/configuration deployment solution.

Before deploying, validate the manifests against the target cluster, configure
secrets and storage, wire database/cache dependencies, implement health-ready
service behavior for each container, and test the actual network policy with
the chosen CNI.

## Pull-request workflow

`.github/workflows/pr-checks.yml` runs for pull requests targeting `main`:

1. Node 22 setup and `npm ci`.
2. `npm run lint`, `npm run build`, and focused tests for M5, M6, M11, M12, and
   M13.
3. Builds the seven service images and runs a Trivy scan that fails for
   CRITICAL findings.
4. Parses the Kubernetes YAML with Python/PyYAML.

This validates TypeScript/frontend behavior, test-selected functions, image
buildability, image vulnerabilities at the configured severity, and YAML
syntax. It does not deploy the manifests or prove service connectivity,
Postgres/Redis support, live egress restrictions, or model quality.

## Jenkins pipeline

`Jenkinsfile` checks out code, builds and tags images, pushes them with
`scripts/push_images.sh`, applies the namespace/config/deployment/network
manifests, updates the gateway deployment, and runs a smoke test via
`scripts/smoke_test.sh`. A timer path applies evaluation CronJobs and runs
`scripts/check_eval.sh`; failure attempts a gateway rollout undo.

This pipeline requires configured Jenkins credentials, a Docker registry,
cluster access, kubectl, and compatible manifests. It is not executed by local
development commands. Confirm every stage against the intended environment
before relying on rollout or rollback behavior.

## Recommended validation sequence

1. Run lint, unit tests, and the Vite production build.
2. Build the gateway image and launch it in an isolated environment with a
   persistent data volume.
3. Verify `/api/health`, `/api/ready`, sign-in, a complete Validate run, and
   trace persistence across a gateway restart.
4. If progressing toward Kubernetes, first complete and test the Postgres/cache
   adapters and HTTP service boundaries.
5. Apply manifests to a disposable cluster with a known NetworkPolicy-capable
   CNI; test both permitted and denied egress from each pod.
6. Only then enable public ingress and configure secrets, TLS, backups, alerts,
   resource limits, and rollout recovery.

## Related assets

- `docker-compose.yml`
- `services/*/Dockerfile`
- `k8s/namespace.yaml`
- `k8s/configmap.yaml`
- `k8s/deployments.yaml`
- `k8s/networkpolicy.yaml`
- `k8s/cronjobs-and-eval.yaml`
- `.github/workflows/pr-checks.yml`
- `Jenkinsfile`
- `scripts/smoke_test.sh`
- `scripts/check_eval.sh`
