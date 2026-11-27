"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Capture from "@/components/capture/Capture";

type Item = { href: string; label: string; soon?: string };
type Group = { label: string; items: Item[] };

// Les entrées « soon » sont visibles mais non cliquables : elles arrivent dans une phase suivante.
const groups: Group[] = [
  {
    label: "Piloter",
    items: [
      { href: "/", label: "Cockpit" },
      { href: "/performance", label: "Performance" },
      { href: "/objectifs", label: "Objectifs" },
      { href: "/strategies", label: "Stratégies" },
      { href: "/decisions", label: "Décisions" },
    ],
  },
  {
    label: "Argent",
    items: [
      { href: "/tresor", label: "Trésor" },
      { href: "/revenus", label: "Revenus" },
      { href: "/budget", label: "Budget" },
    ],
  },
  {
    label: "Business",
    items: [
      { href: "/crm", label: "CRM" },
      { href: "/projets", label: "Projets" },
      { href: "#reseaux", label: "Réseaux", soon: "P4" },
    ],
  },
  {
    label: "Exécuter",
    items: [
      { href: "/planning", label: "Planning" },
      { href: "/planifier", label: "Planifier" },
      { href: "/taches", label: "Tâches" },
      { href: "/bilan", label: "Bilan" },
      { href: "/parametres/disponibilites", label: "Créneaux" },
      { href: "/parametres/import", label: "Importer" },
    ],
  },
  {
    label: "Réglages",
    items: [{ href: "/parametres", label: "Paramètres" }],
  },
];

const live = groups.flatMap((group) => group.items).filter((item) => !item.soon);

const leftTabs: Item[] = [
  { href: "/", label: "Cockpit" },
  { href: "/planning", label: "Planning" },
];
const rightTabs: Item[] = [{ href: "/crm", label: "CRM" }];

function TabIcon({ href }: { href: string }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    "aria-hidden": true,
  } as const;
  if (href === "/") return <svg {...common}><path d="M3 15l4-5 3 3 6-8" /></svg>;
  if (href === "/planning")
    return (
      <svg {...common}>
        <rect x="3" y="4" width="14" height="13" rx="2" />
        <path d="M3 8h14M7 2v4M13 2v4" />
      </svg>
    );
  if (href === "/bilan")
    return (
      <svg {...common}>
        <path d="M4 10l4 4 8-9" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="7" cy="7" r="3" />
      <path d="M2 17c0-3 2-5 5-5s5 2 5 5M13 4h5M13 8h5M15 12h3" />
    </svg>
  );
}

export default function Nav({
  workspaceName,
  workspaceId,
  userId,
}: {
  workspaceName: string | null;
  workspaceId: string | null;
  userId: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const canCapture = Boolean(workspaceId && userId);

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
    return !live.some(
      (item) =>
        item.href !== href &&
        item.href.startsWith(href) &&
        (pathname === item.href || pathname.startsWith(item.href + "/"))
    );
  }

  const list = (
    <div className="space-y-6">
      {groups.map((group) => (
        <div key={group.label}>
          <div className="label px-3 pb-2">{group.label}</div>
          {group.items.map((item) =>
            item.soon ? (
              <span
                key={item.href}
                aria-disabled="true"
                className="mono flex items-center justify-between rounded px-3 py-2 text-[13px] text-[#55554f]"
              >
                {item.label}
                <span className="text-[10px] tracking-widest">{item.soon}</span>
              </span>
            ) : (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                aria-current={active(item.href) ? "page" : undefined}
                className={
                  "mono flex items-center gap-2 rounded px-3 py-2 text-[13px] " +
                  (active(item.href)
                    ? "bg-[#17171a] text-[#00d678]"
                    : "text-[#e8e8e3] hover:bg-[#141416] hover:text-[#00d678]")
                }
              >
                <span aria-hidden="true" className={active(item.href) ? "" : "opacity-0"}>
                  ▸
                </span>
                {item.label}
              </Link>
            )
          )}
        </div>
      ))}
    </div>
  );

  return (
    <>
      {/* Ordinateur : colonne de gauche */}
      <nav
        aria-label="Navigation principale"
        className="z-20 hidden border-r border-[#1c1c1f] md:sticky md:top-0 md:flex md:h-screen md:w-56 md:shrink-0 md:flex-col"
      >
        <div className="flex items-center gap-3 px-5 pb-4 pt-6">
          <div className="mono grid h-8 w-8 place-items-center rounded bg-[#e8e8e3] text-sm font-bold text-[#09090a]">H</div>
          <div>
            <div className="mono text-[13px] font-bold tracking-[0.12em]">
              HANUP<span className="text-[#00d678]">/OS</span>
            </div>
            {workspaceName && <div className="mono mt-0.5 text-[11px] text-[#8f8f89]">{workspaceName}</div>}
          </div>
        </div>
        {canCapture && (
          <div className="px-3">
            <button
              type="button"
              onClick={() => setCaptureOpen(true)}
              className="mono flex min-h-[44px] w-full items-center justify-center rounded bg-[#00d678] text-[13px] font-bold text-[#04140b] hover:brightness-110"
            >
              + Capturer
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-2 py-4">{list}</div>
        <button
          onClick={signOut}
          className="mono m-3 rounded px-3 py-2 text-left text-[12px] text-[#8f8f89] hover:bg-[#141416] hover:text-[#e8e8e3]"
        >
          Se déconnecter
        </button>
      </nav>

      {/* Téléphone : barre du bas */}
      <nav
        aria-label="Navigation mobile"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#1c1c1f] bg-[#0d0d0f] md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-stretch justify-around px-1 pt-2 pb-2">
          {leftTabs.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active(tab.href) ? "page" : undefined}
              className={
                "mono flex min-h-[44px] min-w-[60px] flex-col items-center gap-1 text-[10.5px] " +
                (active(tab.href) ? "text-[#00d678]" : "text-[#8f8f89]")
              }
            >
              <TabIcon href={tab.href} />
              {tab.label}
            </Link>
          ))}
          {canCapture && (
            <button
              type="button"
              onClick={() => setCaptureOpen(true)}
              aria-label="Capturer"
              className="mono -mt-6 grid h-14 w-14 place-items-center rounded-full border-4 border-[#09090a] bg-[#00d678] text-3xl font-bold leading-none text-[#04140b]"
            >
              +
            </button>
          )}
          {rightTabs.map((tab) => (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active(tab.href) ? "page" : undefined}
              className={
                "mono flex min-h-[44px] min-w-[60px] flex-col items-center gap-1 text-[10.5px] " +
                (active(tab.href) ? "text-[#00d678]" : "text-[#8f8f89]")
              }
            >
              <TabIcon href={tab.href} />
              {tab.label}
            </Link>
          ))}
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-expanded={menuOpen}
            className="mono flex min-h-[44px] min-w-[60px] flex-col items-center gap-1 text-[10.5px] text-[#8f8f89]"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M3 5h14M3 10h14M3 15h14" />
            </svg>
            Menu
          </button>
        </div>
      </nav>

      {/* Téléphone : menu complet */}
      {menuOpen && (
        <div role="dialog" aria-modal="true" aria-label="Menu" className="fixed inset-0 z-40 flex flex-col bg-[#09090a] md:hidden">
          <div className="flex items-center justify-between border-b border-[#1c1c1f] px-5 py-4">
            <div className="mono text-[13px] font-bold tracking-[0.12em]">
              HANUP<span className="text-[#00d678]">/OS</span>
            </div>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className="mono min-h-[44px] px-3 text-[12px] text-[#8f8f89]"
            >
              Fermer ✕
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-3 py-5">{list}</div>
          <button
            onClick={signOut}
            className="mono border-t border-[#1c1c1f] px-5 py-4 text-left text-[12px] text-[#8f8f89]"
            style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
          >
            Se déconnecter
          </button>
        </div>
      )}
      {canCapture && (
        <Capture
          workspaceId={workspaceId!}
          userId={userId!}
          open={captureOpen}
          onClose={() => setCaptureOpen(false)}
        />
      )}
    </>
  );
}
