# Journal

## 2026-10-24

Le socle déjà présent est conservé : auth, workspace, produits, disponibilités, tâches, moteur de planning 1.0 et plannings versionnés.

Ajouts :

- Migration `20261024_006` : objectifs, bilans, sessions focus, CRM, abonnements saisis, coûts d'acquisition, compteurs produit, invitations, imports d'horaires. Le seed des quatre produits part avec la création du workspace.
- Moteur 1.1.0 : les blocs passés ou déjà réalisés d'un planning validé sont conservés lors d'une nouvelle génération.
- Dashboard, objectifs, bilan du jour, bilan de semaine, CRM, performance, impression A4, profil, membres, import CSV.
- Formules de KPI testées, avec les avertissements de dénominateur.
- Documentation dans `docs/`.
- Migration `20261024_007` : historique des tâches, répétition hebdomadaire, créneaux de temps, historique de prix, remise, objectifs collectifs, canal commercial, stockage privé des imports. Manifeste installable, sans service worker.

Non fait dans cet environnement : application des migrations sur un projet Supabase, extraction automatique des PDF et des photos, et parcours navigateur connecté. Voir le backlog.
