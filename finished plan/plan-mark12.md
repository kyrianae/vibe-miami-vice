# Plan d'action — Mark 12 — Renommage module

> Mark 11 est clos (`finished plan/plan-mark11.md`, section "## Clôture
> de Mark 11", 3/9 actions faites — 1, 2, 8). Mark 12 a été ouvert avec
> 6 actions reportées + 1 action de régression (voir historique
> ci-dessous). Sur demande explicite de l'utilisateur (2026-12-09)
> suite à l'audit UX complet (`doc/audit-ux-2026-12-09.md`) : « on
> ouvre mark13 dédié à l'affichage, reporte ce qui touche à l'IHM du
> mark12 aussi » — les actions à dominante IHM (anciennes actions 1, 2,
> 3, 4, 5, 9, 10) ont été déplacées **telles quelles, non abandonnées**
> vers `plan-mark13.md` (renumérotées 1 à 7 là-bas). Puis, sur nouvelle
> demande explicite (2026-12-09) : « implémente 12.2 et reporte 12.1
> sur mark 14, comme ça on termine 12 » — l'ancienne action 1 (classe
> dérivée) est à son tour déplacée **telle quelle** vers
> `plan-mark14.md` (renumérotée 1 là-bas). Mark 12 ne porte donc plus
> qu'une seule action active (l'ex-action 2, renommage module), plus
> l'historique de l'ex-action 7 déjà close.

## 1. Renommer « meta_class » en « module » (vocabulaire + code + DB)

> Demande utilisateur (2026-12-09), discussion menée en conversation :
> « dans objet class metaclass peuvent etre des jointure, definition
> est en fait metaclass ? / metaclass est peut etre malchoisi comme
> nom ? propose moi 2 3 noms » → proposition de 3 noms (module,
> namespace/espace de noms, groupe/catalogue), l'utilisateur a validé
> « module validé », puis confirmé par question explicite : renommage
> **complet partout** (DB + clé JSON de chaque `model/*.json` + code
> backend/frontend + specs), pas seulement le vocabulaire des
> discussions. Plus de collision de fichiers à ce jour (l'ex-action 7
> IHM est close) — prêt pour dispatch, demandé explicitement
> maintenant (« implémente 12.2 »).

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
- **Statut** : ✅ fait — renommage complet meta_class→module livré en 4 passes cohérentes (DB+backend commit 27ce8f6, model/*.json commit 07925f7, frontend commit ae51795, specs/docs commit 602625c) + 1 correctif ciblé post-revue croisée (résidu vocabulaire "definition" dans scheduler.py/tests/commentaires, commit 3a4416c). Migration DB appliquée en place sur la DB dev vivante, données de démo préservées (14 modules/69+ objets, aucune perte). Validé par testeur à chaque passe, revue croisée pessimiste+candide sur l'ensemble (aucun point bloquant, 1 résidu mineur corrigé), testeur-global OK (391/392 tests backend — 1 échec préexistant sans rapport —, build frontend propre, e2e 4/6 — 2 échecs préexistants sans rapport —, API/DB/RBAC/ingestion/recherche vérifiés en live).

## Historique — anciennes actions de ce plan

- **Action 7 (ex-numéro), close le 2026-12-09** — « Groupe Affichage
  (Navbar) : régression table/carte + consolidation en menu déroulant » :
  ✅ fait, commit `624e89c`. Cause réelle : CSS overflow pur sur
  `.navbar` (`position: fixed`, 100vw, sans gestion d'overflow), pas un
  bug React — confirmé par reproduction réelle. Fix + consolidation en
  menu déroulant + test e2e ajouté.
- **Actions 1, 2, 3, 4, 5, 9, 10 (anciens numéros), déplacées le
  2026-12-09 vers `plan-mark13.md`** (renumérotées 1 à 7 là-bas, même
  contenu, aucune abandonnée) : sidebar Diagramme + multi-sélection,
  tri/filtre colonnes tableau, icônes œil Sidebar, expand tableau par
  défaut, palette de couleurs, regroupement par domaine (sub-card),
  état de la vue dans l'URL. Déplacées car à dominante IHM/Affichage,
  regroupées avec le chantier issu de l'audit UX du 2026-12-09
  (`doc/audit-ux-2026-12-09.md`).
- **Action 1 (ancien numéro, après le découpage ci-dessus), déplacée le
  2026-12-09 vers `plan-mark14.md`** (renumérotée 1 là-bas, même
  contenu) : notion de classe dérivée (héritage), démarche interactive
  toujours différée par l'utilisateur.

## Clôture de Mark 12

Mark 12 ne portait qu'une seule action active (l'ex-action 2,
renommage `meta_class`→`module`) — l'historique des autres actions
reportées vers `plan-mark13.md` et `plan-mark14.md` est documenté
ci-dessus et n'a pas changé. Rien n'est abandonné.

Livré : renommage complet `meta_class`→`module` partout dans le
projet — table SQL `definition`→`module` (colonne `meta_class`→
`name`), `object.meta_class`→`object.module`, `class.definition_id`→
`class.module_id`, clé JSON `"meta_class"`→`"module"` dans
`model/schema.json` et chaque `model/*.json`/`.objects.json`, code
backend (routes, rbac, scheduler, requester), code frontend
(identifiants, libellés UI), `specifications/*.md` et documentation.
4 passes committées (DB+backend, model/*.json, frontend, specs/docs)
+ 1 correctif ciblé (résidu vocabulaire "definition"). Migration DB
appliquée en place sur la base dev vivante, données de démo
préservées. Validé à chaque passe par testeur, puis revue croisée
pessimiste+candide et `testeur-global` au vert.

Mark 12 est clos.
