# Résumé — avancement du plan en cours

> Vue rapide, juste le tableau récapitulatif. Détail complet de chaque
> action (Problème/Correctif/Effort/Fichiers/Statut) : `plan-mark13.md`
> (préparé, à démarrer maintenant que Mark 12 est clos — ordre explicite
> de l'utilisateur, 2026-12-09 : « on termine 12 et après IHM avec le
> 13 »). Marks 1 à 12 sont tous clos et archivés dans `finished plan/`
> (`plan-mark1.md` à `plan-mark12.md`).
>
> Mark 13 est dédié au chantier IHM (« Affichage »), ouvert suite à
> l'audit UX complet du frontend (`doc/audit-ux-2026-12-09.md`, ~95
> points sur 9 zones) — reprend les actions à dominante IHM de Mark 12
> (sidebar, tri/filtre tableau, icônes œil, expand par défaut, palette
> de couleurs, regroupement par domaine, URL partageable) + 3 chantiers
> transverses issus de l'audit (état visible, socle de composants
> partagés, contrat d'erreur).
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

| # | Action | Statut |
|---|--------|--------|
| 1 | Notion de classe dérivée (héritage) | 🔲 à faire — démarche interactive différée, explicitement pas maintenant |
| 2 | Reconvertir Navbar en bandeau de recherche (zone de texte) | 🔲 à faire — reporté explicitement de Mark 13 action 11 (2026-12-10), une fois ses contrôles migrés vers la Sidebar |
| 3 | Configuration des colonnes visibles par classe (vue tableau) | 🔲 à faire — démarche interactive à ouvrir (ajoutée 2026-12-12) |
| 4 | Vision ergonomique IHM (passe de design globale) | 🔲 à faire — démarche interactive à ouvrir (ajoutée 2026-12-12) |
| 5 | Thread de vérification de connexion (reco/déco auto) | 🔲 à faire — démarche interactive à ouvrir (ajoutée 2026-12-12) |
| 6 | Remplacer Spec Kit par OpenSpec (convention projet) | 🔲 à faire — démarche interactive à ouvrir (ajoutée 2026-12-12) |

## Mark 13 — en cours (démarré 2026-12-09, par l'action 9 — décision explicite utilisateur)

| # | Action | Statut |
|---|--------|--------|
| 1 | Sidebar utilisable sur Diagramme + sélection multi-classes/objets | ✅ fait — tunnel 3 niveaux Layer/Module→Classes→Objets livré, 5 itérations de correctifs ; testeur-global vert, 6/6 e2e + build OK |
| 2 | Tri et filtrage des colonnes en vue tableau (Navigation) | ✅ fait — tri/filtre colonne livré via widget partagé de l'action 1, 2 itérations (correctifs : reset filtre fantôme au changement de classe + confirmation dirty sur la modale) ; testeur-global vert |
| 3 | Icônes œil de la Sidebar : incohérence meta-classe/layer vs classe | ✅ résolu par conception — absorbé dans la refonte de l'action 1, aucun dispatch séparé |
| 4 | Vue tableau (Navigation) : groupes dépliés par défaut | ✅ fait — absorbée et résolue par l'action 6 (voir action 6) |
| 5 | Palette de couleurs configurable pour les classes | 🔲 à faire |
| 6 | Modale/carte objet : grouper les attributs par domaine (« sub-card »), hiérarchie carte de groupe→sous-carte | ✅ fait — carte de groupe/sous-carte + encarts par domaine livrés, 2 itérations de correctifs ; testeur-global vert |
| 7 | État de la vue encodé dans l'URL (liens partageables) | ✅ fait — React Router + URLSearchParams pour tenant/tunnel/vue/tri-filtre, 4 itérations de correctifs (localStorage destructif, race condition colstate, garde premier montage) + itération 2 post-clôture (résolution par champ `hasUrlState`, booléens figés au montage via `useRef`) ; testeur-global vert |
| 8 | Rendre l'état actif visible (barre de contexte partagée) | ✅ fait — ContextBar livrée (props depuis App.tsx, aucune nouvelle source d'état), ouverture tunnel/reset via `forwardRef`/`useImperativeHandle` sur Sidebar, puces masquées sur Dashboard/Overview, 2 itérations (1 correctif) ; testeur-global vert |
| 9 | Socle de composants partagés (IHM) | ✅ fait — 3/3 groupes livrés, socle complet (voir plan-mark13.md) |
| 10 | Contrat d'erreur unifié | ✅ fait — ToastProvider à la racine, toasts locaux remplacés par `useToast()`, ~23 `.catch(() => {})` corrigés (Sidebar/NavigationPage/DiagramPage/OverviewPage/ConfigurationPage), distinction vide/échec via EmptyState/LoadingState ; testeur-global vert |
| 11 | Basculer la Navbar dans la Sidebar (rail d'icônes par page) | ✅ fait — rail Navigation/Dashboard/Diagramme/Overview + Configuration (gating admin) en bas, panneau Réglages (theme/tenant/RO-RW/vue/déconnexion), Navbar.tsx vidé mais conservé pour Mark 14 ; 4 itérations de correctifs ; testeur-global vert |
