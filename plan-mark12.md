# Plan d'action — Mark 12 — Classe dérivée, renommage module

> Mark 11 est clos (`finished plan/plan-mark11.md`, section "## Clôture
> de Mark 11", 3/9 actions faites — 1, 2, 8). Mark 12 a été ouvert avec
> 6 actions reportées + 1 action de régression (voir historique ci-
> dessous). Sur demande explicite de l'utilisateur (2026-12-09) suite à
> l'audit UX complet (`doc/audit-ux-2026-12-09.md`) : « on ouvre
> mark13 dédié à l'affichage, reporte ce qui touche à l'IHM du mark12
> aussi » — les actions à dominante IHM (anciennes actions 1, 2, 3, 4,
> 5, 9, 10) ont été déplacées **telles quelles, non abandonnées** vers
> `plan-mark13.md` (renumérotées 1 à 7 là-bas). Mark 12 continue avec
> les 2 actions restantes, non-IHM (classe dérivée, renommage module),
> plus l'action 7 déjà close (régression Navbar, conservée ici comme
> historique puisque déjà terminée avant ce découpage). Travail sur
> Mark 13 à démarrer une fois Mark 12 clos (ordre explicite de
> l'utilisateur : « on termine 12 et après IHM avec le 13 »).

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

## 2. Renommer « meta_class » en « module » (vocabulaire + code + DB)

> Demande utilisateur (2026-12-09), discussion menée en conversation :
> « dans objet class metaclass peuvent etre des jointure, definition
> est en fait metaclass ? / metaclass est peut etre malchoisi comme
> nom ? propose moi 2 3 noms » → proposition de 3 noms (module,
> namespace/espace de noms, groupe/catalogue), l'utilisateur a validé
> « module validé », puis confirmé par question explicite : renommage
> **complet partout** (DB + clé JSON de chaque `model/*.json` + code
> backend/frontend + specs), pas seulement le vocabulaire des
> discussions. **Dispatch différé** : touchait très largement les mêmes
> fichiers que l'ex-action 7 (close depuis, voir historique) — plus de
> collision à ce jour, prêt pour dispatch.

- **Constat (motivant le renommage)** : `meta_class` désigne en réalité
  un regroupement nommé de classes (une ligne `definition` par fichier
  `model/<name>.json`) — PAS une "classe de classes" au sens
  métaclasse/Smalltalk/Python habituel, d'où la confusion de nom
  relevée par l'utilisateur. `definition` (table SQL) EST cette entité
  de regroupement dans les faits.
- **Correctif (renommage complet, décisions prises pour lever toute
  ambiguïté avant dispatch)** :
  - Table `definition` → renommée en table `module` (`id`, `name`
    (ex-colonne `meta_class`, simplifiée en `name` car `module.module`
    serait redondant/moche une fois la table elle-même renommée),
    `data JSONB`).
  - `object.meta_class` → `object.module` (convention déjà en place :
    `object.class` est un nom nu, pas `class_name` — même logique
    appliquée ici).
  - `class.definition_id` (Mark11 action 8) → `class.module_id`,
    FK vers `module(id)` au lieu de `definition(id)`.
  - Clé JSON `"meta_class"` → `"module"` dans `model/schema.json`
    (le méta-schéma lui-même) ET dans CHAQUE fichier `model/*.json`/
    `.objects.json` existant du dépôt (tous à mettre à jour, pas
    seulement le schéma validateur).
  - Code backend : toute variable/paramètre/clé de requête SQL
    `meta_class` → `module`/`module_name`/`module_id` selon le
    contexte (routes_init.py, routes_read.py, routes_write.py,
    rbac.py, scheduler.py, requester/, etc. — recherche exhaustive
    nécessaire, ce terme est très répandu dans le projet).
  - Code frontend : `selectedMetaClass`/`groupedByMeta`/
    `badge-meta`/tout identifiant contenant "meta" dans ce sens →
    équivalent "module" (`selectedModule`/`groupedByModule`/
    `badge-module`...). Libellés UI français ("par meta-class" dans
    `Sidebar.tsx`, etc.) → "par module".
  - Specs (`specifications/*.md`) et commentaires de code mentionnant
    "méta-classe"/"meta-classe"/"meta_class" → "module".
  - Base de données déjà en service (dev) : migrer la table/les
    colonnes existantes (`ALTER TABLE ... RENAME`) plutôt qu'un purge
    complet, pour préserver les données de démo déjà seedées
    (gisement/pierre/etc.) — un purge reste acceptable si plus simple
    à exécuter et que l'utilisateur confirme (convention déjà actée :
    purge DB dev libre), mais la migration en place est préférable par
    défaut.
- **Effort** : élevé — renommage mécanique mais très large (probablement
  50+ fichiers touchés entre backend/frontend/model/specs/tests). À
  envisager en plusieurs passes (ex. backend+DB d'abord, puis frontend,
  puis model/*.json + specs) plutôt qu'un unique diff géant, pour
  rester vérifiable par testeur/pessimiste/candide.
- **Fichiers** : très large (quasiment tout le projet) — voir
  Correctif ci-dessus pour le détail par zone.
- **Statut** : 🔲 à faire — prêt pour dispatch (plus de collision de
  fichiers, l'ex-action 7 IHM est close).

## Historique — anciennes actions de ce plan

- **Action 7 (ex-numéro), close le 2026-12-09** — « Groupe Affichage
  (Navbar) : régression table/carte + consolidation en menu déroulant » :
  ✅ fait, commit `624e89c`. Cause réelle : CSS overflow pur sur
  `.navbar` (`position: fixed`, 100vw, sans gestion d'overflow), pas un
  bug React — confirmé par reproduction réelle. Fix + consolidation en
  menu déroulant + test e2e ajouté. Détail complet conservé dans
  l'historique git de ce fichier (voir `git log -- plan-mark12.md`) et
  dans le rapport de l'agent correspondant.
- **Actions 1, 2, 3, 4, 5, 9, 10 (anciens numéros), déplacées le
  2026-12-09 vers `plan-mark13.md`** (renumérotées 1 à 7 là-bas, même
  contenu, aucune abandonnée) : sidebar Diagramme + multi-sélection,
  tri/filtre colonnes tableau, icônes œil Sidebar, expand tableau par
  défaut, palette de couleurs, regroupement par domaine (sub-card),
  état de la vue dans l'URL. Déplacées car à dominante IHM/Affichage,
  regroupées avec le chantier issu de l'audit UX du 2026-12-09
  (`doc/audit-ux-2026-12-09.md`).
