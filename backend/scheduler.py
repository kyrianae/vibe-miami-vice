"""Job planifié APScheduler : comptage d'objets CMDB pour la tendance
historique de la page Overview / Stats objets (plan-mark5.md action 7).

Toutes les heures (`IntervalTrigger(hours=1)`), recalcule le comptage
d'objets par meta-classe/layer/domaine (même requête SQL de base que
`count_objects()`, `backend/routes/routes_read.py`, étendue au layer/domaine
via le schéma JSON de `definition`) et pousse le résultat vers
`telemetry.set_object_counts()`, relu par le callback `ObservableGauge`
correspondant (`miami_vice_object_count`) au prochain export OTel.

Label `tenant` sur le gauge (plan-mark10.md action 1, revient sur le choix
cross-tenant d'origine ci-dessus à la demande explicite de l'utilisateur) :
chaque (dimension, key) est désormais ventilé PAR TENANT - un objet tagué
pour plusieurs tenants compte sous CHACUN de ses tenants (même sémantique
d'overlap que `_tenant_read_filter`/`count_objects()` : visible depuis
n'importe lequel de ses tenants, donc compté sous chacun), un objet
non-tenanté (global) compte sous la valeur de label dédiée `_global_`
(jamais une chaîne vide ambiguë - `tenant=""` serait indiscernable d'un
label manquant/mal exporté). Un label `_all_` supplémentaire (correctif
post-revue) porte l'agrégat UNION correct (un objet multi-tenant compté une
seule fois) - consommé par la branche "Tous" de
`overview_object_counts_trend`, qui sommait auparavant à tort les labels
par-tenant (chevauchement volontaire, double comptage en sortie).
Cardinalité bornée par (nb tenants connus + 2) x dimension x clé (+1 pour
`_global_`, +1 pour `_all_`) - acceptable à l'échelle de ce projet, même
arbitrage que d'autres plafonds similaires (ex. MAX_RELATED_PER_DIRECTION,
routes_read.py).

Métrique Prometheus `miami_vice_object_count` elle-même reste non filtrée
RBAC à l'EXPORT (cohérent avec les autres métriques d'infra déjà exposées
sans filtrage, ex. `claude_agent` - Prometheus/Grafana n'ont pas de RBAC
dans cette stack dev) : CE N'EST PAS, en soi, une absence de fuite - c'est
précisément pour ça que l'endpoint APPLICATIF qui la réexpose en JSON
(`GET /api/overview/object_counts/trend`, `backend/routes/
routes_overview.py`) DOIT rester réservé global-admin (correction
post-arbitrage) : sans ce gating, cet agrégat tous tenants (même ventilé
par label `tenant`) fuiterait vers un utilisateur applicatif non-admin via
ce proxy.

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
from auth.rbac import _tenants_db_to_list
from telemetry import set_object_counts

_initialized = False
_scheduler = None

# Valeur de label `tenant` dédiée aux objets non-tenantés (globaux) -
# explicite, jamais une chaîne vide ambiguë (plan-mark10.md action 1, voir
# docstring de module).
_GLOBAL_TENANT_LABEL = "_global_"

# Valeur de label `tenant` dédiée à l'agrégat UNION "Tous" (plan-mark10.md
# action 1, correctif post-revue - double comptage) : un (dimension, key)
# compté une seule fois par objet, quel que soit son nombre de tenants
# (contrairement aux labels par-tenant ci-dessus/ci-dessous, voulus en
# overlap). Réservée au même titre que `_GLOBAL_TENANT_LABEL` - jamais un nom
# de tenant classique enregistrable (voir rejet dans
# `backend/auth/rbac.py`/`backend/routes/routes_admin.py`).
_ALL_TENANT_LABEL = "_all_"


def _compute_object_counts():
    """Retourne {(dimension, key, tenant): count} pour dimension in
    ('meta_class', 'layer', 'domain') - une classe compte dans chaque
    layer/domaine qu'elle porte (doublons acceptés, même convention que
    Sidebar.tsx côté frontend pour l'agrégation meta_class/layer ; domaine
    calculé comme union des `domain` de tous les attributs de la classe,
    dédupliqués, même logique que la vue carte de NavigationPage.tsx).

    `tenant` (plan-mark10.md action 1) : un objet tagué pour plusieurs
    tenants compte sous CHACUN d'eux (overlap, même sémantique que
    `_tenant_read_filter`) ; un objet non-tenanté compte sous
    `_GLOBAL_TENANT_LABEL`. En plus de ces labels par-tenant, chaque
    (dimension, key) est aussi comptabilisé une seule fois par objet sous
    `_ALL_TENANT_LABEL` (correctif post-revue : la branche "Tous" de
    `overview_object_counts_trend` sommait auparavant les labels par-tenant,
    qui se chevauchent volontairement - un objet à 2 tenants comptait pour 2
    dans cet agrégat au lieu de 1)."""
    with app.get_db().cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
        cur.execute(
            """SELECT meta_class, class, tenants, COUNT(*) AS count FROM object
               WHERE deleted_at IS NULL
               GROUP BY meta_class, class, tenants"""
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

    def _add(dim_key, count, tenant_label):
        full_key = (dim_key[0], dim_key[1], tenant_label)
        counts[full_key] = counts.get(full_key, 0) + count

    for row in class_counts:
        key = (row["meta_class"], row["class"])
        count = row["count"]
        tenant_labels = _tenants_db_to_list(row["tenants"]) or [_GLOBAL_TENANT_LABEL]

        # Agrégat UNION "Tous" (_ALL_TENANT_LABEL) : une seule contribution
        # par ligne SQL, quel que soit le nombre de tenants dans
        # `tenant_labels` - chaque ligne partitionne déjà les objets par leur
        # valeur EXACTE de `tenants` (GROUP BY ci-dessus), donc `count` ne se
        # chevauche jamais entre lignes. C'est l'explosion en tenant_labels
        # ci-dessous (boucle suivante) qui introduit l'overlap voulu pour les
        # labels par-tenant, jamais ici.
        _add(("meta_class", row["meta_class"]), count, _ALL_TENANT_LABEL)
        for layer in layers_by_class.get(key, []):
            _add(("layer", layer), count, _ALL_TENANT_LABEL)
        for domain in domains_by_class.get(key, []):
            _add(("domain", domain), count, _ALL_TENANT_LABEL)

        for tenant_label in tenant_labels:
            _add(("meta_class", row["meta_class"]), count, tenant_label)

            for layer in layers_by_class.get(key, []):
                _add(("layer", layer), count, tenant_label)

            for domain in domains_by_class.get(key, []):
                _add(("domain", domain), count, tenant_label)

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
