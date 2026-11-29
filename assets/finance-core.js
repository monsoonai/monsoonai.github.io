/* ==========================================================================
   Benykyms EBMS — finance core
   Double-entry posting engine, document state, and the reporting maths used by
   the finance pages. Every posting is validated to balance before it is saved.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state;

  var VAT = 0.16;

  function coll(k) { return C.coll(k); }
  function today() { return C.todayISO(); }
  function round(x) { return Math.round(Number(x) || 0); }

  function accounts() { return coll("chartOfAccounts"); }
  function acc(id) { return C.byId("chartOfAccounts", id); }
  function accByCode(code) {
    return accounts().find(function (a) { return a.code === String(code); });
  }
  function customer(id) { return C.byId("customers", id); }
  function bank(id) { return C.byId("bankAccounts", id); }
  function bankAccounts() { return coll("bankAccounts"); }
  function invoices() { return coll("invoices"); }
  function bills() { return coll("bills"); }
  function payments() { return coll("payments"); }
  function journal() { return coll("journalEntries"); }

  function accountType(id) {
    var a = acc(id);
    return a ? a.type : "Expense";
  }

  // ---------------------------------------------------------------- posting
  function postJE(o) {
    var lines = (o.lines || []).filter(function (l) { return round(l.debit) || round(l.credit); })
      .map(function (l) {
        return {
          accountId: l.accountId,
          debit: round(l.debit),
          credit: round(l.credit),
          description: l.description || o.memo,
          branch: l.branch || "",
          departmentId: l.departmentId || "",
          projectId: l.projectId || ""
        };
      });
    var dr = lines.reduce(function (a, l) { return a + l.debit; }, 0);
    var cr = lines.reduce(function (a, l) { return a + l.credit; }, 0);
    if (!lines.length) throw new Error("A journal needs at least one line.");
    if (Math.abs(dr - cr) > 1) {
      throw new Error("Journal does not balance: debits " + C.money(dr) + " vs credits " + C.money(cr) + ".");
    }
    var je = {
      id: C.nextId("JE-2026", journal()),
      date: o.date || today(),
      memo: o.memo || "Journal entry",
      source: o.source || "manual",
      sourceId: o.sourceId || "",
      lines: lines,
      posted: true,
      createdAt: today(),
      createdBy: o.createdBy || ""
    };
    journal().push(je);
    return je;
  }

  function reverseJE(jeId, memo) {
    var je = C.byId("journalEntries", jeId);
    if (!je) return null;
    return postJE({
      date: today(),
      memo: memo || ("Reversal of " + je.id + " · " + je.memo),
      source: "reversal",
      sourceId: je.id,
      lines: je.lines.map(function (l) {
        return {
          accountId: l.accountId, debit: l.credit, credit: l.debit,
          description: "Reversal: " + l.description, branch: l.branch,
          departmentId: l.departmentId, projectId: l.projectId
        };
      })
    });
  }

  // ---------------------------------------------------------------- invoices
  function invoiceTotals(lines) {
    var subtotal = lines.reduce(function (a, l) { return a + round(l.amount); }, 0);
    var vat = round(subtotal * VAT);
    return { subtotal: subtotal, vat: vat, total: subtotal + vat };
  }

  function refreshInvoice(inv) {
    if (inv.status === "Draft" || inv.status === "Void") return;
    if (inv.balance <= 0) inv.status = "Paid";
    else if (inv.paid > 0) inv.status = "Part-paid";
    else if (inv.dueDate && inv.dueDate < today()) inv.status = "Overdue";
    else inv.status = "Issued";
  }

  function issueInvoice(inv) {
    if (!inv || inv.journalId) return;
    var byAccount = {};
    inv.lines.forEach(function (l) {
      byAccount[l.accountId] = (byAccount[l.accountId] || 0) + round(l.amount);
    });
    var lines = [{
      accountId: accByCode("1100").id, debit: inv.total,
      description: "Invoice " + inv.number + " · " + inv.customerName, branch: inv.branch
    }];
    Object.keys(byAccount).forEach(function (a) {
      lines.push({ accountId: a, credit: byAccount[a], description: "Revenue · " + inv.number, branch: inv.branch });
    });
    lines.push({ accountId: accByCode("2100").id, credit: inv.vat, description: "Output VAT · " + inv.number });
    var je = postJE({
      date: inv.date, memo: "Invoice " + inv.number + " · " + inv.customerName,
      source: "invoice", sourceId: inv.id, lines: lines
    });
    inv.journalId = je.id;
    inv.status = "Issued";
    refreshInvoice(inv);
    C.persist();
  }

  function voidInvoice(inv) {
    if (!inv || inv.status === "Void") return;
    if (inv.paid > 0) throw new Error("This invoice has payments. Reverse the payments first.");
    if (inv.journalId) {
      reverseJE(inv.journalId, "Void invoice " + inv.number);
    }
    inv.status = "Void";
    inv.balance = 0;
    C.persist();
  }

  // ---------------------------------------------------------------- bills
  function billTotals(lines) {
    var subtotal = lines.reduce(function (a, l) { return a + round(l.amount); }, 0);
    var vat = round(subtotal * VAT);
    return { subtotal: subtotal, vat: vat, total: subtotal + vat };
  }

  function refreshBill(bill) {
    if (bill.status === "Draft" || bill.status === "Void") return;
    if (bill.balance <= 0) bill.status = "Paid";
    else if (bill.paid > 0) bill.status = "Part-paid";
    else if (bill.dueDate && bill.dueDate < today()) bill.status = "Overdue";
    else bill.status = "Approved";
  }

  function postBill(bill) {
    if (!bill || bill.journalId) return;
    var lines = [];
    bill.lines.forEach(function (l) {
      lines.push({ accountId: l.accountId, debit: round(l.amount), description: l.description, branch: bill.branch });
    });
    lines.push({ accountId: accByCode("2110").id, debit: bill.vat, description: "Input VAT · " + bill.number });
    lines.push({ accountId: accByCode("2000").id, credit: bill.total, description: "Bill " + bill.number + " · " + bill.supplierName });
    var je = postJE({
      date: bill.date, memo: "Bill " + bill.number + " · " + bill.supplierName,
      source: "bill", sourceId: bill.id, lines: lines
    });
    bill.journalId = je.id;
    bill.status = "Approved";
    refreshBill(bill);
    C.persist();
  }

  // ---------------------------------------------------------------- payments
  function recordPayment(p) {
    if (!p.allocations || !p.allocations.length) throw new Error("Allocate the payment to a document.");
    if (!p.bankAccountId) throw new Error("Choose a bank account.");
    var b = bank(p.bankAccountId);
    if (!b) throw new Error("Unknown bank account.");
    var amount = round(p.amount);
    var allocated = p.allocations.reduce(function (a, x) { return a + round(x.amount); }, 0);
    if (Math.abs(allocated - amount) > 1) throw new Error("Allocations must add up to the payment amount.");

    var lines;
    if (p.type === "Receipt") {
      lines = [
        { accountId: b.glAccountId, debit: amount, description: "Receipt · " + p.partyName },
        { accountId: accByCode("1100").id, credit: amount, description: "Accounts receivable · " + p.partyName }
      ];
    } else {
      lines = [
        { accountId: accByCode("2000").id, debit: amount, description: "Accounts payable · " + p.partyName },
        { accountId: b.glAccountId, credit: amount, description: "Payment · " + p.partyName }
      ];
    }
    var je = postJE({
      date: p.date, memo: (p.type === "Receipt" ? "Receipt " : "Payment ") + p.number + " · " + p.partyName,
      source: "payment", sourceId: p.id, lines: lines
    });
    p.journalId = je.id;

    p.allocations.forEach(function (al) {
      var doc = C.byId(al.docType === "invoice" ? "invoices" : "bills", al.docId);
      if (!doc) return;
      doc.paid = round((doc.paid || 0) + round(al.amount));
      doc.balance = round(doc.total - doc.paid);
      if (al.docType === "invoice") refreshInvoice(doc); else refreshBill(doc);
    });
    payments().push(p);
    C.persist();
  }

  // ---------------------------------------------------------------- queries
  function entriesBetween(from, to) {
    return journal().filter(function (je) {
      return (!from || je.date >= from) && (!to || je.date <= to);
    });
  }

  function linesBetween(from, to) {
    var out = [];
    entriesBetween(from, to).forEach(function (je) {
      je.lines.forEach(function (l) {
        out.push({
          jeId: je.id, date: je.date, memo: je.memo, source: je.source,
          accountId: l.accountId, debit: l.debit, credit: l.credit,
          description: l.description, branch: l.branch,
          departmentId: l.departmentId, projectId: l.projectId
        });
      });
    });
    return out;
  }

  function balanceOf(accountId, asOf) {
    var bal = 0;
    journal().forEach(function (je) {
      if (asOf && je.date > asOf) return;
      je.lines.forEach(function (l) {
        if (l.accountId === accountId) bal += l.debit - l.credit;
      });
    });
    return bal;
  }

  function balancesAsOf(asOf) {
    var map = {};
    journal().forEach(function (je) {
      if (asOf && je.date > asOf) return;
      je.lines.forEach(function (l) {
        map[l.accountId] = (map[l.accountId] || 0) + l.debit - l.credit;
      });
    });
    return map;
  }

  function pl(from, to) {
    var income = {}, expense = {};
    linesBetween(from, to).forEach(function (l) {
      var type = accountType(l.accountId);
      if (type === "Income") {
        income[l.accountId] = income[l.accountId] || { id: l.accountId, amount: 0 };
        income[l.accountId].amount += l.credit - l.debit;
      } else if (type === "Expense") {
        expense[l.accountId] = expense[l.accountId] || { id: l.accountId, amount: 0 };
        expense[l.accountId].amount += l.debit - l.credit;
      }
    });
    var incomeRows = Object.keys(income).map(function (k) {
      var a = acc(k);
      return { id: k, code: a ? a.code : "", name: a ? a.name : k, amount: income[k].amount };
    }).sort(function (x, y) { return y.amount - x.amount; });
    var expenseRows = Object.keys(expense).map(function (k) {
      var a = acc(k);
      return { id: k, code: a ? a.code : "", name: a ? a.name : k, amount: expense[k].amount };
    }).sort(function (x, y) { return y.amount - x.amount; });
    var totalIncome = incomeRows.reduce(function (a, r) { return a + r.amount; }, 0);
    var totalExpense = expenseRows.reduce(function (a, r) { return a + r.amount; }, 0);
    return {
      income: incomeRows, expense: expenseRows,
      totalIncome: totalIncome, totalExpense: totalExpense,
      grossProfit: totalIncome - totalExpense,
      netProfit: totalIncome - totalExpense
    };
  }

  function balanceSheet(asOf) {
    var map = balancesAsOf(asOf);
    var assets = [], liabilities = [], equity = [];
    accounts().forEach(function (a) {
      var bal = map[a.id] || 0;
      if (a.type === "Asset" && bal !== 0) assets.push({ acc: a, amount: bal });
      if (a.type === "Liability" && bal !== 0) liabilities.push({ acc: a, amount: -bal });
      if (a.type === "Equity" && bal !== 0) equity.push({ acc: a, amount: -bal });
    });
    var totalAssets = assets.reduce(function (s, r) { return s + r.amount; }, 0);
    var totalLiabilities = liabilities.reduce(function (s, r) { return s + r.amount; }, 0);
    var totalEquity = equity.reduce(function (s, r) { return s + r.amount; }, 0);
    var p = pl(null, asOf);
    var retained = p.netProfit;
    return {
      assets: assets, liabilities: liabilities, equity: equity,
      totalAssets: totalAssets, totalLiabilities: totalLiabilities,
      totalEquity: totalEquity, retained: retained,
      totalLiabilitiesEquity: totalLiabilities + totalEquity + retained,
      difference: totalAssets - (totalLiabilities + totalEquity + retained),
      netProfit: retained
    };
  }

  function trialBalance(asOf) {
    var map = balancesAsOf(asOf);
    var rows = accounts().map(function (a) {
      var bal = map[a.id] || 0;
      return {
        acc: a,
        debit: bal > 0 ? bal : 0,
        credit: bal < 0 ? -bal : 0
      };
    }).filter(function (r) { return r.debit || r.credit; });
    return {
      rows: rows,
      totalDebit: rows.reduce(function (s, r) { return s + r.debit; }, 0),
      totalCredit: rows.reduce(function (s, r) { return s + r.credit; }, 0)
    };
  }

  function daysOver(dueDate) {
    if (!dueDate) return 0;
    return Math.round((new Date(today() + "T00:00:00") - new Date(dueDate + "T00:00:00")) / 86400000);
  }

  function aging(docs, asOf) {
    var buckets = { current: 0, d30: 0, d60: 0, d90: 0, older: 0 };
    var rows = [];
    docs.forEach(function (d) {
      if (d.balance <= 0 || d.status === "Draft" || d.status === "Void") return;
      var days = daysOver(d.dueDate);
      var b = days <= 0 ? "current" : days <= 30 ? "d30" : days <= 60 ? "d60" : days <= 90 ? "d90" : "older";
      buckets[b] += d.balance;
      rows.push({ doc: d, days: days, bucket: b });
    });
    rows.sort(function (x, y) { return y.days - x.days; });
    return {
      rows: rows, buckets: buckets,
      total: rows.reduce(function (s, r) { return s + r.doc.balance; }, 0)
    };
  }

  function vatReturn(from, to) {
    var output = 0, input = 0;
    invoices().forEach(function (i) {
      if (i.journalId && i.date >= from && i.date <= to && i.status !== "Void") output += i.vat;
    });
    bills().forEach(function (b) {
      if (b.journalId && b.date >= from && b.date <= to && b.status !== "Void") input += b.vat;
    });
    return { output: output, input: input, net: output - input };
  }

  function cashPosition(asOf) {
    return bankAccounts().map(function (b) {
      return {
        bank: b,
        balance: b.glAccountId ? balanceOf(b.glAccountId, asOf) : 0
      };
    });
  }

  function arTotal() {
    return invoices().reduce(function (s, i) {
      return s + (i.status === "Void" || i.status === "Draft" ? 0 : Math.max(0, i.balance || 0));
    }, 0);
  }

  function apTotal() {
    return bills().reduce(function (s, b) {
      return s + (b.status === "Void" || b.status === "Draft" ? 0 : Math.max(0, b.balance || 0));
    }, 0);
  }

  function monthlyPL(months) {
    var out = [];
    months.forEach(function (m) {
      var from = m + "-01";
      var to = m + "-31";
      var p = pl(from, to);
      out.push({ key: m, label: C.monthLabel(m), income: p.totalIncome, expense: p.totalExpense, profit: p.netProfit });
    });
    return out;
  }

  // ---------------------------------------------------------------- printing
  function printDocument(title, innerHTML) {
    var w = window.open("", "_blank", "width=820,height=1000");
    if (!w) { C.toast("Allow pop-ups to print this document.", "error"); return; }
    var logo = window.BENYKYMS_LOGO || "";
    w.document.write('<!doctype html><html><head><title>' + C.esc(title) + '</title><style>' +
      'body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;padding:36px;color:#111}' +
      'h1{font-size:19px;margin:0}.muted{color:#666;font-size:12px}' +
      '.head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #103c87;padding-bottom:14px;margin-bottom:18px}' +
      'img{width:58px;height:58px;border-radius:50%}' +
      'table{width:100%;border-collapse:collapse;margin-top:14px;font-size:13px}' +
      'th,td{padding:7px 8px;border-bottom:1px solid #e3e3e3;text-align:left}' +
      'th:last-child,td:last-child{text-align:right}' +
      'tfoot td{font-weight:700;border-top:2px solid #103c87}' +
      '.totals{margin-left:auto;width:300px;margin-top:12px;font-size:13px}' +
      '.totals div{display:flex;justify-content:space-between;padding:4px 0}' +
      '.totals .grand{border-top:1px solid #999;font-weight:700;font-size:15px;margin-top:6px;padding-top:8px}' +
      '</style></head><body>' +
      '<div class="head"><div style="display:flex;gap:12px;align-items:center">' +
      (logo ? '<img src="' + logo + '">' : "") +
      '<div><h1>Benykyms Printers Ltd</h1><div class="muted">Thika · Muranga · KRA PIN P051234567X</div></div></div>' +
      '<div class="muted" style="text-align:right">' + new Date().toLocaleDateString() + "</div></div>" +
      innerHTML + "</body></html>");
    w.document.close();
    setTimeout(function () { w.print(); }, 300);
  }

  function invoicePrintHTML(inv) {
    var rows = inv.lines.map(function (l) {
      return "<tr><td>" + C.esc(l.description) + "</td><td>" + (l.qty || 1) + "</td><td>" +
        C.money(l.unitPrice) + "</td><td>" + C.money(l.amount) + "</td></tr>";
    }).join("");
    return '<h2 style="font-size:15px;margin:0 0 4px">Invoice ' + C.esc(inv.number) + "</h2>" +
      '<div class="muted">' + C.esc(inv.customerName) + " · issued " + C.dateFmt(inv.date) + " · due " + C.dateFmt(inv.dueDate) + "</div>" +
      '<table><thead><tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>' + rows + "</tbody></table>" +
      '<div class="totals"><div><span>Subtotal</span><span>' + C.money(inv.subtotal) + "</span></div>" +
      "<div><span>VAT 16%</span><span>" + C.money(inv.vat) + "</span></div>" +
      '<div class="grand"><span>Total</span><span>' + C.money(inv.total) + "</span></div>" +
      "<div><span>Paid</span><span>" + C.money(inv.paid) + "</span></div>" +
      "<div><span>Balance</span><span>" + C.money(inv.balance) + "</span></div></div>" +
      '<p class="muted" style="margin-top:26px">Payment via M-Pesa Paybill 400200 · Account ' + C.esc(inv.number) + ". Thank you for your business.</p>";
  }

  var FIN = {
    VAT: VAT,
    accounts: accounts, acc: acc, accByCode: accByCode,
    customer: customer, bank: bank, bankAccounts: bankAccounts,
    invoices: invoices, bills: bills, payments: payments, journal: journal,
    postJE: postJE, reverseJE: reverseJE,
    invoiceTotals: invoiceTotals, billTotals: billTotals,
    issueInvoice: issueInvoice, voidInvoice: voidInvoice, refreshInvoice: refreshInvoice,
    postBill: postBill, refreshBill: refreshBill,
    recordPayment: recordPayment,
    entriesBetween: entriesBetween, linesBetween: linesBetween,
    balanceOf: balanceOf, balancesAsOf: balancesAsOf,
    pl: pl, balanceSheet: balanceSheet, trialBalance: trialBalance,
    aging: aging, vatReturn: vatReturn, cashPosition: cashPosition,
    arTotal: arTotal, apTotal: apTotal, monthlyPL: monthlyPL,
    daysOver: daysOver,
    printDocument: printDocument, invoicePrintHTML: invoicePrintHTML,
    today: today
  };
  C.fin = FIN;
})();
