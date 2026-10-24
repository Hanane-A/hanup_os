# Backlog

## Déjà en place

- Inscription, connexion, déconnexion, protection des routes, workspace, rôles owner / admin / member, RLS.
- Produits, projets, catégories, y compris un ajout de catégorie.
- Disponibilités récurrentes et événements ponctuels.
- Tâches avec statut, priorité, durée, produit via le projet, répétition hebdomadaire simple.
- Génération déterministe, brouillon versionné, édition de bloc, report, validation, conservation des blocs passés.
- Impression navigateur, portrait ou paysage. Manifeste PWA, sans cache hors ligne.
- Bilan quotidien, temps saisi, chronomètre facultatif, historique des tâches.
- CRM : prospect, canal, qualification, recherche, activité, pipeline, gain, perte, abonnement saisi avec remise et historique de prix.
- Objectifs individuels ou collectifs.
- KPI de productivité, commerce et MRR, filtres jour / semaine / mois / produit / projet / utilisateur / canal.
- Bilan de semaine : faits d'un côté, suggestions de l'autre.

## À corriger quand la base sera migrée

- Appliquer `supabase/migrations` de `001` à `007` sur le projet Supabase réel, après une sauvegarde, puis refaire le parcours connecté.
- Les tests RLS n'ont pas été exécutés contre Postgres. Le test statique ne prouve pas qu'une politique est correcte.
- Le manifeste PWA n'a pas d'icônes PNG 192 et 512. L'installation depuis le navigateur peut rester indisponible.

## Incomplet, assumé

- OCR et lecture PDF : le fichier peut être déposé dans le bucket privé, mais rien n'est extrait. La confirmation des créneaux reste manuelle. Aucun envoi vers un service externe.
- Les invitations produisent un lien. Aucun email n'est envoyé.
- Pas de Stripe ni d'autre paiement. Le MRR n'est pas un encaissement. La valeur contractuelle n'est pas suivie.
- Un seul workspace est montré dans l'interface.
- Le calendrier est une grille de jours, pas un glisser-déposer.
- Le PDF est « Imprimer ou enregistrer en PDF », pas un fichier généré côté serveur.
- Les indicateurs spécifiques (salons, trajets, établissements) sont des compteurs saisis, pas des modules métier de chaque produit.
- Pas de mode hors ligne, pas de calendrier externe, pas de prévision commerciale avancée, pas de hiérarchie d'équipe au-delà de owner, admin et member.

## Risques

- La migration 007 active l'historique des tâches, les créneaux de temps, les remises, les objectifs collectifs et le stockage des imports. Avant ça, les écrans déjà en place continuent avec les colonnes actuelles.
- Next.js 16 signale que `src/middleware.ts` est déprécié au profit de `proxy`. Le build actuel passe encore. La migration n'a pas été faite : la doc locale du package ne décrit pas le nouveau fichier.
