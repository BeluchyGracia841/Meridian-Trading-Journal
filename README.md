<picture><source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg"><img src="docs/logo-light.svg" alt="Meridian" width="340"></picture>

# Meridian

Journal de trading complet, privé et en quatre langues (français, anglais, créole haïtien, espagnol). Il fonctionne dans le navigateur, même hors ligne, sans serveur de données.

*A complete, private, bilingual trading journal. Runs in the browser, works offline, no data server. English summary at the end.*

## Fonctionnalités

| Famille | Contenu |
|---|---|
| Espace de trading | Tableau de bord, journal, plan de trade, calendrier de performance, annonces économiques, analyses |
| Risque et capital | Calcul de position, gestion du risque, comptes, suivi de copie, prop firms (évaluation, vérification, financé), retraits et dépenses |
| Développement du trader | Plan de trading (texte, Word, PDF), coach gratuit, psychologie, suivi des erreurs, routines personnelles, rappels, bilans de semaine et du mois |
| Laboratoire | Backtesting (replay et test de règles), stratégies, formation, galerie de captures |
| Rapports | PDF, Excel, CSV, impression, et un fichier Excel par trade depuis le journal |
| Utilisateur et système | Comptes avec mot de passe, hors ligne, sauvegarde, personnalisation |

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

Il n'y a rien d'autre à régler : chaque personne crée son compte (nom d'utilisateur et mot de passe) et ses données restent dans son propre navigateur.

## Journal, risque et calendrier

- **Formulaire de trade** : chaque case a une courte explication, que l'on peut masquer. L'app propose aussi le risque et le résultat calculés d'après les prix (marchés cotés en dollars, estimation à vérifier).
- **Journal** : trades à compléter, trades à revoir, filtres et enseignements tirés de tes propres résultats.
- **Gestion du risque** : réponse claire à « puis-je trader maintenant ? », limites jour, semaine et mois, positions ouvertes, respect de la taille, taux de réussite nécessaire et simulation des 100 prochains trades.
- **Calendrier** : affichage en argent, en R ou en respect du plan, note et repos par jour, objectifs du mois et habitudes.

## Analyses, comptes, rapports et galerie

- **Analyses** : quatre vues (performance, comptes, moments, comportement), comparaison avec la période précédente, profil de trader noté sur 100, 15 façons de grouper les résultats.
- **Comptes** : courbe de solde, objectif, détail par compte, dépôts et sorties, correction du solde, archivage, relevé PDF.
- **Rapports** : graphiques à l'écran, dans le PDF et à l'impression, choix des parties, commentaire, fichier Excel détaillé.
- **Galerie** : une carte par capture, rapport complet du trade, légende, suppression (une ou plusieurs), comparaison de deux captures, entraînement de l'œil.

## Psychologie, stratégies et formation

- **Psychologie** : point du matin, bilan du soir, engagements « si… alors… » rappelés pendant la respiration, effet du sommeil, de l'humeur et du stress, réactions après un gain ou une perte.
- **Stratégies** : verdict à partir de 30 trades avec fourchette probable, comparaison, checklist avant d'entrer, états (tradée, en test, en pause), modèles, variantes, fiche PDF.
- **Formation** : 14 leçons courtes avec question, leçons conseillées d'après les trades, quiz, notes à réviser à intervalles croissants, lexique.

## Annonces économiques et suivi des erreurs

- **Calendrier** : heures à éviter aujourd'hui, jours de la semaine, explication de chaque annonce, scénario avant, résultat noté après.
- **Mes infos** : un lien ou un texte trouvé ailleurs, avec sa source, son marché et son importance. Avec une heure, l'info entre dans le calendrier, les rappels et les contrôles du coach. Tout reste sur l'appareil, sauf si on appuie sur Partager.
- **Mes trades et les annonces** : résultat des trades pris près des annonces, comparé aux autres.
- **Suivi des erreurs** : limite par semaine, jours sans erreur, tendance, coût, moments et déclencheurs, historique, réponse personnelle à chaque erreur.

## Tableau de bord, plan de trade et coach

- **Tableau de bord** : feu vert, orange ou rouge pour chaque compte, liste « Ma journée », chiffres par période comparés à la précédente, mois en couleurs. Les blocs se choisissent dans les réglages.
- **Plan de trade** : vérification des niveaux, du ratio, du plan et des annonces, taille conseillée, checklist avant d'entrer, suivi des idées prises et écartées. Un trade noté avec « J'entre » reste relié à son plan.
- **Coach** : priorité à travailler jusqu'à 20 trades sans la répéter, coût de chaque habitude, progrès par groupe de 10 trades, 7 questions avec réponse chiffrée, bilan en PDF.

## Suivi de copie, bilans et réglages

- **Suivi de copie** : chaque copie est comparée au trade principal (résultat attendu, réel, écart et cause probable). L'onglet « À vérifier » liste les copies oubliées, encore ouvertes ou trop éloignées, à corriger sur place. Écart accepté réglable, export CSV.
- **Bilan de semaine et bilan du mois** : graphique, meilleur et pire, résultat et discipline jour par jour, suggestions tirées de tes chiffres, enregistrement automatique, objectif vérifié par l'app au bilan suivant, anciens bilans avec recherche, PDF. Le mois ajoute les comptes, les retraits, tes leçons de la semaine et la vue de l'année.
- **Réglages** : taille du texte, format de l'heure, montants arrondis, première page et compte affiché, favoris, pages masquées, liens personnels, raccourcis clavier, verrouillage automatique, rappel de sauvegarde, son des rappels, installation comme application.

## Profil, rappels et calcul de position

- **Calcul de position** : par distance ou avec les vrais prix, risque en % ou en montant, ou l'inverse (« que risque ma taille ? »). Commission, spread et valeur du pip mémorisés pour chaque marché, marchés personnels, sorties en plusieurs parties, réussite nécessaire, marge, et la taille pour chaque compte. Le résultat est comparé à tes règles, tes limites et celles de ta prop firm, puis noté dans le journal ou le plan de trade.
- **Rappels** : ouvertures de marché, fin de journée, journal, bilans, retraits, et tes propres rappels (chaque semaine ou une fois). Liste des 7 prochains jours, « dans 10 min », pause, heures calmes, fichier agenda.
- **Profil** : photo, style, chiffres clés, activité jour par jour, étapes qui récompensent la régularité, image à partager sans aucun montant, état de la sécurité du journal, nouveau code de secours.

## Le coach et le plan de trading

- **Mon plan de trading** : écris ton plan, ou importe un fichier Word (.docx) ou PDF de 4 Mo au plus. L'app repère les règles courantes (risque, trades par jour, ratio, horaires, marchés, annonces) et te les fait vérifier. Un PDF scanné, sans texte, n'est pas lisible.
- **Plans enregistrés** : une fois enregistré, le plan s'affiche en sections, avec ses règles, et le formulaire se vide pour en écrire un autre. On peut garder plusieurs plans ; le coach en suit un seul, au choix. Chaque plan se modifie, se duplique, se supprime, s'exporte en PDF et garde ses 10 versions précédentes. La page montre aussi les trades qui le respectent et ce qui manque au plan.
- **Le coach** compare tes trades à ce plan, suit tes erreurs courantes, tient compte des annonces majeures et te conseille pendant la saisie d'un trade.

Le coach applique des règles fixes sur l'appareil. Il est gratuit, fonctionne sans clé et n'envoie rien. Ce n'est pas une IA générative : il ne comprend pas le texte libre au-delà des règles repérées.

Si un trade sort du plan, des règles de la prop firm ou tombe près d'une annonce majeure, le coach affiche ses raisons avant l'enregistrement. Le trader peut revoir le trade ou le prendre quand même : l'avis reste alors noté avec le trade.

## Routines

- Un nouveau journal commence sans routine : le trader écrit les siennes (étapes, jours, heure, minutes par étape) ou part d'un modèle facultatif. L'ancienne liste de tâches peut être reprise en un clic.
- Une routine se modifie, se duplique, se met en pause ou se supprime. Les jours passés gardent leurs étapes d'origine.
- Mode guidé étape par étape avec minuteur, jours de repos, notes, routines à la demande (après une perte, par exemple).
- Suivi : séries, calendrier du mois, étapes les plus oubliées et comparaison des résultats avec et sans la routine.

## Prop firms

- Vue d'ensemble de tous les challenges : capital financé, taux de réussite, frais, retraits, bilan par firme.
- Chaque compte affiche la perte encore possible aujourd'hui, un risque conseillé par trade, ce qu'il reste à gagner, les délais et le prochain retrait.
- « Phase réussie » crée la phase suivante avec un solde neuf. « Compte perdu » range le compte dans Terminés, d'où il peut être recommencé ou rouvert.
- Un coach par compte : quoi faire maintenant selon la phase et les règles de la firme, et ce que montrent les trades. En haut de page, la priorité de chaque compte.
- Statistiques par compte et par phase : réussite, facteur de profit, drawdown, résultats par marché, session et jour.
- Rapport financier par semaine, par mois ou sur tout le compte, à jour après chaque trade clôturé, exportable en PDF et Excel.
- Règles facultatives : trailing bloqué au solde initial, régularité, délai, taille maximum, annonces, week-end.
- Un retrait enregistré est la part du trader. Le solde du compte baisse aussi de la part de la firme.

## Retraits

- **Coach** : profit de chaque compte, part du trader après le partage de la firme, maximum prudent, date possible et montant conseillé. Les comptes financés passent d'abord ; un compte propre garde la moitié de son profit. Un challenge ne compte pas, son profit est virtuel. Le trader reste libre d'enregistrer n'importe quel montant.
- **Mes dépenses** : import Excel (.xlsx), Word (.docx), PDF ou CSV, ou texte libre (« Je paie 800 de loyer et 60 par semaine de transport »). Les lignes trouvées sont vérifiées avant d'être enregistrées. Les fichiers sont lus sur l'appareil et ne sont pas conservés.
- **Répartition** : un exemple qui paie d'abord les impôts mis de côté et les dépenses par ordre d'importance, puis partage le reste entre épargne, trading et argent libre. Les pourcentages se règlent.
- **Historique et rapport** : par semaine ou par mois, prop firms, comptes propres ou tous, en PDF et Excel.

## Annonces et rappels

- Les annonces viennent du flux public hebdomadaire de Forex Factory, relayé par `api/calendar.ts`. Ce flux n'est pas garanti et ne contient pas les résultats publiés. Vérifie ses conditions avant un usage commercial.
- Les rappels s'affichent quand Meridian est ouvert, même en arrière-plan. App fermée, utilise le fichier agenda (`.ics`) de la page Rappels.
- Une annonce proche d'un trade est gardée avec lui à l'enregistrement : les trades plus anciens ou importés n'ont pas cette information.
- Ces deux fonctions ont besoin du dossier `api/`, donc de Vercel ou d'un hébergeur compatible.

## À savoir

- Un compte existe seulement dans le navigateur où il a été créé. Pour changer d'appareil, télécharge une sauvegarde et restaure-la là-bas.
- Effacer les données du navigateur efface le journal. Télécharge une sauvegarde régulièrement.
- Le mot de passe verrouille l'écran d'accueil. Il ne chiffre pas les données : une personne experte ayant accès à l'appareil pourrait les lire.
- Le code de secours affiché à l'inscription est le seul moyen de remplacer un mot de passe oublié.
- Les règles prop firm sont calculées sur les trades clôturés. Le tableau de bord de ta firme fait foi.
- Meridian n'envoie aucun ordre et ne donne aucun conseil financier.
- Les montants ne sont pas convertis entre devises.

## Code

```
src/lib      données, statistiques, risque, backtest, comptes (sans interface)
src/ui       composants, graphiques, éditeur de trade, navigation
src/pages    un fichier par famille
api          fonction serveur : annonces économiques
tests        calculs, exports, comptes, sauvegarde
```

React, TypeScript, Vite, Dexie (IndexedDB), Three.js, Lightweight Charts™ de [TradingView](https://www.tradingview.com/).

## English

Requires Node.js 22+. Run `npm install` then `npm run dev`. To publish, import the repository at vercel.com/new. Data stays in each visitor's browser. Accounts (username and password) live in that browser too; use a backup file to move to another device. The coach is free and rule-based, and runs on the device: it checks trades against the plan you write or import (.docx, PDF).
