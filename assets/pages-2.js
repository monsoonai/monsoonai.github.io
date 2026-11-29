/* ==========================================================================
   Benykyms Printers CRM â€” views part 2
   Follow-ups Â· Cold Calls Â· Directory Â· Reports Â· Data & Backup
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, U = window.CRM.ui, S = C.state, A = C.actions, CH = C.changes, IN = C.inputs;

  function openLeads() { return C.scopedLeads().filter(C.isOpen); }
  function prioRank(p) { return p === "High" ? 0 : p === "Medium" ? 1 : p === "Low" ? 2 : 3; }
  function daysOf(l) {
    if (l.daysSinceContact !== null && l.daysSinceContact !== undefined) return l.daysSinceContact;
    return l.date ? C.daysBetween(l.date, C.todayISO()) : null;
  }

  // ================================================================ FOLLOW-UPS
  C.pages.followups = {
    render: function () {
      var v = S.view.followups;
      var open = openLeads();
      var overdue = open.filter(function (l) { return l.followUp === "Overdue"; });
      var soon = open.filter(function (l) { return l.followUp === "Follow up soon"; });
      var stale = open.filter(function (l) { var d = daysOf(l); return d !== null && d >= 30; });
      var done = C.scopedLeads().filter(function (l) { return l.followUp === "Done"; });

      var sets = { overdue: overdue, soon: soon, open: open, done: done };
      var labels = { overdue: "Overdue", soon: "Due soon", open: "All open", done: "Done" };
      var list = (sets[v.tab] || overdue).slice();

      if (v.q) {
        var q = v.q.toLowerCase();
        list = list.filter(function (l) {
          return [l.business, l.phone, l.channel, l.stage].join(" ").toLowerCase().indexOf(q) !== -1;
        });
      }
      list.sort(function (a, b) {
        if (v.tab === "done") return (b.date || "").localeCompare(a.date || "");
        var pa = prioRank(a.priority), pb = prioRank(b.priority);
        if (pa !== pb) return pa - pb;
        var da = daysOf(a) || 0, db = daysOf(b) || 0;
        if (da !== db) return db - da;
        return (b.value || 0) - (a.value || 0);
      });

      var totalOverdueValue = C.sum(overdue, function (l) { return l.value; });
      var totalSoonValue = C.sum(soon, function (l) { return l.value; });
      var avgDays = overdue.length ? C.sum(overdue, function (l) { return daysOf(l) || 0; }) / overdue.length : 0;

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          U.kpi({ label: "Overdue", value: C.num(overdue.length), tone: "c-danger", icon: "alert", foot: C.money(totalOverdueValue, true) + " at risk" }) +
          U.kpi({ label: "Due soon", value: C.num(soon.length), tone: "c-yellow", icon: "clock", foot: C.money(totalSoonValue, true) + " in the queue" }) +
          U.kpi({ label: "Stale (30+ days)", value: C.num(stale.length), tone: "", icon: "calendar", foot: "no contact recorded" }) +
          U.kpi({ label: "Avg overdue age", value: Math.round(avgDays) + " d", tone: "c-info", icon: "clock", foot: "since last touch" }) +
        "</div>" +

        '<div class="card">' +
          '<div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
            '<div class="segmented">' + Object.keys(labels).map(function (k) {
              return '<button class="' + (v.tab === k ? "active" : "") + '" data-action="fuTab" data-tab="' + k + '">' +
                labels[k] + " Â· " + sets[k].length + "</button>";
            }).join("") + "</div>" +
            '<input class="input search" id="fuSearch" data-input="fuSearch" placeholder="Find a businessâ€¦" value="' + C.esc(v.q) + '">' +
            '<span class="spacer"></span>' +
            '<span class="filter-count"><b>' + list.length + "</b> shown</span>" +
          "</div>" +
          '<div class="table-wrap" style="max-height:calc(100vh - 330px);overflow-y:auto"><table class="data"><thead><tr>' +
            "<th>Business</th><th>Stage</th><th class=\"num\">Value</th><th>Priority</th><th>Follow-up</th>" +
            '<th class="num">Days</th><th>Channel</th><th class="num">Actions</th></tr></thead><tbody>' +
          (list.length ? list.map(function (l) {
            var d = daysOf(l);
            return '<tr class="clickable" data-action="openLead" data-id="' + l.id + '">' +
              "<td><div class=\"cell-main truncate\" style=\"max-width:250px\">" + C.esc(l.business || "(unnamed)") + "</div>" +
                '<div class="cell-sub">' + (l.phone ? '<span class="mono">' + C.esc(l.phone) + "</span> Â· " : "") + C.esc(l.item || "â€”") + "</div></td>" +
              "<td>" + U.stageBadge(l.stage) + "</td>" +
              '<td class="num">' + (Number(l.value) ? C.money(l.value) : '<span class="faint">â€”</span>') + "</td>" +
              "<td>" + U.prioBadge(l.priority) + "</td>" +
              "<td>" + U.followBadge(l.followUp) + "</td>" +
              '<td class="num tiny ' + (d !== null && d > 30 ? "" : "muted") + '"' + (d !== null && d > 30 ? ' style="color:var(--danger);font-weight:600"' : "") + ">" + (d === null ? "â€”" : d) + "</td>" +
              '<td class="tiny muted truncate" style="max-width:130px">' + C.esc(l.channel || "â€”") + "</td>" +
              '<td class="actions"><button class="btn sm ghost" data-action="logContact" data-id="' + l.id + '" title="Log a contact today">Log</button>' +
                '<button class="btn sm ghost" data-action="snoozeLead" data-id="' + l.id + '" title="Snooze this follow-up">Snooze</button></td>' +
            "</tr>";
          }).join("") : '<tr><td colspan="8">' + U.empty("check", v.tab === "overdue" ? "Nothing overdue" : "Nothing here",
            v.tab === "overdue" ? "Every open deal has been touched recently. Good." : "Try another tab.") + "</td></tr>") +
          "</tbody></table></div>" +
        "</div>" +
        '<div class="callout">' + C.icon("sparkles") +
          "<div><b>How this works.</b> â€œLogâ€ stamps a fresh contact date and clears the alarm. â€œSnoozeâ€ keeps the deal open but resets the clock â€” use it when the customer asked for a later call.</div></div>" +
      "</div>";
    }
  };

  A.fuTab = function (d) { S.view.followups.tab = d.tab; C.render(); };
  IN.fuSearch = C.debounce(function (d, el) { S.view.followups.q = el.value; C.render(); }, 160);

  // ================================================================ COLD CALLS
  C.pages.calls = {
    render: function () {
      var v = S.view.calls;
      var calls = C.byBranch(S.calls).slice();
      if (v.status) calls = calls.filter(function (c) { return (c.status || "New") === v.status; });
      if (v.source) calls = calls.filter(function (c) { return c.source === v.source; });
      if (v.q) {
        var q = v.q.toLowerCase();
        calls = calls.filter(function (c) {
          return [c.business, c.phone, c.area, c.product, c.notes, c.nature].join(" ").toLowerCase().indexOf(q) !== -1;
        });
      }
      calls.sort(function (a, b) { return (b.date || "").localeCompare(a.date || "") || (b.id || "").localeCompare(a.id || ""); });

      var total = calls.length;
      var pages = Math.max(1, Math.ceil(total / v.size));
      v.page = C.clamp(v.page, 1, pages);
      var rows = calls.slice((v.page - 1) * v.size, v.page * v.size);

      var quoted = calls.filter(function (c) { return c.quoteGiven === "Yes" || c.status === "Quoted"; });
      var pushed = calls.filter(function (c) { return c.pushed; });
      var areas = C.uniq(calls.map(function (c) { return c.area; }).filter(Boolean));
      var statuses = C.uniq(C.byBranch(S.calls).map(function (c) { return c.status || "New"; }));
      var sources = C.uniq(S.calls.map(function (c) { return c.source; }).filter(Boolean));

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          U.kpi({ label: "Calls logged", value: C.num(total), tone: "", icon: "calls", foot: areas.length + " areas covered" }) +
          U.kpi({ label: "Quoted", value: C.num(quoted.length), tone: "c-magenta", icon: "tag", foot: C.pct(total ? (quoted.length / total) * 100 : 0, 0) + " of calls" }) +
          U.kpi({ label: "Pushed to pipeline", value: C.num(pushed.length), tone: "c-ok", icon: "arrowRight", foot: "converted into leads" }) +
          U.kpi({ label: "Hot zones", value: C.num(areas.length), tone: "c-info", icon: "target", foot: areas.slice(0, 2).join(", ") || "â€”" }) +
        "</div>" +
        '<div class="card">' +
          '<div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
            '<input class="input search" id="callSearch" data-input="callSearch" placeholder="Search business, area, noteâ€¦" value="' + C.esc(v.q) + '">' +
            '<select class="select" data-change="callStatus">' + U.options(statuses, v.status, "Any status") + "</select>" +
            '<select class="select" data-change="callSource">' + U.options(sources, v.source, "Any source") + "</select>" +
            '<span class="spacer"></span>' +
            '<button class="btn sm" data-action="exportCalls">' + C.icon("download") + "Export</button>" +
            '<button class="btn sm primary" data-action="newCall">' + C.icon("plus") + "Log call</button>" +
          "</div>" +
          '<div class="table-wrap" style="max-height:calc(100vh - 330px);overflow-y:auto"><table class="data"><thead><tr>' +
            "<th>Date</th><th>Business</th><th>Area</th><th>Phone</th><th>Product</th><th>Status</th>" +
            '<th class="num">Quote</th><th>Notes</th><th class="num">Action</th></tr></thead><tbody>' +
          (rows.length ? rows.map(function (c) {
            var statusCls = { New: "slate", Quoted: "violet", "Follow up": "amber", "Not interested": "red", Converted: "green" }[c.status] || "slate";
            return '<tr>' +
              '<td class="tiny muted nowrap">' + (c.date ? C.dateFmt(c.date) : '<span class="faint">â€”</span>') + "</td>" +
              "<td><div class=\"cell-main truncate\" style=\"max-width:210px\">" + C.esc(c.business || "(unnamed)") + "</div>" +
                '<div class="cell-sub">' + C.esc(c.nature || c.source || "â€”") + "</div></td>" +
              '<td class="tiny">' + C.esc(c.area || "â€”") + "</td>" +
              "<td>" + U.phoneCell(c.phone) + "</td>" +
              '<td class="tiny truncate" style="max-width:130px">' + C.esc(c.product || "â€”") + "</td>" +
              '<td><span class="badge ' + statusCls + '">' + C.esc(c.status || "New") + "</span>" +
                (c.pushed ? ' <span class="badge green" style="height:16px;font-size:9.5px;padding:0 5px">pushed</span>' : "") + "</td>" +
              '<td class="num tiny">' + (Number(c.quoteValue) ? C.money(c.quoteValue) : '<span class="faint">â€”</span>') + "</td>" +
              '<td class="tiny muted truncate" style="max-width:190px" title="' + C.esc(c.notes) + '">' + C.esc(c.notes || "â€”") + "</td>" +
              '<td class="actions">' + (c.pushed
                ? '<span class="hint">in pipeline</span>'
                : '<button class="btn sm" data-action="pushCall" data-id="' + c.id + '">Push</button>') + "</td>" +
            "</tr>";
          }).join("") : '<tr><td colspan="9">' + U.empty("calls", "No calls match", "Log a cold call to start building the list.") + "</td></tr>") +
          "</tbody></table></div>" + U.pager(total, v.page, v.size, "callsPage") + "</div>" +
        '<div class="callout">' + C.icon("sparkles") +
          "<div><b>Why log calls?</b> The original tracker had " + C.num(S.calls.length) +
          " rows across " + C.num(C.uniq(S.calls.map(function (c) { return c.area; }).filter(Boolean)).length) +
          " towns. Keeping them here means a prospect is never called twice by two different people.</div></div>" +
      "</div>";
    }
  };

  A.callsPage = function (d) { S.view.calls.page = Number(d.page); C.render(); };
  A.exportCalls = function () {
    var cols = [
      { key: "id", label: "ID" }, { key: "date", label: "Date" }, { key: "business", label: "Business" },
      { key: "nature", label: "Nature" }, { key: "area", label: "Area" }, { key: "branch", label: "Branch" },
      { key: "phone", label: "Phone" }, { key: "product", label: "Product" }, { key: "status", label: "Status" },
      { key: "quoteGiven", label: "Quote given" }, { key: "quoteValue", label: "Quote value" },
      { key: "notes", label: "Notes" }, { key: "pushed", label: "Pushed" }
    ];
    C.download("benykyms-cold-calls.csv", C.toCSV(C.byBranch(S.calls), cols), "text/csv;charset=utf-8");
    C.toast("Cold calls exported.");
  };
  IN.callSearch = C.debounce(function (d, el) { S.view.calls.q = el.value; S.view.calls.page = 1; C.render(); }, 170);
  CH.callStatus = function (d, el) { S.view.calls.status = el.value; S.view.calls.page = 1; C.render(); };
  CH.callSource = function (d, el) { S.view.calls.source = el.value; S.view.calls.page = 1; C.render(); };

  // ================================================================ DIRECTORY
  C.pages.directory = {
    render: function () {
      var v = S.view.directory;
      var all = S.contacts.slice();
      if (v.kind) all = all.filter(function (c) { return c.kind === v.kind; });
      if (v.location) all = all.filter(function (c) { return (c.location || "") === v.location; });
      if (v.q) {
        var q = v.q.toLowerCase();
        all = all.filter(function (c) {
          return [c.name, c.phone, c.location, c.category, c.product, c.feedback].join(" ").toLowerCase().indexOf(q) !== -1;
        });
      }
      all.sort(function (a, b) { return (a.location || "").localeCompare(b.location || "") || (a.name || "").localeCompare(b.name || ""); });

      var pages = Math.max(1, Math.ceil(all.length / v.size));
      v.page = C.clamp(v.page, 1, pages);
      var rows = all.slice((v.page - 1) * v.size, v.page * v.size);
      var smes = S.contacts.filter(function (c) { return c.kind === "SME"; }).length;
      var cyber = S.contacts.filter(function (c) { return c.kind === "Cyber"; }).length;
      var withPhone = S.contacts.filter(function (c) { return c.phone; }).length;

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          U.kpi({ label: "Prospects", value: C.num(S.contacts.length), tone: "", icon: "directory", foot: "in the calling list" }) +
          U.kpi({ label: "SME contacts", value: C.num(smes), tone: "c-info", icon: "users", foot: "shops and businesses" }) +
          U.kpi({ label: "Cyber shops", value: C.num(cyber), tone: "c-magenta", icon: "building", foot: "B2B cyber network" }) +
          U.kpi({ label: "Reachable", value: C.pct(S.contacts.length ? (withPhone / S.contacts.length) * 100 : 0, 0), tone: "c-ok", icon: "phone", foot: withPhone + " with a number" }) +
        "</div>" +
        '<div class="card">' +
          '<div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
            '<div class="segmented">' +
              ['', 'SME', 'Cyber'].map(function (k) {
                return '<button class="' + (v.kind === k ? "active" : "") + '" data-action="dirKind" data-kind="' + k + '">' +
                  (k || "All") + "</button>";
              }).join("") +
            "</div>" +
            '<input class="input search" id="dirSearch" data-input="dirSearch" placeholder="Name, phone, town, feedbackâ€¦" value="' + C.esc(v.q) + '">' +
            '<select class="select" data-change="dirLocation">' + U.options(U.locations(), v.location, "All locations") + "</select>" +
            '<span class="spacer"></span>' +
            '<span class="filter-count"><b>' + C.num(all.length) + "</b> shown</span>" +
            '<button class="btn sm" data-action="exportDirectory">' + C.icon("download") + "Export</button>" +
            '<button class="btn sm" data-action="newContact">' + C.icon("plus") + "Prospect</button>" +
          "</div>" +
          '<div class="table-wrap" style="max-height:calc(100vh - 330px);overflow-y:auto"><table class="data"><thead><tr>' +
            "<th>Name</th><th>Phone</th><th>Location</th><th>Category</th><th>Interested in</th><th>History</th>" +
            '<th class="num">Action</th></tr></thead><tbody>' +
          (rows.length ? rows.map(function (c) {
            return "<tr>" +
              "<td><div class=\"cell-main truncate\" style=\"max-width:190px\">" + C.esc(c.name || "(unnamed prospect)") + "</div>" +
                '<div class="cell-sub"><span class="badge ' + (c.kind === "Cyber" ? "violet" : "cyan") + '" style="height:16px;font-size:9.5px;padding:0 5px">' + C.esc(c.kind) + "</span></div></td>" +
              "<td>" + U.phoneCell(c.phone) + "</td>" +
              '<td class="tiny">' + C.esc(c.location || "â€”") + "</td>" +
              '<td class="tiny muted truncate" style="max-width:150px">' + C.esc(c.category || "â€”") + "</td>" +
              '<td class="tiny truncate" style="max-width:150px">' + C.esc(c.product || "â€”") + "</td>" +
              '<td class="tiny muted truncate" style="max-width:220px" title="' + C.esc(c.feedback) + '">' + C.esc(c.feedback || "â€”") + "</td>" +
              '<td class="actions"><button class="btn sm ghost" data-action="createLeadFromContact" data-id="' + c.id + '">Make lead</button>' +
                (c.phone ? '<button class="btn sm ghost" data-action="copyPhone" data-phone="' + C.esc(c.phone) + '" title="Copy number">' + C.icon("copy") + "</button>" : "") +
              "</td></tr>";
          }).join("") : '<tr><td colspan="7">' + U.empty("search", "No prospects match", "Try a different town or clear the search.") + "</td></tr>") +
          "</tbody></table></div>" + U.pager(all.length, v.page, v.size, "dirPage") + "</div>" +
      "</div>";
    }
  };

  A.dirKind = function (d) { S.view.directory.kind = d.kind; S.view.directory.page = 1; C.render(); };
  A.dirPage = function (d) { S.view.directory.page = Number(d.page); C.render(); };
  IN.dirSearch = C.debounce(function (d, el) { S.view.directory.q = el.value; S.view.directory.page = 1; C.render(); }, 170);
  CH.dirLocation = function (d, el) { S.view.directory.location = el.value; S.view.directory.page = 1; C.render(); };
  A.exportDirectory = function () {
    var cols = [
      { key: "id", label: "ID" }, { key: "kind", label: "Kind" }, { key: "name", label: "Name" },
      { key: "phone", label: "Phone" }, { key: "location", label: "Location" },
      { key: "category", label: "Category" }, { key: "product", label: "Interested in" }, { key: "feedback", label: "History" }
    ];
    C.download("benykyms-directory.csv", C.toCSV(S.contacts, cols), "text/csv;charset=utf-8");
    C.toast("Directory exported.");
  };

  // ================================================================ REPORTS
  C.pages.reports = {
    render: function () {
      var leads = C.scopedLeads();
      var s = C.summarize(leads);
      var months = C.series(C.byBranch(S.leads));

      var bestMonth = months.slice().sort(function (a, b) { return b.revenue - a.revenue; })[0];
      var bestChannel = s.byChannel.slice().sort(function (a, b) { return b.revenue - a.revenue; })[0];
      var bestProduct = s.byProduct.filter(function (p) { return p.key !== "Uncategorised"; })
        .sort(function (a, b) { return b.revenue - a.revenue; })[0];

      var monthRows = months.slice().reverse().map(function (m, i, arr) {
        var prev = arr[i + 1];
        var d = prev && prev.revenue ? ((m.revenue - prev.revenue) / prev.revenue) * 100 : null;
        return '<tr><td><b style="font-weight:600">' + C.monthLabel(m.key) + "</b></td>" +
          '<td class="num">' + C.num(m.leads) + "</td>" +
          '<td class="num">' + C.num(m.won) + "</td>" +
          '<td class="num">' + C.pct(m.leads ? (m.won / m.leads) * 100 : 0) + "</td>" +
          '<td class="num" style="font-weight:600">' + C.money(m.revenue) + "</td>" +
          '<td class="num">' + C.money(m.pipeline) + "</td>" +
          '<td class="num ' + (d > 0 ? "delta up" : d < 0 ? "delta down" : "delta flat") + '">' +
            (d === null ? "â€”" : (d > 0 ? "+" : "") + d.toFixed(1) + "%") + "</td></tr>";
      }).join("");

      var channelRows = s.byChannel.slice().sort(function (a, b) { return b.revenue - a.revenue; }).map(function (g) {
        return "<tr><td><b style=\"font-weight:600\">" + C.esc(g.key) + "</b></td>" +
          '<td class="num">' + C.num(g.leads) + "</td>" +
          '<td class="num">' + C.num(g.won) + "</td>" +
          '<td class="num">' + C.pct(g.conv) + "</td>" +
          '<td class="num" style="font-weight:600">' + C.money(g.revenue) + "</td>" +
          '<td class="num">' + C.money(g.pipeline) + "</td></tr>";
      }).join("");

      var productRows = s.byProduct.filter(function (p) { return p.key !== "Uncategorised"; })
        .sort(function (a, b) { return b.revenue - a.revenue; }).map(function (g) {
          return "<tr><td>" + C.esc(g.key) + "</td>" +
            '<td class="num">' + C.num(g.leads) + "</td>" +
            '<td class="num">' + C.num(g.won) + "</td>" +
            '<td class="num">' + C.pct(g.conv) + "</td>" +
            '<td class="num" style="font-weight:600">' + C.money(g.revenue) + "</td></tr>";
        }).join("");

      var scoreBuckets = [0, 0, 0, 0, 0];
      leads.forEach(function (l) {
        var sc = l.score === null || l.score === undefined ? 0 : l.score;
        var i = sc >= 8 ? 4 : sc >= 6 ? 3 : sc >= 4 ? 2 : sc >= 2 ? 1 : 0;
        scoreBuckets[i]++;
      });
      var scoreLabels = ["0â€“1 Â· cold", "2â€“3 Â· weak", "4â€“5 Â· warm", "6â€“7 Â· good", "8â€“10 Â· hot"];
      var scoreColors = ["#64748b", "#fb7185", "#fbbf24", "#2F7FD1", "#34d399"];

      var branchRows = s.byBranch.map(function (g) {
        return "<tr><td><b style=\"font-weight:600\">" + C.esc(g.key) + "</b></td>" +
          '<td class="num">' + C.num(g.leads) + "</td>" +
          '<td class="num">' + C.num(g.won) + "</td>" +
          '<td class="num">' + C.pct(g.conv) + "</td>" +
          '<td class="num" style="font-weight:600">' + C.money(g.revenue) + "</td></tr>";
      }).join("");

      return '<div class="stack">' +
        '<div class="row wrap">' +
          '<div class="hint">' + C.icon("reports", "") + " All periods Â· " + C.esc(S.ui.branch) + " branch scope Â· " + C.num(leads.length) + " leads</div>" +
          '<div class="spacer"></div>' +
          '<button class="btn sm" data-action="exportReport">' + C.icon("download") + "Export monthly CSV</button>" +
        "</div>" +

        '<div class="grid cols-3">' +
          U.kpi({ label: "Best month", value: bestMonth ? C.money(bestMonth.revenue, true) : "â€”", small: true, tone: "c-ok", foot: bestMonth ? C.monthLabel(bestMonth.key) + " Â· " + bestMonth.won + " won" : "" }) +
          U.kpi({ label: "Best channel", value: bestChannel ? bestChannel.key : "â€”", small: true, tone: "", foot: bestChannel ? C.money(bestChannel.revenue) + " Â· " + C.pct(bestChannel.conv, 0) + " conv" : "" }) +
          U.kpi({ label: "Best product line", value: bestProduct ? bestProduct.key : "â€”", small: true, tone: "c-magenta", foot: bestProduct ? C.money(bestProduct.revenue) + " won" : "" }) +
        "</div>" +

        '<div class="card"><div class="card-head"><div><h3>Revenue by month</h3><p>Closed-won value per month across all branches in scope</p></div>' +
          '<div class="right legend"><span><i style="background:#34d399"></i>Closed revenue</span></div></div>' +
          '<div class="card-body">' +
          C.charts.trend(months.map(function (m) { return { label: C.monthLabel(m.key), revenue: m.revenue, leads: m.leads }; }),
            [{ key: "revenue", label: "Revenue", color: "#34d399" }], { money: true, aria: "Revenue by month" }) +
          "</div></div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Month by month</h3><p>Leads, wins, conversion and revenue</p></div></div>' +
            '<div class="card-body flush"><div class="table-wrap"><table class="data"><thead><tr>' +
            '<th>Month</th><th class="num">Leads</th><th class="num">Won</th><th class="num">Conv.</th>' +
            '<th class="num">Revenue</th><th class="num">Pipeline</th><th class="num">vs prev</th></tr></thead><tbody>' +
            (monthRows || '<tr><td colspan="7">' + U.empty("calendar", "No dated leads") + "</td></tr>") +
            "</tbody></table></div></div></div>" +

          '<div class="stack">' +
            '<div class="card"><div class="card-head"><div><h3>Lead score mix</h3><p>How qualified the book is</p></div></div>' +
              '<div class="card-body">' + C.charts.barList(scoreLabels.map(function (lbl, i) {
                return { label: lbl, value: scoreBuckets[i], color: scoreColors[i] };
              })) + "</div></div>" +
            '<div class="card"><div class="card-head"><div><h3>Branch split</h3><p>Same scope, by branch</p></div></div>' +
              '<div class="card-body flush"><table class="data"><thead><tr><th>Branch</th><th class="num">Leads</th>' +
              '<th class="num">Won</th><th class="num">Conv.</th><th class="num">Revenue</th></tr></thead><tbody>' +
              branchRows + "</tbody></table></div></div>" +
          "</div>" +
        "</div>" +

        '<div class="card"><div class="card-head"><div><h3>Channel leaderboard</h3><p>Every source, ranked by closed revenue</p></div></div>' +
          '<div class="card-body flush"><div class="table-wrap"><table class="data"><thead><tr>' +
          '<th>Channel</th><th class="num">Leads</th><th class="num">Won</th><th class="num">Conversion</th>' +
          '<th class="num">Closed revenue</th><th class="num">Open pipeline</th></tr></thead><tbody>' +
          (channelRows || '<tr><td colspan="6">' + U.empty("inbox", "No channel data") + "</td></tr>") +
          "</tbody></table></div></div></div>" +

        '<div class="card"><div class="card-head"><div><h3>Product line performance</h3><p>Parsed from the free-text â€œitems interestedâ€ column</p></div></div>' +
          '<div class="card-body flush"><div class="table-wrap"><table class="data"><thead><tr>' +
          '<th>Product line</th><th class="num">Leads</th><th class="num">Won</th><th class="num">Conversion</th>' +
          '<th class="num">Closed revenue</th></tr></thead><tbody>' +
          (productRows || '<tr><td colspan="5">' + U.empty("tag", "No product data") + "</td></tr>") +
          "</tbody></table></div></div></div>" +
      "</div>";
    }
  };

  A.exportReport = function () {
    var months = C.series(C.byBranch(S.leads));
    var cols = [
      { key: "key", label: "Month" }, { key: "leads", label: "Leads" }, { key: "won", label: "Won" },
      { key: "revenue", label: "Closed revenue" }, { key: "pipeline", label: "Open pipeline" }
    ];
    C.download("benykyms-monthly-report.csv", C.toCSV(months, cols), "text/csv;charset=utf-8");
    C.toast("Monthly report exported.");
  };

  // ================================================================ DATA
  C.pages.data = {
    render: function () {
      var payload = JSON.stringify(S.collections);
      var bytes = payload.length;
      var usedPct = C.clamp((bytes / 5000000) * 100, 0.5, 100);
      var saved = S.saved ? S.saved.toLocaleString() : "not yet";
      var c = function (k) { return C.coll(k).length; };

      var counts = [
        ["Leads", c("leads")], ["Employees", c("employees")], ["Attendance rows", c("attendance")],
        ["Payslips", c("payslips")], ["Tasks", c("tasks")], ["Projects", c("projects")],
        ["Assets", c("assets")], ["Vehicles", c("vehicles")], ["Documents", c("documents")],
        ["Incidents", c("incidents")], ["Inspections", c("inspections")], ["Prospects", c("contacts")]
      ];

      return '<div class="stack">' +
        '<div class="grid split-1-2">' +
          '<div class="card"><div class="card-head"><div><h3>Local database</h3><p>Everything lives in this browser</p></div></div>' +
            '<div class="card-body stack" style="gap:9px">' +
              counts.map(function (row) {
                return '<div class="row" style="justify-content:space-between"><span class="muted tiny">' + row[0] +
                  '</span><b class="num">' + C.num(row[1]) + "</b></div>";
              }).join("") +
              "<div style=\"margin-top:6px\"><div class=\"row\" style=\"justify-content:space-between;margin-bottom:5px\">" +
                '<span class="muted tiny">Browser storage</span><span class="tiny num">' + (bytes / 1024).toFixed(0) + " KB</span></div>" +
                '<div class="meter"><i style="width:' + usedPct.toFixed(1) + '%"></i></div>' +
                '<div class="tiny faint" style="margin-top:5px">Last saved: ' + C.esc(saved) + "</div></div>" +
              '<button class="btn sm" data-action="saveNow">' + C.icon("save") + "Save now</button>" +
            "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Backup &amp; restore</h3><p>Move the whole system between computers</p></div></div>' +
            '<div class="card-body stack" style="gap:12px">' +
              '<div class="row wrap" style="gap:8px">' +
                '<button class="btn primary" data-action="backupJSON">' + C.icon("download") + "Full backup (JSON)</button>" +
                '<button class="btn" data-action="empExport">' + C.icon("download") + "Employees CSV</button>" +
                '<button class="btn" data-action="exportLeads">' + C.icon("download") + "Leads CSV</button>" +
                '<button class="btn" data-action="projExport">' + C.icon("download") + "Projects CSV</button>" +
              "</div>" +
              '<div class="callout">' + C.icon("alert") +
                "<div><b>Keep a backup.</b> Clearing browser data wipes this database. The JSON backup restores every collection, edit and note.</div></div>" +
              '<div class="row wrap" style="gap:8px">' +
                '<label class="btn" style="cursor:pointer">' + C.icon("upload") + "Import backup" +
                  '<input type="file" id="importFile" accept="application/json,.json" hidden data-change="importFile"></label>' +
                '<button class="btn danger" data-action="resetSeed">' + C.icon("refresh") + "Reset to seeded data</button>" +
              "</div>" +
              '<div class="hint">Backups include all ' + Object.keys(S.collections).length + " collections, including HR, operations and the sales pipeline.</div>" +
            "</div></div>" +
        "</div>" +

        '<div class="card"><div class="card-head"><div><h3>Where this data came from</h3><p>Provenance, cleaning and what is still demo data</p></div>' +
          '<div class="right"><span class="badge green">' + C.num(c("leads")) + " sales leads loaded</span></div></div>" +
          '<div class="card-body stack" style="gap:14px">' +
            '<div class="callout">' + C.icon("sparkles") +
              "<div><b>Sales data is real:</b> imported from the â€œCRM TOOLâ€ Google Sheet for Benykyms Printers â€” tabs " +
              "<i>Leads &amp; Pipeline (Thika)</i>, <i>Leads &amp; Pipeline (Muranga)</i>, <i>Cold Call Tracker</i>, " +
              "<i>SMES</i> and <i>Raw Cyber data</i>. Dashboard snapshot: " + C.dateFmt(S.meta.snapshot || S.meta.asOf) + ".</div></div>" +
            '<div class="callout warn">' + C.icon("alertTriangle") +
              "<div><b>HR, operations, projects, quality, assets, fleet, documents and finance are structured demo records.</b> " +
              "They follow Benykyms' real departments, branches, products and customers so the system can be evaluated end to end, " +
              "but they are not your live personnel data. Replace them through the registers (or import your own backup) before operational use.</div></div>" +
            '<div class="grid cols-2" style="gap:12px">' +
              '<div><div class="tiny faint" style="text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px">Cleaned during the sales import</div>' +
                '<ul style="margin:0;padding-left:18px;font-size:12.5px;color:var(--muted);line-height:1.9">' +
                "<li>Stages unified â€” â€œClosed Won Dealâ€, stray spaces and blanks normalised</li>" +
                "<li>Channels spelled consistently â€” â€œReferallâ€ ? Referral, double spaces fixed</li>" +
                "<li>Phone numbers rebuilt to <span class=\"mono\">07xx xxx xxx</span> from floats and 254-prefixed values</li>" +
                "<li>Quote values parsed from text like â€œKSh4,000.00â€ and â€œ-â€</li>" +
                "<li>Products tagged from the free-text item column</li>" +
                "<li>â€œRepeat â€ / â€œNewâ€ customer types trimmed</li>" +
                "</ul></div>" +
              '<div><div class="tiny faint" style="text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px">Why the sales numbers match</div>' +
                '<ul style="margin:0;padding-left:18px;font-size:12.5px;color:var(--muted);line-height:1.9">' +
                "<li>Conversion = won Ã· all leads in the period</li>" +
                "<li>Win rate = won Ã· (won + lost)</li>" +
                "<li>Open pipeline = every lead not won or lost, including unstaged rows</li>" +
                "<li>September 2026, Thika: 227 leads Â· 100 won Â· KSh827,010 revenue</li>" +
                "<li>Same month open pipeline: KSh2,601,224 â€” matching the sheet exactly</li>" +
                "<li>Payroll uses NSSF 6%, SHIF 2.75%, housing 1.5% and current PAYE bands</li>" +
                "</ul></div>" +
            "</div>" +
            '<div class="row wrap" style="gap:8px">' +
              '<a class="btn sm" href="https://docs.google.com/spreadsheets/d/16BnVfrGIBV1pZiMiy-ZbAUxdLv-oW-YyrvhDZapU_HY/edit" target="_blank" rel="noopener">' +
                C.icon("arrowRight") + "Open the source sheet</a>" +
              '<span class="hint">Sheet name: CRM TOOL Â· Thika &amp; Muranga branches</span>' +
            "</div>" +
          "</div></div>" +

        '<div class="card"><div class="card-head"><div><h3>Keyboard shortcuts</h3><p>Move faster</p></div></div>' +
          '<div class="card-body"><div class="grid cols-3" style="gap:10px">' +
            [["Ctrl K", "Command palette"], ["/", "Focus search"], ["Ctrl S", "Save now"], ["Esc", "Close panel"],
             ["Drag & drop", "Move a deal or task"], ["Role switch", "Sidebar, bottom left"]]
              .map(function (k) {
                return '<div class="row" style="justify-content:space-between;font-size:12.5px;color:var(--muted)">' +
                  "<span>" + k[1] + '</span><kbd style="border:1px solid var(--border);border-radius:5px;padding:1px 6px;font-size:11px;background:var(--surface-2)">' +
                  k[0] + "</kbd></div>";
              }).join("") +
          "</div></div></div>" +
      "</div>";
    }
  };

  A.backupJSON = function () {
    var data = {
      app: "benykyms-ebms", v: 2, exportedAt: new Date().toISOString(),
      meta: { company: S.meta.company, asOf: S.meta.asOf },
      collections: S.collections, ui: S.ui
    };
    C.download("benykyms-ebms-backup-" + C.todayISO() + ".json", JSON.stringify(data, null, 1), "application/json");
    C.toast("Full system backup downloaded.");
  };

  A.resetSeed = function () {
    U.confirm({
      title: "Reset to the seeded data?",
      text: "Every change made in this system â€” sales, HR, operations, projects and documents â€” will be discarded and the original seed restored.",
      confirmLabel: "Reset everything",
      danger: true,
      onConfirm: function () { C.resetToSeed(); }
    });
  };

  CH.importFile = function (d, el) {
    var file = el.files && el.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        var cols = data && data.collections;
        var legacy = data && Array.isArray(data.leads);
        if (!cols && !legacy) throw new Error("not an EBMS backup");
        var total = 0;
        if (cols) Object.keys(cols).forEach(function (k) { total += (cols[k] || []).length; });
        else total = data.leads.length;
        U.confirm({
          title: "Replace current data?",
          text: "The backup contains " + C.num(total) + " records. This overwrites what is here now.",
          confirmLabel: "Import and replace",
          onConfirm: function () {
            if (cols) {
              Object.keys(cols).forEach(function (k) {
                if (Array.isArray(cols[k])) S.collections[k] = cols[k];
              });
            } else {
              S.leads = data.leads;
              S.calls = data.calls || [];
              S.contacts = data.contacts || [];
              S.activities = data.activities || [];
            }
            if (data.ui) S.ui = Object.assign(S.ui, data.ui);
            C.persist();
            C.renderShell();
            C.render();
            C.toast("Backup imported.");
          }
        });
      } catch (err) {
        C.toast("That file is not a valid EBMS backup.", "error");
      }
      el.value = "";
    };
    reader.readAsText(file);
  };
})();