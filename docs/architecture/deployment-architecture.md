# Deployment Architecture (M14)

## 1. Kubernetes Topology (`namespace: idea-validator`)

```mermaid
flowchart LR
    Ing["Ingress (TLS / HTTP)"] --> GW["gateway (HPA 2-6 pods)"]
    GW --> UI["ui (static SPA)"]
    GW --> Orch["orchestrator"]
    Orch --> KB["kb (RAG)"]
    Orch --> Verdict["verdict-engine (M11)"]
    Orch --> Scorer["model-server (M10 LoRA)"]
    Orch --> Ops["agentops (M13)"]
    KB --> PG[("Postgres StatefulSet + PVC")]
    KB --> Redis[("Redis Cache")]
    Orch --> Tools["tool-layer (M5)"]
    Scouts["CronJob: scouts (M4)"] --> Tools
    Tools -->|ONLY egress allowed| Internet(("Public APIs: HN, GitHub, YC"))
```

## 2. Network Isolation (`k8s/networkpolicy.yaml`)
- Default deny all egress in `idea-validator` namespace.
- Explicit DNS egress (`UDP/TCP 53`) to `kube-system`.
- Intra-namespace service-to-service communication restricted to declared pairs (`ui -> gateway`, `gateway -> orchestrator/kb`, `orchestrator -> tools/kb/scorer/verdict/agentops`, `scouts -> tools`).
- External internet egress (`0.0.0.0/0` excluding RFC1918 private ranges) allowed **exclusively** for pods matching `app: tool-layer` (M5).

## 3. CI/CD Pipeline
1. **GitHub Actions (`.github/workflows/pr-checks.yml`)**: Every PR runs Python/TS lint & typechecks, Verdict Engine deterministic unit tests, Retrieval Recall@5 gate, UI build checks, multi-stage Docker build, Trivy CRITICAL scan, and Kubernetes manifest validation.
2. **Jenkins (`Jenkinsfile`)**: Post-merge builds commit-SHA tagged images, pushes to registry, rolls out to test cluster, runs smoke tests (`/health`, `/ready`, `/api/ideas`), and executes nightly full evaluation against baseline with automatic halt on regression and `kubectl rollout undo` recovery.
