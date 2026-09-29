# Observability Incident Dashboard Upskill Lab

This guide turns the incident dashboard into a training lab for operational CRUD, alert deduplication, incident lifecycle, timelines, public status updates, metrics snapshots, and postmortems.

## Fast Track

| Goal | Command | Status |
| --- | --- | --- |
| Install | `npm install` from repo root | Inferred, not run |
| Run API | `npm run dev -w @learning/observability-incident-dashboard-server` | Inferred, not run |
| Run UI | `npm run dev -w @learning/observability-incident-dashboard-client` | Inferred, not run |
| Seed | `npm run seed -w @learning/observability-incident-dashboard-server` | Inferred, not run |

First files to open:

1. [schema.prisma](../server/prisma/schema.prisma) - services, incidents, timelines, alert rules, postmortems.
2. [index.ts](../server/src/index.ts) - alert dedupe, incident status, timeline updates.
3. [App.tsx](../client/src/App.tsx) - incident command dashboard.

## Key Flows

### Flow: Alert Creates Incident

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Receive alert | API | [index.ts](../server/src/index.ts) | Validates service/metric/severity | Missing auth/signature |
| Dedupe | Domain | [index.ts](../server/src/index.ts) | Uses fingerprint set | In-memory only |
| Create incident | Domain | [index.ts](../server/src/index.ts) | Opens investigating incident | Needs ownership/escalation |

### Flow: Update Incident Timeline

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Add update | API | [index.ts](../server/src/index.ts) | Adds timeline message | Needs author and timestamps |
| Public flag | Schema | [schema.prisma](../server/prisma/schema.prisma) | Distinguishes public status updates | Public comms must be reviewed |
| Render dashboard | UI | [App.tsx](../client/src/App.tsx) | Shows incident state | Needs realtime updates |

## Stack Mastery

**Alert dedupe:** One outage should not create hundreds of incidents. Fingerprints group related alerts.

**Incident lifecycle:** Investigating, identified, monitoring, resolved are state transitions with timestamps and actors.

**Public vs internal updates:** Status-page updates are customer-facing; internal timeline notes can be candid and operational.

**Postmortems:** Good postmortems track impact, timeline, root causes, follow-up actions, owners, and due dates.

## Pattern Cards

### Pattern: Alert Fingerprint

**Problem:** Alert storms overwhelm teams.
**Real example:** `alertFingerprints` in [index.ts](../server/src/index.ts).
**Failure modes:** one incident per alert, lost grouping.

### Pattern: Incident Timeline

**Problem:** Incident response needs chronological truth.
**Real example:** `TimelineEvent` in [schema.prisma](../server/prisma/schema.prisma).
**Failure modes:** editing history without audit.

### Pattern: Public Status Boundary

**Problem:** Customers need updates, but not internal noise.
**Real example:** `TimelineEvent.public` in [schema.prisma](../server/prisma/schema.prisma).
**Failure modes:** internal notes published accidentally.

## Code Reading Gym

1. Annotate [index.ts](../server/src/index.ts): alert dedupe and status transitions.
2. Annotate [schema.prisma](../server/prisma/schema.prisma): incident lifecycle relationships.
3. Annotate [App.tsx](../client/src/App.tsx): which incident details are missing for responders.

Fake-code contrast:

```ts
// Illustrative fake code: not from this repo.
createIncidentForEveryAlert(alert);
```

Better shape: fingerprint alerts, attach repeat alerts to an existing incident, and update metrics/timeline.

## Quality Engineering

Testing recipes:

- Duplicate alert returns deduped response.
- New fingerprint creates incident.
- Status transition updates incident.
- Public timeline endpoint excludes internal notes.
- Resolved incident can generate postmortem draft.

Debug scenarios:

1. Alert storm creates many incidents: inspect fingerprint fields.
2. Public page leaks internal update: inspect public flag mapping.
3. Incident stuck open: inspect status transition permissions.

Security checklist:

- Authenticate alert ingestion.
- Separate public and internal timeline views.
- Audit status changes.
- Redact secrets from incident notes.
- Restrict postmortem editing.

## Contribution Practice

Good first tickets: add service list, add timeline UI, add severity filter.

Mid-level tickets: add status page publishing, add alert rule editor, add postmortem workflow.

Senior projects: design alert grouping, design on-call escalation, design incident analytics.

## Interview Prep From This App

System design: Design PagerDuty/Statuspage-lite. Mid-level focus: dedupe, lifecycle, timelines, status pages, postmortems.

Code review: Block public endpoints that expose internal timeline notes or unauthenticated alert creation.

## Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| Dedupe in memory | [index.ts](../server/src/index.ts) | Duplicate incidents after restart | High | Persist alert events/fingerprints |
| Alert ingestion unauthenticated | [index.ts](../server/src/index.ts) | Fake incidents | High | HMAC/API key auth |
| Public/internal separation incomplete | [schema.prisma](../server/prisma/schema.prisma) | Comms leak | Medium | Separate public DTOs |

## Verification Notes

Created on 2026-07-05. No installs, builds, database migrations, alert integrations, status pages, or tests were run.
