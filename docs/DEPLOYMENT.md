# Déploiement

## Base

1. Crée un projet Supabase.
2. Dans Authentication, active l'email et le mot de passe. Le mot de passe minimum côté formulaire est de 8 caractères.
3. Applique `supabase/migrations/*.sql` dans l'ordre lexicographique.
4. Vérifie qu'un utilisateur de test peut créer un workspace et qu'un second compte ne voit pas ses lignes.

Avant une migration sur une base qui contient déjà des données : Dashboard Supabase → Database → Backups, ou un export SQL. Les migrations de ce dépôt sont additives. N'utilise pas `supabase db reset` sur cette base.

## Application

Le build Next.js n'a pas besoin de la clé secrète.

```bash
npm install
npm run lint
npm test
npm run build
npm run start
```

Variables de production, les mêmes que `.env.example` :

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Sur Vercel ou un autre hébergeur Node, configure ces deux variables puis lance `npm run build`. Le site doit être servi en HTTPS.

## Sauvegarde

- Active les sauvegardes automatiques du projet Supabase.
- Avant chaque migration, télécharge un backup logique.
- Les exports imprimables ne remplacent pas la base : ils ne contiennent pas le CRM.

## Ce qui n'est pas déployé

- Pas d'envoi d'email d'invitation.
- Pas d'OCR.
- Pas de prestataire de paiement. Les abonnements restent une saisie.
