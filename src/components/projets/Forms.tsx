"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { slugify } from "@/lib/slug";

const inputClass = "mt-1 w-full rounded border border-gray-300 px-3 py-2";
const buttonClass =
  "rounded bg-gray-900 px-4 py-2 text-white disabled:opacity-50";

export function SeedButton({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function seed() {
    setLoading(true);
    setError(null);
    const { error } = await createClient().rpc("seed_default_data", {
      ws: workspaceId,
    });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div>
      <button onClick={seed} disabled={loading} className={buttonClass}>
        {loading ? "Ajout..." : "Ajouter les données initiales"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

export function NewProductForm({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const slug = slugify(name);
    if (!slug) {
      setError("Nom invalide.");
      setLoading(false);
      return;
    }
    const { error } = await createClient()
      .from("products")
      .insert({
        workspace_id: workspaceId,
        name: name.trim(),
        slug,
        description: description.trim() || null,
      });
    setLoading(false);
    if (error) {
      setError(
        error.code === "23505" ? "Ce produit existe déjà." : error.message
      );
      return;
    }
    setName("");
    setDescription("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <label htmlFor="product-name" className="block text-sm font-medium">
          Nom du produit
        </label>
        <input
          id="product-name"
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="product-desc" className="block text-sm font-medium">
          Description (facultatif)
        </label>
        <input
          id="product-desc"
          maxLength={300}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={inputClass}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button type="submit" disabled={loading} className={buttonClass}>
        {loading ? "Ajout..." : "Ajouter le produit"}
      </button>
    </form>
  );
}

export function NewProjectForm({
  workspaceId,
  products,
}: {
  workspaceId: string;
  products: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [productId, setProductId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await createClient()
      .from("projects")
      .insert({
        workspace_id: workspaceId,
        name: name.trim(),
        product_id: productId || null,
      });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    setName("");
    setProductId("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <label htmlFor="project-name" className="block text-sm font-medium">
          Nom du projet
        </label>
        <input
          id="project-name"
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="project-product" className="block text-sm font-medium">
          Produit associé (facultatif)
        </label>
        <select
          id="project-product"
          value={productId}
          onChange={(e) => setProductId(e.target.value)}
          className={inputClass}
        >
          <option value="">Aucun produit</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <button type="submit" disabled={loading} className={buttonClass}>
        {loading ? "Ajout..." : "Ajouter le projet"}
      </button>
    </form>
  );
}

export function NewCategoryForm({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await createClient().from("categories").insert({
      workspace_id: workspaceId,
      name: name.trim(),
      category_type: "custom",
    });
    setLoading(false);
    if (error) {
      setError(error.code === "23505" ? "Cette catégorie existe déjà." : error.message);
      return;
    }
    setName("");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <label className="text-sm font-medium">
        Nom
        <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </label>
      <button type="submit" disabled={loading} className={buttonClass}>
        {loading ? "Ajout..." : "Ajouter"}
      </button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </form>
  );
}
