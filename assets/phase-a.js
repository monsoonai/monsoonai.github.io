/* ==========================================================================
   Benykyms EBMS — Phase A: departments, invoice revenue allocation,
   departmental performance and the employee mapping queue.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state, E = C.engine;

  // ---------------------------------------------------------------- definitions
  var PRODUCTION = [
    { id: "DEP-DIG", code: "DIG", name: "Digital and Accurio", type: "Production" },
    { id: "DEP-UVDTF", code: "UVDTF", name: "UV DTF", type: "Production" },
    { id: "DEP-DTFF", code: "DTFF", name: "DTF Flatbed", type: "Production" },
    { id: "DEP-LFP", code: "LFP", name: "Large Format", type: "Production" },
    { id: "DEP-DTFNC", code: "DTFNC", name: "DTF No-Cut", type: "Production" },
    { id: "DEP-EMB", code: "EMB", name: "Embroidery", type: "Production" },
    { id: "DEP-CNC", code: "CNC", name: "CNC Router", type: "Production" },
    { id: "DEP-DES", code: "DES", name: "Graphic Design", type: "Production" },
    { id: "DEP-FINISH", code: "FING", name: "Finishing", type: "Finishing" },
    { id: "DEP-SUB", code: "SUB", name: "Fabric Sublimation Machine", type: "Production" },
    { id: "DEP-OFF", code: "OFF", name: "Offset Printing", type: "Production" },
    { id: "DEP-ENG", code: "ENG", name: "Engraving", type: "Production" }
  ];
  var FINISHING_SECTIONS = [
    { id: "DEP-FINISH-CUT", code: "FING-CUT", name: "Cutter" },
    { id: "DEP-FINISH-PB", code: "FING-PB", name: "Perfect Binding" },
    { id: "DEP-FINISH-LAM", code: "FING-LAM", name: "Lamination" },
    { id: "DEP-FINISH-PLT", code: "FING-PLT", name: "Plotter" },
    { id: "DEP-FINISH-NB", code: "FING-NB", name: "Normal Binding" },
    { id: "DEP-FINISH-BB", code: "FING-BB", name: "Banner Binding" }
  ];
  var LEGACY_MAP = { "DEP-PRO": "DEP-DIG", "DEP-INS": "DEP-CNC", "DEP-DES": "DEP-DES" };

  function coll(k) { return C.coll(k); }
  function depts() { return coll("departments"); }
  function dept(id) { return C.byId("departments", id); }
  function deptName(id) { var d = dept(id); return d ? d.name : "Unallocated"; }
  function activeDepts() { return depts().filter(function (d) { return d.active !== false; }); }
  function productionDepts() {
    return activeDepts().filter(function (d) {
      return d.type === "Production" || d.type === "Finishing" || (!d.type && /production|design/i.test(d.name));
    });
  }
  function isSection(d) { return d.type === "Finishing section" || !!d.parentId; }
  function money(v) { return C.money(v); }
  function round(x) { return Math.round(Number(x) || 0); }

  // ---------------------------------------------------------------- migration
  function ensureDepartments() {
    var byId = {};
    depts().forEach(function (d) { byId[d.id] = d; });

    PRODUCTION.forEach(function (def, i) {
      var d = byId[def.id];
      if (!d) {
        depts().push({
          id: def.id, code: def.code, name: def.name, type: def.type,
          parentId: def.id === "DEP-FINISH" ? "" : "", branch: "Thika",
          costCentre: "CC-" + (400 + i), headId: "", active: true,
          sortOrder: i + 1, description: def.name + " production department"
        });
      } else {
        if (!d.type) d.type = def.type;
        if (!d.code) d.code = def.code;
        if (!d.sortOrder) d.sortOrder = i + 1;
        if (d.active === undefined) d.active = true;
      }
    });

    var fin = dept("DEP-FINISH");
    FINISHING_SECTIONS.forEach(function (def, i) {
      var d = byId[def.id];
      if (!d) {
        depts().push({
          id: def.id, code: def.code, name: def.name, type: "Finishing section",
          parentId: "DEP-FINISH", branch: "Thika", costCentre: "CC-409",
          headId: "", active: true, sortOrder: i + 1,
          description: "Finishing section"
        });
      } else {
        d.parentId = "DEP-FINISH";
        d.type = "Finishing section";
        if (!d.sortOrder) d.sortOrder = i + 1;
      }
    });
    if (fin) fin.type = "Finishing";

    // type/sort/active for existing support departments
    depts().forEach(function (d, i) {
      if (!d.type) {
        d.type = /executive/i.test(d.name) ? "Executive" : "Support";
      }
      if (!d.sortOrder) d.sortOrder = 100 + i;
      if (d.active === undefined) d.active = true;
      if (!d.code) d.code = (d.name || "DEP").split(/\s+/).map(function (w) { return w[0]; }).join("").toUpperCase().slice(0, 4);
    });

    // Graphic Design rename (was Design & Prepress)
    var des = dept("DEP-DES");
    if (des && /design & prepress/i.test(des.name)) {
      des.name = "Graphic Design";
      des.type = "Production";
      des.sortOrder = 8;
    }
    // legacy Production becomes inactive once staff are moved
    var pro = dept("DEP-PRO");
    if (pro) { pro.active = false; pro.name = pro.name + " (legacy)"; }
  }

  function mapEmployees() {
    var rules = [
      [/production manager|production supervisor/i, "DEP-DIG", true],
      [/large format/i, "DEP-LFP", false],
      [/digital press|print operator|digital/i, "DEP-DIG", false],
      [/finishing|lamination/i, "DEP-FINISH", true],
      [/fabricat/i, "DEP-CNC", false],
      [/electrician/i, "DEP-ENG", true],
      [/assistant|operator/i, "DEP-DIG", true]
    ];
    coll("employees").forEach(function (e) {
      if (["DEP-SLM", "DEP-FIN", "DEP-HRM", "DEP-ADM", "DEP-LOG", "DEP-EXE", "DEP-INS", "DEP-DES"].indexOf(e.departmentId) !== -1) return;
      if (e.departmentId && e.departmentId.indexOf("DEP-") === 0 && e.departmentId.length > 7) return; // already new
      var pos = (e.position || "") + " " + (e.jobDescription || "");
      var target = null, review = false;
      for (var i = 0; i < rules.length; i++) {
        if (rules[i][0].test(pos)) { target = rules[i][1]; review = rules[i][2]; break; }
      }
      if (!target) { target = "DEP-DIG"; review = true; }
      e.proposedDepartmentId = target;
      e.departmentId = target;
      e.deptReview = review;
    });
  }

  function accountDept(accountId) {
    var a = C.fin && C.fin.acc(accountId);
    if (!a) return "DEP-DIG";
    if (a.code === "4010") return "DEP-LFP";
    if (a.code === "4020") return "DEP-DES";
    return "DEP-DIG";
  }

  function seedAllocations() {
    if (window.REAL_DATA || coll("invoiceAllocations").length) return;
    var now = C.todayISO();
    C.fin.invoices().forEach(function (inv) {
      if (!inv.journalId || inv.status === "Draft" || inv.status === "Void" || !inv.subtotal) return;
      var project = inv.projectId ? C.byId("projects", inv.projectId) : null;
      if (!project && inv.customerName) {
        project = C.coll("projects").find(function (p) { return p.customer === inv.customerName; });
      }
      var projectDept = project ? (LEGACY_MAP[project.departmentId] || project.departmentId) : null;
      var parts = [];
      if (projectDept && dept(projectDept)) {
        parts.push({ departmentId: projectDept, amount: inv.subtotal });
      } else {
        inv.lines.forEach(function (l) {
          var d = accountDept(l.accountId);
          var found = parts.find(function (p) { return p.departmentId === d; });
          if (found) found.amount += l.amount;
          else parts.push({ departmentId: d, amount: l.amount });
        });
      }
      var total = parts.reduce(function (s, p) { return s + p.amount; }, 0);
      var diff = inv.subtotal - total;
      if (parts.length) parts[0].amount += diff;
      parts.filter(function (p) { return p.amount > 0; }).forEach(function (p, i) {
        coll("invoiceAllocations").push({
          id: C.nextId("ALLOC", coll("invoiceAllocations")),
          invoiceId: inv.id, departmentId: p.departmentId,
          amount: round(p.amount), percent: Math.round((p.amount / inv.subtotal) * 10000) / 100,
          note: project ? "Auto-allocated from project" : "Auto-allocated from revenue line",
          source: "auto", createdAt: now, createdBy: "system"
        });
      });
      inv.allocatedAt = now;
    });
  }

  function migrate() {
    if (coll("departments").some(function (d) { return d.id === "DEP-DIG"; })) {
      // still ensure flags on existing installs
      depts().forEach(function (d) { if (d.active === undefined) d.active = true; });
      return;
    }
    ensureDepartments();
    mapEmployees();
    seedAllocations();
    C.persist();
    console.info("Phase A migration complete: production departments, employee mapping and invoice allocations");
  }

  window.__EBMS_MIGRATIONS__ = window.__EBMS_MIGRATIONS__ || [];
  window.__EBMS_MIGRATIONS__.push(function () { migrate(); });

  // ---------------------------------------------------------------- allocation helpers
  var ALLOC = {
    forInvoice: function (invoiceId) {
      return coll("invoiceAllocations").filter(function (a) { return a.invoiceId === invoiceId; });
    },
    allocatedTotal: function (invoiceId) {
      return this.forInvoice(invoiceId).reduce(function (s, a) { return s + a.amount; }, 0);
    },
    save: function (invoiceId, lines) {
      var inv = C.byId("invoices", invoiceId);
      if (!inv) throw new Error("Invoice not found.");
      if (C.locks && C.locks.isLocked(inv.date)) throw new Error("The period for this invoice is locked.");
      if (["Draft", "Void"].indexOf(inv.status) !== -1) throw new Error("Allocate revenue only on issued invoices.");
      var clean = lines.filter(function (l) { return l.departmentId && l.amount > 0; });
      var seen = {};
      clean.forEach(function (l) {
        if (seen[l.departmentId]) throw new Error("Each department can appear only once.");
        seen[l.departmentId] = 1;
      });
      var total = clean.reduce(function (s, l) { return s + round(l.amount); }, 0);
      if (Math.abs(total - inv.subtotal) > 0) {
        throw new Error("Allocation must equal the invoice subtotal of " + money(inv.subtotal) + ". It is " + money(total) + ".");
      }
      coll("invoiceAllocations").filter(function (a) { return a.invoiceId !== invoiceId; });
      var keep = coll("invoiceAllocations").filter(function (a) { return a.invoiceId !== invoiceId; });
      S.collections.invoiceAllocations = keep;
      var pctSoFar = 0;
      clean.forEach(function (l, i) {
        var percent;
        if (i === clean.length - 1) {
          percent = Math.round((100 - pctSoFar) * 100) / 100;
        } else {
          percent = Math.round((round(l.amount) / inv.subtotal) * 10000) / 100;
          pctSoFar += percent;
        }
        keep.push({
          id: C.nextId("ALLOC", keep),
          invoiceId: invoiceId, departmentId: l.departmentId,
          amount: round(l.amount),
          percent: percent,
          note: l.note || "", source: "manual",
          createdAt: C.todayISO(), createdBy: S.ui.role
        });
      });
      inv.allocatedAt = C.todayISO();
      inv.allocatedBy = S.ui.role;
      C.persist();
    },
    unallocated: function (invoices) {
      return invoices.filter(function (i) {
        return i.journalId && i.status !== "Draft" && i.status !== "Void" && ALLOC.allocatedTotal(i.id) === 0;
      });
    }
  };
  C.alloc = ALLOC;

  // ---------------------------------------------------------------- departments page
  E.define({
    key: "departments", collection: "departments", title: "Departments", singular: "Department",
    idPrefix: "DEP", titleField: "name", page: false,
    fields: [
      { key: "name", label: "Department", type: "text", required: true, search: true, full: true },
      { key: "code", label: "Code", type: "text", required: true },
      { key: "type", label: "Type", type: "select", options: ["Production", "Finishing", "Finishing section", "Support", "Executive"] },
      { key: "parentId", label: "Parent department", type: "ref", ref: "departments", refDisplay: function (d) { return d.name; } },
      { key: "branch", label: "Branch", type: "select", options: ["Thika", "Muranga"] },
      { key: "headId", label: "Department head", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "costCentre", label: "Cost centre", type: "text" },
      { key: "sortOrder", label: "Display order", type: "number" },
      { key: "active", label: "Active", type: "bool" },
      { key: "description", label: "Purpose", type: "textarea", hideInTable: true }
    ],
    defaultSort: "sortOrder", filters: ["type"]
  });

  C.pages.departments = {
    render: function () {
      var all = depts().slice().sort(function (a, b) { return (a.sortOrder || 0) - (b.sortOrder || 0); });
      var production = all.filter(function (d) { return d.type === "Production" || d.type === "Finishing"; });
      var sections = all.filter(function (d) { return d.type === "Finishing section"; });
      var support = all.filter(function (d) { return d.type === "Support" || d.type === "Executive" || !d.type; });
      var review = coll("employees").filter(function (e) { return e.deptReview; });

      function row(d, indent) {
        var staff = coll("employees").filter(function (e) { return e.departmentId === d.id && e.status !== "Exited"; });
        return '<tr><td><div class="row" style="gap:8px;padding-left:' + (indent ? 22 : 0) + 'px">' +
          (indent ? '<span class="faint">└</span>' : "") +
          '<div><div class="cell-main">' + C.esc(d.name) + '</div><div class="cell-sub mono">' + C.esc(d.code || "") + " · " + C.esc(d.type || "") + "</div></div></div></td>" +
          '<td class="tiny">' + C.esc((C.emp(d.headId) || {}).fullName || "—") + "</td>" +
          '<td class="num">' + staff.length + "</td>" +
          '<td class="tiny muted">' + C.esc(d.branch) + "</td>" +
          '<td>' + (d.active === false ? '<span class="badge slate">Inactive</span>' : '<span class="badge green">Active</span>') + "</td>" +
          '<td class="actions">' +
          '<button class="btn sm ghost" data-action="deptEdit" data-id="' + d.id + '">Edit</button>' +
          '<button class="btn sm ghost" data-action="deptMove" data-id="' + d.id + '" data-dir="-1">↑</button>' +
          '<button class="btn sm ghost" data-action="deptMove" data-id="' + d.id + '" data-dir="1">↓</button>' +
          '<button class="btn sm ghost" data-action="deptToggle" data-id="' + d.id + '">' + (d.active === false ? "Activate" : "Deactivate") + "</button>" +
          "</td></tr>";
      }

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">Production departments</div><div class="kpi-value">' + production.length + "</div><div class=\"kpi-foot\">revenue-bearing</div></div>" +
          '<div class="kpi c-info"><div class="kpi-label">Finishing sections</div><div class="kpi-value">' + sections.length + '</div><div class="kpi-foot">under Finishing</div></div>' +
          '<div class="kpi c-ok"><div class="kpi-label">Support departments</div><div class="kpi-value">' + support.length + "</div></div>" +
          '<div class="kpi ' + (review.length ? "c-yellow" : "c-ok") + '"><div class="kpi-label">Staff to confirm</div><div class="kpi-value">' + review.length + '</div><div class="kpi-foot">mapping queue</div></div>' +
        "</div>" +

        (review.length ? '<div class="card"><div class="card-head"><div><h3>Employee department review</h3><p>Confirm where each person now sits. This does not change payroll.</p></div>' +
          '<div class="right"><span class="badge amber">' + review.length + "</span></div></div>" +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Employee</th><th>Position</th><th>Proposed department</th><th></th></tr></thead><tbody>' +
          review.slice(0, 25).map(function (e) {
            return '<tr><td><div class="cell-main">' + C.esc(e.fullName) + '</div><div class="cell-sub">' + C.esc(e.number) + "</div></td>" +
              '<td class="tiny muted">' + C.esc(e.position) + "</td>" +
              '<td><select class="select" style="width:auto;height:30px" data-change="deptReviewPick" data-emp="' + e.id + '">' +
              production.concat(sections).map(function (d) {
                return '<option value="' + d.id + '"' + ((e.departmentId === d.id) ? " selected" : "") + ">" + C.esc(d.name) + "</option>";
              }).join("") + "</select></td>" +
              '<td class="actions"><button class="btn sm" data-action="deptReviewConfirm" data-id="' + e.id + '">Confirm</button></td></tr>';
          }).join("") + "</tbody></table></div></div>" : "") +

        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<span class="hint">' + C.icon("layers", "") + "Departments drive revenue allocation, costs and reporting.</span>" +
          '<span class="spacer"></span>' +
          '<button class="btn sm primary" data-action="deptAdd">' + C.icon("plus") + "Department</button>" +
        "</div>" +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Department</th><th>Head</th><th class="num">Staff</th><th>Branch</th><th>Status</th><th class="num">Actions</th></tr></thead><tbody>' +
        production.filter(function (d) { return d.type !== "Finishing"; }).map(function (d) {
          var html = row(d, false);
          if (d.id === "DEP-FINISH") {
            html += sections.map(function (s) { return row(s, true); }).join("");
          }
          return html;
        }).join("") +
        (support.length ? '<tr><td colspan="6" style="background:var(--surface-2);font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)">Support and executive</td></tr>' +
          support.map(function (d) { return row(d, false); }).join("") : "") +
        "</tbody></table></div></div></div>";
    }
  };

  C.actions.deptAdd = function () {
    C.engine.openModal(E.entities.departments, null, {
      type: "Production", branch: "Thika", active: true, sortOrder: depts().length + 1
    });
  };
  C.actions.deptEdit = function (d) {
    var row = dept(d.id);
    if (row) C.engine.openModal(E.entities.departments, row);
  };
  C.actions.deptToggle = function (d) {
    var row = dept(d.id);
    if (!row) return;
    if (row.active !== false) {
      var staff = coll("employees").filter(function (e) { return e.departmentId === row.id && e.status !== "Exited"; });
      if (staff.length) { C.toast("Move its " + staff.length + " staff before deactivating.", "error"); return; }
    }
    row.active = row.active === false;
    C.persist(); C.render();
    C.toast(row.name + (row.active ? " activated." : " deactivated."));
  };
  C.actions.deptMove = function (d) {
    var row = dept(d.id);
    if (!row) return;
    var siblings = depts().filter(function (x) { return (x.parentId || "") === (row.parentId || ""); })
      .sort(function (a, b) { return (a.sortOrder || 0) - (b.sortOrder || 0); });
    var i = siblings.indexOf(row);
    var j = i + Number(d.dir);
    if (j < 0 || j >= siblings.length) return;
    var other = siblings[j];
    var tmp = row.sortOrder;
    row.sortOrder = other.sortOrder;
    other.sortOrder = tmp;
    if (row.sortOrder === other.sortOrder) {
      siblings.forEach(function (s, idx) { s.sortOrder = idx + 1; });
    }
    C.persist(); C.render();
  };

  C.changes.deptReviewPick = function (d, el) {
    var e = C.emp(d.emp);
    if (!e) return;
    e.proposedDepartmentId = el.value;
    e.departmentId = el.value;
    C.persist();
  };
  C.actions.deptReviewConfirm = function (d) {
    var e = C.emp(d.id);
    if (!e) return;
    e.deptReview = false;
    C.persist(); C.render();
    C.toast(e.fullName + " confirmed in " + deptName(e.departmentId) + ".");
  };

  // ---------------------------------------------------------------- allocation modal
  C.actions.allocOpen = function (d) {
    var inv = C.byId("invoices", d.id);
    if (!inv) return;
    if (["Draft", "Void"].indexOf(inv.status) !== -1) { C.toast("Only issued invoices can be allocated.", "error"); return; }
    var existing = ALLOC.forInvoice(inv.id).map(function (a) {
      return { departmentId: a.departmentId, amount: a.amount, percent: a.percent, note: a.note || "" };
    });
    if (!existing.length) {
      var project = inv.projectId ? C.byId("projects", inv.projectId) : null;
      if (!project) project = C.coll("projects").find(function (p) { return p.customer === inv.customerName; });
      var guess = project ? (LEGACY_MAP[project.departmentId] || project.departmentId) : "DEP-DIG";
      if (!dept(guess)) guess = "DEP-DIG";
      existing = [{ departmentId: guess, amount: inv.subtotal, percent: 100, note: "" }];
    }
    renderAllocModal(inv, existing);
  };

  function renderAllocModal(inv, lines) {
    var options = productionDepts().concat(depts().filter(function (d) { return d.type === "Finishing section" && d.active !== false; }))
      .filter(function (d, i, arr) { return arr.findIndex(function (x) { return x.id === d.id; }) === i; });
    var state = lines.map(function (l) { return Object.assign({}, l); });

    C.openLayer('<div class="modal wide" role="dialog" aria-modal="true" aria-label="Allocate invoice revenue">' +
      '<div class="modal-head"><div><h2>Allocate revenue · ' + C.esc(inv.number) + "</h2>" +
        "<p>" + C.esc(inv.customerName) + " · subtotal " + money(inv.subtotal) + " ex-VAT</p></div>" +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body">' +
        '<div class="callout">' + C.icon("layers") + "<div>Distribute the subtotal across every department that worked on the job. It must add up exactly; the ledger revenue is not affected.</div></div>" +
        '<div class="table-wrap" style="margin-top:12px"><table class="data"><thead><tr><th>Department</th><th style="width:150px">Amount</th><th style="width:110px">Percent</th><th>Note</th><th></th></tr></thead><tbody id="allocLines"></tbody></table></div>' +
        '<div class="row wrap" style="margin-top:10px"><button class="btn sm" id="allocAdd">' + C.icon("plus") + "Add department</button>" +
        '<button class="btn sm ghost" id="allocAuto">Auto-fill from project</button>' +
        '<div class="spacer"></div><div id="allocStatus" style="font-size:12.5px"></div></div>' +
      "</div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="allocSave">Save allocation</button></div></div>');

    var host = document.getElementById("allocLines");
    var flag = false;

    function recalc() {
      var sum = state.reduce(function (s, l) { return s + round(l.amount); }, 0);
      var pct = state.reduce(function (s, l) { return s + (Number(l.percent) || 0); }, 0);
      var el = document.getElementById("allocStatus");
      var diff = inv.subtotal - sum;
      el.innerHTML = "Allocated <b>" + money(sum) + "</b> of " + money(inv.subtotal) +
        " · " + (diff === 0 ? '<span style="color:var(--ok)">balanced</span>' : '<span style="color:var(--danger)">remaining ' + money(diff) + "</span>") +
        " · " + C.pct(pct, 2);
    }

    function render() {
      host.innerHTML = state.map(function (l, i) {
        return '<tr data-row="' + i + '">' +
          '<td><select class="select" data-f="departmentId">' + options.map(function (o) {
            return '<option value="' + o.id + '"' + (o.id === l.departmentId ? " selected" : "") + ">" + C.esc(o.name) + "</option>";
          }).join("") + "</select></td>" +
          '<td><input class="input" data-f="amount" type="number" min="0" step="1" value="' + (l.amount || 0) + '"></td>' +
          '<td><input class="input" data-f="percent" type="number" min="0" max="100" step="0.01" value="' + (l.percent || 0) + '"></td>' +
          '<td><input class="input" data-f="note" value="' + C.esc(l.note || "") + '" placeholder="What they did"></td>' +
          '<td><button class="icon-btn plain" data-remove="' + i + '">' + C.icon("x") + "</button></td></tr>";
      }).join("");
      recalc();
    }

    host.addEventListener("input", function (e) {
      var tr = e.target.closest("tr[data-row]");
      if (!tr) return;
      var i = Number(tr.getAttribute("data-row"));
      var f = e.target.getAttribute("data-f");
      if (f === "amount") {
        state[i].amount = round(e.target.value);
        state[i].percent = inv.subtotal ? Math.round((state[i].amount / inv.subtotal) * 10000) / 100 : 0;
        tr.querySelector('[data-f="percent"]').value = state[i].percent;
      } else if (f === "percent") {
        state[i].percent = Number(e.target.value) || 0;
        state[i].amount = round((state[i].percent / 100) * inv.subtotal);
        tr.querySelector('[data-f="amount"]').value = state[i].amount;
      } else if (f === "note") {
        state[i].note = e.target.value;
      }
      recalc();
    });
    host.addEventListener("change", function (e) {
      var tr = e.target.closest("tr[data-row]");
      if (tr && e.target.getAttribute("data-f") === "departmentId") {
        state[Number(tr.getAttribute("data-row"))].departmentId = e.target.value;
      }
    });
    host.addEventListener("click", function (e) {
      var b = e.target.closest("[data-remove]");
      if (!b) return;
      state.splice(Number(b.getAttribute("data-remove")), 1);
      render();
    });
    document.getElementById("allocAdd").addEventListener("click", function () {
      state.push({ departmentId: options[0].id, amount: 0, percent: 0, note: "" });
      render();
    });
    document.getElementById("allocAuto").addEventListener("click", function () {
      var project = inv.projectId ? C.byId("projects", inv.projectId) : null;
      if (!project) project = C.coll("projects").find(function (p) { return p.customer === inv.customerName; });
      var guess = project ? (LEGACY_MAP[project.departmentId] || project.departmentId) : "DEP-DIG";
      state = [{ departmentId: dept(guess) ? guess : "DEP-DIG", amount: inv.subtotal, percent: 100, note: "Full job" }];
      render();
    });
    document.getElementById("allocSave").addEventListener("click", function () {
      try {
        ALLOC.save(inv.id, state);
        C.closeLayer(); C.render();
        C.toast("Revenue allocated across " + state.filter(function (l) { return l.amount > 0; }).length + " departments.");
      } catch (err) { C.toast(err.message, "error"); }
    });
    render();
  }

  // ---------------------------------------------------------------- departmental P&L
  S.view.deptPL = S.view.deptPL || {
    from: "2026-10-01", to: C.todayISO(), granularity: "monthly", drill: ""
  };
  var P = S.view.deptPL;

  function periodInvoices() {
    return C.fin.invoices().filter(function (i) {
      return i.date >= P.from && i.date <= P.to && i.status !== "Draft" && i.status !== "Void" && i.journalId;
    });
  }

  function computeDepartmentStats() {
    var invoices = periodInvoices();
    var byId = {};
    function row(id) {
      if (!byId[id]) byId[id] = { id: id, name: deptName(id), revenue: 0, collected: 0, outstanding: 0, cost: 0, invoices: 0 };
      return byId[id];
    }
    invoices.forEach(function (inv) {
      ALLOC.forInvoice(inv.id).forEach(function (a) {
        var r = row(a.departmentId);
        r.revenue += a.amount;
        r.invoices++;
        var share = inv.subtotal ? a.amount / inv.subtotal : 0;
        r.outstanding += Math.max(0, inv.balance || 0) * share;
      });
    });
    // collections in the period, pro-rated to allocation share
    C.fin.payments().forEach(function (pmt) {
      if (pmt.type !== "Receipt" || pmt.date < P.from || pmt.date > P.to) return;
      (pmt.allocations || []).forEach(function (al) {
        if (al.docType !== "invoice") return;
        var inv = C.byId("invoices", al.docId);
        if (!inv || !inv.subtotal) return;
        ALLOC.forInvoice(inv.id).forEach(function (a) {
          row(a.departmentId).collected += al.amount * (a.amount / inv.subtotal);
        });
      });
    });
    // direct costs: ledger lines tagged to a department + project expenses
    C.fin.linesBetween(P.from, P.to).forEach(function (l) {
      if (!l.departmentId) return;
      var acc = C.fin.acc(l.accountId);
      if (!acc || acc.type !== "Expense") return;
      row(l.departmentId).cost += l.debit - l.credit;
    });
    C.coll("projectExpenses").forEach(function (e) {
      if (e.date < P.from || e.date > P.to) return;
      var proj = C.byId("projects", e.projectId);
      if (!proj) return;
      var d = LEGACY_MAP[proj.departmentId] || proj.departmentId;
      if (!dept(d)) return;
      row(d).cost += e.amount;
    });
    C.fin.bills().forEach(function (b) {
      if (b.date < P.from || b.date > P.to || !b.departmentId) return;
      row(b.departmentId).cost += b.subtotal;
    });
    var rows = Object.keys(byId).map(function (k) {
      var r = byId[k];
      r.contribution = r.revenue - r.cost;
      r.margin = r.revenue ? (r.contribution / r.revenue) * 100 : 0;
      return r;
    }).sort(function (a, b) { return b.revenue - a.revenue; });
    var allocated = rows.reduce(function (s, r) { return s + r.revenue; }, 0);
    var invoiced = invoices.reduce(function (s, i) { return s + i.subtotal; }, 0);
    var unallocated = invoices.filter(function (i) { return ALLOC.forInvoice(i.id).length === 0; });
    return { rows: rows, allocated: allocated, invoiced: invoiced, unallocated: unallocated, invoices: invoices };
  }

  function bucketKey(date, granularity) {
    var d = new Date(date + "T00:00:00");
    if (granularity === "daily") return date;
    if (granularity === "weekly") {
      var day = (d.getDay() + 6) % 7;
      var start = new Date(d.getTime() - day * 86400000);
      return start.toISOString().slice(0, 10);
    }
    if (granularity === "monthly") return date.slice(0, 7);
    if (granularity === "quarterly") return date.slice(0, 4) + "-Q" + (Math.floor((d.getMonth()) / 3) + 1);
    return date.slice(0, 4);
  }

  function granularReport(deptId, granularity) {
    var map = {};
    function b(key) {
      if (!map[key]) map[key] = { key: key, revenue: 0, collected: 0, cost: 0 };
      return map[key];
    }
    periodInvoices().forEach(function (inv) {
      ALLOC.forInvoice(inv.id).forEach(function (a) {
        if (deptId && a.departmentId !== deptId) return;
        b(bucketKey(inv.date, granularity)).revenue += a.amount;
      });
    });
    C.fin.payments().forEach(function (pmt) {
      if (pmt.type !== "Receipt" || pmt.date < P.from || pmt.date > P.to) return;
      (pmt.allocations || []).forEach(function (al) {
        if (al.docType !== "invoice") return;
        var inv = C.byId("invoices", al.docId);
        if (!inv || !inv.subtotal) return;
        ALLOC.forInvoice(inv.id).forEach(function (a) {
          if (deptId && a.departmentId !== deptId) return;
          b(bucketKey(pmt.date, granularity)).collected += al.amount * (a.amount / inv.subtotal);
        });
      });
    });
    C.fin.linesBetween(P.from, P.to).forEach(function (l) {
      if (!l.departmentId) return;
      if (deptId && l.departmentId !== deptId) return;
      var acc = C.fin.acc(l.accountId);
      if (!acc || acc.type !== "Expense") return;
      b(bucketKey(l.date, granularity)).cost += l.debit - l.credit;
    });
    return Object.keys(map).sort().map(function (k) {
      var r = map[k];
      r.contribution = r.revenue - r.cost;
      return r;
    });
  }

  C.pages["dept-pl"] = {
    render: function () {
      var stats = computeDepartmentStats();
      var totalCost = stats.rows.reduce(function (s, r) { return s + r.cost; }, 0);
      var totalCollected = stats.rows.reduce(function (s, r) { return s + r.collected; }, 0);
      var totalOutstanding = stats.rows.reduce(function (s, r) { return s + r.outstanding; }, 0);
      var totalContribution = stats.allocated - totalCost;

      return '<div class="stack">' +
        '<div class="row wrap">' +
          '<input class="input" type="date" style="width:auto" value="' + P.from + '" data-change="deptFrom">' +
          '<span class="hint">to</span><input class="input" type="date" style="width:auto" value="' + P.to + '" data-change="deptTo">' +
          '<div class="segmented">' + [["2026-11-01", "This month"], ["2026-10-01", "Last 2 months"], ["2026-01-01", "Year"]].map(function (p) {
            return '<button data-action="deptPreset" data-from="' + p[0] + '">' + p[1] + "</button>";
          }).join("") + "</div>" +
          '<span class="spacer"></span>' +
          '<button class="btn sm" data-action="deptExport">' + C.icon("download") + "CSV</button>" +
        "</div>" +

        '<div class="kpi-grid">' +
          '<div class="kpi c-info"><div class="kpi-label">Invoiced revenue</div><div class="kpi-value" style="font-size:22px">' + money(stats.invoiced) + "</div><div class=\"kpi-foot\">" + stats.invoices.length + " invoices</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Collected</div><div class="kpi-value" style="font-size:22px">' + money(totalCollected) + "</div><div class=\"kpi-foot\">receipts in period</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Outstanding</div><div class="kpi-value" style="font-size:22px">' + money(totalOutstanding) + "</div><div class=\"kpi-foot\">unpaid balances</div></div>" +
          '<div class="kpi c-magenta"><div class="kpi-label">Direct costs</div><div class="kpi-value" style="font-size:22px">' + money(totalCost) + "</div><div class=\"kpi-foot\">department-tagged</div></div>" +
        "</div>" +
        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">Gross contribution</div><div class="kpi-value" style="font-size:22px;color:' + (totalContribution >= 0 ? "var(--ok)" : "var(--danger)") + '">' + money(totalContribution) + "</div></div>" +
          '<div class="kpi"><div class="kpi-label">Contribution margin</div><div class="kpi-value" style="font-size:22px">' + C.pct(stats.allocated ? (totalContribution / stats.allocated) * 100 : 0, 1) + "</div></div>" +
          '<div class="kpi"><div class="kpi-label">Allocated</div><div class="kpi-value" style="font-size:22px">' + C.pct(stats.invoiced ? (stats.allocated / stats.invoiced) * 100 : 0, 1) + "</div><div class=\"kpi-foot\">of invoiced subtotal</div></div>" +
          '<div class="kpi ' + (stats.unallocated.length ? "c-danger" : "c-ok") + '"><div class="kpi-label">Unallocated invoices</div><div class="kpi-value" style="font-size:22px">' + stats.unallocated.length + "</div></div>" +
        "</div>" +

        '<div class="callout ' + (stats.unallocated.length ? "warn" : "") + '">' + C.icon(stats.unallocated.length ? "alertTriangle" : "check") +
          "<div>" + (stats.unallocated.length
            ? "<b>" + stats.unallocated.length + " issued invoices have no departmental allocation</b> (" + money(stats.invoiced - stats.allocated) + "). Open each invoice and allocate its subtotal."
            : "<b>Fully allocated.</b> Departmental revenue reconciles to invoiced subtotal; the general ledger is untouched.") + "</div></div>" +

        '<div class="card"><div class="card-head"><div><h3>Department performance</h3><p>Revenue, collections, outstanding, direct cost and contribution</p></div></div>' +
          '<div class="table-wrap"><table class="data"><thead><tr>' +
          '<th>Department</th><th class="num">Invoices</th><th class="num">Revenue</th><th class="num">Collected</th><th class="num">Outstanding</th><th class="num">Direct cost</th><th class="num">Contribution</th><th class="num">Margin</th><th></th></tr></thead><tbody>' +
          (stats.rows.length ? stats.rows.map(function (r) {
            return '<tr><td><b style="font-weight:600">' + C.esc(r.name) + '</b></td><td class="num">' + r.invoices +
              '</td><td class="num">' + money(r.revenue) + '</td><td class="num">' + money(r.collected) +
              '</td><td class="num">' + money(r.outstanding) + '</td><td class="num">' + money(r.cost) +
              '</td><td class="num" style="font-weight:600;color:' + (r.contribution >= 0 ? "var(--ok)" : "var(--danger)") + '">' + money(r.contribution) +
              '</td><td class="num">' + C.pct(r.margin, 1) + '</td>' +
              '<td class="actions"><button class="btn sm ghost" data-action="deptDrill" data-id="' + r.id + '">Invoices</button></td></tr>';
          }).join("") : '<tr><td colspan="9">' + C.ui.empty("reports", "No allocated invoices in this period", "Allocate invoice revenue to build departmental performance.") + "</td></tr>") +
          (stats.rows.length ? '<tr style="background:var(--surface-2)"><td style="font-weight:700">Total</td><td></td><td class="num" style="font-weight:700">' + money(stats.allocated) +
            '</td><td class="num" style="font-weight:700">' + money(totalCollected) + '</td><td class="num" style="font-weight:700">' + money(totalOutstanding) +
            '</td><td class="num" style="font-weight:700">' + money(totalCost) + '</td><td class="num" style="font-weight:700">' + money(totalContribution) + "</td><td></td><td></td></tr>" : "") +
          "</tbody></table></div></div>" +

        '<div class="card"><div class="card-head"><div><h3>Time series</h3><p>Daily, weekly, monthly, quarterly or annual view</p></div>' +
          '<div class="right"><select class="select" style="width:auto" data-change="deptGran">' +
          ["daily", "weekly", "monthly", "quarterly", "annual"].map(function (g) {
            return '<option value="' + g + '"' + (P.granularity === g ? " selected" : "") + ">" + g.charAt(0).toUpperCase() + g.slice(1) + "</option>";
          }).join("") + '</select><select class="select" style="width:auto" data-change="deptFilter">' +
          '<option value="">All departments</option>' + stats.rows.map(function (r) {
            return '<option value="' + r.id + '"' + (P.drill === r.id ? " selected" : "") + ">" + C.esc(r.name) + "</option>";
          }).join("") + "</select></div></div>" +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Period</th><th class="num">Revenue</th><th class="num">Collected</th><th class="num">Direct cost</th><th class="num">Contribution</th></tr></thead><tbody>' +
          (function () {
            var rows = granularReport(P.drill, P.granularity);
            return rows.length ? rows.map(function (r) {
              return "<tr><td>" + C.esc(r.key) + '</td><td class="num">' + money(r.revenue) + '</td><td class="num">' + money(r.collected) +
                '</td><td class="num">' + money(r.cost) + '</td><td class="num">' + money(r.contribution) + "</td></tr>";
            }).join("") : '<tr><td colspan="5">' + C.ui.empty("calendar", "Nothing in this period") + "</td></tr>";
          })() + "</tbody></table></div></div>" +
        "</div>";
    }
  };

  C.changes.deptFrom = function (d, el) { P.from = el.value; C.render(); };
  C.changes.deptTo = function (d, el) { P.to = el.value; C.render(); };
  C.changes.deptGran = function (d, el) { P.granularity = el.value; C.render(); };
  C.changes.deptFilter = function (d, el) { P.drill = el.value; C.render(); };
  C.actions.deptPreset = function (d) { P.from = d.from; P.to = C.todayISO(); C.render(); };

  C.actions.deptDrill = function (d) {
    var stats = computeDepartmentStats();
    var row = stats.rows.find(function (r) { return r.id === d.id; });
    var invoices = periodInvoices().filter(function (inv) {
      return ALLOC.forInvoice(inv.id).some(function (a) { return a.departmentId === d.id; });
    });
    C.openLayer('<aside class="drawer" role="dialog" aria-modal="true" aria-label="Department invoices">' +
      '<div class="drawer-head"><div style="min-width:0;flex:1"><div class="row" style="gap:6px;margin-bottom:6px">' +
        '<span class="badge cyan">' + C.esc(row.name) + '</span><span class="badge muted">' + invoices.length + " invoices</span></div>" +
        '<h2>' + money(row.revenue) + " revenue</h2><div class=\"sub\">" + C.dateFmt(P.from) + " to " + C.dateFmt(P.to) + "</div></div>" +
        '<button class="icon-btn" data-action="closeLayer">' + C.icon("x") + "</button></div>" +
      '<div class="drawer-body"><div class="table-wrap"><table class="data"><thead><tr><th>Invoice</th><th>Customer</th><th class="num">Allocated</th><th>Status</th></tr></thead><tbody>' +
      invoices.map(function (inv) {
        var a = ALLOC.forInvoice(inv.id).find(function (x) { return x.departmentId === d.id; });
        return '<tr class="clickable" data-action="finInvoiceOpen" data-id="' + inv.id + '"><td class="mono tiny">' + C.esc(inv.number) +
          "</td><td>" + C.esc(inv.customerName) + '</td><td class="num">' + money(a ? a.amount : 0) +
          "</td><td>" + (inv.status || "") + "</td></tr>";
      }).join("") + "</tbody></table></div></div>" +
      '<div class="drawer-foot"><button class="btn primary sm" data-action="closeLayer">Done</button></div></aside>');
  };

  C.actions.deptExport = function () {
    var stats = computeDepartmentStats();
    C.download("benykyms-department-pl.csv", C.toCSV(stats.rows, [
      { key: "name", label: "Department" }, { key: "invoices", label: "Invoices" },
      { key: "revenue", label: "Revenue" }, { key: "collected", label: "Collected" },
      { key: "outstanding", label: "Outstanding" }, { key: "cost", label: "Direct cost" },
      { key: "contribution", label: "Contribution" }, { key: "margin", label: "Margin %" }
    ]), "text/csv;charset=utf-8");
    C.toast("Departmental performance exported.");
  };
})();
