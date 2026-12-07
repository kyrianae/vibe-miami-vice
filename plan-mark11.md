# Plan d'action — Mark 11 — démo gémologie, images externes, sidebar Diagramme

> Mark 10 est clos (`finished plan/plan-mark10.md`, section "## Clôture
> de Mark 10", 2/2 actions). Mark 11 reprend le point explicitement
> différé en fin de Mark 10 (sidebar Diagramme + multi-sélection) et
> ajoute deux demandes utilisateur du 2026-12-07 : brancher la démo
> gémologie préparée (`model/demo_gemologie.json` +
> `.objects.json`/`.images.json`) dans l'onglet Démo, et construire la
> fonctionnalité "image externe par classe" dont `.images.json` n'est
> aujourd'hui que la donnée de préparation (pas encore consommée nulle
> part dans le code).

## 1. Brancher le jeu de démo « gémologie » dans l'onglet Démo

> Demande utilisateur (2026-12-07) : « pour la suite je veux ajouter une
> demo gemologie, qui ajoute le tenant correspondant ». Préparation déjà
> faite hors plan (schéma + données + images vérifiées manuellement,
> voir commit `4aae9aa` et le correctif de régression `71d6250`) :
> `model/demo_gemologie.json` (classes `famille_pierre`/`pierre`,
> validé contre `model/schema.json`), `model/demo_gemologie.objects.json`
> (6 familles + 10 pierres, tenant `DemoGemologie`), et
> `model/demo_gemologie.images.json` (10 URLs Wikimedia Commons
> vérifiées `curl` 200/image-jpeg, non consommé avant l'action 2
> ci-dessous).

- **Problème** : le schéma/les données existent sur disque mais
  `ConfigurationPage.tsx` ne propose que `demo_vin`/`demo_kafka` dans
  l'onglet Démo (`(['demo_vin', 'demo_kafka'] as const).map(...)`,
  ligne ~2050) — `demo_gemologie` est invisible pour l'utilisateur tant
  que ce tableau n'est pas étendu.
- **Correctif (vérifié par lecture de code, trivial)** : l'endpoint
  `POST /api/admin/seed_demo/<meta_class>` (`routes_admin.py`) et le
  chargement `/api/init` (`routes_init.py`, `os.listdir(model_dir)` +
  `continue` si pas de clé `classes`) sont déjà génériques par
  `meta_class` — aucune modification backend nécessaire. Ajouter
  `'demo_gemologie'` au tableau `(['demo_vin', 'demo_kafka'] as const)`
  côté frontend suffit à faire apparaître le 3ᵉ bouton, avec le même
  comportement d'auto-enregistrement du tenant `DemoGemologie` dans
  `known_tenants` (mécanique déjà posée en Mark10 action 1, clé
  `tenants` du fichier `.objects.json`).
- **Effort** : faible — une ligne côté frontend, aucun changement
  backend. Non-régression à vérifier : `/api/init` doit bien détecter
  `demo_gemologie.json` (schéma valide confirmé en préparation) sans
  casser le chargement des deux autres modèles de démo.
- **Fichiers** : `frontend/src/pages/ConfigurationPage.tsx`.
- **Statut** : 🔲 à faire.

## 2. Fonctionnalité « liste d'images externes par classe »

> Demande utilisateur (2026-12-07) : « si tu peux trouver des urls de
> photos on peut ajouter sur l'implémentation image, image externe,
> avec une url qui doit être joignable depuis le browser client et une
> liste d'images par classe ou classe parente / qa préparer pour la
> suite » — explicitement posé comme préparation, pas une exigence
> d'implémentation immédiate dans le message d'origine, mais choisi
> maintenant pour suite du plan.

- **Problème** : aucune fonctionnalité actuelle ne permet d'associer une
  liste d'images (hébergées en externe, pas uploadées dans miami-vice)
  à une classe ou à une classe parente — `model/demo_gemologie.images.json`
  existe comme donnée de préparation mais n'est lu par aucun code
  (ni `/api/init`, ni aucune route, ni aucun composant frontend).
- **Correctif** : **démarche interactive à mener avant conception** —
  plusieurs choix structurants ne sont pas tranchés et ne doivent pas
  être décidés seuls par le worker :
  - Où vit la définition des images : une clé du schéma de classe
    (`model/<meta_class>.json`, à l'instar de `displayname`/`layers`),
    une table dédiée en base (cohérent avec le garde-fou
    "configuration séparée des objets, jamais par nom" tranché en
    Mark6 action 4), ou un attribut d'objet de type nouveau
    (`type: "image-url"`, liste) ?
  - Associable à la classe elle-même (toutes les instances partagent la
    même liste) et/ou à un attribut de valeur d'objet (image propre à
    CET objet) ? La demande mentionne « par classe ou classe parente »
    — pas par objet individuel.
  - Affichage : où dans l'UI (fiche objet en modale, vue carte,
    Navigation) ?
  - Contrainte de sécurité : une URL externe affichée doit être
    joignable depuis le navigateur client (pas de proxy backend
    obligatoire) — valider qu'aucune donnée sensible ne transite par
    l'URL elle-même (pas de token dans l'URL), et décider si une
    liste blanche de domaines est nécessaire (le projet a déjà un
    précédent de validation stricte d'entrée utilisateur, cf.
    `is_valid_tenant_name()` en Mark10).
- **Effort** : indéterminé avant les décisions ci-dessus — prévoir une
  conception (orchestrateur + utilisateur) avant tout dispatch worker.
- **Fichiers** : à déterminer (potentiellement `model/schema.json`,
  nouvelle route backend, `NavigationPage.tsx`/modale objet).
- **Statut** : 🔲 à faire — démarche interactive à ouvrir avant
  conception.

## 3. Sidebar utilisable sur la page Diagramme + sélection multi-classes

> Point explicitement différé en fin de Mark 10 (voir
> `finished plan/plan-mark10.md`, section "Clôture de Mark 10", POINT
> DIFFÉRÉ) : « la sidebar doit pouvoir être expand en graph aussi, on
> doit pouvoir sélectionner plusieurs classes pour n'afficher que ce
> que l'on veut ».

- **Problème (confirmé par lecture de code)** : `DiagramPage.tsx`
  n'accepte aujourd'hui qu'une sélection de classe **unique**
  (`selectedClass: string | null`) côté positif, et une liste
  d'exclusion (`hiddenClasses`) côté négatif, toutes deux pilotées par
  `Sidebar.tsx`. Il n'existe pas de mode « sélection positive
  multi-classes » (n'afficher QUE les classes choisies, pas juste en
  exclure certaines) sur cette page.
- **Correctif** : **démarche interactive à mener avant conception** —
  pas de solution tranchée ici. Questions ouvertes : la sélection
  multi-classes remplace-t-elle `hiddenClasses` ou cohabite avec elle ?
  Le composant `Sidebar.tsx` change-t-il de forme (cases à cocher au
  lieu d'une sélection simple) sur toutes les pages ou seulement sur
  Diagramme ? Impact sur `NavigationPage.tsx` qui partage probablement
  la même Sidebar ?
- **Effort** : indéterminé avant les décisions ci-dessus.
- **Fichiers** : à déterminer (`frontend/src/components/Sidebar.tsx`,
  `frontend/src/pages/DiagramPage.tsx`, `App.tsx` pour le state
  partagé).
- **Statut** : 🔲 à faire — démarche interactive à ouvrir avant
  conception.
