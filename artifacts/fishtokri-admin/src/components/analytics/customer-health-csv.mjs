function csvCell(value) {
  let text = value == null ? "" : String(value);
  // Spreadsheet applications can execute formulas even in quoted CSV cells.
  if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function customerHealthCsv(rows, segment) {
  const headers = ["Segment", "Name", "Phone", "Orders", "Lifetime spend (INR)", "First order", "Last order", "Days since last order"];
  const formatDate = (value) => value ? new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "";
  return "\uFEFF" + [
    headers,
    ...rows.map((row) => [segment, row.name, row.phone, row.orders, row.spend, formatDate(row.firstOrder), formatDate(row.lastOrder), row.daysSinceLast]),
  ].map((row) => row.map(csvCell).join(",")).join("\r\n");
}
