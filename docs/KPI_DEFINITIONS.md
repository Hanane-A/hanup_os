# Définitions des KPI

Les formules sont dans `src/lib/kpi/formulas.ts` et couvertes par `formulas.test.ts`. Une période a un début inclus et une fin exclue, calculés dans le fuseau du workspace.

Les montants sont des saisies. L'application ne connaît pas les paiements encaissés, le chiffre d'affaires facturé ni la valeur contractuelle. Le MRR affiché est un revenu récurrent **saisi**.

## Productivité

- **Terminées** : statut `done` et `completed_at` dans la période. Une tâche terminée sans date est exclue et déclenche `incomplete_completion_dates`.
- **Taux de réalisation du planning** : tâches terminées / tâches prévues éligibles. Une tâche est prévue si un bloc de la période lui est assigné. Annulées et reportées sont hors dénominateur et affichées à part. En cours compte comme partielle, pas comme terminée. À temps : terminée sans échéance, ou clôturée au plus tard à l'échéance. Sans bloc sur la période, le taux est absent.
- **Taux sur les échéances** : terminées / (terminées + tâches encore ouvertes dont l'échéance tombe dans la période, ou sans échéance et créées dans la période). Les annulées sont hors dénominateur. Les reportées encore ouvertes y restent.
- **Reportées** : statut `postponed` et `updated_at` dans la période.
- **En retard sur la période** : ouvertes, avec une échéance dans la période. Le retard « maintenant » (`overdueNow`) compte toute échéance déjà passée, quel que soit le filtre.
- **Respect des engagements** : minutes des blocs `done` / minutes des blocs prévus. `skipped` est hors dénominateur. `moved` reste prévu. Une modification validée n'est donc pas une absence.
- **Temps focus** : somme des `focus_minutes` des bilans de la période. Sans bilan ce jour-là, les `time_entries` comptent. Les sessions du chronomètre ne s'ajoutent que pour un jour sans `time_entries`. Avertissement `focus_prefer_manual` si un bilan existe déjà.
- **Prévu / réalisé** : sommes des bilans de la période. Sans bilan, la valeur est absente, pas zéro.

## Commercial

- **Prospects créés** : opportunités dont `created_at` est dans la période.
- **Interactions** : nombre d'activités dans la période.
- **Comptes uniques** : comptes distincts de ces activités.
- **Comptes contactés** : comptes distincts ayant un appel, un email, un message, un contact, une relance, un rendez-vous, une démonstration ou un essai. Une réponse seule ne compte pas comme un contact.
- **Conversion** : gagnées / (gagnées + perdues) d'après `won_at` et `lost_at` dans la période. Les opportunités ouvertes sont hors dénominateur. Avertissement `conversion_excludes_open` s'il en reste.
- **Cycle de vente** : médiane des jours entre création et gain, pour les gains de la période.

Le pipeline affiché sur le dashboard est l'état actuel des étapes, pas un flux de la période.

## Revenu

- **MRR** : somme des mensualités nettes des abonnements `active` et `past_due`, en euros. Net = montant moins remise, plancher à zéro. Un annuel vaut `net / 12`, arrondi au centime. Essai, pause, suspendu, résilié et expiré valent 0. Un essai avec un montant saisi est signalé et ignoré. Ce n'est ni un encaissement ni une valeur de contrat.
- **Clients payants** : comptes distincts ayant au moins un abonnement `active`.
- **Abonnements actifs** : nombre de lignes `active`. `past_due` est compté à part et reste dans le MRR.
- **Nouveaux** : abonnements dont le début est dans la période et dont le statut n'est pas `trial`.
- **Résiliations** : statut `cancelled` et `cancelled_at` dans la période.
- **Churn** : résiliations de la période / (abonnements `active` + `past_due` + résiliations de la période). Le stock de début est reconstitué, ce n'est pas un snapshot. Avertissement `churn_reconstructed`.
- **CAC** : coûts en euros qui chevauchent la période / nouveaux abonnements de la période. Sans coût saisi, le CAC n'est pas calculé (`cac_missing`). Un coût qui dépasse la période est pris en entier (`cost_not_prorated`).
- Une autre devise que l'euro est exclue (`currency_ignored`). Il n'y a pas de conversion.

## Indicateurs de produit

Chaque produit porte une liste `kpi_definitions`. `product_events` additionne les quantités saisies sur la période. Un produit sans définition n'affiche que les KPI commerciaux généraux, filtrés par son identifiant.
