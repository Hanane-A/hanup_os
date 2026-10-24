import Link from "next/link";
import InviteForm, { RevokeButton } from "@/components/parametres/InviteForm";
import MigrationNotice from "@/components/MigrationNotice";
import { isMissingRelation } from "@/lib/supabase/errors";
import { getAppContext } from "@/lib/workspace";

export default async function MembresPage() {
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  const { supabase, workspace, role } = ctx;
  const canInvite = role === "owner" || role === "admin";
  const [membersRes, invitationsRes, profilesRes] = await Promise.all([
    supabase.from("workspace_members").select("user_id, role, status").eq("workspace_id", workspace.id),
    supabase.from("workspace_invitations").select("id, email, role, status, expires_at").eq("status", "pending"),
    supabase.from("profiles").select("user_id, display_name"),
  ]);
  const names = new Map((profilesRes.data ?? []).map((profile) => [profile.user_id, profile.display_name]));

  return (
    <div className="space-y-8">
      <Link href="/parametres" className="text-sm text-gray-600 underline">
        Retour aux paramètres
      </Link>
      <h1 className="text-2xl font-semibold">Membres</h1>
      <ul className="divide-y rounded border border-gray-200 bg-white">
        {(membersRes.data ?? []).map((member) => (
          <li key={member.user_id} className="flex justify-between px-4 py-3 text-sm">
            <span>{names.get(member.user_id) || "Membre"}</span>
            <span className="text-gray-600">{member.role}</span>
          </li>
        ))}
      </ul>
      {canInvite ? (
        isMissingRelation(invitationsRes.error) ? (
          <MigrationNotice />
        ) : (
          <section className="space-y-4">
            <h2 className="text-lg font-semibold">Inviter</h2>
            <p className="text-sm text-gray-600">
              Le lien est à transmettre toi-même. Aucun email n&apos;est envoyé.
            </p>
            <InviteForm workspaceId={workspace.id} />
            <ul className="space-y-2 text-sm">
              {(invitationsRes.data ?? []).map((invitation) => (
                <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {invitation.email} · {invitation.role}
                  </span>
                  <RevokeButton id={invitation.id} />
                </li>
              ))}
            </ul>
          </section>
        )
      ) : (
        <p className="text-sm text-gray-600">Seul un propriétaire ou un admin peut inviter.</p>
      )}
    </div>
  );
}
