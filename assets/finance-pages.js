/* ==========================================================================
   Benykyms EBMS — finance pages
   Overview, invoices, bills, payments, general ledger, chart of accounts,
   banking, budgets and the financial report pack.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state, FIN = C.fin, UI = C.finUI;

  S.view.fin = S.view.fin || {
    period: "2026-11",
    inv: { q: "", status: "", page: 1 },
    bill: { q: "", status: "", page: 1 },
    pay: { q: "", type: "", page: 1 },
    je: { q: "", source: "", page: 1 },
    accQ: "",
    budPeriod: "2026-11",
    report: { tab: "pl", from: "2026-10-01", to: C.todayISO() }
  };
  var V = S.view.fin;

  function money(v) { return C.money(v); }
  function today() { return C.todayISO(); }
  function months() {
    var set = {};
    C.coll("journalEntries").forEach(function (je) { set[je.date.slice(0, 7)] = 1; });
    return Object.keys(set).sort();
  }
  function rangeFor(period) {
    if (!period || period === "all") return { from: "2026-01-01", to: today() };
    return { from: period + "-01", to: period + "-31" };
  }
  function badge(status) {
    return '<span class="badge ' + UI.tone(status) + '">' + C.esc(status) + "</span>";
  }
  function pager(total, page, size, action) { return C.ui.pager(total, page, size, action); }

  // ================================================================ OVERVIEW
  C.pages.finance = {
    render: function () {
      var r = rangeFor(V.period);
      var p = FIN.pl(r.from, r.to);
      var cash = FIN.cashPosition().reduce(function (a, b) { return a + b.balance; }, 0);
      var ar = FIN.arTotal();
      var ap = FIN.apTotal();
      var vat = FIN.vatReturn(r.from, r.to);
      var overdue = FIN.invoices().filter(function (i) { return i.status === "Overdue"; });
      var overdueTotal = overdue.reduce(function (a, i) { return a + i.balance; }, 0);
      var aging = FIN.aging(FIN.invoices());

      var ms = months().slice(-4);
      var trend = FIN.monthlyPL(ms);

      var recent = FIN.payments().slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 6);
      var dueBills = FIN.bills().filter(function (b) { return b.balance > 0 && b.status !== "Draft"; })
        .sort(function (a, b) { return a.dueDate.localeCompare(b.dueDate); }).slice(0, 6);

      return '<div class="stack">' +
        '<div class="row wrap">' +
          '<div class="hint">' + C.icon("pie", "") + "Books as at " + C.dateFmt(today()) + " · VAT 16%</div>" +
          '<div class="spacer"></div>' +
          '<select class="select" style="width:auto" data-change="finPeriod">' +
            '<option value="all"' + (V.period === "all" ? " selected" : "") + ">All time</option>" +
            months().slice().reverse().map(function (m) {
              return '<option value="' + m + '"' + (V.period === m ? " selected" : "") + ">" + C.monthLabel(m) + "</option>";
            }).join("") + "</select>" +
          '<button class="btn sm" data-action="finInvoiceNew">' + C.icon("plus") + "Invoice</button>" +
          '<button class="btn sm" data-action="finPaymentNew">' + C.icon("coins") + "Payment</button>" +
        "</div>" +

        '<div class="kpi-grid">' +
          kpi("Cash & bank", money(cash), "", "across " + FIN.bankAccounts().length + " accounts") +
          kpi("Accounts receivable", money(ar), "c-info", C.num(FIN.invoices().filter(function (i) { return i.balance > 0 && i.status !== "Draft"; }).length) + " open invoices") +
          kpi("Accounts payable", money(ap), "c-magenta", C.num(FIN.bills().filter(function (b) { return b.balance > 0 && b.status !== "Draft"; }).length) + " open bills") +
          kpi("Net profit", money(p.netProfit), p.netProfit >= 0 ? "c-ok" : "c-danger", C.monthLabel(V.period) + " · revenue " + money(p.totalIncome)) +
        "</div>" +
        '<div class="kpi-grid">' +
          kpi("Revenue", money(p.totalIncome), "c-info", "posted to income accounts") +
          kpi("Expenses", money(p.totalExpense), "c-yellow", "materials, payroll, overheads") +
          kpi("VAT due", money(vat.net), vat.net > 0 ? "c-magenta" : "c-ok", "output " + money(vat.output) + " · input " + money(vat.input)) +
          kpi("Overdue AR", money(overdueTotal), overdueTotal ? "c-danger" : "c-ok", overdue.length + " invoices past due") +
        "</div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Income vs expenses</h3><p>Posted to the general ledger, by month</p></div>' +
            '<div class="right legend"><span><i style="background:#34d399"></i>Income</span><span><i style="background:#fb7185"></i>Expenses</span></div></div>' +
            '<div class="card-body">' + C.charts.trend(trend, [
              { key: "income", label: "Income", color: "#34d399" },
              { key: "expense", label: "Expenses", color: "#fb7185" }
            ], { money: true, aria: "Income and expenses" }) + "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Receivables aging</h3><p>Outstanding customer balances</p></div></div>' +
            '<div class="card-body">' +
            C.charts.barList([
              { label: "Current", value: aging.buckets.current, display: money(aging.buckets.current), color: "#34d399" },
              { label: "1–30 days", value: aging.buckets.d30, display: money(aging.buckets.d30), color: "#fbbf24" },
              { label: "31–60 days", value: aging.buckets.d60, display: money(aging.buckets.d60), color: "#fb923c" },
              { label: "61–90 days", value: aging.buckets.d90, display: money(aging.buckets.d90), color: "#fb7185" },
              { label: "90+ days", value: aging.buckets.older, display: money(aging.buckets.older), color: "#e11d48" }
            ]) + "</div></div>" +
        "</div>" +

        '<div class="grid cols-2">' +
          '<div class="card"><div class="card-head"><div><h3>Overdue invoices</h3><p>Chase these first</p></div>' +
            '<div class="right"><span class="badge red">' + overdue.length + "</span></div></div>" +
            '<div class="card-body flush"><div class="table-wrap"><table class="data"><thead><tr><th>Invoice</th><th>Customer</th><th class="num">Balance</th><th class="num">Days</th></tr></thead><tbody>' +
            (overdue.length ? overdue.slice(0, 6).map(function (i) {
              return '<tr class="clickable" data-action="finInvoiceOpen" data-id="' + i.id + '"><td class="mono tiny">' + C.esc(i.number) +
                "</td><td>" + C.esc(i.customerName) + '</td><td class="num">' + money(i.balance) +
                '</td><td class="num" style="color:var(--danger)">' + FIN.daysOver(i.dueDate) + "</td></tr>";
            }).join("") : '<tr><td colspan="4">' + C.ui.empty("check", "Nothing overdue") + "</td></tr>") +
            "</tbody></table></div></div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Bills due</h3><p>Supplier commitments</p></div>' +
            '<div class="right"><button class="btn sm ghost" data-action="goPage" data-page="bills">All bills ' + C.icon("arrowRight") + "</button></div></div>" +
            '<div class="card-body flush"><div class="table-wrap"><table class="data"><thead><tr><th>Bill</th><th>Supplier</th><th class="num">Balance</th><th>Due</th></tr></thead><tbody>' +
            (dueBills.length ? dueBills.map(function (b) {
              return '<tr class="clickable" data-action="finBillOpen" data-id="' + b.id + '"><td class="mono tiny">' + C.esc(b.number) +
                "</td><td>" + C.esc(b.supplierName) + '</td><td class="num">' + money(b.balance) +
                '</td><td class="tiny">' + C.dateFmt(b.dueDate) + "</td></tr>";
            }).join("") : '<tr><td colspan="4">' + C.ui.empty("check", "No bills due") + "</td></tr>") +
            "</tbody></table></div></div></div>" +
        "</div>" +

        '<div class="card"><div class="card-head"><div><h3>Recent payments</h3><p>Receipts and supplier payments</p></div>' +
          '<div class="right"><button class="btn sm ghost" data-action="goPage" data-page="payments">All payments ' + C.icon("arrowRight") + "</button></div></div>" +
          '<div class="card-body flush"><div class="table-wrap"><table class="data"><thead><tr><th>Date</th><th>Number</th><th>Type</th><th>Party</th><th>Method</th><th class="num">Amount</th></tr></thead><tbody>' +
          recent.map(function (p) {
            return "<tr><td>" + C.dateFmt(p.date) + '</td><td class="mono tiny">' + C.esc(p.number) + "</td>" +
              '<td><span class="badge ' + (p.type === "Receipt" ? "green" : "amber") + '">' + C.esc(p.type) + "</span></td>" +
              "<td>" + C.esc(p.partyName) + "</td><td>" + C.esc(p.method) + '</td><td class="num">' + money(p.amount) + "</td></tr>";
          }).join("") + "</tbody></table></div></div></div>" +
        "</div>";
    }
  };

  function kpi(label, value, tone, foot) {
    return '<div class="kpi ' + (tone || "") + '"><div class="kpi-label">' + C.esc(label) + "</div>" +
      '<div class="kpi-value" style="font-size:22px">' + value + "</div>" +
      '<div class="kpi-foot">' + C.esc(foot || "") + "</div></div>";
  }

  C.changes.finPeriod = function (d, el) { V.period = el.value; C.render(); };

  // ================================================================ INVOICES
  C.pages.invoices = {
    render: function () {
      var v = V.inv;
      var rows = FIN.invoices().slice();
      if (v.status) rows = rows.filter(function (i) { return i.status === v.status; });
      if (v.q) {
        var q = v.q.toLowerCase();
        rows = rows.filter(function (i) {
          return [i.number, i.customerName, i.notes].join(" ").toLowerCase().indexOf(q) !== -1;
        });
      }
      rows.sort(function (a, b) { return (b.date + b.number).localeCompare(a.date + a.number); });
      var size = 20, pages = Math.max(1, Math.ceil(rows.length / size));
      v.page = C.clamp(v.page, 1, pages);
      var page = rows.slice((v.page - 1) * size, v.page * size);
      var outstanding = rows.reduce(function (a, i) { return a + (i.status === "Void" ? 0 : i.balance); }, 0);
      var overdue = rows.filter(function (i) { return i.status === "Overdue"; });

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          kpi("Invoices", C.num(rows.length), "", "in the register") +
          kpi("Outstanding", money(outstanding), "c-info", "unpaid balances") +
          kpi("Overdue", C.num(overdue.length), "c-danger", money(overdue.reduce(function (a, i) { return a + i.balance; }, 0))) +
          kpi("Paid this period", money(rows.reduce(function (a, i) { return a + i.paid; }, 0)), "c-ok", "across all statuses") +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="invSearch" data-input="finInvQ" placeholder="Search number or customer…" value="' + C.esc(v.q) + '">' +
          '<select class="select" data-change="finInvStatus">' +
            C.ui.options(["Draft", "Issued", "Part-paid", "Paid", "Overdue", "Void"], v.status, "All statuses") + "</select>" +
          '<span class="spacer"></span><span class="filter-count"><b>' + rows.length + "</b> invoices</span>" +
          '<button class="btn sm" data-action="finExportInvoices">' + C.icon("download") + "CSV</button>" +
          '<button class="btn sm primary" data-action="finInvoiceNew">' + C.icon("plus") + "Invoice</button>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 430px);overflow-y:auto"><table class="data"><thead><tr>' +
          '<th>Invoice</th><th>Customer</th><th>Date</th><th>Due</th><th class="num">Total</th><th class="num">Balance</th><th>Status</th></tr></thead><tbody>' +
        (page.length ? page.map(function (i) {
          return '<tr class="clickable" data-action="finInvoiceOpen" data-id="' + i.id + '">' +
            '<td class="mono tiny">' + C.esc(i.number) + "</td>" +
            '<td><div class="cell-main truncate" style="max-width:230px">' + C.esc(i.customerName) + '</div><div class="cell-sub">' + C.esc(i.branch) + "</div></td>" +
            '<td class="tiny nowrap">' + C.dateFmt(i.date) + "</td>" +
            '<td class="tiny nowrap">' + C.dateFmt(i.dueDate) + "</td>" +
            '<td class="num">' + money(i.total) + "</td>" +
            '<td class="num" style="font-weight:' + (i.balance > 0 ? "600" : "400") + '">' + money(i.balance) + "</td>" +
            "<td>" + badge(i.status) + "</td></tr>";
        }).join("") : '<tr><td colspan="7">' + C.ui.empty("receipt", "No invoices match") + "</td></tr>") +
        "</tbody></table></div>" + pager(rows.length, v.page, size, "finInvPage") + "</div></div>";
    }
  };

  C.inputs.finInvQ = C.debounce(function (d, el) { V.inv.q = el.value; V.inv.page = 1; C.render(); }, 170);
  C.changes.finInvStatus = function (d, el) { V.inv.status = el.value; V.inv.page = 1; C.render(); };
  C.actions.finInvPage = function (d) { V.inv.page = Number(d.page); C.render(); };
  C.actions.finExportInvoices = function () {
    var cols = [
      { key: "number", label: "Number" }, { key: "customerName", label: "Customer" },
      { key: "date", label: "Date" }, { key: "dueDate", label: "Due" },
      { key: "subtotal", label: "Subtotal" }, { key: "vat", label: "VAT" },
      { key: "total", label: "Total" }, { key: "paid", label: "Paid" },
      { key: "balance", label: "Balance" }, { key: "status", label: "Status" }
    ];
    C.download("benykyms-invoices.csv", C.toCSV(FIN.invoices(), cols), "text/csv;charset=utf-8");
    C.toast("Invoices exported.");
  };

  // ================================================================ BILLS
  C.pages.bills = {
    render: function () {
      var v = V.bill;
      var rows = FIN.bills().slice();
      if (v.status) rows = rows.filter(function (b) { return b.status === v.status; });
      if (v.q) {
        var q = v.q.toLowerCase();
        rows = rows.filter(function (b) { return [b.number, b.supplierName].join(" ").toLowerCase().indexOf(q) !== -1; });
      }
      rows.sort(function (a, b) { return (b.date + b.number).localeCompare(a.date + a.number); });
      var size = 20, pages = Math.max(1, Math.ceil(rows.length / size));
      v.page = C.clamp(v.page, 1, pages);
      var page = rows.slice((v.page - 1) * size, v.page * size);
      var outstanding = rows.reduce(function (a, b) { return a + (b.status === "Void" ? 0 : b.balance); }, 0);
      var overdue = rows.filter(function (b) { return b.status === "Overdue"; });

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          kpi("Bills", C.num(rows.length), "", "supplier invoices") +
          kpi("Outstanding", money(outstanding), "c-magenta", "to be paid") +
          kpi("Overdue", C.num(overdue.length), "c-danger", money(overdue.reduce(function (a, b) { return a + b.balance; }, 0))) +
          kpi("Input VAT", money(rows.reduce(function (a, b) { return a + b.vat; }, 0)), "c-info", "claimable") +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="billSearch" data-input="finBillQ" placeholder="Search number or supplier…" value="' + C.esc(v.q) + '">' +
          '<select class="select" data-change="finBillStatus">' +
            C.ui.options(["Draft", "Approved", "Part-paid", "Paid", "Overdue"], v.status, "All statuses") + "</select>" +
          '<span class="spacer"></span><span class="filter-count"><b>' + rows.length + "</b> bills</span>" +
          '<button class="btn sm" data-action="finExportBills">' + C.icon("download") + "CSV</button>" +
          '<button class="btn sm primary" data-action="finBillNew">' + C.icon("plus") + "Bill</button>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 430px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Bill</th><th>Supplier</th><th>Date</th><th>Due</th><th class=\"num\">Total</th><th class=\"num\">Balance</th><th>Status</th></tr></thead><tbody>" +
        (page.length ? page.map(function (b) {
          return '<tr class="clickable" data-action="finBillOpen" data-id="' + b.id + '">' +
            '<td class="mono tiny">' + C.esc(b.number) + "</td>" +
            '<td class="truncate" style="max-width:220px">' + C.esc(b.supplierName) + "</td>" +
            '<td class="tiny nowrap">' + C.dateFmt(b.date) + "</td>" +
            '<td class="tiny nowrap">' + C.dateFmt(b.dueDate) + "</td>" +
            '<td class="num">' + money(b.total) + "</td>" +
            '<td class="num">' + money(b.balance) + "</td>" +
            "<td>" + badge(b.status) + "</td></tr>";
        }).join("") : '<tr><td colspan="7">' + C.ui.empty("fileText", "No bills match") + "</td></tr>") +
        "</tbody></table></div>" + pager(rows.length, v.page, size, "finBillPage") + "</div></div>";
    }
  };
  C.inputs.finBillQ = C.debounce(function (d, el) { V.bill.q = el.value; V.bill.page = 1; C.render(); }, 170);
  C.changes.finBillStatus = function (d, el) { V.bill.status = el.value; V.bill.page = 1; C.render(); };
  C.actions.finBillPage = function (d) { V.bill.page = Number(d.page); C.render(); };
  C.actions.finExportBills = function () {
    var cols = [
      { key: "number", label: "Number" }, { key: "supplierName", label: "Supplier" },
      { key: "date", label: "Date" }, { key: "dueDate", label: "Due" },
      { key: "subtotal", label: "Subtotal" }, { key: "vat", label: "VAT" },
      { key: "total", label: "Total" }, { key: "paid", label: "Paid" },
      { key: "balance", label: "Balance" }, { key: "status", label: "Status" }
    ];
    C.download("benykyms-bills.csv", C.toCSV(FIN.bills(), cols), "text/csv;charset=utf-8");
    C.toast("Bills exported.");
  };

  // ================================================================ PAYMENTS
  C.pages.payments = {
    render: function () {
      var v = V.pay;
      var rows = FIN.payments().slice();
      if (v.type) rows = rows.filter(function (p) { return p.type === v.type; });
      if (v.q) {
        var q = v.q.toLowerCase();
        rows = rows.filter(function (p) { return [p.number, p.partyName, p.reference, p.method].join(" ").toLowerCase().indexOf(q) !== -1; });
      }
      rows.sort(function (a, b) { return (b.date + b.number).localeCompare(a.date + a.number); });
      var size = 20, pages = Math.max(1, Math.ceil(rows.length / size));
      v.page = C.clamp(v.page, 1, pages);
      var page = rows.slice((v.page - 1) * size, v.page * size);
      var receipts = rows.filter(function (p) { return p.type === "Receipt"; });
      var out = rows.filter(function (p) { return p.type === "Payment"; });
      var uncleared = rows.filter(function (p) { return !p.cleared; });

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          kpi("Receipts", money(receipts.reduce(function (a, p) { return a + p.amount; }, 0)), "c-ok", receipts.length + " customer payments") +
          kpi("Payments", money(out.reduce(function (a, p) { return a + p.amount; }, 0)), "c-magenta", out.length + " supplier payments") +
          kpi("Net movement", money(receipts.reduce(function (a, p) { return a + p.amount; }, 0) - out.reduce(function (a, p) { return a + p.amount; }, 0)), "c-info", "cash in less cash out") +
          kpi("Uncleared", C.num(uncleared.length), uncleared.length ? "c-yellow" : "c-ok", "awaiting bank reconciliation") +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="paySearch" data-input="finPayQ" placeholder="Search party, reference…" value="' + C.esc(v.q) + '">' +
          '<select class="select" data-change="finPayType">' + C.ui.options(["Receipt", "Payment"], v.type, "All types") + "</select>" +
          '<span class="spacer"></span><span class="filter-count"><b>' + rows.length + "</b> payments</span>" +
          '<button class="btn sm" data-action="finExportPayments">' + C.icon("download") + "CSV</button>" +
          '<button class="btn sm primary" data-action="finPaymentNew">' + C.icon("plus") + "Payment</button>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 430px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Date</th><th>Number</th><th>Type</th><th>Party</th><th>Method</th><th>Reference</th><th class=\"num\">Amount</th><th>Cleared</th></tr></thead><tbody>" +
        (page.length ? page.map(function (p) {
          return "<tr><td class=\"tiny nowrap\">" + C.dateFmt(p.date) + '</td><td class="mono tiny">' + C.esc(p.number) + "</td>" +
            '<td><span class="badge ' + (p.type === "Receipt" ? "green" : "amber") + '">' + C.esc(p.type) + "</span></td>" +
            '<td class="truncate" style="max-width:200px">' + C.esc(p.partyName) + "</td><td>" + C.esc(p.method) + "</td>" +
            '<td class="mono tiny">' + C.esc(p.reference) + '</td><td class="num">' + money(p.amount) + "</td>" +
            '<td>' + (p.cleared ? '<span class="badge green">Yes</span>' : '<button class="btn sm ghost" data-action="finClearPayment" data-id="' + p.id + '">Clear</button>') + "</td></tr>";
        }).join("") : '<tr><td colspan="8">' + C.ui.empty("coins", "No payments match") + "</td></tr>") +
        "</tbody></table></div>" + pager(rows.length, v.page, size, "finPayPage") + "</div></div>";
    }
  };
  C.inputs.finPayQ = C.debounce(function (d, el) { V.pay.q = el.value; V.pay.page = 1; C.render(); }, 170);
  C.changes.finPayType = function (d, el) { V.pay.type = el.value; V.pay.page = 1; C.render(); };
  C.actions.finPayPage = function (d) { V.pay.page = Number(d.page); C.render(); };
  C.actions.finClearPayment = function (d) {
    var p = C.byId("payments", d.id);
    if (!p) return;
    p.cleared = true;
    C.persist(); C.render();
    C.toast("Marked as cleared.");
  };
  C.actions.finExportPayments = function () {
    var cols = [
      { key: "number", label: "Number" }, { key: "date", label: "Date" }, { key: "type", label: "Type" },
      { key: "partyName", label: "Party" }, { key: "method", label: "Method" },
      { key: "reference", label: "Reference" }, { key: "amount", label: "Amount" }
    ];
    C.download("benykyms-payments.csv", C.toCSV(FIN.payments(), cols), "text/csv;charset=utf-8");
    C.toast("Payments exported.");
  };

  // ================================================================ LEDGER
  C.pages.journal = {
    render: function () {
      var v = V.je;
      var rows = FIN.journal().slice();
      if (v.source) rows = rows.filter(function (j) { return j.source === v.source; });
      if (v.q) {
        var q = v.q.toLowerCase();
        rows = rows.filter(function (j) { return (j.memo + " " + j.id + " " + j.sourceId).toLowerCase().indexOf(q) !== -1; });
      }
      rows.sort(function (a, b) { return (b.date + b.id).localeCompare(a.date + a.id); });
      var size = 25, pages = Math.max(1, Math.ceil(rows.length / size));
      v.page = C.clamp(v.page, 1, pages);
      var page = rows.slice((v.page - 1) * size, v.page * size);
      var sources = C.uniq(FIN.journal().map(function (j) { return j.source; }));

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          kpi("Journal entries", C.num(rows.length), "", "double-entry postings") +
          kpi("Debits", money(rows.reduce(function (a, j) { return a + j.lines.reduce(function (s, l) { return s + l.debit; }, 0); }, 0)), "c-info", "posted") +
          kpi("Credits", money(rows.reduce(function (a, j) { return a + j.lines.reduce(function (s, l) { return s + l.credit; }, 0); }, 0)), "c-ok", "posted") +
          kpi("Balanced", "Yes", "c-ok", "every entry is validated") +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="jeSearch" data-input="finJeQ" placeholder="Search memo or journal id…" value="' + C.esc(v.q) + '">' +
          '<select class="select" data-change="finJeSource">' + C.ui.options(sources, v.source, "All sources") + "</select>" +
          '<span class="spacer"></span>' +
          '<button class="btn sm" data-action="finExportJournal">' + C.icon("download") + "CSV</button>" +
          '<button class="btn sm primary" data-action="finJournalNew">' + C.icon("plus") + "Manual journal</button>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 430px);overflow-y:auto"><table class="data"><thead><tr>' +
          '<th>Date</th><th>Journal</th><th>Memo</th><th>Source</th><th class="num">Lines</th><th class="num">Amount</th></tr></thead><tbody>' +
        (page.length ? page.map(function (j) {
          var total = j.lines.reduce(function (a, l) { return a + l.debit; }, 0);
          return '<tr class="clickable" data-action="finJournalOpen" data-id="' + j.id + '">' +
            '<td class="tiny nowrap">' + C.dateFmt(j.date) + '</td><td class="mono tiny">' + C.esc(j.id) + "</td>" +
            '<td class="truncate" style="max-width:320px">' + C.esc(j.memo) + "</td>" +
            '<td><span class="badge slate">' + C.esc(j.source) + "</span></td>" +
            '<td class="num tiny">' + j.lines.length + '</td><td class="num">' + money(total) + "</td></tr>";
        }).join("") : '<tr><td colspan="6">' + C.ui.empty("bookOpen", "No entries match") + "</td></tr>") +
        "</tbody></table></div>" + pager(rows.length, v.page, size, "finJePage") + "</div></div>";
    }
  };
  C.inputs.finJeQ = C.debounce(function (d, el) { V.je.q = el.value; V.je.page = 1; C.render(); }, 170);
  C.changes.finJeSource = function (d, el) { V.je.source = el.value; V.je.page = 1; C.render(); };
  C.actions.finJePage = function (d) { V.je.page = Number(d.page); C.render(); };
  C.actions.finJournalOpen = function (d) {
    var je = C.byId("journalEntries", d.id);
    if (!je) return;
    var rows = je.lines.map(function (l) {
      var a = FIN.acc(l.accountId);
      return "<tr><td>" + C.esc(a ? a.code + " · " + a.name : l.accountId) + "</td>" +
        '<td class="tiny muted">' + C.esc(l.description) + "</td>" +
        '<td class="num">' + (l.debit ? money(l.debit) : "—") + "</td>" +
        '<td class="num">' + (l.credit ? money(l.credit) : "—") + "</td></tr>";
    }).join("");
    var dr = je.lines.reduce(function (a, l) { return a + l.debit; }, 0);
    var cr = je.lines.reduce(function (a, l) { return a + l.credit; }, 0);
    C.openLayer('<aside class="drawer" role="dialog" aria-modal="true" aria-label="Journal entry">' +
      '<div class="drawer-head"><div style="min-width:0;flex:1">' +
        '<div class="row" style="gap:6px;margin-bottom:6px"><span class="badge cyan">' + C.esc(je.source) + "</span>" +
        '<span class="badge muted">' + C.esc(je.id) + "</span></div>" +
        "<h2>" + C.esc(je.memo) + "</h2><div class=\"sub\">" + C.dateFmt(je.date) + "</div></div>" +
        '<button class="icon-btn" data-action="closeLayer">' + C.icon("x") + "</button></div>" +
      '<div class="drawer-body"><div class="table-wrap"><table class="data"><thead><tr><th>Account</th><th>Description</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>' +
      rows + '<tr><td style="font-weight:600">Totals</td><td></td><td class="num" style="font-weight:600">' + money(dr) +
      '</td><td class="num" style="font-weight:600">' + money(cr) + "</td></tr></tbody></table></div>" +
      '<div class="hint" style="margin-top:12px">' + C.icon("check") + " " +
      (Math.abs(dr - cr) <= 1 ? "Balanced" : "Out of balance") + " · source " + C.esc(je.sourceId || "—") + "</div></div>" +
      '<div class="drawer-foot">' + (je.source === "manual" || je.source === "reversal"
        ? '<button class="btn danger sm" data-action="finJournalReverse" data-id="' + je.id + '">Reverse</button>' : "") +
      '<div class="spacer"></div><button class="btn primary sm" data-action="closeLayer">Done</button></div></aside>');
  };
  C.actions.finJournalReverse = function (d) {
    C.ui.confirm({
      title: "Reverse this entry?", text: "A mirror journal will be posted, leaving an audit trail.",
      confirmLabel: "Reverse", danger: true,
      onConfirm: function () {
        try {
          FIN.reverseJE(d.id);
          C.persist(); C.closeLayer(); C.render();
          C.toast("Reversal posted.");
        } catch (err) { C.toast(err.message, "error"); }
      }
    });
  };
  C.actions.finExportJournal = function () {
    var rows = [];
    FIN.journal().forEach(function (j) {
      j.lines.forEach(function (l) {
        var a = FIN.acc(l.accountId);
        rows.push({
          date: j.date, journal: j.id, memo: j.memo, source: j.source,
          account: a ? a.code + " " + a.name : l.accountId,
          description: l.description, debit: l.debit, credit: l.credit
        });
      });
    });
    C.download("benykyms-general-ledger.csv", C.toCSV(rows, [
      { key: "date", label: "Date" }, { key: "journal", label: "Journal" },
      { key: "memo", label: "Memo" }, { key: "source", label: "Source" },
      { key: "account", label: "Account" }, { key: "description", label: "Description" },
      { key: "debit", label: "Debit" }, { key: "credit", label: "Credit" }
    ]), "text/csv;charset=utf-8");
    C.toast("General ledger exported.");
  };

  // ================================================================ CHART OF ACCOUNTS
  C.engine.define({
    key: "chartOfAccounts", collection: "chartOfAccounts", title: "Chart of accounts",
    singular: "Account", page: false, idPrefix: "ACC", titleField: "name",
    fields: [
      { key: "code", label: "Code", type: "text", required: true, search: true },
      { key: "name", label: "Account name", type: "text", required: true, search: true, full: true },
      { key: "type", label: "Type", type: "select", options: ["Asset", "Liability", "Equity", "Income", "Expense"], required: true },
      { key: "subtype", label: "Subtype", type: "text" },
      { key: "normal", label: "Normal balance", type: "select", options: ["Debit", "Credit"] },
      { key: "active", label: "Active", type: "bool" },
      { key: "description", label: "Description", type: "textarea", hideInTable: true }
    ],
    defaultSort: "code", filters: ["type"]
  });

  C.pages.accounts = {
    render: function () {
      var order = ["Asset", "Liability", "Equity", "Income", "Expense"];
      var rows = FIN.accounts().slice();
      var q = (V.accQ || "").toLowerCase();
      if (q) rows = rows.filter(function (a) { return (a.code + " " + a.name).toLowerCase().indexOf(q) !== -1; });

      var groups = order.map(function (type) {
        var list = rows.filter(function (a) { return a.type === type; })
          .sort(function (a, b) { return a.code.localeCompare(b.code); });
        if (!list.length) return "";
        var total = list.reduce(function (s, a) { return s + FIN.balanceOf(a.id); }, 0);
        return '<div class="card" style="margin-top:14px"><div class="card-head"><div><h3>' + type + "s</h3>" +
          "<p>" + list.length + " accounts · net " + money(Math.abs(total)) + " " + (total >= 0 ? "debit" : "credit") + "</p></div></div>" +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Code</th><th>Account</th><th>Subtype</th><th>Normal</th><th class="num">Balance</th></tr></thead><tbody>' +
          list.map(function (a) {
            var bal = FIN.balanceOf(a.id);
            return '<tr><td class="mono tiny">' + C.esc(a.code) + "</td><td>" + C.esc(a.name) +
              '</td><td class="tiny muted">' + C.esc(a.subtype) + "</td><td class=\"tiny muted\">" + C.esc(a.normal) +
              '</td><td class="num">' + money(Math.abs(bal)) + " " + (bal >= 0 ? "Dr" : "Cr") + "</td></tr>";
          }).join("") + "</tbody></table></div></div>";
      }).join("");

      return '<div class="stack">' +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius)">' +
          '<input class="input search" id="accSearch" data-input="finAccQ" placeholder="Search code or account…" value="' + C.esc(V.accQ) + '">' +
          '<span class="spacer"></span><span class="filter-count"><b>' + rows.length + "</b> accounts</span>" +
          '<button class="btn sm primary" data-action="finAccountNew">' + C.icon("plus") + "Account</button>" +
        "</div></div>" + groups + "</div>";
    }
  };
  C.inputs.finAccQ = C.debounce(function (d, el) { V.accQ = el.value; C.render(); }, 170);
  C.actions.finAccountNew = function () {
    C.engine.openModal(C.engine.entities.chartOfAccounts, null, { type: "Expense", normal: "Debit", active: true });
  };

  // ================================================================ BANKING
  C.pages.banking = {
    render: function () {
      var banks = FIN.bankAccounts();
      var tx = [];
      FIN.journal().forEach(function (je) {
        je.lines.forEach(function (l) {
          banks.forEach(function (b) {
            if (l.accountId === b.glAccountId) {
              tx.push({ je: je, line: l, bank: b });
            }
          });
        });
      });
      tx.sort(function (a, b) { return (b.je.date + b.je.id).localeCompare(a.je.date + a.je.id); });
      var total = banks.reduce(function (s, b) { return s + FIN.balanceOf(b.glAccountId); }, 0);
      var uncleared = FIN.payments().filter(function (p) { return !p.cleared; });

      return '<div class="stack">' +
        '<div class="kpi-grid" style="grid-template-columns:repeat(' + Math.min(banks.length, 4) + ',1fr)">' +
        banks.map(function (b) {
          return '<div class="kpi"><div class="kpi-label">' + C.icon("bank") + C.esc(b.name) + "</div>" +
            '<div class="kpi-value" style="font-size:21px">' + money(FIN.balanceOf(b.glAccountId)) + "</div>" +
            '<div class="kpi-foot">' + C.esc(b.accountNo || b.bankName) + "</div></div>";
        }).join("") + "</div>" +
        '<div class="row wrap"><div class="hint">' + C.icon("coins", "") + "Total cash and bank " + money(total) + "</div>" +
        '<span class="spacer"></span><span class="badge ' + (uncleared.length ? "amber" : "green") + '">' +
        uncleared.length + " payments uncleared</span></div>" +

        '<div class="card"><div class="card-head"><div><h3>Bank transactions</h3><p>Every ledger line that touched a bank or cash account</p></div></div>' +
          '<div class="table-wrap" style="max-height:440px;overflow-y:auto"><table class="data"><thead><tr>' +
          '<th>Date</th><th>Account</th><th>Memo</th><th class="num">In</th><th class="num">Out</th></tr></thead><tbody>' +
          tx.slice(0, 60).map(function (t) {
            return '<tr><td class="tiny nowrap">' + C.dateFmt(t.je.date) + "</td><td>" + C.esc(t.bank.name) +
              '</td><td class="truncate" style="max-width:320px">' + C.esc(t.je.memo) +
              '</td><td class="num" style="color:var(--ok)">' + (t.line.debit ? money(t.line.debit) : "—") +
              '</td><td class="num" style="color:var(--danger)">' + (t.line.credit ? money(t.line.credit) : "—") + "</td></tr>";
          }).join("") + "</tbody></table></div></div>" +

        (uncleared.length ? '<div class="card"><div class="card-head"><div><h3>Reconciliation</h3><p>Payments not yet confirmed on the bank statement</p></div></div>' +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Date</th><th>Number</th><th>Party</th><th>Method</th><th class="num">Amount</th><th></th></tr></thead><tbody>' +
          uncleared.map(function (p) {
            return "<tr><td>" + C.dateFmt(p.date) + '</td><td class="mono tiny">' + C.esc(p.number) + "</td><td>" + C.esc(p.partyName) +
              "</td><td>" + C.esc(p.method) + '</td><td class="num">' + money(p.amount) +
              '</td><td class="actions"><button class="btn sm ghost" data-action="finClearPayment" data-id="' + p.id + '">Mark cleared</button></td></tr>';
          }).join("") + "</tbody></table></div></div>" : "") +
        "</div>";
    }
  };

  // ================================================================ BUDGETS
  C.engine.define({
    key: "budgets", collection: "budgets", title: "Budgets", singular: "Budget line", page: false,
    idPrefix: "BUD", titleField: "id",
    fields: [
      { key: "period", label: "Month", type: "text", required: true },
      { key: "accountId", label: "Account", type: "ref", ref: "chartOfAccounts", refDisplay: function (a) { return a.code + " · " + a.name; }, required: true },
      { key: "amount", label: "Budget", type: "money", required: true },
      { key: "note", label: "Note", type: "text" }
    ],
    defaultSort: "period", filters: []
  });

  C.pages.budgets = {
    render: function () {
      var period = V.budPeriod || "2026-11";
      var from = period + "-01", to = period + "-31";
      var rows = C.coll("budgets").filter(function (b) { return b.period === period; })
        .map(function (b) {
          var a = FIN.acc(b.accountId);
          var actual = 0;
          FIN.linesBetween(from, to).forEach(function (l) {
            if (l.accountId === b.accountId) actual += l.debit - l.credit;
          });
          return { budget: b, acc: a, actual: actual, variance: b.amount - actual };
        })
        .sort(function (x, y) { return (x.acc ? x.acc.code : "").localeCompare(y.acc ? y.acc.code : ""); });
      var totalBudget = rows.reduce(function (s, r) { return s + r.budget.amount; }, 0);
      var totalActual = rows.reduce(function (s, r) { return s + r.actual; }, 0);

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          kpi("Budget", money(totalBudget), "", period) +
          kpi("Actual", money(totalActual), "c-info", "spend to date") +
          kpi("Variance", money(totalBudget - totalActual), totalBudget - totalActual >= 0 ? "c-ok" : "c-danger", "budget less actual") +
          kpi("Utilisation", C.pct(C.pctOf(totalActual, totalBudget || 1), 0), "c-yellow", "of the approved budget") +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input" type="month" style="width:auto" value="' + C.esc(period) + '" data-change="finBudPeriod">' +
          '<span class="spacer"></span>' +
          '<button class="btn sm primary" data-action="finBudgetNew">' + C.icon("plus") + "Budget line</button>" +
        "</div>" +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Account</th><th class="num">Budget</th><th class="num">Actual</th><th class="num">Variance</th><th class="num">Used</th></tr></thead><tbody>' +
        (rows.length ? rows.map(function (r) {
          var used = C.pctOf(r.actual, r.budget.amount || 1);
          return "<tr><td>" + C.esc(r.acc ? r.acc.code + " · " + r.acc.name : "—") + "</td>" +
            '<td class="num">' + money(r.budget.amount) + '</td><td class="num">' + money(r.actual) +
            '</td><td class="num" style="color:' + (r.variance >= 0 ? "var(--ok)" : "var(--danger)") + '">' + money(r.variance) +
            '</td><td class="num">' + C.pct(used, 0) + "</td></tr>";
        }).join("") : '<tr><td colspan="5">' + C.ui.empty("target", "No budget for this month", "Add budget lines to compare against actual spend.") + "</td></tr>") +
        "</tbody></table></div>" +
        '<div class="pagination"><span>Actuals come from posted expense entries in the selected month.</span></div></div>' +
        "</div>";
    }
  };
  C.changes.finBudPeriod = function (d, el) { V.budPeriod = el.value; C.render(); };  C.actions.finBudgetNew = function () {
    C.engine.openModal(C.engine.entities.budgets, null, { period: V.budPeriod || "2026-11", amount: 0 });
  };

  // ================================================================ REPORTS
  var REPORTS = [
    ["pl", "Profit & loss"], ["bs", "Balance sheet"], ["tb", "Trial balance"],
    ["ar", "Aged receivables"], ["ap", "Aged payables"], ["vat", "VAT return"],
    ["cash", "Cash flow"], ["project", "Project profitability"]
  ];

  C.pages["fin-reports"] = {
    render: function () {
      var r = V.report;
      var tabs = '<div class="segmented">' + REPORTS.map(function (t) {
        return '<button class="' + (r.tab === t[0] ? "active" : "") + '" data-action="finReportTab" data-tab="' + t[0] + '">' + t[1] + "</button>";
      }).join("") + "</div>";

      var controls = '<div class="row wrap" style="gap:8px">' + tabs +
        '<span class="spacer"></span>' +
        (["bs", "tb"].indexOf(r.tab) === -1
          ? '<input class="input" type="date" style="width:auto" value="' + r.from + '" data-change="finRepFrom">' +
            '<span class="hint">to</span><input class="input" type="date" style="width:auto" value="' + r.to + '" data-change="finRepTo">'
          : '<span class="hint">as at</span><input class="input" type="date" style="width:auto" value="' + r.to + '" data-change="finRepTo">') +
        '<button class="btn sm" data-action="finReportExport" data-tab="' + r.tab + '">' + C.icon("download") + "CSV</button>" +
        '<button class="btn sm" data-action="finReportPrint" data-tab="' + r.tab + '">' + C.icon("receipt") + "Print</button>" +
        "</div>";

      return '<div class="stack">' + controls +
        '<div class="card"><div class="card-body" id="reportBody">' + reportBody(r) + "</div></div></div>";
    }
  };

  function reportBody(r) {
    var title = (REPORTS.find(function (t) { return t[0] === r.tab; }) || [])[1];
    var head = "<h3 style=\"font-size:15px;margin-bottom:2px\">" + title + "</h3>" +
      '<div class="tiny muted" style="margin-bottom:14px">' +
      (["bs", "tb"].indexOf(r.tab) === -1 ? C.dateFmt(r.from) + " to " + C.dateFmt(r.to) : "As at " + C.dateFmt(r.to)) +
      " · Benykyms Printers Ltd</div>";
    var body = "";
    if (r.tab === "pl") {
      var p = FIN.pl(r.from, r.to);
      body = '<div class="grid cols-2" style="gap:20px">' +
        '<div><div class="section-title">Income</div><table class="data"><tbody>' +
        p.income.map(function (x) {
          return "<tr><td>" + C.esc(x.name) + '</td><td class="num">' + money(x.amount) + "</td></tr>";
        }).join("") + '<tr><td style="font-weight:700">Total income</td><td class="num" style="font-weight:700">' + money(p.totalIncome) + "</td></tr></tbody></table></div>" +
        '<div><div class="section-title">Expenses</div><table class="data"><tbody>' +
        p.expense.map(function (x) {
          return "<tr><td>" + C.esc(x.name) + '</td><td class="num">' + money(x.amount) + "</td></tr>";
        }).join("") + '<tr><td style="font-weight:700">Total expenses</td><td class="num" style="font-weight:700">' + money(p.totalExpense) + "</td></tr></tbody></table></div></div>" +
        '<div class="row" style="justify-content:space-between;margin-top:18px;padding-top:14px;border-top:2px solid var(--border);font-size:16px;font-weight:700">' +
        "<span>Net profit</span><span style=\"color:" + (p.netProfit >= 0 ? "var(--ok)" : "var(--danger)") + '">' + money(p.netProfit) + "</span></div>";
    } else if (r.tab === "bs") {
      var bs = FIN.balanceSheet(r.to);
      function section(label, rows, total, sign) {
        return '<div><div class="section-title">' + label + "</div><table class=\"data\"><tbody>" +
          rows.map(function (x) {
            return "<tr><td>" + C.esc(x.acc.code + " · " + x.acc.name) + '</td><td class="num">' + money(Math.abs(x.amount)) + "</td></tr>";
          }).join("") +
          '<tr><td style="font-weight:700">Total ' + label.toLowerCase() + '</td><td class="num" style="font-weight:700">' + money(total) + "</td></tr></tbody></table></div>";
      }
      body = '<div class="grid cols-2" style="gap:20px">' +
        section("Assets", bs.assets, bs.totalAssets) +
        '<div>' + section("Liabilities", bs.liabilities, bs.totalLiabilities) +
        section("Equity", bs.equity, bs.totalEquity) +
        '<div class="row" style="justify-content:space-between;padding:8px 12px;border-top:1px solid var(--border);font-weight:600">' +
        "<span>Profit for the period</span><span>" + money(bs.netProfit) + "</span></div>" +
        '<div class="row" style="justify-content:space-between;padding:8px 12px;font-weight:700">' +
        "<span>Total liabilities &amp; equity</span><span>" + money(bs.totalLiabilitiesEquity) + "</span></div></div></div>" +
        '<div class="callout ' + (Math.abs(bs.difference) <= 1 ? "" : "warn") + '" style="margin-top:16px">' + C.icon(Math.abs(bs.difference) <= 1 ? "check" : "alert") +
        "<div>" + (Math.abs(bs.difference) <= 1
          ? "The balance sheet balances: assets equal liabilities plus equity plus profit."
          : "Out of balance by " + money(bs.difference) + " — investigate the ledger.") + "</div></div>";
    } else if (r.tab === "tb") {
      var tb = FIN.trialBalance(r.to);
      body = '<table class="data"><thead><tr><th>Code</th><th>Account</th><th>Type</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>' +
        tb.rows.map(function (x) {
          return '<tr><td class="mono tiny">' + C.esc(x.acc.code) + "</td><td>" + C.esc(x.acc.name) +
            '</td><td class="tiny muted">' + C.esc(x.acc.type) + '</td><td class="num">' + (x.debit ? money(x.debit) : "—") +
            '</td><td class="num">' + (x.credit ? money(x.credit) : "—") + "</td></tr>";
        }).join("") +
        '<tr><td></td><td style="font-weight:700">Totals</td><td></td><td class="num" style="font-weight:700">' + money(tb.totalDebit) +
        '</td><td class="num" style="font-weight:700">' + money(tb.totalCredit) + "</td></tr></tbody></table>" +
        '<div class="hint" style="margin-top:10px">' + (Math.abs(tb.totalDebit - tb.totalCredit) <= 1 ? "Debits equal credits." : "Trial balance does not agree.") + "</div>";
    } else if (r.tab === "ar" || r.tab === "ap") {
      var docs = r.tab === "ar" ? FIN.invoices() : FIN.bills();
      var label = r.tab === "ar" ? "customer" : "supplier";
      var age = FIN.aging(docs);
      body = '<div class="grid cols-4" style="gap:12px;margin-bottom:16px">' +
        [["Current", age.buckets.current], ["1–30 days", age.buckets.d30], ["31–60 days", age.buckets.d60], ["60+ days", age.buckets.d90 + age.buckets.older]]
          .map(function (b) {
            return '<div><div class="tiny faint" style="text-transform:uppercase;letter-spacing:.07em">' + b[0] + "</div>" +
              '<div style="font-size:17px;font-weight:650">' + money(b[1]) + "</div></div>";
          }).join("") + "</div>" +
        '<table class="data"><thead><tr><th>Document</th><th>' + (r.tab === "ar" ? "Customer" : "Supplier") +
        '</th><th>Due</th><th class="num">Total</th><th class="num">Outstanding</th><th class="num">Days overdue</th></tr></thead><tbody>' +
        age.rows.map(function (x) {
          return '<tr><td class="mono tiny">' + C.esc(x.doc.number) + "</td><td>" + C.esc(x.doc.customerName || x.doc.supplierName) +
            '</td><td class="tiny">' + C.dateFmt(x.doc.dueDate) + '</td><td class="num">' + money(x.doc.total) +
            '</td><td class="num" style="font-weight:600">' + money(x.doc.balance) +
            '</td><td class="num" style="color:' + (x.days > 0 ? "var(--danger)" : "var(--muted)") + '">' + (x.days > 0 ? x.days : "—") + "</td></tr>";
        }).join("") + '<tr><td></td><td style="font-weight:700">Total outstanding</td><td></td><td></td>' +
        '<td class="num" style="font-weight:700">' + money(age.total) + "</td><td></td></tr></tbody></table>";
    } else if (r.tab === "vat") {
      var v = FIN.vatReturn(r.from, r.to);
      body = '<div class="grid cols-3" style="gap:12px;margin-bottom:18px">' +
        [["Output VAT (sales)", v.output], ["Input VAT (purchases)", v.input], ["Net VAT payable", v.net]]
          .map(function (x) {
            return '<div class="kpi ' + (x[2] === 0 ? "c-magenta" : "") + '"><div class="kpi-label">' + x[0] + "</div>" +
              '<div class="kpi-value" style="font-size:20px">' + money(x[1]) + "</div></div>";
          }).join("") + "</div>" +
        '<div class="callout">' + C.icon("receipt") + "<div>VAT is computed at 16% on posted invoices and bills in the selected period. " +
        (v.net > 0 ? "This amount is payable to KRA." : "This period has a VAT credit to carry forward.") + "</div></div>" +
        '<table class="data" style="margin-top:14px"><thead><tr><th>Account</th><th class="num">Amount</th></tr></thead><tbody>' +
        "<tr><td>VAT Output (2100)</td><td class=\"num\">" + money(v.output) + "</td></tr>" +
        "<tr><td>VAT Input (2110)</td><td class=\"num\">" + money(v.input) + "</td></tr>" +
        '<tr><td style="font-weight:700">Net</td><td class="num" style="font-weight:700">' + money(v.net) + "</td></tr></tbody></table>";
    } else if (r.tab === "cash") {
      var banks = FIN.bankAccounts();
      var opening = banks.reduce(function (s, b) { return s + FIN.balanceOf(b.glAccountId, r.from === "2026-01-01" ? null : r.from); }, 0);
      var receipts = FIN.payments().filter(function (p) { return p.type === "Receipt" && p.date >= r.from && p.date <= r.to; });
      var paid = FIN.payments().filter(function (p) { return p.type === "Payment" && p.date >= r.from && p.date <= r.to; });
      var inTotal = receipts.reduce(function (s, p) { return s + p.amount; }, 0);
      var outTotal = paid.reduce(function (s, p) { return s + p.amount; }, 0);
      var closing = banks.reduce(function (s, b) { return s + FIN.balanceOf(b.glAccountId, r.to); }, 0);
      body = '<div class="grid cols-2" style="gap:20px">' +
        '<div><div class="section-title">Summary</div><table class="data"><tbody>' +
        "<tr><td>Opening cash &amp; bank</td><td class=\"num\">" + money(opening) + "</td></tr>" +
        "<tr><td>Receipts</td><td class=\"num\">" + money(inTotal) + "</td></tr>" +
        "<tr><td>Payments</td><td class=\"num\" style=\"color:var(--danger)\">(" + money(outTotal) + ")</td></tr>" +
        "<tr><td>Net movement</td><td class=\"num\">" + money(inTotal - outTotal) + "</td></tr>" +
        '<tr><td style="font-weight:700">Closing cash &amp; bank</td><td class="num" style="font-weight:700">' + money(closing) + "</td></tr></tbody></table></div>" +
        '<div><div class="section-title">By account</div><table class="data"><thead><tr><th>Account</th><th class="num">Balance</th></tr></thead><tbody>' +
        banks.map(function (b) {
          return "<tr><td>" + C.esc(b.name) + '</td><td class="num">' + money(FIN.balanceOf(b.glAccountId, r.to)) + "</td></tr>";
        }).join("") + "</tbody></table></div></div>";
    } else if (r.tab === "project") {
      var projects = C.coll("projects");
      body = '<table class="data"><thead><tr><th>Project</th><th>Customer</th><th class="num">Invoiced</th><th class="num">Project costs</th><th class="num">Margin</th><th class="num">%</th></tr></thead><tbody>' +
        projects.map(function (p) {
          var invoiced = FIN.invoices().filter(function (i) {
            return i.customerName === p.customer && i.journalId && i.date >= r.from && i.date <= r.to;
          }).reduce(function (s, i) { return s + i.subtotal; }, 0);
          var costs = C.coll("projectExpenses").filter(function (e) { return e.projectId === p.id; })
            .reduce(function (s, e) { return s + e.amount; }, 0);
          var margin = invoiced - costs;
          return "<tr><td>" + C.esc(p.name) + "</td><td>" + C.esc(p.customer) +
            '</td><td class="num">' + money(invoiced) + '</td><td class="num">' + money(costs) +
            '</td><td class="num" style="color:' + (margin >= 0 ? "var(--ok)" : "var(--danger)") + '">' + money(margin) +
            '</td><td class="num">' + C.pct(C.pctOf(margin, invoiced || 1), 0) + "</td></tr>";
        }).join("") + "</tbody></table>" +
        '<div class="hint" style="margin-top:10px">Invoiced revenue excludes VAT; costs come from the project expense register.</div>';
    }
    return head + body;
  }

  C.actions.finReportTab = function (d) { V.report.tab = d.tab; C.render(); };
  C.changes.finRepFrom = function (d, el) { V.report.from = el.value; C.render(); };
  C.changes.finRepTo = function (d, el) { V.report.to = el.value; C.render(); };
  C.actions.finReportPrint = function () {
    var body = document.getElementById("reportBody");
    var title = (REPORTS.find(function (t) { return t[0] === V.report.tab; }) || [])[1] || "Report";
    if (body) FIN.printDocument(title, body.innerHTML);
  };
  C.actions.finReportExport = function () {
    var r = V.report;
    var rows = [], cols = [];
    if (r.tab === "pl") {
      var p = FIN.pl(r.from, r.to);
      p.income.forEach(function (x) { rows.push({ section: "Income", account: x.name, amount: x.amount }); });
      p.expense.forEach(function (x) { rows.push({ section: "Expense", account: x.name, amount: x.amount }); });
      cols = [{ key: "section", label: "Section" }, { key: "account", label: "Account" }, { key: "amount", label: "Amount" }];
    } else if (r.tab === "tb") {
      var tb = FIN.trialBalance(r.to);
      rows = tb.rows.map(function (x) { return { code: x.acc.code, account: x.acc.name, debit: x.debit, credit: x.credit }; });
      cols = [{ key: "code", label: "Code" }, { key: "account", label: "Account" }, { key: "debit", label: "Debit" }, { key: "credit", label: "Credit" }];
    } else if (r.tab === "ar" || r.tab === "ap") {
      var age = FIN.aging(r.tab === "ar" ? FIN.invoices() : FIN.bills());
      rows = age.rows.map(function (x) {
        return { doc: x.doc.number, party: x.doc.customerName || x.doc.supplierName, due: x.doc.dueDate, balance: x.doc.balance, days: x.days };
      });
      cols = [{ key: "doc", label: "Document" }, { key: "party", label: "Party" }, { key: "due", label: "Due" },
              { key: "balance", label: "Balance" }, { key: "days", label: "Days overdue" }];
    } else {
      rows = [{ note: "Use the ledger or specific register for this report" }];
      cols = [{ key: "note", label: "Note" }];
    }
    C.download("benykyms-" + r.tab + "-report.csv", C.toCSV(rows, cols), "text/csv;charset=utf-8");
    C.toast("Report exported.");
  };

  // ---------------------------------------------------------------- payroll posting
  C.actions.finPostPayroll = function (d) {
    if (!C.fin) return;
    var run = C.byId("payrollRuns", d.id);
    if (!run) return;
    if (FIN.journal().some(function (j) { return j.source === "payroll" && j.sourceId === run.id; })) {
      C.toast("This payroll run is already in the ledger.", "info");
      return;
    }
    var t = run.totals;
    var net = t.gross - t.paye - t.nssf - t.shif - t.housing;
    var y = Number(run.month.slice(0, 4)), m = Number(run.month.slice(5, 7));
    var lastDay = new Date(y, m, 0).getDate();
    var date = run.month + "-" + String(lastDay).padStart(2, "0");
    try {
      var je = FIN.postJE({
        date: date,
        memo: "Payroll " + C.monthLabel(run.month),
        source: "payroll",
        sourceId: run.id,
        lines: [
          { accountId: FIN.accByCode("5150").id, debit: t.gross, description: "Gross salaries", departmentId: "DEP-HRM" },
          { accountId: FIN.accByCode("2200").id, credit: t.paye, description: "PAYE payable" },
          { accountId: FIN.accByCode("2210").id, credit: t.nssf, description: "NSSF payable" },
          { accountId: FIN.accByCode("2220").id, credit: t.shif, description: "SHIF payable" },
          { accountId: FIN.accByCode("2230").id, credit: t.housing, description: "Housing levy payable" },
          { accountId: FIN.accByCode("2240").id, credit: net, description: "Net pay payable" }
        ]
      });
      C.persist(); C.render();
      C.toast("Payroll posted to the ledger (" + je.id + ").");
    } catch (err) {
      C.toast(err.message, "error");
    }
  };
})();
