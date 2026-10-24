# Architecture

HANUP OS est un monolithe Next.js (App Router, React, TypeScript). PostgreSQL est hébergé par Supabase. L'accès aux données passe par le client Supabase et les politiques RLS : il n'y a pas de clé service role dans l'application.

## Domaines

- Authentification et workspace : `src/middleware.ts`, `src/app/login`, `src/app/onboarding`, `src/app/invitation`.
- Organisation : produits, projets, catégories dans `src/app/projets`.
- Planning : pages `planifier`, `planning`, `planning/imprimer`. Le calcul est dans `src/lib/planning`, sans React ni Supabase.
- Tâches et objectifs : `src/app/taches`, `src/app/objectifs`.
- Bilans : `src/app/bilan` et `src/app/bilan/semaine`.
- CRM et abonnements : `src/app/crm`.
- KPI : formules pures dans `src/lib/kpi`, écran `src/app/performance`.
- Import d'horaires : `src/lib/import` et `src/app/parametres/import`. Le fichier n'est pas envoyé à un service externe.

## Flux de planning

1. Les règles récurrentes et les événements confirmés deviennent des plages occupées (`free-time`, `recurrence`).
2. `planTasks` place les tâches ouvertes dans le temps libre, après l'instant présent.
3. Les blocs d'un planning déjà validé qui sont passés, marqués faits, ou rattachés à une tâche terminée sont verrouillés et recopiés.
4. L'enregistrement crée une nouvelle version brouillon. La validation archive l'ancienne version validée de la même semaine.

## Décisions

- Un seul workspace est affiché : le premier retourné pour l'utilisateur connecté. Le schéma accepte plusieurs appartenances, l'interface non.
- Les produits initiaux sont des lignes de données, avec leurs indicateurs dans `products.kpi_definitions`. Les écrans lisent ces libellés, ils ne les codent pas en dur.
- Le PDF est la boîte d'impression du navigateur. Aucune bibliothèque PDF n'a été ajoutée.
- L'OCR n'est pas branché. L'import PDF ou image ouvre une saisie manuelle, confirmée avant insertion.
- Les abonnements sont saisis à la main. Le MRR n'est pas un encaissement.

## Interface

Tailwind CSS v4, pages serveur pour la lecture, composants client pour les formulaires. La navigation est dans `src/components/Nav.tsx`. Les états vides expliquent la prochaine action. Les avertissements de calcul viennent de `KPI_WARNINGS`.
