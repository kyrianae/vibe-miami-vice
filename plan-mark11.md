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
- **Statut** : ✅ fait — ConfigurationPage.tsx étendu (demo_gemologie), specs 04/05 synchronisées, testeur/pessimiste/candide/testeur-global OK, 1 itération, validé 2026-12-07.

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
- **Correctif (tranché en démarche interactive, 2026-12-07)** :
  nouveau type d'attribut `"image-url-list"` dans `model/schema.json`
  (enum `attributes[].type`), au même rang que les types existants
  `string`/`select`/`csv`/`image` (ce dernier déjà pris : pointeur vers
  un fichier **uploadé** en `FileStorage` — sémantique différente, pas
  réutilisable pour une URL externe, d'où le nom distinct). Décisions :
  - **Stockage** : pas de nouvelle table, pas de clé hors schéma — même
    mécanisme que les attributs scalaires existants
    (`attribute`/`attribute_value.value_string`). Plusieurs URLs dans un
    seul attribut en réutilisant le champ `separator` déjà prévu par le
    schéma (aujourd'hui réservé à `csv`) : défaut `"\n"` si absent (pas
    `","`, une URL peut légitimement contenir une virgule), valeur
    stockée = URLs jointes par ce séparateur, éclatées côté lecture.
  - **Portée** : attribut de classe comme n'importe quel autre — défini
    une fois dans `model/<meta_class>.json`, porté par chaque objet de
    cette classe (ou d'une classe héritant du même attribut). Couvre
    « par classe ou classe parente » : la définition vit au niveau
    classe, la valeur réelle par objet (un objet peut avoir sa propre
    liste, ou laisser vide). Pas de liste partagée hors objet — cohérent
    avec le garde-fou config/objets (Mark6 action 4) : une liste
    "globale par classe" aurait nécessité une référence par nom, ce
    qu'on évite justement.
  - **Le type EST le flag** : pas de booléen séparé à côté — la seule
    présence de `type: "image-url-list"` sur un attribut suffit à
    déclencher le rendu galerie (même convention que `layer_map`/
    `cascade`, "sans objet pour les autres types").
  - **Affichage** : dans tous les cas dans la modale fiche objet
    (`NavigationPage.tsx`), quelle que soit la vue d'origine
    (tableau ou carte) — galerie de vignettes, une par URL, lien externe
    au clic. Pas d'affichage directement sur la carte/le tableau (hors
    scope, non demandé).
  - **Validation** : chaque URL doit commencer par `http://` ou
    `https://` (sanity minimale, pas de résolution/fetch serveur —
    aucun risque SSRF puisque le navigateur client charge l'image
    directement, jamais le backend). Pas de liste blanche de domaines
    pour l'instant (non demandé, pas de donnée sensible dans l'URL
    elle-même à ce stade) — à revoir si un futur usage l'exige.
- **Effort** : moyen — nouveau type d'attribut traversant schéma +
  validation backend (`routes_write.py`, même famille que le traitement
  `csv`) + rendu frontend (modale objet, `NavigationPage.tsx`) + mise à
  jour de `model/demo_gemologie.json` pour exposer un attribut
  `photos` de ce type sur `pierre` (consommant enfin
  `model/demo_gemologie.images.json`, qui devient alors la source du
  seed de données plutôt qu'un fichier mort).
- **Fichiers** : `model/schema.json`, `model/demo_gemologie.json`,
  `model/demo_gemologie.objects.json` (ajout des valeurs `photos` par
  pierre, dérivées de `.images.json`), `backend/routes/routes_write.py`
  (validation du nouveau type), `frontend/src/pages/NavigationPage.tsx`
  (rendu galerie dans la modale).
- **Statut** : 🔄 en cours — dispatché 2026-12-07, implémentation en cours.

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
