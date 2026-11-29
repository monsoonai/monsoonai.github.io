/* ==========================================================================
   Benykyms EBMS — Phase F: organisation structure and branch governance
   Director with four direct reports (HR Manager, Head of Marketing, Murang'a
   Branch Manager, Thika Branch Manager), branch scoping, configurable reporting
   lines in System Administration and routed approvals.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state;

  var DIRECTOR = "EMP-001";
  var DIRECTOR_2 = "EMP-002";
  var HR_MANAGER = "EMP-003";
  var MARKETING_HEAD = "EMP-004";
  var BM_THIKA = "EMP-005";
  var BM_MURANGA = "EMP-006";
  var OPS_HEAD = "EMP-007";
  var SENIOR = {
    "EMP-001": "Director", "EMP-002": "Director",
    "EMP-003": "HR Manager", "EMP-004": "Head of Marketing",
    "EMP-005": "Thika Branch Manager", "EMP-006": "Murang'a Branch Manager",
    "EMP-007": "Operational Head"
  };

  function coll(k) { return C.coll(k); }
  function emp(id) { return C.emp(id); }
  function employees() { return coll("employees"); }
  function norm(b) { return /murang/i.test(b || "") ? "Muranga" : (b || "Thika"); }
  function branchLabel(b) { return norm(b) === "Muranga" ? "Murang'a" : "Thika"; }
  function isManagerPosition(p) { return /manager|supervisor|head/i.test(p || ""); }

  // ---------------------------------------------------------------- roles
  C.ROLES.push(
    { id: "marketing", label: "Head of Marketing", desc: "Company-wide sales, marketing and customer service" },
    { id: "bm_muranga", label: "Murang'a Branch Manager", desc: "Operational authority over the Murang'a branch" },
    { id: "bm_thika", label: "Thika Branch Manager", desc: "Operational authority over the Thika branch" },
    { id: "ops_muranga", label: "Murang'a Operational Head", desc: "Murang'a operational activities" }
  );

  function addRole(add, pages) {
    pages.forEach(function (p) {
      var list = C.PAGE_ROLES[p];
      if (!list) return;
      if (list.indexOf(add) === -1) list.push(add);
    });
  }
  var SALES_PAGES = ["leads", "pipeline", "followups", "calls", "directory", "reports", "customers", "doc-studio", "activity", "review-inbox", "org"];
  var BRANCH_PAGES = ["ops", "departments", "tasks", "projects", "quality", "assets", "fleet", "documents", "stock", "stock-items", "stock-movements", "stock-take", "stock-reports", "dept-pl", "doc-studio", "activity", "review-inbox", "org", "employees"];
  addRole("marketing", SALES_PAGES);
  addRole("bm_muranga", BRANCH_PAGES);
  addRole("bm_thika", BRANCH_PAGES);
  addRole("ops_muranga", BRANCH_PAGES);
  addRole("staff", ["tasks", "activity", "documents"]);
  if (C.PAGE_ROLES.org) {
    ["director", "hr"].forEach(function (r) { if (C.PAGE_ROLES.org.indexOf(r) === -1) C.PAGE_ROLES.org.push(r); });
  }

  function scope() {
    if (S.ui.role === "bm_muranga" || S.ui.role === "ops_muranga") return "Muranga";
    if (S.ui.role === "bm_thika") return "Thika";
    if (S.ui.role === "staff") {
      var e = C.hr ? C.hr.currentEmployee() : null;
      return e ? norm(e.branch) : "All";
    }
    return "All";
  }
  function allowedBranches() {
    var s = scope();
    return s === "All" ? ["All", "Thika", "Muranga"] : [s];
  }
  function syncScope() {
    var s = scope();
    if (s !== "All") S.ui.branch = s;
    else if (allowedBranches().indexOf(S.ui.branch) === -1) S.ui.branch = "All";
    C.persist();
  }

  // ---------------------------------------------------------------- settings
  function settings() {
    var s = C.byId("orgSettings", "ORG-SETTINGS");
    if (!s) {
      s = {
        id: "ORG-SETTINGS",
        branchApprovalThreshold: 100000,
        branchApprover: "branch_manager",
        companyApprover: "director",
        updatedAt: C.todayISO()
      };
      coll("orgSettings").push(s);
    }
    return s;
  }

  function audit(action, detail) {
    coll("managementAudit").unshift({
      id: C.nextId("MAUD", coll("managementAudit")),
      action: action, detail: detail || "",
      actorRole: S.ui.role,
      actorName: C.hr ? (C.hr.currentEmployee() || {}).fullName || S.ui.role : S.ui.role,
      at: new Date().toISOString()
    });
    C.persist();
  }

  // ---------------------------------------------------------------- migration
  function ensureOrg() {
    var d = emp(DIRECTOR);
    if (d) {
      d.position = "Director";
      d.supervisorId = "";
      d.departmentId = d.departmentId || "DEP-EXE";
    }
    var thika = emp(BM_THIKA);
    if (thika) { thika.position = "Thika Branch Manager"; thika.branch = "Thika"; thika.supervisorId = DIRECTOR; }
    var muranga = emp(BM_MURANGA);
    if (muranga) { muranga.position = "Murang'a Branch Manager"; muranga.branch = "Muranga"; muranga.supervisorId = DIRECTOR; }
    var hr = emp(HR_MANAGER);
    if (hr) { hr.position = "HR Manager"; hr.supervisorId = DIRECTOR; }
    var mkt = emp(MARKETING_HEAD);
    if (mkt) { mkt.position = "Head of Marketing"; mkt.departmentId = "DEP-SLM"; mkt.supervisorId = DIRECTOR; }
    var fin = emp("EMP-035");
    if (fin) { fin.position = "Finance Manager"; fin.supervisorId = DIRECTOR; }

    employees().forEach(function (e) {
      if (SENIOR[e.id] || e.id === "EMP-035") return;
      var dept = e.departmentId, branch = norm(e.branch);
      var supervisor = null;
      if (dept === "DEP-HRM") supervisor = HR_MANAGER;
      else if (dept === "DEP-SLM") supervisor = MARKETING_HEAD;
      else if (dept === "DEP-FIN") supervisor = "EMP-035";
      else if (isManagerPosition(e.position)) supervisor = branch === "Muranga" ? BM_MURANGA : BM_THIKA;
      else {
        var lead = employees().find(function (x) {
          return x.id !== e.id && x.departmentId === dept && norm(x.branch) === branch &&
            isManagerPosition(x.position) && !SENIOR[x.id];
        });
        supervisor = lead ? lead.id : (branch === "Muranga" ? BM_MURANGA : BM_THIKA);
      }
      if (supervisor && supervisor !== e.id) e.supervisorId = supervisor;
    });

    // dept leads report through the branch manager or functional head
    employees().forEach(function (e) {
      if (SENIOR[e.id] || e.id === "EMP-035" || !isManagerPosition(e.position)) return;
      if (e.departmentId === "DEP-HRM") e.supervisorId = HR_MANAGER;
      else if (e.departmentId === "DEP-SLM") e.supervisorId = MARKETING_HEAD;
      else e.supervisorId = norm(e.branch) === "Muranga" ? BM_MURANGA : BM_THIKA;
    });

    coll("staffActivities").forEach(function (a) {
      if (!a.branch) {
        var e = emp(a.employeeId);
        a.branch = e ? e.branch : "Thika";
      }
    });

    if (!coll("managementAudit").some(function (a) { return a.action === "org.structure.initialised"; })) {
      audit("org.structure.initialised", "Director with four direct reports; branch managers and functional heads set.");
    }
    C.persist();
  }

  function validateSupervisor(employee, supervisorId) {
    if (!employee) return "Employee not found.";
    if (/director/i.test(employee.position) && supervisorId) return "Directors do not report to anyone.";
    if (supervisorId === employee.id) return "An employee cannot report to themselves.";
    var sup = emp(supervisorId);
    if (supervisorId && !sup) return "Supervisor not found.";
    if (/branch manager/i.test(employee.position) && supervisorId && ["EMP-003", "EMP-004"].indexOf(supervisorId) !== -1) {
      return "Branch Managers report to the Directors, not HR or Marketing.";
    }
    // cycle check
    var seen = {}, cur = sup;
    while (cur) {
      if (cur.id === employee.id) return "That would create a reporting cycle.";
      if (seen[cur.id]) break;
      seen[cur.id] = 1;
      cur = cur.supervisorId ? emp(cur.supervisorId) : null;
    }
    return "";
  }

  // ---------------------------------------------------------------- routing
  function bmFor(branch) {
    var b = norm(branch);
    return emp(b === "Muranga" ? BM_MURANGA : BM_THIKA);
  }
  function routeFor(opts) {
    var s = settings();
    var amount = Number(opts.amount) || 0;
    var companyWide = !!opts.companyWide;
    if (companyWide || amount >= (s.branchApprovalThreshold || 100000)) {
      return { role: "director", employee: emp(DIRECTOR), label: "Director", reason: companyWide ? "Company-wide approval" : "Above branch threshold" };
    }
    var bm = bmFor(opts.branch);
    return {
      role: norm(opts.branch) === "Muranga" ? "bm_muranga" : "bm_thika",
      employee: bm, label: bm ? bm.position : "Branch Manager", reason: "Branch operational approval"
    };
  }
  function canApproveDoc(d) {
    if (S.ui.role === "director") return true;
    if (S.ui.role === "finance") return true;
    if (S.ui.role === "marketing") return ["Quotation", "Proforma"].indexOf(d.type) !== -1;
    if (S.ui.role === "bm_muranga" || S.ui.role === "bm_thika") {
      if (norm(d.branch) !== scope()) return false;
      if (Number(d.total) >= (settings().branchApprovalThreshold || 100000)) return false;
      return ["Quotation", "Proforma", "DeliveryNote", "PurchaseOrder", "PaymentVoucher"].indexOf(d.type) !== -1;
    }
    return false;
  }

  var ORG = {
    director: DIRECTOR, senior: SENIOR, scope: scope,
    allowedBranches: allowedBranches, syncScope: syncScope,
    settings: settings, audit: audit, routeFor: routeFor,
    canApproveDoc: canApproveDoc, validateSupervisor: validateSupervisor,
    bmFor: bmFor
  };
  C.org = ORG;

  // ---------------------------------------------------------------- migration hook
  function migrate() {
    try {
      if (!localStorage.getItem("benykyms.brand.light")) {
        S.ui.theme = "light";
        localStorage.setItem("benykyms.brand.light", "1");
        C.persist();
      }
    } catch (e) { /* storage unavailable */ }
    if (!window.REAL_DATA) ensureOrg();
    else if (!coll("managementAudit").some(function (a) { return a.action === "org.register.imported"; })) {
      audit("org.register.imported", "Employee master register imported: 21 staff, 2 directors, 1 contractor.");
    }
    settings();
    syncScope();
    coll("staffActivities").forEach(function (a) {
      if (!a.branch) {
        var e = emp(a.employeeId);
        a.branch = e ? e.branch : "Thika";
      }
    });

    if (!coll("managementAudit").some(function (a) { return a.action === "org.structure.initialised"; })) {
      audit("org.structure.initialised", "Reporting hierarchy configured.");
    }
  }
  window.__EBMS_MIGRATIONS__ = window.__EBMS_MIGRATIONS__ || [];
  window.__EBMS_MIGRATIONS__.push(function () { migrate(); });

  // ---------------------------------------------------------------- organisation chart
  C.pages.org = {
    render: function () {
      var directors = employees().filter(function (e) { return /director/i.test(e.position); });
      var seniors = [
        { id: HR_MANAGER, title: "HR Manager", scope: "Both branches · HR", reportsTo: "Directors" },
        { id: MARKETING_HEAD, title: "Head of Marketing", scope: "Both branches · Sales & Marketing", reportsTo: "Directors" },
        { id: BM_THIKA, title: "Thika Branch Manager", scope: "Thika operations", reportsTo: "Directors" },
        { id: BM_MURANGA, title: "Murang'a Branch Manager", scope: "Murang'a operations", reportsTo: "Directors" },
        { id: OPS_HEAD, title: "Operational Head", scope: "Murang'a operations", reportsTo: "Murang'a Branch Manager" }
      ];
      function card(p, tone) {
        var e = emp(p.id);
        var reports = employees().filter(function (x) { return x.supervisorId === p.id; });
        return '<div class="card" style="border-top:3px solid ' + (tone || "var(--accent)") + '">' +
          '<div class="card-body">' +
          '<div class="row" style="justify-content:space-between;align-items:flex-start">' +
          '<div><div class="tiny muted">' + C.esc(p.title) + '</div><h3 style="margin:4px 0 2px">' + C.esc(e ? e.fullName : "Vacant") + "</h3>" +
          '<div class="tiny faint">' + C.esc(p.scope) + "</div></div>" +
          '<span class="badge ' + (tone ? "cyan" : "slate") + '">' + reports.length + " reports</span></div>" +
          '<div class="hint" style="margin-top:8px">Reports to <b>' + C.esc(p.reportsTo || "Directors") + "</b></div>" +
          "</div></div>";
      }
      function deptGroups(supervisorId, branch) {
        var list = employees().filter(function (e) {
          return e.supervisorId === supervisorId && e.status !== "Exited";
        });
        var byDept = {};
        list.forEach(function (e) {
          (byDept[e.departmentId] = byDept[e.departmentId] || []).push(e);
        });
        if (!Object.keys(byDept).length) return '<div class="hint">No direct reports.</div>';
        return Object.keys(byDept).map(function (d) {
          return '<div style="margin-bottom:10px"><div class="tiny muted" style="margin-bottom:4px">' + C.esc(C.deptName(d)) + "</div>" +
            byDept[d].map(function (e) {
              return '<div class="row" style="justify-content:space-between;padding:3px 0;font-size:12px"><span>' + C.esc(e.fullName) +
                '</span><span class="tiny faint">' + C.esc(e.position) + "</span></div>";
            }).join("") + "</div>";
        }).join("");
      }
      function branchGroups(branch, excludeId) {
        var list = employees().filter(function (e) {
          return norm(e.branch) === branch && e.id !== excludeId && e.status !== "Exited" &&
            !e.companyWide && !/director/i.test(e.position);
        });
        var byDept = {};
        list.forEach(function (e) { (byDept[e.departmentId] = byDept[e.departmentId] || []).push(e); });
        if (!Object.keys(byDept).length) return '<div class="hint">No staff recorded.</div>';
        return Object.keys(byDept).map(function (d) {
          return '<div style="margin-bottom:10px"><div class="tiny muted" style="margin-bottom:4px">' + C.esc(C.deptName(d)) + "</div>" +
            byDept[d].map(function (e) {
              var sup = emp(e.supervisorId);
              return '<div class="row" style="justify-content:space-between;padding:3px 0;font-size:12px"><span>' + C.esc(e.fullName) +
                '</span><span class="tiny faint">' + C.esc(e.position) + (sup ? " · " + C.esc(sup.fullName) : "") + "</span></div>";
            }).join("") + "</div>";
        }).join("");
      }
      var invalid = employees().filter(function (e) {
        return /branch manager/i.test(e.position) && e.supervisorId &&
          [DIRECTOR, DIRECTOR_2].indexOf(e.supervisorId) === -1;
      });
      return '<div class="stack">' +
        (invalid.length ? '<div class="callout warn">' + C.icon("alertTriangle") + "<div><b>Hierarchy warning:</b> a Branch Manager is not reporting to the Director. Open System Administration to correct it.</div></div>" : "") +
        '<div class="card" style="border-top:3px solid var(--brand)"><div class="card-body" style="text-align:center">' +
          '<div class="badge cyan">Directors</div><h2 style="margin:6px 0 2px">' +
          C.esc(directors.map(function (e) { return e.fullName; }).join("  ·  ") || "Directors") + "</h2>" +
          '<div class="tiny muted">Overall authority over Benykyms Printers · Thika and Murang\'a</div></div></div>' +
        '<div style="text-align:center;color:var(--muted);font-size:18px">│</div>' +
        '<div class="grid" style="grid-template-columns:repeat(2,1fr)">' + seniors.map(function (s) { return card(s, true); }).join("") + "</div>" +
        '<div class="grid split-2-1" style="margin-top:8px">' +
          '<div class="card"><div class="card-head"><div><h3>Thika branch</h3><p>Departmental reports through the Thika Branch Manager</p></div></div>' +
            '<div class="card-body">' + branchGroups("Thika", BM_THIKA) + "</div></div>" +
          '<div class="card"><div class="card-head"><div><h3>Murang\'a branch</h3><p>Departmental reports through the Murang\'a Branch Manager</p></div></div>' +
            '<div class="card-body">' + branchGroups("Muranga", BM_MURANGA) + "</div></div>" +
        "</div>" +
        '<div class="grid" style="grid-template-columns:repeat(2,1fr)">' +
          '<div class="card"><div class="card-head"><div><h3>HR function</h3><p>Company-wide employee administration</p></div></div><div class="card-body">' +
            deptGroups(HR_MANAGER, "") + "</div></div>" +
          '<div class="card"><div class="card-head"><div><h3>Marketing & sales function</h3><p>Company-wide sales and customer service</p></div></div><div class="card-body">' +
            deptGroups(MARKETING_HEAD, "") + "</div></div>" +
        "</div>" +
        '<div class="hint">Reporting lines are configurable in <b>System → Administration</b>. Directors sit at the top; HR and Marketing do not supervise Branch Managers.</div>' +
        "</div>";
    }
  };

  // ---------------------------------------------------------------- administration
  S.view.admin = S.view.admin || { q: "" };
  var AV = S.view.admin;

  C.pages.admin = {
    render: function () {
      var s = settings();
      var seniors = [
        { id: DIRECTOR, title: "Director" },
        { id: DIRECTOR_2, title: "Director" },
        { id: HR_MANAGER, title: "HR Manager" },
        { id: MARKETING_HEAD, title: "Head of Marketing" },
        { id: BM_THIKA, title: "Thika Branch Manager" },
        { id: BM_MURANGA, title: "Murang'a Branch Manager" },
        { id: OPS_HEAD, title: "Operational Head" }
      ];
      var staff = employees().filter(function (e) {
        if (!AV.q) return true;
        var q = AV.q.toLowerCase();
        return (e.fullName + " " + e.number + " " + e.position).toLowerCase().indexOf(q) !== -1;
      }).sort(function (a, b) { return a.fullName.localeCompare(b.fullName); }).slice(0, 40);
      var invalid = employees().filter(function (e) {
        return /branch manager/i.test(e.position) && e.supervisorId && [DIRECTOR, DIRECTOR_2].indexOf(e.supervisorId) === -1;
      });
      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">Senior positions</div><div class="kpi-value">7</div><div class="kpi-foot">Directors + 5 heads</div></div>' +
          '<div class="kpi ' + (invalid.length ? "c-danger" : "c-ok") + '"><div class="kpi-label">Hierarchy issues</div><div class="kpi-value">' + invalid.length + "</div></div>" +
          '<div class="kpi c-info"><div class="kpi-label">Branch threshold</div><div class="kpi-value" style="font-size:18px">' + C.money(s.branchApprovalThreshold) + "</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Audit entries</div><div class="kpi-value">' + coll("managementAudit").length + "</div></div>" +
        "</div>" +
        '<div class="card"><div class="card-head"><div><h3>Senior management reporting</h3><p>Directors at the top; functional and branch heads below</p></div></div>' +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Position</th><th>Employee</th><th>Reports to</th><th></th></tr></thead><tbody>' +
          seniors.map(function (x) {
            var e = emp(x.id);
            return '<tr><td><b>' + C.esc(x.title) + "</b></td><td>" + C.esc(e ? e.fullName : "Vacant") +
              '</td><td><select class="select" style="width:auto;height:28px" id="sup-' + x.id + '">' +
              employees().map(function (p) {
                return '<option value="' + p.id + '"' + (e && e.supervisorId === p.id ? " selected" : "") + ">" + C.esc(p.fullName) + "</option>";
              }).join("") + '</select></td><td class="actions">' +
              (/director/i.test(e ? e.position : "") ? '<span class="badge slate">Top</span>' : '<button class="btn sm" data-action="orgSupSave" data-id="' + x.id + '">Save</button>') +
              "</td></tr>";
          }).join("") + "</tbody></table></div></div>" +
        '<div class="card"><div class="card-head"><div><h3>Approval routing</h3><p>Branch operational approvals go to the Branch Manager; major items to the Director</p></div></div>' +
          '<div class="card-body"><div class="form-grid">' +
            '<div class="field"><span>Branch approval threshold (KES)</span><input class="input" type="number" id="orgThreshold" value="' + s.branchApprovalThreshold + '"></div>' +
            '<div class="field"><span>Branch approver</span><input class="input" value="Branch Manager" disabled></div>' +
            '<div class="field"><span>Company-wide approver</span><input class="input" value="Director" disabled></div>' +
          "</div>" +
          '<div class="hint" style="margin-top:8px">Examples: ' +
            ["Thika", "Muranga"].map(function (b) {
              var r = routeFor({ branch: b, amount: 50000 });
              return branchLabel(b) + " 50K → <b>" + C.esc(r.label) + "</b>";
            }).join(" · ") + " · company-wide → <b>Director</b></div>" +
          '<button class="btn sm primary" style="margin-top:8px" data-action="orgThresholdSave">Save routing</button></div></div>' +
        '<div class="card"><div class="card-head"><div><h3>Reporting lines</h3><p>Configurable for every employee; cycles are blocked</p></div>' +
          '<div class="right"><input class="input search" id="adminSearch" data-input="adminQ" placeholder="Search staff…" value="' + C.esc(AV.q) + '"></div></div>' +
          '<div class="table-wrap" style="max-height:420px;overflow-y:auto"><table class="data"><thead><tr><th>Employee</th><th>Position</th><th>Branch</th><th>Reports to</th><th></th></tr></thead><tbody>' +
          staff.map(function (e) {
            return '<tr><td><div class="cell-main">' + C.esc(e.fullName) + '</div><div class="cell-sub mono">' + C.esc(e.number) + "</div></td>" +
              '<td class="tiny muted">' + C.esc(e.position) + '</td><td class="tiny">' + C.esc(branchLabel(e.branch)) + "</td>" +
              '<td><select class="select" style="width:auto;height:28px" id="rsup-' + e.id + '">' +
              '<option value="">— none —</option>' + employees().filter(function (p) { return p.id !== e.id; }).map(function (p) {
                return '<option value="' + p.id + '"' + (e.supervisorId === p.id ? " selected" : "") + ">" + C.esc(p.fullName) + " · " + C.esc(p.position) + "</option>";
              }).join("") + '</select></td><td class="actions"><button class="btn sm ghost" data-action="orgSupSave" data-id="' + e.id + '">Save</button></td></tr>';
          }).join("") + "</tbody></table></div></div>" +
        '<div class="card"><div class="card-head"><div><h3>Management audit trail</h3><p>Reporting, routing and structural changes</p></div></div>' +
          '<div class="table-wrap"><table class="data"><thead><tr><th>When</th><th>Action</th><th>Detail</th><th>Actor</th></tr></thead><tbody>' +
          (coll("managementAudit").slice(0, 15).map(function (a) {
            return '<tr><td class="tiny">' + C.timeAgo(a.at) + "</td><td>" + C.esc(a.action) + '</td><td class="tiny muted">' + C.esc(a.detail) +
              '</td><td class="tiny">' + C.esc(a.actorName) + "</td></tr>";
          }).join("") || '<tr><td colspan="4">' + C.ui.empty("history", "No management actions yet") + "</td></tr>") +
          "</tbody></table></div></div>" +
        "</div>";
    }
  };

  C.inputs.adminQ = C.debounce(function (d, el) { AV.q = el.value; C.render(); }, 170);
  C.actions.orgSupSave = function (d) {
    var e = emp(d.id);
    var sel = document.getElementById((SENIOR[d.id] ? "sup-" : "rsup-") + d.id);
    if (!e || !sel) return;
    var supId = sel.value;
    var error = validateSupervisor(e, supId);
    if (error) { C.toast(error, "error"); return; }
    e.supervisorId = supId;
    audit("org.reporting.changed", e.fullName + " now reports to " + ((emp(supId) || {}).fullName || "nobody"));
    C.persist(); C.render();
    C.toast("Reporting line updated.");
  };
  C.actions.orgThresholdSave = function () {
    var v = Number(document.getElementById("orgThreshold").value) || 100000;
    settings().branchApprovalThreshold = v;
    settings().updatedAt = C.todayISO();
    audit("org.routing.changed", "Branch approval threshold set to " + C.money(v));
    C.persist(); C.render();
    C.toast("Approval routing saved.");
  };
})();
