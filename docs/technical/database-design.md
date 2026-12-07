# Database Design

## Database used by the running application

The backend opens a synchronous SQLite database through Node's built-in
`node:sqlite` API. By default, `src/server/db/database.ts` resolves the file to
`<process.cwd()>/data/scopeverdict.db`, creates its parent directory, enables
WAL and foreign keys, and executes `migrations/001_initial.sql`.

The process caches one `DatabaseSync` connection. No `DATABASE_URL` selection,
Postgres client, connection pool, schema-version table, or runtime migration
framework is present. The SQL migration file is the schema used at startup;
the current app's Postgres compatibility is not established by that filename
or by the Compose/Kubernetes manifests.

## Entity relationships

```mermaid
erDiagram
    users ||--|| profiles : owns
    users ||--o{ ideas : owns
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

`approvals` and `traces_index` are linked to workflows by `run_id` values in
application code; the schema does not declare a foreign key from either table
to a run table. `card_sources` records platform, URL, and fetch time separately
from the primary card. `conversations` exists in the schema but is not used by
the current application flows.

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
| `traces_index` | Per-run workflow, user ID, summarized cost/latency/status, and timestamp. Detailed steps are separate JSONL files. |
| `conversations` | Idea-linked `turns_json` and update time; reserved in current code. |
| `cards` | Knowledge-base record title, summary, problem, customer, niche, stage, source, URL, dates, and text. |
| `card_sources` | Platform/URL/fetch-time provenance rows linked to a card. |
| `chunks` | Chunk text, card ID, JSON-encoded 64-value feature vector, and date. |
| `niches` | Stored niche size, slope, trend label, and JSON-encoded gap list. |
| `niche_stats` | Monthly launch/mention series linked to a niche. |
| `ingestion_runs` | Ingestion source label, added/dropped counts, and timestamp. |

Most IDs are short prefixed random identifiers created by application code.
Primary keys and unique email are the only schema-level uniqueness constraints
of note; there are no secondary indexes in the initial SQL script.

## Version and transaction behavior

`saveNewIdeaVersion()` inserts a new idea when needed, writes `idea_versions`,
stores a full serialized verdict, and inserts one dimension row per score.
It computes a version number by selecting the maximum existing version. These
operations are not wrapped together in an explicit transaction, so an
interrupted write could leave partial related rows.

`ingestCards()` uses a SQLite transaction for each batch, de-duplicates against
both card ID and URL, records an ingestion-run row, and invalidates the
in-memory retrieval index after commit. Its dedupe query is not enforced by a
unique index.

Foreign-key cascades are enabled in the connection. Deleting a user cascades
to profile and ideas; deleting an idea cascades to versions and conversations;
deleting a card cascades to its sources and chunks.

## Cache and trace storage

`src/server/cache/cache.ts` defines a process-local `Map` TTL cache.
`src/server/cache/sharedCache.ts` uses Redis for M5 outbound-response cache
entries when `REDIS_URL` is configured; without Redis those entries use the
local TTL map. Other key families remain process-local and are lost on restart:

- `retrieval:<md5>` — M6 query + filters (10-minute TTL).
- `tool:<sha256>` — normalized URL response (60-minute TTL for successful
  responses; Redis-backed when configured).
- `verdict:<idea>:v<version>:<profile-hash>:<rubric-version>` — constructed for
  verdict entries; cache defaults to 15 minutes.

M13 writes full trace records to `traces/<run_id>.jsonl` and run summaries to
`traces_index`. `readRunTrace()` reads a local file; it does not reconstruct
active workflow state.

## Backup, reset, and portability

The live database can be backed up with a SQLite-aware backup procedure that
accounts for WAL mode; copying only the main file while the process is active
may omit recent writes. Keep the matching trace files if audit history is
needed. Avoid committing user data or credentials in SQLite/WAL files.

No automatic data migration, backup job, or supported Postgres export path is
implemented. Schema changes should be coordinated with the startup migration
script and tested against a disposable database before updating a local
workspace database.
