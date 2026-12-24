# Meridian

Journal de trading complet, privé et bilingue (français, anglais). Il fonctionne dans le navigateur, hors ligne, et peut se synchroniser entre appareils.

*A complete, private, bilingual trading journal. Runs in the browser, works offline, optional cloud sync. English summary at the end.*

## Fonctionnalités

| Famille | Contenu |
|---|---|
| Espace de trading | Tableau de bord, journal, plan de trade, calendrier de performance, annonces économiques, analyses |
| Risque et capital | Calcul de position, gestion du risque, comptes, suivi de copie, prop firms, retraits |
| Développement du trader | Plan de trading (texte, Word, PDF), coach gratuit, psychologie, suivi des erreurs, routine, rappels, bilans de semaine et du mois |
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

## Activer les comptes en ligne (facultatif)

Avec une base Postgres, chaque personne crée un compte (nom d'utilisateur et mot de passe) et retrouve son journal sur tous ses appareils.

1. Dans Vercel, ouvre le projet, puis Storage, puis Create Database, et choisis **Neon** (offre gratuite).
2. Relie la base au projet. Vercel ajoute lui-même `DATABASE_URL`.
3. Redéploie. Les tables se créent seules à la première inscription.

Les mots de passe et les codes de secours ne sont jamais enregistrés en clair. Comme il n'y a pas d'e-mail, le code de secours affiché à l'inscription est le seul moyen de remplacer un mot de passe oublié. Les journaux sont stockés sans chiffrement de bout en bout : le propriétaire de la base peut techniquement les lire. Chaque compte dispose de 60 Mo.

En local, `MERIDIAN_LOCAL_DB=1 npm run dev` active les comptes avec une base temporaire.

## Le coach et le plan de trading

- **Mon plan de trading** : écris ton plan, ou importe un fichier Word (.docx) ou PDF de 3 Mo au plus. L'app repère les règles courantes (risque, trades par jour, ratio, horaires, marchés, annonces) et te les fait vérifier. Un PDF scanné, sans texte, n'est pas lisible.
- **Le coach** compare tes trades à ce plan, suit tes erreurs courantes, tient compte des annonces majeures et te conseille pendant la saisie d'un trade.

Le coach applique des règles fixes sur l'appareil. Il est gratuit, fonctionne sans clé et n'envoie rien. Ce n'est pas une IA générative : il ne comprend pas le texte libre au-delà des règles repérées.

## Annonces et rappels

- Les annonces viennent du flux public hebdomadaire de Forex Factory, relayé par `api/calendar.ts`. Ce flux n'est pas garanti et ne contient pas les résultats publiés. Vérifie ses conditions avant un usage commercial.
- Les rappels s'affichent quand Meridian est ouvert, même en arrière-plan. App fermée, utilise le fichier agenda (`.ics`) de la page Rappels.
- Une annonce proche d'un trade est gardée avec lui à l'enregistrement : les trades plus anciens ou importés n'ont pas cette information.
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
api          fonctions serveur : annonces économiques, comptes et synchronisation
tests        calculs, exports, synchronisation sur un vrai Postgres
```

React, TypeScript, Vite, Dexie (IndexedDB), Neon Postgres, Three.js, Lightweight Charts™ de [TradingView](https://www.tradingview.com/).

## English

Requires Node.js 22+. Run `npm install` then `npm run dev`. To publish, import the repository at vercel.com/new. Data stays in each visitor's browser unless you connect a Neon Postgres database in Vercel (Storage), which sets `DATABASE_URL` and turns on accounts with a username and password. The coach is free and rule-based, and runs on the device: it checks trades against the plan you write or import (.docx, PDF).
