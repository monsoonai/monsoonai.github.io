/* ==========================================================================
   Benykyms EBMS — Leave approval authority (RBAC)
   Approvers: Thika BM, Murang'a BM (own branch), HR Manager and both Directors
   (both branches). No self-approval. Decisions are locked and audited.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state;

  var APPROVERS = ["EMP-005", "EMP-006", "EMP-003", "EMP-001", "EMP-002"];
  var TYPE_BALANCE = {
    Annual: "leaveBalanceAnnual", Sick: "leaveBalanceSick",
    Compassionate: "leaveBalanceCompassionate"
  };

  function coll(k) { return C.coll(k); }
  function emp(id) { return C.emp(id); }
  function norm(b) { return /murang/i.test(b || "") ? "Muranga" : (b || "Thika"); }
  function today() { return C.todayISO(); }

  // The demo has role switching rather than logins; resolve the acting employee
  // from the role, and use the same functions for both UI and decision guards.
  function actor() {
    var role = S.ui.role;
    var list = coll("employees");
    function byPosition(re, branch) {
      return list.find(function (e) {
        return re.test(e.position) && (!branch || norm(e.branch) === branch);
      });
    }
    if (role === "director") return byPosition(/director/i) || list[0];
    if (role === "hr") return byPosition(/hr manager/i) || list[0];
    if (role === "bm_thika") return byPosition(/branch manager/i, "Thika") || list[0];
    if (role === "bm_muranga") return byPosition(/branch manager/i, "Muranga") || list[0];
    if (role === "marketing") return byPosition(/head of marketing/i) || list[0];
    if (role === "ops_muranga") return byPosition(/operational head/i) || list[0];
    return (C.hr && C.hr.currentEmployee()) || list[0];
  }
  function isApprover(e) { return !!e && APPROVERS.indexOf(e.id) !== -1; }
  function isBranchManager(e) { return !!e && /branch manager/i.test(e.position); }

  function canDecide(leave) {
    var a = actor();
    if (!a || !isApprover(a)) return false;
    if (!leave || leave.status !== "Pending") return false;
    if (a.id === leave.employeeId) return false;
    if (isBranchManager(a)) {
      var e = emp(leave.employeeId);
      return !!e && norm(e.branch) === norm(a.branch);
    }
    return true;
  }
  function canWithdraw(leave) {
    var a = actor();
    if (!a || leave.status !== "Pending") return false;
    return a.id === leave.employeeId || S.ui.role === "hr" || S.ui.role === "director";
  }
  function canCancelApproved(leave) {
    return leave.status === "Approved" && (S.ui.role === "hr" || S.ui.role === "director");
  }
  function canReopen(leave) {
    var a = actor();
    return isApprover(a) && ["Approved", "Rejected", "Cancelled"].indexOf(leave.status) !== -1;
  }
  function employeeLeaves() {
    var a = actor();
    var all = coll("leaveRequests").slice();
    if (!a) return all;
    if (S.ui.role === "hr" || S.ui.role === "director") return all;
    if (S.ui.role === "bm_thika" || S.ui.role === "bm_muranga") {
      var branch = norm(a.branch);
      return all.filter(function (l) {
        var e = emp(l.employeeId);
        return e && norm(e.branch) === branch;
      });
    }
    return all.filter(function (l) { return l.employeeId === a.id; });
  }

  function audit(leave, action, comment) {
    var a = actor();
    coll("leaveDecisions").unshift({
      id: C.nextId("LVD", coll("leaveDecisions")),
      leaveId: leave.id, action: action,
      actorId: a ? a.id : "", actorName: a ? a.fullName : S.ui.role,
      actorRole: a ? (a.systemRole || a.position) : S.ui.role,
      comment: comment || "", at: new Date().toISOString()
    });
  }
  function notify(employeeId, title, body) {
    coll("notifications").unshift({
      id: C.nextId("NTF", coll("notifications")),
      employeeId: employeeId, title: title, body: body,
      read: false, at: new Date().toISOString(), link: "leave"
    });
  }
  function adjustBalance(leave, sign) {
    var e = emp(leave.employeeId);
    var field = TYPE_BALANCE[leave.type];
    if (!e || !field) return;
    e[field] = Math.max(0, (Number(e[field]) || 0) + sign * (Number(leave.days) || 0));
  }

  function daysBetween(from, to) {
    if (!from || !to) return 1;
    var a = new Date(from + "T00:00:00"), b = new Date(to + "T00:00:00");
    return Math.max(1, Math.round((b - a) / 86400000) + 1);
  }

  // ---------------------------------------------------------------- page
  C.pages.leave = {
    render: function () {
      var v = S.view.leave || (S.view.leave = { tab: "Pending", q: "" });
      var all = employeeLeaves();
      var tab = v.tab || "Pending";
      var rows = all.filter(function (l) { return tab === "All" || l.status === tab; });
      if (v.q) {
        var q = v.q.toLowerCase();
        rows = rows.filter(function (l) {
          return (C.empName(l.employeeId) + " " + l.reason + " " + l.type).toLowerCase().indexOf(q) !== -1;
        });
      }
      rows.sort(function (a, b) { return (b.from || "").localeCompare(a.from || ""); });
      var me = actor();
      var pending = all.filter(function (l) { return l.status === "Pending"; });
      var mine = coll("notifications").filter(function (n) { return n.employeeId === (me ? me.id : ""); }).slice(0, 5);

      return '<div class="stack">' +
        '<div class="callout">' + C.icon("shieldCheck") + "<div><b>Approval authority:</b> Thika Branch Manager (Thika staff), Murang'a Branch Manager (Murang'a staff), HR Manager and both Directors (both branches). Employees cannot approve their own leave.</div></div>" +
        '<div class="kpi-grid">' +
          '<div class="kpi c-yellow"><div class="kpi-label">Pending</div><div class="kpi-value">' + pending.length + "</div><div class=\"kpi-foot\">waiting for a decision</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Approved</div><div class="kpi-value">' + all.filter(function (l) { return l.status === "Approved"; }).length + "</div></div>" +
          '<div class="kpi c-danger"><div class="kpi-label">Rejected</div><div class="kpi-value">' + all.filter(function (l) { return l.status === "Rejected"; }).length + "</div></div>" +
          '<div class="kpi"><div class="kpi-label">Days requested</div><div class="kpi-value">' + C.sum(all, function (l) { return l.days; }) + "</div></div>" +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<div class="segmented">' + ["Pending", "Approved", "Rejected", "Cancelled", "All"].map(function (t) {
            return '<button class="' + (tab === t ? "active" : "") + '" data-action="leaveTab" data-tab="' + t + '">' + t + "</button>";
          }).join("") + "</div>" +
          '<input class="input search" id="leaveSearch" data-input="leaveSearch" placeholder="Search staff or reason…" value="' + C.esc(v.q || "") + '">' +
          '<span class="spacer"></span><span class="filter-count"><b>' + rows.length + "</b> requests</span>" +
          '<button class="btn sm primary" data-action="leaveNew">' + C.icon("plus") + "Request leave</button>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 470px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Employee</th><th>Type</th><th>From → To</th><th class=\"num\">Days</th><th>Reason</th><th>Status</th><th>Decision</th><th class=\"num\">Actions</th></tr></thead><tbody>" +
        (rows.length ? rows.map(function (l) {
          var e = emp(l.employeeId) || {};
          var tone = l.status === "Approved" ? "green" : l.status === "Pending" ? "amber" : l.status === "Rejected" ? "red" : "slate";
          var canApprove = canDecide(l);
          var actions = "";
          if (canApprove) {
            actions += '<button class="btn sm" data-action="leaveApprove" data-id="' + l.id + '">Approve</button>' +
              '<button class="btn sm ghost" data-action="leaveReject" data-id="' + l.id + '">Reject</button>';
          }
          if (canWithdraw(l)) actions += '<button class="btn sm ghost" data-action="leaveCancel" data-id="' + l.id + '">Withdraw</button>';
          if (canCancelApproved(l)) actions += '<button class="btn sm ghost" data-action="leaveCancel" data-id="' + l.id + '">Cancel</button>';
          if (canReopen(l)) actions += '<button class="btn sm ghost" data-action="leaveReopen" data-id="' + l.id + '">Reopen</button>';
          var decision = l.decidedBy
            ? '<div class="cell-main" style="font-size:11.5px">' + C.esc(l.decidedBy) + '</div><div class="cell-sub">' + C.esc(l.decisionComment || l.approverRole || "") + "</div>"
            : '<span class="faint tiny">—</span>';
          return "<tr><td><span class=\"cell-main\">" + C.esc(e.fullName || "—") + '</span><div class="cell-sub">' + C.esc(e.number || "") + " · " + C.esc(norm(e.branch)) + "</div></td>" +
            "<td>" + C.esc(l.type) + '</td><td class="tiny nowrap">' + C.dateFmt(l.from) + " → " + C.dateFmt(l.to) + '</td><td class="num">' + l.days + "</td>" +
            '<td class="tiny muted truncate" style="max-width:170px">' + C.esc(l.reason || "—") + "</td>" +
            '<td><span class="badge ' + tone + '">' + C.esc(l.status) + "</span></td>" +
            "<td>" + decision + "</td>" +
            '<td class="actions">' + (actions || '<span class="faint tiny">Locked</span>') + "</td></tr>";
        }).join("") : '<tr><td colspan="8">' + C.ui.empty("calendar", "No leave requests", "Submit a request to start the approval flow.") + "</td></tr>") +
        "</tbody></table></div></div>" +
        (mine.length ? '<div class="card"><div class="card-head"><div><h3>My notifications</h3><p>Leave decisions and submissions</p></div></div><div class="card-body tight">' +
          mine.map(function (n) {
            return '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px;border-bottom:1px solid var(--border-soft)">' +
              '<span><b>' + C.esc(n.title) + "</b> · " + C.esc(n.body) + '</span><span class="tiny faint">' + C.timeAgo(n.at) + "</span></div>";
          }).join("") + "</div></div>" : "") +
        "</div>";
    }
  };

  C.actions.leaveTab = function (d) { S.view.leave.tab = d.tab; C.render(); };
  C.inputs.leaveSearch = C.debounce(function (d, el) { S.view.leave.q = el.value; C.render(); }, 170);

  // ---------------------------------------------------------------- request
  C.actions.leaveNew = function () { openRequest(); };

  function openRequest() {
    var me = actor();
    var canChoose = S.ui.role === "hr" || S.ui.role === "director";
    var employees = coll("employees").filter(function (e) { return e.status !== "Exited"; });
    C.openLayer('<div class="modal wide" role="dialog" aria-modal="true" aria-label="New leave request">' +
      '<div class="modal-head"><div><h2>New leave request</h2><p>Routed to your Branch Manager; HR and Directors can also decide.</p></div>' +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body"><div class="form-grid">' +
        '<div class="field full"><span>Employee</span>' + (canChoose
          ? '<select class="select" id="lvEmp">' + employees.map(function (e) {
              return '<option value="' + e.id + '"' + (me && e.id === me.id ? " selected" : "") + ">" + C.esc(e.fullName) + " · " + C.esc(e.branch) + "</option>";
            }).join("") + "</select>"
          : '<input class="input" id="lvEmp" value="' + C.esc(me ? me.fullName : "") + '" disabled>') + "</div>" +
        '<div class="field"><span>Type</span><select class="select" id="lvType">' +
          ["Annual", "Sick", "Compassionate", "Study", "Maternity", "Paternity"].map(function (t) { return "<option>" + t + "</option>"; }).join("") + "</select></div>" +
        '<div class="field"><span>Days</span><input class="input" id="lvDays" type="number" min="1" value="1"></div>' +
        '<div class="field"><span>From</span><input class="input" type="date" id="lvFrom" value="' + today() + '"></div>' +
        '<div class="field"><span>To</span><input class="input" type="date" id="lvTo" value="' + today() + '"></div>' +
        '<div class="field full"><span>Reason</span><input class="input" id="lvReason" placeholder="Reason for leave"></div>' +
        '<div class="field full"><span>Handover notes</span><textarea class="textarea" id="lvHandover" placeholder="Who covers your work?"></textarea></div>' +
      "</div></div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="lvSave">Submit request</button></div></div>');

    function recalc() {
      var d = daysBetween(document.getElementById("lvFrom").value, document.getElementById("lvTo").value);
      document.getElementById("lvDays").value = d;
    }
    document.getElementById("lvFrom").addEventListener("change", recalc);
    document.getElementById("lvTo").addEventListener("change", recalc);
    document.getElementById("lvSave").addEventListener("click", function () {
      var empId = canChoose ? document.getElementById("lvEmp").value : (me ? me.id : "");
      var e = emp(empId);
      if (!e) { C.toast("Choose an employee.", "error"); return; }
      var from = document.getElementById("lvFrom").value, to = document.getElementById("lvTo").value;
      if (!from || !to || to < from) { C.toast("Check the leave dates.", "error"); return; }
      var days = Number(document.getElementById("lvDays").value) || daysBetween(from, to);
      var bm = coll("employees").find(function (x) {
        return /branch manager/i.test(x.position) && norm(x.branch) === norm(e.branch);
      });
      var rec = {
        id: C.nextId("LV", coll("leaveRequests")), employeeId: e.id, branch: e.branch,
        type: document.getElementById("lvType").value,
        from: from, to: to, days: days, reason: document.getElementById("lvReason").value,
        handover: document.getElementById("lvHandover").value, status: "Pending",
        submittedAt: new Date().toISOString(), submittedBy: me ? me.fullName : "",
        routedTo: bm ? bm.id : "EMP-003", requestedAt: today()
      };
      coll("leaveRequests").unshift(rec);
      if (window.CLOUD_MODE) {
        // RLS only lets staff write their own leave row. Approvers see it through
        // the shared leave inbox; audit/notification rows are created server-side
        // on decision, so do not queue cross-user records here.
        C.persist(); C.closeLayer(); C.render();
        C.toast("Leave request submitted to " + (bm ? bm.fullName : "HR") + ".");
        return;
      }
      audit(rec, "submitted", "Application submitted");
      if (bm) notify(bm.id, "Leave request awaiting your decision", e.fullName + " · " + rec.type + " · " + days + " day(s)");
      notify("EMP-003", "Leave request submitted", e.fullName + " · " + rec.type + " · " + days + " day(s)");
      C.persist(); C.closeLayer(); C.render();
      C.toast("Leave request submitted to " + (bm ? bm.fullName : "HR") + ".");
    });
  }

  // ---------------------------------------------------------------- decisions
  C.actions.leaveApprove = function (d) { openDecision(d.id, "Approved"); };
  C.actions.leaveReject = function (d) { openDecision(d.id, "Rejected"); };

  function openDecision(id, decision) {
    var l = C.byId("leaveRequests", id);
    if (!l) return;
    if (!canDecide(l)) { C.toast("You are not authorised to decide this request.", "error"); return; }
    var e = emp(l.employeeId) || {};
    C.openLayer('<div class="modal" role="dialog" aria-modal="true" aria-label="Leave decision">' +
      '<div class="modal-head"><div><h2>' + (decision === "Approved" ? "Approve" : "Reject") + " leave</h2>" +
        "<p>" + C.esc(e.fullName) + " · " + C.esc(l.type) + " · " + l.days + " day(s)</p></div>" +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body">' +
        '<div class="detail-grid">' +
          '<div class="detail"><span class="k">From</span><span class="v">' + C.dateFmt(l.from) + "</span></div>" +
          '<div class="detail"><span class="k">To</span><span class="v">' + C.dateFmt(l.to) + "</span></div>" +
          '<div class="detail"><span class="k">Reason</span><span class="v">' + C.esc(l.reason || "—") + "</span></div>" +
          '<div class="detail"><span class="k">Handover</span><span class="v">' + C.esc(l.handover || "—") + "</span></div>" +
        "</div>" +
        '<div class="field" style="margin-top:14px"><span>' + (decision === "Rejected" ? "Rejection reason (required)" : "Comment (optional)") + "</span>" +
          '<textarea class="textarea" id="lvComment"></textarea></div>' +
      "</div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn ' + (decision === "Rejected" ? "danger" : "primary") + '" id="lvDecide">' + decision + "</button></div></div>");
    document.getElementById("lvDecide").addEventListener("click", function () {
      var comment = document.getElementById("lvComment").value.trim();
      if (decision === "Rejected" && !comment) { C.toast("A rejection reason is required.", "error"); return; }
      decide(l, decision, comment);
    });
  }

  async function decide(l, decision, comment) {
    if (!canDecide(l)) { C.toast("You are not authorised to decide this request.", "error"); return; }
    if (window.CLOUD_MODE && window.CLOUD_DECIDE_LEAVE) {
      try {
        await window.CLOUD_DECIDE_LEAVE(l.id, decision, comment);
        C.closeLayer();
        if (window.CLOUD_RELOAD) await window.CLOUD_RELOAD();
        C.render();
        C.toast("Leave " + decision.toLowerCase() + ".");
      } catch (e) { C.toast(e.message, "error"); }
      return;
    }
    var a = actor();
    l.status = decision;
    l.decision = decision;
    l.decidedAt = new Date().toISOString();
    l.decidedBy = a.fullName;
    l.decidedById = a.id;
    l.approverRole = a.position;
    l.decisionComment = comment;
    if (decision === "Approved" && !l.balanceDeducted) {
      adjustBalance(l, -1);
      l.balanceDeducted = true;
    }
    audit(l, decision === "Approved" ? "approved" : "rejected", comment);
    notify(l.employeeId, "Leave " + decision.toLowerCase(), (decision === "Approved" ? "Approved by " : "Rejected by ") + a.fullName + (comment ? " · " + comment : ""));
    C.persist(); C.closeLayer(); C.render();
    C.toast("Leave " + decision.toLowerCase() + ".");
  }

  // ---------------------------------------------------------------- cancel / reopen
  C.actions.leaveCancel = function (d) {
    var l = C.byId("leaveRequests", d.id);
    if (!l) return;
    var a = actor();
    var allowed = canWithdraw(l) || canCancelApproved(l);
    if (!allowed) { C.toast("You are not authorised to cancel this request.", "error"); return; }
    C.ui.confirm({
      title: "Cancel this leave request?", text: "The request will be marked Cancelled and kept in the audit trail.",
      confirmLabel: "Cancel request",
      onConfirm: async function () {
        if (window.CLOUD_MODE && window.CLOUD_CANCEL_LEAVE) {
          try {
            await window.CLOUD_CANCEL_LEAVE(l.id);
            if (window.CLOUD_RELOAD) await window.CLOUD_RELOAD();
            C.render();
            C.toast("Leave request cancelled.");
          } catch (e) { C.toast(e.message, "error"); }
          return;
        }
        if (l.balanceDeducted) { adjustBalance(l, 1); l.balanceDeducted = false; }
        l.status = "Cancelled"; l.cancelledAt = new Date().toISOString(); l.cancelledBy = a ? a.fullName : "";
        audit(l, "cancelled", "Request cancelled");
        notify(l.employeeId, "Leave cancelled", "Your " + l.type.toLowerCase() + " leave request was cancelled.");
        C.persist(); C.render();
        C.toast("Leave request cancelled.");
      }
    });
  };

  C.actions.leaveReopen = function (d) {
    var l = C.byId("leaveRequests", d.id);
    if (!l) return;
    if (window.CLOUD_MODE) { C.toast("Reopen is not available in the cloud pilot yet.", "error"); return; }
    if (!canReopen(l)) { C.toast("Only an authorised approver can reopen this request.", "error"); return; }
    C.openLayer('<div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><div><h2>Reopen leave request</h2>' +
      "<p>This reversal is recorded in the audit trail.</p></div></div>" +
      '<div class="modal-body"><div class="field"><span>Reason for reversal</span><textarea class="textarea" id="lvReopenReason"></textarea></div></div>' +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="lvReopen">Reopen</button></div></div>');
    document.getElementById("lvReopen").addEventListener("click", function () {
      var reason = document.getElementById("lvReopenReason").value.trim();
      if (!reason) { C.toast("A reason is required.", "error"); return; }
      if (l.balanceDeducted) { adjustBalance(l, 1); l.balanceDeducted = false; }
      l.status = "Pending"; l.reopenedAt = new Date().toISOString();
      l.decisionComment = "Reopened: " + reason;
      audit(l, "reopened", reason);
      notify(l.employeeId, "Leave request reopened", reason);
      C.persist(); C.closeLayer(); C.render();
      C.toast("Leave request reopened for a new decision.");
    });
  };

  C.leave = {
    actor: actor, canDecide: canDecide, employeeLeaves: employeeLeaves,
    approvers: APPROVERS
  };
})();
