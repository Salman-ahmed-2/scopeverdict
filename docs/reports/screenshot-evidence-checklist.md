# Submission Screenshot Evidence Checklist

Capture screenshots from the actual GitHub, Jenkins, Kubernetes, and running
application environments. Save originals under `docs/screenshots/` using
the filenames below. Do not fabricate success/failure states; retain enough
surrounding UI to show the run, PR, cluster, or app context. This checklist is
not itself evidence. S08–S10 and S12–S22 have been captured in `docs/screenshots/`;
S11 is verified and ready to save; S01–S07 remain outstanding as noted below.

| ID | Filename | One-line caption | Status |
|---|---|---|---|
| S01 | `01-protected-main.png` | Main branch protection is enabled with the required status checks. | Requires GitHub settings evidence. |
| S02 | `02-pr-required-checks.png` | Pull request shows the required checks and their actual result. | Requires a real PR. |
| S03 | `03-merge-conflict-pr.png` | Pull request shows a genuine merge conflict and its resolution state. | Requires a real PR. |
| S04 | `04-actions-green.png` | GitHub Actions completed successfully for the selected commit. | Requires a real successful run. |
| S05 | `05-actions-failing.png` | GitHub Actions shows the actual failing check and diagnostic context. | Requires a real failing run. |
| S06 | `06-jenkins-green.png` | Jenkins pipeline completed successfully for the selected build. | Requires a real successful run. |
| S07 | `07-jenkins-failing.png` | Jenkins pipeline shows the actual failed stage and diagnostic context. | Requires a real failing run. |
| S08 | `08-kubernetes-pods-running.png` | All required project pods are running in the target namespace. | Captured (`docs/screenshots/08-kubernetes-pods-running.png`); `gateway` (2/2), `model-server`, and `postgres-0` `1/1 Running` (`tool-layer` and `verdict-engine` exit 0 as library modules). |
| S09 | `09-rollout.png` | Deployment rollout completed for the identified image/version. | Captured (`docs/screenshots/09-rollout.png`); `deploy/gateway` rolled out `2/2 Running` on `localhost:5000/scopeverdict-gateway:1874b2a`. |
| S10 | `10-rollback.png` | Rollback restored the prior deployment after the identified failure. | Captured (`docs/screenshots/10-rollback.png`); `kubectl rollout undo deploy/gateway -n idea-validator` restored `1874b2a` after `bad-tag` failure. |
| S11 | `11-networkpolicy-test.png` | NetworkPolicy test demonstrates both the permitted and denied path. | Verified on live cluster (`gateway` external 443 denied `TimeoutError`, internal `200`; `app=tool-layer` external 443 permitted `HTTP/2 301`); save capture as `11-networkpolicy-test.png`. |
| S12 | `12-profile.png` | Student profile shows the skills, time, team, resources, and goal used for feasibility. | Captured and checked. |
| S13 | `13-discover-results.png` | Discover results show candidate ideas and their recorded evidence/activity. | Captured and checked; local demo run. |
| S14 | `14-verdict-card.png` | Verdict card shows verdict, score, confidence, gates, dimensions, and evidence. | Captured and checked; local demo idea. |
| S15 | `15-challenge.png` | Verdict challenge panel shows the submitted challenge and outcome. | Captured and checked; challenge accepted in local demo. |
| S16 | `16-what-if-version-2.png` | Applied What-If change is recorded as version 2 with its new verdict. | Captured and checked; local demo created version 2. |
| S17 | `17-insufficient-evidence.png` | Result clearly presents INSUFFICIENT EVIDENCE and the missing evidence reason. | Captured and checked; local demo idea. |
| S18 | `18-trace.png` | Trace view shows a recorded run and its steps. | Captured and checked; local Discover trace. |
| S19 | `19-agentops-dashboard.png` | AgenticOps dashboard displays local run metrics with prototype caveats. | Captured and checked; local prototype metrics. |
| S20 | `20-drift-report.png` | Drift report shows the current report output and its generation context. | Captured and checked; local report timestamp shown. |
| S21 | `21-retrieval-result.png` | Retrieval result shows the query, top results, and fixture evaluation context. | Captured and checked; seed-corpus warning shown. |
| S22 | `22-finetuning-comparison.png` | Fine-tuning comparison shows recorded metrics and the unverified-results caveat. | Captured and checked; fixture-results caveat shown. |

Before submission, check that each image is readable, includes relevant
identifying context, contains no secrets or private user data, and matches the
caption. Replace this checklist's outstanding statuses only after capturing
and checking the actual evidence.
