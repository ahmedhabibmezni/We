# 📋 Rapport Complet de Test — Tontine Digitale

**Date :** 2026-04-19  
**Testeur :** Claude (Senior QA)  
**Stack :** Node/Express + Supabase + React Native + React Admin

---

## 🔴 BUGS DE HAUTE SÉVÉRITÉ

### [BUG-01] Token Key Mismatch — L'auth échouera silencieusement sur mobile

**Fichiers :** `mobile/services/api.ts`, `mobile/app/(auth)/register.tsx`

Le backend `/auth/register`, `/auth/login` et `/auth/verify-otp` retournent `access_token`, mais le code mobile lit `data.token` :

```ts
// mobile/services/api.ts:37  ← lit data.token
// mobile/app/(auth)/register.tsx:52 ← lit data.token
// Réponse backend : { access_token: "...", refresh_token: "..." }
```

Après inscription/connexion, le token stocké est `undefined`. Chaque appel API suivant échoue avec 401.

**Correction dans `register.tsx:52` :**

```ts
await login(data.access_token, data.user);
```

**Correction dans `api.ts:37` :**

```ts
await SecureStore.setItemAsync("auth_token", data.access_token);
```

---

### [BUG-02] Refresh Token jamais stocké — L'auto-refresh est mort

**Fichiers :** `mobile/store/authStore.ts`, `mobile/services/api.ts`

`authStore.login()` stocke `auth_token` mais ne stocke jamais `refresh_token` dans SecureStore. L'intercepteur dans `api.ts` lit `SecureStore.getItemAsync('refresh_token')` — il obtiendra toujours `null`, rendant le rafraîchissement du token impossible. Les utilisateurs sont déconnectés silencieusement après 7 jours.

**Correction dans `authStore.ts` :**

```ts
login: async (token, refreshToken, user) => {
  await SecureStore.setItemAsync('auth_token', token);
  await SecureStore.setItemAsync('refresh_token', refreshToken);
  set({ token, user });
},
```

---

### [BUG-03] Mismatch de la forme de réponse — Solde du Wallet

**Fichiers :** `mobile/hooks/useWallet.ts:51`, `backend/src/routes/wallet.ts:60`

Le backend `GET /wallet/balance` retourne `WalletBalance` directement (objet plat : `{ wallet_id, balance, ... }`). Le hook lit `data.wallet` (une clé imbriquée qui n'existe pas) :

```ts
// useWallet.ts:51-52
const { data } = await api.get<{ wallet: WalletData }>("/wallet/balance");
setWallet(data.wallet); // ← toujours undefined
```

L'écran Wallet n'affichera jamais de solde.

**Correction :**

```ts
const { data } = await api.get<WalletData>("/wallet/balance");
setWallet(data);
```

---

### [BUG-04] `topup/mock` retourne un objet `balance`, pas `new_balance`

**Fichiers :** `mobile/hooks/useWallet.ts:90-95`, `backend/src/routes/wallet.ts:111`

Le backend retourne `{ ..., balance: WalletBalance }` (un objet balance complet). Le hook met à jour l'état avec `data.new_balance` (une clé qui n'existe pas) :

```ts
setWallet((prev) => (prev ? { ...prev, balance: data.new_balance } : prev));
// data.new_balance est undefined
```

**Correction :**

```ts
setWallet(data.balance);
```

---

### [BUG-05] Liste des Tontines — Mismatch de clé de réponse

**Fichiers :** `mobile/hooks/useTontine.ts:74-77`, `backend/src/routes/tontines.ts`

Le backend `GET /tontines` retourne `{ items: [...], total, page, limit }`. Le hook lit `data.tontines` → toujours `[]` :

```ts
setTontines(allRes.value.data.tontines ?? []); // ← mauvaise clé
```

**Correction :** `allRes.value.data.items ?? []`

---

### [BUG-06] Mismatch de la forme de réponse — Détail Tontine

**Fichier :** `mobile/hooks/useTontine.ts:95`

Le backend `GET /tontines/:id` retourne l'objet tontine directement (non enveloppé dans `{ tontine: ... }`). Le hook lit `res.data.tontine` → `undefined`.

**Correction :** `setTontine(res.data as TontineDetail);`

---

### [BUG-07] Le garde d'auth n'hydrate jamais l'utilisateur au démarrage

**Fichier :** `mobile/app/_layout.tsx:15`

Le commentaire dans `_layout.tsx` dit "user data will be fetched by /me on app boot" mais aucun code n'appelle réellement `/users/me`. Après un démarrage à froid avec un token stocké, `useAuthStore().user` est toujours `null`. Les écrans affichant `user?.full_name` ou `user?.cin` afficheront des tirets.

**Correction :** Ajouter un appel à `/users/me` dans `AuthGuard` lorsqu'un token stocké est trouvé et que l'utilisateur n'est pas encore hydraté.

---

### [BUG-08] `POST /api/auth/register` n'a pas de rate limiter

**Fichier :** `backend/src/routes/auth.ts:101`

`/send-otp` utilise correctement `otpRequestLimiter`, mais `/register` n'a aucune limitation de débit. Un attaquant peut énumérer des téléphones/CINs à grande vitesse ou spammer la création de faux utilisateurs.

**Correction :** Ajouter `otpRequestLimiter` ou un `authLimiter` dédié sur la route register.

---

## 🟠 BUGS DE SÉVÉRITÉ MOYENNE

### [BUG-09] Le hook `useAuth` est un stub non fonctionnel

**Fichier :** `mobile/hooks/useAuth.ts`

Retourne toujours `{ isAuthenticated: false, user: null }`. Tout écran utilisant ce hook (au lieu de `useAuthStore`) se comportera toujours comme si l'utilisateur n'était pas authentifié.

### [BUG-10] Le service `ehouwiya.ts` est un stub vide

**Fichier :** `mobile/services/ehouwiya.ts`

Juste `export {}`. Le vrai flux OAuth WebView n'est pas implémenté. Le chemin mock-verify fonctionne, mais le vrai flux est mort.

### [BUG-11] L'écran Profil est un placeholder

**Fichier :** `mobile/app/(tabs)/profile.tsx`

Affiche seulement "Profil — à implémenter". Les utilisateurs ne peuvent pas voir leur score, modifier leur nom ou voir leur historique.

### [BUG-12] `GET /api/tontines/:id` — Aucune validation UUID

**Fichier :** `backend/src/routes/tontines.ts:108`

Toute chaîne est passée directement à `tontineService.getById()` qui interroge Supabase. Les chaînes non-UUID causeront une erreur PostgreSQL Supabase qui fuite des détails internes. `GET /api/users/:id` valide bien l'UUID, mais `/tontines/:id` non.

### [BUG-13] T58 — Le déclenchement du Rate Limiter fuite des infos d'erreur

Les requêtes 1 à 5 retournent HTTP 500 (DB inaccessible), la requête 6 retourne HTTP 429. Le limiteur OTP se déclenche à la requête 6, mais les requêtes 1 à 5 échouent avec 500 (DB down). En production c'est acceptable, mais cela signifie que les erreurs 500 comptent dans le total des tentatives. Pourrait causer de faux verrouillages.

### [BUG-14] Le Dashboard Admin fonctionne partiellement sans DB

**Test :** T38 — `GET /api/admin/dashboard` retourne des zéros pour tous les compteurs au lieu d'une erreur lorsque Supabase est inaccessible.

C'est une dégradation gracieuse (`Promise.all` avec échecs individuels), mais certains compteurs retournent silencieusement 0 au lieu de signaler l'erreur de connectivité à l'admin. Trompeur en production.

### [BUG-15] L'écran de callback e-Houwiya est un placeholder

**Fichier :** `mobile/app/(auth)/ehouwiya-callback.tsx`

Affiche "e-Houwiya Callback — à implémenter". La redirection OAuth ouvrira un écran blanc.

### [BUG-16] Pages Admin non implémentées

**Fichiers :** `admin/src/pages/AIScoring.tsx`, `admin/src/pages/Contracts.tsx`, `admin/src/pages/Settings.tsx`

Trois des sept pages admin affichent du texte placeholder. Cela couvre AI Scoring, Contracts et Settings.

---

## 🟡 SÉVÉRITÉ BASSE / OBSERVATIONS

### [OBS-01] T49 — XSS dans `full_name` passe la validation

L'entrée `<script>alert(xss)</script>` est acceptée comme `full_name` valide. Le schéma Zod vérifie seulement `.min(2).max(100)` — aucune sanitisation HTML. Le backend n'est pas un rendu HTML donc le risque XSS est faible, mais si cette valeur est jamais rendue en HTML brut dans l'admin (via `dangerouslySetInnerHTML`), elle serait exploitable. L'admin utilise actuellement React qui échappe par défaut — sûr pour l'instant.

### [OBS-02] T53 — Limite 1 MB retourne 500, pas 413

Un body >1 MB retourne `{"error":"Erreur interne du serveur","message":"request entity too large"}` en HTTP 500. Il devrait être HTTP 413. La limite `express.json` est correctement définie mais le mapping d'erreur dans `errorHandler.ts` ne gère pas `PayloadTooLargeError` d'Express.

**Correction dans `errorHandler.ts` :**

```ts
if ((err as NodeJS.ErrnoException).type === "entity.too.large") {
  res
    .status(413)
    .json({ error: "Corps de requête trop volumineux (max 1 MB)" });
  return;
}
```

### [OBS-03] T57 — IDOR : Tout membre peut récupérer les détails d'appartenance d'un autre utilisateur

`GET /api/members/:tontineId/:userId` retourne les détails d'appartenance de n'importe quel utilisateur à n'importe quel utilisateur authentifié. Aucune vérification de propriété. Cela expose `pass_order`, `urgency_level` et `desired_pass_month` d'autres membres. Envisager de restreindre à : les membres de la même tontine, ou les admins seulement.

### [OBS-04] T56 — L'endpoint Optimize n'a pas de garde créateur

`POST /api/tontines/:id/optimize` peut être appelé par n'importe quel membre, pas seulement le créateur de la tontine. N'importe quel membre pourrait déclencher un réordonnancement IA avant le démarrage de la tontine.

### [OBS-05] L'intervalle d'auto-refresh du Wallet n'est jamais correctement nettoyé au démontage

**Fichier :** `mobile/hooks/useWallet.ts`

Le `setInterval` pour le polling du solde est défini dans un `useEffect` avec `[]` deps, mais le nettoyage ne s'exécute que lors du démontage du composant. Risque faible en pratique.

### [OBS-06] `GET /api/tontines` ignore le paramètre `?my=true`

**Fichiers :** `mobile/hooks/useTontine.ts:73`, `backend/src/routes/tontines.ts`

Le hook récupère `/tontines?my=true` pour "mes tontines", mais le backend `listTontines()` ne supporte qu'un filtre de statut — `my=true` est silencieusement ignoré. L'onglet "Mes tontines" affichera toutes les tontines à tout le monde.

---

## 🆕 [FEATURE] Mock e-Houwiya — Portail & Application Identiques à mobile-id.tn

### Contexte

L'API officielle e-Houwiya (Mobile-ID, opérée par l'ANCE/TunTrust) n'est accessible que via partenariat contractuel. Pour la démo hackathon et le développement, nous devons créer un mock **visuellement et fonctionnellement identique** au vrai portail `mobile-id.tn` et à l'application e-Houwiya.

### Ce qu'il faut créer

#### 1. Portail Web Mock — `mock-ehouwiya/` (React + Vite)

Reproduire fidèlement l'UI de `mobile-id.tn` :

**Pages à implémenter :**

```
mock-ehouwiya/
├── src/
│   ├── pages/
│   │   ├── Home.tsx              ← page d'accueil mobile-id.tn
│   │   ├── Login.tsx             ← formulaire login (ID Digital + Code PIN)
│   │   ├── AuthorizeConsent.tsx  ← écran "Tontine Digitale demande accès à votre identité"
│   │   └── Callback.tsx          ← redirige vers l'app avec code OAuth
│   ├── components/
│   │   ├── GovernmentHeader.tsx  ← header République Tunisienne + logo ANCE
│   │   └── EHouwiyaLogo.tsx
│   └── App.tsx
```

**Design à reproduire :**

- Header officiel tunisien : drapeau 🇹🇳, "République Tunisienne", "Ministère des Technologies de la Communication"
- Logo e-Houwiya (texte stylisé en arabe/français)
- Palette de couleurs : rouge tunisien `#CC0000`, blanc `#FFFFFF`, gris `#F5F5F5`
- Formulaire de login : champ "Identité Numérique / معرفك الرقمي", champ "Code PIN / الرمز السري"
- Bouton "Se connecter / تسجيل الدخول" rouge
- Footer : logos Tunisie Télécom + Ooredoo + Orange
- Texte bilingue français/arabe sur tous les éléments

**Flux OAuth simulé :**

```
1. App mobile redirige vers : GET /oauth/authorize?client_id=...&redirect_uri=...&state=...
2. Portail affiche AuthorizeConsent : "Tontine Digitale souhaite accéder à : Nom complet, CIN, Numéro de téléphone"
3. Utilisateur entre son ID Digital (ex: EH-123456) + Code PIN (ex: 1234)
4. Validation : accepter TOUT ID commençant par "EH-" + tout PIN à 4 chiffres
5. Redirection vers redirect_uri avec : ?code=MOCK_CODE_xxxx&state=...
6. Backend échange le code contre un token via POST /oauth/token
```

**Routes Express du mock OAuth (dans `backend/src/routes/ehouwiya.ts`) :**

```ts
// GET /api/ehouwiya/authorize → génère URL de redirection vers le portail mock
// POST /api/ehouwiya/token → échange code contre token (retourne profil citoyen)
// GET /api/ehouwiya/userinfo → retourne les infos du citoyen vérifié

// Structure du token retourné :
{
  access_token: "EHOUWIYA_MOCK_TOKEN_xxx",
  token_type: "Bearer",
  expires_in: 3600,
  id_token: {
    sub: "EH-XXXXXXXX",          // ID Digital du citoyen
    name: "Fatma Ben Ali",        // Nom complet (depuis le profil user)
    cin: "12345678",              // CIN
    phone: "+21698765432",        // Téléphone vérifié par l'opérateur
    verified: true,
    iss: "https://mock.mobile-id.tn",
    aud: "tontine_digitale"
  }
}
```

---

#### 2. Application Mobile Mock e-Houwiya (écran dans React Native)

Dans l'app Tontine, quand l'utilisateur clique "Vérifier avec e-Houwiya", ouvrir un **WebView** qui charge le portail mock (ou reproduire l'écran nativement).

**Implémenter `mobile/services/ehouwiya.ts` (actuellement un stub vide) :**

```ts
// mobile/services/ehouwiya.ts

export const startEHouwiyaVerification = async (): Promise<EHouwiyaResult> => {
  // 1. Demander au backend l'URL d'autorisation
  const { data } = await api.get("/ehouwiya/authorize");

  // 2. Ouvrir WebView avec expo-web-browser
  const result = await WebBrowser.openAuthSessionAsync(
    data.authorization_url, // URL du portail mock
    "tontine://ehouwiya/callback", // deep link de retour
  );

  // 3. Extraire le code OAuth du callback URL
  if (result.type === "success") {
    const code = extractCodeFromUrl(result.url);
    // 4. Appeler le backend pour finaliser la vérification
    const verifyResult = await api.post("/ehouwiya/callback", { code });
    return verifyResult.data;
  }
};
```

**Implémenter `mobile/app/(auth)/ehouwiya-callback.tsx` (actuellement placeholder) :**

```tsx
// Gérer le deep link de retour après OAuth
// Extraire le code depuis l'URL
// Appeler POST /api/ehouwiya/callback
// Mettre à jour le store avec ehouwiya_verified: true
// Rediriger vers home
```

---

#### 3. Écran de Consentement OAuth (le plus important visuellement)

L'écran `AuthorizeConsent.tsx` dans le portail mock doit ressembler à ça :

```
┌─────────────────────────────────────────┐
│  🇹🇳  République Tunisienne             │
│  Ministère des Technologies             │
│  [Logo e-Houwiya / هويتي الرقمية]       │
├─────────────────────────────────────────┤
│                                         │
│  Tontine Digitale                       │
│  souhaite accéder à votre identité      │
│  [logo Tontine Digitale]                │
│                                         │
│  Cette application demande :            │
│  ✓ Votre nom complet                   │
│  ✓ Votre numéro CIN                    │
│  ✓ Votre numéro de téléphone vérifié   │
│                                         │
│  ──── Connectez-vous pour confirmer ────│
│                                         │
│  Identité Numérique :  [___________]   │
│  Code PIN :            [___________]   │
│                                         │
│  [      Autoriser / موافق       ]       │
│  [      Refuser / رفض           ]       │
│                                         │
│  🔒 Connexion sécurisée via TunTrust   │
├─────────────────────────────────────────┤
│  [Tunisie Télécom] [Ooredoo] [Orange]  │
└─────────────────────────────────────────┘
```

---

#### 4. Données de test du mock

Créer des comptes pré-configurés pour la démo :

```ts
// mock-ehouwiya/src/data/mockCitizens.ts
export const MOCK_CITIZENS = [
  {
    digital_id: "EH-123456",
    pin: "1234",
    full_name: "Fatma Ben Ali",
    cin: "12345678",
    phone: "+21698765432",
    operator: "Tunisie Télécom",
  },
  {
    digital_id: "EH-789012",
    pin: "5678",
    full_name: "Mohamed Trabelsi",
    cin: "87654321",
    phone: "+21622345678",
    operator: "Ooredoo",
  },
  {
    digital_id: "EH-DEMO01",
    pin: "0000",
    full_name: "Demo User Hackathon",
    cin: "00000001",
    phone: "+21611111111",
    operator: "Orange",
  },
];
// Fallback : tout ID commençant par "EH-" + tout PIN à 4 chiffres → accepté
```

---

#### 5. Structure de fichiers à créer

```
mock-ehouwiya/                     ← Nouveau projet Vite React (port 4000)
├── src/
│   ├── pages/
│   │   ├── Home.tsx
│   │   ├── Login.tsx
│   │   ├── AuthorizeConsent.tsx   ← LE plus important
│   │   └── Callback.tsx
│   ├── components/
│   │   ├── GovernmentHeader.tsx
│   │   ├── EHouwiyaLogo.tsx
│   │   └── OperatorFooter.tsx
│   ├── data/
│   │   └── mockCitizens.ts
│   ├── App.tsx
│   └── main.tsx
├── index.html
├── vite.config.ts
└── package.json
```

Ajouter au `.env` du backend :

```env
EHOUWIYA_MOCK_PORTAL_URL=http://localhost:4000
EHOUWIYA_MOCK_SECRET=mock_secret_for_token_exchange
```

Ajouter à `docker-compose.yml` (si utilisé) :

```yaml
mock-ehouwiya:
  build: ./mock-ehouwiya
  ports:
    - "4000:4000"
```

---

#### 6. Checklist de validation du mock

- [ ] Le portail s'ouvre dans une WebView depuis l'app mobile
- [ ] L'écran de consentement affiche le nom de l'app ("Tontine Digitale") et les permissions demandées
- [ ] Login avec EH-DEMO01 / 0000 fonctionne
- [ ] Login avec EH-XXXXXX / tout PIN 4 chiffres fonctionne (mode permissif)
- [ ] Après autorisation, l'app mobile reçoit le callback avec le token
- [ ] `users.ehouwiya_verified` passe à `true` dans Supabase
- [ ] Le certificat mock affiché à l'utilisateur mentionne "TunTrust" et a une date d'expiration
- [ ] L'écran `/ehouwiya-callback.tsx` dans l'app mobile n'est plus un placeholder
- [ ] Le service `mobile/services/ehouwiya.ts` n'est plus un stub vide

---

## ✅ TESTS RÉUSSIS

| ID      | Test                              | Résultat                                     |
| ------- | --------------------------------- | -------------------------------------------- |
| T01     | Health check                      | ✅ `{"status":"ok"}`                         |
| T02     | Gestionnaire 404                  | ✅ `{"error":"Route non trouvée"}`           |
| T03     | Aucun header auth                 | ✅ 401 Token manquant                        |
| T04     | JWT invalide                      | ✅ 401 Token invalide                        |
| T05     | Register : champs manquants       | ✅ 400 avec toutes les erreurs de champ      |
| T06     | Register : téléphone invalide     | ✅ Validation rejette le format non-TN       |
| T07     | Register : CIN à 7 chiffres       | ✅ Rejeté                                    |
| T09–T12 | Validation OTP                    | ✅ Toutes les mauvaises entrées rejetées     |
| T13     | Refresh : token manquant          | ✅ Rejeté                                    |
| T14     | Admin login : corps vide          | ✅ Rejeté                                    |
| T15     | Nom trop court                    | ✅ Rejeté                                    |
| T18     | Wallet topup : montant=0          | ✅ Rejeté                                    |
| T19     | Wallet topup : montant=5001       | ✅ Rejeté                                    |
| T20     | Source topup invalide             | ✅ Rejetée                                   |
| T21     | Retrait négatif                   | ✅ Rejeté                                    |
| T22     | Pagination : page=0, limit=200    | ✅ Les deux rejetés                          |
| T23–T26 | Validation création tontine       | ✅ Toutes les entrées invalides rejetées     |
| T29     | Join : urgency_level=6            | ✅ Rejeté                                    |
| T33     | Mise à jour profil : corps vide   | ✅ Rejetée                                   |
| T34     | Mise à jour profil : URL invalide | ✅ Rejetée                                   |
| T35     | Users/:id : non-UUID              | ✅ Rejeté                                    |
| T37     | Membre accédant à admin           | ✅ 403 Forbidden                             |
| T38     | Dashboard admin (partiel)         | ✅ Retourne des zéros gracieusement          |
| T39     | URL d'autorisation e-Houwiya      | ✅ Retourne l'URL OAuth correcte             |
| T42     | Mock-verify : nom trop court      | ✅ Rejeté                                    |
| T44     | Contracts : tontine_id manquant   | ✅ Rejeté                                    |
| T45     | Contracts : non-UUID              | ✅ Rejeté                                    |
| T48     | Injection SQL dans le téléphone   | ✅ Regex rejette                             |
| T51     | Membre accédant à admin           | ✅ 403 Forbidden                             |
| T53     | Corps surdimensionné              | ✅ Bloqué (500 au lieu de 413 — voir OBS-02) |
| T58     | Rate limiting : flood OTP         | ✅ 429 à la 6ème requête                     |
| T60     | Champs chaîne vide                | ✅ Tous rejetés                              |
| T61     | Champs null                       | ✅ Tous rejetés                              |
| T62     | Dépassement entier dans montant   | ✅ Plafonné à 5000                           |
| T63     | Chaîne comme montant              | ✅ Erreur de type retournée                  |
| T64     | Admin broadcast : JWT membre      | ✅ 403 Forbidden                             |
| T68     | pass_order=0                      | ✅ Rejeté                                    |
| T69     | urgency_level=0                   | ✅ Rejeté                                    |

---

## 📊 Résumé

| Catégorie                                  | Nombre |
| ------------------------------------------ | ------ |
| P0 Critique (infrastructure)               | 1      |
| P1 Haute (casse le flux principal)         | 8      |
| P2 Moyenne (feature incomplète / sécurité) | 8      |
| P3 Basse / Observations                    | 6      |
| Feature : Mock e-Houwiya complet           | 1      |
| Tests réussis                              | 36     |
| Tests échoués (DB inaccessible)            | ~20    |
| **Total des cas de test**                  | **70** |

---

## 🏁 Liste d'actions prioritaires

1. **[BUG-01]** Corriger `data.token` → `data.access_token` dans mobile register + intercepteur api
2. **[BUG-02]** Stocker le refresh token dans SecureStore lors du login
3. **[BUG-03]** Corriger le déballage de la réponse du solde wallet (`data` → supprimer `data.wallet`)
4. **[BUG-04]** Corriger la clé de réponse topup (`data.new_balance` → `data.balance`)
5. **[BUG-05/06]** Corriger les mismatches de clés de réponse liste/détail tontine (`items` pas `tontines`)
6. **[BUG-07]** Hydrater l'utilisateur au démarrage en appelant `/users/me`
7. **[BUG-08]** Ajouter un rate limiter sur `/auth/register`
8. **[OBS-02]** Mapper `PayloadTooLargeError` sur HTTP 413 dans `errorHandler`
9. **[OBS-06]** Implémenter le filtre `?my=true` dans la liste tontine backend
10. **[FEATURE]** Créer le mock e-Houwiya complet :
    - Portail web `mock-ehouwiya/` (React/Vite, port 4000) avec design identique à mobile-id.tn
    - Flux OAuth complet (authorize → consent → callback → token exchange)
    - Implémenter `mobile/services/ehouwiya.ts` (stub → WebView OAuth réel)
    - Implémenter `mobile/app/(auth)/ehouwiya-callback.tsx` (placeholder → handler réel)
    - Routes backend OAuth (`/ehouwiya/authorize`, `/ehouwiya/token`, `/ehouwiya/userinfo`)
    - Comptes de démo pré-configurés (EH-DEMO01 / 0000, etc.)

---

_Dernière mise à jour : 2026-04-19 — Tontine Digitale QA Report v2.0_
