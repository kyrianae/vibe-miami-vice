# Plan d'action — Mark 7 — suite des corrections et évolutions de miami-vice

> Mark 6 est clos (`plan-mark6.md`, section "## Clôture de Mark 6",
> 9/9 actions, aucune abandonnée). Mark 7 démarre avec un point remonté
> par l'utilisateur en conditions réelles (session laissée ouverte,
> 401 inattendu) — voir mémoire `feedback_plan_md_maintenance` pour le
> pattern de rollover déjà établi Mark1→...→Mark6.

## 1. [Dette technique / sécurité] Rafraîchissement de token côté frontend + 401 honnête sur token invalide côté backend

> Demande utilisateur (2026-12-05/06), investigation menée en
> conversation (pas une démarche interactive classique — un bug
> symptomatique diagnostiqué directement dans le code puis confirmé par
> l'utilisateur). Les deux volets ci-dessous sont tranchés et doivent
> être traités **dans le même lot** (demande explicite : « ok et oui »
> après proposition des deux).

- **Symptôme rapporté** : après avoir laissé l'onglet ouvert un moment,
  une tentative de modification (écriture) échoue en 401 — mais un
  simple F5 « a l'air » de régler le problème (la page se recharge et
  affiche des données normalement), ce qui est trompeur.
- **Cause racine confirmée par lecture directe du code** :
  1. `frontend/src/api.ts`, `apiLogin()` (~ligne 473-492) : ne récupère
     et ne stocke que `access_token` depuis la réponse Keycloak — le
     `refresh_token` renvoyé par le grant `password` (confirmé actif,
     `keycloak/miami-vice-realm.json`, client `miami-vice-direct`,
     `directAccessGrantsEnabled: true`) est purement et simplement jeté.
  2. Aucune vérification d'expiration côté frontend nulle part
     (`frontend/src/auth.ts` décode déjà le JWT pour en lire les rôles,
     `decodeJwtPayload`, mais ne regarde jamais la claim `exp`) — le
     token stocké en `localStorage` est utilisé tel quel jusqu'à ce
     qu'une route protégée le rejette, sans aucun avertissement
     préalable ni tentative de renouvellement.
  3. `keycloak/miami-vice-realm.json` : `accessTokenLifespan: 1800`
     (30 min) — largement atteignable en laissant un onglet ouvert,
     d'où le symptôme.
  4. **Le « F5 qui corrige » est un leurre** : `backend/auth/auth.py`,
     `require_auth()` (~ligne 170-225) — sur les routes `GET /api/read/*`
     (ouvertes par conception à un visiteur anonyme), un token **présent
     mais invalide/expiré** (`jwt.PyJWTError` à la ligne 212) est capturé
     et traité **exactement comme si aucun token n'avait été fourni**
     (`return` silencieux, pas de 401) — comportement documenté comme
     volontaire à l'origine (ligne 174-184), mais qui masque totalement
     qu'un token rejeté a été envoyé. F5 ne rafraîchit rien : il recharge
     juste des routes de lecture qui n'ont jamais vraiment vérifié le
     token pour commencer.
- **Correctif (tranché)** — les deux volets, dans le même lot :
  1. **Frontend — rafraîchissement proactif + filet réactif** :
     - `apiLogin()` capture et stocke aussi le `refresh_token` (nouvelle
       clé `localStorage`, même convention que `AUTH_TOKEN_STORAGE_KEY`
       existant).
     - Nouvelle fonction `apiRefreshToken()` : `POST` vers le même
       `KEYCLOAK_TOKEN_URL` avec `grant_type=refresh_token` (pas de
       secret client à envoyer, `miami-vice-direct` est `publicClient`).
     - Détection **proactive** : avant d'attacher le token à une requête
       authentifiée, décoder son `exp` (exporter/réutiliser
       `decodeJwtPayload` d'`auth.ts`) — si expiré ou à moins d'une
       marge raisonnable (ex. 60s) de l'expiration, rafraîchir d'abord.
     - Filet **réactif** : si une requête obtient quand même un 401,
       tenter un refresh puis rejouer la requête **une seule fois** (pas
       de boucle infinie en cas d'échec répété).
     - **Si le refresh lui-même échoue** (refresh token aussi
       expiré/invalide) : vider les tokens stockés et repasser l'UI en
       état déconnecté — `Navbar.tsx` porte déjà `loggedIn`/
       `setAuthToken(null)` pour la déconnexion manuelle, le mécanisme de
       refresh doit déclencher ce même chemin, pas échouer en silence.
       Préciser le mécanisme exact de notification (callback, état levé,
       évènement) à l'implémentation, cohérent avec les conventions déjà
       en place dans ce fichier.
  2. **Backend — token présent-mais-invalide ne dégrade plus en
     anonyme** : dans `require_auth()`, un token fourni qui échoue la
     vérification (signature/expiration/issuer/azp inattendu) renvoie
     désormais un **401 même sur une route de lecture ouverte**,
     distinct du cas « aucun token fourni » (qui reste ouvert, comporte-
     ment anonyme inchangé). Seule la route de lecture **avec un Bearer
     explicitement envoyé et rejeté** change de comportement — jamais
     les visiteurs réellement anonymes.
  - **Portée volontairement limitée** : pas de passage à une politique
    « toute lecture nécessite un token valide » (ça reviendrait sur des
    décisions déjà prises et reconfirmées plusieurs fois — Dashboard/
    Diagramme/Overview/Affichage(ex) « ouverts à tous, aucun gating
    RBAC ») — uniquement la distinction absent/rejeté qui manquait.
- **Effort** : moyen — logique de refresh token bien connue (pattern
  OIDC standard), mais touche un fichier central (`api.ts`) avec de
  nombreux points d'attache du Bearer à centraliser/factoriser plutôt
  que dupliquer le refresh à chaque call site.
- **Fichiers** : `frontend/src/api.ts` (capture refresh_token,
  `apiRefreshToken()`, détection proactive + filet réactif centralisés),
  `frontend/src/auth.ts` (exporter `decodeJwtPayload` ou une fonction
  dédiée de lecture d'expiration), `frontend/src/components/Navbar.tsx`
  (réaction à un échec de refresh → état déconnecté), `backend/auth/
  auth.py` (`require_auth()`, 401 sur token présent-mais-invalide même
  en lecture ouverte), tests backend concernés (`backend/tests/`, à
  identifier — probablement un fichier RBAC existant à étendre plutôt
  qu'un nouveau fichier dédié, à vérifier à l'implémentation).
- **Statut** : ✅ fait — implémenté en 2 itérations : 1re itération,
  refresh token frontend proactif+réactif centralisé dans `api.ts`, 401
  backend sur token présent-mais-rejeté dans `require_auth()`, test
  backend dédié `backend/tests/test_auth_token_rejection_action1.py` ;
  2e itération, correctifs dédup des refresh concurrents + distinction
  réseau-transitoire/refresh-invalide (suite à l'analyse critique de
  l'orchestrateur). 348 tests backend passed, build frontend OK,
  testeur-global OK.

## Clôture de Mark 7

L'unique action de `plan-mark7.md` est close, aucune abandonnée :

1. **Rafraîchissement de token frontend + 401 honnête backend** — ✅
   fait. Frontend : `apiLogin()` capture et stocke désormais le
   `refresh_token` Keycloak en plus de l'`access_token` ; nouvelle
   fonction `apiRefreshToken()` centralisée dans `api.ts`, avec
   détection proactive (décodage `exp` avant chaque requête
   authentifiée, marge 60s) et filet réactif (retry une seule fois sur
   401), dédup des refreshs concurrents (une seule requête de refresh en
   vol, les appels simultanés attendent la même promesse), échec de
   refresh → déconnexion propre (`Navbar.tsx`, `setAuthToken(null)`).
   Backend : `require_auth()` renvoie désormais un 401 distinct sur un
   token **présent mais rejeté** (signature/expiration/issuer/azp
   invalide), même sur une route de lecture ouverte — le cas « aucun
   token fourni » reste inchangé, strictement anonyme. Test dédié
   `backend/tests/test_auth_token_rejection_action1.py`. 2 itérations
   (1re : implémentation des deux volets ; 2e : correctifs dédup des
   refreshs concurrents + distinction réseau-transitoire/refresh-
   invalide, suite à l'analyse critique de l'orchestrateur). 348 tests
   backend passed, build frontend OK, testeur-global OK.

1/1 action close, aucune abandonnée.

`plan-mark8.md` n'existe pas encore à ce jour (2026-12-06) — pas de
rollover `resume.md` pour l'instant ; la table récapitulative de
`resume.md` reste celle de Mark 7 en l'état jusqu'à la création d'un
nouveau plan.
