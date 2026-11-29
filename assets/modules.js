/* ==========================================================================
   Benykyms EBMS — module landing pages
   Production, Procurement and Customer Service overviews, mapped to the
   fifteen management modules.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state, FIN = C.fin, STK = C.stock;

  function coll(k) { return C.coll(k); }
  function money(v) { return C.money(v); }
  function norm(b) { return /murang/i.test(b || "") ? "Muranga" : (b || "Thika"); }
  function branchOk(row) {
    return S.ui.branch === "All" || norm(row.branch) === norm(S.ui.branch);
  }
  function today() { return C.todayISO(); }
  function monthStart() { return today().slice(0, 7) + "-01"; }
  function daysAgo(n) {
    var d = new Date(today() + "T00:00:00");
    d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  }
  function kpi(label, value, tone, foot) {
    return '<div class="kpi ' + (tone || "") + '"><div class="kpi-label">' + C.esc(label) + '</div><div class="kpi-value">' + value + "</div>" +
      (foot ? '<div class="kpi-foot">' + C.esc(foot) + "</div>" : "") + "</div>";
  }
  function go(page, label) {
    return '<button class="btn sm ghost" data-action="nav" data-page="' + page + '">' + C.esc(label) + " " + C.icon("arrowRight") + "</button>";
  }

  // ---------------------------------------------------------------- production
  C.pages.production = {
    render: function () {
      var tasks = coll("tasks").filter(branchOk);
      var open = tasks.filter(function (t) { return ["Completed", "Accepted", "Cancelled"].indexOf(t.status) === -1; });
      var overdue = open.filter(function (t) { return t.dueDate && t.dueDate < today(); });
      var dueToday = open.filter(function (t) { return t.dueDate === today(); });
      var done30 = tasks.filter(function (t) { return t.completedAt && String(t.completedAt).slice(0, 10) >= daysAgo(30); });
      var maint = coll("maintenance").filter(function (m) {
        var a = C.byId("assets", m.assetId);
        return a && branchOk(a) && m.completedDate && m.completedDate >= monthStart();
      });
      var downtime = maint.reduce(function (s, m) { return s + (Number(m.downtimeHours) || 0); }, 0);

      var depts = coll("departments").filter(function (d) { return d.active !== false && (d.type === "Production" || d.type === "Finishing"); });
      var rows = depts.map(function (d) {
        var dt = tasks.filter(function (t) { return t.departmentId === d.id; });
        var dOpen = dt.filter(function (t) { return ["Completed", "Accepted", "Cancelled"].indexOf(t.status) === -1; });
        return {
          dept: d, open: dOpen.length,
          overdue: dOpen.filter(function (t) { return t.dueDate < today(); }).length,
          done: dt.filter(function (t) { return t.completedAt && String(t.completedAt).slice(0, 10) >= daysAgo(30); }).length,
          staff: coll("employees").filter(function (e) { return e.departmentId === d.id && e.status !== "Exited"; }).length
        };
      }).sort(function (a, b) { return b.open - a.open; });

      var recent = tasks.slice().sort(function (a, b) { return (b.updatedAt || "").localeCompare(a.updatedAt || ""); }).slice(0, 10);

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          kpi("Jobs in progress", open.length, "c-info", "open production tasks") +
          kpi("Due today", dueToday.length, "c-yellow", C.dateFmt(today())) +
          kpi("Overdue", overdue.length, overdue.length ? "c-danger" : "c-ok", "past due date") +
          kpi("Completed (30d)", done30.length, "c-ok", "last 30 days") +
          kpi("Downtime (month)", downtime + " h", "c-magenta", maint.length + " maintenance jobs") +
        "</div>" +
        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Departmental load</h3><p>Open jobs, delays and output by production department</p></div>' +
            '<div class="right">' + go("departments", "Departments") + "</div></div>" +
            '<div class="table-wrap"><table class="data"><thead><tr><th>Department</th><th class="num">Open</th><th class="num">Overdue</th><th class="num">Done 30d</th><th class="num">Staff</th></tr></thead><tbody>' +
            rows.map(function (r) {
              return "<tr><td><b>" + C.esc(r.dept.name) + "</b></td><td class=\"num\">" + r.open + '</td><td class="num" style="color:' +
                (r.overdue ? "var(--danger)" : "inherit") + '">' + r.overdue + '</td><td class="num">' + r.done + '</td><td class="num">' + r.staff + "</td></tr>";
            }).join("") + "</tbody></table></div></div>" +
          '<div class="card"><div class="card-head"><div><h3>Machines</h3><p>Downtime and repair state</p></div></div><div class="card-body">' +
            coll("assets").filter(function (a) { return branchOk(a) && (a.condition === "Needs repair" || a.status === "Down"); }).slice(0, 6).map(function (a) {
              return '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12.5px"><span class="truncate" style="max-width:180px">' +
                C.esc(a.name) + '</span><span class="badge red">Repair</span></div>';
            }).join("") || '<div class="hint">No machines flagged for repair.</div>' +
            '<div class="hint" style="margin-top:10px">' + go("maintenance", "Maintenance register") + "</div></div></div>" +
        "</div>" +
        '<div class="card"><div class="card-head"><div><h3>Recent jobs</h3><p>Latest production task updates</p></div><div class="right">' + go("tasks", "All tasks") + "</div></div>" +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Job</th><th>Department</th><th>Stage</th><th>Due</th><th class="num">Progress</th></tr></thead><tbody>' +
          (recent.length ? recent.map(function (t) {
            return "<tr><td><div class=\"cell-main truncate\" style=\"max-width:280px\">" + C.esc(t.title) + '</div><div class="cell-sub">' + C.esc(t.customer || "") + "</div></td>" +
              '<td class="tiny muted">' + C.esc(C.deptName(t.departmentId)) + "</td><td>" + C.esc(t.status) + '</td><td class="tiny">' + (t.dueDate ? C.dateFmt(t.dueDate) : "—") +
              '</td><td class="num">' + (t.progress || 0) + "%</td></tr>";
          }).join("") : '<tr><td colspan="5">' + C.ui.empty("building", "No production jobs") + "</td></tr>") +
          "</tbody></table></div></div></div>";
    }
  };

  // ---------------------------------------------------------------- procurement
  C.pages.procurement = {
    render: function () {
      var pos = coll("businessDocuments").filter(function (d) { return d.type === "PurchaseOrder" && branchOk(d); });
      var openPos = pos.filter(function (d) { return ["Draft", "Pending approval", "Approved"].indexOf(d.status) !== -1; });
      var pending = pos.filter(function (d) { return d.status === "Pending approval"; });
      var bills = FIN.bills().filter(branchOk);
      var due = bills.filter(function (b) { return b.balance > 0; });
      var overdue = due.filter(function (b) { return b.dueDate && b.dueDate < today(); });
      var dueWeek = due.filter(function (b) { return b.dueDate && b.dueDate >= today() && b.dueDate <= daysAgo(-7); });
      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          kpi("Suppliers", coll("suppliers").length, "", "active vendors") +
          kpi("Open POs", openPos.length, "c-info", pending.length + " awaiting approval") +
          kpi("Bills due", due.length, "c-yellow", money(due.reduce(function (s, b) { return s + b.balance; }, 0))) +
          kpi("Overdue bills", overdue.length, overdue.length ? "c-danger" : "c-ok", "past due date") +
        "</div>" +
        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Purchase orders</h3><p>Open and approved purchasing</p></div>' +
            '<div class="right">' + go("doc-studio", "Document studio") + "</div></div>" +
            '<div class="table-wrap"><table class="data"><thead><tr><th>Number</th><th>Supplier</th><th>Date</th><th class="num">Total</th><th>Status</th></tr></thead><tbody>' +
            (openPos.length ? openPos.slice(0, 15).map(function (d) {
              return "<tr><td class=\"mono tiny\">" + C.esc(d.number || "DRAFT") + "</td><td>" + C.esc(d.partyName) + '</td><td class="tiny">' + C.dateFmt(d.date) +
                '</td><td class="num">' + money(d.total) + "</td><td>" + C.esc(d.status) + "</td></tr>";
            }).join("") : '<tr><td colspan="5">' + C.ui.empty("truck", "No open purchase orders") + "</td></tr>") +
            "</tbody></table></div></div>" +
          '<div class="card"><div class="card-head"><div><h3>Suppliers</h3><p>Vendor register</p></div></div><div class="card-body tight">' +
            coll("suppliers").slice(0, 8).map(function (s) {
              return '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12.5px"><span class="truncate" style="max-width:180px">' +
                C.esc(s.name) + '</span><span class="tiny faint">' + C.esc(s.category || "") + "</span></div>";
            }).join("") + '<div style="margin-top:8px">' + go("suppliers", "All suppliers") + "</div></div></div>" +
        "</div>" +
        '<div class="card"><div class="card-head"><div><h3>Bills and payments due</h3><p>Supplier balances to settle</p></div><div class="right">' + go("bills", "All bills") + "</div></div>" +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Bill</th><th>Supplier</th><th>Due</th><th class="num">Balance</th><th>Status</th></tr></thead><tbody>' +
          (due.length ? due.slice(0, 15).map(function (b) {
            return "<tr><td class=\"mono tiny\">" + C.esc(b.number) + "</td><td>" + C.esc(b.supplierName) +
              '</td><td class="tiny" style="color:' + (b.dueDate < today() ? "var(--danger)" : "inherit") + '">' + (b.dueDate ? C.dateFmt(b.dueDate) : "—") +
              '</td><td class="num">' + money(b.balance) + "</td><td>" + C.esc(b.status) + "</td></tr>";
          }).join("") : '<tr><td colspan="5">' + C.ui.empty("check", "No outstanding supplier bills") + "</td></tr>") +
          "</tbody></table></div></div></div>";
    }
  };

  // ---------------------------------------------------------------- customer service
  C.pages.service = {
    render: function () {
      var complaints = coll("complaints").filter(branchOk);
      var open = complaints.filter(function (c) { return ["Resolved", "Closed"].indexOf(c.status) === -1; });
      var resolved = complaints.filter(function (c) { return c.status === "Resolved" || c.status === "Closed"; });
      var high = open.filter(function (c) { return c.severity === "High" || c.severity === "Critical"; });
      var customers = coll("customers").filter(branchOk);
      var recent = complaints.slice().sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); }).slice(0, 12);
      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          kpi("Open complaints", open.length, open.length ? "c-yellow" : "c-ok", "awaiting resolution") +
          kpi("High severity", high.length, high.length ? "c-danger" : "c-ok", "needs escalation") +
          kpi("Resolved", resolved.length, "c-ok", "closed cases") +
          kpi("Customers", customers.length, "c-info", "in this scope") +
        "</div>" +
        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Complaints</h3><p>Customer issues and after-sales support</p></div>' +
            '<div class="right">' + go("complaints", "Register") + "</div></div>" +
            '<div class="table-wrap"><table class="data"><thead><tr><th>Date</th><th>Customer</th><th>Issue</th><th>Severity</th><th>Status</th></tr></thead><tbody>' +
            (recent.length ? recent.map(function (c) {
              return '<tr><td class="tiny">' + C.dateFmt(c.date) + "</td><td>" + C.esc(c.customer || c.customerName || "—") +
                '</td><td class="truncate" style="max-width:240px">' + C.esc(c.subject || c.description || c.title || "Complaint") +
                '</td><td><span class="badge ' + (c.severity === "High" || c.severity === "Critical" ? "red" : "amber") + '">' + C.esc(c.severity || "—") +
                '</span></td><td>' + C.esc(c.status) + "</td></tr>";
            }).join("") : '<tr><td colspan="5">' + C.ui.empty("message", "No complaints recorded") + "</td></tr>") +
            "</tbody></table></div></div>" +
          '<div class="card"><div class="card-head"><div><h3>Follow-up</h3><p>Escalate high-severity cases</p></div></div><div class="card-body">' +
            (open.length ? open.slice(0, 6).map(function (c) {
              return '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12.5px"><span class="truncate" style="max-width:180px">' +
                C.esc(c.customer || c.customerName || "Customer") + '</span><span class="badge ' + (c.severity === "High" ? "red" : "amber") + '">' + C.esc(c.severity || "Open") + "</span></div>";
            }).join("") : '<div class="hint">No open complaints.</div>') +
            '<div class="hint" style="margin-top:10px">Customer feedback and satisfaction scores are not captured yet — complaints are the current service signal.</div>' +
            "</div></div>" +
        "</div></div>";
    }
  };

  // ---------------------------------------------------------------- product catalogue
  S.view.products = S.view.products || { q: "", category: "", page: 1 };
  var PV = S.view.products;

  C.engine.define({
    key: "products", collection: "products", title: "Products", singular: "Product", page: false,
    idPrefix: "PRD", titleField: "name",
    fields: [
      { key: "name", label: "Product / service", type: "text", required: true, search: true, full: true },
      { key: "code", label: "Code", type: "text", search: true },
      { key: "category", label: "Category", type: "select", options: ["Printing", "Signage", "Design", "Finishing", "Merchandise", "Catalogue"] },
      { key: "costPrice", label: "Cost price", type: "money" },
      { key: "salesPrice", label: "Sales price", type: "money" },
      { key: "active", label: "Active", type: "bool" }
    ],
    defaultSort: "name", filters: ["category"]
  });

  function productRows() {
    var rows = C.coll("products").slice();
    if (PV.category) rows = rows.filter(function (x) { return x.category === PV.category; });
    if (PV.q) {
      var q = PV.q.toLowerCase();
      rows = rows.filter(function (x) { return (x.name + " " + x.code + " " + x.category).toLowerCase().indexOf(q) !== -1; });
    }
    return rows.sort(function (a, b) { return a.name.localeCompare(b.name); });
  }

  C.pages.products = {
    render: function () {
      var rows = productRows();
      var margin = function (x) { return x.salesPrice ? ((x.salesPrice - x.costPrice) / x.salesPrice) * 100 : 0; };
      var avg = rows.length ? rows.reduce(function (s, x) { return s + margin(x); }, 0) / rows.length : 0;
      var cats = C.uniq(rows.map(function (x) { return x.category; })).sort();
      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">Catalogue items</div><div class="kpi-value">' + rows.length + '</div><div class="kpi-foot">products and services</div></div>' +
          '<div class="kpi c-info"><div class="kpi-label">Categories</div><div class="kpi-value">' + cats.length + '</div></div>' +
          '<div class="kpi c-ok"><div class="kpi-label">Average margin</div><div class="kpi-value">' + C.pct(avg, 1) + "</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Below 20% margin</div><div class="kpi-value">' + rows.filter(function (x) { return margin(x) < 20; }).length + "</div></div>" +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="prodSearch" data-input="prodQ" placeholder="Search product, code, category…" value="' + C.esc(PV.q) + '">' +
          '<select class="select" data-change="prodCategory">' + C.ui.options(cats, PV.category, "All categories") + "</select>" +
          '<span class="spacer"></span><span class="filter-count"><b>' + rows.length + "</b> items</span>" +
          '<button class="btn sm" data-action="prodExport">' + C.icon("download") + "CSV</button>" +
          '<button class="btn sm primary" data-action="prodAdd">' + C.icon("plus") + "Product</button>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 430px);overflow-y:auto"><table class="data"><thead><tr>' +
          '<th>Code</th><th>Product / service</th><th>Category</th><th class="num">Cost</th><th class="num">Sales</th><th class="num">Margin</th><th>Status</th><th></th></tr></thead><tbody>' +
        (rows.length ? rows.map(function (x) {
          var m = margin(x);
          return '<tr class="clickable" data-action="prodEdit" data-id="' + x.id + '">' +
            '<td class="mono tiny">' + C.esc(x.code || "—") + "</td>" +
            '<td><div class="cell-main truncate" style="max-width:320px">' + C.esc(x.name) + "</div></td>" +
            '<td class="tiny muted">' + C.esc(x.category) + "</td>" +
            '<td class="num">' + money(x.costPrice) + '</td><td class="num">' + money(x.salesPrice) + "</td>" +
            '<td class="num" style="color:' + (m >= 20 ? "var(--ok)" : "var(--danger)") + '">' + C.pct(m, 1) + "</td>" +
            "<td>" + (x.active === false ? '<span class="badge slate">Off</span>' : '<span class="badge green">Active</span>') + "</td>" +
            '<td class="actions"><button class="btn sm ghost" data-action="prodEdit" data-id="' + x.id + '">Edit</button></td></tr>';
        }).join("") : '<tr><td colspan="8">' + C.ui.empty("layers", "No products match") + "</td></tr>") +
        "</tbody></table></div></div></div>";
    }
  };

  C.inputs.prodQ = C.debounce(function (d, el) { PV.q = el.value; C.render(); }, 160);
  C.changes.prodCategory = function (d, el) { PV.category = el.value; C.render(); };
  C.actions.prodAdd = function () {
    C.engine.openModal(C.engine.entities.products, null, { category: "Printing", costPrice: 0, salesPrice: 0, active: true });
  };
  C.actions.prodEdit = function (d) {
    var row = C.byId("products", d.id);
    if (row) C.engine.openModal(C.engine.entities.products, row);
  };
  C.actions.prodExport = function () {
    C.download("benykyms-product-catalogue.csv", C.toCSV(productRows(), [
      { key: "code", label: "Code" }, { key: "name", label: "Product" },
      { key: "category", label: "Category" }, { key: "costPrice", label: "Cost price" },
      { key: "salesPrice", label: "Sales price" }
    ]), "text/csv;charset=utf-8");
    C.toast("Product catalogue exported.");
  };


  // ---------------------------------------------------------------- contractors
  C.engine.define({
    key: "contractors", collection: "contractors", title: "Contractors", singular: "Contractor", page: false,
    idPrefix: "CON", titleField: "name",
    fields: [
      { key: "name", label: "Name", type: "text", required: true, search: true, full: true },
      { key: "service", label: "Service", type: "text", search: true },
      { key: "classification", label: "Classification", type: "select", options: ["Outsourced Service Provider", "Contractor", "Consultant", "Transport"] },
      { key: "phone", label: "Phone", type: "text" },
      { key: "rate", label: "Rate", type: "money" },
      { key: "status", label: "Status", type: "select", options: ["Active", "Inactive"] },
      { key: "notes", label: "Notes", type: "textarea", hideInTable: true }
    ],
    defaultSort: "name"
  });

  C.pages.contractors = {
    render: function () {
      var rows = C.coll("contractors").slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">External providers</div><div class="kpi-value">' + rows.length + "</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Active</div><div class="kpi-value">' + rows.filter(function (x) { return x.status !== "Inactive"; }).length + "</div></div>" +
          '<div class="kpi c-info"><div class="kpi-label">Transport</div><div class="kpi-value">' + rows.filter(function (x) { return /transport/i.test(x.service || ""); }).length + "</div></div>" +
        "</div>" +
        '<div class="callout">' + C.icon("users") + "<div>Contractors are not employees and do not appear in payroll or headcount.</div></div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<span class="hint">External service providers register</span><span class="spacer"></span>' +
          '<button class="btn sm primary" data-action="conAdd">' + C.icon("plus") + "Provider</button></div>" +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Name</th><th>Service</th><th>Classification</th><th>Phone</th><th class="num">Rate</th><th>Status</th><th></th></tr></thead><tbody>' +
          (rows.length ? rows.map(function (x) {
            return '<tr><td><b>' + C.esc(x.name) + "</b></td><td>" + C.esc(x.service) + '</td><td class="tiny muted">' + C.esc(x.classification) +
              '</td><td class="tiny">' + C.esc(x.phone || "—") + '</td><td class="num">' + (x.rate ? money(x.rate) : "—") +
              "</td><td>" + (x.status === "Inactive" ? '<span class="badge slate">Inactive</span>' : '<span class="badge green">Active</span>') +
              '</td><td class="actions"><button class="btn sm ghost" data-action="conEdit" data-id="' + x.id + '">Edit</button></td></tr>';
          }).join("") : '<tr><td colspan="7">' + C.ui.empty("users", "No contractors recorded") + "</td></tr>") +
          "</tbody></table></div></div></div>";
    }
  };
  C.actions.conAdd = function () {
    C.engine.openModal(C.engine.entities.contractors, null, { classification: "Outsourced Service Provider", status: "Active" });
  };
  C.actions.conEdit = function (d) {
    var row = C.byId("contractors", d.id);
    if (row) C.engine.openModal(C.engine.entities.contractors, row);
  };

})();
