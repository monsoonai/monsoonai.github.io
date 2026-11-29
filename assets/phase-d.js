/* ==========================================================================
   Benykyms EBMS — Phase D: HR records, daily activity ledger, manager review.
   Sensitive employee fields are encrypted at rest with a device key, masked in
   the UI and every reveal is written to an access log.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state;

  var SENSITIVE = [
    ["nationalId", "National ID"], ["kraPin", "KRA PIN"], ["nssfNo", "NSSF"],
    ["shifNo", "SHA"], ["bankAccount", "Bank account"]
  ];
  var STAGES = ["Assigned", "Not Started", "In Progress", "Awaiting Approval", "On Hold", "Under Review", "Completed", "Rework Required"];
  var STAGE_TONE = {
    Assigned: "slate", "Not Started": "slate", "In Progress": "cyan", "Awaiting Approval": "amber",
    "On Hold": "violet", "Under Review": "violet", Completed: "green", "Rework Required": "red"
  };
  var MANAGER_POSITIONS = {
    director: "Managing Director", hr: "HR Manager", finance: "Finance Manager",
    operations: "Production Manager", sales: "Sales Manager"
  };

  function coll(k) { return C.coll(k); }
  function employees() { return coll("employees"); }
  function emp(id) { return C.emp(id); }
  function money(v) { return C.money(v); }
  function num(v) { return C.num(v); }
  function today() { return C.todayISO(); }
  function deptName(id) { return C.deptName(id); }

  function currentEmployee() {
    var pos = MANAGER_POSITIONS[S.ui.role];
    var e = pos ? employees().find(function (x) { return x.position === pos; }) : null;
    if (!e) e = employees().find(function (x) { return x.status === "Active" && /operator|designer|assistant/i.test(x.position); }) || employees()[0];
    return e;
  }
  function isManager() {
    return ["director", "hr", "operations", "sales"].indexOf(S.ui.role) !== -1;
  }
  function canSensitive() { return S.ui.role === "director" || S.ui.role === "hr"; }
  function canSalary() { return ["director", "hr", "finance"].indexOf(S.ui.role) !== -1; }
  function actorName() {
    var e = currentEmployee();
    return e ? e.fullName : S.ui.role;
  }

  // ---------------------------------------------------------------- vault
  var VAULT_KEY = "benykyms.hr.key";
  var KEY = null, FALLBACK = false;

  function b64(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function unb64(str) {
    var raw = atob(str), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function randomBytes(n) {
    var a = new Uint8Array(n);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(a);
    else for (var i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256);
    return a;
  }
  function xorCipher(input, key) {
    var bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
    var out = new Uint8Array(bytes.length);
    for (var i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ key[i % key.length];
    return out;
  }
  async function initVault() {
    if (KEY) return;
    var raw = localStorage.getItem(VAULT_KEY);
    if (!raw) {
      raw = b64(randomBytes(32));
      localStorage.setItem(VAULT_KEY, raw);
    }
    var bytes = unb64(raw);
    if (window.crypto && window.crypto.subtle) {
      KEY = await window.crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
      FALLBACK = false;
    } else {
      KEY = bytes;
      FALLBACK = true;
    }
  }
  async function encryptText(text) {
    await initVault();
    if (FALLBACK) {
      return { v: 0, ct: b64(xorCipher(text, KEY)) };
    }
    var iv = randomBytes(12);
    var buf = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, KEY, new TextEncoder().encode(text));
    return { v: 1, iv: b64(iv), ct: b64(new Uint8Array(buf)) };
  }
  async function decryptText(rec) {
    await initVault();
    if (rec.v === 0) return new TextDecoder().decode(xorCipher(unb64(rec.ct), KEY));
    var buf = await window.crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(rec.iv) }, KEY, unb64(rec.ct));
    return new TextDecoder().decode(buf);
  }
  function sensitiveRecord(employeeId, field) {
    return coll("employeeSensitive").find(function (r) { return r.employeeId === employeeId && r.field === field; });
  }

  async function vaultReady() {
    await initVault();
    for (var i = 0; i < employees().length; i++) {
      var e = employees()[i];
      for (var j = 0; j < SENSITIVE.length; j++) {
        var field = SENSITIVE[j][0];
        if (e[field] && !sensitiveRecord(e.id, field)) {
          var enc = await encryptText(String(e[field]));
          coll("employeeSensitive").push({
            id: "SENS-" + e.id + "-" + field, employeeId: e.id, field: field,
            v: enc.v, iv: enc.iv || "", ct: enc.ct, updatedAt: new Date().toISOString()
          });
          delete e[field];
        } else if (e[field] && sensitiveRecord(e.id, field)) {
          delete e[field];
        }
      }
    }
    C.persist();
  }

  async function reveal(employeeId, field) {
    var employee = emp(employeeId);
    if (!employee) throw new Error("Employee not found.");
    if (field === "salary") {
      if (!canSalary()) throw new Error("You are not allowed to view salary.");
      logAccess(employeeId, "salary");
      return money(employee.salary + (employee.houseAllowance || 0) + (employee.transportAllowance || 0));
    }
    if (!canSensitive()) throw new Error("Only HR and the Director can reveal this field.");
    var rec = sensitiveRecord(employeeId, field);
    if (!rec) {
      if (employee[field]) {
        var enc = await encryptText(String(employee[field]));
        coll("employeeSensitive").push({
          id: "SENS-" + employeeId + "-" + field, employeeId: employeeId, field: field,
          v: enc.v, iv: enc.iv || "", ct: enc.ct, updatedAt: new Date().toISOString()
        });
        var value = employee[field];
        delete employee[field];
        C.persist();
        logAccess(employeeId, field);
        return String(value);
      }
      return "Not recorded";
    }
    var text = await decryptText(rec);
    logAccess(employeeId, field);
    return text;
  }
  function logAccess(employeeId, field) {
    coll("hrAccessLog").unshift({
      id: C.nextId("HRA", coll("hrAccessLog")),
      employeeId: employeeId, field: field, action: "reveal",
      actorRole: S.ui.role, actorName: actorName(), at: new Date().toISOString()
    });
    C.persist();
  }

  // ---------------------------------------------------------------- seed
  function seedDocuments() {
    if (window.REAL_DATA || coll("employeeDocuments").length) return;
    var types = ["Contract", "National ID", "NSSF", "SHA", "Certificate"];
    employees().slice(0, 10).forEach(function (e, i) {
      coll("employeeDocuments").push({
        id: C.nextId("EDOC", coll("employeeDocuments")),
        employeeId: e.id, type: types[i % types.length],
        name: types[i % types.length] + " — " + e.fullName,
        fileRef: "docs/hr/" + e.number + "-" + types[i % types.length].toLowerCase().replace(/\s+/g, "-") + ".pdf",
        expiryDate: i % 3 === 0 ? "2027-0" + ((i % 9) + 1) + "-15" : "",
        uploadedBy: "HR Manager", uploadedAt: "2026-10-0" + ((i % 9) + 1)
      });
    });
  }

  function seedActivities() {
    if (window.REAL_DATA || coll("staffActivities").length) return;
    var pool = employees().filter(function (e) {
      return ["DEP-DIG", "DEP-LFP", "DEP-FINISH", "DEP-DES", "DEP-CNC"].indexOf(e.departmentId) !== -1;
    });
    if (!pool.length) pool = employees().slice(0, 12);
    var titles = [
      "Print and finish campus banners", "Artwork proof for Sacco branch", "Laminate ID cards batch",
      "Cut and bind training manuals", "Install forecourt fascia", "Prepare DTF transfers",
      "Router acrylic signage", "Colour proof for resort menus", "Mount window graphics",
      "Embroidery uniforms batch", "Pack delivery for Cascade", "Prepress check on offset job"
    ];
    var statuses = [
      "Completed", "Completed", "Completed", "Completed", "Completed", "Completed",
      "Awaiting Approval", "Awaiting Approval", "Awaiting Approval", "Awaiting Approval",
      "In Progress", "In Progress", "Assigned", "Rework Required", "Under Review", "On Hold"
    ];
    var customers = ["Cascade Institute", "Mentor Sacco", "Thika Greenery Resort", "Murang'a Water", "Kenya Power"];
    for (var i = 0; i < 24; i++) {
      var e = pool[i % pool.length];
      var stage = statuses[i % statuses.length];
      var day = 20 + (i % 9);
      var date = "2026-11-" + String(day).padStart(2, "0");
      var a = {
        id: C.nextId("ACT", coll("staffActivities")),
        employeeId: e.id, date: date, title: titles[i % titles.length],
        description: titles[i % titles.length] + ". Coordinate with the department supervisor, complete the job card and record the output.",
        branch: e.branch,
        startTime: "08:" + String(10 + (i % 40)).padStart(2, "0"),
        expectedCompletion: date, actualCompletion: stage === "Completed" ? date : "",
        departmentId: e.departmentId, customer: customers[i % customers.length],
        jobRef: "JOB-2026-" + String(100 + i),
        stage: stage, progress: stage === "Completed" ? 100 : stage === "In Progress" ? 45 + (i % 40) : stage === "Assigned" ? 0 : 70,
        challenges: i % 4 === 0 ? "Material delivery delayed by supplier." : "",
        output: stage === "Completed" ? "Job completed and handed to dispatch." : "",
        attachments: i % 3 === 0 ? [{ name: "job-photo.jpg", type: "image" }] : [],
        managerId: (employees().find(function (x) { return x.position === "Production Manager"; }) || {}).id || "",
        reviewStatus: stage === "Awaiting Approval" ? "Submitted" : stage === "Completed" ? "Approved" : "Draft",
        escalated: false, createdAt: date, updatedAt: date
      };
      coll("staffActivities").push(a);
      if (stage === "Completed" || stage === "Awaiting Approval") {
        coll("activityReviews").unshift({
          id: C.nextId("AREV", coll("activityReviews")), activityId: a.id,
          managerId: a.managerId, managerName: "Production Manager",
          decision: stage === "Completed" ? "approved" : "pending",
          comment: stage === "Completed" ? "Good output, on time." : "",
          at: stage === "Completed" ? date : ""
        });
      }
      if (i % 5 === 0) {
        coll("activityComments").unshift({
          id: C.nextId("ACOM", coll("activityComments")), activityId: a.id,
          authorId: a.managerId, authorName: "Production Manager",
          text: "Please attach the final job card photo.", type: "comment", at: date
        });
      }
    }
  }

  async function migrate() {
    seedDocuments();
    seedActivities();
    try { await vaultReady(); } catch (e) { console.error("HR vault", e); }
  }
  window.__EBMS_MIGRATIONS__ = window.__EBMS_MIGRATIONS__ || [];
  window.__EBMS_MIGRATIONS__.push(function () {
    C.hr.ready = migrate();
  });

  // ---------------------------------------------------------------- HR records page
  S.view.hrRecords = S.view.hrRecords || { q: "", dept: "", branch: "", status: "" };
  var HRV = S.view.hrRecords;

  function filteredEmployees() {
    var rows = employees().slice();
    if (HRV.dept) rows = rows.filter(function (e) { return e.departmentId === HRV.dept; });
    if (HRV.branch) rows = rows.filter(function (e) { return e.branch === HRV.branch; });
    if (HRV.status) rows = rows.filter(function (e) { return e.status === HRV.status; });
    if (HRV.q) {
      var q = HRV.q.toLowerCase();
      rows = rows.filter(function (e) {
        return (e.fullName + " " + e.number + " " + e.position + " " + e.email).toLowerCase().indexOf(q) !== -1;
      });
    }
    return rows.sort(function (a, b) { return a.fullName.localeCompare(b.fullName); });
  }

  C.pages["hr-records"] = {
    render: function () {
      var rows = filteredEmployees();
      var docs = coll("employeeDocuments");
      var expiring = docs.filter(function (d) {
        return d.expiryDate && d.expiryDate <= "2027-01-01";
      });
      var active = employees().filter(function (e) { return e.status === "Active"; }).length;
      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">Employees</div><div class="kpi-value">' + employees().length + "</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Active</div><div class="kpi-value">' + active + "</div></div>" +
          '<div class="kpi c-info"><div class="kpi-label">Documents</div><div class="kpi-value">' + docs.length + "</div></div>" +
          '<div class="kpi ' + (expiring.length ? "c-yellow" : "c-ok") + '"><div class="kpi-label">Expiring soon</div><div class="kpi-value">' + expiring.length + "</div></div>" +
        "</div>" +
        '<div class="callout">' + C.icon("lock") + "<div>National ID, KRA PIN, NSSF, SHA and bank details are encrypted at rest and masked. Every reveal is written to the access log.</div></div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="hrSearch" data-input="hrQ" placeholder="Search name, number, position…" value="' + C.esc(HRV.q) + '">' +
          '<select class="select" data-change="hrDept"><option value="">All departments</option>' +
            C.uniq(employees().map(function (e) { return e.departmentId; })).sort().map(function (d) {
              return '<option value="' + d + '"' + (d === HRV.dept ? " selected" : "") + ">" + C.esc(deptName(d)) + "</option>";
            }).join("") + "</select>" +
          '<select class="select" data-change="hrBranch">' + C.ui.options(["Thika", "Muranga"], HRV.branch, "All branches") + "</select>" +
          '<select class="select" data-change="hrStatus">' + C.ui.options(["Active", "On leave", "Exited", "Suspended"], HRV.status, "All statuses") + "</select>" +
          '<span class="spacer"></span><span class="filter-count"><b>' + rows.length + "</b> staff</span>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 430px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Employee</th><th>Position</th><th>Department</th><th>Branch</th><th>Type</th><th>Status</th><th></th></tr></thead><tbody>" +
        (rows.length ? rows.map(function (e) {
          return '<tr class="clickable" data-action="hrOpen" data-id="' + e.id + '">' +
            '<td><div class="cell-main">' + C.esc(e.fullName) + '</div><div class="cell-sub mono">' + C.esc(e.number) + "</div></td>" +
            '<td class="tiny muted">' + C.esc(e.position) + "</td>" +
            '<td class="tiny">' + C.esc(deptName(e.departmentId)) + "</td>" +
            '<td class="tiny">' + C.esc(e.branch) + "</td>" +
            '<td class="tiny muted">' + C.esc(e.employmentType) + "</td>" +
            "<td>" + (e.status === "Active" ? '<span class="badge green">Active</span>' : '<span class="badge slate">' + C.esc(e.status) + "</span>") + "</td>" +
            '<td class="actions"><button class="btn sm ghost" data-action="hrOpen" data-id="' + e.id + '">Open</button></td></tr>';
        }).join("") : '<tr><td colspan="7">' + C.ui.empty("idcard", "No staff match") + "</td></tr>") +
        "</tbody></table></div></div></div>";
    }
  };

  C.inputs.hrQ = C.debounce(function (d, el) { HRV.q = el.value; C.render(); }, 160);
  C.changes.hrDept = function (d, el) { HRV.dept = el.value; C.render(); };
  C.changes.hrBranch = function (d, el) { HRV.branch = el.value; C.render(); };
  C.changes.hrStatus = function (d, el) { HRV.status = el.value; C.render(); };
  C.actions.hrOpen = function (d) { openHr(d.id); };

  function maskRow(label, value, employeeId, field, allowed) {
    return '<div class="detail"><span class="k">' + C.esc(label) + "</span><span class=\"v\">" +
      (value ? C.esc(value) : "••••••") + " " +
      (allowed ? '<button class="btn sm ghost" data-action="hrReveal" data-id="' + employeeId + '" data-field="' + field + '">Reveal</button>' : "") +
      "</span></div>";
  }

  function openHr(id) {
    var e = emp(id);
    if (!e) return;
    var docs = coll("employeeDocuments").filter(function (x) { return x.employeeId === id; });
    var att = coll("attendance").filter(function (a) { return a.employeeId === id; }).slice(0, 30);
    var present = att.filter(function (a) { return a.status === "Present" || a.status === "Late"; }).length;
    var leave = coll("leaveRequests").filter(function (l) { return l.employeeId === id; }).slice(0, 3);
    var perf = coll("reviews").filter(function (r) { return r.employeeId === id; }).slice(0, 3);
    var logs = coll("hrAccessLog").filter(function (l) { return l.employeeId === id; }).slice(0, 5);
    var sensitive = SENSITIVE.map(function (s) {
      return maskRow(s[1], "", id, s[0], canSensitive());
    }).join("");

    C.openLayer('<aside class="drawer" role="dialog" aria-modal="true" aria-label="HR record">' +
      '<div class="drawer-head"><div style="min-width:0;flex:1"><div class="row" style="gap:6px;margin-bottom:6px">' +
        '<span class="badge cyan">' + C.esc(e.number) + "</span>" +
        '<span class="badge ' + (e.status === "Active" ? "green" : "slate") + '">' + C.esc(e.status) + "</span></div>" +
        "<h2>" + C.esc(e.fullName) + "</h2><div class=\"sub\">" + C.esc(e.position) + " · " + C.esc(deptName(e.departmentId)) + " · " + C.esc(e.branch) + "</div></div>" +
        '<button class="icon-btn" data-action="closeLayer">' + C.icon("x") + "</button></div>" +
      '<div class="drawer-body">' +
        '<div class="section-title">Personal</div>' +
        '<div class="detail-grid">' +
          '<div class="detail"><span class="k">Gender</span><span class="v">' + C.esc(e.gender) + "</span></div>" +
          '<div class="detail"><span class="k">Date of birth</span><span class="v">' + (e.dob ? C.dateFmt(e.dob) : "—") + "</span></div>" +
          '<div class="detail"><span class="k">Phone</span><span class="v">' + C.esc(e.phone) + "</span></div>" +
          '<div class="detail"><span class="k">Email</span><span class="v truncate">' + C.esc(e.email) + "</span></div>" +
          '<div class="detail"><span class="k">Address</span><span class="v">' + C.esc(e.address) + "</span></div>" +
          '<div class="detail"><span class="k">Emergency</span><span class="v">' + C.esc(e.emergencyName) + " · " + C.esc(e.emergencyPhone) + "</span></div>" +
        "</div>" +
        '<div class="section-title" style="margin-top:18px">Statutory and bank</div>' +
        '<div class="detail-grid">' + sensitive +
          '<div class="detail"><span class="k">Bank</span><span class="v">' + C.esc(e.bankName || "—") + "</span></div>" +
        "</div>" +
        '<div class="section-title" style="margin-top:18px">Employment</div>' +
        '<div class="detail-grid">' +
          '<div class="detail"><span class="k">Employment type</span><span class="v">' + C.esc(e.employmentType) + "</span></div>" +
          '<div class="detail"><span class="k">Employment date</span><span class="v">' + (e.employmentDate ? C.dateFmt(e.employmentDate) : "—") + "</span></div>" +
          '<div class="detail"><span class="k">Reports to</span><span class="v">' + C.esc((emp(e.supervisorId) || {}).fullName || "—") + "</span></div>" +
          '<div class="detail"><span class="k">Grade</span><span class="v">' + C.esc(e.grade || "—") + "</span></div>" +
          '<div class="detail"><span class="k">Gross salary</span><span class="v">' +
            (canSalary() ? '<button class="btn sm ghost" data-action="hrReveal" data-id="' + id + '" data-field="salary">Reveal salary</button>' : "••••••") + "</span></div>" +
          '<div class="detail"><span class="k">Leave balances</span><span class="v">' + (e.leaveBalanceAnnual || 0) + " annual · " + (e.leaveBalanceSick || 0) + " sick</span></div>" +
        "</div>" +
        '<div class="section-title" style="margin-top:18px">Documents</div>' +
        (docs.length ? docs.map(function (x) {
          return '<div class="row" style="justify-content:space-between;padding:5px 0;font-size:12.5px;border-bottom:1px solid var(--border-soft)">' +
            "<span>" + C.icon("fileText", "") + " " + C.esc(x.name) + (x.expiryDate ? ' <span class="tiny faint">exp ' + C.dateFmt(x.expiryDate) + "</span>" : "") + "</span>" +
            '<span class="badge slate">' + C.esc(x.type) + "</span></div>";
        }).join("") : '<div class="hint">No documents recorded.</div>') +
        '<button class="btn sm" style="margin-top:8px" data-action="hrDocAdd" data-id="' + id + '">' + C.icon("plus") + "Add document</button>" +
        '<div class="section-title" style="margin-top:18px">Attendance (last 30 records)</div>' +
        '<div class="row" style="gap:14px;font-size:12.5px"><span class="muted">Present</span><b>' + present + "</b><span class=\"muted\">Records</span><b>" + att.length + "</b></div>" +
        '<div class="section-title" style="margin-top:18px">Leave</div>' +
        (leave.length ? leave.map(function (l) {
          return '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12.5px"><span>' + C.esc(l.type) + " · " + C.dateFmt(l.from) + "</span><span class=\"badge " + (l.status === "Approved" ? "green" : "amber") + '">' + C.esc(l.status) + "</span></div>";
        }).join("") : '<div class="hint">No leave requests.</div>') +
        '<div class="section-title" style="margin-top:18px">Performance history</div>' +
        (perf.length ? perf.map(function (r) {
          return '<div class="row" style="justify-content:space-between;padding:4px 0;font-size:12.5px"><span>' + C.esc(r.period || "") + " · " + C.esc(r.reviewerName || "") + "</span><b>" + (r.rating || r.score || "—") + "</b></div>";
        }).join("") : '<div class="hint">No performance reviews recorded.</div>') +
        '<div class="section-title" style="margin-top:18px">Access log</div>' +
        (logs.length ? logs.map(function (l) {
          return '<div class="row" style="justify-content:space-between;padding:3px 0;font-size:11.5px"><span class="muted">' +
            C.esc(l.actorName) + " · " + C.esc(l.field) + "</span><span class=\"faint\">" + C.timeAgo(l.at) + "</span></div>";
        }).join("") : '<div class="hint">No sensitive access yet.</div>') +
      "</div>" +
      '<div class="drawer-foot"><button class="btn sm" data-action="hrEdit" data-id="' + id + '">' + C.icon("edit") + "Edit record</button>" +
        '<div class="spacer"></div><button class="btn primary sm" data-action="closeLayer">Done</button></div></aside>');
  }

  C.actions.hrReveal = async function (d) {
    try {
      var value = await reveal(d.id, d.field);
      var drawer = document.querySelector(".drawer");
      var buttons = drawer ? drawer.querySelectorAll('[data-action="hrReveal"][data-id="' + d.id + '"][data-field="' + d.field + '"]') : [];
      if (buttons.length) {
        var btn = buttons[0];
        btn.outerHTML = '<b class="mono" style="font-size:12px">' + C.esc(value) + "</b>";
      }
      C.toast("Revealed and logged.");
      C.render();
    } catch (e) { C.toast(e.message, "error"); }
  };
  C.actions.hrEdit = function (d) {
    var e = emp(d.id);
    if (e) { C.closeLayer(); C.engine.openModal(C.engine.entities.employees, e); }
  };
  C.actions.hrDocAdd = function (d) {
    C.openLayer('<div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><div><h2>Add employee document</h2><p>Record the document reference; files stay in your HR folder.</p></div></div>' +
      '<div class="modal-body"><div class="form-grid">' +
        '<div class="field"><span>Type</span><select class="select" id="edType">' + ["Contract", "National ID", "NSSF", "SHA", "Certificate", "Other"].map(function (t) { return "<option>" + t + "</option>"; }).join("") + "</select></div>" +
        '<div class="field"><span>Expiry (optional)</span><input class="input" type="date" id="edExpiry"></div>' +
        '<div class="field full"><span>Document name</span><input class="input" id="edName" placeholder="e.g. Employment contract 2026"></div>' +
        '<div class="field full"><span>File reference</span><input class="input" id="edRef" placeholder="docs/hr/..."></div>' +
      "</div></div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn primary" id="edSave">Add document</button></div></div>');
    document.getElementById("edSave").addEventListener("click", function () {
      var name = document.getElementById("edName").value.trim();
      if (!name) { C.toast("Enter a document name.", "error"); return; }
      coll("employeeDocuments").push({
        id: C.nextId("EDOC", coll("employeeDocuments")),
        employeeId: d.id, type: document.getElementById("edType").value, name: name,
        fileRef: document.getElementById("edRef").value, expiryDate: document.getElementById("edExpiry").value,
        uploadedBy: actorName(), uploadedAt: today()
      });
      C.persist(); C.closeLayer(); C.render();
      C.toast("Document recorded.");
    });
  };

  // ---------------------------------------------------------------- activity ledger
  S.view.activity = S.view.activity || { tab: "mine", stage: "", q: "" };
  var AV = S.view.activity;

  function activityRows() {
    var me = currentEmployee();
    var rows = coll("staffActivities").slice();
    if (AV.tab === "mine") rows = rows.filter(function (a) { return a.employeeId === (me ? me.id : ""); });
    if (AV.stage) rows = rows.filter(function (a) { return a.stage === AV.stage; });
    if (AV.q) {
      var q = AV.q.toLowerCase();
      rows = rows.filter(function (a) { return (a.title + " " + a.customer + " " + a.jobRef).toLowerCase().indexOf(q) !== -1; });
    }
    return rows.sort(function (a, b) { return (b.date + b.id).localeCompare(a.date + a.id); });
  }

  C.pages.activity = {
    render: function () {
      var me = currentEmployee();
      var rows = activityRows();
      var mine = coll("staffActivities").filter(function (a) { return me && a.employeeId === me.id; });
      var pending = coll("staffActivities").filter(function (a) { return a.reviewStatus === "Submitted"; }).length;
      return '<div class="stack">' +
        '<div class="row wrap"><div class="hint" style="font-size:12.5px">Acting as <b>' + C.esc(me ? me.fullName : S.ui.role) + "</b> · " +
          C.esc(me ? me.position : "") + "</div><span class=\"spacer\"></span>" +
          '<div class="segmented"><button class="' + (AV.tab === "mine" ? "active" : "") + '" data-action="actTab" data-tab="mine">My activity</button>' +
          '<button class="' + (AV.tab === "team" ? "active" : "") + '" data-action="actTab" data-tab="team">Department</button></div>' +
          '<button class="btn sm primary" data-action="actNew">' + C.icon("plus") + "New activity</button></div>" +
        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">My entries</div><div class="kpi-value">' + mine.length + "</div></div>" +
          '<div class="kpi c-info"><div class="kpi-label">In progress</div><div class="kpi-value">' + mine.filter(function (a) { return a.stage === "In Progress"; }).length + "</div></div>" +
          '<div class="kpi c-yellow"><div class="kpi-label">Awaiting review</div><div class="kpi-value">' + mine.filter(function (a) { return a.reviewStatus === "Submitted"; }).length + "</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Completed</div><div class="kpi-value">' + mine.filter(function (a) { return a.stage === "Completed"; }).length + "</div></div>" +
          '<div class="kpi"><div class="kpi-label">Team pending</div><div class="kpi-value">' + pending + "</div></div>" +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="actSearch" data-input="actQ" placeholder="Search task, customer or job…" value="' + C.esc(AV.q) + '">' +
          '<select class="select" data-change="actStage">' + C.ui.options(STAGES, AV.stage, "All stages") + "</select>" +
          '<span class="spacer"></span><span class="filter-count"><b>' + rows.length + "</b> entries</span>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 470px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Date</th><th>Task</th><th>Department</th><th>Stage</th><th class=\"num\">Progress</th><th>Expected</th><th></th></tr></thead><tbody>" +
        (rows.length ? rows.map(function (a) {
          return '<tr class="clickable" data-action="actOpen" data-id="' + a.id + '">' +
            '<td class="tiny nowrap">' + C.dateFmt(a.date) + "</td>" +
            '<td><div class="cell-main truncate" style="max-width:260px">' + C.esc(a.title) + '</div><div class="cell-sub">' + C.esc(a.customer || a.jobRef || "") + "</div></td>" +
            '<td class="tiny muted">' + C.esc(deptName(a.departmentId)) + "</td>" +
            "<td>" + stageBadge(a.stage) + "</td>" +
            '<td class="num">' + a.progress + "%</td>" +
            '<td class="tiny">' + C.dateFmt(a.expectedCompletion) + "</td>" +
            '<td class="actions"><button class="btn sm ghost" data-action="actOpen" data-id="' + a.id + '">Open</button></td></tr>';
        }).join("") : '<tr><td colspan="7">' + C.ui.empty("clipboard", "No activity entries", "Log what you worked on today.") + "</td></tr>") +
        "</tbody></table></div></div></div>";
    }
  };

  function stageBadge(stage) {
    return '<span class="badge ' + (STAGE_TONE[stage] || "slate") + '">' + C.esc(stage) + "</span>";
  }
  C.actions.actTab = function (d) { AV.tab = d.tab; C.render(); };
  C.inputs.actQ = C.debounce(function (d, el) { AV.q = el.value; C.render(); }, 160);
  C.changes.actStage = function (d, el) { AV.stage = el.value; C.render(); };
  C.actions.actNew = function () { openActivity(null); };
  C.actions.actOpen = function (d) { openActivity(d.id); };

  function openActivity(id) {
    var existing = id ? C.byId("staffActivities", id) : null;
    var me = currentEmployee();
    var a = existing ? JSON.parse(JSON.stringify(existing)) : {
      employeeId: me ? me.id : "", date: today(), title: "", description: "", startTime: "08:00",
      expectedCompletion: today(), actualCompletion: "", departmentId: me ? me.departmentId : "DEP-DIG",
      customer: "", jobRef: "", stage: "In Progress", progress: 10, challenges: "", output: "", attachments: []
    };
    var canEdit = !existing || existing.employeeId === (me ? me.id : "");
    var comments = existing ? coll("activityComments").filter(function (c) { return c.activityId === id; }) : [];

    C.openLayer('<div class="modal wide" role="dialog" aria-modal="true" aria-label="Activity">' +
      '<div class="modal-head"><div><h2>' + (existing ? C.esc(existing.title) : "New activity") + "</h2>" +
        "<p>" + (existing ? "Stage, progress and review status" : "Log what you worked on, how far and what is blocking you.") + "</p></div>" +
        '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body">' +
      (canEdit ? '<div class="form-grid">' +
        '<div class="field full"><span>Task title</span><input class="input" id="actTitle" value="' + C.esc(a.title) + '"></div>' +
        '<div class="field full"><span>Description</span><textarea class="textarea" id="actDesc" style="min-height:70px">' + C.esc(a.description) + "</textarea></div>" +
        '<div class="field"><span>Date</span><input class="input" type="date" id="actDate" value="' + a.date + '"></div>' +
        '<div class="field"><span>Start time</span><input class="input" type="time" id="actStart" value="' + (a.startTime || "08:00") + '"></div>' +
        '<div class="field"><span>Expected completion</span><input class="input" type="date" id="actExpected" value="' + a.expectedCompletion + '"></div>' +
        '<div class="field"><span>Actual completion</span><input class="input" type="date" id="actActual" value="' + (a.actualCompletion || "") + '"></div>' +
        '<div class="field"><span>Department</span><select class="select" id="actDept">' + C.coll("departments").filter(function (d) { return d.active !== false; }).map(function (d) {
          return '<option value="' + d.id + '"' + (d.id === a.departmentId ? " selected" : "") + ">" + C.esc(d.name) + "</option>";
        }).join("") + "</select></div>" +
        '<div class="field"><span>Customer / job reference</span><input class="input" id="actCustomer" value="' + C.esc(a.customer || "") + '" placeholder="Customer or job"></div>' +
        '<div class="field"><span>Stage</span><select class="select" id="actStageSel">' + STAGES.map(function (s) {
          return '<option' + (s === a.stage ? " selected" : "") + ">" + s + "</option>";
        }).join("") + "</select></div>" +
        '<div class="field"><span>Progress %</span><input class="input" type="number" min="0" max="100" id="actProgress" value="' + a.progress + '"></div>' +
        '<div class="field full"><span>Challenges</span><input class="input" id="actChallenges" value="' + C.esc(a.challenges || "") + '"></div>' +
        '<div class="field full"><span>Output</span><input class="input" id="actOutput" value="' + C.esc(a.output || "") + '"></div>' +
        '<div class="field full"><span>Attachments (comma separated names)</span><input class="input" id="actAttach" value="' + C.esc((a.attachments || []).map(function (x) { return x.name; }).join(", ")) + '"></div>' +
      "</div>" : '<div class="hint">You can view this entry but only the owner can edit it.</div>') +
      (existing ? '<div class="section-title" style="margin-top:16px">Comments</div>' +
        (comments.length ? comments.map(function (c) {
          return '<div style="padding:6px 0;border-bottom:1px solid var(--border-soft);font-size:12.5px"><b>' + C.esc(c.authorName) +
            '</b> <span class="faint tiny">' + C.timeAgo(c.at) + "</span><div>" + C.esc(c.text) + "</div></div>";
        }).join("") : '<div class="hint">No comments.</div>') +
        '<div class="row" style="margin-top:8px"><input class="input" id="actComment" placeholder="Add a comment…"><button class="btn sm" id="actCommentAdd">Comment</button></div>' : "") +
      "</div>" +
      '<div class="modal-foot">' + (canEdit ? '<button class="btn" id="actSave">Save</button>' +
        '<button class="btn primary" id="actSubmit">Submit for review</button>' : '<button class="btn" data-action="closeLayer">Close</button>') +
      "</div></div>");

    if (existing && canEdit) {
      document.getElementById("actCommentAdd").addEventListener("click", function () {
        var text = document.getElementById("actComment").value.trim();
        if (!text) return;
        coll("activityComments").unshift({
          id: C.nextId("ACOM", coll("activityComments")), activityId: existing.id,
          authorId: me ? me.id : "", authorName: me ? me.fullName : S.ui.role,
          text: text, type: "comment", at: new Date().toISOString()
        });
        C.persist(); C.closeLayer(); openActivity(existing.id);
      });
    }
    if (!canEdit) return;

    function collect() {
      return {
        title: document.getElementById("actTitle").value.trim(),
        description: document.getElementById("actDesc").value,
        date: document.getElementById("actDate").value,
        startTime: document.getElementById("actStart").value,
        expectedCompletion: document.getElementById("actExpected").value,
        actualCompletion: document.getElementById("actActual").value,
        departmentId: document.getElementById("actDept").value,
        customer: document.getElementById("actCustomer").value,
        stage: document.getElementById("actStageSel").value,
        progress: Math.max(0, Math.min(100, Number(document.getElementById("actProgress").value) || 0)),
        challenges: document.getElementById("actChallenges").value,
        output: document.getElementById("actOutput").value,
        attachments: document.getElementById("actAttach").value.split(",").map(function (s) { return s.trim(); }).filter(Boolean)
          .map(function (n) { return { name: n, type: "file" }; }),
        branch: existing ? (existing.branch || (me ? me.branch : "Thika")) : (me ? me.branch : "Thika"),
        employeeId: existing ? existing.employeeId : (me ? me.id : ""),
        managerId: (emp((me || {}).supervisorId) || {}).id || ""
      };
    }
    function save(submit) {
      var data = collect();
      if (!data.title) { C.toast("Enter a task title.", "error"); return; }
      if (data.stage === "Completed" && !data.actualCompletion) { C.toast("Completed needs an actual completion date.", "error"); return; }
      var record;
      if (existing) {
        Object.assign(existing, data);
        existing.updatedAt = today();
        if (submit) { existing.stage = "Awaiting Approval"; existing.reviewStatus = "Submitted"; }
        record = existing;
      } else {
        record = Object.assign({
          id: C.nextId("ACT", coll("staffActivities")), employeeId: data.employeeId,
          reviewStatus: submit ? "Submitted" : "Draft", escalated: false, createdAt: today()
        }, data);
        if (submit) record.stage = "Awaiting Approval";
        coll("staffActivities").unshift(record);
      }
      if (submit) {
        coll("activityReviews").unshift({
          id: C.nextId("AREV", coll("activityReviews")), activityId: record.id,
          managerId: record.managerId, managerName: "", decision: "pending", comment: "", at: ""
        });
      }
      C.persist(); C.closeLayer(); C.render();
      C.toast(submit ? "Submitted for review." : "Activity saved.");
    }
    document.getElementById("actSave").addEventListener("click", function () { save(false); });
    document.getElementById("actSubmit").addEventListener("click", function () { save(true); });
  }

  // ---------------------------------------------------------------- review inbox
  S.view.reviewInbox = S.view.reviewInbox || { status: "Submitted", q: "" };
  var RV = S.view.reviewInbox;

  function reviewRows() {
    var me = currentEmployee();
    var rows = coll("staffActivities").slice();
    if (S.ui.role === "bm_muranga" || S.ui.role === "bm_thika") {
      rows = rows.filter(function (a) { return /murang/i.test(a.branch || "") === (S.ui.role === "bm_muranga"); });
    } else if (S.ui.role === "marketing") {
      rows = rows.filter(function (a) { return a.departmentId === "DEP-SLM"; });
    } else if (S.ui.role !== "director" && S.ui.role !== "hr" && me) {
      rows = rows.filter(function (a) { return a.departmentId === me.departmentId; });
    }
    if (RV.status) rows = rows.filter(function (a) { return a.reviewStatus === RV.status; });
    if (RV.q) {
      var q = RV.q.toLowerCase();
      rows = rows.filter(function (a) { return (a.title + " " + (emp(a.employeeId) || {}).fullName).toLowerCase().indexOf(q) !== -1; });
    }
    return rows.sort(function (a, b) { return (b.date + b.id).localeCompare(a.date + a.id); });
  }

  C.pages["review-inbox"] = {
    render: function () {
      var rows = reviewRows();
      var all = coll("staffActivities");
      var pending = all.filter(function (a) { return a.reviewStatus === "Submitted"; });
      var overdue = pending.filter(function (a) { return a.expectedCompletion < today(); });
      var approvedToday = coll("activityReviews").filter(function (r) {
        return r.decision === "approved" && String(r.at).slice(0, 10) === today();
      }).length;
      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          '<div class="kpi c-yellow"><div class="kpi-label">Waiting review</div><div class="kpi-value">' + pending.length + "</div></div>" +
          '<div class="kpi c-danger"><div class="kpi-label">Overdue</div><div class="kpi-value">' + overdue.length + "</div></div>" +
          '<div class="kpi c-ok"><div class="kpi-label">Approved today</div><div class="kpi-value">' + approvedToday + "</div></div>" +
          '<div class="kpi"><div class="kpi-label">Rework</div><div class="kpi-value">' + all.filter(function (a) { return a.stage === "Rework Required"; }).length + "</div></div>" +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="revSearch" data-input="revQ" placeholder="Search task or employee…" value="' + C.esc(RV.q) + '">' +
          '<select class="select" data-change="revStatus">' + C.ui.options(["Submitted", "Approved", "Rejected", "Corrections", "Escalated"], RV.status, "All review states") + "</select>" +
          '<span class="spacer"></span><span class="filter-count"><b>' + rows.length + "</b> entries</span>" +
        "</div>" +
        '<div class="table-wrap" style="max-height:calc(100vh - 450px);overflow-y:auto"><table class="data"><thead><tr>' +
          "<th>Date</th><th>Employee</th><th>Task</th><th>Stage</th><th class=\"num\">Progress</th><th>Expected</th><th>Review</th><th></th></tr></thead><tbody>" +
        (rows.length ? rows.map(function (a) {
          var e = emp(a.employeeId) || {};
          var late = a.expectedCompletion < today() && a.stage !== "Completed";
          return '<tr class="clickable" data-action="revOpen" data-id="' + a.id + '">' +
            '<td class="tiny nowrap">' + C.dateFmt(a.date) + "</td>" +
            '<td><div class="cell-main">' + C.esc(e.fullName || "—") + '</div><div class="cell-sub">' + C.esc(e.position || "") + "</div></td>" +
            '<td class="truncate" style="max-width:240px">' + C.esc(a.title) + "</td>" +
            "<td>" + stageBadge(a.stage) + "</td>" +
            '<td class="num">' + a.progress + "%</td>" +
            '<td class="tiny" style="color:' + (late ? "var(--danger)" : "inherit") + '">' + C.dateFmt(a.expectedCompletion) + "</td>" +
            '<td><span class="badge ' + (a.reviewStatus === "Submitted" ? "amber" : a.reviewStatus === "Approved" ? "green" : a.reviewStatus === "Rejected" ? "red" : "slate") + '">' + C.esc(a.reviewStatus) + "</span></td>" +
            '<td class="actions"><button class="btn sm ghost" data-action="revOpen" data-id="' + a.id + '">Review</button></td></tr>';
        }).join("") : '<tr><td colspan="8">' + C.ui.empty("check", "Nothing waiting for review") + "</td></tr>") +
        "</tbody></table></div></div></div>";
    }
  };

  C.inputs.revQ = C.debounce(function (d, el) { RV.q = el.value; C.render(); }, 160);
  C.changes.revStatus = function (d, el) { RV.status = el.value; C.render(); };
  C.actions.revOpen = function (d) { openReview(d.id); };

  function openReview(id) {
    var a = C.byId("staffActivities", id);
    if (!a) return;
    var e = emp(a.employeeId) || {};
    var comments = coll("activityComments").filter(function (c) { return c.activityId === id; });
    var reviews = coll("activityReviews").filter(function (r) { return r.activityId === id; });
    C.openLayer('<div class="modal wide" role="dialog" aria-modal="true"><div class="modal-head"><div>' +
      '<div class="row" style="gap:6px;margin-bottom:4px">' + stageBadge(a.stage) + '<span class="badge slate">' + C.esc(a.reviewStatus) + "</span></div>" +
      "<h2>" + C.esc(a.title) + "</h2><p>" + C.esc(e.fullName || "") + " · " + C.esc(deptName(a.departmentId)) + " · " + C.dateFmt(a.date) + "</p></div>" +
      '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body">' +
        '<div class="detail-grid">' +
          '<div class="detail"><span class="k">Progress</span><span class="v">' + a.progress + "%</span></div>" +
          '<div class="detail"><span class="k">Expected</span><span class="v">' + C.dateFmt(a.expectedCompletion) + "</span></div>" +
          '<div class="detail"><span class="k">Output</span><span class="v">' + C.esc(a.output || "—") + "</span></div>" +
          '<div class="detail"><span class="k">Challenges</span><span class="v">' + C.esc(a.challenges || "—") + "</span></div>" +
        "</div>" +
        '<div class="hint" style="margin-top:10px">' + C.esc(a.description) + "</div>" +
        '<div class="section-title" style="margin-top:16px">Comments</div>' +
        (comments.length ? comments.map(function (c) {
          return '<div style="padding:5px 0;border-bottom:1px solid var(--border-soft);font-size:12.5px"><b>' + C.esc(c.authorName) + "</b> · " + C.esc(c.text) + "</div>";
        }).join("") : '<div class="hint">No comments yet.</div>') +
        '<div class="row" style="margin-top:8px"><input class="input" id="revComment" placeholder="Comment, correction or follow-up instruction…"></div>' +
        '<div class="section-title" style="margin-top:16px">Decision</div>' +
        '<div class="row wrap">' +
          '<button class="btn sm primary" data-action="revDecide" data-id="' + id + '" data-decision="approved">Approve</button>' +
          '<button class="btn sm" data-action="revDecide" data-id="' + id + '" data-decision="corrections">Request corrections</button>' +
          '<button class="btn sm danger" data-action="revDecide" data-id="' + id + '" data-decision="rejected">Reject</button>' +
          '<button class="btn sm" data-action="revEscalate" data-id="' + id + '">Escalate</button>' +
        "</div>" +
        '<div class="section-title" style="margin-top:16px">Follow-up</div>' +
        '<div class="form-grid"><div class="field"><span>Follow-up task</span><input class="input" id="revFollowTitle" placeholder="New task for the employee"></div>' +
        '<div class="field"><span>Deadline</span><input class="input" type="date" id="revFollowDue" value="' + C.todayISO() + '"></div></div>' +
        '<button class="btn sm" id="revFollow">Assign follow-up</button>' +
        '<div class="section-title" style="margin-top:16px">Review history</div>' +
        (reviews.length ? reviews.map(function (r) {
          return '<div class="row" style="justify-content:space-between;padding:3px 0;font-size:11.5px"><span class="muted">' + C.esc(r.decision) + " · " + C.esc(r.managerName || "") + "</span><span class=\"faint\">" + C.timeAgo(r.at) + "</span></div>";
        }).join("") : '<div class="hint">No reviews yet.</div>') +
      "</div></div>");

    document.getElementById("revFollow").addEventListener("click", function () {
      var title = document.getElementById("revFollowTitle").value.trim();
      var due = document.getElementById("revFollowDue").value;
      if (!title) { C.toast("Enter the follow-up task.", "error"); return; }
      var me = currentEmployee();
      var follow = {
        id: C.nextId("ACT", coll("staffActivities")), employeeId: a.employeeId, date: C.todayISO(),
        title: title, description: "Follow-up assigned during review of " + a.title,
        startTime: "08:00", expectedCompletion: due, actualCompletion: "",
        departmentId: a.departmentId, customer: a.customer, jobRef: a.jobRef,
        stage: "Assigned", progress: 0, challenges: "", output: "", attachments: [],
        managerId: me ? me.id : "", reviewStatus: "Draft", escalated: false,
        parentId: a.id, createdAt: C.todayISO(), updatedAt: C.todayISO()
      };
      coll("staffActivities").unshift(follow);
      coll("activityReviews").unshift({
        id: C.nextId("AREV", coll("activityReviews")), activityId: a.id,
        managerId: me ? me.id : "", managerName: me ? me.fullName : actorName(),
        decision: "follow-up", comment: title + " · due " + due,
        followUpId: follow.id, deadline: due, at: new Date().toISOString()
      });
      C.persist(); C.closeLayer(); C.render();
      C.toast("Follow-up assigned.");
    });
  }

  C.actions.revDecide = function (d) {
    var a = C.byId("staffActivities", d.id);
    var me = currentEmployee();
    if (!a) return;
    if (me && a.employeeId === me.id) { C.toast("You cannot review your own activity.", "error"); return; }
    if (C.org) {
      if ((S.ui.role === "bm_muranga" || S.ui.role === "bm_thika") && C.org.scope() !== (/murang/i.test(a.branch || "") ? "Muranga" : "Thika")) {
        C.toast("That activity belongs to the other branch.", "error"); return;
      }
      if (S.ui.role === "marketing" && a.departmentId !== "DEP-SLM") {
        C.toast("Marketing reviews sales and marketing activities only.", "error"); return;
      }
    }
    var commentEl = document.getElementById("revComment");
    var comment = commentEl ? commentEl.value.trim() : "";
    if (d.decision !== "approved" && !comment) { C.toast("Add a comment for the employee.", "error"); return; }
    var approved = d.decision === "approved";
    a.stage = approved ? "Completed" : "Rework Required";
    a.progress = approved ? 100 : a.progress;
    a.actualCompletion = approved ? today() : a.actualCompletion;
    a.reviewStatus = approved ? "Approved" : (d.decision === "corrections" ? "Corrections" : "Rejected");
    a.updatedAt = today();
    coll("activityReviews").unshift({
      id: C.nextId("AREV", coll("activityReviews")), activityId: a.id,
      managerId: me ? me.id : "", managerName: me ? me.fullName : actorName(),
      decision: d.decision, comment: comment, at: new Date().toISOString()
    });
    if (comment) {
      coll("activityComments").unshift({
        id: C.nextId("ACOM", coll("activityComments")), activityId: a.id,
        authorId: me ? me.id : "", authorName: me ? me.fullName : actorName(),
        text: comment, type: approved ? "comment" : "correction", at: new Date().toISOString()
      });
    }
    C.persist(); C.closeLayer(); C.render();
    C.toast(approved ? "Activity approved." : "Returned for rework.");
  };
  C.actions.revEscalate = function (d) {
    var a = C.byId("staffActivities", d.id);
    if (!a) return;
    var me = currentEmployee();
    a.escalated = true;
    a.reviewStatus = "Escalated";
    a.stage = "On Hold";
    a.updatedAt = today();
    coll("activityReviews").unshift({
      id: C.nextId("AREV", coll("activityReviews")), activityId: a.id,
      managerId: me ? me.id : "", managerName: me ? me.fullName : actorName(),
      decision: "escalated", comment: "Escalated to management", at: new Date().toISOString()
    });
    C.persist(); C.closeLayer(); C.render();
    C.toast("Activity escalated.");
  };

  C.hr = {
    ready: null, reveal: reveal, vaultReady: vaultReady,
    sensitiveFields: SENSITIVE, currentEmployee: currentEmployee
  };
})();
