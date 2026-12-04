# Miami Vice

Un modélisateur de données générique : un schéma de meta-classes/classes/attributs défini en JSON, stocké dans PostgreSQL, exposé par une API Flask et manipulé via une interface React (vue tableau, formulaire de configuration, et diagramme interactif ECharts).

## 📋 Table des matières

- [Caractéristiques](#caractéristiques)
- [Architecture](#architecture)
- [Modèle de données](#modèle-de-données)
- [Installation & démarrage](#installation--démarrage)
- [Authentification (Keycloak)](#-authentification-keycloak)
- [API Endpoints](#api-endpoints)
- [Frontend](#frontend)
- [Développement](#développement)

## ✨ Caractéristiques

### Backend (Flask)
- **API REST minimaliste** (`flask` + `psycopg2`, sans ORM) pour lire/écrire des meta-classes, classes, objets et attributs
- **Schéma piloté par JSON** - les classes et leurs attributs sont définis dans des fichiers `model/*.json` (validés par `model/schema.json`) puis chargés en base via `/api/init`
- **Modèle objet générique** - table `object` (instances), `attribute` (attributs posés sur un objet) et `attribute_value` (valeurs typées : entier, flottant, chaîne, ou jointure vers un autre objet)
- **Jointures 1-1 / 1-N** entre objets, portées par le type d'attribut (`joint-1-1`, `joint-1-n`)
- **Gunicorn** en conteneur, rechargement à chaud (`--reload`) en dev

### Frontend (React + Vite)
- **React 18 + TypeScript**, bundlé avec **Vite**
- **4 vues** pilotées par une barre de navigation et une sidebar commune :
  - **Navigation** - tableau des objets, édition inline des attributs (y compris jointures), bascule lecture seule / lecture-écriture
  - **Configuration** - éditeur de meta-classes/classes/attributs (CRUD du schéma)
  - **Diagramme** - graphe interactif des objets et de leurs jointures avec **ECharts** (layouts force / circulaire / organigramme)
  - **Dashboard** - dashboards/tabs configurables pointant chacun vers une meta-classe/classe, avec filtre optionnel (`plan-mark3.md` actions 10a-10d)
- **Thèmes** dark / midnight / light
- Pas de framework de routage : navigation par état React (`App.tsx`)

### Autres composants (prévus / optionnels)
- **PostgreSQL 16** comme unique source de vérité
- **OpenLDAP + LDAP Account Manager** - services définis mais **désactivés** (commentés) dans `docker-compose.yml`, avec un `ldap/init.ldif` prêt à l'emploi

## 🏗️ Architecture

### Structure du projet

```
miami-vice/
├── backend/                    # API Flask
│   ├── app.py                  # Point d'entrée, enregistre les Blueprints
│   ├── secret_crypto.py        # Chiffrement Fernet des attributs "secret" (plan-mark3.md action 8)
│   ├── auth/                   # auth.py (Keycloak), rbac.py (multi-tenant)
│   ├── data/                   # db.py (connexion/schéma)
│   ├── files/                  # file_storage.py, file_validation.py, class_icon.py
│   ├── routes/                 # routes_read.py, routes_write.py, routes_init.py, routes_admin.py, routes_files.py (Blueprints)
│   ├── tests/                  # test_*.py (pytest backend/tests/ -v)
│   ├── requirements.txt        # flask, psycopg2-binary, gunicorn, jsonschema, cryptography, PyJWT, defusedxml
│   └── Dockerfile
│   # Réorganisé en packages par plan-mark3.md action 12 (2026-11-22) — voir
│   # specifications/02-architecture.md §2bis pour le détail de chaque module.
│
├── requester/                  # Gateway interne (cache TTL + lissage de charge pour Prometheus/Loki/Tempo)
│   ├── app.py                  # POST /query, registre de datasources (plan-mark6.md action 5)
│   ├── cache.py / concurrency.py
│   ├── tests/                  # test_*.py (pytest requester/tests/ -v)
│   └── Dockerfile
│   # Aucun port hôte publié — accessible uniquement depuis backend/, voir
│   # specifications/02-architecture.md §6quinquies.
│
├── frontend/                   # React + TypeScript (Vite)
│   ├── src/
│   │   ├── api.ts              # Client API (fetch) vers /api/*
│   │   ├── types.ts            # Types du modèle (meta-classe, classe, attribut, objet)
│   │   ├── App.tsx             # Layout + état global (page, thème, sélection)
│   │   ├── components/
│   │   │   ├── Navbar.tsx      # Navigation entre pages + switch thème/RO-RW
│   │   │   └── Sidebar.tsx     # Arborescence meta-classe → classe + chips layers (action 14)
│   │   ├── pages/
│   │   │   ├── NavigationPage.tsx     # Tableau des objets, édition inline
│   │   │   ├── ConfigurationPage.tsx  # Éditeur du schéma (meta-classes/classes)
│   │   │   ├── DiagramPage.tsx        # Graphe ECharts des objets/jointures
│   │   │   └── DashboardPage.tsx      # Dashboards/tabs configurables (plan-mark3.md actions 10a-10d)
│   │   ├── styles.css
│   │   └── main.tsx
│   ├── vite.config.ts          # Proxy /api → backend:8000
│   └── Dockerfile
│
├── model/                      # Définitions de schéma chargées en base
│   ├── schema.json             # JSON Schema validant les fichiers de définition
│   ├── personnes.json          # Exemple de meta-classe "personne"
│   └── reseau.json             # Exemple de meta-classe "réseau"
│
├── sql/
│   └── init.sql                # Tables : object, attribute, attribute_value, definition
│
├── ldap/
│   └── init.ldif                # Données d'amorçage LDAP (service désactivé)
│
├── docker-compose.yml          # Services : db (Postgres), keycloak, backend, frontend, (ldap/lam commentés)
├── monitoring-stack/            # Stack d'observabilité optionnelle, autonome (plan-mark5.md actions 17/19)
│   ├── docker-compose.yml      # prometheus, node-exporter, grafana, claude-agent-exporter, otel-collector
│   ├── prometheus/prometheus.yml
│   ├── grafana/dashboards/, grafana/provisioning/
│   ├── claude-agent-exporter/exporter.sh
│   └── otel-collector-config.yml
├── specifications.md           # Pointeur vers specifications/ (contenu déplacé le 2026-11-13)
└── specifications/             # Spécifications splittées par thème (fonctionnel, architecture, technique, anomalies, roadmap)
```

### Pattern URL de l'API

```
GET  /api/read/meta_class                 # Liste des meta-classes
GET  /api/read/class                      # Liste de toutes les classes (toutes meta-classes)
GET  /api/read/class/<id>                 # Une classe par id global
GET  /api/read/<meta_class>                # Classes d'une meta-classe donnée
GET  /api/read/objects                    # Liste des objets (sans attributs)
GET  /api/read/object/<id>                 # Un objet avec attributs/valeurs

POST /api/write/metaclass                 # Crée/remplace une meta-classe entière
POST /api/write/class                     # Ajoute/remplace une classe dans une meta-classe
POST /api/write/object                    # Crée/met à jour un objet et ses attributs
PUT  /api/write/attribute/<cls>/<id>/<attribute>/<value>  # Écrit la valeur d'un attribut

POST /api/init                            # Charge les fichiers model/*.json en base
```

## 🧬 Modèle de données

### Schéma de définition (`model/*.json`)

Chaque fichier décrit une **meta-classe** regroupant plusieurs **classes**, chacune avec ses **attributs** :

```json
{
  "meta_class": "personne",
  "classes": [
    {
      "class": "personne_physique",
      "displayname": "{{nom}} {{prenom}}",
      "attributes": [
        { "domain": "details", "name": "nom", "type": "string" },
        { "domain": "details", "name": "prenom", "type": "string" },
        { "domain": "liens", "name": "employeur", "type": "joint-1-1", "classes": ["organisation"] }
      ]
    }
  ]
}
```

- `type` : 11 types gérés au total (`string`, `integer`, `float`, `joint-1-1`/`joint-1-n` — jointure vers une autre instance —, `file`, `image`, `csv`, `select`, `secret`, `datasource`) — détail des 6 types ajoutés après la version initiale du modèle plus bas dans ce document
- `constraint` : regex de validation (pour `string`)
- `displayname` : gabarit d'affichage `{{attribut}}` (sinon concaténation du domaine `details`)

### Tables PostgreSQL (`sql/init.sql`)

- `definition(id, meta_class, data JSONB)` - stocke le JSON de définition tel quel
- `object(id, meta_class, class)` - une instance
- `attribute(id, object_id, domain, name)` - un attribut posé sur un objet
- `attribute_value(id, attribute_id, value_integer | value_float | value_string | joint_id)` - valeur typée (une seule colonne renseignée, contrainte CHECK), `joint_id` référence un autre `object`

## 🚀 Installation & démarrage

### Prérequis
- Docker & Docker Compose

### Démarrer

```bash
docker-compose up -d
```

- **Frontend** - http://localhost:3000
- **Backend (API Flask)** - http://localhost:8000
- **PostgreSQL** - localhost:5432 (user `miami`, password `vice`, db `miami_vice`)

Le proxy Vite redirige automatiquement `/api/*` du frontend vers le backend.

Cette commande ne démarre **que** le stack applicatif (db, keycloak, backend, frontend) — le monitoring (Prometheus/Grafana, voir section suivante) est désormais dans un fichier séparé et optionnel.

### Monitoring (optionnel - Prometheus, Grafana, node-exporter)

Le monitoring (`prometheus`, `node-exporter`, `grafana`, `claude-agent-exporter`, `otel-collector`) est consolidé dans un répertoire séparé et autonome, `monitoring-stack/` (plan-mark5.md action 19), pour permettre de démarrer le stack applicatif seul, sans ces services.

Les deux stacks sont **deux projets Compose** (même nom de projet `miami-vice`, `name:` explicite dans les deux fichiers) - ce nom de projet commun fait que Docker Compose attache les deux fichiers au **même réseau par défaut**, sans qu'aucun réseau ne soit déclaré explicitement dans l'un ou l'autre fichier. Ce partage est désormais structurellement nécessaire (depuis `plan-mark5.md` action 5) : le backend (compose racine) résout `otel-collector:4317` par DNS pour le proxy `/api/telemetry` et l'instrumentation Flask, ce qui ne fonctionne que grâce à ce réseau par défaut partagé.

```bash
docker compose -f docker-compose.yml -f monitoring-stack/docker-compose.yml up -d
```

Les chemins de volumes de `monitoring-stack/docker-compose.yml` sont écrits **relatifs à la racine du dépôt** (`./monitoring-stack/...`) et non au sous-dossier lui-même, précisément pour que cette commande combinée fonctionne nativement : Compose résout tous les chemins relatifs des fichiers `-f` combinés par rapport au répertoire du premier `-f` (ici la racine) - vérifié empiriquement avec `docker compose -f docker-compose.yml -f monitoring-stack/docker-compose.yml config`.

Pour démarrer le monitoring **seul**, sans le stack applicatif, le flag `--project-directory .` est obligatoire (toujours depuis la racine) pour forcer la même résolution de chemins racine-relative :

```bash
docker compose -f monitoring-stack/docker-compose.yml --project-directory . up -d
```

⚠️ `docker compose -f monitoring-stack/docker-compose.yml up -d` **sans** `--project-directory .` casse les montages (chemins doublés `monitoring-stack/monitoring-stack/...`, vérifié empiriquement) - ne jamais lancer ce fichier seul sans le flag.

- **Prometheus** - http://localhost:9090
- **Grafana** - http://localhost:3002 (accès anonyme Viewer activé)

#### Métriques natives Claude Code (OpenTelemetry)

Le service `otel-collector` (`monitoring-stack/docker-compose.yml`) reçoit les métriques OTLP natives émises par le process `claude` lui-même (CLI, tourne sur l'hôte) et les réexpose au format Prometheus - complémentaire à `claude-agent-exporter` (celui-ci reste nécessaire : aucun attribut natif Claude Code ne distingue un sous-agent worker/testeur/pessimiste/candide/orchestrateur/testeur-global, et aucune métrique native n'indique une activité instantanée en temps réel, uniquement des métriques cumulées).

Pour activer l'émission OTLP, positionner les variables d'environnement suivantes côté **hôte** (shell profile ou équivalent de l'utilisateur - **pas** dans un fichier du dépôt, c'est une config opérateur) :

```bash
export CLAUDE_CODE_ENABLE_TELEMETRY=1
export OTEL_METRICS_EXPORTER=otlp
export OTEL_EXPORTER_OTLP_PROTOCOL=grpc
export OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4317
```

Métriques exposées côté Grafana (dashboard `claude-agents-perso.json`) : sessions, tokens, coût, temps actif (`claude_code.session.count`, `claude_code.token.usage`, `claude_code.cost.usage`, `claude_code.active_time.total`).

**Point non documenté officiellement par Anthropic, à observer empiriquement** : le comportement de ces métriques pour des sous-agents lancés en arrière-plan (héritage ou non des variables d'environnement du process parent) n'est pas garanti - ne pas supposer que ça fonctionne tel quel sans vérification.

### Charger les définitions de modèle en base

Au premier démarrage (ou après modification des fichiers `model/*.json`) :

```bash
curl -X POST http://localhost:8000/api/init
```

Cela lit tous les `model/*.json` (hors `schema.json`) et les insère/remplace dans la table `definition`.

### Réinitialiser complètement

```bash
docker-compose down -v   # supprime aussi le volume pgdata
docker-compose up -d
```

### LDAP (optionnel, désactivé par défaut)

Les services `ldap` (OpenLDAP) et `lam` (LDAP Account Manager) sont définis dans `docker-compose.yml` mais commentés. Pour les activer, décommenter les deux blocs puis relancer `docker-compose up -d`.

### 🔐 Authentification (Keycloak)

L'API protège les routes mutantes (`/api/write/*`, `/api/delete/*`, `/api/init`, `/api/purge`) par un token JWT vérifié auprès d'un realm Keycloak (service `keycloak` dans `docker-compose.yml`, exposé sur http://localhost:8080).

**Rebuild obligatoire du backend après mise à jour** - `backend/requirements.txt` embarque désormais `PyJWT` et `cryptography` (vérification des tokens JWT/JWKS). Une image `backend` déjà construite avant ce changement ne les contient pas : il faut reconstruire l'image, sinon le backend plante au démarrage avec un `ModuleNotFoundError` :

```bash
docker-compose build backend
# ou, plus simple :
docker-compose up -d --build
```

**Volume `pgdata` déjà initialisé : la base `keycloak` n'est pas créée automatiquement** - le script `sql/00-keycloak-db.sql` est déposé dans `docker-entrypoint-initdb.d/`, mais l'image officielle Postgres n'exécute ces scripts **qu'au tout premier démarrage d'un volume vierge**. Sur un environnement de dev existant où le volume `pgdata` a déjà été initialisé avant l'ajout de ce script, la base `keycloak` ne sera **jamais** créée automatiquement, et le service `keycloak` échouera à se connecter à sa base. Deux remédiations possibles :

- Créer la base manuellement, sans perte de données :
  ```bash
  docker-compose exec db psql -U miami -d miami_vice -c "CREATE DATABASE keycloak;"
  ```
- Ou repartir d'un volume vierge (perte de **toutes** les données existantes, à n'utiliser que si acceptable) :
  ```bash
  docker-compose down -v
  docker-compose up -d
  ```

**Volume `pgdata` déjà initialisé : la table `app_config` n'est pas créée automatiquement** - de la même façon, le script `sql/init.sql` ajoute la table `app_config` (clé/valeur, utilisée pour le paramètre `purge_grace_period_days` de la purge physique différée, action 6.2) et son seed. Sur un volume `pgdata` déjà initialisé avant ce changement, cette table ne sera **jamais** créée automatiquement, et les routes `GET`/`PUT /api/config/purge_grace_period_days` ainsi que `POST /api/purge` échoueront avec une erreur 500. Deux remédiations possibles :

- Créer la table manuellement, sans perte de données :
  ```bash
  docker-compose exec db psql -U miami -d miami_vice -c "CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL); INSERT INTO app_config (key, value) VALUES ('purge_grace_period_days', '30') ON CONFLICT (key) DO NOTHING;"
  ```
- Ou repartir d'un volume vierge (perte de **toutes** les données existantes, à n'utiliser que si acceptable) :
  ```bash
  docker-compose down -v
  docker-compose up -d
  ```

## 🎨 Frontend

### Développement local (hors Docker)

```bash
cd frontend
npm install
npm run dev     # http://localhost:5173 par défaut (ou via Docker : 3000)
```

### Build production

```bash
npm run build
```

### Pages

| Page | Rôle |
|------|------|
| **Navigation** | Tableau des objets filtrable par meta-classe/classe/layer, édition inline des valeurs (y compris jointures via modale), bascule lecture seule |
| **Configuration** | CRUD du schéma : création/édition de meta-classes, classes et attributs (11 types gérés, `plan-mark3.md` action 13) |
| **Diagramme** | Visualisation graphe (ECharts) des objets et de leurs jointures, avec 3 layouts (force, circulaire, organigramme) |
| **Dashboard** | Lecture/édition d'un dashboard configurable (tabs pointant vers une meta-classe/classe, filtre optionnel) — `plan-mark3.md` actions 10a-10d, voir specifications/05-frontend.md §6.11 |

Note : au moins 11 types d'attribut existent désormais côté modèle/backend
(`string`/`integer`/`float`/`joint-1-1`/`joint-1-n`/`file`/`image`/`csv`/
`select`/`secret`/`datasource`) et un champ `layers` optionnel sur les
classes (filtre IHM/diagramme) — voir specifications/03-modele-donnees.md
§3.2ter et specifications/05-frontend.md §6.12.

### Client API

Tous les appels passent par `src/api.ts` (fetch natif, pas d'Axios) :

```typescript
import { apiReadObjects, apiReadObject, apiWriteObject, apiWriteAttribute } from './api';

const objects = await apiReadObjects();
const detail = await apiReadObject(42);
await apiWriteAttribute('personne_physique', 42, 'nom', 'Dupont');
```

## 👨‍💻 Développement

### Ajouter une nouvelle meta-classe

1. Créer un fichier `model/<nom>.json` respectant `model/schema.json`
2. Recharger via `POST /api/init` (ou passer par la page Configuration)

### Ajouter un attribut à une classe existante

Soit via la page **Configuration**, soit directement :

```bash
curl -X POST http://localhost:8000/api/write/class \
  -H "Content-Type: application/json" \
  -d '{
    "meta_class": "personne",
    "class": {
      "class": "personne_physique",
      "attributes": [
        { "domain": "details", "name": "nom", "type": "string" },
        { "domain": "details", "name": "email", "type": "string", "constraint": "^.+@.+$" }
      ]
    }
  }'
```

> ⚠️ `/api/write/class` **remplace** la liste complète des attributs de la classe : il faut renvoyer l'ensemble des attributs existants plus les nouveaux.

### Créer un objet avec des attributs

```bash
curl -X POST http://localhost:8000/api/write/object \
  -H "Content-Type: application/json" \
  -d '{
    "meta_class": "personne",
    "class": "personne_physique",
    "attributes": { "nom": "Doe", "prenom": "John" }
  }'
```

### Tests backend (RBAC multi-tenant)

Pas de suite de tests automatisés formelle avec reporting de couverture/CI sur l'ensemble du projet, mais 11 fichiers de tests existent sous `backend/tests/` (pytest), dont le scénario de non-régression du bug de re-tagging silencieux des classes (action 11, §11.2), couvert par `backend/tests/test_rbac_class_tenant_scope.py` (monkeypatch de `get_db`/`get_auth_context`, aucune dépendance à une vraie base ou à un vrai Keycloak). Depuis `plan-mark3.md` action 12, `backend/` est réorganisé en packages (`auth/`, `data/`, `files/`, `routes/`, `tests/`) — les tests se lancent depuis la racine du dépôt, pas depuis `backend/` :

```bash
pip install -r backend/requirements-dev.txt
pytest backend/tests/test_rbac_class_tenant_scope.py -v
```

Le gateway `requester/` (plan-mark6.md action 5) a sa propre suite,
indépendante (pas de base/Keycloak, datasources mockées) :

```bash
pip install -r requester/requirements.txt
pytest requester/tests/ -v
```

## 📚 Dépendances principales

### Backend
- **Flask** - framework web
- **psycopg2-binary** - driver PostgreSQL (accès SQL direct, pas d'ORM)
- **gunicorn** - serveur WSGI
- **jsonschema** - validation des fichiers `model/*.json`

### Frontend
- **React 18** / **TypeScript**
- **Vite** - dev server & build
- **echarts** - rendu du graphe sur la page Diagramme

## 🚀 Prochaines étapes

- [x] Remplir `specifications.md` (désormais scindé dans `specifications/`)
- [ ] Activer et documenter l'intégration LDAP (si besoin)
- [ ] Ajouter des tests (aucun actuellement)
- [ ] Authentification / autorisation sur l'API
