# Issue 02: Authentication & Student Profile Service (M1, M2)

## Metadata
- Issue ID: ISSUE-02
- Priority: P0 (Critical)
- Module: M1 / M2
- Suggested Branch: `feature/m2/auth-and-profile`
- Dependencies: ISSUE-01
- Estimated Complexity: Medium

## Objective
Implement user registration, login (`scrypt` salted password hashing + HMAC Bearer tokens), demo student login, and `GET`/`PUT /api/profile` endpoints.

## Documentation to Read
- `docs/technical/api-reference.md`
- `docs/requirements/functional-requirements.md` (U1)

## Detailed Implementation Instructions
1. Implement `src/server/m2/authService.ts` with `registerUser`, `loginUser`, `verifyToken`, and `requireAuth` Express middleware.
2. Implement `src/server/m2/profileService.ts` validating `skills`, `hours_per_week`, `weeks_available`, `team_size`, `compute`, `goal`, and `interests`.
3. Seed one demo student account (`student@nuces.edu.pk`) for immediate preview verification without hardcoded secrets in source.

## Acceptance Criteria
- Duplicate email registration returns `409`; invalid credentials return `401`.
- Updating profile recalculates `profile_hash` and changes subsequent verdict weights.
