"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";

export default function InviteForm({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setLink(null);
    const supabase = createClient();
    const { data: id, error: inviteError } = await supabase.rpc("invite_member", {
      p_workspace: workspaceId,
      p_email: email.trim(),
      p_role: role,
    });
    if (inviteError || !id) {
      setError(inviteError?.message ?? "Invitation impossible.");
      setLoading(false);
      return;
    }
    const { data: row } = await supabase
      .from("workspace_invitations")
      .select("token")
      .eq("id", id)
      .single();
    if (row?.token) {
      setLink(window.location.origin + "/invitation?token=" + row.token);
    }
    setEmail("");
    setLoading(false);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3">
      <label className="text-sm font-medium sm:col-span-2">
        Email
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
      </label>
      <label className="text-sm font-medium">
        Rôle
        <select value={role} onChange={(e) => setRole(e.target.value)} className={inputClass}>
          <option value="member">Membre</option>
          <option value="admin">Admin</option>
        </select>
      </label>
      <button type="submit" disabled={loading} className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50">
        {loading ? "Création..." : "Créer le lien d'invitation"}
      </button>
      {link && (
        <p role="status" className="break-all text-sm sm:col-span-3">
          Lien à transmettre : {link}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 sm:col-span-3">
          {error}
        </p>
      )}
    </form>
  );
}

export function RevokeButton({ id }: { id: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <button
        onClick={async () => {
          const { error: revokeError } = await createClient().rpc("revoke_invitation", { p_id: id });
          if (revokeError) {
            setError(revokeError.message);
            return;
          }
          router.refresh();
        }}
        className="text-sm text-red-700 underline"
      >
        Révoquer
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
