"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Preview = {
  workspace_name: string;
  email: string;
  role: string;
  status: string;
  expired: boolean;
};

export default function AcceptInvitation({ token }: { token: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(token ? null : "Lien d'invitation incomplet.");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    createClient()
      .rpc("preview_invitation", { p_token: token })
      .then(({ data, error: rpcError }) => {
        if (cancelled) return;
        if (rpcError) {
          setError(rpcError.message);
          return;
        }
        const row = Array.isArray(data) ? data[0] : data;
        if (!row) setError("Invitation introuvable.");
        else setPreview(row);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function accept() {
    setLoading(true);
    setError(null);
    const { error: rpcError } = await createClient().rpc("accept_invitation", { p_token: token });
    setLoading(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="mx-auto mt-16 max-w-md space-y-4">
      <h1 className="text-2xl font-semibold">Invitation</h1>
      {preview && (
        <>
          <p>
            {preview.workspace_name} · rôle {preview.role} · {preview.email}
          </p>
          {preview.status !== "pending" && <p>Cette invitation n&apos;est plus active.</p>}
          {preview.expired && <p>Cette invitation a expiré.</p>}
          {preview.status === "pending" && !preview.expired && (
            <button onClick={accept} disabled={loading} className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50">
              {loading ? "Acceptation..." : "Rejoindre le workspace"}
            </button>
          )}
        </>
      )}
      {!preview && token && !error && <p>Chargement de l&apos;invitation...</p>}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <p className="text-sm text-gray-600">
        Tu dois être connecté avec l&apos;adresse invitée.{" "}
        <a className="underline" href={"/login?next=" + encodeURIComponent("/invitation?token=" + token)}>
          Connexion
        </a>
      </p>
    </div>
  );
}
