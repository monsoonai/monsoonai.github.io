/* ==========================================================================
   Benykyms EBMS — Operations & Projects
   Task board (8 statuses), workload, departmental ops, project profitability.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state, E = C.engine;
  var STATUSES = C.meta.TASK_STATUSES;
  var STATUS_TONE = {
    "New": "slate", "Assigned": "cyan", "Accepted": "violet", "In progress": "cyan",
    "Pending approval": "amber", "Blocked": "red", "Completed": "green", "Cancelled": "slate"
  };
  var STATUS_COLOR = {
    "New": "#64748b", "Assigned": "#2F7FD1", "Accepted": "#5B9BD5", "In progress": "#2F7FD1",
    "Pending approval": "#fbbf24", "Blocked": "#fb7185", "Completed": "#34d399", "Cancelled": "#475569"
  };
  var PRIO_COLOR = { High: "#fb7185", Medium: "#fbbf24", Low: "#64748b" };

  function tasks() { return C.coll("tasks"); }
  function openTasks() { return tasks().filter(function (t) { return t.status !== "Completed" && t.status !== "Cancelled"; }); }
  function projectOf(id) { return C.byId("projects", id); }

  // ================================================================ TASK ENTITY
  E.define({
    key: "tasks", collection: "tasks", title: "Tasks", singular: "Task", page: false, idPrefix: "TSK",
    titleField: "title", sub: "Every assigned piece of work",
    fields: [
      { key: "title", label: "Task", type: "text", required: true, search: true, full: true },
      { key: "description", label: "Description", type: "textarea", section: "Work" },
      { key: "assignedTo", label: "Assigned to", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; }, required: true, section: "Work" },
      { key: "departmentId", label: "Department", type: "ref", ref: "departments", refDisplay: function (d) { return d.name; }, section: "Work" },
      { key: "branch", label: "Branch", type: "select", options: (S.meta.branches || ["Thika", "Muranga"]), section: "Work" },
      { key: "priority", label: "Priority", type: "select", options: ["High", "Medium", "Low"], badge: { High: "red", Medium: "amber", Low: "slate" }, section: "Work" },
      { key: "status", label: "Status", type: "select", options: STATUSES, badge: STATUS_TONE, section: "Timeline" },
      { key: "startDate", label: "Start date", type: "date", section: "Timeline" },
      { key: "dueDate", label: "Deadline", type: "date", section: "Timeline" },
      { key: "completedAt", label: "Completed", type: "date", section: "Timeline" },
      { key: "supervisorId", label: "Supervisor", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; }, section: "Timeline" },
      { key: "progress", label: "Progress %", type: "number", section: "Timeline" },
      { key: "projectId", label: "Project", type: "ref", ref: "projects", refDisplay: function (p) { return p.name; }, section: "Links" },
      { key: "customer", label: "Customer", type: "text", section: "Links" },
      { key: "tags", label: "Tags", type: "tags", section: "Links" },
      { key: "blockedReason", label: "Blocked reason", type: "text", section: "Links" }
    ],
    defaultSort: "dueDate", filters: []
  });

  function filteredTasks() {
    var v = S.view.tasks;
    var rows = tasks().slice();
    if (S.ui.branch !== "All") rows = rows.filter(function (t) { return !t.branch || t.branch === S.ui.branch; });
    if (v.status) rows = rows.filter(function (t) { return t.status === v.status; });
    if (v.dept) rows = rows.filter(function (t) { return t.departmentId === v.dept; });
    if (v.assignee) rows = rows.filter(function (t) { return t.assignedTo === v.assignee; });
    if (v.q) {
      var q = v.q.toLowerCase();
      rows = rows.filter(function (t) {
        return [t.title, t.description, t.customer, t.id, C.empName(t.assignedTo)].join(" ").toLowerCase().indexOf(q) !== -1;
      });
    }
    return rows;
  }

  // ================================================================ TASKS PAGE
  C.pages.tasks = {
    render: function () {
      var v = S.view.tasks;
      var rows = filteredTasks();
      var board = v.view === "board";
      var open = rows.filter(function (t) { return t.status !== "Completed" && t.status !== "Cancelled"; });
      var overdue = open.filter(C.taskOverdue);
      var blocked = open.filter(function (t) { return t.status === "Blocked"; });
      var approvals = open.filter(function (t) { return t.status === "Pending approval"; });

      var head = '<div class="kpi-grid">' +
        '<div class="kpi c-info"><div class="kpi-label">Open tasks</div><div class="kpi-value">' + C.num(open.length) +
          '</div><div class="kpi-foot">' + rows.length + " in selection</div></div>" +
        '<div class="kpi c-danger"><div class="kpi-label">Overdue</div><div class="kpi-value">' + C.num(overdue.length) +
          '</div><div class="kpi-foot">past the deadline</div></div>' +
        '<div class="kpi c-yellow"><div class="kpi-label">Awaiting approval</div><div class="kpi-value">' + C.num(approvals.length) +
          '</div><div class="kpi-foot">supervisor sign-off</div></div>' +
        '<div class="kpi c-magenta"><div class="kpi-label">Blocked</div><div class="kpi-value">' + C.num(blocked.length) +
          '</div><div class="kpi-foot">needs unblocking</div></div>' +
        "</div>";

      var filters = '<div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
        '<div class="segmented"><button class="' + (board ? "active" : "") + '" data-action="taskView" data-view="board">Board</button>' +
        '<button class="' + (!board ? "active" : "") + '" data-action="taskView" data-view="list">List</button></div>' +
        '<input class="input search" id="taskSearch" data-input="taskSearch" placeholder="Search task, customer, person…" value="' + C.esc(v.q) + '">' +
        '<select class="select" data-change="taskDept">' + C.ui.options(C.coll("departments").map(function (d) { return { value: d.id, label: d.name }; }), v.dept, "All departments") + "</select>" +
        '<select class="select" data-change="taskAssignee">' + C.ui.options(C.activeEmployees().map(function (e) { return { value: e.id, label: e.fullName }; }), v.assignee, "Anyone") + "</select>" +
        '<select class="select" data-change="taskStatus">' + C.ui.options(STATUSES, v.status, "Any status") + "</select>" +
        '<span class="spacer"></span>' +
        '<span class="filter-count"><b>' + rows.length + "</b> tasks</span>" +
        '<button class="btn sm primary" data-action="taskNew">' + C.icon("plus") + "Task</button>" +
        "</div>";

      var body;
      if (board) {
        var cols = STATUSES.map(function (st) {
          var items = rows.filter(function (t) { return t.status === st; })
            .sort(function (a, b) { return (a.dueDate || "").localeCompare(b.dueDate || ""); });
          return '<div class="kanban-col" data-status="' + C.esc(st) + '" style="flex-basis:250px;width:250px">' +
            '<div class="kanban-head"><div class="title"><span class="flag-dot" style="background:' + STATUS_COLOR[st] + '"></span>' +
            C.esc(st) + '<span class="n">' + items.length + "</span></div>" +
            '<div class="sum">' + (items.filter(C.taskOverdue).length ? items.filter(C.taskOverdue).length + " overdue" : "on track") + "</div></div>" +
            '<div class="kanban-body">' + (items.length ? items.map(function (t) {
              var e = C.emp(t.assignedTo) || {};
              var overdueFlag = C.taskOverdue(t);
              return '<div class="deal-card" draggable="true" data-id="' + t.id + '" data-action="taskOpen">' +
                '<div class="row" style="gap:5px;margin-bottom:5px">' +
                '<span class="badge ' + STATUS_TONE[t.status] + '" style="height:16px;font-size:9.5px;padding:0 5px">' + C.esc(t.priority) + "</span>" +
                (t.projectId ? '<span class="badge slate" style="height:16px;font-size:9.5px;padding:0 5px">' + C.esc((projectOf(t.projectId) || {}).id || "project") + "</span>" : "") +
                "</div>" +
                '<div class="biz" style="font-size:12px">' + C.esc(t.title) + "</div>" +
                '<div class="meta"><span>' + C.esc((e.fullName || "unassigned").split(" ")[0]) + "</span>" +
                '<span class="spacer"></span><span style="' + (overdueFlag ? "color:var(--danger);font-weight:600" : "") + '">' +
                (t.dueDate ? C.dateShort(t.dueDate) : "—") + "</span></div></div>";
            }).join("") : '<div class="hint" style="padding:14px 6px;text-align:center">Drop here</div>') +
            "</div></div>";
        }).join("");
        body = '<div class="kanban" style="padding:12px 0 4px">' + cols + "</div>";
      } else {
        var size = 25, page = v.page || 1;
        var pages = Math.max(1, Math.ceil(rows.length / size));
        page = C.clamp(page, 1, pages);
        var pageRows = rows.slice((page - 1) * size, page * size);
        body = '<div class="table-wrap" style="max-height:calc(100vh - 430px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Task</th><th>Assignee</th><th>Department</th><th>Priority</th><th>Deadline</th><th>Status</th><th class=\"num\">Progress</th></tr></thead><tbody>" +
          (pageRows.length ? pageRows.map(function (t) {
            var e = C.emp(t.assignedTo) || {};
            var over = C.taskOverdue(t);
            return '<tr class="clickable" data-action="taskOpen" data-id="' + t.id + '">' +
              '<td><div class="cell-main truncate" style="max-width:320px">' + C.esc(t.title) + "</div>" +
              '<div class="cell-sub">' + C.esc(t.id) + (t.customer ? " · " + C.esc(t.customer) : "") + "</div></td>" +
              "<td>" + C.esc(e.fullName || "—") + "</td>" +
              '<td class="tiny muted">' + C.esc(C.deptName(t.departmentId)) + "</td>" +
              '<td><span class="badge ' + STATUS_TONE[t.priority] + '">' + C.esc(t.priority) + "</span></td>" +
              '<td class="tiny nowrap"' + (over ? ' style="color:var(--danger);font-weight:600"' : "") + ">" + C.dateFmt(t.dueDate) + "</td>" +
              '<td><span class="badge ' + STATUS_TONE[t.status] + '">' + C.esc(t.status) + "</span></td>" +
              '<td class="num tiny">' + (t.progress || 0) + "%</td></tr>";
          }).join("") : '<tr><td colspan="7">' + C.ui.empty("checkSquare", "No tasks match") + "</td></tr>") +
          "</tbody></table></div>" + C.ui.pager(rows.length, page, size, "taskPage");
      }

      return '<div class="stack">' + head +
        '<div class="card">' + filters + body +
        (board ? '<div class="pagination"><span>Drag a card to change status. Overdue tasks are flagged red.</span></div>' : "") +
        "</div></div>";
    },
    mount: function (view) {
      var board = view.querySelector(".kanban");
      if (!board) return;
      var dragging = null;
      board.addEventListener("dragstart", function (e) {
        var card = e.target.closest(".deal-card");
        if (!card) return;
        dragging = card.dataset.id;
        card.classList.add("dragging");
        try { e.dataTransfer.setData("text/plain", dragging); } catch (err) {}
      });
      board.addEventListener("dragend", function () {
        board.querySelectorAll(".deal-card").forEach(function (c) { c.classList.remove("dragging"); });
        board.querySelectorAll(".kanban-col").forEach(function (c) { c.classList.remove("drag-over"); });
        dragging = null;
      });
      board.addEventListener("dragover", function (e) {
        var col = e.target.closest(".kanban-col");
        if (!col) return;
        e.preventDefault();
        board.querySelectorAll(".kanban-col").forEach(function (c) { c.classList.toggle("drag-over", c === col); });
      });
      board.addEventListener("drop", function (e) {
        var col = e.target.closest(".kanban-col");
        if (!col) return;
        e.preventDefault();
        var id = dragging;
        var t = C.byId("tasks", id);
        if (!t || t.status === col.dataset.status) return;
        t.status = col.dataset.status;
        if (t.status === "Completed") { t.completedAt = C.todayISO(); t.progress = 100; }
        if (t.status === "In progress" && !t.progress) t.progress = 10;
        t.updatedAt = C.todayISO();
        C.persist(); C.render();
        C.toast("Task moved to " + t.status + ".");
      });
    }
  };

  C.actions.taskView = function (d) { S.view.tasks.view = d.view; C.render(); };
  C.actions.taskPage = function (d) { S.view.tasks.page = Number(d.page); C.render(); };
  C.inputs.taskSearch = C.debounce(function (d, el) { S.view.tasks.q = el.value; C.render(); }, 170);
  C.changes.taskDept = function (d, el) { S.view.tasks.dept = el.value; C.render(); };
  C.changes.taskAssignee = function (d, el) { S.view.tasks.assignee = el.value; C.render(); };
  C.changes.taskStatus = function (d, el) { S.view.tasks.status = el.value; C.render(); };

  C.actions.taskNew = function () {
    E.openModal(E.entities.tasks, null, {
      status: "New", priority: "Medium", branch: S.ui.branch !== "All" ? S.ui.branch : "Thika",
      startDate: C.todayISO(), dueDate: C.todayISO(), progress: 0,
      departmentId: S.ui.role === "operations" ? "DEP-PRO" : ""
    });
  };

  C.actions.taskOpen = function (d, el, e) {
    if (e && e.target.closest("button, input, a")) return;
    openTask(d.id);
  };

  function openTask(id) {
    var t = C.byId("tasks", id);
    if (!t) return;
    var e = C.emp(t.assignedTo) || {};
    var project = projectOf(t.projectId);
    var sup = C.emp(t.supervisorId);
    var over = C.taskOverdue(t);
    C.openLayer('<aside class="drawer" role="dialog" aria-modal="true" aria-label="Task">' +
      '<div class="drawer-head"><div style="min-width:0;flex:1">' +
        '<div class="row" style="gap:6px;margin-bottom:7px;flex-wrap:wrap">' +
        '<span class="badge ' + STATUS_TONE[t.status] + '">' + C.esc(t.status) + "</span>" +
        '<span class="badge ' + STATUS_TONE[t.priority] + '">' + C.esc(t.priority) + " priority</span>" +
        (over ? '<span class="badge red">Overdue</span>' : "") +
        '<span class="badge slate">' + C.esc(t.id) + "</span></div>" +
        "<h2>" + C.esc(t.title) + "</h2>" +
        '<div class="sub">' + C.esc(e.fullName || "Unassigned") + " · " + C.esc(C.deptName(t.departmentId)) + " · " + C.esc(t.branch || "—") + "</div></div>" +
        '<button class="icon-btn" data-action="closeLayer">' + C.icon("x") + "</button></div>" +
      '<div class="drawer-body">' +
        (t.blockedReason ? '<div class="callout warn" style="margin-bottom:16px">' + C.icon("alertTriangle") + "<div><b>Blocked:</b> " + C.esc(t.blockedReason) + "</div></div>" : "") +
        '<div class="detail-grid">' +
        detail("Assignee", e.fullName || "—") +
        detail("Supervisor", sup ? sup.fullName : "—") +
        detail("Start", C.dateFmt(t.startDate)) +
        detail("Deadline", C.dateFmt(t.dueDate)) +
        detail("Completed", t.completedAt ? C.dateFmt(t.completedAt) : "—") +
        detail("Project", project ? project.name : "—") +
        detail("Customer", t.customer || "—") +
        detail("Progress", (t.progress || 0) + "%") +
        "</div>" +
        '<div class="section-title" style="margin-top:20px">Description</div>' +
        '<div style="font-size:12.8px;line-height:1.7;color:var(--text-2)">' + C.esc(t.description || "No description.") + "</div>" +
        ((t.tags || []).length ? '<div class="row wrap" style="gap:6px;margin-top:14px">' + t.tags.map(function (tag) {
          return '<span class="badge muted">' + C.esc(tag) + "</span>";
        }).join("") + "</div>" : "") +
        ((t.attachments || []).length ? '<div class="section-title" style="margin-top:20px">Attachments</div>' +
          t.attachments.map(function (a) {
            return '<div class="row" style="gap:8px;font-size:12.5px;color:var(--text-2);padding:5px 0">' + C.icon("fileText") + C.esc(a.name) +
              ' <span class="badge muted" style="height:17px">' + C.esc(a.type) + "</span></div>";
          }).join("") : "") +
        '<div class="section-title" style="margin-top:20px">Move status</div>' +
        '<div class="row wrap" style="gap:6px">' + STATUSES.map(function (s) {
          return '<button class="btn sm' + (s === t.status ? " primary" : "") + '" data-action="taskSetStatus" data-id="' + t.id + '" data-status="' + C.esc(s) + '">' + C.esc(s) + "</button>";
        }).join("") + "</div>" +
      "</div>" +
      '<div class="drawer-foot">' +
        '<button class="btn danger sm" data-action="taskDelete" data-id="' + t.id + '">' + C.icon("trash") + "</button>" +
        '<div class="spacer"></div>' +
        '<button class="btn sm" data-action="taskEdit" data-id="' + t.id + '">' + C.icon("edit") + "Edit</button>" +
        '<button class="btn primary sm" data-action="taskComplete" data-id="' + t.id + '">' + C.icon("check") + "Complete</button>" +
      "</div></aside>");
  }
  function detail(k, v) {
    return '<div class="detail"><span class="k">' + C.esc(k) + '</span><span class="v">' + C.esc(v || "—") + "</span></div>";
  }

  C.actions.taskSetStatus = function (d) {
    var t = C.byId("tasks", d.id);
    if (!t) return;
    t.status = d.status;
    if (d.status === "Completed") { t.completedAt = C.todayISO(); t.progress = 100; }
    if (d.status === "In progress" && !t.progress) t.progress = 10;
    t.updatedAt = C.todayISO();
    C.persist(); C.render(); openTask(t.id);
    C.toast("Status: " + d.status);
  };
  C.actions.taskComplete = function (d) {
    var t = C.byId("tasks", d.id);
    if (!t) return;
    t.status = "Completed"; t.completedAt = C.todayISO(); t.progress = 100;
    C.persist(); C.render(); C.closeLayer();
    C.toast("Task completed.");
  };
  C.actions.taskEdit = function (d) {
    var t = C.byId("tasks", d.id);
    if (t) E.openModal(E.entities.tasks, t);
  };
  C.actions.taskDelete = function (d) {
    var t = C.byId("tasks", d.id);
    if (!t) return;
    C.ui.confirm({
      title: "Delete this task?", text: "It will be removed from the board.",
      confirmLabel: "Delete", danger: true,
      onConfirm: function () {
        var idx = C.coll("tasks").indexOf(t);
        C.coll("tasks").splice(idx, 1);
        C.persist(); C.closeLayer(); C.render();
        C.toast("Task deleted.", "", { label: "Undo", fn: function () { C.coll("tasks").splice(idx, 0, t); C.persist(); C.render(); } });
      }
    });
  };

  // ================================================================ OPERATIONS OVERVIEW
  C.pages.ops = {
    render: function () {
      var all = tasks();
      var open = openTasks();
      var overdue = open.filter(C.taskOverdue);
      var blocked = open.filter(function (t) { return t.status === "Blocked"; });
      var approvals = open.filter(function (t) { return t.status === "Pending approval"; });
      var doneWeek = all.filter(function (t) {
        return t.status === "Completed" && t.completedAt && C.daysBetween(t.completedAt, C.todayISO()) <= 7;
      });
      var incidents = C.coll("incidents").filter(function (i) { return i.status === "Open" || i.status === "Investigating"; });

      var byDept = {};
      open.forEach(function (t) {
        var d = C.deptName(t.departmentId);
        byDept[d] = byDept[d] || { total: 0, overdue: 0 };
        byDept[d].total++;
        if (C.taskOverdue(t)) byDept[d].overdue++;
      });
      var deptItems = Object.keys(byDept).map(function (k) {
        return { label: k, value: byDept[k].total, sub: byDept[k].overdue ? byDept[k].overdue + " overdue" : "", color: byDept[k].overdue ? "#fb7185" : "#2F7FD1" };
      }).sort(function (a, b) { return b.value - a.value; });

      var workload = {};
      open.forEach(function (t) { workload[t.assignedTo] = (workload[t.assignedTo] || 0) + 1; });
      var workItems = Object.keys(workload).map(function (id) {
        return { label: C.empName(id), value: workload[id], color: workload[id] >= 5 ? "#fbbf24" : "#5B9BD5" };
      }).sort(function (a, b) { return b.value - a.value; }).slice(0, 8);

      var days = [];
      for (var i = 9; i >= 0; i--) {
        var d = new Date(); d.setDate(d.getDate() - i);
        var iso = d.toISOString().slice(0, 10);
        days.push({ label: C.dateShort(iso), completed: all.filter(function (t) { return t.completedAt === iso; }).length });
      }

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi c-info"><div class="kpi-label">Open tasks</div><div class="kpi-value">' + C.num(open.length) +
            '</div><div class="kpi-foot">' + C.num(C.uniq(open.map(function (t) { return t.assignedTo; })).length) + " people involved</div></div>" +
          '<div class="kpi c-danger"><div class="kpi-label">Overdue</div><div class="kpi-value">' + C.num(overdue.length) +
            '</div><div class="kpi-foot">' + C.pct(C.pctOf(overdue.length, Math.max(1, open.length)), 0) + " of open work</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Pending approval</div><div class="kpi-value">' + C.num(approvals.length) +
            '</div><div class="kpi-foot">waiting on a supervisor</div></div>' +
          '<div class="kpi c-ok"><div class="kpi-label">Completed this week</div><div class="kpi-value">' + C.num(doneWeek.length) +
            '</div><div class="kpi-foot">last 7 days</div></div>' +
        "</div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Work completed</h3><p>Tasks closed per day, last 10 days</p></div></div>' +
            '<div class="card-body">' + C.charts.trend(days, [{ key: "completed", label: "Completed", color: "#34d399" }], { aria: "Tasks completed" }) + "</div></div>" +
          '<div class="card"><div class="card-head"><div><h3>Department load</h3><p>Open tasks and overdue pressure</p></div></div>' +
            '<div class="card-body">' + (deptItems.length ? C.charts.barList(deptItems) : C.ui.empty("check", "No open tasks")) + "</div></div>" +
        "</div>" +

        '<div class="grid cols-3">' +
          '<div class="card"><div class="card-head"><div><h3>Overdue</h3><p>Oldest first</p></div><div class="right"><span class="badge red">' + overdue.length + "</span></div></div>" +
            '<div class="card-body tight">' + (overdue.length ? overdue.sort(function (a, b) { return (a.dueDate || "").localeCompare(b.dueDate || ""); }).slice(0, 6).map(function (t) {
              return '<button class="row" data-action="taskOpen" data-id="' + t.id + '" style="width:100%;text-align:left;background:transparent;border:0;cursor:pointer;padding:7px 8px;border-radius:8px">' +
                '<span class="flag-dot high"></span><span style="min-width:0;flex:1"><span class="truncate" style="display:block;font-size:12.5px;color:var(--text)">' + C.esc(t.title) + "</span>" +
                '<span class="tiny muted">' + C.esc(C.empName(t.assignedTo)) + " · due " + C.dateShort(t.dueDate) + "</span></span></button>";
            }).join("") : C.ui.empty("check", "Nothing overdue")) + "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Blocked</h3><p>Needs management action</p></div><div class="right"><span class="badge red">' + blocked.length + "</span></div></div>" +
            '<div class="card-body tight">' + (blocked.length ? blocked.slice(0, 6).map(function (t) {
              return '<button class="row" data-action="taskOpen" data-id="' + t.id + '" style="width:100%;text-align:left;background:transparent;border:0;cursor:pointer;padding:7px 8px;border-radius:8px">' +
                '<span class="flag-dot medium"></span><span style="min-width:0;flex:1"><span class="truncate" style="display:block;font-size:12.5px;color:var(--text)">' + C.esc(t.title) + "</span>" +
                '<span class="tiny muted truncate">' + C.esc(t.blockedReason || "no reason recorded") + "</span></span></button>";
            }).join("") : C.ui.empty("check", "Nothing blocked")) + "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Open incidents</h3><p>Escalations included</p></div><div class="right"><span class="badge ' + (incidents.length ? "red" : "green") + '">' + incidents.length + "</span></div></div>" +
            '<div class="card-body tight">' + (incidents.length ? incidents.slice(0, 6).map(function (i) {
              return '<button class="row" data-action="goPage" data-page="incidents" style="width:100%;text-align:left;background:transparent;border:0;cursor:pointer;padding:7px 8px;border-radius:8px">' +
                '<span class="flag-dot ' + (i.severity === "Critical" ? "high" : "medium") + '"></span>' +
                '<span style="min-width:0;flex:1"><span class="truncate" style="display:block;font-size:12.5px;color:var(--text)">' + C.esc(i.title) + "</span>" +
                '<span class="tiny muted">' + C.esc(i.severity) + " · " + C.esc(i.status) + (i.escalated ? " · escalated" : "") + "</span></span></button>";
            }).join("") : C.ui.empty("check", "No open incidents")) + "</div></div>" +
        "</div>" +

        '<div class="grid cols-2">' +
          '<div class="card"><div class="card-head"><div><h3>Workload by person</h3><p>Top open task counts</p></div></div>' +
            '<div class="card-body">' + (workItems.length ? C.charts.barList(workItems) : C.ui.empty("users", "No open work")) + "</div></div>" +
          '<div class="card"><div class="card-head"><div><h3>Today by department</h3><p>Daily reports submitted</p></div>' +
            '<div class="right"><button class="btn sm" data-action="goPage" data-page="daily">All reports ' + C.icon("arrowRight") + "</button></div></div>" +
            '<div class="card-body tight">' + C.coll("dailyReports").filter(function (r) { return C.daysBetween(r.date, C.todayISO()) <= 1; }).map(function (r) {
              return '<div class="row" style="padding:7px 8px;gap:9px"><span class="badge ' + (r.status === "Approved" ? "green" : "cyan") + '">' + C.esc(r.status) + "</span>" +
                '<span style="min-width:0;flex:1"><span style="display:block;font-size:12.5px">' + C.esc(r.branch) + " · " + C.esc(C.deptName(r.departmentId)) + "</span>" +
                '<span class="tiny muted truncate">' + C.esc(r.summary) + "</span></span>" +
                '<span class="tiny num muted">' + r.jobsCompleted + " jobs</span></div>";
            }).join("") || C.ui.empty("clipboard", "No reports today") + "</div></div>" +
        "</div></div>";
    }
  };

  // ================================================================ PROJECTS
  E.define({
    key: "projects", collection: "projects", title: "Projects", singular: "Project", page: false, idPrefix: "PRJ",
    titleField: "name", sub: "Customer projects, budgets and profitability",
    fields: [
      { key: "name", label: "Project", type: "text", required: true, search: true, full: true },
      { key: "customer", label: "Customer", type: "text", required: true, search: true },
      { key: "branch", label: "Branch", type: "select", options: (S.meta.branches || ["Thika", "Muranga"]) },
      { key: "departmentId", label: "Lead department", type: "ref", ref: "departments", refDisplay: function (d) { return d.name; } },
      { key: "managerId", label: "Project manager", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "teamIds", label: "Team", type: "tags", hideInTable: true, hideInForm: true },
      { key: "startDate", label: "Start", type: "date" },
      { key: "endDate", label: "Target end", type: "date" },
      { key: "quotedValue", label: "Quoted value", type: "money" },
      { key: "budget", label: "Budget", type: "money" },
      { key: "status", label: "Status", type: "select", options: ["Planned", "In progress", "On hold", "Completed", "Cancelled"], badge: { Planned: "slate", "In progress": "cyan", "On hold": "amber", Completed: "green", Cancelled: "red" } },
      { key: "progress", label: "Progress %", type: "number" },
      { key: "risk", label: "Risk", type: "select", options: ["Low", "Medium", "High"], badge: { Low: "green", Medium: "amber", High: "red" } },
      { key: "description", label: "Scope", type: "textarea", hideInTable: true }
    ],
    defaultSort: "startDate", filters: []
  });

  E.define({
    key: "milestones", collection: "milestones", title: "Milestones", singular: "Milestone", page: false, idPrefix: "MS",
    titleField: "name",
    fields: [
      { key: "projectId", label: "Project", type: "ref", ref: "projects", refDisplay: function (p) { return p.name; }, required: true },
      { key: "name", label: "Milestone", type: "text", required: true },
      { key: "dueDate", label: "Due", type: "date" },
      { key: "status", label: "Status", type: "select", options: ["Pending", "Completed", "At risk"], badge: { Pending: "slate", Completed: "green", "At risk": "red" } },
      { key: "completedAt", label: "Completed", type: "date" },
      { key: "weight", label: "Weight %", type: "number" }
    ],
    defaultSort: "dueDate"
  });

  E.define({
    key: "projectExpenses", collection: "projectExpenses", title: "Project expenses", singular: "Expense", page: false, idPrefix: "EXP",
    titleField: "description",
    fields: [
      { key: "projectId", label: "Project", type: "ref", ref: "projects", refDisplay: function (p) { return p.name; }, required: true },
      { key: "date", label: "Date", type: "date", required: true },
      { key: "category", label: "Category", type: "select", options: ["Materials", "Labour", "Transport", "Subcontract", "Installation", "Other"] },
      { key: "description", label: "Description", type: "text", required: true, full: true },
      { key: "amount", label: "Amount", type: "money", required: true },
      { key: "supplierId", label: "Supplier", type: "ref", ref: "suppliers", refDisplay: function (s) { return s.name; } },
      { key: "approvedBy", label: "Approved by", type: "ref", ref: "employees", refDisplay: function (e) { return e.fullName; } },
      { key: "status", label: "Status", type: "select", options: ["Pending", "Approved", "Paid"], badge: { Pending: "amber", Approved: "cyan", Paid: "green" } }
    ],
    defaultSort: "date"
  });

  C.pages.projects = {
    render: function () {
      var v = S.view.projects;
      if (v.projectId) return projectDetail(v.projectId);
      var rows = C.coll("projects").slice();
      if (S.ui.branch !== "All") rows = rows.filter(function (p) { return p.branch === S.ui.branch; });
      if (v.status) rows = rows.filter(function (p) { return p.status === v.status; });
      if (v.q) {
        var q = v.q.toLowerCase();
        rows = rows.filter(function (p) { return (p.name + " " + p.customer + " " + p.id).toLowerCase().indexOf(q) !== -1; });
      }
      rows.sort(function (a, b) { return (b.startDate || "").localeCompare(a.startDate || ""); });

      var active = rows.filter(function (p) { return p.status === "In progress"; });
      var quoted = C.sum(rows, function (p) { return p.quotedValue; });
      var spent = C.sum(rows, function (p) { return p.expenses; });
      var profit = quoted - spent;

      var cards = rows.map(function (p) {
        var margin = p.quotedValue ? C.pctOf(p.quotedValue - p.expenses, p.quotedValue) : 0;
        var tone = p.status === "Completed" ? "green" : p.status === "On hold" ? "amber" : p.status === "Planned" ? "slate" : "cyan";
        return '<button class="card" data-action="projectOpen" data-id="' + p.id + '" style="text-align:left;cursor:pointer;border:1px solid var(--border-soft);padding:0;overflow:hidden">' +
          '<div style="padding:15px 16px">' +
          '<div class="row" style="gap:6px;margin-bottom:7px;flex-wrap:wrap"><span class="badge ' + tone + '">' + C.esc(p.status) + "</span>" +
          '<span class="badge muted">' + C.esc(p.id) + "</span>" +
          (p.risk === "High" ? '<span class="badge red">High risk</span>' : "") + "</div>" +
          '<div style="font-size:13.5px;font-weight:620;line-height:1.35;color:var(--text);min-height:38px">' + C.esc(p.name) + "</div>" +
          '<div class="tiny muted" style="margin-top:2px">' + C.esc(p.customer) + "</div>" +
          '<div class="row" style="margin-top:12px;justify-content:space-between;font-size:11.5px;color:var(--muted)">' +
          "<span>Progress</span><b style=\"color:var(--text)\">" + (p.progress || 0) + "%</b></div>" +
          '<div class="meter" style="margin-top:5px"><i style="width:' + (p.progress || 0) + '%"></i></div>' +
          '<div class="row" style="margin-top:13px;gap:12px">' +
          '<div><div class="tiny faint">Quoted</div><b style="font-size:12.5px">' + C.money(p.quotedValue, true) + "</b></div>" +
          '<div><div class="tiny faint">Spent</div><b style="font-size:12.5px">' + C.money(p.expenses, true) + "</b></div>" +
          '<div><div class="tiny faint">Margin</div><b style="font-size:12.5px;color:' + (margin >= 30 ? "var(--ok)" : margin >= 15 ? "var(--warn)" : "var(--danger)") + '">' + C.pct(margin, 0) + "</b></div>" +
          "</div></div></button>";
      }).join("");

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi c-info"><div class="kpi-label">Projects</div><div class="kpi-value">' + rows.length +
            '</div><div class="kpi-foot">' + active.length + " in progress</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Quoted value</div><div class="kpi-value" style="font-size:22px">' + C.money(quoted, true) +
            '</div><div class="kpi-foot">across all projects</div></div>' +
          '<div class="kpi c-yellow"><div class="kpi-label">Spent to date</div><div class="kpi-value" style="font-size:22px">' + C.money(spent, true) +
            '</div><div class="kpi-foot">' + C.pct(C.pctOf(spent, quoted), 0) + " of quoted</div></div>" +
          '<div class="kpi c-magenta"><div class="kpi-label">Gross profit</div><div class="kpi-value" style="font-size:22px">' + C.money(profit, true) +
            '</div><div class="kpi-foot">' + C.pct(C.pctOf(profit, quoted), 0) + " margin</div></div>" +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius)">' +
          '<input class="input search" id="projSearch" data-input="projSearch" placeholder="Search project or customer…" value="' + C.esc(v.q) + '">' +
          '<select class="select" data-change="projStatus">' + C.ui.options(["Planned", "In progress", "On hold", "Completed", "Cancelled"], v.status, "Any status") + "</select>" +
          '<span class="spacer"></span>' +
          '<span class="filter-count"><b>' + rows.length + "</b> projects</span>" +
          '<button class="btn sm" data-action="projExport">' + C.icon("download") + "CSV</button>" +
          '<button class="btn sm primary" data-action="projNew">' + C.icon("plus") + "Project</button>" +
        "</div></div>" +
        '<div class="grid cols-3">' + cards + "</div>" +
        "</div>";
    }
  };

  C.inputs.projSearch = C.debounce(function (d, el) { S.view.projects.q = el.value; C.render(); }, 170);
  C.changes.projStatus = function (d, el) { S.view.projects.status = el.value; C.render(); };
  C.actions.projNew = function () {
    E.openModal(E.entities.projects, null, { status: "Planned", progress: 0, risk: "Low", startDate: C.todayISO(), branch: S.ui.branch !== "All" ? S.ui.branch : "Thika" });
  };
  C.actions.projExport = function () {
    var rows = C.coll("projects");
    var cols = [
      { key: "id", label: "ID" }, { key: "name", label: "Project" }, { key: "customer", label: "Customer" },
      { key: "status", label: "Status" }, { key: "managerId", label: "Manager", value: function (r) { return C.empName(r.managerId); } },
      { key: "quotedValue", label: "Quoted" }, { key: "budget", label: "Budget" }, { key: "expenses", label: "Spent" },
      { value: function (r) { return r.quotedValue - r.expenses; }, label: "Profit" },
      { key: "startDate", label: "Start" }, { key: "endDate", label: "End" }
    ];
    C.download("benykyms-projects.csv", C.toCSV(rows, cols), "text/csv;charset=utf-8");
    C.toast("Projects exported.");
  };

  C.actions.projectOpen = function (d) {
    S.view.projects.projectId = d.id;
    C.render();
    window.scrollTo(0, 0);
  };
  C.actions.projectBack = function () {
    S.view.projects.projectId = "";
    C.render();
  };

  function projectDetail(id) {
    var p = C.byId("projects", id);
    if (!p) return C.ui.empty("folder", "Project not found");
    var manager = C.emp(p.managerId);
    var team = (p.teamIds || []).map(function (id) { return C.emp(id); }).filter(Boolean);
    var ms = C.coll("milestones").filter(function (m) { return m.projectId === id; })
      .sort(function (a, b) { return (a.dueDate || "").localeCompare(b.dueDate || ""); });
    var exp = C.coll("projectExpenses").filter(function (x) { return x.projectId === id; })
      .sort(function (a, b) { return (b.date || "").localeCompare(a.date || ""); });
    var ts = C.coll("tasks").filter(function (t) { return t.projectId === id; });
    var profit = p.quotedValue - C.sum(exp, function (x) { return x.amount; });
    var margin = p.quotedValue ? C.pctOf(profit, p.quotedValue) : 0;
    var budgetUsed = p.budget ? C.pctOf(C.sum(exp, function (x) { return x.amount; }), p.budget) : 0;

    return '<div class="stack">' +
      '<div class="row wrap">' +
        '<button class="btn sm" data-action="projectBack">' + C.icon("chevronRight", "") + "All projects</button>" +
        '<span class="badge ' + (p.status === "Completed" ? "green" : p.status === "On hold" ? "amber" : "cyan") + '">' + C.esc(p.status) + "</span>" +
        '<span class="badge muted">' + C.esc(p.id) + "</span>" +
        '<span class="spacer"></span>' +
        '<button class="btn sm" data-action="msNew" data-project="' + p.id + '">' + C.icon("plus") + "Milestone</button>" +
        '<button class="btn sm" data-action="expNew" data-project="' + p.id + '">' + C.icon("plus") + "Expense</button>" +
        '<button class="btn sm" data-action="projEdit" data-id="' + p.id + '">' + C.icon("edit") + "Edit</button>" +
      "</div>" +

      '<div class="card"><div class="card-body">' +
        '<div class="row wrap" style="justify-content:space-between;align-items:flex-start;gap:16px">' +
          "<div style=\"min-width:0\"><h2 style=\"font-size:20px\">" + C.esc(p.name) + "</h2>" +
          '<div class="tiny muted" style="margin-top:4px">' + C.esc(p.customer) + " · " + C.esc(p.branch) + " · managed by " +
          C.esc(manager ? manager.fullName : "—") + "</div></div>" +
          '<div style="text-align:right"><div class="tiny faint">Margin</div>' +
          '<div style="font-size:24px;font-weight:700;color:' + (margin >= 30 ? "var(--ok)" : margin >= 15 ? "var(--warn)" : "var(--danger)") + '">' + C.pct(margin, 0) + "</div></div>" +
        "</div>" +
        '<div class="kpi-grid" style="margin-top:16px;grid-template-columns:repeat(4,1fr)">' +
          '<div class="kpi"><div class="kpi-label">Quoted</div><div class="kpi-value" style="font-size:19px">' + C.money(p.quotedValue, true) + "</div></div>" +
          '<div class="kpi"><div class="kpi-label">Budget</div><div class="kpi-value" style="font-size:19px">' + C.money(p.budget, true) + "</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Spent</div><div class="kpi-value" style="font-size:19px">' +
            C.money(C.sum(exp, function (x) { return x.amount; }), true) + '</div><div class="kpi-foot">' + C.pct(budgetUsed, 0) + " of budget</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Gross profit</div><div class="kpi-value" style="font-size:19px">' + C.money(profit, true) + "</div></div>" +
        "</div>" +
        '<div class="row" style="margin-top:14px;justify-content:space-between;font-size:11.5px;color:var(--muted)">' +
          "<span>Overall progress</span><b style=\"color:var(--text)\">" + (p.progress || 0) + "%</b></div>" +
        '<div class="meter" style="margin-top:5px"><i style="width:' + (p.progress || 0) + '%"></i></div>' +
        (p.description ? '<div class="hint" style="margin-top:12px">' + C.esc(p.description) + "</div>" : "") +
        (team.length ? '<div class="row wrap" style="gap:6px;margin-top:14px">' + team.map(function (t) {
          return '<span class="badge muted">' + C.esc(t.fullName) + " · " + C.esc(t.position) + "</span>";
        }).join("") + "</div>" : "") +
      "</div></div>" +

      '<div class="grid split-1-2">' +
        '<div class="card"><div class="card-head"><div><h3>Milestones</h3><p>Click to toggle complete</p></div></div><div class="card-body tight">' +
          (ms.length ? ms.map(function (m) {
            var cls = m.status === "Completed" ? "green" : m.status === "At risk" ? "red" : "slate";
            return '<button class="row" data-action="msToggle" data-id="' + m.id + '" style="width:100%;text-align:left;background:transparent;border:0;cursor:pointer;padding:8px;border-radius:8px">' +
              '<span style="width:16px;height:16px;border-radius:5px;border:1px solid var(--border);display:grid;place-items:center;flex:none;background:' +
              (m.status === "Completed" ? "rgba(52,211,153,.16)" : "transparent") + '">' +
              (m.status === "Completed" ? '<span style="color:var(--ok);font-size:10px">✓</span>' : "") + "</span>" +
              '<span style="min-width:0;flex:1"><span style="display:block;font-size:12.5px;' +
              (m.status === "Completed" ? "text-decoration:line-through;color:var(--muted)" : "color:var(--text)") + '">' + C.esc(m.name) + "</span>" +
              '<span class="tiny muted">due ' + C.dateShort(m.dueDate) + "</span></span>" +
              '<span class="badge ' + cls + '">' + C.esc(m.status) + "</span></button>";
          }).join("") : C.ui.empty("check", "No milestones")) + "</div></div>" +

        '<div class="card"><div class="card-head"><div><h3>Expenses</h3><p>Materials, labour and installation</p></div>' +
          '<div class="right"><span class="badge muted">' + exp.length + "</span></div></div>" +
          '<div class="table-wrap" style="max-height:320px;overflow-y:auto"><table class="data"><thead><tr>' +
          '<th>Date</th><th>Item</th><th>Category</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>' +
          (exp.length ? exp.map(function (x) {
            return "<tr><td class=\"tiny nowrap\">" + C.dateFmt(x.date) + '</td><td class="truncate" style="max-width:200px">' + C.esc(x.description) +
              "</td><td class=\"tiny muted\">" + C.esc(x.category) + '</td><td class="num">' + C.money(x.amount) +
              '</td><td><span class="badge ' + (x.status === "Paid" ? "green" : x.status === "Approved" ? "cyan" : "amber") + '">' + C.esc(x.status) + "</span></td></tr>";
          }).join("") : '<tr><td colspan="5">' + C.ui.empty("receipt", "No expenses yet") + "</td></tr>") +
          "</tbody></table></div></div>" +
      "</div>" +

      '<div class="card"><div class="card-head"><div><h3>Linked tasks</h3><p>Work feeding this project</p></div></div>' +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Task</th><th>Assignee</th><th>Status</th><th>Deadline</th></tr></thead><tbody>' +
        (ts.length ? ts.map(function (t) {
          return '<tr class="clickable" data-action="taskOpen" data-id="' + t.id + '">' +
            "<td>" + C.esc(t.title) + '</td><td class="tiny">' + C.esc(C.empName(t.assignedTo)) +
            '</td><td><span class="badge ' + STATUS_TONE[t.status] + '">' + C.esc(t.status) + "</span></td>" +
            '<td class="tiny nowrap">' + C.dateFmt(t.dueDate) + "</td></tr>";
        }).join("") : '<tr><td colspan="4">' + C.ui.empty("checkSquare", "No tasks linked yet") + "</td></tr>") +
        "</tbody></table></div></div>" +
      "</div>";
  }

  C.actions.projEdit = function (d) {
    var p = C.byId("projects", d.id);
    if (p) E.openModal(E.entities.projects, p);
  };
  C.actions.msNew = function (d) {
    E.openModal(E.entities.milestones, null, { projectId: d.project, status: "Pending", weight: 20, dueDate: C.todayISO() });
  };
  C.actions.expNew = function (d) {
    E.openModal(E.entities.projectExpenses, null, { projectId: d.project, date: C.todayISO(), status: "Pending", category: "Materials" });
  };
  C.actions.msToggle = function (d) {
    var m = C.byId("milestones", d.id);
    if (!m) return;
    m.status = m.status === "Completed" ? "Pending" : "Completed";
    m.completedAt = m.status === "Completed" ? C.todayISO() : null;
    C.persist(); C.render();
  };
  C.openTask = openTask;
})();
