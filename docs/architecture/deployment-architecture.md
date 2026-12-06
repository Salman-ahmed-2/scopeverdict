# Deployment Architecture and Current Readiness

## Summary

The local development topology is one Node.js gateway process serving the API
and React frontend. Docker Compose and Kubernetes additionally run an
authenticated M11 verdict HTTP service called by gateway workflows. Other
module images remain experiments rather than working services. PostgreSQL and
Redis are still not connected to application data or cache behavior.

## Local and container operation

### Node development

`npm run dev` starts `server.ts`, which mounts Express and Vite development
middleware. `npm run build` produces `dist/`; `npm start` starts the same
TypeScript server in production mode and expects that build output.

### Docker Compose

`docker-compose.yml` declares:

- Redis 7 with a health check and host port 6379.
- A `verdict` service built from `services/verdict/Dockerfile`, with health
  checks and a shared internal authentication token.
- A `gateway` image built from `services/gateway/Dockerfile`, published on
  host port 3000 and configured to call the verdict service.
- Named volumes for gateway data and trace files.

The gateway process still uses SQLite and the local TTL cache. Compose passes
`REDIS_URL`, but the application does not consume it; Redis is not currently a
backend cache. No active service connects to PostgreSQL.

### Module-specific image builds

The verdict Dockerfile now runs a standalone authenticated HTTP service around
the deterministic M11 engine. `services/orchestrator`, `tools`, `kb`, and
`agentops` still start library modules rather than HTTP services.
`services/scorer` starts a FastAPI example that returns a fixed rubric-style
score; it does not load a trained adapter. Do not treat those images as
independently deployable services.

Node runtime image stages install npm 12.2.3 because the npm bundled in the
Node 22 Alpine base image contains a critical vulnerable `cross-spawn` release.
The root esbuild dependency matches Vite's supported peer range, so npm can
resolve the image dependencies without bypassing peer checks.

## Kubernetes manifests

The active `idea-validator` manifests define a gateway Deployment and a
separate M11 verdict Deployment/ClusterIP Service, with persistent volumes for
gateway SQLite data and trace files. The gateway runs one replica because
workflow state and cache remain process-local. The verdict service is reached
over HTTP and accepts requests only with the shared internal token; its
NetworkPolicy ingress is limited to the gateway. Jenkins deploys these two
images. Other module Deployments, the HPA, and
`k8s/cronjobs-and-eval.yaml` are not active.

Manifest review notes:

- The application has no Postgres adapter or initialization wiring.
  PostgreSQL is not part of the active application manifest or a usable
  persistence backend for the shipped gateway. Previously created StatefulSets
  and their PVCs are not automatically deleted, to avoid destroying data.
- There is no Redis deployment in the Kubernetes workload, and the application
  cache is process-local.
- The TypeScript module images other than the M11 verdict service do not expose
  HTTP service interfaces.
- M5 runs inside the gateway process, so Kubernetes cannot isolate its
  outbound requests from other code in that pod. The NetworkPolicy allows
  gateway HTTPS egress (excluding private and link-local ranges), DNS, and
  namespace-local pod traffic; it blocks external egress from other pods.
- Calico v3.33.1 is installed on the local single-node Docker Desktop cluster
  with the observed `10.244.0.0/24` pod CIDR; kindnet was removed. The gateway
  and CoreDNS were recreated on Calico. A permitted gateway HTTPS request to
  Stack Exchange returned HTTP 200. A new non-gateway pod resolved DNS but its
  Stack Exchange HTTPS request timed out under the default-deny policy, so both
  paths were verified for S11.
- This was a targeted migration, not a restart of every existing cluster
  workload. Unrelated pods and the disconnected PostgreSQL pod were left
  running and were not individually migrated or policy-tested.
- The gateway expects configuration in `verdict-config`, but its manifest
  environment settings and application configuration loader are not a complete
  secret/configuration deployment solution.

Before deploying, validate the manifests against the target cluster, configure
secrets and storage, wire database/cache dependencies, implement health-ready
service behavior for each container, and test the actual network policy with
the chosen CNI.

## Pull-request workflow

`.github/workflows/pr-checks.yml` runs for pull requests targeting `main`:

1. Node 22 setup and `npm ci --legacy-peer-deps` using the tracked lockfile.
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

`Jenkinsfile` checks out code, builds and tags the module image artifacts,
pushes them with `scripts/push_images.sh`, applies the namespace/config/active
deployment/network manifests, provisions the internal-service token from the
Jenkins `internal-service-token` credential, removes legacy non-service
Deployments and HPA, updates the gateway and verdict Deployments, and runs a
gateway smoke test via `scripts/smoke_test.sh`. Failure attempts rollbacks of
both Deployments. The old
nightly evaluation path has been disabled because its Job invokes a library
image rather than a working evaluation service.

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
4. Complete and test the Postgres/Redis adapters and extract the remaining
   service boundaries.
5. Apply manifests to a disposable cluster with a known NetworkPolicy-capable
   CNI; test permitted HTTPS from the gateway and denied external egress from a
   non-gateway pod.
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
