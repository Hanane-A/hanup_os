import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import AvailabilityForm from "@/components/disponibilites/AvailabilityForm";
import AvailabilityBoard from "@/components/disponibilites/AvailabilityBoard";

export default async function DisponibilitesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: workspace } = await supabase.from("workspaces").select("id").limit(1).maybeSingle();

  if (!user || !workspace) {
    return <p>Aucun workspace trouvé.</p>;
  }

  const { data: rules } = await supabase
    .from("availability_rules")
    .select("id, weekday, start_time, end_time, rule_type, valid_from, valid_until")
    .eq("user_id", user.id)
    .order("start_time");

  return (
    <div className="space-y-8">
      <div>
        <Link href="/planning" className="text-sm font-semibold text-[#0f8f8a]">
          Retour au planning
        </Link>
        <p className="eyebrow mt-3">Semaine type</p>
        <h1 className="mt-1">Mes créneaux</h1>
        <p className="mt-2 max-w-2xl text-sm text-[#5c6b80]">
          Pose ici ce qui revient : shifts resto fixes, cours, sport, sommeil, et les heures où tu veux prospérer.
          Les shifts et les cours qui changent chaque semaine se saisissent dans l&apos;import, puis tu peux les corriger.
        </p>
      </div>

      <AvailabilityBoard rules={rules ?? []} />

      <section className="rounded border border-gray-200 bg-white p-4">
        <h2 className="text-lg font-semibold">Ajouter un créneau</h2>
        <div className="mt-4">
          <AvailabilityForm workspaceId={workspace.id} userId={user.id} />
        </div>
      </section>
    </div>
  );
}
