# Résumé — avancement du plan en cours

> Vue rapide, juste le tableau récapitulatif. Détail complet de chaque
> action (Problème/Correctif/Effort/Fichiers/Statut) : `plan-mark14.md`
> (plan actif). Mark 13 est clos et archivé dans `finished plan/`
> (`plan-mark13.md`) — toutes ses 11 actions terminées (2026-12-12).
> Marks 1 à 13 sont tous clos et archivés dans `finished plan/`
> (`plan-mark1.md` à `plan-mark13.md`).
>
> **Convention Speckit (pilote depuis 2026-12-04)** : une action pilotée
> via [GitHub Spec Kit](https://github.com/github/spec-kit)
> (`specs/<feature>/`, voir `.specify/memory/constitution.md`) affiche
> ici l'avancement réel de son `tasks.md` (X/Y tâches cochées), pas
> seulement un statut générique "conçu"/"en cours" — tant que la revue
> testeur/pessimiste/candide n'a pas rendu son verdict, le statut reste
> qualifié d'« implémenté, en attente de revue », jamais « fait ». Voir
> aussi la règle 1bis de `.claude/agents/orchestrateur.md` : Speckit +
> agents seulement si forme structurellement nouvelle ET ship en prod —
> sinon agents seuls.

## Mark 14 — préparé (reporté de Mark 12 action 1 + Mark 13 action 11)

> Colonnes ajoutées 2026-12-12 : **Complexité** aligne l'échelle Effort
> du plan (faible/moyen/élevé, détail dans `plan-mark14.md`) sur les 3
> paliers de revue croisée de l'orchestrateur (`.claude/agents/
> orchestrateur.md` étape 3) — un seul vocabulaire au lieu de deux :
> **Minimal** (≈ faible effort → testeur seul), **Réduit** (≈ effort
> moyen → testeur + 1 analyste combiné), **Normal** (≈ effort élevé →
> trio testeur/pessimiste/candide complet). Le palier réel reste jugé
> par l'orchestrateur au dispatch (étape 1, cadrage) si le résumé du
> worker révèle une complexité différente de ce qui est noté ici.
> **Risque** (2e critère ajouté 2026-12-12) : évalue le danger de
> régression/l'ampleur des dégâts possibles si le correctif est mal
> exécuté — pas la même chose que la Complexité (une tâche simple peut
> toucher un point très sensible, et inversement). Complexité et Risque
> des actions encore en démarche interactive sont des ESTIMATIONS avant
> cadrage, à confirmer une fois le périmètre réellement connu — pas des
> valeurs figées. **Commentaire** regroupe démarche interactive (DI,
> oui/non/partiel) et dépendances sur une autre action du même plan.

| # | Action | Statut | Complexité | Risque | Commentaire |
|---|--------|--------|------------|--------|-------------|
| 1 | Notion de classe dérivée (héritage) | 🔲 à faire — découpée en 6 sous-tâches (1a prête ; 1b/1c/1d attendent 1a ; 1e attend 1a/1c ; 1f : DI à ouvrir) | Normal (global) — détail : 1a Réduit, 1b/1d Normal, 1c Réduit, 1e Minimal, 1f Normal/Élevé | **Élevé** — 1b/1d/1f touchent le cœur de lecture/écriture et le tunnel Sidebar déjà fragile (5+ itérations en Mark 13) ; 1f comparable au renommage meta_class→module (4 passes nécessaires) | DI partielle (1a-1e actées, 1f à ouvrir). Dépendances : 1b/1c/1d → 1a ; 1e → 1a+1c ; 1f ordre vs 1a-1d à confirmer |
| 2 | Reconvertir Navbar en bandeau de recherche (zone de texte) | ✅ fait (2026-12-14, commit `ee7a5f1`) — livrée via bake-off Spec Kit/OpenSpec/agents seuls, implémentation Spec Kit retenue (test e2e permanent, vérification la plus complète) | Réduit (confirmé) | Faible — confirmé, aucune régression sur la suite e2e existante | Livrée via `etude/bakeoff-speckit-openspec-agents/comparaison-round2.md` ; 3 implémentations alternatives conservées sur branches `bakeoff*` |
| 3 | Configuration des colonnes visibles par classe (vue tableau) | ✅ fait (2026-12-15) — livrée via bake-off, implémentation OpenSpec retenue (vraie FK class_id, moins chère, vérif SQL réelle) | Réduit (confirmé) | Faible — confirmé, 407/408 suite backend (1 échec préexistant sans lien) | Livrée via `etude/bakeoff-colonnes-vues/comparaison.md` ; 3 implémentations alternatives conservées sur branches `bakeoff-colonnes-*` |
| 4 | Vision ergonomique IHM (passe de design globale) | 🔲 à faire (ajoutée 2026-12-12) | Indéterminé (c'est un cadrage, pas une implémentation — produira ses propres actions à évaluer ensuite) | Faible pour la démarche elle-même (pur cadrage, aucun code) — risque réel reporté sur les actions qu'elle produira | DI oui. Aucune dépendance connue, peut produire de nouvelles actions |
| 5 | Thread de vérification de connexion (reco/déco auto) | 🔲 à faire (ajoutée 2026-12-12) | Réduit si polling sur le mécanisme d'auth existant, Normal si architecture type WebSocket | Moyen — touche l'auth/session globale (`App.tsx`/`api.ts`), un bug peut provoquer des déconnexions intempestives même avec un code change réduit | DI oui. Aucune dépendance |
| 6 | Remplacer Spec Kit par OpenSpec (convention projet) | 🔲 à faire — méthode actée (bake-off réversible) (ajoutée 2026-12-12) | Réduit | Faible — convention/outillage seulement, aucun code applicatif touché, bake-off explicitement réversible avant toute décision | DI partielle (métrique/méthode actées, fonction de test + devenir historique Spec Kit à définir). Aucune dépendance |
| 7 | Supprimer le cache disque des icônes de classe (SVG à la volée) | ✅ fait (2026-12-12) | Minimal | Faible — retrait pur dans un seul fichier, comportement observable inchangé | DI non, prête. Aucune dépendance |
| 8 | Ajouter des hooks (type à clarifier) | 🔲 à faire (ajoutée 2026-12-12) | Indéterminé (dépend du type retenu) | Indéterminé — Claude Code hooks mal réglés peuvent bloquer des actions légitimes (risque Moyen), hooks React/git plutôt Faible | DI oui. Chevauchement possible avec 6/9 |
| 9 | Définition de workflow configurant des contraintes | 🔲 à faire (ajoutée 2026-12-12) | Indéterminé (dépend du périmètre retenu) | Indéterminé — dépend fortement de ce que "contraintes" couvre réellement | DI oui. Chevauchement possible avec 6/8 |
| 10 | Gestion/affichage de l'historique des valeurs d'attribut | 🔲 à faire (ajoutée 2026-12-12) | Réduit (estimé) | Faible — lecture seule, additive, aucun chemin d'écriture touché, RBAC réutilise un pattern déjà établi | DI oui. Aucune dépendance |

