/* ==========================================================================
   Benykyms EBMS — Phase E: performance management and integration hardening
   Role KPIs, scorecards, evaluations, daily-to-monthly reports, period locks,
   bill departmental allocation and reconciliation checks.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state, FIN = C.fin, STK = C.stock;

  function coll(k) { return C.coll(k); }
  function money(v) { return C.money(v); }
  function num(v) { return C.num(v); }
  function today() { return C.todayISO(); }
  function emp(id) { return C.emp(id); }
  function deptName(id) { return C.deptName(id); }
  function round(x) { return Math.round(Number(x) || 0); }
  function monthOf(date) { return String(date || "").slice(0, 7); }
  function norm(b) { return /murang/i.test(b || "") ? "Murang'a" : (b || "Thika"); }

  // ---------------------------------------------------------------- period locks
  var LOCKS = {
    periodOf: function (date) { return monthOf(date); },
    isLocked: function (date) {
      var p = monthOf(date);
      return coll("periodLocks").some(function (l) { return l.period === p && l.status === "Locked"; });
    },
    get: function (period) { return coll("periodLocks").find(function (l) { return l.period === period; }); },
    lock: function (period) {
      var rec = LOCKS.get(period);
      if (!rec) {
        rec = { id: "LOCK-" + period, period: period, status: "Locked", lockedBy: S.ui.role, lockedAt: new Date().toISOString() };
        coll("periodLocks").push(rec);
      } else {
        rec.status = "Locked"; rec.lockedBy = S.ui.role; rec.lockedAt = new Date().toISOString();
      }
      C.persist();
      return rec;
    },
    unlock: function (period) {
      var rec = LOCKS.get(period);
      if (rec) { rec.status = "Open"; rec.unlockedBy = S.ui.role; rec.unlockedAt = new Date().toISOString(); }
      C.persist();
      return rec;
    }
  };
  C.locks = LOCKS;

  // ---------------------------------------------------------------- bill departments
  function billDepartment(bill) {
    if (bill.departmentId) return bill.departmentId;
    var first = (bill.lines || [])[0];
    var acc = first ? FIN.acc(first.accountId) : null;
    var name = ((acc && acc.name) || "").toLowerCase();
    if (/material|vinyl|paper|ink|media|acrylic/.test(name)) return "DEP-DIG";
    if (/repair|maintenance/.test(name)) return "DEP-CNC";
    if (/fuel|transport|delivery/.test(name)) return "DEP-LOG";
    if (/marketing|advert/.test(name)) return "DEP-SLM";
    if (/rent|utilit|electric|water|insurance|office/.test(name)) return "DEP-ADM";
    return "DEP-DIG";
  }

  // ---------------------------------------------------------------- seed
  function seedKpis() {
    if (coll("roleKpis").length) return;
    var roles = ["All", "Production Manager", "Graphic Designer", "Large Format Operator", "Sales Executive", "Customer Care Officer", "Finance Manager"];
    roles.forEach(function (role, ri) {
      [
        { name: "Jobs completed", metric: "completed", target: 20, unit: "jobs", weight: 40, frequency: "Monthly" },
        { name: "On-time delivery", metric: "onTime", target: 90, unit: "%", weight: 30, frequency: "Monthly" },
        { name: "Rework control", metric: "reworkRate", target: 5, unit: "%", weight: 20, frequency: "Monthly" },
        { name: "Activity logging", metric: "compliance", target: 85, unit: "%", weight: 10, frequency: "Monthly" }
      ].forEach(function (k, i) {
        coll("roleKpis").push({
          id: "RKPI-" + (ri + 1) + "-" + (i + 1), role: role, name: k.name, metric: k.metric,
          target: k.target, unit: k.unit, weight: k.weight, frequency: k.frequency, active: true
        });
      });
    });
  }

  function seedEvaluations() {
    if (window.REAL_DATA || coll("performanceResults").length) return;
    var staff = coll("staffActivities").map(function (a) { return a.employeeId; });
    var unique = staff.filter(function (v, i, arr) { return arr.indexOf(v) === i; }).slice(0, 8);
    unique.forEach(function (id, i) {
      var quality = 3 + (i % 3), productivity = 3 + ((i + 1) % 3);
      coll("performanceResults").push({
        id: "PRF-" + String(i + 1).padStart(3, "0"),
        employeeId: id, period: "2026-11", quality: quality, productivity: productivity,
        kpiScore: 58 + (i * 5) % 35,
        overall: Math.round((0.6 * (58 + (i * 5) % 35) + 0.2 * quality * 20 + 0.2 * productivity * 20) * 10) / 10,
        evaluatorId: (coll("employees").find(function (e) { return e.position === "Production Manager"; }) || {}).id || "",
        comment: i % 2 ? "Consistent output, watch rework." : "Strong month, good turnaround.",
        improvementPlan: i % 3 === 0 ? "Reduce rework by checking proofs before print." : "",
        status: "Final", evaluatedAt: "2026-11-26"
      });
    });
  }

  function assignBillDepartments() {
    FIN.bills().forEach(function (b) {
      if (!b.departmentId) {
        b.departmentId = billDepartment(b);
        b.deptAssigned = "auto";
      }
    });
    C.persist();
  }

  function migrate() {
    seedKpis();
    seedEvaluations();
    assignBillDepartments();
    if (!window.REAL_DATA && !LOCKS.get("2026-09")) {
      coll("periodLocks").push({
        id: "LOCK-2026-09", period: "2026-09", status: "Locked",
        lockedBy: "director", lockedAt: "2026-10-02T09:00:00.000Z"
      });
    }
    C.persist();
  }
  window.__EBMS_MIGRATIONS__ = window.__EBMS_MIGRATIONS__ || [];
  window.__EBMS_MIGRATIONS__.push(function () { migrate(); });

  // ---------------------------------------------------------------- performance data
  function workingDays(month) {
    var y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
    var days = new Date(y, m, 0).getDate(), count = 0;
    for (var d = 1; d <= days; d++) {
      var wd = new Date(y, m - 1, d).getDay();
      if (wd !== 0 && wd !== 6) count++;
    }
    return count;
  }

  function metricsFor(employeeId, month) {
    var acts = coll("staffActivities").filter(function (a) {
      return a.employeeId === employeeId && String(a.date).slice(0, 7) === month;
    });
    var completed = acts.filter(function (a) { return a.stage === "Completed"; });
    var onTime = completed.filter(function (a) { return a.actualCompletion && a.actualCompletion <= a.expectedCompletion; }).length;
    var rework = acts.filter(function (a) {
      return a.stage === "Rework Required" || ["Corrections", "Rejected"].indexOf(a.reviewStatus) !== -1;
    }).length;
    var loggedDays = acts.map(function (a) { return a.date; }).filter(function (v, i, arr) { return arr.indexOf(v) === i; }).length;
    var wd = workingDays(month);
    return {
      activities: acts.length,
      completed: completed.length,
      onTime: onTime,
      onTimePct: completed.length ? (onTime / completed.length) * 100 : 0,
      rework: rework,
      reworkRate: acts.length ? (rework / acts.length) * 100 : 0,
      loggedDays: loggedDays,
      compliance: wd ? Math.min(100, (loggedDays / wd) * 100) : 0,
      workingDays: wd
    };
  }

  function actualFor(metric, m) {
    if (metric === "completed") return m.completed;
    if (metric === "onTime") return m.onTimePct;
    if (metric === "reworkRate") return m.reworkRate;
    if (metric === "compliance") return m.compliance;
    return 0;
  }
  function scoreFor(kpi, actual) {
    if (kpi.metric === "reworkRate") {
      return Math.max(0, Math.min(100, actual <= kpi.target ? 100 : 100 - (actual - kpi.target) * 5));
    }
    if (!kpi.target) return 0;
    return Math.max(0, Math.min(120, (actual / kpi.target) * 100));
  }

  function kpisFor(role) {
    var list = coll("roleKpis").filter(function (k) { return k.active !== false && k.role === role; });
    if (!list.length) list = coll("roleKpis").filter(function (k) { return k.active !== false && k.role === "All"; });
    return list;
  }

  function scorecard(employee, month) {
    var m = metricsFor(employee.id, month);
    var kpis = kpisFor(employee.position);
    var weighted = 0, weightSum = 0;
    var rows = kpis.map(function (k) {
      var actual = actualFor(k.metric, m);
      var score = scoreFor(k, actual);
      weighted += score * k.weight;
      weightSum += k.weight;
      return { kpi: k, actual: actual, score: score };
    });
    var kpiScore = weightSum ? weighted / weightSum : 0;
    var evalRec = coll("performanceResults").filter(function (r) {
      return r.employeeId === employee.id && r.period === month;
    }).sort(function (a, b) { return String(b.evaluatedAt).localeCompare(String(a.evaluatedAt)); })[0];
    var quality = evalRec ? evalRec.quality : 3;
    var productivity = evalRec ? evalRec.productivity : 3;
    var overall = 0.6 * kpiScore + 0.2 * quality * 20 + 0.2 * productivity * 20;
    return {
      employee: employee, metrics: m, kpis: rows, kpiScore: kpiScore,
      quality: quality, productivity: productivity, overall: overall, evaluation: evalRec
    };
  }

  // ---------------------------------------------------------------- performance page
  S.view.perf = S.view.perf || { tab: "scorecards", month: "2026-11", dept: "", gran: "weekly" };
  var PV = S.view.perf;

  C.pages["perf-centre"] = {
    render: function () {
      var tabs = [["scorecards", "Scorecards"], ["kpis", "KPI setup"], ["reports", "Reports"]];
      var body = "";
      if (PV.tab === "scorecards") body = scorecardsTab();
      else if (PV.tab === "kpis") body = kpisTab();
      else body = reportsTab();
      return '<div class="stack">' +
        '<div class="row wrap"><div class="segmented">' + tabs.map(function (t) {
          return '<button class="' + (PV.tab === t[0] ? "active" : "") + '" data-action="perfTab" data-tab="' + t[0] + '">' + t[1] + "</button>";
        }).join("") + "</div>" +
        (PV.tab === "kpis" ? "" : '<input class="input" type="month" style="width:auto" value="' + PV.month + '" data-change="perfMonth">') +
        (PV.tab === "scorecards" ? '<select class="select" style="width:auto" data-change="perfDept"><option value="">All departments</option>' +
          C.uniq(coll("employees").map(function (e) { return e.departmentId; })).sort().map(function (d) {
            return '<option value="' + d + '"' + (d === PV.dept ? " selected" : "") + ">" + C.esc(deptName(d)) + "</option>";
          }).join("") + "</select>" : "") +
        (PV.tab === "reports" ? '<select class="select" style="width:auto" data-change="perfGran">' +
          ["daily", "weekly", "monthly"].map(function (g) {
            return '<option value="' + g + '"' + (g === PV.gran ? " selected" : "") + ">" + g.charAt(0).toUpperCase() + g.slice(1) + "</option>";
          }).join("") + "</select>" : "") +
        '<span class="spacer"></span><button class="btn sm" data-action="perfExport">' + C.icon("download") + "CSV</button>" +
        (PV.tab === "kpis" ? '<button class="btn sm primary" data-action="kpiAdd">' + C.icon("plus") + "KPI</button>" : "") +
        "</div>" + body + "</div>";
    }
  };

  function scorecardsTab() {
    var rows = coll("employees").filter(function (e) {
      return e.status !== "Exited" && (!PV.dept || e.departmentId === PV.dept);
    }).slice(0, 60).map(function (e) { return scorecard(e, PV.month); })
      .sort(function (a, b) { return b.overall - a.overall; });
    var avg = rows.length ? rows.reduce(function (s, r) { return s + r.overall; }, 0) / rows.length : 0;
    return '<div class="kpi-grid">' +
      '<div class="kpi"><div class="kpi-label">Staff scored</div><div class="kpi-value">' + rows.length + "</div><div class=\"kpi-foot\">" + PV.month + "</div></div>" +
      '<div class="kpi c-ok"><div class="kpi-label">Average score</div><div class="kpi-value">' + C.pct(avg, 1) + "</div></div>" +
      '<div class="kpi c-info"><div class="kpi-label">Evaluated</div><div class="kpi-value">' + rows.filter(function (r) { return r.evaluation; }).length + "</div></div>" +
      '<div class="kpi c-yellow"><div class="kpi-label">Below 60</div><div class="kpi-value">' + rows.filter(function (r) { return r.overall < 60; }).length + "</div></div>" +
      "</div>" +
      '<div class="card"><div class="table-wrap"><table class="data"><thead><tr>' +
      '<th>Employee</th><th>Department</th><th class="num">Done</th><th class="num">On time</th><th class="num">Rework</th>' +
      '<th class="num">KPI</th><th class="num">Quality</th><th class="num">Productivity</th><th class="num">Overall</th><th></th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) {
        return '<tr><td><div class="cell-main">' + C.esc(r.employee.fullName) + '</div><div class="cell-sub">' + C.esc(r.employee.position) + "</div></td>" +
          '<td class="tiny muted">' + C.esc(deptName(r.employee.departmentId)) + "</td>" +
          '<td class="num">' + r.metrics.completed + '</td><td class="num">' + C.pct(r.metrics.onTimePct, 0) +
          '</td><td class="num">' + C.pct(r.metrics.reworkRate, 0) + '</td>' +
          '<td class="num">' + C.pct(r.kpiScore, 0) + '</td><td class="num">' + r.quality + "/5</td><td class=\"num\">" + r.productivity + "/5</td>" +
          '<td class="num" style="font-weight:700;color:' + (r.overall >= 70 ? "var(--ok)" : r.overall >= 50 ? "var(--warn)" : "var(--danger)") + '">' + C.pct(r.overall, 1) + "</td>" +
          '<td class="actions"><button class="btn sm ghost" data-action="perfEval" data-id="' + r.employee.id + '">Evaluate</button>' +
          '<button class="btn sm ghost" data-action="perfDetail" data-id="' + r.employee.id + '">Detail</button></td></tr>';
      }).join("") : '<tr><td colspan="10">' + C.ui.empty("target", "No staff match") + "</td></tr>") +
      "</tbody></table></div></div>";
  }

  function kpisTab() {
    var list = coll("roleKpis").slice().sort(function (a, b) {
      return (a.role + a.name).localeCompare(b.role + b.name);
    });
    return '<div class="card"><div class="table-wrap"><table class="data"><thead><tr>' +
      '<th>Role</th><th>KPI</th><th>Metric</th><th class="num">Target</th><th class="num">Weight</th><th>Frequency</th><th>Status</th><th></th></tr></thead><tbody>' +
      (list.length ? list.map(function (k) {
        return "<tr><td>" + C.esc(k.role) + "</td><td><b>" + C.esc(k.name) + '</b></td><td class="tiny muted">' + C.esc(k.metric) +
          '</td><td class="num">' + k.target + " " + C.esc(k.unit) + '</td><td class="num">' + k.weight +
          "</td><td>" + C.esc(k.frequency) + "</td><td>" + (k.active === false ? '<span class="badge slate">Off</span>' : '<span class="badge green">On</span>') +
          '</td><td class="actions"><button class="btn sm ghost" data-action="kpiEdit" data-id="' + k.id + '">Edit</button></td></tr>';
      }).join("") : '<tr><td colspan="8">' + C.ui.empty("target", "No KPIs configured") + "</td></tr>") +
      "</tbody></table></div></div>";
  }

  function bucket(date, gran) {
    if (gran === "daily") return date;
    if (gran === "monthly") return String(date).slice(0, 7);
    var d = new Date(date + "T00:00:00");
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  }

  function reportsTab() {
    var acts = coll("staffActivities").filter(function (a) { return String(a.date).slice(0, 7) === PV.month; });
    var map = {};
    acts.forEach(function (a) {
      var key = bucket(a.date, PV.gran);
      if (!map[key]) map[key] = { key: key, completed: 0, onTime: 0, rework: 0, staff: {} };
      var b = map[key];
      if (a.stage === "Completed") {
        b.completed++;
        if (a.actualCompletion && a.actualCompletion <= a.expectedCompletion) b.onTime++;
      }
      if (a.stage === "Rework Required" || ["Corrections", "Rejected"].indexOf(a.reviewStatus) !== -1) b.rework++;
      b.staff[a.employeeId] = 1;
    });
    var rows = Object.keys(map).sort().map(function (k) {
      var b = map[k];
      return { key: k, completed: b.completed, onTime: b.completed ? (b.onTime / b.completed) * 100 : 0, rework: b.rework, staff: Object.keys(b.staff).length };
    });
    return '<div class="card"><div class="card-head"><div><h3>Performance by ' + PV.gran + '</h3><p>' + PV.month + " · activity ledger</p></div></div>" +
      '<div class="table-wrap"><table class="data"><thead><tr><th>Period</th><th class="num">Staff active</th><th class="num">Completed</th><th class="num">On time</th><th class="num">Rework</th></tr></thead><tbody>' +
      (rows.length ? rows.map(function (r) {
        return "<tr><td>" + C.esc(r.key) + '</td><td class="num">' + r.staff + '</td><td class="num">' + r.completed +
          '</td><td class="num">' + C.pct(r.onTime, 0) + '</td><td class="num">' + r.rework + "</td></tr>";
      }).join("") : '<tr><td colspan="5">' + C.ui.empty("calendar", "No activity in this month") + "</td></tr>") +
      "</tbody></table></div></div>";
  }

  C.actions.perfTab = function (d) { PV.tab = d.tab; C.render(); };
  C.changes.perfMonth = function (d, el) { PV.month = el.value; C.render(); };
  C.changes.perfDept = function (d, el) { PV.dept = el.value; C.render(); };
  C.changes.perfGran = function (d, el) { PV.gran = el.value; C.render(); };
  C.actions.perfExport = function () {
    var rows = coll("employees").filter(function (e) { return e.status !== "Exited" && (!PV.dept || e.departmentId === PV.dept); })
      .map(function (e) {
        var r = scorecard(e, PV.month);
        return { employee: e.fullName, department: deptName(e.departmentId), completed: r.metrics.completed, onTime: r.metrics.onTimePct, rework: r.metrics.reworkRate, kpi: r.kpiScore, quality: r.quality, productivity: r.productivity, overall: r.overall };
      });
    C.download("benykyms-performance-" + PV.month + ".csv", C.toCSV(rows, [
      { key: "employee", label: "Employee" }, { key: "department", label: "Department" },
      { key: "completed", label: "Completed" }, { key: "onTime", label: "On time %" },
      { key: "rework", label: "Rework %" }, { key: "kpi", label: "KPI score" },
      { key: "quality", label: "Quality" }, { key: "productivity", label: "Productivity" },
      { key: "overall", label: "Overall" }
    ]), "text/csv;charset=utf-8");
    C.toast("Performance report exported.");
  };

  C.actions.perfEval = function (d) {
    var e = emp(d.id);
    if (!e) return;
    var rec = coll("performanceResults").filter(function (r) { return r.employeeId === e.id && r.period === PV.month; })[0];
    var r = scorecard(e, PV.month);
    C.openLayer('<div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><div><h2>Evaluate ' + C.esc(e.fullName) + "</h2>" +
      "<p>" + PV.month + " · KPI score " + C.pct(r.kpiScore, 1) + "</p></div>" +
      '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body"><div class="form-grid">' +
        '<div class="field"><span>Quality (1–5)</span><select class="select" id="evQuality">' + [1, 2, 3, 4, 5].map(function (n) { return "<option" + ((rec ? rec.quality : 3) === n ? " selected" : "") + ">" + n + "</option>"; }).join("") + "</select></div>" +
        '<div class="field"><span>Productivity (1–5)</span><select class="select" id="evProd">' + [1, 2, 3, 4, 5].map(function (n) { return "<option" + ((rec ? rec.productivity : 3) === n ? " selected" : "") + ">" + n + "</option>"; }).join("") + "</select></div>" +
        '<div class="field full"><span>Manager comment</span><textarea class="textarea" id="evComment">' + C.esc(rec ? rec.comment : "") + "</textarea></div>" +
        '<div class="field full"><span>Improvement plan</span><textarea class="textarea" id="evPlan">' + C.esc(rec ? rec.improvementPlan : "") + "</textarea></div>" +
      "</div></div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="evSave">Save evaluation</button></div></div>');
    document.getElementById("evSave").addEventListener("click", function () {
      var quality = Number(document.getElementById("evQuality").value);
      var productivity = Number(document.getElementById("evProd").value);
      var overall = Math.round((0.6 * r.kpiScore + 0.2 * quality * 20 + 0.2 * productivity * 20) * 10) / 10;
      var out = rec;
      if (!out) {
        out = { id: C.nextId("PRF", coll("performanceResults")), employeeId: e.id, period: PV.month, evaluatorId: C.hr ? C.hr.currentEmployee().id : "", evaluatedAt: today(), status: "Final" };
        coll("performanceResults").push(out);
      }
      out.quality = quality; out.productivity = productivity;
      out.comment = document.getElementById("evComment").value;
      out.improvementPlan = document.getElementById("evPlan").value;
      out.kpiScore = Math.round(r.kpiScore * 10) / 10;
      out.overall = overall;
      out.evaluatedAt = today();
      C.persist(); C.closeLayer(); C.render();
      C.toast("Evaluation saved.");
    });
  };

  C.actions.perfDetail = function (d) {
    var e = emp(d.id);
    var r = scorecard(e, PV.month);
    C.openLayer('<aside class="drawer" role="dialog" aria-modal="true"><div class="drawer-head"><div><h2>' + C.esc(e.fullName) + "</h2>" +
      '<div class="sub">' + C.esc(e.position) + " · " + PV.month + "</div></div>" +
      '<button class="icon-btn" data-action="closeLayer">' + C.icon("x") + "</button></div>" +
      '<div class="drawer-body"><div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">' +
      '<div class="kpi"><div class="kpi-label">KPI score</div><div class="kpi-value" style="font-size:18px">' + C.pct(r.kpiScore, 1) + "</div></div>" +
      '<div class="kpi c-ok"><div class="kpi-label">Overall</div><div class="kpi-value" style="font-size:18px">' + C.pct(r.overall, 1) + "</div></div>" +
      '<div class="kpi"><div class="kpi-label">Activities</div><div class="kpi-value" style="font-size:18px">' + r.metrics.activities + "</div></div></div>" +
      '<div class="section-title" style="margin-top:16px">KPI achievement</div>' +
      '<div class="table-wrap"><table class="data"><thead><tr><th>KPI</th><th class="num">Target</th><th class="num">Actual</th><th class="num">Score</th></tr></thead><tbody>' +
      r.kpis.map(function (x) {
        return "<tr><td>" + C.esc(x.kpi.name) + '</td><td class="num">' + x.kpi.target + " " + C.esc(x.kpi.unit) +
          '</td><td class="num">' + Math.round(x.actual * 10) / 10 + '</td><td class="num">' + C.pct(x.score, 0) + "</td></tr>";
      }).join("") + "</tbody></table></div>" +
      (r.evaluation ? '<div class="hint" style="margin-top:12px"><b>Comment:</b> ' + C.esc(r.evaluation.comment) +
        (r.evaluation.improvementPlan ? "<br><b>Improvement plan:</b> " + C.esc(r.evaluation.improvementPlan) : "") + "</div>" : "") +
      "</div></aside>");
  };

  C.actions.kpiAdd = function () { openKpi(null); };
  C.actions.kpiEdit = function (d) { openKpi(coll("roleKpis").find(function (k) { return k.id === d.id; })); };
  function openKpi(k) {
    var roles = C.uniq(coll("employees").map(function (e) { return e.position; })).sort();
    if (roles.indexOf("All") === -1) roles.unshift("All");
    C.openLayer('<div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><div><h2>' + (k ? "Edit KPI" : "New KPI") + "</h2></div></div>" +
      '<div class="modal-body"><div class="form-grid">' +
        '<div class="field"><span>Role</span><select class="select" id="kpiRole">' + roles.map(function (r) { return "<option" + (k && k.role === r ? " selected" : "") + ">" + C.esc(r) + "</option>"; }).join("") + "</select></div>" +
        '<div class="field"><span>KPI name</span><input class="input" id="kpiName" value="' + C.esc(k ? k.name : "") + '"></div>' +
        '<div class="field"><span>Metric</span><select class="select" id="kpiMetric">' +
          [["completed", "Jobs completed"], ["onTime", "On-time %"], ["reworkRate", "Rework %"], ["compliance", "Logging %"]].map(function (m) {
            return "<option value='" + m[0] + "'" + (k && k.metric === m[0] ? " selected" : "") + ">" + m[1] + "</option>";
          }).join("") + "</select></div>" +
        '<div class="field"><span>Target</span><input class="input" type="number" id="kpiTarget" value="' + (k ? k.target : 20) + '"></div>' +
        '<div class="field"><span>Unit</span><input class="input" id="kpiUnit" value="' + C.esc(k ? k.unit : "jobs") + '"></div>' +
        '<div class="field"><span>Weight</span><input class="input" type="number" id="kpiWeight" value="' + (k ? k.weight : 25) + '"></div>' +
        '<div class="field"><span>Frequency</span><select class="select" id="kpiFreq">' + ["Daily", "Weekly", "Monthly"].map(function (f) { return "<option" + (k && k.frequency === f ? " selected" : "") + ">" + f + "</option>"; }).join("") + "</select></div>" +
      "</div></div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="kpiSave">Save KPI</button></div></div>');
    document.getElementById("kpiSave").addEventListener("click", function () {
      var name = document.getElementById("kpiName").value.trim();
      if (!name) { C.toast("Enter a KPI name.", "error"); return; }
      var out = k;
      if (!out) {
        out = { id: C.nextId("RKPI", coll("roleKpis")), active: true };
        coll("roleKpis").push(out);
      }
      out.role = document.getElementById("kpiRole").value;
      out.name = name;
      out.metric = document.getElementById("kpiMetric").value;
      out.target = Number(document.getElementById("kpiTarget").value) || 0;
      out.unit = document.getElementById("kpiUnit").value;
      out.weight = Number(document.getElementById("kpiWeight").value) || 0;
      out.frequency = document.getElementById("kpiFreq").value;
      C.persist(); C.closeLayer(); C.render();
      C.toast("KPI saved.");
    });
  }

  // ---------------------------------------------------------------- period locks page
  C.pages.periods = {
    render: function () {
      var rows = [];
      for (var m = 1; m <= 12; m++) {
        var period = "2026-" + String(m).padStart(2, "0");
        var lock = LOCKS.get(period);
        var invoices = FIN.invoices().filter(function (i) { return monthOf(i.date) === period; });
        var docs = coll("businessDocuments").filter(function (d) { return monthOf(d.date) === period; });
        rows.push({ period: period, lock: lock, invoices: invoices.length, docs: docs.length });
      }
      var locked = rows.filter(function (r) { return r.lock && r.lock.status === "Locked"; }).length;
      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi c-ok"><div class="kpi-label">Open months</div><div class="kpi-value">' + (12 - locked) + "</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Locked months</div><div class="kpi-value">' + locked + "</div></div>" +
          '<div class="kpi"><div class="kpi-label">Year</div><div class="kpi-value">2026</div></div>' +
          '<div class="kpi c-info"><div class="kpi-label">Invoices locked</div><div class="kpi-value">' +
            rows.filter(function (r) { return r.lock && r.lock.status === "Locked"; }).reduce(function (s, r) { return s + r.invoices; }, 0) + "</div></div>" +
        "</div>" +
        '<div class="callout">' + C.icon("lock") + "<div>A locked month blocks new invoice allocations and document issuing dated inside it. Unlock only with Finance approval.</div></div>" +
        '<div class="card"><div class="table-wrap"><table class="data"><thead><tr><th>Month</th><th>Status</th><th class="num">Invoices</th><th class="num">Documents</th><th>Locked by</th><th></th></tr></thead><tbody>' +
        rows.map(function (r) {
          var isLocked = r.lock && r.lock.status === "Locked";
          return "<tr><td><b>" + r.period + "</b></td><td>" + (isLocked ? '<span class="badge red">Locked</span>' : '<span class="badge green">Open</span>') +
            '</td><td class="num">' + r.invoices + '</td><td class="num">' + r.docs +
            '</td><td class="tiny muted">' + C.esc(isLocked ? r.lock.lockedBy + " · " + C.dateFmt(String(r.lock.lockedAt).slice(0, 10)) : "—") +
            '</td><td class="actions"><button class="btn sm ' + (isLocked ? "" : "danger") + '" data-action="periodToggle" data-period="' + r.period + '" data-locked="' + isLocked + '">' +
            (isLocked ? "Unlock" : "Lock") + "</button></td></tr>";
        }).join("") + "</tbody></table></div></div></div>";
    }
  };
  C.actions.periodToggle = function (d) {
    if (d.locked === "true") {
      LOCKS.unlock(d.period);
      C.render();
      C.toast(d.period + " unlocked.");
    } else {
      LOCKS.lock(d.period);
      C.render();
      C.toast(d.period + " locked.");
    }
  };

  // ---------------------------------------------------------------- reconciliation
  function checks() {
    var out = [];
    var tb = FIN.trialBalance(today());
    out.push({
      name: "Trial balance", expected: 0, actual: Math.round((tb.totalDebit - tb.totalCredit) * 100) / 100,
      pass: Math.abs(tb.totalDebit - tb.totalCredit) <= 1, detail: "Total debits must equal total credits."
    });
    var ar = FIN.arTotal(), ap = FIN.apTotal();
    var arGl = FIN.balanceOf(FIN.accByCode("1100").id);
    var apGl = FIN.balanceOf(FIN.accByCode("2100").id);
    out.push({ name: "Receivables vs ledger", expected: ar, actual: arGl, pass: Math.abs(ar - arGl) <= 1, detail: "Aging total vs account 1100." });
    out.push({ name: "Payables vs ledger", expected: ap, actual: apGl, pass: Math.abs(ap - apGl) <= 1, detail: "Aging total vs account 2100." });
    if (STK) {
      var inv = STK.stockValue();
      var invGl = FIN.balanceOf(FIN.accByCode("1200").id);
      out.push({ name: "Inventory vs stock", expected: invGl, actual: inv, pass: Math.abs(inv - invGl) <= 1, detail: "Stock value vs account 1200 (requires all costs)." });
    }
    var issued = FIN.invoices().filter(function (i) { return i.journalId && i.status !== "Void" && i.status !== "Draft"; });
    var subtotal = issued.reduce(function (s, i) { return s + i.subtotal; }, 0);
    var allocated = coll("invoiceAllocations").reduce(function (s, a) { return s + a.amount; }, 0);
    out.push({ name: "Departmental revenue", expected: subtotal, actual: allocated, pass: Math.abs(subtotal - allocated) <= 1, detail: "Allocated subtotal vs issued invoice subtotal." });

    var mismatches = issued.filter(function (i) {
      var a = coll("invoiceAllocations").filter(function (x) { return x.invoiceId === i.id; }).reduce(function (s, x) { return s + x.amount; }, 0);
      return a !== i.subtotal;
    });
    out.push({ name: "Per-invoice allocation", expected: 0, actual: mismatches.length, pass: mismatches.length === 0, detail: "Invoices whose allocation does not equal the subtotal." });

    var unalloc = issued.filter(function (i) { return !coll("invoiceAllocations").some(function (a) { return a.invoiceId === i.id; }); });
    out.push({ name: "Unallocated invoices", expected: 0, actual: unalloc.length, pass: unalloc.length === 0, detail: "Issued invoices with no department allocation." });

    var seen = {}, dup = 0;
    coll("businessDocuments").forEach(function (d) {
      if (!d.number) return;
      var k = d.type + "|" + d.number;
      if (seen[k]) dup++; else seen[k] = 1;
    });
    out.push({ name: "Document numbers", expected: 0, actual: dup, pass: dup === 0, detail: "Duplicate numbers within a document type." });

    var noDept = FIN.bills().filter(function (b) { return !b.departmentId; });
    out.push({ name: "Bill department allocation", expected: 0, actual: noDept.length, pass: noDept.length === 0, detail: "Supplier bills not tagged to a department." });

    var badEmp = coll("employees").filter(function (e) {
      return e.status !== "Exited" && !coll("departments").some(function (d) { return d.id === e.departmentId; });
    });
    out.push({ name: "Employee departments", expected: 0, actual: badEmp.length, pass: badEmp.length === 0, detail: "Active staff pointing at a missing department." });

    var lockedDocs = coll("businessDocuments").filter(function (d) { return d.status === "Issued" && LOCKS.isLocked(d.date); });
    out.push({ name: "Postings in locked months", expected: 0, actual: lockedDocs.length, pass: lockedDocs.length === 0, detail: "Issued documents dated inside a locked month." });

    return out;
  }

  C.pages.recon = {
    render: function () {
      var list = checks();
      var pass = list.filter(function (c) { return c.pass; }).length;
      var bills = FIN.bills().slice(0, 12);
      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi c-ok"><div class="kpi-label">Checks passing</div><div class="kpi-value">' + pass + "/" + list.length + "</div></div>" +
          '<div class="kpi ' + (pass === list.length ? "c-ok" : "c-danger") + '"><div class="kpi-label">Failing</div><div class="kpi-value">' + (list.length - pass) + "</div></div>" +
          '<div class="kpi c-info"><div class="kpi-label">Bills tagged</div><div class="kpi-value">' + FIN.bills().filter(function (b) { return b.departmentId; }).length + "/" + FIN.bills().length + "</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Locked months</div><div class="kpi-value">' + coll("periodLocks").filter(function (l) { return l.status === "Locked"; }).length + "</div></div>" +
        "</div>" +
        '<div class="card"><div class="card-head"><div><h3>Integrity checks</h3><p>Run against the live ledger, subledgers and stock</p></div></div>' +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Check</th><th class="num">Expected</th><th class="num">Actual</th><th class="num">Variance</th><th>Result</th></tr></thead><tbody>' +
          list.map(function (c) {
            return "<tr><td><b>" + C.esc(c.name) + '</b><div class="cell-sub">' + C.esc(c.detail) + '</div></td><td class="num">' + C.esc(String(c.expected)) +
              '</td><td class="num">' + C.esc(String(c.actual)) + '</td><td class="num">' + C.esc(String(Math.round((c.actual - c.expected) * 100) / 100)) +
              "</td><td>" + (c.pass ? '<span class="badge green">Pass</span>' : '<span class="badge red">Fail</span>') + "</td></tr>";
          }).join("") + "</tbody></table></div></div>" +
        '<div class="card"><div class="card-head"><div><h3>Supplier bill departments</h3><p>Direct cost attribution for the latest bills</p></div></div>' +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Bill</th><th>Supplier</th><th class="num">Amount</th><th>Department</th></tr></thead><tbody>' +
          bills.map(function (b) {
            return '<tr><td class="mono tiny">' + C.esc(b.number) + '</td><td class="truncate" style="max-width:200px">' + C.esc(b.supplierName) +
              '</td><td class="num">' + money(b.subtotal) + '</td><td><select class="select" style="width:auto;height:28px" data-change="billDept" data-id="' + b.id + '">' +
              C.coll("departments").filter(function (d) { return d.active !== false; }).map(function (d) {
                return '<option value="' + d.id + '"' + (d.id === b.departmentId ? " selected" : "") + ">" + C.esc(d.name) + "</option>";
              }).join("") + "</select></td></tr>";
          }).join("") + "</tbody></table></div></div></div>";
    }
  };

  C.changes.billDept = function (d, el) {
    var b = FIN.bills().find(function (x) { return x.id === d.id; });
    if (!b) return;
    b.departmentId = el.value;
    b.deptAssigned = "manual";
    C.persist(); C.render();
    C.toast("Bill tagged to " + deptName(el.value) + ".");
  };

  C.perf = { scorecard: scorecard, metricsFor: metricsFor, kpisFor: kpisFor };
  C.recon = { checks: checks };
})();
