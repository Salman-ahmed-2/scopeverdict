# Contributing & Git Workflow

1. Never push directly to `main`. Branch from `main` using `feature/<module>/<short-name>`, `fix/<module>/<short-name>`, `docs/<short-name>`, or `devops/<short-name>`.
2. Use Conventional Commits (`feat(verdict): ...`, `fix(kb): ...`, `test(scouts): ...`).
3. Ensure all GitHub Actions PR checks (lint, typecheck, verdict tests, retrieval gate, container scan, manifest lint) pass and obtain 1 peer review before merging.
