/* India Map Studio: spatial statistics and regional-economics measures.
   Pure functions, no DOM. Used by the page (window.IGDStats) and the Node tests (module.exports). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IGDStats = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------------------------------------------------------------- basics
  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function mean(a) { return sum(a) / a.length; }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function centred(a) { var m = mean(a); return a.map(function (v) { return v - m; }); }
  function isConstant(a) { for (var i = 1; i < a.length; i++) if (a[i] !== a[0]) return false; return true; }
  function needVariation(a) { if (a.length < 3) throw new Error('Need at least 3 areas with data.'); if (isConstant(a)) throw new Error('Every area has the same value, so there is no variation to analyse.'); }

  // Seeded generator (mulberry32) so permutation results can be reproduced.
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------- distributions
  function logGamma(x) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    var y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t);
    var s = 1.000000000190015;
    for (var j = 0; j < 6; j++) s += c[j] / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  }
  function betaCF(a, b, x) {
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, FPMIN = 1e-300;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d; var h = d;
    for (var m = 1; m <= 300; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-14) break;
    }
    return h;
  }
  function incBeta(a, b, x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betaCF(a, b, x) / a : 1 - bt * betaCF(b, a, 1 - x) / b;
  }
  function tTwoSided(t, df) { return incBeta(df / 2, 0.5, df / (df + t * t)); }
  function fUpper(f, d1, d2) { return f <= 0 ? 1 : incBeta(d2 / 2, d1 / 2, d2 / (d2 + d1 * f)); }
  function erfc(x) {
    var z = Math.abs(x), t = 1 / (1 + 0.5 * z);
    var r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 +
      t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? r : 2 - r;
  }
  function normalTwoSided(z) { return Math.min(1, erfc(Math.abs(z) / Math.SQRT2)); }
  function chi1Upper(x) { return x <= 0 ? 1 : normalTwoSided(Math.sqrt(x)); }

  // ---------------------------------------------------------------- spatial weights
  function haversine(a, b) {
    var R = 6371.0088, p = Math.PI / 180;
    var s1 = Math.sin((b[1] - a[1]) * p / 2), s2 = Math.sin((b[0] - a[0]) * p / 2);
    var h = s1 * s1 + Math.cos(a[1] * p) * Math.cos(b[1] * p) * s2 * s2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function ringsOf(g) {
    if (!g) return [];
    if (g.type === 'Polygon') return g.coordinates;
    if (g.type === 'MultiPolygon') return [].concat.apply([], g.coordinates);
    return [];
  }
  // queen: areas share at least one boundary point; rook: at least one boundary segment.
  function contiguity(geometries, kind) {
    var owners = new Map(), n = geometries.length;
    geometries.forEach(function (g, i) {
      ringsOf(g).forEach(function (ring) {
        for (var k = 0; k < ring.length - 1; k++) {
          var a = ring[k][0] + ',' + ring[k][1], key = a;
          if (kind === 'rook') {
            var b = ring[k + 1][0] + ',' + ring[k + 1][1];
            if (a === b) continue;
            key = a < b ? a + '|' + b : b + '|' + a;
          }
          var list = owners.get(key);
          if (!list) owners.set(key, [i]);
          else if (list[list.length - 1] !== i && list.indexOf(i) === -1) list.push(i);
        }
      });
    });
    var sets = [];
    for (var i = 0; i < n; i++) sets.push(new Set());
    owners.forEach(function (list) {
      for (var a = 0; a < list.length; a++) for (var b = 0; b < list.length; b++) if (a !== b) sets[list[a]].add(list[b]);
    });
    return sets.map(function (s) { return Array.from(s).sort(function (a, b) { return a - b; }); });
  }
  function higherOrder(nb, order) {
    return nb.map(function (_, i) {
      var seen = new Set([i]), front = [i];
      for (var d = 0; d < order; d++) {
        var next = [];
        front.forEach(function (u) { nb[u].forEach(function (v) { if (!seen.has(v)) { seen.add(v); next.push(v); } }); });
        front = next;
      }
      seen.delete(i);
      return Array.from(seen).sort(function (a, b) { return a - b; });
    });
  }
  function nearest(points, i, k) {
    var best = [];
    for (var j = 0; j < points.length; j++) {
      if (j === i) continue;
      var d = haversine(points[i], points[j]);
      if (best.length < k || d < best[best.length - 1].d) {
        var at = best.length;
        while (at > 0 && best[at - 1].d > d) at--;
        best.splice(at, 0, { j: j, d: d });
        if (best.length > k) best.pop();
      }
    }
    return best;
  }
  function knn(points, k) {
    k = Math.max(1, Math.min(k, points.length - 1));
    return points.map(function (_, i) { return nearest(points, i, k).map(function (o) { return o.j; }); });
  }
  function distanceBand(points, km) {
    var nb = points.map(function () { return []; });
    for (var i = 0; i < points.length; i++) for (var j = i + 1; j < points.length; j++) {
      if (haversine(points[i], points[j]) <= km) { nb[i].push(j); nb[j].push(i); }
    }
    return nb;
  }
  function minBandKm(points) {
    return points.reduce(function (m, _, i) { var o = nearest(points, i, 1)[0]; return o ? Math.max(m, o.d) : m; }, 0);
  }
  // Join each area without neighbours to its closest area (both directions).
  function connectIsolates(nb, points) {
    var out = nb.map(function (l) { return l.slice(); });
    nb.forEach(function (l, i) {
      if (l.length) return;
      var o = nearest(points, i, 1)[0];
      if (!o) return;
      if (out[i].indexOf(o.j) === -1) out[i].push(o.j);
      if (out[o.j].indexOf(i) === -1) out[o.j].push(i);
    });
    return out;
  }
  // { n, nb, w } from neighbour lists. `values` (optional) gives raw weights; `rowStd` divides each row by its sum.
  function makeWeights(nb, rowStd, values) {
    var w = nb.map(function (list, i) {
      var raw = values ? values[i] : list.map(function () { return 1; });
      if (!rowStd) return raw.slice();
      var s = sum(raw);
      return raw.map(function (v) { return s ? v / s : 0; });
    });
    return { n: nb.length, nb: nb, w: w };
  }
  function inverseDistance(points, nb, power) {
    return nb.map(function (list, i) { return list.map(function (j) { return 1 / Math.pow(Math.max(haversine(points[i], points[j]), 1), power); }); });
  }
  function lag(W, x) {
    return W.nb.map(function (list, i) { var s = 0; for (var k = 0; k < list.length; k++) s += W.w[i][k] * x[list[k]]; return s; });
  }
  function lagTranspose(W, x) {
    var out = new Array(W.n).fill(0);
    W.nb.forEach(function (list, i) { for (var k = 0; k < list.length; k++) out[list[k]] += W.w[i][k] * x[i]; });
    return out;
  }
  function weightSums(W) {
    var maps = W.nb.map(function (list, i) { var m = new Map(); list.forEach(function (j, k) { m.set(j, W.w[i][k]); }); return m; });
    var S0 = 0, S1 = 0, row = new Array(W.n).fill(0), col = new Array(W.n).fill(0), trWW = 0, trWtW = 0;
    W.nb.forEach(function (list, i) {
      list.forEach(function (j, k) {
        var a = W.w[i][k], b = maps[j].get(i) || 0;
        S0 += a; row[i] += a; col[j] += a;
        trWW += a * b; trWtW += a * a;
        // S1 = 1/2 sum over all ordered pairs of (w_ij + w_ji)^2 = sum w_ij^2 + sum w_ij w_ji
        S1 += a * a + a * b;
      });
    });
    var S2 = 0;
    for (var i = 0; i < W.n; i++) S2 += (row[i] + col[i]) * (row[i] + col[i]);
    return { S0: S0, S1: S1, S2: S2, trWW: trWW, trWtW: trWtW };
  }
  function weightSummary(W) {
    var counts = W.nb.map(function (l) { return l.length; });
    return {
      n: W.n, min: Math.min.apply(null, counts), max: Math.max.apply(null, counts), mean: mean(counts),
      isolates: counts.filter(function (c) { return !c; }).length
    };
  }

  // ---------------------------------------------------------------- global autocorrelation
  function shuffle(a, random) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  // Folded pseudo p-value: share of permutations at least as extreme in the observed direction.
  function pseudoP(larger, perms) { if (perms - larger < larger) larger = perms - larger; return (larger + 1) / (perms + 1); }
  function simSummary(sims, observed) {
    var m = mean(sims), sd = Math.sqrt(sims.reduce(function (s, v) { return s + (v - m) * (v - m); }, 0) / sims.length);
    var larger = sims.filter(function (v) { return v >= observed - 1e-12; }).length;
    return { mean: m, sd: sd, z: sd ? (observed - m) / sd : NaN, p: pseudoP(larger, sims.length), sims: sims };
  }

  function moran(x, W, opts) {
    opts = opts || {};
    needVariation(x);
    var n = x.length, z = centred(x), zz = dot(z, z), s = weightSums(W);
    if (!s.S0) throw new Error('No area has any neighbour, so spatial statistics cannot be computed.');
    var stat = function (v) { return (n / s.S0) * dot(v, lag(W, v)) / zz; };
    var I = stat(z), EI = -1 / (n - 1);
    var S02 = s.S0 * s.S0, n2 = n * n;
    var varNorm = (n2 * s.S1 - n * s.S2 + 3 * S02) / (S02 * (n2 - 1)) - EI * EI;
    var m2 = zz / n, m4 = z.reduce(function (a, v) { return a + v * v * v * v; }, 0) / n, b2 = m4 / (m2 * m2);
    var varRand = (n * ((n2 - 3 * n + 3) * s.S1 - n * s.S2 + 3 * S02) - b2 * ((n2 - n) * s.S1 - 2 * n * s.S2 + 6 * S02)) /
      ((n - 1) * (n - 2) * (n - 3) * S02) - EI * EI;
    var out = {
      I: I, expected: EI,
      varianceNormal: varNorm, zNormal: (I - EI) / Math.sqrt(varNorm),
      varianceRandom: varRand, zRandom: n > 3 ? (I - EI) / Math.sqrt(varRand) : NaN,
      z: z, lag: lag(W, z)
    };
    out.pNormal = normalTwoSided(out.zNormal);
    out.pRandom = normalTwoSided(out.zRandom);
    var perms = opts.permutations || 0;
    if (perms) {
      var random = rng(opts.seed), v = z.slice(), sims = [];
      for (var r = 0; r < perms; r++) sims.push(stat(shuffle(v, random)));
      out.perm = simSummary(sims, I);
    }
    return out;
  }

  function geary(x, W, opts) {
    opts = opts || {};
    needVariation(x);
    var n = x.length, z = centred(x), zz = dot(z, z), s = weightSums(W);
    function stat(v) {
      var t = 0;
      W.nb.forEach(function (list, i) { for (var k = 0; k < list.length; k++) { var d = v[i] - v[list[k]]; t += W.w[i][k] * d * d; } });
      return ((n - 1) * t) / (2 * s.S0 * zz);
    }
    var C = stat(x), out = { C: C, expected: 1 };
    var variance = ((2 * s.S1 + s.S2) * (n - 1) - 4 * s.S0 * s.S0) / (2 * (n + 1) * s.S0 * s.S0);
    out.zNormal = (C - 1) / Math.sqrt(variance);
    out.pNormal = normalTwoSided(out.zNormal);
    if (opts.permutations) {
      var random = rng(opts.seed), v = x.slice(), sims = [];
      for (var r = 0; r < opts.permutations; r++) sims.push(stat(shuffle(v, random)));
      out.perm = simSummary(sims, C);
    }
    return out;
  }

  // Bivariate Moran: association of x in an area with y in its neighbours.
  function moranBivariate(x, y, W, opts) {
    opts = opts || {};
    needVariation(x); needVariation(y);
    var n = x.length, s = weightSums(W);
    var zx = standardise(x), zy = standardise(y), zz = dot(zx, zx);
    var stat = function (v) { return (n / s.S0) * dot(zx, lag(W, v)) / zz; };
    var I = stat(zy), out = { I: I, z: zx, lag: lag(W, zy) };
    if (opts.permutations) {
      var random = rng(opts.seed), v = zy.slice(), sims = [];
      for (var r = 0; r < opts.permutations; r++) sims.push(stat(shuffle(v, random)));
      out.perm = simSummary(sims, I);
    }
    return out;
  }

  // ---------------------------------------------------------------- local statistics
  // Anselin's local Moran with conditional permutation. Pass y for the bivariate version.
  function localMoran(x, W, opts) {
    opts = opts || {};
    needVariation(x);
    var n = x.length, y = opts.y;
    var z = centred(x), m2 = dot(z, z) / n;
    var zOther = z, scale = m2;
    if (y) {
      needVariation(y);
      z = standardise(x); zOther = standardise(y); scale = 1;
    }
    var lg = lag(W, zOther);
    var I = z.map(function (v, i) { return v * lg[i] / scale; });
    var perms = opts.permutations || 999, random = rng(opts.seed);
    var pool = new Int32Array(n - 1);
    var p = I.map(function (obs, i) {
      var k = W.nb[i].length;
      if (!k) return NaN;
      for (var a = 0, b = 0; a < n; a++) if (a !== i) pool[b++] = a;
      var larger = 0;
      for (var r = 0; r < perms; r++) {
        var s = 0;
        for (var d = 0; d < k; d++) {                       // partial shuffle: k draws without replacement
          var pick = d + Math.floor(random() * (n - 1 - d));
          var t = pool[d]; pool[d] = pool[pick]; pool[pick] = t;
          s += W.w[i][d] * zOther[pool[d]];
        }
        if (z[i] * s / scale >= obs - 1e-12) larger++;
      }
      return pseudoP(larger, perms);
    });
    var quadrant = z.map(function (v, i) {
      if (!W.nb[i].length) return '';
      return (v > 0 ? 'H' : 'L') + (lg[i] > 0 ? 'H' : 'L');
    });
    return { I: I, p: p, quadrant: quadrant, z: z, lag: lg, permutations: perms };
  }

  // Which p-values count as significant: 'none', 'fdr' (Benjamini-Hochberg) or 'bonferroni'.
  function significance(p, alpha, method) {
    var valid = p.filter(function (v) { return !isNaN(v); }).sort(function (a, b) { return a - b; });
    var cut = alpha, m = valid.length;
    if (method === 'bonferroni') cut = alpha / m;
    else if (method === 'fdr') {
      cut = -1;
      for (var i = 0; i < m; i++) if (valid[i] <= alpha * (i + 1) / m) cut = valid[i];
    }
    return { threshold: cut < 0 ? 0 : cut, flags: p.map(function (v) { return !isNaN(v) && cut >= 0 && v <= cut; }) };
  }

  // Getis-Ord Gi* (binary weights, the area itself included). Returns z-scores and two-sided p.
  function getisOrd(x, nb) {
    needVariation(x);
    var n = x.length, xbar = mean(x), S = Math.sqrt(dot(x, x) / n - xbar * xbar);
    var z = x.map(function (v, i) {
      var k = nb[i].length + 1, s = v;
      nb[i].forEach(function (j) { s += x[j]; });
      var den = S * Math.sqrt((n * k - k * k) / (n - 1));
      return den ? (s - xbar * k) / den : NaN;
    });
    return { z: z, p: z.map(function (v) { return isNaN(v) ? NaN : normalTwoSided(v); }) };
  }

  // ---------------------------------------------------------------- inequality and concentration
  function standardise(x) {
    var z = centred(x), sd = Math.sqrt(dot(z, z) / z.length);
    return z.map(function (v) { return sd ? v / sd : 0; });
  }
  function quantile(sorted, q) {
    var h = (sorted.length - 1) * q, lo = Math.floor(h);
    return lo + 1 < sorted.length ? sorted[lo] + (h - lo) * (sorted[lo + 1] - sorted[lo]) : sorted[lo];
  }
  function describe(x) {
    var s = x.slice().sort(function (a, b) { return a - b; }), m = mean(x), n = x.length;
    var sd = n > 1 ? Math.sqrt(x.reduce(function (a, v) { return a + (v - m) * (v - m); }, 0) / (n - 1)) : 0;
    return { n: n, mean: m, sd: sd, min: s[0], p25: quantile(s, 0.25), median: quantile(s, 0.5), p75: quantile(s, 0.75), max: s[n - 1], total: sum(x) };
  }
  function inequality(x, weights) {
    if (x.length < 2) throw new Error('Need at least 2 areas with data.');
    var w = weights || x.map(function () { return 1; });
    var W = sum(w), mu = dot(x, w) / W;
    if (x.some(function (v) { return v < 0; })) throw new Error('Inequality measures need values that are zero or above.');
    if (!(mu > 0)) throw new Error('Inequality measures need a positive mean.');
    var order = x.map(function (_, i) { return i; }).sort(function (a, b) { return x[a] - x[b]; });
    var cum = 0, area = 0, total = mu * W;
    order.forEach(function (i) { var next = cum + w[i] * x[i]; area += (w[i] / W) * (cum + next) / total; cum = next; });
    var positive = x.every(function (v) { return v > 0; });
    var T = 0, L = 0, v2 = 0, half = 0;
    x.forEach(function (v, i) {
      var p = w[i] / W, r = v / mu;
      if (r > 0) T += p * r * Math.log(r);
      if (positive) L += p * Math.log(1 / r);
      v2 += p * (r - 1) * (r - 1);
      half += p * Math.sqrt(r);
    });
    var shares = x.map(function (v, i) { return v * w[i] / total; });
    var sorted = x.slice().sort(function (a, b) { return a - b; });
    return {
      gini: 1 - area, theilT: T, theilL: positive ? L : NaN, cv: Math.sqrt(v2),
      atkinson05: 1 - half * half, atkinson1: positive ? 1 - Math.exp(-L) : NaN,
      p90p10: quantile(sorted, 0.1) > 0 ? quantile(sorted, 0.9) / quantile(sorted, 0.1) : NaN,
      maxMin: sorted[0] > 0 ? sorted[sorted.length - 1] / sorted[0] : NaN,
      hhi: dot(shares, shares), mean: mu
    };
  }
  // Theil T split into between-group and within-group parts.
  function theilDecomposition(x, groups, weights) {
    var w = weights || x.map(function () { return 1; });
    var overall = inequality(x, w), W = sum(w), mu = overall.mean;
    var by = {};
    x.forEach(function (v, i) { (by[groups[i]] = by[groups[i]] || []).push(i); });
    var between = 0, within = 0;
    var rows = Object.keys(by).sort().map(function (g) {
      var idx = by[g], wg = sum(idx.map(function (i) { return w[i]; }));
      var mg = sum(idx.map(function (i) { return w[i] * x[i]; })) / wg;
      var share = (wg / W) * (mg / mu), tg = 0;
      if (mg > 0) idx.forEach(function (i) { var r = x[i] / mg; if (r > 0) tg += (w[i] / wg) * r * Math.log(r); });
      if (mg > 0) between += share * Math.log(mg / mu);
      within += share * tg;
      return { group: g, n: idx.length, mean: mg, share: share, theil: tg, contribution: share * tg };
    });
    return { total: overall.theilT, between: between, within: within, groups: rows };
  }
  // Location quotient: (part_i / total_i) divided by (sum part / sum total).
  function locationQuotient(part, total) {
    var base = sum(part) / sum(total);
    return part.map(function (v, i) { return total[i] ? (v / total[i]) / base : NaN; });
  }

  // ---------------------------------------------------------------- linear algebra
  function invert(A) {
    var n = A.length;
    var scale = A.map(function (r, i) { return Math.sqrt(Math.abs(r[i])) || 1; });
    var M = A.map(function (r, i) {
      var row = r.map(function (v, j) { return v / (scale[i] * scale[j]); });
      for (var j = 0; j < n; j++) row.push(i === j ? 1 : 0);
      return row;
    });
    for (var c = 0; c < n; c++) {
      var best = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[best][c])) best = r;
      if (Math.abs(M[best][c]) < 1e-10) throw new Error('The explanatory variables are collinear. Remove one of them.');
      var t = M[c]; M[c] = M[best]; M[best] = t;
      var d = M[c][c];
      for (var j = 0; j < 2 * n; j++) M[c][j] /= d;
      for (var r2 = 0; r2 < n; r2++) {
        if (r2 === c) continue;
        var f = M[r2][c];
        if (f) for (var k = 0; k < 2 * n; k++) M[r2][k] -= f * M[c][k];
      }
    }
    return M.map(function (row, i) { return row.slice(n).map(function (v, j) { return v / (scale[i] * scale[j]); }); });
  }
  // columns-based helpers: a "design" is an array of column vectors
  function cross(A, B) { return A.map(function (a) { return B.map(function (b) { return dot(a, b); }); }); }
  function matMul(A, B) { return A.map(function (r) { return B[0].map(function (_, j) { var s = 0; for (var k = 0; k < r.length; k++) s += r[k] * B[k][j]; return s; }); }); }
  function matVec(A, v) { return A.map(function (r) { return dot(r, v); }); }
  function combine(cols, b) { var n = cols[0].length, out = new Array(n).fill(0); cols.forEach(function (c, j) { for (var i = 0; i < n; i++) out[i] += c[i] * b[j]; }); return out; }
  function trace(A) { return A.reduce(function (s, r, i) { return s + r[i]; }, 0); }
  function transpose(A) { return A[0].map(function (_, j) { return A.map(function (r) { return r[j]; }); }); }

  // ---------------------------------------------------------------- regression
  // xs: array of explanatory columns (the constant is added here).
  function ols(y, xs, names) {
    var n = y.length, cols = [y.map(function () { return 1; })].concat(xs), k = cols.length;
    if (n <= k + 1) throw new Error('Not enough areas for that many variables.');
    var XtXi = invert(cross(cols, cols)), beta = matVec(XtXi, cols.map(function (c) { return dot(c, y); }));
    var fitted = combine(cols, beta), e = y.map(function (v, i) { return v - fitted[i]; });
    var sse = dot(e, e), ybar = mean(y), sst = y.reduce(function (s, v) { return s + (v - ybar) * (v - ybar); }, 0);
    var s2 = sse / (n - k);
    // HC1 robust covariance
    var meat = cols.map(function (a) { return cols.map(function (b) { var s = 0; for (var i = 0; i < n; i++) s += a[i] * b[i] * e[i] * e[i]; return s; }); });
    var robust = matMul(matMul(XtXi, meat), XtXi);
    var coef = beta.map(function (b, j) {
      var se = Math.sqrt(s2 * XtXi[j][j]), rse = Math.sqrt(robust[j][j] * n / (n - k));
      return {
        name: j ? (names && names[j - 1]) || 'x' + j : 'Constant', b: b, se: se, t: b / se, p: tTwoSided(b / se, n - k),
        robustSe: rse, robustP: tTwoSided(b / rse, n - k)
      };
    });
    var r2 = sst ? 1 - sse / sst : NaN, loglik = -n / 2 * (Math.log(2 * Math.PI) + Math.log(sse / n) + 1);
    var F = k > 1 ? (r2 / (k - 1)) / ((1 - r2) / (n - k)) : NaN;
    return {
      n: n, k: k, coef: coef, fitted: fitted, residuals: e, r2: r2, adjR2: 1 - (1 - r2) * (n - 1) / (n - k),
      sigma2: s2, loglik: loglik, aic: -2 * loglik + 2 * k, F: F, pF: k > 1 ? fUpper(F, k - 1, n - k) : NaN,
      cols: cols, XtXi: XtXi
    };
  }

  // Moran's I of OLS residuals (Cliff-Ord moments) and the Lagrange multiplier tests (Anselin).
  function spatialDiagnostics(fit, y, W) {
    var n = fit.n, k = fit.k, X = fit.cols, A = fit.XtXi, e = fit.residuals, s = weightSums(W);
    var WX = X.map(function (c) { return lag(W, c); });
    var WtX = X.map(function (c) { return lagTranspose(W, c); });
    var B = cross(X, WX), Bt = transpose(B);
    var trMW = -trace(matMul(A, B));
    var XtWWX = cross(WtX, WX);
    var trMWMW = s.trWW - 2 * trace(matMul(A, XtWWX)) + trace(matMul(matMul(A, B), matMul(A, B)));
    var trMWMWt = s.trWtW - trace(matMul(A, cross(WtX, WtX))) - trace(matMul(A, cross(WX, WX))) + trace(matMul(matMul(A, B), matMul(A, Bt)));
    var scale = n / s.S0;
    var I = scale * dot(e, lag(W, e)) / dot(e, e);
    var EI = scale * trMW / (n - k);
    var EI2 = scale * scale * (trMWMWt + trMWMW + trMW * trMW) / ((n - k) * (n - k + 2));
    var zI = (I - EI) / Math.sqrt(EI2 - EI * EI);

    var s2 = dot(e, e) / n, T = s.trWtW + s.trWW;
    var dErr = dot(e, lag(W, e)) / s2, dLag = dot(e, lag(W, y)) / s2;
    var WXb = lag(W, fit.fitted);
    var proj = combine(X, matVec(A, X.map(function (c) { return dot(c, WXb); })));
    var MWXb = WXb.map(function (v, i) { return v - proj[i]; });
    var nJ = (dot(MWXb, MWXb) + T * s2) / s2;
    var lmErr = dErr * dErr / T, lmLag = dLag * dLag / nJ;
    var rErr = Math.pow(dErr - (T / nJ) * dLag, 2) / (T * (1 - T / nJ));
    var rLag = Math.pow(dLag - dErr, 2) / (nJ - T);
    function test(name, v) { return { name: name, stat: v, p: chi1Upper(v) }; }
    return {
      moran: { I: I, expected: EI, z: zI, p: normalTwoSided(zI) },
      tests: [test('LM lag', lmLag), test('Robust LM lag', rLag), test('LM error', lmErr), test('Robust LM error', rErr)]
    };
  }

  // Spatial lag model y = rho Wy + X b + e, by spatial two-stage least squares (instruments X, WX, WWX).
  function spatialLag2SLS(y, xs, W, names, seed) {
    if (!xs.length) throw new Error('Pick at least one explanatory variable for the spatial lag model.');
    var n = y.length, one = y.map(function () { return 1; });
    var Wy = lag(W, y), X = [one].concat(xs), Z = X.concat([Wy]), k = Z.length;
    var WX = xs.map(function (c) { return lag(W, c); }), WWX = WX.map(function (c) { return lag(W, c); });
    var H = independentColumns(X.concat(WX, WWX));
    if (H.length < k) throw new Error('No usable instruments for the spatial lag. Try other explanatory variables.');
    var HHi = invert(cross(H, H)), HZ = cross(H, Z);
    var proj = matMul(HHi, HZ);
    var Zhat = Z.map(function (_, j) { return combine(H, proj.map(function (r) { return r[j]; })); });
    var inv = invert(cross(Zhat, Zhat));
    var delta = matVec(inv, Zhat.map(function (c) { return dot(c, y); }));
    var fitted = combine(Z, delta), e = y.map(function (v, i) { return v - fitted[i]; });
    var s2 = dot(e, e) / (n - k), rho = delta[k - 1];
    var coef = delta.map(function (b, j) {
      var se = Math.sqrt(s2 * inv[j][j]);
      var name = j === 0 ? 'Constant' : j === k - 1 ? 'rho (W y)' : (names && names[j - 1]) || 'x' + j;
      return { name: name, b: b, se: se, t: b / se, p: normalTwoSided(b / se) };
    });
    // average direct, indirect and total effects; tr((I - rho W)^-1)/n estimated with random probes
    var impacts = null;
    if (Math.abs(rho) < 1) {
      var random = rng(seed || 1), probes = 60, dsum = 0, tsum = 0;
      for (var p = 0; p < probes; p++) {
        var u = one.map(function () { return random() < 0.5 ? -1 : 1; });
        dsum += dot(u, solveSeries(W, rho, u)) / n;
      }
      tsum = mean(solveSeries(W, rho, one));
      var direct = dsum / probes;
      impacts = xs.map(function (_, j) {
        var b = delta[j + 1];
        return { name: (names && names[j]) || 'x' + (j + 1), direct: b * direct, indirect: b * (tsum - direct), total: b * tsum };
      });
    }
    var ybar = mean(y), fy = mean(fitted), num = 0, d1 = 0, d2 = 0;
    for (var i = 0; i < n; i++) { num += (y[i] - ybar) * (fitted[i] - fy); d1 += Math.pow(y[i] - ybar, 2); d2 += Math.pow(fitted[i] - fy, 2); }
    return { n: n, coef: coef, rho: rho, residuals: e, fitted: fitted, pseudoR2: num * num / (d1 * d2), sigma2: s2, impacts: impacts };
  }
  function solveSeries(W, rho, v) {
    var term = v.slice(), out = v.slice();
    for (var it = 0; it < 500; it++) {
      term = lag(W, term);
      var biggest = 0;
      for (var i = 0; i < term.length; i++) { term[i] *= rho; out[i] += term[i]; biggest = Math.max(biggest, Math.abs(term[i])); }
      if (biggest < 1e-9) break;
    }
    return out;
  }
  // Drop columns that are (numerically) linear combinations of the earlier ones.
  function independentColumns(cols) {
    var basis = [], keep = [];
    cols.forEach(function (c) {
      var v = c.slice(), norm0 = Math.sqrt(dot(v, v));
      basis.forEach(function (q) { var d = dot(v, q); for (var i = 0; i < v.length; i++) v[i] -= d * q[i]; });
      var norm = Math.sqrt(dot(v, v));
      if (norm > 1e-7 * (norm0 || 1)) { basis.push(v.map(function (x) { return x / norm; })); keep.push(c); }
    });
    return keep;
  }

  // Spatial error model y = X b + u, u = lambda W u + e, by the Kelejian-Prucha (1999) moments estimator.
  function spatialErrorGM(y, xs, W, names) {
    var base = ols(y, xs, names), n = base.n, s = weightSums(W);
    var u = base.residuals, ub = lag(W, u), ubb = lag(W, ub);
    var G = [
      [2 * dot(u, ub) / n, -dot(ub, ub) / n, 1],
      [2 * dot(ubb, ub) / n, -dot(ubb, ubb) / n, s.trWtW / n],
      [(dot(u, ubb) + dot(ub, ub)) / n, -dot(ub, ubb) / n, 0]
    ];
    var g = [dot(u, u) / n, dot(ub, ub) / n, dot(u, ub) / n];
    function loss(l) {
      var r = G.map(function (row, i) { return g[i] - row[0] * l - row[1] * l * l; });
      var c = G.map(function (row) { return row[2]; });
      var s2 = Math.max(0, dot(r, c) / dot(c, c));               // sigma^2 solves linearly for a given lambda
      return r.reduce(function (a, v, i) { return a + Math.pow(v - c[i] * s2, 2); }, 0);
    }
    var best = 0, bv = Infinity;
    for (var l = -0.99; l <= 0.99001; l += 0.01) { var v = loss(l); if (v < bv) { bv = v; best = l; } }
    var lo = best - 0.01, hi = best + 0.01, phi = (Math.sqrt(5) - 1) / 2;
    for (var it = 0; it < 60; it++) {
      var a = hi - phi * (hi - lo), b = lo + phi * (hi - lo);
      if (loss(a) < loss(b)) hi = b; else lo = a;
    }
    var lambda = (lo + hi) / 2;
    function filter(c) { var wc = lag(W, c); return c.map(function (v, i) { return v - lambda * wc[i]; }); }
    var cols = base.cols.map(filter), ys = filter(y);
    var inv = invert(cross(cols, cols)), beta = matVec(inv, cols.map(function (c) { return dot(c, ys); }));
    var fit = combine(cols, beta), es = ys.map(function (v, i) { return v - fit[i]; }), s2 = dot(es, es) / (n - beta.length);
    var coef = beta.map(function (b, j) {
      var se = Math.sqrt(s2 * inv[j][j]);
      return { name: base.coef[j].name, b: b, se: se, t: b / se, p: normalTwoSided(b / se) };
    });
    var fitted = combine(base.cols, beta);
    return { n: n, coef: coef, lambda: lambda, fitted: fitted, residuals: y.map(function (v, i) { return v - fitted[i]; }), sigma2: s2 };
  }

  // ---------------------------------------------------------------- convergence
  // Growth of y from y0 to y1 over `years`, regressed on the starting level (and optional controls).
  function betaConvergence(y0, y1, years, controls, names) {
    if (y0.some(function (v) { return !(v > 0); }) || y1.some(function (v) { return !(v > 0); })) throw new Error('Convergence needs values above zero in both periods.');
    if (!(years > 0)) throw new Error('Enter the number of years between the two periods.');
    var growth = y0.map(function (v, i) { return Math.log(y1[i] / v) / years; });
    var start = y0.map(Math.log);
    var fit = ols(growth, [start].concat(controls || []), ['ln(initial level)'].concat(names || []));
    var b = fit.coef[1].b, inside = 1 + b * years;
    var speed = inside > 0 ? -Math.log(inside) / years : NaN;
    return { fit: fit, beta: b, speed: speed, halfLife: speed > 0 ? Math.LN2 / speed : NaN, growth: growth, start: start };
  }
  function sigmaConvergence(x) {
    var positive = x.filter(function (v) { return v > 0; });
    if (positive.length < 2) return null;
    var logs = positive.map(Math.log);
    return { n: positive.length, sdLog: describe(logs).sd, cv: describe(positive).sd / mean(positive) };
  }

  return {
    sum: sum, mean: mean, rng: rng, standardise: standardise, describe: describe,
    normalTwoSided: normalTwoSided, tTwoSided: tTwoSided,
    haversine: haversine, contiguity: contiguity, higherOrder: higherOrder, knn: knn, distanceBand: distanceBand, minBandKm: minBandKm,
    connectIsolates: connectIsolates, makeWeights: makeWeights, inverseDistance: inverseDistance, lag: lag, weightSums: weightSums, weightSummary: weightSummary,
    moran: moran, geary: geary, moranBivariate: moranBivariate, localMoran: localMoran, significance: significance, getisOrd: getisOrd,
    inequality: inequality, theilDecomposition: theilDecomposition, locationQuotient: locationQuotient,
    ols: ols, spatialDiagnostics: spatialDiagnostics, spatialLag2SLS: spatialLag2SLS, spatialErrorGM: spatialErrorGM,
    betaConvergence: betaConvergence, sigmaConvergence: sigmaConvergence
  };
}));
