/* ==========================================================================
   Benykyms EBMS — stock core
   Per-store quantities, weighted-average valuation, receipts/issues/transfers,
   adjustments, stock takes and the postings into the same general ledger.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state;

  function coll(k) { return C.coll(k); }
  function round(x) { return Math.round(Number(x) || 0); }
  function items() { return coll("stockItems"); }
  function stores() { return coll("stockStores"); }
  function movements() { return coll("stockMovements"); }
  function takes() { return coll("stockTakes"); }
  function item(id) { return C.byId("stockItems", id); }
  function store(id) { return C.byId("stockStores", id); }
  function storeName(id) { var s = store(id); return s ? s.name : "—"; }

  function sortedMovements() {
    return movements().slice().sort(function (a, b) {
      return (a.date + a.id).localeCompare(b.date + b.id);
    });
  }

  // ---------------------------------------------------------------- valuation
  // Replays movements. Opening quantities are valued at the item's current cost
  // so that entering costs later immediately values the opening stock.
  function book() {
    var map = {};
    function row(id) {
      if (!map[id]) map[id] = { itemId: id, qty: 0, value: 0, byStore: {} };
      return map[id];
    }
    sortedMovements().forEach(function (m) {
      var r = row(m.itemId);
      var it = item(m.itemId);
      var qty = Number(m.qty) || 0;
      var value = Number(m.value) || 0;
      if (m.type === "Opening") {
        value = round(qty * (Number(it && it.unitCost) || 0));
      }
      if (m.type === "Transfer") {
        var from = r.byStore[m.storeId] || 0;
        r.byStore[m.storeId] = from - qty;
        r.byStore[m.toStoreId] = (r.byStore[m.toStoreId] || 0) + qty;
        return;
      }
      if (m.type === "Issue") {
        r.qty -= qty;
        r.value -= value;
        r.byStore[m.storeId] = (r.byStore[m.storeId] || 0) - qty;
        return;
      }
      // Opening, Receipt, Return, Adjustment
      r.qty += qty;
      r.value += value;
      r.byStore[m.storeId] = (r.byStore[m.storeId] || 0) + qty;
    });
    return map;
  }

  function qtyOf(itemId) { var b = book()[itemId]; return b ? b.qty : 0; }
  function valueOf(itemId) { var b = book()[itemId]; return b ? b.value : 0; }
  function avgCost(itemId) {
    var it = item(itemId);
    var b = book()[itemId];
    if (b && b.qty > 0) return Math.round(b.value / b.qty);
    return it ? Number(it.unitCost) || 0 : 0;
  }
  function qtyAt(itemId, storeId) {
    var b = book()[itemId];
    return b ? Math.round(b.byStore[storeId] || 0) : 0;
  }
  function stockValue() {
    var b = book();
    return Object.keys(b).reduce(function (s, k) { return s + b[k].value; }, 0);
  }
  function totalUnits() {
    var b = book();
    return Object.keys(b).reduce(function (s, k) { return s + b[k].qty; }, 0);
  }
  function lowStock() {
    var b = book();
    return items().filter(function (it) {
      return it.active !== false && (b[it.id] ? b[it.id].qty : 0) <= (it.reorderLevel || 0);
    });
  }
  function costsPending() {
    return items().filter(function (it) { return !(Number(it.unitCost) > 0); }).length;
  }
  function byCategory() {
    var map = {};
    items().forEach(function (it) {
      var g = map[it.category] || (map[it.category] = { key: it.category, items: 0, qty: 0, value: 0 });
      g.items++;
      g.qty += qtyOf(it.id);
      g.value += valueOf(it.id);
    });
    return Object.keys(map).map(function (k) { return map[k]; })
      .sort(function (a, b) { return b.value - a.value || b.qty - a.qty; });
  }

  // ---------------------------------------------------------------- postings
  function movementId() {
    return C.nextId("SM", movements());
  }

  function addMovement(m) {
    var mm = Object.assign({
      id: movementId(), date: C.todayISO(), type: "Receipt", itemId: "",
      storeId: "ST-MAIN", toStoreId: "", qty: 0, unitCost: 0, value: 0,
      reference: "", billId: "", projectId: "", departmentId: "",
      journalId: "", note: "", createdAt: C.todayISO()
    }, m);
    movements().push(mm);
    return mm;
  }

  function postReceipt(o) {
    if (!C.fin) throw new Error("Finance module is not available.");
    var lines = (o.lines || []).filter(function (l) { return l.itemId && Number(l.qty) > 0; });
    if (!lines.length) throw new Error("Add at least one item line.");
    var supplier = C.byId("suppliers", o.supplierId);
    if (!supplier) throw new Error("Choose a supplier.");
    var subtotal = lines.reduce(function (s, l) { return s + round(l.qty * l.unitCost); }, 0);
    if (!subtotal) throw new Error("Enter unit costs so the receipt can post.");
    var bill = {
      id: C.nextId("BIL", C.fin.bills()),
      number: C.nextId("BILL-2026", C.fin.bills()),
      supplierId: supplier.id,
      supplierName: supplier.name,
      date: o.date || C.todayISO(),
      dueDate: o.dueDate || C.todayISO(),
      lines: lines.map(function (l) {
        var it = item(l.itemId);
        return {
          description: "Stock receipt · " + (it ? it.name : l.itemId),
          qty: Number(l.qty),
          unitCost: round(l.unitCost),
          amount: round(l.qty * l.unitCost),
          accountId: C.fin.accByCode("1200").id,
          vatRate: 16
        };
      }),
      subtotal: subtotal,
      vat: round(subtotal * 0.16),
      total: subtotal + round(subtotal * 0.16),
      paid: 0,
      balance: subtotal + round(subtotal * 0.16),
      status: "Draft",
      branch: store(o.storeId) ? store(o.storeId).branch : "Thika",
      journalId: "",
      notes: o.reference || "Stock receipt",
      createdAt: C.todayISO()
    };
    C.fin.bills().unshift(bill);
    C.fin.postBill(bill);
    lines.forEach(function (l) {
      var it = item(l.itemId);
      if (it) {
        it.unitCost = round(l.unitCost);
        it.costPending = false;
      }
      addMovement({
        date: bill.date, type: "Receipt", itemId: l.itemId, storeId: o.storeId || "ST-MAIN",
        qty: Number(l.qty), unitCost: round(l.unitCost), value: round(l.qty * l.unitCost),
        reference: o.reference || bill.number, billId: bill.id, journalId: bill.journalId,
        note: "Received from " + supplier.name
      });
    });
    C.persist();
    return bill;
  }

  function postIssue(o) {
    var it = item(o.itemId);
    if (!it) throw new Error("Choose an item.");
    var qty = Number(o.qty) || 0;
    if (qty <= 0) throw new Error("Enter a quantity.");
    var available = qtyAt(o.itemId, o.storeId || "ST-MAIN");
    if (qty > available) throw new Error("Only " + available + " " + it.unit + " available in that store.");
    var cost = round(qty * avgCost(o.itemId));
    var mv = addMovement({
      date: o.date || C.todayISO(), type: "Issue", itemId: o.itemId,
      storeId: o.storeId || "ST-MAIN", qty: qty, unitCost: avgCost(o.itemId), value: cost,
      reference: o.reference || "", projectId: o.projectId || "", departmentId: o.departmentId || "",
      note: o.note || "Issued"
    });
    if (cost > 0) {
      var je = C.fin.postJE({
        date: mv.date, memo: "Stock issue · " + it.name + (o.projectId ? " · " + o.projectId : ""),
        source: "stock-issue", sourceId: mv.id,
        lines: [
          { accountId: C.fin.accByCode("5000").id, debit: cost, description: it.name, projectId: o.projectId || "", departmentId: o.departmentId || "" },
          { accountId: C.fin.accByCode("1200").id, credit: cost, description: "Inventory issued" }
        ]
      });
      mv.journalId = je.id;
    }
    C.persist();
    return mv;
  }

  function postTransfer(o) {
    var it = item(o.itemId);
    if (!it) throw new Error("Choose an item.");
    var qty = Number(o.qty) || 0;
    if (qty <= 0) throw new Error("Enter a quantity.");
    if (!o.fromStoreId || !o.toStoreId || o.fromStoreId === o.toStoreId) throw new Error("Choose two different stores.");
    if (qty > qtyAt(o.itemId, o.fromStoreId)) throw new Error("Not enough stock in the source store.");
    var mv = addMovement({
      date: o.date || C.todayISO(), type: "Transfer", itemId: o.itemId,
      storeId: o.fromStoreId, toStoreId: o.toStoreId, qty: qty,
      unitCost: avgCost(o.itemId), value: 0, reference: o.reference || "",
      note: "Transfer " + storeName(o.fromStoreId) + " → " + storeName(o.toStoreId)
    });
    C.persist();
    return mv;
  }

  function postAdjustment(o) {
    var it = item(o.itemId);
    if (!it) throw new Error("Choose an item.");
    var delta = Math.round(Number(o.delta) || 0);
    if (!delta) throw new Error("Enter a positive or negative quantity.");
    var unit = avgCost(o.itemId);
    var value = round(delta * unit);
    var mv = addMovement({
      date: o.date || C.todayISO(), type: "Adjustment", itemId: o.itemId,
      storeId: o.storeId || "ST-MAIN", qty: delta, unitCost: unit, value: value,
      reference: o.reason || "Stock adjustment", note: o.reason || "Adjustment"
    });
    if (value !== 0) {
      var debitInv = value > 0;
      var je = C.fin.postJE({
        date: mv.date, memo: "Stock adjustment · " + it.name + " · " + (o.reason || ""),
        source: "stock-adjustment", sourceId: mv.id,
        lines: debitInv
          ? [{ accountId: C.fin.accByCode("1200").id, debit: value, description: "Stock found" },
             { accountId: C.fin.accByCode("5000").id, credit: value, description: "Stock adjustment" }]
          : [{ accountId: C.fin.accByCode("5000").id, debit: -value, description: "Stock shrinkage" },
             { accountId: C.fin.accByCode("1200").id, credit: -value, description: "Stock adjustment" }]
      });
      mv.journalId = je.id;
    }
    C.persist();
    return mv;
  }

  // ---------------------------------------------------------------- stock take
  function newTake(storeId) {
    var b = book();
    var lines = items().filter(function (it) { return it.active !== false && qtyAt(it.id, storeId) !== 0; })
      .map(function (it) {
        var system = qtyAt(it.id, storeId);
        return { itemId: it.id, systemQty: system, countedQty: system, variance: 0 };
      });
    var take = {
      id: C.nextId("STK", takes()),
      reference: "ST-" + C.todayISO().replace(/-/g, "") + "-" + String(takes().length + 1).padStart(2, "0"),
      date: C.todayISO(), storeId: storeId, status: "Draft",
      lines: lines, journalId: "", note: "", createdAt: C.todayISO()
    };
    takes().unshift(take);
    C.persist();
    return take;
  }

  function updateTakeLine(takeId, itemId, counted) {
    var t = C.byId("stockTakes", takeId);
    if (!t) return;
    var line = t.lines.find(function (l) { return l.itemId === itemId; });
    if (!line) return;
    line.countedQty = Math.round(Number(counted) || 0);
    line.variance = line.countedQty - line.systemQty;
    C.persist();
  }

  function postTake(takeId) {
    var t = C.byId("stockTakes", takeId);
    if (!t) throw new Error("Stock take not found.");
    if (t.status === "Posted") throw new Error("This stock take has already been posted.");
    var variances = t.lines.filter(function (l) { return l.variance !== 0; });
    var netValue = 0;
    variances.forEach(function (l) {
      var unit = avgCost(l.itemId);
      var value = round(l.variance * unit);
      netValue += value;
      addMovement({
        date: t.date, type: "Adjustment", itemId: l.itemId, storeId: t.storeId,
        qty: l.variance, unitCost: unit, value: value,
        reference: t.reference, note: "Stock take variance"
      });
    });
    if (netValue !== 0 && C.fin) {
      var debitInv = netValue > 0;
      var je = C.fin.postJE({
        date: t.date, memo: "Stock take variance · " + t.reference,
        source: "stock-take", sourceId: t.id,
        lines: debitInv
          ? [{ accountId: C.fin.accByCode("1200").id, debit: netValue, description: "Stock take surplus" },
             { accountId: C.fin.accByCode("5000").id, credit: netValue, description: "Stock take surplus" }]
          : [{ accountId: C.fin.accByCode("5000").id, debit: -netValue, description: "Stock take shortage" },
             { accountId: C.fin.accByCode("1200").id, credit: -netValue, description: "Stock take shortage" }]
      });
      t.journalId = je.id;
    }
    t.status = "Posted";
    t.postedAt = C.todayISO();
    C.persist();
    return { variances: variances.length, value: netValue };
  }

  // ---------------------------------------------------------------- valuation
  function alignOpeningValue() {
    if (!C.fin) throw new Error("Finance module is not available.");
    var pending = costsPending();
    if (pending > 0) {
      throw new Error("Set unit costs for all " + pending + " items first, so the valuation is complete.");
    }
    var gl = C.fin.balanceOf(C.fin.accByCode("1200").id);
    var value = stockValue();
    var diff = value - gl;
    if (Math.abs(diff) <= 1) return { diff: 0 };
    var je = C.fin.postJE({
      date: C.todayISO(),
      memo: "Align inventory ledger to itemised stock value",
      source: "stock-opening", sourceId: "ALIGN",
      lines: diff > 0
        ? [{ accountId: C.fin.accByCode("1200").id, debit: diff, description: "Opening stock revaluation" },
           { accountId: C.fin.accByCode("3100").id, credit: diff, description: "Opening stock revaluation" }]
        : [{ accountId: C.fin.accByCode("3100").id, debit: -diff, description: "Opening stock revaluation" },
           { accountId: C.fin.accByCode("1200").id, credit: -diff, description: "Opening stock revaluation" }]
    });
    C.persist();
    return { diff: diff, journalId: je.id };
  }

  function setCosts(text) {
    var updated = 0;
    String(text || "").split(/\r?\n/).forEach(function (line) {
      if (!line.trim()) return;
      var parts = line.split(/[,\t|]/);
      if (parts.length < 2) return;
      var key = parts[0].trim().toLowerCase();
      var cost = Math.round(Number(parts[1]) || 0);
      if (!key || cost <= 0) return;
      var it = items().find(function (x) {
        return (x.sku || "").toLowerCase() === key || (x.name || "").toLowerCase() === key;
      });
      if (!it) return;
      it.unitCost = cost;
      it.costPending = false;
      updated++;
    });
    C.persist();
    return updated;
  }

  var STOCK = {
    items: items, stores: stores, movements: movements, takes: takes,
    item: item, store: store, storeName: storeName,
    book: book, qtyOf: qtyOf, valueOf: valueOf, avgCost: avgCost, qtyAt: qtyAt,
    stockValue: stockValue, totalUnits: totalUnits, lowStock: lowStock,
    costsPending: costsPending, byCategory: byCategory,
    postReceipt: postReceipt, postIssue: postIssue, postTransfer: postTransfer,
    postAdjustment: postAdjustment, newTake: newTake, updateTakeLine: updateTakeLine,
    postTake: postTake, alignOpeningValue: alignOpeningValue, setCosts: setCosts,
    addMovement: addMovement, movementId: movementId
  };
  C.stock = STOCK;
})();
