export default function MigrationNotice() {
  return (
    <p role="alert" className="rounded border border-amber-300 bg-amber-50 p-4 text-sm">
      Les tables de cette section ne sont pas encore dans la base. Applique les
      migrations de <span className="font-medium">supabase/migrations</span> dans
      l&apos;ordre, sur le projet Supabase, puis recharge la page.
    </p>
  );
}
