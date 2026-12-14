# Spec figée — bake-off Spec Kit vs OpenSpec vs agents seuls

Même énoncé donné identiquement aux 3 pistes (Mark14 action 2, "Reconvertir
Navbar en bandeau de recherche"). Base de départ : tag `mark14-bakeoff-start`
(commit `4359c34`), une seule fois cloné en 3 worktrees isolés.

## Demande

`frontend/src/components/Navbar.tsx` est aujourd'hui vide de contenu
fonctionnel (ses anciens contrôles — thème, tenant, RO/RW, vue carte/
tableau, déconnexion — ont été migrés dans le panneau Réglages de la
Sidebar, Mark13 action 11). Le reconvertir en bandeau de recherche :

- Une zone de texte dans la Navbar.
- Recherche 100% côté client, sur les objets déjà chargés dans l'app
  (périmètre RBAC/tenant courant — pas de nouvelle route backend).
- Recherche insensible à la casse, sous-chaîne (substring match), sur le
  nom affiché de l'objet ET sur la valeur de ses attributs texte.
- Résultats affichés dans une liste déroulante sous la zone de texte
  (limiter à ~10 résultats).
- Clic sur un résultat : sélectionne l'objet (ouvre sa fiche, comme un
  clic normal dans la vue Navigation).
- Aucun résultat → message "Aucun résultat".
- Pas de changement de schéma, pas de nouvelle route backend.

## Contrainte de fidélité au bake-off

Implémenter CE périmètre exact, ni plus ni moins — ne pas improviser
d'extension (pas de raccourci clavier, pas de recherche fuzzy, pas de
historique de recherche) même si ça semblerait une bonne idée : le but
est de comparer 3 méthodologies sur un périmètre identique, pas de
produire la meilleure version possible de la fonctionnalité.

## Critères de "terminé" (pour comparer équitablement)

- Un test (manuel ou automatisé) confirmant que taper du texte dans la
  zone de recherche de la Navbar affiche bien des résultats pertinents
  et qu'un clic dessus sélectionne l'objet.
- Un commit final sur la branche de la piste concernée.
- Un rapport texte (voir `rapport.md` dans le sous-répertoire de chaque
  piste) : temps réel écoulé, nombre d'itérations/allers-retours de
  correction, nombre de tokens consommés, et tout point notable sur le
  déroulé de la méthodologie elle-même (pas seulement le résultat).
