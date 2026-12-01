/* ==========================================================================
   Benykyms EBMS — core
   One shell, one dataset: CRM + HR + Operations + Projects + Quality +
   Assets + Fleet + Documents. Classic scripts so file:// keeps working.
   ========================================================================== */
(function () {
  "use strict";

  var KEY = "benykyms.system.v4";
  var OLD_KEY = "benykyms.crm.v1";
  var SEED = window.CRM_SEED || { meta: {}, leads: [], calls: [], contacts: [] };
  var ESEED = window.EBMS_SEED || { meta: {} };
  var FSEED = window.FINANCE_SEED || { meta: {} };
  var SSEED = window.STOCK_SEED || { meta: {} };

  var STAGES = ["Lead", "Pipeline", "Quotation Sent", "Follow up", "Negotiation", "Closed Won Deal", "Deal Lost"];
  var OPEN_STAGES = ["Lead", "Pipeline", "Quotation Sent", "Follow up", "Negotiation"];
  var CLOSED_STAGES = ["Closed Won Deal", "Deal Lost"];

  var TASK_STATUSES = ["New", "Assigned", "Accepted", "In progress", "Pending approval", "Blocked", "Completed", "Cancelled"];

  var STAGE_COLOR = {
    "Lead": "#64748b", "Pipeline": "#2F7FD1", "Quotation Sent": "#5B9BD5",
    "Follow up": "#fbbf24", "Negotiation": "#E31E24", "Closed Won Deal": "#34d399",
    "Deal Lost": "#fb7185", "Unspecified": "#475569"
  };

  var ICONS = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    pipeline: '<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>',
    leads: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    followup: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
    calls: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/>',
    directory: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/><path d="M9 7h7"/><path d="M9 11h5"/>',
    reports: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>',
    data: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.7-4 3-9 3s-9-1.3-9-3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/>',
    menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    trash: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>',
    sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9Z"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    tag: '<path d="M20.6 13.4 12 22l-9-9V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M8 10h.01M16 10h.01M8 14h.01M16 14h.01"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1Z"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    filter: '<path d="M22 3H2l8 9.5V19l4 2v-8.5Z"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    layers: '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
    flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1Z"/><path d="M4 22v-7"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
    gauge: '<path d="M12 21a9 9 0 1 1 9-9"/><path d="M12 12l4-4"/><path d="M3 12h1M12 3v1M5 5l1 1M19 5l-1 1"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    idcard: '<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="8" cy="10" r="2.2"/><path d="M4.5 16.5a4 4 0 0 1 7 0"/><path d="M14 9h5M14 13h4"/>',
    calendarCheck: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 15 2 2 4-4"/>',
    wallet: '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>',
    userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
    trending: '<path d="m3 17 6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
    bookOpen: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2Z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7Z"/>',
    logOut: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    checkSquare: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.2 3.9A2 2 0 0 0 7.5 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>',
    gitBranch: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="8" r="2.5"/><path d="M6 8.5v7"/><path d="M18 10.5c0 4-4 3.5-6 3.5"/>',
    listChecks: '<path d="m3 6 1.5 1.5L7 5"/><path d="m3 12 1.5 1.5L7 11"/><path d="m3 18 1.5 1.5L7 17"/><path d="M11 6h10M11 12h10M11 18h10"/>',
    alertTriangle: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h4"/>',
    shieldCheck: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
    xCircle: '<circle cx="12" cy="12" r="9"/><path d="m15 9-6 6M9 9l6 6"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0 5 5l-9.6 9.6a2.1 2.1 0 0 1-3-3Z"/><path d="m6 21-2-2"/>',
    box: '<path d="m21 8-9-5-9 5v8l9 5 9-5Z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>',
    truck: '<path d="M10 17h4V5H2v12h3"/><path d="M20 17h2v-6l-3-4h-5v10h3"/><circle cx="7.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    map: '<path d="m1 6 7-3 8 3 7-3v15l-7 3-8-3-7 3Z"/><path d="M8 3v15M16 6v15"/>',
    fileText: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v5h5"/><path d="M9 13h6M9 17h4"/>',
    archive: '<rect x="2" y="4" width="20" height="5" rx="1"/><path d="M4 9v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    pie: '<path d="M21 12A9 9 0 1 1 12 3v9Z"/>',
    receipt: '<path d="M4 2v20l3-2 3 2 3-2 3 2 3-2V2l-3 2-3-2-3 2-3-2Z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    bank: '<path d="M3 21h18"/><path d="M5 21V10M9 21V10M15 21V10M19 21V10"/><path d="m12 3 9 5H3Z"/>',
    coins: '<circle cx="8" cy="8" r="4.5"/><path d="M15 4.5a4.5 4.5 0 0 1 0 7"/><path d="M3.5 12A4.5 4.5 0 0 0 8 16.5"/><path d="M11 8a4.5 4.5 0 0 1 9 0v8a4.5 4.5 0 0 1-9 0Z"/><path d="M11 8v8"/>',
  };

  // ---------------------------------------------------------------- helpers
  function esc(s) {
    if (s === null || s === undefined) return "";
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function icon(name, cls) {
    var p = ICONS[name] || "";
    return '<svg class="' + (cls || "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + "</svg>";
  }
  function money(n, compact) {
    n = Number(n) || 0;
    if (compact) {
      if (Math.abs(n) >= 1e6) return "KSh" + (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + "M";
      if (Math.abs(n) >= 1e3) return "KSh" + Math.round(n / 1e3) + "K";
      return "KSh" + n.toFixed(0);
    }
    return "KSh" + Math.round(n).toLocaleString("en-KE");
  }
  function num(n) { return (Number(n) || 0).toLocaleString("en-KE"); }
  function pct(v, digits) { return (Number(v) || 0).toFixed(digits === undefined ? 1 : digits) + "%"; }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function dateFmt(iso) {
    if (!iso) return "—";
    var p = String(iso).slice(0, 10).split("-");
    if (p.length < 3) return iso;
    return Number(p[2]) + " " + MONTHS[Number(p[1]) - 1] + " " + p[0];
  }
  function dateShort(iso) {
    if (!iso) return "—";
    var p = String(iso).slice(0, 10).split("-");
    if (p.length < 3) return iso;
    return Number(p[2]) + " " + MONTHS[Number(p[1]) - 1];
  }
  function monthLabel(ym) {
    if (!ym || ym === "all") return "All time";
    var p = ym.split("-");
    return MONTHS[Number(p[1]) - 1] + " " + p[0];
  }
  function daysBetween(a, b) {
    var d1 = new Date(a + "T00:00:00"), d2 = new Date(b + "T00:00:00");
    return Math.round((d2 - d1) / 86400000);
  }
  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }
  function sum(arr, f) { return arr.reduce(function (a, x) { return a + (f ? f(x) : x); }, 0); }
  function pctOf(a, b) { return b ? (a / b) * 100 : 0; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function uniq(arr) { return Array.from(new Set(arr)); }
  function norm(s) { return String(s || "").toLowerCase().trim(); }
  function sortBy(arr, key, dir) {
    var m = dir === "desc" ? -1 : 1;
    return arr.slice().sort(function (a, b) {
      var x = a[key], y = b[key];
      if (x === null || x === undefined) x = "";
      if (y === null || y === undefined) y = "";
      if (typeof x === "string" || typeof y === "string") return String(x).localeCompare(String(y)) * m;
      return (x - y) * m;
    });
  }
  function csvCell(v) {
    if (v === null || v === undefined) return "";
    var s = Array.isArray(v) ? v.join(" | ") : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(rows, cols) {
    var head = cols.map(function (c) { return csvCell(c.label); }).join(",");
    var body = rows.map(function (r) {
      return cols.map(function (c) { return csvCell(typeof c.value === "function" ? c.value(r) : r[c.key]); }).join(",");
    }).join("\n");
    return head + "\n" + body;
  }
  function download(filename, content, mime) {
    var blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
  }
  function initials(name) {
    var parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  }
  function telHref(phone) { return "tel:+" + String(phone || "").replace(/^0/, "254"); }

  // ---------------------------------------------------------------- roles & permissions
  var ROLES = [
    { id: "director", label: "Director", desc: "Full visibility across every module" },
    { id: "hr", label: "HR Manager", desc: "People, payroll, recruitment, performance" },
    { id: "finance", label: "Finance", desc: "Payroll, statutory, financial documents" },
    { id: "operations", label: "Operations Manager", desc: "Ops, projects, quality, assets, fleet" },
    { id: "sales", label: "Sales", desc: "CRM, pipeline, leads, follow-ups" },
    { id: "staff", label: "Staff (self-service)", desc: "Own profile, leave and payslips only" }
  ];
  var PAGE_ROLES = {
    self: ["director", "hr", "finance", "operations", "sales", "staff"],
    ceo: ["director", "finance"],
    exec: ["director", "hr", "finance", "operations", "sales"],
    dashboard: ["director", "sales", "operations", "finance"],
    pipeline: ["director", "sales", "operations"],
    leads: ["director", "sales", "operations"],
    followups: ["director", "sales", "operations"],
    calls: ["director", "sales", "operations"],
    directory: ["director", "sales", "operations"],
    reports: ["director", "sales", "finance"],
    hr: ["director", "hr", "finance"],
    employees: ["director", "hr", "operations", "finance"],
    "hr-records": ["director", "hr", "finance"],
    activity: ["director", "hr", "finance", "operations", "sales", "staff"],
    "review-inbox": ["director", "hr", "operations", "sales"],
    departments: ["director", "hr", "operations"],
    contracts: ["director", "hr", "finance"],
    suppliers: ["director", "operations", "finance"],
    org: ["director", "hr"],
    attendance: ["director", "hr", "operations"],
    leave: ["director", "hr", "operations", "marketing", "bm_muranga", "bm_thika", "ops_muranga", "staff"],
    payroll: ["director", "hr", "finance"],
    salary: ["director", "hr", "marketing", "finance", "operations", "sales", "staff", "bm_thika", "bm_muranga", "ops_muranga"],
    recruitment: ["director", "hr"],
    performance: ["director", "hr", "operations"],
    training: ["director", "hr"],
    disciplinary: ["director", "hr"],
    exits: ["director", "hr"],
    ops: ["director", "operations", "hr", "sales"],
    tasks: ["director", "operations", "hr", "sales", "finance"],
    projects: ["director", "operations", "sales"],
    workflows: ["director", "operations"],
    checklists: ["director", "operations"],
    incidents: ["director", "operations", "hr"],
    daily: ["director", "operations"],
    inspections: ["director", "operations"],
    defects: ["director", "operations"],
    complaints: ["director", "operations", "sales"],
    capa: ["director", "operations"],
    assets: ["director", "operations", "finance"],
    maintenance: ["director", "operations"],
    vehicles: ["director", "operations"],
    trips: ["director", "operations"],
    documents: ["director", "hr", "finance", "operations", "sales"],
    stock: ["director", "operations", "finance"],
    "stock-items": ["director", "operations", "finance"],
    "stock-movements": ["director", "operations", "finance"],
    "stock-take": ["director", "operations"],
    "stock-reports": ["director", "operations", "finance"],
    finance: ["director", "finance"],
    "dept-pl": ["director", "finance", "operations"],
    "doc-studio": ["director", "finance", "sales", "operations"],
    "perf-centre": ["director", "hr", "operations"],
    periods: ["director", "finance"],
    recon: ["director", "finance"],
    admin: ["director"],
    production: ["director", "operations", "bm_muranga", "bm_thika"],
    products: ["director", "finance", "operations", "sales", "bm_muranga", "bm_thika"],
    contractors: ["director", "hr", "finance", "operations", "bm_muranga", "bm_thika"],
    customers: ["director", "finance", "sales", "marketing", "operations", "bm_muranga", "bm_thika"],
    integration: ["director", "finance"],
    procurement: ["director", "finance", "operations", "bm_muranga", "bm_thika"],
    service: ["director", "sales", "marketing", "operations", "bm_muranga", "bm_thika"],
    invoices: ["director", "finance"],
    bills: ["director", "finance"],
    payments: ["director", "finance"],
    journal: ["director", "finance"],
    accounts: ["director", "finance"],
    banking: ["director", "finance"],
    budgets: ["director", "finance"],
    "fin-reports": ["director", "finance"],
    data: ["director"],
    architecture: ["director", "hr", "operations", "finance", "sales"]
  };

  // ---------------------------------------------------------------- state
  var COLLECTIONS = [
    "leads", "calls", "contacts", "activities",
    "employees", "departments", "vacancies", "applicants", "contracts", "onboarding",
    "attendance", "leaveRequests", "leaveDecisions", "notifications", "shiftDefs", "shiftAssignments", "payrollRuns", "payslips",
    "reviews", "kpis", "trainings", "disciplinary", "exits",
    "projects", "milestones", "projectExpenses", "suppliers", "tasks",
    "workflows", "checklists", "checklistRuns", "incidents", "sops", "dailyReports",
    "inspections", "defects", "complaints", "correctiveActions",
    "assets", "maintenance", "spareParts", "transfers", "disposals",
    "vehicles", "drivers", "trips", "servicing", "insurance", "documents",
    "chartOfAccounts", "customers", "invoices", "bills", "payments",
    "journalEntries", "bankAccounts", "budgets", "invoiceAllocations",
    "documentSequences", "businessDocuments", "documentVersions", "documentApprovals",
    "documentEvents", "documentSettings", "executiveSnapshots", "staffActivities", "activityComments", "activityReviews", "employeeDocuments", "hrAccessLog", "employeeSensitive", "roleKpis", "performanceResults", "periodLocks", "orgSettings", "managementAudit", "products", "contractors",
    "stockItems", "stockStores", "stockMovements", "stockTakes"
  ];

  var state = {
    meta: Object.assign({}, ESEED.meta || {}, SEED.meta || {}),
    collections: {},
    ui: {
      page: "exec", branch: "All", theme: "light", period: "all", showClosed: false,
      role: "director", groupCollapsed: {}
    },
    view: {
      leads: { q: "", stage: "", channel: "", priority: "", follow: "", dup: false, sort: "date", dir: "desc", page: 1, size: 25, sel: [] },
      pipeline: { q: "", channel: "", priority: "" },
      calls: { q: "", status: "", source: "", page: 1, size: 25 },
      directory: { q: "", kind: "", location: "", page: 1, size: 25 },
      followups: { q: "", tab: "overdue" },
      tasks: { q: "", status: "", dept: "", assignee: "", view: "board", page: 1, size: 25, sel: [] },
      employees: { q: "", dept: "", branch: "", status: "", type: "", page: 1, size: 20 },
      attendance: { date: "", dept: "", branch: "", status: "" },
      leave: { tab: "Pending", q: "" },
      payroll: { runId: "", q: "" },
      recruitment: { tab: "vacancies", q: "" },
      performance: { tab: "reviews", q: "" },
      projects: { q: "", status: "", page: 1, size: 12 },
      assets: { q: "", category: "", status: "", branch: "" },
      vehicles: { q: "" },
      documents: { q: "", category: "", dept: "" },
      entity: {}
    },
    saved: null
  };
  COLLECTIONS.forEach(function (k) { state.collections[k] = []; });

  // Backwards-compatible aliases: the CRM pages read state.leads / calls /
  // contacts / activities directly. Keep one source of truth in collections.
  ["leads", "calls", "contacts", "activities"].forEach(function (k) {
    Object.defineProperty(state, k, {
      configurable: true,
      get: function () { return state.collections[k] || (state.collections[k] = []); },
      set: function (v) { state.collections[k] = v; }
    });
  });

  function coll(k) { return state.collections[k] || (state.collections[k] = []); }

  var saveTimer = null;
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        var payload = { v: 2, savedAt: new Date().toISOString(), ui: state.ui, collections: state.collections };
        localStorage.setItem(KEY, JSON.stringify(payload));
        state.saved = new Date();
        document.dispatchEvent(new CustomEvent("ebms:saved"));
        if (window.CLOUD_SYNC) window.CLOUD_SYNC();
      } catch (e) {
        toast("Could not save locally — browser storage may be full.", "error");
      }
    }, 420);
  }

  function seedFresh() {
    if (window.CLOUD_MODE && window.CLOUD_COLLECTIONS) {
      COLLECTIONS.forEach(function (k) {
        state.collections[k] = JSON.parse(JSON.stringify(window.CLOUD_COLLECTIONS[k] || []));
      });
      Object.keys(window.CLOUD_COLLECTIONS).forEach(function (k) {
        if (!state.collections[k]) state.collections[k] = JSON.parse(JSON.stringify(window.CLOUD_COLLECTIONS[k]));
      });
      state.meta = Object.assign({}, window.CLOUD_META || {});
      return;
    }
    COLLECTIONS.forEach(function (k) {
      var src = (SEED && SEED[k]) || (ESEED && ESEED[k]) || (FSEED && FSEED[k]) || (SSEED && SSEED[k]) || [];
      state.collections[k] = JSON.parse(JSON.stringify(src));
    });
    state.meta = Object.assign({}, ESEED.meta || {}, SEED.meta || {}, { finance: FSEED.meta || {} });
  }

  function load() {
    if (window.CLOUD_MODE) { seedFresh(); return; }
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { raw = null; }
    if (raw) {
      try {
        var d = JSON.parse(raw);
        if (d && d.v === 2 && d.collections) {
          COLLECTIONS.forEach(function (k) {
            state.collections[k] = Array.isArray(d.collections[k]) ? d.collections[k] : [];
          });
          if (d.ui) Object.assign(state.ui, d.ui);
          if (d.savedAt) state.saved = new Date(d.savedAt);
          return;
        }
      } catch (e) { console.warn("saved EBMS data unreadable, reseeding", e); }
    }
    // migrate a v1 CRM-only save if present
    var old = null;
    try { old = localStorage.getItem(OLD_KEY); } catch (e) { old = null; }
    seedFresh();
    if (old) {
      try {
        var o = JSON.parse(old);
        if (o && o.v === 1 && Array.isArray(o.leads)) {
          ["leads", "calls", "contacts", "activities"].forEach(function (k) {
            if (Array.isArray(o[k]) && o[k].length) state.collections[k] = o[k];
          });
          console.info("migrated CRM v1 data into the EBMS store");
        }
      } catch (e) {}
    }
    persist();
  }

  function resetToSeed() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    seedFresh();
    persist();
    toast("Restored the original company data.");
    render();
  }

  // ---------------------------------------------------------------- lookups
  function byId(collection, id) {
    var rows = coll(collection);
    for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i];
    return null;
  }
  function emp(id) { return byId("employees", id); }
  function dept(id) { return byId("departments", id); }
  function empName(id) { var e = emp(id); return e ? e.fullName : "—"; }
  function deptName(id) {
    var d = dept(id);
    if (d) return d.name;
    if (window.CLOUD_DEPARTMENTS && window.CLOUD_DEPARTMENTS[id]) return window.CLOUD_DEPARTMENTS[id];
    return "—";
  }
  function can(role, page) {
    var allowed = PAGE_ROLES[page];
    return !allowed || allowed.indexOf(role || state.ui.role) !== -1;
  }
  function canSeeSalary() {
    return ["director", "hr", "finance"].indexOf(state.ui.role) !== -1;
  }
  function activeEmployees() {
    return coll("employees").filter(function (e) { return e.status !== "Exited"; });
  }

  // ---------------------------------------------------------------- project/hours helpers
  function taskOverdue(t) {
    return t.status !== "Completed" && t.status !== "Cancelled" && t.dueDate && t.dueDate < todayISO();
  }

  // ---------------------------------------------------------------- analytics (sales)
  function byBranch(arr) {
    return state.ui.branch === "All" ? arr : arr.filter(function (x) { return x.branch === state.ui.branch; });
  }
  function scopedLeads(period) {
    var ls = byBranch(coll("leads"));
    if (period && period !== "all") ls = ls.filter(function (l) { return l.date && l.date.slice(0, 7) === period; });
    return ls;
  }
  function isOpen(l) { return l.stage !== "Closed Won Deal" && l.stage !== "Deal Lost"; }
  function monthsAvailable() {
    var set = {};
    coll("leads").forEach(function (l) { if (l.date) set[l.date.slice(0, 7)] = 1; });
    return Object.keys(set).sort();
  }

  function summarize(leads) {
    var won = leads.filter(function (l) { return l.stage === "Closed Won Deal"; });
    var lost = leads.filter(function (l) { return l.stage === "Deal Lost"; });
    var open = leads.filter(isOpen);
    var revenue = sum(won, function (l) { return l.value; });
    var pipeline = sum(open, function (l) { return l.value; });
    var byPhone = {};
    leads.forEach(function (l) { if (l.phone) (byPhone[l.phone] = byPhone[l.phone] || []).push(l.id); });
    var dupPhones = Object.keys(byPhone).filter(function (p) { return byPhone[p].length > 1; });
    return {
      total: leads.length, won: won.length, lost: lost.length, open: open.length,
      revenue: revenue, pipeline: pipeline,
      conv: pctOf(won.length, leads.length),
      winRate: pctOf(won.length, won.length + lost.length),
      avgDeal: won.length ? revenue / won.length : 0,
      dupGroups: dupPhones.length,
      dupLeads: sum(dupPhones, function (p) { return byPhone[p].length; }),
      overdue: leads.filter(function (l) { return l.followUp === "Overdue" && isOpen(l); }).length,
      soon: leads.filter(function (l) { return l.followUp === "Follow up soon" && isOpen(l); }).length,
      noPhone: leads.length - leads.filter(function (l) { return l.phone; }).length,
      avgScore: leads.length ? sum(leads, function (l) { return l.score || 0; }) / leads.length : 0,
      byStage: STAGES.concat("Unspecified").reduce(function (o, s) {
        o[s] = leads.filter(function (l) { return l.stage === s || (s === "Unspecified" && !l.stage); }).length;
        return o;
      }, {}),
      byChannel: groupStats(leads, "channel"),
      byProduct: groupStats(leads.flatMap(function (l) { return l.products && l.products.length ? l.products : ["Uncategorised"]; }), null),
      byCustomer: groupStats(leads, "customerType"),
      byPriority: groupStats(leads, "priority"),
      byBranch: groupStats(leads, "branch")
    };
  }

  function groupStats(rows, field) {
    var map = {};
    rows.forEach(function (l) {
      var key = field ? (l[field] || "Unspecified") : l;
      var g = map[key] || (map[key] = { key: key, leads: 0, won: 0, lost: 0, open: 0, revenue: 0, pipeline: 0 });
      g.leads++;
      if (l.stage === "Closed Won Deal") { g.won++; g.revenue += l.value || 0; }
      else if (l.stage === "Deal Lost") { g.lost++; }
      else { g.open++; g.pipeline += l.value || 0; }
    });
    return Object.keys(map).map(function (k) {
      var g = map[k];
      g.conv = pctOf(g.won, g.leads);
      return g;
    }).sort(function (a, b) { return b.leads - a.leads; });
  }

  function series(leads) {
    var months = {};
    leads.forEach(function (l) {
      if (!l.date) return;
      var m = l.date.slice(0, 7);
      var g = months[m] || (months[m] = { key: m, leads: 0, won: 0, revenue: 0, pipeline: 0 });
      g.leads++;
      if (l.stage === "Closed Won Deal") { g.won++; g.revenue += l.value || 0; }
      if (isOpen(l)) g.pipeline += l.value || 0;
    });
    return Object.keys(months).sort().map(function (k) { return months[k]; });
  }

  function weekSeries(leads) {
    var weeks = {};
    leads.forEach(function (l) {
      if (!l.date) return;
      var d = new Date(l.date + "T00:00:00");
      var day = (d.getDay() + 6) % 7;
      var start = new Date(d.getTime() - day * 86400000);
      var key = start.toISOString().slice(0, 10);
      var g = weeks[key] || (weeks[key] = { key: key, leads: 0, won: 0, revenue: 0 });
      g.leads++;
      if (l.stage === "Closed Won Deal") { g.won++; g.revenue += l.value || 0; }
    });
    return Object.keys(weeks).sort().map(function (k) { return weeks[k]; });
  }

  function timeAgo(iso) {
    if (!iso) return "—";
    var diff = Date.now() - new Date(iso).getTime();
    if (isNaN(diff)) return "—";
    var m = Math.floor(diff / 60000);
    if (m < 1) return "just now";
    if (m < 60) return m + "m ago";
    var h = Math.floor(m / 60);
    if (h < 24) return h + "h ago";
    var d = Math.floor(h / 24);
    if (d < 30) return d + "d ago";
    return dateShort(String(iso).slice(0, 10));
  }

  function nextId(prefix, list) {
    var max = 0;
    (list || []).forEach(function (x) {
      var m = String(x.id || "").match(/(\d+)$/);
      if (m) max = Math.max(max, Number(m[1]));
    });
    return prefix + "-" + String(max + 1).padStart(4, "0");
  }

  function logActivity(leadId, text, kind) {
    coll("activities").unshift({
      id: "AC-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      leadId: leadId,
      ts: new Date().toISOString(),
      text: text,
      kind: kind || "note"
    });
    if (coll("activities").length > 3000) coll("activities").length = 3000;
  }

  function updateLead(id, patch, logText) {
    var l = byId("leads", id);
    if (!l) return null;
    var before = l.stage;
    Object.assign(l, patch);
    l.updatedAt = todayISO();
    if (logText) logActivity(id, logText, "update");
    else if (patch.stage && patch.stage !== before) {
      logActivity(id, "Stage moved from " + (before || "Unspecified") + " to " + patch.stage, "stage");
    }
    persist();
    return l;
  }

  // ---------------------------------------------------------------- payroll maths
  function statutory(gross) {
    var st = (state.meta.statutory) || {};
    var nssf = Math.min(st.nssfCap || 4320, gross * (st.nssfRate || 0.06));
    var shif = gross * (st.shifRate || 0.0275);
    var housing = gross * (st.housingRate || 0.015);
    var taxable = Math.max(0, gross - nssf);
    var bands = st.payeBands || [];
    var tax = 0, prev = 0;
    bands.forEach(function (b) {
      if (taxable > prev) {
        tax += (Math.min(taxable, b.upTo) - prev) * b.rate;
        prev = b.upTo;
      }
    });
    var paye = Math.max(0, tax - (st.personalRelief || 2400));
    var r5 = function (x) { return Math.round(x / 5) * 5; };
    return {
      gross: r5(gross), nssf: r5(nssf), shif: r5(shif), housing: r5(housing),
      paye: r5(paye), net: r5(gross - paye - nssf - shif - housing)
    };
  }

  function employeeGross(e) {
    return (Number(e.salary) || 0) + (Number(e.houseAllowance) || 0) + (Number(e.transportAllowance) || 0);
  }

  // ---------------------------------------------------------------- toast
  function toast(msg, kind, action) {
    var host = document.getElementById("toastHost");
    if (!host) return;
    var el = document.createElement("div");
    el.className = "toast " + (kind || "");
    el.innerHTML = '<span class="t-dot"></span><span>' + esc(msg) + "</span>";
    if (action) {
      var b = document.createElement("button");
      b.className = "btn sm ghost";
      b.style.marginLeft = "6px";
      b.textContent = action.label;
      b.onclick = function () { action.fn(); el.remove(); };
      el.appendChild(b);
    }
    host.appendChild(el);
    setTimeout(function () {
      el.style.transition = "opacity .3s, transform .3s";
      el.style.opacity = "0";
      el.style.transform = "translateY(6px)";
      setTimeout(function () { el.remove(); }, 320);
    }, action ? 6000 : 2800);
  }

  // ---------------------------------------------------------------- layers
  var overlayEl = null;
  function openLayer(html, opts) {
    opts = opts || {};
    closeLayer();
    overlayEl = document.createElement("div");
    overlayEl.className = "overlay";
    overlayEl.addEventListener("click", function (e) {
      if (e.target === overlayEl && !opts.pinned) closeLayer();
    });
    document.body.appendChild(overlayEl);
    var host = document.createElement("div");
    host.innerHTML = html;
    var node = host.firstElementChild;
    document.body.appendChild(node);
    document.body.style.overflow = "hidden";
    var focusable = node.querySelector("[autofocus]");
    if (focusable) setTimeout(function () { focusable.focus(); if (focusable.select) focusable.select(); }, 60);
    return node;
  }
  function closeLayer() {
    document.querySelectorAll(".overlay, .drawer, .modal").forEach(function (n) { n.remove(); });
    overlayEl = null;
    document.body.style.overflow = "";
  }

  // ---------------------------------------------------------------- navigation
  var PAGES = {};
  var NAV_GROUPS = [
    { label: "Financial Management", items: [
      { id: "finance", label: "Finance overview", icon: "pie" },
      { id: "dept-pl", label: "Department P&L", icon: "reports" },
      { id: "invoices", label: "Invoices", icon: "receipt" },
      { id: "bills", label: "Bills", icon: "fileText" },
      { id: "payments", label: "Payments", icon: "coins" },
      { id: "journal", label: "General ledger", icon: "bookOpen" },
      { id: "accounts", label: "Chart of accounts", icon: "layers" },
      { id: "banking", label: "Banking", icon: "bank" },
      { id: "budgets", label: "Budgets", icon: "target" },
      { id: "fin-reports", label: "Financial reports", icon: "reports" },
      { id: "periods", label: "Period locks", icon: "lock" },
      { id: "recon", label: "Reconciliation", icon: "check" }
    ]},
    { label: "Operations Management", items: [
      { id: "ops", label: "Ops overview", icon: "activity" },
      { id: "tasks", label: "Tasks", icon: "checkSquare" },
      { id: "workflows", label: "Workflows", icon: "gitBranch" },
      { id: "checklists", label: "Checklists", icon: "listChecks" },
      { id: "incidents", label: "Incidents", icon: "alertTriangle" },
      { id: "daily", label: "Daily reports", icon: "clipboard" },
      { id: "activity", label: "Activity ledger", icon: "clipboard" },
      { id: "review-inbox", label: "Review inbox", icon: "check" }
    ]},
    { label: "Sales and Marketing", items: [
      { id: "dashboard", label: "Sales dashboard", icon: "dashboard" },
      { id: "pipeline", label: "Pipeline", icon: "pipeline" },
      { id: "leads", label: "Leads", icon: "leads" },
      { id: "followups", label: "Follow-ups", icon: "followup" },
      { id: "calls", label: "Cold calls", icon: "calls" },
      { id: "directory", label: "Directory", icon: "directory" },
      { id: "customers", label: "Customers", icon: "users" }
    ]},
    { label: "Human Resource Management", items: [
      { id: "hr", label: "HR overview", icon: "briefcase" },
      { id: "employees", label: "Employees", icon: "idcard" },
      { id: "hr-records", label: "HR records", icon: "lock" },
      { id: "contracts", label: "Contracts", icon: "fileText" },
      { id: "attendance", label: "Attendance", icon: "calendarCheck" },
      { id: "leave", label: "Leave", icon: "calendar" },
      { id: "payroll", label: "Payroll", icon: "wallet" },
      { id: "salary", label: "My salary", icon: "wallet" },
      { id: "recruitment", label: "Recruitment", icon: "userPlus" },
      { id: "performance", label: "Performance", icon: "trending" },
      { id: "perf-centre", label: "Performance centre", icon: "target" },
      { id: "training", label: "Training", icon: "bookOpen" },
      { id: "disciplinary", label: "Disciplinary", icon: "alert" },
      { id: "exits", label: "Exit & clearance", icon: "logOut" }
    ]},
    { label: "Production Management", items: [
      { id: "production", label: "Production overview", icon: "building" },
      { id: "departments", label: "Departments", icon: "building" }
    ]},
    { label: "Inventory and Stores", items: [
      { id: "stock", label: "Stock overview", icon: "box" },
      { id: "stock-items", label: "Items", icon: "layers" },
      { id: "stock-movements", label: "Movements", icon: "activity" },
      { id: "stock-take", label: "Stock take", icon: "clipboard" },
      { id: "stock-reports", label: "Stock reports", icon: "reports" },
      { id: "products", label: "Product catalogue", icon: "layers" }
    ]},
    { label: "Procurement Management", items: [
      { id: "procurement", label: "Procurement overview", icon: "truck" },
      { id: "suppliers", label: "Suppliers", icon: "truck" },
      { id: "contractors", label: "Contractors", icon: "users" }
    ]},
    { label: "Project Management", items: [
      { id: "projects", label: "Projects", icon: "folder" }
    ]},
    { label: "Quality Management", items: [
      { id: "inspections", label: "Inspections", icon: "shieldCheck" },
      { id: "defects", label: "Defects & reprints", icon: "xCircle" },
      { id: "capa", label: "Corrective actions", icon: "wrench" }
    ]},
    { label: "Asset and Maintenance Management", items: [
      { id: "assets", label: "Asset register", icon: "box" },
      { id: "maintenance", label: "Maintenance", icon: "wrench" },
      { id: "vehicles", label: "Fleet", icon: "truck" },
      { id: "trips", label: "Deliveries", icon: "map" }
    ]},
    { label: "Customer Service Management", items: [
      { id: "service", label: "Service overview", icon: "message" },
      { id: "complaints", label: "Complaints", icon: "message" }
    ]},
    { label: "Document Management", items: [
      { id: "documents", label: "Documents", icon: "fileText" },
      { id: "doc-studio", label: "Document studio", icon: "fileText" }
    ]},
    { label: "Reporting and Business Intelligence", items: [
      { id: "ceo", label: "CEO dashboard", icon: "target" },
      { id: "exec", label: "Management", icon: "gauge" },
      { id: "reports", label: "Sales reports", icon: "reports" }
    ]},
    { label: "System Administration", items: [
      { id: "admin", label: "Administration", icon: "briefcase" },
      { id: "integration", label: "Integration health", icon: "gitBranch" },
      { id: "org", label: "Organisation", icon: "layers" },
      { id: "data", label: "Data & backup", icon: "data" },
      { id: "architecture", label: "Architecture", icon: "layers" }
    ]},
    { label: "My space", items: [
      { id: "self", label: "My workspace", icon: "user" }
    ]}
  ];


  var PAGE_META = {
    self: { title: "My workspace", sub: "Your profile, leave, payslips and work" },
    ceo: { title: "CEO dashboard", sub: "Today across revenue, cash, jobs, people, machines and approvals" },
    exec: { title: "Management dashboard", sub: "The whole business on one screen" },
    dashboard: { title: "Sales dashboard", sub: "Pipeline health, revenue and where to focus today" },
    pipeline: { title: "Pipeline", sub: "Drag deals between stages to keep the board honest" },
    leads: { title: "Leads", sub: "Every recorded enquiry, cleaned and searchable" },
    followups: { title: "Follow-ups", sub: "Who is overdue, who is due, who is done" },
    calls: { title: "Cold calls", sub: "Field and phone prospecting log" },
    directory: { title: "Directory", sub: "SME and cyber-shop prospects from the call sheets" },
    reports: { title: "Sales reports", sub: "Branch, channel and product performance" },
    hr: { title: "HR overview", sub: "Headcount, attendance, payroll and people risks" },
    employees: { title: "Employees", sub: "One central record for every member of staff" },
    "hr-records": { title: "HR records", sub: "Confidential employee profiles, documents and access history" },
    activity: { title: "Daily activity ledger", sub: "What each person is working on, how far and what is blocking them" },
    "review-inbox": { title: "Manager review inbox", sub: "Approve, correct, follow up and escalate daily work" },
    departments: { title: "Departments", sub: "Units, cost centres and department heads" },
    contracts: { title: "Employment contracts", sub: "Terms, signatures and renewal dates" },
    suppliers: { title: "Suppliers", sub: "Materials, fabrication and service partners" },
    org: { title: "Organisation", sub: "Departments, reporting lines and headcount" },
    attendance: { title: "Attendance", sub: "Daily register and month-to-date summary" },
    leave: { title: "Leave", sub: "Requests, approvals and balances" },
    payroll: { title: "Payroll", sub: "Runs, statutory deductions and payslips" },
    salary: { title: "My salary", sub: "Your pay, statutory deductions and payslips" },
    recruitment: { title: "Recruitment", sub: "Vacancies and the applicant pipeline" },
    performance: { title: "Performance", sub: "Reviews, ratings and KPI tracking" },
    training: { title: "Training", sub: "Programmes, attendance and cost" },
    disciplinary: { title: "Disciplinary", sub: "Cases, hearings and outcomes" },
    exits: { title: "Exit & clearance", sub: "Resignations, handover and clearance" },
    ops: { title: "Operations overview", sub: "Daily work, blockers and departmental load" },
    tasks: { title: "Tasks", sub: "Every assigned piece of work, board or list" },
    projects: { title: "Projects", sub: "Customer projects, budgets and profitability" },
    workflows: { title: "Workflows", sub: "Standard flows with owners and SLAs" },
    checklists: { title: "Checklists", sub: "Daily, per-job and monthly control checks" },
    incidents: { title: "Incidents", sub: "What went wrong, who owns it, escalation" },
    daily: { title: "Daily reports", sub: "Branch and department end-of-day returns" },
    inspections: { title: "Inspections", sub: "Quality checks against approved specifications" },
    defects: { title: "Defects & reprints", sub: "Rework, reprints and their cost" },
    complaints: { title: "Complaints", sub: "Customer issues and resolution" },
    capa: { title: "Corrective actions", sub: "Root cause, action and verification" },
    assets: { title: "Asset register", sub: "Machines, equipment and book values" },
    maintenance: { title: "Maintenance", sub: "Schedules, repairs, downtime and spares" },
    vehicles: { title: "Fleet", sub: "Vehicles, drivers, insurance and servicing" },
    trips: { title: "Deliveries", sub: "Trips, fuel and proof of delivery" },
    documents: { title: "Documents", sub: "Policies, contracts, artwork and manuals" },
    stock: { title: "Stock overview", sub: "What is on hand, what it is worth and what to reorder" },
    "stock-items": { title: "Stock items", sub: "Item master with on-hand quantities, costs and reorder levels" },
    "stock-movements": { title: "Stock movements", sub: "Receipts, issues, transfers and adjustments" },
    "stock-take": { title: "Stock take", sub: "Count the shelves and post the variances" },
    "stock-reports": { title: "Stock reports", sub: "Valuation, movement history, consumption and reorder list" },
    finance: { title: "Finance overview", sub: "Cash, receivables, payables and profit" },
    "dept-pl": { title: "Departmental performance", sub: "Invoiced revenue, collections, costs and contribution by department" },
    "doc-studio": { title: "Document studio", sub: "Quotations, proforma, invoices, delivery notes, receipts and more" },
    "perf-centre": { title: "Performance centre", sub: "Role KPIs, scorecards, evaluations and daily-to-monthly reports" },
    periods: { title: "Period locks", sub: "Close accounting months against allocation and document changes" },
    recon: { title: "Reconciliation", sub: "Ledger, subledger, stock and allocation integrity checks" },
    admin: { title: "System administration", sub: "Reporting lines, branch scope, approval routing and the management audit trail" },
    production: { title: "Production overview", sub: "Jobs in progress, departmental load, delays and machine downtime" },
    products: { title: "Product catalogue", sub: "Sales and cost prices for every product and service" },
    contractors: { title: "Contractors & service providers", sub: "External providers who are not employees" },
    customers: { title: "Customer master", sub: "One record per customer with invoices, receipts and contacts" },
    integration: { title: "Integration health", sub: "Cross-module links and record integrity" },
    procurement: { title: "Procurement overview", sub: "Suppliers, purchase orders, bills and approvals" },
    service: { title: "Customer service", sub: "Complaints, after-sales follow-up and customer feedback" },
    invoices: { title: "Invoices", sub: "Sales invoices, receipts and outstanding balances" },
    bills: { title: "Bills", sub: "Supplier invoices and payment status" },
    payments: { title: "Payments", sub: "Customer receipts and supplier payments" },
    journal: { title: "General ledger", sub: "Every double-entry posting, fully balanced" },
    accounts: { title: "Chart of accounts", sub: "Assets, liabilities, equity, income and expenses" },
    banking: { title: "Banking", sub: "Bank and cash accounts, transactions and reconciliation" },
    budgets: { title: "Budgets", sub: "Monthly budget against actual spend" },
    "fin-reports": { title: "Financial reports", sub: "P&L, balance sheet, trial balance, aging and VAT" },
    data: { title: "Data & backup", sub: "Import, export, restore and storage" },
    architecture: { title: "System architecture", sub: "Modules, data model, permissions and roadmap" }
  };

  function go(page, opts) {
    opts = opts || {};
    if (!PAGE_META[page]) page = "dashboard";
    if (!can(state.ui.role, page)) {
      toast("Your role does not have access to that module.", "error");
      return;
    }
    state.ui.page = page;
    if (page === "projects" && !opts.projectId) {
      if (state.view.projects) state.view.projects.projectId = "";
    }
    if (opts.period) state.ui.period = opts.period;
    var hash = "#/" + page;
    if (location.hash !== hash) history.pushState(null, "", hash);
    render();
    window.scrollTo(0, 0);
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function currentPageFromHash() {
    var m = (location.hash || "").match(/^#\/([a-z]+)/);
    return m && PAGE_META[m[1]] ? m[1] : "exec";
  }

  // ---------------------------------------------------------------- shell
  function navCounts() {
    var tasksOpen = coll("tasks").filter(function (t) {
      return t.status !== "Completed" && t.status !== "Cancelled";
    }).length;
    return {
      leads: byBranch(coll("leads")).length,
      followups: byBranch(coll("leads")).filter(function (l) {
        return isOpen(l) && (l.followUp === "Overdue" || l.followUp === "Follow up soon");
      }).length,
      calls: byBranch(coll("calls")).length,
      directory: coll("contacts").length,
      pipeline: byBranch(coll("leads")).filter(isOpen).length,
      employees: activeEmployees().length,
      tasks: tasksOpen,
      leave: coll("leaveRequests").filter(function (l) { return l.status === "Pending"; }).length,
      incidents: coll("incidents").filter(function (i) { return i.status !== "Closed" && i.status !== "Resolved"; }).length,
      projects: coll("projects").filter(function (p) { return p.status === "In progress"; }).length,
      payroll: coll("payrollRuns").filter(function (r) { return r.status === "Draft"; }).length,
      complaints: coll("complaints").filter(function (c) { return c.status !== "Resolved"; }).length,
      maintenance: coll("maintenance").filter(function (m) { return m.status === "Overdue"; }).length,
      recruitment: coll("applicants").filter(function (a) { return ["Applied", "Screening", "Interview"].indexOf(a.stage) !== -1; }).length
    };
  }

  function renderShell() {
    var counts = navCounts();
    var role = state.ui.role;
    var navHTML = NAV_GROUPS.map(function (g) {
      var items = g.items.filter(function (n) { return can(role, n.id); });
      if (!items.length) return "";
      return '<div class="nav-group">' +
        '<div class="nav-label">' + esc(g.label) + "</div>" +
        items.map(function (n) {
          var c = counts[n.id];
          return '<button class="nav-item' + (state.ui.page === n.id ? " active" : "") + '" data-action="nav" data-page="' + n.id + '" title="' + esc(n.label) + '">' +
            icon(n.icon) + '<span class="label">' + esc(n.label) + "</span>" +
            (c ? '<span class="count">' + num(c) + "</span>" : "") + "</button>";
        }).join("") + "</div>";
    }).join("");

    var meta = PAGE_META[state.ui.page] || PAGE_META.exec;
    var buildMeta = document.querySelector('meta[name="ebms-build"]');
    var buildTag = buildMeta ? String(buildMeta.getAttribute("content") || "").slice(-6) : "";
    var cloudMode = !!window.CLOUD_MODE;
    var cloudProfile = window.CLOUD_PROFILE || {};
    var allowedBranches = cloudMode
      ? [state.ui.branch || "All"]
      : ((window.CRM && window.CRM.org && window.CRM.org.allowedBranches)
        ? window.CRM.org.allowedBranches()
        : ["All"].concat(state.meta.branches || ["Thika", "Muranga"]));
    var branchOpts = allowedBranches.map(function (b) {
      return '<option value="' + esc(b) + '"' + (state.ui.branch === b ? " selected" : "") + ">" +
        (b === "All" ? "All branches" : b + " branch") + "</option>";
    }).join("");
    var roleOpts = cloudMode
      ? '<option selected>' + esc((ROLES.find(function (r) { return r.id === role; }) || {}).label || role) + "</option>"
      : ROLES.map(function (r) {
          return '<option value="' + r.id + '"' + (role === r.id ? " selected" : "") + ">" + esc(r.label) + "</option>";
        }).join("");

    document.documentElement.setAttribute("data-theme", state.ui.theme);
    document.body.setAttribute("data-theme", state.ui.theme);

    document.getElementById("app").innerHTML =
      '<aside class="sidebar" id="sidebar">' +
        '<div class="brand">' +
          '<img class="brand-mark" src="' + (window.BENYKYMS_LOGO || "assets/logo.png") + '" alt="Benykyms Printers" width="38" height="38">' +
          '<div class="brand-text"><strong>Benykyms</strong><span>SYSTEM</span></div>' +
          '<button class="icon-btn plain sidebar-x" data-action="closeSidebar" aria-label="Close menu">' + icon("x") + "</button>" +
        "</div>" +
        '<nav class="nav" aria-label="Main">' + navHTML + "</nav>" +
        '<div class="sidebar-foot">' +
          '<div class="scope-card"><label>Branch scope</label>' +
            '<select class="select" data-change="branch"' + (allowedBranches.length === 1 ? " disabled" : "") + ">" + branchOpts + "</select></div>" +
          (cloudMode
            ? '<div class="scope-card"><label>Signed in as</label>' +
              '<div style="font-size:12px;color:#fff;line-height:1.4">' + esc(cloudProfile.full_name || "") +
              '<br><span style="color:rgba(255,255,255,.65)">' + esc((ROLES.find(function (r) { return r.id === role; }) || {}).label || role) +
              (cloudProfile.branch ? " · " + esc(cloudProfile.branch) : "") + "</span></div></div>"
            : '<div class="scope-card"><label>Viewing as</label>' +
              '<select class="select" data-change="role">' + roleOpts + "</select></div>") +
          '<div class="user-chip"><img class="avatar" src="' + (window.BENYKYMS_LOGO || "assets/logo.png") + '" alt="" width="28" height="28">' +
            '<div class="who"><b>' + esc(cloudMode ? (cloudProfile.full_name || "Benykyms") : "Benykyms Printers") + '</b><span>' +
              (cloudMode ? esc((ROLES.find(function (r) { return r.id === role; }) || {}).label || role) : "Thika · Muranga" + (buildTag ? " · " + buildTag : "")) + "</span></div></div>" +
        "</div>" +
      "</aside>" +
      '<div class="main">' +
        '<header class="topbar">' +
          '<button class="icon-btn menu-btn" data-action="openSidebar" aria-label="Open menu">' + icon("menu") + "</button>" +
          '<div class="page-head"><h1 id="pageTitle">' + meta.title + '</h1><p id="pageSub">' + meta.sub + "</p></div>" +
          '<span class="badge slate" id="buildBadge" title="Running build">' + (buildTag ? "Build " + buildTag : "") + "</span>" +
          '<div class="topbar-actions">' +
            '<div class="searchbox">' + icon("search") +
              '<input id="globalSearch" type="search" placeholder="Search leads, staff, tasks…" autocomplete="off" aria-label="Global search">' +
              "<kbd>Ctrl K</kbd></div>" +
            '<button class="btn primary" data-action="newLead">' + icon("plus") + "<span>New lead</span></button>" +
            (cloudMode ? '<button class="btn sm ghost" data-action="cloudPassword" title="Change password">Password</button>' +
              '<button class="btn sm ghost" id="cloudSignOut" data-action="cloudLogout">Sign out</button>' : "") +
            '<button class="icon-btn" data-action="toggleTheme" aria-label="Toggle theme" title="Toggle light / dark">' +
              icon(state.ui.theme === "dark" ? "sun" : "moon") + "</button>" +
          "</div>" +
        "</header>" +
        '<main class="content" id="view" tabindex="-1"></main>' +
      "</div>";

    document.getElementById("globalSearch").addEventListener("input", debounce(function (e) {
      state.view.leads.q = e.target.value;
      state.view.leads.page = 1;
      if (state.ui.page !== "leads") go("leads");
      else render();
    }, 220));
    document.getElementById("globalSearch").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { state.view.leads.q = e.target.value; state.view.leads.page = 1; go("leads"); }
    });
  }

  function renderHeader() {
    var meta = PAGE_META[state.ui.page] || PAGE_META.exec;
    var buildMeta = document.querySelector('meta[name="ebms-build"]');
    var buildTag = buildMeta ? String(buildMeta.getAttribute("content") || "").slice(-6) : "";
    var t = document.getElementById("pageTitle"), s = document.getElementById("pageSub");
    if (t) t.textContent = meta.title;
    if (s) s.textContent = meta.sub;
    document.querySelectorAll(".nav-item").forEach(function (n) {
      n.classList.toggle("active", n.dataset.page === state.ui.page);
    });
  }

  // ---------------------------------------------------------------- render
  var renderQueued = false;
  function render() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(function () {
      renderQueued = false;
      var active = document.activeElement;
      var focusId = active && active.id ? active.id : "";
      var focusPos = null;
      try { if (active && active.selectionStart != null) focusPos = active.selectionStart; } catch (e) {}

      if (!document.getElementById("view") || !document.querySelector(".sidebar")) renderShell();
      renderHeader();
      var view = document.getElementById("view");
      if (!view) return;
      var page = PAGES[state.ui.page];
      if (!page) {
        view.innerHTML = '<div class="empty">' + icon("alert") + "<b>Module not loaded</b><p>This page has not been registered.</p></div>";
        return;
      }
      try {
        view.innerHTML = page.render();
      } catch (e) {
        console.error("render failed for " + state.ui.page, e);
        view.innerHTML = '<div class="empty">' + icon("alert") + "<b>Could not render this page</b><p>" + esc(e.message) + "</p></div>";
      }
      if (page.mount) { try { page.mount(view); } catch (e) { console.error(e); } }

      if (focusId) {
        var el = document.getElementById(focusId);
        if (el) {
          el.focus();
          try { if (focusPos != null) el.setSelectionRange(focusPos, focusPos); } catch (e) {}
        }
      }
    });
  }

  // ---------------------------------------------------------------- events
  document.addEventListener("click", function (e) {
    var nav = e.target.closest(".nav-item");
    if (nav) { go(nav.dataset.page); closeSidebar(); return; }
    var el = e.target.closest("[data-action]");
    if (!el) return;
    var act = el.getAttribute("data-action");
    var fn = ACTIONS[act];
    if (fn) {
      if (el.tagName === "BUTTON" || el.tagName === "A") e.preventDefault();
      fn(el.dataset, el, e);
    }
  });

  document.addEventListener("change", function (e) {
    var el = e.target.closest("[data-change]");
    if (!el) return;
    var fn = CHANGES[el.getAttribute("data-change")];
    if (fn) fn(el.dataset, el, e);
  });

  document.addEventListener("input", function (e) {
    var el = e.target.closest("[data-input]");
    if (!el) return;
    var fn = INPUTS[el.getAttribute("data-input")];
    if (fn) fn(el.dataset, el, e);
  });

  document.addEventListener("submit", function (e) {
    var el = e.target.closest("[data-form]");
    if (!el) return;
    e.preventDefault();
    var fn = FORMS[el.getAttribute("data-form")];
    if (fn) fn(el.dataset, el, e);
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (document.querySelector(".palette")) { closePalette(); return; }
      if (document.querySelector(".drawer, .modal")) { closeLayer(); return; }
      closeSidebar();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPalette(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault(); persist(); toast("Saved to this device.");
    }
    if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      e.preventDefault();
      var gs = document.getElementById("globalSearch");
      if (gs) gs.focus(); else openPalette();
    }
  });

  window.addEventListener("popstate", function () {
    var p = currentPageFromHash();
    if (can(state.ui.role, p)) { state.ui.page = p; render(); }
  });

  function openSidebar() { var s = document.getElementById("sidebar"); if (s) s.classList.add("open"); }
  function closeSidebar() { var s = document.getElementById("sidebar"); if (s) s.classList.remove("open"); }

  function toggleTheme() {
    state.ui.theme = state.ui.theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", state.ui.theme);
    document.body.setAttribute("data-theme", state.ui.theme);
    var btn = document.querySelector('[data-action="toggleTheme"]');
    if (btn) btn.innerHTML = icon(state.ui.theme === "dark" ? "sun" : "moon");
    persist();
  }

  // ---------------------------------------------------------------- palette
  function closePalette() {
    var p = document.querySelector(".palette");
    if (p) p.remove();
    var o = document.querySelector('.overlay[data-palette="1"]');
    if (o) o.remove();
    document.body.style.overflow = "";
  }
  function openPalette() {
    if (document.querySelector(".palette")) return;
    var ov = document.createElement("div");
    ov.className = "overlay";
    ov.setAttribute("data-palette", "1");
    ov.addEventListener("click", closePalette);
    document.body.appendChild(ov);

    var box = document.createElement("div");
    box.className = "palette";
    box.innerHTML = '<input type="text" id="paletteInput" placeholder="Jump to a module, lead, employee or task…" autofocus>' +
      '<div class="palette-list" id="paletteList"></div>';
    document.body.appendChild(box);
    document.body.style.overflow = "hidden";

    var input = box.querySelector("input");
    var list = box.querySelector("#paletteList");
    var items = [], cursor = 0;

    function build(q) {
      var out = [];
      NAV_GROUPS.forEach(function (g) {
        g.items.forEach(function (n) {
          if (!can(state.ui.role, n.id)) return;
          if (!q || n.label.toLowerCase().indexOf(q) !== -1) {
            out.push({ kind: g.label, label: n.label, icon: n.icon, run: function () { go(n.id); } });
          }
        });
      });
      if (q) {
        coll("leads").filter(function (l) {
          return norm(l.business).indexOf(q) !== -1 || (l.phone || "").indexOf(q) !== -1;
        }).slice(0, 5).forEach(function (l) {
          out.push({ kind: "Lead", label: l.business || "(unnamed)", meta: money(l.value, true), icon: "building",
            run: function () { go("leads"); setTimeout(function () { C.openCrmLead(l.id); }, 80); } });
        });
        coll("employees").filter(function (e2) {
          return norm(e2.fullName).indexOf(q) !== -1 || (e2.number || "").toLowerCase().indexOf(q) !== -1;
        }).slice(0, 5).forEach(function (e2) {
          out.push({ kind: "Employee", label: e2.fullName, meta: e2.position, icon: "user",
            run: function () { go("employees"); setTimeout(function () { C.openEmployee(e2.id); }, 80); } });
        });
        coll("tasks").filter(function (t) { return norm(t.title).indexOf(q) !== -1; }).slice(0, 4).forEach(function (t) {
          out.push({ kind: "Task", label: t.title, meta: t.status, icon: "checkSquare",
            run: function () { go("tasks"); setTimeout(function () { C.openTask(t.id); }, 80); } });
        });
      }
      items = out.slice(0, 24);
      cursor = 0;
      paint();
    }
    function paint() {
      var groups = {};
      items.forEach(function (it, i) { (groups[it.kind] = groups[it.kind] || []).push({ it: it, i: i }); });
      list.innerHTML = Object.keys(groups).map(function (g) {
        return '<div class="palette-group">' + esc(g) + "</div>" + groups[g].map(function (o) {
          return '<div class="palette-item' + (o.i === cursor ? " active" : "") + '" data-idx="' + o.i + '">' +
            icon(o.it.icon) + "<span>" + esc(o.it.label) + "</span>" +
            (o.it.meta ? '<span class="meta">' + esc(o.it.meta) + "</span>" : "") + "</div>";
        }).join("");
      }).join("") || '<div class="empty" style="padding:26px"><b>No matches</b><p>Try a name, number or module.</p></div>';
      list.querySelectorAll(".palette-item").forEach(function (el) {
        el.addEventListener("click", function () { var it = items[Number(el.dataset.idx)]; closePalette(); it.run(); });
      });
    }
    input.addEventListener("input", function () { build(input.value.trim().toLowerCase()); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); cursor = Math.min(cursor + 1, items.length - 1); paint(); }
      if (e.key === "ArrowUp") { e.preventDefault(); cursor = Math.max(cursor - 1, 0); paint(); }
      if (e.key === "Enter") { e.preventDefault(); var it = items[cursor]; if (it) { closePalette(); it.run(); } }
    });
    build("");
    setTimeout(function () { input.focus(); }, 30);
  }

  // ---------------------------------------------------------------- registries
  var ACTIONS = {}, CHANGES = {}, INPUTS = {}, FORMS = {};

  function definePage(id, page) {
    PAGES[id] = page;
    if (page.title) PAGE_META[id] = { title: page.title, sub: page.sub || PAGE_META[id] ? (page.sub || (PAGE_META[id] && PAGE_META[id].sub) || "") : "" };
  }

  // ---------------------------------------------------------------- exports
  var C = {
    state: state,
    meta: {
      STAGES: STAGES, OPEN_STAGES: OPEN_STAGES, CLOSED_STAGES: CLOSED_STAGES,
      STAGE_COLOR: STAGE_COLOR, TASK_STATUSES: TASK_STATUSES, ROLES: ROLES, PAGE_ROLES: PAGE_ROLES,
      NAV_GROUPS: NAV_GROUPS
    },
    KEY: KEY,
    icons: ICONS,
    icon: icon,
    esc: esc,
    money: money,
    num: num,
    pct: pct,
    dateFmt: dateFmt,
    dateShort: dateShort,
    monthLabel: monthLabel,
    monthsAvailable: monthsAvailable,
    daysBetween: daysBetween,
    timeAgo: timeAgo,
    todayISO: todayISO,
    initials: initials,
    telHref: telHref,
    sum: sum,
    pctOf: pctOf,
    clamp: clamp,
    uniq: uniq,
    norm: norm,
    sortBy: sortBy,
    debounce: debounce,
    toCSV: toCSV,
    download: download,
    scopedLeads: scopedLeads,
    byBranch: byBranch,
    isOpen: isOpen,
    summarize: summarize,
    groupStats: groupStats,
    series: series,
    weekSeries: weekSeries,
    nextId: nextId,
    logActivity: logActivity,
    updateLead: updateLead,
    persist: persist,
    resetToSeed: resetToSeed,
    seedFresh: seedFresh,
    toast: toast,
    openLayer: openLayer,
    closeLayer: closeLayer,
    go: go,
    render: render,
    pages: PAGES,
    actions: ACTIONS,
    changes: CHANGES,
    inputs: INPUTS,
    forms: FORMS,
    pageMeta: PAGE_META,
    toggleTheme: toggleTheme,
    closePalette: closePalette,
    openPalette: openPalette,
    renderShell: renderShell,
    definePage: definePage,
    // data access
    coll: coll,
    byId: byId,
    emp: emp,
    dept: dept,
    empName: empName,
    deptName: deptName,
    activeEmployees: activeEmployees,
    can: can,
    canSeeSalary: canSeeSalary,
    taskOverdue: taskOverdue,
    statutory: statutory,
    employeeGross: employeeGross
  };
  window.CRM = C;

  // Called by lock.js once the encrypted seed has been decrypted in memory.
  C.start = function (crmSeed, ebmsSeed, financeSeed, stockSeed) {
    if (crmSeed) SEED = crmSeed;
    if (ebmsSeed) ESEED = ebmsSeed;
    if (financeSeed) FSEED = financeSeed;
    if (stockSeed) SSEED = stockSeed;
    state.meta = Object.assign({}, ESEED.meta || {}, SEED.meta || {}, { finance: FSEED.meta || {} });
    window.__EBMS_UNLOCKED = true;
    boot();
  };

  ACTIONS.nav = function (d) { go(d.page); };
  ACTIONS.cloudLogout = function () {
    if (window.CLOUD_LOGOUT) window.CLOUD_LOGOUT();
  };

  ACTIONS.cloudPassword = function () {
    if (window.CLOUD_CHANGE_PASSWORD) window.CLOUD_CHANGE_PASSWORD();
  };

  ACTIONS.toggleTheme = toggleTheme;
  ACTIONS.openSidebar = openSidebar;
  ACTIONS.closeSidebar = closeSidebar;
  ACTIONS.palette = openPalette;
  ACTIONS.closeLayer = closeLayer;

  CHANGES.branch = function (d, el) {
    state.ui.branch = el.value;
    Object.keys(state.view).forEach(function (k) {
      if (state.view[k] && state.view[k].page !== undefined) state.view[k].page = 1;
    });
    persist();
    render();
  };
  CHANGES.role = function (d, el) {
    state.ui.role = el.value;
    var page = state.ui.page;
    if (window.CRM && window.CRM.org && window.CRM.org.syncScope) window.CRM.org.syncScope();
    if (!can(el.value, page)) {
      state.ui.page = el.value === "staff" ? "self" : "exec";
      history.replaceState(null, "", "#/" + state.ui.page);
    }
    persist();
    renderShell();
    render();
    toast("Viewing as " + (ROLES.find(function (r) { return r.id === el.value; }) || {}).label + ".");
  };

  // Reload once when the deployed build changes, so an open tab cannot keep an old bundle.
  function checkBuild() {
    if (!/^https?:$/.test(location.protocol)) return;
    var meta = document.querySelector('meta[name="ebms-build"]');
    if (!meta) return;
    fetch("version.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (v) {
        if (!v || !v.build || v.build === meta.getAttribute("content")) return;
        var key = "ebms.reloaded." + v.build;
        try {
          if (sessionStorage.getItem(key)) return;
          sessionStorage.setItem(key, "1");
        } catch (e) { return; }
        location.replace(location.pathname + "?v=" + v.build);
      })
      .catch(function () {});
  }

  C.ROLES = ROLES;
  C.PAGE_ROLES = PAGE_ROLES;

  // ---------------------------------------------------------------- boot
  function boot() {
    if (window.CLOUD_MODE && !window.__CLOUD_BOOTED__) {
      if (window.CLOUD_READY && window.CLOUD_READY.then) {
        window.CLOUD_READY.then(function () { window.__CLOUD_BOOTED__ = true; boot(); });
      }
      return;
    }
    // Encrypted deployment: lock.js must unlock and call CRM.start() first.
    if (window.SECURE_SEED && !window.__EBMS_UNLOCKED) return;
    load();
    if (window.CLOUD_MODE && window.CLOUD_PROFILE) {
      state.ui.role = window.CLOUD_PROFILE.role || "staff";
      state.ui.branch = window.CLOUD_PROFILE.branch || "All";
    }
    if (!window.CLOUD_MODE && !window.__EBMS_MIGRATED__) {
      setTimeout(checkBuild, 1500);
      (window.__EBMS_MIGRATIONS__ || []).forEach(function (fn) {
        try { fn(); } catch (e) { console.error("migration failed", e); }
      });
      window.__EBMS_MIGRATED__ = true;
    }
    if (!state.ui.period || state.ui.period === "all") state.ui.period = "all";
    var p = currentPageFromHash();
    state.ui.page = can(state.ui.role, p) ? p : (state.ui.role === "staff" ? "self" : "exec");
    renderShell();
    render();
    var fav = document.querySelector('link[rel="icon"]');
    if (fav && window.BENYKYMS_LOGO) fav.href = window.BENYKYMS_LOGO;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
