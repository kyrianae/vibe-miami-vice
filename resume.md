# Résumé — avancement du plan en cours

> Vue rapide, juste le tableau récapitulatif. Détail complet de chaque
> action (Problème/Correctif/Effort/Fichiers/Statut) : `plan-mark6.md`.
> Mark 4 est clos (`finished plan/plan-mark4.md`, section "## Clôture
> de Mark 4"). **Mark 5 est fonctionnellement terminé** (19/19 actions
> ✅ fait, voir `plan-mark5.md`) **mais sa clôture formelle est
> volontairement différée** — l'utilisateur a explicitement demandé de
> ne pas la déclencher maintenant (« on fermera mark 5 », 2026-12-03).
> Pas de section "## Clôture de Mark 5" ni de déplacement vers
> `finished plan/` tant que non demandé.
>
> **Convention Speckit (pilote depuis 2026-12-04)** : une action pilotée
> via [GitHub Spec Kit](https://github.com/github/spec-kit)
> (`specs/<feature>/`, voir `.specify/memory/constitution.md`) affiche
> ici l'avancement réel de son `tasks.md` (X/Y tâches cochées), pas
> seulement un statut générique "conçu"/"en cours" — tant que la revue
> testeur/pessimiste/candide n'a pas rendu son verdict, le statut reste
> qualifié d'« implémenté, en attente de revue », jamais « fait ».

| # | Action | Statut |
|---|--------|--------|
| 1 | Dashboard Grafana reprenant le contenu d'Overview | ✅ fait |
| 2 | ConfigurationPage.tsx : retrait du titre de page redondant | ✅ fait |
| 3 | Résorption de la dette documentaire | ✅ fait — 9 features manquantes ajoutées au catalogue/roadmap, 1 lien mort corrigé (05-frontend.md), 1 gap API documenté comme point ouvert reporté (route `/related` absente de 04-api-backend.md) |
| 4 | Configuration en DB complètement séparée des objets (principe, pas de tag config/business/both) | ✅ conçu — principe établi (tables dédiées, même pattern que service_token/ingestion_binding), pas de dispatch, aucun cas d'usage concret aujourd'hui |
| 5 | Container « requester » — centralisation des requêtes datasources + buffering | ✅ fait — pilote Speckit (`specs/001-datasource-requester/`), 2 itérations (concurrence réellement inatteignable avec gunicorn sync, corrigée en gthread), 18/18 tests requester + 344/344 backend |
| 6 | Tracing bout-en-bout élargi : appels internes + identité par client frontend | ✅ fait |
| 7 | Sélecteur de classes cibles (joint-1-1/joint-1-n/datasource) : modale à double liste | ✅ fait |
| 8 | Fusion Affichage → Navigation, retrait de la sidebar à facettes | ✅ fait — 2 itérations (fusion + suppression AffichagePage.tsx/DynamicSidebar.tsx + sync specs ; puis garde-fou MAX_OBJECTS=300 + loadingIds + correction specs §6.20), testeur-global OK |
| 9 | Intégration Recherche dans Navigation (filtre layer/classe/recherche), sidebar élargie | ✅ fait — RecherchePage.tsx retirée (Navbar/App.tsx/types.ts), champ recherche client-side dans NavigationPage.tsx (filtre sur objets déjà chargés, pas de nouvel appel réseau), sidebar 260→320px, specs synchronisées, testeur-global OK |
