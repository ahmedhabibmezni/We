# WE — Tontine Digitale (Jam3ia Numérique)

> Hackathon Finnovo 2025 · L'IA au service de l'inclusion financière

Numériser la pratique tunisienne de la **Jam3ia** (épargne communautaire tournante) via une app bancaire sécurisée pilotée par IA.

---

## Stack

| Couche | Technologie |
|--------|-------------|
| Mobile (front-office) | React Native · Expo Router |
| Admin (back-office) | React · Vite · Recharts |
| API | Node.js 20 · Express 4 · TypeScript |
| Base de données | Supabase (PostgreSQL) |
| IA | Python · Flask · scikit-learn |

---

## Démarrage rapide

### Prérequis

- Node.js ≥ 20
- Python ≥ 3.11
- Un projet [Supabase](https://supabase.com) (gratuit)

### 1. Configurer les variables d'environnement

Remplir les `.env` de chaque service avec vos clés Supabase :

```bash
# backend/.env  →  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, JWT_SECRET
# mobile/.env   →  EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY
# admin/.env    →  VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
# ai-service/.env → SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
```

### 2. Créer le schéma Supabase

Exécuter le SQL complet du fichier `CLAUDE.md` (section 4) dans le **SQL Editor** de votre projet Supabase.

### 3. Installer les dépendances

```bash
npm run install:all          # backend + admin + mobile (Node)
cd ai-service && pip install -r requirements.txt
```

### 4. Lancer tous les services

```bash
npm run dev:all
```

Ou service par service :

```bash
# Terminal 1 — Backend API  (port 3000)
npm run dev:backend

# Terminal 2 — Admin React  (port 5173)
npm run dev:admin

# Terminal 3 — Mobile Expo  (port 8081)
npm run dev:mobile

# Terminal 4 — IA Flask     (port 5001)
npm run dev:ai
```

---

## Structure du projet

```
we/
├── backend/          Node.js/Express API
│   └── src/
│       ├── routes/   auth · users · tontines · wallet · contracts · ehouwiya · admin
│       ├── middleware/
│       ├── services/
│       ├── types/
│       └── utils/
├── admin/            React + Vite back-office banque
│   └── src/
│       ├── pages/    Dashboard · Users · Tontines · Wallets · Contracts · AIScoring
│       └── components/
├── mobile/           React Native (Expo Router) front-office
│   ├── app/
│   │   ├── (auth)/   login · register · ehouwiya-callback
│   │   ├── (tabs)/   home · tontines · wallet · profile
│   │   └── tontine/  [id] · create · join
│   ├── components/
│   ├── hooks/
│   ├── services/
│   └── store/
└── ai-service/       Python Flask microservice
    ├── routes/       matching · scoring
    └── models/       matching_engine · scoring_engine
```

---

## URLs de dev

| Service | URL |
|---------|-----|
| Backend API | http://localhost:3000 |
| Admin | http://localhost:5173 |
| Mobile (web) | http://localhost:8081 |
| AI Service | http://localhost:5001 |

---

## Scénario démo (8 min)

1. **[2 min]** Inscription Fatma → OTP → vérification e-Houwiya mock → wallet crédité 300 TND
2. **[2 min]** Fatma voit les tontines recommandées par l'IA → rejoint → signe le contrat PDF
3. **[2 min]** Back-office : nouveau membre → score IA calculé → dashboard mis à jour
4. **[2 min]** Pitch modèle économique : argent informel capté → pipeline micro-crédit

---

_WE — Hackathon Finnovo 2025 · Équipe de 5 · 24h_
