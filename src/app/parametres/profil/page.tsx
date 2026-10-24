import Link from "next/link";
import ProfileForm from "@/components/parametres/ProfileForm";
import { getAppContext } from "@/lib/workspace";

export default async function ProfilPage() {
  const ctx = await getAppContext();
  if (!ctx) return <p>Aucun workspace trouvé.</p>;
  return (
    <div className="space-y-6">
      <Link href="/parametres" className="text-sm text-gray-600 underline">
        Retour aux paramètres
      </Link>
      <h1 className="text-2xl font-semibold">Profil</h1>
      <p className="text-sm text-gray-600">{ctx.user.email}</p>
      <ProfileForm
        displayName={ctx.displayName ?? ""}
        timezone={ctx.workspace.timezone}
        canEditWorkspace={ctx.role === "owner" || ctx.role === "admin"}
      />
    </div>
  );
}
