import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import AvailabilityForm from "@/components/disponibilites/AvailabilityForm";
import DeleteRuleButton from "@/components/disponibilites/DeleteRuleButton";
import { WEEKDAYS, ruleTypeLabel } from "@/lib/availability";

export default async function DisponibilitesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("id")
    .limit(1)
    .maybeSingle();

  if (!user || !workspace) {
    return <p>Aucun workspace trouvé.</p>;
  }

  const { data: rules } = await supabase
    .from("availability_rules")
    .select("id, weekday, start_time, end_time, rule_type, valid_from, valid_until")
    .eq("user_id", user.id)
    .order("weekday")
    .order("start_time");

  const list = rules ?? [];

  return (
    <div className="space-y-10">
      <div>
        <Link href="/parametres" className="text-sm text-gray-600 underline">
          Retour aux paramètres
        </Link>
        <h1 className="mt-2 text-2xl font-semibold">Disponibilités récurrentes</h1>
        <p className="mt-1 text-gray-600">
          Tes horaires fixes de la semaine : le planning s&apos;organisera autour.
        </p>
      </div>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Mes plages</h2>
        {list.length === 0 ? (
          <p className="text-gray-600">
            Aucune plage pour le moment. Ajoute par exemple tes cours, tes
            shifts et ton sommeil ci-dessous.
          </p>
        ) : (
          <ul className="divide-y rounded border border-gray-200 bg-white">
            {list.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <div className="font-medium">
                    {WEEKDAYS.find((d) => d.value === r.weekday)?.label}{" "}
                    {r.start_time.slice(0, 5)} - {r.end_time.slice(0, 5)}
                  </div>
                  <div className="text-sm text-gray-600">
                    {ruleTypeLabel(r.rule_type)} · depuis le {r.valid_from}
                    {r.valid_until ? " jusqu'au " + r.valid_until : ""}
                  </div>
                </div>
                <DeleteRuleButton id={r.id} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Ajouter une plage</h2>
        <div className="rounded border border-gray-200 bg-white p-4">
          <AvailabilityForm workspaceId={workspace.id} userId={user.id} />
        </div>
      </section>
    </div>
  );
}

