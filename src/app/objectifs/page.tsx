import ObjectiveActions from "@/components/objectifs/ObjectiveActions";
import ObjectiveForm from "@/components/objectifs/ObjectiveForm";
import MigrationNotice from "@/components/MigrationNotice";
import { horizonLabel } from "@/lib/crm";
import { isMissingRelation } from "@/lib/supabase/errors";
import { getAppContext } from "@/lib/workspace";

export default async function ObjectifsPage() {
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const [objectivesRes, productsRes] = await Promise.all([
    supabase.from("objectives").select("id, title, horizon, metric_name, target_value, current_value, unit, status, period_start, period_end, owner_user_id").order("created_at", { ascending: false }),
    supabase.from("products").select("id, name").eq("status", "active").order("name"),
  ]);
  if (isMissingRelation(objectivesRes.error)) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Objectifs</h1>
        <MigrationNotice />
      </div>
    );
  }
  const objectives = objectivesRes.data ?? [];
  const active = objectives.filter((objective) => objective.status === "active");
  const closed = objectives.filter((objective) => objective.status !== "active");

  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-2xl font-semibold">Objectifs</h1>
        <p className="mt-1 text-gray-600">Un objectif utile a une cible et une période.</p>
      </div>
      {active.length === 0 ? (
        <p className="text-gray-600">Aucun objectif en cours.</p>
      ) : (
        <ul className="divide-y rounded border border-gray-200 bg-white">
          {active.map((objective) => (
            <li key={objective.id} className="space-y-2 px-4 py-3">
              <div className="font-medium">{objective.title}</div>
              <div className="text-sm text-gray-600">
                {horizonLabel(objective.horizon)}
                {objective.owner_user_id ? "" : " · collectif"}
                {objective.metric_name ? " · " + objective.metric_name : ""}
                {objective.target_value !== null ? " · cible " + objective.target_value : ""}
                {objective.unit ? " " + objective.unit : ""}
                {objective.period_start ? " · " + objective.period_start : ""}
                {objective.period_end ? " → " + objective.period_end : ""}
              </div>
              <ObjectiveActions
                id={objective.id}
                current={Number(objective.current_value)}
                target={objective.target_value === null ? null : Number(objective.target_value)}
                status={objective.status}
              />
            </li>
          ))}
        </ul>
      )}
      <section className="rounded border border-gray-200 bg-white p-4">
        <h2 className="text-lg font-semibold">Nouvel objectif</h2>
        <div className="mt-4">
          <ObjectiveForm workspaceId={workspace.id} userId={user.id} products={productsRes.data ?? []} />
        </div>
      </section>
      {closed.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold">Archivés ou clos</h2>
          <ul className="mt-2 text-sm text-gray-600">
            {closed.map((objective) => (
              <li key={objective.id}>
                {objective.title} · {objective.status} · {objective.current_value}
                {objective.target_value !== null ? " / " + objective.target_value : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
