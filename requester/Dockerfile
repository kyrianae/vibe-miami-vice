FROM python:3.12-slim

WORKDIR /app

COPY requester/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY requester/ .

EXPOSE 8001

# --worker-class gthread --threads : requis pour que concurrency.py ait un
# effet réel. Le worker "sync" par défaut de gunicorn traite UNE requête
# HTTP à la fois pour tout le process - avec lui, 2 requêtes ne sont
# jamais réellement en vol en même temps, donc le Semaphore(N) par
# datasource (censé en laisser passer N en parallèle et mettre le reste
# en attente) ne peut jamais être sollicité : tout est déjà sérialisé en
# amont, par gunicorn lui-même. gthread garde UN SEUL worker process (le
# cache et les sémaphores restent un état partagé cohérent, pas fragmenté
# comme avec plusieurs workers - cf. research.md) mais plusieurs threads
# à l'intérieur, qui peuvent réellement être bloqués en attente du même
# sémaphore pendant qu'un autre est en cours. 20 threads : généreux par
# rapport au cap de concurrence par défaut (4 par datasource), pour que
# les threads eux-mêmes ne deviennent jamais le facteur limitant - ce
# sont les sémaphores qui doivent l'être.
CMD ["gunicorn", "--bind", "0.0.0.0:8001", "--worker-class", "gthread", "--threads", "20", "--reload", "app:app"]
