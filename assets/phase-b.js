/* ==========================================================================
   Benykyms EBMS — Phase B: business document studio
   Quotations, proforma, tax invoices, delivery notes, receipts, credit notes,
   purchase orders and payment vouchers. Sequential numbering, approvals,
   versions, cancellation, branded print/PDF and WhatsApp/email sharing.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state;

  var TYPES = [
    { key: "Quotation", prefix: "QUO", title: "Quotation", party: "customer", vat: true },
    { key: "Proforma", prefix: "PRO", title: "Proforma Invoice", party: "customer", vat: true },
    { key: "TaxInvoice", prefix: "", title: "Tax Invoice", party: "customer", vat: true, fromInvoice: true },
    { key: "DeliveryNote", prefix: "DN", title: "Delivery Note", party: "customer", vat: false, qtyOnly: true },
    { key: "Receipt", prefix: "RCT", title: "Official Receipt", party: "customer", vat: false },
    { key: "CreditNote", prefix: "CN", title: "Credit Note", party: "customer", vat: true },
    { key: "PurchaseOrder", prefix: "PO", title: "Purchase Order", party: "supplier", vat: true },
    { key: "PaymentVoucher", prefix: "PV", title: "Payment Voucher", party: "supplier", vat: false }
  ];
  var STATUS_TONE = {
    Draft: "slate", "Pending approval": "amber", Approved: "cyan",
    Issued: "green", Rejected: "red", Cancelled: "slate"
  };
  var TYPE_TONE = {
    Quotation: "cyan", Proforma: "violet", TaxInvoice: "green", DeliveryNote: "amber",
    Receipt: "green", CreditNote: "red", PurchaseOrder: "violet", PaymentVoucher: "slate"
  };

  function typeDef(key) { return TYPES.find(function (t) { return t.key === key; }) || TYPES[0]; }
  function docs() { return C.coll("businessDocuments"); }
  function doc(id) { return C.byId("businessDocuments", id); }
  function sequences() { return C.coll("documentSequences"); }
  function settings() {
    return C.byId("documentSettings", "DOC-SETTINGS") || C.coll("documentSettings")[0];
  }
  function money(v) { return C.money(v); }
  function round(x) { return Math.round(Number(x) || 0); }
  function branchCode(branch) { return branch === "Muranga" ? "MUR" : "THK"; }
  function today() { return C.todayISO(); }

  function actor() {
    var role = S.ui.role;
    var emp = C.coll("employees").find(function (e) {
      if (role === "finance") return e.position === "Finance Manager";
      if (role === "director") return e.position === "Managing Director";
      if (role === "sales") return e.position === "Sales Manager";
      if (role === "operations") return e.position === "Production Manager";
      return false;
    });
    return { role: role, name: emp ? emp.fullName : role, id: emp ? emp.id : "" };
  }
  function canApprove() { return S.ui.role === "director" || S.ui.role === "finance"; }

  function branchInfo(branch) {
    var s = settings();
    if (s && s.branches) {
      var b = s.branches.find(function (x) { return x.branch === branch; });
      if (b) return b;
    }
    return {
      branch: branch || "Thika", address: "Thika Town", phone: "0722 000 111",
      email: "benykyms@gmail.com", website: "www.benykyms.com", kraPin: "A009168178G", bankName: "KCB",
      accountName: "Benykyms Printers Ltd", accountNo: "1102334455",
      paybill: "400200", till: "5123456"
    };
  }

  // ---------------------------------------------------------------- numbering
  function sequenceFor(typeKey, branch) {
    var def = typeDef(typeKey);
    if (!def.prefix) return null;
    var year = "2026";
    var code = branchCode(branch);
    var id = "SEQ-" + def.prefix + "-" + code + "-" + year;
    var seq = C.byId("documentSequences", id);
    if (!seq) {
      seq = { id: id, type: typeKey, prefix: def.prefix, branch: branch, year: year, nextNumber: 0, padding: 4 };
      sequences().push(seq);
    }
    return seq;
  }
  function takeNumber(typeKey, branch) {
    var seq = sequenceFor(typeKey, branch);
    seq.nextNumber += 1;
    return seq.prefix + "-" + branchCode(branch) + "-" + seq.year + "-" + String(seq.nextNumber).padStart(seq.padding, "0");
  }

  // ---------------------------------------------------------------- totals
  function totalFor(docObj) {
    var def = typeDef(docObj.type);
    var subtotal = (docObj.lines || []).reduce(function (s, l) { return s + round(l.amount); }, 0);
    var vat = def.vat ? round(subtotal * 0.16) : 0;
    return { subtotal: subtotal, vat: vat, total: subtotal + vat };
  }

  // ---------------------------------------------------------------- events / versions
  function event(documentId, type, payload) {
    C.coll("documentEvents").unshift({
      id: C.nextId("DEV", C.coll("documentEvents")),
      documentId: documentId, type: type, actorId: actor().id, actorRole: actor().role,
      actorName: actor().name, at: new Date().toISOString(), payload: payload || {}
    });
  }
  function snapshot(docObj, summary) {
    C.coll("documentVersions").unshift({
      id: C.nextId("DV", C.coll("documentVersions")),
      documentId: docObj.id, version: docObj.version || 1,
      snapshot: JSON.parse(JSON.stringify(docObj)),
      changeSummary: summary || "", createdBy: actor().name, createdAt: new Date().toISOString()
    });
  }

  // ---------------------------------------------------------------- lifecycle
  function createDoc(data) {
    var d = {
      id: C.nextId("DOC", docs()),
      type: data.type, number: "", branch: data.branch || "Thika",
      partyType: typeDef(data.type).party,
      partyId: data.partyId || "", partyName: data.partyName || "",
      partyPhone: data.partyPhone || "",
      date: data.date || today(), dueDate: data.dueDate || today(),
      reference: data.reference || "", invoiceId: data.invoiceId || "",
      lines: data.lines || [],
      subtotal: 0, vat: 0, total: 0,
      notes: data.notes || "", terms: data.terms || (settings() ? settings().terms : ""),
      status: "Draft", version: 1,
      createdBy: actor().name, createdByRole: actor().role, createdAt: new Date().toISOString(),
      approvedBy: "", approvedAt: "", issuedAt: "", cancelledBy: "", cancelledAt: "", cancelReason: "",
      parentId: data.parentId || ""
    };
    Object.assign(d, totalFor(d));
    docs().unshift(d);
    snapshot(d, "Created");
    event(d.id, "created", { type: d.type });
    C.persist();
    return d;
  }

  function saveDoc(id, data) {
    var d = doc(id);
    if (!d) throw new Error("Document not found.");
    if (d.status === "Issued" || d.status === "Cancelled") {
      throw new Error("Issued documents are locked. Create a revised version instead.");
    }
    if (data.lines) d.lines = data.lines;
    ["branch", "partyId", "partyName", "partyPhone", "date", "dueDate", "reference", "invoiceId", "notes", "terms"].forEach(function (k) {
      if (data[k] !== undefined) d[k] = data[k];
    });
    Object.assign(d, totalFor(d));
    d.version = (d.version || 1) + 1;
    snapshot(d, "Edited to version " + d.version);
    event(d.id, "edited", { version: d.version });
    C.persist();
  }

  function submitDoc(id) {
    var d = doc(id);
    if (!d) return;
    if (["Draft", "Rejected"].indexOf(d.status) === -1) throw new Error("Only drafts or rejected documents can be submitted.");
    if (!d.lines.length) throw new Error("Add at least one line.");
    if (!d.partyId) throw new Error("Choose a customer or supplier.");
    d.status = "Pending approval";
    d.submittedAt = new Date().toISOString();
    C.coll("documentApprovals").unshift({
      id: C.nextId("DA", C.coll("documentApprovals")),
      documentId: d.id, step: 1, role: "Finance",
      approverName: "", decision: "Pending", comment: "", decidedAt: ""
    });
    event(d.id, "submitted", {});
    C.persist();
  }

  function decideDoc(id, decision, comment) {
    var d = doc(id);
    if (!d) return;
    if (!(C.org ? C.org.canApproveDoc(d) : canApprove())) throw new Error("You do not have approval rights for this document.");
    if (d.createdByRole === S.ui.role && S.ui.role !== "director") {
      throw new Error("A second approver must sign this document.");
    }
    if (d.status !== "Pending approval") throw new Error("This document is not awaiting approval.");
    d.status = decision === "approved" ? "Approved" : "Rejected";
    d.approvedBy = actor().name;
    d.approvedAt = new Date().toISOString();
    d.approvalComment = comment || "";
    var appr = C.coll("documentApprovals").find(function (a) { return a.documentId === d.id && a.decision === "Pending"; });
    if (appr) {
      appr.decision = decision === "approved" ? "Approved" : "Rejected";
      appr.approverName = actor().name;
      appr.comment = comment || "";
      appr.decidedAt = new Date().toISOString();
    }
    event(d.id, decision, { comment: comment || "" });
    C.persist();
  }

  function issueDoc(id) {
    var d = doc(id);
    if (!d) return;
    if (d.status !== "Approved") throw new Error("Approve the document before issuing.");
    if (C.locks && C.locks.isLocked(d.date)) throw new Error("The period for this document is locked.");
    if (!(C.org ? C.org.canApproveDoc(d) : canApprove())) throw new Error("You do not have approval rights for this document.");
    if (d.type === "TaxInvoice") {
      var inv = d.invoiceId ? C.byId("invoices", d.invoiceId) : null;
      if (!inv) throw new Error("A tax invoice must be linked to a finance invoice.");
      d.number = inv.number;
      var clash = docs().find(function (x) { return x.id !== d.id && x.number === d.number && x.type === "TaxInvoice"; });
      if (clash) throw new Error("That tax invoice number is already in the studio.");
    } else {
      d.number = takeNumber(d.type, d.branch);
    }
    if (d.type === "CreditNote" && d.invoiceId) {
      var inv2 = C.byId("invoices", d.invoiceId);
      if (inv2 && d.total > inv2.balance + 1) throw new Error("Credit note cannot exceed the invoice balance of " + money(inv2.balance) + ".");
    }
    d.status = "Issued";
    d.issuedAt = new Date().toISOString();
    snapshot(d, "Issued as " + d.number);
    event(d.id, "issued", { number: d.number });
    C.persist();
    return d;
  }

  function cancelDoc(id, reason) {
    var d = doc(id);
    if (!d) return;
    if (d.status !== "Issued") throw new Error("Only issued documents can be cancelled.");
    if (!(C.org ? C.org.canApproveDoc(d) : canApprove())) throw new Error("You do not have approval rights for this document.");
    if (!reason || !reason.trim()) throw new Error("A cancellation reason is required.");
    d.status = "Cancelled";
    d.cancelledBy = actor().name;
    d.cancelledAt = new Date().toISOString();
    d.cancelReason = reason.trim();
    event(d.id, "cancelled", { reason: d.cancelReason });
    snapshot(d, "Cancelled: " + d.cancelReason);
    C.persist();
  }

  // ---------------------------------------------------------------- template
  var DOC_CSS = [
    "*{box-sizing:border-box}",
    "body{font-family:'DejaVu Sans',system-ui,'Segoe UI',Arial,sans-serif;color:#15203a;margin:0;padding:34px 40px;background:#fff}",
    ".doc{max-width:820px;margin:0 auto}",
    ".top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #053B87;padding-bottom:12px}",
    ".brand{display:flex;gap:12px;align-items:center}",
    ".brand img{width:58px;height:58px;border-radius:50%}",
    ".brand h1{font-size:17px;margin:0;color:#053B87;letter-spacing:.03em}",
    ".brand .line{font-size:10px;color:#5b6a80;line-height:1.5}",
    ".branch{text-align:right;font-size:10px;color:#5b6a80;line-height:1.55}",
    ".branch b{color:#053B87;font-size:11px}",
    ".titlebar{display:flex;justify-content:space-between;align-items:flex-start;margin-top:16px}",
    ".titlebar h2{font-size:22px;margin:0;color:#053B87;text-transform:uppercase;letter-spacing:.08em}",
    ".titlebar .num{font-size:12px;color:#FA5C3B;font-weight:700;margin-top:4px}",
    ".meta{border:1px solid #dbe3ef;border-radius:6px;padding:8px 10px;font-size:10px;min-width:240px}",
    ".meta div{display:flex;justify-content:space-between;gap:18px;padding:2px 0}",
    ".meta .k{color:#7a8aa3;text-transform:uppercase;letter-spacing:.06em;font-size:8.5px}",
    ".meta .v{font-weight:600;color:#15203a}",
    ".parties{display:flex;justify-content:space-between;gap:20px;margin-top:16px;font-size:11px}",
    ".parties .k{font-size:8.5px;text-transform:uppercase;letter-spacing:.08em;color:#7a8aa3}",
    ".parties .name{font-weight:700;color:#053B87;font-size:12px;margin-top:2px}",
    "table{width:100%;border-collapse:collapse;margin-top:14px;font-size:11.5px}",
    "th{background:#053B87;color:#fff;text-align:left;padding:7px 8px;font-size:9.5px;text-transform:uppercase;letter-spacing:.05em}",
    "th:last-child,td:last-child{text-align:right}",
    "th:nth-child(2),td:nth-child(2){text-align:right}",
    "th:nth-child(3),td:nth-child(3){text-align:right}",
    "td{padding:7px 8px;border-bottom:1px solid #e3e9f2;vertical-align:top}",
    ".totals{width:290px;margin-left:auto;margin-top:10px;font-size:11.5px}",
    ".totals div{display:flex;justify-content:space-between;padding:3px 0}",
    ".totals .grand{border-top:2px solid #FA5C3B;margin-top:5px;padding-top:7px;font-size:14px;font-weight:700;color:#FA5C3B}",
    ".notes{margin-top:18px;font-size:10.5px;color:#3c4b63;line-height:1.65;border-top:1px solid #e3e9f2;padding-top:10px}",
    ".notes h3{margin:0 0 5px;font-size:10px;text-transform:uppercase;letter-spacing:.07em;color:#053B87}",
    ".notes ul{margin:0;padding-left:16px}",
    ".pay{margin-top:14px;padding:10px 12px;border:1px solid #dbe3ef;border-radius:6px;font-size:10px;line-height:1.6}",
    ".pay h3{margin:0 0 4px;font-size:9px;text-transform:uppercase;letter-spacing:.07em;color:#053B87}",
    ".sign{display:flex;gap:36px;margin-top:34px;font-size:10px}",
    ".sign div{flex:1;border-top:1px solid #9aa8bd;padding-top:5px;color:#52617a}",
    ".foot{margin-top:24px;border-top:1px solid #e3e9f2;padding-top:7px;font-size:8.5px;color:#8595ad;display:flex;justify-content:space-between}",
    ".stamp{font-size:10px;letter-spacing:.18em;color:#FA5C3B;font-weight:700}",
    "@media print{body{padding:0}.doc{max-width:none}}"
  ].join("");

  function docHTML(d) {
    var def = typeDef(d.type);
    var b = branchInfo(d.branch);
    var logo = window.BENYKYMS_LOGO || "";
    var rows = (d.lines || []).map(function (l) {
      return "<tr><td>" + C.esc(l.description) + "</td><td>" +
        (def.qtyOnly ? "—" : money(l.unitPrice)) + "</td><td>" + (l.qty || 1) + "</td><td>" +
        (def.qtyOnly ? "—" : money(l.amount)) + "</td></tr>";
    }).join("");
    var notes = String(d.terms || (settings() ? settings().terms : ""))
      .split(/\.\s+/).map(function (x) { return x.trim(); }).filter(Boolean);
    var pay = '<div class="pay"><h3>Payment instructions</h3>' +
      "Bank: <b>" + C.esc(b.bankName) + "</b> · Account name: <b>" + C.esc(b.accountName) + "</b> · Account no: <b>" + C.esc(b.accountNo) + "</b><br>" +
      "M-Pesa Paybill: <b>" + C.esc(b.paybill) + "</b> · Till: <b>" + C.esc(b.till) + "</b> · Reference: <b>" + C.esc(d.number || "your name") + "</b>" +
      "</div>";
    return '<div class="doc">' +
      '<div class="top"><div class="brand">' + (logo ? '<img src="' + logo + '">' : "") +
      '<div><h1>BENYKYMS PRINTERS</h1><div class="line">' + C.esc(b.phone) + " · " + C.esc(b.email) +
      (b.website ? " · " + C.esc(b.website) : "") + "</div></div></div>" +
      '<div class="branch"><b>' + C.esc(b.branch) + " Branch</b><br>" + C.esc(b.address) +
      "<br>Tax ID: " + C.esc(b.kraPin) + "</div></div>" +
      '<div class="titlebar"><div><h2>' + C.esc(def.title) + '</h2><div class="num">' + C.esc(d.number || "DRAFT") + "</div></div>" +
      '<div class="meta">' +
        '<div><span class="k">Status</span><span class="v">' + C.esc(d.status) + "</span></div>" +
        '<div><span class="k">Date created</span><span class="v">' + C.dateFmt(d.date) + "</span></div>" +
        '<div><span class="k">' + (d.type === "Receipt" ? "Received" : "Due / expiry") + '</span><span class="v">' + C.dateFmt(d.dueDate) + "</span></div>" +
        '<div><span class="k">Total</span><span class="v">' + money(d.total) + "</span></div>" +
      "</div></div>" +
      '<div class="parties"><div><div class="k">' + (def.party === "supplier" ? "Supplier" : "Recipient") + '</div><div class="name">' +
      C.esc(d.partyName || "—") + '</div><div class="line">' + C.esc(d.partyPhone || "") + "</div></div>" +
      '<div style="text-align:right"><div class="k">Reference</div><div class="v">' + C.esc(d.reference || d.number || "—") + "</div></div></div>" +
      '<table><thead><tr><th>Item</th><th>Price</th><th>Qty</th><th>Total</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="4">No lines</td></tr>') + "</tbody></table>" +
      (def.qtyOnly ? "" : '<div class="totals"><div><span>Sub Total</span><span>' + money(d.subtotal) + "</span></div>" +
        (def.vat ? "<div><span>VAT 16%</span><span>" + money(d.vat) + "</span></div>" : "") +
        '<div class="grand"><span>Grand Total</span><span>' + money(d.total) + "</span></div></div>") +
      (notes.length ? '<div class="notes"><h3>' + C.esc(def.title) + " Notes</h3><ul>" +
        notes.map(function (n) { return "<li>" + C.esc(n) + ".</li>"; }).join("") + "</ul></div>" : "") +
      (d.notes ? '<div class="notes">' + C.esc(d.notes) + "</div>" : "") +
      (d.status === "Issued" || d.type === "Receipt" || d.type === "PaymentVoucher" ? pay : "") +
      '<div class="sign"><div>Prepared by · ' + C.esc(d.createdBy || "") + "</div><div>Approved by · " + C.esc(d.approvedBy || "") + "</div><div>Received by</div></div>" +
      '<div class="foot"><span>Benykyms Printers · ' + C.esc(b.branch) + "</span><span>" + C.esc(d.number || "Draft") + "</span></div>" +
      "</div>";
  }

  function printDoc(d) {
    var w = window.open("", "_blank", "width=900,height=1100");
    if (!w) { C.toast("Allow pop-ups to print or save as PDF.", "error"); return; }
    w.document.write('<!doctype html><html><head><title>' + C.esc(typeDef(d.type).title + " " + (d.number || "DRAFT")) +
      "</title><style>" + DOC_CSS + "</style></head><body>" + docHTML(d) + "</body></html>");
    w.document.close();
    setTimeout(function () { w.print(); }, 350);
  }

  // ---------------------------------------------------------------- seed
  function seedSettings() {
    if (C.coll("documentSettings").length) return;
    C.coll("documentSettings").push({
      id: "DOC-SETTINGS",
      branches: [
        { branch: "Thika", address: "Thika Branch", phone: "0723930299 / 0725868016",
          email: "benykyms@gmail.com", website: "www.benykyms.com", kraPin: "A009168178G",
          bankName: "KCB", accountName: "Benykyms Printers", accountNo: "1102334455",
          paybill: "400200", till: "5123456" },
        { branch: "Muranga", address: "P.O Box 315-10200, Muranga",
          phone: "0707699240 / 0722470274 / 0725868016", email: "benykyms@gmail.com",
          website: "www.benykyms.com", kraPin: "A009168178G",
          bankName: "Equity", accountName: "Benykyms Printers", accountNo: "0170293344",
          paybill: "400200", till: "5123457" }
      ],
      terms: "Production will commence upon artwork approval and confirmation of the order. Payment terms: 60% deposit, with the balance payable upon completion and delivery."
    });
  }

  function seedDocuments() {
    if (window.REAL_DATA || docs().length) return;
    var customers = C.coll("customers");
    var suppliers = C.coll("suppliers");
    var products = C.coll("products");
    var invoices = C.fin.invoices();
    var payments = C.fin.payments();
    var make = function (type, party, status, lines, date, extra) {
      var d = createDoc(Object.assign({
        type: type, branch: (party && party.branch) || "Thika",
        partyId: party ? party.id : "", partyName: party ? party.name : "",
        partyPhone: party ? party.phone : "",
        date: date, dueDate: date, lines: lines
      }, extra || {}));
      d.status = "Draft";
      d.number = "";
      if (status === "Issued" || status === "Approved" || status === "Pending approval") {
        d.status = "Pending approval";
        C.coll("documentApprovals").unshift({
          id: C.nextId("DA", C.coll("documentApprovals")), documentId: d.id, step: 1, role: "Finance",
          approverName: "", decision: "Pending", comment: "", decidedAt: ""
        });
      }
      if (status === "Issued" || status === "Approved") {
        d.status = "Approved";
        d.approvedBy = "Finance Manager";
        d.approvedAt = new Date().toISOString();
        var appr = C.coll("documentApprovals").find(function (a) { return a.documentId === d.id; });
        if (appr) { appr.decision = "Approved"; appr.approverName = "Finance Manager"; appr.comment = "Approved"; appr.decidedAt = new Date().toISOString(); }
        if (status === "Issued") {
          try { issueDoc(d.id); } catch (e) { console.warn("seed issue", d.type, e.message); }
        }
      }
      if (status === "Rejected") {
        d.status = "Rejected";
        d.approvedBy = "Finance Manager";
        d.approvalComment = "Please revise the quantities.";
      }
      return d;
    };

    var cust = function (i) { return customers[i % customers.length]; };
    var line = function (desc, qty, price) { return { description: desc, qty: qty, unitPrice: price, amount: qty * price }; };

    // quotations
    make("Quotation", cust(0), "Issued", [line("Campus signage package", 1, 623999)], "2026-10-06", { reference: "Cascade campus" });
    make("Quotation", cust(1), "Pending approval", [line("Sacco branch branding", 1, 240000)], "2026-10-28");
    make("Quotation", cust(2), "Draft", [line("Vehicle branding", 1, 180000)], "2026-11-12");
    make("Quotation", cust(3), "Approved", [line("Forecourt signage", 1, 140000)], "2026-11-05");
    make("Quotation", cust(4), "Rejected", [line("Shop fascia", 1, 95000)], "2026-11-08");

    // proforma
    make("Proforma", cust(5), "Issued", [line("Resort menus and room signage", 1, 111724)], "2026-10-18");
    make("Proforma", cust(6), "Pending approval", [line("Civic signage", 1, 108000)], "2026-11-15");

    // tax invoices from finance invoices
    invoices.filter(function (i) { return i.journalId; }).slice(0, 6).forEach(function (inv, i) {
      var c = C.coll("customers").find(function (x) { return x.id === inv.customerId; });
      var d = createDoc({
        type: "TaxInvoice", branch: inv.branch, partyId: inv.customerId, partyName: inv.customerName,
        partyPhone: c ? c.phone : "", date: inv.date, dueDate: inv.dueDate,
        invoiceId: inv.id, reference: inv.number,
        lines: inv.lines.map(function (l) { return { description: l.description, qty: l.qty || 1, unitPrice: l.unitPrice, amount: l.amount }; })
      });
      d.status = "Approved";
      d.approvedBy = "Finance Manager";
      d.approvedAt = new Date().toISOString();
      C.coll("documentApprovals").unshift({
        id: C.nextId("DA", C.coll("documentApprovals")), documentId: d.id, step: 1, role: "Finance",
        approverName: "Finance Manager", decision: "Approved", comment: "Approved", decidedAt: new Date().toISOString()
      });
      try { issueDoc(d.id); } catch (e) { console.warn("seed tax invoice", e.message); }
    });

    // delivery notes
    invoices.filter(function (i) { return i.journalId; }).slice(6, 10).forEach(function (inv) {
      var c = C.coll("customers").find(function (x) { return x.id === inv.customerId; });
      var d = createDoc({
        type: "DeliveryNote", branch: inv.branch, partyId: inv.customerId, partyName: inv.customerName,
        partyPhone: c ? c.phone : "", date: inv.date, dueDate: inv.date, invoiceId: inv.id, reference: inv.number,
        lines: inv.lines.map(function (l) { return { description: l.description, qty: l.qty || 1, unitPrice: 0, amount: 0 }; })
      });
      d.status = "Approved"; d.approvedBy = "Finance Manager";
      try { issueDoc(d.id); } catch (e) { console.warn("seed delivery", e.message); }
    });

    // receipts
    payments.filter(function (p) { return p.type === "Receipt"; }).slice(0, 5).forEach(function (pmt) {
      var c = C.coll("customers").find(function (x) { return x.id === pmt.partyId; });
      var inv = (pmt.allocations || [])[0] ? C.byId("invoices", pmt.allocations[0].docId) : null;
      var d = createDoc({
        type: "Receipt", branch: c ? c.branch : "Thika", partyId: pmt.partyId, partyName: pmt.partyName,
        partyPhone: c ? c.phone : "", date: pmt.date, dueDate: pmt.date, invoiceId: inv ? inv.id : "",
        reference: pmt.reference || pmt.number,
        lines: [line("Payment received · " + (inv ? inv.number : pmt.number), 1, pmt.amount)]
      });
      d.status = "Approved"; d.approvedBy = "Finance Manager";
      try { issueDoc(d.id); } catch (e) { console.warn("seed receipt", e.message); }
    });

    // credit notes
    var creditInv = invoices.filter(function (i) { return i.journalId && i.balance > 10000; })[0];
    if (creditInv) {
      var cc = C.coll("customers").find(function (x) { return x.id === creditInv.customerId; });
      make("CreditNote", cc, "Issued", [line("Colour reprint credit", 1, 12000)], "2026-11-10", { invoiceId: creditInv.id, reference: creditInv.number });
    }

    // purchase orders
    suppliers.slice(0, 3).forEach(function (sup, i) {
      make("PurchaseOrder", sup, i === 0 ? "Issued" : (i === 1 ? "Pending approval" : "Draft"),
        [line(i === 0 ? "Vinyl and media stock" : "Acrylic sheets and consumables", 1, 180000 + i * 40000)],
        "2026-11-" + String(6 + i * 4).padStart(2, "0"), { reference: "Stock replenishment" });
    });

    // payment vouchers
    suppliers.slice(3, 6).forEach(function (sup, i) {
      make("PaymentVoucher", sup, i === 0 ? "Issued" : "Pending approval",
        [line("Supplier payment", 1, 60000 + i * 25000)],
        "2026-11-" + String(9 + i * 3).padStart(2, "0"), { reference: "Payment run" });
    });

    C.persist();
  }

  function migrate() {
    seedSettings();
    seedDocuments();
  }
  window.__EBMS_MIGRATIONS__ = window.__EBMS_MIGRATIONS__ || [];
  window.__EBMS_MIGRATIONS__.push(function () { migrate(); });

  // ---------------------------------------------------------------- page
  S.view.docStudio = S.view.docStudio || { tab: "All", q: "", status: "" };
  var V = S.view.docStudio;

  function filtered() {
    var rows = docs().slice();
    if (V.tab === "Pending approval") rows = rows.filter(function (d) { return d.status === "Pending approval"; });
    else if (V.tab !== "All") rows = rows.filter(function (d) { return d.type === V.tab; });
    if (V.status) rows = rows.filter(function (d) { return d.status === V.status; });
    if (V.q) {
      var q = V.q.toLowerCase();
      rows = rows.filter(function (d) {
        return [d.number, d.partyName, d.reference, d.type].join(" ").toLowerCase().indexOf(q) !== -1;
      });
    }
    return rows.sort(function (a, b) { return (b.date + b.id).localeCompare(a.date + a.id); });
  }

  C.pages["doc-studio"] = {
    render: function () {
      var rows = filtered();
      var pending = docs().filter(function (d) { return d.status === "Pending approval"; });
      var issued = docs().filter(function (d) { return d.status === "Issued"; });
      var issuedValue = issued.reduce(function (s, d) { return s + d.total; }, 0);
      var tabs = ["All", "Pending approval"].concat(TYPES.map(function (t) { return t.key; }));

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">Documents</div><div class="kpi-value">' + docs().length + '</div><div class="kpi-foot">all types</div></div>' +
          '<div class="kpi ' + (pending.length ? "c-yellow" : "c-ok") + '"><div class="kpi-label">Pending approval</div><div class="kpi-value">' + pending.length + "</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Issued</div><div class="kpi-value">' + issued.length + '</div><div class="kpi-foot">' + money(issuedValue) + "</div></div>" +
          '<div class="kpi c-info"><div class="kpi-label">Drafts</div><div class="kpi-value">' + docs().filter(function (d) { return d.status === "Draft"; }).length + "</div></div>" +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<div class="segmented">' + tabs.map(function (t) {
            return '<button class="' + (V.tab === t ? "active" : "") + '" data-action="docTab" data-tab="' + t + '">' +
              (t === "Pending approval" ? "Approvals · " + pending.length : t) + "</button>";
          }).join("") + "</div>" +
        "</div>" +
        '<div class="filter-bar">' +
          '<input class="input search" id="docSearch" data-input="docQ" placeholder="Search number, party, reference…" value="' + C.esc(V.q) + '">' +
          '<select class="select" data-change="docStatus">' + C.ui.options(["Draft", "Pending approval", "Approved", "Issued", "Rejected", "Cancelled"], V.status, "All statuses") + "</select>" +
          '<span class="spacer"></span><span class="filter-count"><b>' + rows.length + "</b> documents</span>" +
          '<button class="btn sm" data-action="docSettings">' + C.icon("edit") + "Details</button>" +
          '<button class="btn sm" data-action="docExport">' + C.icon("download") + "CSV</button>" +
          '<button class="btn sm primary" data-action="docNew">' + C.icon("plus") + "New document</button>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 460px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Number</th><th>Type</th><th>Party</th><th>Date</th><th class=\"num\">Total</th><th>Status</th><th></th></tr></thead><tbody>" +
        (rows.length ? rows.map(function (d) {
          return '<tr class="clickable" data-action="docOpen" data-id="' + d.id + '">' +
            '<td class="mono tiny">' + C.esc(d.number || "DRAFT") + "</td>" +
            '<td><span class="badge ' + (TYPE_TONE[d.type] || "slate") + '">' + C.esc(typeDef(d.type).title) + "</span></td>" +
            '<td class="truncate" style="max-width:220px">' + C.esc(d.partyName || "—") + "</td>" +
            '<td class="tiny nowrap">' + C.dateFmt(d.date) + "</td>" +
            '<td class="num">' + (d.total ? money(d.total) : "—") + "</td>" +
            "<td>" + badge(d.status) + "</td>" +
            '<td class="actions"><button class="btn sm ghost" data-action="docOpen" data-id="' + d.id + '">Open</button></td></tr>';
        }).join("") : '<tr><td colspan="7">' + C.ui.empty("fileText", "No documents match", "Create a quotation, tax invoice or delivery note.") + "</td></tr>") +
        "</tbody></table></div></div></div>";
    }
  };

  function badge(status) {
    return '<span class="badge ' + (STATUS_TONE[status] || "slate") + '">' + C.esc(status) + "</span>";
  }

  C.actions.docTab = function (d) { V.tab = d.tab; C.render(); };
  C.inputs.docQ = C.debounce(function (d, el) { V.q = el.value; C.render(); }, 170);
  C.changes.docStatus = function (d, el) { V.status = el.value; C.render(); };

  // ---------------------------------------------------------------- drawer
  C.actions.docOpen = function (d) { openDoc(d.id); };

  function openDoc(id) {
    var d = doc(id);
    if (!d) return;
    var def = typeDef(d.type);
    var approvals = C.coll("documentApprovals").filter(function (a) { return a.documentId === d.id; });
    var versions = C.coll("documentVersions").filter(function (v) { return v.documentId === d.id; }).slice(0, 6);
    var actions = "";
    if (d.status === "Draft" || d.status === "Rejected") {
      actions += '<button class="btn sm" data-action="docEdit" data-id="' + d.id + '">Edit</button>' +
        '<button class="btn sm primary" data-action="docSubmit" data-id="' + d.id + '">Submit for approval</button>';
    }
    if (d.status === "Pending approval" && canApprove()) {
      actions += '<button class="btn sm" data-action="docDecision" data-id="' + d.id + '" data-decision="rejected">Reject</button>' +
        '<button class="btn sm primary" data-action="docDecision" data-id="' + d.id + '" data-decision="approved">Approve</button>';
    }
    if (d.status === "Approved" && canApprove()) {
      actions += '<button class="btn sm primary" data-action="docIssue" data-id="' + d.id + '">Issue document</button>';
    }
    if (d.status === "Issued") {
      actions += '<button class="btn sm" data-action="docPrint" data-id="' + d.id + '">Print / PDF</button>' +
        '<button class="btn sm" data-action="docWhatsapp" data-id="' + d.id + '">WhatsApp</button>' +
        '<button class="btn sm" data-action="docEmail" data-id="' + d.id + '">Email</button>';
    }
    if (d.status === "Issued" && canApprove()) {
      actions += '<button class="btn sm danger" data-action="docCancel" data-id="' + d.id + '">Cancel</button>';
    }

    C.openLayer('<aside class="drawer" role="dialog" aria-modal="true" aria-label="Document">' +
      '<div class="drawer-head"><div style="min-width:0;flex:1">' +
        '<div class="row" style="gap:6px;margin-bottom:6px;flex-wrap:wrap">' + badge(d.status) +
        '<span class="badge ' + (TYPE_TONE[d.type] || "slate") + '">' + C.esc(def.title) + "</span>" +
        '<span class="badge muted">' + C.esc(d.number || "DRAFT") + "</span></div>" +
        "<h2>" + C.esc(d.partyName || "—") + "</h2>" +
        '<div class="sub">' + C.dateFmt(d.date) + " · " + C.esc(d.branch) + (d.reference ? " · " + C.esc(d.reference) : "") + "</div></div>" +
        '<button class="icon-btn" data-action="closeLayer">' + C.icon("x") + "</button></div>" +
      '<div class="drawer-body">' +
        '<div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">' +
          '<div class="kpi"><div class="kpi-label">Subtotal</div><div class="kpi-value" style="font-size:18px">' + money(d.subtotal) + "</div></div>" +
          '<div class="kpi"><div class="kpi-label">VAT</div><div class="kpi-value" style="font-size:18px">' + money(d.vat) + "</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Total</div><div class="kpi-value" style="font-size:18px">' + money(d.total) + "</div></div>" +
        "</div>" +
        '<div class="section-title" style="margin-top:20px">Lines</div>' +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Amount</th></tr></thead><tbody>' +
        (d.lines || []).map(function (l) {
          return "<tr><td>" + C.esc(l.description) + '</td><td class="num">' + (l.qty || 1) +
            '</td><td class="num">' + (def.qtyOnly ? "—" : money(l.unitPrice)) + '</td><td class="num">' + (def.qtyOnly ? "—" : money(l.amount)) + "</td></tr>";
        }).join("") + "</tbody></table></div>" +
        (d.notes ? '<div class="hint" style="margin-top:12px">' + C.esc(d.notes) + "</div>" : "") +
        (d.cancelReason ? '<div class="callout warn" style="margin-top:12px">' + C.icon("alert") + "<div>Cancelled: " + C.esc(d.cancelReason) + "</div></div>" : "") +
        '<div class="section-title" style="margin-top:20px">Approval history</div>' +
        (approvals.length ? approvals.map(function (a) {
          return '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px;border-bottom:1px solid var(--border-soft)">' +
            '<span class="muted">' + C.esc(a.role) + " · " + C.esc(a.approverName || "pending") + "</span>" +
            '<span class="badge ' + (a.decision === "Approved" ? "green" : a.decision === "Rejected" ? "red" : "amber") + '">' + C.esc(a.decision) + "</span></div>";
        }).join("") : '<div class="hint">Not submitted yet.</div>') +
        '<div class="section-title" style="margin-top:20px">Version history</div>' +
        (versions.length ? versions.map(function (v) {
          return '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12px">' +
            '<span class="muted">v' + v.version + " · " + C.esc(v.changeSummary || "") + "</span>" +
            '<span class="tiny faint">' + C.timeAgo(v.createdAt) + "</span></div>";
        }).join("") : '<div class="hint">No versions yet.</div>') +
      "</div>" +
      '<div class="drawer-foot">' + actions + '<div class="spacer"></div><button class="btn primary sm" data-action="closeLayer">Done</button></div>' +
      "</aside>");
  }

  // ---------------------------------------------------------------- editor
  C.actions.docNew = function () { openEditor(null); };
  C.actions.docEdit = function (d) { var row = doc(d.id); if (row) { C.closeLayer(); openEditor(row); } };

  function openEditor(existing) {
    var isNew = !existing;
    var data = existing ? JSON.parse(JSON.stringify(existing)) : {
      type: "Quotation", branch: "Thika", partyId: "", partyName: "", partyPhone: "",
      date: today(), dueDate: today(), reference: "", invoiceId: "", notes: "",
      terms: settings() ? settings().terms : "",
      lines: [{ description: "", qty: 1, unitPrice: 0, amount: 0 }]
    };
    var customers = C.coll("customers");
    var suppliers = C.coll("suppliers");
    var products = C.coll("products");
    var invoices = C.fin.invoices().filter(function (i) { return i.journalId && i.status !== "Void"; });

    C.openLayer('<div class="modal wide" role="dialog" aria-modal="true" aria-label="Document editor">' +
      '<div class="modal-head"><div><h2>' + (isNew ? "New document" : "Edit " + (data.number || "draft")) + "</h2>" +
        "<p>Numbering, approval and versioning are handled when you issue.</p></div>" +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body"><div class="form-grid">' +
        '<div class="field"><span>Type</span><select class="select" id="docType"' + (isNew ? "" : " disabled") + ">" +
          TYPES.map(function (t) { return '<option value="' + t.key + '"' + (t.key === data.type ? " selected" : "") + ">" + t.title + "</option>"; }).join("") +
        "</select></div>" +
        '<div class="field"><span>Branch</span><select class="select" id="docBranch">' +
          ['<option' + (data.branch === "Thika" ? " selected" : "") + ">Thika</option>",
           '<option' + (data.branch === "Muranga" ? " selected" : "") + ">Muranga</option>"].join("") + "</select></div>" +
        '<div class="field full"><span>Customer / supplier</span><select class="select" id="docParty"></select></div>' +
        '<div class="field"><span>Date</span><input class="input" type="date" id="docDate" value="' + data.date + '"></div>' +
        '<div class="field"><span>Due / valid until</span><input class="input" type="date" id="docDue" value="' + data.dueDate + '"></div>' +
        '<div class="field"><span>Linked invoice (tax invoice, delivery, receipt, credit)</span><select class="select" id="docInvoice">' +
          '<option value="">None</option>' + invoices.map(function (i) {
            return '<option value="' + i.id + '"' + (i.id === data.invoiceId ? " selected" : "") + ">" + C.esc(i.number) + " · " + C.esc(i.customerName) + " · " + money(i.total) + "</option>";
          }).join("") + "</select></div>" +
        '<div class="field"><span>Reference</span><input class="input" id="docRef" value="' + C.esc(data.reference || "") + '"></div>' +
      "</div>" +
      '<div class="section-title" style="margin-top:16px">Lines</div>' +
      '<div class="table-wrap"><table class="data"><thead><tr><th>Description</th><th style="width:80px">Qty</th><th style="width:130px">Unit price</th><th class="num">Amount</th><th></th></tr></thead><tbody id="docLines"></tbody></table></div>' +
      '<div class="row wrap" style="margin-top:10px">' +
      '<select class="select" id="docProduct" style="width:auto;max-width:360px"><option value="">Add from catalogue…</option>' +
      products.map(function (p) { return '<option value="' + p.id + '">' + C.esc(p.name) + " · " + C.money(p.salesPrice) + "</option>"; }).join("") + "</select>" +
      '<button class="btn sm" id="docProductAdd">Add product</button>' +
      '<button class="btn sm" id="docAdd">' + C.icon("plus") + "Add line</button>" +
      '<div class="spacer"></div><div id="docTotals" style="font-size:12.5px"></div></div>' +
      '<div class="field" style="margin-top:12px"><span>Notes</span><input class="input" id="docNotes" value="' + C.esc(data.notes || "") + '"></div>' +
      '<div class="field" style="margin-top:10px"><span>Terms</span><input class="input" id="docTerms" value="' + C.esc(data.terms || "") + '"></div>' +
      "</div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn" id="docSaveDraft">Save draft</button>' +
        '<button class="btn primary" id="docSaveSubmit">Save &amp; submit</button></div></div>');

    var typeEl = document.getElementById("docType");
    var partyEl = document.getElementById("docParty");
    var host = document.getElementById("docLines");
    var state = data.lines.slice();

    function fillParties() {
      var def = typeDef(typeEl.value);
      var list = def.party === "supplier" ? suppliers : customers;
      partyEl.innerHTML = list.map(function (p) {
        return '<option value="' + p.id + '"' + (p.id === data.partyId ? " selected" : "") + ">" + C.esc(p.name) + "</option>";
      }).join("");
      if (!data.partyId && list[0]) data.partyId = list[0].id;
    }
    function def() { return typeDef(typeEl.value); }
    function render() {
      host.innerHTML = state.map(function (l, i) {
        return '<tr data-row="' + i + '" data-product="' + (l.productId || "") + '">' +
          '<td><input class="input" data-f="description" value="' + C.esc(l.description) + '"></td>' +
          '<td><input class="input" data-f="qty" type="number" min="1" step="1" value="' + (l.qty || 1) + '"></td>' +
          '<td><input class="input" data-f="unitPrice" type="number" min="0" step="1" value="' + (l.unitPrice || 0) + '"' + (def().qtyOnly ? " disabled" : "") + "></td>" +
          '<td class="num" data-amount>' + (def().qtyOnly ? "—" : money(l.amount)) + "</td>" +
          '<td><button class="icon-btn plain" data-remove="' + i + '">' + C.icon("x") + "</button></td></tr>";
      }).join("");
      sync();
    }
    function sync() {
      state = [].map.call(host.querySelectorAll("tr[data-row]"), function (tr) {
        var qty = Number(tr.querySelector('[data-f="qty"]').value) || 0;
        var price = Number(tr.querySelector('[data-f="unitPrice"]').value) || 0;
        return {
          description: tr.querySelector('[data-f="description"]').value,
          qty: qty, unitPrice: price,
          amount: def().qtyOnly ? 0 : Math.round(qty * price),
          productId: tr.getAttribute("data-product") || ""
        };
      });
      state.forEach(function (l, i) {
        var cell = host.querySelector('tr[data-row="' + i + '"] [data-amount]');
        if (cell && !def().qtyOnly) cell.textContent = money(l.amount);
      });
      var subtotal = state.reduce(function (s, l) { return s + l.amount; }, 0);
      var vat = def().vat ? Math.round(subtotal * 0.16) : 0;
      document.getElementById("docTotals").innerHTML = def().qtyOnly
        ? "Quantities only · no values on a delivery note"
        : "Subtotal <b>" + money(subtotal) + "</b> · VAT <b>" + money(vat) + "</b> · Total <b>" + money(subtotal + vat) + "</b>";
      return { subtotal: subtotal, vat: vat, total: subtotal + vat };
    }
    host.addEventListener("input", sync);
    host.addEventListener("click", function (e) {
      var b = e.target.closest("[data-remove]");
      if (!b) return;
      state.splice(Number(b.getAttribute("data-remove")), 1);
      if (!state.length) state.push({ description: "", qty: 1, unitPrice: 0, amount: 0 });
      render();
    });
    document.getElementById("docAdd").addEventListener("click", function () {
      sync();
      state.push({ description: "", qty: 1, unitPrice: 0, amount: 0 });
      render();
    });
    document.getElementById("docProductAdd").addEventListener("click", function () {
      var sel = document.getElementById("docProduct");
      var p = C.byId("products", sel.value);
      if (!p) { C.toast("Choose a catalogue item first.", "error"); return; }
      sync();
      var price = def().qtyOnly ? 0 : (p.salesPrice || 0);
      state.push({ description: p.name, qty: 1, unitPrice: price, amount: price, productId: p.id });
      sel.value = "";
      render();
    });
    typeEl.addEventListener("change", function () { fillParties(); render(); });
    document.getElementById("docInvoice").addEventListener("change", function (e) {
      var inv = C.byId("invoices", e.target.value);
      if (!inv) return;
      data.invoiceId = inv.id;
      data.partyId = inv.customerId;
      fillParties();
      partyEl.value = inv.customerId;
      state = inv.lines.map(function (l) {
        return { description: l.description, qty: l.qty || 1, unitPrice: l.unitPrice, amount: l.amount };
      });
      document.getElementById("docRef").value = inv.number;
      document.getElementById("docDue").value = inv.dueDate;
      render();
    });

    function collect() {
      var totals = sync();
      var party = partyEl.options[partyEl.selectedIndex];
      return {
        type: typeEl.value,
        branch: document.getElementById("docBranch").value,
        partyId: partyEl.value,
        partyName: party ? party.text : "",
        partyPhone: (C.byId(typeDef(typeEl.value).party === "supplier" ? "suppliers" : "customers", partyEl.value) || {}).phone || "",
        date: document.getElementById("docDate").value,
        dueDate: document.getElementById("docDue").value,
        reference: document.getElementById("docRef").value,
        invoiceId: document.getElementById("docInvoice").value,
        notes: document.getElementById("docNotes").value,
        terms: document.getElementById("docTerms").value,
        lines: state.filter(function (l) { return l.description && (def().qtyOnly ? l.qty > 0 : l.amount > 0); })
      };
    }

    function save(submit) {
      var payload = collect();
      if (!payload.partyId) { C.toast("Choose a customer or supplier.", "error"); return; }
      if (!payload.lines.length) { C.toast("Add at least one line.", "error"); return; }
      try {
        var d;
        if (isNew) {
          d = createDoc(payload);
        } else {
          saveDoc(existing.id, payload);
          d = doc(existing.id);
        }
        if (submit) submitDoc(d.id);
        C.closeLayer(); C.render();
        C.toast(submit ? "Submitted for approval." : "Draft saved.");
        setTimeout(function () { openDoc(d.id); }, 120);
      } catch (err) { C.toast(err.message, "error"); }
    }
    document.getElementById("docSaveDraft").addEventListener("click", function () { save(false); });
    document.getElementById("docSaveSubmit").addEventListener("click", function () { save(true); });

    fillParties();
    if (data.partyId) partyEl.value = data.partyId;
    render();
  }

  // ---------------------------------------------------------------- lifecycle actions
  C.actions.docSubmit = function (d) {
    try { submitDoc(d.id); C.closeLayer(); C.render(); C.toast("Submitted for approval."); }
    catch (e) { C.toast(e.message, "error"); }
  };
  C.actions.docIssue = function (d) {
    try { var docObj = issueDoc(d.id); C.closeLayer(); C.render(); openDoc(d.id); C.toast("Issued as " + docObj.number + "."); }
    catch (e) { C.toast(e.message, "error"); }
  };
  C.actions.docDecision = function (d) {
    var decision = d.decision;
    C.openLayer('<div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><div><h2>' +
      (decision === "approved" ? "Approve document" : "Reject document") + "</h2><p>Comment is recorded in the audit trail.</p></div></div>" +
      '<div class="modal-body"><div class="field"><span>Comment</span><textarea class="textarea" id="decisionComment" placeholder="Optional for approval, required for rejection"></textarea></div></div>' +
      '<div class="modal-foot"><button class="btn" id="decisionCancel">Cancel</button>' +
      '<button class="btn ' + (decision === "approved" ? "primary" : "danger") + '" id="decisionSave">' +
      (decision === "approved" ? "Approve" : "Reject") + "</button></div></div>");
    document.getElementById("decisionCancel").addEventListener("click", C.closeLayer);
    document.getElementById("decisionSave").addEventListener("click", function () {
      var comment = document.getElementById("decisionComment").value;
      if (decision === "rejected" && !comment.trim()) { C.toast("A rejection comment is required.", "error"); return; }
      try {
        decideDoc(d.id, decision, comment);
        C.closeLayer(); C.render(); openDoc(d.id);
        C.toast(decision === "approved" ? "Document approved." : "Document rejected.");
      } catch (e) { C.toast(e.message, "error"); }
    });
  };
  C.actions.docCancel = function (d) {
    C.openLayer('<div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><div><h2>Cancel document</h2>' +
      "<p>The number is retained and the cancellation is audited.</p></div></div>" +
      '<div class="modal-body"><div class="field"><span>Reason</span><textarea class="textarea" id="cancelReason" placeholder="Why is this document cancelled?"></textarea></div></div>' +
      '<div class="modal-foot"><button class="btn" id="cancelNo">Keep document</button>' +
      '<button class="btn danger" id="cancelYes">Cancel document</button></div></div>');
    document.getElementById("cancelNo").addEventListener("click", C.closeLayer);
    document.getElementById("cancelYes").addEventListener("click", function () {
      try {
        cancelDoc(d.id, document.getElementById("cancelReason").value);
        C.closeLayer(); C.render(); openDoc(d.id);
        C.toast("Document cancelled.");
      } catch (e) { C.toast(e.message, "error"); }
    });
  };
  C.actions.docPrint = function (d) { var row = doc(d.id); if (row) printDoc(row); };
  C.actions.docWhatsapp = function (d) {
    var row = doc(d.id);
    if (!row) return;
    var phone = String(row.partyPhone || "").replace(/\D/g, "");
    if (phone.charAt(0) === "0") phone = "254" + phone.slice(1);
    var text = "Hello " + row.partyName + ", " + typeDef(row.type).title + " " + (row.number || "") +
      " from Benykyms Printers for KES " + row.total.toLocaleString() + ". " + (row.terms || "");
    window.open("https://wa.me/" + phone + "?text=" + encodeURIComponent(text), "_blank");
  };
  C.actions.docEmail = function (d) {
    var row = doc(d.id);
    if (!row) return;
    var subject = typeDef(row.type).title + " " + (row.number || "");
    var body = "Dear " + row.partyName + ",\n\nPlease find " + typeDef(row.type).title.toLowerCase() + " " + (row.number || "") +
      " for KES " + row.total.toLocaleString() + ".\n\n" + (row.terms || "") + "\n\nBenykyms Printers Ltd";
    window.location.href = "mailto:?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  };

  // ---------------------------------------------------------------- settings
  C.actions.docSettings = function () {
    var s = settings() || { branches: [], terms: "" };
    funkySettings(s);
  };
  function funkySettings(s) {
    var b = s.branches && s.branches[0] ? s.branches[0] : branchInfo("Thika");
    var b2 = s.branches && s.branches[1] ? s.branches[1] : branchInfo("Muranga");
    function fields(x, prefix) {
      return '<div class="section-title">' + (prefix === "thika" ? "Thika branch" : "Muranga branch") + "</div>" +
        '<div class="form-grid">' +
        ["address:Address", "phone:Phone", "email:Email", "kraPin:KRA PIN", "bankName:Bank", "accountName:Account name", "accountNo:Account number", "paybill:M-Pesa paybill", "till:M-Pesa till"].map(function (f) {
          var k = f.split(":")[0];
          return '<div class="field"><span>' + f.split(":")[1] + '</span><input class="input" data-b="' + prefix + '" data-k="' + k + '" value="' + C.esc(x[k] || "") + '"></div>';
        }).join("") + "</div>";
    }
    C.openLayer('<div class="modal wide" role="dialog" aria-modal="true"><div class="modal-head"><div><h2>Document details</h2>' +
      "<p>Shown on every quotation, invoice, receipt and voucher.</p></div></div>" +
      '<div class="modal-body">' + fields(b, "thika") + fields(b2, "muranga") +
      '<div class="field" style="margin-top:14px"><span>Default terms</span><textarea class="textarea" id="docTermsDefault">' + C.esc(s.terms || "") + "</textarea></div></div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
      '<button class="btn primary" id="docSettingsSave">Save details</button></div></div>');
    document.getElementById("docSettingsSave").addEventListener("click", function () {
      var out = C.byId("documentSettings", "DOC-SETTINGS") || C.coll("documentSettings")[0];
      if (!out) { out = { id: "DOC-SETTINGS", branches: [] }; C.coll("documentSettings").push(out); }
      out.branches = [b, b2].map(function (base, i) {
        var prefix = i === 0 ? "thika" : "muranga";
        var copy = Object.assign({}, base, { branch: i === 0 ? "Thika" : "Muranga" });
        document.querySelectorAll('[data-b="' + prefix + '"]').forEach(function (el) {
          copy[el.getAttribute("data-k")] = el.value;
        });
        return copy;
      });
      out.terms = document.getElementById("docTermsDefault").value;
      C.persist(); C.closeLayer();
      C.toast("Document details saved.");
    });
  }

  // ---------------------------------------------------------------- export
  C.actions.docExport = function () {
    C.download("benykyms-documents.csv", C.toCSV(docs(), [
      { key: "number", label: "Number" }, { key: "type", label: "Type" },
      { key: "partyName", label: "Party" }, { key: "date", label: "Date" },
      { key: "subtotal", label: "Subtotal" }, { key: "vat", label: "VAT" },
      { key: "total", label: "Total" }, { key: "status", label: "Status" }
    ]), "text/csv;charset=utf-8");
    C.toast("Documents exported.");
  };

  C.doc = {
    types: TYPES, create: createDoc, save: saveDoc, submit: submitDoc,
    decide: decideDoc, issue: issueDoc, cancel: cancelDoc,
    render: docHTML, print: printDoc, settings: settings, css: DOC_CSS
  };
})();
