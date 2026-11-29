/* ==========================================================================
   Benykyms EBMS — Management
   Consolidated executive dashboard + in-app system architecture reference.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state;

  function today() { return S.meta.asOf || C.todayISO(); }
  function month() { return today().slice(0, 7); }
  function coll(k) { return C.coll(k); }

  function attendanceToday() {
    var d = today();
    var staff = C.activeEmployees();
    var recs = coll("attendance").filter(function (a) { return a.date === d; });
    var byEmp = {};
    recs.forEach(function (r) { byEmp[r.employeeId] = r; });
    var present = 0, late = 0, absent = 0, leave = 0, unmarked = 0;
    staff.forEach(function (e) {
      var r = byEmp[e.id];
      if (!r) { unmarked++; return; }
      if (r.status === "Present") present++;
      else if (r.status === "Late") late++;
      else if (r.status === "Absent") absent++;
      else if (r.status === "Leave") leave++;
    });
    return { present: present, late: late, absent: absent, leave: leave, unmarked: unmarked, total: staff.length };
  }

  function latestRun() {
    return coll("payrollRuns").slice().sort(function (a, b) { return b.month.localeCompare(a.month); })[0];
  }

  function branchStats() {
    var branches = S.meta.branches || ["Thika", "Muranga"];
    return branches.map(function (b) {
      var leads = coll("leads").filter(function (l) { return l.branch === b; });
      var won = leads.filter(function (l) { return l.stage === "Closed Won Deal"; });
      var open = leads.filter(C.isOpen);
      var staff = C.activeEmployees().filter(function (e) { return e.branch === b; });
      var tasks = coll("tasks").filter(function (t) { return t.branch === b && t.status !== "Completed" && t.status !== "Cancelled"; });
      var d = today();
      var att = coll("attendance").filter(function (a) { return a.date === d && staff.some(function (s) { return s.id === a.employeeId; }); });
      var present = att.filter(function (a) { return a.status === "Present" || a.status === "Late"; }).length;
      return {
        branch: b, leads: leads.length, won: won.length,
        revenue: C.sum(won, function (l) { return l.value; }),
        pipeline: C.sum(open, function (l) { return l.value; }),
        staff: staff.length, openTasks: tasks.length,
        overdue: tasks.filter(C.taskOverdue).length,
        attendance: att.length ? C.pctOf(present, att.length) : 0
      };
    });
  }

  function deptStats() {
    return coll("departments").map(function (d) {
      var staff = C.activeEmployees().filter(function (e) { return e.departmentId === d.id; });
      var tasks = coll("tasks").filter(function (t) { return t.departmentId === d.id; });
      var open = tasks.filter(function (t) { return t.status !== "Completed" && t.status !== "Cancelled"; });
      var overdue = open.filter(C.taskOverdue);
      var done = tasks.filter(function (t) { return t.status === "Completed"; });
      var d0 = today();
      var att = coll("attendance").filter(function (a) {
        return a.date === d0 && staff.some(function (s) { return s.id === a.employeeId; });
      });
      var present = att.filter(function (a) { return a.status === "Present" || a.status === "Late"; }).length;
      var attendance = att.length ? C.pctOf(present, att.length) : 0;
      var score = Math.max(0, Math.round(100 - (open.length ? (overdue.length / open.length) * 45 : 0) - (100 - attendance) * 0.35));
      return {
        dept: d, staff: staff.length, open: open.length, overdue: overdue.length,
        completed: done.length, attendance: attendance, score: score
      };
    }).sort(function (a, b) { return b.score - a.score; });
  }

  // ================================================================ MANAGEMENT DASHBOARD
  C.pages.exec = {
    render: function () {
      var heads = C.scopedLeads();
      var mtd = heads.filter(function (l) { return l.date && l.date.slice(0, 7) === month(); });
      var wonAll = heads.filter(function (l) { return l.stage === "Closed Won Deal"; });
      var wonMtd = mtd.filter(function (l) { return l.stage === "Closed Won Deal"; });
      var pipeline = heads.filter(C.isOpen);
      var revenueMtd = C.sum(wonAll, function (l) { return l.value; });
      var pipelineValue = C.sum(pipeline, function (l) { return l.value; });
      var projects = coll("projects");
      var quoted = C.sum(projects, function (p) { return p.quotedValue; });
      var spent = C.sum(projects, function (p) { return p.expenses; });
      var profit = quoted - spent;
      var run = latestRun();
      var payrollCost = run ? run.totals.gross : C.sum(C.activeEmployees(), function (e) { return C.employeeGross(e); });
      var statutory = run ? run.totals.paye + run.totals.nssf + run.totals.shif + run.totals.housing : 0;
      var att = attendanceToday();
      var attRate = att.total ? C.pctOf(att.present + att.late, att.total - att.unmarked || 1) : 0;

      var openTasks = coll("tasks").filter(function (t) { return t.status !== "Completed" && t.status !== "Cancelled"; });
      var overdueTasks = openTasks.filter(C.taskOverdue);
      var blocked = openTasks.filter(function (t) { return t.status === "Blocked"; });
      var incidentsOpen = coll("incidents").filter(function (i) { return i.status === "Open" || i.status === "Investigating"; });
      var approvals = openTasks.filter(function (t) { return t.status === "Pending approval"; });

      var complaints = coll("complaints");
      var resolved = complaints.filter(function (c) { return c.status === "Resolved"; });
      var rated = resolved.filter(function (c) { return c.satisfaction; });
      var satisfaction = rated.length ? C.sum(rated, function (c) { return c.satisfaction; }) / rated.length : 0;
      var trips = coll("trips");
      var delivered = trips.filter(function (t) { return t.status === "Delivered"; });
      var onTime = trips.length ? C.pctOf(delivered.length, trips.length) : 0;

      var assets = coll("assets");
      var machines = assets.filter(function (a) {
        return ["Printer", "Machine", "Cutter"].indexOf(a.category) !== -1;
      });
      var activeMachines = machines.filter(function (a) { return a.status === "Active"; });
      var utilisation = machines.length ? C.pctOf(activeMachines.length, machines.length) : 0;
      var maintenance = coll("maintenance");
      var downtime = C.sum(maintenance.filter(function (m) { return m.scheduledDate && m.scheduledDate.slice(0, 7) === month(); }), function (m) { return m.downtimeHours; });

      var parts = coll("spareParts");
      var lowStock = parts.filter(function (p) { return Number(p.quantity) <= Number(p.reorderLevel); });

      var prodTasks = coll("tasks").filter(function (t) { return t.departmentId === "DEP-PRO"; });
      var prodOpen = prodTasks.filter(function (t) { return t.status !== "Completed" && t.status !== "Cancelled"; });
      var prodDoneWeek = prodTasks.filter(function (t) {
        return t.status === "Completed" && t.completedAt && C.daysBetween(t.completedAt, today()) <= 7;
      });
      var inspections = coll("inspections");
      var inspPass = inspections.filter(function (i) { return i.status === "Passed"; }).length;
      var inspFail = inspections.filter(function (i) { return i.status === "Failed"; }).length;

      var series = C.series(coll("leads")).slice(-6);
      var trend = series.map(function (m) {
        return { label: C.monthLabel(m.key), revenue: m.revenue, pipeline: m.pipeline };
      });

      var branches = branchStats();
      var depts = deptStats();
      var productivity = {};
      coll("tasks").filter(function (t) { return t.status === "Completed" && t.completedAt; }).forEach(function (t) {
        if (C.daysBetween(t.completedAt, today()) <= 30) productivity[t.assignedTo] = (productivity[t.assignedTo] || 0) + 1;
      });
      var prodItems = Object.keys(productivity).map(function (id) {
        return { label: C.empName(id), value: productivity[id], color: "#34d399" };
      }).sort(function (a, b) { return b.value - a.value; }).slice(0, 8);

      var todayReports = coll("dailyReports").filter(function (r) { return r.date === today(); });

      var FIN = C.fin;
      var finCash = FIN ? FIN.cashPosition().reduce(function (a, b) { return a + b.balance; }, 0) : 0;
      var finAR = FIN ? FIN.arTotal() : 0;
      var finAP = FIN ? FIN.apTotal() : 0;
      var finPL = FIN ? FIN.pl("2026-10-01", today()) : { totalIncome: 0, totalExpense: 0, netProfit: 0 };
      var finVat = FIN ? FIN.vatReturn("2026-10-01", today()) : { net: 0 };
      var STK = C.stock;
      var finStock = STK ? {
        value: STK.stockValue(),
        items: STK.items().length,
        low: STK.lowStock().length,
        pending: STK.costsPending()
      } : { value: 0, items: 0, low: 0, pending: 0 };

      return '<div class="stack">' +
        '<div class="row wrap">' +
          '<div class="hint">' + C.icon("gauge", "") + "Company snapshot · " + C.dateFmt(today()) + " · " + C.esc(S.ui.branch) + " scope</div>" +
          '<span class="spacer"></span>' +
          '<span class="badge ' + (overdueTasks.length ? "red" : "green") + '">' + overdueTasks.length + " overdue tasks</span>" +
          '<span class="badge ' + (incidentsOpen.length ? "amber" : "green") + '">' + incidentsOpen.length + " open incidents</span>" +
        "</div>" +

        '<div class="kpi-grid">' +
          '<div class="kpi c-ok"><div class="kpi-label">' + C.icon("target") + "Closed revenue</div>" +
            '<div class="kpi-value">' + C.money(revenueMtd, true) + '</div><div class="kpi-foot">' + wonAll.length + " won deals · latest " + C.monthLabel((C.monthsAvailable().slice(-1)[0]) || month()) + "</div></div>" +
          '<div class="kpi"><div class="kpi-label">' + C.icon("pipeline") + "Open pipeline</div>" +
            '<div class="kpi-value">' + C.money(pipelineValue, true) + '</div><div class="kpi-foot">' + pipeline.length + " live deals</div></div>" +
          '<div class="kpi c-magenta"><div class="kpi-label">' + C.icon("folder") + "Project gross profit</div>" +
            '<div class="kpi-value">' + C.money(profit, true) + '</div><div class="kpi-foot">' + C.pct(C.pctOf(profit, quoted), 0) + " margin</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">' + C.icon("wallet") + "Payroll cost</div>" +
            '<div class="kpi-value">' + (C.canSeeSalary() ? C.money(payrollCost, true) : "Restricted") + '</div>' +
            '<div class="kpi-foot">' + (run ? C.monthLabel(run.month) : "—") + " · " + C.num(C.activeEmployees().length) + " staff</div></div>" +
        "</div>" +

        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">Headcount</div><div class="kpi-value small">' + C.num(C.activeEmployees().length) + "</div>" +
            '<div class="kpi-foot">' + att.leave + " on leave today</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Attendance today</div><div class="kpi-value small">' + C.pct(attRate, 0) + "</div>" +
            '<div class="kpi-foot">' + att.present + " present · " + att.late + " late</div></div>" +
          '<div class="kpi c-danger"><div class="kpi-label">Overdue tasks</div><div class="kpi-value small">' + C.num(overdueTasks.length) + "</div>" +
            '<div class="kpi-foot">' + approvals.length + " awaiting approval</div></div>" +
          '<div class="kpi c-info"><div class="kpi-label">Machine utilisation</div><div class="kpi-value small">' + C.pct(utilisation, 0) + "</div>" +
            '<div class="kpi-foot">' + activeMachines.length + "/" + machines.length + " machines up</div></div>" +
        "</div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Sales performance</h3><p>Closed revenue and open pipeline by month</p></div>' +
            '<div class="right legend"><span><i style="background:#34d399"></i>Revenue</span><span><i style="background:#2F7FD1"></i>Pipeline</span></div></div>' +
            '<div class="card-body">' + C.charts.trend(trend, [
              { key: "revenue", label: "Revenue", color: "#34d399" },
              { key: "pipeline", label: "Pipeline", color: "#2F7FD1" }
            ], { money: true, aria: "Sales performance" }) + "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Needs management</h3><p>Overdue, blocked and escalated</p></div></div>' +
            '<div class="card-body tight">' +
            (overdueTasks.concat(blocked).slice(0, 4).map(function (t) {
              return '<button class="row" data-action="taskOpen" data-id="' + t.id + '" style="width:100%;text-align:left;background:transparent;border:0;cursor:pointer;padding:7px 8px;border-radius:8px">' +
                '<span class="flag-dot ' + (t.status === "Blocked" ? "medium" : "high") + '"></span>' +
                '<span style="min-width:0;flex:1"><span class="truncate" style="display:block;font-size:12.5px;color:var(--text)">' + C.esc(t.title) + "</span>" +
                '<span class="tiny muted">' + C.esc(C.empName(t.assignedTo)) + " · due " + C.dateShort(t.dueDate) + "</span></span></button>";
            }).join("") || "") +
            (incidentsOpen.slice(0, 3).map(function (i) {
              return '<button class="row" data-action="goPage" data-page="incidents" style="width:100%;text-align:left;background:transparent;border:0;cursor:pointer;padding:7px 8px;border-radius:8px">' +
                '<span class="flag-dot high"></span><span style="min-width:0;flex:1"><span class="truncate" style="display:block;font-size:12.5px;color:var(--text)">' +
                C.esc(i.title) + '</span><span class="tiny muted">' + C.esc(i.severity) + " incident" + (i.escalated ? " · escalated" : "") + "</span></span></button>";
            }).join("") || "") +
            (!overdueTasks.length && !blocked.length && !incidentsOpen.length ? C.ui.empty("check", "All clear", "Nothing needs escalation.") : "") +
            "</div></div>" +
        "</div>" +

        '<div class="grid cols-2">' +
          '<div class="card"><div class="card-head"><div><h3>Branch performance</h3><p>Sales, people and delivery side by side</p></div></div>' +
            '<div class="table-wrap"><table class="data"><thead><tr><th>Branch</th><th class="num">Leads</th><th class="num">Won</th>' +
            '<th class="num">Revenue</th><th class="num">Pipeline</th><th class="num">Staff</th><th class="num">Open tasks</th><th class="num">Attendance</th></tr></thead><tbody>' +
            branches.map(function (b) {
              return "<tr><td><b style=\"font-weight:600\">" + C.esc(b.branch) + "</b></td>" +
                '<td class="num">' + C.num(b.leads) + '</td><td class="num">' + C.num(b.won) + "</td>" +
                '<td class="num">' + C.money(b.revenue, true) + '</td><td class="num">' + C.money(b.pipeline, true) + "</td>" +
                '<td class="num">' + C.num(b.staff) + '</td><td class="num">' + C.num(b.openTasks) + "</td>" +
                '<td class="num"><span class="badge ' + (b.attendance >= 90 ? "green" : b.attendance >= 75 ? "amber" : "red") + '">' + C.pct(b.attendance, 0) + "</span></td></tr>";
            }).join("") + "</tbody></table></div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Department performance</h3><p>Workload, punctuality and a composite score</p></div></div>' +
            '<div class="table-wrap" style="max-height:330px;overflow-y:auto"><table class="data"><thead><tr><th>Department</th><th class="num">Staff</th>' +
            '<th class="num">Open</th><th class="num">Overdue</th><th class="num">Done</th><th class="num">Score</th></tr></thead><tbody>' +
            depts.map(function (d) {
              return '<tr><td><span class="cell-main truncate" style="max-width:150px">' + C.esc(d.dept.name) + "</span></td>" +
                '<td class="num">' + d.staff + '</td><td class="num">' + d.open + '</td><td class="num"' +
                (d.overdue ? ' style="color:var(--danger);font-weight:600"' : "") + ">" + d.overdue + "</td>" +
                '<td class="num">' + d.completed + "</td>" +
                '<td class="num"><span class="badge ' + (d.score >= 85 ? "green" : d.score >= 65 ? "amber" : "red") + '">' + d.score + "</span></td></tr>";
            }).join("") + "</tbody></table></div></div>" +
        "</div>" +

        '<div class="grid cols-3">' +
          '<div class="card"><div class="card-head"><div><h3>Production</h3><p>Shop-floor status</p></div></div><div class="card-body">' +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Open production tasks</span><b class="num">' + prodOpen.length + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Completed this week</span><b class="num">' + prodDoneWeek.length + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Quality pass rate</span><b class="num">' +
            C.pct(C.pctOf(inspPass, inspPass + inspFail), 0) + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Downtime this month</span><b class="num">' + C.num(downtime) + " h</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Under maintenance</span><b class="num">' +
            machines.filter(function (a) { return a.status === "Under maintenance"; }).length + "</b></div>" +
          "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Financial position</h3><p>Posted to the general ledger</p></div></div><div class="card-body">' +
            '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12.5px"><span class="muted">Cash &amp; bank</span><b class="num">' + C.money(finCash, true) + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12.5px"><span class="muted">Receivables</span><b class="num">' + C.money(finAR, true) + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12.5px"><span class="muted">Payables</span><b class="num">' + C.money(finAP, true) + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12.5px"><span class="muted">Revenue to date</span><b class="num">' + C.money(finPL.totalIncome, true) + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12.5px"><span class="muted">Net profit</span><b class="num" style="color:' +
            (finPL.netProfit >= 0 ? "var(--ok)" : "var(--danger)") + '">' + C.money(finPL.netProfit, true) + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12.5px"><span class="muted">VAT payable</span><b class="num">' + C.money(finVat.net, true) + "</b></div>" +
            '<div class="hint" style="margin-top:8px"><button class="btn sm ghost" data-action="goPage" data-page="finance">Open finance ' + C.icon("arrowRight") + "</button></div>" +
          "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Customer &amp; delivery</h3><p>Service quality</p></div></div><div class="card-body">' +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Open complaints</span><b class="num">' +
            complaints.filter(function (c) { return c.status !== "Resolved"; }).length + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Satisfaction</span><b class="num">' +
            (satisfaction ? satisfaction.toFixed(1) + "/5" : "—") + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Deliveries completed</span><b class="num">' +
            delivered.length + "/" + trips.length + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Delivery success</span><b class="num">' + C.pct(onTime, 0) + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Cost of poor quality</span><b class="num">' +
            C.money(C.sum(coll("defects"), function (d) { return d.cost; }), true) + "</b></div>" +
          "</div></div>" +
        "</div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Employee productivity</h3><p>Tasks completed per person, last 30 days</p></div></div>' +
            '<div class="card-body">' + (prodItems.length ? C.charts.barList(prodItems) : C.ui.empty("users", "No completed tasks yet")) + "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Stock &amp; assets</h3><p>Availability and value</p></div></div><div class="card-body">' +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Itemised stock value</span><b class="num">' +
            C.money(finStock.value, true) + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Stock items</span><b class="num">' + C.num(finStock.items) + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Below reorder level</span><b class="num" style="color:' +
            (finStock.low ? "var(--danger)" : "var(--ok)") + '">' + C.num(finStock.low) + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Items without cost</span><b class="num">' + C.num(finStock.pending) + "</b></div>" +
            '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px"><span class="muted">Assets needing repair</span><b class="num">' +
            assets.filter(function (a) { return a.condition === "Needs repair"; }).length + "</b></div>" +
            '<div class="hint" style="margin-top:8px"><button class="btn sm ghost" data-action="goPage" data-page="stock">Open stock ' + C.icon("arrowRight") + "</button></div>" +
          "</div></div>" +
        "</div>" +

        '<div class="card"><div class="card-head"><div><h3>Daily operations</h3><p>Today\'s activity across branches</p></div>' +
          '<div class="right"><button class="btn sm" data-action="goPage" data-page="ops">Ops overview ' + C.icon("arrowRight") + "</button></div></div>" +
          '<div class="card-body">' +
          '<div class="grid cols-4" style="gap:12px">' +
            '<div class="detail"><span class="k">Tasks completed today</span><span class="v">' +
            coll("tasks").filter(function (t) { return t.completedAt === today(); }).length + "</span></div>" +
            '<div class="detail"><span class="k">Tasks in progress</span><span class="v">' +
            openTasks.filter(function (t) { return t.status === "In progress"; }).length + "</span></div>" +
            '<div class="detail"><span class="k">Daily reports submitted</span><span class="v">' + todayReports.length + "</span></div>" +
            '<div class="detail"><span class="k">Inspections today</span><span class="v">' +
            coll("inspections").filter(function (i) { return i.date === today(); }).length + "</span></div>" +
          "</div>" +
          '<div class="hint" style="margin-top:12px">' + (todayReports.length ? todayReports.map(function (r) {
            return C.esc(r.branch) + ": " + C.esc(r.summary || "no summary");
          }).join(" · ") : "No daily reports submitted yet.") + "</div>" +
          "</div></div>" +
        "</div>";
    }
  };

  // ================================================================ ARCHITECTURE
  var MODULE_MAP = [
    ["Sales & CRM", "pipeline", ["Leads", "Pipeline stages", "Follow-ups", "Cold calls", "Directory", "Quotations", "Sales reports"]],
    ["Human Resources", "briefcase", ["Employees", "Recruitment", "Onboarding", "Contracts", "Departments", "Org hierarchy", "Attendance", "Leave", "Shifts", "Payroll", "Payslips", "Statutory", "Performance", "KPIs", "Training", "Disciplinary", "Self-service", "Exit & clearance"]],
    ["Operations", "activity", ["Daily ops dashboard", "Departmental ops", "Tasks", "Workflows", "Work allocation", "Resource scheduling", "Production", "Branch ops", "Checklists", "Incidents", "Escalations", "SOPs", "Daily reports", "Performance monitoring"]],
    ["Projects", "folder", ["Registration", "Budgets", "Teams", "Milestones", "Timelines", "Task assignment", "Expenses", "Materials", "Suppliers", "Installation", "Progress", "Profitability", "Closure"]],
    ["Quality", "shieldCheck", ["Checklists", "Inspection schedules", "Product verification", "Material inspection", "Production checks", "Defect register", "Reprints", "Corrective actions", "Complaints", "Quality reports"]],
    ["Assets & Maintenance", "box", ["Asset register", "Allocation", "Equipment maintenance", "Repair requests", "Schedules", "Spare parts", "Downtime", "Depreciation", "Transfers", "Disposal"]],
    ["Fleet & Logistics", "truck", ["Vehicles", "Drivers", "Fuel", "Mileage", "Servicing", "Insurance", "Delivery allocation", "Tracking", "Transport costs", "Proof of delivery"]],
    ["Stock", "box", ["Item master", "Stores", "Receipts", "Issues", "Transfers", "Adjustments", "Stock take", "Valuation", "Reorder levels", "Consumption"]],
    ["Finance", "wallet", ["Chart of accounts", "General ledger", "Invoices", "Supplier bills", "Receipts", "Payments", "Bank reconciliation", "VAT", "Budgets", "P&L", "Balance sheet", "Trial balance", "Aging", "Cash flow", "Project profitability"]],
    ["Documents & Knowledge", "fileText", ["Policies", "SOPs", "Contracts", "Job descriptions", "Supplier agreements", "Customer contracts", "Artwork", "Manuals", "Training material", "Financial documents", "Reports", "Permissions", "Version control", "Access log"]]
  ];

  var DB_TABLES = [
    ["employees", "Central staff record", "department, branch, supervisor, payroll"],
    ["departments", "Org units and heads", "head → employees"],
    ["attendance", "Daily register", "employee, date, hours"],
    ["leaveRequests", "Leave workflow", "employee, approver"],
    ["payrollRuns / payslips", "Monthly payroll", "employee, month, statutory lines"],
    ["contracts / onboarding / exits", "Employment lifecycle", "employee"],
    ["reviews / kpis", "Performance", "employee, reviewer"],
    ["trainings", "Learning records", "employees[], cost"],
    ["tasks", "Work items", "employee, department, project, customer"],
    ["workflows / sops / checklists", "Operating standards", "department"],
    ["incidents / complaints / capa", "Quality & risk", "employee, project"],
    ["projects / milestones / projectExpenses", "Customer projects", "customer, manager, team[], suppliers"],
    ["assets / maintenance / spareParts", "Equipment", "custodian, department, branch"],
    ["vehicles / drivers / trips", "Fleet", "employee driver, project"],
    ["documents", "Controlled repository", "owner, department, accessLog"],
    ["chartOfAccounts / journalEntries", "Double-entry ledger", "accounts, source documents"],
    ["invoices / bills / payments", "AR, AP and settlement", "customers, suppliers, banks, projects"],
    ["bankAccounts / budgets", "Cash and planning", "ledger accounts, departments"],
    ["stockItems / stockMovements", "Stock and valuation", "stores, projects, suppliers"],
    ["leads / calls / contacts", "Sales pipeline", "branch, channel, campaign"]
  ];

  C.pages.architecture = {
    render: function () {
      var counts = {};
      Object.keys(S.collections).forEach(function (k) { counts[k] = S.collections[k].length; });

      var roleRows = C.meta.ROLES.map(function (r) {
        return '<tr><td><b style="font-weight:600">' + C.esc(r.label) + '</b><div class="cell-sub">' + C.esc(r.desc) + "</div></td>" +
          ["Sales", "HR", "Ops", "Projects", "Quality", "Assets", "Fleet", "Finance", "Docs", "Payroll"].map(function (m) {
            var allowed = {
              Sales: ["director", "sales", "operations"],
              HR: ["director", "hr", "operations"],
              Ops: ["director", "operations", "hr", "sales"],
              Projects: ["director", "operations", "sales"],
              Quality: ["director", "operations"],
              Assets: ["director", "operations", "finance"],
              Fleet: ["director", "operations"],
              Finance: ["director", "finance"],
              Docs: ["director", "hr", "finance", "operations", "sales"],
              Payroll: ["director", "hr", "finance"]
            }[m];
            var ok = allowed.indexOf(r.id) !== -1;
            return '<td class="num" style="color:' + (ok ? "var(--ok)" : "var(--faint)") + '">' + (ok ? "✓" : "·") + "</td>";
          }).join("") + "</tr>";
      }).join("");

      var apiRows = [
        ["GET", "/api/employees?department=&status=", "List staff with department and payroll summary"],
        ["POST", "/api/employees", "Create the central employee record"],
        ["POST", "/api/attendance/bulk", "Clock-in / register updates for a branch and date"],
        ["POST", "/api/payroll/runs", "Generate a run from salary + attendance"],
        ["POST", "/api/payroll/runs/:id/approve", "Approve and lock a run"],
        ["GET", "/api/tasks?assignee=&status=&overdue=1", "Task board query"],
        ["PATCH", "/api/tasks/:id/status", "Move status, stamp completion"],
        ["GET", "/api/projects/:id/pnl", "Quoted vs spent vs margin"],
        ["POST", "/api/quality/inspections", "Record an inspection result"],
        ["POST", "/api/documents/:id/access", "Write an access-log entry"]
      ];

      var roadmap = [
        ["Phase 1 — Foundation", "Done", ["Central employee/department/branch records", "Sales CRM + pipeline", "HR core (employees, attendance, leave, payroll)", "Operations tasks and projects", "Quality, assets, fleet, documents"]],
        ["Phase 2 — Server & auth", "Next", ["REST API behind authentication", "Per-user roles and audit trail", "Shared multi-device database", "Document upload and versioning"]],
        ["Phase 3 — Automation", "Planned", ["Payroll statutory filing exports (PAYE, NSSF, SHIF)", "WhatsApp/SMS follow-up reminders", "Automatic reorder alerts", "Maintenance due alerts"]],
        ["Phase 4 — Intelligence", "Later", ["Profitability by customer and product line", "Demand forecasting for materials", "Employee productivity benchmarking", "Branch P&L reporting"]]
      ];

      return '<div class="stack">' +
        '<div class="callout">' + C.icon("layers") +
          "<div><b>One system, one set of records.</b> HR, operations, quality, assets and finance all read the same employee, department, branch, customer and financial records. There is no separate staff list per module.</div></div>" +

        '<div class="grid cols-2">' +
          '<div class="card"><div class="card-head"><div><h3>Module map</h3><p>24 business modules across ten domains</p></div></div>' +
            '<div class="card-body"><div class="stack" style="gap:9px">' + MODULE_MAP.map(function (m) {
              return '<div style="padding:10px 12px;border:1px solid var(--border-soft);border-radius:10px">' +
                '<div class="row" style="gap:8px;margin-bottom:5px">' + C.icon(m[1], "") +
                '<b style="font-size:12.5px">' + m[0] + '</b><span class="badge muted" style="margin-left:auto">' + m[2].length + " submodules</span></div>" +
                '<div class="tiny muted" style="line-height:1.7">' + m[2].map(function (s) { return C.esc(s); }).join(" · ") + "</div></div>";
            }).join("") + "</div></div></div>" +

          '<div class="stack">' +
            '<div class="card"><div class="card-head"><div><h3>Integration flow</h3><p>How a job moves through the business</p></div></div>' +
              '<div class="card-body">' + [
                ["Sales", "Lead becomes a won deal and a customer record"],
                ["Projects", "Project opened with budget, team and milestones"],
                ["Ops", "Tasks assigned to staff in design, production and installation"],
                ["Quality", "Inspections verify output; defects trigger rework"],
                ["Assets & Fleet", "Machines and vehicles allocated and maintained"],
                ["Finance", "Expenses, payroll and statutory deductions recorded"]
              ].map(function (s, i) {
                return '<div class="timeline-item"><span class="t-dot accent"></span><div class="t-body">' +
                  '<div class="t-text"><b style="color:var(--text)">' + s[0] + "</b> — " + C.esc(s[1]) + "</div></div></div>";
              }).join("") + "</div></div>" +
            '<div class="card"><div class="card-head"><div><h3>Data model</h3><p>Central tables and their relationships</p></div></div>' +
              '<div class="table-wrap" style="max-height:300px;overflow-y:auto"><table class="data"><thead><tr><th>Table</th><th>Purpose</th><th>Key links</th></tr></thead><tbody>' +
              DB_TABLES.map(function (t) {
                return "<tr><td><b style=\"font-weight:600\">" + C.esc(t[0]) + '</b></td><td class="tiny muted">' + C.esc(t[1]) +
                  '</td><td class="tiny faint">' + C.esc(t[2]) + "</td></tr>";
              }).join("") + "</tbody></table></div></div>" +
          "</div>" +
        "</div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Permissions matrix</h3><p>Role-based access enforced in the app</p></div></div>' +
            '<div class="table-wrap"><table class="data"><thead><tr><th>Role</th>' +
            ["Sales", "HR", "Ops", "Projects", "Quality", "Assets", "Fleet", "Finance", "Docs", "Payroll"].map(function (m) {
              return '<th class="num">' + m + "</th>";
            }).join("") + "</tr></thead><tbody>" + roleRows + "</tbody></table></div>" +
            '<div class="pagination"><span>Salary, bank and statutory fields are additionally masked for non-HR/Finance roles.</span></div></div>' +

          '<div class="card"><div class="card-head"><div><h3>Live record counts</h3><p>The same dataset the dashboard uses</p></div></div>' +
            '<div class="card-body"><div class="grid cols-2" style="gap:4px 16px">' +
            Object.keys(counts).sort().map(function (k) {
              return '<div class="row" style="justify-content:space-between;font-size:11.5px;padding:2px 0">' +
                '<span class="muted truncate">' + C.esc(k) + '</span><b class="num">' + C.num(counts[k]) + "</b></div>";
            }).join("") + "</div></div></div>" +
        "</div>" +

        '<div class="grid split-1-2">' +
          '<div class="card"><div class="card-head"><div><h3>API architecture</h3><p>Server contract for the multi-device phase</p></div></div>' +
            '<div class="table-wrap"><table class="data"><thead><tr><th>Method</th><th>Endpoint</th><th>Purpose</th></tr></thead><tbody>' +
            apiRows.map(function (r) {
              return '<tr><td><span class="badge ' + (r[0] === "GET" ? "cyan" : r[0] === "POST" ? "green" : "amber") + '">' + r[0] +
                '</span></td><td class="mono tiny">' + C.esc(r[1]) + '</td><td class="tiny muted">' + C.esc(r[2]) + "</td></tr>";
            }).join("") + "</tbody></table></div>" +
            '<div class="pagination"><span>Events: employee.created · task.status_changed · payroll.approved · inspection.failed · document.accessed</span></div></div>' +

          '<div class="card"><div class="card-head"><div><h3>Development roadmap</h3><p>From local-first prototype to multi-branch platform</p></div></div>' +
            '<div class="card-body"><div class="stack" style="gap:12px">' + roadmap.map(function (r) {
              var cls = r[1] === "Done" ? "green" : r[1] === "Next" ? "cyan" : "slate";
              return '<div><div class="row" style="gap:8px;margin-bottom:5px"><b style="font-size:12.5px">' + C.esc(r[0]) +
                '</b><span class="badge ' + cls + '" style="height:18px;font-size:10px">' + r[1] + "</span></div>" +
                '<div class="tiny muted" style="line-height:1.75">' + r[2].map(function (x) { return C.esc(x); }).join(" · ") + "</div></div>";
            }).join("") + "</div></div></div>" +
        "</div>" +

        '<div class="callout">' + C.icon("sparkles") +
          "<div><b>Full documentation set</b> ships beside the app: architecture, database, API, permissions and roadmap in <span class=\"mono\">docs/</span>, plus this page for everyday reference.</div></div>" +
        "</div>";
    }
  };
})();
