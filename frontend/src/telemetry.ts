/**
 * Instrumentation OpenTelemetry du frontend (plan-mark5.md action 5).
 *
 * Importé le plus tôt possible dans `main.tsx` (avant le rendu de `App`) -
 * `WebTracerProvider.register()` doit avoir posé le context manager
 * (`ZoneContextManager`) et `registerInstrumentations` avoir patché
 * `window.fetch` avant que le moindre appel API applicatif
 * (`frontend/src/api.ts`) ne parte, sans quoi les tout premiers appels ne
 * seraient pas tracés.
 *
 * `frontend/src/api.ts` n'est PAS modifié : il utilise `fetch` nativement
 * sur des URLs relatives `/api/...` (même origine que la page, servie par
 * le proxy Vite) - `FetchInstrumentation` patche `window.fetch` globalement
 * et propage automatiquement l'en-tête `traceparent` sur les requêtes
 * same-origin (pas besoin de `propagateTraceHeaderCorsUrls`, réservé aux
 * requêtes cross-origin). Dupliquer cette logique dans api.ts serait une
 * redondance sans bénéfice.
 *
 * Frontend -> backend -> collector (JAMAIS frontend -> collector
 * directement, cf. démarche interactive du 2026-12-03) : les deux
 * exporters ci-dessous pointent vers le proxy backend
 * (`/api/telemetry/v1/traces`, `/api/telemetry/v1/logs`), PAS vers
 * `otel-collector:4317` - voir `backend/routes/routes_telemetry.py` pour
 * le relais gRPC réel vers le collector.
 *
 * `ignoreUrls` sur `FetchInstrumentation` : exclut explicitement
 * `/api/telemetry/` du traçage - sans ça, les requêtes HTTP émises par les
 * exporters OTLP eux-mêmes généreraient de nouvelles spans/logs,
 * potentiellement une boucle d'auto-instrumentation.
 *
 * Échantillonnage 100% (tranché en démarche interactive du 2026-12-03, pas
 * un oubli) : `AlwaysOnSampler`, comportement par défaut de
 * `WebTracerProvider` sans option `sampler` - construit explicitement ici
 * pour documenter ce choix.
 *
 * `service.name=miami-vice-frontend` (Resource) : distingue ce service des
 * traces backend (`miami-vice-backend`, voir `backend/telemetry.py`) dans
 * Tempo/Grafana.
 */
import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { FetchInstrumentation } from '@opentelemetry/instrumentation-fetch';
import {
  WebTracerProvider,
  BatchSpanProcessor,
  AlwaysOnSampler,
} from '@opentelemetry/sdk-trace-web';
import { ZoneContextManager } from '@opentelemetry/context-zone';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { LoggerProvider, BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-proto';
import { logs, SeverityNumber } from '@opentelemetry/api-logs';

const TELEMETRY_IGNORE_URLS = [/\/api\/telemetry\//];

// `service.instance.id` (plan-mark6.md action 6) : tous les clients web
// partagent le même `service.name=miami-vice-frontend` - sans cet
// attribut, impossible de distinguer les traces/logs d'un client précis
// dans Tempo/Grafana. Généré en mémoire au chargement de ce module (pas
// persisté en `localStorage`/`sessionStorage`) : une nouvelle identité à
// chaque rechargement de page, volontairement - pas un identifiant de
// tracking longue durée. `crypto.randomUUID()` : disponible nativement
// dans les navigateurs modernes ciblés par ce projet, pas besoin d'une
// dépendance uuid supplémentaire - mais réservé aux contextes sécurisés
// (HTTPS ou `localhost`/`127.0.0.1`). `vite.config.ts` bind sur
// `host: '0.0.0.0'`, donc accessible en HTTP simple depuis le LAN : dans ce
// cas `crypto.randomUUID` est `undefined` et lèverait une `TypeError` au
// chargement de ce module, importé en tout premier dans `main.tsx` avant le
// rendu de `App` - cassant toute l'application, pas juste la télémétrie.
// Fallback UUID v4 manuel (non cryptographiquement sûr, suffisant pour un
// simple identifiant de session non persisté).
function generateInstanceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const instanceId = generateInstanceId();

const resource = resourceFromAttributes({
  'service.name': 'miami-vice-frontend',
  'service.instance.id': instanceId,
});

const tracerProvider = new WebTracerProvider({
  resource,
  sampler: new AlwaysOnSampler(),
  spanProcessors: [
    new BatchSpanProcessor(new OTLPTraceExporter({ url: '/api/telemetry/v1/traces' })),
  ],
});
tracerProvider.register({ contextManager: new ZoneContextManager() });

const loggerProvider = new LoggerProvider({
  resource,
  processors: [
    new BatchLogRecordProcessor({ exporter: new OTLPLogExporter({ url: '/api/telemetry/v1/logs' }) }),
  ],
});
logs.setGlobalLoggerProvider(loggerProvider);

registerInstrumentations({
  instrumentations: [
    new FetchInstrumentation({
      ignoreUrls: TELEMETRY_IGNORE_URLS,
    }),
  ],
});

// Traces bout-en-bout (clic frontend -> requête SQL backend) : les appels
// fetch de l'application sont désormais tracés automatiquement. Les logs
// applicatifs, eux, ne sont émis nulle part par défaut (contrairement aux
// traces, il n'existe pas d'équivalent "auto-instrumentation" générique
// pour les logs navigateur) - capture minimale mais réelle des erreurs non
// gérées, pour que le pipeline `logs` (otel-collector -> Loki) ait un
// signal exploitable dès ce premier passage.
const logger = logs.getLogger('miami-vice-frontend');

function emitErrorLog(body: string) {
  logger.emit({
    severityNumber: SeverityNumber.ERROR,
    severityText: 'ERROR',
    body,
  });
}

window.addEventListener('error', (event) => {
  emitErrorLog(`Uncaught error: ${event.error instanceof Error ? event.error.message : event.message}`);
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
  emitErrorLog(`Unhandled promise rejection: ${reason}`);
});
