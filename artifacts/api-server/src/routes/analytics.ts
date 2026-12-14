import { Router } from "express";
import mongoose from "mongoose";
import { getSubHubDbConnection } from "../db/sub-hub-connections.js";
import { getCustomersConnection } from "../db/customers-connection.js";
import { requireAuth } from "../middlewares/auth.js";
import { loadScope, type ScopedRequest } from "../middlewares/scope.js";

const router = Router();
router.use(requireAuth as any);
router.use(loadScope as any);

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;
const MAX_ORDERS = 50_000;

const istShift = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS);
const dayKey = (d: Date) => istShift(d).toISOString().slice(0, 10);
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const pct = (cur: number, prev: number) => (prev > 0 ? round(((cur - prev) / prev) * 100) : cur > 0 ? 100 : 0);

function parseRange(from: string, to: string) {
  const end = to ? new Date(`${to}T23:59:59.999+05:30`) : new Date();
  const start = from ? new Date(`${from}T00:00:00+05:30`) : new Date(end.getTime() - 29 * DAY_MS);
  return { start, end };
}

function orderKind(o: any): string {
  const src = String(o.source || "");
  if (/^ftw|storefront|web|app/i.test(src)) return "Storefront (FTW)";
  if (src === "admin_manual") return "Admin / Phone";
  return src ? src : "Other";
}

function normalizePayMode(o: any): string {
  const payments: any[] = Array.isArray(o.payments) ? o.payments : [];
  const raw = payments.length ? String(payments[0]?.mode || "") : String(o.paymentMode || "");
  const m = raw.replace(/^custom_/i, "").toLowerCase().replace(/[\s_-]+/g, "");
  if (!m) return "Unspecified";
  if (m.includes("wallet")) return "Wallet";
  if (m.includes("cod") || m.includes("cash")) return "Cash / COD";
  if (m.includes("card")) return "Card";
  if (["upi", "gpay", "paytm", "phonepe", "bhim", "rzpay", "razorpay"].some((a) => m.includes(a))) return "UPI / Online";
  return raw;
}

function customerKey(o: any): string {
  if (o.customerId) return `id:${o.customerId}`;
  if (o.phone) return `ph:${String(o.phone).replace(/\D/g, "").slice(-10)}`;
  return `nm:${o.customerName || "unknown"}`;
}

const LIVE_FAIL = new Set(["failed"]);
function isCountable(o: any) {
  // Exclude cancelled and failed/unpaid-online holds from sales.
  if (o.status === "cancelled") return false;
  if (LIVE_FAIL.has(String(o.paymentStatus))) return false;
  if (o.status === "pending" && o.onHold) return false;
  return true;
}

// GET /api/analytics/overview?from&to&subHubId&status&category&productId
router.get("/overview", async (req: ScopedRequest, res) => {
  try {
    const scope = req.scope;
    const q = req.query as Record<string, string>;
    const { start, end } = parseRange(q.from || "", q.to || "");
    const spanMs = end.getTime() - start.getTime();
    const prevStart = new Date(start.getTime() - spanMs - 1);
    const prevEnd = new Date(start.getTime() - 1);

    const base: any = { isDeleted: { $ne: true } };
    if (scope && !scope.isMaster) {
      if (scope.subHubIds.length === 0) {
        res.json({ empty: true });
        return;
      }
      base.subHubId = { $in: scope.subHubIds };
    }
    if (q.subHubId) {
      if (base.subHubId && !scope!.subHubIds.includes(q.subHubId)) {
        res.status(403).json({ error: "Forbidden", message: "Sub hub not in scope" });
        return;
      }
      base.subHubId = q.subHubId;
    }
    if (q.status) base.status = q.status;

    const ordersCol = (await getSubHubDbConnection("orders")).db!.collection("orders");
    const [orders, prevOrders] = await Promise.all([
      ordersCol.find({ ...base, createdAt: { $gte: start, $lte: end } }).limit(MAX_ORDERS).toArray(),
      ordersCol.find({ ...base, createdAt: { $gte: prevStart, $lte: prevEnd } }).limit(MAX_ORDERS).toArray(),
    ]);

    // ── Category lookup (items only carry productId) ──
    const subHubNames = new Set<string>();
    const wantedIds = new Map<string, Set<string>>();
    for (const o of orders.concat(prevOrders)) {
      if (!o.subHubName) continue;
      subHubNames.add(o.subHubName);
      for (const it of o.items || []) {
        if (!it.productId) continue;
        if (!wantedIds.has(o.subHubName)) wantedIds.set(o.subHubName, new Set());
        wantedIds.get(o.subHubName)!.add(String(it.productId));
      }
    }
    const categoryOf = new Map<string, string>(); // `${subHub}:${productId}` -> category
    await Promise.all(
      [...wantedIds.entries()].map(async ([name, ids]) => {
        try {
          const conn = await getSubHubDbConnection(name);
          const oids = [...ids].flatMap((id) => {
            try { return [new mongoose.mongo.ObjectId(id)]; } catch { return []; }
          });
          const docs = await conn.db!.collection("products")
            .find({ _id: { $in: oids } }, { projection: { category: 1 } }).toArray();
          for (const d of docs) categoryOf.set(`${name}:${d._id}`, String(d.category || "Uncategorised"));
        } catch { /* sub hub db unavailable — items fall back to Uncategorised */ }
      }),
    );
    const catFor = (o: any, it: any) =>
      categoryOf.get(`${o.subHubName}:${it.productId}`) || "Uncategorised";

    const itemMatches = (o: any, it: any) =>
      (!q.productId || String(it.productId) === q.productId) &&
      (!q.category || catFor(o, it) === q.category);
    const filtering = !!(q.productId || q.category);

    const summarize = (list: any[]) => {
      let sales = 0, orderCount = 0, itemsSold = 0, discount = 0, delivery = 0, cancelledCount = 0, cancelledValue = 0, cancelledPaid = 0;
      for (const o of list) {
        if (filtering && !(o.items || []).some((it: any) => itemMatches(o, it))) continue;
        if (o.status === "cancelled") {
          cancelledCount++; cancelledValue += Number(o.total) || 0; cancelledPaid += Number(o.paidAmount) || 0;
          continue;
        }
        if (!isCountable(o)) continue;
        orderCount++;
        let lineSales = 0, qty = 0;
        for (const it of o.items || []) {
          if (!itemMatches(o, it)) continue;
          lineSales += (Number(it.price) || 0) * (Number(it.quantity) || 0);
          qty += Number(it.quantity) || 0;
        }
        itemsSold += qty;
        sales += filtering ? lineSales : Number(o.total) || 0;
        if (!filtering) {
          discount += (Number(o.discount) || 0) + (Number(o.extraDiscount) || 0);
          delivery += (Number(o.deliveryCharge) || 0) + (Number(o.slotCharge) || 0);
        }
      }
      return {
        sales: round(sales), orders: orderCount, itemsSold: round(itemsSold),
        aov: orderCount ? round(sales / orderCount) : 0,
        discount: round(discount), deliveryCharges: round(delivery),
        cancelledOrders: cancelledCount, cancelledValue: round(cancelledValue), cancelledPaid: round(cancelledPaid),
      };
    };
    const cur = summarize(orders);
    const prev = summarize(prevOrders);

    // ── Aggregations ──
    const daily = new Map<string, { date: string; sales: number; orders: number; cancelled: number }>();
    for (let t = start.getTime(); t <= end.getTime(); t += DAY_MS) {
      const k = dayKey(new Date(t));
      daily.set(k, { date: k, sales: 0, orders: 0, cancelled: 0 });
    }
    const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, orders: 0, sales: 0 }));
    const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => ({ day: d, orders: 0, sales: 0 }));
    const products = new Map<string, any>();
    const categories = new Map<string, { category: string; qty: number; sales: number; orders: number }>();
    const subHubs = new Map<string, any>();
    const payModes = new Map<string, { mode: string; orders: number; amount: number }>();
    const channels = new Map<string, { channel: string; orders: number; sales: number }>();
    const statuses = new Map<string, number>();
    const customers = new Map<string, any>();
    const pairs = new Map<string, { a: string; b: string; count: number }>();
    const catDaily = new Map<string, Record<string, number>>();

    for (const o of orders) {
      statuses.set(o.status, (statuses.get(o.status) || 0) + 1);
      const created = new Date(o.createdAt);
      const dk = dayKey(created);
      const matchedItems = (o.items || []).filter((it: any) => itemMatches(o, it));
      if (filtering && matchedItems.length === 0) continue;
      const d = daily.get(dk);
      if (o.status === "cancelled") { if (d) d.cancelled++; continue; }
      if (!isCountable(o)) continue;

      const orderSales = filtering
        ? matchedItems.reduce((s: number, it: any) => s + (Number(it.price) || 0) * (Number(it.quantity) || 0), 0)
        : Number(o.total) || 0;
      if (d) { d.sales += orderSales; d.orders++; }
      const ist = istShift(created);
      hourly[ist.getUTCHours()].orders++; hourly[ist.getUTCHours()].sales += orderSales;
      weekdays[ist.getUTCDay()].orders++; weekdays[ist.getUTCDay()].sales += orderSales;

      const sh = o.subHubName || "Unassigned";
      const s = subHubs.get(sh) || { name: sh, orders: 0, sales: 0, cancelled: 0 };
      s.orders++; s.sales += orderSales; subHubs.set(sh, s);

      const pm = normalizePayMode(o);
      const p = payModes.get(pm) || { mode: pm, orders: 0, amount: 0 };
      p.orders++; p.amount += orderSales; payModes.set(pm, p);

      const ch = orderKind(o);
      const c = channels.get(ch) || { channel: ch, orders: 0, sales: 0 };
      c.orders++; c.sales += orderSales; channels.set(ch, c);

      const ck = customerKey(o);
      const cu = customers.get(ck) || {
        key: ck, id: o.customerId || null, name: o.customerName || "Guest", phone: o.phone || "",
        orders: 0, spend: 0, items: 0, last: created, products: new Map<string, number>(),
      };
      cu.orders++; cu.spend += orderSales;
      if (created > cu.last) cu.last = created;

      const catsInOrder = new Set<string>();
      const namesInOrder = new Set<string>();
      for (const it of matchedItems) {
        const qty = Number(it.quantity) || 0;
        const rev = (Number(it.price) || 0) * qty;
        const pk = String(it.productId || it.name);
        const row = products.get(pk) || { productId: it.productId || null, name: it.name, unit: it.unit || "", qty: 0, sales: 0, orders: 0, byDay: {} as Record<string, number> };
        row.qty += qty; row.sales += rev; row.orders++;
        row.byDay[dk] = (row.byDay[dk] || 0) + qty;
        products.set(pk, row);
        const cat = catFor(o, it);
        const ca = categories.get(cat) || { category: cat, qty: 0, sales: 0, orders: 0 };
        ca.qty += qty; ca.sales += rev; categories.set(cat, ca);
        catsInOrder.add(cat);
        const cd = catDaily.get(dk) || {}; cd[cat] = (cd[cat] || 0) + rev; catDaily.set(dk, cd);
        namesInOrder.add(it.name);
        cu.items += qty;
        cu.products.set(it.name, (cu.products.get(it.name) || 0) + qty);
        cu.cats = cu.cats || new Map<string, number>();
        cu.cats.set(cat, (cu.cats.get(cat) || 0) + rev);
      }
      customers.set(ck, cu);
      for (const cat of catsInOrder) categories.get(cat)!.orders++;
      const names = [...namesInOrder].sort();
      if (names.length <= 12) {
        for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
          const key = `${names[i]}||${names[j]}`;
          const pr = pairs.get(key) || { a: names[i], b: names[j], count: 0 };
          pr.count++; pairs.set(key, pr);
        }
      }
    }
    // cancelled per sub hub
    for (const o of orders) if (o.status === "cancelled") {
      const s = subHubs.get(o.subHubName || "Unassigned");
      if (s) s.cancelled++;
    }

    // Product demand trend vs previous period
    const prevQty = new Map<string, number>();
    for (const o of prevOrders) {
      if (!isCountable(o)) continue;
      for (const it of o.items || []) {
        if (!itemMatches(o, it)) continue;
        const k = String(it.productId || it.name);
        prevQty.set(k, (prevQty.get(k) || 0) + (Number(it.quantity) || 0));
      }
    }
    const productRows = [...products.entries()].map(([k, p]) => {
      const pq = prevQty.get(k) || 0;
      return { productId: p.productId, name: p.name, unit: p.unit, qty: round(p.qty), sales: round(p.sales), orders: p.orders,
        prevQty: round(pq), change: pct(p.qty, pq), avgPerDay: round(p.qty / Math.max(1, daily.size)) };
    });
    const catRows = [...categories.values()].map((c) => ({ ...c, qty: round(c.qty), sales: round(c.sales) }));

    // ── Customer analytics (period) + lifecycle (all time) ──
    const allTime = await ordersCol.aggregate([
      { $match: { ...base, status: { $ne: "cancelled" }, createdAt: { $lte: end } } },
      { $group: {
        _id: { $ifNull: ["$customerId", { $ifNull: ["$phone", "$customerName"] }] },
        cid: { $first: "$customerId" }, phone: { $first: "$phone" }, name: { $first: "$customerName" },
        first: { $min: "$createdAt" }, last: { $max: "$createdAt" }, count: { $sum: 1 }, spend: { $sum: "$total" },
      } },
    ]).toArray();
    const firstSeen = new Map<string, Date>();
    for (const a of allTime) {
      const key = a.cid ? `id:${a.cid}` : a.phone ? `ph:${String(a.phone).replace(/\D/g, "").slice(-10)}` : `nm:${a.name || "unknown"}`;
      firstSeen.set(key, a.first);
    }
    let newCust = 0, returning = 0;
    for (const cu of customers.values()) {
      const fs = firstSeen.get(cu.key);
      if (fs && fs < start) returning++; else newCust++;
    }
    const nowMs = Date.now();
    const lifecycle = { active: 0, atRisk: 0, inactive: 0, likelyToBuyAgain: 0 };
    const likelyList: any[] = [];
    for (const a of allTime) {
      const days = (nowMs - new Date(a.last).getTime()) / DAY_MS;
      if (days <= 30) lifecycle.active++; else if (days <= 60) lifecycle.atRisk++; else lifecycle.inactive++;
      if (a.count >= 2) {
        const avgGap = (new Date(a.last).getTime() - new Date(a.first).getTime()) / DAY_MS / (a.count - 1);
        if (avgGap > 0 && days >= avgGap * 0.8 && days <= avgGap * 2.5) {
          lifecycle.likelyToBuyAgain++;
          likelyList.push({ name: a.name || "Guest", phone: a.phone || "", orders: a.count, avgGapDays: round(avgGap), daysSinceLast: Math.round(days), lastOrder: a.last, spend: round(a.spend || 0) });
        }
      }
    }
    likelyList.sort((x, y) => y.spend - x.spend);

    const custRows = [...customers.values()].map((c) => {
      const topProduct = [...c.products.entries()].sort((a: any, b: any) => b[1] - a[1])[0];
      const topCategory = c.cats ? [...c.cats.entries()].sort((a: any, b: any) => b[1] - a[1])[0] : null;
      return { id: c.id, name: c.name, phone: c.phone, orders: c.orders, spend: round(c.spend),
        aov: round(c.spend / c.orders), items: round(c.items), lastOrder: c.last,
        topProduct: topProduct?.[0] || "—", topCategory: topCategory?.[0] || "—" };
    }).sort((a, b) => b.spend - a.spend);
    const freq = { one: 0, twoToThree: 0, fourPlus: 0 };
    for (const c of custRows) { if (c.orders === 1) freq.one++; else if (c.orders <= 3) freq.twoToThree++; else freq.fourPlus++; }

    // ── Wallet snapshot ──
    let wallet = { totalBalance: 0, customersWithBalance: 0, totalCustomers: 0 };
    try {
      const cc = (await getCustomersConnection()).db!.collection("customers");
      const w = await cc.aggregate([{ $group: { _id: null, total: { $sum: "$walletBalance" }, withBal: { $sum: { $cond: [{ $gt: ["$walletBalance", 0] }, 1, 0] } }, n: { $sum: 1 } } }]).toArray();
      if (w[0]) wallet = { totalBalance: round(w[0].total || 0), customersWithBalance: w[0].withBal, totalCustomers: w[0].n };
    } catch { /* wallet snapshot is optional */ }

    const sortedProducts = [...productRows].sort((a, b) => b.sales - a.sales);
    const dailyArr = [...daily.values()].map((d) => ({ ...d, sales: round(d.sales) }));
    const busiest = [...dailyArr].sort((a, b) => b.orders - a.orders)[0];
    const slowest = [...dailyArr].sort((a, b) => a.orders - b.orders)[0];
    const peakHour = [...hourly].sort((a, b) => b.orders - a.orders)[0];

    res.json({
      range: { from: dayKey(start), to: dayKey(end), previousFrom: dayKey(prevStart), previousTo: dayKey(prevEnd) },
      truncated: orders.length >= MAX_ORDERS,
      kpis: { current: cur, previous: prev, change: {
        sales: pct(cur.sales, prev.sales), orders: pct(cur.orders, prev.orders), aov: pct(cur.aov, prev.aov), itemsSold: pct(cur.itemsSold, prev.itemsSold) } },
      daily: dailyArr,
      hourly: hourly.map((h) => ({ ...h, sales: round(h.sales) })),
      weekdays: weekdays.map((w) => ({ ...w, sales: round(w.sales) })),
      busiestDay: busiest || null, slowestDay: slowest || null, peakHour: peakHour?.orders ? peakHour : null,
      subHubs: [...subHubs.values()].map((s) => ({ ...s, sales: round(s.sales), aov: s.orders ? round(s.sales / s.orders) : 0 })).sort((a, b) => b.sales - a.sales),
      paymentModes: [...payModes.values()].map((p) => ({ ...p, amount: round(p.amount) })).sort((a, b) => b.amount - a.amount),
      channels: [...channels.values()].map((c) => ({ ...c, sales: round(c.sales) })),
      statuses: [...statuses.entries()].map(([status, count]) => ({ status, count })),
      products: {
        top: sortedProducts.slice(0, 50),
        byQty: [...productRows].sort((a, b) => b.qty - a.qty).slice(0, 50),
        gaining: productRows.filter((p) => p.change > 0 && p.prevQty > 0).sort((a, b) => b.change - a.change).slice(0, 10),
        losing: productRows.filter((p) => p.change < 0).sort((a, b) => a.change - b.change).slice(0, 10),
        newlyActive: productRows.filter((p) => p.prevQty === 0).sort((a, b) => b.sales - a.sales).slice(0, 10),
        total: productRows.length,
      },
      categories: catRows.sort((a, b) => b.sales - a.sales),
      categoryDaily: [...catDaily.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, ...v })),
      boughtTogether: [...pairs.values()].sort((a, b) => b.count - a.count).slice(0, 10),
      customers: {
        activeInPeriod: custRows.length, new: newCust, returning, frequency: freq, lifecycle,
        repeatRate: custRows.length ? round((returning / custRows.length) * 100) : 0,
        top: custRows.slice(0, 25), likelyToBuyAgain: likelyList.slice(0, 25),
        avgOrdersPerCustomer: custRows.length ? round(cur.orders / custRows.length) : 0,
        avgSpendPerCustomer: custRows.length ? round(cur.sales / custRows.length) : 0,
      },
      wallet,
      filterOptions: {
        categories: [...new Set([...categories.keys()])].sort(),
        products: sortedProducts.slice(0, 200).filter((p) => p.productId).map((p) => ({ id: p.productId, name: p.name })),
      },
    });
  } catch (err) {
    req.log.error({ err }, "Failed to build analytics overview");
    res.status(500).json({ error: "InternalError", message: "Failed to build analytics" });
  }
});

export default router;
