# Quickstart: Vérifier la recherche Navbar

## Prérequis

- Environnement de dev lancé (voir `doc/dev-workflow.md` du repo), ou
  simplement `cd frontend && npm run dev` si un backend compatible tourne
  déjà (local ou via `docker compose`).
- Au moins un objet existant dans le périmètre RBAC/tenant courant, avec
  un nom affiché ou un attribut texte connu (ex. un objet `pierre` ou
  `gisement` du modèle de démo déjà en place, cf. `files/_class_icon_cache/`).

## Scénario 1 — Résultat trouvé par nom affiché

1. Ouvrir l'application, se connecter normalement.
2. Dans le champ de recherche de la Navbar (bandeau du haut), taper une
   sous-chaîne (n'importe quelle casse) présente dans le nom affiché
   d'un objet connu.
3. **Attendu**: une liste déroulante apparaît sous le champ, avec cet
   objet dedans (≤10 résultats au total si plusieurs correspondent).
4. Cliquer sur le résultat.
5. **Attendu**: l'objet est sélectionné (même effet qu'un clic simple sur
   sa ligne/carte dans la vue Navigation — pas d'ouverture de modale
   d'édition).

## Scénario 2 — Résultat trouvé par attribut texte

1. Identifier un objet dont le nom affiché NE contient PAS un mot connu,
   mais dont un attribut texte (ex. une description) le contient.
2. Taper ce mot dans le champ de recherche.
3. **Attendu**: l'objet apparaît quand même dans les résultats.

## Scénario 3 — Aucun résultat

1. Taper une chaîne qui ne correspond à aucun objet (ex. "zzzzznotfound").
2. **Attendu**: le message "Aucun résultat" s'affiche, pas de liste vide
   silencieuse.

## Scénario 4 — Champ vide

1. Effacer le champ de recherche.
2. **Attendu**: ni liste, ni message "Aucun résultat" ne reste affiché.

## Vérification réseau (SC-003)

1. Ouvrir l'onglet Réseau des devtools navigateur.
2. Taper plusieurs caractères successifs dans le champ de recherche.
3. **Attendu**: aucune nouvelle requête HTTP n'est déclenchée par la
   frappe elle-même (seul le chargement initial au montage / changement
   de tenant de travail génère des requêtes `apiReadObjects`/
   `apiReadClasses`/`apiReadObject`).

## Vérification de type (non-régression)

Depuis `frontend/`, exécuter le compilateur TypeScript en mode projet
(`tsc -b` ou équivalent déjà configuré dans ce repo) et confirmer
l'absence de nouvelle erreur de type introduite par `Navbar.tsx`/`App.tsx`.
