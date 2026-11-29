/* ==========================================================================
   Benykyms Printers CRM — shared UI
   Badges, KPI cards, lead form + drawer, confirm dialogs, common actions.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM;
  var S = C.state;

  // ---------------------------------------------------------------- products
  var PRODUCT_RULES = [
    ["Graduation Packages", /graduat/i],
    ["Eulogies", /eulog|memorial|funeral/i],
    ["T-Shirts & Merch", /t-?shirts?|hoodie|jersey|reflector|jacket|apron|merch|cap\b|uniform|trouser/i],
    ["Stickers & Labels", /sticker|label/i],
    ["Banners & Roll-ups", /banner|roll ?up|teardrop|pull ?up|backdrop|mast/i],
    ["3D Signage", /3d|signage|light ?box|acp|sign\b|billboard|neon/i],
    ["Receipts & Books", /receipt|invoice book|delivery book|book\b/i],
    ["Business Cards", /business card|bs card|bcard|b-card|visiting card/i],
    ["Stamps", /stamp|seal/i],
    ["Notebooks & Diaries", /notebook|diar|calendar/i],
    ["Keyholders", /key ?holder|keychain|key chain/i],
    ["Mugs", /mug|cup\b|tumbler/i],
    ["Engraving", /engrav|laser/i],
    ["Flyers & Posters", /flier|flyer|poster|brochure|leaflet/i],
    ["Umbrellas", /umbrella/i],
    ["Photocopy & Print", /photocopy|printing|print\b|lamination|binding/i]
  ];
  function productsOf(item) {
    var s = String(item || "");
    if (!s.trim()) return [];
    var out = [];
    PRODUCT_RULES.forEach(function (r) { if (r[1].test(s) && out.indexOf(r[0]) === -1) out.push(r[0]); });
    return out;
  }

  // ---------------------------------------------------------------- option lists
  function channels() {
    var counts = {};
    S.leads.forEach(function (l) { var k = l.channel || "Unspecified"; counts[k] = (counts[k] || 0) + 1; });
    return Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
  }
  function locations() {
    var counts = {};
    S.contacts.forEach(function (c) {
      var k = (c.location || "").trim();
      if (k) counts[k] = (counts[k] || 0) + 1;
    });
    return Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
  }
  function products() {
    var counts = {};
    S.leads.forEach(function (l) { (l.products || []).forEach(function (p) { counts[p] = (counts[p] || 0) + 1; }); });
    return Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
  }

  function options(list, selected, blank) {
    var html = blank !== undefined ? '<option value="">' + C.esc(blank) + "</option>" : "";
    return html + list.map(function (v) {
      var val = typeof v === "string" ? v : v.value;
      var label = typeof v === "string" ? v : v.label;
      return '<option value="' + C.esc(val) + '"' + (String(selected) === String(val) ? " selected" : "") + ">" +
        C.esc(label) + "</option>";
    }).join("");
  }

  // ---------------------------------------------------------------- badges
  function stageBadge(stage) {
    var st = stage || "Unspecified";
    var map = {
      "Lead": "slate", "Pipeline": "cyan", "Quotation Sent": "violet", "Follow up": "amber",
      "Negotiation": "pink", "Closed Won Deal": "green", "Deal Lost": "red", "Unspecified": "slate"
    };
    return '<span class="badge stage-pill ' + (map[st] || "slate") + '">' + C.esc(st) + "</span>";
  }
  function prioBadge(p) {
    if (!p || p === "Unspecified") return '<span class="badge muted">—</span>';
    var cls = p === "High" ? "red" : p === "Medium" ? "amber" : "slate";
    return '<span class="badge ' + cls + '"><span class="dot"></span>' + C.esc(p) + "</span>";
  }
  function followBadge(f) {
    if (!f || f === "Unspecified") return '<span class="badge muted">—</span>';
    var cls = f === "Overdue" ? "red" : f === "Follow up soon" ? "amber" : f === "Done" ? "green" : "slate";
    return '<span class="badge ' + cls + '">' + C.esc(f) + "</span>";
  }
  function typeBadge(t) {
    if (!t || t === "Unspecified") return '<span class="badge muted">—</span>';
    return '<span class="badge ' + (t === "Repeat" ? "violet" : "cyan") + '">' + C.esc(t) + "</span>";
  }
  function dupBadge(l) {
    return l.duplicate ? '<span class="badge violet" title="Shares a phone number with another lead">Duplicate</span>' : "";
  }
  function phoneCell(phone, showIcon) {
    if (!phone) return '<span class="faint">—</span>';
    return '<a class="mono" style="font-size:12px" href="' + C.telHref(phone) + '" title="Call ' + C.esc(phone) + '">' +
      (showIcon ? C.icon("phone", "") : "") + C.esc(phone) + "</a>";
  }

  // ---------------------------------------------------------------- kpi card
  function kpi(o) {
    var deltaHTML = "";
    if (o.delta !== undefined && o.delta !== null && o.delta !== "") {
      var dir = o.delta > 0.05 ? "up" : o.delta < -0.05 ? "down" : "flat";
      var sign = o.delta > 0 ? "+" : "";
      deltaHTML = '<span class="delta ' + dir + '">' + sign + C.pct(o.delta, 1) + "</span>";
    }
    return '<div class="kpi ' + (o.tone || "") + '">' +
      '<div class="kpi-label">' + (o.icon ? C.icon(o.icon, "") : "") + C.esc(o.label) + "</div>" +
      '<div class="kpi-value ' + (o.small ? "small" : "") + '">' + o.value + "</div>" +
      '<div class="kpi-foot">' + (deltaHTML ? deltaHTML + " " : "") + (o.foot || "") + "</div>" +
      "</div>";
  }

  function emptyBlock(icon, title, text, action) {
    return '<div class="empty">' + C.icon(icon || "inbox") + "<b>" + C.esc(title) + "</b>" +
      (text ? "<p>" + C.esc(text) + "</p>" : "") + (action || "") + "</div>";
  }

  function pager(total, page, size, action, extra) {
    var pages = Math.max(1, Math.ceil(total / size));
    page = C.clamp(page, 1, pages);
    var from = total ? (page - 1) * size + 1 : 0;
    var to = Math.min(total, page * size);
    var buttons = "";
    var list = [];
    for (var i = 1; i <= pages; i++) {
      if (i === 1 || i === pages || Math.abs(i - page) <= 1) list.push(i);
      else if (list[list.length - 1] !== "…") list.push("…");
    }
    list.forEach(function (p) {
      if (p === "…") { buttons += '<span class="page-btn" style="pointer-events:none">…</span>'; return; }
      buttons += '<button class="page-btn' + (p === page ? " active" : "") + '" data-action="' + action +
        '" data-page="' + p + '" ' + (extra || "") + ">" + p + "</button>";
    });
    return '<div class="pagination"><span>Showing <b class="num">' + from + "–" + to +
      '</b> of <b class="num">' + C.num(total) + "</b></span>" +
      '<span class="hint" style="margin-left:10px">' + size + " per page</span>" +
      '<div class="pages">' +
      '<button class="page-btn" data-action="' + action + '" data-page="' + (page - 1) + '" ' + (page <= 1 ? "disabled" : "") + ">‹</button>" +
      buttons +
      '<button class="page-btn" data-action="' + action + '" data-page="' + (page + 1) + '" ' + (page >= pages ? "disabled" : "") + ">›</button>" +
      "</div></div>";
  }

  // ---------------------------------------------------------------- lead form
  function leadFormHTML(l, mode, prefill) {
    var d = l || prefill || {};
    var isNew = mode === "create";
    var branches = (S.meta.branches && S.meta.branches.length ? S.meta.branches : ["Thika", "Muranga"]);
    var branchVal = d.branch || (S.ui.branch !== "All" ? S.ui.branch : branches[0]);
    return formGrid([
      field("Business name", '<input class="input" name="business" value="' + C.esc(d.business || "") + '" placeholder="e.g. Cascade Institute" ' + (isNew ? "autofocus" : "") + ' required>', true),
      field("Nature of business", '<input class="input" name="nature" value="' + C.esc(d.nature || "") + '" placeholder="e.g. Cyber, Sacco, School" list="natureList">'),
      field("Phone", '<input class="input" name="phone" inputmode="tel" value="' + C.esc(d.phone || "") + '" placeholder="07xx xxx xxx">'),
      field("Date captured", '<input class="input" type="date" name="date" value="' + C.esc(d.date || C.todayISO()) + '">'),
      field("Items interested in", '<input class="input" name="item" value="' + C.esc(d.item || "") + '" placeholder="e.g. 3D signage, T-shirts" list="productList">', true),
      field("Quote value (KSh)", '<input class="input" type="number" min="0" step="50" name="value" value="' + (Number(d.value) || "") + '" placeholder="0">'),
      field("Stage", '<select class="select" name="stage">' + options(C.meta.STAGES.concat("Unspecified"), d.stage || "Lead") + "</select>"),
      field("Channel", '<select class="select" name="channel">' + options(channels(), d.channel || "Walk-in") + "</select>"),
      field("Customer type", '<select class="select" name="customerType">' + options(["New", "Repeat", "Unspecified"], d.customerType || "New") + "</select>"),
      field("Priority", '<select class="select" name="priority">' + options(["High", "Medium", "Low", "Unspecified"], d.priority || "Medium") + "</select>"),
      field("Follow-up status", '<select class="select" name="followUp">' + options(["Overdue", "Follow up soon", "OK", "Done", "Unspecified"], d.followUp || "Follow up soon") + "</select>"),
      field("Lead score (0–10)", '<input class="input" type="number" min="0" max="10" name="score" value="' + (d.score === null || d.score === undefined ? "" : d.score) + '" placeholder="0–10">'),
      field("Branch", '<select class="select" name="branch">' + options(branches, branchVal) + "</select>"),
      field("Loss reason (if lost)", '<input class="input" name="lossReason" value="' + C.esc(d.lossReason || "") + '" placeholder="Price, competitor, timing…">'),
      '<div class="full"><label class="row" style="gap:8px;font-size:12.5px;color:var(--muted)">' +
        '<input type="checkbox" name="duplicate"' + (d.duplicate ? " checked" : "") + "> Flag as duplicate contact</label></div>",
      field("Notes", '<textarea class="textarea" name="notes" placeholder="What was discussed, next step, who to call…">' + C.esc(d.notes || "") + "</textarea>", true)
    ]) +
      '<datalist id="productList">' + products().map(function (p) { return "<option value=\"" + C.esc(p) + "\">"; }).join("") + "</datalist>" +
      '<datalist id="natureList">' + ["Cyber / Business Center", "Individual", "Sacco", "School", "Church", "Clinic", "Hotel / Resort", "Shop", "Company", "NGO", "Agrovet", "Hardware"]
        .map(function (p) { return "<option value=\"" + C.esc(p) + "\">"; }).join("") + "</datalist>";
  }

  function field(label, control, full) {
    return '<div class="field' + (full ? " full" : "") + '"><span>' + C.esc(label) + "</span>" + control + "</div>";
  }
  function formGrid(inner) { return '<div class="form-grid">' + inner + "</div>"; }

  function readLeadForm(form) {
    var fd = new FormData(form);
    var item = String(fd.get("item") || "").trim();
    return {
      business: String(fd.get("business") || "").trim(),
      nature: String(fd.get("nature") || "").trim(),
      phone: String(fd.get("phone") || "").replace(/[^\d+]/g, ""),
      date: String(fd.get("date") || C.todayISO()),
      item: item,
      products: productsOf(item),
      value: Number(fd.get("value")) || 0,
      stage: String(fd.get("stage") || "Lead"),
      channel: String(fd.get("channel") || "Unspecified"),
      customerType: String(fd.get("customerType") || "New"),
      priority: String(fd.get("priority") || "Medium"),
      followUp: String(fd.get("followUp") || "Follow up soon"),
      score: fd.get("score") === "" ? null : C.clamp(Number(fd.get("score")), 0, 10),
      branch: String(fd.get("branch") || "Thika"),
      lossReason: String(fd.get("lossReason") || "").trim(),
      duplicate: fd.get("duplicate") === "on",
      notes: String(fd.get("notes") || "").trim()
    };
  }

  // ---------------------------------------------------------------- lead drawer
  function leadDrawerHTML(l) {
    if (!l) return "";
    var acts = S.activities.filter(function (a) { return a.leadId === l.id; });
    var timeline = acts.slice(0, 25).map(function (a) {
      return '<div class="timeline-item"><span class="t-dot accent"></span><div class="t-body">' +
        '<div class="t-text">' + C.esc(a.text) + "</div>" +
        '<div class="t-time">' + C.timeAgo(a.ts) + "</div></div></div>";
    }).join("");
    timeline += '<div class="timeline-item"><span class="t-dot"></span><div class="t-body">' +
      '<div class="t-text">Captured from ' + (l.source === "coldcall" ? "a cold call" : "the spreadsheet import") + "</div>" +
      '<div class="t-time">' + C.dateFmt(l.date) + "</div></div></div>";

    var days = l.daysSinceContact;
    if (days === null || days === undefined) {
      days = l.date ? C.daysBetween(l.date, C.todayISO()) : null;
    }

    return '<aside class="drawer" data-layer="drawer" role="dialog" aria-modal="true" aria-label="Lead details">' +
      '<div class="drawer-head">' +
        '<div style="min-width:0;flex:1">' +
          '<div class="row" style="gap:6px;margin-bottom:7px;flex-wrap:wrap">' + stageBadge(l.stage) +
            '<span class="badge muted">' + C.esc(l.branch) + "</span>" + dupBadge(l) +
            (l.customerType && l.customerType !== "Unspecified" ? typeBadge(l.customerType) : "") +
          "</div>" +
          '<h2 class="truncate">' + C.esc(l.business || "(unnamed lead)") + "</h2>" +
          '<div class="sub">' + (l.phone ? phoneCell(l.phone, true) : '<span class="faint">No phone captured</span>') +
            "<span>·</span><span>" + C.esc(l.channel || "Unspecified") + "</span>" +
            "<span>·</span><span>" + C.dateFmt(l.date) + "</span></div>" +
        "</div>" +
        '<button class="icon-btn" data-action="closeLayer" aria-label="Close">' + C.icon("x") + "</button>" +
      "</div>" +
      '<div class="drawer-body">' +
        '<form id="leadForm" data-form="leadForm" data-id="' + l.id + '" data-mode="edit">' +
          '<div class="row" style="align-items:flex-end;margin-bottom:16px;gap:14px">' +
            "<div><div class=\"tiny faint\" style=\"text-transform:uppercase;letter-spacing:.08em\">Deal value</div>" +
              '<div style="font-size:27px;font-weight:680;letter-spacing:-.03em;font-variant-numeric:tabular-nums">' +
              C.money(l.value) + "</div></div>" +
            '<div class="spacer"></div>' +
            "<div style=\"text-align:right\"><div class=\"tiny faint\">Lead score</div>" +
              '<div style="font-size:16px;font-weight:650">' + (l.score === null || l.score === undefined ? "—" : l.score + "/10") + "</div></div>" +
            "<div style=\"text-align:right\"><div class=\"tiny faint\">Days since contact</div>" +
              '<div style="font-size:16px;font-weight:650">' + (days === null ? "—" : days) + "</div></div>" +
          "</div>" +
          leadFormHTML(l, "edit") +
        "</form>" +
        '<div class="section-title" style="margin-top:26px">Activity</div>' +
        '<div class="timeline">' + timeline + "</div>" +
        '<div class="hint" style="margin-top:14px">' + C.icon("clock") + " Lead " + C.esc(l.id) +
          " · updated " + C.dateFmt(l.updatedAt || l.date) + "</div>" +
      "</div>" +
      '<div class="drawer-foot">' +
        '<button class="btn danger sm" data-action="deleteLead" data-id="' + l.id + '">' + C.icon("trash") + "</button>" +
        '<button class="btn sm" data-action="markStage" data-id="' + l.id + '" data-stage="Deal Lost">Lost</button>' +
        '<button class="btn sm" data-action="markStage" data-id="' + l.id + '" data-stage="Closed Won Deal">Won</button>' +
        '<div class="spacer"></div>' +
        '<button class="btn primary sm" type="submit" form="leadForm">' + C.icon("save") + "Save changes</button>" +
      "</div></aside>";
  }

  function openLead(id) {
    var l = S.leads.find(function (x) { return x.id === id; });
    if (!l) { C.toast("That lead no longer exists.", "error"); return; }
    C.openLayer(leadDrawerHTML(l));
  }
  function refreshDrawer(id) {
    var node = document.querySelector(".drawer");
    if (!node) return;
    var l = S.leads.find(function (x) { return x.id === id; });
    if (!l) { C.closeLayer(); return; }
    node.outerHTML = leadDrawerHTML(l);
  }

  function openNewLead(prefill) {
    C.openLayer('<div class="modal wide" data-layer="modal" role="dialog" aria-modal="true" aria-label="New lead">' +
      '<div class="modal-head"><div><h2>New lead</h2><p>Capture an enquiry so it does not get lost.</p></div>' +
        '<button class="icon-btn" data-action="closeLayer" aria-label="Close" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<form data-form="leadForm" data-mode="create">' +
        '<div class="modal-body">' + leadFormHTML(null, "create", prefill) + "</div>" +
        '<div class="modal-foot"><button type="button" class="btn" data-action="closeLayer">Cancel</button>' +
          '<button type="submit" class="btn primary">' + C.icon("plus") + "Add lead</button></div>" +
      "</form></div>");
  }

  // ---------------------------------------------------------------- confirm
  var confirmCb = null;
  function confirmDialog(o) {
    confirmCb = o.onConfirm;
    C.openLayer('<div class="modal" data-layer="modal" role="alertdialog" aria-modal="true">' +
      '<div class="modal-head"><div><h2>' + C.esc(o.title) + "</h2><p>" + C.esc(o.text || "") + "</p></div></div>" +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
        '<button class="btn ' + (o.danger ? "danger" : "primary") + '" data-action="confirmYes">' +
        C.esc(o.confirmLabel || "Confirm") + "</button></div></div>");
  }

  // ---------------------------------------------------------------- calls
  function openNewCall() {
    var branches = (S.meta.branches && S.meta.branches.length ? S.meta.branches : ["Thika", "Muranga"]);
    C.openLayer('<div class="modal wide" data-layer="modal" role="dialog" aria-modal="true" aria-label="Log a cold call">' +
      '<div class="modal-head"><div><h2>Log a cold call</h2><p>Phone or field prospecting — keep the sheet alive.</p></div>' +
        '<button class="icon-btn" data-action="closeLayer" aria-label="Close" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<form data-form="callForm">' +
        '<div class="modal-body">' + formGrid([
          field("Date contacted", '<input class="input" type="date" name="date" value="' + C.todayISO() + '">'),
          field("Branch", '<select class="select" name="branch">' + options(branches, S.ui.branch !== "All" ? S.ui.branch : branches[0]) + "</select>"),
          field("Business name", '<input class="input" name="business" placeholder="e.g. Inseason Cyber" autofocus>'),
          field("Nature of business", '<input class="input" name="nature" placeholder="e.g. Cyber / Business Center">'),
          field("Phone", '<input class="input" name="phone" inputmode="tel" placeholder="07xx xxx xxx">'),
          field("Location / area", '<input class="input" name="area" placeholder="e.g. Gacharage">'),
          field("Product interested", '<input class="input" name="product" placeholder="e.g. Teardrops, 3D signage" list="productList">'),
          field("Quote given?", '<select class="select" name="quoteGiven">' + options(["No", "Yes"], "No") + "</select>"),
          field("Quote value (KSh)", '<input class="input" type="number" min="0" step="50" name="quoteValue" placeholder="0">'),
          field("Follow-up date", '<input class="input" type="date" name="followUpDate">'),
          field("Status", '<select class="select" name="status">' + options(["New", "Quoted", "Follow up", "Not interested", "Converted"], "New") + "</select>"),
          field("Source sheet", '<select class="select" name="source">' + options(["SMES", "B2B CYBERS", "Referral", "Walk-in"], "SMES") + "</select>"),
          field("Notes / feedback", '<textarea class="textarea" name="notes" placeholder="What did they say?"></textarea>', true)
        ]) + "</div>" +
        '<div class="modal-foot"><button type="button" class="btn" data-action="closeLayer">Cancel</button>' +
          '<button type="submit" class="btn primary">' + C.icon("check") + "Save call</button></div>" +
      "</form></div>");
  }

  function openNewContact() {
    C.openLayer('<div class="modal wide" data-layer="modal" role="dialog" aria-modal="true" aria-label="New contact">' +
      '<div class="modal-head"><div><h2>Add a prospect</h2><p>SME or cyber shop for the calling list.</p></div>' +
        '<button class="icon-btn" data-action="closeLayer" aria-label="Close" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<form data-form="contactForm"><div class="modal-body">' + formGrid([
        field("Kind", '<select class="select" name="kind">' + options(["SME", "Cyber"], "SME") + "</select>"),
        field("Business / contact name", '<input class="input" name="name" placeholder="e.g. Lugo Tech Cyber">'),
        field("Phone", '<input class="input" name="phone" inputmode="tel" placeholder="07xx xxx xxx">'),
        field("Location", '<input class="input" name="location" placeholder="e.g. Makongeni" list="locationList">'),
        field("Category", '<input class="input" name="category" placeholder="e.g. Cyber / Business Center">'),
        field("Product interested", '<input class="input" name="product" placeholder="e.g. Banners">'),
        field("Feedback", '<textarea class="textarea" name="feedback" placeholder="History with this prospect"></textarea>', true)
      ]) + "</div>" +
      '<div class="modal-foot"><button type="button" class="btn" data-action="closeLayer">Cancel</button>' +
        '<button type="submit" class="btn primary">Add prospect</button></div></form></div>' +
      '<datalist id="locationList">' + locations().map(function (l) { return "<option value=\"" + C.esc(l) + "\">"; }).join("") + "</datalist>");
  }

  // ---------------------------------------------------------------- actions
  var A = C.actions;
  A.newLead = function () { openNewLead(); };
  A.openLead = function (d, el, ev) {
    if (ev && ev.target && ev.target.closest && ev.target.closest("input, select, textarea, button, a")) return;
    openLead(d.id);
  };
  A.closeLayer = function () { C.closeLayer(); };
  A.confirmYes = function () {
    var fn = confirmCb; confirmCb = null; C.closeLayer();
    if (fn) fn();
  };
  A.markStage = function (d) {
    var l = C.updateLead(d.id, { stage: d.stage });
    if (!l) return;
    C.toast("Moved to " + d.stage + ".");
    C.render();
    refreshDrawer(d.id);
  };
  A.deleteLead = function (d) {
    var idx = S.leads.findIndex(function (x) { return x.id === d.id; });
    if (idx < 0) return;
    confirmDialog({
      title: "Delete this lead?",
      text: "It will be removed from this device. You can undo for a few seconds after.",
      confirmLabel: "Delete",
      danger: true,
      onConfirm: function () {
        var removed = S.leads.splice(idx, 1)[0];
        C.logActivity(d.id, "Lead deleted", "delete");
        C.persist(); C.closeLayer(); C.render();
        C.toast("Lead deleted.", "", {
          label: "Undo",
          fn: function () { S.leads.splice(idx, 0, removed); C.persist(); C.render(); C.toast("Restored."); }
        });
      }
    });
  };
  A.copyPhone = function (d) {
    var txt = d.phone || d.phoneNumber || "";
    if (!txt) return;
    try {
      navigator.clipboard.writeText(txt).then(function () { C.toast("Phone copied: " + txt); },
        function () { C.toast(txt, "info"); });
    } catch (e) { C.toast(txt, "info"); }
  };
  A.newCall = function () { openNewCall(); };
  A.newContact = function () { openNewContact(); };
  A.saveNow = function () { C.persist(); C.toast("Saved to this device."); };

  A.logContact = function (d) {
    var l = C.updateLead(d.id, { daysSinceContact: 0, followUp: "OK" }, "Contacted — follow-up cleared");
    if (!l) return;
    C.toast("Contact logged for " + (l.business || "lead") + ".");
    C.render();
  };
  A.snoozeLead = function (d) {
    var l = C.updateLead(d.id, { daysSinceContact: 0, followUp: "Follow up soon" }, "Snoozed — chase again later");
    if (!l) return;
    C.toast("Snoozed. It will show under “Due soon”.");
    C.render();
  };

  A.pushCall = function (d) {
    var call = S.calls.find(function (x) { return x.id === d.id; });
    if (!call) return;
    var existing = S.leads.find(function (l) {
      return (call.phone && l.phone === call.phone) || (call.business && C.norm(l.business) === C.norm(call.business));
    });
    if (existing) {
      C.toast("Already in the pipeline — opening that lead.", "info");
      openLead(existing.id);
      return;
    }
    var lead = {
      id: C.nextId("LD", S.leads),
      branch: call.branch || "Thika",
      date: C.todayISO(),
      business: call.business || "Cold call prospect",
      nature: call.nature || "",
      item: call.product || "",
      products: productsOf(call.product || ""),
      phone: call.phone || "",
      value: Number(call.quoteValue) || 0,
      valueNote: "",
      stage: "Lead",
      customerType: "New",
      channel: "Cold Calls",
      daysSinceContact: 0,
      followUp: "Follow up soon",
      score: 3,
      priority: "Medium",
      duplicate: false,
      lossReason: "",
      notes: call.notes ? "From cold call: " + call.notes : "",
      source: "coldcall",
      createdAt: C.todayISO(),
      updatedAt: C.todayISO()
    };
    S.leads.push(lead);
    call.pushed = true;
    call.datePushed = C.todayISO();
    C.logActivity(lead.id, "Created from cold call " + call.id, "create");
    C.persist(); C.render();
    C.toast("Pushed to pipeline as " + lead.id + ".", "", { label: "Open", fn: function () { openLead(lead.id); } });
  };

  A.createLeadFromContact = function (d) {
    var ct = S.contacts.find(function (x) { return x.id === d.id; });
    if (!ct) return;
    openNewLead({
      business: ct.name || (ct.kind === "Cyber" ? "Cyber prospect" : "SME prospect"),
      nature: ct.category || "",
      phone: ct.phone || "",
      item: ct.product || "",
      channel: "Cold Calls",
      priority: "Medium",
      stage: "Lead",
      notes: ct.feedback ? "Directory note: " + ct.feedback : ""
    });
  };

  // forms
  C.forms.leadForm = function (d, form) {
    var data = readLeadForm(form);
    if (!data.business) { C.toast("A business name is required.", "error"); return; }
    if (d.mode === "create") {
      data.id = C.nextId("LD", S.leads);
      data.daysSinceContact = 0;
      data.source = "manual";
      data.createdAt = C.todayISO();
      data.updatedAt = C.todayISO();
      data.valueNote = "";
      S.leads.push(data);
      C.logActivity(data.id, "Lead created", "create");
      C.persist();
      C.closeLayer();
      C.render();
      C.toast("Lead added.");
      setTimeout(function () { openLead(data.id); }, 120);
      return;
    }
    var id = d.id;
    var l = S.leads.find(function (x) { return x.id === id; });
    if (!l) return;
    var changed = [];
    ["business", "nature", "phone", "item", "stage", "channel", "customerType", "priority", "followUp", "branch", "lossReason", "notes"].forEach(function (k) {
      if (String(l[k] || "") !== String(data[k] || "")) changed.push(k);
    });
    if (Number(l.value) !== Number(data.value)) changed.push("value");
    if (Number(l.score || 0) !== Number(data.score || 0)) changed.push("score");
    if (Boolean(l.duplicate) !== Boolean(data.duplicate)) changed.push("duplicate");
    if (l.stage !== data.stage) {
      C.logActivity(id, "Stage moved from " + (l.stage || "Unspecified") + " to " + data.stage, "stage");
    }
    Object.assign(l, data, { updatedAt: C.todayISO() });
    if (changed.length && l.stage === data.stage) {
      C.logActivity(id, "Updated " + changed.slice(0, 4).join(", ") + (changed.length > 4 ? "…" : ""), "update");
    }
    C.persist();
    C.toast("Changes saved.");
    C.render();
    refreshDrawer(id);
  };

  C.forms.callForm = function (d, form) {
    var fd = new FormData(form);
    var call = {
      id: C.nextId("CC", S.calls),
      date: String(fd.get("date") || C.todayISO()),
      business: String(fd.get("business") || "").trim(),
      nature: String(fd.get("nature") || "").trim(),
      area: String(fd.get("area") || "").trim(),
      branch: String(fd.get("branch") || "Thika"),
      phone: String(fd.get("phone") || "").replace(/[^\d+]/g, ""),
      product: String(fd.get("product") || "").trim(),
      quoteGiven: String(fd.get("quoteGiven") || "No"),
      quoteValue: Number(fd.get("quoteValue")) || 0,
      followUpDate: String(fd.get("followUpDate") || ""),
      status: String(fd.get("status") || "New"),
      notes: String(fd.get("notes") || "").trim(),
      pushed: false,
      datePushed: "",
      source: String(fd.get("source") || "")
    };
    if (!call.business && !call.phone) { C.toast("Add a business name or phone number.", "error"); return; }
    S.calls.push(call);
    C.persist(); C.closeLayer(); C.render();
    C.toast("Cold call logged.");
  };

  C.forms.contactForm = function (d, form) {
    var fd = new FormData(form);
    var ct = {
      id: C.nextId("CT", S.contacts),
      kind: String(fd.get("kind") || "SME"),
      name: String(fd.get("name") || "").trim(),
      phone: String(fd.get("phone") || "").replace(/[^\d+]/g, ""),
      location: String(fd.get("location") || "").trim(),
      category: String(fd.get("category") || "").trim(),
      product: String(fd.get("product") || "").trim(),
      feedback: String(fd.get("feedback") || "").trim()
    };
    if (!ct.phone && !ct.name) { C.toast("Add a name or phone number.", "error"); return; }
    S.contacts.push(ct);
    C.persist(); C.closeLayer(); C.render();
    C.toast("Prospect added.");
  };

  // expose
  C.ui = {
    stageBadge: stageBadge,
    prioBadge: prioBadge,
    followBadge: followBadge,
    typeBadge: typeBadge,
    dupBadge: dupBadge,
    phoneCell: phoneCell,
    kpi: kpi,
    empty: emptyBlock,
    pager: pager,
    options: options,
    field: field,
    formGrid: formGrid,
    productsOf: productsOf,
    channels: channels,
    locations: locations,
    products: products,
    openLead: openLead,
    openNewLead: openNewLead,
    openNewCall: openNewCall,
    openNewContact: openNewContact,
    confirm: confirmDialog,
    leadFormHTML: leadFormHTML
  };
  C.productsOf = productsOf;
  C.openCrmLead = openLead;
})();
