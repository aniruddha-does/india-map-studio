'use strict';
// Run with `npm test`. No dependencies beyond Node.
const test = require('node:test');
const assert = require('node:assert');
const S = require('../renderer/js/stats-core.js');

const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

// a size x size lattice of unit squares
function lattice(size) {
  const out = [];
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    out.push({ type: 'Polygon', coordinates: [[[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1], [c, r]]] });
  }
  return out;
}

test('queen and rook contiguity on a lattice', () => {
  const queen = S.contiguity(lattice(3), 'queen'), rook = S.contiguity(lattice(3), 'rook');
  assert.deepStrictEqual(queen.map((l) => l.length), [3, 5, 3, 5, 8, 5, 3, 5, 3]);
  assert.deepStrictEqual(rook.map((l) => l.length), [2, 3, 2, 3, 4, 3, 2, 3, 2]);
});

test("Moran's I on a four-area chain matches the hand calculation", () => {
  // x = 1,2,3,4: z = -1.5,-.5,.5,1.5; row-standardised lags -.5,-.5,.5,.5; z'Wz = 2, z'z = 5
  const W = S.makeWeights([[1], [0, 2], [1, 3], [2]], true);
  const m = S.moran([1, 2, 3, 4], W);
  near(m.I, 0.4);
  near(m.expected, -1 / 3);
});

test("Moran's I is -1 on a rook checkerboard, and permutations are reproducible", () => {
  const nb = S.contiguity(lattice(6), 'rook');
  const x = nb.map((_, i) => ((i % 6) + Math.floor(i / 6)) % 2);
  const W = S.makeWeights(nb, true);
  const a = S.moran(x, W, { permutations: 199, seed: 7 }), b = S.moran(x, W, { permutations: 199, seed: 7 });
  near(a.I, -1);
  assert.strictEqual(a.perm.p, 1 / 200);
  assert.deepStrictEqual(a.perm.sims, b.perm.sims);
});

test('local Moran averages to the global value and finds the clusters', () => {
  const nb = S.contiguity(lattice(6), 'queen');
  const x = nb.map((_, i) => (i % 6 < 3 ? 10 : 1) + (i % 4) * 0.1);
  const W = S.makeWeights(nb, true);
  const local = S.localMoran(x, W, { permutations: 999, seed: 3 });
  near(S.mean(local.I), S.moran(x, W).I, 1e-9);
  assert.strictEqual(local.quadrant[0], 'HH');
  assert.strictEqual(local.quadrant[5], 'LL');
  assert.ok(local.p[7] < 0.05 && local.p[10] < 0.05);
});

test('false discovery rate and Bonferroni cut-offs', () => {
  const p = [0.001, 0.012, 0.03, 0.2];
  assert.deepStrictEqual(S.significance(p, 0.05, 'none').flags, [true, true, true, false]);
  assert.deepStrictEqual(S.significance(p, 0.05, 'fdr').flags, [true, true, true, false]);
  assert.deepStrictEqual(S.significance(p, 0.05, 'bonferroni').flags, [true, true, false, false]);
});

test('inequality measures', () => {
  near(S.inequality([1, 2, 3, 4, 5]).gini, 4 / 15);
  near(S.inequality([7, 7, 7]).gini, 0);
  near(S.inequality([7, 7, 7]).theilT, 0);
  // weights act like repeated observations
  near(S.inequality([2, 8], [3, 1]).gini, S.inequality([2, 2, 2, 8]).gini);
  const d = S.theilDecomposition([1, 2, 5, 9, 4], ['a', 'a', 'b', 'b', 'b'], [2, 1, 1, 3, 1]);
  near(d.between + d.within, d.total);
});

test('location quotient', () => {
  const lq = S.locationQuotient([30, 10], [100, 100]);
  near(lq[0], 1.5);
  near(lq[1], 0.5);
});

test('OLS recovers an exact line and rejects collinear inputs', () => {
  const x = [1, 2, 3, 4, 5], y = x.map((v) => 2 + 3 * v);
  const fit = S.ols(y, [x], ['x']);
  near(fit.coef[0].b, 2, 1e-8);
  near(fit.coef[1].b, 3, 1e-8);
  assert.throws(() => S.ols(y, [x, x.map((v) => 2 * v)], ['x', '2x']), /collinear/);
});

test('t distribution p-value', () => {
  near(S.tTwoSided(2.228138852, 10), 0.05, 1e-6);
  near(S.normalTwoSided(1.959963985), 0.05, 1e-6);
});

test('spatial lag and error estimators recover the simulated parameter', () => {
  const nb = S.contiguity(lattice(30), 'queen'), W = S.makeWeights(nb, true), random = S.rng(11);
  const normal = () => Math.sqrt(-2 * Math.log(random() + 1e-12)) * Math.cos(2 * Math.PI * random());
  const x = nb.map(() => normal()), e = nb.map(() => normal() * 0.5);
  const spread = (v, rho) => { let out = v.slice(); for (let i = 0; i < 200; i++) { const l = S.lag(W, out); out = v.map((b, j) => b + rho * l[j]); } return out; };
  const yLag = spread(x.map((v, i) => 1 + 2 * v + e[i]), 0.5);
  const lagFit = S.spatialLag2SLS(yLag, [x], W, ['x'], 1);
  near(lagFit.rho, 0.5, 0.05);
  near(lagFit.coef[1].b, 2, 0.1);
  const u = spread(e, 0.6), yErr = x.map((v, i) => 1 + 2 * v + u[i]);
  const errFit = S.spatialErrorGM(yErr, [x], W, ['x']);
  near(errFit.lambda, 0.6, 0.1);
  near(errFit.coef[1].b, 2, 0.1);
});

test('beta convergence speed', () => {
  // ln y1 = ln y0 + T (a + b ln y0) exactly
  const y0 = [10, 20, 40, 80], years = 10, b = -0.02;
  const y1 = y0.map((v) => v * Math.exp(years * (0.1 + b * Math.log(v))));
  const r = S.betaConvergence(y0, y1, years);
  near(r.beta, b, 1e-9);
  near(r.speed, -Math.log(1 + b * years) / years, 1e-9);
});

test('constant variables are refused', () => {
  const W = S.makeWeights([[1], [0, 2], [1]], true);
  assert.throws(() => S.moran([4, 4, 4], W), /same value/);
});
