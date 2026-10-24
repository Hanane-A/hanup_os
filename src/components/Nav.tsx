"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const items = [
  { href: "/", label: "Dashboard" },
  { href: "/planning", label: "Mon planning" },
  { href: "/planifier", label: "Planifier ma semaine" },
  { href: "/taches", label: "Mes tâches" },
  { href: "/objectifs", label: "Objectifs" },
  { href: "/bilan", label: "Mon bilan du jour" },
  { href: "/crm", label: "CRM commercial" },
  { href: "/performance", label: "Performance" },
  { href: "/projets", label: "Projets et produits" },
  { href: "/parametres", label: "Paramètres" },
];

export default function Nav({ workspaceName }: { workspaceName: string | null }) {
  const pathname = usePathname();
  const router = useRouter();

  if (pathname.startsWith("/login") || pathname.startsWith("/onboarding") || pathname.startsWith("/invitation")) return null;

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-10 flex overflow-x-auto border-t border-gray-200 bg-white md:static md:w-64 md:flex-col md:overflow-visible md:border-r md:border-t-0"
    >
      <div className="hidden px-4 py-5 md:block"><div className="text-lg font-bold">HANUP OS</div>{workspaceName && <div className="text-sm text-gray-500">{workspaceName}</div>}</div>
      {items.map((item) => {
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={
              "whitespace-nowrap px-4 py-3 text-sm " +
              (active
                ? "bg-gray-900 font-semibold text-white"
                : "text-gray-700 hover:bg-gray-100")
            }
          >
            {item.label}
          </Link>
        );
      })}
      <button
        onClick={signOut}
        className="whitespace-nowrap px-4 py-3 text-left text-sm text-gray-700 hover:bg-gray-100 md:mt-auto"
      >
        Se déconnecter
      </button>
    </nav>
  );
}


