import { createClient } from "@/lib/supabase/server";

export type AppContext = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: { id: string; email?: string };
  workspace: { id: string; name: string; timezone: string; slug: string };
  role: "owner" | "admin" | "member";
  displayName: string | null;
};

export async function getAppContext(): Promise<AppContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: workspace } = await supabase
    .from("workspaces")
    .select("id, name, timezone, slug")
    .limit(1)
    .maybeSingle();
  if (!workspace) return null;

  const { data: membership } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("user_id", user.id)
    .maybeSingle();

  const role = membership?.role;
  return {
    supabase,
    user,
    workspace,
    role: role === "owner" || role === "admin" || role === "member" ? role : "member",
    displayName: profile?.display_name ?? null,
  };
}
