"""Job planifié APScheduler : comptage d'objets CMDB pour la tendance
historique de la page Overview / Stats objets (plan-mark5.md action 7).

Toutes les heures (`IntervalTrigger(hours=1)`), recalcule le comptage
d'objets par meta-classe/layer/domaine (même requête SQL de base que
`count_objects()`, `backend/routes/routes_read.py`, étendue au layer/domaine
via le schéma JSON de `definition`) et pousse le résultat vers
`telemetry.set_object_counts()`, relu par le callback `ObservableGauge`
correspondant (`miami_vice_object_count`) au prochain export OTel.

SANS filtre tenant (volontaire, à la différence de `count_objects()`) :
c'est une métrique d'observabilité globale destinée à l'exploitant de la
stack (Prometheus/Grafana/Overview). La métrique Prometheus
`miami_vice_object_count` elle-même reste non filtrée par tenant
(cohérent avec les autres métriques d'infra déjà exposées sans filtrage,
ex. `claude_agent` - Prometheus/Grafana n'ont pas de RBAC dans cette stack
dev) : CE N'EST PAS, en soi, une absence de fuite - c'est précisément pour
ça que l'endpoint APPLICATIF qui la réexpose en JSON
(`GET /api/overview/object_counts/trend`, `backend/routes/
routes_overview.py`) DOIT rester réservé global-admin (correction
post-arbitrage) : sans ce gating, cet agrégat global tous tenants
confondus fuiterait vers un utilisateur applicatif non-admin via ce proxy.

Idempotence (même garde que `telemetry.init_telemetry`) : gunicorn tourne
avec son nombre de workers par défaut, 1 (`backend/Dockerfile`, pas de flag
`--workers` - confirmé) donc pas de double déclenchement concurrent à
craindre côté process. `_initialized` reste une défense en profondeur à
coût nul contre un double appel de `init_scheduler()` quel qu'en soit le
déclencheur exact (jamais vérifié précisément quel mécanisme pourrait
réimporter ce module dans un même process - ne pas sur-affirmer ici que
`--reload` gunicorn en serait la cause : `--reload` tue et respawn le
worker process, ce qui n'est PAS un réimport dans le process courant).
"""
from datetime import datetime

import psycopg2.extras
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger

import app
from telemetry import set_object_counts

_initialized = False
_scheduler = None


def _compute_object_counts():
    """Retourne {(dimension, key): count} pour dimension in
    ('meta_class', 'layer', 'domain') - une classe compte dans chaque
    layer/domaine qu'elle porte (doublons acceptés, même convention que
    Sidebar.tsx côté frontend pour l'agrégation meta_class/layer ; domaine
    calculé comme union des `domain` de tous les attributs de la classe,
    dédupliqués, même logique que la vue carte de NavigationPage.tsx)."""
    with app.get_db().cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(
            """SELECT meta_class, class, COUNT(*) AS count FROM object
               WHERE deleted_at IS NULL
               GROUP BY meta_class, class"""
        )
        class_counts = cur.fetchall()
        cur.execute("SELECT meta_class, data FROM definition")
        definitions = cur.fetchall()

    layers_by_class = {}
    domains_by_class = {}
    for row in definitions:
        meta_class = row["meta_class"]
        for cls in row["data"].get("classes", []):
            key = (meta_class, cls["class"])
            layers_by_class[key] = [l.strip() for l in (cls.get("layers") or []) if l.strip()]
            domains_by_class[key] = sorted({
                a.get("domain", "").strip()
                for a in cls.get("attributes", [])
                if a.get("domain", "").strip()
            })

    counts = {}
    for row in class_counts:
        key = (row["meta_class"], row["class"])
        count = row["count"]

        mc_key = ("meta_class", row["meta_class"])
        counts[mc_key] = counts.get(mc_key, 0) + count

        for layer in layers_by_class.get(key, []):
            layer_key = ("layer", layer)
            counts[layer_key] = counts.get(layer_key, 0) + count

        for domain in domains_by_class.get(key, []):
            domain_key = ("domain", domain)
            counts[domain_key] = counts.get(domain_key, 0) + count

    return counts


def _run_job():
    with app.app.app_context():
        try:
            set_object_counts(_compute_object_counts())
        finally:
            app.close_db()


def init_scheduler():
    """Démarre le `BackgroundScheduler` une seule fois (voir garde
    idempotente dans le docstring de module). Premier calcul déclenché
    immédiatement au démarrage (`next_run_time=datetime.now()`) plutôt que
    d'attendre la première heure pleine - pas de backfill historique pour
    autant, juste un premier point de flux disponible sans délai."""
    global _initialized, _scheduler
    if _initialized:
        return
    _initialized = True

    _scheduler = BackgroundScheduler(daemon=True)
    _scheduler.add_job(_run_job, IntervalTrigger(hours=1), next_run_time=datetime.now())
    _scheduler.start()
