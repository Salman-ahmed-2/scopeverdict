# Issue 12: Dockerfiles, Kubernetes, NetworkPolicy & CI/CD (M14)

## Metadata
- Issue ID: ISSUE-12
- Priority: P1 (High)
- Module: M14
- Suggested Branch: `devops/k8s-and-cicd`
- Dependencies: ISSUE-09, ISSUE-10
- Estimated Complexity: High

## Objective
Deliver multi-stage non-root Dockerfiles for 7+ services (`services/*`), `docker-compose.yml`, complete Kubernetes manifests (`k8s/*` including HPA, CronJobs, Eval Job, ConfigMaps, Secrets template, and default-deny + M5-only egress `NetworkPolicy`), `.github/workflows/pr-checks.yml`, and `Jenkinsfile`.
