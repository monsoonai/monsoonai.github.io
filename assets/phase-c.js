/* ==========================================================================
   Benykyms EBMS — Phase C: CEO executive dashboard
   Daily revenue, cash, jobs, people, machines, stock, approvals; Thika,
   Murang'a and consolidated; daily PDF and stored snapshots.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state, STK = C.stock;

  function norm(b) { return /murang/i.test(b || "") ? "Murang'a" : (b || "Thika"); }
  function money(v) { return C.money(v); }
  function num(v) { return C.num(v); }
  function round(x) { return Math.round(Number(x) || 0); }
  function branchMatch(row, branch) { return branch === "All" || norm(row.branch) === branch; }
  function shiftDate(date, days) {
    var d = new Date(date + "T00:00:00");
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }
  function employee(id) { return C.emp(id); }
  function employeeBranch(id) {
    var e = employee(id);
    return e ? norm(e.branch) : "Thika";
  }

  function latestDate() {
    // the latest day with a financial transaction, so the dashboard opens on
    // real activity rather than a future attendance row
    var inv = C.fin.invoices().map(function (i) { return i.date; }).filter(Boolean).sort();
    if (inv.length) return inv[inv.length - 1];
    var pay = C.fin.payments().map(function (p) { return p.date; }).filter(Boolean).sort();
    if (pay.length) return pay[pay.length - 1];
    var att = C.coll("attendance").map(function (a) { return a.date; }).filter(Boolean).sort();
    return att[att.length - 1] || C.todayISO();
  }

  // ---------------------------------------------------------------- metrics
  function compute(date, branch, noCompare) {
    var invoices = C.fin.invoices().filter(function (i) {
      return i.date === date && branchMatch(i, branch) && i.status !== "Draft" && i.status !== "Void";
    });
    var invoiced = invoices.reduce(function (s, i) { return s + i.total; }, 0);

    var receipts = C.fin.payments().filter(function (p) {
      return p.type === "Receipt" && p.date === date && branchMatch(p, branch);
    });
    var collected = receipts.reduce(function (s, p) { return s + p.amount; }, 0);

    var outstanding = C.fin.invoices().filter(function (i) {
      return branchMatch(i, branch) && i.status !== "Void" && i.status !== "Draft";
    }).reduce(function (s, i) { return s + Math.max(0, i.balance || 0); }, 0);

    var bills = C.fin.bills().filter(function (b) {
      return b.date === date && branchMatch(b, branch) && b.status !== "Draft";
    });
    var expenses = bills.reduce(function (s, b) { return s + b.total; }, 0);

    // departmental revenue and costs
    var byDept = {};
    function row(id) {
      if (!byDept[id]) byDept[id] = { id: id, name: C.deptName(id), revenue: 0, cost: 0, invoices: 0 };
      return byDept[id];
    }
    invoices.forEach(function (inv) {
      (C.alloc ? C.alloc.forInvoice(inv.id) : []).forEach(function (a) {
        row(a.departmentId).revenue += a.amount;
        row(a.departmentId).invoices++;
      });
    });
    var LEGACY = { "DEP-PRO": "DEP-DIG", "DEP-INS": "DEP-CNC" };
    C.fin.linesBetween(date, date).forEach(function (l) {
      if (!l.departmentId) return;
      var acc = C.fin.acc(l.accountId);
      if (!acc || acc.type !== "Expense") return;
      row(LEGACY[l.departmentId] || l.departmentId).cost += l.debit - l.credit;
    });
    C.coll("projectExpenses").forEach(function (e) {
      if (e.date !== date) return;
      var p = C.byId("projects", e.projectId);
      if (!p || !branchMatch(p, branch)) return;
      row(LEGACY[p.departmentId] || p.departmentId).cost += e.amount;
    });
    C.fin.bills().forEach(function (b) {
      if (b.date === date && branchMatch(b, branch) && b.departmentId) {
        row(b.departmentId).cost += b.subtotal;
      }
    });
    var departments = Object.keys(byDept).map(function (k) {
      var r = byDept[k];
      r.contribution = r.revenue - r.cost;
      r.margin = r.revenue ? (r.contribution / r.revenue) * 100 : 0;
      return r;
    }).sort(function (a, b) { return b.revenue - a.revenue || b.contribution - a.contribution; });

    // tasks / jobs
    var tasks = C.coll("tasks").filter(function (t) { return branchMatch(t, branch); });
    var completed = tasks.filter(function (t) {
      return t.completedAt && String(t.completedAt).slice(0, 10) === date &&
        (t.status === "Completed" || t.status === "Accepted");
    }).length;
    var delayed = tasks.filter(function (t) {
      return t.dueDate && t.dueDate < C.todayISO() &&
        ["Completed", "Accepted", "Cancelled"].indexOf(t.status) === -1;
    }).length;

    var delivered = C.coll("businessDocuments").filter(function (d) {
      return d.type === "DeliveryNote" && d.status === "Issued" &&
        String(d.issuedAt || d.date || "").slice(0, 10) === date && branchMatch(d, branch);
    }).length;

    // attendance
    var staff = C.coll("employees").filter(function (e) {
      return e.status !== "Exited" && branchMatch(e, branch);
    });
    var att = C.coll("attendance").filter(function (a) {
      return a.date === date && branchMatch({ branch: employeeBranch(a.employeeId) }, branch);
    });
    var present = att.filter(function (a) { return a.status === "Present"; }).length;
    var late = att.filter(function (a) { return a.status === "Late"; }).length;
    var absent = att.filter(function (a) { return a.status === "Absent"; }).length;
    var onLeave = att.filter(function (a) { return a.status === "Leave"; }).length;
    var rate = staff.length ? ((present + late) / staff.length) * 100 : 0;

    // activity (until the Phase D ledger, tasks touched + documents created)
    var touched = tasks.filter(function (t) { return String(t.updatedAt || "").slice(0, 10) === date; }).length;
    var docsToday = C.coll("businessDocuments").filter(function (d) {
      return String(d.createdAt || "").slice(0, 10) === date && branchMatch(d, branch);
    }).length;

    // machines
    var maint = C.coll("maintenance").filter(function (m) {
      var asset = C.byId("assets", m.assetId);
      return asset && branchMatch(asset, branch);
    });
    var downtime = maint.filter(function (m) {
      return (m.completedDate === date) || (m.status !== "Completed" && m.scheduledDate === date);
    }).reduce(function (s, m) { return s + (Number(m.downtimeHours) || 0); }, 0);
    var overdueMaint = maint.filter(function (m) {
      return m.status !== "Completed" && m.scheduledDate && m.scheduledDate < C.todayISO();
    }).length;

    // approvals
    var docsPending = C.coll("businessDocuments").filter(function (d) {
      return d.status === "Pending approval" && branchMatch(d, branch);
    }).length;
    var leavePending = C.coll("leaveRequests").filter(function (l) {
      return l.status === "Pending" && branchMatch({ branch: employeeBranch(l.employeeId) }, branch);
    }).length;
    var taskPending = tasks.filter(function (t) { return t.status === "Pending approval"; }).length;

    var prev = null;
    if (!noCompare) {
      var yesterday = shiftDate(date, -1);
      prev = {
        invoiced: C.fin.invoices().filter(function (i) {
          return i.date === yesterday && branchMatch(i, branch) && i.status !== "Draft" && i.status !== "Void";
        }).reduce(function (s, i) { return s + i.total; }, 0),
        collected: C.fin.payments().filter(function (p) {
          return p.type === "Receipt" && p.date === yesterday && branchMatch(p, branch);
        }).reduce(function (s, p) { return s + p.amount; }, 0)
      };
    }

    return {
      date: date, branch: branch,
      invoiced: invoiced, collected: collected, outstanding: outstanding, expenses: expenses,
      orders: invoices.length, completed: completed, delivered: delivered, delayed: delayed,
      attendance: { present: present, late: late, absent: absent, leave: onLeave, staff: staff.length, rate: rate },
      activity: { touched: touched, documents: docsToday },
      downtime: { hours: downtime, overdue: overdueMaint },
      inventory: {
        low: STK ? STK.lowStock().length : 0,
        pending: STK ? STK.costsPending() : 0
      },
      approvals: { documents: docsPending, leave: leavePending, tasks: taskPending },
      departments: departments,
      contribution: departments.reduce(function (s, d) { return s + d.contribution; }, 0),
      prev: prev
    };
  }

  // ---------------------------------------------------------------- snapshots
  function snapshots() { return C.coll("executiveSnapshots"); }
  function snapshotId(date, branch) {
    return "SNAP-" + date.replace(/-/g, "") + "-" +
      (branch === "All" ? "ALL" : branch === "Thika" ? "THK" : "MUR");
  }
  function saveSnapshot(date, branch) {
    var m = compute(date, branch, true);
    var id = snapshotId(date, branch);
    var existing = C.byId("executiveSnapshots", id);
    if (existing) {
      existing.metrics = m;
      existing.generatedAt = new Date().toISOString();
    } else {
      snapshots().unshift({ id: id, date: date, branch: branch, metrics: m, generatedAt: new Date().toISOString() });
    }
    C.persist();
    return m;
  }

  function ensureSnapshots() {
    if (!C.fin || !C.alloc) return;
    var date = latestDate();
    ["All", "Thika", "Murang'a"].forEach(function (b) {
      if (!C.byId("executiveSnapshots", snapshotId(date, b))) {
        saveSnapshot(date, b);
      }
    });
    if (date !== C.todayISO()) {
      var todayHasData = C.fin.invoices().some(function (i) { return i.date === C.todayISO(); }) ||
        C.fin.payments().some(function (p) { return p.date === C.todayISO(); });
      if (todayHasData) saveSnapshot(C.todayISO(), "All");
    }
  }

  window.__EBMS_MIGRATIONS__ = window.__EBMS_MIGRATIONS__ || [];
  window.__EBMS_MIGRATIONS__.push(function () { ensureSnapshots(); });

  // ---------------------------------------------------------------- page
  S.view.ceo = S.view.ceo || { date: "", branch: "All" };
  var V = S.view.ceo;

  function selectedDate() { return V.date || latestDate(); }

  C.pages.ceo = {
    render: function () {
      var date = selectedDate();
      var m = compute(date, V.branch);
      var branches = ["All", "Thika", "Murang'a"];
      var delta = function (curr, prev) {
        if (!prev) return "";
        var d = curr - prev;
        var pct = prev ? (d / prev) * 100 : 0;
        return '<span style="color:' + (d >= 0 ? "var(--ok)" : "var(--danger)") + '">' +
          (d >= 0 ? "+" : "") + money(d) + " vs yesterday</span>";
      };

      return '<div class="stack">' +
        '<div class="row wrap">' +
          '<input class="input" type="date" style="width:auto" value="' + date + '" data-change="ceoDate">' +
          '<div class="segmented">' + branches.map(function (b) {
            return '<button class="' + (V.branch === b ? "active" : "") + '" data-action="ceoBranch" data-branch="' + b + '">' +
              (b === "All" ? "Consolidated" : b) + "</button>";
          }).join("") + "</div>" +
          '<span class="spacer"></span>' +
          '<button class="btn sm" data-action="ceoSnapshot">' + C.icon("refresh") + "Save snapshot</button>" +
          '<button class="btn sm primary" data-action="ceoPdf">' + C.icon("download") + "Daily PDF</button>" +
        "</div>" +

        '<div class="callout"><b>Data as at ' + C.dateFmt(date) + "</b> · " +
          (V.branch === "All" ? "Thika + Murang'a consolidated" : V.branch + " branch") +
          " · generated " + C.timeAgo(new Date().toISOString()) + "</div>" +

        '<div class="kpi-grid">' +
          kpi("Invoiced today", money(m.invoiced), "c-info", delta(m.invoiced, m.prev && m.prev.invoiced)) +
          kpi("Collected today", money(m.collected), "c-ok", delta(m.collected, m.prev && m.prev.collected)) +
          kpi("Outstanding", money(m.outstanding), "c-yellow", "receivables") +
          kpi("Expenses today", money(m.expenses), "c-magenta", "supplier bills") +
          kpi("Contribution", money(m.contribution), m.contribution >= 0 ? "c-ok" : "c-danger", "departmental") +
        "</div>" +

        '<div class="kpi-grid" style="grid-template-columns:repeat(6,1fr)">' +
          mini("Orders", num(m.orders), "invoices raised") +
          mini("Completed", num(m.completed), "jobs") +
          mini("Delivered", num(m.delivered), "delivery notes") +
          mini("Delayed", num(m.delayed), "past due", m.delayed ? "var(--danger)" : "") +
          mini("Attendance", C.pct(m.attendance.rate, 0), m.attendance.present + " present") +
          mini("Downtime", m.downtime.hours + "h", m.downtime.overdue + " overdue") +
        "</div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Departmental performance</h3><p>Revenue, direct cost and contribution for the day</p></div></div>' +
            '<div class="table-wrap"><table class="data"><thead><tr><th>Department</th><th class="num">Invoices</th><th class="num">Revenue</th><th class="num">Cost</th><th class="num">Contribution</th><th class="num">Margin</th></tr></thead><tbody>' +
            (m.departments.length ? m.departments.map(function (d) {
              return "<tr><td>" + C.esc(d.name) + '</td><td class="num">' + d.invoices + '</td><td class="num">' + money(d.revenue) +
                '</td><td class="num">' + money(d.cost) + '</td><td class="num" style="color:' + (d.contribution >= 0 ? "var(--ok)" : "var(--danger)") + '">' +
                money(d.contribution) + '</td><td class="num">' + C.pct(d.margin, 1) + "</td></tr>";
            }).join("") : '<tr><td colspan="6">' + C.ui.empty("reports", "No departmental revenue on this day") + "</td></tr>") +
            "</tbody></table></div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Pending approvals</h3><p>What is waiting on management</p></div></div>' +
            '<div class="card-body tight">' +
            alertRow("Documents", m.approvals.documents, "fileText") +
            alertRow("Leave requests", m.approvals.leave, "users") +
            alertRow("Jobs awaiting approval", m.approvals.tasks, "check") +
            alertRow("Low stock items", m.inventory.low, "box", true) +
            alertRow("Items without cost", m.inventory.pending, "alertTriangle", true) +
            alertRow("Overdue maintenance", m.downtime.overdue, "wrench", true) +
            "</div></div>" +
        "</div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Branch comparison</h3><p>Same day, side by side</p></div></div>' +
            '<div class="table-wrap"><table class="data"><thead><tr><th>Branch</th><th class="num">Invoiced</th><th class="num">Collected</th><th class="num">Jobs done</th><th class="num">Delayed</th><th class="num">Attendance</th><th class="num">Downtime</th></tr></thead><tbody>' +
            ["Thika", "Murang'a"].map(function (b) {
              var bm = compute(date, b, true);
              return "<tr><td>" + b + '</td><td class="num">' + money(bm.invoiced) + '</td><td class="num">' + money(bm.collected) +
                '</td><td class="num">' + bm.completed + '</td><td class="num">' + bm.delayed +
                '</td><td class="num">' + C.pct(bm.attendance.rate, 0) + '</td><td class="num">' + bm.downtime.hours + "h</td></tr>";
            }).join("") +
            '<tr style="background:var(--surface-2)"><td style="font-weight:700">Consolidated</td><td class="num" style="font-weight:700">' +
            money(m.invoiced) + '</td><td class="num" style="font-weight:700">' + money(m.collected) + '</td><td class="num" style="font-weight:700">' +
            m.completed + '</td><td class="num" style="font-weight:700">' + m.delayed + '</td><td class="num" style="font-weight:700">' +
            C.pct(m.attendance.rate, 0) + '</td><td class="num" style="font-weight:700">' + m.downtime.hours + "h</td></tr>" +
            "</tbody></table></div></div>" +

          '<div class="card"><div class="card-head"><div><h3>People & activity</h3><p>Attendance and work touched</p></div></div>' +
            '<div class="card-body">' +
            "<div class=\"row\" style=\"justify-content:space-between;padding:5px 0;font-size:12.5px\"><span class=\"muted\">Present</span><b>" + m.attendance.present + "</b></div>" +
            "<div class=\"row\" style=\"justify-content:space-between;padding:5px 0;font-size:12.5px\"><span class=\"muted\">Late</span><b>" + m.attendance.late + "</b></div>" +
            "<div class=\"row\" style=\"justify-content:space-between;padding:5px 0;font-size:12.5px\"><span class=\"muted\">Absent</span><b>" + m.attendance.absent + "</b></div>" +
            "<div class=\"row\" style=\"justify-content:space-between;padding:5px 0;font-size:12.5px\"><span class=\"muted\">On leave</span><b>" + m.attendance.leave + "</b></div>" +
            "<div class=\"row\" style=\"justify-content:space-between;padding:5px 0;font-size:12.5px\"><span class=\"muted\">Active staff</span><b>" + m.attendance.staff + "</b></div>" +
            '<div class="section-title" style="margin-top:12px">Work touched today</div>' +
            "<div class=\"row\" style=\"justify-content:space-between;padding:5px 0;font-size:12.5px\"><span class=\"muted\">Jobs updated</span><b>" + m.activity.touched + "</b></div>" +
            "<div class=\"row\" style=\"justify-content:space-between;padding:5px 0;font-size:12.5px\"><span class=\"muted\">Documents created</span><b>" + m.activity.documents + "</b></div>" +
            '<div class="hint" style="margin-top:8px">Daily activity ledger arrives in Phase D.</div>' +
            "</div></div>" +
        "</div>" +

        '<div class="card"><div class="card-head"><div><h3>Saved daily reports</h3><p>Snapshots for auditing and board packs</p></div></div>' +
          '<div class="table-wrap"><table class="data"><thead><tr><th>Date</th><th>Branch</th><th class="num">Invoiced</th><th class="num">Collected</th><th class="num">Contribution</th><th>Generated</th><th></th></tr></thead><tbody>' +
          (snapshots().slice(0, 8).map(function (s) {
            return '<tr class="clickable" data-action="ceoOpenSnapshot" data-id="' + s.id + '"><td class="tiny">' + C.dateFmt(s.date) +
              "</td><td>" + (s.branch === "All" ? "Consolidated" : C.esc(s.branch)) + '</td><td class="num">' + money(s.metrics.invoiced) +
              '</td><td class="num">' + money(s.metrics.collected) + '</td><td class="num">' + money(s.metrics.contribution) +
              '</td><td class="tiny faint">' + C.timeAgo(s.generatedAt) + "</td>" +
              '<td class="actions"><button class="btn sm ghost" data-action="ceoSnapshotPdf" data-id="' + s.id + '">PDF</button></td></tr>';
          }).join("") || '<tr><td colspan="7">' + C.ui.empty("calendar", "No snapshots yet") + "</td></tr>") +
          "</tbody></table></div></div>" +
        "</div>";
    }
  };

  function kpi(label, value, tone, foot) {
    return '<div class="kpi ' + (tone || "") + '"><div class="kpi-label">' + C.esc(label) + "</div>" +
      '<div class="kpi-value" style="font-size:22px">' + value + "</div>" +
      '<div class="kpi-foot">' + foot + "</div></div>";
  }
  function mini(label, value, foot, color) {
    return '<div class="kpi"><div class="kpi-label">' + C.esc(label) + "</div>" +
      '<div class="kpi-value" style="font-size:19px' + (color ? ";color:" + color : "") + '">' + value + "</div>" +
      '<div class="kpi-foot">' + C.esc(foot) + "</div></div>";
  }
  function alertRow(label, value, icon, warn) {
    return '<div class="row" style="justify-content:space-between;padding:6px 0;font-size:12.5px;border-bottom:1px solid var(--border-soft)">' +
      '<span class="muted">' + C.icon(icon, "") + " " + C.esc(label) + "</span>" +
      '<b class="num" style="color:' + (value ? (warn ? "var(--warn)" : "var(--danger)") : "var(--muted)") + '">' + value + "</b></div>";
  }

  C.changes.ceoDate = function (d, el) { V.date = el.value; C.render(); };
  C.actions.ceoBranch = function (d) { V.branch = d.branch; C.render(); };
  C.actions.ceoSnapshot = function () {
    var m = saveSnapshot(selectedDate(), V.branch);
    C.render();
    C.toast("Snapshot saved for " + C.dateFmt(m.date) + ".");
  };
  C.actions.ceoOpenSnapshot = function (d) {
    var s = C.byId("executiveSnapshots", d.id);
    if (!s) return;
    V.date = s.date;
    V.branch = s.branch;
    C.render();
    C.toast("Loaded snapshot for " + C.dateFmt(s.date) + ".");
  };
  C.actions.ceoSnapshotPdf = function (d) {
    var s = C.byId("executiveSnapshots", d.id);
    if (s) printReport(s.metrics);
  };
  C.actions.ceoPdf = function () { printReport(compute(selectedDate(), V.branch)); };

  // ---------------------------------------------------------------- PDF
  function printReport(m) {
    var rows = m.departments.map(function (d) {
      return "<tr><td>" + C.esc(d.name) + "</td><td class='n'>" + d.invoices + "</td><td class='n'>" + money(d.revenue) +
        "</td><td class='n'>" + money(d.cost) + "</td><td class='n'>" + money(d.contribution) + "</td><td class='n'>" + C.pct(d.margin, 1) + "</td></tr>";
    }).join("");
    var html = "<!doctype html><html><head><title>CEO daily report " + m.date + "</title><style>" +
      "*{box-sizing:border-box}body{font-family:system-ui,'Segoe UI',Arial,sans-serif;color:#15203a;margin:0;padding:36px 40px}" +
      ".head{display:flex;justify-content:space-between;border-bottom:3px solid #1556A8;padding-bottom:12px}" +
      "h1{font-size:20px;margin:0;color:#1556A8}h2{font-size:13px;margin:14px 0 6px;color:#1556A8;text-transform:uppercase;letter-spacing:.06em}" +
      ".muted{color:#6b7a92;font-size:11px}.kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-top:16px}" +
      ".k{border:1px solid #dbe5f2;border-radius:8px;padding:9px}.k .l{font-size:9px;text-transform:uppercase;letter-spacing:.07em;color:#6b7a92}" +
      ".k .v{font-size:15px;font-weight:700;margin-top:3px;color:#15203a}.k .f{font-size:9.5px;color:#8595ad;margin-top:2px}" +
      "table{width:100%;border-collapse:collapse;margin-top:8px;font-size:11px}th{background:#E8F0FA;color:#1556A8;text-align:left;padding:5px;font-size:9px;text-transform:uppercase}" +
      "td{padding:5px;border-bottom:1px solid #e3e9f2}.n{text-align:right}.total td{font-weight:700;background:#f6f9fe}" +
      ".alerts{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px}.a{border:1px solid #dbe5f2;border-radius:8px;padding:8px;font-size:10.5px}" +
      ".a b{display:block;font-size:15px;color:#E31E24}.foot{margin-top:20px;border-top:1px solid #e3e9f2;padding-top:8px;font-size:9px;color:#8595ad;display:flex;justify-content:space-between}" +
      "@media print{body{padding:0}}</style></head><body>" +
      "<div class='head'><div><h1>Benykyms Printers Ltd · CEO Daily Report</h1>" +
      "<div class='muted'>" + (m.branch === "All" ? "Consolidated — Thika + Murang'a" : C.esc(m.branch) + " branch") +
      " · " + C.dateFmt(m.date) + " · generated " + C.dateFmt(C.todayISO()) + "</div></div>" +
      "<div class='muted' style='text-align:right'>Daily executive pack<br>Prepared for the CEO</div></div>" +
      "<h2>Financial</h2><div class='kpis'>" +
      rk("Invoiced", money(m.invoiced), "today") + rk("Collected", money(m.collected), "receipts") +
      rk("Outstanding", money(m.outstanding), "receivables") + rk("Expenses", money(m.expenses), "supplier bills") +
      rk("Contribution", money(m.contribution), "departmental") + "</div>" +
      "<h2>Operations</h2><div class='kpis'>" +
      rk("Orders", m.orders, "invoices") + rk("Completed", m.completed, "jobs") + rk("Delivered", m.delivered, "delivery notes") +
      rk("Delayed", m.delayed, "past due") + rk("Attendance", C.pct(m.attendance.rate, 0), m.attendance.present + " present") + "</div>" +
      "<h2>Departmental performance</h2><table><thead><tr><th>Department</th><th class='n'>Inv</th><th class='n'>Revenue</th><th class='n'>Cost</th><th class='n'>Contribution</th><th class='n'>Margin</th></tr></thead><tbody>" +
      rows + "<tr class='total'><td>Total</td><td></td><td class='n'>" + money(m.departments.reduce(function (s, d) { return s + d.revenue; }, 0)) +
      "</td><td class='n'>" + money(m.departments.reduce(function (s, d) { return s + d.cost; }, 0)) +
      "</td><td class='n'>" + money(m.contribution) + "</td><td></td></tr></tbody></table>" +
      "<h2>Alerts</h2><div class='alerts'>" +
      ra("Pending documents", m.approvals.documents) + ra("Leave requests", m.approvals.leave) +
      ra("Jobs awaiting approval", m.approvals.tasks) + ra("Low stock", m.inventory.low) +
      ra("Items without cost", m.inventory.pending) + ra("Maintenance overdue", m.downtime.overdue) + "</div>" +
      "<div class='foot'><span>Benykyms Printers Ltd · " + C.esc(m.branch) + " · " + C.dateFmt(m.date) + "</span><span>CEO daily report</span></div>" +
      "</body></html>";
    var w = window.open("", "_blank", "width=980,height=1100");
    if (!w) { C.toast("Allow pop-ups to export the PDF.", "error"); return; }
    w.document.write(html);
    w.document.close();
    setTimeout(function () { w.print(); }, 400);
  }
  function rk(l, v, f) { return "<div class='k'><div class='l'>" + l + "</div><div class='v'>" + v + "</div><div class='f'>" + f + "</div></div>"; }
  function ra(l, v) { return "<div class='a'>" + l + "<b>" + v + "</b></div>"; }

  C.ceo = { compute: compute, latestDate: latestDate, saveSnapshot: saveSnapshot, report: printReport };
})();
