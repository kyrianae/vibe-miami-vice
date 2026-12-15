import { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts';
import Tabs, { type TabDefinition } from '../components/Tabs';
import { useToast } from '../components/ToastProvider';
import {
  apiReadClasses,
  apiCountObjects,
  apiOverviewServices,
  apiOverviewHealth,
  apiOverviewLogs,
  apiOverviewTraces,
  apiOverviewTraceDetail,
  apiOverviewLatency,
  apiOverviewObjectCountsTrend,
} from '../api';
import type { AuthInfo } from '../auth';
import type {
  ClassInfo,
  ObjectCountEntry,
  OverviewServiceStatus,
  OverviewHealthSummary,
  OverviewLogEntry,
  OverviewTraceSummary,
  OverviewSpan,
  OverviewLatencyEndpoint,
  OverviewTrendDimension,
  OverviewTrendSeries,
} from '../types';

// Page « Overview » (plan-mark5.md action 7) : 3 sous-onglets (Santé/Debug/
// Stats objets) via le composant générique `Tabs.tsx` (même composant que
// ConfigurationPage.tsx, construit sur `SegmentedControl.tsx` - rapport
// ergonomique 2026-12-15 zone 7). `keepMounted` activé ici : l'onglet Debug
// contient une requête tapée localement qui ne doit pas se perdre au
// changement d'onglet (bug identifié par le rapport). Tous les widgets
// passent EXCLUSIVEMENT par le
// proxy backend `backend/routes/routes_overview.py` (`api.ts`) - jamais
// d'appel direct Prometheus/Loki/Tempo depuis ce fichier, cf. démarche
// interactive du 2026-12-03.

// ---------------------------------------------------------------------
// Wrapper ECharts générique (même convention d'init/dispose/resize que
// `components/ObjectGraphExplorer.tsx`/`pages/DiagramPage.tsx`, réduite au
// strict nécessaire - pas de force-layout/drag ici, juste des graphes
// standards bar/line).
// ---------------------------------------------------------------------
function EChart({ option, height = 260 }: { option: echarts.EChartsOption; height?: number }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    if (!chartRef.current) {
      chartRef.current = echarts.init(containerRef.current, undefined, { renderer: 'canvas' });
    }
    chartRef.current.setOption(option, true);
  }, [option]);

  useEffect(() => {
    const handleResize = () => chartRef.current?.resize();
    window.addEventListener('resize', handleResize);
    // ResizeObserver (correctif post-revue croisée plan-mark15.md 1b) : avec
    // `keepMounted` (Tabs.tsx), un onglet inactif reste monté en
    // `display:none` - le conteneur passe de 0x0 à sa vraie taille quand
    // l'onglet redevient actif, ce que window.resize ne capte jamais (aucun
    // événement de fenêtre déclenché par un changement d'onglet). Le
    // ResizeObserver, lui, réagit à ce changement de taille de conteneur,
    // que ce soit au premier montage (onglet actif) ou à la réactivation.
    let observer: ResizeObserver | null = null;
    if (containerRef.current) {
      observer = new ResizeObserver(() => chartRef.current?.resize());
      observer.observe(containerRef.current);
    }
    return () => {
      window.removeEventListener('resize', handleResize);
      observer?.disconnect();
      chartRef.current?.dispose();
      chartRef.current = null;
    };
  }, []);

  return <div ref={containerRef} style={{ width: '100%', height }} />;
}

const statusColor = (status: OverviewServiceStatus['status']) =>
  status === 'up' ? '#22c55e' : status === 'down' ? '#ef4444' : '#9ca3af';

// -----------------------
// Sous-onglet Santé
// -----------------------
// Widgets volontairement non drill-down (vue rapide, cf. plan-mark5.md).
// Choix de requêtes documentés côté backend (`routes_overview.py`,
// `overview_services`/`overview_health`) - résumé ici pour le lecteur
// frontend : services = PromQL instantané `up{job="..."}` + check HTTP
// direct `/ready` (Loki/Tempo) / `/-/healthy` (Prometheus) ; taux d'erreur
// et latence globale = agrégation de traces Tempo récentes (TraceQL,
// fenêtre 15 min fixe côté backend) ; logs d'erreur = LogQL
// `count_over_time` sur la même fenêtre.
function SanteTab() {
  const [services, setServices] = useState<OverviewServiceStatus[] | null>(null);
  const [health, setHealth] = useState<OverviewHealthSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([apiOverviewServices(), apiOverviewHealth()])
      .then(([s, h]) => {
        if (cancelled) return;
        setServices(s);
        setHealth(h);
      })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {error && <div className="card" style={{ color: '#ef4444' }}>{error}</div>}

      <div className="card">
        <h3>Services</h3>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {services === null && <span>Chargement...</span>}
          {(services || []).map((s) => (
            <span key={s.name} className="badge" style={{ border: '1px solid var(--color-border)' }}>
              <span
                style={{
                  display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
                  background: statusColor(s.status), marginRight: 6,
                }}
              />
              {s.name}
            </span>
          ))}
        </div>
      </div>

      <div className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
        <div>
          <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
            Taux d'erreur ({health?.window_minutes ?? 15} min, TraceQL)
          </div>
          <div style={{ fontSize: 24, fontWeight: 600 }}>
            {health?.error_rate != null ? `${(health.error_rate * 100).toFixed(1)}%` : '—'}
          </div>
          <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
            {health?.error_traces ?? 0} / {health?.total_traces ?? 0} traces
          </div>
        </div>
        <div>
          <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>Latence globale (durée des traces)</div>
          <div style={{ fontSize: 24, fontWeight: 600 }}>
            {health?.avg_latency_ms != null ? `${health.avg_latency_ms} ms` : '—'}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>Logs d'erreur récents (LogQL)</div>
          <div style={{ fontSize: 24, fontWeight: 600 }}>{health?.log_error_count ?? '—'}</div>
        </div>
      </div>
      {health?.errors.traces && (
        <div className="card" style={{ color: '#ef4444', fontSize: 12 }}>Tempo : {health.errors.traces}</div>
      )}
      {health?.errors.logs && (
        <div className="card" style={{ color: '#ef4444', fontSize: 12 }}>Loki : {health.errors.logs}</div>
      )}
    </div>
  );
}

// -----------------------
// Sous-onglet Debug
// -----------------------
function DebugTab() {
  const [logQuery, setLogQuery] = useState('{exporter="OTLP"}');
  const [logMinutes, setLogMinutes] = useState(60);
  const [logs, setLogs] = useState<OverviewLogEntry[]>([]);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logsLoading, setLogsLoading] = useState(false);

  const [traceService, setTraceService] = useState('');
  const [traces, setTraces] = useState<OverviewTraceSummary[]>([]);
  const [tracesError, setTracesError] = useState<string | null>(null);
  const [selectedTrace, setSelectedTrace] = useState<string | null>(null);
  const [spans, setSpans] = useState<OverviewSpan[] | null>(null);
  const [spansError, setSpansError] = useState<string | null>(null);

  const [latencyService, setLatencyService] = useState('miami-vice-backend');
  const [latency, setLatency] = useState<OverviewLatencyEndpoint[]>([]);
  const [latencyError, setLatencyError] = useState<string | null>(null);

  const runLogSearch = () => {
    setLogsLoading(true);
    setLogsError(null);
    apiOverviewLogs(logQuery, logMinutes, 200)
      .then((r) => setLogs(r.entries))
      .catch((e) => setLogsError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLogsLoading(false));
  };

  const runTraceSearch = () => {
    setTracesError(null);
    apiOverviewTraces(traceService, 60, 50)
      .then((r) => setTraces(r.traces))
      .catch((e) => setTracesError(e instanceof Error ? e.message : String(e)));
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { runLogSearch(); }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { runTraceSearch(); }, []);

  useEffect(() => {
    setLatencyError(null);
    apiOverviewLatency(latencyService, 60)
      .then((r) => setLatency(r.endpoints))
      .catch((e) => setLatencyError(e instanceof Error ? e.message : String(e)));
  }, [latencyService]);

  const openTrace = (traceId: string) => {
    setSelectedTrace(traceId);
    setSpans(null);
    setSpansError(null);
    apiOverviewTraceDetail(traceId)
      .then((r) => setSpans(r.spans))
      .catch((e) => setSpansError(e instanceof Error ? e.message : String(e)));
  };

  // Latence par endpoint (Debug) : bar chart avg/p95, données déjà
  // agrégées côté backend (overview_latency, dérivé des durées de traces
  // Tempo - voir docstring backend).
  const latencyOption: echarts.EChartsOption = {
    tooltip: {},
    grid: { left: 60, right: 20, top: 30, bottom: 70 },
    legend: { top: 0 },
    xAxis: { type: 'category', data: latency.map((e) => e.endpoint), axisLabel: { rotate: 30, fontSize: 10 } },
    yAxis: { type: 'value', name: 'ms' },
    series: [
      { name: 'avg', type: 'bar', data: latency.map((e) => e.avg_ms) },
      { name: 'p95', type: 'bar', data: latency.map((e) => e.p95_ms) },
    ],
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card">
        <h3>Logs (LogQL)</h3>
        <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
          <input
            type="text"
            value={logQuery}
            onChange={(e) => setLogQuery(e.target.value)}
            style={{ flex: 1, minWidth: 220, padding: 6, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4 }}
          />
          <input
            type="number"
            value={logMinutes}
            min={1}
            onChange={(e) => setLogMinutes(Number(e.target.value) || 60)}
            title="Fenêtre (minutes)"
            style={{ width: 80, padding: 6, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4 }}
          />
          <button className="btn btn-primary" onClick={runLogSearch} disabled={logsLoading}>Rechercher</button>
        </div>
        {logsError && <div style={{ color: '#ef4444' }}>{logsError}</div>}
        <div style={{ maxHeight: 240, overflowY: 'auto', fontFamily: 'monospace', fontSize: 12 }}>
          {logs.map((l, i) => (
            <div key={i} style={{ padding: '2px 0', borderBottom: '1px solid var(--color-border)' }}>
              <span style={{ color: 'var(--color-text-muted)' }}>{new Date(Number(l.timestamp) / 1e6).toLocaleString()}</span>{' '}
              {l.line}
            </div>
          ))}
          {logs.length === 0 && !logsLoading && (
            <div style={{ color: 'var(--color-text-muted)' }}>Aucun log sur cette fenêtre.</div>
          )}
        </div>
      </div>

      <div className="card">
        <h3>Traces récentes (TraceQL)</h3>
        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <select
            value={traceService}
            onChange={(e) => setTraceService(e.target.value)}
            style={{ padding: 6, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4 }}
          >
            <option value="">Tous les services</option>
            <option value="miami-vice-backend">miami-vice-backend</option>
            <option value="miami-vice-frontend">miami-vice-frontend</option>
          </select>
          <button className="btn btn-primary" onClick={runTraceSearch}>Rafraîchir</button>
        </div>
        {tracesError && <div style={{ color: '#ef4444' }}>{tracesError}</div>}
        <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Endpoint</th>
              <th style={{ textAlign: 'left' }}>Service</th>
              <th style={{ textAlign: 'right' }}>Durée</th>
              <th style={{ textAlign: 'left' }}>Trace</th>
            </tr>
          </thead>
          <tbody>
            {traces.map((t) => (
              <tr
                key={t.trace_id}
                style={{ cursor: 'pointer', background: selectedTrace === t.trace_id ? 'var(--color-bg)' : undefined }}
                onClick={() => openTrace(t.trace_id)}
              >
                <td>{t.root_name || '(sans nom)'}</td>
                <td>{t.root_service}</td>
                <td style={{ textAlign: 'right' }}>{t.duration_ms != null ? `${t.duration_ms} ms` : '—'}</td>
                <td style={{ fontSize: 10, color: 'var(--color-text-muted)' }}>{t.trace_id.slice(0, 8)}</td>
              </tr>
            ))}
            {traces.length === 0 && (
              <tr><td colSpan={4} style={{ color: 'var(--color-text-muted)' }}>Aucune trace récente.</td></tr>
            )}
          </tbody>
        </table>

        {selectedTrace && (
          <div style={{ marginTop: 12, borderTop: '1px solid var(--color-border)', paddingTop: 8 }}>
            <strong>Spans de {selectedTrace.slice(0, 8)}…</strong>
            {spansError && <div style={{ color: '#ef4444' }}>{spansError}</div>}
            {spans === null && !spansError && <div>Chargement...</div>}
            {spans && (
              <ul style={{ listStyle: 'none', padding: 0, fontSize: 12, margin: '8px 0 0' }}>
                {spans.map((s) => (
                  <li key={s.span_id} style={{ paddingLeft: s.parent_span_id ? 16 : 0, padding: '2px 0' }}>
                    <span className="badge">{s.service || '?'}</span> {s.name} — {s.duration_ms != null ? `${s.duration_ms} ms` : '—'}
                    {s.status === 2 && <span style={{ color: '#ef4444', marginLeft: 6 }}>erreur</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="card">
        <h3>Latence par endpoint</h3>
        <select
          value={latencyService}
          onChange={(e) => setLatencyService(e.target.value)}
          style={{ padding: 6, marginBottom: 8, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4 }}
        >
          <option value="miami-vice-backend">miami-vice-backend</option>
          <option value="miami-vice-frontend">miami-vice-frontend</option>
        </select>
        {latencyError && <div style={{ color: '#ef4444' }}>{latencyError}</div>}
        {latency.length > 0
          ? <EChart option={latencyOption} />
          : <div style={{ color: 'var(--color-text-muted)' }}>Aucune trace récente pour ce service.</div>}
      </div>
    </div>
  );
}

// -----------------------
// Sous-onglet Stats objets
// -----------------------
function renderCountTable(title: string, map: Record<string, number>) {
  const rows = Object.entries(map).sort((a, b) => b[1] - a[1]);
  return (
    <div className="card" style={{ flex: 1, minWidth: 220 }}>
      <h3>{title}</h3>
      <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td>{k}</td>
              <td style={{ textAlign: 'right' }}>{v}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr><td style={{ color: 'var(--color-text-muted)' }}>Aucune donnée.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function StatsObjetsTab({ authInfo, workingTenant }: { authInfo: AuthInfo; workingTenant: string | null }) {
  const { addToast } = useToast();
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [counts, setCounts] = useState<ObjectCountEntry[]>([]);
  const [dimension, setDimension] = useState<OverviewTrendDimension>('module');
  const [hours, setHours] = useState(24);
  const [trend, setTrend] = useState<OverviewTrendSeries[]>([]);
  const [trendError, setTrendError] = useState<string | null>(null);

  // Dépend de workingTenant (plan-mark10.md action 1, correctif post-revue) :
  // apiCountObjects() est tenant-scopé côté backend, mais sans cette
  // dépendance les comptages instantanés restaient figés sur l'ancien
  // périmètre tant que la page n'était pas démontée/remontée (même bug que
  // Sidebar.tsx/NavigationPage.tsx/DiagramPage.tsx/DashboardPage.tsx).
  useEffect(() => {
    apiReadClasses().then(setClasses).catch((e) => {
      addToast('error', e instanceof Error ? e.message : 'Échec du chargement des classes');
    });
    apiCountObjects().then(setCounts).catch((e) => {
      addToast('error', e instanceof Error ? e.message : 'Échec du chargement des comptages d\'objets');
    });
  }, [workingTenant, addToast]);

  // Tendance historique réservée global-admin (GET /api/overview/object_counts/trend
  // -> 403 sinon, routes_overview.py) : section masquée pour les autres
  // utilisateurs (voir rendu plus bas) - gating sur authInfo.isGlobalAdmin
  // ici aussi pour ne pas faire un appel réseau inutile dans ce cas, même
  // convention que ConfigurationPage.tsx (knownTenants).
  // Dépend de workingTenant (même correctif post-revue que ci-dessus) :
  // apiOverviewObjectCountsTrend() est aussi tenant-scopé côté backend
  // (?tenant=, fetchJsonTenantScoped).
  useEffect(() => {
    if (!authInfo.isGlobalAdmin) return;
    setTrendError(null);
    apiOverviewObjectCountsTrend(dimension, hours)
      .then((r) => setTrend(r.series))
      .catch((e) => setTrendError(e instanceof Error ? e.message : String(e)));
  }, [authInfo.isGlobalAdmin, dimension, hours, workingTenant]);

  // Comptages instantanés : même logique que Sidebar.tsx (countByClass Map,
  // moduleCountMap/layerCountMap agrégés sur toutes les classes connues) pour
  // module/layer ; pour domain, union des `domain` de tous les
  // attributs de la classe, une classe contribue à chaque domaine qu'elle
  // porte (pas de double-comptage au sein d'une même classe, `Set`).
  const countByClass = new Map<string, number>();
  for (const entry of counts) {
    countByClass.set(`${entry.module}::${entry.class}`, entry.count);
  }

  const moduleCountMap: Record<string, number> = {};
  const layerCountMap: Record<string, number> = {};
  const domainCountMap: Record<string, number> = {};
  for (const c of classes) {
    const count = countByClass.get(`${c.module}::${c.class}`) || 0;
    moduleCountMap[c.module] = (moduleCountMap[c.module] || 0) + count;
    for (const l of (c.layers || []).map((x) => x.trim()).filter(Boolean)) {
      layerCountMap[l] = (layerCountMap[l] || 0) + count;
    }
    const domains = new Set(c.attributes.map((a) => a.domain.trim()).filter(Boolean));
    for (const d of domains) {
      domainCountMap[d] = (domainCountMap[d] || 0) + count;
    }
  }

  const totalObjects = counts.reduce((sum, e) => sum + e.count, 0);

  // Tendance historique : un point par heure (job APScheduler,
  // backend/scheduler.py), une série par valeur de `key` dans la dimension
  // choisie - voir GET /api/overview/object_counts/trend
  // (routes_overview.py) pour le détail PromQL (`miami_vice_object_count`).
  const trendOption: echarts.EChartsOption = {
    tooltip: { trigger: 'axis' },
    legend: { type: 'scroll', top: 0 },
    grid: { left: 50, right: 20, top: 40, bottom: 40 },
    xAxis: { type: 'time' },
    yAxis: { type: 'value' },
    series: trend.map((s) => ({
      name: s.key,
      type: 'line' as const,
      showSymbol: false,
      data: s.points.map((p) => [p.t * 1000, p.v]),
    })),
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card">
        <h3>Comptages instantanés ({totalObjects} objets au total)</h3>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          {renderCountTable('Par module', moduleCountMap)}
          {renderCountTable('Par layer', layerCountMap)}
          {renderCountTable('Par domaine', domainCountMap)}
        </div>
      </div>

      {authInfo.isGlobalAdmin ? (
        <div className="card">
          <h3>Tendance historique</h3>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <select
              value={dimension}
              onChange={(e) => setDimension(e.target.value as OverviewTrendDimension)}
              style={{ padding: 6, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4 }}
            >
              <option value="module">Module</option>
              <option value="layer">Layer</option>
              <option value="domain">Domaine</option>
            </select>
            <select
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
              style={{ padding: 6, background: 'var(--color-bg)', color: 'var(--color-text)', border: '1px solid var(--color-border)', borderRadius: 4 }}
            >
              <option value={24}>24 heures</option>
              <option value={24 * 7}>7 jours</option>
              <option value={24 * 30}>30 jours</option>
            </select>
          </div>
          {trendError && <div style={{ color: '#ef4444' }}>{trendError}</div>}
          {trend.length > 0
            ? <EChart option={trendOption} height={300} />
            : (
              <div style={{ color: 'var(--color-text-muted)' }}>
                Pas encore de point historique (le job APScheduler calcule toutes les heures, backend/scheduler.py).
              </div>
            )}
        </div>
      ) : (
        <div className="card">
          <h3>Tendance historique</h3>
          <div style={{ color: 'var(--color-text-muted)' }}>Réservé aux administrateurs globaux.</div>
        </div>
      )}
    </div>
  );
}

export default function OverviewPage({ authInfo, workingTenant }: { authInfo: AuthInfo; workingTenant: string | null }) {
  const tabs: TabDefinition[] = [
    { id: 'sante', label: 'Santé', content: <SanteTab /> },
    { id: 'debug', label: 'Debug', content: <DebugTab /> },
    { id: 'stats', label: 'Stats objets', content: <StatsObjetsTab authInfo={authInfo} workingTenant={workingTenant} /> },
  ];

  return (
    <div style={{ padding: 16 }}>
      <h2>Overview</h2>
      <Tabs tabs={tabs} keepMounted />
    </div>
  );
}
