"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const groups = [
  {
    label: "Pilotage",
    items: [
      { href: "/", label: "Dashboard", hint: "D" },
      { href: "/performance", label: "Performance", hint: "K" },
    ],
  },
  {
    label: "Semaine",
    items: [
      { href: "/planning", label: "Planning", hint: "S" },
      { href: "/planifier", label: "Planifier", hint: "+" },
      { href: "/parametres/disponibilites", label: "Créneaux", hint: "H" },
      { href: "/parametres/import", label: "Importer", hint: "I" },
      { href: "/taches", label: "Tâches", hint: "T" },
      { href: "/bilan", label: "Bilan", hint: "B" },
    ],
  },
  {
    label: "Activité",
    items: [
      { href: "/objectifs", label: "Objectifs", hint: "O" },
      { href: "/crm", label: "CRM", hint: "C" },
      { href: "/projets", label: "Projets", hint: "P" },
    ],
  },
  {
    label: "Réglages",
    items: [{ href: "/parametres", label: "Paramètres", hint: "R" }],
  },
];

const flat = groups.flatMap((group) => group.items);

export default function Nav({ workspaceName }: { workspaceName: string | null }) {
  const pathname = usePathname();
  const router = useRouter();

  if (pathname.startsWith("/login") || pathname.startsWith("/onboarding") || pathname.startsWith("/invitation")) {
    return null;
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  function active(href: string) {
    if (href === "/") return pathname === "/";
    const hit = pathname === href || pathname.startsWith(href + "/");
    if (!hit) return false;
    return !flat.some(
      (item) =>
        item.href !== href &&
        item.href.startsWith(href) &&
        (pathname === item.href || pathname.startsWith(item.href + "/"))
    );
  }

  return (
    <nav aria-label="Navigation principale" className="z-20 md:sticky md:top-0 md:flex md:h-screen md:w-60 md:flex-col md:bg-[#14233a] md:text-white">
      <div className="hidden px-5 pb-2 pt-6 md:block">
        <div className="text-xs font-bold tracking-[0.18em] text-[#8ee0da]">HANUP</div>
        <div className="mt-1 text-lg font-semibold tracking-tight">OS</div>
        {workspaceName && <div className="mt-1 text-sm text-white/70">{workspaceName}</div>}
      </div>
      <div className="hidden flex-1 space-y-5 overflow-y-auto px-3 py-4 md:block">
        {groups.map((group) => (
          <div key={group.label}>
            <div className="px-3 pb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white/40">{group.label}</div>
            {group.items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active(item.href) ? "page" : undefined}
                className={
                  "mb-1 flex items-center gap-3 rounded-xl px-3 py-2 text-sm " +
                  (active(item.href) ? "bg-white font-semibold text-[#14233a]" : "text-white/85 hover:bg-white/10")
                }
              >
                <span className={"grid h-7 w-7 place-items-center rounded-lg text-xs font-bold " + (active(item.href) ? "bg-[#e24e34] text-white" : "bg-white/10")}>
                  {item.hint}
                </span>
                {item.label}
              </Link>
            ))}
          </div>
        ))}
      </div>
      <button onClick={signOut} className="m-3 hidden rounded-xl px-3 py-2 text-left text-sm text-white/80 hover:bg-white/10 md:block">
        Se déconnecter
      </button>
      <div className="fixed inset-x-0 bottom-0 flex gap-1 overflow-x-auto border-t border-white/10 bg-[#14233a] px-2 py-2 md:hidden">
        {flat.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active(item.href) ? "page" : undefined}
            className={
              "shrink-0 rounded-full px-3 py-2 text-xs font-semibold " +
              (active(item.href) ? "bg-white text-[#14233a]" : "text-white/80")
            }
          >
            {item.label}
          </Link>
        ))}
        <button onClick={signOut} className="shrink-0 rounded-full px-3 py-2 text-xs text-white/70">
          Sortir
        </button>
      </div>
    </nav>
  );
}
