import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity, Inbox, MessagesSquare, Percent, PiggyBank, Receipt, RefreshCw, Users, Wallet,
} from "lucide-react";
import MetricCard from "./MetricCard";
import RevenueChart from "./RevenueChart";
import ChannelPanel from "./ChannelPanel";
import TransactionsTable from "./TransactionsTable";
import { Button } from "./ui-kit";
import type { MetricCardProps } from "../types";
import { api, checkApiHealth } from "../lib/api";
import { cn } from "../lib/utils";

// Shape of GET /api/dashboard/overview -> "kpis" (see nexora-backend/app/routers/dashboard.py).
type Kpis = {
  total_contacts: number;
  open_conversations: number;
  unread_messages: number;
  revenue: number;
  net_profit: number;
  pending_invoices: number;
  conversion_rate: number;
};
type Overview = { kpis?: Partial<Kpis> };

type LoadState = "loading" | "ready" | "error";

const rs = (n: number) => `Rs. ${Math.round(n).toLocaleString()}`;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function buildMetrics(kpis: Kpis | null, state: LoadState, healthy: boolean | null): MetricCardProps[] {
  // Until the overview has loaded (or if it failed) show placeholders instead of fake numbers.
  const show = (format: (k: Kpis) => string) => (kpis ? format(kpis) : "—");
  const status = state === "loading" ? "Loading…" : state === "error" ? "Unavailable" : "Live";
  const ok = state !== "error";

  return [
    { title: "Total Revenue", value: show((k) => rs(k.revenue)), change: status, positive: ok, icon: Wallet, hero: true, hint: "posted revenue (ledger)" },
    {
      title: "Net Profit", value: show((k) => rs(k.net_profit)), change: status,
      positive: ok && (kpis ? kpis.net_profit >= 0 : true), icon: PiggyBank, hint: "after fees, COGS & expenses",
    },
    { title: "Pending Invoices", value: show((k) => k.pending_invoices.toLocaleString()), change: status, positive: ok, icon: Receipt, hint: "sent or overdue" },
    { title: "Campaign Conversion", value: show((k) => `${k.conversion_rate}%`), change: status, positive: ok, icon: Percent, hint: "of campaign deliveries" },
    { title: "Contacts", value: show((k) => k.total_contacts.toLocaleString()), change: status, positive: ok, icon: Users, hint: "customers in this store" },
    { title: "Open Conversations", value: show((k) => k.open_conversations.toLocaleString()), change: status, positive: ok, icon: MessagesSquare, hint: "across all channels" },
    { title: "Unread Messages", value: show((k) => k.unread_messages.toLocaleString()), change: status, positive: ok, icon: Inbox, hint: "awaiting a reply" },
    {
      title: "System Health",
      value: healthy === null ? "Checking…" : healthy ? "Operational" : "Offline",
      change: healthy === null ? "Checking" : healthy ? "API reachable" : "API unreachable",
      positive: healthy !== false, icon: Activity, hint: "GET /api/health",
    },
  ];
}

export default function Dashboard() {
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [healthy, setHealthy] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current; // ignore responses from older, superseded requests
    setState("loading");
    setError("");
    const [overview, health] = await Promise.allSettled([api<Overview>("/dashboard/overview"), checkApiHealth()]);
    if (id !== requestId.current) return;

    setHealthy(health.status === "fulfilled" ? health.value : false);
    if (overview.status === "fulfilled") {
      const k = overview.value.kpis ?? {};
      setKpis({
        total_contacts: num(k.total_contacts),
        open_conversations: num(k.open_conversations),
        unread_messages: num(k.unread_messages),
        revenue: num(k.revenue),
        net_profit: num(k.net_profit),
        pending_invoices: num(k.pending_invoices),
        conversion_rate: num(k.conversion_rate),
      });
      setState("ready");
      setUpdatedAt(new Date());
    } else {
      const reason = overview.reason;
      setError(reason instanceof Error ? reason.message : "Unable to load dashboard data");
      setState("error");
    }
  }, []);

  useEffect(() => {
    load();
    return () => { requestId.current++; }; // drop any in-flight response after unmount
  }, [load]);

  const metrics = buildMetrics(kpis, state, healthy);
  const time = updatedAt?.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const notice =
    state === "loading" ? "Loading live dashboard data…"
    : state === "error"
      ? (kpis ? `Could not refresh (${error}). Showing last values from ${time}.` : `Could not load live metrics: ${error}`)
    : `Live metrics from the Nexora API · updated ${time}`;

  return (
    <main className="mx-auto max-w-[1400px] space-y-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="bg-gradient-to-r from-slate-100 to-slate-400 bg-clip-text text-2xl font-semibold tracking-tight text-transparent">Business Command Center</h1>
          <p className="text-sm text-slate-400">Unified view across messaging, orders, finance and AI</p>
          <p role="status" className={cn("mt-1 text-xs", state === "error" ? "text-red-400" : "text-slate-500")}>{notice}</p>
        </div>
        <Button variant="ghost" onClick={load} disabled={state === "loading"} aria-label="Refresh dashboard metrics">
          <RefreshCw className={cn("h-4 w-4", state === "loading" && "animate-spin")} />
          {state === "loading" ? "Refreshing…" : "Refresh"}
        </Button>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((m) => <MetricCard key={m.title} {...m} />)}
      </div>
      <div className="grid gap-5 lg:grid-cols-3"><RevenueChart /><ChannelPanel /></div>
      <TransactionsTable />
    </main>
  );
}
