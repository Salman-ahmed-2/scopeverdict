# Deployment Architecture and Current Readiness

## Summary

The local development topology is one Node.js gateway process serving the API
and React frontend. Docker Compose runs that gateway, an authenticated M11
verdict HTTP service, PostgreSQL, and Redis. Kubernetes manifests define seven application
workloads: gateway, M3 orchestrator, M5 tools, M6 knowledge base, M10 example
scorer, M11 verdict, and M13 AgenticOps, plus Redis. The additional module
images now expose HTTP APIs, but gateway routes still use most modules
in-process. PostgreSQL-backed application persistence is implemented but has
not yet been verified against a live PostgreSQL deployment.

## Local and container operation

### Node development

`npm run dev` starts `server.ts`, which mounts Express and Vite development
middleware. `npm run build` produces `dist/`; `npm start` starts the same
TypeScript server in production mode and expects that build output.

### Docker Compose

`docker-compose.yml` declares:

- PostgreSQL 16 with a persistent named volume and a health check.
- Redis 7 with an internal health check, used for shared cache paths.
- A `verdict` service built from `services/verdict/Dockerfile`, with health
  checks and a shared internal authentication token.
- A `tools` service built from `services/tools/Dockerfile`, with health checks,
  Redis-backed M5 caches, and the shared internal authentication token.
- A `scorer` service built from `services/scorer/Dockerfile`, with the local
  adapter directory mounted read-only and the Qwen base model downloaded at
  startup. The gateway calls it through `SCORER_URL`.
- A `gateway` image built from `services/gateway/Dockerfile`, published on
  host port 3000 and configured to call the verdict, tools, and scorer
  services.
- A named volume for PostgreSQL and a named volume for legacy gateway traces.

The gateway receives `DATABASE_URL`, `REDIS_URL`, and `SCORER_URL` from Compose
and waits for its database, cache, verdict, and tools dependencies to be
healthy; it starts while the scorer loads the base model. PostgreSQL
stores application records and PostgreSQL-backed M3 jobs; M5 responses and
robots policies, M6 retrieval results, and verdict cache entries use Redis
with TTLs. Other cache keys remain process-local.

### Module-specific image builds

The M3, M5, M6, M11, and M13 Dockerfiles run their HTTP entry points and expose
health/readiness routes. M3, M5, M6, and M13 operation routes require the
internal bearer token. The M6 and M13 services use the configured PostgreSQL
database in Kubernetes; legacy M13 JSONL files remain readable from persistent
storage. The gateway routes M4 fetches through M5 when `TOOLS_SERVICE_URL` is configured.
M3, M6, and M13 APIs remain separately callable but are not wired into the
gateway workflow. The M10 FastAPI scorer loads a QLoRA adapter when its adapter
directory is mounted and the base model can be downloaded from Hugging Face.
The Kubernetes example does not provision or mount the adapter artifact, so
that deployment is not ready to serve the fine-tuned model without additional
runtime configuration.

Node runtime image stages install npm 12.2.3 because the npm bundled in the
Node 22 Alpine base image contains a critical vulnerable `cross-spawn` release.
The root esbuild dependency matches Vite's supported peer range, so npm can
resolve the image dependencies without bypassing peer checks.

## Kubernetes manifests

The `idea-validator` manifests define seven application Deployments, the
PostgreSQL StatefulSet and service, and Redis. PostgreSQL data uses a persistent
volume; Redis is an ephemeral cache. The PostgreSQL deployment expects the
`scopeverdict-postgres` Secret with `database`, `username`, `password`, and
`url` keys and `scopeverdict-session` Secret with a `secret` key to be
provisioned before applying the manifests. The session value must be at least
32 bytes and is injected into the gateway and orchestrator workloads. The
gateway and M11 verdict service have been rolled out previously; the additional
module deployments require a new image build and rollout before they can be
described as running. The gateway remains at one replica pending shared trace
storage and broader multi-replica verification. PostgreSQL-backed M3 jobs can
be claimed by multiple gateway/orchestrator workers, and event streams poll
shared run snapshots. M11 accepts requests only with the shared internal
token. NetworkPolicy ingress is limited to intended in-namespace callers.
Jenkins builds and deploys all seven application images; Redis uses the
official upstream image. The HPA and `k8s/cronjobs-and-eval.yaml` are not
active.

Manifest review notes:

- The application selects PostgreSQL via `DATABASE_URL` and applies numbered
  migrations at startup. Existing SQLite records are not automatically
  migrated. A live PostgreSQL end-to-end rollout has not yet been verified.
- Redis supports M5 response/robots, M6 retrieval, verdict cache entries, and
  atomic gateway/M5 rate limits. Some other cache keys remain process-local;
  new trace steps are persisted in PostgreSQL.
- The M5 tools API is called by M4 through `TOOLS_SERVICE_URL` from both the
  gateway and standalone orchestrator. M3 queue jobs, snapshots, and events
  are shared through PostgreSQL; M6 and M13 APIs are still not wired into
  gateway workflows.
- The NetworkPolicy permits external HTTPS from gateway, orchestrator, and
  tools (excluding private and link-local ranges), DNS, and namespace-local
  pod traffic. Gateway/orchestrator egress remains necessary for optional
  scorer/Gemini calls; restricting scout egress to tools alone would not cover
  those integrations.
- Calico v3.33.1 is installed on the local single-node Docker Desktop cluster
  with the observed `10.244.0.0/24` pod CIDR; kindnet was removed. The gateway
  and CoreDNS were recreated on Calico. A permitted gateway HTTPS request to
  Stack Exchange returned HTTP 200. A new non-gateway pod resolved DNS but its
  Stack Exchange HTTPS request timed out under the default-deny policy, so both
  paths were verified for S11.
- This was a targeted migration, not a restart of every existing cluster
  workload. Unrelated pods and the disconnected PostgreSQL pod were left
  running and were not individually migrated or policy-tested.
- Secrets such as `scopeverdict-postgres`, `scopeverdict-session`, and
  `verdict-config` must be provisioned securely; the manifests do not create or
  populate them.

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
syntax. It does not deploy the manifests or prove live PostgreSQL/Redis
connectivity, egress restrictions, or model quality.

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
cluster access, kubectl, and compatible manifests. Concurrent builds are
disabled; SCM polling must be configured separately in Jenkins. It is not
executed by local development commands. Confirm every stage against the
intended environment before relying on rollout or rollback behavior.

## Recommended validation sequence

1. Run lint, unit tests, and the Vite production build.
2. Build the gateway image and launch it in an isolated environment with a
   persistent data volume.
3. Verify `/api/health`, `/api/ready`, sign-in, a complete Validate run, and
   trace persistence across a gateway restart.
4. Verify PostgreSQL startup migrations and application flows with a disposable
   server, broaden Redis cache use where needed, and extract the remaining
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
