import { createClient } from "@/lib/supabase/server";
import EditableRow from "@/components/projets/EditableRow";
import {
  NewCategoryForm,
  NewProductForm,
  NewProjectForm,
  SeedButton,
} from "@/components/projets/Forms";

export default async function ProjetsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: workspace } = await supabase
    .from("workspaces")
    .select("id")
    .limit(1)
    .maybeSingle();

  if (!user || !workspace) {
    return <p>Aucun workspace trouvé.</p>;
  }

  const { data: membership } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .maybeSingle();
  const canManage =
    membership?.role === "owner" || membership?.role === "admin";

  const [{ data: products }, { data: projects }, { data: categories }] =
    await Promise.all([
      supabase.from("products").select("id, name, description, status").order("name"),
      supabase.from("projects").select("id, name, status, product_id").order("name"),
      supabase.from("categories").select("id, name").order("name"),
    ]);

  const productList = products ?? [];
  const projectList = projects ?? [];
  const categoryList = categories ?? [];
  const productName = (id: string | null) =>
    productList.find((p) => p.id === id)?.name ?? "Aucun produit";

  return (
    <div className="space-y-10">
      <div>
        <p className="eyebrow">Business</p>
        <h1 className="mt-1">Projets et produits</h1>
        <p className="mt-1 text-sm text-gray-600">Les produits servent à filtrer le CRM et la performance. Les projets regroupent tes tâches.</p>
      </div>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Produits</h2>
        {productList.length === 0 ? (
          <div className="space-y-3">
            <p className="text-gray-600">
              Aucun produit pour le moment.
              {canManage
                ? " Ajoute les données initiales (4 produits HANUP et 6 catégories) ou crée ton premier produit."
                : " Demande à un administrateur d'en créer."}
            </p>
            {canManage && <SeedButton workspaceId={workspace.id} />}
          </div>
        ) : (
          <ul className="divide-y rounded border border-gray-200 bg-white">
            {productList.map((p) => (
              <EditableRow
                key={p.id}
                table="products"
                id={p.id}
                name={p.name}
                subtitle={p.description}
                status={p.status}
                canEdit={canManage}
              />
            ))}
          </ul>
        )}
        {canManage && (
          <details className="rounded border border-gray-200 bg-white p-4">
            <summary className="cursor-pointer font-medium">
              Ajouter un produit
            </summary>
            <div className="mt-4">
              <NewProductForm workspaceId={workspace.id} />
            </div>
          </details>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Projets</h2>
        {projectList.length === 0 ? (
          <p className="text-gray-600">Aucun projet pour le moment.</p>
        ) : (
          <ul className="divide-y rounded border border-gray-200 bg-white">
            {projectList.map((p) => (
              <EditableRow
                key={p.id}
                table="projects"
                id={p.id}
                name={p.name}
                subtitle={productName(p.product_id)}
                status={p.status}
                canEdit
              />
            ))}
          </ul>
        )}
        <details className="rounded border border-gray-200 bg-white p-4">
          <summary className="cursor-pointer font-medium">
            Ajouter un projet
          </summary>
          <div className="mt-4">
            <NewProjectForm
              workspaceId={workspace.id}
              products={productList.map((p) => ({ id: p.id, name: p.name }))}
            />
          </div>
        </details>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Catégories</h2>
        {categoryList.length === 0 ? (
          <p className="text-gray-600">Aucune catégorie pour le moment.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {categoryList.map((c) => (
              <li
                key={c.id}
                className="rounded-full border border-gray-300 bg-white px-3 py-1 text-sm"
              >
                {c.name}
              </li>
            ))}
          </ul>
        )}
        {canManage && (
          <div className="rounded border border-gray-200 bg-white p-4">
            <NewCategoryForm workspaceId={workspace.id} />
          </div>
        )}
      </section>
    </div>
  );
}

