# Expense tracker auth decision

Audience: backend team for the single-user expense tracker.

## Decision

Ship short-lived JWTs with a Redis denylist (`AUTH_MODE=denylist`).

Reject stateless JWTs. Reject Redis-backed sessions as the default.

## Constraints

- Logout must revoke access on the next request (401).
- Authenticated expense fetch p95 must stay at or under 30 ms.
- Redis `maxmemory` is 32 MB with `allkeys-lru`.

## What was compared

| Option | What it stores in Redis | Logout |
|---|---|---|
| Stateless JWT | Nothing | Client drops the token. The server still accepts it until `exp`. |
| Redis-backed session | One `sess:{id}` key per login, TTL 15 minutes | Deletes that key. The next request is 401. |
| Short-lived JWT + denylist | One `deny:{jti}` key only after logout, TTL = remaining token life (token life 120 seconds) | Writes the `jti`. The next request is 401. |

Every expense query and mutation filters on `userId`. A delete or update for another user's id returns 404.

## Why the other two lose

Stateless JWT is the fastest path and uses no Redis RAM. It fails immediate revocation. A stolen token or a token left after logout keeps working until it expires. That violates the first constraint, so it cannot ship.

Redis sessions do revoke immediately. They fail the memory cap in a different way. Every logged-in user occupies a key for the whole session, and the eviction policy is `allkeys-lru`. When memory hits 32 MB, Redis can delete a live session key. That either logs someone out at random or, if the key was a denylist entry, lets a revoked token work again. Session payloads also grow if the session later holds more than the user id. The pressure check in `benchmark-results.txt` writes 400 keys of 100 KB (about 40 MB) and records `evicted_keys` climbing while `used_memory` stays at the cap.

The denylist only stores tokens that have been logged out and not yet expired. Active users cost no Redis memory. The extra work per request is one `EXISTS` on a small key, which stays inside the 30 ms fetch budget on this machine. The short 120 second token life limits how long a denylist key can live, so the key set stays small even if many people log out.

## Observed benchmark results

Recorded in `benchmark-results.txt` against live MongoDB 7 and Redis 7 (`maxmemory 32mb`, `allkeys-lru`, 40 samples per mode):

| Option | p95 auth/fetch | After logout status | Immediate revocation | 32 MB `allkeys-lru` |
|---|---|---|---|---|
| Stateless JWT | 4.39 ms | 200 | Fail | Pass (no Redis keys) |
| Redis-backed session | 4.48 ms | 401 | Pass | Fail (`sess:victim` evicted; `evicted_keys` 243 → 363) |
| Short-lived JWT + denylist | 4.22 ms | 401 | Pass | Pass (only revoked `jti` stored, TTL ≤ 120 s) |

## Isolation

`ada@example.com` and `byron@example.com` are separate users. Byron's list does not include Ada's expense ids, and Byron's delete of Ada's id returns 404. Numbers are in `benchmark-results.txt`.

## How to run

1. `docker compose up -d`
2. `npm run seed`
3. `npm run server`
4. `npm start` for the React app
5. `npm run benchmark` rewrites `benchmark-results.txt`

Seeded passwords are `password123` for `ada@example.com` and `byron@example.com`. The login screen can switch among the three options. The server default is `denylist`.
