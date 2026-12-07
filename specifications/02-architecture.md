# 2. Architecture générale

> Fait partie de [`specifications/`](README.md) — voir l'index pour le mapping des sections.

```
┌────────────┐      HTTP (proxy /api)      ┌──────────────┐      SQL      ┌────────────┐
│  Frontend  │ ───────────────────────────▶ │   Backend    │ ────────────▶ │ PostgreSQL │
│ React+Vite │ ◀─────────────────────────── │ Flask+psycopg2│ ◀──────────── │    16      │
│  :3000     │                              │    :8000      │               │   :5432    │
└────────────┘                              └──────────────┘               └────────────┘

(services optionnels, définis mais commentés dans docker-compose.yml :
 ldap (OpenLDAP) + lam (LDAP Account Manager) — non utilisés par le code actuel,
 aucune route backend ni composant frontend ne fait référence au LDAP)
```

- **`db`** : PostgreSQL 16, source de vérité unique. Schéma créé une seule
  fois par `sql/init.sql` au premier démarrage du volume.
- **`backend`** : API Flask stateless côté HTTP (une connexion psycopg2 par
  requête, via `flask.g`), sans ORM, sans authentification, sans CORS
  explicite (fonctionne car le frontend passe par le proxy Vite, donc
  même origine du point de vue du navigateur).
- **`frontend`** : SPA React 18 + TypeScript, servie par le serveur de dev
  Vite (`npm run dev`, pas de build de production en conteneur), 3 pages
  pilotées par état React local (pas de routeur), thèmes CSS, et un graphe
  ECharts.
- Aucune authentification, autorisation ou session n'existe nulle part dans
  le code (ni backend ni frontend) : l'API est entièrement ouverte.

*(État réel actuel, hors scope de cet instantané figé — voir
[07-roadmap.md](07-roadmap.md) §10.2/§10.3 : authentification Keycloak
(`backend/auth/auth.py`) et RBAC multi-tenant (`backend/auth/rbac.py`)
actifs depuis `plan-mark1.md` actions 7b et 11 (chemins packagés depuis
`plan-mark3.md` action 12). Voir « Découpage en Blueprints » ci-dessous
pour la structure à jour de ces modules.)*

## 2bis. Découpage de `backend/app.py` en Blueprints et packages (ajout 2026-11-21 `plan-mark3.md` actions 1-4, réorganisé en packages 2026-11-22 action 12, mis à jour 2026-11-23 action 16)

`backend/app.py` n'est plus un fichier plat (c'était le cas à l'audit
initial, §0) : depuis `plan-mark3.md` action 1, c'est un point d'entrée
mince qui construit `app = Flask(__name__)`, fixe `app.config
["MAX_CONTENT_LENGTH"]` (limite d'upload, 20 Mo par défaut, configurable via
`MAX_UPLOAD_SIZE_BYTES` — action 3, voir §10.1/§10.8), enregistre
`app.before_request(require_auth)` et `app.teardown_appcontext(close_db)`
par appel explicite, puis enregistre 5 Blueprints dans cet ordre (sans
dépendance d'ordre vis-à-vis de `before_request`, qui s'applique à toutes
les routes quel que soit l'ordre d'enregistrement) :
`routes_read.read_bp`, `routes_write.write_bp`, `routes_init.init_bp`,
`routes_admin.admin_bp`, `routes_files.files_bp` (24 routes applicatives au
total, action 12 ; voir plus bas pour les Blueprints ajoutés depuis,
`routes_search.search_bp` et `routes_ingestion.ingestion_bp`).

Depuis `plan-mark3.md` action 12 (2026-11-22), `backend/` **n'est plus
plat** : les modules ci-dessus (hors `app.py`) sont répartis en 5 packages
Python (déplacement mécanique, aucun changement de comportement) :
- `backend/auth/` : `auth.py` (hook d'authentification Keycloak,
  `require_auth`, `get_jwk_client`. Depuis `plan-mark8.md` action 1,
  modèle liste noire : **toute route `/api/*` exige un Bearer token valide**
  à la seule exception du préfixe `_EXEMPT_PREFIX = "/api/telemetry/v1/"` —
  voir §4 de [04-api-backend.md](04-api-backend.md) pour le détail
  route par route), `rbac.py` (`AuthContext`,
  `get_auth_context`, filtrage/validation tenant —
  `_tenant_read_filter`, `_check_class_tenant_write_permission`, etc.).
- `backend/data/` : `db.py` (`get_db`, `close_db`, `load_schema`).
- `backend/files/` : `file_storage.py` (action 2, interface `FileStorage`
  ABC + `LocalFileStorage`), `file_validation.py` (action 3, validation de
  contenu `image`/`csv` et écriture sûre `save_file_or_400`), `class_icon.py`
  (action 4, génération de l'icône de secours SVG par classe).
- `backend/routes/` : `routes_read.py` (Blueprint `read_bp`, tous les
  `GET /api/read/...`, dont `GET /api/class_icon/<meta_class>/<class>`
  action 4, et depuis l'action 8 `GET /api/read/object/<id>/secret/
  <attribute>`), `routes_write.py` (Blueprint `write_bp`, `POST/PUT
  /api/write/...`, `DELETE /api/delete/object/<id>`, dont la détection
  multipart de `POST /api/write/object` — création atomique objet +
  fichiers, action 3 itération 2, `_write_object_multipart` — et depuis
  les actions 7/8/9 la coercition typée `select`/`secret`/`datasource`,
  voir §4.3/§4.7 de [04-api-backend.md](04-api-backend.md)),
  `routes_init.py` (Blueprint `init_bp`, `POST /api/init`), `routes_admin.py`
  (Blueprint `admin_bp`, purge/suppression de schéma — action Mark 2 — et
  depuis l'action 3 `POST /api/admin/sweep_orphan_files`, voir §4.6 de
  [04-api-backend.md](04-api-backend.md)), `routes_files.py` (Blueprint
  `files_bp`, actions 3-4, routes de lecture/écriture des attributs
  `file`/`image`/`csv` et des références de logo, détail complet : §4.6 de
  [04-api-backend.md](04-api-backend.md)), `routes_search.py` (Blueprint
  `search_bp`, ajouté `plan-mark3.md` action 21, `GET /api/search` —
  recherche globale toutes classes/meta-classes confondues, détail
  complet : §4.10 de [04-api-backend.md](04-api-backend.md)),
  `routes_ingestion.py` (Blueprint `ingestion_bp`, ajouté `plan-mark4.md`
  action 7, CRUD `/api/ingestion/bindings` + exécution `.../run` — outil
  d'ingestion CSV avec binding, détail complet : §4.12 de
  [04-api-backend.md](04-api-backend.md) et §3.2nonies de
  [03-modele-donnees.md](03-modele-donnees.md)) — 7
  Blueprints enregistrés dans `app.py` depuis cette action (5 avant,
  action 12 ; 6 depuis l'action 21).
- `backend/tests/` : les 11 fichiers `test_*.py` (invocation :
  `SCHEMA_PATH=<chemin absolu>/model/schema.json pytest backend/tests/ -v`
  depuis la racine du dépôt — le chemin a changé par rapport à l'ancienne
  commande `pytest backend/test_X.py`, corrigé aussi dans les docstrings
  des fichiers de test eux-mêmes).

Restent à la racine de `backend/` (pas de package dédié) :
- `app.py` : point d'entrée Flask décrit ci-dessus.
- `secret_crypto.py` (action 8) : chiffrement/déchiffrement Fernet des
  attributs `secret` (`encrypt_secret`/`decrypt_secret`, clé lue
  dynamiquement depuis `SECRET_ENCRYPTION_KEY`) — jugé module générique de
  chiffrement sans lien direct avec un seul des 4 domaines de packages
  (`auth`/`data`/`files`/`routes`), donc non déplacé. Détail complet :
  §4.7 de [04-api-backend.md](04-api-backend.md).

Chaque `routes/routes_*.py` fait `import app` en tête de module (le
`WORKDIR` du conteneur et la racine `backend/` du dépôt placent `app.py`
sur le path d'import, même depuis un sous-package) et appelle
`app.get_db()`/`app.get_auth_context()` à l'intérieur des corps de
fonctions (jamais au niveau module) : permet aux tests de monkeypatcher
directement `miami_app.get_db`/`miami_app.get_auth_context`, sans import
circulaire constaté — préservé tel quel par la réorganisation en packages
(aucun changement requis au `Dockerfile`, `COPY backend/ .` copie tout le
dossier et `CMD gunicorn app:app` reste valide). Détail complet
(vérifications, tests, dettes assumées) : `plan-mark3.md` actions 1 et 12.

## 5. Flux de démarrage

1. `docker-compose up -d` :
   - **`db`** démarre en premier ; l'image officielle `postgres:16` exécute
     automatiquement, **uniquement si le volume `pgdata` est vide** (premier
     démarrage), tout script trouvé directement dans
     `/docker-entrypoint-initdb.d/` — ici `01-init.sql` (= `sql/init.sql`),
     qui crée les 4 tables (`object`, `attribute`, `attribute_value`,
     `definition`), toutes vides. Le sous-dossier `./model` est aussi monté
     dans `/docker-entrypoint-initdb.d/model`, mais **cela n'a aucun effet
     automatique** : Postgres n'exécute que des scripts `.sql`/`.sql.gz`/`.sh`
     placés directement à la racine de ce dossier, pas des fichiers `.json`
     dans un sous-dossier — ce montage est inerte pour l'initialisation DB.
   - Un `healthcheck` (`pg_isready`) conditionne le démarrage de `backend`
     (`depends_on: db: condition: service_healthy`).
   - **`backend`** se construit depuis `backend/Dockerfile` (Python 3.12
     slim + `pip install -r requirements.txt`), monte `./backend` et
     `./model` en volumes, et lance `gunicorn --bind 0.0.0.0:8000 --reload
     app:app`. ⚠️ Dans l'état actuel du code, cet import échoue (voir §0) —
     le serveur ne démarre pas réellement.

     *(État réel actuel, hors scope de cet instantané figé — voir
     [07-roadmap.md](07-roadmap.md) §10.2/§10.3 : `backend/app.py` démarre
     normalement sous `gunicorn ... app:app` depuis `plan-mark1.md`, voir
     « Découpage en Blueprints » ci-dessous.)*
   - **`frontend`** se construit depuis `frontend/Dockerfile` (Node 20
     alpine + `npm install`), démarre après `backend` (ordre de démarrage
     seulement, pas de healthcheck), lance `npm run dev` (serveur Vite,
     port 3000), avec un volume anonyme sur `/app/node_modules` pour ne
     pas écraser les dépendances installées en conteneur par le montage
     du code source hôte.
2. À ce stade, la base est vide : aucune meta-classe/classe/objet n'existe.
   Les endpoints de lecture renverraient des listes vides.
3. Il faut **explicitement** déclencher le chargement des définitions :
   soit `curl -X POST http://localhost:8000/api/init`, soit le bouton
   « Charger depuis model/ » de la page Configuration (`apiInit()`). Ce
   n'est jamais fait automatiquement par docker-compose ou par le backend
   au démarrage.
4. Une fois les meta-classes chargées, les objets peuvent être créés via
   la page Navigation (ou directement en `POST /api/write/object`).
5. Le proxy Vite (`frontend/vite.config.ts`) redirige toute requête
   `/api/*` faite par le navigateur (sur le port 3000) vers
   `http://backend:8000` côté serveur de dev — le frontend n'appelle
   jamais directement le port 8000 depuis le navigateur.

Réinitialisation complète : `docker-compose down -v` (supprime aussi le
volume `pgdata`, donc force le script `sql/init.sql` à se rejouer au
prochain démarrage) puis `docker-compose up -d`.

## 6. Observabilité : Prometheus, Grafana, métriques d'activité des agents Claude

> Ajouté 2026-11-25, `plan-mark4.md` actions 1 et 1b. Extrait dans un
> fichier compose séparé par `plan-mark5.md` action 17 (2026-12-01).
> Consolidé dans `monitoring-stack/` par `plan-mark5.md` action 19
> (2026-12-03).

Services définis dans `monitoring-stack/docker-compose.yml`, répertoire
autonome séparé de `docker-compose.yml` (stack applicatif), sans lien
avec le fonctionnel CMDB de l'application (`backend`/`frontend`/`db`) —
de l'outillage pour l'équipe de développement elle-même. Les deux
fichiers partagent le même nom de projet Compose explicite (`name:
miami-vice`), ce qui fait que Docker Compose les attache au **même réseau
par défaut** - pas un réseau déclaré explicitement dans l'un des deux
fichiers, mais un partage réel, désormais structurellement nécessaire
depuis l'action 5 (ci-dessous, §6bis) pour que le backend résolve
`otel-collector:4317` par DNS. Ils se combinent dans une seule commande,
lancée depuis la racine du dépôt :

```bash
docker compose -f docker-compose.yml -f monitoring-stack/docker-compose.yml up -d
```

Les chemins de volumes dans `monitoring-stack/docker-compose.yml` sont
écrits **relatifs à la racine du dépôt** (`./monitoring-stack/...`), pas
au sous-dossier lui-même : Compose résout tous les chemins relatifs des
fichiers `-f` combinés par rapport au répertoire du premier `-f`
seulement (pas par fichier) - vérifié empiriquement (`docker compose
-f docker-compose.yml -f monitoring-stack/docker-compose.yml config`),
c'est cette racine-relativité qui rend la commande combinée fonctionnelle
nativement.

Pour démarrer le monitoring seul (sans le stack applicatif), le flag
`--project-directory .` est obligatoire pour forcer la même résolution
racine-relative :

```bash
docker compose -f monitoring-stack/docker-compose.yml --project-directory . up -d
```

Sans ce flag, les chemins se doublent (`monitoring-stack/monitoring-stack/
...`, vérifié empiriquement) et les montages sont cassés :

- **`prometheus`** (`:9090`) + **`node-exporter`** — préparés à l'origine
  comme brique de test réelle pour le type d'attribut `datasource`
  (`plan-mark3.md` action 9, `model/datasource.json`). `node-exporter`
  n'expose son port (`9100`) qu'à l'intérieur du réseau Docker du
  compose, pas sur l'hôte — accessible via Prometheus (`:9090`,
  interrogeable directement via son API, `/api/v1/query`). `prometheus`
  déclare désormais un `command:` explicite (`plan-mark5.md` action 7,
  2026-12-03) : reprend les 4 args par défaut de l'image
  `prom/prometheus:v2.55.1` (vérifiés via `docker inspect`, chemins
  `console_libraries`/`console_templates` sous `/usr/share/prometheus/`,
  pas `/etc/prometheus/`) + `--storage.tsdb.retention.time=30d` (défaut
  image 15 jours).
- **`claude-agent-exporter`** (pas de port exposé, interne uniquement) :
  petit script POSIX sh autonome (`monitoring-stack/claude-agent-exporter/
  exporter.sh`, aucun appel LLM), qui scrute toutes les 15s les horodatages
  des fichiers transcript des sous-agents Claude Code
  (`~/.claude/projects/*/subagents/*.jsonl`, monté en lecture seule) comme
  signal approximatif d'activité (« ce type d'agent a écrit dans son
  transcript il y a moins de 20s = actif »), et écrit une métrique
  Prometheus au format textfile (`claude_agent{agent="worker|testeur|
  pessimiste|candide|orchestrateur|testeur-global"} 0|1`). `node-exporter`
  expose ce fichier via son collecteur textfile
  (`--collector.textfile.directory`), sans modification de
  `monitoring-stack/prometheus/prometheus.yml` nécessaire
  (`node-exporter` déjà une cible de scrape existante).
- **`grafana`** (`:3002` côté hôte — `3000`/`3001` déjà pris par
  `frontend`/un autre processus de la machine ; accès anonyme en Viewer,
  cohérent avec Prometheus déjà sans authentification dans cette stack
  dev) : dashboard « Claude Agents Activity » provisionné automatiquement
  au démarrage (`monitoring-stack/grafana/provisioning/`,
  `monitoring-stack/grafana/dashboards/claude-agents.json`) — 2 panels
  **state-timeline** (rafraîchissement
  10s) : un sur les 15 dernières minutes (vue temporelle, montre les
  rafales d'activité même quand la valeur instantanée est retombée à 0 —
  limite constatée et documentée d'une simple jauge instantanée), un en
  état courant par type d'agent.

Limite assumée du signal (pas un vrai « appel LLM en cours », il n'existe
pas d'API externe pour ça) : une fenêtre de fraîcheur basée sur le mtime du
transcript, donc approximative mais suffisante pour un suivi visuel
d'activité de l'équipe d'agents sur ce projet.

> Ajouté 2026-12-01, `plan-mark5.md` action 18.

- **`otel-collector`** (image `otel/opentelemetry-collector-contrib`,
  port OTLP gRPC `4317` exposé côté hôte en loopback uniquement,
  `127.0.0.1:4317:4317` — seul le process `claude` local en a besoin) :
  reçoit les métriques OTLP
  natives émises par le process `claude` lui-même (CLI, tourne sur
  l'hôte, pas dans le réseau docker-compose - variables
  `CLAUDE_CODE_ENABLE_TELEMETRY=1`/`OTEL_*` à positionner côté opérateur,
  voir README.md, impossible à automatiser depuis le dépôt), et les
  réexpose au format Prometheus (exporter `prometheus`, port interne
  `8889`, scrapé par `prometheus` via un nouveau job
  `monitoring-stack/prometheus/prometheus.yml`, pas de port hôte
  nécessaire). Config du collector :
  `monitoring-stack/otel-collector-config.yml` (receiver `otlp`
  grpc → exporter `prometheus`), monté en volume lecture seule.
  **Complémentaire, pas un remplacement** de `claude-agent-exporter`
  ci-dessus : aucun attribut natif Claude Code ne distingue un sous-agent
  worker/testeur/pessimiste/candide/orchestrateur/testeur-global, et
  aucune métrique native n'indique une activité instantanée en temps réel
  - uniquement des métriques cumulées (sessions, tokens, coût, temps
  actif) après coup. Dashboard Grafana (`claude-agents-perso.json`) :
  4 nouveaux panels stat (`claude_code.session.count`,
  `claude_code.token.usage`, `claude_code.cost.usage`,
  `claude_code.active_time.total`), à côté du panel d'activité par
  sous-agent existant, pas fusionnés (signaux de nature différente).
  **Point non documenté officiellement par Anthropic, à observer
  empiriquement** : comportement de ces métriques pour des sous-agents
  lancés en arrière-plan (héritage ou non des variables d'environnement
  du process parent) ; **noms d'attributs/labels Prometheus exacts des
  métriques exportées également non vérifiés empiriquement** (exprs des
  panels construits par convention OTel→Prometheus usuelle, ex.
  `claude_code_session_count_total`, à ajuster si l'exposition réelle
  diffère une fois le collector en place et des métriques réellement
  reçues).

## 6bis. Observabilité applicative : logs (Loki) et tracing (Tempo)

> Ajouté 2026-12-03, `plan-mark5.md` action 5 (démarche interactive conclue
> le même jour). **Distinct** de la section 6 ci-dessus : celle-ci couvre
> l'activité des **agents Claude** (sessions, tokens, coût) ; celle-ci
> couvre l'observabilité de **l'application miami-vice elle-même**
> (backend Flask + frontend React) - logs structurés centralisés et
> tracing distribué bout-en-bout, du clic frontend jusqu'à la requête SQL
> backend. Aucune métrique applicative Prometheus n'a été ajoutée par
> cette action (hors scope explicite à l'époque - pas de compteur de
> requêtes, pas de latence custom) ; une première métrique gauge
> applicative (comptage d'objets CMDB) est ajoutée par `plan-mark5.md`
> action 7, voir §6ter ci-dessous.

Deux nouveaux services dans `monitoring-stack/docker-compose.yml` (même
fichier, même nom de projet Compose `name: miami-vice` que les services de
la section 6 - voir cette section pour la commande combinée avec le
`docker-compose.yml` racine), aucun port hôte exposé (ni l'un ni l'autre
n'ont besoin d'être interrogés depuis l'hôte - Grafana, dans le réseau
docker, suffit) :

- **`loki`** (`grafana/loki:2.9.9`) : agrégation de logs, stockage
  filesystem (`monitoring-stack/loki/loki-config.yml`, mode single-binary,
  index `boltdb-shipper`). Rétention **7 jours** (`compactor.
  retention_enabled: true` + `limits_config.retention_period: 168h`).
- **`tempo`** (`grafana/tempo:2.6.1`) : tracing distribué, stockage local
  filesystem (`monitoring-stack/tempo/tempo-config.yml`, receiver OTLP
  gRPC propre à Tempo sur son port `4317` interne - distinct de celui de
  l'otel-collector, conteneurs différents, pas de conflit). Rétention
  **7 jours** (`compactor.compaction.block_retention: 168h`).
- `grafana` déclare désormais `depends_on: prometheus, loki, tempo` (deux
  nouvelles datasources provisionnées, `monitoring-stack/grafana/
  provisioning/datasources/loki.yml` et `.../tempo.yml`, même pattern que
  `prometheus.yml` - uid, `access: proxy`, URL interne au réseau docker,
  pas de `isDefault`). Corrélation Grafana logs/traces câblée explicitement
  (pattern LGTM standard, pas automatique par défaut) : `loki.yml` déclare
  un `derivedFields` qui extrait le `trace_id` de chaque ligne de log
  (regex `"traceid":"(\w+)"`, format JSON réellement émis par l'exporter
  `loki` de l'otel-collector - vérifié empiriquement) et pointe vers la
  datasource Tempo (par `uid`) ; `tempo.yml` déclare symétriquement
  `tracesToLogsV2` (`datasourceUid: loki`, requête `{exporter="OTLP"} |=
  "<traceId>"` - `exporter="OTLP"` est le label Loki constant posé par
  l'otel-collector sur tous les logs qu'il exporte, backend et frontend
  confondus).

**Collector OTel réutilisé, pas de nouveau composant d'ingestion** :
l'`otel-collector` de la section 6 (`monitoring-stack/otel-collector-
config.yml`, image `otel/opentelemetry-collector-contrib:0.113.0`, déjà
`contrib` - aucun changement d'image) gagne deux pipelines, en plus du
pipeline `metrics` existant (inchangé) :
- `traces` : receiver `otlp` (déjà présent, grpc `4317`, réutilisé) ->
  exporter `otlp/tempo` (endpoint `tempo:4317`, `tls.insecure: true` -
  réseau interne docker, pas de TLS configuré côté Tempo).
- `logs` : receiver `otlp` (même receiver) -> exporter `loki` (endpoint
  `http://loki:3100/loki/api/v1/push`, natif de la variante `contrib`).

Un seul point d'entrée gRPC pour les 3 signaux (métriques du process
`claude` local, traces et logs applicatifs) - corrélation automatique
logs/traces via le contexte OTel partagé (trace_id), pas de Promtail
ajouté (choix tranché en démarche interactive : scraping stdout docker
aveugle aux traces, corrélation manuelle requise, rejeté).

**Frontend -> collector : proxy backend obligatoire** (raison : cohérent
avec la convention déjà établie - §5 ci-dessus, le proxy Vite - que le
frontend ne parle jamais directement à un composant d'infra, uniquement au
backend Flask). Le receiver `otlp` du collector reste **gRPC-only** (pas de
receiver `otlphttp` exposé au navigateur). Nouveau Blueprint
`backend/routes/routes_telemetry.py` (`telemetry_bp`), deux routes :
- `POST /api/telemetry/v1/traces`
- `POST /api/telemetry/v1/logs`

Chacune reçoit le corps protobuf OTLP brut émis par le SDK web
(`Content-Type: application/x-protobuf`), le parse avec les messages
protobuf fournis par `opentelemetry-proto` (dépendance transitive de
`opentelemetry-exporter-otlp-proto-grpc`, `ExportTraceServiceRequest`/
`ExportLogsServiceRequest`), et le réexporte via un canal gRPC unique,
réutilisé entre requêtes (`grpc.insecure_channel`), vers
`otel-collector:4317` (`TraceServiceStub`/`LogsServiceStub`) - la réponse
protobuf du collector est renvoyée telle quelle au frontend. Un otel-
collector injoignable ou en erreur gRPC donne un `502` (pas de blocage
indéfini - timeout de 10s sur l'appel gRPC). Ces deux routes sont la
**seule exemption** du modèle liste noire de `require_auth`
(`backend/auth/auth.py`, `_EXEMPT_PREFIX = "/api/telemetry/v1/"` -
`plan-mark8.md` action 1, remplace l'ancien modèle liste blanche où elles
étaient simplement absentes de `_PROTECTED_PREFIXES`/
`_PROTECTED_EXACT_PATHS`) : la télémétrie doit fonctionner même pour un
visiteur anonyme non authentifié, notamment depuis l'écran de connexion
lui-même (§6.x de [05-frontend.md](05-frontend.md)), avant toute
authentification - toutes les autres routes `/api/*` exigent désormais un
Bearer token valide, y compris `/api/read/*`.

**Instrumentation bout-en-bout** (clic frontend -> requête SQL backend) :
- **Backend** : `backend/telemetry.py` (`init_telemetry(app)`, appelé
  depuis `app.py` juste après la création de `app`) -
  `opentelemetry-instrumentation-flask` instrumente l'application Flask
  elle-même ; export OTLP gRPC vers `otel-collector:4317` (**jamais**
  directement vers Tempo - c'est le collector qui réexporte via son
  pipeline `traces`). Resource `service.name=miami-vice-backend`.
  **Appels sortants** (plan-mark6.md action 6) : `RequestsInstrumentor().
  instrument()` (package `opentelemetry-instrumentation-requests`)
  instrumente la librairie `requests` globalement et pour tout le process
  (pas seulement un module donné), sous la même garde idempotente
  `_initialized` - tout appel `requests.get(...)`/`requests.post(...)` émis
  depuis n'importe quel module du backend apparaît comme span enfant de la
  span Flask entrante si cet appel a lieu pendant le traitement d'une
  requête HTTP, complétant la chaîne frontend → backend → datasource dans
  une seule trace. Couvre notamment les appels de
  `backend/routes/routes_overview.py` vers Prometheus/Loki/Tempo et ceux de
  `backend/auth/keycloak_admin.py` vers l'API admin Keycloak.
- **Frontend** : `frontend/src/telemetry.ts`, importé en tout premier dans
  `frontend/src/main.tsx` (avant le rendu de `App`) - OpenTelemetry JS web
  SDK (`@opentelemetry/sdk-trace-web` + `instrumentation-fetch` +
  `context-zone` pour la propagation de contexte async, `@opentelemetry/
  sdk-logs` pour les logs). `FetchInstrumentation` patche `window.fetch`
  globalement et propage automatiquement l'en-tête `traceparent` sur les
  requêtes same-origin : `frontend/src/api.ts` (déjà en `fetch` natif sur
  des URLs relatives `/api/...`) n'a **pas été modifié** - aucune
  propagation manuelle à construire. `ignoreUrls` exclut `/api/telemetry/`
  de l'instrumentation fetch (évite que les exporters OTLP ne s'auto-
  tracent). Export des spans vers `/api/telemetry/v1/traces`, des logs vers
  `/api/telemetry/v1/logs` (**jamais** vers le collector directement).
  Resource `service.name=miami-vice-frontend` + `service.instance.id`
  (plan-mark6.md action 6) : UUID généré en mémoire via
  `crypto.randomUUID()` au chargement du module `telemetry.ts` - **pas**
  persisté en `localStorage`/`sessionStorage`, nouvelle identité à chaque
  rechargement de page, permet de distinguer les traces/logs d'un client
  web précis dans Tempo/Grafana sans changer `service.name`. Capture
  minimale des logs applicatifs (pas d'auto-instrumentation générique
  possible côté navigateur, contrairement aux traces) : `window.onerror`/
  `unhandledrejection` émis comme logs `ERROR` via `@opentelemetry/
  api-logs`.
- **Échantillonnage 100%** des deux côtés (`AlwaysOnSampler`/
  `ALWAYS_ON`, comportement par défaut documenté explicitement en
  commentaire plutôt que de compter sur un défaut implicite) - tranché en
  démarche interactive du 2026-12-03, assumé pour un usage dev/démo, pas
  un oubli de configuration de sampling ratio.

**Versions pinnées** (ni core ni contrib OTel JS n'étaient alignés au
moment de l'implémentation - core stable encore en 2.x pour le tracing,
déjà en 3.x pour `sdk-logs`/`resources`/`context-zone`, contrib encore en
0.223.x avant le saut à 0.300.x aligné sur le 3.x - vérifié empiriquement
via `npm view`/installation réelle) : `@opentelemetry/api@1.9.0`,
`sdk-trace-web@2.12.1`, `sdk-trace-base@2.12.1`, `resources@2.12.1`,
`context-zone@2.12.1` (tous `<1.10.0` de l'API), `sdk-logs@0.223.2`,
`exporter-trace-otlp-proto@0.223.2`, `exporter-logs-otlp-proto@0.223.2`,
`instrumentation@0.223.2`, `instrumentation-fetch@0.223.2`,
`api-logs@0.223.2` - dernier jeu de versions mutuellement compatible avant
la bascule générale vers `api@1.10.x`/`3.x`, validé par une installation
`npm install` réelle sans conflit de peerDependencies.

**Limitations assumées (contexte dev/démo)** :
- Les routes `/api/telemetry/*` sont ouvertes sans authentification (voir
  ci-dessus) et font un appel gRPC bloquant (jusqu'à 10s) dans le thread de
  la requête Flask, alors que `backend/Dockerfile` lance gunicorn sans
  `--workers` (un seul worker synchrone) : un visiteur anonyme peut donc,
  en les appelant en boucle, saturer cet unique worker et rendre toute
  l'API indisponible si l'otel-collector est lent ou injoignable - voir le
  commentaire en tête de `backend/routes/routes_telemetry.py`
  (`_GRPC_TIMEOUT_SECONDS`). Pas de rate-limiting ni de multi-worker ajouté
  (hors scope) ; jamais à exposer tel quel sans authentification et/ou
  rate-limiting en dehors de ce contexte dev/démo.
- Si le backend tourne sans `monitoring-stack/docker-compose.yml` démarré
  (otel-collector injoignable), le `BatchSpanProcessor`/équivalent logs
  retente en tâche de fond et produit en boucle, sur stdout, des erreurs du
  type `Transient error StatusCode.UNAVAILABLE ... DNS server returned
  general failure` pour `otel-collector:4317` - bruit attendu, comportement
  async normal (ne bloque aucune requête applicative), vérifié
  empiriquement.

**Fichiers** : `monitoring-stack/docker-compose.yml` (services `loki`/
`tempo`), `monitoring-stack/loki/loki-config.yml`,
`monitoring-stack/tempo/tempo-config.yml`,
`monitoring-stack/otel-collector-config.yml` (pipelines `traces`/`logs`),
`monitoring-stack/grafana/provisioning/datasources/loki.yml` + `tempo.yml`,
`backend/telemetry.py`, `backend/routes/routes_telemetry.py`,
`backend/requirements.txt`, `frontend/src/telemetry.ts`,
`frontend/src/main.tsx`, `frontend/package.json`,
`backend/tests/test_telemetry_action_5.py`.

## 6ter. Page « Overview » et métriques applicatives (proxy Prometheus/Loki/Tempo)

> Ajouté 2026-12-03, `plan-mark5.md` action 7 (démarche interactive conclue
> le même jour). Nouvelle page Navbar **« Overview »** (`frontend/src/
> pages/OverviewPage.tsx`), ouverte à tous (pas de gating RBAC au niveau de
> la page elle-même, même traitement que Dashboard/Diagramme/Recherche) —
> remplace le placeholder onglet « Monitoring » de `ConfigurationPage.tsx`
> (§6.13, action 6 : **retiré** par cette action, `tabs` repasse à 4
> entrées Général/Modèle/Rôle/Token/Ingestion). Type `Page` élargi à
> `'overview'` (`App.tsx`), 7e bouton Navbar à l'époque (libellé
> **« Overview »**, non francisé ; **6e** depuis le retrait de la page
> Affichage par `plan-mark6.md` action 8). `components/Sidebar.tsx` n'est
> jamais monté pour cette page (même traitement que Dashboard/Recherche,
> page de lecture seule sans notion de meta_class/class/layers
> sélectionnée). Correction post-arbitrage : `OverviewPage` reçoit
> désormais `authInfo` en prop depuis `App.tsx` (même circuit que
> `ConfigurationPage`) — la sous-section « Tendance historique » du
> sous-onglet Stats objets est gatée sur `authInfo.isGlobalAdmin` (voir
> plus bas), seul gating RBAC de cette page.

**3 sous-onglets** (composant générique `Tabs.tsx`, §6.13) :
- **Santé** : vue rapide, pas de drill-down — état up/down des services
  (`GET /api/overview/services`), taux d'erreur récent/latence globale/
  volume de logs d'erreur (`GET /api/overview/health`, fenêtre fixe
  15 min).
- **Debug** : exploration avec drill-down — recherche LogQL libre contre
  Loki (`GET /api/overview/logs`), liste de traces récentes TraceQL avec
  clic -> détail des spans (`GET /api/overview/traces` +
  `GET /api/overview/traces/<trace_id>`), latence par endpoint
  (`GET /api/overview/latency`, bar chart ECharts avg/p95).
- **Stats objets** : comptages instantanés par meta-classe/layer/domaine
  (réutilise `apiCountObjects()`/`apiReadClasses()` déjà existants, même
  logique d'agrégation que `Sidebar.tsx` pour meta_class/layer, union des
  `domain` d'attributs pour domain — **aucun nouvel appel backend** pour
  cette partie, visible à tous) + tendance historique (nouveau, range
  query Prometheus sur le gauge `miami_vice_object_count`, line chart
  ECharts, `GET /api/overview/object_counts/trend`) — **réservée
  global-admin strict** (correction post-arbitrage) : section masquée
  (message « Réservé aux administrateurs globaux ») et aucun appel réseau
  déclenché si `authInfo.isGlobalAdmin` est faux, cf. détail RBAC
  ci-dessous. **Filtrable par tenant de travail** depuis
  `plan-mark10.md` action 1 (2026-12-07, revient sur le choix
  volontairement cross-tenant d'origine ci-dessus, à la demande explicite
  de l'utilisateur, informé avant de trancher — voir §4.18 de
  [04-api-backend.md](04-api-backend.md)) : « Tous » (défaut) agrège
  toujours tous les tenants (comportement d'origine inchangé), un tenant
  de travail précis filtre la série sur ce seul tenant.

**Backend proxy, nouveau Blueprint `backend/routes/routes_overview.py`**
(`overview_bp`, importé/enregistré dans `app.py` même bloc que les autres
Blueprints) : le frontend ne parle jamais directement à Prometheus/Loki/
Tempo (même convention que `routes_telemetry.py`, §6bis). **Révisé
2026-12-04, `plan-mark6.md` action 5 (§6quinquies)** : toute requête
PromQL/LogQL/TraceQL paramétrée passe désormais par le gateway interne
`requester` (`_requester_query()`, `REQUESTER_URL`) plutôt que d'appeler
Prometheus/Loki/Tempo en direct — seuls les pings de vivacité bruts
(`/-/healthy`, `/ready`, ci-dessous) restent des appels directs, toujours
via `PROMETHEUS_URL`/`LOKI_URL`/`TEMPO_URL` lues via `os.environ.get(...)`
dans le corps de chaque fonction qui en a besoin (jamais de constante de
module), défauts `http://prometheus:9090` / `http://loki:3100` /
`http://tempo:3200` (port HTTP Tempo = `server.http_listen_port` de
`monitoring-stack/tempo/tempo-config.yml`). Toutes les routes de ce
blueprint exigent un Bearer token valide (`401` sans token, `require_auth`,
`backend/auth/auth.py`) comme toute route `/api/*` depuis `plan-mark8.md`
action 1 — exception `GET /api/overview/object_counts/trend` (correction
post-arbitrage) : en plus de ce `401` commun, check explicite
`ctx.is_global_admin` dans le handler (`403` sinon, même pattern que
`GET /api/config/known_tenants`/`permission_rules`) — cette route réexpose
en JSON un agrégat GLOBAL tous tenants confondus des volumes d'objets,
contrairement aux autres routes de ce blueprint (observabilité d'infra
pure, sans restriction de rôle particulière au-delà du `401` commun).

Choix de requêtes documentés en commentaire dans `routes_overview.py` :
- Services up/down : PromQL instantané `up{job="node-exporter"}`/
  `up{job="otel-collector"}` (jobs déjà scrapés, `monitoring-stack/
  prometheus/prometheus.yml`) + check HTTP direct `/-/healthy`
  (Prometheus lui-même) / `/ready` (Loki, Tempo — pas de métrique `up`
  applicative pour ces deux, convention standard des composants Grafana).
- Taux d'erreur + latence globale (Santé) : pas de métrique Prometheus de
  latence déjà exposée (aucun spanmetrics connector configuré côté
  otel-collector) — dérivés de traces Tempo récentes (TraceQL,
  `{resource.service.name=~"miami-vice-.*"}` vs `&& status=error`,
  comptage/`durationMs` moyen PAR TRACE, approximation assumée pour une
  vue rapide).
- Logs d'erreur récents (Santé) : LogQL `count_over_time({exporter=
  "OTLP"} |~ \`(?i)error\` [15m])` — pas de label `severity`/
  `service_name` exploitable côté Loki (l'exporter `loki` de
  l'otel-collector ne pose que le label `exporter="OTLP"` par défaut,
  confirmé empiriquement §6bis), filtre texte sur le corps du log.
- Logs (Debug) : LogQL libre, proxy direct de `query_range`, défaut
  `{exporter="OTLP"}`.
- Traces (Debug) : TraceQL, proxy de `GET /api/search` Tempo (filtre
  optionnel `service`, sinon `{resource.service.name=~"miami-vice-.*"}`) ;
  drill-down `GET /api/traces/<id>` (JSON), aplati en liste de spans
  côté backend.
- Latence par endpoint (Debug) : même raison que ci-dessus (pas de
  spanmetrics), agrégation count/avg/max/p95 calculée côté backend à
  partir de `durationMs` (traces racine Tempo) groupées par
  `rootTraceName`.
- Tendance historique (Stats objets) : PromQL range query sur
  `miami_vice_object_count{dimension="<meta_class|layer|domain>", tenant=
  "<...>"}`, une série par valeur du label `key`. Depuis `plan-mark10.md`
  action 1 (2026-12-07) : si un tenant de travail précis est demandé et
  validé (`?tenant=<nom>`, §4.18 de [04-api-backend.md](04-api-backend.md)),
  la requête devient `miami_vice_object_count{dimension="...",
  tenant="<nom>"}` (filtrée, sans agrégation) ; sinon (« Tous », défaut)
  sélection DIRECTE du label dédié `_all_`,
  `miami_vice_object_count{dimension="...", tenant="_all_"}` — **correctif
  post-revue** (même date) : un `sum by (dimension, key)` sur les labels
  par-tenant (ventilation décrite ci-dessous) a d'abord été utilisé pour
  cet agrégat « Tous », mais ces labels se chevauchent VOLONTAIREMENT (un
  objet à plusieurs tenants porte chacun de ses labels) — les sommer
  double-comptait un objet multi-tenant. Le label `_all_` est calculé à
  part (voir ci-dessous), sans ce chevauchement.

**Nouvelle métrique OTel, gauge `miami_vice_object_count`** (labels
`dimension` ∈ `meta_class|layer|domain`, `key` = valeur, **`tenant`**
ajouté par `plan-mark10.md` action 1 — nom du tenant, la valeur dédiée
`_global_` pour un objet non-tenanté, ou la valeur dédiée `_all_` ajoutée
par le correctif post-revue ci-dessus pour l'agrégat UNION « Tous » sans
double comptage — jamais une chaîne vide ambiguë) :
`backend/telemetry.py` configure désormais, en plus du tracing (§6bis), un
`MeterProvider` + `PeriodicExportingMetricReader` + `OTLPMetricExporter`
vers le même `OTEL_COLLECTOR_ENDPOINT` (pipeline `metrics` déjà en place,
§6 — aucune modification de `monitoring-stack/otel-collector-config.yml`
nécessaire). `ObservableGauge` (callback relisant un dict in-memory,
`set_object_counts()`) plutôt qu'un gauge synchrone — découple le
cadencement d'export OTel (indépendant, ~60s) du cadencement de calcul.

**Nouveau job planifié `backend/scheduler.py`** (APScheduler,
`BackgroundScheduler`, 1re dépendance de ce type dans le projet,
`apscheduler` ajouté à `backend/requirements.txt`) : toutes les heures
(`IntervalTrigger(hours=1)`, premier calcul déclenché immédiatement au
démarrage, pas de backfill historique), recalcule les comptages d'objets
par meta-classe/layer/domaine (même requête SQL de base que
`count_objects()`, `routes_read.py` §4, étendue au layer/domaine via le
schéma JSON de `definition`, et désormais **ventilée par tenant**
— `GROUP BY meta_class, class, tenants` plutôt que `meta_class, class` —
suite à `plan-mark10.md` action 1, qui **revient** sur le choix
volontairement cross-tenant d'origine ci-dessous, à la demande explicite
de l'utilisateur, informé avant de trancher). Un objet tagué pour
plusieurs tenants compte sous **chacun** d'eux (overlap, même sémantique
que `_tenant_read_filter`/`count_objects()` : visible depuis n'importe
lequel de ses tenants, donc compté sous chacun) ; un objet non-tenanté
compte sous `_global_`. **Correctif post-revue (même date)** : en plus de
cette ventilation par-tenant (volontairement en chevauchement), chaque
(dimension, key) est **aussi** comptabilisé sous le label dédié `_all_`,
une seule fois par objet quel que soit son nombre de tenants — chaque
ligne SQL (`GROUP BY meta_class, class, tenants`, déjà une partition exacte
des objets par leur valeur de `tenants`) contribue une seule fois à
`_all_`. C'est ce label que consomme désormais la branche « Tous » de
`GET /api/overview/object_counts/trend` (ci-dessus), à la place d'un
`sum by` qui sommait à tort les labels par-tenant en chevauchement.
Cardinalité bornée par (nombre de tenants connus + 2) × dimension × clé
(+1 `_global_`, +1 `_all_`) — acceptable à l'échelle de ce projet, même
arbitrage que d'autres plafonds similaires déjà assumés ailleurs (ex.
`MAX_RELATED_PER_DIRECTION`, `routes_read.py`). La métrique Prometheus
elle-même reste **sans filtrage RBAC à l'export** (volontaire, inchangé :
métrique Prometheus d'observabilité globale pour l'exploitant de la stack,
Prometheus/Grafana n'ayant pas de RBAC dans cette stack dev — ce n'est pas,
en soi, une absence de fuite, même ventilée par tenant). C'est précisément
pour ça que l'endpoint applicatif qui la réexpose
(`GET /api/overview/object_counts/trend`) est réservé global-admin strict
(correction post-arbitrage, voir ci-dessus) — sans ce gating, cet agrégat
(même ventilé par tenant) fuiterait vers un utilisateur applicatif
non-admin via ce proxy.
`_compute_object_counts()` pousse le résultat vers
`telemetry.set_object_counts()`. Initialisé depuis `app.py`
(`init_scheduler()`, même emplacement et même garde idempotente
`_initialized` que `init_telemetry(app)` juste au-dessus) : gunicorn
tourne avec 1 seul worker par défaut (`backend/Dockerfile`, pas de flag
`--workers`, re-confirmé) donc pas de double déclenchement concurrent côté
process ; `_initialized` reste une défense en profondeur à coût nul contre
un double appel de `init_scheduler()` quel qu'en soit le déclencheur exact
(pas une garantie liée à un mécanisme précis de `--reload` gunicorn, qui
tue et respawn le worker process plutôt que de réimporter ce module dans
le même process).

**Rétention Prometheus : 30 jours** — voir §6 ci-dessus
(`--storage.tsdb.retention.time=30d`, défaut image 15 jours), nécessaire
puisque la tendance historique de Stats objets dépend du stockage
Prometheus lui-même (pas de table de snapshot applicative dédiée).

**Fichiers** : `backend/routes/routes_overview.py` (nouveau),
`backend/telemetry.py` (metrics OTel), `backend/scheduler.py` (nouveau),
`backend/requirements.txt` (`apscheduler`), `backend/app.py`
(import/registration + `init_scheduler()`),
`monitoring-stack/docker-compose.yml` (`command:` du service
`prometheus`), `frontend/src/pages/OverviewPage.tsx` (nouveau),
`frontend/src/components/Navbar.tsx`, `frontend/src/App.tsx`,
`frontend/src/components/Sidebar.tsx` (type `page` élargi),
`frontend/src/pages/ConfigurationPage.tsx` (retrait onglet Monitoring),
`frontend/src/api.ts`/`frontend/src/types.ts` (fonctions/types
`apiOverview*`/`Overview*`).

## 6quater. Dashboard Grafana « Overview » (équivalent infra de la page Overview)

> Ajouté 2026-12-03, `plan-mark6.md` action 1. Reprend, côté Grafana, les
> mêmes données que les 3 sous-onglets de la page Overview (§6ter
> ci-dessus) — pour un opérateur qui consulte Grafana pour l'infra
> générale (déjà le réflexe existant pour le dashboard agents Claude, §6)
> sans avoir à ouvrir l'app elle-même.

**Un seul dashboard** (`monitoring-stack/grafana/dashboards/overview.json`,
uid `mv-overview-01`), pas 3 fichiers séparés par sous-onglet : choix
tranché par cohérence avec le fichier unique déjà en place
(`claude-agents-perso.json`) et parce que les 3 rows pliables natives
Grafana (type `row`, un par sous-onglet Santé/Debug/Stats objets)
suffisent à naviguer sans la complexité de 3 provisionnements distincts.
Provisionné automatiquement par le provider générique déjà en place
(`monitoring-stack/grafana/provisioning/dashboards/dashboards.yml`, scanne
tout `dashboards/`) — **aucun ajustement de provisioning nécessaire**, le
volume `./monitoring-stack/grafana/dashboards:/var/lib/grafana/dashboards:ro`
(`monitoring-stack/docker-compose.yml`) couvre déjà tout nouveau fichier
déposé dans ce dossier.

**Row Santé** :
- Panel stat « État des services » : PromQL `up{job=~"node-exporter|
  otel-collector"}` — **limité à ces 2 jobs volontairement** (limitation
  documentée dans la `description` du panel) : Prometheus/Loki/Tempo n'ont
  pas de métrique `up{}` les concernant (pas scrapés eux-mêmes par
  Prometheus, `monitoring-stack/prometheus/prometheus.yml`) — le backend
  (`routes_overview.py::overview_services`) les vérifie par HTTP direct
  (`/-/healthy`, `/ready`), ce qu'un panel Grafana ne peut pas répliquer
  nativement sans `blackbox-exporter` (absent de cette stack). Pas de
  faux-simulacre tenté.
- 2 panels natifs Tempo (type `traces`, TraceQL `{resource.service.name=~
  "miami-vice-.*"}` vs `&& status=error`, fenêtre fixe 15 min via la
  propriété panel-level `timeFrom: "15m"` — indépendante du sélecteur de
  plage du dashboard, cf. `_HEALTH_WINDOW_MINUTES`) côte à côte :
  « Traces totales » / « Traces en erreur » — comparaison visuelle des 2
  panels = approximation du taux d'erreur. Pas de panel timeseries/stat
  Prometheus natif possible ici : aucun spanmetrics/`metrics_generator`
  activé côté Tempo (`monitoring-stack/tempo/tempo-config.yml`), donc pas
  de requête TraceQL « metrics » (`rate()`/`count_over_time()`)
  disponible — même compromis que le backend (comptage par trace, fenêtre
  fixe, pas un calcul de SLO précis). **Vérifié empiriquement**
  (2026-12-04) : ces panels (`queryType: "traceql"` + `tableType:
  "traces"`) ne passent pas par `/api/ds/query` côté backend Go (qui
  rejette ce `queryType` avec `unsupported query type`), mais par un
  appel resource émis côté frontend du plugin Tempo
  (`datasource.ts::handleTraceQlQuery` → `_request('/api/search', ...)`
  via le datasource proxy) — reproduit avec succès par
  `GET /api/datasources/proxy/uid/tempo/api/search?q=<traceql>&start=
  <epoch>&end=<epoch>&limit=500` (HTTP 200, `traces[]` exploitable avec
  `traceID`/`rootServiceName`/`rootTraceName`/`durationMs`). Schéma JSON
  confirmé correct pour Grafana 11.3.1, aucune correction de `type`/
  `queryType`/`tableType` nécessaire — seul le `timeFrom` fixe manquait
  (ajouté).
- Panel stat « Logs d'erreur récents » : LogQL `count_over_time({exporter=
  "OTLP"} |~ "(?i)error" [15m])`, même requête que
  `routes_overview.py::overview_health`.
- Panel stat « Latence globale moyenne (ms) » : même requête/datasource
  que « Traces totales » (même fenêtre fixe 15 min, `timeFrom: "15m"`),
  réduite via 2 transformations Grafana : `filterFieldsByName` (ne garde
  que le champ `traceDuration`, alimenté par `durationMs` de chaque trace
  — cf. `tempo/resultTransformer.ts::createTableFrameFromTraceQlQuery`)
  puis `reduce` (calc `mean`) pour une valeur unique. Équivalent Grafana
  de `avg_latency_ms` (`routes_overview.py::overview_health`). Vérifié
  empiriquement (2026-12-04) que le champ `traceDuration` est bien présent
  et numérique dans les réponses `/api/search` réelles — principe reduce
  confirmé viable. LIMITATION : les transformations Grafana s'appliquent
  côté frontend (`PanelQueryRunner`), non vérifiables par simple requête
  API comme les 2 panels voisins (seulement par inspection du code source
  du plugin et du champ réellement renvoyé). AUTRE LIMITATION (2 analyses
  indépendantes du code source du plugin Tempo, `resultTransformer.ts`
  ligne ~641) : pour une trace sans `durationMs` (trace sous-milliseconde,
  absente de la réponse Tempo — observé empiriquement 1 trace sur 49 dans
  le trafic réel de cette stack), le plugin pousse la string littérale
  `'<1ms'` dans `traceDuration` au lieu d'un nombre ; le `reduce mean` de
  ce panel ignore silencieusement ces entrées non numériques, alors que le
  backend (`routes_overview.py::overview_health`, ligne ~168) s'en
  protège explicitement (`if "durationMs" in t`) — la moyenne affichée
  côté Grafana peut donc légèrement diverger de `avg_latency_ms` si de
  telles traces apparaissent dans la fenêtre. Écart jugé marginal, non
  corrigé, seulement documenté.

**Row Debug** : panel `logs` natif (datasource Loki, requête
`{exporter="OTLP"}`) + panel `traces` natif (datasource Tempo, TraceQL
`{resource.service.name=~"miami-vice-.*"}`) — plage temporelle pilotée par
le sélecteur de dashboard (pas de fenêtre fixe, contrairement à Santé).
Latence par endpoint (`GET /api/overview/latency`, agrégation côté
backend) **non reproduite** côté Grafana — nécessiterait un calcul
d'agrégation par `rootTraceName` qu'aucun panel natif Tempo/Prometheus ne
fait nativement sans spanmetrics ; hors scope de cette action (pas listée
dans les 3 sous-onglets au sens strict du plan, limitation acceptée).

**Row Stats objets** : 3 panels `bargauge` (comptage courant, un par
dimension `meta_class`/`layer`/`domain`) + 3 panels `timeseries`
(tendance, requête de plage pilotée par le sélecteur de dashboard —
équivalent Grafana de `GET /api/overview/object_counts/trend`). Mêmes
labels exacts que la métrique déjà émise par `backend/telemetry.py`/
`backend/scheduler.py` (§6ter) — aucune nouvelle métrique créée. **Requête
filtrée sur `miami_vice_object_count{dimension="<dimension>", tenant=
"_all_"}`** (`plan-mark10.md` action 1, 2026-12-07 — avant cette action,
simple `miami_vice_object_count{dimension="<dimension>"}`, légende
`{{key}}`) : le gauge portant désormais aussi un label `tenant`, ce
dashboard (qui n'a pas de notion de tenant de travail, contrairement à la
page Overview de l'app) reproduit l'équivalent de l'option « Tous » via le
label dédié `_all_` (agrégat UNION, un objet multi-tenant compté une seule
fois). **Correctif post-revue (même date)** : un premier essai avait utilisé
`sum by (dimension, key) (miami_vice_object_count{dimension="<dimension>"})`
pour cet agrégat « Tous », mais sommait à tort les labels par-tenant
(volontairement en chevauchement pour un objet multi-tenant) — double
comptage corrigé en pointant directement sur `_all_`, même correctif que
celui appliqué à `GET /api/overview/object_counts/trend` côté backend.

**Fichiers** : `monitoring-stack/grafana/dashboards/overview.json`
(nouveau). Aucun changement sur `monitoring-stack/grafana/provisioning/
dashboards/dashboards.yml` ni sur `monitoring-stack/docker-compose.yml`
(volume déjà en place, vérifié).

## 6quinquies. Gateway `requester` : centralisation des requêtes datasources

> Ajouté 2026-12-04, `plan-mark6.md` action 5, conçu via
> [GitHub Spec Kit](https://github.com/github/spec-kit) en pilote
> (`specs/001-datasource-requester/` — spec.md/plan.md/research.md/
> data-model.md/contracts/quickstart.md/tasks.md, voir `.specify/memory/
> constitution.md` pour les principes de gouvernance posés à cette
> occasion). Démarche interactive du 2026-12-03/04 : périmètre générique
> (pas limité à Prometheus/Loki/Tempo), buffering = cache TTL + lissage de
> charge, protocole HTTP interne, accès purement interne.

**Problème résolu** : avant cette action, `routes_overview.py` (§6ter)
interrogeait directement Prometheus/Loki/Tempo à chaque requête frontend
ET à chaque tick du job APScheduler horaire (`backend/scheduler.py`) —
aucune réutilisation de requêtes identiques proches dans le temps
(plusieurs utilisateurs ouvrant Overview simultanément démultipliaient les
appels), aucun lissage si plusieurs sources de requêtes se chevauchaient.

**Nouveau service `requester/`** (Flask, gunicorn worker unique — même
convention que `backend/Dockerfile`, condition nécessaire : le cache et le
plafond de concurrence sont en mémoire process, plusieurs workers
fragmenteraient les deux) :
- `POST /query` (corps `{"datasource": "...", "params": {...}}`, réponse
  `{"cached": bool, "result": ...}`) — seul endpoint fonctionnel. `GET
  /health` pour le healthcheck Compose.
- **Cache** (`requester/cache.py`) : TTL configurable
  (`REQUESTER_CACHE_TTL_SECONDS`, défaut 45s, lu une seule fois au
  démarrage du process — pas par appel, à la différence des URLs de
  datasource), clé = `(datasource, tuple(sorted(params.items())))`. Une
  entrée en erreur n'est jamais mise en cache (la prochaine requête
  retente un appel réel).
- **Lissage de charge** (`requester/concurrency.py`) : un
  `threading.Semaphore` par datasource, capacité configurable
  (`REQUESTER_CONCURRENCY_<NOM>`, défaut 4, lue au démarrage — un
  sémaphore ne peut pas changer de capacité sans être recréé, exception
  documentée au Principe III de `.specify/memory/constitution.md`). Les
  appels au-delà du plafond attendent (`acquire()` bloquant), ne sont
  jamais rejetés.
- **Registre déclaratif de datasources** (`requester/app.py`,
  `_REGISTRY`) : `prometheus`/`loki`/`tempo` au lancement, chacun avec son
  propre adaptateur (`_query_prometheus`/`_query_loki`/`_query_tempo`) qui
  sait transformer `params` en appel HTTP réel — c'est la seule partie qui
  connaît la forme de chaque API externe ; cache et concurrence restent
  génériques. Prometheus et Loki ont chacun deux formes (instant query vs
  range query, sélectionnées par la présence de `start` dans `params`) ;
  Tempo a deux formes également (recherche `/api/search` par défaut,
  drill-down `/api/traces/<id>` si `trace_id` est fourni) — point découvert
  à l'implémentation, pas anticipé tel quel dans la conception initiale.
- **Purement interne** : aucun port hôte publié dans `docker-compose.yml`
  (même traitement que `loki`/`tempo`, §6bis) — seul `backend/` l'appelle,
  via `REQUESTER_URL` (défaut `http://requester:8001`).

**`backend/routes/routes_overview.py` révisé** (voir §6ter) : nouvelle
fonction `_requester_query(datasource, params)`, remplacement direct des
anciens `requests.get(...).json()` dispersés dans le module — déballe
`{"cached", "result"}` et renvoie `result` tel quel, pour minimiser le
changement sur la logique de parsing existante. `raise_for_status()` sur
la réponse du gateway (pas sur la datasource réelle) : un 502 du gateway
lève `requests.HTTPError`, toujours attrapé par les blocs `except
requests.RequestException` déjà en place.

**Scope assumé, pas une migration à 100%** : les pings de vivacité bruts
(`/-/healthy` Prometheus, `/ready` Loki/Tempo dans `overview_services`,
aucun paramètre) restent des appels **directs** — pas de valeur à les
faire transiter par un cache/plafond de concurrence pensés pour des
requêtes analytiques répétées. Documenté explicitement dans le docstring
de module de `routes_overview.py`, pas une omission.

**Tracing** : aucune instrumentation nouvelle nécessaire — le patch
`RequestsInstrumentor().instrument()` (§6bis, `backend/telemetry.py`) est
déjà process-wide, couvre automatiquement les appels sortants de
`_requester_query()` vers le gateway (vérifié, pas supposé).

**Fichiers** : `requester/` (nouveau : `app.py`, `cache.py`,
`concurrency.py`, `Dockerfile`, `requirements.txt`, `tests/`),
`docker-compose.yml` (service `requester`, `REQUESTER_URL` sur
`backend`), `backend/routes/routes_overview.py`, `backend/tests/
test_overview_action_7.py` (1 test adapté : monkeypatch de
`_requester_query` plutôt que de `requests.get`, la route ne faisant plus
cet appel directement).

## 7. LDAP (désactivé)

`docker-compose.yml` définit deux services **entièrement commentés** :
- `ldap` (image `osixia/openldap:1.5.0`), amorcé avec `ldap/init.ldif`
  (deux OU `users`/`groups`, deux comptes `admin`/`user`, deux groupes
  `miami-admins`/`miami-users`, domaine `dc=miami-vice,dc=local`).
- `lam` (LDAP Account Manager), pointant vers ce serveur LDAP.

Les volumes nommés `ldapdata`/`ldapconfig` sont déclarés en bas du fichier
mais ne sont utilisés par aucun service actif tant que ces blocs restent
commentés. **Aucun code backend ou frontend ne référence LDAP** — ni
authentification, ni lecture d'annuaire : ce sont des services prêts à
être activés mais non intégrés fonctionnellement au reste de l'application.
