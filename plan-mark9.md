# Plan d'action — Mark 9 — suite des corrections et évolutions de miami-vice

> Mark 8 est clos (`plan-mark8.md`, section "## Clôture de Mark 8", 1/1
> action). Mark 9 démarre avec une demande utilisateur distincte,
> indépendante du fil sécurité de Mark 7/8.

## 1. [Nouvelle fonctionnalité] Onglet « Démo » dans Configuration : seed de données de démonstration en un clic

> Demande utilisateur (2026-12-06) : « dans configuration ajoute un
> onglet demo avec quelques boutons qui vont ajouter des données de
> démonstration, comme il y a eu dans les anciens plans ». Investigation
> faite avant conception : `model/demo_vin.json`/`model/demo_kafka.json`
> existent déjà (`finished plan/plan-mark4.md` action 3) mais ne portent
> **que** le schéma (classes/attributs) — aucune donnée d'objet n'a
> jamais été seedée automatiquement par le passé ; les objets visibles
> sur les anciennes captures d'écran de démo (`tools/screenshot_demo.py`)
> étaient créés manuellement. C'est donc une fonctionnalité réellement
> nouvelle, pas la simple remise en service de quelque chose
> d'existant. Démarche interactive menée en conversation, 3 points
> tranchés avant d'écrire cette action.

- **Problème** : pas de moyen rapide de repeupler une instance avec des
  données de démonstration représentatives — nécessite aujourd'hui de
  créer les objets un par un à la main via Navigation.
- **Correctif (tranché)** :
  - **Un bouton par modèle de démo existant** (tranché) : réutilise
    `demo_vin`/`demo_kafka` (schémas déjà présents) — pas un bouton
    générique « tout seeder », un bouton par scénario.
  - **Idempotent** (tranché) : cliquer plusieurs fois ne crée pas de
    doublons — vérification de l'existant par un attribut stable
    (ex. `nom`) avant création de chaque objet, skip si déjà présent.
  - **Global-admin uniquement** (tranché) : même traitement que les
    autres onglets avancés de Configuration (Token/Ingestion/Rôle),
    cohérent avec le verrouillage auth de Mark 8.
  - **Stockage des données d'objets à créer** : **PAS** ajouté comme
    nouvelle clé dans `model/demo_vin.json`/`model/demo_kafka.json`
    eux-mêmes — `model/schema.json` a `additionalProperties: false` au
    niveau racine, une nouvelle clé y casserait la validation JSON
    Schema au chargement par `/api/init`. Nouveau fichier **séparé** par
    modèle (ex. `model/demo_vin.objects.json`, `model/
    demo_kafka.objects.json`), non validé par `model/schema.json` (pas
    chargé par `/api/init`), lu uniquement par le nouvel endpoint de
    seed ci-dessous. Garde une séparation nette schéma/données, cohérente
    avec l'esprit de l'action 4 de `plan-mark6.md` (configuration
    séparée des objets, même principe appliqué ici à "données de
    démo" vs "définition de classe").
  - **Nouveau endpoint backend** (ex. `POST /api/admin/seed_demo/
    <meta_class>`, Blueprint à déterminer — probablement `routes_admin.py`,
    déjà le blueprint des opérations d'administration type
    purge/sweep) : lit `model/<meta_class>.objects.json`, pour chaque
    objet défini vérifie son existence (attribut stable) puis crée via
    la même logique que `routes_write.py` (réutilisée, pas dupliquée) si
    absent. Réponse JSON : objets créés vs déjà présents (skip), pour
    affichage d'un résumé côté IHM après clic.
  - **Prérequis non géré par cette action** : le schéma du modèle de
    démo (`demo_vin`/`demo_kafka`) doit déjà être chargé (`/api/init` ou
    onglet Modèle) avant de pouvoir seeder ses objets — le bouton ne
    déclenche pas automatiquement le chargement du schéma, seulement la
    création des objets. Si la classe n'existe pas encore, l'endpoint
    retourne une erreur claire (pas un crash), à afficher dans le résumé.
- **Effort** : moyen — nouveau fichier de données par modèle de démo
  (à rédiger, pas juste du code), nouvel endpoint réutilisant la logique
  d'écriture existante, nouvel onglet IHM simple (liste de boutons +
  résumé de résultat).
- **Fichiers** : `model/demo_vin.objects.json` (nouveau),
  `model/demo_kafka.objects.json` (nouveau), `backend/routes/
  routes_admin.py` (nouvel endpoint seed, réutilisant la logique de
  `routes_write.py`), `frontend/src/pages/ConfigurationPage.tsx`
  (nouvel onglet « Démo », gating global-admin), `frontend/src/api.ts`
  (fonction d'appel du nouvel endpoint), `specifications/04-api-backend.md`
  (nouvel endpoint), `specifications/05-frontend.md` (nouvel onglet).
- **Statut** : ✅ conçu, prêt à implémenter — plus de point ouvert.
