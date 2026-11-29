/* ==========================================================================
   Benykyms Printers CRM — views part 1
   Dashboard · Pipeline · Leads
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, U = window.CRM.ui, S = C.state, A = C.actions, CH = C.changes, IN = C.inputs;

  // ------------------------------------------------------------------ helpers
  function prevMonth(ym) {
    var p = ym.split("-"), y = Number(p[0]), m = Number(p[1]) - 1;
    if (m === 0) { m = 12; y -= 1; }
    return y + "-" + String(m).padStart(2, "0");
  }
  function delta(cur, prev) {
    if (!prev) return null;
    return ((cur - prev) / prev) * 100;
  }
  function scoreClass(s) { return s >= 7 ? "green" : s >= 5 ? "cyan" : s >= 3 ? "amber" : "red"; }
  function moneyOrDash(v) {
    return Number(v) ? C.money(v) : '<span class="faint">—</span>';
  }
  function valueCell(v) {
    return Number(v) ? '<span class="num">' + C.money(v) + "</span>" : '<span class="faint num">—</span>';
  }

  // ================================================================ DASHBOARD
  C.pages.dashboard = {
    render: function () {
      var period = S.ui.period;
      var leads = C.scopedLeads(period);
      var s = C.summarize(leads);
      var isAll = period === "all";
      var prevKey = isAll ? null : prevMonth(period);
      var prev = prevKey ? C.summarize(C.scopedLeads(prevKey)) : null;
      var monthKeys = C.monthsAvailable().slice().reverse();

      var trendPoints, trendTitle, trendSub;
      if (isAll) {
        var ms = C.series(C.byBranch(S.leads));
        trendPoints = ms.map(function (m) { return { label: C.monthLabel(m.key), leads: m.leads, won: m.won, revenue: m.revenue }; });
        trendTitle = "Lead flow by month";
        trendSub = "Leads captured versus deals won across the whole history";
      } else {
        var ws = C.weekSeries(leads);
        trendPoints = ws.map(function (w) { return { label: C.dateShort(w.key), leads: w.leads, won: w.won, revenue: w.revenue }; });
        trendTitle = "Lead flow by week";
        trendSub = "Week starting — leads captured versus deals won";
      }

      // attention: overdue first, then due soon, high priority first
      var prioRank = { High: 0, Medium: 1, Low: 2 };
      var attention = C.scopedLeads().filter(function (l) {
        return C.isOpen(l) && (l.followUp === "Overdue" || l.followUp === "Follow up soon");
      }).sort(function (a, b) {
        var fa = a.followUp === "Overdue" ? 0 : 1, fb = b.followUp === "Overdue" ? 0 : 1;
        if (fa !== fb) return fa - fb;
        var pa = prioRank[a.priority], pb = prioRank[b.priority];
        if (pa !== pb) return (pa === undefined ? 3 : pa) - (pb === undefined ? 3 : pb);
        return (b.value || 0) - (a.value || 0);
      });

      var openDeals = C.scopedLeads().filter(C.isOpen).sort(function (a, b) { return (b.value || 0) - (a.value || 0); }).slice(0, 9);

      var stageRows = ["Lead", "Pipeline", "Quotation Sent", "Follow up", "Negotiation", "Closed Won Deal", "Deal Lost"]
        .filter(function (st) { return (s.byStage[st] || 0) > 0 || C.meta.OPEN_STAGES.indexOf(st) >= 0; })
        .map(function (st) { return { label: st, value: s.byStage[st] || 0, color: C.meta.STAGE_COLOR[st] }; });
      if (s.byStage.Unspecified) stageRows.push({ label: "Unspecified", value: s.byStage.Unspecified, color: C.meta.STAGE_COLOR.Unspecified });

      var custColors = { New: "#2F7FD1", Repeat: "#E31E24", Unspecified: "#64748b" };
      var custItems = s.byCustomer.map(function (g) {
        return { label: g.key, value: g.leads, color: custColors[g.key] || "#64748b" };
      });
      var prodItems = s.byProduct.filter(function (p) { return p.key !== "Uncategorised"; })
        .sort(function (a, b) { return b.revenue - a.revenue; }).slice(0, 6)
        .map(function (p) { return { label: p.key, value: p.revenue || p.leads, display: C.money(p.revenue, true), sub: p.leads + " leads" }; });

      return '<div class="stack">' +
        '<div class="row wrap" style="gap:10px">' +
          '<div><div class="hint" style="gap:7px">' + C.icon("layers", "") +
            "Live snapshot " + C.dateFmt(S.meta.snapshot) + " · " + C.esc(S.ui.branch) + " branch scope</div>" +
            '<div class="tiny faint">' + C.num(leads.length) + " leads in selection · " + C.num(C.scopedLeads().length) + " total</div></div>" +
          '<div class="spacer"></div>' +
          '<label class="field" style="min-width:150px"><select class="select" data-change="period">' +
            '<option value="all"' + (period === "all" ? " selected" : "") + ">All time</option>" +
            monthKeys.map(function (m) { return '<option value="' + m + '"' + (period === m ? " selected" : "") + ">" + C.monthLabel(m) + "</option>"; }).join("") +
          "</select></label>" +
          '<button class="btn sm" data-action="exportLeads">' + C.icon("download") + "Export</button>" +
        "</div>" +

        '<div class="kpi-grid">' +
          U.kpi({
            label: "Closed revenue", value: C.money(s.revenue), tone: "c-ok", icon: "target",
            delta: prev ? delta(s.revenue, prev.revenue) : null,
            foot: s.won + " won deals" + (prev ? "" : "")
          }) +
          U.kpi({
            label: "Open pipeline", value: C.money(s.pipeline), tone: "", icon: "pipeline",
            delta: prev ? delta(s.pipeline, prev.pipeline) : null,
            foot: s.open + " open deals"
          }) +
          U.kpi({
            label: "Conversion rate", value: C.pct(s.conv), tone: "c-magenta", icon: "sparkles",
            delta: prev ? s.conv - prev.conv : null,
            foot: "won ÷ all leads"
          }) +
          U.kpi({
            label: "Won deals", value: C.num(s.won), tone: "c-info", icon: "flag",
            delta: prev ? delta(s.won, prev.won) : null,
            foot: s.lost + " lost"
          }) +
        "</div>" +

        '<div class="kpi-grid">' +
          U.kpi({ label: "Total leads", value: C.num(s.total), small: true, foot: C.num(s.dupGroups) + " duplicate numbers" }) +
          U.kpi({ label: "Open deals", value: C.num(s.open), small: true, foot: C.money(s.open ? s.pipeline / s.open : 0, true) + " average" }) +
          U.kpi({ label: "Win rate", value: C.pct(s.winRate), small: true, foot: "won ÷ (won + lost)" }) +
          U.kpi({ label: "Avg won deal", value: C.money(s.avgDeal), small: true, foot: "per closed-won deal" }) +
        "</div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>' + trendTitle + "</h3><p>" + trendSub + "</p></div>" +
            '<div class="right"><div class="legend"><span><i style="background:#2F7FD1"></i>Leads</span>' +
            '<span><i style="background:#34d399"></i>Won</span></div></div></div>' +
            '<div class="card-body">' +
            C.charts.trend(trendPoints, [
              { key: "leads", label: "Leads", color: "#2F7FD1" },
              { key: "won", label: "Won", color: "#34d399" }
            ], { aria: "Leads and won deals over time" }) +
            "</div></div>" +

          '<div class="card"><div class="card-head"><div><h3>Follow-ups needing you</h3>' +
            "<p>Overdue first, then high-value deals due soon</p></div>" +
            '<div class="right"><span class="badge ' + (attention.length ? "red" : "green") + '">' +
            attention.length + "</span></div></div>" +
            '<div class="card-body tight">' +
            (attention.length ? '<div class="stack" style="gap:2px">' + attention.slice(0, 7).map(function (l) {
              return '<button class="row" data-action="openLead" data-id="' + l.id + '" style="padding:8px;border-radius:8px;background:transparent;border:0;cursor:pointer;text-align:left;width:100%">' +
                '<span class="flag-dot ' + (l.priority === "High" ? "high" : l.priority === "Medium" ? "medium" : "") + '" style="' + (l.priority === "Low" ? "background:var(--faint)" : "") + '"></span>' +
                '<span style="min-width:0;flex:1"><span class="truncate" style="display:block;font-size:12.5px;font-weight:550;color:var(--text)">' +
                C.esc(l.business || "(unnamed)") + '</span><span class="tiny muted">' + C.esc(l.stage) + " · " + (l.daysSinceContact === null || l.daysSinceContact === undefined ? "—" : l.daysSinceContact) + " days</span></span>" +
                '<span class="tiny num" style="color:var(--text-2);font-weight:600">' + C.money(l.value, true) + "</span></button>";
            }).join("") + "</div>" : U.empty("check", "Nothing overdue", "Every open deal has a fresh follow-up.")) +
            "</div></div>" +
        "</div>" +

        '<div class="grid cols-2">' +
          '<div class="card"><div class="card-head"><div><h3>Pipeline funnel</h3><p>' +
            C.pct(s.conv) + " of leads convert · " + C.money(s.pipeline, true) + " still open</p></div></div>" +
            '<div class="card-body">' + C.charts.funnel(stageRows, s.total) +
            '<div class="hint" style="margin-top:12px">Unspecified rows are leads imported without a stage; they still count as open pipeline.</div></div></div>' +

          '<div class="card"><div class="card-head"><div><h3>Channel performance</h3><p>Leads and revenue by source</p></div></div>' +
            '<div class="card-body">' +
            C.charts.barList(s.byChannel.slice(0, 8).map(function (g) {
              return {
                label: g.key, value: g.leads,
                display: C.num(g.leads) + " · " + C.money(g.revenue, true),
                sub: C.pct(g.conv, 0) + " conv",
                color: g.key === "TikTok" ? "#E31E24" : g.key === "Existing Clients" ? "#34d399" : g.key.indexOf("Marketer") === 0 ? "#5B9BD5" : "#2F7FD1"
              };
            })) + "</div></div>" +
        "</div>" +

        '<div class="grid split-2-1">' +
          '<div class="card"><div class="card-head"><div><h3>Top open deals</h3><p>Largest live opportunities by quoted value</p></div>' +
            '<div class="right"><button class="btn sm ghost" data-action="goPipeline">Board ' + C.icon("arrowRight") + "</button></div></div>" +
            '<div class="card-body flush"><div class="table-wrap"><table class="data"><thead><tr>' +
            '<th style="width:34px">#</th><th>Contact</th><th class="num">Value</th><th>Stage</th><th>Channel</th></tr></thead><tbody>' +
            (openDeals.length ? openDeals.map(function (l, i) {
              return '<tr class="clickable" data-action="openLead" data-id="' + l.id + '">' +
                '<td class="faint num">' + (i + 1) + "</td>" +
                '<td><div class="cell-main truncate" style="max-width:230px">' + C.esc(l.business || "(unnamed)") + "</div>" +
                '<div class="cell-sub">' + C.esc(l.item || l.nature || "—") + "</div></td>" +
                '<td class="num" style="font-weight:600">' + C.money(l.value) + "</td>" +
                "<td>" + U.stageBadge(l.stage) + "</td>" +
                '<td class="tiny muted">' + C.esc(l.channel || "—") + "</td></tr>";
            }).join("") : '<tr><td colspan="5">' + U.empty("inbox", "No open deals", "Everything is closed — time to prospect.") + "</td></tr>") +
            "</tbody></table></div></div></div>" +

          '<div class="stack">' +
            '<div class="card"><div class="card-head"><div><h3>Customer mix</h3><p>New versus repeat business</p></div></div>' +
              '<div class="card-body row" style="gap:18px;align-items:center">' +
              C.charts.donut(custItems, { centerValue: C.num(s.total), centerLabel: "leads", size: 150, thickness: 16 }) +
              '<div style="flex:1;min-width:0">' + custItems.map(function (it) {
                return '<div class="row" style="padding:5px 0;font-size:12.5px">' +
                  '<span class="legend"><i style="background:' + it.color + '"></i></span>' +
                  '<span style="color:var(--text-2)">' + C.esc(it.label) + "</span>" +
                  '<span class="spacer"></span><span class="num" style="font-weight:600">' + C.num(it.value) + "</span>" +
                  '<span class="tiny faint num" style="width:44px;text-align:right">' + C.pct((it.value / (s.total || 1)) * 100, 0) + "</span></div>";
              }).join("") + "</div></div></div>" +

            '<div class="card"><div class="card-head"><div><h3>Product mix</h3><p>Top lines by won revenue</p></div></div>' +
              '<div class="card-body">' + (prodItems.length ? C.charts.barList(prodItems) : U.empty("tag", "No product data")) + "</div></div>" +
          "</div>" +
        "</div>" +

        (S.ui.branch === "All" ? branchCard(leads) : "") +
      "</div>";
    }
  };

  function branchCard(leads) {
    var stats = {};
    leads.forEach(function (l) {
      var g = stats[l.branch] || (stats[l.branch] = { branch: l.branch, leads: 0, won: 0, revenue: 0, pipeline: 0, lost: 0 });
      g.leads++;
      if (l.stage === "Closed Won Deal") { g.won++; g.revenue += l.value || 0; }
      else if (l.stage === "Deal Lost") g.lost++;
      else g.pipeline += l.value || 0;
    });
    var rows = Object.keys(stats).map(function (k) { return stats[k]; }).sort(function (a, b) { return b.revenue - a.revenue; });
    return '<div class="card"><div class="card-head"><div><h3>Branch comparison</h3><p>Same period, side by side</p></div></div>' +
      '<div class="card-body flush"><div class="table-wrap"><table class="data"><thead><tr>' +
      "<th>Branch</th><th class=\"num\">Leads</th><th class=\"num\">Won</th><th class=\"num\">Conversion</th>" +
      '<th class="num">Closed revenue</th><th class="num">Open pipeline</th><th class="num">Avg deal</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return "<tr><td><div class=\"row\" style=\"gap:7px\"><span class=\"flag-dot\" style=\"background:" +
          (r.branch === "Thika" ? "#2F7FD1" : "#E31E24") + '"></span><b style="font-weight:600">' + C.esc(r.branch) + "</b></div></td>" +
          '<td class="num">' + C.num(r.leads) + "</td>" +
          '<td class="num">' + C.num(r.won) + "</td>" +
          '<td class="num">' + C.pct(r.leads ? (r.won / r.leads) * 100 : 0) + "</td>" +
          '<td class="num" style="font-weight:600">' + C.money(r.revenue) + "</td>" +
          '<td class="num">' + C.money(r.pipeline) + "</td>" +
          '<td class="num">' + C.money(r.won ? r.revenue / r.won : 0) + "</td></tr>";
      }).join("") + "</tbody></table></div></div></div>";
  }

  A.goPipeline = function () { C.go("pipeline"); };
  A.goReports = function () { C.go("reports"); };
  A.exportLeads = function () {
    var leads = C.scopedLeads(S.ui.period);
    var cols = [
      { key: "id", label: "ID" }, { key: "date", label: "Date" }, { key: "business", label: "Business" },
      { key: "nature", label: "Nature" }, { key: "phone", label: "Phone" }, { key: "item", label: "Items" },
      { key: "products", label: "Products" }, { key: "value", label: "Value" }, { key: "stage", label: "Stage" },
      { key: "customerType", label: "Customer type" }, { key: "channel", label: "Channel" },
      { key: "followUp", label: "Follow-up" }, { key: "priority", label: "Priority" },
      { key: "score", label: "Score" }, { key: "branch", label: "Branch" }, { key: "duplicate", label: "Duplicate" }
    ];
    C.download("benykyms-leads-" + (S.ui.period || "all") + ".csv", C.toCSV(leads, cols), "text/csv;charset=utf-8");
    C.toast("Leads exported.");
  };

  CH.period = function (d, el) {
    S.ui.period = el.value;
    C.persist();
    C.render();
  };

  // ================================================================ PIPELINE
  C.pages.pipeline = {
    render: function () {
      var v = S.view.pipeline;
      var all = C.scopedLeads();
      var leads = all.filter(function (l) {
        if (v.channel && l.channel !== v.channel) return false;
        if (v.priority && l.priority !== v.priority) return false;
        if (v.q) {
          var hay = [l.business, l.phone, l.item, l.nature, l.channel].join(" ").toLowerCase();
          if (hay.indexOf(v.q.toLowerCase()) === -1) return false;
        }
        return true;
      });

      var open = leads.filter(C.isOpen);
      var openValue = C.sum(open, function (l) { return l.value; });
      var overdue = open.filter(function (l) { return l.followUp === "Overdue"; }).length;
      var high = open.filter(function (l) { return l.priority === "High"; }).length;

      var stages = C.meta.OPEN_STAGES.slice();
      if (leads.some(function (l) { return !l.stage || l.stage === "Unspecified"; })) stages.push("Unspecified");
      if (S.ui.showClosed) stages = stages.concat(C.meta.CLOSED_STAGES);

      var cols = stages.map(function (st) {
        var items = leads.filter(function (l) { return (l.stage || "Unspecified") === st; })
          .sort(function (a, b) { return (b.value || 0) - (a.value || 0); });
        var total = C.sum(items, function (l) { return l.value; });
        return '<div class="kanban-col" data-stage="' + C.esc(st) + '">' +
          '<div class="kanban-head"><div class="title"><span class="flag-dot" style="background:' +
            C.meta.STAGE_COLOR[st] + '"></span>' + C.esc(st) + '<span class="n">' + items.length + "</span></div>" +
            '<div class="sum">' + C.money(total) + "</div></div>" +
          '<div class="kanban-body">' +
          (items.length ? items.map(function (l) {
            var flags = "";
            if (l.priority === "High") flags += '<span class="flag-dot high" title="High priority"></span>';
            else if (l.priority === "Medium") flags += '<span class="flag-dot medium" title="Medium priority"></span>';
            if (l.duplicate) flags += '<span class="flag-dot dup" title="Duplicate contact"></span>';
            return '<div class="deal-card" draggable="true" data-id="' + l.id + '" data-action="openLead">' +
              (flags ? '<div class="flags">' + flags + "</div>" : "") +
              '<div class="biz">' + C.esc(l.business || "(unnamed)") + "</div>" +
              '<div class="amt' + (Number(l.value) ? "" : " zero") + '">' + (Number(l.value) ? C.money(l.value) : "No value") + "</div>" +
              '<div class="meta"><span class="badge slate" style="height:18px;font-size:10px">' + C.esc(l.channel || "—") + "</span>" +
              (l.followUp === "Overdue" ? '<span class="badge red" style="height:18px;font-size:10px">Overdue</span>' : "") +
              (l.daysSinceContact !== null && l.daysSinceContact !== undefined ? '<span style="margin-left:auto">' + l.daysSinceContact + "d</span>" : "") +
              "</div></div>";
          }).join("") : '<div class="hint" style="padding:10px 6px;text-align:center">Drop a deal here</div>') +
          "</div></div>";
      }).join("");

      return '<div class="stack">' +
        '<div class="kpi-grid">' +
          U.kpi({ label: "Open deals", value: C.num(open.length), small: true, foot: C.money(openValue, true) + " in play" }) +
          U.kpi({ label: "Overdue", value: C.num(overdue), small: true, tone: "c-danger", foot: "needs a call today" }) +
          U.kpi({ label: "High priority", value: C.num(high), small: true, tone: "c-yellow", foot: "hot deals on the board" }) +
          U.kpi({ label: "Avg open deal", value: C.money(open.length ? openValue / open.length : 0), small: true, foot: "quoted value" }) +
        "</div>" +
        '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="pipeSearch" data-input="pipeSearch" placeholder="Filter the board…" value="' + C.esc(v.q) + '">' +
          '<select class="select" data-change="pipeChannel">' + U.options(U.channels(), v.channel, "All channels") + "</select>" +
          '<select class="select" data-change="pipePriority">' + U.options(["High", "Medium", "Low", "Unspecified"], v.priority, "Any priority") + "</select>" +
          '<span class="spacer"></span>' +
          '<span class="filter-count"><b>' + open.length + "</b> open · <b>" + C.money(openValue, true) + "</b></span>" +
          '<button class="btn sm" data-action="toggleClosed">' + (S.ui.showClosed ? "Hide closed" : "Show closed") + "</button>" +
          '<button class="btn sm primary" data-action="newLead">' + C.icon("plus") + "Deal</button>" +
        "</div>" +
        '<div class="kanban" style="padding:12px 0 4px">' + cols + "</div>" +
        '<div class="hint">' + C.icon("sparkles") + " Drag a card between columns to change its stage — the change is saved instantly.</div>" +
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
        e.dataTransfer.effectAllowed = "move";
        try { e.dataTransfer.setData("text/plain", dragging); } catch (err) {}
      });
      board.addEventListener("dragend", function (e) {
        var card = e.target.closest(".deal-card");
        if (card) card.classList.remove("dragging");
        board.querySelectorAll(".kanban-col").forEach(function (c) { c.classList.remove("drag-over"); });
        dragging = null;
      });
      board.addEventListener("dragover", function (e) {
        var col = e.target.closest(".kanban-col");
        if (!col) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        board.querySelectorAll(".kanban-col").forEach(function (c) { c.classList.toggle("drag-over", c === col); });
      });
      board.addEventListener("dragleave", function (e) {
        var col = e.target.closest(".kanban-col");
        if (col && !col.contains(e.relatedTarget)) col.classList.remove("drag-over");
      });
      board.addEventListener("drop", function (e) {
        var col = e.target.closest(".kanban-col");
        if (!col) return;
        e.preventDefault();
        var id = dragging || (e.dataTransfer && e.dataTransfer.getData("text/plain"));
        var stage = col.dataset.stage;
        if (!id) return;
        var l = S.leads.find(function (x) { return x.id === id; });
        if (!l || (l.stage || "Unspecified") === stage) return;
        C.logActivity(id, "Stage moved from " + (l.stage || "Unspecified") + " to " + stage, "stage");
        l.stage = stage;
        l.updatedAt = C.todayISO();
        C.persist();
        C.toast((l.business || "Deal") + " → " + stage);
        C.render();
      });
    }
  };

  A.toggleClosed = function () { S.ui.showClosed = !S.ui.showClosed; C.render(); };
  A.goPipelinePage = function () { C.go("pipeline"); };

  IN.pipeSearch = C.debounce(function (d, el) { S.view.pipeline.q = el.value; C.render(); }, 160);
  CH.pipeChannel = function (d, el) { S.view.pipeline.channel = el.value; C.render(); };
  CH.pipePriority = function (d, el) { S.view.pipeline.priority = el.value; C.render(); };

  // ================================================================ LEADS
  function filteredLeads() {
    var v = S.view.leads;
    var ls = C.scopedLeads();
    if (v.q) {
      var q = v.q.toLowerCase();
      ls = ls.filter(function (l) {
        return [l.business, l.phone, l.item, l.nature, l.channel, l.branch, l.id].join(" ").toLowerCase().indexOf(q) !== -1;
      });
    }
    if (v.stage) ls = ls.filter(function (l) { return (l.stage || "Unspecified") === v.stage; });
    if (v.channel) ls = ls.filter(function (l) { return (l.channel || "Unspecified") === v.channel; });
    if (v.priority) ls = ls.filter(function (l) { return (l.priority || "Unspecified") === v.priority; });
    if (v.follow) ls = ls.filter(function (l) { return (l.followUp || "Unspecified") === v.follow; });
    if (v.dup) ls = ls.filter(function (l) { return l.duplicate; });

    var stageOrder = C.meta.STAGES.concat("Unspecified");
    var prioOrder = { High: 0, Medium: 1, Low: 2, Unspecified: 3 };
    ls = ls.slice().sort(function (a, b) {
      var x, y;
      switch (v.sort) {
        case "stage": x = stageOrder.indexOf(a.stage || "Unspecified"); y = stageOrder.indexOf(b.stage || "Unspecified"); break;
        case "priority": x = prioOrder[a.priority] === undefined ? 3 : prioOrder[a.priority]; y = prioOrder[b.priority] === undefined ? 3 : prioOrder[b.priority]; break;
        case "business": x = (a.business || "").toLowerCase(); y = (b.business || "").toLowerCase(); break;
        case "channel": x = (a.channel || "").toLowerCase(); y = (b.channel || "").toLowerCase(); break;
        case "followUp": x = (a.followUp || "").toLowerCase(); y = (b.followUp || "").toLowerCase(); break;
        case "score": x = a.score || 0; y = b.score || 0; break;
        case "days": x = a.daysSinceContact || 0; y = b.daysSinceContact || 0; break;
        case "value": x = a.value || 0; y = b.value || 0; break;
        default: x = a.date || ""; y = b.date || "";
      }
      if (x === y) return (b.value || 0) - (a.value || 0);
      var cmp = x > y ? 1 : -1;
      return v.dir === "desc" ? -cmp : cmp;
    });
    return ls;
  }

  function thSort(key, label, extra) {
    var v = S.view.leads;
    var active = v.sort === key;
    return '<th class="sortable' + (active ? " sorted" : "") + (extra === "num" ? " num" : "") + '" ' +
      'data-action="leadsSort" data-key="' + key + '">' + label +
      '<span class="sort-ind">' + (active ? (v.dir === "desc" ? "↓" : "↑") : "↕") + "</span></th>";
  }

  C.pages.leads = {
    render: function () {
      var v = S.view.leads;
      var all = filteredLeads();
      var size = v.size;
      var pages = Math.max(1, Math.ceil(all.length / size));
      v.page = C.clamp(v.page, 1, pages);
      var rows = all.slice((v.page - 1) * size, v.page * size);
      var sel = v.sel || [];
      var selOnPage = rows.filter(function (r) { return sel.indexOf(r.id) !== -1; }).length;

      var stageOptions = C.meta.STAGES.concat("Unspecified");
      var totalValue = C.sum(all, function (l) { return l.value; });

      return '<div class="card">' +
        '<div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
          '<input class="input search" id="leadSearch" data-input="leadSearch" placeholder="Search name, phone, item, ID…" value="' + C.esc(v.q) + '">' +
          '<select class="select" data-change="leadStage">' + U.options(stageOptions, v.stage, "All stages") + "</select>" +
          '<select class="select" data-change="leadChannel">' + U.options(U.channels(), v.channel, "All channels") + "</select>" +
          '<select class="select" data-change="leadPriority">' + U.options(["High", "Medium", "Low", "Unspecified"], v.priority, "Any priority") + "</select>" +
          '<select class="select" data-change="leadFollow">' + U.options(["Overdue", "Follow up soon", "OK", "Done", "Unspecified"], v.follow, "Any follow-up") + "</select>" +
          '<label class="row" style="gap:6px;font-size:12px;color:var(--muted);cursor:pointer">' +
            '<input type="checkbox" data-change="leadDup"' + (v.dup ? " checked" : "") + "> Duplicates only</label>" +
          '<button class="btn sm ghost" data-action="leadsClear">' + C.icon("x") + "Clear</button>" +
          '<span class="spacer"></span>' +
          '<span class="filter-count"><b>' + C.num(all.length) + "</b> leads · <b>" + C.money(totalValue, true) + "</b></span>" +
          '<button class="btn sm primary" data-action="newLead">' + C.icon("plus") + "Lead</button>" +
        "</div>" +

        (sel.length ? '<div class="filter-bar" style="background:rgba(47,127,209,.06);border-bottom:1px solid rgba(47,127,209,.2)">' +
          '<span class="badge cyan">' + sel.length + " selected</span>" +
          '<select class="select" data-change="bulkStage"><option value="">Move to stage…</option>' +
            U.options(C.meta.STAGES.concat("Unspecified"), "") + "</select>" +
          '<select class="select" data-change="bulkPriority"><option value="">Set priority…</option>' +
            U.options(["High", "Medium", "Low"], "") + "</select>" +
          '<button class="btn sm" data-action="bulkDuplicate">Mark duplicate</button>' +
          '<button class="btn sm danger" data-action="bulkDelete">' + C.icon("trash") + "Delete</button>" +
          '<span class="spacer"></span><button class="btn sm ghost" data-action="clearSel">Clear selection</button></div>' : "") +

        '<div class="table-wrap" style="max-height:calc(100vh - 306px);overflow-y:auto">' +
        '<table class="data"><thead><tr>' +
          '<th style="width:34px"><input type="checkbox" data-change="leadSelectAll" ' +
            (rows.length && selOnPage === rows.length ? "checked" : "") + ' aria-label="Select page"></th>' +
          thSort("business", "Business") +
          thSort("date", "Date") +
          thSort("stage", "Stage") +
          thSort("value", "Value", "num") +
          thSort("channel", "Channel") +
          '<th>Type</th>' +
          thSort("followUp", "Follow-up") +
          thSort("priority", "Priority") +
          thSort("score", "Score", "num") +
          '<th class="num">Days</th>' +
        "</tr></thead><tbody>" +
        (rows.length ? rows.map(function (l) {
          var isSel = sel.indexOf(l.id) !== -1;
          return '<tr class="clickable' + (isSel ? " selected" : "") + '" data-action="openLead" data-id="' + l.id + '">' +
            '<td><input type="checkbox" data-change="leadSelect" data-id="' + l.id + '"' + (isSel ? " checked" : "") + ' aria-label="Select ' + C.esc(l.business) + '"></td>' +
            "<td><div class=\"cell-main truncate\" style=\"max-width:230px\">" + C.esc(l.business || "(unnamed)") +
              (l.duplicate ? ' <span class="badge violet" style="height:16px;font-size:9.5px;padding:0 5px">dup</span>' : "") + "</div>" +
              '<div class="cell-sub">' + (l.phone ? '<span class="mono">' + C.esc(l.phone) + "</span>" : "no phone") +
              (l.item ? " · " + C.esc(l.item) : "") + "</div></td>" +
            '<td class="nowrap tiny muted">' + C.dateFmt(l.date) + "</td>" +
            "<td>" + U.stageBadge(l.stage) + "</td>" +
            "<td>" + valueCell(l.value) + "</td>" +
            '<td class="tiny muted truncate" style="max-width:120px">' + C.esc(l.channel || "—") + "</td>" +
            "<td>" + U.typeBadge(l.customerType) + "</td>" +
            "<td>" + U.followBadge(l.followUp) + "</td>" +
            "<td>" + U.prioBadge(l.priority) + "</td>" +
            '<td class="num tiny">' + (l.score === null || l.score === undefined ? '<span class="faint">—</span>' : '<span class="badge ' + scoreClass(l.score) + '" style="height:18px;font-size:10px;padding:0 6px">' + l.score + "</span>") + "</td>" +
            '<td class="num tiny muted">' + (l.daysSinceContact === null || l.daysSinceContact === undefined ? "—" : l.daysSinceContact) + "</td>" +
          "</tr>";
        }).join("") : '<tr><td colspan="11">' + U.empty("search", "No leads match", "Try clearing a filter or searching a different name.") + "</td></tr>") +
        "</tbody></table></div>" +
        U.pager(all.length, v.page, size, "leadsPage") + "</div>";
    }
  };

  A.leadsSort = function (d) {
    var v = S.view.leads;
    if (v.sort === d.key) v.dir = v.dir === "desc" ? "asc" : "desc";
    else { v.sort = d.key; v.dir = d.key === "business" || d.key === "channel" ? "asc" : "desc"; }
    C.render();
  };
  A.leadsPage = function (d) { S.view.leads.page = Number(d.page); C.render(); };
  A.leadsClear = function () {
    var v = S.view.leads;
    v.q = ""; v.stage = ""; v.channel = ""; v.priority = ""; v.follow = ""; v.dup = false; v.page = 1;
    C.render();
  };
  A.clearSel = function () { S.view.leads.sel = []; C.render(); };
  A.toggleSelect = function (id) {
    var v = S.view.leads;
    var i = v.sel.indexOf(id);
    if (i === -1) v.sel.push(id); else v.sel.splice(i, 1);
  };

  IN.leadSearch = C.debounce(function (d, el) {
    S.view.leads.q = el.value; S.view.leads.page = 1; C.render();
  }, 170);
  CH.leadStage = function (d, el) { S.view.leads.stage = el.value; S.view.leads.page = 1; C.render(); };
  CH.leadChannel = function (d, el) { S.view.leads.channel = el.value; S.view.leads.page = 1; C.render(); };
  CH.leadPriority = function (d, el) { S.view.leads.priority = el.value; S.view.leads.page = 1; C.render(); };
  CH.leadFollow = function (d, el) { S.view.leads.follow = el.value; S.view.leads.page = 1; C.render(); };
  CH.leadDup = function (d, el) { S.view.leads.dup = el.checked; S.view.leads.page = 1; C.render(); };

  CH.leadSelect = function (d, el) {
    A.toggleSelect(d.id);
    var tr = el.closest("tr");
    if (tr) tr.classList.toggle("selected", el.checked);
    C.render();
  };
  CH.leadSelectAll = function (d, el) {
    var v = S.view.leads;
    var all = filteredLeads();
    var pageIds = all.slice((v.page - 1) * v.size, v.page * v.size).map(function (l) { return l.id; });
    if (el.checked) {
      pageIds.forEach(function (id) { if (v.sel.indexOf(id) === -1) v.sel.push(id); });
    } else {
      v.sel = v.sel.filter(function (id) { return pageIds.indexOf(id) === -1; });
    }
    C.render();
  };

  function bulkApply(patch) {
    var v = S.view.leads;
    v.sel.forEach(function (id) {
      var l = S.leads.find(function (x) { return x.id === id; });
      if (!l) return;
      if (patch.stage && l.stage !== patch.stage) {
        C.logActivity(id, "Stage moved from " + (l.stage || "Unspecified") + " to " + patch.stage + " (bulk)", "stage");
      }
      Object.assign(l, patch, { updatedAt: C.todayISO() });
    });
    C.persist();
    var n = v.sel.length;
    v.sel = [];
    C.render();
    C.toast(n + " leads updated.");
  }

  CH.bulkStage = function (d, el) {
    if (!el.value) return;
    bulkApply({ stage: el.value });
  };
  CH.bulkPriority = function (d, el) {
    if (!el.value) return;
    bulkApply({ priority: el.value });
  };
  A.bulkDuplicate = function () { bulkApply({ duplicate: true }); };
  A.bulkDelete = function () {
    var v = S.view.leads;
    var ids = v.sel.slice();
    U.confirm({
      title: "Delete " + ids.length + " leads?",
      text: "This removes them from this device only. Export a backup first if you are unsure.",
      confirmLabel: "Delete " + ids.length,
      danger: true,
      onConfirm: function () {
        var removed = [];
        S.leads = S.leads.filter(function (l) {
          if (ids.indexOf(l.id) !== -1) { removed.push(l); return false; }
          return true;
        });
        v.sel = [];
        C.persist(); C.render();
        C.toast(ids.length + " leads deleted.", "", {
          label: "Undo",
          fn: function () { S.leads = S.leads.concat(removed); C.persist(); C.render(); C.toast("Restored."); }
        });
      }
    });
  };
})();
