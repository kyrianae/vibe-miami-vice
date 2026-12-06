# Plan d'action — Mark 8 — suite des corrections et évolutions de miami-vice

> Mark 7 est clos (`plan-mark7.md`, section "## Clôture de Mark 7", 1/1
> action). Mark 8 démarre sur un point de sécurité critique, confirmé
> par capture d'écran par l'utilisateur (2026-12-06) : la page Navigation
> affiche des objets métier réels (classes `besoin`/`cluster_applicatif`,
> comptages) alors que le bouton Navbar affiche « Connexion » — preuve
> directe qu'un visiteur non authentifié accède aux données.

## 1. [Sécurité / Dette technique] Verrouillage complet des routes API + écran de connexion obligatoire

> Demande utilisateur (2026-12-05/06), démarche interactive conclue
> en conversation (voir aussi `plan-mark7.md` action 1, dont celle-ci
> dépend directement — le mécanisme de refresh token/déconnexion forcée
> construit là-bas est réutilisé tel quel ici). Confirmé par
> l'utilisateur : « sans connexion on a accès aux datas c'est
> inadmissible » + capture d'écran démontrant le problème en conditions
> réelles.

- **Problème (confirmé)** : `backend/auth/auth.py`, `require_auth()` —
  aujourd'hui, les routes `GET /api/read/*` (et plus largement tout ce
  qui n'est pas explicitement listé dans `_PROTECTED_PREFIXES`/
  `_PROTECTED_EXACT_PATHS`/`_PROTECTED_REGEXES`) sont **ouvertes par
  défaut** — un visiteur sans aucun token accède aux objets/classes/
  comptages réels. C'est un modèle « liste blanche de routes protégées »
  (opt-in), documenté comme volontaire à l'origine (observabilité
  d'infra, démo), mais qui ne satisfait plus l'exigence de sécurité
  actuelle — confirmé en conditions réelles par capture d'écran
  (Navigation affiche des objets réels, bouton Navbar affiche
  « Connexion », donc non authentifié).
- **Correctif (tranché, démarche interactive du 2026-12-05/06)** :
  1. **Backend — inversion du modèle par défaut** : `require_auth()`
     passe d'une liste blanche (routes protégées explicitement listées)
     à une liste **noire** (routes **exemptées** explicitement listées,
     tout le reste exige un token valide — 401 si absent OU invalide/
     expiré/rejeté, même traitement uniforme). **Seule exemption
     conservée** : `/api/telemetry/v1/*` (relais OTel pur,
     `routes_telemetry.py` — zéro donnée métier, pensé pour tracer des
     soucis **sur l'écran de connexion lui-même**, avant authentification
     — déjà documenté comme volontairement ouvert, raison toujours
     valable).
  2. **Frontend — écran de connexion obligatoire avant tout rendu** :
     `App.tsx` ne monte **aucune** page/Navbar/contenu tant qu'un token
     valide (non expiré, rafraîchi si besoin via le mécanisme déjà
     construit en action 1 de Mark 7 — `getValidAuthToken()`,
     `apiRefreshToken()`) n'est confirmé — à la place, un écran de
     connexion minimal avec le logo Miami Vice, rien d'autre
     (confirmé : « écran de connexion avec le logo »). Le formulaire de
     connexion existant (`Navbar.tsx`, `apiLogin`) est réutilisé/déplacé
     vers ce nouvel écran plutôt que recréé de zéro.
     - Le callback de déconnexion forcée (`setOnForcedLogout()`, action 1
       de Mark 7) doit maintenant faire revenir l'app sur cet écran de
       connexion complet — pas seulement réafficher un lien « Connexion »
       dans la Navbar comme c'est le cas aujourd'hui.
- **Portée explicitement NON élargie** : aucune autre politique RBAC ne
  change — un utilisateur authentifié sans rôle reconnu reste traité en
  `tenant-readonly` (fail-closed déjà en place, inchangé) ; les pages
  déjà « ouvertes à tous les rôles » (Dashboard/Diagramme/Overview/
  Navigation) le restent **entre utilisateurs authentifiés** — seule la
  barrière « authentifié vs totalement anonyme » change, pas le RBAC
  entre rôles.
- **Effort** : moyen — l'essentiel de l'infra (refresh, détection
  d'expiration, callback de déconnexion) existe déjà depuis l'action 1
  de Mark 7 ; le gros du travail est l'inversion de la logique
  `require_auth()` (vérifier qu'aucune route n'est oubliée/cassée) et la
  restructuration d'`App.tsx` pour gater le rendu.
- **Fichiers** : `backend/auth/auth.py` (`require_auth()`, nouvelle
  liste d'exemptions), `backend/tests/` (étendre la couverture
  existante — probablement `test_auth_token_rejection_action1.py`,
  Mark 7 — pour vérifier que les routes de lecture jusqu'ici ouvertes
  exigent désormais un token), `frontend/src/App.tsx` (gate de rendu),
  `frontend/src/components/Navbar.tsx` (extraction du formulaire de
  connexion vers l'écran dédié, branchement du callback de déconnexion
  forcée), nouveau composant frontend (ex. `frontend/src/components/
  LoginScreen.tsx`), `specifications/04-api-backend.md` (politique
  d'authentification à corriger — elle documente actuellement le modèle
  liste blanche), `specifications/05-frontend.md` (nouvel écran de
  connexion).
- **Statut** : ✅ fait — 2 itérations (1 correction ciblée après arbitrage
  pessimiste+candide : régression class_icon fixée par blob authentifié,
  nettoyage refresh_token au logout manuel), testeur-global OK avec
  vérification curl en conditions réelles (`/api/read/objects` sans
  token → 401, `/api/telemetry/v1/traces` sans token → pas 401, avec
  token valide → 200).

## Clôture de Mark 8

L'unique action de `plan-mark8.md` est close, aucune abandonnée :

1. **Verrouillage complet des routes API + écran de connexion
   obligatoire** — ✅ fait. Backend : `require_auth()`
   (`backend/auth/auth.py`) inversé d'un modèle liste blanche (routes
   protégées explicitement listées) vers un modèle liste **noire**
   (routes exemptées explicitement listées, tout le reste exige un token
   valide) — seule exemption conservée : `/api/telemetry/v1/*` (relais
   OTel pur, zéro donnée métier, pensé pour tracer les soucis sur l'écran
   de connexion lui-même avant authentification). Frontend : écran de
   connexion obligatoire (`frontend/src/components/LoginScreen.tsx`,
   logo Miami Vice) monté en gate total dans `App.tsx` — aucune
   page/Navbar/contenu rendu tant qu'un token valide n'est confirmé ; le
   callback de déconnexion forcée (construit en action 1 de Mark 7) est
   déplacé vers `App.tsx` pour ramener l'app sur l'écran de connexion
   complet, plus seulement un lien « Connexion » dans la Navbar.
   Correctifs post-arbitrage (2e itération, suite à l'analyse critique
   pessimiste+candide) : régression des icônes de secours de classe
   fixée en résolvant via blob authentifié plutôt qu'URL brute, nettoyage
   du `refresh_token` stocké au logout manuel. RBAC entre rôles
   authentifiés inchangé comme prévu — seule la barrière
   authentifié/anonyme change, aucune autre politique n'a été élargie ni
   réduite par rapport au périmètre tranché en démarche interactive.
   2 itérations du cycle worker→testeur→pessimiste/candide,
   testeur-global OK avec vérification en conditions réelles (curl :
   `/api/read/objects` sans token → 401, `/api/telemetry/v1/traces` sans
   token → pas 401, avec token valide → 200).

1/1 action close, aucune abandonnée.

`plan-mark9.md` n'existe pas encore à ce jour (2026-12-06) — pas de
rollover `resume.md` pour l'instant ; la table récapitulative de
`resume.md` reste celle de Mark 8 en l'état jusqu'à la création d'un
nouveau plan.
