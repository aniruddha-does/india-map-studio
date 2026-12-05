/* India Map Studio: analysis workbench (spatial statistics and regional economics).
   The numbers come from stats-core.js; the map and data come from maps.js through window.IGDStudio. */
(function () {
  'use strict';
  var Studio = window.IGDStudio, S = window.IGDStats;
  var openBtn = document.getElementById('openAnalysis');
  if (!Studio || !S || !openBtn) return;

  var esc = Studio.escapeHtml;
  var bench = document.getElementById('bench');
  var form = document.getElementById('benchForm');
  var out = document.getElementById('benchOut');
  var tabsEl = document.getElementById('benchTabs');

  var CLUSTERS = [
    ['High-High', '#d7191c'], ['Low-Low', '#2c7bb6'], ['Low-High', '#abd9e9'], ['High-Low', '#fdae61'],
    ['Not significant', '#eeeeee'], ['No neighbours', '#9ca3af']
  ];
  var QUAD = { HH: 'High-High', LL: 'Low-Low', LH: 'Low-High', HL: 'High-Low' };

  var tab = 'auto';
  var memory = {};          // last choice for each form control
  var result = null;        // last result, for the export buttons

  // ---------------------------------------------------------------- small helpers
  function num(v) {
    if (v == null || (typeof v === 'number' && !isFinite(v))) return '–';
    if (typeof v !== 'number') return String(v);
    if (Number.isInteger(v) && Math.abs(v) < 1e12) return String(v);
    var a = Math.abs(v);
    if (a >= 1e6 || a < 1e-4) return v.toExponential(3);
    return String(+v.toPrecision(5));
  }
  function pval(p) { return p == null || isNaN(p) ? '–' : p < 0.0001 ? '<0.0001' : p.toFixed(4); }
  function stars(p) { return p < 0.01 ? '***' : p < 0.05 ? '**' : p < 0.1 ? '*' : ''; }

  function options(list, chosen) {
    return list.map(function (o) {
      var v = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : o;
      return '<option value="' + esc(v) + '"' + (String(v) === String(chosen) ? ' selected' : '') + '>' + esc(t) + '</option>';
    }).join('');
  }
  function field(label, html) { return '<label class="bf"><span>' + esc(label) + '</span>' + html + '</label>'; }
  function select(name, label, list, fallback) {
    var values = list.map(function (o) { return String(Array.isArray(o) ? o[0] : o); });
    var chosen = values.indexOf(String(memory[name])) !== -1 ? memory[name] : fallback;
    return field(label, '<select name="' + name + '">' + options(list, chosen) + '</select>');
  }
  function numberBox(name, label, fallback, step) {
    return field(label, '<input type="number" name="' + name + '" step="' + (step || 'any') + '" value="' + esc(memory[name] != null ? memory[name] : fallback) + '">');
  }
  function checks(name, label, list) {
    var chosen = memory[name] || [];
    return '<fieldset class="bf-set"><legend>' + esc(label) + '</legend>' + list.map(function (v) {
      return '<label class="check"><input type="checkbox" name="' + name + '" value="' + esc(v) + '"' + (chosen.indexOf(v) !== -1 ? ' checked' : '') + '> ' + esc(v) + '</label>';
    }).join('') + '</fieldset>';
  }
  function remember() {
    var seen = {};
    form.querySelectorAll('[name]').forEach(function (el) {
      if (el.type === 'checkbox') {
        if (!seen[el.name]) { memory[el.name] = []; seen[el.name] = true; }
        if (el.checked) memory[el.name].push(el.value);
      } else memory[el.name] = el.value;
    });
  }
  function get(name) { var el = form.querySelector('[name="' + name + '"]'); return el ? el.value : ''; }
  function getChecked(name) { return Array.prototype.map.call(form.querySelectorAll('[name="' + name + '"]:checked'), function (e) { return e.value; }); }

  // ---------------------------------------------------------------- data and weights
  // Areas that have a value for every requested [variable, period].
  function gather(ctx, wanted) {
    var cols = wanted.map(function (w) { return Studio.column(w[0], w[1]); });
    var feats = ctx.features.filter(function (f) { return cols.every(function (c) { return c[f.id] != null; }); });
    return { features: feats, x: cols.map(function (c) { return feats.map(function (f) { return c[f.id]; }); }), missing: ctx.features.length - feats.length };
  }

  function weightsForm() {
    return '<fieldset class="bf-set"><legend>Who counts as a neighbour</legend>' +
      select('wtype', 'Rule', [['queen', 'Queen: shares a border or corner'], ['rook', 'Rook: shares a border segment'], ['queen2', 'Queen, up to 2nd order'],
        ['knn', 'k nearest neighbours'], ['band', 'Within a distance'], ['idw', 'Inverse distance']], 'queen') +
      numberBox('k', 'k (nearest)', 5, 1) +
      numberBox('km', 'Distance in km (blank = smallest that reaches everyone)', '', 'any') +
      numberBox('power', 'Distance power (inverse distance)', 1, 'any') +
      select('isolates', 'Areas with no neighbour (islands)', [['drop', 'Leave out of the analysis'], ['connect', 'Link to the closest area']], 'drop') +
      '</fieldset>';
  }

  function readSpec() {
    return { type: get('wtype') || 'queen', k: +get('k') || 5, km: +get('km') || 0, power: +get('power') || 1, isolates: get('isolates') || 'drop' };
  }

  // Build the weights for a set of areas. Returns the kept positions, neighbour lists and row-standardised W.
  function buildW(feats, spec) {
    var points = feats.map(function (f) { return d3.geoCentroid(f); });
    var geoms = feats.map(function (f) { return f.geometry; });
    var nb, km = spec.km;
    if (spec.type === 'queen' || spec.type === 'rook') nb = S.contiguity(geoms, spec.type);
    else if (spec.type === 'queen2') nb = S.higherOrder(S.contiguity(geoms, 'queen'), 2);
    else if (spec.type === 'knn') nb = S.knn(points, spec.k);
    else {
      if (!km) km = Math.ceil(S.minBandKm(points) * 10) / 10;
      nb = S.distanceBand(points, km);
    }
    if (spec.isolates === 'connect') nb = S.connectIsolates(nb, points);
    var keep = nb.map(function (_, i) { return i; }).filter(function (i) { return spec.isolates === 'connect' || nb[i].length; });
    var map = {};
    keep.forEach(function (old, i) { map[old] = i; });
    var kept = keep.map(function (old) { return nb[old].map(function (j) { return map[j]; }).filter(function (j) { return j != null; }); });
    var pts = keep.map(function (i) { return points[i]; });
    var raw = spec.type === 'idw' ? S.inverseDistance(pts, kept, spec.power) : null;
    var W = S.makeWeights(kept, true, raw);
    var label = { queen: 'Queen contiguity', rook: 'Rook contiguity', queen2: 'Queen contiguity up to 2nd order', knn: spec.k + ' nearest neighbours',
      band: 'Distance band ' + km + ' km', idw: 'Inverse distance (power ' + spec.power + ') within ' + km + ' km' }[spec.type];
    var info = S.weightSummary(W);
    return {
      keep: keep, nb: kept, W: W, info: info, label: label + ', row-standardised',
      dropped: feats.length - keep.length
    };
  }
  function pick(list, keep) { return keep.map(function (i) { return list[i]; }); }

  function weightNotes(data, w) {
    var notes = [];
    if (data.missing) notes.push(data.missing + ' areas have no data and are left out, including as neighbours.');
    if (w && w.dropped) notes.push(w.dropped + ' areas with no neighbour are left out.');
    return notes;
  }

  function areaColumns(ctx, feats) {
    var head = ['area_id', 'lgd_code', 'name'], isState = ctx.level === 'states';
    var hasDistrict = feats.some(function (f) { return f.properties.district; });
    if (hasDistrict) head.push('district');
    if (!isState) head.push('state');
    return {
      head: head,
      rows: feats.map(function (f) {
        var p = f.properties, r = [f.id, p.lgd, p.name];
        if (hasDistrict) r.push(p.district || '');
        if (!isState) r.push(p.state || '');
        return r;
      })
    };
  }
  function areasTable(ctx, feats, extraHead, extra) {
    var base = areaColumns(ctx, feats);
    return { head: base.head.concat(extraHead), rows: base.rows.map(function (r, i) { return r.concat(extra.map(function (col) { return col[i]; })); }), features: feats };
  }
  function layerFrom(feats, categories, order, colours, title) {
    var vals = {}, counts = {};
    feats.forEach(function (f, i) { vals[f.id] = categories[i]; counts[categories[i]] = (counts[categories[i]] || 0) + 1; });
    return { title: title, vals: vals, order: order.filter(function (c) { return counts[c]; }), colours: colours, counts: counts };
  }
  function baseSettings(ctx, title) {
    return [['Analysis', title], ['Area', ctx.regionLabel], ['Units', ctx.levelLabel], ['Period', ctx.period || 'n/a'], ['Run at', new Date().toISOString()], ['App', 'India Map Studio']];
  }

  // ---------------------------------------------------------------- charts
  function chart(opts) {
    var W = 520, H = 400, m = { l: 62, r: 16, t: 14, b: 46 };
    var xs = opts.points.map(function (p) { return p.x; }), ys = opts.points.map(function (p) { return p.y; });
    var x = d3.scaleLinear().domain(d3.extent(xs)).nice().range([m.l, W - m.r]);
    var y = d3.scaleLinear().domain(d3.extent(ys)).nice().range([H - m.b, m.t]);
    var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" font-family="Helvetica, Arial, sans-serif" font-size="11" fill="#1a1a2e">' +
      '<rect width="' + W + '" height="' + H + '" fill="#fff"/>';
    x.ticks(6).forEach(function (t) { s += '<line x1="' + x(t) + '" x2="' + x(t) + '" y1="' + m.t + '" y2="' + (H - m.b) + '" stroke="#eef2f7"/><text x="' + x(t) + '" y="' + (H - m.b + 15) + '" text-anchor="middle">' + num(t) + '</text>'; });
    y.ticks(6).forEach(function (t) { s += '<line y1="' + y(t) + '" y2="' + y(t) + '" x1="' + m.l + '" x2="' + (W - m.r) + '" stroke="#eef2f7"/><text x="' + (m.l - 6) + '" y="' + (y(t) + 4) + '" text-anchor="end">' + num(t) + '</text>'; });
    if (opts.zeroLines) {
      if (x.domain()[0] < 0 && x.domain()[1] > 0) s += '<line x1="' + x(0) + '" x2="' + x(0) + '" y1="' + m.t + '" y2="' + (H - m.b) + '" stroke="#94a3b8" stroke-dasharray="4 3"/>';
      if (y.domain()[0] < 0 && y.domain()[1] > 0) s += '<line y1="' + y(0) + '" y2="' + y(0) + '" x1="' + m.l + '" x2="' + (W - m.r) + '" stroke="#94a3b8" stroke-dasharray="4 3"/>';
    }
    if (opts.line) {
      var d = x.domain();
      s += '<clipPath id="plot"><rect x="' + m.l + '" y="' + m.t + '" width="' + (W - m.l - m.r) + '" height="' + (H - m.t - m.b) + '"/></clipPath>' +
        '<line clip-path="url(#plot)" x1="' + x(d[0]) + '" y1="' + y(opts.line.a + opts.line.b * d[0]) + '" x2="' + x(d[1]) + '" y2="' + y(opts.line.a + opts.line.b * d[1]) + '" stroke="#1e3a5f" stroke-width="1.6"/>';
    }
    if (opts.connect) s += '<polyline fill="none" stroke="#1e3a5f" stroke-width="2" points="' + opts.points.map(function (p) { return x(p.x) + ',' + y(p.y); }).join(' ') + '"/>';
    var r = opts.points.length > 1500 ? 1.8 : 3.2;
    opts.points.forEach(function (p) {
      s += '<circle cx="' + x(p.x) + '" cy="' + y(p.y) + '" r="' + r + '" fill="' + (p.colour || '#2d5a8e') + '" fill-opacity="0.85" stroke="#475569" stroke-width="0.4"><title>' + esc(p.label || '') + ' (' + num(p.x) + ', ' + num(p.y) + ')</title></circle>';
    });
    s += '<text x="' + (m.l + W - m.r) / 2 + '" y="' + (H - 10) + '" text-anchor="middle" font-weight="600">' + esc(opts.xLabel) + '</text>' +
      '<text transform="translate(14,' + (m.t + H - m.b) / 2 + ') rotate(-90)" text-anchor="middle" font-weight="600">' + esc(opts.yLabel) + '</text></svg>';
    return s;
  }

  // ---------------------------------------------------------------- result display and export
  function tableHtml(t, limit) {
    var rows = limit ? t.rows.slice(0, limit) : t.rows;
    return (t.name ? '<h4>' + esc(t.name) + '</h4>' : '') + '<div class="bt-wrap"><table class="bt"><thead><tr>' +
      t.head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + r.map(function (c) { return '<td>' + esc(typeof c === 'number' ? num(c) : c) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></div>' + (limit && t.rows.length > limit ? '<p class="hint">First ' + limit + ' of ' + t.rows.length + ' rows. Export for the full table.</p>' : '');
  }

  function show(res) {
    result = res;
    var html = '<h3>' + esc(res.title) + '</h3>';
    (res.notes || []).forEach(function (n) { html += '<p class="bench-note">' + esc(n) + '</p>'; });
    if (res.layers && res.layers.length) {
      html += '<div class="btn-row">' + res.layers.map(function (l, i) { return '<button type="button" class="btn-plain" data-layer="' + i + '">' + esc(l.button) + '</button>'; }).join('') + '</div>';
    }
    (res.tables || []).forEach(function (t) { html += tableHtml(t, 200); });
    if (res.reading) html += '<p class="bench-reading">' + esc(res.reading) + '</p>';
    (res.charts || []).forEach(function (c, i) { html += '<figure class="bench-chart">' + c.svg + '<figcaption><button type="button" class="btn-plain secondary" data-chart="' + i + '">Save chart (SVG)</button></figcaption></figure>'; });
    if (res.areas) html += tableHtml({ name: 'Results by area', head: res.areas.head, rows: res.areas.rows }, 15);
    html += '<div class="btn-row bench-export"><button type="button" class="btn-plain secondary" data-save="xlsx">Excel</button>' +
      '<button type="button" class="btn-plain secondary" data-save="csv">CSV</button>' +
      '<button type="button" class="btn-plain secondary" data-save="tex">LaTeX tables</button>' +
      (res.areas && res.areas.features ? '<button type="button" class="btn-plain secondary" data-save="geojson" title="For GeoDa, QGIS, R or Python">GeoJSON</button>' : '') +
      (res.weights ? '<button type="button" class="btn-plain secondary" data-save="gal" title="Neighbour list readable by GeoDa and PySAL">Weights (GAL)</button>' : '') +
      '</div>';
    out.innerHTML = html;
  }

  function fileName(ext) { return (Studio.slug() + '-' + result.file).replace(/[^a-z0-9.-]+/gi, '-') + '.' + ext; }
  function saveText(text, ext, type) { Studio.download(new Blob([text], { type: type }), fileName(ext)); }
  function csvOf(t) { return d3.csvFormatRows([t.head].concat(t.rows).map(function (r) { return r.map(function (c) { return c == null || (typeof c === 'number' && !isFinite(c)) ? '' : Studio.csvSafe(c); }); })); }
  function texEscape(s) {
    var map = { '\\': '\\textbackslash{}', '&': '\\&', '%': '\\%', '$': '\\$', '#': '\\#', '_': '\\_', '{': '\\{', '}': '\\}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}', '<': '$<$', '>': '$>$', '–': '--', '’': "'", '²': '$^2$', '≤': '$\\le$', '−': '$-$' };
    return String(s).replace(/[\\&%$#_{}~^<>–’²≤−]/g, function (c) { return map[c]; });
  }
  function texOf(t) {
    return '\\begin{table}[ht]\n\\centering\n\\caption{' + texEscape((t.name ? t.name + ': ' : '') + result.title) + '}\n\\begin{tabular}{l' + new Array(t.head.length).join('r') + '}\n\\hline\n' +
      t.head.map(texEscape).join(' & ') + ' \\\\\n\\hline\n' +
      t.rows.map(function (r) { return r.map(function (c) { return texEscape(typeof c === 'number' ? num(c) : c); }).join(' & ') + ' \\\\'; }).join('\n') +
      '\n\\hline\n\\end{tabular}\n\\end{table}\n';
  }
  function save(kind) {
    if (!result) return;
    var areas = result.areas;
    if (kind === 'csv') {
      var t = areas || result.tables[0];
      saveText('\ufeff' + csvOf(t), 'csv', 'text/csv;charset=utf-8');
    } else if (kind === 'tex') {
      saveText((result.tables || []).map(texOf).join('\n'), 'tex', 'application/x-tex');
    } else if (kind === 'xlsx') {
      Studio.loadSheets().then(function () {
        var wb = window.XLSX.utils.book_new(), used = {};
        function add(name, rows) {
          var base = name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || 'Sheet', n = base, i = 2;
          while (used[n.toLowerCase()]) n = base + ' ' + (i++);
          used[n.toLowerCase()] = true;
          window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(rows.map(function (r) { return r.map(function (c) { return typeof c === 'number' && !isFinite(c) ? null : c; }); })), n);
        }
        (result.tables || []).forEach(function (t, i) { add(t.name || 'Table ' + (i + 1), [t.head].concat(t.rows)); });
        if (areas) add('Areas', [areas.head].concat(areas.rows));
        add('Settings', result.settings.concat((result.notes || []).map(function (n) { return ['Note', n]; })));
        var bytes = window.XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
        Studio.download(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName('xlsx'));
      });
    } else if (kind === 'geojson') {
      var fc = {
        type: 'FeatureCollection',
        features: areas.features.map(function (f, i) {
          var props = {};
          areas.head.forEach(function (h, c) { var v = areas.rows[i][c]; props[h] = typeof v === 'number' && !isFinite(v) ? null : v; });
          return { type: 'Feature', properties: props, geometry: f.geometry };
        })
      };
      saveText(JSON.stringify(fc), 'geojson', 'application/geo+json');
    } else if (kind === 'gal') {
      var w = result.weights, ids = w.features.map(function (f) { return f.id; });
      var lines = ['0 ' + ids.length + ' map area_id'];
      w.nb.forEach(function (list, i) { lines.push(ids[i] + ' ' + list.length); lines.push(list.map(function (j) { return ids[j]; }).join(' ')); });
      saveText(lines.join('\n') + '\n', 'gal', 'text/plain');
    }
  }

  // ---------------------------------------------------------------- tabs
  function noData(ctx) {
    if (ctx.columns.length) return false;
    form.innerHTML = '';
    out.innerHTML = '<p class="bench-note">Load or paste data first. Put area names in the first column and one or more numeric columns after it. A column called "year" turns on time comparisons.</p>';
    return true;
  }
  function permsForm() {
    return select('perms', 'Permutations', [['99', '99'], ['999', '999'], ['9999', '9999']], '999') + numberBox('seed', 'Random seed', 12345, 1);
  }
  function sigForm() {
    return select('alpha', 'Significance level', [['0.05', '0.05'], ['0.01', '0.01'], ['0.1', '0.10']], '0.05') +
      select('correction', 'Multiple-testing correction', [['none', 'None'], ['fdr', 'False discovery rate'], ['bonferroni', 'Bonferroni']], 'none');
  }
  var run = '<button type="submit" class="btn-plain">Run</button>';
  function defaultVar(ctx) { return ctx.columns.indexOf(ctx.mapColumn) !== -1 ? ctx.mapColumn : ctx.columns[ctx.columns.length - 1]; }

  var TABS = {
    // ------------------------------------------------ Moran's I and LISA
    auto: {
      label: "Moran's I and LISA",
      form: function (ctx) {
        return '<p class="hint">Do similar values sit next to each other, and where?</p>' +
          select('x', 'Variable', ctx.columns, defaultVar(ctx)) +
          select('y2', 'Neighbours’ variable (for bivariate)', [['', 'Same variable']].concat(ctx.columns.map(function (c) { return [c, c]; })), '') +
          weightsForm() + permsForm() + sigForm() +
          (ctx.periods.length > 1 ? '<label class="check"><input type="checkbox" name="allPeriods" value="1"' + ((memory.allPeriods || []).length ? ' checked' : '') + '> Also track Moran’s I over all periods</label>' : '') + run;
      },
      run: function (ctx) {
        var xn = get('x'), yn = get('y2'), spec = readSpec(), perms = +get('perms'), seed = +get('seed'), alpha = +get('alpha'), corr = get('correction');
        var data = gather(ctx, yn ? [[xn], [yn]] : [[xn]]);
        var w = buildW(data.features, spec);
        var feats = pick(data.features, w.keep), x = pick(data.x[0], w.keep), y = yn ? pick(data.x[1], w.keep) : null;
        var opts = { permutations: perms, seed: seed };
        var rows = [], global, notes = weightNotes(data, w);
        rows.push(['Areas analysed', feats.length]);
        rows.push(['Weights', w.label]);
        rows.push(['Neighbours per area (min / mean / max)', w.info.min + ' / ' + num(w.info.mean) + ' / ' + w.info.max]);
        if (y) {
          global = S.moranBivariate(x, y, w.W, opts);
          rows.push(['Bivariate Moran’s I', global.I], ['Permutation z', global.perm.z], ['Permutation pseudo p', pval(global.perm.p)]);
        } else {
          global = S.moran(x, w.W, opts);
          var g = S.geary(x, w.W, opts);
          rows.push(['Global Moran’s I', global.I], ['Expected I (no autocorrelation)', global.expected],
            ['z (normality)', global.zNormal], ['p (normality)', pval(global.pNormal)],
            ['z (randomisation)', global.zRandom], ['p (randomisation)', pval(global.pRandom)],
            ['Permutation z', global.perm.z], ['Permutation pseudo p', pval(global.perm.p)],
            ['Geary’s C (1 = none, below 1 = positive)', g.C], ['Geary’s C permutation p', pval(g.perm.p)]);
        }
        var local = S.localMoran(x, w.W, { permutations: perms, seed: seed, y: y });
        var sig = S.significance(local.p, alpha, corr);
        var cluster = local.quadrant.map(function (q, i) { return !q ? 'No neighbours' : sig.flags[i] ? QUAD[q] : 'Not significant'; });
        var counts = {};
        cluster.forEach(function (c) { counts[c] = (counts[c] || 0) + 1; });
        var colours = {};
        CLUSTERS.forEach(function (c) { colours[c[0]] = c[1]; });
        var sigLabels = local.p.map(function (p, i) { return isNaN(p) ? 'No neighbours' : !sig.flags[i] ? 'Not significant' : p <= 0.001 ? 'p ≤ 0.001' : p <= 0.01 ? 'p ≤ 0.01' : 'p ≤ ' + (p <= 0.05 ? '0.05' : '0.10'); });
        if (corr !== 'none') notes.push('Cut-off after correction: p ≤ ' + num(sig.threshold) + '.');
        if (corr !== 'none' && 1 / (perms + 1) > alpha / feats.length) notes.push('With ' + perms + ' permutations the smallest possible p is ' + num(1 / (perms + 1)) + ', which can be too coarse for this correction. Try 9999.');
        var name = y ? xn + ' vs neighbours’ ' + yn : xn;
        var zx = S.standardise(x), lagged = S.lag(w.W, S.standardise(y || x));
        var charts = [{
          name: 'moran-scatter',
          svg: chart({
            points: zx.map(function (v, i) {
              return { x: v, y: lagged[i], label: feats[i].properties.name, colour: sig.flags[i] ? colours[QUAD[local.quadrant[i]]] : '#cbd5e1' };
            }),
            line: { a: 0, b: global.I }, zeroLines: true, xLabel: xn + ' (standardised)', yLabel: 'Neighbours’ average of ' + (yn || xn)
          })
        }];
        var tables = [
          { name: 'Global statistics', head: ['Measure', 'Value'], rows: rows },
          { name: 'Local clusters', head: ['Cluster', 'Areas'], rows: CLUSTERS.filter(function (c) { return counts[c[0]]; }).map(function (c) { return [c[0], counts[c[0]]]; }) }
        ];
        if (!y && getChecked('allPeriods').length && ctx.periods.length > 1) {
          var trend = [], points = [];
          ctx.periods.forEach(function (per) {
            var d = gather(ctx, [[xn, per]]);
            try {
              var wp = buildW(d.features, spec), m = S.moran(pick(d.x[0], wp.keep), wp.W, opts);
              trend.push([per, wp.keep.length, m.I, m.perm.z, pval(m.perm.p)]);
              points.push({ x: isNaN(+per) ? points.length + 1 : +per, y: m.I, label: per });
            } catch (e) { trend.push([per, d.features.length, '–', '–', e.message]); }
          });
          tables.push({ name: 'Moran’s I by period', head: ['Period', 'Areas', 'I', 'z', 'pseudo p'], rows: trend });
          if (points.length > 1) charts.push({ name: 'moran-trend', svg: chart({ points: points, connect: true, xLabel: 'Period', yLabel: 'Moran’s I' }) });
        }
        var p = global.perm.p;
        var reading = p <= alpha
          ? (global.perm.z > 0 ? 'Positive spatial autocorrelation: neighbouring areas are more alike than a random arrangement would give.' : 'Negative spatial autocorrelation: neighbouring areas are more unlike than a random arrangement would give.')
          : 'No clear global spatial autocorrelation at this level. Local clusters can still exist.';
        show({
          title: (y ? 'Bivariate spatial association: ' : 'Spatial autocorrelation: ') + name, file: 'lisa', notes: notes, reading: reading, tables: tables, charts: charts,
          areas: areasTable(ctx, feats, y ? [xn, yn, 'local_I', 'pseudo_p', 'quadrant', 'cluster'] : [xn, 'neighbour_average', 'local_I', 'pseudo_p', 'quadrant', 'cluster'],
            [x, y || S.lag(w.W, x), local.I, local.p, local.quadrant, cluster]),
          weights: { features: feats, nb: w.nb },
          layers: [
            Object.assign({ button: 'Show LISA cluster map' }, layerFrom(feats, cluster, CLUSTERS.map(function (c) { return c[0]; }), colours, 'LISA clusters: ' + name)),
            Object.assign({ button: 'Show significance map' }, layerFrom(feats, sigLabels, ['p ≤ 0.001', 'p ≤ 0.01', 'p ≤ 0.05', 'p ≤ 0.10', 'Not significant', 'No neighbours'],
              { 'p ≤ 0.001': '#00441b', 'p ≤ 0.01': '#238b45', 'p ≤ 0.05': '#74c476', 'p ≤ 0.10': '#c7e9c0', 'Not significant': '#eeeeee', 'No neighbours': '#9ca3af' }, 'LISA significance: ' + name))
          ],
          settings: baseSettings(ctx, 'Moran / LISA').concat([['Variable', xn], ['Second variable', yn || 'none'], ['Weights', w.label], ['Island rule', spec.isolates],
            ['Permutations', perms], ['Seed', seed], ['Alpha', alpha], ['Correction', corr]])
        });
      }
    },

    // ------------------------------------------------ Getis-Ord
    hot: {
      label: 'Hot spots',
      form: function (ctx) {
        return '<p class="hint">Getis-Ord Gi*: where do high or low values concentrate? Each area counts in its own neighbourhood.</p>' +
          select('x', 'Variable', ctx.columns, defaultVar(ctx)) + weightsForm() +
          select('correction', 'Multiple-testing correction', [['none', 'None'], ['fdr', 'False discovery rate'], ['bonferroni', 'Bonferroni']], 'none') + run;
      },
      run: function (ctx) {
        var xn = get('x'), spec = readSpec(), corr = get('correction');
        if (spec.type === 'idw') spec.type = 'band';
        var data = gather(ctx, [[xn]]), w = buildW(data.features, spec);
        var feats = pick(data.features, w.keep), x = pick(data.x[0], w.keep);
        var g = S.getisOrd(x, w.nb);
        var flags = [0.01, 0.05, 0.1].map(function (a) { return S.significance(g.p, a, corr).flags; });
        var cat = g.z.map(function (z, i) {
          var level = flags[0][i] ? '99%' : flags[1][i] ? '95%' : flags[2][i] ? '90%' : '';
          return level ? (z > 0 ? 'Hot spot ' : 'Cold spot ') + level : 'Not significant';
        });
        var colours = { 'Hot spot 99%': '#b2182b', 'Hot spot 95%': '#ef8a62', 'Hot spot 90%': '#fddbc7', 'Not significant': '#eeeeee', 'Cold spot 90%': '#d1e5f0', 'Cold spot 95%': '#67a9cf', 'Cold spot 99%': '#2166ac' };
        var layer = layerFrom(feats, cat, Object.keys(colours), colours, 'Gi* hot spots: ' + xn);
        var notes = weightNotes(data, w);
        if (x.some(function (v) { return v < 0; })) notes.push('Gi* is meant for variables without negative values. Read these results with care.');
        show({
          title: 'Hot spot analysis: ' + xn, file: 'hotspots', notes: notes,
          tables: [{ name: 'Areas by class', head: ['Class', 'Areas'], rows: layer.order.map(function (c) { return [c, layer.counts[c]]; }) }],
          areas: areasTable(ctx, feats, [xn, 'gi_star_z', 'p', 'class'], [x, g.z, g.p, cat]),
          weights: { features: feats, nb: w.nb },
          layers: [Object.assign({ button: 'Show hot spot map' }, layer)],
          settings: baseSettings(ctx, 'Getis-Ord Gi*').concat([['Variable', xn], ['Weights', w.label.replace(', row-standardised', ', binary, self included')], ['Correction', corr]])
        });
      }
    },

    // ------------------------------------------------ inequality
    ineq: {
      label: 'Inequality',
      form: function (ctx) {
        var parents = [['', 'No groups']];
        if (ctx.level !== 'states') parents.push(['state', 'State']);
        if (ctx.features.some(function (f) { return f.properties.district; })) parents.push(['district', 'District']);
        return '<p class="hint">How unequally is a per-person or per-unit measure spread across areas?</p>' +
          select('x', 'Variable (e.g. income per capita)', ctx.columns, defaultVar(ctx)) +
          select('w', 'Weight areas by (e.g. population)', [['', 'Equal weights']].concat(ctx.columns.map(function (c) { return [c, c]; })), '') +
          select('group', 'Split Theil into within and between', parents, ctx.level !== 'states' ? 'state' : '') + run;
      },
      run: function (ctx) {
        var xn = get('x'), wn = get('w'), gn = get('group');
        var data = gather(ctx, wn ? [[xn], [wn]] : [[xn]]);
        var x = data.x[0], wt = wn ? data.x[1] : null;
        var m = S.inequality(x, wt), d = S.describe(x);
        var tables = [{
          name: 'Inequality measures', head: ['Measure', 'Value'], rows: [
            ['Areas', d.n], ['Mean (weighted)', m.mean], ['Gini coefficient', m.gini], ['Theil T', m.theilT], ['Theil L (mean log deviation)', m.theilL],
            ['Coefficient of variation', m.cv], ['Atkinson (0.5)', m.atkinson05], ['Atkinson (1)', m.atkinson1],
            ['90th / 10th percentile (unweighted)', m.p90p10], ['Maximum / minimum', m.maxMin], ['Herfindahl index of shares', m.hhi]
          ]
        }, { name: 'Summary statistics (unweighted)', head: ['Statistic', 'Value'], rows: [['Mean', d.mean], ['Std. deviation', d.sd], ['Minimum', d.min], ['25th percentile', d.p25], ['Median', d.median], ['75th percentile', d.p75], ['Maximum', d.max], ['Total', d.total]] }];
        if (gn) {
          var dec = S.theilDecomposition(x, data.features.map(function (f) { return f.properties[gn] || '(none)'; }), wt);
          tables.push({ name: 'Theil T decomposition', head: ['Part', 'Value', 'Share of total %'], rows: [['Between ' + gn + 's', dec.between, 100 * dec.between / dec.total], ['Within ' + gn + 's', dec.within, 100 * dec.within / dec.total], ['Total', dec.total, 100]] });
          tables.push({ name: 'By ' + gn, head: [gn, 'Areas', 'Mean', 'Income share', 'Theil T', 'Contribution'], rows: dec.groups.map(function (g) { return [g.group, g.n, g.mean, g.share, g.theil, g.contribution]; }) });
        }
        var charts = [];
        // Lorenz curve
        var order = x.map(function (_, i) { return i; }).sort(function (a, b) { return x[a] - x[b]; });
        var W = S.sum(wt || x.map(function () { return 1; })), total = m.mean * W, cw = 0, cv = 0, pts = [{ x: 0, y: 0, label: '' }];
        order.forEach(function (i) { var wi = wt ? wt[i] : 1; cw += wi; cv += wi * x[i]; pts.push({ x: cw / W, y: cv / total, label: data.features[i].properties.name }); });
        charts.push({ name: 'lorenz', svg: chart({ points: pts, connect: true, line: { a: 0, b: 1 }, xLabel: 'Cumulative share of ' + (wn || 'areas'), yLabel: 'Cumulative share of total' }) });
        if (ctx.periods.length > 1) {
          var trend = [];
          ctx.periods.forEach(function (per) {
            var dp = gather(ctx, wn ? [[xn, per], [wn, per]] : [[xn, per]]);
            try {
              var mp = S.inequality(dp.x[0], wn ? dp.x[1] : null), sc = S.sigmaConvergence(dp.x[0]);
              trend.push([per, dp.features.length, mp.gini, mp.theilT, mp.cv, sc ? sc.sdLog : NaN]);
            } catch (e) { trend.push([per, dp.features.length, NaN, NaN, NaN, NaN]); }
          });
          tables.push({ name: 'Over time (sigma convergence)', head: ['Period', 'Areas', 'Gini', 'Theil T', 'CV', 'SD of logs'], rows: trend });
        }
        show({
          title: 'Inequality: ' + xn, file: 'inequality', notes: weightNotes(data), tables: tables, charts: charts,
          areas: areasTable(ctx, data.features, wn ? [xn, wn] : [xn], wn ? [x, wt] : [x]),
          settings: baseSettings(ctx, 'Inequality').concat([['Variable', xn], ['Weight', wn || 'equal'], ['Groups', gn || 'none']])
        });
      }
    },

    // ------------------------------------------------ convergence
    conv: {
      label: 'Convergence',
      form: function (ctx) {
        var panel = ctx.periods.length > 1, first = panel ? ctx.periods[0] : '', last = panel ? ctx.periods[ctx.periods.length - 1] : '';
        var gap = +last - +first;
        return '<p class="hint">Beta convergence: do areas that start poorer grow faster?</p>' +
          select('x0', 'Initial level', ctx.columns, ctx.columns[0]) + (panel ? select('p0', 'Initial period', ctx.periods, first) : '') +
          select('x1', 'Final level', ctx.columns, ctx.columns[panel ? 0 : Math.min(1, ctx.columns.length - 1)]) + (panel ? select('p1', 'Final period', ctx.periods, last) : '') +
          numberBox('years', 'Years between them', gap > 0 && gap < 200 ? gap : 10) +
          checks('controls', 'Control variables at the start (conditional convergence)', ctx.columns) + weightsForm() +
          select('model', 'Spatial form', [['ols', 'OLS with spatial diagnostics'], ['lag', 'Spatial lag'], ['error', 'Spatial error']], 'ols') + run;
      },
      run: function (ctx) {
        var x0 = get('x0'), x1 = get('x1'), p0 = get('p0') || undefined, p1 = get('p1') || undefined, years = +get('years'), controls = getChecked('controls'), spec = readSpec(), model = get('model');
        if (x0 === x1 && p0 === p1) throw new Error('Choose two different variables or periods for the initial and final levels.');
        var data = gather(ctx, [[x0, p0], [x1, p1]].concat(controls.map(function (c) { return [c, p0]; })));
        var w = buildW(data.features, spec);
        var feats = pick(data.features, w.keep), cols = data.x.map(function (c) { return pick(c, w.keep); });
        var res = S.betaConvergence(cols[0], cols[1], years, cols.slice(2), controls);
        var names = ['ln(initial level)'].concat(controls), xs = [res.start].concat(cols.slice(2));
        var sig0 = S.sigmaConvergence(cols[0]), sig1 = S.sigmaConvergence(cols[1]);
        var made = regressionTables(model, res.growth, xs, names, w.W);
        var beta = made.main.coef.filter(function (c) { return c.name === 'ln(initial level)'; })[0];
        var inside = 1 + beta.b * years, speed = inside > 0 ? -Math.log(inside) / years : NaN;
        made.tables.push({ name: 'Convergence', head: ['Measure', 'Value'], rows: [
          ['Beta on initial level', beta.b], ['p-value', pval(beta.p)], ['Speed of convergence per year', speed], ['Half-life in years', speed > 0 ? Math.LN2 / speed : NaN],
          ['SD of logs, initial', sig0.sdLog], ['SD of logs, final', sig1.sdLog], ['Sigma convergence', sig1.sdLog < sig0.sdLog ? 'Dispersion fell' : 'Dispersion did not fall']
        ] });
        show({
          title: 'Convergence: ' + x0 + (p0 ? ' ' + p0 : '') + ' to ' + x1 + (p1 ? ' ' + p1 : ''), file: 'convergence', notes: weightNotes(data, w).concat(made.notes), tables: made.tables,
          reading: beta.b < 0 && beta.p < 0.05 ? 'Areas that started lower grew faster on average (beta convergence).' : beta.b > 0 && beta.p < 0.05 ? 'Areas that started higher grew faster on average (divergence).' : 'No clear link between the starting level and later growth.',
          charts: [{ name: 'convergence', svg: chart({
            points: res.start.map(function (v, i) { return { x: v, y: res.growth[i], label: feats[i].properties.name }; }),
            line: controls.length || model !== 'ols' ? null : { a: res.fit.coef[0].b, b: res.beta }, xLabel: 'ln(initial level)', yLabel: 'Average annual log growth'
          }) }],
          areas: areasTable(ctx, feats, ['initial', 'final', 'annual_log_growth', 'residual'], [cols[0], cols[1], res.growth, made.main.residuals]),
          weights: { features: feats, nb: w.nb },
          settings: baseSettings(ctx, 'Convergence').concat([['Initial', x0 + ' ' + (p0 || '')], ['Final', x1 + ' ' + (p1 || '')], ['Years', years], ['Controls', controls.join('; ') || 'none'], ['Model', model], ['Weights', w.label]])
        });
      }
    },

    // ------------------------------------------------ regression
    reg: {
      label: 'Spatial regression',
      form: function (ctx) {
        return '<p class="hint">Start with OLS. If the LM tests are significant, try the lag or error model they point to.</p>' +
          select('dep', 'Dependent variable', ctx.columns, defaultVar(ctx)) + checks('xs', 'Explanatory variables', ctx.columns) + weightsForm() +
          select('model', 'Model', [['ols', 'OLS with spatial diagnostics'], ['slx', 'SLX (adds neighbours’ X)'], ['lag', 'Spatial lag (2SLS)'], ['error', 'Spatial error (GM)']], 'ols') + run;
      },
      run: function (ctx) {
        var yn = get('dep'), xs = getChecked('xs').filter(function (v) { return v !== yn; }), spec = readSpec(), model = get('model');
        if (!xs.length) throw new Error('Tick at least one explanatory variable other than the dependent one.');
        var data = gather(ctx, [[yn]].concat(xs.map(function (v) { return [v]; })));
        var w = buildW(data.features, spec);
        var feats = pick(data.features, w.keep), cols = data.x.map(function (c) { return pick(c, w.keep); });
        var made = regressionTables(model, cols[0], cols.slice(1), xs, w.W);
        var resid = made.main.residuals;
        var sd = Math.sqrt(S.sum(resid.map(function (e) { return e * e; })) / resid.length);
        var cat = resid.map(function (e) { var z = e / sd; return z > 2 ? 'Above +2 SD' : z > 1 ? '+1 to +2 SD' : z >= -1 ? 'Within 1 SD' : z >= -2 ? '-2 to -1 SD' : 'Below -2 SD'; });
        var colours = { 'Above +2 SD': '#b2182b', '+1 to +2 SD': '#ef8a62', 'Within 1 SD': '#f7f7f7', '-2 to -1 SD': '#67a9cf', 'Below -2 SD': '#2166ac' };
        show({
          title: made.label + ': ' + yn, file: 'regression', notes: weightNotes(data, w).concat(made.notes), tables: made.tables,
          reading: 'Stars: * p<0.10, ** p<0.05, *** p<0.01. These are associations; they do not by themselves show cause.',
          charts: [{ name: 'fitted', svg: chart({ points: made.main.fitted.map(function (v, i) { return { x: v, y: resid[i], label: feats[i].properties.name }; }), zeroLines: true, xLabel: 'Fitted value', yLabel: 'Residual' }) }],
          areas: areasTable(ctx, feats, [yn].concat(xs, ['fitted', 'residual']), cols.concat([made.main.fitted, resid])),
          weights: { features: feats, nb: w.nb },
          layers: [Object.assign({ button: 'Show residual map' }, layerFrom(feats, cat, Object.keys(colours), colours, 'Residuals: ' + yn))],
          settings: baseSettings(ctx, made.label).concat([['Dependent', yn], ['Explanatory', xs.join('; ')], ['Weights', w.label]])
        });
      }
    },

    // ------------------------------------------------ derived variables
    vars: {
      label: 'New variables',
      form: function (ctx) {
        var ops = [['ratio', 'A ÷ B × k (per capita, share, density)'], ['lq', 'Location quotient: A = sector, B = total'], ['growth', '% change from A to B'], ['cagr', 'Annual growth % from A to B over k years'],
          ['sum', 'A + B'], ['diff', 'A − B'], ['log', 'Natural log of A'], ['z', 'z-score of A'], ['share', 'A as % of the selected total'], ['rank', 'Rank of A (1 = highest)']];
        var per = ctx.periods.length > 1 ? [['', 'Current period']].concat(ctx.periods.map(function (p) { return [p, p]; })) : null;
        return '<p class="hint">Build a variable, then use it on the map or in any analysis.</p>' +
          select('op', 'Calculation', ops, 'ratio') + select('a', 'A', ctx.columns, ctx.columns[0]) + (per ? select('perA', 'Period for A', per, '') : '') +
          select('b', 'B (if needed)', ctx.columns, ctx.columns[Math.min(1, ctx.columns.length - 1)]) + (per ? select('perB', 'Period for B', per, '') : '') +
          numberBox('kk', 'k (multiplier, or years)', 1) +
          field('Name', '<input type="text" name="newName" value="' + esc(memory.newName || '') + '" placeholder="e.g. Literacy rate">') +
          '<button type="submit" class="btn-plain">Create</button>';
      },
      run: function (ctx) {
        var op = get('op'), a = get('a'), b = get('b'), name = get('newName').trim();
        var needsB = ['ratio', 'lq', 'growth', 'cagr', 'sum', 'diff'].indexOf(op) !== -1;
        if (!name) throw new Error('Give the new variable a name.');
        if (name === a || (needsB && name === b) || name === Studio.MAP_VALUES || (ctx.columns.indexOf(name) !== -1 && ctx.derived.indexOf(name) === -1)) throw new Error('That name is already used. Pick another.');
        if (a === Studio.MAP_VALUES || (needsB && b === Studio.MAP_VALUES)) throw new Error('Build variables from your data columns, not from "' + Studio.MAP_VALUES + '".');
        Studio.addDerived({ name: name, op: op, a: a, b: needsB ? b : '', k: +get('kk') || 1, perA: get('perA'), perB: get('perB') });
        memory.newName = '';
        render();
        listVariables(name);
      },
      after: function () { listVariables(); }
    }
  };

  // Shared by the regression and convergence tabs.
  function regressionTables(model, y, xs, names, W) {
    function coefTable(name, coef, robust) {
      return {
        name: name, head: ['Variable', 'Coefficient', 'Std. error', 't / z', 'p', 'Sig.'].concat(robust ? ['Robust SE', 'Robust p'] : []),
        rows: coef.map(function (c) { return [c.name, c.b, c.se, c.t, pval(c.p), stars(c.p)].concat(robust ? [c.robustSe, pval(c.robustP)] : []); })
      };
    }
    var tables = [], notes = [], main, label;
    if (model === 'lag') {
      label = 'Spatial lag model';
      main = S.spatialLag2SLS(y, xs, W, names, 1);
      tables.push(coefTable('Spatial lag (spatial 2SLS)', main.coef));
      if (Math.abs(main.rho) >= 1) notes.push('The estimated rho is ' + num(main.rho) + ', outside the valid range of -1 to 1. Do not use this model; the specification or the weights are likely wrong.');
      tables.push({ name: 'Fit', head: ['Measure', 'Value'], rows: [['Observations', main.n], ['Pseudo R²', main.pseudoR2], ['Residual variance', main.sigma2]] });
      if (main.impacts) tables.push({ name: 'Average effects', head: ['Variable', 'Direct', 'Indirect (spillover)', 'Total'], rows: main.impacts.map(function (i) { return [i.name, i.direct, i.indirect, i.total]; }) });
    } else if (model === 'error') {
      label = 'Spatial error model';
      main = S.spatialErrorGM(y, xs, W, names);
      tables.push(coefTable('Spatial error (generalised moments)', main.coef));
      tables.push({ name: 'Fit', head: ['Measure', 'Value'], rows: [['Observations', main.n], ['lambda (error autocorrelation)', main.lambda], ['Filtered residual variance', main.sigma2]] });
    } else {
      var useX = xs, useNames = names;
      if (model === 'slx') {
        useX = xs.concat(xs.map(function (c) { return S.lag(W, c); }));
        useNames = names.concat(names.map(function (n) { return 'W ' + n; }));
      }
      label = model === 'slx' ? 'SLX model' : 'OLS regression';
      main = S.ols(y, useX, useNames);
      tables.push(coefTable(label, main.coef, true));
      tables.push({ name: 'Fit', head: ['Measure', 'Value'], rows: [['Observations', main.n], ['R²', main.r2], ['Adjusted R²', main.adjR2], ['F statistic', main.F], ['p (F)', pval(main.pF)], ['Log likelihood', main.loglik], ['AIC', main.aic]] });
      var diag = S.spatialDiagnostics(main, y, W);
      tables.push({ name: 'Spatial diagnostics', head: ['Test', 'Statistic', 'p'], rows: [['Moran’s I of residuals (z = ' + num(diag.moran.z) + ')', diag.moran.I, pval(diag.moran.p)]].concat(diag.tests.map(function (t) { return [t.name, t.stat, pval(t.p)]; })) });
    }
    return { tables: tables, main: main, label: label, notes: notes };
  }

  function listVariables(just) {
    var ctx = Studio.context();
    var html = just ? '<p class="bench-note">Created “' + esc(just) + '”.</p>' : '';
    html += '<h3>Variables</h3><div class="bt-wrap"><table class="bt"><thead><tr><th>Name</th><th>Areas</th><th>Mean</th><th>Min</th><th>Max</th><th></th></tr></thead><tbody>';
    ctx.columns.forEach(function (name) {
      var v = Object.values(Studio.column(name));
      var d = v.length ? S.describe(v) : null;
      html += '<tr><td>' + esc(name) + '</td><td>' + v.length + '</td><td>' + (d ? num(d.mean) : '–') + '</td><td>' + (d ? num(d.min) : '–') + '</td><td>' + (d ? num(d.max) : '–') + '</td><td class="bt-actions">' +
        '<button type="button" class="btn-plain secondary" data-use="' + esc(name) + '">Map it</button>' +
        (ctx.derived.indexOf(name) !== -1 ? '<button type="button" class="btn-plain secondary" data-remove="' + esc(name) + '">Remove</button>' : '') + '</td></tr>';
    });
    out.innerHTML = html + '</tbody></table></div>';
  }

  // ---------------------------------------------------------------- wiring
  function render() {
    var ctx = Studio.context();
    document.getElementById('benchScope').textContent = ctx.regionLabel + ' · ' + ctx.features.length + ' ' + ctx.levelLabel + (ctx.period ? ' · period ' + ctx.period : '') + '. Change these in the Region and Data panels.';
    tabsEl.innerHTML = Object.keys(TABS).map(function (k) { return '<button type="button" role="tab" aria-selected="' + (k === tab) + '" data-tab="' + k + '">' + esc(TABS[k].label) + '</button>'; }).join('');
    result = null;
    out.innerHTML = '';
    if (noData(ctx)) return;
    form.innerHTML = TABS[tab].form(ctx);
    if (TABS[tab].after) TABS[tab].after();
  }

  openBtn.addEventListener('click', function () { render(); bench.showModal(); });
  document.getElementById('benchClose').addEventListener('click', function () { remember(); bench.close(); });
  tabsEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-tab]');
    if (!b) return;
    remember(); tab = b.dataset.tab; render();
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    remember();
    out.innerHTML = '<p class="bench-note">Working…</p>';
    // let the message paint before a long permutation run
    setTimeout(function () {
      try { TABS[tab].run(Studio.context()); out.scrollTop = 0; }
      catch (err) { result = null; out.innerHTML = '<p class="bench-error">' + esc(err.message) + '</p>'; if (window.console) console.warn(err); }
    }, 30);
  });
  out.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.layer != null && result) { remember(); bench.close(); Studio.showLayer(result.layers[+b.dataset.layer]); }
    else if (b.dataset.save) save(b.dataset.save);
    else if (b.dataset.chart != null && result) { var c = result.charts[+b.dataset.chart]; Studio.download(new Blob([c.svg], { type: 'image/svg+xml' }), fileName(c.name + '.svg')); }
    else if (b.dataset.use) { remember(); bench.close(); Studio.useColumn(b.dataset.use); }
    else if (b.dataset.remove) { Studio.removeDerived(b.dataset.remove); render(); }
  });
}());
