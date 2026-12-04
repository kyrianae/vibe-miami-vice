"""TTL cache keyed by (datasource, sorted query parameters) - data-model.md
`CacheKey`/`CachedResult`. In-process memory only, no external store (see
specs/001-datasource-requester/research.md: scale is too small to justify
Redis/Memcached, and a cold cache after a restart is always correct, never
a bug).

Single gunicorn worker (requester/Dockerfile, no --workers flag) makes this
safe: every request lands in the same process, so one dict is the whole
cache - no cross-worker fragmentation.
"""
import os
import threading
import time

# TTL lu une seule fois au démarrage du process (pas par appel) - un entier
# simple, pas besoin de relecture dynamique ici (contrairement aux URLs de
# datasource dans routes_overview.py, qui restent lues par appel) : voir
# plan.md Constitution Check pour la justification de cette exception au
# Principe III (même raisonnement que pour le cap de concurrence).
CACHE_TTL_SECONDS = int(os.environ.get("REQUESTER_CACHE_TTL_SECONDS", "45"))

_lock = threading.Lock()
_store: dict[tuple, tuple] = {}  # CacheKey -> (CachedResult.value, CachedResult.expires_at)


def make_key(datasource: str, params: dict):
    """CacheKey (data-model.md) : datasource + paramètres triés, pour être
    indépendant de l'ordre de sérialisation de `params` - pas de
    normalisation sémantique plus poussée (cf. spec.md Edge Cases).

    Retourne `None` si `params` contient une valeur non hashable (ex. une
    liste) - relevé en revue pessimiste : sans ce garde-fou, un futur
    appelant passant une valeur non hashable ferait planter `cache.set`
    APRÈS un appel datasource déjà réussi (requête gaspillée, 500 Flask non
    géré puisqu'un TypeError n'est pas un requests.RequestException). `None`
    signale à l'appelant (app.py) de traiter cette requête comme non
    cacheable plutôt que de planter - dégradation gracieuse, pas un crash."""
    try:
        key = (datasource, tuple(sorted(params.items())))
        hash(key)  # force la vérification - construire le tuple seul ne
        # suffit pas : `(datasource, (("q", ["x"]),))` se construit sans
        # erreur, le TypeError "unhashable" ne surgit qu'au moment où il
        # est réellement utilisé comme clé de dict (plus loin dans get/set).
        return key
    except TypeError:
        return None


def get(key: tuple):
    """Retourne (value, True) si une CachedResult fraîche existe pour `key`,
    sinon (None, False). Une entrée expirée est traitée comme absente -
    éviction paresseuse, pas de balayage de fond (échelle trop faible pour
    le justifier, cf. research.md)."""
    with _lock:
        entry = _store.get(key)
    if entry is None:
        return None, False
    value, expires_at = entry
    if time.monotonic() >= expires_at:
        return None, False
    return value, True


def set(key: tuple, value) -> None:
    """Écrit une nouvelle CachedResult (`key`, `value`, `expires_at`). Jamais
    appelé pour un résultat en erreur (FR-006 - voir app.py, le chemin
    d'échec ne passe jamais par ici)."""
    expires_at = time.monotonic() + CACHE_TTL_SECONDS
    with _lock:
        _store[key] = (value, expires_at)
