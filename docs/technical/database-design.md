# Database Design

## Database used by the running application

`src/server/db/database.ts` selects PostgreSQL when `DATABASE_URL` is set and
otherwise uses Node's built-in `node:sqlite` API. SQLite defaults to
`<process.cwd()>/data/scopeverdict.db`; `SCOPEVERDICT_DB_PATH` can override it.
The PostgreSQL adapter uses a `pg` connection pool. Both adapters run numbered
SQL files from `migrations/` once and record them in `schema_migrations`.
SQLite enables WAL and foreign keys; PostgreSQL uses pooled connections and
pins a client for each transaction.

The schema migrations use SQL types and statements supported by both backends.
PostgreSQL is configured by Compose and Kubernetes, but a live PostgreSQL
integration test runs in CI against PostgreSQL 16, checking migrations,
parameterized CRUD, foreign-key behavior, and transaction rollback. This does
not verify production deployment, backup/restore, or import existing SQLite
records; setting `DATABASE_URL` does not import data from an existing SQLite
file.

## Entity relationships

```mermaid
erDiagram
    users ||--|| profiles : owns
    users ||--o{ ideas : owns
    users ||--o{ workflow_runs : starts
    workflow_runs ||--o{ workflow_jobs : queues
    ideas ||--o{ idea_versions : has
    idea_versions ||--o{ verdicts : evaluated_as
    verdicts ||--o{ dimension_scores : contains
    ideas ||--o{ conversations : may_have
    cards ||--o{ card_sources : has
    cards ||--o{ chunks : split_into
    niches ||--o{ niche_stats : summarizes

    users {
      TEXT id PK
      TEXT email UK
      TEXT hash
    }
    profiles {
      TEXT user_id PK_FK
      TEXT skills
      TEXT interests
      TEXT profile_hash
    }
    ideas {
      TEXT id PK
      TEXT user_id FK
      TEXT title
      TEXT source
    }
    idea_versions {
      TEXT id PK
      TEXT idea_id FK
      INTEGER version
      TEXT text_json
    }
    verdicts {
      TEXT id PK
      TEXT version_id FK
      TEXT payload_json
    }
    dimension_scores {
      TEXT id PK
      TEXT verdict_id FK
      TEXT evidence_json
    }
    workflow_runs {
      TEXT run_id PK
      TEXT user_id
      TEXT workflow
      TEXT status
      TEXT state_json
    }
    workflow_jobs {
      TEXT job_id PK
      TEXT run_id
      TEXT workflow
      TEXT status
      TEXT locked_until
    }
    cards {
      TEXT id PK
      TEXT source
      TEXT url
      TEXT text
    }
    chunks {
      TEXT chunk_id PK
      TEXT card_id FK
      TEXT embedding_json
    }
```

`approvals`, `traces_index`, and `workflow_jobs` are linked to workflows by
`run_id` values in application code; the schema does not declare a foreign key
from them to `workflow_runs`. `workflow_jobs` stores durable PostgreSQL queue
payloads, leases, and outcomes; SQLite continues to execute in-process.
`workflow_runs` persists snapshots and buffered events but does not reference
`users` with a database foreign key. `card_sources` records platform, URL, and
fetch time separately from the primary card. `conversations` exists in the
schema but is not used by the current application flows.

## Table inventory

| Table | Contents and persistence pattern |
|---|---|
| `users` | ID, unique email, display name, password hash, creation time. Passwords are stored as scrypt-derived hashes by M2. |
| `profiles` | One row per user; skills/interests are JSON strings, constraints are scalar columns, and `profile_hash` supports cache-key generation. |
| `ideas` | User-owned idea identity, title, source (`own` or `generated`), and creation timestamp. |
| `idea_versions` | Version number and complete idea input as `text_json`; idea deletion cascades to versions. |
| `verdicts` | Version-linked decision label, stability, score, confidence, run ID, and complete verdict JSON payload. |
| `dimension_scores` | Normalized score/confidence/evidence-ID/reason rows for each dimension in a verdict. |
| `approvals` | User approval/decline decision, action, estimated cost, and timestamp. |
| `traces_index` | Per-run workflow, user ID, summarized cost/latency/status, and timestamp. Detailed steps are stored in `trace_records`. |
| `trace_records` | Ordered full trace steps keyed by run ID and step ID; JSON payloads include workflow inputs/outputs and should be treated as sensitive. Legacy JSONL files are read only when no SQL trace rows exist. |
| `workflow_runs` | Per-run status, resumable waiting context, result, trace steps, and buffered SSE event history as a JSON snapshot. Snapshots can contain user input and evidence text. |
| `workflow_jobs` | PostgreSQL work queue with serialized inputs, claim state, lease token/deadline, attempt count, and failure reason. Expired work is failed, not automatically replayed. |
| `conversations` | Idea-linked `turns_json` and update time; reserved in current code. |
| `cards` | Knowledge-base record title, summary, problem, customer, niche, stage, source, URL, dates, and text. |
| `card_sources` | Platform/URL/fetch-time provenance rows linked to a card. |
| `chunks` | Chunk text, card ID, JSON-encoded 64-value feature vector, and date. |
| `niches` | Stored niche size, slope, trend label, and JSON-encoded gap list. |
| `niche_stats` | Monthly launch/mention series linked to a niche. |
| `ingestion_runs` | Ingestion source label, added/dropped counts, and timestamp. |

Most IDs are short prefixed random identifiers created by application code.
Primary keys and unique email are the schema-level uniqueness constraints.
`002_indexes.sql` adds secondary indexes for ownership, version, verdict,
retrieval, niche-stat, and trace-index lookups.

## Version and transaction behavior

Idea/version/verdict/dimension-score writes and knowledge-base ingestion use
database transactions. The adapters expose a shared async query and transaction
interface. PostgreSQL placeholders are translated from `?` to numbered
parameters; SQLite query calls remain local and synchronous underneath that
async interface. Ingestion de-duplicates against card ID and URL and invalidates
the retrieval cache after commit; its URL de-duplication is not enforced by a
unique index.

Foreign-key cascades are enabled in the connection. Deleting a user cascades
to profile and ideas; deleting an idea cascades to versions and conversations;
deleting a card cascades to its sources and chunks.

## Cache and trace storage

`src/server/cache/cache.ts` defines a process-local TTL cache.
`src/server/cache/sharedCache.ts` uses Redis when `REDIS_URL` is configured;
without Redis, these shared-cache call paths use the local TTL map:

- `retrieval:<md5>` — M6 query + filters (10-minute TTL).
- `tool:<sha256>` — normalized URL response (60-minute TTL for successful
  responses; Redis-backed when configured).
- `verdict:<idea>:v<version>:<profile-hash>:<rubric-version>` — constructed for
  verdict entries (15-minute TTL).

When Redis is configured, M1 gateway IP and M5 per-domain sliding-window rate
limits use atomic Redis scripts and are shared across processes; without Redis,
they use local in-memory counters. Active workflow execution and SSE
subscribers remain process-local. With PostgreSQL, workflow jobs are claimed
by workers under row locks and leases, and SSE subscribers poll run snapshots
for events from other processes. Expired jobs are marked failed rather than
replayed; SQLite development still uses in-process execution and marks
interrupted runs failed when next loaded.
Snapshots may contain user-submitted idea text and retrieved evidence; apply
the same access, backup, and retention protections as for the other user data.

M13 writes full trace records to `trace_records` and run summaries to
`traces_index`. Legacy `traces/<run_id>.jsonl` files remain readable as a
local-only fallback when a run has no SQL trace rows.

## Backup, reset, and portability

Use the database engine's backup procedure for the selected backend. For
SQLite, account for WAL mode; copying only the main file while the process is
active may omit recent writes. For PostgreSQL, back up the database, including
`trace_records`. Avoid committing user data or credentials in database files.

There is no automatic SQLite-to-PostgreSQL data migration or configured backup
job. Schema changes should be coordinated with the versioned migration files
and tested against disposable SQLite and PostgreSQL databases before updating
an existing workspace or deployment.
