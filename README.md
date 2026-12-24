# Meridian

Journal de trading complet, privé et bilingue (français, anglais). Il fonctionne dans le navigateur, hors ligne, et peut se synchroniser entre appareils.

*A complete, private, bilingual trading journal. Runs in the browser, works offline, optional cloud sync. English summary at the end.*

## Fonctionnalités

| Famille | Contenu |
|---|---|
| Espace de trading | Tableau de bord, journal, plan de trade, calendrier de performance, annonces économiques, analyses |
| Risque et capital | Calcul de position, gestion du risque, comptes, suivi de copie, prop firms, retraits |
| Développement du trader | Coach (semaine, mois, année), psychologie, suivi des erreurs, routine, rappels, bilans de semaine et du mois |
| Laboratoire | Backtesting (replay et test de règles), stratégies, formation, galerie de captures |
| Rapports | PDF, Excel, CSV, impression |
| Utilisateur et système | Profils, compte en ligne, synchronisation, hors ligne, sauvegarde, personnalisation |

Chaque page a son décor 3D animé. Réglages permet de le figer ou de le couper. Le bouton soleil ou lune change de thème.

Raccourcis : `N` ajoute un trade, `Ctrl K` ouvre la recherche.

## Lancer sur ton ordinateur

Il faut [Node.js](https://nodejs.org) 22 ou plus récent.

```bash
npm install
npm run dev
```

`npm test` lance les tests, `npm run build` crée la version de production dans `dist/`.

## Publier sur Vercel

1. Envoie ce dossier dans un dépôt GitHub.
2. Sur [vercel.com/new](https://vercel.com/new), importe le dépôt. Les réglages sont déjà dans `vercel.json`.
3. Clique sur Deploy. Toute personne qui a le lien peut alors créer son journal.

Sans autre réglage, chaque visiteur garde ses données dans son propre navigateur.

## Ajouter les comptes en ligne (facultatif)

Les comptes et la synchronisation utilisent [Supabase](https://supabase.com).

1. Crée un projet Supabase.
2. Ouvre SQL Editor, colle le contenu de `supabase/schema.sql`, puis exécute-le.
3. Dans Authentication, URL Configuration, mets l'adresse de ton site Vercel dans Site URL.
4. Dans Vercel, Settings, Environment Variables, ajoute `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`, puis redéploie.

La clé « anon » (ou « publishable ») est faite pour être publique : les règles de sécurité de la base isolent chaque utilisateur. **N'utilise jamais la clé `service_role` ici.** En local, copie `.env.example` vers `.env`.

## Activer le coach IA (facultatif)

Sans réglage, le coach donne une analyse calculée sur l'appareil, gratuite et hors ligne. Pour ajouter les commentaires de Claude, l'IA d'Anthropic :

1. Crée une clé sur [platform.claude.com](https://platform.claude.com) et fixe une limite de dépenses mensuelle.
2. Dans Vercel, Settings, Environment Variables, ajoute `ANTHROPIC_API_KEY` et `COACH_ACCESS_CODE` (12 caractères ou plus, difficile à deviner), puis redéploie.
3. Donne le code aux personnes que tu autorises. **Chaque commentaire est facturé sur ta clé.**

La clé reste sur le serveur. **Ne la préfixe jamais par `VITE_`**, cela la rendrait publique. Le modèle utilisé demande à Anthropic de conserver les échanges 30 jours. L'app envoie les chiffres de la période, et les notes seulement si l'utilisateur coche la case.

En local, mets ces deux variables dans `.env`.

## Annonces et rappels

- Les annonces viennent du flux public hebdomadaire de Forex Factory, relayé par `api/calendar.ts`. Ce flux n'est pas garanti et ne contient pas les résultats publiés. Vérifie ses conditions avant un usage commercial.
- Les rappels s'affichent quand Meridian est ouvert, même en arrière-plan. App fermée, utilise le fichier agenda (`.ics`) de la page Rappels.
- Ces deux fonctions ont besoin du dossier `api/`, donc de Vercel ou d'un hébergeur compatible.

## À savoir

- Un journal local n'a pas de mot de passe. Toute personne qui utilise le même navigateur peut l'ouvrir.
- Effacer les données du navigateur efface un journal local. Télécharge une sauvegarde régulièrement.
- Les règles prop firm sont calculées sur les trades clôturés. Le tableau de bord de ta firme fait foi.
- Meridian n'envoie aucun ordre et ne donne aucun conseil financier.
- Les montants ne sont pas convertis entre devises.

## Code

```
src/lib      données, statistiques, risque, backtest, synchronisation (sans interface)
src/ui       composants, graphiques, éditeur de trade, navigation
src/pages    un fichier par famille
api          fonctions serveur : coach IA, annonces économiques
supabase     schéma de la base en ligne
tests        calculs, exports, synchronisation sur un vrai Postgres
```

React, TypeScript, Vite, Dexie (IndexedDB), Supabase, Three.js, Lightweight Charts™ de [TradingView](https://www.tradingview.com/).

## English

Requires Node.js 22+. Run `npm install` then `npm run dev`. To publish, import the repository at vercel.com/new. Data stays in each visitor's browser unless you connect Supabase: run `supabase/schema.sql`, then set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Never use the `service_role` key. For AI coach comments, set `ANTHROPIC_API_KEY` and `COACH_ACCESS_CODE` (12+ characters) on the server; every comment is billed to that key. Never prefix them with `VITE_`.
