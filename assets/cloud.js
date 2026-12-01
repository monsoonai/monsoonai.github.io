/* ==========================================================================
   Benykyms EBMS — Supabase cloud client
   Replaces the shared password + role switcher with per-user login and shared
   records. The local engine still renders; this file provides identity, data
   loading and record-level sync.
   ========================================================================== */
(function () {
  "use strict";
  var cfg = window.CLOUD_CONFIG || {};
  var KEY = "benykyms.cloud.session";
  var session = null;
  try { session = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}

  window.CLOUD_MODE = true;
  window.CLOUD_META = cfg.meta || {};
  window.CLOUD_DEPARTMENTS = cfg.departments || {};

  var resolveReady;
  window.CLOUD_READY = new Promise(function (resolve) { resolveReady = resolve; });

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function saveSession(s) {
    session = s;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }
  function clearSession() {
    session = null;
    try { localStorage.removeItem(KEY); } catch (e) {}
  }
  async function authFetch(path, options) {
    options = options || {};
    var res = await fetch(cfg.url + path, {
      method: options.method || "GET",
      headers: Object.assign({
        apikey: cfg.anon,
        Authorization: "Bearer " + (options.token || (session && session.access_token) || cfg.anon),
        "Content-Type": "application/json"
      }, options.headers || {}),
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    return res;
  }
  async function login(identity, password) {
    var input = String(identity || "").trim();
    var email = input.indexOf("@") !== -1
      ? input.toLowerCase()
      : ((cfg.logins && cfg.logins[input.toUpperCase()]) || input.toLowerCase() + "@benykyms.co.ke");
    var res = await fetch(cfg.url + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { apikey: cfg.anon, "Content-Type": "application/json" },
      body: JSON.stringify({ email: email, password: password })
    });
    var body = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(body.error_description || body.msg || "Login failed");
    saveSession({
      access_token: body.access_token,
      refresh_token: body.refresh_token,
      expires_at: Date.now() + (body.expires_in || 3600) * 1000 - 60000,
      user: body.user
    });
  }
  async function refresh() {
    if (!session || !session.refresh_token) return false;
    var res = await fetch(cfg.url + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: { apikey: cfg.anon, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    if (!res.ok) return false;
    var body = await res.json();
    saveSession({
      access_token: body.access_token, refresh_token: body.refresh_token,
      expires_at: Date.now() + (body.expires_in || 3600) * 1000 - 60000,
      user: body.user || session.user
    });
    return true;
  }
  async function ensureToken() {
    if (!session) throw new Error("Not signed in");
    if (session.expires_at && Date.now() > session.expires_at) {
      var ok = await refresh();
      if (!ok) throw new Error("Session expired");
    }
  }

  async function loadProfile() {
    var uid = session.user && session.user.id;
    var res = await authFetch("/rest/v1/profiles?select=*&auth_user_id=eq." + encodeURIComponent(uid));
    if (res.status === 401) {
      if (await refresh()) return loadProfile();
      throw new Error("Session expired");
    }
    if (!res.ok) throw new Error("Could not load profile");
    var rows = await res.json();
    if (!rows.length) throw new Error("No profile is linked to this login");
    return rows[0];
  }

  async function loadRecords() {
    var out = {}, offset = 0, page = 1000;
    for (;;) {
      var res = await authFetch("/rest/v1/records?select=collection,id,branch,data&order=collection,id&limit=" + page + "&offset=" + offset);
      if (res.status === 401) {
        if (await refresh()) continue;
        throw new Error("Session expired");
      }
      if (!res.ok) throw new Error("Could not load records (" + res.status + ")");
      var rows = await res.json();
      rows.forEach(function (r) {
        (out[r.collection] = out[r.collection] || []).push(r.data);
      });
      if (rows.length < page) break;
      offset += page;
    }
    return out;
  }

  function showLogin(message) {
    var app = document.getElementById("app");
    if (!app) return;
    app.innerHTML =
      '<div class="cloud-login"><div class="cloud-card">' +
      '<img src="' + (window.BENYKYMS_LOGO || "assets/logo.png") + '" alt="" class="cloud-logo">' +
      '<div class="cloud-brand">BENYKYMS</div><h1>Sign in</h1>' +
      '<p>Use your work email or employee number.</p>' +
      '<label>Email or employee number</label><input id="cloudNumber" autocomplete="username" placeholder="benson.mwaura@benykyms.co.ke or DIR001">' +
      '<label>Password</label><input id="cloudPass" type="password" autocomplete="current-password">' +
      '<div class="cloud-error" id="cloudError">' + esc(message || "") + "</div>" +
      '<button id="cloudLogin" class="btn primary">Sign in</button>' +
      '<div class="cloud-foot">Benykyms System · authorised users only</div>' +
      "</div></div>";
    var go = async function () {
      var btn = document.getElementById("cloudLogin");
      btn.disabled = true;
      document.getElementById("cloudError").textContent = "";
      try {
        await login(document.getElementById("cloudNumber").value, document.getElementById("cloudPass").value);
        var profile = await loadProfile();
        await startApp(profile);
      } catch (e) {
        document.getElementById("cloudError").textContent = e.message || String(e);
        btn.disabled = false;
      }
    };
    document.getElementById("cloudLogin").addEventListener("click", go);
    document.getElementById("cloudPass").addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    document.getElementById("cloudNumber").focus();
  }

  async function startApp(profile) {
    if (!profile.active) throw new Error("This account is inactive");
    if (["director", "hr", "marketing"].indexOf(profile.role) !== -1) profile.branch = "All";
    window.CLOUD_PROFILE = profile;
    window.CLOUD_COLLECTIONS = await loadRecords();
    if (window.CLOUD_COLLECTIONS.notifications) {
      window.CLOUD_COLLECTIONS.notifications = window.CLOUD_COLLECTIONS.notifications.filter(function (n) {
        return n.employeeId === profile.employee_id;
      });
    }
    last = snapshot(window.CLOUD_COLLECTIONS);
    resolveReady();
  }

  // ---------------------------------------------------------------- sync
  var last = {}, syncTimer = null, syncing = false;
  function keyOf(collection, id) { return collection + "|" + id; }
  function snapshot(collections) {
    var snap = {};
    Object.keys(collections).forEach(function (c) {
      (collections[c] || []).forEach(function (r) {
        if (r && r.id != null) snap[keyOf(c, r.id)] = JSON.stringify(r);
      });
    });
    return snap;
  }
  async function rpc(fn, args) {
    await ensureToken();
    var res = await authFetch("/rest/v1/rpc/" + fn, { method: "POST", body: args });
    var body = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(body.message || body.hint || "Request failed");
    return body;
  }
  async function syncNow() {
    if (!session || syncing || !window.CRM || !window.CRM.state) return;
    syncing = true;
    try {
      await ensureToken();
      var collections = window.CRM.state.collections;
      var upserts = [], deletes = [];
      Object.keys(collections).forEach(function (c) {
        if (c === "leaveRequests" && window.CLOUD_PROFILE && window.CLOUD_PROFILE.role !== "staff") return;
        var seen = {};
        (collections[c] || []).forEach(function (r) {
          if (!r || r.id == null) return;
          seen[keyOf(c, r.id)] = 1;
          var json = JSON.stringify(r);
          if (last[keyOf(c, r.id)] !== json) {
            upserts.push({ collection: c, id: r.id, branch: r.branch || null, data: r, updated_at: new Date().toISOString(), updated_by: session.user.id });
          }
        });
        Object.keys(last).forEach(function (k) {
          var parts = k.split("|");
          if (parts[0] === c && !seen[k]) deletes.push({ collection: c, id: parts.slice(1).join("|") });
        });
      });
      for (var i = 0; i < upserts.length; i += 200) {
        var batch = upserts.slice(i, i + 200);
        var res = await authFetch("/rest/v1/records?on_conflict=collection,id", {
          method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: batch
        });
        if (!res.ok) throw new Error("Save failed (" + res.status + ")");
      }
      for (var d = 0; d < deletes.length; d += 100) {
        var chunk = deletes.slice(d, d + 100);
        var byCollection = {};
        chunk.forEach(function (x) { (byCollection[x.collection] = byCollection[x.collection] || []).push(x.id); });
        for (var col in byCollection) {
          var ids = byCollection[col].map(function (id) { return '"' + String(id).replace(/"/g, '\\"') + '"'; }).join(",");
          var del = await authFetch("/rest/v1/records?collection=eq." + encodeURIComponent(col) + "&id=in.(" + encodeURIComponent(ids) + ")", { method: "DELETE" });
          if (!del.ok) throw new Error("Delete failed (" + del.status + ")");
        }
      }
      last = snapshot(collections);
    } catch (e) {
      console.error("cloud sync", e);
      if (window.CRM && window.CRM.toast) window.CRM.toast("Cloud save failed: " + e.message, "error");
    } finally {
      syncing = false;
    }
  }
  window.CLOUD_SYNC = function () {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncNow, 900);
  };
  window.CLOUD_RELOAD = async function () {
    if (!window.CRM) return;
    await ensureToken();
    window.CLOUD_COLLECTIONS = await loadRecords();
    window.CRM.state.collections = window.CLOUD_COLLECTIONS;
    last = snapshot(window.CLOUD_COLLECTIONS);
    window.CRM.render();
  };
  window.CLOUD_CHANGE_PASSWORD = function () {
    var C = window.CRM;
    if (!C || !session || !session.user || !session.user.email) return;
    C.openLayer('<div class="modal" role="dialog" aria-modal="true" aria-label="Change password">' +
      '<div class="modal-head"><div><h2>Change password</h2><p>' + esc(session.user.email) + "</p></div>" +
      '<button class="icon-btn" data-action="closeLayer" style="margin-left:auto">' + C.icon("x") + "</button></div>" +
      '<div class="modal-body"><div class="form-grid">' +
        '<div class="field full"><span>Current password</span><input class="input" id="cpCurrent" type="password" autocomplete="current-password"></div>' +
        '<div class="field"><span>New password</span><input class="input" id="cpNew" type="password" autocomplete="new-password"></div>' +
        '<div class="field"><span>Confirm new password</span><input class="input" id="cpConfirm" type="password" autocomplete="new-password"></div>' +
      "</div>" +
      '<div class="hint" style="margin-top:10px">Use at least 8 characters. This changes your login password immediately.</div>' +
      '<div class="cloud-error" id="cpError"></div></div>' +
      '<div class="modal-foot"><button class="btn" data-action="closeLayer">Cancel</button>' +
      '<button class="btn primary" id="cpSave">Change password</button></div></div>');
    document.getElementById("cpSave").addEventListener("click", async function () {
      var err = document.getElementById("cpError");
      var cur = document.getElementById("cpCurrent").value;
      var nw = document.getElementById("cpNew").value;
      var cf = document.getElementById("cpConfirm").value;
      err.textContent = "";
      if (nw.length < 8) { err.textContent = "New password must be at least 8 characters."; return; }
      if (nw !== cf) { err.textContent = "The new passwords do not match."; return; }
      var btn = document.getElementById("cpSave");
      btn.disabled = true;
      try {
        var auth = await fetch(cfg.url + "/auth/v1/token?grant_type=password", {
          method: "POST",
          headers: { apikey: cfg.anon, "Content-Type": "application/json" },
          body: JSON.stringify({ email: session.user.email, password: cur })
        });
        if (!auth.ok) throw new Error("Current password is incorrect.");
        var tokens = await auth.json();
        var upd = await fetch(cfg.url + "/auth/v1/user", {
          method: "PUT",
          headers: { apikey: cfg.anon, Authorization: "Bearer " + tokens.access_token, "Content-Type": "application/json" },
          body: JSON.stringify({ password: nw })
        });
        if (!upd.ok) {
          var body = await upd.json().catch(function () { return {}; });
          throw new Error(body.msg || body.message || "Could not change password.");
        }
        saveSession({
          access_token: tokens.access_token,
          refresh_token: tokens.refresh_token,
          expires_at: Date.now() + (tokens.expires_in || 3600) * 1000 - 60000,
          user: tokens.user || session.user
        });
        C.closeLayer();
        C.toast("Password changed. Use your new password next time.");
      } catch (e) {
        err.textContent = e.message || String(e);
        btn.disabled = false;
      }
    });
  };

  window.CLOUD_LOGOUT = function () {
    clearSession();
    location.reload();
  };
  window.CLOUD_DECIDE_LEAVE = function (id, decision, comment) {
    return rpc("decide_leave", { p_leave_id: id, p_decision: decision, p_comment: comment || "" });
  };
  window.CLOUD_CANCEL_LEAVE = function (id) {
    return rpc("cancel_leave", { p_leave_id: id });
  };

  // ---------------------------------------------------------------- live inbox
  var inboxTimer = null;
  function isApprover() {
    return ["director", "hr", "bm_thika", "bm_muranga"].indexOf((window.CLOUD_PROFILE || {}).role) !== -1;
  }
  async function pollInbox() {
    if (!session || !window.CRM || document.querySelector(".modal")) return;
    try {
      await ensureToken();
      var res = await authFetch("/rest/v1/records?select=collection,id,branch,data&collection=in.(leaveRequests,notifications)&order=collection,id");
      if (!res.ok) return;
      var rows = await res.json();
      var byCollection = { leaveRequests: [], notifications: [] };
      var profileId = (window.CLOUD_PROFILE || {}).employee_id;
      rows.forEach(function (r) {
        if (!byCollection[r.collection]) return;
        if (r.collection === "notifications" && r.data.employeeId !== profileId) return;
        byCollection[r.collection].push(r.data);
      });
      var C = window.CRM;
      var beforePending = (C.coll("leaveRequests") || []).filter(function (l) { return l.status === "Pending"; }).length;
      var changed = false, addedNotes = false;

      ["leaveRequests", "notifications"].forEach(function (coll) {
        var byId = {};
        (C.coll(coll) || []).forEach(function (x) { byId[x.id] = x; });
        byCollection[coll].forEach(function (remote) {
          var local = byId[remote.id];
          if (!local || JSON.stringify(local) !== JSON.stringify(remote)) {
            byId[remote.id] = remote;
            last[keyOf(coll, remote.id)] = JSON.stringify(remote);
            changed = true;
          }
        });
        C.state.collections[coll] = Object.keys(byId).map(function (id) { return byId[id]; });
      });

      var newNotes = [];
      if (isApprover()) {
        var me = window.CLOUD_PROFILE.employee_id;
        var notes = C.coll("notifications") || [];
        (C.coll("leaveRequests") || []).filter(function (l) { return l.status === "Pending"; }).forEach(function (l) {
          var already = notes.some(function (n) { return n.leaveId === l.id && n.employeeId === me; });
          if (already) return;
          var note = {
            id: "NTF-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 6).toUpperCase(),
            employeeId: me,
            leaveId: l.id,
            branch: l.branch || window.CLOUD_PROFILE.branch || null,
            title: "Leave request awaiting your decision",
            body: (C.empName(l.employeeId) || l.employeeId) + " · " + l.type + " · " + l.days + " day(s)",
            read: false,
            at: new Date().toISOString(),
            link: "leave"
          };
          notes.unshift(note); newNotes.push(note);
          addedNotes = true; changed = true;
        });
      }

      if (newNotes.length) {
        var save = await authFetch("/rest/v1/records?on_conflict=collection,id", {
          method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: newNotes.map(function (n) { return { collection: "notifications", id: n.id, branch: n.branch, data: n }; })
        });
        if (save.ok) {
          newNotes.forEach(function (n) { last[keyOf("notifications", n.id)] = JSON.stringify(n); });
        } else {
          console.error("notification save", save.status, await save.text());
        }
      }

      if (changed && C.state.ui.page === "leave") C.render();
      var afterPending = (C.coll("leaveRequests") || []).filter(function (l) { return l.status === "Pending"; }).length;
      if (afterPending > beforePending && isApprover()) {
        C.toast("New leave request awaiting your decision.");
      }
    } catch (e) {
      console.error("inbox poll", e);
    }
  }
  window.CLOUD_POLL = pollInbox;

  function startInboxPolling() {
    if (inboxTimer) clearInterval(inboxTimer);
    setTimeout(pollInbox, 2500);
    inboxTimer = setInterval(pollInbox, 12000);
  }

  function addTopbarActions() {
    var host = document.querySelector(".topbar-actions");
    if (!host || document.getElementById("cloudSignOut")) return;
    var b = document.createElement("button");
    b.className = "btn sm ghost";
    b.id = "cloudSignOut";
    b.textContent = "Sign out";
    b.addEventListener("click", window.CLOUD_LOGOUT);
    host.appendChild(b);
  }

  async function boot() {
    if (!session) { showLogin(""); return; }
    try {
      await ensureToken();
      var profile = await loadProfile();
      await startApp(profile);
      setTimeout(addTopbarActions, 600);
      setTimeout(startInboxPolling, 1800);
    } catch (e) {
      clearSession();
      showLogin(e.message || "Please sign in");
    }
  }
  boot();
})();
