"""Garde-fou contre une régression silencieuse (relevée par la revue
pessimiste) : `cache.py`/`concurrency.py` supposent un SEUL worker gunicorn
(état process-local partagé, pas de store externe) - plusieurs threads
dans ce worker sont corrects (même mémoire), mais plusieurs WORKERS
(processus séparés) fragmenteraient silencieusement le cache et les
sémaphores sans qu'aucune erreur ne se déclenche (cf. research.md
"Single gunicorn worker"). Rien dans le code ne protégeait cette
invariante - ce test échoue si un jour `--workers`/`-w` > 1 est ajouté au
Dockerfile sans supprimer ce garde-fou en toute connaissance de cause."""
import os
import re


def test_dockerfile_does_not_specify_multiple_gunicorn_workers():
    dockerfile_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "Dockerfile")
    content = open(dockerfile_path).read()

    # --workers N / -w N avec N > 1 casserait le cache/concurrence partagés
    # (fragmentés par worker, cf. research.md) - absence de l'option du
    # tout = gunicorn par défaut (1 worker), ce qui est le cas voulu.
    match = re.search(r"--workers[\"\s,]+(\d+)|-w[\"\s,]+(\d+)", content)
    if match:
        value = int(match.group(1) or match.group(2))
        assert value == 1, (
            f"Dockerfile spécifie {value} workers gunicorn - casse le cache/concurrence "
            "partagés (cache.py/concurrency.py supposent un seul process, voir research.md). "
            "--threads est la bonne façon de scaler ce service, pas --workers."
        )
