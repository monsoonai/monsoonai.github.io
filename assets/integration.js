/* ==========================================================================
   Benykyms EBMS — integration layer
   Customer master, contact/lead linking, invoice→document creation and a
   cross-module health page. One record set, shared IDs.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state, FIN = C.fin;

  function coll(k) { return C.coll(k); }
  function money(v) { return C.money(v); }
  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
  function digits(s) { return String(s || "").replace(/\D/g, ""); }
  function phoneKey(s) {
    var d = digits(s);
    return d.length >= 9 ? d.slice(-9) : d;
  }
  function nameKey(s) {
    return norm(s).replace(/\b(ltd|limited|company|co|enterprises|enterprise)\b/g, "").replace(/\s+/g, " ").trim();
  }

  function indexes() {
    var byPhone = {}, byEmail = {}, byName = {};
    coll("customers").forEach(function (c) {
      var p = phoneKey(c.phone);
      if (p.length >= 7) byPhone[p] = byPhone[p] === undefined ? c.id : null;
      if (c.email) {
        var e = c.email.toLowerCase();
        byEmail[e] = byEmail[e] === undefined ? c.id : null;
      }
      var n = nameKey(c.name);
      if (n) byName[n] = byName[n] === undefined ? c.id : null;
    });
    return { byPhone: byPhone, byEmail: byEmail, byName: byName };
  }

  function linkAll() {
    var idx = indexes();
    var linkedContacts = 0, linkedLeads = 0;
    coll("contacts").forEach(function (c) {
      if (c.customerId) return;
      var id = null, p = phoneKey(c.phone);
      if (p && idx.byPhone[p]) id = idx.byPhone[p];
      if (!id && c.email && idx.byEmail[String(c.email).toLowerCase()]) id = idx.byEmail[String(c.email).toLowerCase()];
      if (!id && c.name) id = idx.byName[nameKey(c.name)] || null;
      if (id) { c.customerId = id; linkedContacts++; }
    });
    coll("leads").forEach(function (l) {
      if (l.customerId) return;
      var id = null, p = phoneKey(l.phone);
      if (p && idx.byPhone[p]) id = idx.byPhone[p];
      if (!id && l.business) id = idx.byName[nameKey(l.business)] || null;
      if (id) { l.customerId = id; linkedLeads++; }
    });
    if (linkedContacts || linkedLeads) C.persist();
    return { contacts: linkedContacts, leads: linkedLeads };
  }

  window.__EBMS_MIGRATIONS__ = window.__EBMS_MIGRATIONS__ || [];
  window.__EBMS_MIGRATIONS__.push(function () {
    var r = linkAll();
    if (r.contacts || r.leads) console.info("Linked CRM records to customers:", r);
  });

  // ---------------------------------------------------------------- aggregates
  function aggregates() {
    var map = {};
    function row(id) {
      if (!map[id]) map[id] = { invoices: 0, invoiced: 0, paid: 0, balance: 0, receipts: 0, contacts: 0, leads: 0 };
      return map[id];
    }
    coll("invoices").forEach(function (i) {
      var r = row(i.customerId);
      r.invoices++; r.invoiced += i.total; r.paid += i.paid; r.balance += i.balance;
    });
    coll("payments").forEach(function (p) {
      if (p.partyId) row(p.partyId).receipts++;
    });
    coll("contacts").forEach(function (c) { if (c.customerId) row(c.customerId).contacts++; });
    coll("leads").forEach(function (l) { if (l.customerId) row(l.customerId).leads++; });
    return map;
  }

  function customerName(id) {
    var c = C.byId("customers", id);
    return c ? c.name : "—";
  }

  // ---------------------------------------------------------------- customers page
  S.view.customers = S.view.customers || { q: "", onlyDue: false, page: 1 };
  var CV = S.view.customers;

  C.pages.customers = {
    render: function () {
      var agg = aggregates();
      var rows = coll("customers").slice();
      if (CV.onlyDue) rows = rows.filter(function (c) { return (agg[c.id] || {}).balance > 0; });
      if (CV.q) {
        var q = CV.q.toLowerCase();
        rows = rows.filter(function (c) {
          return (c.name + " " + (c.company || "") + " " + c.phone + " " + c.email).toLowerCase().indexOf(q) !== -1;
        });
      }
      rows.sort(function (a, b) {
        var ba = (agg[a.id] || {}).balance || 0, bb = (agg[b.id] || {}).balance || 0;
        if (ba !== bb) return bb - ba;
        return a.name.localeCompare(b.name);
      });
      var size = 25, pages = Math.max(1, Math.ceil(rows.length / size));
      CV.page = Math.min(Math.max(1, CV.page), pages);
      var page = rows.slice((CV.page - 1) * size, CV.page * size);
      var totalDue = coll("customers").reduce(function (s, c) { return s + ((agg[c.id] || {}).balance || 0); }, 0);
      var linkedContacts = coll("contacts").filter(function (c) { return c.customerId; }).length;
      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">Customers</div><div class="kpi-value">' + coll("customers").length + "</div></div>" +
          '<div class="kpi c-info"><div class="kpi-label">With invoices</div><div class="kpi-value">' + coll("customers").filter(function (c) { return (agg[c.id] || {}).invoices; }).length + "</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Outstanding</div><div class="kpi-value" style="font-size:18px">' + money(totalDue) + "</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Contacts linked</div><div class="kpi-value">' + linkedContacts + "/" + coll("contacts").length + "</div></div>" +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="custSearch" data-input="custQ" placeholder="Search name, company, phone, email…" value="' + C.esc(CV.q) + '">' +
          '<label class="row" style="gap:6px;font-size:12px;color:var(--muted);cursor:pointer"><input type="checkbox" data-change="custDue"' + (CV.onlyDue ? " checked" : "") + "> Outstanding only</label>" +
          '<span class="spacer"></span><span class="filter-count"><b>' + rows.length + "</b> customers</span>" +
          '<button class="btn sm" data-action="custExport">' + C.icon("download") + "CSV</button>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 430px);overflow-y:auto"><table class="data"><thead><tr>' +
          '<th>Customer</th><th>Phone / email</th><th class="num">Invoices</th><th class="num">Invoiced</th><th class="num">Balance</th><th class="num">Contacts</th><th></th></tr></thead><tbody>' +
        (page.length ? page.map(function (c) {
          var a = agg[c.id] || {};
          return '<tr class="clickable" data-action="custOpen" data-id="' + c.id + '">' +
            '<td><div class="cell-main">' + C.esc(c.name) + '</div><div class="cell-sub">' + C.esc(c.company || c.branch || "") + "</div></td>" +
            '<td class="tiny">' + C.esc(c.phone || "—") + '<div class="faint">' + C.esc(c.email || "") + "</div></td>" +
            '<td class="num">' + (a.invoices || 0) + '</td><td class="num">' + money(a.invoiced || 0) +
            '</td><td class="num" style="color:' + ((a.balance || 0) > 0 ? "var(--danger)" : "inherit") + '">' + money(a.balance || 0) +
            '</td><td class="num">' + (a.contacts || 0) + "</td>" +
            '<td class="actions"><button class="btn sm ghost" data-action="custOpen" data-id="' + c.id + '">Open</button></td></tr>';
        }).join("") : '<tr><td colspan="7">' + C.ui.empty("users", "No customers match") + "</td></tr>") +
        "</tbody></table></div>" + C.ui.pager(rows.length, CV.page, size, "custPage") + "</div></div>";
    }
  };

  C.inputs.custQ = C.debounce(function (d, el) { CV.q = el.value; CV.page = 1; C.render(); }, 160);
  C.changes.custDue = function (d, el) { CV.onlyDue = el.checked; CV.page = 1; C.render(); };
  C.actions.custPage = function (d) { CV.page = Number(d.page); C.render(); };
  C.actions.custOpen = function (d) { customerDrawer(d.id); };
  C.actions.custExport = function () {
    var agg = aggregates();
    var rows = coll("customers").map(function (c) {
      var a = agg[c.id] || {};
      return { name: c.name, company: c.company, phone: c.phone, email: c.email, invoices: a.invoices || 0, invoiced: a.invoiced || 0, balance: a.balance || 0 };
    });
    C.download("benykyms-customers-master.csv", C.toCSV(rows, [
      { key: "name", label: "Customer" }, { key: "company", label: "Company" },
      { key: "phone", label: "Phone" }, { key: "email", label: "Email" },
      { key: "invoices", label: "Invoices" }, { key: "invoiced", label: "Invoiced" },
      { key: "balance", label: "Balance" }
    ]), "text/csv;charset=utf-8");
    C.toast("Customer master exported.");
  };

  function customerDrawer(id) {
    var c = C.byId("customers", id);
    if (!c) return;
    var agg = aggregates()[id] || {};
    var invoices = coll("invoices").filter(function (i) { return i.customerId === id; }).sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 10);
    var payments = coll("payments").filter(function (p) { return p.partyId === id; }).slice(0, 5);
    var contacts = coll("contacts").filter(function (x) { return x.customerId === id; }).slice(0, 5);
    var leads = coll("leads").filter(function (x) { return x.customerId === id; }).slice(0, 5);
    C.openLayer('<aside class="drawer" role="dialog" aria-modal="true" aria-label="Customer">' +
      '<div class="drawer-head"><div style="min-width:0;flex:1"><div class="row" style="gap:6px;margin-bottom:6px">' +
      '<span class="badge cyan">Customer</span><span class="badge muted">' + C.esc(c.branch) + "</span></div>" +
      "<h2>" + C.esc(c.name) + '</h2><div class="sub">' + C.esc(c.company || "") + " · " + C.esc(c.phone || "") + "</div></div>" +
      '<button class="icon-btn" data-action="closeLayer">' + C.icon("x") + "</button></div>" +
      '<div class="drawer-body">' +
        '<div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">' +
          '<div class="kpi"><div class="kpi-label">Invoiced</div><div class="kpi-value" style="font-size:17px">' + money(agg.invoiced || 0) + "</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Paid</div><div class="kpi-value" style="font-size:17px">' + money(agg.paid || 0) + "</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Balance</div><div class="kpi-value" style="font-size:17px">' + money(agg.balance || 0) + "</div></div>" +
        "</div>" +
        '<div class="section-title" style="margin-top:18px">Invoices</div>' +
        (invoices.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Number</th><th>Date</th><th class="num">Total</th><th>Status</th></tr></thead><tbody>' +
          invoices.map(function (i) {
            return '<tr class="clickable" data-action="finInvoiceOpen" data-id="' + i.id + '"><td class="mono tiny">' + C.esc(i.number) +
              '</td><td class="tiny">' + C.dateFmt(i.date) + '</td><td class="num">' + money(i.total) + "</td><td>" + C.esc(i.status) + "</td></tr>";
          }).join("") + "</tbody></table></div>" : '<div class="hint">No invoices.</div>') +
        '<div class="section-title" style="margin-top:16px">Receipts</div>' +
        (payments.length ? payments.map(function (p) {
          return '<div class="row" style="justify-content:space-between;padding:3px 0;font-size:12px"><span>' + C.dateFmt(p.date) + " · " + C.esc(p.method || "") +
            '</span><b>' + money(p.amount) + "</b></div>";
        }).join("") : '<div class="hint">No receipts.</div>') +
        '<div class="section-title" style="margin-top:16px">CRM contacts</div>' +
        (contacts.length ? contacts.map(function (x) {
          return '<div class="row" style="justify-content:space-between;padding:3px 0;font-size:12px"><span>' + C.esc(x.name || x.phone || "Contact") +
            '</span><span class="tiny faint">' + C.esc(x.category || x.kind || "") + "</span></div>";
        }).join("") : '<div class="hint">No contacts linked.</div>') +
        '<div class="section-title" style="margin-top:16px">Leads</div>' +
        (leads.length ? leads.map(function (l) {
          return '<div class="row" style="justify-content:space-between;padding:3px 0;font-size:12px"><span>' + C.esc(l.business || l.nature || "Lead") +
            '</span><span class="badge slate">' + C.esc(l.stage) + "</span></div>";
        }).join("") : '<div class="hint">No leads linked.</div>') +
      "</div>" +
      '<div class="drawer-foot"><button class="btn sm" data-action="nav" data-page="invoices">' + C.icon("receipt") + "Invoices</button>" +
        '<div class="spacer"></div><button class="btn primary sm" data-action="closeLayer">Done</button></div></aside>');
  }

  // ---------------------------------------------------------------- invoice → document
  C.actions.intCustomer = function (d) { customerDrawer(d.id); };

  C.actions.intTaxInvoice = function (d) {
    var inv = C.byId("invoices", d.id);
    if (!inv) return;
    var existing = coll("businessDocuments").find(function (x) { return x.type === "TaxInvoice" && x.invoiceId === inv.id; });
    if (existing) { C.closeLayer(); C.actions.docOpen({ id: existing.id }); return; }
    var doc = C.doc.create({
      type: "TaxInvoice", branch: inv.branch, partyId: inv.customerId, partyName: inv.customerName,
      partyPhone: (C.byId("customers", inv.customerId) || {}).phone || "",
      date: inv.date, dueDate: inv.dueDate, invoiceId: inv.id, reference: inv.number,
      lines: inv.lines.map(function (l) { return { description: l.description, qty: l.qty || 1, unitPrice: l.unitPrice, amount: l.amount }; })
    });
    C.closeLayer(); C.render();
    C.toast("Tax invoice document created as a draft.");
    setTimeout(function () { C.actions.docOpen({ id: doc.id }); }, 120);
  };

  // ---------------------------------------------------------------- health page
  C.pages.integration = {
    render: function () {
      var invoices = coll("invoices"), payments = coll("payments"), allocations = coll("invoiceAllocations");
      var employees = coll("employees"), departments = coll("departments");
      var contacts = coll("contacts"), leads = coll("leads");
      var docs = coll("businessDocuments");
      var products = coll("products");
      var issued = invoices.filter(function (i) { return i.journalId && i.status !== "Void" && i.status !== "Draft"; });

      var checks = [];
      function add(name, bad, detail, fix, soft) {
        checks.push({ name: name, bad: bad, detail: detail, fix: fix || "", soft: !!soft });
      }
      add("Invoices → customer", invoices.filter(function (i) { return !C.byId("customers", i.customerId); }).length,
        "Invoices whose customer record is missing.");
      add("Payments → invoice", payments.filter(function (p) {
        return (p.allocations || []).some(function (a) { return a.docType === "invoice" && !C.byId("invoices", a.docId); });
      }).length, "Receipt allocations pointing at a missing invoice.");
      add("Allocations → department", allocations.filter(function (a) { return !C.byId("departments", a.departmentId) || !C.byId("invoices", a.invoiceId); }).length,
        "Department allocations with a missing department or invoice.");
      add("Employees → department", employees.filter(function (e) { return !C.byId("departments", e.departmentId); }).length,
        "Employees pointing at a missing department.");
      add("Employees → supervisor", employees.filter(function (e) {
        return !/director/i.test(e.position) && (!e.supervisorId || !C.emp(e.supervisorId));
      }).length, "Non-director employees without a valid reporting manager.");
      add("Documents → invoice", docs.filter(function (x) { return x.invoiceId && !C.byId("invoices", x.invoiceId); }).length,
        "Documents linked to a missing invoice.");
      add("CRM contacts linked", contacts.length - contacts.filter(function (c) { return c.customerId; }).length,
        "Contacts without a customer record are prospects, not errors.", "", true);
      add("CRM leads linked", leads.length - leads.filter(function (l) { return l.customerId; }).length,
        "Leads without a customer record are prospects, not errors.", "", true);
      add("Departmental allocation", issued.filter(function (i) {
        return allocations.filter(function (a) { return a.invoiceId === i.id; }).reduce(function (s, a) { return s + a.amount; }, 0) === 0;
      }).length, "Issued invoices with no department split.");

      var failing = checks.filter(function (c) { return c.bad > 0 && !c.soft; }).length;
      var taxDocs = docs.filter(function (x) { return x.type === "TaxInvoice"; }).length;

      function flow(title, a, b, value, tone) {
        return '<div class="card"><div class="card-body"><div class="tiny muted">' + C.esc(title) + '</div>' +
          '<div class="row" style="gap:8px;margin-top:6px;align-items:center;font-size:12.5px">' +
          '<span class="badge cyan">' + C.esc(a) + '</span><span class="faint">→</span><span class="badge violet">' + C.esc(b) + "</span></div>" +
          '<div style="font-size:20px;font-weight:700;margin-top:8px;color:' + (tone || "var(--text)") + '">' + value + "</div></div></div>";
      }

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi c-ok"><div class="kpi-label">Links passing</div><div class="kpi-value">' + (checks.length - failing) + "/" + checks.length + "</div></div>" +
          '<div class="kpi ' + (failing ? "c-danger" : "c-ok") + '"><div class="kpi-label">Needing attention</div><div class="kpi-value">' + failing + "</div></div>" +
          '<div class="kpi c-info"><div class="kpi-label">Tax invoice docs</div><div class="kpi-value">' + taxDocs + "</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Unallocated invoices</div><div class="kpi-value">' + (checks[8].bad) + "</div></div>" +
        "</div>" +
        '<div class="callout">' + C.icon("gitBranch") + "<div>Every module reads the same customer, employee, department, invoice and product records. This page proves the links and repairs the CRM matches.</div></div>" +
        '<div class="grid" style="grid-template-columns:repeat(3,1fr)">' +
          flow("CRM → Customers", "CRM", "Customers", contacts.filter(function (c) { return c.customerId; }).length + " contacts · " + leads.filter(function (l) { return l.customerId; }).length + " leads") +
          flow("Customers → Invoices", "Customers", "Invoices", invoices.length + " invoices", "var(--accent)") +
          flow("Invoices → Receipts", "Invoices", "Payments", payments.length + " receipts") +
          flow("Invoices → Documents", "Invoices", "Documents", taxDocs + " tax invoice drafts") +
          flow("Employees → Departments", "Employees", "Departments", employees.length + " staff · " + departments.length + " departments") +
          flow("Catalogue → Documents", "Products", "Documents", products.length + " catalogue items") +
        "</div>" +
        '<div class="row wrap"><button class="btn sm primary" data-action="intLink">' + C.icon("refresh") + "Link CRM contacts & leads</button>" +
          '<span class="hint">Matches by phone, email and exact name; never overwrites an existing link.</span>' +
          '<span class="spacer"></span><button class="btn sm" data-action="nav" data-page="recon">Financial reconciliation</button></div>' +
        '<div class="card"><div class="card-head"><div><h3>Cross-module checks</h3><p>Record-level integrity</p></div></div>' +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Link</th><th>Detail</th><th class="num">Issues</th><th>Result</th></tr></thead><tbody>' +
          checks.map(function (c) {
            return "<tr><td><b>" + C.esc(c.name) + '</b></td><td class="tiny muted">' + C.esc(c.detail) + '</td><td class="num">' + c.bad +
              "</td><td>" + (c.bad ? (c.soft ? '<span class="badge slate">Prospect</span>' : '<span class="badge amber">Review</span>') : '<span class="badge green">Linked</span>') + "</td></tr>";
          }).join("") + "</tbody></table></div></div>" +
        "</div>";
    }
  };

  C.actions.intLink = function () {
    var r = linkAll();
    C.render();
    C.toast((r.contacts + r.leads) ? ("Linked " + r.contacts + " contacts and " + r.leads + " leads.") : "Everything already linked.");
  };

  C.int = { linkAll: linkAll, aggregates: aggregates, customerDrawer: customerDrawer, customerName: customerName };
})();
