/* ==========================================================================
   Benykyms EBMS — stock pages
   Overview, item master, movements, stock take and stock reports.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state, STK = C.stock;
  var UI = C.ui;

  S.view.stock = S.view.stock || {
    q: "", category: "", lowOnly: false, page: 1,
    mv: { q: "", type: "", page: 1 },
    takeId: "", reportTab: "valuation"
  };
  var V = S.view.stock;

  function money(v) { return C.money(v); }
  function items() { return STK.items(); }
  function categories() {
    return C.uniq(items().map(function (i) { return i.category; })).sort();
  }
  function itemOptions(selected) {
    return items().slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (it) {
      return '<option value="' + it.id + '"' + (it.id === selected ? " selected" : "") + ">" +
        C.esc(it.name) + " · " + it.sku + "</option>";
    }).join("");
  }
  function storeOptions(selected) {
    return STK.stores().map(function (s) {
      return '<option value="' + s.id + '"' + (s.id === selected ? " selected" : "") + ">" + C.esc(s.name) + "</option>";
    }).join("");
  }
  function projectOptions(selected) {
    return '<option value="">No project</option>' + C.coll("projects").map(function (p) {
      return '<option value="' + p.id + '"' + (p.id === selected ? " selected" : "") + ">" + C.esc(p.name) + "</option>";
    }).join("");
  }
  function deptOptions(selected) {
    return '<option value="">No department</option>' + C.coll("departments").map(function (d) {
      return '<option value="' + d.id + '"' + (d.id === selected ? " selected" : "") + ">" + C.esc(d.name) + "</option>";
    }).join("");
  }
  function filteredItems() {
    var rows = items().slice();
    if (V.category) rows = rows.filter(function (i) { return i.category === V.category; });
    if (V.lowOnly) rows = rows.filter(function (i) { return STK.qtyOf(i.id) <= (i.reorderLevel || 0); });
    if (V.q) {
      var q = V.q.toLowerCase();
      rows = rows.filter(function (i) {
        return (i.name + " " + i.sku + " " + i.category).toLowerCase().indexOf(q) !== -1;
      });
    }
    return rows.sort(function (a, b) { return a.name.localeCompare(b.name); });
  }

  // ================================================================ OVERVIEW
  C.pages.stock = {
    render: function () {
      var value = STK.stockValue();
      var units = STK.totalUnits();
      var low = STK.lowStock();
      var pending = STK.costsPending();
      var cats = STK.byCategory();
      var recent = STK.movements().slice().sort(function (a, b) { return (b.date + b.id).localeCompare(a.date + a.id); }).slice(0, 8);
      var gl = C.fin ? C.fin.balanceOf(C.fin.accByCode("1200").id) : 0;

      return '<div class="stack">' +
        (pending ? '<div class="callout warn">' + C.icon("alertTriangle") +
          "<div><b>" + pending + " items have no cost yet.</b> Quantities came from your stocktake; add unit costs to value the stock and post it to the ledger." +
          '<div class="row" style="gap:8px;margin-top:8px"><button class="btn sm primary" data-action="stkSetCosts">Set costs</button>' +
          '<button class="btn sm" data-action="stkAlign">Align inventory ledger</button></div></div></div>' : "") +

        '<div class="kpi-grid">' +
          kpi("Stock value", money(value), "", "weighted average cost") +
          kpi("Items", C.num(items().length), "c-info", C.num(units) + " units on hand") +
          kpi("Low stock", C.num(low.length), low.length ? "c-danger" : "c-ok", "at or below reorder level") +
          kpi("Inventory GL", money(gl), Math.abs(gl - value) <= 1 ? "c-ok" : "c-yellow", Math.abs(gl - value) <= 1 ? "reconciled" : "difference " + money(value - gl)) +
        "</div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Stock value by category</h3><p>Where the money sits</p></div></div>' +
            '<div class="card-body">' + (value ? C.charts.barList(cats.map(function (c) {
              return { label: c.key, value: c.value, display: money(c.value), sub: c.items + " items", color: "#2F7FD1" };
            })) : C.ui.empty("box", "No costs captured yet", "Set item costs to see valuation by category.")) + "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Reorder now</h3><p>' + low.length + " items at or below reorder</p></div>" +
            '<div class="right"><button class="btn sm ghost" data-action="stkTab" data-tab="reorder">All ' + C.icon("arrowRight") + "</button></div></div>" +
            '<div class="card-body tight">' + (low.length ? low.slice(0, 8).map(function (it) {
              return '<button class="row" data-action="stkOpenItem" data-id="' + it.id + '" style="width:100%;text-align:left;background:transparent;border:0;cursor:pointer;padding:7px 8px;border-radius:8px">' +
                '<span class="flag-dot high"></span><span style="min-width:0;flex:1"><span class="truncate" style="display:block;font-size:12.5px;color:var(--text)">' +
                C.esc(it.name) + '</span><span class="tiny muted">' + STK.qtyOf(it.id) + " " + C.esc(it.unit) + " · reorder at " + (it.reorderLevel || 0) + "</span></span></button>";
            }).join("") : C.ui.empty("check", "Nothing below reorder")) + "</div></div>" +
        "</div>" +

        '<div class="card"><div class="card-head"><div><h3>Recent movements</h3><p>Receipts, issues, transfers and adjustments</p></div>' +
          '<div class="right"><button class="btn sm" data-action="stkReceive">' + C.icon("plus") + "Receive</button>" +
          '<button class="btn sm" data-action="stkIssue">Issue</button></div></div>' +
          '<div class="card-body flush"><div class="table-wrap"><table class="data"><thead><tr>' +
          '<th>Date</th><th>Type</th><th>Item</th><th>Store</th><th class="num">Qty</th><th class="num">Value</th><th>Reference</th></tr></thead><tbody>' +
          (recent.length ? recent.map(function (m) {
            var it = STK.item(m.itemId) || {};
            return "<tr><td class=\"tiny nowrap\">" + C.dateFmt(m.date) + '</td><td><span class="badge ' +
              ({ Receipt: "green", Issue: "amber", Transfer: "cyan", Adjustment: "violet", Opening: "slate" }[m.type] || "slate") + '">' +
              C.esc(m.type) + '</span></td><td class="truncate" style="max-width:260px">' + C.esc(it.name || "—") +
              '</td><td class="tiny muted">' + C.esc(STK.storeName(m.storeId)) + '</td><td class="num">' + m.qty +
              '</td><td class="num">' + (m.value ? money(m.value) : '<span class="faint">—</span>') +
              '</td><td class="mono tiny">' + C.esc(m.reference || "—") + "</td></tr>";
          }).join("") : '<tr><td colspan="7">' + C.ui.empty("box", "No movements yet") + "</td></tr>") +
          "</tbody></table></div></div></div>" +
        "</div>";
    }
  };

  function kpi(label, value, tone, foot) {
    return '<div class="kpi ' + (tone || "") + '"><div class="kpi-label">' + C.esc(label) + "</div>" +
      '<div class="kpi-value" style="font-size:22px">' + value + "</div>" +
      '<div class="kpi-foot">' + C.esc(foot || "") + "</div></div>";
  }

  // ================================================================ ITEMS
  C.engine.define({
    key: "stockItems", collection: "stockItems", title: "Stock items", singular: "Item", page: false,
    idPrefix: "ITM", titleField: "name",
    fields: [
      { key: "name", label: "Item", type: "text", required: true, search: true, full: true },
      { key: "sku", label: "SKU", type: "text", search: true },
      { key: "category", label: "Category", type: "select", options: ["Apparel", "Merchandise", "Print media", "Inks & toner", "Inks & spares", "Spares & consumables", "Embroidery", "Workshop spares"] },
      { key: "unit", label: "Unit", type: "select", options: ["pcs", "roll", "rolls", "box", "pack", "litre", "set"] },
      { key: "unitCost", label: "Unit cost", type: "money" },
      { key: "reorderLevel", label: "Reorder level", type: "number" },
      { key: "reorderQty", label: "Reorder quantity", type: "number" },
      { key: "supplierId", label: "Supplier", type: "ref", ref: "suppliers", refDisplay: function (s) { return s.name; } },
      { key: "active", label: "Active", type: "bool" },
      { key: "notes", label: "Notes", type: "textarea", hideInTable: true }
    ],
    defaultSort: "name", filters: ["category"]
  });

  C.pages["stock-items"] = {
    render: function () {
      var rows = filteredItems();
      var size = 25, pages = Math.max(1, Math.ceil(rows.length / size));
      V.page = C.clamp(V.page, 1, pages);
      var page = rows.slice((V.page - 1) * size, V.page * size);
      var totalValue = rows.reduce(function (s, i) { return s + STK.valueOf(i.id); }, 0);

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          kpi("Items listed", C.num(rows.length), "", "matching filters") +
          kpi("On hand", C.num(rows.reduce(function (s, i) { return s + STK.qtyOf(i.id); }, 0)), "c-info", "units") +
          kpi("Value", money(totalValue), "c-ok", "at weighted average") +
          kpi("Missing cost", C.num(rows.filter(function (i) { return !(i.unitCost > 0); }).length), "c-yellow", "cannot be valued") +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="stkSearch" data-input="stkQ" placeholder="Search item, SKU, category…" value="' + C.esc(V.q) + '">' +
          '<select class="select" data-change="stkCategory">' + C.ui.options(categories(), V.category, "All categories") + "</select>" +
          '<label class="row" style="gap:6px;font-size:12px;color:var(--muted);cursor:pointer"><input type="checkbox" data-change="stkLow"' + (V.lowOnly ? " checked" : "") + "> Low stock only</label>" +
          '<span class="spacer"></span><span class="filter-count"><b>' + rows.length + "</b> items</span>" +
          '<button class="btn sm" data-action="stkSetCosts">Costs</button>' +
          '<button class="btn sm" data-action="stkExportItems">' + C.icon("download") + "CSV</button>" +
          '<button class="btn sm primary" data-action="stkAddItem">' + C.icon("plus") + "Item</button>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 440px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Item</th><th>Category</th><th class=\"num\">On hand</th><th class=\"num\">Cost</th><th class=\"num\">Value</th>" +
          '<th class="num">Reorder</th><th>Status</th></tr></thead><tbody>' +
        (page.length ? page.map(function (it) {
          var qty = STK.qtyOf(it.id), val = STK.valueOf(it.id), low = qty <= (it.reorderLevel || 0);
          return '<tr class="clickable" data-action="stkOpenItem" data-id="' + it.id + '">' +
            '<td><div class="cell-main truncate" style="max-width:250px">' + C.esc(it.name) + '</div><div class="cell-sub mono">' + C.esc(it.sku) + "</div></td>" +
            '<td class="tiny muted">' + C.esc(it.category) + "</td>" +
            '<td class="num">' + qty + " " + C.esc(it.unit) + "</td>" +
            '<td class="num">' + (it.unitCost > 0 ? money(it.unitCost) : '<span class="badge amber">no cost</span>') + "</td>" +
            '<td class="num">' + (val ? money(val) : '<span class="faint">—</span>') + "</td>" +
            '<td class="num tiny">' + (it.reorderLevel || 0) + "</td>" +
            "<td>" + (low ? '<span class="badge red">Low</span>' : '<span class="badge green">OK</span>') + "</td></tr>";
        }).join("") : '<tr><td colspan="7">' + C.ui.empty("box", "No items match") + "</td></tr>") +
        "</tbody></table></div>" + C.ui.pager(rows.length, V.page, size, "stkPage") + "</div></div>";
    }
  };

  C.inputs.stkQ = C.debounce(function (d, el) { V.q = el.value; V.page = 1; C.render(); }, 170);
  C.changes.stkCategory = function (d, el) { V.category = el.value; V.page = 1; C.render(); };
  C.changes.stkLow = function (d, el) { V.lowOnly = el.checked; V.page = 1; C.render(); };
  C.actions.stkPage = function (d) { V.page = Number(d.page); C.render(); };
  C.actions.stkAddItem = function () {
    C.engine.openModal(C.engine.entities.stockItems, null, {
      category: "Merchandise", unit: "pcs", unitCost: 0, reorderLevel: 1, reorderQty: 1, active: true
    });
  };
  C.actions.stkOpenItem = function (d) { openItem(d.id); };
  C.actions.stkExportItems = function () {
    var rows = filteredItems().map(function (it) {
      return {
        sku: it.sku, name: it.name, category: it.category, unit: it.unit,
        onHand: STK.qtyOf(it.id), unitCost: it.unitCost, value: STK.valueOf(it.id),
        reorderLevel: it.reorderLevel
      };
    });
    C.download("benykyms-stock-items.csv", C.toCSV(rows, [
      { key: "sku", label: "SKU" }, { key: "name", label: "Item" }, { key: "category", label: "Category" },
      { key: "unit", label: "Unit" }, { key: "onHand", label: "On hand" }, { key: "unitCost", label: "Unit cost" },
      { key: "value", label: "Value" }, { key: "reorderLevel", label: "Reorder level" }
    ]), "text/csv;charset=utf-8");
    C.toast("Stock items exported.");
  };

  function openItem(id) {
    var it = STK.item(id);
    if (!it) return;
    var b = STK.book()[id] || { qty: 0, value: 0, byStore: {} };
    var mvs = STK.movements().filter(function (m) { return m.itemId === id; })
      .sort(function (a, b2) { return (b2.date + b2.id).localeCompare(a.date + a.id); }).slice(0, 12);
    var storesHtml = STK.stores().map(function (s) {
      return '<div class="row" style="justify-content:space-between;padding:3px 0;font-size:12.5px">' +
        '<span class="muted">' + C.esc(s.name) + '</span><b class="num">' + Math.round(b.byStore[s.id] || 0) + " " + C.esc(it.unit) + "</b></div>";
    }).join("");

    C.openLayer('<aside class="drawer" role="dialog" aria-modal="true" aria-label="Stock item">' +
      '<div class="drawer-head"><div style="min-width:0;flex:1">' +
        '<div class="row" style="gap:6px;margin-bottom:6px;flex-wrap:wrap">' +
        '<span class="badge ' + (b.qty <= (it.reorderLevel || 0) ? "red" : "green") + '">' +
        (b.qty <= (it.reorderLevel || 0) ? "Low stock" : "In stock") + '</span><span class="badge muted">' + C.esc(it.sku) + "</span></div>" +
        '<h2 class="truncate">' + C.esc(it.name) + '</h2><div class="sub">' + C.esc(it.category) + " · " + C.esc(it.unit) + "</div></div>" +
        '<button class="icon-btn" data-action="closeLayer">' + C.icon("x") + "</button></div>" +
      '<div class="drawer-body">' +
        '<div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">' +
          '<div class="kpi"><div class="kpi-label">On hand</div><div class="kpi-value" style="font-size:19px">' + b.qty + "</div></div>" +
          '<div class="kpi"><div class="kpi-label">Unit cost</div><div class="kpi-value" style="font-size:19px">' + (it.unitCost ? money(it.unitCost) : "—") + "</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Value</div><div class="kpi-value" style="font-size:19px">' + money(b.value) + "</div></div>" +
        "</div>" +
        '<div class="detail-grid" style="margin-top:16px">' +
          '<div class="detail"><span class="k">Reorder level</span><span class="v">' + (it.reorderLevel || 0) + "</span></div>" +
          '<div class="detail"><span class="k">Reorder quantity</span><span class="v">' + (it.reorderQty || 0) + "</span></div>" +
          '<div class="detail"><span class="k">Supplier</span><span class="v">' + C.esc((C.byId("suppliers", it.supplierId) || {}).name || "—") + "</span></div>" +
          '<div class="detail"><span class="k">Average cost</span><span class="v">' + money(STK.avgCost(id)) + "</span></div>" +
        "</div>" +
        '<div class="section-title" style="margin-top:20px">By store</div>' + storesHtml +
        '<div class="section-title" style="margin-top:20px">Recent movements</div>' +
        (mvs.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Date</th><th>Type</th><th class="num">Qty</th><th>Ref</th></tr></thead><tbody>' +
          mvs.map(function (m) {
            return "<tr><td class=\"tiny\">" + C.dateFmt(m.date) + "</td><td>" + C.esc(m.type) +
              '</td><td class="num">' + m.qty + '</td><td class="tiny muted mono">' + C.esc(m.reference || "—") + "</td></tr>";
          }).join("") + "</tbody></table></div>" : '<div class="hint">No movements.</div>') +
      "</div>" +
      '<div class="drawer-foot">' +
        '<button class="btn sm" data-action="stkEditItem" data-id="' + id + '">' + C.icon("edit") + "Edit</button>" +
        '<div class="spacer"></div>' +
        '<button class="btn sm" data-action="stkIssue" data-item="' + id + '">Issue</button>' +
        '<button class="btn primary sm" data-action="stkReceive" data-item="' + id + '">Receive</button>' +
      "</div></aside>");
  }

  C.actions.stkEditItem = function (d) {
    var it = STK.item(d.id);
    if (it) { C.closeLayer(); C.engine.openModal(C.engine.entities.stockItems, it); }
  };

  // ================================================================ MOVEMENTS
  C.pages["stock-movements"] = {
    render: function () {
      var v = V.mv;
      var rows = STK.movements().slice();
      if (v.type) rows = rows.filter(function (m) { return m.type === v.type; });
      if (v.q) {
        var q = v.q.toLowerCase();
        rows = rows.filter(function (m) {
          var it = STK.item(m.itemId);
          return ((it ? it.name : "") + " " + m.reference + " " + m.note + " " + m.projectId).toLowerCase().indexOf(q) !== -1;
        });
      }
      rows.sort(function (a, b) { return (b.date + b.id).localeCompare(a.date + a.id); });
      var size = 25, pages = Math.max(1, Math.ceil(rows.length / size));
      v.page = C.clamp(v.page, 1, pages);
      var page = rows.slice((v.page - 1) * size, v.page * size);
      var inQty = rows.filter(function (m) { return m.qty > 0 && m.type !== "Transfer"; }).reduce(function (s, m) { return s + m.qty; }, 0);
      var outQty = rows.filter(function (m) { return m.qty > 0 && (m.type === "Issue" || m.type === "Transfer"); }).reduce(function (s, m) { return s + m.qty; }, 0);

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          kpi("Movements", C.num(rows.length), "", "in the selected filter") +
          kpi("Units in", C.num(inQty), "c-ok", "receipts, returns, opening") +
          kpi("Units out", C.num(outQty), "c-yellow", "issues and transfers") +
          kpi("Stock value", money(STK.stockValue()), "c-info", "current itemised value") +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="mvSearch" data-input="stkMvQ" placeholder="Search item or reference…" value="' + C.esc(v.q) + '">' +
          '<select class="select" data-change="stkMvType">' + C.ui.options(["Receipt", "Issue", "Transfer", "Adjustment", "Opening"], v.type, "All types") + "</select>" +
          '<span class="spacer"></span>' +
          '<button class="btn sm" data-action="stkTransfer">Transfer</button>' +
          '<button class="btn sm" data-action="stkAdjust">Adjust</button>' +
          '<button class="btn sm" data-action="stkIssue">Issue</button>' +
          '<button class="btn sm primary" data-action="stkReceive">' + C.icon("plus") + "Receive</button>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 440px);overflow-y-auto"><table class="data"><thead><tr>' +
          '<th>Date</th><th>Type</th><th>Item</th><th>Store</th><th class="num">Qty</th><th class="num">Value</th><th>Reference</th><th>Project</th></tr></thead><tbody>' +
        (page.length ? page.map(function (m) {
          var it = STK.item(m.itemId) || {};
          return "<tr><td class=\"tiny nowrap\">" + C.dateFmt(m.date) + '</td><td><span class="badge ' +
            ({ Receipt: "green", Issue: "amber", Transfer: "cyan", Adjustment: "violet", Opening: "slate" }[m.type] || "slate") + '">' +
            C.esc(m.type) + '</span></td><td class="truncate" style="max-width:240px">' + C.esc(it.name || "—") +
            '</td><td class="tiny muted">' + C.esc(STK.storeName(m.storeId)) +
            (m.toStoreId ? " → " + C.esc(STK.storeName(m.toStoreId)) : "") +
            '</td><td class="num">' + (m.qty > 0 ? m.qty : m.qty) + '</td><td class="num">' +
            (m.value ? money(Math.abs(m.value)) : '<span class="faint">—</span>') +
            '</td><td class="mono tiny">' + C.esc(m.reference || "—") +
            '</td><td class="tiny muted">' + C.esc(m.projectId || "—") + "</td></tr>";
        }).join("") : '<tr><td colspan="8">' + C.ui.empty("activity", "No movements match") + "</td></tr>") +
        "</tbody></table></div>" + C.ui.pager(rows.length, v.page, size, "stkMvPage") + "</div></div>";
    }
  };

  C.inputs.stkMvQ = C.debounce(function (d, el) { V.mv.q = el.value; V.mv.page = 1; C.render(); }, 170);
  C.changes.stkMvType = function (d, el) { V.mv.type = el.value; V.mv.page = 1; C.render(); };
  C.actions.stkMvPage = function (d) { V.mv.page = Number(d.page); C.render(); };

  // ================================================================ RECEIVE MODAL
  C.actions.stkReceive = function (d) {
    var suppliers = C.coll("suppliers");
    var state = [{ itemId: (d && d.item) || (items()[0] || {}).id, qty: 1, unitCost: 0 }];
    C.openLayer('<div class="modal wide" role="dialog" aria-modal="true" aria-label="Receive stock">' +
      '<div class="modal-head"><div><h2>Receive stock</h2><p>Creates a supplier bill against Inventory and increases the shelf quantity.</p></div>' +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body">' +
        '<div class="form-grid">' +
          '<div class="field"><span>Supplier</span><select class="select" id="rcvSupplier">' +
            suppliers.map(function (s) { return '<option value="' + s.id + '">' + C.esc(s.name) + "</option>"; }).join("") + "</select></div>" +
          '<div class="field"><span>Date</span><input class="input" type="date" id="rcvDate" value="' + C.todayISO() + '"></div>' +
          '<div class="field"><span>Store</span><select class="select" id="rcvStore">' + storeOptions("ST-MAIN") + "</select></div>" +
          '<div class="field"><span>Reference</span><input class="input" id="rcvRef" placeholder="GRN / invoice number"></div>' +
        "</div>" +
        '<div class="section-title" style="margin-top:16px">Items received</div>' +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Item</th><th style="width:90px">Qty</th><th style="width:120px">Unit cost</th><th class="num">Value</th><th></th></tr></thead><tbody id="rcvLines"></tbody></table></div>' +
        '<div class="row wrap" style="margin-top:10px"><button class="btn sm" id="rcvAdd">' + C.icon("plus") + "Add line</button>" +
        '<div class="spacer"></div><div id="rcvTotals" style="font-size:12.5px"></div></div>' +
      "</div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="rcvSave">Post receipt</button></div></div>');

    var host = document.getElementById("rcvLines");
    function render() {
      host.innerHTML = state.map(function (l, i) {
        return '<tr data-row="' + i + '"><td><select class="select" data-f="itemId">' + itemOptions(l.itemId) + "</select></td>" +
          '<td><input class="input" data-f="qty" type="number" min="1" step="1" value="' + l.qty + '"></td>' +
          '<td><input class="input" data-f="unitCost" type="number" min="0" step="1" value="' + l.unitCost + '"></td>' +
          '<td class="num" data-value>—</td>' +
          '<td><button class="icon-btn plain" data-remove="' + i + '">' + C.icon("x") + "</button></td></tr>";
      }).join("");
      sync();
    }
    function sync() {
      state = [].map.call(host.querySelectorAll("tr[data-row]"), function (tr) {
        var itemId = tr.querySelector('[data-f="itemId"]').value;
        var qty = Number(tr.querySelector('[data-f="qty"]').value) || 0;
        var cost = Number(tr.querySelector('[data-f="unitCost"]').value) || 0;
        tr.querySelector("[data-value]").textContent = money(qty * cost);
        return { itemId: itemId, qty: qty, unitCost: cost };
      });
      var total = state.reduce(function (s, l) { return s + l.qty * l.unitCost; }, 0);
      document.getElementById("rcvTotals").innerHTML = "Subtotal <b>" + money(total) + "</b> · VAT 16% <b>" + money(total * 0.16) + "</b> · Total <b>" + money(total * 1.16) + "</b>";
      return total;
    }
    host.addEventListener("input", sync);
    host.addEventListener("change", function (e) {
      var tr = e.target.closest("tr[data-row]");
      if (tr && e.target.getAttribute("data-f") === "itemId") {
        var it = STK.item(e.target.value);
        if (it) tr.querySelector('[data-f="unitCost"]').value = it.unitCost || 0;
      }
      sync();
    });
    host.addEventListener("click", function (e) {
      var b = e.target.closest("[data-remove]");
      if (!b) return;
      state.splice(Number(b.getAttribute("data-remove")), 1);
      if (!state.length) state.push({ itemId: items()[0].id, qty: 1, unitCost: 0 });
      render();
    });
    document.getElementById("rcvAdd").addEventListener("click", function () {
      sync();
      state.push({ itemId: items()[0].id, qty: 1, unitCost: 0 });
      render();
    });
    document.getElementById("rcvSave").addEventListener("click", function () {
      sync();
      try {
        STK.postReceipt({
          supplierId: document.getElementById("rcvSupplier").value,
          date: document.getElementById("rcvDate").value,
          storeId: document.getElementById("rcvStore").value,
          reference: document.getElementById("rcvRef").value,
          lines: state
        });
        C.closeLayer(); C.render();
        C.toast("Stock received and bill posted.");
      } catch (err) { C.toast(err.message, "error"); }
    });
    render();
  };

  // ================================================================ ISSUE MODAL
  C.actions.stkIssue = function (d) {
    var selected = (d && d.item) || (items()[0] || {}).id;
    C.openLayer('<div class="modal" role="dialog" aria-modal="true" aria-label="Issue stock">' +
      '<div class="modal-head"><div><h2>Issue stock</h2><p>Consumes stock and posts the cost to Materials in the ledger.</p></div>' +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body">' +
        '<div class="form-grid">' +
          '<div class="field full"><span>Item</span><select class="select" id="issItem">' + itemOptions(selected) + "</select></div>" +
          '<div class="field"><span>Store</span><select class="select" id="issStore">' + storeOptions("ST-MAIN") + "</select></div>" +
          '<div class="field"><span>Quantity</span><input class="input" type="number" min="1" step="1" id="issQty" value="1"></div>' +
          '<div class="field"><span>Project (optional)</span><select class="select" id="issProject">' + projectOptions("") + "</select></div>" +
          '<div class="field"><span>Department (optional)</span><select class="select" id="issDept">' + deptOptions("") + "</select></div>" +
          '<div class="field full"><span>Reference</span><input class="input" id="issRef" placeholder="Job card / requisition"></div>' +
        "</div>" +
        '<div class="hint" id="issAvail" style="margin-top:12px"></div>' +
      "</div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="issSave">Post issue</button></div></div>');

    var sel = document.getElementById("issItem");
    function avail() {
      var store = document.getElementById("issStore").value;
      var qty = STK.qtyAt(sel.value, store);
      var avg = STK.avgCost(sel.value);
      document.getElementById("issAvail").innerHTML = "Available: <b>" + qty + "</b> · average cost <b>" + money(avg) + "</b>";
    }
    sel.addEventListener("change", avail);
    document.getElementById("issStore").addEventListener("change", avail);
    avail();
    document.getElementById("issSave").addEventListener("click", function () {
      try {
        STK.postIssue({
          itemId: sel.value,
          storeId: document.getElementById("issStore").value,
          qty: Number(document.getElementById("issQty").value),
          projectId: document.getElementById("issProject").value,
          departmentId: document.getElementById("issDept").value,
          reference: document.getElementById("issRef").value
        });
        C.closeLayer(); C.render();
        C.toast("Stock issued and cost posted.");
      } catch (err) { C.toast(err.message, "error"); }
    });
  };

  // ================================================================ TRANSFER / ADJUST
  C.actions.stkTransfer = function () {
    C.openLayer('<div class="modal" role="dialog" aria-modal="true" aria-label="Transfer stock">' +
      '<div class="modal-head"><div><h2>Transfer stock</h2><p>Moves quantity between stores. No ledger entry.</p></div>' +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body"><div class="form-grid">' +
        '<div class="field full"><span>Item</span><select class="select" id="trfItem">' + itemOptions("") + "</select></div>" +
        '<div class="field"><span>From</span><select class="select" id="trfFrom">' + storeOptions("ST-MAIN") + "</select></div>" +
        '<div class="field"><span>To</span><select class="select" id="trfTo">' + storeOptions("ST-FLOOR") + "</select></div>" +
        '<div class="field"><span>Quantity</span><input class="input" type="number" min="1" step="1" id="trfQty" value="1"></div>' +
        '<div class="field"><span>Reference</span><input class="input" id="trfRef"></div>' +
      "</div></div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="trfSave">Transfer</button></div></div>');
    document.getElementById("trfSave").addEventListener("click", function () {
      try {
        STK.postTransfer({
          itemId: document.getElementById("trfItem").value,
          fromStoreId: document.getElementById("trfFrom").value,
          toStoreId: document.getElementById("trfTo").value,
          qty: Number(document.getElementById("trfQty").value),
          reference: document.getElementById("trfRef").value
        });
        C.closeLayer(); C.render(); C.toast("Stock transferred.");
      } catch (err) { C.toast(err.message, "error"); }
    });
  };

  C.actions.stkAdjust = function () {
    C.openLayer('<div class="modal" role="dialog" aria-modal="true" aria-label="Adjust stock">' +
      '<div class="modal-head"><div><h2>Stock adjustment</h2><p>Use for breakage, shrinkage or found stock. Posts to Materials.</p></div>' +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body"><div class="form-grid">' +
        '<div class="field full"><span>Item</span><select class="select" id="adjItem">' + itemOptions("") + "</select></div>" +
        '<div class="field"><span>Store</span><select class="select" id="adjStore">' + storeOptions("ST-MAIN") + "</select></div>" +
        '<div class="field"><span>Quantity change</span><input class="input" type="number" step="1" id="adjQty" value="-1"></div>' +
        '<div class="field full"><span>Reason</span><input class="input" id="adjReason" placeholder="Breakage, shrinkage, found stock…"></div>' +
      "</div></div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="adjSave">Post adjustment</button></div></div>');
    document.getElementById("adjSave").addEventListener("click", function () {
      try {
        STK.postAdjustment({
          itemId: document.getElementById("adjItem").value,
          storeId: document.getElementById("adjStore").value,
          delta: Number(document.getElementById("adjQty").value),
          reason: document.getElementById("adjReason").value
        });
        C.closeLayer(); C.render(); C.toast("Adjustment posted.");
      } catch (err) { C.toast(err.message, "error"); }
    });
  };

  // ================================================================ COSTS
  C.actions.stkSetCosts = function () {
    C.openLayer('<div class="modal wide" role="dialog" aria-modal="true" aria-label="Set stock costs">' +
      '<div class="modal-head"><div><h2>Set item costs</h2><p>One line per item: <span class="mono">SKU,cost</span> or <span class="mono">Item name,cost</span></p></div>' +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body">' +
        '<div class="callout">' + C.icon("sparkles") + "<div>Your stocktake had quantities but no prices. Paste costs here (e.g. <span class=\"mono\">BYK-DOTTED-POLO-001,850</span>) and stock value updates immediately.</div></div>" +
        '<textarea class="textarea" id="costText" style="min-height:220px;margin-top:12px;font-family:var(--mono);font-size:12px" placeholder="SKU,cost&#10;BYK-DOTTED-POLO-001,850&#10;Dotted Polo · White · 3XL,850"></textarea>' +
        '<div class="hint" style="margin-top:8px">Export the item list first if you need the exact SKUs.</div>' +
      "</div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="costSave">Apply costs</button></div></div>');
    document.getElementById("costSave").addEventListener("click", function () {
      var n = STK.setCosts(document.getElementById("costText").value);
      C.closeLayer(); C.render();
      C.toast(n ? n + " item costs updated." : "No matching items found.", n ? "" : "error");
    });
  };

  C.actions.stkAlign = function () {
    C.ui.confirm({
      title: "Align the inventory ledger?",
      text: "Posts the difference between itemised stock value and the Inventory account to opening equity.",
      confirmLabel: "Post alignment",
      onConfirm: function () {
        try {
          var r = STK.alignOpeningValue();
          C.render();
          C.toast(r.diff === 0 ? "Already aligned." : "Inventory adjusted by " + money(r.diff) + ".");
        } catch (err) { C.toast(err.message, "error"); }
      }
    });
  };

  // ================================================================ STOCK TAKE
  C.pages["stock-take"] = {
    render: function () {
      if (V.takeId) return takeSheet(V.takeId);
      var list = STK.takes().slice().sort(function (a, b) { return b.date.localeCompare(a.date); });
      return '<div class="stack">' +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius)">' +
          '<span class="hint">' + C.icon("clipboard", "") + "Count a store and post the variance to the ledger.</span>" +
          '<span class="spacer"></span>' +
          '<select class="select" id="takeStore" style="width:auto">' + storeOptions("ST-MAIN") + "</select>" +
          '<button class="btn sm primary" data-action="stkTakeNew">' + C.icon("plus") + "New stock take</button>" +
        "</div></div>" +
        '<div class="card"><div class="card-head"><div><h3>Stock takes</h3><p>' + list.length + " recorded</p></div></div>" +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Reference</th><th>Date</th><th>Store</th><th class="num">Lines</th><th class="num">Variances</th><th>Status</th></tr></thead><tbody>' +
          (list.length ? list.map(function (t) {
            var varc = (t.lines || []).filter(function (l) { return l.variance !== 0; }).length;
            return '<tr class="clickable" data-action="stkTakeOpen" data-id="' + t.id + '">' +
              '<td class="mono tiny">' + C.esc(t.reference) + "</td><td>" + C.dateFmt(t.date) +
              '</td><td class="tiny">' + C.esc(STK.storeName(t.storeId)) + '</td><td class="num">' + (t.lines || []).length +
              '</td><td class="num">' + varc + '</td><td><span class="badge ' + (t.status === "Posted" ? "green" : "amber") + '">' + C.esc(t.status) + "</span></td></tr>";
          }).join("") : '<tr><td colspan="6">' + C.ui.empty("clipboard", "No stock takes yet", "Start one to count a store.") + "</td></tr>") +
          "</tbody></table></div></div></div>";
    }
  };

  function takeSheet(id) {
    var t = C.byId("stockTakes", id);
    if (!t) return C.ui.empty("clipboard", "Stock take not found");
    var rows = t.lines.slice().sort(function (a, b) {
      var ia = STK.item(a.itemId) || {}, ib = STK.item(b.itemId) || {};
      return (ia.name || "").localeCompare(ib.name || "");
    });
    var vars = rows.filter(function (l) { return l.variance !== 0; });
    return '<div class="stack">' +
      '<div class="row wrap"><button class="btn sm" data-action="stkTakeBack">' + C.icon("chevronRight") + "All stock takes</button>" +
        '<span class="badge ' + (t.status === "Posted" ? "green" : "amber") + '">' + C.esc(t.status) + "</span>" +
        '<span class="badge muted">' + C.esc(t.reference) + "</span>" +
        '<span class="spacer"></span><span class="hint">' + C.esc(STK.storeName(t.storeId)) + " · " + C.dateFmt(t.date) + "</span></div>" +
      '<div class="kpi-grid">' +
        kpi("Lines", C.num(rows.length), "", "items counted") +
        kpi("Variances", C.num(vars.length), vars.length ? "c-yellow" : "c-ok", "differences from system") +
        kpi("Net variance", C.money(vars.reduce(function (s, l) { return s + l.variance; }, 0)) + " units", "", "quantity") +
        kpi("Status", t.status, t.status === "Posted" ? "c-ok" : "", t.status === "Posted" ? "ledger posted" : "not yet posted") +
      "</div>" +
      '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
        '<input class="input search" id="takeSearch" placeholder="Filter items…" data-input="stkTakeQ">' +
        '<span class="spacer"></span><span class="filter-count">Counted quantities save as you type</span>' +
        (t.status !== "Posted" ? '<button class="btn sm primary" data-action="stkTakePost" data-id="' + t.id + '">Post variances</button>' : "") +
      "</div>" +
      '<div class="table-wrap" style="max-height:calc(100vh - 430px);overflow-y:auto"><table class="data"><thead><tr>' +
        "<th>Item</th><th class=\"num\">System</th><th class=\"num\">Counted</th><th class=\"num\">Variance</th></tr></thead><tbody>" +
      rows.map(function (l) {
        var it = STK.item(l.itemId) || {};
        return '<tr data-name="' + C.esc((it.name || "").toLowerCase()) + '"><td class="truncate" style="max-width:340px">' +
          C.esc(it.name || l.itemId) + '</td><td class="num">' + l.systemQty +
          '</td><td class="num"><input class="input" type="number" step="1" value="' + l.countedQty +
          '" style="width:90px;height:28px;text-align:right" data-change="stkCount" data-id="' + t.id + '" data-item="' + l.itemId + '"' +
          (t.status === "Posted" ? " disabled" : "") + "></td>" +
          '<td class="num" style="color:' + (l.variance ? "var(--warn)" : "var(--muted)") + '">' + (l.variance || 0) + "</td></tr>";
      }).join("") + "</tbody></table></div></div></div>";
  }

  C.inputs.stkTakeQ = C.debounce(function (d, el) {
    var q = el.value.toLowerCase();
    document.querySelectorAll('#view tbody tr[data-name]').forEach(function (tr) {
      tr.style.display = !q || tr.getAttribute("data-name").indexOf(q) !== -1 ? "" : "none";
    });
  }, 120);

  C.actions.stkTakeNew = function () {
    var store = document.getElementById("takeStore");
    var t = STK.newTake(store ? store.value : "ST-MAIN");
    V.takeId = t.id;
    C.render();
    C.toast("Stock take started. Enter counted quantities.");
  };
  C.actions.stkTakeOpen = function (d) { V.takeId = d.id; C.render(); };
  C.actions.stkTakeBack = function () { V.takeId = ""; C.render(); };
  C.changes.stkCount = function (d, el) {
    STK.updateTakeLine(d.id, d.item, el.value);
    var tr = el.closest("tr");
    var line = (C.byId("stockTakes", d.id).lines || []).find(function (l) { return l.itemId === d.item; });
    if (tr && line) tr.querySelector("td:last-child").textContent = line.variance;
  };
  C.actions.stkTakePost = function (d) {
    C.ui.confirm({
      title: "Post stock take variances?", text: "Adjustments will be posted to inventory and materials expense.",
      confirmLabel: "Post variances",
      onConfirm: function () {
        try {
          var r = STK.postTake(d.id);
          C.render();
          C.toast(r.variances + " variances posted (" + money(r.value) + ").");
        } catch (err) { C.toast(err.message, "error"); }
      }
    });
  };

  // ================================================================ REPORTS
  var REPORTS = [["valuation", "Valuation"], ["movements", "Movement history"], ["consumption", "Consumption"], ["reorder", "Reorder list"]];

  C.pages["stock-reports"] = {
    render: function () {
      var tab = V.reportTab || "valuation";
      var tabs = '<div class="segmented">' + REPORTS.map(function (t) {
        return '<button class="' + (tab === t[0] ? "active" : "") + '" data-action="stkTab" data-tab="' + t[0] + '">' + t[1] + "</button>";
      }).join("") + "</div>";
      return '<div class="stack"><div class="row wrap">' + tabs +
        '<span class="spacer"></span><button class="btn sm" data-action="stkExportReport" data-tab="' + tab + '">' + C.icon("download") + "CSV</button></div>" +
        '<div class="card"><div class="card-body" id="stockReport">' + reportBody(tab) + "</div></div></div>";
    }
  };

  function reportBody(tab) {
    if (tab === "valuation") {
      var cats = STK.byCategory();
      var total = STK.stockValue();
      return '<h3 style="font-size:15px">Stock valuation</h3><div class="tiny muted" style="margin-bottom:12px">Weighted average cost · ' + C.dateFmt(C.todayISO()) + "</div>" +
        '<table class="data"><thead><tr><th>Category</th><th class="num">Items</th><th class="num">Units</th><th class="num">Value</th></tr></thead><tbody>' +
        cats.map(function (c) {
          return "<tr><td>" + C.esc(c.key) + '</td><td class="num">' + c.items + '</td><td class="num">' + c.qty +
            '</td><td class="num">' + money(c.value) + "</td></tr>";
        }).join("") +
        '<tr><td style="font-weight:700">Total</td><td></td><td></td><td class="num" style="font-weight:700">' + money(total) + "</td></tr></tbody></table>" +
        (total === 0 ? '<div class="callout warn" style="margin-top:12px">' + C.icon("alertTriangle") + "<div>No costs have been set, so the valuation is zero. Use <b>Set costs</b> on the Items page.</div></div>" : "");
    }
    if (tab === "movements") {
      var rows = STK.movements().slice().sort(function (a, b) { return (b.date + b.id).localeCompare(a.date + a.id); }).slice(0, 120);
      return '<h3 style="font-size:15px">Movement history</h3><div class="tiny muted" style="margin-bottom:12px">Most recent 120 movements</div>' +
        '<table class="data"><thead><tr><th>Date</th><th>Type</th><th>Item</th><th class="num">Qty</th><th class="num">Value</th><th>Reference</th></tr></thead><tbody>' +
        rows.map(function (m) {
          var it = STK.item(m.itemId) || {};
          return "<tr><td>" + C.dateFmt(m.date) + "</td><td>" + C.esc(m.type) + "</td><td>" + C.esc(it.name || "—") +
            '</td><td class="num">' + m.qty + '</td><td class="num">' + money(Math.abs(m.value || 0)) + '</td><td class="tiny">' + C.esc(m.reference || "—") + "</td></tr>";
        }).join("") + "</tbody></table>";
    }
    if (tab === "consumption") {
      var issues = STK.movements().filter(function (m) { return m.type === "Issue"; });
      var byProject = {};
      issues.forEach(function (m) {
        var key = m.projectId || m.departmentId || "Unallocated";
        var label = m.projectId ? ((C.byId("projects", m.projectId) || {}).name || m.projectId) : m.departmentId ? C.deptName(m.departmentId) : "Unallocated";
        var g = byProject[key] || (byProject[key] = { label: label, qty: 0, value: 0 });
        g.qty += m.qty;
        g.value += Math.abs(m.value || 0);
      });
      var list = Object.keys(byProject).map(function (k) { return byProject[k]; }).sort(function (a, b) { return b.value - a.value; });
      return '<h3 style="font-size:15px">Stock consumption</h3><div class="tiny muted" style="margin-bottom:12px">Issued quantities by project or department</div>' +
        (list.length ? '<table class="data"><thead><tr><th>Project / department</th><th class="num">Units</th><th class="num">Cost</th></tr></thead><tbody>' +
          list.map(function (r) {
            return "<tr><td>" + C.esc(r.label) + '</td><td class="num">' + r.qty + '</td><td class="num">' + money(r.value) + "</td></tr>";
          }).join("") + "</tbody></table>" : C.ui.empty("activity", "No issues yet", "Issues appear here once stock is drawn down."));
    }
    var low = STK.lowStock().sort(function (a, b) { return (STK.qtyOf(a.id) - (a.reorderLevel || 0)) - (STK.qtyOf(b.id) - (b.reorderLevel || 0)); });
    return '<h3 style="font-size:15px">Reorder list</h3><div class="tiny muted" style="margin-bottom:12px">' + low.length + " items at or below their reorder level</div>" +
      (low.length ? '<table class="data"><thead><tr><th>Item</th><th>Category</th><th class="num">On hand</th><th class="num">Reorder at</th><th class="num">Suggested</th></tr></thead><tbody>' +
        low.map(function (it) {
          return "<tr><td>" + C.esc(it.name) + "</td><td class=\"tiny muted\">" + C.esc(it.category) +
            '</td><td class="num">' + STK.qtyOf(it.id) + '</td><td class="num">' + (it.reorderLevel || 0) +
            '</td><td class="num">' + (it.reorderQty || it.reorderLevel || 1) + "</td></tr>";
        }).join("") + "</tbody></table>" : C.ui.empty("check", "Everything is above reorder"));
  }

  C.actions.stkTab = function (d) {
    if (d.tab === "reorder") { V.reportTab = "reorder"; C.go("stock-reports"); return; }
    V.reportTab = d.tab; C.go("stock-reports");
  };
  C.actions.stkExportReport = function (d) {
    var tab = d.tab || "valuation";
    var rows = [], cols = [];
    if (tab === "valuation") {
      rows = STK.items().map(function (it) {
        return { sku: it.sku, name: it.name, category: it.category, qty: STK.qtyOf(it.id), cost: it.unitCost, value: STK.valueOf(it.id) };
      });
      cols = [{ key: "sku", label: "SKU" }, { key: "name", label: "Item" }, { key: "category", label: "Category" },
              { key: "qty", label: "Qty" }, { key: "cost", label: "Cost" }, { key: "value", label: "Value" }];
    } else if (tab === "reorder") {
      rows = STK.lowStock().map(function (it) {
        return { sku: it.sku, name: it.name, onHand: STK.qtyOf(it.id), reorderLevel: it.reorderLevel, suggested: it.reorderQty || it.reorderLevel };
      });
      cols = [{ key: "sku", label: "SKU" }, { key: "name", label: "Item" }, { key: "onHand", label: "On hand" },
              { key: "reorderLevel", label: "Reorder level" }, { key: "suggested", label: "Suggested order" }];
    } else {
      rows = STK.movements().map(function (m) {
        var it = STK.item(m.itemId) || {};
        return { date: m.date, type: m.type, item: it.name, qty: m.qty, value: m.value, reference: m.reference };
      });
      cols = [{ key: "date", label: "Date" }, { key: "type", label: "Type" }, { key: "item", label: "Item" },
              { key: "qty", label: "Qty" }, { key: "value", label: "Value" }, { key: "reference", label: "Reference" }];
    }
    C.download("benykyms-stock-" + tab + ".csv", C.toCSV(rows, cols), "text/csv;charset=utf-8");
    C.toast("Stock report exported.");
  };
})();
