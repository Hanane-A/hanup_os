import Link from "next/link";
import ScheduleImport from "@/components/import/ScheduleImport";
import MigrationNotice from "@/components/MigrationNotice";
import { isMissingRelation } from "@/lib/supabase/errors";
import { getAppContext } from "@/lib/workspace";

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const { week } = await searchParams;
  const weekStart = week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : "";
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, user, workspace } = ctx;
  const { data: events, error } = await supabase
    .from("calendar_events")
    .select("title, event_type, start_at, end_at")
    .eq("user_id", user.id)
    .eq("status", "confirmed");
  const { error: importError } = await supabase.from("schedule_imports").select("id").limit(1);
  if (isMissingRelation(importError)) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Importer un emploi du temps</h1>
        <MigrationNotice />
      </div>
    );
  }
  void error;

  return (
    <div className="space-y-6">
      <Link href="/parametres" className="text-sm text-gray-600 underline">
        Retour aux paramètres
      </Link>
      <div>
        <p className="eyebrow">Cette semaine</p>
        <h1 className="mt-1">Shifts et cours de la semaine</h1>
        <p className="mt-1 max-w-2xl text-sm text-[#5c6b80]">
          Ajoute les shifts et les cours qui changent, corrige les dates, puis confirme. Rien n&apos;est enregistré avant. Un CSV est lu ici. Un PDF ou une image ne part pas vers un service d&apos;OCR : tu recopies les créneaux.
        </p>
      </div>
      <ScheduleImport
        workspaceId={workspace.id}
        userId={user.id}
        timeZone={workspace.timezone}
        weekStart={weekStart}
        existing={(events ?? []).map((event) => ({
          title: event.title,
          eventType: event.event_type,
          startAt: event.start_at,
          endAt: event.end_at,
        }))}
      />
    </div>
  );
}
