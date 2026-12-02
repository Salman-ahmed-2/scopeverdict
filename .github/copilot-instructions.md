# ScopeVerdict agent instructions

## Project context

- Treat ScopeVerdict as an academic prototype, not a production-ready service. The running app is one Express process with React/Vite, SQLite, and in-process modules; M1–M14 names describe responsibilities, not a connected microservice topology.
- Read the relevant pages in `docs/` before changing architecture, API contracts, persistence, scoring, or deployment behavior. Start with `docs/README.md` and `docs/development-guide.md`.
- Verdicts are decision aids, not guarantees. Keep the verdict engine deterministic and preserve the distinction between local scoring, optional external scoring, and configured rule data.

## Code and data conventions

- Put UI work in `src/components/` and `src/App.tsx`; keep backend behavior in the existing `src/server/mN/` modules and route wiring in `server.ts`.
- Reuse and update shared API/domain types and validators in `src/server/schemas/contracts.ts` and `src/types/` rather than introducing competing payload shapes.
- Use the existing SQLite access in `src/server/db/database.ts` and schema in `migrations/`. Do not assume `DATABASE_URL`, `REDIS_URL`, or the service manifests select active runtime adapters.
- Do not overwrite or casually delete `data/scopeverdict.db` or recorded traces. Keep tests isolated from checked-in runtime data, and use temporary database paths when a test needs a fresh database.
- Keep credentials in local, untracked environment files. Never expose secrets in frontend code, fixtures, logs, or commits; integrations are optional unless the code path explicitly requires them.
- Follow existing TypeScript style and module patterns. Keep changes scoped, preserve runtime behavior, and update the closest documentation when behavior or contracts change.

## Validation

- Use Node.js 22 or newer. Run `npm run lint` for the TypeScript check, `npm test` for the server tests, and `npm run build` for browser/UI changes; run focused tests first when practical.
- Focused tests can be run with `npx --yes tsx --test <test-file>`. Tests are under `src/server/` and use Node's built-in test runner.
- The pull-request workflow runs `npm ci`, but this repository currently has no tracked npm lockfile, so that step fails before linting or tests. When diagnosing this failure, report the missing lockfile as the cause; do not mistake Node's `punycode` deprecation warning for the failure.
- Deployment checks cover service image builds, a CRITICAL-severity Trivy scan, and Kubernetes YAML parsing. Passing them does not establish that the aspirational distributed topology works; describe only validation that was actually run.
