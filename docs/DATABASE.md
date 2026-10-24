# Base de données

Les migrations sont dans `supabase/migrations` et doivent être appliquées dans l'ordre des noms de fichiers. Aucune migration ne supprime de données existantes.

## 001 — Espaces

`workspaces`, `profiles`, `workspace_members`. Rôles `owner`, `admin`, `member`. Fonctions `is_workspace_member`, `has_workspace_role`, `create_workspace`. Un profil est créé à l'inscription.

## 002 — Produits, projets, catégories

Un projet ne peut référencer qu'un produit du même workspace. `seed_default_data` insère les quatre produits HANUP et six catégories. Depuis la migration 006, `create_workspace` appelle ce seed.

## 003 — Disponibilités, événements, tâches

Règles récurrentes par jour de semaine, avec validité et fuseau. Événements datés. Tâches avec priorité 1 à 4, durée 5 à 1440 minutes, statuts `todo`, `in_progress`, `done`, `postponed`, `cancelled`.

## 004 et 005 — Plannings

`weekly_plans` versionnés (`draft`, `proposed`, `validated`, `archived`) et `plan_task_assignments`. Un planning validé ne peut qu'être archivé. Une seule version validée par utilisateur et par semaine. `validate_weekly_plan` archive l'ancienne puis valide la nouvelle.

## 006 — CRM, bilans, objectifs, invitations

- `tasks.completed_at` est posé quand le statut passe à `done`.
- `objectives` avec horizon et cible facultative.
- `daily_reviews` unique par personne et par jour, `daily_review_items`, `focus_sessions` sans chevauchement.
- `accounts` (nom unique dans le workspace, insensible à la casse), `contacts`, `opportunities`, historique d'étapes, `commercial_activities`.
- `subscriptions` : montant récurrent saisi, pas un paiement.
- `product_events` et `acquisition_costs`.
- `workspace_invitations` et fonctions `invite_member`, `preview_invitation`, `accept_invitation`, `revoke_invitation`.
- `schedule_imports`. `calendar_events.import_id` référence cet import.
- `products.kpi_definitions` : liste `{ "key", "label" }` lue par l'interface.

## 007 — Historique, temps, prix, objectifs collectifs

Correspondance avec le vocabulaire de la spec, sans doubler les tables :

| Spec | Table utilisée |
| --- | --- |
| prospects | `accounts` + `opportunities` |
| customers | compte gagné ou abonnement payant, pas une seconde table |
| activities | `commercial_activities` |
| goals | `objectives` |
| time_entries | `time_entries` |
| task_events | `task_events` |

- `task_events` journalise création, statut et champs importants.
- Une tâche dont `recurrence_config` vaut `{ "freq": "weekly" }` ouvre la suivante quand elle passe à `done`.
- `time_entries` : source `manual` ou `timer`. Un chevauchement pour la même personne est refusé.
- `subscription_changes` trace statut, prix, remise et périodicité. Statuts ajoutés : `paused`, `expired`. `suspended` reste valable.
- `discount_cents` et `source` sur les abonnements. Le MRR utilise le montant net, plancher à zéro. Essai, pause, suspendu, résilié et expiré valent 0.
- Opportunité : `source`, `qualification`, `next_action_at`. Types d'activité ajoutés : appel, email, message, relance.
- `objectives.owner_user_id` peut être nul : objectif collectif. `created_by` doit être l'utilisateur connecté.
- `schedule_imports` gagne `storage_path`, `extracted_data`, `validated_at`. Le bucket privé `schedule-imports` ne laisse lire un fichier qu'à son dossier utilisateur. L'extraction PDF ou photo n'est pas faite : la confirmation reste manuelle.

## RLS

Chaque table publique a le RLS activé. Les fonctions d'aide sont `security definer` pour éviter la récursion des politiques. Les disponibilités, événements, bilans et imports restent privés à leur auteur ; un owner ou un admin peut les lire. Le CRM est visible par les membres du workspace.

## Sauvegarde

Avant d'appliquer une migration sur une base déjà utilisée, exporte le projet depuis Supabase (sauvegarde logique). Ces migrations sont additives. N'exécute pas de `reset` ni de suppression de schéma.
