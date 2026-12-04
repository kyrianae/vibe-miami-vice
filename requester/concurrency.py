"""Plafond de concurrence sortante par datasource - data-model.md
`ConcurrencySlot`. Un `threading.Semaphore(N)` par nom de datasource, créé
au démarrage du process (pas par appel - une capacité de sémaphore ne se
relit pas dynamiquement sans le recréer, voir plan.md Constitution Check
pour la justification). Les appels au-delà du plafond attendent
(`acquire()` bloquant) plutôt que d'échouer (FR-003).
"""
import os
import threading

_DEFAULT_CAP = 4

_semaphores: dict[str, threading.Semaphore] = {}


def register(datasource: str) -> None:
    """Crée le ConcurrencySlot.semaphore pour `datasource` s'il n'existe pas
    déjà - idempotent, appelé une fois par datasource connue au démarrage
    (voir app.py, registre des datasources)."""
    if datasource in _semaphores:
        return
    cap = int(os.environ.get(f"REQUESTER_CONCURRENCY_{datasource.upper()}", str(_DEFAULT_CAP)))
    _semaphores[datasource] = threading.Semaphore(cap)


class slot:
    """Context manager : `with slot(datasource): ...` - acquiert le
    ConcurrencySlot.semaphore de `datasource` pour la durée de l'appel
    sortant réel, le relâche toujours (y compris en cas d'erreur)."""

    def __init__(self, datasource: str):
        self._semaphore = _semaphores[datasource]

    def __enter__(self):
        self._semaphore.acquire()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self._semaphore.release()
        return False
