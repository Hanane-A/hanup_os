"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function slugify(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export default function OnboardingPage() {
  const router = useRouter();
  const [name, setName] = useState("HANUP");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const slug = slugify(name);
    if (!slug) {
      setError("Le nom du workspace n'est pas valide.");
      setLoading(false);
      return;
    }
    const { error } = await createClient().rpc("create_workspace", {
      p_name: name.trim(),
      p_slug: slug,
    });
    setLoading(false);
    if (error) {
      setError(
        error.code === "23505"
          ? "Ce nom est déjà utilisé, choisis-en un autre."
          : error.message
      );
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="mx-auto mt-16 max-w-sm">
      <h1 className="text-2xl font-semibold">Bienvenue sur HANUP OS</h1>
      <p className="mt-1 text-gray-600">
        Crée ton espace de travail. Tu en seras le propriétaire.
      </p>
      <form className="mt-6 space-y-4" onSubmit={submit}>
        <div>
          <label htmlFor="name" className="block text-sm font-medium">
            Nom du workspace
          </label>
          <input
            id="name"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={loading}
          className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50"
        >
          {loading ? "Création..." : "Créer mon workspace"}
        </button>
      </form>
    </div>
  );
}
