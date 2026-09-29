const incidents = [
  { service: "API", title: "Elevated error rate", severity: "SEV2", status: "Investigating" },
  { service: "Billing", title: "Webhook delays", severity: "SEV3", status: "Monitoring" },
  { service: "Search", title: "Latency spike", severity: "SEV3", status: "Resolved" }
];

export default function App() {
  return (
    <main>
      <header>
        <h1>Incident Dashboard</h1>
        <p>Alert dedupe, timelines, public updates, metrics snapshots, postmortems.</p>
      </header>
      <section className="summary">
        <article><span>Open incidents</span><strong>2</strong></article>
        <article><span>Services</span><strong>12</strong></article>
        <article><span>Alerts deduped</span><strong>48</strong></article>
      </section>
      <section className="list">
        {incidents.map((incident) => (
          <article key={incident.title}>
            <div><strong>{incident.title}</strong><span>{incident.service} · {incident.severity}</span></div>
            <em>{incident.status}</em>
          </article>
        ))}
      </section>
    </main>
  );
}
