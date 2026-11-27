import Link from "next/link";
import MigrationNotice from "@/components/MigrationNotice";
import DecisionForm from "@/components/decisions/DecisionForm";
import DecisionReview from "@/components/decisions/DecisionReview";
import { currentTimeMs } from "@/lib/clock";
import { dayKey } from "@/lib/format";
import { getAppContext } from "@/lib/workspace";

const shortDate = (day: string) => day.slice(8) + "/" + day.slice(5, 7) + "/" + day.slice(2, 4);

export default async function DecisionsPage() {
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const today = dayKey(currentTimeMs(), workspace.timezone);

  const [decisionsRes, productsRes, experimentsRes] = await Promise.all([
    supabase
      .from("decisions")
      .select("id, decided_on, subject, decision, reason, experiment_id, review_on, status, review_note")
      .order("decided_on", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("products").select("name").eq("status", "active").order("name"),
    supabase.from("experiments").select("id, title"),
  ]);
  if (decisionsRes.error) {
    return (
      <div className="space-y-4">
        <h1>Décisions</h1>
        <MigrationNotice />
      </div>
    );
  }
  const decisions = decisionsRes.data ?? [];
  const experimentTitle = new Map((experimentsRes.data ?? []).map((e) => [e.id as string, e.title as string]));
  const toReview = decisions.filter((d) => d.status === "active" && d.review_on && d.review_on <= today);
  const subjects = [
    "Général",
    ...(productsRes.data ?? []).map((p) => p.name as string),
    "Argent",
    "Contenu et réseaux",
    "Stratégie",
    "HANUP OS",
  ];
  const usedSubjects = [...new Set(decisions.map((d) => d.subject as string))];
  const allSubjects = [...new Set([...subjects, ...usedSubjects])];

  const byMonth = new Map<string, typeof decisions>();
  for (const d of decisions) {
    const key = (d.decided_on as string).slice(0, 7);
    byMonth.set(key, [...(byMonth.get(key) ?? []), d]);
  }
  const monthLabel = (m: string) =>
    new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(m + "-01T00:00:00Z"));

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <h1>Décisions</h1>
        <p className="mono text-[12px] text-[#8f8f89]">
          {decisions.length} décisions · le verdict de chaque expérience s&apos;ajoute ici tout seul
        </p>
      </header>

      {toReview.length > 0 && (
        <section className="panel space-y-3 !border-[#4a3608] p-4">
          <h2 className="label !text-[#ffb020]">À relire · {toReview.length}</h2>
          <ul className="space-y-3">
            {toReview.map((d) => (
              <li key={d.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1c1c1f] pb-3 last:border-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{d.decision}</p>
                  <p className="mono text-[11px] text-[#8f8f89]">
                    {shortDate(d.decided_on)} · {d.subject} · {d.reason}
                  </p>
                </div>
                <DecisionReview id={d.id} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        <section className="panel space-y-3 p-4 lg:col-span-5">
          <h2 className="label">Nouvelle décision</h2>
          <DecisionForm workspaceId={workspace.id} userId={user.id} subjects={allSubjects} />
        </section>

        <section className="panel p-4 lg:col-span-7">
          <h2 className="label mb-3">Historique</h2>
          {decisions.length === 0 ? (
            <p className="mono text-[12px] text-[#8f8f89]">
              Aucune décision notée. Une décision importante = ce que tu choisis, pourquoi, et quand vérifier que c&apos;était le bon choix.
            </p>
          ) : (
            <div className="space-y-5">
              {[...byMonth.entries()].map(([month, list]) => (
                <div key={month}>
                  <p className="label mb-2 capitalize">{monthLabel(month)}</p>
                  <ul className="space-y-3">
                    {list.map((d) => (
                      <li key={d.id} className={"border-l-2 pl-3 " + (d.status === "replaced" ? "border-[#2c2c30] opacity-60" : "border-[#00d678]")}>
                        <p className="text-sm">
                          {d.decision}
                          {d.status === "replaced" && <span className="mono ml-2 text-[10px] text-[#8f8f89]">REMPLACÉE</span>}
                        </p>
                        <p className="text-[13px] text-[#b5b5ae]">{d.reason}</p>
                        <p className="mono mt-0.5 text-[11px] text-[#8f8f89]">
                          {shortDate(d.decided_on)} · {d.subject}
                          {d.experiment_id && experimentTitle.get(d.experiment_id) && (
                            <>
                              {" · "}
                              <Link href="/strategies" className="underline">
                                expérience
                              </Link>
                            </>
                          )}
                          {d.status === "active" && d.review_on && d.review_on > today ? " · relecture le " + shortDate(d.review_on) : ""}
                        </p>
                        {d.review_note && <p className="mono mt-1 text-[11px] text-[#00d678]">Relu : {d.review_note}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
