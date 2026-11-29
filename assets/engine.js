/* ==========================================================================
   Benykyms EBMS — entity engine
   One generic, schema-driven register: search, filters, sort, pagination,
   add/edit forms, detail drawer, related records, CSV export, permissions.
   Used by most HR, operations, quality, asset, fleet and document registers.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM, S = C.state, U = null;

  var ENTITIES = {};

  function ui() { return (U = U || C.ui); }

  function rowsOf(cfg) { return C.coll(cfg.collection || cfg.key); }
  function labelOf(cfg, row) {
    if (!row) return "—";
    if (cfg.titleField) {
      var parts = cfg.titleField.split(".");
      var v = row;
      parts.forEach(function (p) { v = v ? v[p] : ""; });
      if (v) return v;
    }
    return row.name || row.title || row.reference || row.id;
  }
  function refLabel(cfg, field, id) {
    if (!id) return "—";
    var refCfg = ENTITIES[field.ref];
    var row = C.byId(field.refCollection || (refCfg && refCfg.collection) || field.ref, id);
    if (!row) return id;
    if (field.refDisplay) return field.refDisplay(row);
    if (refCfg && refCfg.refLabel) return refCfg.refLabel(row);
    return row.name || row.fullName || row.title || row.reference || row.id;
  }

  function badgeClass(map, value) {
    return (map && map[value]) || "slate";
  }

  function cellValue(cfg, f, row) {
    var raw = f.compute ? f.compute(row, cfg) : row[f.key];
    if (f.restricted && !C.canSeeSalary()) return '<span class="badge amber">' + C.icon("lock") + " Restricted</span>";
    if (raw === null || raw === undefined || raw === "") {
      return f.type === "money" ? '<span class="faint">—</span>' : '<span class="faint">—</span>';
    }
    switch (f.type) {
      case "money":
        return '<span class="num">' + C.money(raw) + "</span>";
      case "date":
        return '<span class="nowrap">' + C.dateFmt(raw) + "</span>";
      case "percent":
        return '<span class="num">' + C.pct(raw) + "</span>";
      case "number":
        return '<span class="num">' + C.num(raw) + "</span>";
      case "bool":
        return raw ? '<span class="badge green">Yes</span>' : '<span class="badge slate">No</span>';
      case "ref":
        return C.esc(refLabel(cfg, f, raw));
      case "tags":
        return (Array.isArray(raw) ? raw : []).map(function (t) {
          return '<span class="badge muted" style="height:18px;font-size:10px">' + C.esc(t) + "</span>";
        }).join(" ") || '<span class="faint">—</span>';
      case "badge":
        return '<span class="badge ' + badgeClass(f.badge, raw) + '">' + C.esc(raw) + "</span>";
      case "select":
        if (f.badge) return '<span class="badge ' + badgeClass(f.badge, raw) + '">' + C.esc(raw) + "</span>";
        return C.esc(raw);
      default:
        return C.esc(raw);
    }
  }

  function defaultView(cfg) {
    var v = S.view.entity[cfg.key];
    if (!v) v = S.view.entity[cfg.key] = {};
    if (typeof v.q !== "string") v.q = "";
    if (!v.page || isNaN(Number(v.page))) v.page = 1;
    if (!v.filters) v.filters = {};
    if (!v.sort) v.sort = cfg.defaultSort || "";
    return v;
  }

  function filtered(cfg) {
    var v = defaultView(cfg);
    var rows = rowsOf(cfg).slice();

    if (S.ui.branch !== "All" && cfg.branchField !== false) {
      var bf = cfg.branchField || "branch";
      var hasBranch = rows.length && Object.prototype.hasOwnProperty.call(rows[0], bf);
      if (hasBranch) rows = rows.filter(function (r) { return !r[bf] || r[bf] === S.ui.branch; });
    }
    if (v.q) {
      var q = v.q.toLowerCase();
      var searchable = (cfg.searchFields || cfg.fields.filter(function (f) { return f.search; }).map(function (f) { return f.key; }));
      rows = rows.filter(function (r) {
        return searchable.some(function (k) {
          var val = r[k];
          if (Array.isArray(val)) val = val.join(" ");
          return String(val === null || val === undefined ? "" : val).toLowerCase().indexOf(q) !== -1;
        });
      });
    }
    Object.keys(v.filters).forEach(function (k) {
      if (!v.filters[k]) return;
      rows = rows.filter(function (r) { return String(r[k]) === String(v.filters[k]); });
    });

    var sortKey = v.sort || cfg.defaultSort || cfg.fields[0].key;
    var f = cfg.fields.find(function (x) { return x.key === sortKey; });
    if (f && f.type === "date") {
      rows.sort(function (a, b) { return String(a[sortKey] || "").localeCompare(String(b[sortKey] || "")) * (v.dir === "desc" ? -1 : 1); });
    } else if (f && (f.type === "number" || f.type === "money" || f.type === "percent")) {
      rows.sort(function (a, b) { return ((Number(a[sortKey]) || 0) - (Number(b[sortKey]) || 0)) * (v.dir === "desc" ? -1 : 1); });
    } else {
      rows.sort(function (a, b) { return String(a[sortKey] || "").localeCompare(String(b[sortKey] || "")) * (v.dir === "desc" ? -1 : 1); });
    }
    return rows;
  }

  // ---------------------------------------------------------------- form
  function fieldInput(cfg, f, row) {
    var v = row ? row[f.key] : (f.default !== undefined ? f.default : "");
    if (v === null || v === undefined) v = "";
    var req = f.required ? " required" : "";
    var dis = f.readonly ? " readonly" : "";
    var name = 'name="' + f.key + '"';
    var id = 'id="fld-' + cfg.key + "-" + f.key + '"';
    switch (f.type) {
      case "textarea":
        return '<textarea class="textarea" ' + name + " " + id + req + dis + ' placeholder="' + C.esc(f.placeholder || "") + '">' + C.esc(v) + "</textarea>";
      case "select":
        var opts = (f.options || []).map(function (o) {
          var val = typeof o === "string" ? o : o.value;
          var lab = typeof o === "string" ? o : o.label;
          return '<option value="' + C.esc(val) + '"' + (String(v) === String(val) ? " selected" : "") + ">" + C.esc(lab) + "</option>";
        }).join("");
        return '<select class="select" ' + name + " " + id + req + ">" +
          (f.required ? "" : '<option value="">—</option>') + opts + "</select>";
      case "ref":
        var refRows = C.coll(f.ref);
        var refOpts = refRows.map(function (r) {
          var lab = f.refDisplay ? f.refDisplay(r) : (r.name || r.fullName || r.title || r.id);
          return '<option value="' + C.esc(r.id) + '"' + (String(v) === String(r.id) ? " selected" : "") + ">" + C.esc(lab) + "</option>";
        }).join("");
        return '<select class="select" ' + name + " " + id + req + '><option value="">—</option>' + refOpts + "</select>";
      case "number":
        return '<input class="input" type="number" ' + name + " " + id + ' value="' + C.esc(v) + '"' + (f.step ? ' step="' + f.step + '"' : "") + req + dis + ">";
      case "money":
        return '<input class="input" type="number" min="0" step="50" ' + name + " " + id + ' value="' + C.esc(v) + '"' + req + dis + ">";
      case "date":
        return '<input class="input" type="date" ' + name + " " + id + ' value="' + C.esc(v) + '"' + req + dis + ">";
      case "time":
        return '<input class="input" type="time" ' + name + " " + id + ' value="' + C.esc(v) + '"' + dis + ">";
      case "bool":
        return '<label class="row" style="gap:8px;font-size:12.5px;padding-top:6px;color:var(--text-2)">' +
          '<input type="checkbox" ' + name + " " + id + (v ? " checked" : "") + "> " + C.esc(f.checkLabel || "Yes") + "</label>";
      case "tags":
        return '<input class="input" ' + name + " " + id + ' value="' + C.esc(Array.isArray(v) ? v.join(", ") : v) + '" placeholder="comma separated">';
      default:
        return '<input class="input" ' + name + " " + id + ' value="' + C.esc(v) + '" placeholder="' + C.esc(f.placeholder || "") + '"' + req + dis + ">";
    }
  }

  function formHTML(cfg, row) {
    var groups = {};
    cfg.fields.filter(function (f) { return !f.hideInForm; }).forEach(function (f) {
      var sec = f.section || "Details";
      (groups[sec] = groups[sec] || []).push(f);
    });
    var inner = Object.keys(groups).map(function (sec) {
      return '<div class="section-title" style="margin-top:18px">' + C.esc(sec) + "</div>" +
        '<div class="form-grid">' + groups[sec].map(function (f) {
          var full = f.full || f.type === "textarea";
          return '<div class="field' + (full ? " full" : "") + '"><span>' + C.esc(f.label) +
            (f.required ? ' <b style="color:var(--danger)">*</b>' : "") + "</span>" +
            fieldInput(cfg, f, row) +
            (f.help ? '<span class="hint" style="font-size:10.5px">' + C.esc(f.help) + "</span>" : "") + "</div>";
        }).join("") + "</div>";
    }).join("");
    return inner;
  }

  function openModal(cfg, row, prefill) {
    var isNew = !row;
    var data = row || prefill || {};
    C.openLayer('<div class="modal wide" role="dialog" aria-modal="true" aria-label="' + C.esc(cfg.title) + '">' +
      '<div class="modal-head"><div><h2>' + (isNew ? "New " : "Edit ") + C.esc(cfg.singular || cfg.title) + "</h2>" +
        "<p>" + C.esc(cfg.formNote || "Fields marked * are required.") + "</p></div>" +
        '<button class="icon-btn" data-action="closeLayer" aria-label="Close" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<form data-form="ent-' + cfg.key + '" data-id="' + C.esc(row ? row.id : "") + '">' +
        '<div class="modal-body">' + formHTML(cfg, data) + "</div>" +
        '<div class="modal-foot"><button type="button" class="btn" data-action="closeLayer">Cancel</button>' +
          '<button type="submit" class="btn primary">' + C.icon("save") + (isNew ? "Create" : "Save changes") + "</button></div>" +
      "</form></div>");
  }

  function readForm(cfg, form) {
    var fd = new FormData(form);
    var out = {};
    cfg.fields.forEach(function (f) {
      if (f.hideInForm || f.compute) return;
      var raw = fd.get(f.key);
      if (f.type === "bool") out[f.key] = raw === "on";
      else if (f.type === "number" || f.type === "money" || f.type === "percent") out[f.key] = raw === "" || raw === null ? 0 : Number(raw);
      else if (f.type === "tags") out[f.key] = String(raw || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean);
      else out[f.key] = raw === null ? "" : String(raw);
    });
    return out;
  }

  function validate(cfg, data) {
    var missing = cfg.fields.filter(function (f) {
      return f.required && !f.hideInForm && (data[f.key] === "" || data[f.key] === null || data[f.key] === undefined);
    });
    if (missing.length) return "Please fill in: " + missing.map(function (f) { return f.label; }).join(", ");
    return null;
  }

  // ---------------------------------------------------------------- drawer
  function drawerHTML(cfg, row) {
    var details = cfg.fields.filter(function (f) {
      return f.type !== "textarea" && !f.hideInDetail;
    }).map(function (f) {
      var val = f.compute ? f.compute(row, cfg) : row[f.key];
      var display;
      if (val === null || val === undefined || val === "") display = '<span class="faint">—</span>';
      else if (f.type === "money") display = C.money(val);
      else if (f.type === "date") display = C.dateFmt(val);
      else if (f.type === "ref") display = C.esc(refLabel(cfg, f, val));
      else if (f.type === "bool") display = val ? "Yes" : "No";
      else if (f.type === "tags") display = (val || []).join(", ") || "—";
      else display = C.esc(val);
      if (f.restricted && !C.canSeeSalary()) display = '<span class="badge amber">' + C.icon("lock") + " Restricted</span>";
      return '<div class="detail"><span class="k">' + C.esc(f.label) + '</span><span class="v">' + display + "</span></div>";
    }).join("");

    var notes = cfg.fields.filter(function (f) { return f.type === "textarea"; }).map(function (f) {
      return row[f.key] ? '<div style="margin-top:14px"><div class="tiny faint" style="text-transform:uppercase;letter-spacing:.07em;margin-bottom:4px">' +
        C.esc(f.label) + '</div><div style="font-size:13px;line-height:1.65;color:var(--text-2)">' + C.esc(row[f.key]) + "</div></div>" : "";
    }).join("");

    var related = "";
    (cfg.related || []).forEach(function (rel) {
      var rows = C.coll(rel.collection).filter(function (r) { return String(r[rel.foreignKey]) === String(row.id); });
      if (!rows.length) return;
      related += '<div class="section-title" style="margin-top:24px">' + C.esc(rel.label) + "<span class=\"badge muted\" style=\"margin-left:auto\">" + rows.length + "</span></div>" +
        '<div class="table-wrap"><table class="data"><thead><tr>' +
        rel.columns.map(function (col) { return "<th>" + C.esc(col.label) + "</th>"; }).join("") +
        "</tr></thead><tbody>" + rows.slice(0, 12).map(function (r) {
          return "<tr>" + rel.columns.map(function (col) {
            var v = col.value ? col.value(r) : r[col.key];
            return "<td>" + (col.type === "money" ? '<span class="num">' + C.money(v) + "</span>" : C.esc(v === null || v === undefined || v === "" ? "—" : v)) + "</td>";
          }).join("") + "</tr>";
        }).join("") + "</tbody></table></div>" +
        (rows.length > 12 ? '<div class="hint">Showing 12 of ' + rows.length + "</div>" : "");
    });

    if (cfg.drawerExtra) related += cfg.drawerExtra(row);

    return '<aside class="drawer" role="dialog" aria-modal="true" aria-label="' + C.esc(cfg.singular || cfg.title) + '">' +
      '<div class="drawer-head"><div style="min-width:0;flex:1">' +
        '<div class="row" style="gap:6px;margin-bottom:7px;flex-wrap:wrap">' +
        (cfg.badgeField ? '<span class="badge ' + badgeClass((cfg.fields.find(function (f) { return f.key === cfg.badgeField; }) || {}).badge, row[cfg.badgeField]) + '">' +
          C.esc(row[cfg.badgeField] || "—") + "</span>" : "") +
        '<span class="badge muted">' + C.esc(cfg.singular || cfg.title) + "</span></div>" +
        "<h2>" + C.esc(labelOf(cfg, row)) + "</h2>" +
        '<div class="sub">' + C.esc(cfg.subtitle ? cfg.subtitle(row) : (row.id || "")) + "</div></div>" +
        '<button class="icon-btn" data-action="closeLayer" aria-label="Close">' + C.icon("x") + "</button></div>" +
      '<div class="drawer-body">' +
        '<div class="detail-grid">' + details + "</div>" + notes +
        (row.notes && cfg.fields.every(function (f) { return f.key !== "notes"; }) ? '<div style="margin-top:14px"><div class="tiny faint">Notes</div><div style="font-size:13px;line-height:1.6">' + C.esc(row.notes) + "</div></div>" : "") +
        related +
      "</div>" +
      '<div class="drawer-foot">' +
        '<button class="btn danger sm" data-action="ent-del-' + cfg.key + '" data-id="' + C.esc(row.id) + '">' + C.icon("trash") + "</button>" +
        '<div class="spacer"></div>' +
        '<button class="btn sm" data-action="ent-edit-' + cfg.key + '" data-id="' + C.esc(row.id) + '">' + C.icon("edit") + "Edit</button>" +
        '<button class="btn primary sm" data-action="closeLayer">Done</button>' +
      "</div></aside>";
  }

  function openDrawer(cfg, id) {
    var row = C.byId(cfg.collection || cfg.key, id);
    if (!row) { C.toast("Record not found.", "error"); return; }
    C.openLayer(drawerHTML(cfg, row));
  }

  // ---------------------------------------------------------------- page
  function entityPage(cfg) {
    return {
      title: cfg.title,
      sub: cfg.sub,
      render: function () {
        var v = defaultView(cfg);
        var all = filtered(cfg);
        var size = cfg.pageSize || 25;
        var pages = Math.max(1, Math.ceil(all.length / size));
        v.page = C.clamp(v.page, 1, pages);
        var rows = all.slice((v.page - 1) * size, v.page * size);

        var statItems = [];
        if (cfg.stats) statItems = cfg.stats(all);
        else statItems = [{ label: "Records", value: C.num(all.length), foot: cfg.unit || "" }];

        var statHTML = statItems.length ? '<div class="kpi-grid" style="grid-template-columns:repeat(' +
          Math.min(statItems.length, 4) + ',minmax(0,1fr))">' + statItems.map(function (s) {
            return '<div class="kpi ' + (s.tone || "") + '"><div class="kpi-label">' + C.esc(s.label) + "</div>" +
              '<div class="kpi-value ' + (s.small ? "small" : "") + '">' + s.value + "</div>" +
              '<div class="kpi-foot">' + (s.foot || "") + "</div></div>";
          }).join("") + "</div>" : "";

        var filterFields = (cfg.filters || []).map(function (key) {
          var f = cfg.fields.find(function (x) { return x.key === key; });
          if (!f) return "";
          var opts = "";
          if (f.type === "ref") {
            opts = C.coll(f.ref).map(function (r) {
              return '<option value="' + C.esc(r.id) + '">' + C.esc(f.refDisplay ? f.refDisplay(r) : (r.name || r.fullName || r.title || r.id)) + "</option>";
            }).join("");
          } else {
            opts = (f.options || []).map(function (o) {
              return '<option value="' + C.esc(typeof o === "string" ? o : o.value) + '">' + C.esc(typeof o === "string" ? o : o.label) + "</option>";
            }).join("");
          }
          return '<select class="select" data-change="ent-f-' + cfg.key + "-" + f.key + '" data-filter="' + f.key + '">' +
            '<option value="">All ' + C.esc((f.label || "").toLowerCase()) + "</option>" + opts + "</select>";
        }).join("");

        var cols = cfg.fields.filter(function (f) { return f.table !== false && !f.hideInTable; }).slice(0, cfg.maxCols || 9);
        var head = cols.map(function (f) {
          var active = v.sort === f.key;
          var sortable = f.type !== "tags";
          return "<th" + (sortable ? ' class="sortable' + (active ? " sorted" : "") + '" data-action="ent-sort-' + cfg.key + '" data-key="' + f.key + '"' : "") +
            (f.type === "money" || f.type === "number" ? ' class="num' + (sortable ? " sortable" : "") + (active ? " sorted" : "") + '"' : "") + ">" +
            C.esc(f.label) + (sortable ? '<span class="sort-ind">' + (active ? (v.dir === "desc" ? "↓" : "↑") : "↕") + "</span>" : "") + "</th>";
        }).join("");

        var body = rows.length ? rows.map(function (r) {
          return '<tr class="clickable" data-action="ent-open-' + cfg.key + '" data-id="' + C.esc(r.id) + '">' +
            cols.map(function (f) { return "<td>" + cellValue(cfg, f, r) + "</td>"; }).join("") +
            '<td class="actions"><button class="btn sm ghost" data-action="ent-open-' + cfg.key + '" data-id="' + C.esc(r.id) + '">Open</button></td></tr>';
        }).join("")
          : '<tr><td colspan="' + (cols.length + 1) + '">' + ui().empty("inbox", "Nothing here yet", cfg.emptyText || "Records you add will appear in this register.") + "</td></tr>";

        var activeFilters = Object.keys(v.filters).filter(function (k) { return v.filters[k]; }).length;

        return '<div class="stack">' + statHTML +
          '<div class="card"><div class="filter-bar" style="border-radius:var(--radius) var(--radius) 0 0">' +
            '<input class="input search" id="entSearch-' + cfg.key + '" data-input="ent-q-' + cfg.key + '" placeholder="' + C.esc(cfg.searchPlaceholder || "Search…") + '" value="' + C.esc(v.q) + '">' +
            filterFields +
            (activeFilters ? '<button class="btn sm ghost" data-action="ent-clear-' + cfg.key + '">' + C.icon("x") + "Clear</button>" : "") +
            '<span class="spacer"></span>' +
            '<span class="filter-count"><b>' + C.num(all.length) + "</b> " + C.esc((cfg.plural || cfg.title).toLowerCase()) + "</span>" +
            '<button class="btn sm" data-action="ent-export-' + cfg.key + '">' + C.icon("download") + "CSV</button>" +
            (cfg.readOnly ? "" : '<button class="btn sm primary" data-action="ent-add-' + cfg.key + '">' + C.icon("plus") + "Add</button>") +
          "</div>" +
          '<div class="table-wrap" style="max-height:calc(100vh - 380px);overflow-y:auto"><table class="data"><thead><tr>' +
            head + '<th class="num"></th></tr></thead><tbody>' + body + "</tbody></table></div>" +
          ui().pager(all.length, v.page, size, "ent-page-" + cfg.key) +
        "</div></div>";
      }
    };
  }

  // ---------------------------------------------------------------- registration
  var ACTIONS = C.actions, CHANGES = C.changes, INPUTS = C.inputs, FORMS = C.forms;

  function register(cfg) {
    cfg.key = cfg.key || cfg.collection;
    cfg.collection = cfg.collection || cfg.key;
    cfg.fields = (cfg.fields || []).map(function (f) {
      if (f.type === "select" && !f.badge && cfg.badges && cfg.badges[f.key]) f.badge = cfg.badges[f.key];
      return f;
    });
    if (cfg.badges) {
      cfg.fields.forEach(function (f) {
        if (!f.badge && cfg.badges[f.key]) f.badge = cfg.badges[f.key];
      });
    }
    ENTITIES[cfg.key] = cfg;
    // sub-views: quality etc. can borrow another entity's register with a filter
    if (cfg.page !== false) C.pages[cfg.key] = entityPage(cfg);

    ACTIONS["ent-add-" + cfg.key] = function () {
      if (cfg.readOnly) return;
      openModal(cfg, null, cfg.newDefaults ? cfg.newDefaults() : {});
    };
    ACTIONS["ent-open-" + cfg.key] = function (d, el, e) {
      if (e && e.target.closest("button, a, input")) return;
      openDrawer(cfg, d.id);
    };
    ACTIONS["ent-edit-" + cfg.key] = function (d) {
      var row = C.byId(cfg.collection, d.id);
      if (row) openModal(cfg, row);
    };
    ACTIONS["ent-del-" + cfg.key] = function (d) {
      var row = C.byId(cfg.collection, d.id);
      if (!row) return;
      ui().confirm({
        title: "Delete this record?",
        text: "This removes it from the device. Back up first if you are unsure.",
        confirmLabel: "Delete",
        danger: true,
        onConfirm: function () {
          var idx = C.coll(cfg.collection).indexOf(row);
          C.coll(cfg.collection).splice(idx, 1);
          C.persist(); C.closeLayer(); C.render();
          C.toast("Record deleted.", "", {
            label: "Undo",
            fn: function () { C.coll(cfg.collection).splice(idx, 0, row); C.persist(); C.render(); }
          });
        }
      });
    };
    ACTIONS["ent-clear-" + cfg.key] = function () {
      var v = defaultView(cfg);
      v.q = ""; v.filters = {}; v.page = 1;
      C.render();
    };
    ACTIONS["ent-export-" + cfg.key] = function () {
      var rows = filtered(cfg);
      var cols = cfg.fields.filter(function (f) { return !f.hideInForm; }).map(function (f) {
        return {
          label: f.label,
          value: function (r) {
            var val = f.compute ? f.compute(r, cfg) : r[f.key];
            if (f.type === "ref") return refLabel(cfg, f, val);
            if (Array.isArray(val)) return val.join(" | ");
            if (f.restricted && !C.canSeeSalary()) return "restricted";
            return val;
          }
        };
      });
      C.download("benykyms-" + cfg.key + ".csv", C.toCSV(rows, cols), "text/csv;charset=utf-8");
      C.toast(cfg.plural || cfg.title + " exported.");
    };
    ACTIONS["ent-sort-" + cfg.key] = function (d) {
      var v = defaultView(cfg);
      if (v.sort === d.key) v.dir = v.dir === "desc" ? "asc" : "desc";
      else { v.sort = d.key; v.dir = "desc"; }
      C.render();
    };
    ACTIONS["ent-page-" + cfg.key] = function (d) {
      defaultView(cfg).page = Number(d.page);
      C.render();
    };

    INPUTS["ent-q-" + cfg.key] = C.debounce(function (d, el) {
      var v = defaultView(cfg);
      v.q = el.value; v.page = 1; C.render();
    }, 170);

    cfg.fields.filter(function (f) { return cfg.filters && cfg.filters.indexOf(f.key) !== -1; }).forEach(function (f) {
      CHANGES["ent-f-" + cfg.key + "-" + f.key] = function (d, el) {
        var v = defaultView(cfg);
        v.filters[f.key] = el.value;
        v.page = 1;
        C.render();
      };
    });

    FORMS["ent-" + cfg.key] = function (d, form) {
      var data = readForm(cfg, form);
      var err = validate(cfg, data);
      if (err) { C.toast(err, "error"); return; }
      if (d.id) {
        var row = C.byId(cfg.collection, d.id);
        if (row) Object.assign(row, data);
        C.toast("Saved.");
      } else {
        data.id = C.nextId(cfg.idPrefix || "REC", C.coll(cfg.collection));
        C.coll(cfg.collection).unshift(data);
        C.toast((cfg.singular || "Record") + " created.");
      }
      C.persist();
      C.closeLayer();
      C.render();
    };

    return cfg;
  }

  C.engine = {
    define: register,
    entities: ENTITIES,
    page: function (key) { return ENTITIES[key] ? entityPage(ENTITIES[key]) : null; },
    openDrawer: openDrawer,
    openModal: openModal,
    filtered: filtered,
    rows: rowsOf,
    refLabel: refLabel,
    labelOf: labelOf,
    cellValue: cellValue,
    formHTML: formHTML,
    readForm: readForm,
    defaultView: defaultView
  };
})();
