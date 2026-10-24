# HANUP OS

Outil interne de pilotage : semaine, tâches, bilans, CRM et indicateurs. Les chiffres affichés viennent des données saisies. Il n'y a pas de jeu de démonstration présenté comme réel.

## Prérequis

- Node.js 20.9 ou plus
- Un projet Supabase (PostgreSQL, Auth)
- Git

## Installation

```bash
npm install
cp .env.example .env.local
```

Renseigne `.env.local` avec l'URL du projet et la clé `anon` publique. Ne commite jamais `.env.local`.

Applique ensuite les fichiers de `supabase/migrations` dans l'ordre, dans le SQL editor Supabase ou avec la CLI Supabase. Le dernier fichier ajoute le CRM, les bilans, les objectifs et les invitations.

```bash
npm run dev
```

L'application est sur http://localhost:3000.

## Scripts

- `npm run dev` — serveur de développement
- `npm run build` — build de production
- `npm run start` — sert le build
- `npm run lint` — ESLint
- `npm test` — tests unitaires (Vitest)

## Parcours

1. Créer un compte, puis le workspace. Les quatre produits HANUP et les catégories de départ sont créés avec le workspace.
2. Renseigner les disponibilités et, si besoin, importer un emploi du temps.
3. Ajouter des tâches et des objectifs.
4. Générer la semaine, ajuster les blocs, valider.
5. Imprimer depuis Mon planning.
6. Clôturer la journée, puis ouvrir le bilan de semaine.
7. Ajouter un prospect, une activité, le passer en gagné, puis saisir un abonnement.

## Variables

| Nom | Rôle |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clé publique `anon`, limitée par les politiques RLS |

Aucune clé secrète n'est utilisée par le navigateur.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Base de données](docs/DATABASE.md)
- [Moteur de planning](docs/PLANNING_ENGINE.md)
- [Définitions des KPI](docs/KPI_DEFINITIONS.md)
- [Sécurité](docs/SECURITY.md)
- [Déploiement](docs/DEPLOYMENT.md)
- [Journal](docs/CHANGELOG.md)
- [Backlog](docs/BACKLOG.md)
