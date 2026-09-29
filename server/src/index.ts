import cors from "cors";
import express from "express";
import helmet from "helmet";
import { z } from "zod";

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json());

const incidents = [
  { id: "inc-1", service: "API", title: "Elevated error rate", severity: "SEV2", status: "INVESTIGATING" },
  { id: "inc-2", service: "Billing", title: "Webhook delays", severity: "SEV3", status: "MONITORING" }
];
const timeline = [{ incidentId: "inc-1", message: "Error budget burn exceeded threshold.", public: false, createdAt: new Date().toISOString() }];
const alertFingerprints = new Set(["API:error_rate:SEV2"]);

app.get("/health", (_req, res) => res.json({ ok: true, service: "observability-incident-dashboard" }));
app.get("/api/incidents", (_req, res) => res.json(incidents));

app.post("/api/alerts", (req, res) => {
  const input = z.object({ service: z.string(), metric: z.string(), severity: z.string(), title: z.string() }).parse(req.body);
  const fingerprint = `${input.service}:${input.metric}:${input.severity}`;
  if (alertFingerprints.has(fingerprint)) return res.json({ deduped: true, fingerprint });
  alertFingerprints.add(fingerprint);
  const incident = { id: `inc-${incidents.length + 1}`, service: input.service, title: input.title, severity: input.severity, status: "INVESTIGATING" };
  incidents.push(incident);
  res.status(201).json(incident);
});

app.post("/api/incidents/:incidentId/timeline", (req, res) => {
  const input = z.object({ message: z.string().min(1), public: z.boolean().default(false) }).parse(req.body);
  const event = { incidentId: req.params.incidentId, ...input, createdAt: new Date().toISOString() };
  timeline.push(event);
  res.status(201).json(event);
});

app.patch("/api/incidents/:incidentId/status", (req, res) => {
  const input = z.object({ status: z.enum(["INVESTIGATING", "IDENTIFIED", "MONITORING", "RESOLVED"]) }).parse(req.body);
  const incident = incidents.find((item) => item.id === req.params.incidentId);
  if (!incident) return res.sendStatus(404);
  incident.status = input.status;
  res.json(incident);
});

app.get("/api/incidents/:incidentId/timeline", (req, res) => res.json(timeline.filter((item) => item.incidentId === req.params.incidentId)));

app.listen(process.env.PORT ?? 4040, () => console.log("Incident Dashboard API listening"));
