/* ==========================================================================
   Benykyms Printers CRM — charts
   Dependency-free SVG builders. Everything renders offline.
   ========================================================================== */
(function () {
  "use strict";
  var C = window.CRM;

  function niceMax(v) {
    if (v <= 0) return 10;
    var mag = Math.pow(10, Math.floor(Math.log10(v)));
    var n = v / mag;
    var step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
    return step * mag;
  }

  /**
   * Multi-series line/area chart.
   * points: [{label, v1, v2}]
   * series: [{key, label, color, area:true}]
   */
  function trend(points, series, opts) {
    opts = opts || {};
    var W = 780, H = opts.height || 246;
    var pad = { l: 46, r: 14, t: 18, b: 30 };
    var iw = W - pad.l - pad.r;
    var ih = H - pad.t - pad.b;
    var n = points.length;
    if (!n) return '<div class="empty" style="padding:30px"><b>Nothing to plot yet</b></div>';

    var max = 0;
    points.forEach(function (p) {
      series.forEach(function (s) { max = Math.max(max, Number(p[s.key]) || 0); });
    });
    max = niceMax(max);

    function x(i) { return n === 1 ? pad.l + iw / 2 : pad.l + (iw * i) / (n - 1); }
    function y(v) { return pad.t + ih * (1 - (Number(v) || 0) / max); }
    var base = pad.t + ih;

    var grid = "";
    for (var g = 0; g <= 3; g++) {
      var val = (max / 3) * g;
      var yy = y(val);
      grid += '<line class="grid-line" x1="' + pad.l + '" y1="' + yy + '" x2="' + (W - pad.r) + '" y2="' + yy + '"/>';
      grid += '<text class="axis-label" x="' + (pad.l - 8) + '" y="' + (yy + 3.5) + '" text-anchor="end">' +
        (opts.money ? C.money(val, true).replace("KSh", "") : Math.round(val)) + "</text>";
    }

    var labels = "";
    var step = n > 10 ? Math.ceil(n / 9) : 1;
    points.forEach(function (p, i) {
      if (i % step !== 0 && i !== n - 1) return;
      labels += '<text class="axis-label" x="' + x(i) + '" y="' + (H - 9) + '" text-anchor="middle">' +
        C.esc(p.label) + "</text>";
    });

    var paths = "";
    series.forEach(function (s, si) {
      var d = "", area = "";
      points.forEach(function (p, i) {
        d += (i ? " L" : "M") + x(i).toFixed(1) + "," + y(p[s.key]).toFixed(1);
      });
      area = d + " L" + x(n - 1).toFixed(1) + "," + base + " L" + x(0).toFixed(1) + "," + base + " Z";
      var gid = "grad-" + si + "-" + Math.random().toString(36).slice(2, 6);
      if (s.area !== false) {
        paths += '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="' + s.color + '" stop-opacity=".26"/>' +
          '<stop offset="100%" stop-color="' + s.color + '" stop-opacity="0"/></linearGradient></defs>' +
          '<path d="' + area + '" fill="url(#' + gid + ')"/>';
      }
      paths += '<path d="' + d + '" fill="none" stroke="' + s.color + '" stroke-width="2.2" ' +
        'stroke-linecap="round" stroke-linejoin="round"/>';
      points.forEach(function (p, i) {
        var v = Number(p[s.key]) || 0;
        paths += '<circle cx="' + x(i) + '" cy="' + y(v) + '" r="3.4" fill="' + (opts.dotFill || "#0d1424") +
          '" stroke="' + s.color + '" stroke-width="2"><title>' + C.esc(p.label) + " · " + s.label + ": " +
          (opts.money ? C.money(v) : C.num(v)) + "</title></circle>";
      });
    });

    return '<svg class="chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' +
      C.esc(opts.aria || "Trend chart") + '" preserveAspectRatio="xMidYMid meet">' +
      grid + paths + labels + "</svg>";
  }

  /** Donut. items: [{label, value, color}] */
  function donut(items, opts) {
    opts = opts || {};
    var size = opts.size || 168;
    var th = opts.thickness || 18;
    var r = (size - th) / 2;
    var cx = size / 2, cy = size / 2;
    var circ = 2 * Math.PI * r;
    var total = items.reduce(function (a, x) { return a + x.value; }, 0);

    if (!total) {
      return '<div class="empty" style="padding:20px"><b>No data</b></div>';
    }

    var offset = 0;
    var segs = items.map(function (it) {
      var frac = it.value / total;
      var len = frac * circ;
      var seg = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + it.color +
        '" stroke-width="' + th + '" stroke-dasharray="' + Math.max(0, len - 3) + " " + (circ - len + 3) +
        '" stroke-dashoffset="' + (-offset) + '" stroke-linecap="round">' +
        "<title>" + C.esc(it.label) + ": " + C.num(it.value) + " (" + C.pct(frac * 100) + ")</title></circle>";
      offset += len;
      return seg;
    }).join("");

    return '<div class="donut-wrap" style="position:relative;width:' + size + "px;height:" + size + 'px;flex:none">' +
      '<svg viewBox="0 0 ' + size + " " + size + '" width="' + size + '" height="' + size +
      '" style="transform:rotate(-90deg)" role="img" aria-label="' + C.esc(opts.aria || "Breakdown") + '">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--surface-3)" stroke-width="' + th + '"/>' +
      segs + "</svg>" +
      '<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;pointer-events:none">' +
      '<strong style="font-size:20px;letter-spacing:-.03em;font-variant-numeric:tabular-nums">' + C.esc(opts.centerValue || C.num(total)) + "</strong>" +
      '<span style="font-size:10.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.08em">' +
      C.esc(opts.centerLabel || "total") + "</span></div></div>";
  }

  /** Horizontal bar list as HTML. items: [{label, value, sub, color, meta}] */
  function barList(items, opts) {
    opts = opts || {};
    if (!items.length) return '<div class="empty" style="padding:26px"><b>No data</b></div>';
    var max = Math.max.apply(null, items.map(function (i) { return i.value; })) || 1;
    return '<div class="bar-list">' + items.map(function (it) {
      var w = Math.max(2, (it.value / max) * 100);
      return '<div class="bar-item">' +
        '<div class="top"><b class="truncate" title="' + C.esc(it.label) + '">' + C.esc(it.label) + "</b>" +
        (it.sub ? '<span class="sub">' + C.esc(it.sub) + "</span>" : "") +
        '<span class="val">' + C.esc(it.display || C.num(it.value)) + "</span></div>" +
        '<div class="bar-track"><div class="bar-fill" style="width:' + w.toFixed(1) + "%;background:" +
        (it.color || "var(--accent)") + '"></div></div></div>';
    }).join("") + "</div>";
  }

  /** Funnel rows as HTML. rows: [{label, value, color, sub}] */
  function funnel(rows, total) {
    var max = Math.max.apply(null, rows.map(function (r) { return r.value; })) || 1;
    return '<div class="funnel">' + rows.map(function (r) {
      var w = (r.value / max) * 100;
      var share = total ? (r.value / total) * 100 : 0;
      return '<div class="funnel-row">' +
        '<div class="funnel-name"><span class="flag-dot" style="background:' + r.color + '"></span>' +
        C.esc(r.label) + "</div>" +
        '<div class="funnel-track"><div class="funnel-fill" style="width:' + Math.max(1, w).toFixed(1) +
        "%;background:linear-gradient(90deg," + r.color + "cc," + r.color + '99)"></div></div>' +
        '<div class="funnel-val">' + C.num(r.value) + "<small>" + C.pct(share, 0) + "</small></div></div>";
    }).join("") + "</div>";
  }

  /** Small sparkline path */
  function spark(values, color, w, h) {
    w = w || 90; h = h || 26;
    if (!values.length) return "";
    var max = Math.max.apply(null, values) || 1;
    var min = Math.min.apply(null, values);
    var range = max - min || 1;
    var d = values.map(function (v, i) {
      var x = (i / Math.max(1, values.length - 1)) * w;
      var y = h - 3 - ((v - min) / range) * (h - 6);
      return (i ? "L" : "M") + x.toFixed(1) + "," + y.toFixed(1);
    }).join(" ");
    return '<svg viewBox="0 0 ' + w + " " + h + '" width="' + w + '" height="' + h + '" fill="none" ' +
      'stroke="' + color + '" stroke-width="1.7" stroke-linecap="round" style="display:block">' +
      '<path d="' + d + '"/></svg>';
  }

  C.charts = { trend: trend, donut: donut, barList: barList, funnel: funnel, spark: spark, niceMax: niceMax };
})();
