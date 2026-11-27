import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import EventForm from "@/components/evenements/EventForm";
import EventActions from "@/components/evenements/EventActions";
import { eventTypeLabel } from "@/lib/events";
import { currentTimeMs } from "@/lib/clock";

export default async function EvenementsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: workspace } = await supabase
    .from("workspaces")
    .select("id, timezone")
    .limit(1)
    .maybeSingle();

  if (!user || !workspace) {
    return <p>Aucun workspace trouvé.</p>;
  }

  const tz: string = workspace.timezone;
  const { data: events } = await supabase
    .from("calendar_events")
    .select("id, title, event_type, location, start_at, end_at, status")
    .eq("user_id", user.id)
    .gte("end_at", new Date(currentTimeMs()).toISOString())
    .order("start_at");

  const list = events ?? [];
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString("fr-FR", {
      timeZone: tz,
      dateStyle: "short",
      timeStyle: "short",
    });

  return (
    <div className="space-y-6">
      <div>
        <Link href="/parametres" className="text-sm text-gray-600 underline">
          Retour aux paramètres
        </Link>
        <p className="eyebrow mt-3">Mon temps</p>
        <h1 className="mt-1">Rendez-vous ponctuels</h1>
        <p className="mt-1 text-sm text-gray-600">
          Rendez-vous et absences datés. Le planning ne place rien pendant ces créneaux. Pour les shifts et cours de la semaine, passe plutôt par{" "}
          <Link href="/parametres/import" className="underline">
            Shifts et cours
          </Link>
          .
        </p>
      </div>

      <details className="panel p-4">
        <summary className="cursor-pointer font-semibold">+ Ajouter un rendez-vous</summary>
        <div className="mt-4">
          <EventForm workspaceId={workspace.id} userId={user.id} tz={tz} />
        </div>
      </details>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">À venir</h2>
        {list.length === 0 ? (
          <p className="text-gray-600">Aucun événement à venir.</p>
        ) : (
          <ul className="divide-y rounded border border-gray-200 bg-white">
            {list.map((ev) => (
              <li
                key={ev.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className={ev.status === "cancelled" ? "opacity-60" : ""}>
                  <div className="font-medium">
                    {ev.title}
                    {ev.status === "cancelled" && (
                      <span className="mono ml-2 rounded border border-gray-300 px-2 py-0.5 text-xs text-gray-600">
                        Annulé
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-gray-600">
                    {eventTypeLabel(ev.event_type)} · {fmt(ev.start_at)} à{" "}
                    {fmt(ev.end_at)}
                    {ev.location ? " · " + ev.location : ""}
                  </div>
                </div>
                <EventActions id={ev.id} status={ev.status} />
              </li>
            ))}
          </ul>
        )}
      </section>

    </div>
  );
}
