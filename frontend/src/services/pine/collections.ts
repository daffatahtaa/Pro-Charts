// Array and matrix functions of Pine v6 that the collection objects of pineTaLib.ts do not have yet.
// They work on the same representation (an array carries `__isPineArray`, a matrix keeps its rows in `__rows`)
// and are merged into those objects by builtins.ts. A thrown Error becomes a script error with its line.

import type { PineMatrixInstance } from './pineTaLib';

type Mat = PineMatrixInstance;
type Rows = number[][];

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const truthy = (v: unknown) => (typeof v === 'number' ? v !== 0 && v === v : Boolean(v));
const arr = (a: any[]): any[] => {
  (a as any).__isPineArray = true;
  return a;
};
const mat = (rows: any[][]): Mat => ({ __isPineMatrix: true, __pineType: 'matrix', __rows: rows });

function rowsOf(m: any, fn: string): Rows {
  if (!m || !m.__isPineMatrix) throw new Error(`${fn}() needs a matrix`);
  return m.__rows;
}
function listOf(a: any, fn: string): any[] {
  if (!Array.isArray(a)) throw new Error(`${fn}() needs an array`);
  return a;
}
const ncols = (r: any[][]) => (r.length ? r[0].length : 0);
const nums = (a: any[]): number[] => a.filter(finite);
const ascending = (x: number, y: number) => x - y;
const descendingOrder = (order: unknown) => String(order ?? '').toLowerCase().includes('desc');

function squareRows(m: any, fn: string): Rows {
  const r = rowsOf(m, fn);
  if (r.length !== ncols(r)) throw new Error(`${fn}() needs a square matrix, this one has ${r.length} rows and ${ncols(r)} columns`);
  return r;
}

// -------------------------------------------------------------------- arrays

function mean(v: number[]): number {
  return v.reduce((s, x) => s + x, 0) / v.length;
}

export const ARRAY_MORE: Record<string, any> = {
  abs: (a: any[]) => arr(listOf(a, 'array.abs').map((v) => (finite(v) ? Math.abs(v) : NaN))),
  range: (a: any[]) => {
    const v = nums(listOf(a, 'array.range'));
    return v.length ? Math.max(...v) - Math.min(...v) : NaN;
  },
  mode: (a: any[]) => {
    // the value that occurs most often; the smallest one when several do
    const counts = new Map<number, number>();
    for (const v of nums(listOf(a, 'array.mode'))) counts.set(v, (counts.get(v) ?? 0) + 1);
    let best = NaN;
    let most = 0;
    for (const [v, k] of [...counts].sort((x, y) => x[0] - y[0])) if (k > most) { most = k; best = v; }
    return best;
  },
  every: (a: any[]) => listOf(a, 'array.every').every(truthy),
  some: (a: any[]) => listOf(a, 'array.some').some(truthy),
  covariance: (a: any[], b: any[], biased: any = true) => {
    const x = listOf(a, 'array.covariance');
    const y = listOf(b, 'array.covariance');
    if (x.length !== y.length) throw new Error('array.covariance() needs two arrays of the same size');
    if (x.length === 0) return NaN;
    const mx = mean(x);
    const my = mean(y);
    let s = 0;
    for (let i = 0; i < x.length; i++) s += (x[i] - mx) * (y[i] - my);
    return s / (biased === false ? x.length - 1 : x.length);
  },
  standardize: (a: any[]) => {
    const v = nums(listOf(a, 'array.standardize'));
    const m = v.length ? mean(v) : NaN;
    const sd = v.length ? Math.sqrt(mean(v.map((x) => (x - m) * (x - m)))) : NaN;
    return arr(a.map((x) => (finite(x) ? (x - m) / sd : NaN)));
  },
  percentile_nearest_rank: (a: any[], p: any) => {
    const s = nums(listOf(a, 'array.percentile_nearest_rank')).sort(ascending);
    if (!s.length) return NaN;
    return s[Math.min(s.length, Math.max(1, Math.ceil((Number(p) / 100) * s.length))) - 1];
  },
  percentile_linear_interpolation: (a: any[], p: any) => {
    const s = nums(listOf(a, 'array.percentile_linear_interpolation')).sort(ascending);
    if (!s.length) return NaN;
    // linear interpolation between the closest ranks: the k-th smallest of n values stands at (k - 0.5) / n
    const pos = (Math.min(100, Math.max(0, Number(p))) / 100) * s.length - 0.5;
    if (pos <= 0) return s[0];
    if (pos >= s.length - 1) return s[s.length - 1];
    const lo = Math.floor(pos);
    return s[lo] + (s[lo + 1] - s[lo]) * (pos - lo);
  },
  /** the share of the elements (in percent) that are less than or equal to the element at `index` */
  percentrank: (a: any[], index: any) => {
    const list = listOf(a, 'array.percentrank');
    const i = Math.trunc(Number(index));
    if (!(i >= 0 && i < list.length)) throw new Error(`Index ${Number(index)} is out of bounds, array size is ${list.length}`);
    const v = list[i];
    if (!finite(v)) return NaN;
    return (100 * list.filter((x) => finite(x) && x <= v).length) / list.length;
  },
  sort_indices: (a: any[], order?: any) => {
    const list = listOf(a, 'array.sort_indices');
    const sign = descendingOrder(order) ? -1 : 1;
    const cmp = (x: any, y: any) => (x < y ? -1 : x > y ? 1 : 0);
    return arr(list.map((_, i) => i).sort((i, j) => sign * cmp(list[i], list[j]) || i - j));
  },
  // the array must be sorted ascending; -1 when the value is not in it
  binary_search: (a: any[], val: any) => {
    const list = listOf(a, 'array.binary_search');
    let lo = 0;
    let hi = list.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid] === val) return mid;
      if (list[mid] < val) lo = mid + 1;
      else hi = mid - 1;
    }
    return -1;
  },
  // the first index holding the value, else the index of the element on its left (-1 when it would be first)
  binary_search_leftmost: (a: any[], val: any) => {
    const list = listOf(a, 'array.binary_search_leftmost');
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid] < val) lo = mid + 1;
      else hi = mid;
    }
    return lo < list.length && list[lo] === val ? lo : lo - 1;
  },
  // the last index holding the value, else the index of the element on its right (the size when it would be last)
  binary_search_rightmost: (a: any[], val: any) => {
    const list = listOf(a, 'array.binary_search_rightmost');
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid] <= val) lo = mid + 1;
      else hi = mid;
    }
    return lo > 0 && list[lo - 1] === val ? lo - 1 : lo;
  },
};

// ------------------------------------------------------------------ matrices

const clone = (r: Rows): Rows => r.map((row) => [...row]);
const identity = (n: number): Rows => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
const transpose = (r: Rows): Rows => Array.from({ length: ncols(r) }, (_, j) => r.map((row) => row[j]));

function product(a: Rows, b: Rows, fn: string): Rows {
  if (ncols(a) !== b.length) throw new Error(`${fn}() cannot multiply a matrix of ${ncols(a)} columns by one of ${b.length} rows`);
  const n = ncols(b);
  return a.map((row) => Array.from({ length: n }, (_, j) => row.reduce((s, v, k) => s + v * b[k][j], 0)));
}

/** elementwise `id1 op id2`, where id2 is a number or a matrix of the same size */
function elementwise(fn: string, op: (x: number, y: number) => number) {
  return (m: any, other: any): Mat => {
    const a = rowsOf(m, fn);
    if (typeof other === 'number') return mat(a.map((row) => row.map((v) => op(v, other))));
    const b = rowsOf(other, fn);
    if (a.length !== b.length || ncols(a) !== ncols(b)) throw new Error(`${fn}() needs two matrices of the same size`);
    return mat(a.map((row, i) => row.map((v, j) => op(v, b[i][j]))));
  };
}

/** Gaussian elimination with partial pivoting; `det` is 0 for a singular matrix */
function eliminate(a: Rows): { det: number; inverse: Rows | null } {
  const n = a.length;
  const w = a.map((row, i) => [...row, ...identity(n)[i]]);
  const scale = Math.max(0, ...a.flat().map(Math.abs));
  let det = 1;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(w[r][c]) > Math.abs(w[p][c])) p = r;
    if (Math.abs(w[p][c]) <= 1e-14 * scale) return { det: 0, inverse: null };
    if (p !== c) {
      [w[p], w[c]] = [w[c], w[p]];
      det = -det;
    }
    det *= w[c][c];
    const d = w[c][c];
    for (let j = 0; j < 2 * n; j++) w[c][j] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c || w[r][c] === 0) continue;
      const f = w[r][c];
      for (let j = 0; j < 2 * n; j++) w[r][j] -= f * w[c][j];
    }
  }
  return { det, inverse: w.map((row) => row.slice(n)) };
}

/** one-sided Jacobi: a = u * diag(s) * v^t for a matrix with at least as many rows as columns */
function svd(a: Rows): { s: number[]; u: Rows; v: Rows } {
  const m = a.length;
  const n = ncols(a);
  const u = clone(a);
  const v = identity(n);
  for (let sweep = 0; sweep < 60; sweep++) {
    let rotated = false;
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        let alpha = 0, beta = 0, gamma = 0;
        for (let i = 0; i < m; i++) {
          alpha += u[i][p] * u[i][p];
          beta += u[i][q] * u[i][q];
          gamma += u[i][p] * u[i][q];
        }
        if (Math.abs(gamma) <= 1e-15 * Math.sqrt(alpha * beta) || gamma === 0) continue;
        rotated = true;
        const zeta = (beta - alpha) / (2 * gamma);
        const t = Math.sign(zeta || 1) / (Math.abs(zeta) + Math.sqrt(1 + zeta * zeta));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = c * t;
        for (const mtx of [u, v]) {
          for (let i = 0; i < mtx.length; i++) {
            const x = mtx[i][p];
            const y = mtx[i][q];
            mtx[i][p] = c * x - s * y;
            mtx[i][q] = s * x + c * y;
          }
        }
      }
    }
    if (!rotated) break;
  }
  const sv = Array.from({ length: n }, (_, j) => Math.sqrt(u.reduce((s, row) => s + row[j] * row[j], 0)));
  return { s: sv, u, v };
}

const tolerance = (a: Rows, s: number[]) => Math.max(a.length, ncols(a)) * Number.EPSILON * Math.max(0, ...s);

/** Moore-Penrose inverse through the singular values */
function pseudoInverse(a: Rows): Rows {
  if (a.length < ncols(a)) return transpose(pseudoInverse(transpose(a)));
  const { s, u, v } = svd(a);
  const tol = tolerance(a, s);
  // v * diag(1/s) * u^t, where the columns of u still carry the factor s
  return Array.from({ length: v.length }, (_, i) =>
    Array.from({ length: a.length }, (_, j) => s.reduce((sum, sk, k) => sum + (sk > tol ? (v[i][k] * u[j][k]) / (sk * sk) : 0), 0)));
}

const isSymmetric = (r: Rows, sign = 1) => {
  const scale = Math.max(1, ...r.flat().map(Math.abs));
  return r.length === ncols(r) && r.every((row, i) => row.every((v, j) => Math.abs(v - sign * r[j][i]) <= 1e-9 * scale));
};

/** cyclic Jacobi for a symmetric matrix: eigenvalues in ascending order and the matching unit vectors as columns */
function eigenSymmetric(a: Rows, fn: string): { values: number[]; vectors: Rows } {
  if (!isSymmetric(a)) throw new Error(`${fn}() is calculated for symmetric matrices only`);
  const n = a.length;
  const d = clone(a);
  const v = identity(n);
  const total = d.flat().reduce((s, x) => s + x * x, 0);
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += d[i][j] * d[i][j];
    if (off <= 1e-28 * total) break;
    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        if (d[p][q] === 0) continue;
        const theta = (d[q][q] - d[p][p]) / (2 * d[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(1 + theta * theta));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const x = d[k][p];
          const y = d[k][q];
          d[k][p] = c * x - s * y;
          d[k][q] = s * x + c * y;
        }
        for (let k = 0; k < n; k++) {
          const x = d[p][k];
          const y = d[q][k];
          d[p][k] = c * x - s * y;
          d[q][k] = s * x + c * y;
        }
        for (let k = 0; k < n; k++) {
          const x = v[k][p];
          const y = v[k][q];
          v[k][p] = c * x - s * y;
          v[k][q] = s * x + c * y;
        }
      }
    }
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => d[i][i] - d[j][j]);
  const vectors = Array.from({ length: n }, (_, r) => order.map((k) => v[r][k]));
  for (let c = 0; c < n; c++) {
    // a vector is only fixed up to its sign: make the first component that is not zero positive
    const first = vectors.map((row) => row[c]).find((x) => Math.abs(x) > 1e-12);
    if (first !== undefined && first < 0) for (const row of vectors) row[c] = -row[c];
  }
  return { values: order.map((k) => d[k][k]), vectors };
}

function matrixPower(a: Rows, p: number): Rows {
  let base = p < 0 ? (eliminate(a).inverse ?? a.map((row) => row.map(() => NaN))) : a;
  let n = Math.abs(Math.trunc(p));
  let out = identity(a.length);
  while (n > 0) {
    if (n & 1) out = product(out, base, 'matrix.pow');
    base = product(base, base, 'matrix.pow');
    n >>= 1;
  }
  return out;
}

const every = (r: Rows, test: (v: number, i: number, j: number) => boolean) => r.every((row, i) => row.every((v, j) => test(v, i, j)));

export const MATRIX_MORE: Record<string, any> = {
  // `matrix.sum(id1, id2)` and `diff` add or subtract a number or a matrix; they return a new matrix
  sum: elementwise('matrix.sum', (x, y) => x + y),
  diff: elementwise('matrix.diff', (x, y) => x - y),
  mult: (m: any, other: any) => {
    const a = rowsOf(m, 'matrix.mult');
    if (typeof other === 'number') return mat(a.map((row) => row.map((v) => v * other)));
    if (Array.isArray(other)) {
      // matrix times vector gives a vector
      if (ncols(a) !== other.length) throw new Error(`matrix.mult() cannot multiply a matrix of ${ncols(a)} columns by an array of ${other.length} elements`);
      return arr(a.map((row) => row.reduce((s, v, k) => s + v * other[k], 0)));
    }
    return mat(product(a, rowsOf(other, 'matrix.mult'), 'matrix.mult'));
  },
  pow: (m: any, power: any) => mat(matrixPower(squareRows(m, 'matrix.pow'), Number(power))),
  kron: (m1: any, m2: any) => {
    const a = rowsOf(m1, 'matrix.kron');
    const b = rowsOf(m2, 'matrix.kron');
    const bn = ncols(b);
    return mat(Array.from({ length: a.length * b.length }, (_, i) =>
      Array.from({ length: ncols(a) * bn }, (_, j) => a[Math.floor(i / b.length)][Math.floor(j / bn)] * b[i % b.length][j % bn])));
  },
  det: (m: any) => eliminate(squareRows(m, 'matrix.det')).det,
  inv: (m: any) => {
    const a = squareRows(m, 'matrix.inv');
    const { inverse } = eliminate(a);
    return mat(inverse ?? a.map((row) => row.map(() => NaN)));
  },
  pinv: (m: any) => mat(pseudoInverse(rowsOf(m, 'matrix.pinv'))),
  rank: (m: any) => {
    const a = rowsOf(m, 'matrix.rank');
    if (!a.length || !ncols(a)) return 0;
    const { s } = svd(a.length >= ncols(a) ? a : transpose(a));
    const tol = tolerance(a, s);
    return s.filter((x) => x > tol).length;
  },
  trace: (m: any) => squareRows(m, 'matrix.trace').reduce((s, row, i) => s + row[i], 0),
  eigenvalues: (m: any) => arr(eigenSymmetric(squareRows(m, 'matrix.eigenvalues'), 'matrix.eigenvalues').values),
  eigenvectors: (m: any) => mat(eigenSymmetric(squareRows(m, 'matrix.eigenvectors'), 'matrix.eigenvectors').vectors),
  median: (m: any) => {
    const v = nums(rowsOf(m, 'matrix.median').flat()).sort(ascending);
    if (!v.length) return NaN;
    const mid = v.length >> 1;
    return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  },
  mode: (m: any) => ARRAY_MORE.mode(rowsOf(m, 'matrix.mode').flat()),

  concat: (m1: any, m2: any) => {
    const a = rowsOf(m1, 'matrix.concat');
    const b = rowsOf(m2, 'matrix.concat');
    if (a.length && b.length && ncols(a) !== ncols(b)) throw new Error('matrix.concat() needs two matrices with the same number of columns');
    a.push(...clone(b));
    return m1;
  },
  reshape: (m: any, rows: any, columns: any) => {
    const a = rowsOf(m, 'matrix.reshape');
    const r = Math.trunc(Number(rows));
    const c = Math.trunc(Number(columns));
    const flat = a.flat();
    if (!(r >= 0 && c >= 0) || r * c !== flat.length) throw new Error(`matrix.reshape() cannot make ${r} rows of ${c} columns from ${flat.length} elements`);
    a.length = 0;
    for (let i = 0; i < r; i++) a.push(flat.slice(i * c, (i + 1) * c));
  },
  reverse: (m: any) => {
    const a = rowsOf(m, 'matrix.reverse');
    a.reverse();
    for (const row of a) row.reverse();
  },
  sort: (m: any, column: any = 0, order?: any) => {
    const a = rowsOf(m, 'matrix.sort');
    const col = Math.trunc(Number(column ?? 0));
    if (!(col >= 0 && col < ncols(a))) throw new Error(`Column ${col} is out of bounds, the matrix has ${ncols(a)} columns`);
    const sign = descendingOrder(order) ? -1 : 1;
    const sorted = [...a].sort((x, y) => sign * (x[col] < y[col] ? -1 : x[col] > y[col] ? 1 : 0));
    a.splice(0, a.length, ...sorted);
  },
  submatrix: (m: any, fromRow?: any, toRow?: any, fromColumn?: any, toColumn?: any) => {
    const a = rowsOf(m, 'matrix.submatrix');
    const r0 = Math.trunc(Number(fromRow ?? 0));
    const r1 = Math.trunc(Number(toRow ?? a.length));
    const c0 = Math.trunc(Number(fromColumn ?? 0));
    const c1 = Math.trunc(Number(toColumn ?? ncols(a)));
    if (!(0 <= r0 && r0 <= r1 && r1 <= a.length && 0 <= c0 && c0 <= c1 && c1 <= ncols(a))) throw new Error('matrix.submatrix() was given rows or columns outside the matrix');
    return mat(a.slice(r0, r1).map((row) => row.slice(c0, c1)));
  },
  swap_rows: (m: any, r1: any, r2: any) => {
    const a = rowsOf(m, 'matrix.swap_rows');
    const i = Math.trunc(Number(r1));
    const j = Math.trunc(Number(r2));
    if (!(i >= 0 && i < a.length && j >= 0 && j < a.length)) throw new Error(`Row ${i >= 0 && i < a.length ? j : i} is out of bounds, the matrix has ${a.length} rows`);
    [a[i], a[j]] = [a[j], a[i]];
  },
  swap_columns: (m: any, c1: any, c2: any) => {
    const a = rowsOf(m, 'matrix.swap_columns');
    const i = Math.trunc(Number(c1));
    const j = Math.trunc(Number(c2));
    const n = ncols(a);
    if (!(i >= 0 && i < n && j >= 0 && j < n)) throw new Error(`Column ${i >= 0 && i < n ? j : i} is out of bounds, the matrix has ${n} columns`);
    for (const row of a) [row[i], row[j]] = [row[j], row[i]];
  },

  is_square: (m: any) => {
    const a = rowsOf(m, 'matrix.is_square');
    return a.length === ncols(a);
  },
  is_zero: (m: any) => every(rowsOf(m, 'matrix.is_zero'), (v) => v === 0),
  is_binary: (m: any) => every(rowsOf(m, 'matrix.is_binary'), (v) => v === 0 || v === 1),
  is_identity: (m: any) => {
    const a = rowsOf(m, 'matrix.is_identity');
    return a.length === ncols(a) && every(a, (v, i, j) => v === (i === j ? 1 : 0));
  },
  is_diagonal: (m: any) => {
    const a = rowsOf(m, 'matrix.is_diagonal');
    return a.length === ncols(a) && every(a, (v, i, j) => i === j || v === 0);
  },
  is_antidiagonal: (m: any) => {
    const a = rowsOf(m, 'matrix.is_antidiagonal');
    return a.length === ncols(a) && every(a, (v, i, j) => i + j === a.length - 1 || v === 0);
  },
  is_triangular: (m: any) => {
    const a = rowsOf(m, 'matrix.is_triangular');
    return a.length === ncols(a) && (every(a, (v, i, j) => i <= j || v === 0) || every(a, (v, i, j) => i >= j || v === 0));
  },
  is_symmetric: (m: any) => isSymmetric(rowsOf(m, 'matrix.is_symmetric')),
  is_antisymmetric: (m: any) => isSymmetric(rowsOf(m, 'matrix.is_antisymmetric'), -1),
  // every element is at least 0 and every row adds up to 1
  is_stochastic: (m: any) => {
    const a = rowsOf(m, 'matrix.is_stochastic');
    return a.length === ncols(a) && every(a, (v) => v >= 0) && a.every((row) => Math.abs(row.reduce((s, v) => s + v, 0) - 1) < 1e-9);
  },
};
