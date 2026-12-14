# Spec figée — bake-off 2 : vues de colonnes par classe (Mark14 action 3)

Même énoncé donné identiquement aux 3 pistes. Base de départ : un nouveau
tag depuis master (après merge de l'action 2), cloné en 3 worktrees
isolés, même protocole que le bake-off Navbar recherche.

## Demande

En vue tableau (`NavigationPage.tsx`), pour une classe donnée, permettre
de choisir quelles colonnes (attributs) sont visibles, dans quel ordre,
et de sauvegarder cette configuration sous forme de **vue nommée**,
réutilisable.

## Modèle de données

- Stockage **en base** (pas en `model/schema.json`, pas en localStorage
  frontend) — persistant, partagé entre utilisateurs/sessions.
- Une **vue** = un ensemble nommé de colonnes visibles + leur ordre,
  associé à un (module, classe) donnés.
- Une vue **"Défaut"** existe toujours implicitement, sans être stockée :
  toutes les colonnes de la classe, dans l'ordre du schéma, toutes
  visibles — comportement actuel inchangé si aucune vue personnalisée
  n'est sélectionnée/créée.
- Un utilisateur peut, à partir de l'état courant de la vue tableau
  (colonnes actuellement affichées + leur ordre), sauvegarder cet état
  sous un nouveau nom de vue. Les vues nommées existantes pour une classe
  sont sélectionnables (ex. menu déroulant) pour basculer l'affichage.
- **Aucune route/table nouvelle n'existe encore** — à concevoir (nouvelle
  table SQL ou nouveau mécanisme de config, au choix de l'implémentation,
  cohérent avec les conventions déjà en place dans le projet, ex.
  `app_config`/table `class` existante).

## Droits

- **Aucune restriction de rôle** : n'importe qui consultant la vue
  tableau peut créer/sélectionner/modifier une vue de colonnes (RO/RW
  n'intervient pas ici, ce n'est pas une donnée métier).

## Afficher/masquer + réordonnancement

- Les deux sont dans le périmètre : cocher/décocher une colonne pour la
  montrer/cacher, ET pouvoir changer son ordre d'affichage (mécanisme UI
  au choix de l'implémentation — drag-and-drop, boutons haut/bas, etc. —
  pas imposé, seul le comportement final compte : l'ordre choisi est
  sauvegardé dans la vue nommée).

## Interaction avec le tri/filtre de colonne (Mark13 action 2, déjà livré)

- **Masquer une colonne réinitialise son tri/filtre actif** (si cette
  colonne était triée ou filtrée au moment où on la masque, cet état est
  perdu, pas juste caché) — cohérent avec "un état invisible actif ne
  doit pas surprendre au retour".

## Contrainte de fidélité au bake-off

Implémenter CE périmètre exact, ni plus ni moins — pas de partage de vue
entre utilisateurs au-delà du stockage partagé déjà prévu (pas de notion
"vue privée vs publique", toutes les vues nommées sont visibles par tous
dès qu'elles existent), pas de suppression/renommage de vue à inventer si
non mentionné ci-dessus (une vue créée reste telle quelle — suppression
possible si ça semble trivial, mais ne pas construire une UI de gestion
de vues disproportionnée par rapport au besoin).

## Critères de "terminé"

- Un test (manuel ou automatisé) confirmant : masquer/réordonner des
  colonnes, sauvegarder sous un nom, recharger/sélectionner "Défaut" vs
  la vue nommée bascule bien l'affichage, masquer une colonne triée/
  filtrée réinitialise bien son état.
- Un commit final sur la branche de la piste concernée.
- Un rapport (`rapport.md` dans le sous-répertoire de chaque piste sous
  `etude/bakeoff-colonnes-vues/`) : temps réel écoulé, itérations,
  tokens consommés, observations méthodologiques.
