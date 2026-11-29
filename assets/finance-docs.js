/* ==========================================================================
   Benykyms EBMS — finance documents
   Invoice / bill / payment / journal editors, drawers and printing.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state, FIN = C.fin;

  var STATUS_TONE = {
    Draft: "slate", Issued: "cyan", "Part-paid": "amber", Paid: "green",
    Overdue: "red", Void: "slate", Approved: "cyan"
  };

  function tone(s) { return STATUS_TONE[s] || "slate"; }
  function num(v) { return Math.round(Number(v) || 0); }
  function customerName(id) { var c = FIN.customer(id); return c ? c.name : "—"; }
  function supplierName(id) {
    var s = C.byId("suppliers", id);
    return s ? s.name : (id || "—");
  }

  // ================================================================ INVOICE DRAWER
  function invoiceDrawer(id) {
    var inv = C.byId("invoices", id);
    if (!inv) return;
    var customer = FIN.customer(inv.customerId);
    var pays = FIN.payments().filter(function (p) {
      return (p.allocations || []).some(function (a) { return a.docId === inv.id; });
    });
    var rows = inv.lines.map(function (l) {
      var a = FIN.acc(l.accountId);
      return "<tr><td>" + C.esc(l.description) + '<div class="tiny faint">' + C.esc(a ? a.code + " · " + a.name : "") + "</div></td>" +
        '<td class="num">' + (l.qty || 1) + '</td><td class="num">' + C.money(l.unitPrice) +
        '</td><td class="num">' + C.money(l.amount) + "</td></tr>";
    }).join("");

    C.openLayer('<aside class="drawer" role="dialog" aria-modal="true" aria-label="Invoice">' +
      '<div class="drawer-head"><div style="min-width:0;flex:1">' +
        '<div class="row" style="gap:6px;margin-bottom:6px;flex-wrap:wrap">' +
        '<span class="badge ' + tone(inv.status) + '">' + C.esc(inv.status) + "</span>" +
        '<span class="badge muted">' + C.esc(inv.number) + "</span>" +
        '<span class="badge slate">' + C.esc(inv.branch || "—") + "</span></div>" +
        "<h2>" + C.esc(inv.customerName) + "</h2>" +
        '<div class="sub">Issued ' + C.dateFmt(inv.date) + " · due " + C.dateFmt(inv.dueDate) + "</div></div>" +
        '<button class="icon-btn" data-action="closeLayer">' + C.icon("x") + "</button></div>" +
      '<div class="drawer-body">' +
        '<div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">' +
          '<div class="kpi"><div class="kpi-label">Total</div><div class="kpi-value" style="font-size:19px">' + C.money(inv.total) + "</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Paid</div><div class="kpi-value" style="font-size:19px">' + C.money(inv.paid) + "</div></div>" +
          '<div class="kpi ' + (inv.balance > 0 ? "c-danger" : "") + '"><div class="kpi-label">Balance</div><div class="kpi-value" style="font-size:19px">' + C.money(inv.balance) + "</div></div>" +
        "</div>" +
        '<div class="detail-grid" style="margin-top:16px">' +
          detail("Customer", customer ? customer.name : inv.customerName) +
          detail("Contact", customer ? customer.contactPerson : "—") +
          detail("Phone", customer ? customer.phone : "—") +
          detail("KRA PIN", customer ? customer.kraPin : "—") +
          detail("Terms", (customer ? customer.paymentTerms : 0) + " days") +
          detail("Journal", inv.journalId || "not posted") +
        "</div>" +
        '<div class="section-title" style="margin-top:22px">Lines</div>' +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Amount</th></tr></thead><tbody>' +
        rows + "</tbody></table></div>" +
        '<div style="margin-left:auto;width:280px;margin-top:12px">' +
          moneyRow("Subtotal", inv.subtotal) + moneyRow("VAT 16%", inv.vat) +
          '<div class="row" style="justify-content:space-between;padding:8px 0;border-top:1px solid var(--border);font-weight:700;margin-top:4px">' +
          "<span>Total</span><span>" + C.money(inv.total) + "</span></div></div>" +
        (function () {
          var allocs = C.alloc ? C.alloc.forInvoice(inv.id) : [];
          var body = allocs.length
            ? '<div class="table-wrap"><table class="data"><thead><tr><th>Department</th><th class="num">Amount</th><th class="num">%</th><th>Note</th></tr></thead><tbody>' +
              allocs.map(function (a) {
                return "<tr><td>" + C.esc(C.deptName(a.departmentId)) + '</td><td class="num">' + C.money(a.amount) +
                  '</td><td class="num">' + C.pct(a.percent, 2) + '</td><td class="tiny muted">' + C.esc(a.note || "—") + "</td></tr>";
              }).join("") + "</tbody></table></div>"
            : '<div class="hint">Not allocated yet. Split the subtotal across the departments that did the work.</div>';
          return '<div class="row" style="margin-top:22px;align-items:center"><div class="section-title" style="margin:0">Department allocation</div>' +
            '<div class="spacer"></div><button class="btn sm" data-action="allocOpen" data-id="' + inv.id + '">' +
            (allocs.length ? "Edit allocation" : "Allocate revenue") + "</button></div>" + body +
            '<div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap">' +
            '<button class="btn sm ghost" data-action="intCustomer" data-id="' + inv.customerId + '">View customer</button>' +
            '<button class="btn sm ghost" data-action="intTaxInvoice" data-id="' + inv.id + '">Tax invoice document</button>' +
            '</div>';
        })() +
        (pays.length ? '<div class="section-title" style="margin-top:22px">Payments received</div>' +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Date</th><th>Method</th><th>Reference</th><th class="num">Amount</th></tr></thead><tbody>' +
          pays.map(function (p) {
            return "<tr><td>" + C.dateFmt(p.date) + "</td><td>" + C.esc(p.method) + "</td><td class=\"mono tiny\">" +
              C.esc(p.reference) + '</td><td class="num">' + C.money(p.amount) + "</td></tr>";
          }).join("") + "</tbody></table></div>" : "") +
        (inv.notes ? '<div class="hint" style="margin-top:14px">' + C.esc(inv.notes) + "</div>" : "") +
      "</div>" +
      '<div class="drawer-foot">' +
        (inv.status === "Draft" ? '<button class="btn sm" data-action="finInvoiceIssue" data-id="' + inv.id + '">Issue invoice</button>' : "") +
        (inv.balance > 0 && inv.status !== "Void" ? '<button class="btn sm primary" data-action="finPaymentNew" data-type="Receipt" data-doc="' + inv.id + '">Record receipt</button>' : "") +
        '<div class="spacer"></div>' +
        '<button class="btn sm" data-action="finInvoicePrint" data-id="' + inv.id + '">' + C.icon("receipt") + "Print</button>" +
        (inv.status === "Draft" ? '<button class="btn sm" data-action="finInvoiceEdit" data-id="' + inv.id + '">Edit</button>' : "") +
        '<button class="btn primary sm" data-action="closeLayer">Done</button>' +
      "</div></aside>");
  }

  function detail(k, v) {
    return '<div class="detail"><span class="k">' + C.esc(k) + '</span><span class="v">' + C.esc(v || "—") + "</span></div>";
  }
  function moneyRow(label, value) {
    return '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12.5px">' +
      '<span class="muted">' + label + "</span><span>" + C.money(value) + "</span></div>";
  }

  // ================================================================ INVOICE EDITOR
  function invoiceEditor(existing) {
    var cs = C.coll("customers").filter(function (c) { return c.status === "Active"; });
    var isNew = !existing;
    var data = existing ? JSON.parse(JSON.stringify(existing)) : {
      customerId: cs[0] ? cs[0].id : "",
      date: C.todayISO(),
      dueDate: C.todayISO(),
      branch: "Thika",
      lines: [{ description: "", qty: 1, unitPrice: 0, amount: 0, accountId: (FIN.accByCode("4000") || {}).id || "", vatRate: 16 }],
      notes: ""
    };
    if (isNew) data.number = "DRAFT";
    var accounts = FIN.accounts().filter(function (a) { return a.type === "Income"; });

    C.openLayer('<div class="modal wide" role="dialog" aria-modal="true" aria-label="Invoice">' +
      '<div class="modal-head"><div><h2>' + (isNew ? "New invoice" : "Edit " + C.esc(data.number)) + "</h2>" +
        "<p>Posting is double-entry: receivable, revenue and output VAT.</p></div>" +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body">' +
        '<div class="form-grid">' +
          '<div class="field"><span>Customer</span><select class="select" id="invCustomer">' + cs.map(function (c) {
            return '<option value="' + c.id + '"' + (c.id === data.customerId ? " selected" : "") + ">" + C.esc(c.name) + "</option>";
          }).join("") + "</select></div>" +
          '<div class="field"><span>Branch</span><select class="select" id="invBranch">' +
            ["Thika", "Muranga"].map(function (b) { return '<option' + (b === data.branch ? " selected" : "") + ">" + b + "</option>"; }).join("") +
          "</select></div>" +
          '<div class="field"><span>Invoice date</span><input class="input" type="date" id="invDate" value="' + C.esc(data.date) + '"></div>' +
          '<div class="field"><span>Due date</span><input class="input" type="date" id="invDue" value="' + C.esc(data.dueDate) + '"></div>' +
        "</div>" +
        '<div class="section-title" style="margin-top:18px">Lines</div>' +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Description</th><th style="width:70px">Qty</th><th style="width:120px">Unit price</th><th style="width:190px">Revenue account</th><th class="num">Amount</th><th></th></tr></thead>' +
        '<tbody id="invLines"></tbody></table></div>' +
        '<div class="row wrap" style="margin-top:10px"><button class="btn sm" id="invAddLine">' + C.icon("plus") + "Add line</button>" +
        '<div class="spacer"></div><div id="invTotals" style="font-size:12.5px;text-align:right"></div></div>' +
        '<div class="field" style="margin-top:14px"><span>Notes</span><input class="input" id="invNotes" value="' + C.esc(data.notes || "") + '" placeholder="Purchase order, site reference…"></div>' +
      "</div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn" id="invSaveDraft">Save draft</button>' +
        '<button class="btn primary" id="invSaveIssue">Save &amp; issue</button></div></div>');

    var linesHost = document.getElementById("invLines");
    var state = data.lines.slice();

    function render() {
      linesHost.innerHTML = state.map(function (l, i) {
        return '<tr data-row="' + i + '">' +
          '<td><input class="input" data-f="description" value="' + C.esc(l.description) + '" placeholder="What was delivered"></td>' +
          '<td><input class="input" data-f="qty" type="number" min="0" step="1" value="' + (l.qty || 1) + '"></td>' +
          '<td><input class="input" data-f="unitPrice" type="number" min="0" step="1" value="' + (l.unitPrice || 0) + '"></td>' +
          '<td><select class="select" data-f="accountId">' + accounts.map(function (a) {
            return '<option value="' + a.id + '"' + (a.id === l.accountId ? " selected" : "") + ">" + C.esc(a.code + " · " + a.name) + "</option>";
          }).join("") + "</select></td>" +
          '<td class="num" data-amount>' + C.money(l.amount) + "</td>" +
          '<td><button class="icon-btn plain" data-remove="' + i + '" aria-label="Remove line">' + C.icon("x") + "</button></td></tr>";
      }).join("");
      syncFromInputs();
    }

    function readRows() {
      var rows = linesHost.querySelectorAll("tr[data-row]");
      state = [].map.call(rows, function (tr) {
        var qty = Number(tr.querySelector('[data-f="qty"]').value) || 0;
        var price = Number(tr.querySelector('[data-f="unitPrice"]').value) || 0;
        return {
          description: tr.querySelector('[data-f="description"]').value,
          qty: qty,
          unitPrice: price,
          amount: Math.round(qty * price),
          accountId: tr.querySelector('[data-f="accountId"]').value,
          vatRate: 16
        };
      });
    }

    function syncFromInputs() {
      readRows();
      var totals = FIN.invoiceTotals(state);
      state.forEach(function (l, i) {
        var cell = linesHost.querySelector('tr[data-row="' + i + '"] [data-amount]');
        if (cell) cell.textContent = C.money(l.amount);
      });
      document.getElementById("invTotals").innerHTML =
        '<div class="muted">Subtotal <b style="color:var(--text)">' + C.money(totals.subtotal) + "</b> · VAT 16% <b style=\"color:var(--text)\">" +
        C.money(totals.vat) + "</b><br><span style=\"font-size:14px\">Total <b style=\"color:var(--text)\">" + C.money(totals.total) + "</b></span></div>";
      return totals;
    }

    linesHost.addEventListener("input", syncFromInputs);
    linesHost.addEventListener("change", syncFromInputs);
    linesHost.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-remove]");
      if (!btn) return;
      state.splice(Number(btn.getAttribute("data-remove")), 1);
      if (!state.length) state.push({ description: "", qty: 1, unitPrice: 0, amount: 0, accountId: accounts[0].id, vatRate: 16 });
      render();
    });
    document.getElementById("invAddLine").addEventListener("click", function () {
      readRows();
      state.push({ description: "", qty: 1, unitPrice: 0, amount: 0, accountId: accounts[0].id, vatRate: 16 });
      render();
    });

    function collect() {
      var totals = syncFromInputs();
      var custId = document.getElementById("invCustomer").value;
      var cust = FIN.customer(custId);
      return {
        id: data.id || C.nextId("INV", FIN.invoices()),
        number: data.number && data.number !== "DRAFT" ? data.number : C.nextId("INV-2026", FIN.invoices()),
        customerId: custId,
        customerName: cust ? cust.name : "",
        date: document.getElementById("invDate").value,
        dueDate: document.getElementById("invDue").value,
        branch: document.getElementById("invBranch").value,
        lines: state.filter(function (l) { return l.amount > 0; }),
        subtotal: totals.subtotal,
        vat: totals.vat,
        total: totals.total,
        paid: data.paid || 0,
        balance: totals.total - (data.paid || 0),
        status: data.status || "Draft",
        projectId: data.projectId || "",
        notes: document.getElementById("invNotes").value,
        journalId: data.journalId || "",
        createdAt: data.createdAt || C.todayISO()
      };
    }

    function save(issue) {
      var inv = collect();
      if (!inv.customerId) { C.toast("Choose a customer.", "error"); return; }
      if (!inv.lines.length) { C.toast("Add at least one line with an amount.", "error"); return; }
      if (!inv.date || !inv.dueDate) { C.toast("Set the invoice and due dates.", "error"); return; }
      var list = C.coll("invoices");
      var idx = list.findIndex(function (x) { return x.id === inv.id; });
      if (idx >= 0) list[idx] = inv; else list.unshift(inv);
      if (issue && !inv.journalId) FIN.issueInvoice(inv);
      C.persist(); C.closeLayer(); C.render();
      C.toast(issue ? "Invoice issued and posted." : "Invoice saved as draft.");
      setTimeout(function () { invoiceDrawer(inv.id); }, 120);
    }

    document.getElementById("invSaveDraft").addEventListener("click", function () { save(false); });
    document.getElementById("invSaveIssue").addEventListener("click", function () { save(true); });
    render();
  }

  // ================================================================ BILL DRAWER
  function billDrawer(id) {
    var bill = C.byId("bills", id);
    if (!bill) return;
    var rows = bill.lines.map(function (l) {
      var a = FIN.acc(l.accountId);
      return "<tr><td>" + C.esc(l.description) + '<div class="tiny faint">' + C.esc(a ? a.code + " · " + a.name : "") + "</div></td>" +
        '<td class="num">' + C.money(l.amount) + "</td></tr>";
    }).join("");
    var pays = FIN.payments().filter(function (p) {
      return (p.allocations || []).some(function (a) { return a.docId === bill.id; });
    });

    C.openLayer('<aside class="drawer" role="dialog" aria-modal="true" aria-label="Supplier bill">' +
      '<div class="drawer-head"><div style="min-width:0;flex:1">' +
        '<div class="row" style="gap:6px;margin-bottom:6px;flex-wrap:wrap">' +
        '<span class="badge ' + tone(bill.status) + '">' + C.esc(bill.status) + "</span>" +
        '<span class="badge muted">' + C.esc(bill.number) + "</span></div>" +
        "<h2>" + C.esc(bill.supplierName) + "</h2>" +
        '<div class="sub">Dated ' + C.dateFmt(bill.date) + " · due " + C.dateFmt(bill.dueDate) + "</div></div>" +
        '<button class="icon-btn" data-action="closeLayer">' + C.icon("x") + "</button></div>" +
      '<div class="drawer-body">' +
        '<div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">' +
          '<div class="kpi"><div class="kpi-label">Total</div><div class="kpi-value" style="font-size:19px">' + C.money(bill.total) + "</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Paid</div><div class="kpi-value" style="font-size:19px">' + C.money(bill.paid) + "</div></div>" +
          '<div class="kpi ' + (bill.balance > 0 ? "c-danger" : "") + '"><div class="kpi-label">Balance</div><div class="kpi-value" style="font-size:19px">' + C.money(bill.balance) + "</div></div>" +
        "</div>" +
        '<div class="detail-grid" style="margin-top:16px">' +
          detail("Supplier", bill.supplierName) +
          detail("Journal", bill.journalId || "not posted") +
          detail("Branch", bill.branch) +
          detail("Input VAT", C.money(bill.vat)) +
        "</div>" +
        '<div class="section-title" style="margin-top:22px">Lines</div>' +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Description</th><th class="num">Amount</th></tr></thead><tbody>' +
        rows + '<tr><td class="muted">VAT 16%</td><td class="num">' + C.money(bill.vat) + "</td></tr>" +
        '<tr><td style="font-weight:600">Total</td><td class="num" style="font-weight:600">' + C.money(bill.total) + "</td></tr></tbody></table></div>" +
        (pays.length ? '<div class="section-title" style="margin-top:22px">Payments</div>' +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Date</th><th>Method</th><th class="num">Amount</th></tr></thead><tbody>' +
          pays.map(function (p) {
            return "<tr><td>" + C.dateFmt(p.date) + "</td><td>" + C.esc(p.method) + '</td><td class="num">' + C.money(p.amount) + "</td></tr>";
          }).join("") + "</tbody></table></div>" : "") +
      "</div>" +
      '<div class="drawer-foot">' +
        (bill.status === "Draft" ? '<button class="btn sm primary" data-action="finBillApprove" data-id="' + bill.id + '">Approve &amp; post</button>' : "") +
        (bill.balance > 0 && bill.status !== "Void" ? '<button class="btn sm" data-action="finPaymentNew" data-type="Payment" data-doc="' + bill.id + '">Pay bill</button>' : "") +
        '<div class="spacer"></div>' +
        '<button class="btn primary sm" data-action="closeLayer">Done</button>' +
      "</div></aside>");
  }

  // ================================================================ BILL EDITOR
  function billEditor(existing) {
    var sups = C.coll("suppliers");
    var expAccounts = FIN.accounts().filter(function (a) { return a.type === "Expense"; });
    var data = existing ? JSON.parse(JSON.stringify(existing)) : {
      supplierId: sups[0] ? sups[0].id : "",
      date: C.todayISO(),
      dueDate: C.todayISO(),
      lines: [{ description: "", amount: 0, accountId: (FIN.accByCode("5000") || {}).id || "" }],
      notes: ""
    };

    C.openLayer('<div class="modal wide" role="dialog" aria-modal="true" aria-label="Supplier bill">' +
      '<div class="modal-head"><div><h2>' + (existing ? "Edit bill" : "New supplier bill") + "</h2>" +
        "<p>Posts the expense, input VAT and accounts payable.</p></div>" +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body">' +
        '<div class="form-grid">' +
          '<div class="field"><span>Supplier</span><select class="select" id="billSupplier">' +
            sups.map(function (s) { return '<option value="' + s.id + '"' + (s.id === data.supplierId ? " selected" : "") + ">" + C.esc(s.name) + "</option>"; }).join("") +
          "</select></div>" +
          '<div class="field"><span>Bill date</span><input class="input" type="date" id="billDate" value="' + C.esc(data.date) + '"></div>' +
          '<div class="field"><span>Due date</span><input class="input" type="date" id="billDue" value="' + C.esc(data.dueDate) + '"></div>' +
        "</div>" +
        '<div class="section-title" style="margin-top:18px">Lines</div>' +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Description</th><th style="width:150px">Amount (ex VAT)</th><th style="width:210px">Expense account</th><th></th></tr></thead>' +
        '<tbody id="billLines"></tbody></table></div>' +
        '<div class="row wrap" style="margin-top:10px"><button class="btn sm" id="billAddLine">' + C.icon("plus") + "Add line</button>" +
        '<div class="spacer"></div><div id="billTotals" style="font-size:12.5px"></div></div>' +
      "</div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn" id="billSaveDraft">Save draft</button>' +
        '<button class="btn primary" id="billSavePost">Save &amp; post</button></div></div>');

    var host = document.getElementById("billLines");
    var state = data.lines.slice();

    function render() {
      host.innerHTML = state.map(function (l, i) {
        return '<tr data-row="' + i + '">' +
          '<td><input class="input" data-f="description" value="' + C.esc(l.description) + '"></td>' +
          '<td><input class="input" data-f="amount" type="number" min="0" step="1" value="' + (l.amount || 0) + '"></td>' +
          '<td><select class="select" data-f="accountId">' + expAccounts.map(function (a) {
            return '<option value="' + a.id + '"' + (a.id === l.accountId ? " selected" : "") + ">" + C.esc(a.code + " · " + a.name) + "</option>";
          }).join("") + "</select></td>" +
          '<td><button class="icon-btn plain" data-remove="' + i + '">' + C.icon("x") + "</button></td></tr>";
      }).join("");
      sync();
    }

    function read() {
      state = [].map.call(host.querySelectorAll("tr[data-row]"), function (tr) {
        return {
          description: tr.querySelector('[data-f="description"]').value,
          amount: Math.round(Number(tr.querySelector('[data-f="amount"]').value) || 0),
          qty: 1,
          unitCost: Math.round(Number(tr.querySelector('[data-f="amount"]').value) || 0),
          accountId: tr.querySelector('[data-f="accountId"]').value,
          vatRate: 16
        };
      });
    }
    function sync() {
      read();
      var t = FIN.billTotals(state);
      document.getElementById("billTotals").innerHTML =
        '<div class="muted">Subtotal <b style="color:var(--text)">' + C.money(t.subtotal) +
        "</b> · VAT <b style=\"color:var(--text)\">" + C.money(t.vat) +
        "</b> · Total <b style=\"color:var(--text)\">" + C.money(t.total) + "</b></div>";
      return t;
    }

    host.addEventListener("input", sync);
    host.addEventListener("change", sync);
    host.addEventListener("click", function (e) {
      var b = e.target.closest("[data-remove]");
      if (!b) return;
      state.splice(Number(b.getAttribute("data-remove")), 1);
      if (!state.length) state.push({ description: "", amount: 0, accountId: expAccounts[0].id });
      render();
    });
    document.getElementById("billAddLine").addEventListener("click", function () {
      read();
      state.push({ description: "", amount: 0, accountId: expAccounts[0].id });
      render();
    });

    function save(post) {
      var t = sync();
      var sup = C.byId("suppliers", document.getElementById("billSupplier").value);
      var lines = state.filter(function (l) { return l.amount > 0; });
      if (!lines.length) { C.toast("Add at least one line with an amount.", "error"); return; }
      var bill = {
        id: data.id || C.nextId("BIL", FIN.bills()),
        number: data.number || C.nextId("BILL-2026", FIN.bills()),
        supplierId: sup ? sup.id : data.supplierId,
        supplierName: sup ? sup.name : data.supplierName,
        date: document.getElementById("billDate").value,
        dueDate: document.getElementById("billDue").value,
        lines: lines,
        subtotal: t.subtotal, vat: t.vat, total: t.total,
        paid: data.paid || 0,
        balance: t.total - (data.paid || 0),
        status: data.status || "Draft",
        branch: "Thika",
        journalId: data.journalId || "",
        notes: data.notes || "",
        createdAt: data.createdAt || C.todayISO()
      };
      var list = C.coll("bills");
      var idx = list.findIndex(function (x) { return x.id === bill.id; });
      if (idx >= 0) list[idx] = bill; else list.unshift(bill);
      if (post && !bill.journalId) FIN.postBill(bill);
      C.persist(); C.closeLayer(); C.render();
      C.toast(post ? "Bill posted." : "Bill saved as draft.");
      setTimeout(function () { billDrawer(bill.id); }, 120);
    }

    document.getElementById("billSaveDraft").addEventListener("click", function () { save(false); });
    document.getElementById("billSavePost").addEventListener("click", function () { save(true); });
    render();
  }

  // ================================================================ PAYMENT MODAL
  function paymentModal(prefill) {
    prefill = prefill || {};
    var type = prefill.type || "Receipt";
    var banks = FIN.bankAccounts().filter(function (b) { return b.active; });
    var customers = C.coll("customers");
    var suppliers = C.coll("suppliers");

    C.openLayer('<div class="modal" role="dialog" aria-modal="true" aria-label="Record payment">' +
      '<div class="modal-head"><div><h2>' + (type === "Receipt" ? "Record receipt" : "Pay supplier") + "</h2>" +
        "<p>Creates the bank entry and settles the document.</p></div>" +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body">' +
        '<div class="form-grid">' +
          '<div class="field"><span>Type</span><select class="select" id="payType">' +
            ['<option' + (type === "Receipt" ? " selected" : "") + '>Receipt</option>',
             '<option' + (type === "Payment" ? " selected" : "") + '>Payment</option>'].join("") +
          "</select></div>" +
          '<div class="field"><span>Date</span><input class="input" type="date" id="payDate" value="' + C.todayISO() + '"></div>' +
          '<div class="field full"><span>Party</span><select class="select" id="payParty"></select></div>' +
          '<div class="field full"><span>Against document</span><select class="select" id="payDoc"></select></div>' +
          '<div class="field"><span>Amount</span><input class="input" type="number" min="0" step="1" id="payAmount" value="0"></div>' +
          '<div class="field"><span>Method</span><select class="select" id="payMethod">' +
            ["M-Pesa", "Bank", "Equity", "Cash", "Cheque"].map(function (m) { return "<option>" + m + "</option>"; }).join("") +
          "</select></div>" +
          '<div class="field"><span>Bank account</span><select class="select" id="payBank">' +
            banks.map(function (b) { return '<option value="' + b.id + '">' + C.esc(b.name) + "</option>"; }).join("") +
          "</select></div>" +
          '<div class="field"><span>Reference</span><input class="input" id="payRef" placeholder="M-Pesa code, cheque no…"></div>' +
        "</div>" +
      "</div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="paySave">Save payment</button></div></div>');

    var party = document.getElementById("payParty");
    var doc = document.getElementById("payDoc");
    var typeEl = document.getElementById("payType");
    var amount = document.getElementById("payAmount");

    function docs() {
      return typeEl.value === "Receipt"
        ? FIN.invoices().filter(function (i) { return i.balance > 0 && i.status !== "Draft" && i.status !== "Void"; })
        : FIN.bills().filter(function (b) { return b.balance > 0 && b.status !== "Draft" && b.status !== "Void"; });
    }

    function fillParties() {
      var list = typeEl.value === "Receipt" ? customers : suppliers;
      party.innerHTML = list.map(function (p) {
        return '<option value="' + p.id + '">' + C.esc(p.name) + "</option>";
      }).join("");
      fillDocs();
    }

    function fillDocs() {
      var list = docs().filter(function (d) {
        return typeEl.value === "Receipt" ? d.customerId === party.value : d.supplierId === party.value;
      });
      doc.innerHTML = list.map(function (d) {
        return '<option value="' + d.id + '" data-balance="' + d.balance + '">' +
          C.esc(d.number || d.id) + " · " + C.money(d.total) + " · due " + C.dateFmt(d.dueDate) + "</option>";
      }).join("") || '<option value="">No open documents</option>';
      var sel = doc.options[doc.selectedIndex];
      amount.value = sel && sel.getAttribute("data-balance") ? sel.getAttribute("data-balance") : 0;
    }

    typeEl.addEventListener("change", fillParties);
    party.addEventListener("change", fillDocs);
    doc.addEventListener("change", function () {
      var sel = doc.options[doc.selectedIndex];
      if (sel && sel.getAttribute("data-balance")) amount.value = sel.getAttribute("data-balance");
    });

    // preselect the document passed in
    fillParties();
    if (prefill.doc) {
      var d = C.byId("invoices", prefill.doc) || C.byId("bills", prefill.doc);
      if (d) {
        var partyId = d.customerId || d.supplierId;
        if (partyId) { party.value = partyId; fillDocs(); }
        doc.value = prefill.doc;
        var sel = doc.options[doc.selectedIndex];
        if (sel && sel.getAttribute("data-balance")) amount.value = sel.getAttribute("data-balance");
      }
    }

    document.getElementById("paySave").addEventListener("click", function () {
      var docId = doc.value;
      var amountValue = Math.round(Number(amount.value) || 0);
      if (!docId) { C.toast("Choose a document to settle.", "error"); return; }
      if (amountValue <= 0) { C.toast("Enter an amount.", "error"); return; }
      var list = typeEl.value === "Receipt" ? FIN.invoices() : FIN.bills();
      var target = list.find(function (x) { return x.id === docId; });
      if (amountValue > target.balance + 1) { C.toast("Amount is more than the outstanding balance.", "error"); return; }
      var p = {
        id: "PAY-" + String(FIN.payments().length + 1).padStart(5, "0"),
        number: C.nextId("PMT", FIN.payments()),
        type: typeEl.value,
        date: document.getElementById("payDate").value,
        partyType: typeEl.value === "Receipt" ? "customer" : "supplier",
        partyId: party.value,
        partyName: party.options[party.selectedIndex] ? party.options[party.selectedIndex].text : "",
        amount: amountValue,
        method: document.getElementById("payMethod").value,
        reference: document.getElementById("payRef").value,
        bankAccountId: document.getElementById("payBank").value,
        allocations: [{ docType: typeEl.value === "Receipt" ? "invoice" : "bill", docId: docId, amount: amountValue }],
        journalId: "",
        cleared: false,
        notes: "",
        createdAt: C.todayISO()
      };
      try {
        FIN.recordPayment(p);
        C.closeLayer(); C.render();
        C.toast("Payment posted to the ledger.");
      } catch (err) {
        C.toast(err.message, "error");
      }
    });
  }

  // ================================================================ JOURNAL MODAL
  function journalModal() {
    var accounts = FIN.accounts().filter(function (a) { return a.active; });
    C.openLayer('<div class="modal wide" role="dialog" aria-modal="true" aria-label="Manual journal">' +
      '<div class="modal-head"><div><h2>Manual journal</h2><p>Debits and credits must balance before it can post.</p></div>' +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body">' +
        '<div class="form-grid">' +
          '<div class="field"><span>Date</span><input class="input" type="date" id="jeDate" value="' + C.todayISO() + '"></div>' +
          '<div class="field"><span>Memo</span><input class="input" id="jeMemo" placeholder="e.g. Accrued audit fee"></div>' +
        "</div>" +
        '<div class="section-title" style="margin-top:16px">Lines</div>' +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Account</th><th>Description</th><th style="width:130px">Debit</th><th style="width:130px">Credit</th><th></th></tr></thead>' +
        '<tbody id="jeLines"></tbody></table></div>' +
        '<div class="row wrap" style="margin-top:10px"><button class="btn sm" id="jeAdd">' + C.icon("plus") + "Add line</button>" +
        '<div class="spacer"></div><div id="jeBalance" style="font-size:12.5px"></div></div>' +
      "</div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="jePost">Post journal</button></div></div>');

    var host = document.getElementById("jeLines");
    var state = [
      { accountId: accounts[0].id, description: "", debit: 0, credit: 0 },
      { accountId: accounts[0].id, description: "", debit: 0, credit: 0 }
    ];

    function render() {
      host.innerHTML = state.map(function (l, i) {
        return '<tr data-row="' + i + '">' +
          '<td><select class="select" data-f="accountId">' + accounts.map(function (a) {
            return '<option value="' + a.id + '"' + (a.id === l.accountId ? " selected" : "") + ">" + C.esc(a.code + " · " + a.name) + "</option>";
          }).join("") + "</select></td>" +
          '<td><input class="input" data-f="description" value="' + C.esc(l.description) + '"></td>' +
          '<td><input class="input" data-f="debit" type="number" min="0" step="1" value="' + (l.debit || "") + '"></td>' +
          '<td><input class="input" data-f="credit" type="number" min="0" step="1" value="' + (l.credit || "") + '"></td>' +
          '<td><button class="icon-btn plain" data-remove="' + i + '">' + C.icon("x") + "</button></td></tr>";
      }).join("");
      sync();
    }
    function sync() {
      state = [].map.call(host.querySelectorAll("tr[data-row]"), function (tr) {
        return {
          accountId: tr.querySelector('[data-f="accountId"]').value,
          description: tr.querySelector('[data-f="description"]').value,
          debit: Math.round(Number(tr.querySelector('[data-f="debit"]').value) || 0),
          credit: Math.round(Number(tr.querySelector('[data-f="credit"]').value) || 0)
        };
      });
      var dr = state.reduce(function (a, l) { return a + l.debit; }, 0);
      var cr = state.reduce(function (a, l) { return a + l.credit; }, 0);
      var el = document.getElementById("jeBalance");
      el.innerHTML = "Debits <b>" + C.money(dr) + "</b> · Credits <b>" + C.money(cr) + "</b> · " +
        (Math.abs(dr - cr) <= 1
          ? '<span style="color:var(--ok)">balanced</span>'
          : '<span style="color:var(--danger)">out by ' + C.money(Math.abs(dr - cr)) + "</span>");
    }
    host.addEventListener("input", sync);
    host.addEventListener("change", sync);
    host.addEventListener("click", function (e) {
      var b = e.target.closest("[data-remove]");
      if (!b) return;
      state.splice(Number(b.getAttribute("data-remove")), 1);
      render();
    });
    document.getElementById("jeAdd").addEventListener("click", function () {
      state.push({ accountId: accounts[0].id, description: "", debit: 0, credit: 0 });
      render();
    });

    document.getElementById("jePost").addEventListener("click", function () {
      sync();
      var lines = state.filter(function (l) { return l.debit || l.credit; });
      if (lines.length < 2) { C.toast("A journal needs at least two lines.", "error"); return; }
      var dr = lines.reduce(function (a, l) { return a + l.debit; }, 0);
      var cr = lines.reduce(function (a, l) { return a + l.credit; }, 0);
      if (Math.abs(dr - cr) > 1) { C.toast("Debits and credits must balance.", "error"); return; }
      try {
        FIN.postJE({
          date: document.getElementById("jeDate").value,
          memo: document.getElementById("jeMemo").value || "Manual journal",
          source: "manual", lines: lines
        });
        C.persist(); C.closeLayer(); C.render();
        C.toast("Journal posted.");
      } catch (err) {
        C.toast(err.message, "error");
      }
    });
    render();
  }

  // ================================================================ ACTIONS
  var A = C.actions;
  A.finInvoiceOpen = function (d) { invoiceDrawer(d.id); };
  A.finInvoiceNew = function () { invoiceEditor(null); };
  A.finInvoiceEdit = function (d) { var inv = C.byId("invoices", d.id); if (inv) { C.closeLayer(); invoiceEditor(inv); } };
  A.finInvoiceIssue = function (d) {
    var inv = C.byId("invoices", d.id);
    if (!inv) return;
    try {
      FIN.issueInvoice(inv);
      C.render(); C.closeLayer(); invoiceDrawer(inv.id);
      C.toast("Invoice issued and posted.");
    } catch (err) { C.toast(err.message, "error"); }
  };
  A.finInvoiceVoid = function (d) {
    var inv = C.byId("invoices", d.id);
    if (!inv) return;
    C.ui.confirm({
      title: "Void this invoice?", text: "A reversing journal will be posted. Invoices with payments cannot be voided.",
      confirmLabel: "Void invoice", danger: true,
      onConfirm: function () {
        try {
          FIN.voidInvoice(inv); C.render(); C.closeLayer();
          C.toast("Invoice voided and reversed.");
        } catch (err) { C.toast(err.message, "error"); }
      }
    });
  };
  A.finInvoicePrint = function (d) {
    var inv = C.byId("invoices", d.id);
    if (inv) FIN.printDocument("Invoice " + inv.number, FIN.invoicePrintHTML(inv));
  };
  A.finBillOpen = function (d) { billDrawer(d.id); };
  A.finBillNew = function () { billEditor(null); };
  A.finBillApprove = function (d) {
    var bill = C.byId("bills", d.id);
    if (!bill) return;
    try {
      FIN.postBill(bill); C.render(); C.closeLayer(); billDrawer(bill.id);
      C.toast("Bill approved and posted.");
    } catch (err) { C.toast(err.message, "error"); }
  };
  A.finPaymentNew = function (d) { paymentModal(d || {}); };
  A.finJournalNew = function () { journalModal(); };

  C.finUI = {
    invoiceDrawer: invoiceDrawer, invoiceEditor: invoiceEditor,
    billDrawer: billDrawer, billEditor: billEditor,
    paymentModal: paymentModal, journalModal: journalModal,
    tone: tone, customerName: customerName, supplierName: supplierName
  };
})();
