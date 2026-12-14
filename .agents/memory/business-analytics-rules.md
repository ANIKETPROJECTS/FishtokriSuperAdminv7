---
name: Business Analytics page rules from the owner
description: How the owner defines FTS vs FTW and what the Business Analytics page must show by default and how (visual, whole history, per-customer/product/category drill-downs).
---
- FTS = orders entered by the team (phone, WhatsApp, store, admin panel; order ids start `#FTS`). FTW = orders customers place themselves on the website/app (`#FTW`). The two must be analysed separately and side by side. Channel is read from the order-id prefix.
- The default view is the whole business history from the first order, with no filters. The owner can then pick a month or a custom range.
- The owner rejected a text-heavy, "theory" version. Keep it visual (charts, heatmaps, leaderboards, product photos) and keep detailed drill-downs: per customer (which weekday they order most, which weekday they buy each product), per product and per category.
- Sales exclude cancelled orders, failed payments and soft-deleted orders. The system does not track product views or carts, so those cannot be reported. Refunds are only approximated as "cancelled but already paid".

**Why:** direct owner feedback when the first analytics module was rejected.
**How to apply:** keep new analytics work visual-first and drill-down capable; do not reintroduce long text insight lists or default to a narrow date range.
