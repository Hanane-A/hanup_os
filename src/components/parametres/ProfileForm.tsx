"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

export default function ProfileForm({
  displayName,
  timezone,
  canEditWorkspace,
}: {
  displayName: string;
  timezone: string;
  canEditWorkspace: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(displayName);
  const [zone, setZone] = useState(timezone);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSaved(false);
    const supabase = createClient();
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) {
      setError("Session expirée.");
      setLoading(false);
      return;
    }
    const { error: profileError } = await supabase
      .from("profiles")
      .update({ display_name: name.trim() })
      .eq("user_id", userData.user.id);
    if (profileError) {
      setError(profileError.message);
      setLoading(false);
      return;
    }
    if (canEditWorkspace && zone !== timezone) {
      const { data: workspace } = await supabase.from("workspaces").select("id").limit(1).maybeSingle();
      if (workspace) {
        const { error: zoneError } = await supabase
          .from("workspaces")
          .update({ timezone: zone })
          .eq("id", workspace.id);
        if (zoneError) {
          setError(zoneError.message);
          setLoading(false);
          return;
        }
      }
    }
    setLoading(false);
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="max-w-md space-y-4">
      <label className="block text-sm font-medium">
        Nom affiché
        <input required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </label>
      <label className="block text-sm font-medium">
        Fuseau du workspace
        <input
          required
          value={zone}
          onChange={(e) => setZone(e.target.value)}
          disabled={!canEditWorkspace}
          className={inputClass}
        />
      </label>
      {!canEditWorkspace && (
        <p className="text-sm text-gray-600">Seul un propriétaire ou un admin peut changer le fuseau.</p>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {saved && <p role="status" className="text-sm text-green-700">Profil enregistré.</p>}
      <button type="submit" disabled={loading} className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50">
        {loading ? "Enregistrement..." : "Enregistrer"}
      </button>
    </form>
  );
}
