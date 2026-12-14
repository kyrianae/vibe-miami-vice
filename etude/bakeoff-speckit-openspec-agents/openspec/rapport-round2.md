# Bake-off méthodologique — piste OpenSpec, ROUND 2

Worktree : `.worktrees/bakeoff2-openspec`, branche `bakeoff2-openspec`. Spec
figée : `etude/bakeoff-speckit-openspec-agents/spec-navbar-recherche.md`
(reconvertir `Navbar.tsx` en bandeau de recherche client sur les objets déjà
chargés). Round relancé après remise en état de l'environnement ; contexte
round 1 (même piste) disponible dans `rapport.md` du même répertoire,
référencé ci-dessous pour comparaison.

## État trouvé au démarrage (réutilisation vs ré-init)

`openspec/` et `.claude/skills/openspec*` existaient déjà dans le worktree,
non committés (tentative précédente interrompue) :
- `openspec/config.yaml` (schéma `spec-driven`, config quasi vide,
  commentaires d'exemples uniquement) ;
- `openspec/changes/archive/.gitkeep`, `openspec/specs/.gitkeep` (aucun
  change ni spec existant) ;
- `.claude/skills/openspec*` : symlinks vers `.agents/skills/openspec*`
  (7 skills), mécanisme standard d'intégration Claude Code du CLI.

Vérifié sain via le CLI (`node-tools`, voir section suivante) :
`openspec status` → "No active changes", `openspec validate --all` →
"No items found to validate", aucune erreur. **Décision : réutilisation
telle quelle, pas de ré-init.** Aucune friction de permissions root/host
rencontrée cette fois (l'init avait déjà eu lieu avant que ce round ne
démarre) - seule l'installation du binaire CLI `openspec` restait à faire
dans le nouveau conteneur permanent `node-tools`.

## Outillage `node-tools` (nouveau depuis round 1)

Round 1 avait dû gérer un conteneur Docker jetable + des soucis de
permissions root sur le bind mount. Ce round utilise le service
docker-compose permanent `node-tools` (Node 22, monte tout le repo sous
`/work`). Essayé en priorité `docker compose exec -u $(id -u):$(id -g)
node-tools ...` comme suggéré - a échoué à l'installation globale du CLI
(`EACCES`, le volume nommé `node_tools_npm_global` était déjà root:root
suite à un usage antérieur d'un autre round/worktree partageant le même
volume). Repli immédiat : installation en root (`npm install -g
@fission-ai/openspec@latest`, 66 paquets, ~4s) puis
`chown -R $(id -u):$(id -g) /usr/local/lib/node_modules` - une seule fois,
puis toutes les commandes `openspec` ultérieures ont tourné sans souci en
utilisateur non-root (`-u $(id -u):$(id -g)`). Nettement plus léger que le
round 1 (pas de conteneur jetable à gérer à chaque appel, pas de
réinstallation répétée) : le point de friction root/permissions s'est
réduit à une seule commande `chown`, pas un rituel après chaque opération
d'écriture comme au round 1.

`openspec --version` → 2.4.1. Toutes les commandes `openspec` de ce round
sont passées par
`docker compose exec -u $(id -u):$(id -g) -w /work/.worktrees/bakeoff2-openspec
node-tools sh -c "openspec ..."`.

## Déroulé réel (skills `openspec-propose` puis `openspec-apply-change`)

1. `openspec instructions create --json` → racine résolue
   (`/work/.worktrees/bakeoff2-openspec`, pas de store).
2. `openspec new change navbar-search` (schéma `spec-driven` par défaut).
3. `openspec status --change navbar-search --json` → ensemble requis = les 4
   artefacts (`proposal` → `specs`+`design` → `tasks`).
4. Avant de rédiger, lecture du code réel (pas seulement la spec figée) :
   `Navbar.tsx` (vide), `Sidebar.tsx` (877 lignes, tunnel narrowing
   layers/modules/classes), `App.tsx` (état levé, câblage `NavigationPage`),
   `NavigationPage.tsx` (3085 lignes - le memo `filtered`/`grouped` qui
   cause le bug, `selectedObjectId` qui ne fait QUE surligner une ligne déjà
   rendue, aucune "fiche" séparée), `types.ts` (`ObjectSummary` sans nom ni
   attributs - `ObjectDetail` requis pour le nom affiché/les attributs
   texte). Cette lecture a directement façonné `design.md` (section
   Decisions) plutôt que de deviner l'architecture.
5. Rédaction manuelle, un artefact à la fois, guidée par
   `openspec instructions <id> --change ... --json` :
   - `proposal.md` (Why/What Changes/Capabilities/Impact, bug de narrowing
     explicitement annoncé comme inclus dans le périmètre du change) ;
   - `specs/navbar-object-search/spec.md` (nouvelle capability, 6
     Requirements / 10 Scenarios, dont un couple de scénarios dédiés
     explicitement à "l'objet sélectionné reste visible malgré le
     narrowing") ;
   - `design.md` (Context/Goals-NonGoals/Decisions/Risks/Migration) -
     décisions clés documentées : lever `objects`/`detailCache` dans
     `App.tsx` (même pattern déjà en place pour `columnSort`/
     `columnFilters`, donc conforme à une convention existante du projet,
     pas une invention) ; "objets déjà chargés" interprété au pied de la
     lettre (pas de fetch forcé de tous les détails) ; extraction du
     `resolveDisplayName` dupliqué 3 fois en util partagé ; bypass ciblé du
     narrowing sur `selectedObjectId` plutôt qu'un reset global des
     filtres (alternative explicitement écartée et justifiée) ;
   - `tasks.md` (6 groupes, 10 tâches cochables, critère de vérification
     dans chaque case).
6. `openspec validate navbar-search --strict` → valide dès la première
   passe.
7. `openspec instructions apply --change navbar-search --json` → 10 tâches
   avec `sourcePath`/`line` exacts, implémentation tâche par tâche, case
   cochée après chaque tâche, `openspec status` re-vérifié à chaque étape.
   Progression finale : 10/10, état `all_done`.

## Implémentation (résumé technique, détails dans design.md)

- `frontend/src/objectDisplayName.ts` (nouveau) : extraction du
  `resolveDisplayName` dupliqué (`NavigationPage.tsx`/`DiagramPage.tsx`/
  `ObjectGraphExplorer.tsx`) - version retenue = la plus complète
  (`NavigationPage.tsx`, seule à respecter la visibilité conditionnelle de
  champ via `isFieldVisible`) ; les deux autres gagnent donc ce même
  respect au passage (différence seulement observable sur un attribut à
  visibilité conditionnelle masquée - jugé plus correct, documenté comme
  tel, pas une régression silencieuse).
- `frontend/src/App.tsx` : `objects`/`detailCache`/`objectsLoadFailed` et
  `loadObjects` levés depuis `NavigationPage.tsx` (même pattern que
  `columnSort`/`columnFilters` déjà en place dans ce fichier) ; `addToast`
  ajouté (nécessaire pour `loadObjects`, `ToastProvider` enveloppe déjà
  `<App/>`) ; câblage `<Navbar>` (`objects`/`detailCache`/
  `onSelectSearchResult` → bascule page Navigation + `setSelectedObjectId`).
- `frontend/src/pages/NavigationPage.tsx` : `objects`/`detailCache`/
  `setDetailCache`/`objectsLoadFailed`/`loadObjects` reçus en props (plus de
  `useState` local pour ces quatre) ; un appel direct `apiReadObjects()` +
  `setObjects` (après création rapide d'un objet via jointure) remplacé par
  `loadObjects()` ; **correctif du bug de narrowing** : le memo `filtered`
  inclut désormais un objet dès que `o.id === selectedObjectId`, en plus
  des conditions module/classe/layer existantes - `hiddenObjectIds` (autre
  mécanisme, consommé uniquement par `DiagramPage.tsx`) non touché.
- `frontend/src/components/Navbar.tsx` : réécriture complète - champ de
  recherche, fetch indépendant de `classes` (même convention déjà en place
  pour `Sidebar.tsx`/`NavigationPage.tsx`/`DiagramPage.tsx`, chacun le fait
  aussi de son côté), calcul des résultats (nom affiché résolu + attributs
  texte si détail déjà en cache, repli module/classe brut sinon - fidèle à
  "objets déjà chargés dans l'app"), limite 10, message "Aucun résultat",
  liste en `position: fixed` calculée en JS (même contrainte de clipping
  déjà documentée dans `styles.css` pour l'ex-`.navbar-dropdown-panel`),
  clic → callback unique qui bascule la page et sélectionne l'objet.
- `frontend/src/styles.css` : 5 classes CSS ajoutées
  (`.navbar-search`, `-input`, `-results`, `-result`, `-empty`).

Aucun changement de schéma, aucune route backend ajoutée - conforme au
périmètre figé. Observation annexe : une route backend `/api/search`
existe déjà (`apiSearch`, `frontend/src/api.ts`) mais n'est appelée nulle
part dans le frontend actuel (orpheline d'une ancienne `RecherchePage.tsx`
retirée) - non réutilisée ici car la spec figée exige explicitement une
recherche "100% côté client", ce qui exclut par construction un aller-retour
serveur même existant.

## Itérations de correction

Essentiellement zéro aller-retour sur le code applicatif lui-même :
- `openspec validate --strict` : valide dès la première passe.
- `tsc -b` : vérifié après chaque tâche (1 à 5), 0 erreur à chaque fois,
  aucune correction de type nécessaire après coup.
- `npm run build` (tsc + vite) : succès, avertissement pré-existant sur la
  taille du bundle (>500kB), sans rapport avec ce changement.

La seule itération réelle a eu lieu PENDANT la rédaction du harnais de
vérification (section suivante), pas dans le code livré : un premier essai
de recherche "employe" a renvoyé "Aucun résultat" alors que l'objet existait
bien - en creusant (log de debug temporaire, retiré ensuite), la cause
était une hypothèse de test erronée, pas un bug : l'objet en question avait
déjà son détail mis en cache par `NavigationPage.tsx` (chargement non
narrowé au tout premier rendu, avant toute interaction), donc son nom
affiché résolu était "Alice Dupont" (attribut `nom`) et non "Employe" (son
nom de classe) - corrigé en cherchant "dupont" à la place, ce qui a
d'ailleurs donné un test plus pertinent (couvre le "match sur attribut
texte", pas seulement le repli nom de classe).

## Vérification (tâches 6.1/6.2/6.3 de tasks.md)

### 6.3 — build

`npm run build` exécuté via `docker compose exec node-tools` dans
`frontend/` : succès, `tsc -b && vite build`, 926 modules transformés.

### 6.1/6.2 — test d'intégration réel contre le bug de narrowing Sidebar

**C'est le point d'attention explicite de ce round 2** (bug réel trouvé par
la piste "agents seuls" au round 1, PAS testé par OpenSpec au round 1 car
son propre harnais isolé ne montait pas le vrai `Sidebar.tsx`). Contrairement
au round 1 (harnais isolé : seul `Navbar.tsx` monté avec des props figées),
ce round monte les **trois vrais composants ensemble**
(`Sidebar.tsx`/`NavigationPage.tsx`/`Navbar.tsx`, imports réels des
fichiers source, câblés exactement comme `App.tsx` le fait), pour couvrir
réellement l'interaction demandée.

Démarche :
- Harnais jetable (`frontend/src/navbar-search-harness-entry.tsx` +
  `frontend/navbar-search-harness.html`) : état React local reproduisant le
  sous-ensemble pertinent d'`App.tsx` (axis/selectedLayers/selectedModules/
  selectedClasses/hiddenObjectIds/selectedObjectId/objects/detailCache),
  `window.fetch` mocké en mémoire (fixtures `/api/read/class`,
  `/api/read/objects`, `/api/count/objects`, `/api/config/default_layers`,
  `/api/read/object/<id>`) - aucun backend ni Keycloak réel nécessaire
  (ces trois composants ne consomment que des props + ces routes de
  lecture).
- Serveur `vite --port 5199/5200 --host 0.0.0.0` lancé en tâche de fond dans
  `node-tools` (même réseau docker-compose `miami-vice_default`, résolution
  DNS `node-tools` depuis les autres conteneurs du projet - aucun port hôte
  exposé, aucun changement du compose principal).
- Navigateur réel piloté depuis un conteneur officiel
  `mcr.microsoft.com/playwright:v1.49.0-jammy` (`docker run --network
  miami-vice_default`), script Playwright (`e2e.mjs`) exécuté dedans.
- `vite.config.ts` temporairement modifié (`server.allowedHosts: true`,
  nécessaire car Vite 6 bloque par défaut les requêtes dont le `Host` ne
  correspond pas - ici `node-tools:5200` depuis le conteneur Playwright) -
  **reverté immédiatement après le test** (`git checkout --
  frontend/vite.config.ts`, confirmé par `git status` propre ensuite).

Scénario exécuté et résultat (transcript JSON complet disponible, résumé
ci-dessous) :
1. Précondition (aucun narrowing) : les 3 objets fixture (Routeur, Switch,
   Employe - modules `reseau`/`reseau`/`rh`) visibles dans Navigation. ✅
2. Survol du rail Sidebar (`:hover` CSS réel) → panneau Filtres révélé →
   clic sur l'épingle (`aria-label="Afficher le panneau de filtres"`) pour
   le verrouiller ouvert. ✅
3. Coché la case "reseau" (niveau 1 du tunnel, axe module) →
   `selectedModules = {'reseau'}`. **Vérifié : l'objet "Employe" (module
   `rh`) disparaît bien de la vue Navigation** - confirme que le bug se
   reproduit (précondition du bug). ✅
4. Saisi "dupont" dans le champ de recherche Navbar → dropdown affiche
   exactement 1 résultat, libellé "Alice Dupont" (match sur l'attribut
   texte `nom` de l'objet exclu par le narrowing, PAS sur son nom de
   classe). ✅
5. Clic sur ce résultat → `onSelectSearchResult(3)` → bascule page
   Navigation (déjà active) + `setSelectedObjectId(3)`.
6. **Vérifié en inspectant le DOM réel
   (`document.querySelectorAll('tr')`) : la ligne de l'objet id 3
   réapparaît dans le tableau Navigation, malgré le narrowing `reseau`
   toujours actif, AVEC le style inline exact de surlignage de sélection
   (`background: rgba(97, 175, 239, 0.12)`)** - confirmation directe, en
   navigateur réel, que le correctif (tâche 3, bypass du narrowing sur
   `selectedObjectId` dans le memo `filtered`) fonctionne. ✅
7. Saisie sans correspondance ("zzznothing") → message "Aucun résultat"
   affiché. ✅

Aucune erreur console/page pendant tout le parcours. Complété par un
script Node autonome (`check.mjs`, logique de matching reproduite à
l'identique de `Navbar.tsx`) pour les scénarios que la fixture du harnais
navigateur ne couvrait pas facilement (repli module/classe quand le détail
n'est PAS encore en cache - dans le harnais, le détail de l'objet 3 avait
déjà été chargé par le premier rendu non narrowé de `NavigationPage.tsx`
avant même l'interaction de narrowing, donc ce chemin précis n'était pas
observable tel quel en navigateur sans un montage pré-narrowé plus
complexe) : 5/5 assertions passées (nom affiché, attribut texte, aucun
résultat, repli module/classe, cap à 10).

Fichiers du harnais (`navbar-search-harness-entry.tsx`,
`navbar-search-harness.html`) supprimés après vérification, jamais
committés - hors périmètre de la spec figée, comme au round 1.

## Observations sur le rapport cérémonie/valeur

- **La cérémonie OpenSpec a été rentable précisément sur le point que ce
  round visait à vérifier.** La capability `navbar-object-search` dans
  `specs/` a deux scénarios DÉDIÉS, écrits avant tout code, au narrowing
  Sidebar ("Search result outside the current narrowing" / "Narrowing
  still applies to everything else"). `design.md` documente explicitement
  la décision de bypass ciblé vs reset global AVEC l'alternative écartée et
  pourquoi - cette décision a ensuite guidé l'implémentation et le test
  sans aucune hésitation ni rework. Le bug trouvé par la piste "agents
  seuls" au round 1 (que l'auto-évaluation OpenSpec du round 1 avait
  justement manqué, harnais isolé) est ici anticipé DANS la planification,
  pas découvert après coup en test.
- **Lecture du code réel avant rédaction, pas seulement la spec figée,
  a été le facteur décisif** - sans lire `NavigationPage.tsx` (le memo
  `filtered`, le fait que `selectedObjectId` ne fait que surligner une ligne
  déjà rendue), la proposition aurait pu rester vague ("corriger le bug de
  visibilité") sans que `design.md`/`tasks.md` ne pointent le fix exact
  (memo + ligne). OpenSpec structure OÙ écrire cette analyse (design.md),
  mais ne la fait pas à la place de l'agent - la qualité du change dépend
  entièrement de cette étape de lecture, non automatisée par le CLI.
- **Outillage `node-tools` net plus léger que le conteneur Docker jetable
  du round 1** pour la partie CLI OpenSpec elle-même (un seul `chown`
  contre un rituel répété) - mais le test d'intégration réel (ce round) a
  quand même nécessité de sortir de `node-tools` (pas de navigateur
  installable proprement dessus pour cette tâche) vers un second conteneur
  Playwright officiel sur le même réseau docker-compose - friction
  comparable à celle déjà documentée par le round 1 et par les tests e2e
  existants du projet eux-mêmes (`playwright.config.ts`, commentaire sur
  l'incompatibilité Alpine/Playwright).
- **Rester honnête sur ce qui a réellement tourné a eu un coût réel en
  temps** (plusieurs itérations de debug pour comprendre pourquoi "employe"
  ne matchait pas, avant de réaliser que c'était une hypothèse de fixture
  erronée et non un bug) - mais a aussi produit une preuve nettement plus
  solide que ce qu'une simple relecture statique aurait donné : le bug de
  narrowing a été RÉELLEMENT reproduit puis RÉELLEMENT corrigé en
  navigateur, pas seulement raisonné sur le papier.

## Commit

Commit final sur `bakeoff2-openspec`, message précisant "bake-off round 2
OpenSpec".
