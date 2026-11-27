"use client";

// Capture rapide : noter une action en moins de 10 secondes, depuis le téléphone ou l'ordinateur.
// Chaque saisie passe par les mêmes tables et règles que les écrans complets.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ACTIVITY_TYPES } from "@/lib/crm";
import { BOOST_RULES, COMMERCIAL_ACTION_TYPES } from "@/lib/boost/score";
import { isMissingColumn, isMissingRelation } from "@/lib/supabase/errors";
import TransactionForm from "@/components/tresor/TransactionForm";
import DecisionForm from "@/components/decisions/DecisionForm";

type Mode = "menu" | "done" | "task" | "commercial" | "focus" | "idea" | "expense" | "income" | "decision";

type OpenTask = { id: string; title: string; priority: number };
type Prospect = { opportunityId: string; accountId: string; productId: string | null; label: string };
type Product = { id: string; name: string };
type OpenSession = { id: string; started_at: string; task_id: string | null };

const ACTIONS: { mode: Exclude<Mode, "menu">; title: string; hint: string }[] = [
  { mode: "done", title: "J'ai terminé", hint: "Cocher une tâche · +10 / +15" },
  { mode: "commercial", title: "Action commerciale", hint: "Appel, message, visite · +5" },
  { mode: "focus", title: "Focus", hint: "Chrono ou temps fait · +1 / 5 min" },
  { mode: "expense", title: "Dépense", hint: "Carte, espèces, abonnement" },
  { mode: "income", title: "Revenu", hint: "Salaire, pourboire, vente" },
  { mode: "task", title: "Nouvelle tâche", hint: "À faire plus tard" },
  { mode: "idea", title: "Idée de contenu", hint: "Pour les réseaux" },
  { mode: "decision", title: "Décision", hint: "Ce que je choisis et pourquoi" },
];

const COMMERCIAL_TYPES = ACTIVITY_TYPES.filter((type) => COMMERCIAL_ACTION_TYPES.has(type.value));

function pointsForTask(priority: number) {
  return priority <= 2 ? BOOST_RULES.highPriorityTaskPoints : BOOST_RULES.taskPoints;
}

export default function Capture({
  workspaceId,
  userId,
  open,
  onClose,
}: {
  workspaceId: string;
  userId: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("menu");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ text: string; points: number } | null>(null);

  const [tasks, setTasks] = useState<OpenTask[]>([]);
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [session, setSession] = useState<OpenSession | null>(null);
  const [moneyAccounts, setMoneyAccounts] = useState<{ id: string; name: string; scope: string }[]>([]);
  const [moneyCategories, setMoneyCategories] = useState<{ id: string; name: string }[]>([]);
  const [moneySources, setMoneySources] = useState<{ id: string; name: string }[]>([]);

  // Champs des formulaires
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState(2);
  const [minutes, setMinutes] = useState(30);
  const [dueAt, setDueAt] = useState("");
  const [prospectId, setProspectId] = useState("");
  const [newProspect, setNewProspect] = useState("");
  const [productId, setProductId] = useState("");
  const [activityType, setActivityType] = useState("message");
  const [summary, setSummary] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [focusTaskId, setFocusTaskId] = useState("");

  async function loadData() {
    const supabase = createClient();
    const [tasksRes, oppRes, accountsRes, productsRes, sessionRes, moneyAccRes, moneyCatRes, moneySrcRes] = await Promise.all([
      supabase
        .from("tasks")
        .select("id, title, priority")
        .eq("owner_user_id", userId)
        .in("status", ["todo", "in_progress"])
        .order("priority")
        .order("created_at"),
      supabase.from("opportunities").select("id, account_id, product_id, stage, title"),
      supabase.from("accounts").select("id, name"),
      supabase.from("products").select("id, name").eq("status", "active").order("name"),
      supabase
        .from("focus_sessions")
        .select("id, started_at, task_id")
        .eq("user_id", userId)
        .is("ended_at", null)
        .maybeSingle(),
      supabase
        .from("finance_accounts")
        .select("id, name, scope")
        .eq("user_id", userId)
        .eq("status", "active")
        .order("created_at"),
      supabase
        .from("transaction_categories")
        .select("id, name")
        .eq("user_id", userId)
        .neq("direction", "income")
        .order("sort_order"),
      supabase
        .from("income_sources")
        .select("id, name")
        .eq("user_id", userId)
        .neq("status", "archived")
        .order("sort_order"),
    ]);
    setMoneyAccounts(moneyAccRes.error ? [] : (moneyAccRes.data ?? []));
    setMoneyCategories(moneyCatRes.error ? [] : (moneyCatRes.data ?? []));
    setMoneySources(moneySrcRes.error ? [] : (moneySrcRes.data ?? []));
    setTasks(tasksRes.data ?? []);
    const names = new Map((accountsRes.data ?? []).map((account) => [account.id, account.name as string]));
    setProspects(
      (oppRes.data ?? [])
        .filter((opp) => opp.stage !== "gagne" && opp.stage !== "perdu")
        .map((opp) => ({
          opportunityId: opp.id,
          accountId: opp.account_id,
          productId: opp.product_id,
          label: (names.get(opp.account_id) ?? opp.title) as string,
        }))
        .sort((a, b) => a.label.localeCompare(b.label, "fr"))
    );
    setProducts(productsRes.data ?? []);
    setSession(sessionRes.error ? null : (sessionRes.data ?? null));
  }

  useEffect(() => {
    if (open) void loadData();
    // Recharge seulement à l'ouverture ; loadData ne dépend que des identifiants.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  function reset(next: Mode = "menu") {
    setMode(next);
    setError(null);
    setSuccess(null);
    setTitle("");
    setPriority(2);
    setMinutes(30);
    setDueAt("");
    setProspectId("");
    setNewProspect("");
    setProductId("");
    setActivityType("message");
    setSummary("");
    setFollowUp("");
    setFocusTaskId("");
  }

  function close() {
    reset();
    onClose();
  }

  async function finish(text: string, points: number) {
    setLoading(false);
    setSuccess({ text, points });
    router.refresh();
    await loadData();
  }

  // ---------- Actions ----------

  async function completeTask(task: OpenTask) {
    setLoading(true);
    setError(null);
    const { error } = await createClient().from("tasks").update({ status: "done" }).eq("id", task.id);
    if (error) {
      setLoading(false);
      setError(error.message);
      return;
    }
    await finish("« " + task.title + " » terminée.", pointsForTask(task.priority));
  }

  async function createTask(e: React.FormEvent, idea: boolean) {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    const { error } = await createClient()
      .from("tasks")
      .insert({
        workspace_id: workspaceId,
        owner_user_id: userId,
        title: idea ? "Idée contenu : " + clean : clean,
        product_id: productId || null,
        priority: idea ? 4 : priority,
        estimated_minutes: idea ? 30 : minutes,
        due_at: !idea && dueAt ? new Date(dueAt).toISOString() : null,
      });
    if (error) {
      setLoading(false);
      setError(error.message);
      return;
    }
    await finish(idea ? "Idée notée dans tes tâches (priorité basse)." : "Tâche ajoutée.", 0);
  }

  async function logCommercial(e: React.FormEvent) {
    e.preventDefault();
    if (!summary.trim()) {
      setError("Écris une phrase de résumé.");
      return;
    }
    if (!prospectId && !newProspect.trim()) {
      setError("Choisis un prospect ou écris le nom d'un nouveau.");
      return;
    }
    setLoading(true);
    setError(null);
    const supabase = createClient();
    let accountId: string;
    let opportunityId: string | null;
    let oppProductId: string | null;
    const nextAt = followUp ? new Date(followUp + "T09:00:00").toISOString() : null;

    if (prospectId) {
      const prospect = prospects.find((item) => item.opportunityId === prospectId)!;
      accountId = prospect.accountId;
      opportunityId = prospect.opportunityId;
      oppProductId = prospect.productId;
    } else {
      const name = newProspect.trim();
      const { data: account, error: accountError } = await supabase
        .from("accounts")
        .insert({ workspace_id: workspaceId, name, kind: "company" })
        .select("id")
        .single();
      if (accountError || !account) {
        setLoading(false);
        setError(
          accountError?.code === "23505"
            ? "Ce prospect existe déjà : choisis-le dans la liste."
            : accountError?.message ?? "Création impossible."
        );
        return;
      }
      accountId = account.id;
      oppProductId = productId || null;
      const { data: opp, error: oppError } = await supabase
        .from("opportunities")
        .insert({
          workspace_id: workspaceId,
          account_id: accountId,
          product_id: oppProductId,
          owner_user_id: userId,
          title: name,
          stage: "contacte",
        })
        .select("id")
        .single();
      if (oppError || !opp) {
        setLoading(false);
        setError(oppError?.message ?? "Création de l'opportunité impossible.");
        return;
      }
      opportunityId = opp.id;
    }

    const activity: Record<string, unknown> = {
      workspace_id: workspaceId,
      account_id: accountId,
      opportunity_id: opportunityId,
      product_id: oppProductId,
      user_id: userId,
      activity_type: activityType,
      summary: summary.trim(),
      next_action_at: nextAt,
    };
    let { error } = await supabase.from("commercial_activities").insert(activity);
    if (error && isMissingColumn(error)) {
      delete activity.next_action_at;
      error = (await supabase.from("commercial_activities").insert(activity)).error;
    }
    if (error) {
      setLoading(false);
      setError(error.message);
      return;
    }
    if (nextAt && opportunityId) {
      const { error: nextError } = await supabase
        .from("opportunities")
        .update({ next_action_at: nextAt })
        .eq("id", opportunityId);
      if (nextError && !isMissingColumn(nextError)) {
        setLoading(false);
        setError("Action enregistrée, mais la date de relance n'a pas pu être posée : " + nextError.message);
        return;
      }
    }
    await finish("Action commerciale enregistrée" + (nextAt ? ", relance planifiée." : "."), BOOST_RULES.commercialActionPoints);
  }

  async function startTimer() {
    setLoading(true);
    setError(null);
    const { error } = await createClient()
      .from("focus_sessions")
      .insert({
        workspace_id: workspaceId,
        user_id: userId,
        task_id: focusTaskId || null,
        started_at: new Date().toISOString(),
      });
    if (error) {
      setLoading(false);
      setError(error.message);
      return;
    }
    await finish("Chrono lancé. Reviens ici pour l'arrêter.", 0);
  }

  async function stopTimer() {
    if (!session) return;
    setLoading(true);
    setError(null);
    const endedAt = new Date().toISOString();
    const supabase = createClient();
    const { error: entryError } = await supabase.from("time_entries").insert({
      workspace_id: workspaceId,
      user_id: userId,
      task_id: session.task_id,
      start_at: session.started_at,
      end_at: endedAt,
      entry_source: "timer",
    });
    const { error } = await supabase.from("focus_sessions").update({ ended_at: endedAt }).eq("id", session.id);
    if (error) {
      setLoading(false);
      setError(error.message);
      return;
    }
    if (entryError && !isMissingRelation(entryError)) {
      setLoading(false);
      setError("Chrono arrêté, mais le temps n'a pas été enregistré : " + entryError.message);
      return;
    }
    const done = Math.round((Date.parse(endedAt) - Date.parse(session.started_at)) / 60000);
    await finish(done + " min de focus enregistrées.", Math.floor(done / BOOST_RULES.focusMinutesPerPoint));
  }

  async function logFocus(e: React.FormEvent) {
    e.preventDefault();
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 600) {
      setError("Indique une durée entre 5 et 600 minutes.");
      return;
    }
    setLoading(true);
    setError(null);
    const end = Date.now();
    const { error } = await createClient()
      .from("focus_sessions")
      .insert({
        workspace_id: workspaceId,
        user_id: userId,
        task_id: focusTaskId || null,
        started_at: new Date(end - minutes * 60000).toISOString(),
        ended_at: new Date(end).toISOString(),
      });
    if (error) {
      setLoading(false);
      setError(
        /overlap|chevauch|exclusion/i.test(error.message)
          ? "Cette durée chevauche une session déjà enregistrée."
          : error.message
      );
      return;
    }
    await finish(minutes + " min de focus enregistrées.", Math.floor(minutes / BOOST_RULES.focusMinutesPerPoint));
  }

  // ---------- Affichage ----------

  const heading =
    mode === "menu" ? "Capturer" : ACTIONS.find((action) => action.mode === mode)?.title ?? "Capturer";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 md:items-center" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88vh] w-full overflow-y-auto rounded-t-lg border border-[#232326] bg-[#0d0d0f] md:max-w-lg md:rounded-lg"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="sticky top-0 flex items-center justify-between border-b border-[#1c1c1f] bg-[#0d0d0f] px-5 py-3">
          <div className="flex items-center gap-3">
            {mode !== "menu" && !success && (
              <button type="button" onClick={() => reset()} className="mono min-h-[44px] text-[12px] text-[#8f8f89]">
                ← Retour
              </button>
            )}
            <h2 className="mono text-[13px] font-bold uppercase tracking-[0.12em]">{heading}</h2>
          </div>
          <button type="button" onClick={close} aria-label="Fermer" className="mono min-h-[44px] px-2 text-[#8f8f89]">
            ✕
          </button>
        </div>

        <div className="space-y-4 p-5">
          {success ? (
            <div className="space-y-4 text-center">
              {success.points > 0 && (
                <div className="mono text-5xl font-medium text-[#00d678]">+{success.points} pts</div>
              )}
              <p className="text-sm text-[#b5b5ae]">{success.text}</p>
              <div className="flex justify-center gap-2">
                <button type="button" onClick={() => reset()} className="min-h-[44px] rounded border border-gray-300 px-4 text-sm">
                  Autre saisie
                </button>
                <button type="button" onClick={close} className="min-h-[44px] rounded bg-gray-900 px-4 text-sm">
                  Fermer
                </button>
              </div>
            </div>
          ) : mode === "menu" ? (
            <div className="grid gap-2">
              {session && (
                <button
                  type="button"
                  onClick={() => setMode("focus")}
                  className="mono flex min-h-[52px] items-center justify-between rounded border border-[#0f3d27] bg-[#0c1a12] px-4 text-left text-[13px] text-[#00d678]"
                >
                  ● Chrono en cours — l&apos;arrêter
                </button>
              )}
              {ACTIONS.map((action) => (
                <button
                  key={action.mode}
                  type="button"
                  onClick={() => setMode(action.mode)}
                  className="flex min-h-[56px] items-center justify-between rounded border border-[#232326] bg-[#111113] px-4 text-left hover:border-[#00d678]"
                >
                  <span className="text-[15px]">{action.title}</span>
                  <span className="mono text-[11px] text-[#8f8f89]">{action.hint}</span>
                </button>
              ))}
            </div>
          ) : mode === "done" ? (
            tasks.length === 0 ? (
              <p className="mono text-[12px] text-[#8f8f89]">Aucune tâche ouverte.</p>
            ) : (
              <ul className="space-y-2">
                {tasks.map((task) => (
                  <li key={task.id}>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => completeTask(task)}
                      className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded border border-[#232326] bg-[#111113] px-4 text-left hover:border-[#00d678] disabled:opacity-50"
                    >
                      <span className="text-sm">{task.title}</span>
                      <span className="mono shrink-0 text-[12px] text-[#00d678]">+{pointsForTask(task.priority)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : mode === "task" || mode === "idea" ? (
            <form onSubmit={(e) => createTask(e, mode === "idea")} className="space-y-3">
              <label className="block text-sm">
                {mode === "idea" ? "L'idée" : "Titre"}
                <input
                  autoFocus
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={mode === "idea" ? "Ex. : short 3D avant / après d'un salon" : "Ex. : relancer le salon Belle Coupe"}
                  className="mt-1 w-full"
                />
              </label>
              {mode === "task" && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-sm">
                    Priorité
                    <select value={priority} onChange={(e) => setPriority(Number(e.target.value))} className="mt-1 w-full">
                      <option value={1}>Critique (+15)</option>
                      <option value={2}>Haute (+15)</option>
                      <option value={3}>Normale (+10)</option>
                      <option value={4}>Basse (+10)</option>
                    </select>
                  </label>
                  <label className="block text-sm">
                    Durée (min)
                    <input
                      type="number"
                      min={5}
                      max={1440}
                      step={5}
                      value={minutes}
                      onChange={(e) => setMinutes(Number(e.target.value))}
                      className="mt-1 w-full"
                    />
                  </label>
                  <label className="col-span-2 block text-sm">
                    Échéance (facultatif)
                    <input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className="mt-1 w-full" />
                  </label>
                </div>
              )}
              <label className="block text-sm">
                Produit (facultatif)
                <select value={productId} onChange={(e) => setProductId(e.target.value)} className="mt-1 w-full">
                  <option value="">Aucun</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" disabled={loading} className="min-h-[48px] w-full rounded bg-gray-900 text-sm disabled:opacity-50">
                {mode === "idea" ? "Noter l'idée" : "Ajouter la tâche"}
              </button>
            </form>
          ) : mode === "commercial" ? (
            <form onSubmit={logCommercial} className="space-y-3">
              <label className="block text-sm">
                Prospect
                <select value={prospectId} onChange={(e) => setProspectId(e.target.value)} className="mt-1 w-full">
                  <option value="">+ Nouveau prospect</option>
                  {prospects.map((prospect) => (
                    <option key={prospect.opportunityId} value={prospect.opportunityId}>
                      {prospect.label}
                    </option>
                  ))}
                </select>
              </label>
              {!prospectId && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-sm">
                    Nom du nouveau prospect
                    <input value={newProspect} onChange={(e) => setNewProspect(e.target.value)} className="mt-1 w-full" />
                  </label>
                  <label className="block text-sm">
                    Produit
                    <select value={productId} onChange={(e) => setProductId(e.target.value)} className="mt-1 w-full">
                      <option value="">Aucun</option>
                      {products.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              <fieldset>
                <legend className="text-sm">Type</legend>
                <div className="mt-1 flex flex-wrap gap-2">
                  {COMMERCIAL_TYPES.map((type) => (
                    <button
                      key={type.value}
                      type="button"
                      onClick={() => setActivityType(type.value)}
                      aria-pressed={activityType === type.value}
                      className={
                        "mono min-h-[40px] rounded border px-3 text-[12px] " +
                        (activityType === type.value
                          ? "border-[#00d678] bg-[#0c1a12] text-[#00d678]"
                          : "border-[#232326] text-[#b5b5ae]")
                      }
                    >
                      {type.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="block text-sm">
                Résumé en une phrase
                <input
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Ex. : passée au salon, la gérante veut une démo lundi"
                  className="mt-1 w-full"
                />
              </label>
              <label className="block text-sm">
                Relancer le (facultatif)
                <input type="date" value={followUp} onChange={(e) => setFollowUp(e.target.value)} className="mt-1 w-full" />
              </label>
              <button type="submit" disabled={loading} className="min-h-[48px] w-full rounded bg-gray-900 text-sm disabled:opacity-50">
                Enregistrer · +{BOOST_RULES.commercialActionPoints} pts
              </button>
            </form>
          ) : mode === "decision" ? (
            <DecisionForm
              workspaceId={workspaceId}
              userId={userId}
              subjects={["Général", ...products.map((p) => p.name), "Argent", "Contenu et réseaux", "Stratégie"]}
              onSaved={(text) => {
                setSuccess({ text, points: 0 });
                router.refresh();
              }}
            />
          ) : mode === "expense" || mode === "income" ? (
            moneyAccounts.length === 0 ? (
              <p className="mono text-[12px] text-[#8f8f89]">Ouvre d&apos;abord le Trésor une fois pour créer tes comptes.</p>
            ) : (
              <TransactionForm
                key={mode}
                workspaceId={workspaceId}
                userId={userId}
                accounts={moneyAccounts}
                categories={moneyCategories}
                sources={moneySources}
                initialType={mode}
                allowTransfer={false}
                source="capture"
                onSaved={(text) => {
                  setSuccess({ text, points: 0 });
                  router.refresh();
                }}
              />
            )
          ) : (
            <div className="space-y-5">
              {session ? (
                <div className="space-y-3 rounded border border-[#0f3d27] bg-[#0c1a12] p-4">
                  <p className="mono text-[12px] text-[#00d678]">
                    Chrono en cours depuis{" "}
                    {new Date(session.started_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                  </p>
                  <button type="button" disabled={loading} onClick={stopTimer} className="min-h-[48px] w-full rounded bg-gray-900 text-sm disabled:opacity-50">
                    Arrêter et enregistrer
                  </button>
                </div>
              ) : (
                <>
                  <label className="block text-sm">
                    Tâche concernée (facultatif)
                    <select value={focusTaskId} onChange={(e) => setFocusTaskId(e.target.value)} className="mt-1 w-full">
                      <option value="">Aucune</option>
                      {tasks.map((task) => (
                        <option key={task.id} value={task.id}>
                          {task.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="button" disabled={loading} onClick={startTimer} className="min-h-[48px] w-full rounded bg-gray-900 text-sm disabled:opacity-50">
                    ▶ Lancer le chrono
                  </button>
                  <form onSubmit={logFocus} className="space-y-2 border-t border-[#1c1c1f] pt-4">
                    <p className="mono text-[11px] text-[#8f8f89]">OU NOTER UN TEMPS DÉJÀ FAIT (se termine maintenant)</p>
                    <div className="flex gap-2">
                      {[15, 30, 45, 60, 90].map((value) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setMinutes(value)}
                          aria-pressed={minutes === value}
                          className={
                            "mono min-h-[40px] flex-1 rounded border text-[12px] " +
                            (minutes === value ? "border-[#00d678] text-[#00d678]" : "border-[#232326] text-[#b5b5ae]")
                          }
                        >
                          {value}
                        </button>
                      ))}
                    </div>
                    <button type="submit" disabled={loading} className="min-h-[44px] w-full rounded border border-gray-300 text-sm disabled:opacity-50">
                      Enregistrer {minutes} min · +{Math.floor(minutes / BOOST_RULES.focusMinutesPerPoint)} pts
                    </button>
                  </form>
                </>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
