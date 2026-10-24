# Sécurité

## Accès

Le middleware exige une session Supabase, sauf sur la connexion et la page d'invitation. Sans workspace actif, l'utilisateur reste sur l'onboarding ou sur une invitation. La clé utilisée est la clé `anon` publique. Les droits réels sont les politiques RLS.

Les fonctions d'invitation comparent l'email du jeton de session à l'email invité. Un owner ou un admin crée le lien. L'application n'envoie pas d'email.

## Données

- Les plannings, disponibilités, événements, bilans et imports d'horaires sont limités à leur auteur. Owner et admin peuvent les lire.
- Un planning validé est figé par un trigger. Seul l'archivage reste possible, via `validate_weekly_plan`.
- Les fichiers d'emploi du temps confirmés peuvent être déposés dans le bucket privé `schedule-imports`, dans un dossier au nom de l'utilisateur. Les politiques du storage limitent la lecture à ce dossier. Sans bucket, les créneaux confirmés sont quand même enregistrés.
- Aucun document n'est envoyé à un service d'OCR ou d'IA. Une photo ou un PDF n'est pas lu automatiquement.
- Les secrets ne sont pas commités. `.env*` est ignoré, sauf `.env.example` qui ne contient que des noms.

## Contrôles automatiques

`src/lib/security/invariants.test.ts` vérifie que chaque `create table public.*` des migrations a un `enable row level security`, et que le code source ne référence pas de clé service role.

Ces tests ne remplacent pas une exécution des politiques contre une base. Ils n'ont pas été joués ici sur un projet Supabase live.

## À ne pas faire

- Désactiver le RLS pour débloquer un écran.
- Coller une clé `service_role` dans `NEXT_PUBLIC_*`.
- Réinitialiser la base pour « repartir de zéro » sans export préalable.
