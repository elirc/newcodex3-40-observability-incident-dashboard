# 40. Observability Incident Dashboard

A JS/React/TypeScript/Node learning app about incident response: alert deduplication, the incident lifecycle, timelines, public versus internal updates, and postmortems.

This repo is one app from the `newcodex3` learning monorepo (`apps/40-observability-incident-dashboard`). Its sibling `newcodex3-40-observability-incident-dashboard-net` implements the same API in ASP.NET Core.

## What is inside

| Path | What it is | Status |
| --- | --- | --- |
| `server/src/index.ts` | The whole Express API in 48 lines: list incidents, ingest alerts with fingerprint dedupe, add and read timeline events, change status | Runs. In-memory |
| `server/prisma/schema.prisma` | `Service` (with owner team), `Incident` (with `createdAt`/`resolvedAt`), `TimelineEvent` (with `public` and `authorId`), `AlertRule`, `Postmortem` | Design only |
| `server/prisma/seed.ts` | A constant listing services and statuses | Writes nothing |
| `client/src/App.tsx` | Incident command dashboard mock | Hardcoded; does not call the API |
| `docs/upskill.md` | Code trace, dedupe and lifecycle concepts, exercises, review findings | Start here |

## Known behaviour worth knowing first

These were verified by running the server:

- Alert fingerprints are never released. After an incident is resolved, the same alert is still reported as `deduped` and **no new incident opens**.
- Severity is part of the fingerprint, so the same problem getting worse opens a second incident.
- The timeline read route returns internal notes; there is no public view, even though events carry a `public` flag.
- Any status can move to any other, and status changes are not recorded on the timeline.

Not implemented: services and alert rules as entities, metrics snapshots, postmortems, incident timestamps, and any authentication.

## Running it

The app needs the parent monorepo (the `tsconfig.json` files extend `../../../tsconfig.base.json`). Inferred and not run:

```bash
npm install
npm run dev -w @learning/observability-incident-dashboard-server   # API on port 4040
npm run dev -w @learning/observability-incident-dashboard-client   # Vite UI
```

See [docs/upskill.md](docs/upskill.md).
