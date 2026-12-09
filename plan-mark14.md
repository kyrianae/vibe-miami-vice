# Plan d'action — Mark 14 — Classe dérivée (héritage)

> Mark 12 est clos (`finished plan/plan-mark12.md`, section "## Clôture
> de Mark 12") — son action 1 (« Notion de classe dérivée »), toujours
> en attente de démarche interactive, est reportée ici **telle quelle,
> non abandonnée**, renumérotée 1. Ouvert sur demande explicite de
> l'utilisateur (2026-12-09) : « implémente 12.2 et reporte 12.1 sur
> mark 14, comme ça on termine 12 ».

## 1. Notion de classe dérivée (héritage) — conception à ouvrir plus tard

> Demande utilisateur (2026-12-08) : « notion de classe dérivée ».
> Clarifié en échange : besoin de modélisation général (pas motivé par
> un cas précis type gémologie), mais conception détaillée explicitement
> **différée** par l'utilisateur (« interactif plus tard ») — ne pas
> concevoir seul, ne pas deviner la portée de l'héritage (attributs/
> layers/icon-couleur/tenants) tant que la démarche interactive n'a pas
> été rouverte avec l'utilisateur.

- **Existant (confirmé par lecture de code)** : `model/schema.json`
  n'a aujourd'hui AUCUNE notion d'héritage/dérivation entre classes —
  chaque classe liste ses propres attributs intégralement, aucune
  notion de classe parente/abstraite. Lien possible avec le flou déjà
  relevé dans Mark11 action 2 (images) et Mark13 action 5 (couleur),
  toutes deux formulées « par classe ou classe parente » sans que
  « classe parente » soit un concept défini dans le modèle actuel —
  cette action pourrait être ce qui donne enfin un sens précis à cette
  expression.
- **Correctif** : **démarche interactive à ouvrir plus tard**
  (explicitement reporté par l'utilisateur) — ne rien concevoir avant
  cette discussion. Question ouverte à poser le moment venu : une
  classe dérivée hérite-t-elle de tout (attributs + layers + icon/
  couleur + tenants) ou d'un sous-ensemble choisi ? Héritage simple ou
  multiple ? Une instance d'une classe dérivée reste-t-elle aussi une
  instance de la classe parente pour les filtres/RBAC existants
  (tenants, layers) ?
- **Effort** : indéterminé avant la démarche interactive.
- **Fichiers** : à déterminer (`model/schema.json` au minimum,
  probablement `backend/routes/routes_read.py`/`routes_write.py` pour
  la résolution d'attributs hérités, `frontend/src/components/
  Sidebar.tsx` pour l'affichage d'une hiérarchie).
- **Statut** : 🔲 à faire — démarche interactive à ouvrir plus tard,
  explicitement pas maintenant.
