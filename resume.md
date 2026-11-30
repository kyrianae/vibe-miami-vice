# Résumé — avancement du plan en cours

> Vue rapide, juste le tableau récapitulatif. Détail complet de chaque
> action (Problème/Correctif/Effort/Fichiers/Statut) : `plan-mark4.md`
> pour Mark 4 (en clôture), `plan-mark5.md` pour Mark 5 (démarré en
> avance pendant que Mark 4 termine).

## Mark 4 — en clôture (items encore ouverts seulement, le reste est fait)

| # | Action | Statut |
|---|--------|--------|
| 5 | Révélation d'un secret (bouton œil) + permissions de visibilité | ✅ fait |
| 8 | Investiguer l'auto-expand de NavigationPage.tsx sur grosse meta-classe | ⏸️ en pause (question d'obsolescence vs Mark5 action 3, clarifiée mais point en attente) |
| 9 | Token de service Keycloak + chiffrement dédié export de secret | ✅ fait |

## Mark 5 — démarré

| # | Action | Statut |
|---|--------|--------|
| 1 | Page « Affichage » : vue tableau/carte | 🔷 conçu (détails rendu multi-classes à finaliser) |
| 2 | Configuration : groupements (domain) visibles dans les cartes | 🔷 conçu, dépend de l'action 1 |
| 3 | Sidebar dynamique (scope : page Affichage uniquement) | 🔷 conçu, 1 point ouvert (ET/OU entre dimensions) |
| 4 | Mini-graphe incrémental par objet (switch dans Diagramme) | 🔷 conçu, détails de rendu encore ouverts |
| 5 | Observabilité applicative : logs (Loki) + tracing (Tempo) | 🔷 conçu, détails d'intégration encore ouverts |
| 6 | ConfigurationPage.tsx : restructuration en onglets | 🔷 conçu, prêt à implémenter |
| 7 | Monitoring applicatif (onglet Configuration, widgets custom) | 🔷 conçu, dépend de l'action 5, contenu widgets encore ouvert |
