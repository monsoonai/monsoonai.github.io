/* ==========================================================================
   Benykyms EBMS — Human Resources
   Employees (central record), org chart, attendance, leave, payroll,
   recruitment, performance, training/disciplinary/exits registers.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state, E = C.engine;
  var BRANCHES = (S.meta.branches || ["Thika", "Muranga"]);

  function empRows() { return C.coll("employees"); }
  function activeEmps() { return empRows().filter(function (e) { return e.status !== "Exited"; }); }
  function mon() { return (S.meta.asOf || C.todayISO()).slice(0, 7); }
  function money(v) { return C.money(v); }
  function depRef(extra) {
    return Object.assign({
      key: "departmentId", label: "Department", type: "ref", ref: "departments",
      refDisplay: function (d) { return d.name; }
    }, extra || {});
  }

  function attFor(empId, month) {
    var rows = C.coll("attendance").filter(function (a) {
      return a.employeeId === empId && a.date.slice(0, 7) === month;
    });
    var present = rows.filter(function (a) { return a.status === "Present"; }).length;
    var late = rows.filter(function (a) { return a.status === "Late"; }).length;
    var absent = rows.filter(function (a) { return a.status === "Absent"; }).length;
    var leave = rows.filter(function (a) { return a.status === "Leave"; }).length;
    var hours = C.sum(rows, function (a) { return a.hours; });
    var ot = C.sum(rows, function (a) { return a.overtime; });
    var counted = present + late + absent;
    return {
      rows: rows, present: present, late: late, absent: absent, leave: leave,
      hours: hours, overtime: ot,
      rate: counted ? C.pctOf(present + late, counted) : 0
    };
  }

  function leaveUsed(empId, type, year) {
    return C.sum(C.coll("leaveRequests").filter(function (l) {
      return l.employeeId === empId && l.type === type && l.status === "Approved" && l.from.slice(0, 4) === String(year);
    }), function (l) { return l.days; });
  }

  function selectedEmployee() { return S.view.employeeId ? C.emp(S.view.employeeId) : null; }

  // ================================================================ EMPLOYEE ENTITY
  E.define({
    key: "employees", collection: "employees", title: "Employees", singular: "Employee", page: false,
    idPrefix: "EMP", titleField: "fullName", sub: "One central record for every member of staff",
    fields: [
      { key: "fullName", label: "Full name", type: "text", required: true, search: true, section: "Personal", full: true },
      { key: "number", label: "Employee number", type: "text", required: true, section: "Personal" },
      { key: "gender", label: "Gender", type: "select", options: ["M", "F"], section: "Personal" },
      { key: "dob", label: "Date of birth", type: "date", section: "Personal" },
      { key: "phone", label: "Phone", type: "text", section: "Personal" },
      { key: "email", label: "Email", type: "text", section: "Personal" },
      { key: "nationalId", label: "National ID", type: "text", section: "Personal", hideInTable: true },
      { key: "address", label: "Home area", type: "text", section: "Personal", hideInTable: true },
      { key: "emergencyName", label: "Emergency contact", type: "text", section: "Personal", hideInTable: true },
      { key: "emergencyPhone", label: "Emergency phone", type: "text", section: "Personal", hideInTable: true },
      depRef({ section: "Employment", required: true }),
      { key: "branch", label: "Branch", type: "select", options: BRANCHES, section: "Employment", required: true },
      { key: "position", label: "Position", type: "text", required: true, search: true, section: "Employment" },
      { key: "grade", label: "Grade", type: "select", options: ["G1", "G2", "G3", "G4", "G5", "G6", "G7"], section: "Employment" },
      { key: "employmentType", label: "Employment type", type: "select", options: ["Permanent", "Contract", "Probation", "Intern", "Casual"], section: "Employment" },
      { key: "employmentDate", label: "Employment date", type: "date", section: "Employment" },
      { key: "supervisorId", label: "Supervisor", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; }, section: "Employment" },
      { key: "status", label: "Status", type: "select", options: ["Active", "On Leave", "Suspended", "Exited"], badge: { Active: "green", "On Leave": "amber", Suspended: "red", Exited: "slate" }, section: "Employment" },
      { key: "salary", label: "Basic salary", type: "money", section: "Payroll", restricted: true },
      { key: "houseAllowance", label: "House allowance", type: "money", section: "Payroll", restricted: true },
      { key: "transportAllowance", label: "Transport allowance", type: "money", section: "Payroll", restricted: true },
      { key: "kraPin", label: "KRA PIN", type: "text", section: "Payroll", hideInTable: true, restricted: true },
      { key: "nssfNo", label: "NSSF number", type: "text", section: "Payroll", hideInTable: true, restricted: true },
      { key: "shifNo", label: "SHIF number", type: "text", section: "Payroll", hideInTable: true, restricted: true },
      { key: "bankName", label: "Bank", type: "text", section: "Payroll", hideInTable: true, restricted: true },
      { key: "bankAccount", label: "Account number", type: "text", section: "Payroll", hideInTable: true, restricted: true },
      { key: "jobDescription", label: "Job description", type: "textarea", section: "Role", hideInTable: true },
      { key: "responsibilities", label: "Assigned responsibilities", type: "textarea", section: "Role", hideInTable: true }
    ],
    filters: ["departmentId", "branch", "status", "employmentType"],
    defaultSort: "fullName", searchPlaceholder: "Search name, number, position…"
  });

  // ================================================================ DEPARTMENTS
  E.define({
    key: "departments", collection: "departments", title: "Departments", singular: "Department", idPrefix: "DEP",
    titleField: "name", sub: "Units, cost centres and department heads",
    fields: [
      { key: "name", label: "Department", type: "text", required: true, search: true, full: true },
      { key: "code", label: "Code", type: "text", required: true },
      { key: "costCentre", label: "Cost centre", type: "text" },
      { key: "branch", label: "Branch", type: "select", options: BRANCHES },
      { key: "headId", label: "Department head", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "headcount", label: "Headcount", type: "number", compute: function (d) {
        return C.coll("employees").filter(function (e) { return e.departmentId === d.id && e.status !== "Exited"; }).length;
      } },
      { key: "description", label: "Purpose", type: "textarea", hideInTable: false }
    ],
    filters: ["branch"], defaultSort: "name",
    stats: function (rows) {
      return [
        { label: "Departments", value: C.num(rows.length) },
        { label: "Staff", value: C.num(C.sum(rows, function (d) {
          return C.coll("employees").filter(function (e) { return e.departmentId === d.id && e.status !== "Exited"; }).length;
        })), tone: "c-info" },
        { label: "Cost centres", value: C.num(rows.filter(function (d) { return d.costCentre; }).length), tone: "c-ok" }
      ];
    }
  });

  // ================================================================ EMPLOYEES PAGE
  C.pages.employees = {
    render: function () {
      var v = S.view.employees;
      var rows = activeEmps().concat(empRows().filter(function (e) { return e.status === "Exited"; }));
      rows = rows.filter(function (e) {
        if (v.dept && e.departmentId !== v.dept) return false;
        if (v.branch && e.branch !== v.branch) return false;
        if (v.status && e.status !== v.status) return false;
        if (v.type && e.employmentType !== v.type) return false;
        if (v.q) {
          var hay = [e.fullName, e.number, e.position, e.phone, e.email].join(" ").toLowerCase();
          if (hay.indexOf(v.q.toLowerCase()) === -1) return false;
        }
        return true;
      });
      rows.sort(function (a, b) { return (a.fullName || "").localeCompare(b.fullName || ""); });

      var pages = Math.max(1, Math.ceil(rows.length / v.size));
      v.page = C.clamp(v.page, 1, pages);
      var pageRows = rows.slice((v.page - 1) * v.size, v.page * v.size);
      var head = activeEmps();
      var onLeave = empRows().filter(function (e) { return e.status === "On Leave"; }).length;
      var payroll = C.coll("payrollRuns").filter(function (r) { return r.status !== "Draft"; })[0];
      var showSalary = C.canSeeSalary();

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi c-info"><div class="kpi-label">' + C.icon("users") + "Headcount</div><div class=\"kpi-value\">" + C.num(head.length) + "</div>" +
            '<div class="kpi-foot">' + C.num(C.coll("departments").length) + " departments</div></div>" +
          '<div class="kpi"><div class="kpi-label">' + C.icon("check") + "Active</div><div class=\"kpi-value\">" + C.num(empRows().filter(function (e) { return e.status === "Active"; }).length) + "</div>" +
            '<div class="kpi-foot">' + onLeave + " on leave</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">' + C.icon("wallet") + "Monthly payroll</div><div class=\"kpi-value\" style=\"font-size:21px\">" +
            (showSalary ? C.money(C.sum(head, function (e) { return C.employeeGross(e); }), true) : "Restricted") + "</div>" +
            '<div class="kpi-foot">' + (payroll ? "last approved " + C.monthLabel(payroll.month) : "no approved run") + "</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">' + C.icon("userPlus") + "Open vacancies</div><div class=\"kpi-value\">" + C.num(C.coll("vacancies").filter(function (x) { return x.status === "Open"; }).length) + "</div>" +
            '<div class="kpi-foot">' + C.num(C.coll("applicants").length) + " applicants</div></div>" +
        "</div>" +

        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="empSearch" data-input="empSearch" placeholder="Search name, number, role…" value="' + C.esc(v.q) + '">' +
          '<select class="select" data-change="empDept">' + C.ui.options(C.coll("departments").map(function (d) { return { value: d.id, label: d.name }; }), v.dept, "All departments") + "</select>" +
          '<select class="select" data-change="empBranch">' + C.ui.options(BRANCHES, v.branch, "All branches") + "</select>" +
          '<select class="select" data-change="empStatus">' + C.ui.options(["Active", "On Leave", "Suspended", "Exited"], v.status, "Any status") + "</select>" +
          '<select class="select" data-change="empType">' + C.ui.options(["Permanent", "Contract", "Probation", "Intern", "Casual"], v.type, "Any type") + "</select>" +
          '<span class="spacer"></span>' +
          '<span class="filter-count"><b>' + C.num(rows.length) + "</b> staff</span>" +
          '<button class="btn sm" data-action="empExport">' + C.icon("download") + "CSV</button>" +
          '<button class="btn sm primary" data-action="empAdd">' + C.icon("plus") + "Employee</button>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 400px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Employee</th><th>Position</th><th>Department</th><th>Branch</th><th>Type</th><th>Status</th>" +
          '<th class="num">Salary</th><th>Joined</th><th class="num"></th></tr></thead><tbody>' +
        (pageRows.length ? pageRows.map(function (e) {
          var st = { Active: "green", "On Leave": "amber", Suspended: "red", Exited: "slate" }[e.status] || "slate";
          return '<tr class="clickable" data-action="empOpen" data-id="' + e.id + '">' +
            '<td><div class="row" style="gap:9px"><span style="width:30px;height:30px;border-radius:8px;background:linear-gradient(140deg,rgba(47,127,209,.22),rgba(167,139,250,.22));display:grid;place-items:center;font-size:10.5px;font-weight:700;flex:none">' +
            C.initials(e.fullName) + '</span><span style="min-width:0"><span class="cell-main truncate" style="display:block;max-width:190px">' + C.esc(e.fullName) + "</span>" +
            '<span class="cell-sub mono">' + C.esc(e.number) + "</span></span></div></td>" +
            '<td class="truncate" style="max-width:170px">' + C.esc(e.position) + "</td>" +
            '<td class="tiny muted">' + C.esc(C.deptName(e.departmentId)) + "</td>" +
            '<td class="tiny">' + C.esc(e.branch) + "</td>" +
            '<td class="tiny muted">' + C.esc(e.employmentType) + "</td>" +
            '<td><span class="badge ' + st + '">' + C.esc(e.status) + "</span></td>" +
            '<td class="num">' + (showSalary ? C.money(e.salary) : '<span class="badge amber">' + C.icon("lock") + "</span>") + "</td>" +
            '<td class="tiny muted nowrap">' + C.dateShort(e.employmentDate) + "</td>" +
            '<td class="actions"><button class="btn sm ghost" data-action="empOpen" data-id="' + e.id + '">Open</button></td></tr>';
        }).join("") : '<tr><td colspan="9">' + C.ui.empty("users", "No staff match", "Adjust the filters or add a new employee.") + "</td></tr>") +
        "</tbody></table></div>" + C.ui.pager(rows.length, v.page, v.size, "empPage") +
        "</div></div>";
    }
  };

  C.actions.empPage = function (d) { S.view.employees.page = Number(d.page); C.render(); };
  C.inputs.empSearch = C.debounce(function (d, el) { S.view.employees.q = el.value; S.view.employees.page = 1; C.render(); }, 170);
  C.changes.empDept = function (d, el) { S.view.employees.dept = el.value; S.view.employees.page = 1; C.render(); };
  C.changes.empBranch = function (d, el) { S.view.employees.branch = el.value; S.view.employees.page = 1; C.render(); };
  C.changes.empStatus = function (d, el) { S.view.employees.status = el.value; S.view.employees.page = 1; C.render(); };
  C.changes.empType = function (d, el) { S.view.employees.type = el.value; S.view.employees.page = 1; C.render(); };

  C.actions.empAdd = function () {
    var emp = E.entities.employees;
    var next = C.coll("employees").length + 1;
    while (C.coll("employees").some(function (e) { return e.number === "BYK-" + String(next).padStart(3, "0"); })) next++;
    E.openModal(emp, null, {
      number: "BYK-" + String(next).padStart(3, "0"),
      branch: S.ui.branch !== "All" ? S.ui.branch : "Thika",
      status: "Active",
      employmentType: "Permanent",
      employmentDate: C.todayISO(),
      departmentId: C.coll("departments")[0] ? C.coll("departments")[0].id : "",
      grade: "G5",
      leaveBalanceAnnual: 21, leaveBalanceSick: 10, leaveBalanceCompassionate: 3
    });
  };
  C.actions.empEdit = function (d) {
    var row = C.emp(d.id);
    if (row) E.openModal(E.entities.employees, row);
  };
  C.actions.empExport = function () {
    var cols = [
      { key: "number", label: "Number" }, { key: "fullName", label: "Name" }, { key: "position", label: "Position" },
      { key: "departmentId", label: "Department", value: function (r) { return C.deptName(r.departmentId); } },
      { key: "branch", label: "Branch" }, { key: "employmentType", label: "Type" },
      { key: "status", label: "Status" }, { key: "employmentDate", label: "Joined" },
      { key: "salary", label: "Basic salary", value: function (r) { return C.canSeeSalary() ? r.salary : "restricted"; } }
    ];
    C.download("benykyms-employees.csv", C.toCSV(empRows(), cols), "text/csv;charset=utf-8");
    C.toast("Employee register exported.");
  };

  // ---------------------------------------------------------------- employee drawer
  C.actions.empOpen = function (d, el, e) {
    if (e && e.target.closest("button")) return;
    S.view.employeeId = d.id;
    S.view.employeeTab = "overview";
    openEmployeeDrawer(d.id, "overview");
  };
  C.actions.empTab = function (d) {
    openEmployeeDrawer(d.id, d.tab);
  };
  C.actions.empToggleStatus = function (d) {
    var e = C.emp(d.id);
    if (!e) return;
    e.status = e.status === "Active" ? "On Leave" : "Active";
    C.persist(); C.render();
    openEmployeeDrawer(e.id, "overview");
    C.toast(e.fullName + " is now " + e.status + ".");
  };

  function openEmployeeDrawer(id, tab) {
    var e = C.emp(id);
    if (!e) return;
    var st = { Active: "green", "On Leave": "amber", Suspended: "red", Exited: "slate" }[e.status] || "slate";
    var tabs = [
      ["overview", "Overview"], ["attendance", "Attendance"], ["leave", "Leave"],
      ["payroll", "Payroll"], ["performance", "Performance"], ["work", "Work"]
    ];
    var body = "";

    if (tab === "overview") {
      var sup = C.emp(e.supervisorId);
      var reports = empRows().filter(function (x) { return x.supervisorId === e.id; });
      body = '<div class="detail-grid">' +
        detail("Employee number", e.number) + detail("Department", C.deptName(e.departmentId)) +
        detail("Position", e.position) + detail("Grade", e.grade) +
        detail("Branch", e.branch) + detail("Employment type", e.employmentType) +
        detail("Employed since", C.dateFmt(e.employmentDate)) +
        detail("Supervisor", sup ? sup.fullName : "—") +
        detail("Phone", e.phone) + detail("Email", e.email) +
        detail("National ID", e.nationalId) + detail("Home area", e.address) +
        detail("Emergency", (e.emergencyName || "—") + (e.emergencyPhone ? " · " + e.emergencyPhone : "")) +
        detail("Direct reports", String(reports.length)) +
        "</div>" +
        '<div class="section-title" style="margin-top:22px">Payroll</div>' +
        (C.canSeeSalary()
          ? '<div class="detail-grid">' + detail("Basic salary", C.money(e.salary)) +
            detail("House allowance", C.money(e.houseAllowance)) +
            detail("Transport", C.money(e.transportAllowance)) +
            detail("Gross monthly", C.money(C.employeeGross(e))) +
            detail("KRA PIN", e.kraPin) + detail("NSSF", e.nssfNo) + detail("SHIF", e.shifNo) +
            detail("Bank", (e.bankName || "—") + " · " + (e.bankAccount || "")) + "</div>"
          : '<div class="callout warn">' + C.icon("lock") + "<div>Salary and statutory details are restricted. Switch to Director, HR or Finance to view.</div></div>") +
        (e.jobDescription ? '<div class="section-title" style="margin-top:22px">Job description</div><div style="font-size:12.5px;color:var(--text-2);line-height:1.7">' + C.esc(e.jobDescription) + "</div>" : "") +
        (e.responsibilities ? '<div class="section-title" style="margin-top:18px">Assigned responsibilities</div><div style="font-size:12.5px;color:var(--text-2);line-height:1.7">' + C.esc(e.responsibilities) + "</div>" : "") +
        (reports.length ? '<div class="section-title" style="margin-top:18px">Direct reports</div><div class="row wrap" style="gap:6px">' +
          reports.map(function (r) { return '<span class="badge muted">' + C.esc(r.fullName) + "</span>"; }).join("") + "</div>" : "");
    } else if (tab === "attendance") {
      var att = attFor(e.id, mon());
      var recent = C.coll("attendance").filter(function (a) { return a.employeeId === e.id; })
        .sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 14);
      body = '<div class="kpi-grid" style="grid-template-columns:repeat(4,1fr)">' +
        mini("Present", att.present, "c-ok") + mini("Late", att.late, "c-yellow") +
        mini("Absent", att.absent, "c-danger") + mini("Leave", att.leave, "c-info") + "</div>" +
        '<div class="hint" style="margin:10px 0 16px">Attendance rate this month: <b style="color:var(--text)">' + C.pct(att.rate, 0) + "</b> · overtime " + att.overtime + " h</div>" +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Date</th><th>Status</th><th>In</th><th>Out</th><th class="num">Hours</th></tr></thead><tbody>' +
        (recent.length ? recent.map(function (a) {
          var cls = { Present: "green", Late: "amber", Absent: "red", Leave: "cyan", Suspended: "slate" }[a.status] || "slate";
          return "<tr><td>" + C.dateFmt(a.date) + '</td><td><span class="badge ' + cls + '">' + C.esc(a.status) +
            '</span></td><td class="mono tiny">' + (a.clockIn || "—") + '</td><td class="mono tiny">' + (a.clockOut || "—") +
            '</td><td class="num">' + (a.hours || 0) + "</td></tr>";
        }).join("") : '<tr><td colspan="5">' + C.ui.empty("calendar", "No attendance yet") + "</td></tr>") +
        "</tbody></table></div>";
    } else if (tab === "leave") {
      var reqs = C.coll("leaveRequests").filter(function (l) { return l.employeeId === e.id; })
        .sort(function (a, b) { return b.from.localeCompare(a.from); });
      var year = (S.meta.asOf || C.todayISO()).slice(0, 4);
      var annual = (e.leaveBalanceAnnual || 21) - leaveUsed(e.id, "Annual", year);
      var sick = (e.leaveBalanceSick || 10) - leaveUsed(e.id, "Sick", year);
      var comp = (e.leaveBalanceCompassionate || 3) - leaveUsed(e.id, "Compassionate", year);
      body = '<div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">' +
        mini("Annual left", annual, "c-ok") + mini("Sick left", sick, "c-warning") + mini("Compassionate", comp, "c-info") + "</div>" +
        '<div style="margin-top:16px" class="table-wrap"><table class="data"><thead><tr><th>Type</th><th>From</th><th>To</th><th class="num">Days</th><th>Status</th></tr></thead><tbody>' +
        (reqs.length ? reqs.map(function (l) {
          var cls = l.status === "Approved" ? "green" : l.status === "Pending" ? "amber" : "red";
          return "<tr><td>" + C.esc(l.type) + "</td><td>" + C.dateFmt(l.from) + "</td><td>" + C.dateFmt(l.to) +
            '</td><td class="num">' + l.days + '</td><td><span class="badge ' + cls + '">' + C.esc(l.status) + "</span></td></tr>";
        }).join("") : '<tr><td colspan="5">' + C.ui.empty("calendar", "No leave requests") + "</td></tr>") +
        "</tbody></table></div>";
    } else if (tab === "payroll") {
      var slips = C.coll("payslips").filter(function (p) { return p.employeeId === e.id; })
        .sort(function (a, b) { return b.month.localeCompare(a.month); });
      var own = (window.CLOUD_MODE && C.hr && C.hr.currentEmployee) ? (C.hr.currentEmployee() || {}).id === e.id : false;
      body = (C.canSeeSalary() || own)
        ? '<div class="table-wrap"><table class="data"><thead><tr><th>Month</th><th class="num">Gross</th><th class="num">PAYE</th><th class="num">NSSF</th><th class="num">SHIF</th><th class="num">Net</th><th></th></tr></thead><tbody>' +
          (slips.length ? slips.map(function (p) {
            return "<tr><td>" + C.monthLabel(p.month) + '</td><td class="num">' + C.money(p.gross) +
              '</td><td class="num">' + C.money(p.paye) + '</td><td class="num">' + C.money(p.nssf) +
              '</td><td class="num">' + C.money(p.shif) + '</td><td class="num" style="font-weight:600">' + C.money(p.net) +
              '</td><td class="actions"><button class="btn sm ghost" data-action="payslipOpen" data-id="' + p.id + '">View</button></td></tr>';
          }).join("") : '<tr><td colspan="7">' + C.ui.empty("wallet", "No payslips yet") + "</td></tr>") +
          "</tbody></table></div>"
        : '<div class="callout warn">' + C.icon("lock") + "<div>Payslips are private to each employee and to HR/Finance/Directors.</div></div>";
    } else if (tab === "performance") {
      var reviews = C.coll("reviews").filter(function (r) { return r.employeeId === e.id; });
      var kpis = C.coll("kpis").filter(function (k) { return k.employeeId === e.id; });
      body = reviews.map(function (r) {
        return '<div class="card" style="margin-bottom:12px"><div class="card-body">' +
          '<div class="row"><b style="font-size:13px">' + r.period + '</b><span class="spacer"></span>' +
          '<span class="badge ' + (r.rating === "EE" ? "green" : r.rating === "ME" ? "cyan" : "amber") + '">' + r.rating + "</span>" +
          '<span class="badge muted">' + C.esc(r.status) + "</span></div>" +
          '<div class="row" style="margin-top:10px;gap:12px;font-size:11.5px;color:var(--muted);flex-wrap:wrap">' +
          Object.keys(r.scores || {}).map(function (k) {
            return '<span>' + k + ' <b style="color:var(--text)">' + r.scores[k] + "/5</b></span>";
          }).join("") + "</div>" +
          '<div style="margin-top:8px;font-size:12.5px;color:var(--text-2)">' + C.esc(r.comments) + "</div>" +
          "</div></div>";
      }).join("") || C.ui.empty("trending", "No reviews yet");
      if (kpis.length) {
        body += '<div class="section-title" style="margin-top:18px">KPIs</div>' +
          '<div class="table-wrap"><table class="data"><thead><tr><th>KPI</th><th class="num">Target</th><th class="num">Actual</th><th>Status</th></tr></thead><tbody>' +
          kpis.map(function (k) {
            return "<tr><td>" + C.esc(k.name) + '</td><td class="num">' + k.target + " " + C.esc(k.unit) +
              '</td><td class="num">' + k.actual + " " + C.esc(k.unit) + '</td><td><span class="badge ' +
              (k.status === "On track" ? "green" : "amber") + '">' + C.esc(k.status) + "</span></td></tr>";
          }).join("") + "</tbody></table></div>";
      }
    } else if (tab === "work") {
      var tasks = C.coll("tasks").filter(function (t) { return t.assignedTo === e.id; });
      var open = tasks.filter(function (t) { return t.status !== "Completed" && t.status !== "Cancelled"; });
      var proj = C.coll("projects").filter(function (p) { return (p.teamIds || []).indexOf(e.id) !== -1; });
      body = '<div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">' +
        mini("Open tasks", open.length, "c-info") +
        mini("Overdue", open.filter(C.taskOverdue).length, "c-danger") +
        mini("Projects", proj.length, "c-ok") + "</div>" +
        '<div class="section-title" style="margin-top:18px">Current work</div>' +
        (open.length ? '<div class="stack" style="gap:7px">' + open.slice(0, 8).map(function (t) {
          return '<button class="row" data-action="taskOpen" data-id="' + t.id + '" style="width:100%;text-align:left;background:var(--surface-2);border:1px solid var(--border-soft);border-radius:9px;padding:9px 11px;cursor:pointer">' +
            '<span class="badge ' + (C.taskOverdue(t) ? "red" : "slate") + '" style="height:18px;font-size:10px">' + C.esc(t.status) + "</span>" +
            '<span class="truncate" style="font-size:12.5px;color:var(--text)">' + C.esc(t.title) + "</span>" +
            '<span class="spacer"></span><span class="tiny faint nowrap">' + C.dateShort(t.dueDate) + "</span></button>";
        }).join("") + "</div>" : '<div class="hint">No open tasks.</div>') +
        (proj.length ? '<div class="section-title" style="margin-top:18px">Projects</div><div class="row wrap" style="gap:6px">' +
          proj.map(function (p) { return '<span class="badge muted">' + C.esc(p.name) + "</span>"; }).join("") + "</div>" : "");
    }

    C.openLayer('<aside class="drawer" role="dialog" aria-modal="true" aria-label="Employee">' +
      '<div class="drawer-head">' +
        '<div style="width:46px;height:46px;border-radius:12px;background:linear-gradient(140deg,rgba(47,127,209,.25),rgba(167,139,250,.25));display:grid;place-items:center;font-weight:700;font-size:15px;flex:none">' +
        C.initials(e.fullName) + "</div>" +
        '<div style="min-width:0;flex:1"><div class="row" style="gap:6px;margin-bottom:5px;flex-wrap:wrap">' +
        '<span class="badge ' + st + '">' + C.esc(e.status) + '</span><span class="badge muted">' + C.esc(e.branch) +
        '</span><span class="badge slate">' + C.esc(e.number) + "</span></div>" +
        '<h2 class="truncate">' + C.esc(e.fullName) + "</h2>" +
        '<div class="sub">' + C.esc(e.position) + " · " + C.esc(C.deptName(e.departmentId)) + "</div></div>" +
        '<button class="icon-btn" data-action="closeLayer" aria-label="Close">' + C.icon("x") + "</button></div>" +
      '<div class="drawer-body">' +
        '<div class="segmented" style="margin-bottom:18px;flex-wrap:wrap">' + tabs.map(function (t) {
          return '<button class="' + (tab === t[0] ? "active" : "") + '" data-action="empTab" data-id="' + e.id + '" data-tab="' + t[0] + '">' + t[1] + "</button>";
        }).join("") + "</div>" + body +
      "</div>" +
      '<div class="drawer-foot">' +
        '<button class="btn sm" data-action="empToggleStatus" data-id="' + e.id + '">' +
          (e.status === "Active" ? "Set on leave" : "Set active") + "</button>" +
        '<div class="spacer"></div>' +
        '<button class="btn sm" data-action="empEdit" data-id="' + e.id + '">' + C.icon("edit") + "Edit</button>" +
        '<button class="btn primary sm" data-action="closeLayer">Done</button>' +
      "</div></aside>");
  }

  function detail(k, v) {
    return '<div class="detail"><span class="k">' + C.esc(k) + '</span><span class="v">' + C.esc(v === null || v === undefined || v === "" ? "—" : v) + "</span></div>";
  }
  function mini(label, value, tone) {
    return '<div class="kpi ' + (tone || "") + '" style="padding:12px"><div class="kpi-label">' + C.esc(label) +
      '</div><div class="kpi-value" style="font-size:20px">' + C.num(value) + "</div></div>";
  }

  // ================================================================ ORG CHART
  C.pages.org = {
    render: function () {
      var md = empRows().find(function (e) { return e.position === "Managing Director"; }) || empRows()[0];
      var gm = empRows().find(function (e) { return e.position === "General Manager"; });
      var depts = C.coll("departments");
      var total = activeEmps().length;

      var deptCards = depts.map(function (d) {
        var head = C.emp(d.headId);
        var staff = empRows().filter(function (e) { return e.departmentId === d.id && e.status !== "Exited"; });
        var positions = {};
        staff.forEach(function (e) { positions[e.position] = (positions[e.position] || 0) + 1; });
        return '<div class="card"><div class="card-head"><div style="min-width:0">' +
          '<h3 class="truncate">' + C.esc(d.name) + '</h3><p>' + staff.length + " staff · " + C.esc(d.code) + " · " + C.esc(d.branch) + "</p></div>" +
          '<div class="right"><span class="badge cyan">' + C.esc(d.costCentre) + "</span></div></div>" +
          '<div class="card-body">' +
          (head ? '<div class="row" style="gap:9px;padding:9px;border-radius:9px;background:var(--surface-2);margin-bottom:10px">' +
            '<span style="width:28px;height:28px;border-radius:7px;background:rgba(47,127,209,.18);display:grid;place-items:center;font-size:10px;font-weight:700;flex:none">' + C.initials(head.fullName) + "</span>" +
            '<span style="min-width:0"><span style="display:block;font-size:12.5px;font-weight:600" class="truncate">' + C.esc(head.fullName) + "</span>" +
            '<span class="tiny muted">Department head</span></span></div>' : "") +
          Object.keys(positions).map(function (p) {
            return '<div class="row" style="justify-content:space-between;font-size:12px;color:var(--muted);padding:4px 0">' +
              "<span>" + C.esc(p) + '</span><span class="badge muted" style="height:18px">' + positions[p] + "</span></div>";
          }).join("") +
          "</div></div>";
      }).join("");

      return '<div class="stack">' +
        '<div class="card"><div class="card-body" style="text-align:center">' +
          '<div class="hint" style="justify-content:center;margin-bottom:10px">' + C.icon("building") + "Reporting structure</div>" +
          '<div style="display:inline-flex;flex-direction:column;align-items:center;gap:8px">' +
          '<div class="row" style="gap:10px;padding:12px 16px;border:1px solid var(--border);border-radius:12px;background:var(--surface-2)">' +
          '<span style="width:34px;height:34px;border-radius:9px;background:linear-gradient(140deg,var(--cyan),var(--accent-2));color:#04121c;display:grid;place-items:center;font-weight:700;font-size:12px">' + C.initials(md.fullName) + "</span>" +
          '<span style="text-align:left"><b style="font-size:13px">' + C.esc(md.fullName) + "</b>" +
          '<span class="tiny muted" style="display:block">' + C.esc(md.position) + "</span></span></div>" +
          '<div style="width:1px;height:18px;background:var(--border)"></div>' +
          (gm ? '<div class="row" style="gap:10px;padding:10px 15px;border:1px solid var(--border-soft);border-radius:12px;background:var(--surface)">' +
            '<span style="width:30px;height:30px;border-radius:8px;background:rgba(167,139,250,.18);display:grid;place-items:center;font-weight:700;font-size:11px">' + C.initials(gm.fullName) + "</span>" +
            '<span style="text-align:left"><b style="font-size:12.5px">' + C.esc(gm.fullName) + "</b>" +
            '<span class="tiny muted" style="display:block">' + C.esc(gm.position) + "</span></span></div>" : "") +
          "</div>" +
          '<div class="hint" style="justify-content:center;margin-top:14px">' + C.num(depts.length) + " departments · " + C.num(total) + " active staff</div>" +
          "</div></div>" +
        '<div class="grid cols-3">' + deptCards + "</div>" +
        '<div class="callout">' + C.icon("layers") + "<div><b>One record, many modules.</b> Every department head here is the same employee record used by tasks, payroll, projects, assets and documents — no duplicate staff lists.</div></div>" +
        "</div>";
    }
  };

  // ================================================================ SHIFT ROSTER
  E.define({
    key: "shiftAssignments", collection: "shiftAssignments", title: "Shift roster", singular: "Shift assignment", page: false,
    idPrefix: "RST", titleField: "id",
    fields: [
      { key: "employeeId", label: "Employee", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; }, required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "shiftId", label: "Shift", type: "ref", ref: "shiftDefs", refDisplay: function (s) { return s.name + " · " + s.start + "–" + s.end; }, required: true },
      { key: "role", label: "Role on shift", type: "text" },
      { key: "note", label: "Note", type: "text" }
    ],
    defaultSort: "date"
  });

  // ================================================================ ATTENDANCE
  C.pages.attendance = {
    render: function () {
      var v = S.view.attendance;
      var date = v.date || (S.meta.asOf || C.todayISO());
      var tab = v.tab || "register";
      var deptFilter = v.dept || "";
      var branchFilter = v.branch || "";
      var staff = activeEmps().filter(function (e) {
        if (deptFilter && e.departmentId !== deptFilter) return false;
        if (branchFilter && e.branch !== branchFilter) return false;
        if (S.ui.branch !== "All" && e.branch !== S.ui.branch) return false;
        return true;
      }).sort(function (a, b) { return (a.fullName || "").localeCompare(b.fullName || ""); });

      var recs = {};
      C.coll("attendance").forEach(function (a) {
        if (a.date === date) recs[a.employeeId] = a;
      });

      var present = 0, late = 0, absent = 0, leave = 0, suspended = 0, noRecord = 0;
      staff.forEach(function (e) {
        var r = recs[e.id];
        if (!r) { noRecord++; return; }
        if (r.status === "Present") present++;
        else if (r.status === "Late") late++;
        else if (r.status === "Absent") absent++;
        else if (r.status === "Leave") leave++;
        else if (r.status === "Suspended") suspended++;
      });
      var rate = staff.length ? C.pctOf(present + late, staff.length) : 0;

      var header = '<div class="kpi-grid">' +
        '<div class="kpi c-ok"><div class="kpi-label">Attendance rate</div><div class="kpi-value">' + C.pct(rate, 0) + "</div>" +
          '<div class="kpi-foot">' + C.dateFmt(date) + "</div></div>" +
        '<div class="kpi c-info"><div class="kpi-label">Present</div><div class="kpi-value">' + C.num(present) + "</div><div class=\"kpi-foot\">" + late + " late</div></div>" +
        '<div class="kpi c-yellow"><div class="kpi-label">Absent</div><div class="kpi-value">' + C.num(absent) + "</div><div class=\"kpi-foot\">" + noRecord + " unmarked</div></div>" +
        '<div class="kpi c-magenta"><div class="kpi-label">On leave</div><div class="kpi-value">' + C.num(leave) + "</div><div class=\"kpi-foot\">" + suspended + " suspended</div></div>" +
        "</div>";

      var controls = '<div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
        '<div class="segmented"><button class="' + (tab === "register" ? "active" : "") + '" data-action="attTab" data-tab="register">Daily register</button>' +
        '<button class="' + (tab === "summary" ? "active" : "") + '" data-action="attTab" data-tab="summary">Month summary</button>' +
        '<button class="' + (tab === "roster" ? "active" : "") + '" data-action="attTab" data-tab="roster">Shift roster</button></div>' +
        (tab === "roster"
          ? '<input class="input" type="date" value="' + C.esc(date) + '" data-change="attDate" style="width:auto">' +
            '<span class="spacer"></span><button class="btn sm primary" data-action="shiftNew">' + C.icon("plus") + "Assign shift</button>"
          : '<input class="input" id="attDate" type="date" value="' + C.esc(date) + '" data-change="attDate" style="width:auto">' +
            '<select class="select" data-change="attDept">' + C.ui.options(C.coll("departments").map(function (d) { return { value: d.id, label: d.name }; }), deptFilter, "All departments") + "</select>" +
            '<select class="select" data-change="attBranch">' + C.ui.options(BRANCHES, branchFilter, "All branches") + "</select>" +
            '<span class="spacer"></span>' +
            '<button class="btn sm" data-action="attMarkAll" data-status="Present">Mark all present</button>' +
            '<button class="btn sm" data-action="attExport">' + C.icon("download") + "CSV</button>") +
        "</div>";

      var content;
      if (tab === "register") {
        content = '<div class="table-wrap" style="max-height:calc(100vh - 400px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Employee</th><th>Department</th><th>Status</th><th>Clock in</th><th>Clock out</th><th class=\"num\">Hours</th><th class=\"num\">Overtime</th><th>Note</th></tr></thead><tbody>" +
          (staff.length ? staff.map(function (e) {
            var r = recs[e.id];
            var status = r ? r.status : "Absent";
            var cls = { Present: "green", Late: "amber", Absent: "red", Leave: "cyan", Suspended: "slate" }[status] || "slate";
            return '<tr><td><div class="row" style="gap:8px"><span class="cell-main truncate" style="max-width:180px">' + C.esc(e.fullName) +
              '</span></div><div class="cell-sub mono">' + C.esc(e.number) + "</div></td>" +
              '<td class="tiny muted">' + C.esc(C.deptName(e.departmentId)) + "</td>" +
              '<td><select class="select" style="height:28px;font-size:11.5px;padding:0 24px 0 8px" data-change="attStatus" data-id="' + e.id + '">' +
              ["Present", "Late", "Absent", "Leave", "Suspended"].map(function (st) {
                return '<option' + (st === status ? " selected" : "") + ">" + st + "</option>";
              }).join("") + "</select></td>" +
              '<td><input class="input" type="time" style="height:28px;font-size:11.5px;width:104px;padding:0 6px" value="' + (r && r.clockIn ? r.clockIn : "") + '" data-change="attTime" data-id="' + e.id + '" data-field="clockIn"></td>' +
              '<td><input class="input" type="time" style="height:28px;font-size:11.5px;width:104px;padding:0 6px" value="' + (r && r.clockOut ? r.clockOut : "") + '" data-change="attTime" data-id="' + e.id + '" data-field="clockOut"></td>' +
              '<td class="num tiny">' + (r ? r.hours : "—") + "</td>" +
              '<td class="num tiny">' + (r ? r.overtime : "—") + "</td>" +
              '<td class="tiny muted truncate" style="max-width:140px">' + C.esc(r ? r.note : "no record") + "</td></tr>";
          }).join("") : '<tr><td colspan="8">' + C.ui.empty("calendar", "No staff in scope") + "</td></tr>") +
          "</tbody></table></div>";
      } else if (tab === "roster") {
        var startD = new Date(date + "T00:00:00");
        var days = [];
        for (var di = 0; di < 7; di++) days.push(new Date(startD.getTime() + di * 86400000).toISOString().slice(0, 10));
        var assignments = C.coll("shiftAssignments").filter(function (a) { return days.indexOf(a.date) !== -1; });
        var rowsHtml = "";
        days.forEach(function (d) {
          var list = assignments.filter(function (a) { return a.date === d; });
          rowsHtml += '<tr style="background:var(--surface-2)"><td colspan="4" style="font-size:11px;font-weight:650;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)">' +
            C.dateFmt(d) + (d === (S.meta.asOf || C.todayISO()) ? " · today" : "") + ' <span class="badge muted" style="margin-left:6px">' + list.length + " shifts</span></td></tr>";
          if (!list.length) {
            rowsHtml += '<tr><td colspan="4" class="tiny faint" style="padding-left:18px">No shifts rostered</td></tr>';
            return;
          }
          list.sort(function (a, b) { return String(a.shiftId).localeCompare(String(b.shiftId)); }).forEach(function (a) {
            var shf = C.byId("shiftDefs", a.shiftId) || {};
            rowsHtml += "<tr><td>" + C.esc(C.empName(a.employeeId)) + '</td><td><span class="badge cyan">' + C.esc(shf.name || "—") +
              '</span></td><td class="tiny mono">' + C.esc((shf.start || "") + "–" + (shf.end || "")) +
              '</td><td class="tiny muted">' + C.esc(a.role || (C.emp(a.employeeId) || {}).position || "—") + "</td></tr>";
          });
        });
        content = '<div class="table-wrap" style="max-height:calc(100vh - 400px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Employee</th><th>Shift</th><th>Hours</th><th>Role</th></tr></thead><tbody>" +
          (assignments.length ? rowsHtml : '<tr><td colspan="4">' + C.ui.empty("calendar", "No shifts rostered this week", "Use “Assign shift” to build the roster.") + "</td></tr>") +
          "</tbody></table></div>" +
          '<div class="pagination"><span>' + assignments.length + " assignments across 7 days · " + C.num(C.uniq(assignments.map(function (a) { return a.employeeId; })).length) + " staff rostered</span></div>";
      } else {
        var month = date.slice(0, 7);
        content = '<div class="table-wrap" style="max-height:calc(100vh - 400px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Employee</th><th class=\"num\">Present</th><th class=\"num\">Late</th><th class=\"num\">Absent</th><th class=\"num\">Leave</th>" +
          "<th class=\"num\">Hours</th><th class=\"num\">Overtime</th><th class=\"num\">Rate</th></tr></thead><tbody>" +
          (staff.length ? staff.map(function (e) {
            var a = attFor(e.id, month);
            return "<tr><td><span class=\"cell-main\">" + C.esc(e.fullName) + '</span><div class="cell-sub">' + C.esc(e.position) + "</div></td>" +
              '<td class="num">' + a.present + '</td><td class="num">' + a.late + '</td><td class="num">' + a.absent +
              '</td><td class="num">' + a.leave + '</td><td class="num">' + Math.round(a.hours) +
              '</td><td class="num">' + Math.round(a.overtime) + "</td>" +
              '<td class="num"><span class="badge ' + (a.rate >= 95 ? "green" : a.rate >= 85 ? "amber" : "red") + '">' + C.pct(a.rate, 0) + "</span></td></tr>";
          }).join("") : '<tr><td colspan="8">' + C.ui.empty("calendar", "No staff in scope") + "</td></tr>") +
          "</tbody></table></div>";
      }

      return '<div class="stack">' + header +
        '<div class="card">' + controls + content +
        '<div class="pagination"><span>Status changes save immediately and flow into payroll days worked.</span></div>' +
        "</div></div>";
    }
  };

  C.actions.attTab = function (d) { S.view.attendance.tab = d.tab; C.render(); };
  C.actions.shiftNew = function () {
    var date = S.view.attendance.date || (S.meta.asOf || C.todayISO());
    E.openModal(E.entities.shiftAssignments, null, {
      date: date,
      shiftId: (C.coll("shiftDefs")[0] || {}).id || ""
    });
  };
  C.changes.attDate = function (d, el) { S.view.attendance.date = el.value; C.render(); };
  C.changes.attDept = function (d, el) { S.view.attendance.dept = el.value; C.render(); };
  C.changes.attBranch = function (d, el) { S.view.attendance.branch = el.value; C.render(); };

  function upsertAttendance(empId, date) {
    var rec = C.coll("attendance").find(function (a) { return a.employeeId === empId && a.date === date; });
    if (!rec) {
      rec = {
        id: C.nextId("ATT", C.coll("attendance")),
        employeeId: empId, date: date, status: "Present",
        clockIn: "08:00", clockOut: "17:00", hours: 9, overtime: 1, note: ""
      };
      C.coll("attendance").push(rec);
    }
    return rec;
  }

  C.changes.attStatus = function (d, el) {
    var date = S.view.attendance.date || (S.meta.asOf || C.todayISO());
    var rec = upsertAttendance(d.id, date);
    rec.status = el.value;
    if (["Absent", "Leave", "Suspended"].indexOf(rec.status) !== -1) {
      rec.clockIn = ""; rec.clockOut = ""; rec.hours = 0; rec.overtime = 0;
    } else if (!rec.clockIn) {
      rec.clockIn = "08:00"; rec.clockOut = "17:00"; rec.hours = 9; rec.overtime = 1;
    }
    C.persist(); C.render();
    C.toast(C.empName(d.id) + " · " + rec.status);
  };

  C.changes.attTime = function (d, el) {
    var date = S.view.attendance.date || (S.meta.asOf || C.todayISO());
    var rec = upsertAttendance(d.id, date);
    rec[d.field] = el.value;
    if (rec.clockIn && rec.clockOut) {
      var a = rec.clockIn.split(":"), b = rec.clockOut.split(":");
      var h = (Number(b[0]) + Number(b[1]) / 60) - (Number(a[0]) + Number(a[1]) / 60);
      rec.hours = Math.round(h * 100) / 100;
      rec.overtime = Math.round(Math.max(0, rec.hours - 8) * 100) / 100;
    }
    C.persist();
  };

  C.actions.attMarkAll = function (d) {
    var date = S.view.attendance.date || (S.meta.asOf || C.todayISO());
    var staff = activeEmps().filter(function (e) {
      if (S.ui.branch !== "All" && e.branch !== S.ui.branch) return false;
      if (S.view.attendance.dept && e.departmentId !== S.view.attendance.dept) return false;
      return true;
    });
    staff.forEach(function (e) {
      var rec = upsertAttendance(e.id, date);
      if (rec.status === "Absent" && !rec.note) { rec.status = "Present"; rec.clockIn = "08:00"; rec.clockOut = "17:00"; rec.hours = 9; rec.overtime = 1; }
    });
    C.persist(); C.render();
    C.toast("Marked " + staff.length + " staff present.");
  };

  C.actions.attExport = function () {
    var date = S.view.attendance.date || (S.meta.asOf || C.todayISO());
    var rows = C.coll("attendance").filter(function (a) { return a.date === date; });
    var cols = [
      { key: "employeeId", label: "Employee", value: function (r) { return C.empName(r.employeeId); } },
      { key: "date", label: "Date" }, { key: "status", label: "Status" },
      { key: "clockIn", label: "In" }, { key: "clockOut", label: "Out" },
      { key: "hours", label: "Hours" }, { key: "overtime", label: "Overtime" }
    ];
    C.download("attendance-" + date + ".csv", C.toCSV(rows, cols), "text/csv;charset=utf-8");
    C.toast("Attendance exported.");
  };

  // ================================================================ LEAVE
  C.pages.leave = {
    render: function () {
      var v = S.view.leave;
      var all = C.coll("leaveRequests").slice();
      var tab = v.tab || "Pending";
      var rows = all.filter(function (l) { return tab === "All" || l.status === tab; });
      if (v.q) {
        var q = v.q.toLowerCase();
        rows = rows.filter(function (l) { return (C.empName(l.employeeId) + " " + l.reason + " " + l.type).toLowerCase().indexOf(q) !== -1; });
      }
      rows.sort(function (a, b) { return (b.from || "").localeCompare(a.from || ""); });
      var today = S.meta.asOf || C.todayISO();
      var onLeaveToday = all.filter(function (l) { return l.status === "Approved" && l.from <= today && l.to >= today; });
      var thisMonth = all.filter(function (l) { return l.from.slice(0, 7) === mon() && l.status === "Approved"; });

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi c-yellow"><div class="kpi-label">Pending requests</div><div class="kpi-value">' +
            C.num(all.filter(function (l) { return l.status === "Pending"; }).length) + "</div><div class=\"kpi-foot\">waiting for a decision</div></div>" +
          '<div class="kpi c-cyan"><div class="kpi-label">On leave today</div><div class="kpi-value">' + C.num(onLeaveToday.length) +
            "</div><div class=\"kpi-foot\">" + onLeaveToday.slice(0, 2).map(function (l) { return C.empName(l.employeeId); }).join(", ") + "</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Approved this month</div><div class="kpi-value">' +
            C.num(C.sum(thisMonth, function (l) { return l.days; })) + " d</div><div class=\"kpi-foot\">" + thisMonth.length + " requests</div></div>" +
          '<div class="kpi"><div class="kpi-label">Days requested</div><div class="kpi-value">' +
            C.num(C.sum(all, function (l) { return l.days; })) + "</div><div class=\"kpi-foot\">all time</div></div>" +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<div class="segmented">' + ["Pending", "Approved", "Rejected", "Cancelled", "All"].map(function (t) {
            return '<button class="' + (tab === t ? "active" : "") + '" data-action="leaveTab" data-tab="' + t + '">' + t + "</button>";
          }).join("") + "</div>" +
          '<input class="input search" id="leaveSearch" data-input="leaveSearch" placeholder="Search staff or reason…" value="' + C.esc(v.q || "") + '">' +
          '<span class="spacer"></span>' +
          '<span class="filter-count"><b>' + rows.length + "</b> requests</span>" +
          '<button class="btn sm primary" data-action="leaveNew">' + C.icon("plus") + "Request</button>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 400px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Employee</th><th>Type</th><th>From</th><th>To</th><th class=\"num\">Days</th><th>Reason</th><th>Status</th><th class=\"num\">Actions</th></tr></thead><tbody>" +
        (rows.length ? rows.map(function (l) {
          var cls = l.status === "Approved" ? "green" : l.status === "Pending" ? "amber" : "red";
          return "<tr><td><span class=\"cell-main\">" + C.esc(C.empName(l.employeeId)) + "</span>" +
            '<div class="cell-sub">' + C.esc(C.deptName((C.emp(l.employeeId) || {}).departmentId)) + "</div></td>" +
            "<td>" + C.esc(l.type) + "</td><td class=\"tiny nowrap\">" + C.dateFmt(l.from) +
            "</td><td class=\"tiny nowrap\">" + C.dateFmt(l.to) + '</td><td class="num">' + l.days + "</td>" +
            '<td class="tiny muted truncate" style="max-width:190px">' + C.esc(l.reason) + "</td>" +
            '<td><span class="badge ' + cls + '">' + C.esc(l.status) + "</span></td>" +
            '<td class="actions">' + (l.status === "Pending"
              ? '<button class="btn sm" data-action="leaveApprove" data-id="' + l.id + '">Approve</button>' +
                '<button class="btn sm ghost" data-action="leaveReject" data-id="' + l.id + '">Reject</button>' +
                '<button class="btn sm ghost" data-action="leaveCancel" data-id="' + l.id + '">Withdraw</button>'
              : (l.status === "Approved"
                ? '<button class="btn sm ghost" data-action="leaveCancel" data-id="' + l.id + '">Cancel</button>' +
                  '<button class="btn sm ghost" data-action="leaveReset" data-id="' + l.id + '">Reopen</button>'
                : '<button class="btn sm ghost" data-action="leaveReset" data-id="' + l.id + '">Reopen</button>')) + "</td></tr>";
        }).join("") : '<tr><td colspan="8">' + C.ui.empty("calendar", "No requests", "Leave requests will appear here.") + "</td></tr>") +
        "</tbody></table></div></div>" +
        '<div class="callout">' + C.icon("sparkles") + "<div><b>Integrated.</b> Approved leave automatically shows as “Leave” in the attendance register, and attendance days feed the payroll run.</div></div>" +
        "</div>";
    }
  };

  C.actions.leaveTab = function (d) { S.view.leave.tab = d.tab; C.render(); };
  C.inputs.leaveSearch = C.debounce(function (d, el) { S.view.leave.q = el.value; C.render(); }, 170);

  E.define({
    key: "leaveRequests", collection: "leaveRequests", title: "Leave requests", singular: "Leave request", page: false,
    idPrefix: "LV", titleField: "id",
    fields: [
      { key: "employeeId", label: "Employee", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; }, required: true },
      { key: "type", label: "Type", type: "select", options: ["Annual", "Sick", "Compassionate", "Study", "Maternity", "Paternity"], required: true },
      { key: "from", label: "From", type: "date", required: true },
      { key: "to", label: "To", type: "date", required: true },
      { key: "days", label: "Days", type: "number", required: true },
      { key: "reason", label: "Reason", type: "text", full: true },
      { key: "status", label: "Status", type: "select", options: ["Pending", "Approved", "Rejected", "Cancelled"], badge: { Pending: "amber", Approved: "green", Rejected: "red", Cancelled: "slate" } },
      { key: "handover", label: "Handover notes", type: "textarea" }
    ],
    defaultSort: "from"
  });

  C.actions.leaveNew = function () {
    E.openModal(E.entities.leaveRequests, null, { status: "Pending", days: 1, from: C.todayISO(), to: C.todayISO() });
  };
  C.actions.leaveApprove = function (d) {
    var l = C.byId("leaveRequests", d.id);
    if (!l) return;
    l.status = "Approved";
    l.decidedAt = C.todayISO();
    var e = C.emp(l.employeeId);
    l.approverId = (e && e.supervisorId) || "";
    C.persist(); C.render();
    C.toast("Leave approved for " + C.empName(l.employeeId) + ".");
  };
  C.actions.leaveReject = function (d) {
    var l = C.byId("leaveRequests", d.id);
    if (!l) return;
    l.status = "Rejected";
    l.decidedAt = C.todayISO();
    C.persist(); C.render();
    C.toast("Leave rejected.");
  };
  C.actions.leaveCancel = function (d) {
    var l = C.byId("leaveRequests", d.id);
    if (!l) return;
    C.ui.confirm({
      title: "Cancel this leave request?",
      text: "The request will be marked Cancelled. It stays in the register for audit.",
      confirmLabel: "Cancel request",
      onConfirm: function () {
        l.status = "Cancelled";
        l.cancelledAt = C.todayISO();
        l.decidedAt = C.todayISO();
        C.persist(); C.render();
        C.toast("Leave request cancelled.");
      }
    });
  };
  C.actions.leaveReset = function (d) {
    var l = C.byId("leaveRequests", d.id);
    if (!l) return;
    l.status = "Pending";
    l.decidedAt = null;
    C.persist(); C.render();
  };

  // ================================================================ PAYROLL
  C.pages.payroll = {
    render: function () {
      if (!C.canSeeSalary()) {
        return '<div class="card"><div class="card-body">' +
          C.ui.empty("lock", "Payroll is restricted", "Switch to Director, HR Manager or Finance to view payroll.") + "</div></div>";
      }
      var runs = C.coll("payrollRuns").slice().sort(function (a, b) { return b.month.localeCompare(a.month); });
      var v = S.view.payroll;
      var run = runs.find(function (r) { return r.id === v.runId; }) || runs[0];
      if (!run) {
        return '<div class="card"><div class="card-body">' + C.ui.empty("wallet", "No payroll runs yet", "Generate a run from the employee register.") +
          '<div style="text-align:center;margin-top:12px"><button class="btn primary" data-action="payrollNew">' + C.icon("plus") + "Generate run</button></div></div></div>";
      }
      var slips = C.coll("payslips").filter(function (s) { return s.runId === run.id; });
      if (v.q) {
        var q = v.q.toLowerCase();
        slips = slips.filter(function (s) { return (C.empName(s.employeeId) + " " + (C.emp(s.employeeId) || {}).number).toLowerCase().indexOf(q) !== -1; });
      }
      slips.sort(function (a, b) { return C.empName(a.employeeId).localeCompare(C.empName(b.employeeId)); });
      var t = run.totals;
      var employerCost = t.gross + (t.housing || 0);
      var statusCls = run.status === "Paid" ? "green" : run.status === "Approved" ? "cyan" : "amber";

      return '<div class="stack">' +
        '<div class="row wrap">' +
          '<div class="segmented">' + runs.map(function (r) {
            return '<button class="' + (r.id === run.id ? "active" : "") + '" data-action="payrollSelect" data-id="' + r.id + '">' +
              C.monthLabel(r.month) + (r.status === "Draft" ? " · draft" : "") + "</button>";
          }).join("") + "</div>" +
          '<span class="spacer"></span>' +
          (run.status === "Draft" ? '<button class="btn sm" data-action="payrollApprove" data-id="' + run.id + '">' + C.icon("check") + "Approve run</button>" : "") +
          (run.status === "Approved" ? '<button class="btn sm primary" data-action="payrollPay" data-id="' + run.id + '">' + C.icon("wallet") + "Mark paid</button>" : "") +
          (run.status !== "Draft" && C.fin && !C.fin.journal().some(function (j) { return j.source === "payroll" && j.sourceId === run.id; })
            ? '<button class="btn sm" data-action="finPostPayroll" data-id="' + run.id + '">Post to ledger</button>' : "") +
          (C.fin && C.fin.journal().some(function (j) { return j.source === "payroll" && j.sourceId === run.id; })
            ? '<span class="badge green">In ledger</span>' : "") +
          '<button class="btn sm" data-action="payrollBank" data-id="' + run.id + '">' + C.icon("download") + "Bank file</button>" +
          '<button class="btn sm primary" data-action="payrollNew">' + C.icon("plus") + "New run</button>" +
        "</div>" +

        '<div class="kpi-grid">' +
          '<div class="kpi c-info"><div class="kpi-label">Gross payroll</div><div class="kpi-value" style="font-size:22px">' + C.money(t.gross) +
            '</div><div class="kpi-foot">' + C.num(slips.length) + " employees</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Net pay</div><div class="kpi-value" style="font-size:22px">' + C.money(t.net) +
            '</div><div class="kpi-foot">take-home total</div></div>' +
          '<div class="kpi c-yellow"><div class="kpi-label">PAYE</div><div class="kpi-value" style="font-size:22px">' + C.money(t.paye) +
            '</div><div class="kpi-foot">NSSF ' + C.money(t.nssf, true) + " · SHIF " + C.money(t.shif, true) + "</div></div>" +
          '<div class="kpi c-magenta"><div class="kpi-label">Employer cost</div><div class="kpi-value" style="font-size:22px">' + C.money(employerCost) +
            '</div><div class="kpi-foot">gross + housing levy</div></div>' +
        "</div>" +

        '<div class="card"><div class="card-head"><div><h3>' + C.monthLabel(run.month) + " payslips</h3>" +
          "<p>" + C.esc(run.status) + " · generated " + C.dateFmt(run.generatedAt) +
          (run.approvedBy ? " · approved by " + C.esc(C.empName(run.approvedBy)) : "") + "</p></div>" +
          '<div class="right"><span class="badge ' + statusCls + '">' + C.esc(run.status) + "</span>" +
          '<input class="input search" id="paySearch" data-input="paySearch" placeholder="Find employee…" value="' + C.esc(v.q || "") + '" style="width:180px;height:30px"></div></div>' +
          '<div class="table-wrap" style="max-height:calc(100vh - 470px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Employee</th><th class=\"num\">Basic</th><th class=\"num\">Allowances</th><th class=\"num\">Gross</th>" +
          "<th class=\"num\">PAYE</th><th class=\"num\">NSSF</th><th class=\"num\">SHIF</th><th class=\"num\">Housing</th><th class=\"num\">Net</th><th></th></tr></thead><tbody>" +
          (slips.length ? slips.map(function (s) {
            var e = C.emp(s.employeeId) || {};
            return '<tr class="clickable" data-action="payslipOpen" data-id="' + s.id + '"><td><span class="cell-main">' + C.esc(e.fullName || "—") +
              '</span><div class="cell-sub mono">' + C.esc(e.number || "") + " · " + C.esc(e.position || "") + "</div></td>" +
              '<td class="num">' + C.money(s.basic) + '</td><td class="num">' + C.money((s.houseAllowance || 0) + (s.transportAllowance || 0)) +
              '</td><td class="num">' + C.money(s.gross) + '</td><td class="num">' + C.money(s.paye) +
              '</td><td class="num">' + C.money(s.nssf) + '</td><td class="num">' + C.money(s.shif) +
              '</td><td class="num">' + C.money(s.housing) + '</td><td class="num" style="font-weight:650">' + C.money(s.net) +
              '</td><td class="actions"><button class="btn sm ghost" data-action="payslipOpen" data-id="' + s.id + '">Payslip</button></td></tr>';
          }).join("") : '<tr><td colspan="10">' + C.ui.empty("wallet", "No payslips in this run") + "</td></tr>") +
          "</tbody></table></div>" +
          '<div class="pagination"><span>Statutory rates: NSSF 6% (max KSh4,320) · SHIF 2.75% · Housing 1.5% · PAYE bands with KSh2,400 relief.</span></div>' +
        "</div>" +

        '<div class="card"><div class="card-head"><div><h3>Statutory summary · ' + C.monthLabel(run.month) + "</h3>" +
          "<p>Amounts due to KRA, NSSF and SHIF for this run</p></div>" +
          '<div class="right"><button class="btn sm" data-action="payrollStatutory" data-id="' + run.id + '">' +
          C.icon("download") + "Export schedule</button></div></div>" +
          '<div class="card-body"><div class="grid cols-4" style="gap:12px">' +
            [["PAYE (KRA)", t.paye, "income tax"], ["NSSF", t.nssf, "pension"], ["SHIF", t.shif, "health"], ["Housing levy", t.housing, "affordable housing"]]
              .map(function (x) {
                return '<div><div class="tiny faint" style="text-transform:uppercase;letter-spacing:.07em">' + x[0] + "</div>" +
                  '<div style="font-size:17px;font-weight:650;font-variant-numeric:tabular-nums">' + C.money(x[1]) + "</div>" +
                  '<div class="tiny faint">' + x[2] + "</div></div>";
              }).join("") +
          "</div>" +
          '<div class="row" style="margin-top:14px;justify-content:space-between;font-size:12.5px">' +
            '<span class="muted">Total statutory remittance</span><b>' + C.money(t.paye + t.nssf + t.shif + t.housing) + "</b></div>" +
          '<div class="row" style="margin-top:4px;justify-content:space-between;font-size:12.5px">' +
            '<span class="muted">Employer housing levy (1.5%)</span><b>' + C.money(Math.round((t.gross * 0.015) / 5) * 5) + "</b></div>" +
          "</div></div>" +

        '<div class="callout">' + C.icon("lock") + "<div><b>Restricted data.</b> Salary, bank and statutory records are visible only to Director, HR and Finance roles. Switch role in the sidebar to test the gate.</div></div>" +
        "</div>";
    }
  };

  C.inputs.paySearch = C.debounce(function (d, el) { S.view.payroll.q = el.value; C.render(); }, 170);
  C.actions.payrollSelect = function (d) { S.view.payroll.runId = d.id; S.view.payroll.q = ""; C.render(); };

  function recalcRun(run) {
    var slips = C.coll("payslips").filter(function (s) { return s.runId === run.id; });
    var totals = { gross: 0, paye: 0, nssf: 0, shif: 0, housing: 0, net: 0, employerCost: 0 };
    slips.forEach(function (s) {
      totals.gross += s.gross; totals.paye += s.paye; totals.nssf += s.nssf;
      totals.shif += s.shif; totals.housing += s.housing; totals.net += s.net;
      totals.employerCost += s.gross + Math.round((s.gross * 0.015) / 5) * 5;
    });
    run.totals = totals;
    run.employeeCount = slips.length;
  }

  C.actions.payrollNew = function () {
    C.openLayer('<div class="modal" role="dialog" aria-modal="true" aria-label="Generate payroll">' +
      '<div class="modal-head"><div><h2>Generate payroll run</h2><p>Payslips are built from each employee\'s salary and the attendance register.</p></div>' +
      '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<form data-form="payrollRunForm">' +
        '<div class="modal-body">' +
          '<div class="field"><span>Payroll month</span><input class="input" type="month" name="month" value="' + mon() + '" required autofocus></div>' +
          '<div class="callout" style="margin-top:14px">' + C.icon("sparkles") +
            "<div>Gross is basic + house + transport allowances. NSSF, SHIF, housing levy and PAYE are computed automatically.</div></div>" +
        "</div>" +
        '<div class="modal-foot"><button type="button" class="btn" data-action="closeLayer">Cancel</button>' +
        '<button type="submit" class="btn primary">Generate</button></div>' +
      "</form></div>");
  };

  C.forms.payrollRunForm = function (d, form) {
    var month = new FormData(form).get("month");
    if (!month) { C.toast("Choose a month.", "error"); return; }
    if (C.coll("payrollRuns").some(function (r) { return r.month === month; })) {
      C.toast("A run already exists for " + C.monthLabel(month) + ".", "error");
      return;
    }
    var runId = "PR-" + String(month).replace("-", "");
    var slips = [];
    empRows().forEach(function (e) {
      if (e.status === "Exited") return;
      if (e.employmentDate && e.employmentDate > month + "-31") return;
      var gross = C.employeeGross(e);
      if (!gross) return;
      var calc = C.statutory(gross);
      var days = C.coll("attendance").filter(function (a) {
        return a.employeeId === e.id && a.date.slice(0, 7) === month && (a.status === "Present" || a.status === "Late");
      }).length;
      slips.push({
        id: C.nextId("PS", C.coll("payslips")),
        runId: runId, employeeId: e.id, month: month,
        basic: e.salary, houseAllowance: e.houseAllowance, transportAllowance: e.transportAllowance,
        gross: calc.gross, paye: calc.paye, nssf: calc.nssf, shif: calc.shif,
        housing: calc.housing, otherDeductions: 0, net: calc.net,
        daysWorked: days, status: "Draft"
      });
    });
    if (!slips.length) { C.toast("No employees with salary data for that month.", "error"); return; }
    C.coll("payslips").push.apply(C.coll("payslips"), slips);
    var run = {
      id: runId, month: month, status: "Draft", generatedAt: C.todayISO(),
      approvedBy: null, paidAt: null, employeeCount: slips.length,
      totals: {}, notes: "Generated in the CRM from salary and attendance records."
    };
    recalcRun(run);
    C.coll("payrollRuns").push(run);
    S.view.payroll.runId = runId;
    C.persist(); C.closeLayer(); C.render();
    C.toast("Payroll generated for " + C.monthLabel(month) + " · " + slips.length + " payslips.");
  };

  C.actions.payrollApprove = function (d) {
    var run = C.byId("payrollRuns", d.id);
    if (!run) return;
    run.status = "Approved";
    run.approvedBy = (C.coll("employees").find(function (e) { return e.position === "Finance Manager"; }) || {}).id || "";
    C.coll("payslips").forEach(function (s) { if (s.runId === run.id) s.status = "Approved"; });
    C.persist(); C.render();
    C.toast("Payroll approved for " + C.monthLabel(run.month) + ".");
  };

  C.actions.payrollPay = function (d) {
    var run = C.byId("payrollRuns", d.id);
    if (!run) return;
    run.status = "Paid";
    run.paidAt = C.todayISO();
    C.coll("payslips").forEach(function (s) { if (s.runId === run.id) s.status = "Paid"; });
    // settle the net pay liability in the ledger when payroll was already posted
    if (C.fin && C.fin.journal().some(function (j) { return j.source === "payroll" && j.sourceId === run.id; })) {
      var already = C.fin.journal().some(function (j) { return j.source === "payroll-payment" && j.sourceId === run.id; });
      if (!already) {
        var t = run.totals;
        var net = t.gross - t.paye - t.nssf - t.shif - t.housing;
        try {
          C.fin.postJE({
            date: C.todayISO(), memo: "Payroll payment · " + C.monthLabel(run.month),
            source: "payroll-payment", sourceId: run.id,
            lines: [
              { accountId: C.fin.accByCode("2240").id, debit: net, description: "Net pay settled" },
              { accountId: C.fin.accByCode("1010").id, credit: net, description: "Payroll bank transfer" }
            ]
          });
        } catch (e) { console.warn("payroll payment posting failed", e); }
      }
    }
    C.persist(); C.render();
    C.toast("Payroll marked paid.");
  };

  C.actions.payrollBank = function (d) {
    var run = C.byId("payrollRuns", d.id);
    if (!run) return;
    var rows = C.coll("payslips").filter(function (s) { return s.runId === run.id; }).map(function (s) {
      var e = C.emp(s.employeeId) || {};
      return Object.assign({}, s, { name: e.fullName, number: e.number, bank: e.bankName, account: e.bankAccount });
    });
    var cols = [
      { key: "number", label: "Employee no" }, { key: "name", label: "Name" },
      { key: "bank", label: "Bank" }, { key: "account", label: "Account" },
      { key: "net", label: "Net pay" }, { key: "month", label: "Month" }
    ];
    C.download("benykyms-bank-file-" + run.month + ".csv", C.toCSV(rows, cols), "text/csv;charset=utf-8");
    C.toast("Bank file exported for " + C.monthLabel(run.month) + ".");
  };

  C.actions.payrollStatutory = function (d) {
    var run = C.byId("payrollRuns", d.id);
    if (!run) return;
    var rows = C.coll("payslips").filter(function (s) { return s.runId === run.id; }).map(function (s) {
      var e = C.emp(s.employeeId) || {};
      return Object.assign({}, s, {
        name: e.fullName, number: e.number, kraPin: e.kraPin, nssfNo: e.nssfNo, shifNo: e.shifNo
      });
    });
    var cols = [
      { key: "number", label: "Employee no" }, { key: "name", label: "Name" },
      { key: "kraPin", label: "KRA PIN" }, { key: "nssfNo", label: "NSSF no" }, { key: "shifNo", label: "SHIF no" },
      { key: "gross", label: "Gross" }, { key: "paye", label: "PAYE" }, { key: "nssf", label: "NSSF" },
      { key: "shif", label: "SHIF" }, { key: "housing", label: "Housing" }, { key: "net", label: "Net" }
    ];
    C.download("benykyms-statutory-" + run.month + ".csv", C.toCSV(rows, cols), "text/csv;charset=utf-8");
    C.toast("Statutory schedule exported.");
  };

  C.actions.payslipOpen = function (d) {
    var slip = C.byId("payslips", d.id);
    if (!slip) return;
    var me = (window.CLOUD_MODE && C.hr && C.hr.currentEmployee) ? C.hr.currentEmployee() : null;
    if (window.CLOUD_MODE && !C.canSeeSalary() && (!me || slip.employeeId !== me.id)) {
      C.toast("You can only open your own payslip.", "error"); return;
    }
    var e = C.emp(slip.employeeId) || {};
    var rows = [
      ["Basic salary", slip.basic], ["House allowance", slip.houseAllowance], ["Transport allowance", slip.transportAllowance]
    ];
    var ded = [["PAYE", slip.paye], ["NSSF", slip.nssf], ["SHIF", slip.shif], ["Housing levy", slip.housing], ["Other", slip.otherDeductions]];
    C.openLayer('<div class="modal" role="dialog" aria-modal="true" aria-label="Payslip">' +
      '<div class="modal-head"><div><h2>Payslip · ' + C.monthLabel(slip.month) + "</h2><p>" + C.esc(e.fullName) + " · " + C.esc(e.number) + "</p></div>" +
      '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body" id="payslipBody">' +
        '<div class="row" style="justify-content:space-between;align-items:flex-start;margin-bottom:16px">' +
          '<div class="row" style="gap:12px;align-items:center">' +
            '<img src="' + (window.BENYKYMS_LOGO || "assets/logo.png") + '" alt="" width="52" height="52" style="width:52px;height:52px;border-radius:50%;flex:none">' +
            '<div><div style="font-weight:700;font-size:14px">Benykyms Printers Ltd</div>' +
            '<div class="tiny muted">Thika · Muranga · KRA PIN P000000000X</div></div></div>' +
          '<div style="text-align:right"><div class="tiny faint">NET PAY</div>' +
          '<div style="font-size:24px;font-weight:700;letter-spacing:-.03em">' + C.money(slip.net) + "</div></div></div>" +
        '<table class="data" style="font-size:12.5px"><thead><tr><th>Earnings</th><th class="num">KSh</th></tr></thead><tbody>' +
        rows.map(function (r) { return "<tr><td>" + r[0] + '</td><td class="num">' + C.money(r[1]) + "</td></tr>"; }).join("") +
        '<tr><td style="font-weight:600">Gross pay</td><td class="num" style="font-weight:700">' + C.money(slip.gross) + "</td></tr>" +
        "</tbody></table>" +
        '<table class="data" style="font-size:12.5px;margin-top:14px"><thead><tr><th>Deductions</th><th class="num">KSh</th></tr></thead><tbody>' +
        ded.map(function (r) { return "<tr><td>" + r[0] + '</td><td class="num">' + C.money(r[1]) + "</td></tr>"; }).join("") +
        '<tr><td style="font-weight:600">Total deductions</td><td class="num" style="font-weight:700">' +
        C.money(slip.paye + slip.nssf + slip.shif + slip.housing + (slip.otherDeductions || 0)) + "</td></tr></tbody></table>" +
        '<div class="row" style="margin-top:16px;justify-content:space-between;font-size:12px;color:var(--muted)">' +
          "<span>Days worked: <b>" + (slip.daysWorked || 0) + "</b></span>" +
          '<span class="badge ' + (slip.status === "Paid" ? "green" : slip.status === "Approved" ? "cyan" : "amber") + '">' + C.esc(slip.status) + "</span>" +
        "</div>" +
      "</div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Close</button>' +
      '<button class="btn primary" data-action="payslipPrint">' + C.icon("receipt") + "Print</button></div>" +
      "</div>");
  };

  C.actions.payslipPrint = function () {
    var body = document.getElementById("payslipBody");
    if (!body) return;
    var w = window.open("", "_blank", "width=720,height=900");
    if (!w) { C.toast("Allow pop-ups to print the payslip.", "error"); return; }
    w.document.write('<!doctype html><html><head><title>Payslip</title><style>' +
      'body{font-family:system-ui,sans-serif;padding:32px;color:#111}h1{font-size:18px;margin:0 0 4px}' +
      'table{width:100%;border-collapse:collapse;margin-top:12px;font-size:13px}th,td{padding:7px 8px;border-bottom:1px solid #ddd;text-align:left}' +
      'th:last-child,td:last-child{text-align:right}.muted{color:#666;font-size:12px}.net{font-size:22px;font-weight:700}' +
      '</style></head><body><h1>Benykyms Printers Ltd</h1><div class="muted">Payslip</div>' + body.innerHTML + "</body></html>");
    w.document.close();
    setTimeout(function () { w.print(); }, 250);
  };

  // ================================================================ RECRUITMENT
  C.pages.recruitment = {
    render: function () {
      var tab = S.view.recruitment.tab || "vacancies";
      var tabs = [["vacancies", "Vacancies"], ["applicants", "Applicants"], ["onboarding", "Onboarding"]];
      var body = "";
      if (tab === "vacancies") body = E.page("vacancies").render();
      else if (tab === "applicants") {
        body = E.page("applicants").render();
        body += '<div class="callout" style="margin-top:14px">' + C.icon("sparkles") +
          "<div><b>Pipeline.</b> Open an applicant to advance them through screening, interview, offer and hire.</div></div>";
      } else body = E.page("onboarding").render();
      return '<div class="stack"><div class="row wrap"><div class="segmented">' + tabs.map(function (t) {
        return '<button class="' + (tab === t[0] ? "active" : "") + '" data-action="recTab" data-tab="' + t[0] + '">' + t[1] + "</button>";
      }).join("") + "</div></div>" + body + "</div>";
    }
  };
  C.actions.recTab = function (d) { S.view.recruitment.tab = d.tab; C.render(); };

  // ================================================================ PERFORMANCE
  E.define({
    key: "reviews", collection: "reviews", title: "Performance reviews", singular: "Review", page: false, idPrefix: "PR",
    titleField: "period",
    fields: [
      { key: "employeeId", label: "Employee", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; }, required: true },
      { key: "period", label: "Period", type: "text", required: true },
      { key: "reviewerId", label: "Reviewer", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "productivity", label: "Productivity", type: "number", compute: function (r) { return (r.scores || {}).productivity; } },
      { key: "quality", label: "Quality", type: "number", compute: function (r) { return (r.scores || {}).quality; } },
      { key: "teamwork", label: "Teamwork", type: "number", compute: function (r) { return (r.scores || {}).teamwork; } },
      { key: "attendance", label: "Attendance", type: "number", compute: function (r) { return (r.scores || {}).attendance; } },
      { key: "initiative", label: "Initiative", type: "number", compute: function (r) { return (r.scores || {}).initiative; } },
      { key: "overall", label: "Overall", type: "number" },
      { key: "rating", label: "Rating", type: "select", options: ["EE", "ME", "BE"], badge: { EE: "green", ME: "cyan", BE: "amber" } },
      { key: "status", label: "Status", type: "select", options: ["Draft", "Final"], badge: { Draft: "amber", Final: "green" } },
      { key: "date", label: "Date", type: "date" },
      { key: "comments", label: "Comments", type: "textarea", hideInTable: true }
    ],
    filters: ["rating", "status"], defaultSort: "date",
    stats: function (rows) {
      var finals = rows.filter(function (r) { return r.status === "Final"; });
      return [
        { label: "Reviews", value: C.num(rows.length) },
        { label: "Final", value: C.num(finals.length), tone: "c-ok" },
        { label: "Exceeds", value: C.num(rows.filter(function (r) { return r.rating === "EE"; }).length), tone: "c-info" },
        { label: "Below", value: C.num(rows.filter(function (r) { return r.rating === "BE"; }).length), tone: "c-danger" }
      ];
    }
  });

  E.define({
    key: "kpis", collection: "kpis", title: "KPIs", singular: "KPI", page: false, idPrefix: "KPI",
    titleField: "name",
    fields: [
      { key: "employeeId", label: "Employee", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; }, required: true },
      { key: "name", label: "KPI", type: "text", required: true, search: true },
      { key: "target", label: "Target", type: "number" },
      { key: "actual", label: "Actual", type: "number" },
      { key: "unit", label: "Unit", type: "text" },
      { key: "period", label: "Period", type: "text" },
      { key: "weight", label: "Weight %", type: "number" },
      { key: "status", label: "Status", type: "select", options: ["On track", "At risk", "Achieved"], badge: { "On track": "green", "At risk": "amber", Achieved: "cyan" } }
    ],
    filters: ["status"], defaultSort: "name",
    stats: function (rows) {
      return [
        { label: "KPIs", value: C.num(rows.length) },
        { label: "On track", value: C.num(rows.filter(function (r) { return r.status === "On track"; }).length), tone: "c-ok" },
        { label: "At risk", value: C.num(rows.filter(function (r) { return r.status === "At risk"; }).length), tone: "c-danger" },
        { label: "Achievement", value: C.pct(C.sum(rows, function (r) { return Math.min(150, C.pctOf(r.actual, r.target)); }) / Math.max(1, rows.length), 0), tone: "c-info" }
      ];
    }
  });

  C.pages.performance = {
    render: function () {
      var tab = S.view.performance.tab || "reviews";
      var tabs = [["reviews", "Reviews"], ["kpis", "KPIs"]];
      var body = E.page(tab === "reviews" ? "reviews" : "kpis").render();
      return '<div class="stack"><div class="row wrap"><div class="segmented">' + tabs.map(function (t) {
        return '<button class="' + (tab === t[0] ? "active" : "") + '" data-action="perfTab" data-tab="' + t[0] + '">' + t[1] + "</button>";
      }).join("") + "</div></div>" + body + "</div>";
    }
  };
  C.actions.perfTab = function (d) { S.view.performance.tab = d.tab; C.render(); };

  // ================================================================ HR OVERVIEW
  C.pages.hr = {
    render: function () {
      var staff = activeEmps();
      var today = S.meta.asOf || C.todayISO();
      var month = mon();
      var attMonth = C.coll("attendance").filter(function (a) { return a.date.slice(0, 7) === month; });
      var rate = attMonth.length ? C.pctOf(attMonth.filter(function (a) { return a.status === "Present" || a.status === "Late"; }).length, attMonth.length) : 0;
      var pendingLeave = C.coll("leaveRequests").filter(function (l) { return l.status === "Pending"; });
      var onLeave = C.coll("leaveRequests").filter(function (l) { return l.status === "Approved" && l.from <= today && l.to >= today; });
      var openVac = C.coll("vacancies").filter(function (v) { return v.status === "Open"; });
      var latestRun = C.coll("payrollRuns").slice().sort(function (a, b) { return b.month.localeCompare(a.month); })[0];
      var expiring = C.coll("contracts").filter(function (c) {
        return c.endDate && c.endDate >= today && C.daysBetween(today, c.endDate) <= 60;
      });
      var dueReviews = C.coll("reviews").filter(function (r) { return r.status === "Draft"; });

      var byDept = {};
      staff.forEach(function (e) {
        var d = C.deptName(e.departmentId);
        byDept[d] = (byDept[d] || 0) + 1;
      });
      var deptItems = Object.keys(byDept).map(function (k) {
        return { label: k, value: byDept[k], color: "#2F7FD1" };
      }).sort(function (a, b) { return b.value - a.value; });

      var gender = {};
      staff.forEach(function (e) { gender[e.gender === "F" ? "Female" : "Male"] = (gender[e.gender === "F" ? "Female" : "Male"] || 0) + 1; });

      var days = C.uniq(attMonth.map(function (a) { return a.date; })).sort().slice(-12);
      var trend = days.map(function (d) {
        var recs = attMonth.filter(function (a) { return a.date === d; });
        var p = recs.filter(function (a) { return a.status === "Present" || a.status === "Late"; }).length;
        return { label: C.dateShort(d), rate: recs.length ? Math.round(C.pctOf(p, recs.length)) : 0 };
      });

      var types = {};
      staff.forEach(function (e) { types[e.employmentType] = (types[e.employmentType] || 0) + 1; });

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi c-info"><div class="kpi-label">Headcount</div><div class="kpi-value">' + C.num(staff.length) +
            '</div><div class="kpi-foot">' + C.num(gender.Female || 0) + " female · " + C.num(gender.Male || 0) + " male</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Attendance this month</div><div class="kpi-value">' + C.pct(rate, 0) +
            '</div><div class="kpi-foot">' + C.num(attMonth.length) + " records</div></div>" +
          '<div class="kpi c-magenta"><div class="kpi-label">Payroll (last run)</div><div class="kpi-value" style="font-size:21px">' +
            (latestRun && C.canSeeSalary() ? C.money(latestRun.totals.gross, true) : "—") +
            '</div><div class="kpi-foot">' + (latestRun ? C.monthLabel(latestRun.month) + " · " + latestRun.status : "no run") + "</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Pending leave</div><div class="kpi-value">' + C.num(pendingLeave.length) +
            '</div><div class="kpi-foot">' + onLeave.length + " away today</div></div>" +
        "</div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Attendance trend</h3><p>Daily present rate, last 12 working days</p></div></div>' +
            '<div class="card-body">' + C.charts.trend(trend, [{ key: "rate", label: "Present %", color: "#34d399" }], { aria: "Attendance rate" }) + "</div></div>" +
          '<div class="card"><div class="card-head"><div><h3>Headcount by department</h3><p>Where the team sits</p></div></div>' +
            '<div class="card-body">' + C.charts.barList(deptItems) + "</div></div>" +
        "</div>" +

        '<div class="grid cols-3">' +
          '<div class="card"><div class="card-head"><div><h3>Leave awaiting approval</h3></div></div><div class="card-body tight">' +
            (pendingLeave.length ? pendingLeave.slice(0, 5).map(function (l) {
              return '<div class="row" style="padding:8px;gap:9px"><span class="flag-dot medium"></span>' +
                '<span style="min-width:0;flex:1"><span class="truncate" style="display:block;font-size:12.5px">' + C.esc(C.empName(l.employeeId)) + "</span>" +
                '<span class="tiny muted">' + C.esc(l.type) + " · " + l.days + " days · " + C.dateShort(l.from) + "</span></span>" +
                '<button class="btn sm" data-action="leaveApprove" data-id="' + l.id + '">Approve</button></div>';
            }).join("") : C.ui.empty("check", "All clear", "No leave waiting.")) + "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Contracts expiring</h3><p>Next 60 days</p></div></div><div class="card-body tight">' +
            (expiring.length ? expiring.slice(0, 5).map(function (c) {
              return '<div class="row" style="padding:8px;gap:9px"><span class="flag-dot high"></span>' +
                '<span style="min-width:0;flex:1"><span class="truncate" style="display:block;font-size:12.5px">' + C.esc(C.empName(c.employeeId)) + "</span>" +
                '<span class="tiny muted">' + C.esc(c.type) + " · ends " + C.dateFmt(c.endDate) + "</span></span></div>";
            }).join("") : C.ui.empty("check", "Nothing expiring", "All contracts are current.")) + "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>HR actions</h3></div></div><div class="card-body">' +
            '<div class="stack" style="gap:8px">' +
            '<button class="btn" style="justify-content:flex-start" data-action="empAdd">' + C.icon("userPlus") + "Add employee</button>" +
            '<button class="btn" style="justify-content:flex-start" data-action="leaveNew">' + C.icon("calendar") + "Record leave request</button>" +
            '<button class="btn" style="justify-content:flex-start" data-action="goPage" data-page="recruitment">' + C.icon("briefcase") + "Open recruitment</button>" +
            '<button class="btn" style="justify-content:flex-start" data-action="goPage" data-page="payroll">' + C.icon("wallet") + "Run payroll</button>" +
            "</div>" +
            '<div class="hint" style="margin-top:12px">' + C.num(openVac.length) + " open vacancies · " + C.num(C.coll("applicants").length) + " applicants</div>" +
          "</div></div>" +
        "</div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Employment type mix</h3></div></div><div class="card-body row" style="gap:20px;align-items:center">' +
            C.charts.donut(Object.keys(types).map(function (k) {
              return { label: k, value: types[k], color: { Permanent: "#2F7FD1", Contract: "#5B9BD5", Probation: "#fbbf24", Intern: "#E31E24", Casual: "#64748b" }[k] || "#64748b" };
            }), { centerValue: C.num(staff.length), centerLabel: "staff" }) +
            '<div style="flex:1">' + Object.keys(types).map(function (k) {
              return '<div class="row" style="padding:4px 0;font-size:12.5px"><span style="color:var(--text-2)">' + k + "</span>" +
                '<span class="spacer"></span><b class="num">' + types[k] + "</b></div>";
            }).join("") + "</div></div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Performance cycle</h3><p>Q3 reviews</p></div></div><div class="card-body">' +
            '<div class="row" style="justify-content:space-between;margin-bottom:10px"><span class="muted tiny">Reviews completed</span>' +
            '<b>' + C.coll("reviews").filter(function (r) { return r.status === "Final"; }).length + " / " + C.coll("reviews").length + "</b></div>" +
            '<div class="meter"><i style="width:' + C.pctOf(C.coll("reviews").filter(function (r) { return r.status === "Final"; }).length, Math.max(1, C.coll("reviews").length)) + '%"></i></div>' +
            '<div class="hint" style="margin-top:10px">' + dueReviews.length + " drafts still open</div>" +
            '<button class="btn sm" style="margin-top:12px" data-action="goPage" data-page="performance">Open performance ' + C.icon("arrowRight") + "</button>" +
          "</div></div>" +
        "</div>" +
        "</div>";
    }
  };

  // ================================================================ MY SALARY
  C.pages.salary = {
    render: function () {
      var me = (C.hr && C.hr.currentEmployee) ? C.hr.currentEmployee() : null;
      var isDirector = S.ui.role === "director" || (me && /director/i.test(me.position || ""));
      if (isDirector) {
        return '<div class="stack"><div class="card"><div class="card-body">' +
          '<div class="callout warn">' + C.icon("shieldCheck") + "<div><b>Directors are employers, not employees.</b><br>" +
          "No salary or payslip is recorded for a Director. Director remuneration and drawings are handled outside the payroll register.</div></div>" +
          "</div></div></div>";
      }
      if (!me) return C.ui.empty("wallet", "No employee profile", "Your login is not linked to an employee record.");
      var gross = C.employeeGross(me);
      var calc = C.statutory(gross);
      var slips = C.coll("payslips").filter(function (p) { return p.employeeId === me.id; })
        .sort(function (a, b) { return b.month.localeCompare(a.month); });
      var latest = slips[0];
      var basic = latest ? latest.basic : (me.salary || 0);
      var house = latest ? latest.houseAllowance : (me.houseAllowance || 0);
      var transport = latest ? latest.transportAllowance : (me.transportAllowance || 0);
      var paye = latest ? latest.paye : calc.paye;
      var nssf = latest ? latest.nssf : calc.nssf;
      var shif = latest ? latest.shif : calc.shif;
      var housing = latest ? latest.housing : calc.housing;
      var net = latest ? latest.net : calc.net;
      var grossNow = latest ? latest.gross : calc.gross;

      if (!basic && !grossNow) {
        return '<div class="stack"><div class="card"><div class="card-body">' +
          '<div class="callout warn">' + C.icon("lock") + "<div>No salary has been set for your profile yet. Please contact HR.</div></div>" +
          "</div></div></div>";
      }

      var slipRows = slips.length ? slips.map(function (p) {
        return "<tr><td>" + C.monthLabel(p.month) + '</td><td class="num">' + C.money(p.gross) +
          '</td><td class="num" style="font-weight:600">' + C.money(p.net) +
          '</td><td><span class="badge ' + (p.status === "Paid" ? "green" : p.status === "Approved" ? "cyan" : "amber") + '">' +
          C.esc(p.status) + '</span></td><td class="actions"><button class="btn sm ghost" data-action="payslipOpen" data-id="' +
          p.id + '">View</button></td></tr>';
      }).join("") : '<tr><td colspan="5">' + C.ui.empty("wallet", "No payslips yet") + "</td></tr>";

      var deductionRows = [
        ["PAYE", paye], ["NSSF", nssf], ["SHIF", shif], ["Housing levy", housing]
      ].map(function (d) {
        return "<tr><td>" + d[0] + '</td><td class="num">' + C.money(d[1]) + "</td></tr>";
      }).join("");

      return '<div class="stack">' +
        '<div class="card"><div class="card-body"><div class="row wrap" style="gap:14px">' +
          '<div style="width:52px;height:52px;border-radius:13px;background:linear-gradient(140deg,rgba(21,86,168,.22),rgba(47,127,209,.22));display:grid;place-items:center;font-weight:700;font-size:16px">' +
          C.initials(me.fullName) + "</div>" +
          '<div style="min-width:0;flex:1"><div class="row" style="gap:6px;margin-bottom:4px">' +
          '<span class="badge green">' + C.esc(me.status || "Active") + '</span><span class="badge muted">' + C.esc(me.number) + "</span></div>" +
          '<h2 style="font-size:18px">' + C.esc(me.fullName) + "</h2>" +
          '<div class="tiny muted">' + C.esc(me.position) + " · " + C.esc(C.deptName(me.departmentId)) + " · " + C.esc(me.branch) + " branch</div></div>" +
          '<div class="right"><span class="badge amber">Private to you</span></div>' +
        "</div></div></div>" +
        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">Basic salary</div><div class="kpi-value">' + C.money(basic) + '</div><div class="kpi-foot">per month</div></div>' +
          '<div class="kpi c-info"><div class="kpi-label">Gross pay</div><div class="kpi-value">' + C.money(grossNow) + '</div><div class="kpi-foot">basic + allowances</div></div>' +
          '<div class="kpi c-ok"><div class="kpi-label">Net pay</div><div class="kpi-value">' + C.money(net) + '</div><div class="kpi-foot">after statutory deductions</div></div>' +
        "</div>" +
        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Salary breakdown</h3><p>Current monthly package</p></div></div>' +
            '<div class="card-body"><div class="table-wrap"><table class="data"><tbody>' +
              '<tr><td>Basic salary</td><td class="num">' + C.money(basic) + "</td></tr>" +
              '<tr><td>House allowance</td><td class="num">' + C.money(house) + "</td></tr>" +
              '<tr><td>Transport allowance</td><td class="num">' + C.money(transport) + "</td></tr>" +
              '<tr><td style="font-weight:600">Gross pay</td><td class="num" style="font-weight:600">' + C.money(grossNow) + "</td></tr>" +
              '<tr><td colspan="2" class="tiny faint" style="padding-top:12px">Statutory deductions</td></tr>' +
              deductionRows +
              '<tr><td style="font-weight:700">Net pay</td><td class="num" style="font-weight:700">' + C.money(net) + "</td></tr>" +
            "</tbody></table></div></div></div>" +
          '<div class="card"><div class="card-head"><div><h3>My payslips</h3><p>Private to you</p></div></div>' +
            '<div class="card-body flush"><div class="table-wrap"><table class="data"><thead><tr><th>Month</th><th class="num">Gross</th><th class="num">Net</th><th>Status</th><th></th></tr></thead><tbody>' +
            slipRows + "</tbody></table></div></div></div>" +
        "</div>" +
        '<div class="hint">Salary figures are only visible to you and to HR/Finance/Directors. If something looks wrong, raise it with HR.</div>' +
        "</div>";
    }
  };

  // ================================================================ SELF-SERVICE
  C.pages.self = {
    render: function () {
      var staff = activeEmps().slice().sort(function (a, b) { return a.fullName.localeCompare(b.fullName); });
      if (!staff.length) return C.ui.empty("users", "No employee records", "Add staff before using self-service.");
      var v = S.view.self || (S.view.self = {});
      var me = (window.CLOUD_MODE && C.hr && C.hr.currentEmployee) ? C.hr.currentEmployee() : null;
      var e = me || C.emp(v.id) || staff[0];
      var year = (S.meta.asOf || C.todayISO()).slice(0, 4);
      var annual = (e.leaveBalanceAnnual || 21) - leaveUsed(e.id, "Annual", year);
      var sick = (e.leaveBalanceSick || 10) - leaveUsed(e.id, "Sick", year);
      var comp = (e.leaveBalanceCompassionate || 3) - leaveUsed(e.id, "Compassionate", year);
      var att = attFor(e.id, mon());
      var slips = C.coll("payslips").filter(function (p) { return p.employeeId === e.id; })
        .sort(function (a, b) { return b.month.localeCompare(a.month); }).slice(0, 3);
      var myTasks = C.coll("tasks").filter(function (t) {
        return t.assignedTo === e.id && t.status !== "Completed" && t.status !== "Cancelled";
      }).sort(function (a, b) { return (a.dueDate || "").localeCompare(b.dueDate || ""); }).slice(0, 6);
      var pending = C.coll("leaveRequests").filter(function (l) { return l.employeeId === e.id && l.status === "Pending"; });

      return '<div class="stack">' +
        '<div class="card"><div class="card-body">' +
          '<div class="row wrap" style="gap:14px">' +
            '<div style="width:52px;height:52px;border-radius:13px;background:linear-gradient(140deg,rgba(47,127,209,.28),rgba(167,139,250,.28));display:grid;place-items:center;font-weight:700;font-size:16px;flex:none">' +
            C.initials(e.fullName) + "</div>" +
            '<div style="min-width:0;flex:1"><div class="row" style="gap:6px;margin-bottom:4px">' +
            '<span class="badge green">' + C.esc(e.status) + '</span><span class="badge muted">' + C.esc(e.number) + "</span></div>" +
            '<h2 style="font-size:18px">' + C.esc(e.fullName) + "</h2>" +
            '<div class="tiny muted">' + C.esc(e.position) + " · " + C.esc(C.deptName(e.departmentId)) + " · " + C.esc(e.branch) + " branch</div></div>" +
            (me
              ? '<div style="min-width:180px"><label class="field"><span>Signed in</span>' +
                '<input class="input" value="' + C.esc(me.number) + '" disabled></label></div>'
              : '<div style="min-width:220px"><label class="field"><span>Demo identity</span>' +
                '<select class="select" data-change="selfPick">' + staff.map(function (s) {
                  return '<option value="' + s.id + '"' + (s.id === e.id ? " selected" : "") + ">" + C.esc(s.fullName) + " · " + C.esc(s.position) + "</option>";
                }).join("") + "</select></label></div>") +
          "</div>" +
        "</div></div>" +

        '<div class="kpi-grid">' +
          '<div class="kpi c-ok"><div class="kpi-label">Annual leave left</div><div class="kpi-value">' + annual + " d</div>" +
            '<div class="kpi-foot">of ' + (e.leaveBalanceAnnual || 21) + " days</div></div>" +
          '<div class="kpi c-info"><div class="kpi-label">Sick leave left</div><div class="kpi-value">' + sick + " d</div>" +
            '<div class="kpi-foot">compassionate ' + comp + " d</div></div>" +
          '<div class="kpi"><div class="kpi-label">Attendance this month</div><div class="kpi-value">' + C.pct(att.rate, 0) + "</div>" +
            '<div class="kpi-foot">' + att.present + " present · " + att.late + " late</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Pending requests</div><div class="kpi-value">' + pending.length + "</div>" +
            '<div class="kpi-foot">awaiting HR</div></div>' +
        "</div>" +

        '<div class="grid split-1-2">' +
          '<div class="card"><div class="card-head"><div><h3>My details</h3></div></div><div class="card-body">' +
            '<div class="detail-grid">' +
            detail("Phone", e.phone) + detail("Email", e.email) +
            detail("Employment", e.employmentType) + detail("Joined", C.dateFmt(e.employmentDate)) +
            detail("Supervisor", C.empName(e.supervisorId)) + detail("Grade", e.grade) +
            "</div>" +
            '<div class="row" style="gap:8px;margin-top:16px">' +
              '<button class="btn sm primary" data-action="selfLeave">' + C.icon("calendar") + "Request leave</button>" +
              '<button class="btn sm" data-action="selfProfile">' + C.icon("user") + "My profile</button>" +
            "</div>" +
          "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>My payslips</h3><p>Recent months · private to you</p></div></div>' +
            '<div class="card-body flush">' + (
              '<table class="data"><thead><tr><th>Month</th><th class="num">Gross</th><th class="num">Net</th><th></th></tr></thead><tbody>' +
                (slips.length ? slips.map(function (s) {
                  return "<tr><td>" + C.monthLabel(s.month) + '</td><td class="num">' + C.money(s.gross) +
                    '</td><td class="num" style="font-weight:600">' + C.money(s.net) +
                    '</td><td class="actions"><button class="btn sm ghost" data-action="payslipOpen" data-id="' + s.id + '">View</button></td></tr>';
                }).join("") : '<tr><td colspan="4">' + C.ui.empty("wallet", "No payslips yet") + "</td></tr>") +
                "</tbody></table>") +
            "</div></div>" +
        "</div>" +

        '<div class="card"><div class="card-head"><div><h3>My open work</h3><p>Tasks assigned to you</p></div>' +
          '<div class="right"><button class="btn sm ghost" data-action="goPage" data-page="tasks">Task board ' + C.icon("arrowRight") + "</button></div></div>" +
          '<div class="card-body flush">' + (myTasks.length
            ? '<table class="data"><thead><tr><th>Task</th><th>Status</th><th>Priority</th><th>Deadline</th></tr></thead><tbody>' +
              myTasks.map(function (t) {
                return '<tr class="clickable" data-action="taskOpen" data-id="' + t.id + '">' +
                  "<td>" + C.esc(t.title) + '</td><td><span class="badge ' +
                  ({ "New": "slate", "Assigned": "cyan", "Accepted": "violet", "In progress": "cyan", "Pending approval": "amber", "Blocked": "red" }[t.status] || "slate") +
                  '">' + C.esc(t.status) + '</span></td><td><span class="badge ' +
                  ({ High: "red", Medium: "amber", Low: "slate" }[t.priority] || "slate") + '">' + C.esc(t.priority) +
                  '</span></td><td class="tiny nowrap">' + C.dateFmt(t.dueDate) + "</td></tr>";
              }).join("") + "</tbody></table>"
            : C.ui.empty("check", "Nothing assigned", "You have no open tasks.")) +
          "</div></div>" +
        "</div>";
    }
  };

  C.changes.selfPick = function (d, el) {
    S.view.self = S.view.self || {};
    S.view.self.id = el.value;
    C.render();
  };
  C.actions.selfLeave = function () {
    var v = S.view.self || {};
    var id = v.id || (activeEmps()[0] || {}).id;
    E.openModal(E.entities.leaveRequests, null, { employeeId: id, status: "Pending", days: 1, from: C.todayISO(), to: C.todayISO() });
  };
  C.actions.selfProfile = function () {
    var v = S.view.self || {};
    var id = v.id || (activeEmps()[0] || {}).id;
    openEmployeeDrawer(id, "overview");
  };

  C.actions.goPage = function (d) { C.go(d.page); };
  C.openEmployee = openEmployeeDrawer;
})();
