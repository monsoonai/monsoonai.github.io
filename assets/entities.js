/* ==========================================================================
   Benykyms EBMS — register definitions
   Every operational record type, described once and rendered by the engine.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state;
  var E = C.engine;
  var BRANCHES = (S.meta.branches || ["Thika", "Muranga"]);

  function depRef(extra) {
    return Object.assign({
      key: "departmentId", label: "Department", type: "ref", ref: "departments",
      refDisplay: function (d) { return d.name; }
    }, extra || {});
  }
  function empRef(key, label, extra) {
    return Object.assign({
      key: key || "employeeId", label: label || "Employee", type: "ref", ref: "employees",
      refDisplay: function (e) { return e.fullName + " · " + e.number; }
    }, extra || {});
  }
  function branchField(extra) {
    return Object.assign({ key: "branch", label: "Branch", type: "select", options: BRANCHES }, extra || {});
  }

  var B = {
    active: { Active: "green", "On Leave": "amber", Suspended: "red", Exited: "slate" },
    contract: { Active: "green", "Pending signature": "amber", Expired: "slate", Suspended: "red" },
    onb: { Completed: "green", "In progress": "cyan", "Not started": "slate" },
    train: { Completed: "green", Planned: "slate", Ongoing: "cyan", Cancelled: "red" },
    disc: { Open: "amber", Closed: "green" },
    exit: { "In progress": "amber", Completed: "green", Blocked: "red" },
    inc: { Open: "red", Investigating: "amber", Resolved: "green", Closed: "slate" },
    sev: { Low: "slate", Medium: "amber", High: "red", Critical: "red" },
    insp: { Passed: "green", Failed: "red", Scheduled: "slate", "In progress": "cyan" },
    defect: { Open: "red", Fixed: "amber", Verified: "green" },
    comp: { Open: "red", "In progress": "amber", Resolved: "green" },
    capa: { Open: "red", "In progress": "amber", Closed: "green" },
    mnt: { Completed: "green", Scheduled: "slate", Overdue: "red", "In progress": "cyan" },
    asset: { Active: "green", "Under maintenance": "amber", Retired: "slate", Disposed: "slate" },
    veh: { Active: "green", "In service": "cyan", Maintenance: "amber" },
    trip: { Delivered: "green", "In transit": "cyan", Planned: "slate", Failed: "red" },
    doc: { Active: "green", Draft: "amber", Archived: "slate", "Under review": "amber" },
    vac: { Open: "green", "On hold": "amber", Closed: "slate" },
    app: { Applied: "slate", Screening: "amber", Interview: "cyan", Offer: "violet", Hired: "green", Rejected: "red" },
    conf: { Public: "slate", Internal: "cyan", Confidential: "amber", Restricted: "red" },
    prio: { High: "red", Medium: "amber", Low: "slate" },
    proj: { Planned: "slate", "In progress": "cyan", "On hold": "amber", Completed: "green", Cancelled: "red" },
    dr: { Submitted: "cyan", Approved: "green", "Not submitted": "slate" }
  };

  // ---------------------------------------------------------------- HR
  E.define({
    key: "contracts", collection: "contracts", title: "Contracts", singular: "Contract",
    titleField: "id", idPrefix: "CON",
    sub: "Employment contracts and their status",
    fields: [
      empRef("employeeId", "Employee", { required: true, search: true }),
      { key: "type", label: "Contract type", type: "select", options: ["Permanent", "Fixed term", "Internship"], required: true },
      { key: "startDate", label: "Start date", type: "date", required: true },
      { key: "endDate", label: "End date", type: "date" },
      { key: "salary", label: "Contract salary", type: "money", restricted: true },
      { key: "signedDate", label: "Signed on", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Active", "Pending signature", "Expired", "Suspended"], badge: B.contract },
      { key: "terms", label: "Terms", type: "textarea", hideInTable: true }
    ],
    filters: ["type", "status"],
    defaultSort: "startDate",
    stats: function (rows) {
      var expiring = rows.filter(function (c) {
        return c.endDate && c.endDate > C.todayISO() && C.daysBetween(C.todayISO(), c.endDate) <= 60;
      }).length;
      return [
        { label: "Contracts", value: C.num(rows.length), foot: "in the register" },
        { label: "Active", value: C.num(rows.filter(function (c) { return c.status === "Active"; }).length), tone: "c-ok" },
        { label: "Expiring ≤60d", value: C.num(expiring), tone: "c-yellow", foot: "renew or exit" },
        { label: "Pending signature", value: C.num(rows.filter(function (c) { return c.status === "Pending signature"; }).length), tone: "c-info" }
      ];
    }
  });

  E.define({
    key: "onboarding", collection: "onboarding", title: "Onboarding", singular: "Onboarding plan", page: false,
    titleField: "id", idPrefix: "ONB", sub: "New-hire checklists and buddies",
    fields: [
      empRef("employeeId", "New employee", { required: true }),
      { key: "startDate", label: "Start date", type: "date", required: true },
      { key: "buddyId", label: "Buddy", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "status", label: "Status", type: "select", options: ["Not started", "In progress", "Completed"], badge: B.onb },
      { key: "progress", label: "Checklist progress", type: "percent", compute: function (r) {
        var items = r.items || [];
        return items.length ? C.pctOf(items.filter(function (i) { return i.done; }).length, items.length) : 0;
      }, table: true }
    ],
    filters: ["status"], defaultSort: "startDate",
    searchFields: ["id", "employeeId"],
    stats: function (rows) {
      return [
        { label: "Plans", value: C.num(rows.length) },
        { label: "In progress", value: C.num(rows.filter(function (r) { return r.status === "In progress"; }).length), tone: "c-info" },
        { label: "Completed", value: C.num(rows.filter(function (r) { return r.status === "Completed"; }).length), tone: "c-ok" }
      ];
    },
    drawerExtra: function (row) {
      var items = row.items || [];
      return '<div class="section-title" style="margin-top:22px">Checklist</div>' +
        '<div class="stack" style="gap:6px">' + items.map(function (it, i) {
          return '<button class="row" data-action="onbToggle" data-id="' + row.id + '" data-idx="' + i + '" ' +
            'style="width:100%;text-align:left;background:transparent;border:0;cursor:pointer;padding:7px 8px;border-radius:8px">' +
            '<span style="width:17px;height:17px;border-radius:5px;border:1px solid var(--border);display:grid;place-items:center;flex:none;background:' +
            (it.done ? "rgba(52,211,153,.15)" : "transparent") + '">' +
            (it.done ? '<span style="color:var(--ok);font-size:11px">✓</span>' : "") + "</span>" +
            '<span style="font-size:12.5px;color:' + (it.done ? "var(--muted)" : "var(--text-2)") +
            ';text-decoration:' + (it.done ? "line-through" : "none") + '">' + C.esc(it.task) + "</span></button>";
        }).join("") + "</div>";
    }
  });

  E.define({
    key: "training", collection: "trainings", title: "Training", singular: "Training programme", idPrefix: "TRN",
    sub: "Programmes, attendance and cost",
    fields: [
      { key: "title", label: "Programme", type: "text", required: true, search: true, full: true },
      { key: "provider", label: "Provider", type: "text", search: true },
      { key: "mode", label: "Mode", type: "select", options: ["In-house", "Online", "Thika", "Nairobi"] },
      depRef({ label: "Department" }),
      { key: "startDate", label: "Starts", type: "date" },
      { key: "endDate", label: "Ends", type: "date" },
      { key: "days", label: "Days", type: "number" },
      { key: "cost", label: "Cost", type: "money" },
      { key: "attendees", label: "Attendees", type: "tags", hideInTable: true },
      { key: "certificate", label: "Certificate", type: "bool" },
      { key: "status", label: "Status", type: "select", options: ["Planned", "Ongoing", "Completed", "Cancelled"], badge: B.train },
      { key: "notes", label: "Notes", type: "textarea", hideInTable: true }
    ],
    filters: ["status", "departmentId"], defaultSort: "startDate",
    stats: function (rows) {
      return [
        { label: "Programmes", value: C.num(rows.length) },
        { label: "Completed", value: C.num(rows.filter(function (r) { return r.status === "Completed"; }).length), tone: "c-ok" },
        { label: "Staff trained", value: C.num(C.uniq(rows.flatMap(function (r) { return r.attendees || []; })).length), tone: "c-info" },
        { label: "Total cost", value: C.money(C.sum(rows, function (r) { return r.cost; })), tone: "c-yellow" }
      ];
    },
    drawerExtra: function (row) {
      var names = (row.attendees || []).map(function (id) { return C.empName(id); }).join(", ");
      return names ? '<div class="section-title" style="margin-top:22px">Attendees</div><div style="font-size:12.5px;color:var(--text-2);line-height:1.8">' + C.esc(names) + "</div>" : "";
    }
  });

  E.define({
    key: "disciplinary", collection: "disciplinary", title: "Disciplinary", singular: "Case", idPrefix: "DIS",
    sub: "Cases, hearings and outcomes",
    fields: [
      empRef("employeeId", "Employee", { required: true, search: true }),
      { key: "date", label: "Date", type: "date", required: true },
      { key: "category", label: "Category", type: "select", options: ["Late reporting", "Absence without notice", "Safety PPE not worn", "Damaged customer artwork", "Misconduct on site", "Insubordination", "Other"], search: true },
      { key: "action", label: "Action taken", type: "select", options: ["Verbal warning", "Written warning", "Final warning", "Suspension", "Summary dismissal"] },
      { key: "issuedBy", label: "Issued by", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "hearingDate", label: "Hearing", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Open", "Closed"], badge: B.disc },
      { key: "description", label: "Description", type: "textarea", hideInTable: true },
      { key: "outcome", label: "Outcome", type: "textarea", hideInTable: true }
    ],
    filters: ["status", "action"], defaultSort: "date",
    stats: function (rows) {
      return [
        { label: "Cases", value: C.num(rows.length) },
        { label: "Open", value: C.num(rows.filter(function (r) { return r.status === "Open"; }).length), tone: "c-danger" },
        { label: "Closed", value: C.num(rows.filter(function (r) { return r.status === "Closed"; }).length), tone: "c-ok" },
        { label: "Warnings issued", value: C.num(rows.filter(function (r) { return r.action && r.action.indexOf("warning") !== -1; }).length), tone: "c-yellow" }
      ];
    }
  });

  E.define({
    key: "exits", collection: "exits", title: "Exit & clearance", singular: "Exit", idPrefix: "EXIT",
    sub: "Resignations, handover and clearance",
    fields: [
      empRef("employeeId", "Employee", { required: true, search: true }),
      { key: "resignationDate", label: "Resignation date", type: "date" },
      { key: "lastDay", label: "Last working day", type: "date" },
      { key: "reason", label: "Reason", type: "select", options: ["Better opportunity", "Relocation", "Contract ended", "Personal reasons", "Dismissal", "Retirement"] },
      { key: "exitInterview", label: "Exit interview", type: "bool" },
      { key: "status", label: "Status", type: "select", options: ["In progress", "Completed", "Blocked"], badge: B.exit },
      { key: "notes", label: "Notes", type: "textarea", hideInTable: true }
    ],
    filters: ["status"], defaultSort: "lastDay",
    stats: function (rows) {
      var pending = rows.filter(function (r) {
        var c = r.clearance || {};
        return !(c.hr && c.finance && c.stores && c.it);
      }).length;
      return [
        { label: "Exits", value: C.num(rows.length) },
        { label: "In progress", value: C.num(rows.filter(function (r) { return r.status === "In progress"; }).length), tone: "c-yellow" },
        { label: "Clearance pending", value: C.num(pending), tone: "c-danger" },
        { label: "Completed", value: C.num(rows.filter(function (r) { return r.status === "Completed"; }).length), tone: "c-ok" }
      ];
    },
    drawerExtra: function (row) {
      var c = row.clearance || {};
      var keys = [["hr", "HR"], ["finance", "Finance"], ["stores", "Stores / assets"], ["it", "IT access"]];
      return '<div class="section-title" style="margin-top:22px">Clearance</div>' +
        '<div class="stack" style="gap:6px">' + keys.map(function (k) {
          return '<button class="row" data-action="clearanceToggle" data-id="' + row.id + '" data-key="' + k[0] + '" ' +
            'style="width:100%;text-align:left;background:transparent;border:0;cursor:pointer;padding:7px 8px;border-radius:8px">' +
            '<span style="width:17px;height:17px;border-radius:5px;border:1px solid var(--border);display:grid;place-items:center;flex:none;background:' +
            (c[k[0]] ? "rgba(52,211,153,.15)" : "transparent") + '">' +
            (c[k[0]] ? '<span style="color:var(--ok);font-size:11px">✓</span>' : "") + "</span>" +
            '<span style="font-size:12.5px;color:var(--text-2)">' + k[1] + " cleared</span></button>";
        }).join("") + "</div>";
    }
  });

  // ---------------------------------------------------------------- operations
  E.define({
    key: "sops", collection: "sops", title: "SOPs", singular: "SOP", page: false, idPrefix: "SOP",
    titleField: "title", sub: "Controlled procedures",
    fields: [
      { key: "code", label: "Code", type: "text", required: true, search: true },
      { key: "title", label: "Title", type: "text", required: true, search: true },
      depRef(),
      { key: "version", label: "Version", type: "text" },
      { key: "ownerId", label: "Owner", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "effectiveDate", label: "Effective", type: "date" },
      { key: "reviewDate", label: "Next review", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Active", "Under review", "Archived"], badge: { Active: "green", "Under review": "amber", Archived: "slate" } },
      { key: "summary", label: "Summary", type: "textarea" }
    ],
    filters: ["departmentId", "status"], defaultSort: "code",
    stats: function (rows) {
      var due = rows.filter(function (r) { return r.reviewDate && r.reviewDate <= C.todayISO(); }).length;
      return [
        { label: "Procedures", value: C.num(rows.length) },
        { label: "Active", value: C.num(rows.filter(function (r) { return r.status === "Active"; }).length), tone: "c-ok" },
        { label: "Review due", value: C.num(due), tone: "c-yellow" }
      ];
    }
  });

  E.define({
    key: "checklistRuns", collection: "checklistRuns", title: "Checklist runs", singular: "Checklist run", page: false,
    titleField: "id", idPrefix: "CLR",
    fields: [
      { key: "checklistId", label: "Checklist", type: "ref", ref: "checklists", refDisplay: function (r) { return r.name; }, required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "employeeId", label: "Completed by", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "score", label: "Score", type: "percent" },
      { key: "status", label: "Status", type: "select", options: ["Completed", "Completed with exceptions"], badge: { Completed: "green", "Completed with exceptions": "amber" } },
      { key: "notes", label: "Notes", type: "textarea" }
    ],
    filters: ["status"], defaultSort: "date",
    stats: function (rows) {
      var avg = rows.length ? C.sum(rows, function (r) { return r.score; }) / rows.length : 0;
      return [
        { label: "Runs", value: C.num(rows.length) },
        { label: "Average score", value: C.pct(avg, 0), tone: "c-info" },
        { label: "With exceptions", value: C.num(rows.filter(function (r) { return r.status !== "Completed"; }).length), tone: "c-yellow" }
      ];
    }
  });

  E.define({
    key: "incidents", collection: "incidents", title: "Incidents", singular: "Incident", idPrefix: "INC",
    titleField: "title", sub: "What went wrong, who owns it, escalation",
    fields: [
      { key: "title", label: "Incident", type: "text", required: true, search: true, full: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "category", label: "Category", type: "select", options: ["Production", "Installation", "Fleet", "Facilities", "IT", "Finance", "Safety", "Other"] },
      branchField(),
      depRef(),
      { key: "severity", label: "Severity", type: "select", options: ["Low", "Medium", "High", "Critical"], badge: B.sev },
      { key: "status", label: "Status", type: "select", options: ["Open", "Investigating", "Resolved", "Closed"], badge: B.inc },
      { key: "reportedBy", label: "Reported by", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "assignedTo", label: "Owner", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "escalated", label: "Escalated", type: "bool" },
      { key: "slaDue", label: "SLA due", type: "date" },
      { key: "rootCause", label: "Root cause", type: "textarea", hideInTable: true },
      { key: "description", label: "Description", type: "textarea", hideInTable: true },
      { key: "resolution", label: "Resolution", type: "textarea", hideInTable: true }
    ],
    filters: ["status", "severity", "category"], defaultSort: "date",
    stats: function (rows) {
      var open = rows.filter(function (r) { return r.status === "Open" || r.status === "Investigating"; });
      return [
        { label: "Incidents", value: C.num(rows.length) },
        { label: "Open", value: C.num(open.length), tone: "c-danger" },
        { label: "Escalated", value: C.num(rows.filter(function (r) { return r.escalated; }).length), tone: "c-yellow" },
        { label: "Critical", value: C.num(rows.filter(function (r) { return r.severity === "Critical"; }).length), tone: "" }
      ];
    }
  });

  E.define({
    key: "daily", collection: "dailyReports", title: "Daily reports", singular: "Daily report", idPrefix: "DR",
    titleField: "id", sub: "Branch and department end-of-day returns",
    fields: [
      { key: "date", label: "Date", type: "date", required: true },
      branchField({ required: true }),
      depRef(),
      { key: "preparedBy", label: "Prepared by", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "jobsCompleted", label: "Jobs", type: "number" },
      { key: "tasksCompleted", label: "Tasks", type: "number" },
      { key: "staffPresent", label: "Staff present", type: "number" },
      { key: "status", label: "Status", type: "select", options: ["Submitted", "Approved", "Not submitted"], badge: B.dr },
      { key: "summary", label: "Summary", type: "textarea", hideInTable: false },
      { key: "issues", label: "Issues", type: "textarea", hideInTable: true }
    ],
    filters: ["status", "branch"], defaultSort: "date",
    stats: function (rows) {
      var recent = rows.filter(function (r) { return r.date >= C.todayISO().slice(0, 8) + "01"; });
      return [
        { label: "Reports", value: C.num(rows.length) },
        { label: "This month", value: C.num(recent.length), tone: "c-info" },
        { label: "Jobs logged", value: C.num(C.sum(rows, function (r) { return r.jobsCompleted; })), tone: "c-ok" },
        { label: "Issues raised", value: C.num(rows.filter(function (r) { return r.issues; }).length), tone: "c-yellow" }
      ];
    }
  });

  // ---------------------------------------------------------------- quality
  E.define({
    key: "inspections", collection: "inspections", title: "Inspections", singular: "Inspection", idPrefix: "INSP",
    titleField: "reference", sub: "Checks against approved specification",
    fields: [
      { key: "reference", label: "Reference", type: "text", required: true, search: true },
      { key: "type", label: "Type", type: "select", options: ["Incoming material", "In-process", "Outgoing", "Installation"] },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "inspectorId", label: "Inspector", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "projectId", label: "Project", type: "ref", ref: "projects", refDisplay: function (p) { return p.name; } },
      { key: "score", label: "Score", type: "percent" },
      { key: "status", label: "Result", type: "select", options: ["Scheduled", "Passed", "Failed"], badge: B.insp },
      { key: "notes", label: "Notes", type: "textarea" }
    ],
    filters: ["status", "type"], defaultSort: "date",
    stats: function (rows) {
      var passed = rows.filter(function (r) { return r.status === "Passed"; }).length;
      var failed = rows.filter(function (r) { return r.status === "Failed"; }).length;
      var avg = rows.length ? C.sum(rows, function (r) { return r.score; }) / rows.length : 0;
      return [
        { label: "Inspections", value: C.num(rows.length) },
        { label: "Pass rate", value: C.pct(C.pctOf(passed, passed + failed), 0), tone: "c-ok" },
        { label: "Failed", value: C.num(failed), tone: "c-danger" },
        { label: "Average score", value: C.pct(avg, 0), tone: "c-info" }
      ];
    },
    drawerExtra: function (row) {
      var items = row.items || [];
      if (!items.length) return "";
      return '<div class="section-title" style="margin-top:22px">Checklist</div>' +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Check</th><th>Result</th><th>Note</th></tr></thead><tbody>' +
        items.map(function (i) {
          var cls = i.result === "Pass" ? "green" : i.result === "Fail" ? "red" : "slate";
          return "<tr><td>" + C.esc(i.label) + '</td><td><span class="badge ' + cls + '">' + C.esc(i.result) +
            "</span></td><td class=\"tiny muted\">" + C.esc(i.note || "—") + "</td></tr>";
        }).join("") + "</tbody></table></div>";
    }
  });

  E.define({
    key: "defects", collection: "defects", title: "Defects & reprints", singular: "Defect", idPrefix: "DEF",
    sub: "Rework, reprints and their cost",
    fields: [
      { key: "date", label: "Date", type: "date", required: true },
      { key: "description", label: "Defect", type: "text", required: true, search: true, full: true },
      { key: "source", label: "Source", type: "select", options: ["Production", "Installation", "Customer"] },
      { key: "severity", label: "Severity", type: "select", options: ["Low", "Medium", "High"], badge: B.sev },
      { key: "quantity", label: "Qty", type: "number" },
      { key: "action", label: "Action", type: "select", options: ["Rework", "Reprint", "Replace", "Credit note"] },
      { key: "cost", label: "Cost", type: "money" },
      { key: "status", label: "Status", type: "select", options: ["Open", "Fixed", "Verified"], badge: B.defect },
      { key: "projectId", label: "Project", type: "ref", ref: "projects", refDisplay: function (p) { return p.name; } },
      { key: "assignedTo", label: "Assigned to", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } }
    ],
    filters: ["status", "severity", "action"], defaultSort: "date",
    stats: function (rows) {
      return [
        { label: "Defects", value: C.num(rows.length) },
        { label: "Open", value: C.num(rows.filter(function (r) { return r.status === "Open"; }).length), tone: "c-danger" },
        { label: "Reprints", value: C.num(rows.filter(function (r) { return r.action === "Reprint"; }).length), tone: "c-yellow" },
        { label: "Cost of quality", value: C.money(C.sum(rows, function (r) { return r.cost; })), tone: "c-magenta" }
      ];
    }
  });

  E.define({
    key: "complaints", collection: "complaints", title: "Complaints", singular: "Complaint", idPrefix: "CMP",
    titleField: "id", sub: "Customer issues and resolution",
    fields: [
      { key: "date", label: "Date", type: "date", required: true },
      { key: "customer", label: "Customer", type: "text", required: true, search: true },
      { key: "channel", label: "Channel", type: "select", options: ["Phone", "WhatsApp", "Walk-in", "Email"] },
      { key: "description", label: "Complaint", type: "text", search: true, full: true },
      { key: "severity", label: "Severity", type: "select", options: ["Low", "Medium", "High"], badge: B.sev },
      { key: "status", label: "Status", type: "select", options: ["Open", "In progress", "Resolved"], badge: B.comp },
      { key: "ownerId", label: "Owner", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "projectId", label: "Project", type: "ref", ref: "projects", refDisplay: function (p) { return p.name; } },
      { key: "satisfaction", label: "Satisfaction", type: "number" },
      { key: "resolution", label: "Resolution", type: "textarea", hideInTable: true }
    ],
    filters: ["status", "severity", "channel"], defaultSort: "date",
    stats: function (rows) {
      var resolved = rows.filter(function (r) { return r.status === "Resolved"; });
      var avg = resolved.filter(function (r) { return r.satisfaction; });
      return [
        { label: "Complaints", value: C.num(rows.length) },
        { label: "Unresolved", value: C.num(rows.filter(function (r) { return r.status !== "Resolved"; }).length), tone: "c-danger" },
        { label: "Resolved", value: C.num(resolved.length), tone: "c-ok" },
        { label: "Avg satisfaction", value: avg.length ? (C.sum(avg, function (r) { return r.satisfaction; }) / avg.length).toFixed(1) + "/5" : "—", tone: "c-info" }
      ];
    }
  });

  E.define({
    key: "capa", collection: "correctiveActions", title: "Corrective actions", singular: "Corrective action", idPrefix: "CA",
    titleField: "reference", sub: "Root cause, action and verification",
    fields: [
      { key: "reference", label: "Reference", type: "text", required: true, search: true },
      { key: "source", label: "Source", type: "select", options: ["Customer complaint", "Internal inspection", "Defect", "Audit", "Incident"] },
      { key: "rootCause", label: "Root cause", type: "text", search: true, full: true },
      { key: "action", label: "Corrective action", type: "textarea", full: true },
      { key: "ownerId", label: "Owner", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "dueDate", label: "Due", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Open", "In progress", "Closed"], badge: B.capa },
      { key: "verifiedBy", label: "Verified by", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } }
    ],
    filters: ["status", "source"], defaultSort: "dueDate",
    stats: function (rows) {
      return [
        { label: "Actions", value: C.num(rows.length) },
        { label: "Open", value: C.num(rows.filter(function (r) { return r.status !== "Closed"; }).length), tone: "c-danger" },
        { label: "Overdue", value: C.num(rows.filter(function (r) { return r.status !== "Closed" && r.dueDate < C.todayISO(); }).length), tone: "c-yellow" },
        { label: "Closed", value: C.num(rows.filter(function (r) { return r.status === "Closed"; }).length), tone: "c-ok" }
      ];
    }
  });

  // ---------------------------------------------------------------- assets
  function bookValue(a) {
    var cost = Number(a.cost) || 0;
    var life = Number(a.usefulLifeYears) || 5;
    var salvage = Number(a.salvageValue) || 0;
    if (!a.purchaseDate) return cost;
    var months = Math.max(0, C.daysBetween(a.purchaseDate, C.todayISO()) / 30.44);
    var dep = Math.min(cost - salvage, ((cost - salvage) / life / 12) * months);
    return Math.round(cost - dep);
  }

  E.define({
    key: "assets", collection: "assets", title: "Asset register", singular: "Asset", page: false, idPrefix: "AST",
    titleField: "name", sub: "Machines, equipment and book values",
    fields: [
      { key: "name", label: "Asset", type: "text", required: true, search: true, full: true },
      { key: "category", label: "Category", type: "select", options: ["Printer", "Machine", "Computer", "Furniture", "Power", "Cutter", "Vehicle"] },
      { key: "model", label: "Model", type: "text" },
      { key: "serial", label: "Serial", type: "text", search: true },
      branchField(),
      { key: "location", label: "Location", type: "text" },
      { key: "assignedTo", label: "Custodian", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      depRef(),
      { key: "purchaseDate", label: "Purchased", type: "date" },
      { key: "cost", label: "Cost", type: "money" },
      { key: "bookValue", label: "Book value", type: "money", compute: function (r) { return bookValue(r); } },
      { key: "status", label: "Status", type: "select", options: ["Active", "Under maintenance", "Retired", "Disposed"], badge: B.asset },
      { key: "condition", label: "Condition", type: "select", options: ["Excellent", "Good", "Fair", "Needs repair"] },
      { key: "warrantyUntil", label: "Warranty", type: "date", hideInTable: true },
      { key: "notes", label: "Notes", type: "textarea", hideInTable: true }
    ],
    filters: ["category", "status", "branch"], defaultSort: "cost",
    stats: function (rows) {
      var cost = C.sum(rows, function (r) { return r.cost; });
      var book = C.sum(rows, function (r) { return bookValue(r); });
      var repair = rows.filter(function (r) { return r.condition === "Needs repair" || r.status === "Under maintenance"; }).length;
      return [
        { label: "Assets", value: C.num(rows.length), foot: "in the register" },
        { label: "Purchase value", value: C.money(cost, true), tone: "c-info" },
        { label: "Net book value", value: C.money(book, true), tone: "c-ok" },
        { label: "Needing repair", value: C.num(repair), tone: "c-danger" }
      ];
    }
  });

  E.define({
    key: "maintenance", collection: "maintenance", title: "Maintenance", singular: "Maintenance job", idPrefix: "MNT",
    titleField: "description", sub: "Schedules, repairs, downtime and spares",
    fields: [
      { key: "assetId", label: "Asset", type: "ref", ref: "assets", refDisplay: function (a) { return a.name; }, required: true },
      { key: "type", label: "Type", type: "select", options: ["Preventive", "Corrective", "Calibration"] },
      { key: "description", label: "Work", type: "text", required: true, search: true, full: true },
      { key: "scheduledDate", label: "Scheduled", type: "date", required: true },
      { key: "completedDate", label: "Completed", type: "date" },
      { key: "technician", label: "Technician", type: "text" },
      { key: "cost", label: "Cost", type: "money" },
      { key: "downtimeHours", label: "Downtime (h)", type: "number" },
      { key: "status", label: "Status", type: "select", options: ["Scheduled", "In progress", "Completed", "Overdue"], badge: B.mnt }
    ],
    filters: ["status", "type"], defaultSort: "scheduledDate",
    stats: function (rows) {
      var overdue = rows.filter(function (r) { return r.status === "Overdue"; });
      return [
        { label: "Jobs", value: C.num(rows.length) },
        { label: "Overdue", value: C.num(overdue.length), tone: "c-danger" },
        { label: "Downtime", value: C.num(C.sum(rows, function (r) { return r.downtimeHours; })) + " h", tone: "c-yellow" },
        { label: "Spend", value: C.money(C.sum(rows, function (r) { return r.cost; })), tone: "c-info" }
      ];
    }
  });

  E.define({
    key: "spareParts", collection: "spareParts", title: "Spare parts", singular: "Spare part", page: false, idPrefix: "SP",
    titleField: "name",
    fields: [
      { key: "name", label: "Part", type: "text", required: true, search: true },
      { key: "assetId", label: "For asset", type: "ref", ref: "assets", refDisplay: function (a) { return a.name; } },
      { key: "quantity", label: "Qty on hand", type: "number" },
      { key: "reorderLevel", label: "Reorder at", type: "number" },
      { key: "unitCost", label: "Unit cost", type: "money" },
      { key: "supplierId", label: "Supplier", type: "ref", ref: "suppliers", refDisplay: function (s) { return s.name; } }
    ],
    filters: [], defaultSort: "name",
    stats: function (rows) {
      var low = rows.filter(function (r) { return Number(r.quantity) <= Number(r.reorderLevel); });
      return [
        { label: "Part lines", value: C.num(rows.length) },
        { label: "Below reorder", value: C.num(low.length), tone: "c-danger" },
        { label: "Stock value", value: C.money(C.sum(rows, function (r) { return (r.quantity || 0) * (r.unitCost || 0); })), tone: "c-info" }
      ];
    }
  });

  E.define({
    key: "transfers", collection: "transfers", title: "Asset transfers", singular: "Transfer", page: false, idPrefix: "TRF",
    titleField: "id",
    fields: [
      { key: "assetId", label: "Asset", type: "ref", ref: "assets", refDisplay: function (a) { return a.name; }, required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "fromBranch", label: "From", type: "select", options: BRANCHES },
      { key: "toBranch", label: "To", type: "select", options: BRANCHES },
      { key: "fromEmployeeId", label: "From custodian", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "toEmployeeId", label: "To custodian", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "reason", label: "Reason", type: "text", full: true },
      { key: "approvedBy", label: "Approved by", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } }
    ],
    defaultSort: "date", filters: []
  });

  E.define({
    key: "disposals", collection: "disposals", title: "Asset disposal", singular: "Disposal", page: false, idPrefix: "DSP",
    titleField: "id",
    fields: [
      { key: "assetId", label: "Asset", type: "ref", ref: "assets", refDisplay: function (a) { return a.name; }, required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "method", label: "Method", type: "select", options: ["Sale", "Scrap", "Donation"] },
      { key: "proceeds", label: "Proceeds", type: "money" },
      { key: "reason", label: "Reason", type: "text", full: true },
      { key: "approvedBy", label: "Approved by", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } }
    ],
    defaultSort: "date", filters: []
  });

  // ---------------------------------------------------------------- fleet
  E.define({
    key: "drivers", collection: "drivers", title: "Drivers", singular: "Driver", page: false, idPrefix: "DRV",
    titleField: "licenceNo",
    fields: [
      { key: "employeeId", label: "Employee", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName + " · " + e.number; }, required: true },
      { key: "licenceNo", label: "Licence number", type: "text", required: true, search: true },
      { key: "licenceClass", label: "Class", type: "select", options: ["B", "C", "BCE", "D"] },
      { key: "licenceExpiry", label: "Licence expiry", type: "date" },
      { key: "medicalExpiry", label: "Medical expiry", type: "date" },
      { key: "rating", label: "Rating", type: "number" }
    ],
    defaultSort: "licenceNo", filters: [],
    stats: function (rows) {
      var soon = rows.filter(function (r) { return r.licenceExpiry && C.daysBetween(C.todayISO(), r.licenceExpiry) <= 45; });
      return [
        { label: "Drivers", value: C.num(rows.length) },
        { label: "Licence due ≤45d", value: C.num(soon.length), tone: "c-danger" },
        { label: "Average rating", value: (C.sum(rows, function (r) { return r.rating; }) / Math.max(1, rows.length)).toFixed(1), tone: "c-info" }
      ];
    }
  });

  E.define({
    key: "vehicles", collection: "vehicles", title: "Fleet", singular: "Vehicle", page: false, idPrefix: "VEH",
    titleField: "reg", sub: "Vehicles, drivers, insurance and servicing",
    fields: [
      { key: "reg", label: "Registration", type: "text", required: true, search: true },
      { key: "make", label: "Make", type: "text" },
      { key: "model", label: "Model", type: "text" },
      { key: "type", label: "Type", type: "select", options: ["Van", "Pickup", "Truck", "Motorbike", "Car"] },
      branchField(),
      { key: "driverId", label: "Driver", type: "ref", ref: "drivers", refDisplay: function (d) { return C.empName(d.employeeId); } },
      { key: "status", label: "Status", type: "select", options: ["Active", "In service", "Maintenance"], badge: B.veh },
      { key: "odometer", label: "Odometer (km)", type: "number" },
      { key: "insuranceExpiry", label: "Insurance expires", type: "date" },
      { key: "inspectionExpiry", label: "Inspection expires", type: "date" }
    ],
    filters: ["status", "type"], defaultSort: "reg",
    stats: function (rows) {
      var due = rows.filter(function (r) { return r.insuranceExpiry && C.daysBetween(C.todayISO(), r.insuranceExpiry) <= 30; });
      return [
        { label: "Vehicles", value: C.num(rows.length) },
        { label: "Active", value: C.num(rows.filter(function (r) { return r.status === "Active"; }).length), tone: "c-ok" },
        { label: "In service", value: C.num(rows.filter(function (r) { return r.status !== "Active"; }).length), tone: "c-yellow" },
        { label: "Insurance due ≤30d", value: C.num(due.length), tone: "c-danger" }
      ];
    }
  });

  E.define({
    key: "trips", collection: "trips", title: "Deliveries", singular: "Trip", idPrefix: "TRP",
    titleField: "id", sub: "Trips, fuel and proof of delivery",
    fields: [
      { key: "date", label: "Date", type: "date", required: true },
      { key: "vehicleId", label: "Vehicle", type: "ref", ref: "vehicles", refDisplay: function (v) { return v.reg; }, required: true },
      { key: "driverId", label: "Driver", type: "ref", ref: "drivers", refDisplay: function (d) { return C.empName(d.employeeId); } },
      { key: "destination", label: "Destination", type: "text", search: true },
      { key: "purpose", label: "Purpose", type: "text" },
      { key: "distance", label: "Distance (km)", type: "number" },
      { key: "fuelCost", label: "Fuel", type: "money" },
      { key: "status", label: "Status", type: "select", options: ["Planned", "In transit", "Delivered", "Failed"], badge: B.trip },
      { key: "podReceivedBy", label: "POD received by", type: "text" },
      { key: "notes", label: "Notes", type: "textarea", hideInTable: true }
    ],
    filters: ["status"], defaultSort: "date",
    stats: function (rows) {
      var delivered = rows.filter(function (r) { return r.status === "Delivered"; });
      return [
        { label: "Trips", value: C.num(rows.length) },
        { label: "Delivered", value: C.num(delivered.length), tone: "c-ok" },
        { label: "Distance", value: C.num(C.sum(rows, function (r) { return r.distance; })) + " km", tone: "c-info" },
        { label: "Fuel spend", value: C.money(C.sum(rows, function (r) { return r.fuelCost; })), tone: "c-yellow" }
      ];
    }
  });

  E.define({
    key: "servicing", collection: "servicing", title: "Vehicle servicing", singular: "Service", page: false, idPrefix: "SRV",
    titleField: "type",
    fields: [
      { key: "vehicleId", label: "Vehicle", type: "ref", ref: "vehicles", refDisplay: function (v) { return v.reg; }, required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "type", label: "Service", type: "select", options: ["Routine service", "Brake repair", "Tyre replacement", "Engine overhaul", "Body work"] },
      { key: "odometer", label: "Odometer", type: "number" },
      { key: "cost", label: "Cost", type: "money" },
      { key: "garage", label: "Garage", type: "text" },
      { key: "nextDueDate", label: "Next due", type: "date" }
    ],
    defaultSort: "date", filters: []
  });

  E.define({
    key: "insurance", collection: "insurance", title: "Vehicle insurance", singular: "Policy", page: false, idPrefix: "INS",
    titleField: "policyNo",
    fields: [
      { key: "vehicleId", label: "Vehicle", type: "ref", ref: "vehicles", refDisplay: function (v) { return v.reg; }, required: true },
      { key: "insurer", label: "Insurer", type: "text" },
      { key: "policyNo", label: "Policy number", type: "text" },
      { key: "cover", label: "Cover", type: "select", options: ["Comprehensive", "Third party"] },
      { key: "startDate", label: "Start", type: "date" },
      { key: "expiryDate", label: "Expiry", type: "date" },
      { key: "premium", label: "Premium", type: "money" }
    ],
    defaultSort: "expiryDate", filters: []
  });

  // ---------------------------------------------------------------- documents / suppliers
  E.define({
    key: "documents", collection: "documents", title: "Documents", singular: "Document", idPrefix: "DOC",
    titleField: "title", sub: "Policies, contracts, artwork and manuals",
    fields: [
      { key: "title", label: "Title", type: "text", required: true, search: true, full: true },
      { key: "category", label: "Category", type: "select", options: ["Policy", "SOP", "Contract", "Artwork", "Manual", "Training", "Financial", "Report"] },
      depRef(),
      { key: "ownerId", label: "Owner", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "version", label: "Version", type: "text" },
      { key: "status", label: "Status", type: "select", options: ["Active", "Draft", "Under review", "Archived"], badge: B.doc },
      { key: "confidentiality", label: "Access", type: "select", options: ["Public", "Internal", "Confidential", "Restricted"], badge: B.conf },
      { key: "fileType", label: "Type", type: "select", options: ["PDF", "DOCX", "XLSX", "PPTX", "AI", "JPG", "ZIP"] },
      { key: "sizeKb", label: "Size (KB)", type: "number", hideInTable: true },
      { key: "updatedDate", label: "Updated", type: "date" },
      { key: "reviewDate", label: "Review due", type: "date" },
      { key: "description", label: "Description", type: "textarea", hideInTable: true }
    ],
    filters: ["category", "status", "confidentiality", "departmentId"], defaultSort: "updatedDate",
    stats: function (rows) {
      var due = rows.filter(function (r) { return r.reviewDate && r.reviewDate <= C.todayISO(); });
      return [
        { label: "Documents", value: C.num(rows.length) },
        { label: "Active", value: C.num(rows.filter(function (r) { return r.status === "Active"; }).length), tone: "c-ok" },
        { label: "Restricted", value: C.num(rows.filter(function (r) { return r.confidentiality === "Restricted"; }).length), tone: "c-danger" },
        { label: "Review due", value: C.num(due.length), tone: "c-yellow" }
      ];
    },
    drawerExtra: function (row) {
      var log = row.accessLog || [];
      return '<div class="section-title" style="margin-top:22px">Access log</div>' +
        (log.length ? '<div class="table-wrap"><table class="data"><thead><tr><th>Who</th><th>Action</th><th>When</th></tr></thead><tbody>' +
          log.map(function (a) {
            return "<tr><td>" + C.esc(C.empName(a.employeeId)) + "</td><td>" + C.esc(a.action) + "</td><td>" + C.dateFmt(a.date) + "</td></tr>";
          }).join("") + "</tbody></table></div>" : '<div class="hint">No access recorded yet.</div>');
    }
  });

  E.define({
    key: "suppliers", collection: "suppliers", title: "Suppliers", singular: "Supplier", idPrefix: "SUP",
    titleField: "name", sub: "Materials, fabrication and service partners",
    fields: [
      { key: "name", label: "Supplier", type: "text", required: true, search: true },
      { key: "category", label: "Category", type: "select", options: ["Materials", "Consumables", "Fabrication", "Electrical", "Hardware", "Fleet", "Safety", "Services"] },
      { key: "contact", label: "Contact person", type: "text" },
      { key: "phone", label: "Phone", type: "text" },
      { key: "terms", label: "Payment terms", type: "text" },
      { key: "rating", label: "Rating", type: "number" }
    ],
    defaultSort: "name", filters: ["category"]
  });

  // ---------------------------------------------------------------- recruitment
  E.define({
    key: "vacancies", collection: "vacancies", title: "Vacancies", singular: "Vacancy", page: false, idPrefix: "VAC",
    titleField: "title",
    fields: [
      { key: "title", label: "Role", type: "text", required: true, search: true },
      depRef(),
      { key: "branch", label: "Branch", type: "select", options: BRANCHES },
      { key: "type", label: "Type", type: "select", options: ["Permanent", "Contract", "Internship"] },
      { key: "openings", label: "Openings", type: "number" },
      { key: "status", label: "Status", type: "select", options: ["Open", "On hold", "Closed"], badge: B.vac },
      { key: "postedDate", label: "Posted", type: "date" },
      { key: "closingDate", label: "Closes", type: "date" },
      { key: "applicants", label: "Applicants", type: "number" },
      { key: "description", label: "Description", type: "textarea", hideInTable: true }
    ],
    defaultSort: "postedDate", filters: ["status"],
    stats: function (rows) {
      return [
        { label: "Vacancies", value: C.num(rows.length) },
        { label: "Open", value: C.num(rows.filter(function (r) { return r.status === "Open"; }).length), tone: "c-ok" },
        { label: "Openings", value: C.num(C.sum(rows, function (r) { return r.openings; })), tone: "c-info" }
      ];
    }
  });

  E.define({
    key: "applicants", collection: "applicants", title: "Applicants", singular: "Applicant", page: false, idPrefix: "APP",
    titleField: "name",
    fields: [
      { key: "name", label: "Applicant", type: "text", required: true, search: true },
      { key: "vacancyId", label: "Vacancy", type: "ref", ref: "vacancies", refDisplay: function (v) { return v.title; } },
      { key: "stage", label: "Stage", type: "select", options: ["Applied", "Screening", "Interview", "Offer", "Hired", "Rejected"], badge: B.app },
      { key: "phone", label: "Phone", type: "text" },
      { key: "appliedDate", label: "Applied", type: "date" },
      { key: "score", label: "Score", type: "number" },
      { key: "interviewerId", label: "Interviewer", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "notes", label: "Notes", type: "textarea", hideInTable: true }
    ],
    defaultSort: "appliedDate", filters: ["stage"],
    stats: function (rows) {
      return [
        { label: "Applicants", value: C.num(rows.length) },
        { label: "In process", value: C.num(rows.filter(function (r) { return ["Applied", "Screening", "Interview", "Offer"].indexOf(r.stage) !== -1; }).length), tone: "c-info" },
        { label: "Hired", value: C.num(rows.filter(function (r) { return r.stage === "Hired"; }).length), tone: "c-ok" }
      ];
    }
  });

  // ---------------------------------------------------------------- tabbed pages
  function tabPage(cfg) {
    return {
      title: cfg.title,
      sub: cfg.sub,
      render: function () {
        var v = S.view.entity[cfg.viewKey] || (S.view.entity[cfg.viewKey] = { tab: cfg.tabs[0].id });
        var tab = cfg.tabs.find(function (t) { return t.id === v.tab; }) || cfg.tabs[0];
        var page = C.engine.page(tab.entity);
        var tabs = '<div class="segmented">' + cfg.tabs.map(function (t) {
          return '<button class="' + (tab.id === t.id ? "active" : "") + '" data-action="tabSet" data-view="' + cfg.viewKey + '" data-tab="' + t.id + '">' +
            C.esc(t.label) + "</button>";
        }).join("") + "</div>";
        var extra = tab.action ? tab.action : "";
        return '<div class="stack"><div class="row wrap">' + tabs + '<div class="spacer"></div>' + extra + "</div>" +
          (page ? page.render() : "") + "</div>";
      }
    };
  }

  C.actions.tabSet = function (d) {
    var v = S.view.entity[d.view] || (S.view.entity[d.view] = {});
    v.tab = d.tab;
    C.render();
  };

  C.pages.workflows = tabPage({
    title: "Workflows & SOPs", sub: "Standard flows, owners and controlled procedures",
    viewKey: "workflows",
    tabs: [
      { id: "flows", label: "Workflows", entity: "workflows" },
      { id: "sops", label: "SOPs", entity: "sops" }
    ]
  });

  C.pages.checklists = tabPage({
    title: "Checklists", sub: "Daily, per-job and monthly control checks",
    viewKey: "checklists",
    tabs: [
      { id: "defs", label: "Checklists", entity: "checklists" },
      { id: "runs", label: "Completed runs", entity: "checklistRuns" }
    ]
  });

  C.pages.assets = tabPage({
    title: "Assets & maintenance", sub: "Machines, equipment, book values and custody",
    viewKey: "assets",
    tabs: [
      { id: "register", label: "Register", entity: "assets" },
      { id: "transfers", label: "Transfers", entity: "transfers" },
      { id: "disposals", label: "Disposals", entity: "disposals" }
    ]
  });

  C.pages.vehicles = tabPage({
    title: "Fleet & logistics", sub: "Vehicles, drivers, servicing and insurance",
    viewKey: "vehicles",
    tabs: [
      { id: "fleet", label: "Vehicles", entity: "vehicles" },
      { id: "drivers", label: "Drivers", entity: "drivers" },
      { id: "service", label: "Servicing", entity: "servicing" },
      { id: "insurance", label: "Insurance", entity: "insurance" }
    ]
  });

  C.pages.maintenance = tabPage({
    title: "Maintenance", sub: "Schedules, repairs, downtime and spare parts",
    viewKey: "maintenance",
    tabs: [
      { id: "jobs", label: "Maintenance jobs", entity: "maintenance" },
      { id: "parts", label: "Spare parts", entity: "spareParts" }
    ]
  });

  // workflows entity itself (not a nav page)
  E.define({
    key: "workflows", collection: "workflows", title: "Workflows", singular: "Workflow", page: false, idPrefix: "WF",
    titleField: "name",
    fields: [
      { key: "name", label: "Workflow", type: "text", required: true, search: true },
      depRef(),
      { key: "slaHours", label: "SLA (hours)", type: "number" },
      { key: "active", label: "Active", type: "bool" },
      { key: "steps", label: "Steps", type: "tags", hideInTable: true, hideInForm: true },
      { key: "description", label: "Description", type: "textarea" }
    ],
    defaultSort: "name", filters: ["departmentId"],
    stats: function (rows) {
      return [
        { label: "Workflows", value: C.num(rows.length) },
        { label: "Active", value: C.num(rows.filter(function (r) { return r.active; }).length), tone: "c-ok" },
        { label: "Average SLA", value: Math.round(C.sum(rows, function (r) { return r.slaHours; }) / Math.max(1, rows.length)) + " h", tone: "c-info" }
      ];
    },
    drawerExtra: function (row) {
      var steps = row.steps || [];
      if (!steps.length) return "";
      return '<div class="section-title" style="margin-top:22px">Steps</div>' +
        '<div class="stack" style="gap:8px">' + steps.map(function (s, i) {
          return '<div class="row" style="gap:10px;padding:8px 10px;border:1px solid var(--border-soft);border-radius:9px">' +
            '<span class="badge muted" style="height:19px">' + (i + 1) + "</span>" +
            '<span style="font-size:12.5px">' + C.esc(s.name) + "</span>" +
            '<span class="spacer"></span><span class="tiny faint">' + (s.slaHours || "—") + " h SLA</span></div>";
        }).join("") + "</div>";
    }
  });

  E.define({
    key: "checklists", collection: "checklists", title: "Checklists", singular: "Checklist", page: false, idPrefix: "CL",
    titleField: "name",
    fields: [
      { key: "name", label: "Checklist", type: "text", required: true, search: true },
      depRef(),
      { key: "frequency", label: "Frequency", type: "select", options: ["Daily", "Weekly", "Monthly", "Per job"] },
      { key: "active", label: "Active", type: "bool" },
      { key: "items", label: "Items", type: "tags", hideInTable: true, hideInForm: true }
    ],
    defaultSort: "name", filters: ["frequency"],
    stats: function (rows) {
      return [
        { label: "Checklists", value: C.num(rows.length) },
        { label: "Daily", value: C.num(rows.filter(function (r) { return r.frequency === "Daily"; }).length), tone: "c-info" },
        { label: "Total checks", value: C.num(C.sum(rows, function (r) { return (r.items || []).length; })), tone: "c-ok" }
      ];
    },
    drawerExtra: function (row) {
      var items = row.items || [];
      return '<div class="section-title" style="margin-top:22px">Items</div>' +
        '<div class="stack" style="gap:5px">' + items.map(function (it) {
          return '<div class="row" style="gap:8px;font-size:12.5px;color:var(--text-2)">' +
            '<span style="color:var(--accent)">•</span>' + C.esc(it.text) + "</div>";
        }).join("") + "</div>";
    }
  });

  // ---------------------------------------------------------------- checklist / onboarding toggles
  C.actions.onbToggle = function (d) {
    var row = C.byId("onboarding", d.id);
    if (!row) return;
    var idx = Number(d.idx);
    row.items[idx].done = !row.items[idx].done;
    var done = row.items.filter(function (i) { return i.done; }).length;
    row.status = done === row.items.length ? "Completed" : done ? "In progress" : "Not started";
    C.persist(); C.render();
    C.engine.openDrawer(C.engine.entities.onboarding, d.id);
  };

  C.actions.clearanceToggle = function (d) {
    var row = C.byId("exits", d.id);
    if (!row) return;
    row.clearance = row.clearance || {};
    row.clearance[d.key] = !row.clearance[d.key];
    var all = ["hr", "finance", "stores", "it"].every(function (k) { return row.clearance[k]; });
    row.status = all ? "Completed" : "In progress";
    C.persist(); C.render();
    C.engine.openDrawer(C.engine.entities.exits, d.id);
  };

  C.actions.advanceApplicant = function (d) {
    var row = C.byId("applicants", d.id);
    if (!row) return;
    var order = ["Applied", "Screening", "Interview", "Offer", "Hired"];
    var i = order.indexOf(row.stage);
    if (i === -1 || i === order.length - 1) return;
    row.stage = order[i + 1];
    C.persist(); C.render();
    C.toast("Moved to " + row.stage + ".");
  };
  C.actions.rejectApplicant = function (d) {
    var row = C.byId("applicants", d.id);
    if (!row) return;
    row.stage = "Rejected";
    C.persist(); C.render();
    C.toast("Applicant rejected.");
  };
})();
