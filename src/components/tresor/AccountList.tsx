"use client";

import { useState } from "react";
import AccountEditor from "@/components/tresor/AccountEditor";

type Account = {
  id: string;
  name: string;
  institution: string | null;
  kind: string;
  scope: string;
  status: string;
  openingBalanceCents: number;
  openingDate: string;
  lowBalanceAlertCents: number | null;
  balanceCents: number;
};

const euros = (cents: number) => (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const shortDate = (day: string) => day.slice(8) + "/" + day.slice(5, 7) + "/" + day.slice(0, 4);

export default function AccountList({
  workspaceId,
  userId,
  accounts,
}: {
  workspaceId: string;
  userId: string;
  accounts: Account[];
}) {
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      {accounts.map((account) =>
        editing === account.id ? (
          <AccountEditor key={account.id} workspaceId={workspaceId} userId={userId} account={account} onDone={() => setEditing(null)} />
        ) : (
          <div
            key={account.id}
            className={"rounded border border-[#1c1c1f] px-3 py-2.5 " + (account.status !== "active" ? "opacity-60" : "")}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm">
                  <span>{account.name}</span>
                  {account.scope === "hanup" && (
                    <span className="mono rounded border border-[#0f3d27] px-1.5 text-[10px] text-[#00d678]">HANUP</span>
                  )}
                  {account.status === "planned" && (
                    <span className="mono rounded border border-[#2c2c30] px-1.5 text-[10px] text-[#8f8f89]">À OUVRIR</span>
                  )}
                  {account.status === "archived" && (
                    <span className="mono rounded border border-[#2c2c30] px-1.5 text-[10px] text-[#8f8f89]">ARCHIVÉ</span>
                  )}
                </div>
                <div className="mono text-[11px] text-[#8f8f89]">
                  départ {euros(account.openingBalanceCents)} au {shortDate(account.openingDate)}
                </div>
              </div>
              <div className="text-right">
                <div
                  className={
                    "mono text-base " +
                    (account.balanceCents < 0
                      ? "text-[#ff5a5f]"
                      : account.lowBalanceAlertCents !== null && account.balanceCents < account.lowBalanceAlertCents
                        ? "text-[#ffb020]"
                        : "")
                  }
                >
                  {account.status === "planned" ? "—" : euros(account.balanceCents)}
                </div>
                <button type="button" onClick={() => setEditing(account.id)} className="mono min-h-[32px] text-[11px] text-[#8f8f89] hover:text-[#00d678]">
                  Régler
                </button>
              </div>
            </div>
          </div>
        )
      )}
      {editing === "new" ? (
        <AccountEditor workspaceId={workspaceId} userId={userId} account={null} onDone={() => setEditing(null)} />
      ) : (
        <button
          type="button"
          onClick={() => setEditing("new")}
          className="mono min-h-[44px] w-full rounded border border-dashed border-[#2c2c30] text-[12px] text-[#8f8f89] hover:text-[#00d678]"
        >
          + Ajouter un compte
        </button>
      )}
    </div>
  );
}
