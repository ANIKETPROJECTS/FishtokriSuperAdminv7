import { useMemo, useRef, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, Legend,
} from "recharts";
import * as XLSX from "xlsx";
import {
  TrendingUp, TrendingDown, IndianRupee, ShoppingBag, Package, Users, Download, Lightbulb,
  Wallet, XCircle, Percent, Truck, Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";

const BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") || "";
const COLORS = ["#162B4D", "#0EA5E9", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#EC4899", "#14B8A6", "#64748B"];
const token = () => localStorage.getItem("fishtokri_token") || "";

async function api(path: string) {
  const res = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${token()}` } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || "Request failed");
  return res.json();
}
const inr = (n: number) => `₹${Math.round(n || 0).toLocaleString("en-IN")}`;
const num = (n: number) => (n || 0).toLocaleString("en-IN", { maximumFractionDigits: 1 });
const shortDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
const isoDay = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

const TABS = ["Overview", "Sales", "Products", "Customers", "Insights"] as const;
type Tab = (typeof TABS)[number];

const PRESETS: { label: string; days: number }[] = [
  { label: "Today", days: 0 }, { label: "7 days", days: 6 }, { label: "30 days", days: 29 }, { label: "90 days", days: 89 },
];

function Delta({ v }: { v: number }) {
  const up = v >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${up ? "text-emerald-600" : "text-red-500"}`}>
      <Icon className="w-3.5 h-3.5" />{up ? "+" : ""}{v}% <span className="font-normal text-slate-400">vs previous</span>
    </span>
  );
}

function Kpi({ icon: Icon, label, value, delta, sub, tone = "#162B4D" }: any) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</span>
        <span className="rounded-lg p-1.5" style={{ background: `${tone}15`, color: tone }}><Icon className="w-4 h-4" /></span>
      </div>
      <div className="mt-2 text-2xl font-bold text-[#162B4D]">{value}</div>
      <div className="mt-1 min-h-[1rem]">{delta !== undefined ? <Delta v={delta} /> : <span className="text-xs text-slate-400">{sub}</span>}</div>
    </div>
  );
}

function Card({ title, hint, children, className = "" }: any) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}>
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-[#162B4D]">{title}</h3>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Table({ cols, rows, empty = "No data for this selection" }: { cols: { h: string; r?: (row: any) => any; right?: boolean }[]; rows: any[]; empty?: string }) {
  if (!rows?.length) return <p className="py-6 text-center text-sm text-slate-400">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-xs uppercase text-slate-500">
            {cols.map((c) => <th key={c.h} className={`py-2 px-2 font-medium ${c.right ? "text-right" : "text-left"}`}>{c.h}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b last:border-0 hover:bg-slate-50">
              {cols.map((c) => <td key={c.h} className={`py-2 px-2 ${c.right ? "text-right tabular-nums" : ""}`}>{c.r ? c.r(row) : ""}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Chg = ({ v }: { v: number }) => (
  <span className={v >= 0 ? "text-emerald-600" : "text-red-500"}>{v >= 0 ? "+" : ""}{v}%</span>
);

export default function Analytics() {
  const today = isoDay(new Date());
  const [from, setFrom] = useState(isoDay(new Date(Date.now() - 29 * 86400_000)));
  const [to, setTo] = useState(today);
  const [subHubId, setSubHubId] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [productId, setProductId] = useState("");
  const [tab, setTab] = useState<Tab>("Overview");
  const optionsRef = useRef<{ categories: string[]; products: { id: string; name: string }[] }>({ categories: [], products: [] });

  const { data: subHubsData } = useQuery({ queryKey: ["analytics-subhubs"], queryFn: () => api("/api/sub-hubs") });
  const subHubs: any[] = subHubsData?.subHubs ?? subHubsData?.data ?? [];

  const qs = new URLSearchParams({ from, to, ...(subHubId && { subHubId }), ...(status && { status }), ...(category && { category }), ...(productId && { productId }) });
  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["analytics", qs.toString()],
    queryFn: () => api(`/api/analytics/overview?${qs}`),
    placeholderData: keepPreviousData,
  });
  if (data?.filterOptions && !category && !productId) optionsRef.current = data.filterOptions;
  const opts = optionsRef.current;

  const preset = (days: number) => { setFrom(isoDay(new Date(Date.now() - days * 86400_000))); setTo(today); };

  const insights = useMemo(() => {
    if (!data || data.empty) return [] as { tone: string; text: string }[];
    const out: { tone: string; text: string }[] = [];
    const k = data.kpis;
    if (k.previous.sales > 0) out.push({ tone: k.change.sales >= 0 ? "good" : "bad", text: `Sales are ${k.change.sales >= 0 ? "up" : "down"} ${Math.abs(k.change.sales)}% compared with the previous period (${inr(k.current.sales)} vs ${inr(k.previous.sales)}).` });
    if (data.busiestDay?.orders) out.push({ tone: "info", text: `Busiest day was ${shortDate(data.busiestDay.date)} with ${data.busiestDay.orders} orders; slowest was ${shortDate(data.slowestDay.date)} with ${data.slowestDay.orders}.` });
    if (data.peakHour) out.push({ tone: "info", text: `Peak ordering hour is ${data.peakHour.hour}:00–${data.peakHour.hour + 1}:00 (${data.peakHour.orders} orders). Plan staffing and packing around it.` });
    const wk = [...data.weekdays].sort((a: any, b: any) => b.orders - a.orders)[0];
    if (wk?.orders) out.push({ tone: "info", text: `${wk.day} is your strongest weekday with ${wk.orders} orders.` });
    const top = data.products.top[0];
    if (top) out.push({ tone: "good", text: `${top.name} is the top product by revenue (${inr(top.sales)}, ${num(top.qty)} ${top.unit || "units"}).` });
    const g = data.products.gaining[0]; if (g) out.push({ tone: "good", text: `${g.name} demand grew ${g.change}% — consider stocking more.` });
    const l = data.products.losing[0]; if (l) out.push({ tone: "bad", text: `${l.name} demand fell ${Math.abs(l.change)}% — review price, quality or availability.` });
    const pair = data.boughtTogether[0]; if (pair) out.push({ tone: "info", text: `${pair.a} and ${pair.b} are most often bought together (${pair.count} orders) — good bundle candidate.` });
    const c = data.customers;
    if (c.lifecycle.likelyToBuyAgain) out.push({ tone: "info", text: `${c.lifecycle.likelyToBuyAgain} customers are due to reorder based on their usual buying gap — a WhatsApp nudge could convert them.` });
    if (c.lifecycle.atRisk) out.push({ tone: "bad", text: `${c.lifecycle.atRisk} customers have not ordered in 30–60 days and are at risk of churning.` });
    if (k.current.orders && k.current.cancelledOrders / (k.current.orders + k.current.cancelledOrders) > 0.08) out.push({ tone: "bad", text: `Cancellation rate is high (${k.current.cancelledOrders} cancelled orders worth ${inr(k.current.cancelledValue)}).` });
    return out;
  }, [data]);

  const exportExcel = () => {
    if (!data || data.empty) return;
    const wb = XLSX.utils.book_new();
    const add = (name: string, rows: any[]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name);
    add("Daily", data.daily);
    add("Products", data.products.top);
    add("Categories", data.categories);
    add("Sub Hubs", data.subHubs);
    add("Payment Modes", data.paymentModes);
    add("Top Customers", data.customers.top);
    add("Likely To Reorder", data.customers.likelyToBuyAgain);
    XLSX.writeFile(wb, `fishtokri-analytics-${from}-to-${to}.xlsx`);
  };

  const sel = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm";
  const k = data?.kpis;

  return (
    <div className="mx-auto max-w-[1400px] space-y-4" style={{ fontFamily: "Poppins, sans-serif" }}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#162B4D]">Business Analytics</h1>
          <p className="text-sm text-slate-500">Sales, products, customers and insights in one place.</p>
        </div>
        <div className="flex items-center gap-2">
          {isFetching && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
          <Button variant="outline" size="sm" onClick={exportExcel}><Download className="w-4 h-4 mr-1" />Export Excel</Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex gap-1">
          {PRESETS.map((p) => (
            <button key={p.label} onClick={() => preset(p.days)} className="h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50">{p.label}</button>
          ))}
        </div>
        <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={sel} />
        <span className="text-slate-400">to</span>
        <input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} className={sel} />
        <select value={subHubId} onChange={(e) => setSubHubId(e.target.value)} className={sel}>
          <option value="">All sub hubs</option>
          {subHubs.map((s) => <option key={s._id || s.id} value={s._id || s.id}>{s.name}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={sel}>
          <option value="">All statuses</option>
          {["pending", "confirmed", "out_for_delivery", "delivered", "takeaway", "cancelled"].map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={sel}>
          <option value="">All categories</option>
          {opts.categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={productId} onChange={(e) => setProductId(e.target.value)} className={`${sel} max-w-[200px]`}>
          <option value="">All products</option>
          {opts.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      <div className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`whitespace-nowrap px-4 py-2 text-sm font-medium border-b-2 -mb-px ${tab === t ? "border-[#162B4D] text-[#162B4D]" : "border-transparent text-slate-500 hover:text-slate-700"}`}>{t}</button>
        ))}
      </div>

      {isLoading && <div className="flex justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>}
      {error && <p className="rounded-lg bg-red-50 p-4 text-sm text-red-600">{(error as Error).message}</p>}
      {data?.empty && <p className="py-16 text-center text-slate-400">No sub hubs are assigned to your account.</p>}
      {data?.truncated && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-700">Very large date range: only the first 50,000 orders were analysed. Narrow the dates for exact figures.</p>}

      {data && !data.empty && (
        <>
          {tab === "Overview" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Kpi icon={IndianRupee} label="Total sales" value={inr(k.current.sales)} delta={k.change.sales} />
                <Kpi icon={ShoppingBag} label="Orders" value={num(k.current.orders)} delta={k.change.orders} />
                <Kpi icon={Percent} label="Avg order value" value={inr(k.current.aov)} delta={k.change.aov} tone="#0EA5E9" />
                <Kpi icon={Package} label="Items sold" value={num(k.current.itemsSold)} delta={k.change.itemsSold} tone="#10B981" />
              </div>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Kpi icon={Percent} label="Discounts given" value={inr(k.current.discount)} sub="Coupons & extra discounts" tone="#F59E0B" />
                <Kpi icon={Truck} label="Delivery / slot charges" value={inr(k.current.deliveryCharges)} sub="Collected on orders" tone="#8B5CF6" />
                <Kpi icon={XCircle} label="Cancellations" value={num(k.current.cancelledOrders)} sub={`${inr(k.current.cancelledValue)} order value · ${inr(k.current.cancelledPaid)} already paid (check refunds)`} tone="#EF4444" />
                <Kpi icon={Users} label="Active customers" value={num(data.customers.activeInPeriod)} sub={`${data.customers.new} new · ${data.customers.returning} returning`} tone="#14B8A6" />
              </div>
              <Card title="Sales trend" hint="Daily sales value and order count">
                <div className="h-72">
                  <ResponsiveContainer>
                    <AreaChart data={data.daily}>
                      <defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#0EA5E9" stopOpacity={0.4} /><stop offset="95%" stopColor="#0EA5E9" stopOpacity={0} /></linearGradient></defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                      <XAxis dataKey="date" tickFormatter={shortDate} fontSize={11} />
                      <YAxis yAxisId="l" fontSize={11} tickFormatter={(v) => `₹${v >= 1000 ? `${v / 1000}k` : v}`} />
                      <YAxis yAxisId="r" orientation="right" fontSize={11} />
                      <Tooltip labelFormatter={(l) => shortDate(String(l))} formatter={(v: any, n: any) => [n === "Sales" ? inr(v) : v, n]} />
                      <Area yAxisId="l" type="monotone" dataKey="sales" name="Sales" stroke="#0EA5E9" fill="url(#g1)" />
                      <Area yAxisId="r" type="monotone" dataKey="orders" name="Orders" stroke="#162B4D" fill="none" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Sales by category">
                  <div className="h-64">
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie data={data.categories.slice(0, 8)} dataKey="sales" nameKey="category" innerRadius={50} outerRadius={90}>
                          {data.categories.slice(0, 8).map((_: any, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                        </Pie>
                        <Tooltip formatter={(v: any) => inr(v)} /><Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
                <Card title="Insights" hint="Plain-language takeaways for this selection">
                  <ul className="space-y-2">
                    {insights.slice(0, 6).map((i, n) => (
                      <li key={n} className={`flex gap-2 rounded-lg p-2 text-sm ${i.tone === "good" ? "bg-emerald-50" : i.tone === "bad" ? "bg-red-50" : "bg-slate-50"}`}>
                        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />{i.text}
                      </li>
                    ))}
                    {!insights.length && <p className="text-sm text-slate-400">Not enough data yet.</p>}
                  </ul>
                </Card>
              </div>
            </div>
          )}

          {tab === "Sales" && (
            <div className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Orders by hour of day" hint="Busy and slow periods (IST)">
                  <div className="h-60"><ResponsiveContainer><BarChart data={data.hourly}><CartesianGrid strokeDasharray="3 3" stroke="#eee" /><XAxis dataKey="hour" fontSize={11} tickFormatter={(h) => `${h}h`} /><YAxis fontSize={11} /><Tooltip /><Bar dataKey="orders" fill="#0EA5E9" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div>
                </Card>
                <Card title="Orders by weekday">
                  <div className="h-60"><ResponsiveContainer><BarChart data={data.weekdays}><CartesianGrid strokeDasharray="3 3" stroke="#eee" /><XAxis dataKey="day" fontSize={11} /><YAxis fontSize={11} /><Tooltip formatter={(v: any, n: any) => [n === "sales" ? inr(v) : v, n]} /><Bar dataKey="orders" fill="#162B4D" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div>
                </Card>
              </div>
              <Card title="Sub hub comparison" hint="Sales, orders and cancellations per sub hub">
                <Table rows={data.subHubs} cols={[
                  { h: "Sub hub", r: (r) => <b>{r.name}</b> },
                  { h: "Orders", right: true, r: (r) => r.orders },
                  { h: "Sales", right: true, r: (r) => inr(r.sales) },
                  { h: "Avg order", right: true, r: (r) => inr(r.aov) },
                  { h: "Cancelled", right: true, r: (r) => r.cancelled },
                ]} />
              </Card>
              <div className="grid gap-4 lg:grid-cols-3">
                <Card title="Payment modes"><Table rows={data.paymentModes} cols={[{ h: "Mode", r: (r) => r.mode }, { h: "Orders", right: true, r: (r) => r.orders }, { h: "Amount", right: true, r: (r) => inr(r.amount) }]} /></Card>
                <Card title="Order channels"><Table rows={data.channels} cols={[{ h: "Channel", r: (r) => r.channel }, { h: "Orders", right: true, r: (r) => r.orders }, { h: "Sales", right: true, r: (r) => inr(r.sales) }]} /></Card>
                <Card title="Order status mix"><Table rows={data.statuses} cols={[{ h: "Status", r: (r) => String(r.status).replace(/_/g, " ") }, { h: "Orders", right: true, r: (r) => r.count }]} /></Card>
              </div>
              <Card title="Daily breakdown">
                <div className="max-h-96 overflow-y-auto"><Table rows={[...data.daily].reverse()} cols={[
                  { h: "Date", r: (r) => shortDate(r.date) }, { h: "Orders", right: true, r: (r) => r.orders },
                  { h: "Sales", right: true, r: (r) => inr(r.sales) }, { h: "Cancelled", right: true, r: (r) => r.cancelled },
                ]} /></div>
              </Card>
            </div>
          )}

          {tab === "Products" && (
            <div className="space-y-4">
              <Card title="Top products by revenue" hint={`${data.products.total} products sold in this period`}>
                <div className="max-h-[480px] overflow-y-auto"><Table rows={data.products.top} cols={[
                  { h: "#", r: (r) => data.products.top.indexOf(r) + 1 },
                  { h: "Product", r: (r) => <b>{r.name}</b> },
                  { h: "Units", right: true, r: (r) => `${num(r.qty)} ${r.unit || ""}` },
                  { h: "Revenue", right: true, r: (r) => inr(r.sales) },
                  { h: "Orders", right: true, r: (r) => r.orders },
                  { h: "Avg / day", right: true, r: (r) => num(r.avgPerDay) },
                  { h: "Demand vs prev", right: true, r: (r) => (r.prevQty ? <Chg v={r.change} /> : <span className="text-slate-400">new</span>) },
                ]} /></div>
              </Card>
              <div className="grid gap-4 lg:grid-cols-3">
                <Card title="Gaining demand"><Table rows={data.products.gaining} cols={[{ h: "Product", r: (r) => r.name }, { h: "Change", right: true, r: (r) => <Chg v={r.change} /> }]} /></Card>
                <Card title="Losing demand"><Table rows={data.products.losing} cols={[{ h: "Product", r: (r) => r.name }, { h: "Change", right: true, r: (r) => <Chg v={r.change} /> }]} /></Card>
                <Card title="Newly selling" hint="Not sold in the previous period"><Table rows={data.products.newlyActive} cols={[{ h: "Product", r: (r) => r.name }, { h: "Revenue", right: true, r: (r) => inr(r.sales) }]} /></Card>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Category performance">
                  <Table rows={data.categories} cols={[{ h: "Category", r: (r) => <b>{r.category}</b> }, { h: "Units", right: true, r: (r) => num(r.qty) }, { h: "Revenue", right: true, r: (r) => inr(r.sales) }, { h: "Orders", right: true, r: (r) => r.orders }]} />
                </Card>
                <Card title="Frequently bought together" hint="Pairs that appear in the same order — bundle ideas">
                  <Table rows={data.boughtTogether} cols={[{ h: "Product A", r: (r) => r.a }, { h: "Product B", r: (r) => r.b }, { h: "Orders", right: true, r: (r) => r.count }]} />
                </Card>
              </div>
              <Card title="Category sales by day">
                <div className="h-72"><ResponsiveContainer><BarChart data={data.categoryDaily}><CartesianGrid strokeDasharray="3 3" stroke="#eee" /><XAxis dataKey="date" tickFormatter={shortDate} fontSize={11} /><YAxis fontSize={11} /><Tooltip formatter={(v: any) => inr(v)} labelFormatter={(l) => shortDate(String(l))} /><Legend wrapperStyle={{ fontSize: 11 }} />
                  {data.categories.slice(0, 6).map((c: any, i: number) => <Bar key={c.category} dataKey={c.category} stackId="a" fill={COLORS[i % COLORS.length]} />)}
                </BarChart></ResponsiveContainer></div>
              </Card>
            </div>
          )}

          {tab === "Customers" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Kpi icon={Users} label="Active customers" value={num(data.customers.activeInPeriod)} sub={`${data.customers.new} new in period`} />
                <Kpi icon={TrendingUp} label="Returning customers" value={num(data.customers.returning)} sub={`${data.customers.repeatRate}% repeat rate`} tone="#10B981" />
                <Kpi icon={IndianRupee} label="Avg spend / customer" value={inr(data.customers.avgSpendPerCustomer)} sub={`${data.customers.avgOrdersPerCustomer} orders each`} tone="#0EA5E9" />
                <Kpi icon={Wallet} label="Wallet balance held" value={inr(data.wallet.totalBalance)} sub={`${data.wallet.customersWithBalance} of ${data.wallet.totalCustomers} customers`} tone="#8B5CF6" />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Customer lifecycle" hint="Based on each customer's last order (all time)">
                  <div className="grid grid-cols-2 gap-3 text-center">
                    {[["Active (≤30 days)", data.customers.lifecycle.active, "text-emerald-600"], ["At risk (30–60 days)", data.customers.lifecycle.atRisk, "text-amber-600"], ["Inactive (60+ days)", data.customers.lifecycle.inactive, "text-red-500"], ["Likely to buy again", data.customers.lifecycle.likelyToBuyAgain, "text-sky-600"]].map(([l, v, c]: any) => (
                      <div key={l} className="rounded-lg bg-slate-50 p-3"><div className={`text-2xl font-bold ${c}`}>{v}</div><div className="text-xs text-slate-500">{l}</div></div>
                    ))}
                  </div>
                </Card>
                <Card title="Order frequency (this period)">
                  <div className="h-44"><ResponsiveContainer><BarChart data={[{ n: "1 order", v: data.customers.frequency.one }, { n: "2–3 orders", v: data.customers.frequency.twoToThree }, { n: "4+ orders", v: data.customers.frequency.fourPlus }]}><XAxis dataKey="n" fontSize={11} /><YAxis fontSize={11} allowDecimals={false} /><Tooltip /><Bar dataKey="v" name="Customers" fill="#14B8A6" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
                </Card>
              </div>
              <Card title="Top customers by spend">
                <Table rows={data.customers.top} cols={[
                  { h: "Customer", r: (r) => <div><b>{r.name}</b><div className="text-xs text-slate-400">{r.phone}</div></div> },
                  { h: "Orders", right: true, r: (r) => r.orders }, { h: "Spend", right: true, r: (r) => inr(r.spend) },
                  { h: "Avg order", right: true, r: (r) => inr(r.aov) },
                  { h: "Favourite product", r: (r) => r.topProduct }, { h: "Favourite category", r: (r) => r.topCategory },
                  { h: "Last order", r: (r) => new Date(r.lastOrder).toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) },
                ]} />
              </Card>
              <Card title="Likely to buy again" hint="Customers whose usual reorder gap has arrived — good targets for a WhatsApp reminder">
                <Table rows={data.customers.likelyToBuyAgain} cols={[
                  { h: "Customer", r: (r) => <div><b>{r.name}</b><div className="text-xs text-slate-400">{r.phone}</div></div> },
                  { h: "Orders", right: true, r: (r) => r.orders }, { h: "Usually reorders every", right: true, r: (r) => `${r.avgGapDays} days` },
                  { h: "Since last order", right: true, r: (r) => `${r.daysSinceLast} days` }, { h: "Lifetime spend", right: true, r: (r) => inr(r.spend) },
                ]} />
              </Card>
              <p className="text-xs text-slate-400">Product page views and cart activity are not tracked by the system yet, so they are not included.</p>
            </div>
          )}

          {tab === "Insights" && (
            <Card title="Key insights & recommendations" hint="Generated automatically from the selected filters and date range">
              <ul className="space-y-2">
                {insights.map((i, n) => (
                  <li key={n} className={`flex gap-3 rounded-lg p-3 text-sm ${i.tone === "good" ? "bg-emerald-50" : i.tone === "bad" ? "bg-red-50" : "bg-slate-50"}`}>
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />{i.text}
                  </li>
                ))}
                {!insights.length && <p className="text-sm text-slate-400">Not enough data for insights.</p>}
              </ul>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
