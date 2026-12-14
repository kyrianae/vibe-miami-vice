import os

from flask import Flask

from data.db import get_db, close_db, load_schema  # noqa: F401 (ré-export, cf. plan-mark3.md action 1)
from auth.rbac import AuthContext, get_auth_context, _existing_class_out_of_tenant_scope  # noqa: F401
from auth.auth import require_auth
from telemetry import init_telemetry
from scheduler import init_scheduler

app = Flask(__name__)

# Instrumentation OpenTelemetry (plan-mark5.md action 5) : export OTLP gRPC
# des traces de CE backend vers otel-collector:4317, voir telemetry.py pour
# le détail (resource service.name, sampling 100%). Appelé ici, après la
# création de `app` mais avant l'enregistrement des Blueprints (ordre
# indifférent pour FlaskInstrumentor, qui patche l'objet WSGI lui-même).
init_telemetry(app)

# Job planifié APScheduler (plan-mark5.md action 7) : comptage d'objets CMDB
# toutes les heures, émis comme métriques OTel (gauges), voir scheduler.py/
# telemetry.py pour le détail. Même emplacement et même garde idempotente
# (`_initialized` propre à ce module) que init_telemetry ci-dessus.
init_scheduler()

# Limite de taille d'upload (plan-mark3.md action 3, point 5) : une API avec
# authentification mais sans limite de taille de corps reste un vecteur de
# déni de service par remplissage disque, même chose que le refus du depth
# illimité §10.1. 20 Mo par défaut, configurable via MAX_UPLOAD_SIZE_BYTES
# (même pattern que FILE_STORAGE_ROOT/SCHEMA_PATH). Flask/Werkzeug applique
# cette limite à TOUTE requête (pas seulement les routes fichier), en
# s'appuyant sur app.config relu dynamiquement à chaque requête - un test
# peut donc monkeypatcher app.config["MAX_CONTENT_LENGTH"] directement sans
# avoir besoin de relancer le process pour simuler une limite basse.
app.config["MAX_CONTENT_LENGTH"] = int(os.environ.get("MAX_UPLOAD_SIZE_BYTES", str(20 * 1024 * 1024)))

# Imports des Blueprints après la création de `app` : chaque module
# routes_*.py fait `import app` à son propre niveau module (pour pouvoir
# relire dynamiquement app.get_db/app.get_auth_context à l'intérieur de ses
# fonctions de route, cf. plan-mark3.md action 1, point technique critique
# sur les tests qui monkeypatchent miami_app.get_db/miami_app.get_auth_context),
# mais n'accède à aucun attribut de `app` au niveau module : pas de souci
# d'import circulaire tant que ce fichier importe ces modules après avoir
# défini `app` lui-même.
from routes import routes_read
from routes import routes_write
from routes import routes_init
from routes import routes_admin
from routes import routes_files
from routes import routes_search
from routes import routes_ingestion
from routes import routes_service_tokens
from routes import routes_telemetry
from routes import routes_overview
from routes import routes_column_views

# Hook d'authentification et fermeture de la connexion DB : enregistrement
# explicite (plutôt que décorateur) puisque require_auth/close_db sont
# désormais définis dans auth.py/db.py.
app.before_request(require_auth)
app.teardown_appcontext(close_db)

# Enregistrement des Blueprints. Flask applique before_request_funcs[None]
# (require_auth) à toutes les routes quel que soit l'ordre d'enregistrement
# des Blueprints vis-à-vis de l'appel ci-dessus : pas de dépendance d'ordre.
app.register_blueprint(routes_read.read_bp)
app.register_blueprint(routes_write.write_bp)
app.register_blueprint(routes_init.init_bp)
app.register_blueprint(routes_admin.admin_bp)
app.register_blueprint(routes_files.files_bp)
app.register_blueprint(routes_search.search_bp)
app.register_blueprint(routes_ingestion.ingestion_bp)
app.register_blueprint(routes_service_tokens.service_tokens_bp)
app.register_blueprint(routes_telemetry.telemetry_bp)
app.register_blueprint(routes_overview.overview_bp)
app.register_blueprint(routes_column_views.column_views_bp)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8000, debug=True)
