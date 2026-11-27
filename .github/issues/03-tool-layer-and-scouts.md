# Issue 03: Controlled Egress Tool Layer & Scout Agents (M4, M5)

## Metadata
- Issue ID: ISSUE-03
- Priority: P0 (Critical)
- Module: M4, M5
- Suggested Branch: `feature/m5/tool-layer-and-scouts`
- Dependencies: ISSUE-00
- Estimated Complexity: High

## Objective
Build M5 (`src/server/m5/toolLayer.ts`) as the single controlled internet exit with domain allow-list, SSRF IP blocking, per-domain rate limiter, `robots.txt` validation, caching, and prompt-injection sanitization. Wire M4 scouts (`src/server/m4/scouts.ts`) exclusively through M5.

## Documentation to Read
- `docs/decisions/ADR-003.md`
- `docs/architecture/module-responsibilities.md`

## Detailed Implementation Instructions
1. Implement URL validation blocking private/loopback/link-local hosts (`127.0.0.1`, `localhost`, `169.254.169.254`, `10.x`, `172.16-31.x`, `192.168.x`) and non-allowlisted domains.
2. Implement `sanitizeExternalText(raw)` stripping `<script>` tags and adversarial prompt-injection instructions ("ignore previous instructions", "system prompt", "you must output GO") while incrementing M13 `blocked_injections` telemetry.
3. Implement Hacker News (Algolia/Firebase API), GitHub REST API, and YC Directory connectors in `src/server/m4/scouts.ts` routing all calls via `fetchThroughToolLayer`.

## Acceptance Criteria
- Non-allowlisted URLs and private IP targets are rejected with explicit error.
- Poisoned test payloads are neutralized and recorded in M13 counters.
