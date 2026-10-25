"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(mode: "signin" | "signup") {
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } =
      mode === "signin"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    const next = new URLSearchParams(window.location.search).get("next");
    const dest = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    router.push(dest);
    router.refresh();
  }

  return (
    <div className="mx-auto mt-16 max-w-md rounded border border-gray-200 bg-white p-8">
      <p className="eyebrow">HANUP OS</p>
      <h1 className="mt-2">Connexion</h1>
      <p className="mt-1 text-sm text-[#5c6b80]">Entre pour préparer ta semaine.</p>
      <form
        className="mt-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit("signin");
        }}
      >
        <div>
          <label htmlFor="email" className="block text-sm font-medium">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="password" className="block text-sm font-medium">
            Mot de passe (8 caractères minimum)
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded border border-gray-300 px-3 py-2"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <div className="flex gap-3">
          <button
            type="submit"
            disabled={loading}
            className="rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50"
          >
            Se connecter
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => submit("signup")}
            className="rounded border border-gray-300 px-4 py-2 disabled:opacity-50"
          >
            Créer un compte
          </button>
        </div>
      </form>
    </div>
  );
}
