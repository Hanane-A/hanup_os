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

  async function save(validate: boolean) {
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

    if (validate) {
      const { error: e4 } = await supabase.rpc("validate_weekly_plan", {
        p_plan_id: created.id,
      });
      if (e4) {
        // Le brouillon reste enregistré : on l'ouvre pour le valider à la main.
        setError("Brouillon enregistré, mais la validation a échoué : " + e4.message);
        setLoading(false);
        router.push("/planning?week=" + weekStart);
        return;
      }
    }

    setSavedVersion(version);
    setLoading(false);
    router.push("/planning?week=" + weekStart);
    router.refresh();
  }

  const disabled = loading || savedVersion !== null || plan.blocks.length === 0;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => save(true)}
          disabled={disabled}
          className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50"
        >
          {loading ? "Enregistrement..." : "Valider ce planning"}
        </button>
        <button
          onClick={() => save(false)}
          disabled={disabled}
          className="rounded border border-gray-300 px-4 py-2 disabled:opacity-50"
        >
          Garder en brouillon pour ajuster
        </button>
      </div>
      <p className="text-xs text-[#5c6b80]">
        Valider fige les horaires : tu pourras toujours cocher ou reporter chaque tâche. Le brouillon te laisse déplacer les blocs avant de valider.
      </p>
      {savedVersion !== null && (
        <p role="status" className="text-sm text-green-700">
          Version {savedVersion} enregistrée. Ouverture du planning...
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
