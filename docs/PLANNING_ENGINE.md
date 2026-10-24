# Moteur de planning

Version actuelle : `1.1.0`, dans `src/lib/planning/engine.ts`.

Le moteur est une fonction pure. Les mêmes tâches, les mêmes plages libres, la même configuration et les mêmes blocs verrouillés produisent le même résultat. Il ne lit pas l'horloge lui-même : l'appelant fournit `now`.

## Entrées

- Tâches : priorité (1 = la plus haute), durée en minutes, échéance facultative, date de création.
- Plages libres, déjà nettoyées des cours, shifts, rendez-vous, transports, repas, sommeil, sport, repos et contraintes.
- Configuration : fuseau, instant présent, bloc minimum 30 min, bloc maximum 120 min, transition 10 min, plafond quotidien 6 h, seuil de surcharge 80 % du temps libre.
- Blocs verrouillés : ils sont recopiés, retirés du temps libre (avec la transition), et leur durée est déduite de la tâche.

## Règles

- Rien n'est placé avant `now`.
- Deux blocs ne se chevauchent pas. Une transition est réservée après chaque bloc.
- Une tâche trop longue est découpée. Le reste est signalé, pas abandonné en silence.
- L'ordre est déterministe : priorité, échéance, création, identifiant.
- Le plafond quotidien empêche de remplir la journée. Le dépassement est une raison d'échec, pas un motif pour rogner le sommeil : le sommeil doit déjà avoir été retiré des plages libres par les règles de disponibilité.
- Si la charge demandée dépasse 80 % du temps libre restant, un avertissement `overload` est ajouté. Le moteur ne comble pas les trous pour atteindre un quota.
- Des blocs verrouillés qui se chevauchent produisent `locked_conflict`.

## Sortie

Blocs (dont ceux conservés), tâches non placées avec le motif (`insufficient_time`, `deadline_incompatible`, `daily_capacity_exceeded`, `invalid_task`), avertissements, charge, version d'algorithme.

## Fuseau et heure d'été

`zonedToUtc` convertit une heure locale. L'heure ambiguë du passage à l'heure d'hiver garde la première occurrence. L'heure inexistante du passage à l'heure d'été est poussée vers l'avant. Les tests de `recurrence.test.ts` couvrent les nuits du 29 mars 2026 et du 25 octobre 2026.

## Ce que le moteur ne fait pas

Il ne déplace pas un cours ou un shift : ces événements ne sont pas des tâches. Il ne supprime pas une tâche difficile : elle reste dans `unplaced`. Il ne modifie pas un planning validé : la page crée une nouvelle version.
