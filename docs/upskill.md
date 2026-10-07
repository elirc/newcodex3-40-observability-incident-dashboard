# Observability Incident Dashboard Upskill Lab

This guide turns the incident dashboard into a training lab for alert deduplication, the incident lifecycle, timelines, the boundary between internal notes and public status updates, and postmortems. The whole backend is [server/src/index.ts](../server/src/index.ts), 48 lines long. This guide traces every line, shows what the dedupe logic really does over time, and builds the missing pieces as exercises you can test with plain Node.

How to read it:

- **Code beats prose.** Line numbers refer to the committed files.
- **Verified versus inferred.** HTTP behaviour quoted here comes from running the server (see [Verification Notes](#verification-notes)). Install and dev commands are inferred and were not run.

## 1. What Is Actually Here

| Capability | In running code? | Where |
| --- | --- | --- |
| List incidents | Yes | [index.ts:19](../server/src/index.ts) |
| Alert ingestion with fingerprint dedupe | Yes. **The fingerprint set never forgets**, so a resolved problem can never open a new incident | [index.ts:21-29](../server/src/index.ts) |
| Add a timeline update with a `public` flag | Yes; no incident check, no author | [index.ts:31-36](../server/src/index.ts) |
| Read a timeline | Yes. **Returns internal notes too; there is no public view** | [index.ts:46](../server/src/index.ts) |
| Change incident status | Yes, any status to any status | [index.ts:38-44](../server/src/index.ts) |
| Services, alert rules, metrics snapshots | **No.** `Service` and `AlertRule` are schema-only; `service` is a free string | [schema.prisma:17-23, 48-56](../server/prisma/schema.prisma) |
| Postmortems | **No.** Model only | [schema.prisma:58-64](../server/prisma/schema.prisma) |
| Timestamps on incidents (`createdAt`, `resolvedAt`) | **No.** Schema only | schema.prisma:34-35 |
| Authentication on alert ingestion or anything else | **None** | whole file |
| UI calling the API | **No.** Hardcoded (a third "Search" incident, plus fixed tiles: 12 services, 48 alerts deduped) | [App.tsx](../client/src/App.tsx) |

The README and the earlier guide mentioned "metrics snapshots" and "postmortems". Neither has any code; both are design targets.

## 2. Fast Track

| Goal | Command | Status |
| --- | --- | --- |
| Install | `npm install` from the parent monorepo root | Inferred, not run |
| Run API | `npm run dev -w @learning/observability-incident-dashboard-server` (port 4040 or `$PORT`) | Inferred |
| Run UI | `npm run dev -w @learning/observability-incident-dashboard-client` | Inferred |
| Seed | `npm run seed -w ...-server` | Inferred. [seed.ts](../server/prisma/seed.ts) exports a constant and writes nothing |

Both `tsconfig.json` files extend `../../../tsconfig.base.json`, which exists only in the parent `newcodex3` monorepo. The server's `package.json` lists an unused `@learning/shared`.

## 3. Complete Backend Trace

### 3.1 State (lines 11-16)

- `inc-1` API "Elevated error rate" SEV2 `INVESTIGATING`, and `inc-2` Billing "Webhook delays" SEV3 `MONITORING`.
- One timeline event on `inc-1`: an **internal** note (`public: false`) about error-budget burn.
- `alertFingerprints = new Set(["API:error_rate:SEV2"])`, pre-seeded so that the first matching alert dedupes into `inc-1`.

Note what the Set stores: fingerprints only. Nothing records *which incident* a fingerprint belongs to.

### 3.2 `POST /api/alerts` (lines 21-29)

```ts
const fingerprint = `${input.service}:${input.metric}:${input.severity}`;
if (alertFingerprints.has(fingerprint)) return res.json({ deduped: true, fingerprint });
alertFingerprints.add(fingerprint);
const incident = { id: `inc-${incidents.length + 1}`, ..., status: "INVESTIGATING" };
```

What it gets right: one alert storm with identical fields produces one incident. The first repeat of the seed alert returned `200 {deduped: true}` (verified).

What goes wrong, each verified:

1. **Dedupe is forever.** After `inc-1` was set to `RESOLVED`, a new `API:error_rate:SEV2` alert ("recurrence next week") was still `deduped: true`, and **no incident was opened**. The fingerprint is added and never removed, so the second occurrence of any problem is silently swallowed for the life of the process. This is the most serious bug in the app. The earlier risk register named the opposite risk (duplicates after a restart); in practice both happen: restarts forget everything, and between restarts nothing is forgotten.
2. **Severity is part of the fingerprint.** The same problem getting *worse* (SEV2 to SEV1) opened a second incident, `inc-3`, instead of escalating `inc-1`. Fingerprints should identify *what is broken*, not *how badly*.
3. **Case-sensitive.** `service: "api"` opened `inc-4` alongside `API`. Normalise before hashing.
4. **The dedupe response does not say which incident absorbed the alert.** There is no `incidentId` and no alert count, so responders cannot see "this incident has received 300 alerts".
5. Alert ingestion is **unauthenticated**. Anyone can open incidents (and page people, once paging exists).

### 3.3 `POST /api/incidents/:incidentId/timeline` (lines 31-36)

- `public` defaults to **false**, the safe default: forgetting the flag keeps a note internal. Compare app 32 (helpdesk), where `internal` defaults to false, the *unsafe* default. Same idea, opposite polarity, and only one of them fails safe.
- **No incident check.** A note on `inc-404` was stored with 201 (verified).
- **No author.** The schema requires `authorId` (schema.prisma:42). Incident timelines are evidence; "who said this, when" matters.
- `createdAt` is set by the server, which is good. Clients should not choose timeline times.

### 3.4 `PATCH /api/incidents/:incidentId/status` (lines 38-44)

The enum restricts values. There is no transition table: `RESOLVED -> INVESTIGATING` succeeded (verified). Status changes write **no timeline event**, and `resolvedAt` does not exist at runtime, so time-to-resolve cannot be measured.

### 3.5 `GET /api/incidents/:incidentId/timeline` (line 46)

This returns **every** event, internal notes included. `?public=true` is ignored. The verification run got the internal "error budget burn" note back with or without the query. If anyone points a status page at this endpoint, internal notes go public. The `public` flag is written but never read.

## 4. Concept Chapters

### 4.1 What a fingerprint should identify

| Field | In the fingerprint? | Why |
| --- | --- | --- |
| Service | yes (normalised) | Different services are different problems |
| Metric / check name | yes (normalised) | Different symptoms may be different problems |
| Severity | **no** | Escalation of the same problem should update one incident |
| Title, timestamps, values | no | They vary per alert |

The current key is `service:metric:severity`, case-sensitive, with `:` as a delimiter (so a service named `a:b` could collide). The E3 reference uses `lowercase(service)|lowercase(metric)` and escalates severity on the open incident.

### 4.2 Dedupe needs a lifetime

Dedupe answers the question "is there an **open** incident for this fingerprint?", not "have we ever seen this fingerprint?". The data structure is therefore a map from fingerprint to the open incident, and resolving an incident removes its entry. The E3 reference shows all three behaviours: grouping, escalation (SEV2 to SEV1 on the same incident, with `alertCount: 2`), and a fresh `inc-2` after `inc-1` is resolved.

### 4.3 The lifecycle is a state machine with timestamps

```text
INVESTIGATING -> IDENTIFIED -> MONITORING -> RESOLVED
       ^              |             |
       +--------------+-------------+   (back to investigating if the fix did not work)
```

Each transition should append a timeline event (actor + time) and set `resolvedAt` on `RESOLVED`. Whether `RESOLVED` is terminal is a policy question. A common rule is "resolved is terminal; a recurrence is a new incident linked to the old one", because reopening hides the fact that the first fix failed. The E4 reference encodes that rule.

### 4.4 Internal notes versus public updates

| | Internal timeline | Public status update |
| --- | --- | --- |
| Audience | responders | customers |
| Tone | candid ("rolling back deploy 812") | reviewed ("we have identified the cause") |
| Fields | everything | message + time only |
| Route | authenticated | public, cacheable |

Build two view models. The E5 reference `publicView` keeps only `message` and `createdAt` from events with `public === true`. Even the public event's `authorId` is dropped.

### 4.5 Timelines feed metrics

With `createdAt`, status-change events, and `resolvedAt`, you can compute time to acknowledge, time to identify, and time to resolve per incident. These are the inputs for incident analytics and postmortems. The E9 reference computes 90 minutes from two ISO timestamps. Today none of these timestamps exist on incidents.

### 4.6 Schema versus runtime drift

| Concept | schema.prisma | index.ts |
| --- | --- | --- |
| `Service` with `ownerTeam` | yes | free string, no owner |
| `AlertRule(metric, threshold, window)` | yes | absent; alerts arrive pre-evaluated |
| `Incident.createdAt`, `resolvedAt` | yes | absent |
| `TimelineEvent.authorId` | required | absent |
| `Postmortem(summary, actions)` | yes | absent |
| Fingerprint / alert storage | **absent from both** | in-memory Set |

## 5. Feature Traces

### Flow: Alert Creates Incident

| Step | Owner | File:line | What happens | Risk |
| --- | --- | --- | --- | --- |
| Receive | API | index.ts:22 | Four strings | No auth or signature |
| Fingerprint | domain | index.ts:23 | `service:metric:severity` | Severity and case split one problem |
| Dedupe | domain | index.ts:24-25 | Set lookup, then add | Never released, so recurrences are swallowed |
| Create | domain | index.ts:26-28 | `INVESTIGATING`, no owner | No escalation or paging |

### Flow: Update Incident Timeline

| Step | Owner | File:line | What happens | Risk |
| --- | --- | --- | --- | --- |
| Add update | API | index.ts:32-35 | Message + `public` (default false) | Unknown incidents accepted; no author |
| Read | API | index.ts:46 | All events | Internal notes always included |
| Status | API | index.ts:39-42 | Overwrite | No event, no `resolvedAt`, no rules |
| Render | UI | App.tsx | Hardcoded | No realtime updates |

## 6. Pattern Cards

### Pattern: Alert Fingerprint

**Problem:** Alert storms overwhelm teams.
**In this repo:** `alertFingerprints` (index.ts:16, 23-25), which groups identical alerts.
**Failure modes seen here:** permanent suppression after resolve; severity and case splitting one incident into several.

### Pattern: Incident Timeline

**Problem:** Incident response needs chronological truth.
**In this repo:** append-only events with server timestamps. There are no edit or delete routes, which is good.
**Failure modes seen here:** no author; status changes not recorded on the timeline.

### Pattern: Public Status Boundary

**Problem:** Customers need updates, but not internal noise.
**In this repo:** the `public` flag is written with a safe default and never read.
**Failure modes seen here:** the only read route returns internal notes.

## 7. Exercise Ladder

Each exercise has a **Goal** and a **Check**. Items marked *(plain node)* need only Node 22. The reference solutions for E2, E3, E4, E5, and E9 passed with `node --test` (5 tests), and the E12 counts were computed with a plain-node script. The rest need the monorepo install.

**E1. Watch the recurrence vanish** *(run)*
Goal: resolve `inc-1`, then post the seed alert again.
Check: the response is `{deduped: true}` and `GET /api/incidents` has no new incident. Explain in one sentence why line 25 causes this.

**E2. Reproduce it in a unit test** *(plain node)*
Goal: model lines 23-25 with a `Set` and assert that a fingerprint is still "seen" after the incident is resolved.
Check: the test passes against the current behaviour. Keep it, inverted, as a regression test once E3 lands.

**E3. Dedupe against open incidents** *(plain node, then wire it in)*
Goal: replace the Set with `Map<fingerprint, incident>`, fingerprint on normalised `service|metric`, escalate severity, count alerts, and delete the entry on resolve.
Check: SEV2 then `api`/SEV1 gives one incident with severity SEV1 and `alertCount: 2`; after resolving it, a new alert opens `inc-2`. The dedupe response includes `incidentId`.

**E4. Transition rules** *(plain node, then wire it in)*
Goal: encode section 4.3 with `RESOLVED` terminal, and return 409 for illegal moves.
Check: `RESOLVED -> INVESTIGATING` returns 409. Every allowed transition appends a timeline event `{type: "status_changed", from, to}`.

**E5. Public view** *(plain node, then wire it in)*
Goal: `publicView(events)` keeps only `public === true` events, projected to `{message, createdAt}`. Serve it at `GET /api/incidents/:id/status-updates`, and require auth on the full timeline.
Check: for `inc-1` the public route returns only "We are rolling back deploy 812" (or whatever public note you post), and never the error-budget note.

**E6. Validate the incident on timeline writes**
Goal: return 404 for unknown incident IDs, and require an author (from an `x-user-id` header for now).
Check: the `inc-404` probe returns 404. Each stored event has `authorId`.

**E7. Authenticate alert ingestion**
Goal: require `Authorization: Bearer <integration key>` on `/api/alerts`, with keys stored hashed (SHA-256, as in app 34).
Check: an unauthenticated alert returns 401 and creates nothing.

**E8. Timestamps on incidents**
Goal: add `createdAt` at creation and `resolvedAt` on the transition to `RESOLVED`.
Check: a resolved incident has both. `resolvedAt` is not overwritten if a PATCH repeats `RESOLVED` (or the PATCH is rejected by E4).

**E9. Time to resolve** *(plain node)*
Goal: `minutes(createdAt, resolvedAt)`, then `GET /api/metrics/mttr` averaging over resolved incidents.
Check: 10:00 to 11:30 is 90 minutes. Incidents without `resolvedAt` are excluded, not counted as zero.

**E10. Postmortem draft**
Goal: `POST /api/incidents/:id/postmortem` allowed only for `RESOLVED` incidents, prefilled with the timeline and the E9 duration, and holding `actions: [{ title, owner, dueDate }]`.
Check: an open incident returns 409. A second postmortem for the same incident returns 409 (the schema has `incidentId @unique`).

**E11. Wire the dashboard**
Goal: make [App.tsx](../client/src/App.tsx) load incidents and compute "Open incidents" as `status !== "RESOLVED"`.
Check: the tile shows 2 for the seed data (`inc-1` investigating, `inc-2` monitoring). The hardcoded "12 services" and "48 alerts deduped" tiles either get real sources or are removed.

**E12. Simulate an alert storm** *(plain node)*
Goal: generate 1,000 alerts where alert `i` has service `["API","api","Billing"][i % 3]`, metric `["error_rate","latency"][Math.floor(i / 3) % 2]`, and severity `["SEV1","SEV2","SEV3"][Math.floor(i / 6) % 3]`. Count how many incidents the current rule opens (starting from the seeded Set) and how many your E3 rule opens.
Check: the current rule opens 17 new incidents (18 distinct fingerprints, one already seeded); the E3 rule opens 4 (two normalised services times two metrics). That ratio is what an on-call engineer feels at 3 a.m. Then add a fourth service that is *downstream* of `API` and write down why neither rule groups it, which is the "alert grouping across services" senior project.

## 7a. Reproduce the Probes

From the monorepo, after `npm install`, start the API (port 4040) and send these requests in order. The table records what the verification run observed and what each row should become after E3-E7.

| # | Request | Body | Observed | Target |
| --- | --- | --- | --- | --- |
| 1 | `POST /api/alerts` | `API / error_rate / SEV2` | 200 `{deduped:true}` | 401 without a key; with one, 200 `{deduped:true, incidentId:"inc-1"}` |
| 2 | `POST /api/alerts` | `API / error_rate / SEV1` | 201, new `inc-3` | 200 deduped into `inc-1`, which escalates to SEV1 |
| 3 | `POST /api/alerts` | `api / error_rate / SEV2` | 201, new `inc-4` | 200 deduped into `inc-1` |
| 4 | `PATCH /api/incidents/inc-1/status` | `{"status":"RESOLVED"}` | 200 | 200 + timeline event + `resolvedAt` |
| 5 | `POST /api/alerts` | `API / error_rate / SEV2` | 200 `{deduped:true}`, **no incident** | 201, a new incident |
| 6 | `PATCH /api/incidents/inc-1/status` | `{"status":"INVESTIGATING"}` | 200 | 409 (resolved is terminal) |
| 7 | `POST /api/incidents/inc-404/timeline` | `{"message":"ghost note"}` | 201 | 404 |
| 8 | `GET /api/incidents/inc-1/timeline?public=true` | none | internal note included | use `/status-updates`; the full timeline needs auth |

Row 5 is the regression test that matters most. It encodes "the second outage must page someone".

## 8. Senior Review Findings

| ID | Severity | Finding | Evidence | Fix |
| --- | --- | --- | --- | --- |
| F1 | High | Fingerprints never released; recurrences after resolve are swallowed | index.ts:24-25; post-resolve alert returned `deduped: true`, no incident | E3 |
| F2 | High | Timeline read returns internal notes; no public view | index.ts:46; the internal note appeared with `?public=true` | E5 |
| F3 | High | Alert ingestion unauthenticated | index.ts:21 | E7 |
| F4 | Medium | Severity and case in the fingerprint split one problem | `inc-3` (SEV1) and `inc-4` (`api`) opened | E3 |
| F5 | Medium | Any status transition; no timeline event; no `resolvedAt` | `RESOLVED -> INVESTIGATING` returned 200 | E4, E8 |
| F6 | Medium | Timeline accepts unknown incidents; no author | `inc-404` note returned 201 | E6 |
| F7 | Low | Dedupe response lacks `incidentId` and counts | index.ts:24 | E3 |
| F8 | Info | Validation errors return 500 HTML | no error middleware | JSON error handler |

Strengths to keep: dedupe exists at all (one storm, one incident), timeline events are append-only with server-set times, `public` defaults to false (fails safe), and the status enum matches the schema exactly.

## 9. Cross-Stack Comparison (TypeScript vs the `-net` twin)

| Concern | TypeScript (this repo) | .NET twin `Program.cs` |
| --- | --- | --- |
| Fingerprint | `service:metric:severity` | identical |
| Release on resolve | never | never (same bug) |
| Dedupe store | `Set` | `HashSet` (not thread-safe under concurrent alerts) |
| Timeline write checks incident | no (verified) | yes, 404 |
| Author on timeline | none | `AuthorId` from the body (spoofable) |
| Public filter on read | **none** (verified) | `publicOnly` query parameter |
| `publicOnly` omitted | n/a | a non-nullable `bool` query parameter is required in minimal APIs, so the request likely fails with 400 (*verify*) |
| Transitions | any | any |
| Health route | yes | no |

The .NET twin has the public filter that this app lacks, but makes it opt-in (and possibly mandatory to specify). A safer design is two routes, as in E5, so that the public one cannot return internal notes whatever query string it receives.

## 10. Debugging Scenarios

1. **"The API is down again but no incident opened."** A previous incident with the same fingerprint was resolved, and the fingerprint is still in the Set (F1). Restarting the server "fixes" it, which is the worst kind of fix.
2. **"One outage, three incidents."** Compare fingerprints: severity changed, or the service name differs in case (F4).
3. **"Customers saw our internal note on the status page."** The status page reads `/api/incidents/:id/timeline`, which returns everything (F2).
4. **"Incident reopened after we resolved it."** Any transition is allowed (F5). Check who sent the PATCH; there is no audit to tell you.
5. **"Notes on an incident ID that does not exist."** Timeline writes do not check (F6).
6. **"Fake incidents are paging people."** Alert ingestion has no auth (F3).

## 11. Contribution Practice

Good first tickets: E6, E8, a JSON error handler, `GET /api/incidents/:id`, and a severity filter.

Mid-level tickets: E3 (dedupe lifetime), E4 (state machine + timeline), E5 (public view), E7 (ingestion auth), E9 (MTTR).

Senior projects: E10 (postmortem workflow with action-item tracking), alert grouping across services (one database failure, five service alerts), on-call escalation policies, and status-page publishing with review.

## 12. Interview Prep From This App

- **System design:** "Design PagerDuty/Statuspage-lite." Cover fingerprints with lifetimes, the incident state machine, timelines as evidence, the public/internal split as separate views, escalation, and postmortems.
- **Code review:** given lines 21-29, find the bug that only shows up the *second* time an outage happens (F1).
- **Concept:** why severity should not be in the fingerprint.
- **Comparison:** app 32's `internal` defaults to false (unsafe) while this app's `public` defaults to false (safe). Explain why default polarity matters.

## 13. Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| Recurrences suppressed | index.ts:24-25, probe | Missed outages | High (run) | E3 |
| Dedupe in memory | index.ts:16 | Duplicate incidents after restart | High | Persist open-incident fingerprints |
| Alert ingestion unauthenticated | index.ts:21 | Fake incidents | High | E7 |
| Internal notes exposed on read | index.ts:46, probe | Comms leak | High (run) | E5 |
| No lifecycle timestamps | schema-only `resolvedAt` | No MTTR, weak postmortems | Medium | E8, E9 |

## Verification Notes

Refined on 2026-10-06 against the committed code.

What was run:

- `server/src/index.ts` was copied to a scratch folder, its imports were pointed at already-installed Express 4.22, zod 3.25, and cors 2.8, and helmet was replaced by a pass-through stub (security headers were **not** verified). The copy was run with `node --experimental-strip-types` (Node 22.16) and probed with `fetch`: the seed-alert dedupe, the SEV1 and lowercase alerts opening `inc-3` and `inc-4`, the resolve-then-recurrence (`deduped: true`, no incident), `RESOLVED -> INVESTIGATING` (200), the `inc-404` timeline note (201), and the timeline read including the internal note with and without `?public=true`.
- The E2, E3, E4, E5, and E9 reference solutions passed with `node --test` (5 tests). The E12 storm counts (17 versus 4) came from a plain-node simulation.

Not run: `npm install`, `tsc`, Prisma, Vite, the React client, and the .NET twin.
