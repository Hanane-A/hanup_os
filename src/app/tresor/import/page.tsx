import Link from "next/link";
import MigrationNotice from "@/components/MigrationNotice";
import ImportTool from "@/components/tresor/ImportTool";
import { currentTimeMs } from "@/lib/clock";
import { dayKey } from "@/lib/format";
import { loadFinance } from "@/lib/finance/load";
import { getAppContext } from "@/lib/workspace";

export default async function ImportPage() {
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const finance = await loadFinance(ctx);
  if (!finance.ready) {
    return (
      <div className="space-y-4">
        <h1>Importer un relevé</h1>
        <MigrationNotice />
      </div>
    );
  }
  const year = Number(dayKey(currentTimeMs(), ctx.workspace.timezone).slice(0, 4));
  const accounts = finance.accounts
    .filter((a) => a.status === "active")
    .map((a) => ({ id: a.id, name: a.name, scope: a.scope, openingDate: a.openingDate }));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1>Importer un relevé</h1>
        <Link href="/tresor" className="mono text-[12px] text-[#00d678]">
          ← Trésor
        </Link>
      </header>
      {accounts.length === 0 ? (
        <p className="mono text-[12px] text-[#8f8f89]">Aucun compte actif. Active un compte dans le Trésor.</p>
      ) : (
        <ImportTool
          workspaceId={ctx.workspace.id}
          userId={ctx.user.id}
          accounts={accounts}
          categories={finance.categories.filter((c) => c.direction !== "income").map((c) => ({ id: c.id, name: c.name }))}
          sources={finance.sources.map((s) => ({ id: s.id, name: s.name }))}
          year={year}
        />
      )}
    </div>
  );
}
