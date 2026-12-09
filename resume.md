# Résumé — avancement du plan en cours

> Vue rapide, juste le tableau récapitulatif. Détail complet de chaque
> action (Problème/Correctif/Effort/Fichiers/Statut) : `plan-mark12.md`
> (en cours) et `plan-mark13.md` (préparé, à démarrer une fois Mark 12
> clos — ordre explicite de l'utilisateur, 2026-12-09 : « on termine 12
> et après IHM avec le 13 »). Marks 1 à 11 sont tous clos et archivés
> dans `finished plan/` (`plan-mark1.md` à `plan-mark11.md`).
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

## Mark 12 — en cours

| # | Action | Statut |
|---|--------|--------|
| 1 | Renommer « meta_class » en « module » (vocabulaire + code + DB) | 🔄 en cours |

## Mark 14 — préparé (reporté de Mark 12 action 1)

| # | Action | Statut |
|---|--------|--------|
| 1 | Notion de classe dérivée (héritage) | 🔲 à faire — démarche interactive différée, explicitement pas maintenant |

## Mark 13 — préparé, démarre après clôture de Mark 12

| # | Action | Statut |
|---|--------|--------|
| 1 | Sidebar utilisable sur Diagramme + sélection multi-classes/objets | 🔲 à faire — démarche interactive à ouvrir |
| 2 | Tri et filtrage des colonnes en vue tableau (Navigation) | 🔲 à faire |
| 3 | Icônes œil de la Sidebar : incohérence meta-classe/layer vs classe | 🔲 à faire — démarche interactive à ouvrir (groupée avec l'action 1) |
| 4 | Vue tableau (Navigation) : groupes dépliés par défaut | 🔲 à faire |
| 5 | Palette de couleurs configurable pour les classes | 🔲 à faire |
| 6 | Modale/carte objet : grouper les attributs par domaine (« sub-card ») | 🔲 à faire |
| 7 | État de la vue encodé dans l'URL (liens partageables) | 🔲 à faire — démarche interactive à ouvrir |
| 8 | Rendre l'état actif visible (barre de contexte partagée) | 🔲 à faire — démarche interactive à ouvrir, lié à l'action 7 |
| 9 | Socle de composants partagés (IHM) | 🔲 à faire — à coordonner avec 1/2/6 |
| 10 | Contrat d'erreur unifié | 🔲 à faire — après l'action 9 (toast partagé) |
