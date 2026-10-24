"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { EngineConfig, PlanResult } from "@/lib/planning/engine";

export default function SaveDraftButton({
  workspaceId,
  userId,
  weekStart,
  plan,
  config,
}: {
  workspaceId: string;
  userId: string;
  weekStart: string;
  plan: PlanResult;
  config: EngineConfig;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedVersion, setSavedVersion] = useState<number | null>(null);

  async function save() {
    setLoading(true);
    setError(null);
    const supabase = createClient();

    const { data: last, error: e1 } = await supabase
      .from("weekly_plans")
      .select("version")
      .eq("workspace_id", workspaceId)
      .eq("user_id", userId)
      .eq("week_start", weekStart)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (e1) {
      setError(e1.message);
      setLoading(false);
      return;
    }
    const version = (last?.version ?? 0) + 1;

    const { data: created, error: e2 } = await supabase
      .from("weekly_plans")
      .insert({
        workspace_id: workspaceId,
        user_id: userId,
        week_start: weekStart,
        version,
        status: "draft",
        generation_config: config,
        engine_version: plan.engineVersion,
        result: {
          unplaced: plan.unplaced,
          warnings: plan.warnings,
          load: plan.load,
        },
      })
      .select("id")
      .single();
    if (e2 || !created) {
      setError(e2?.message ?? "Enregistrement impossible.");
      setLoading(false);
      return;
    }

    const { error: e3 } = await supabase.from("plan_task_assignments").insert(
      plan.blocks.map((b) => ({
        workspace_id: workspaceId,
        weekly_plan_id: created.id,
        task_id: b.taskId,
        scheduled_start: new Date(b.start).toISOString(),
        scheduled_end: new Date(b.end).toISOString(),
        placement_reason: b.preserved
          ? "Conservé lors de la régénération"
          : "Placé par le moteur v" + plan.engineVersion,
      }))
    );
    if (e3) {
      // Évite de laisser un planning vide si l'enregistrement des blocs échoue
      await supabase.from("weekly_plans").delete().eq("id", created.id);
      setError(e3.message);
      setLoading(false);
      return;
    }

    setSavedVersion(version);
    setLoading(false);
    router.refresh();
  }

  return (
    <div>
      <button
        onClick={save}
        disabled={loading || savedVersion !== null || plan.blocks.length === 0}
        className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50"
      >
        {loading ? "Enregistrement..." : "Enregistrer ce brouillon"}
      </button>
      {savedVersion !== null && (
        <p role="status" className="mt-2 text-sm text-green-700">
          Brouillon enregistré (version {savedVersion}).
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
