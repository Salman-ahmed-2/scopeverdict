# ScopeVerdict — Idea Generator with Go / No-Go

**NUCES CS4032 Software Construction & Development — Semester Project**

ScopeVerdict is an end-to-end multi-agent system that helps students discover, generate, evaluate, and validate software and startup ideas using a hybrid RAG knowledge base (`1,560+` cards), parallel rubric scorers, Critic guardrails, AgenticOps observability, and a deterministic Verdict Engine (`M11`).

## Quick Start (Local Development)

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment (optional for live Gemini fallback / GitHub higher limits):**
   ```bash
   cp .env.example .env
   ```
3. **Run unit tests (Verdict Engine, Hybrid RAG 20-Query Gate, M5 Injection Filter, Critic, AgenticOps):**
   ```bash
   npm test
   ```
4. **Start full-stack server (port 3000):**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`. Click **Continue as Demo Student** or create an account.

## Docker Compose & Kubernetes Deployment

- **Multi-container local development:**
  ```bash
  docker compose up --build
  ```
- **Kubernetes (`idea-validator` namespace with default-deny NetworkPolicy):**
  ```bash
  kubectl apply -f k8s/namespace.yaml
  kubectl apply -f k8s/configmap.yaml
  kubectl apply -f k8s/deployments.yaml
  kubectl apply -f k8s/networkpolicy.yaml
  kubectl apply -f k8s/cronjobs-and-eval.yaml
  ```

## Repository Structure

- `server.ts`, `src/server/`: Modular backend (`M2` DB/Cache, `M3` Orchestrator, `M4` Scouts, `M5` Controlled Tool Layer, `M6`/`M6i` Hybrid RAG & Ingestion, `M7` Niche Analyst, `M8` Idea Generator, `M9` Validation Agents, `M10` Scoring Model, `M11` Deterministic Verdict Engine, `M12` Critic & Guardrails, `M13` AgenticOps)
- `src/components/`: React + Tailwind SaaS workspace (`M1`)
- `config/`, `rubrics/`, `prompts/`, `eval/`: Locked verdict rules, versioned rubrics, prompt registry, 20-query retrieval benchmark, and labelled calibration sets
- `jobs/finetune/`: M10t dataset builder (`320` examples), QLoRA training script, and FastAPI scorer server
- `services/`, `k8s/`, `.github/workflows/`, `Jenkinsfile`: Multi-stage Dockerfiles, Kubernetes manifests, PR gates, and Jenkins delivery pipeline
- `docs/`, `.github/issues/`: Complete architecture documentation, ADRs (`ADR-001` to `ADR-004`), traceability matrix, and self-contained AI issue prompts
