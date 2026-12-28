import { describe, expect, it } from 'vitest';
import { makeBars, runPine } from './helpers';

const BARS = makeBars(5);
// a matrix from a row-major list: mk(2, 2, array.from(1.0, 2.0, 3.0, 4.0))
const PRELUDE = `mk(r, c, vals) =>
    m = matrix.new<float>(r, c, 0.0)
    for i = 0 to r - 1
        for j = 0 to c - 1
            m.set(i, j, array.get(vals, i * c + j))
    m
`;

/** the last value of every plot of the script */
function out(body: string): number[] {
  const { result } = runPine(`//@version=6\nindicator("t")\n${PRELUDE}${body}`, BARS);
  return result.plots.map((p) => Array.from(p.values).at(-1) as number);
}
const fails = (body: string) => () => runPine(`//@version=6\nindicator("t")\n${PRELUDE}${body}`, BARS);

describe('array functions', () => {
  it('abs, range, mode, every and some', () => {
    const v = out(`a = array.from(3.0, -1.0, 2.0, 2.0)
plot(array.sum(array.abs(a)))
plot(array.range(a))
plot(array.mode(a))
plot(array.mode(array.from(5.0, 1.0, 5.0, 1.0)))
plot(array.every(array.from(true, true)) ? 1 : 0)
plot(array.every(array.from(true, false)) ? 1 : 0)
plot(array.some(array.from(false, true)) ? 1 : 0)
plot(array.some(array.from(false, false)) ? 1 : 0)`);
    expect(v).toEqual([8, 4, 2, 1, 1, 0, 1, 0]);
  });

  it('covariance (biased or not) and standardize', () => {
    const v = out(`x = array.from(1.0, 2.0, 3.0)
y = array.from(2.0, 4.0, 7.0)
plot(array.covariance(x, y))
plot(array.covariance(x, y, false))
z = array.standardize(x)
plot(array.get(z, 0))
plot(array.get(z, 1))
plot(array.get(z, 2))`);
    expect(v[0]).toBeCloseTo(5 / 3, 10);
    expect(v[1]).toBeCloseTo(2.5, 10);
    expect(v[2]).toBeCloseTo(-Math.sqrt(1.5), 10);
    expect(v[3]).toBeCloseTo(0, 10);
    expect(v[4]).toBeCloseTo(Math.sqrt(1.5), 10);
    expect(fails('plot(array.covariance(array.from(1.0), array.from(1.0, 2.0)))')).toThrow(/same size/);
  });

  it('percentiles and the percent rank of an element', () => {
    const v = out(`a = array.from(5.0, 1.0, 4.0, 2.0, 3.0)
plot(array.percentile_nearest_rank(a, 50))
plot(array.percentile_nearest_rank(a, 100))
plot(array.percentile_nearest_rank(a, 1))
plot(array.percentile_linear_interpolation(a, 25))
plot(array.percentile_linear_interpolation(a, 30))
plot(array.percentrank(array.from(10.0, 20.0, 30.0, 40.0), 1))`);
    expect(v[0]).toBe(3);
    expect(v[1]).toBe(5);
    expect(v[2]).toBe(1);
    // the k-th smallest of five values stands at (k - 0.5) / 5, so 25 % is between the first and the second
    expect(v[3]).toBeCloseTo(1.75, 10);
    expect(v[4]).toBeCloseTo(2, 10);
    expect(v[5]).toBe(50);
  });

  it('sort_indices gives the order without changing the array', () => {
    const v = out(`a = array.from(30.0, 10.0, 20.0, 10.0)
up = array.sort_indices(a)
down = array.sort_indices(a, order.descending)
plot(array.get(up, 0))
plot(array.get(up, 1))
plot(array.get(up, 3))
plot(array.get(down, 0))
plot(array.get(down, 3))
plot(array.get(a, 0))`);
    expect(v).toEqual([1, 3, 0, 0, 3, 30]);
  });

  it('binary searches on a sorted array', () => {
    const v = out(`a = array.from(1.0, 3.0, 3.0, 5.0, 9.0)
plot(array.get(a, array.binary_search(a, 3.0)))
plot(array.binary_search(a, 4.0))
plot(array.binary_search_leftmost(a, 3.0))
plot(array.binary_search_rightmost(a, 3.0))
plot(array.binary_search_leftmost(a, 4.0))
plot(array.binary_search_rightmost(a, 4.0))
plot(array.binary_search_leftmost(a, 0.0))
plot(array.binary_search_rightmost(a, 10.0))`);
    expect(v).toEqual([3, -1, 1, 2, 2, 3, -1, 5]);
  });

  it('can be called as methods', () => {
    expect(out('a = array.from(4.0, 1.0)\nplot(a.range())\nplot(a.abs().sum())')).toEqual([3, 5]);
  });
});

describe('matrix functions: arithmetic', () => {
  it('sum, diff and mult with a number, a matrix or an array', () => {
    const v = out(`a = mk(2, 2, array.from(1.0, 2.0, 3.0, 4.0))
b = mk(2, 2, array.from(10.0, 20.0, 30.0, 40.0))
s = matrix.sum(a, b)
d = matrix.diff(b, a)
k = matrix.sum(a, 1.0)
p = matrix.mult(a, b)
q = matrix.mult(a, 2.0)
w = matrix.mult(a, array.from(1.0, 1.0))
plot(s.get(1, 1))
plot(d.get(0, 1))
plot(k.get(0, 0))
plot(p.get(0, 0))
plot(p.get(1, 1))
plot(q.get(1, 0))
plot(array.get(w, 0))
plot(array.get(w, 1))
plot(a.get(0, 0))`);
    expect(v).toEqual([44, 18, 2, 70, 220, 6, 3, 7, 1]);
    expect(fails('plot(matrix.mult(mk(2, 2, array.from(1.0, 2.0, 3.0, 4.0)), mk(3, 1, array.from(1.0, 2.0, 3.0))).get(0, 0))')).toThrow(/cannot multiply/);
    expect(fails('plot(matrix.sum(mk(2, 2, array.from(1.0, 2.0, 3.0, 4.0)), mk(1, 2, array.from(1.0, 2.0))).get(0, 0))')).toThrow(/same size/);
  });

  it('pow, with zero, a positive and a negative exponent', () => {
    const v = out(`m = mk(2, 2, array.from(4.0, 7.0, 2.0, 6.0))
p2 = matrix.pow(m, 2)
p0 = matrix.pow(m, 0)
pm = matrix.pow(m, -1)
plot(p2.get(0, 0))
plot(p2.get(0, 1))
plot(p2.get(1, 0))
plot(p2.get(1, 1))
plot(matrix.is_identity(p0) ? 1 : 0)
plot(pm.get(0, 1))`);
    expect(v.slice(0, 5)).toEqual([30, 70, 20, 50, 1]);
    expect(v[5]).toBeCloseTo(-0.7, 10);
  });

  it('kron', () => {
    const v = out(`k = matrix.kron(mk(2, 2, array.from(1.0, 2.0, 3.0, 4.0)), mk(1, 2, array.from(1.0, 10.0)))
plot(k.rows())
plot(k.columns())
plot(k.get(0, 2))
plot(k.get(1, 3))`);
    expect(v).toEqual([2, 4, 2, 40]);
  });
});

describe('matrix functions: linear algebra', () => {
  it('det, trace and the inverse', () => {
    const v = out(`m = mk(2, 2, array.from(4.0, 7.0, 2.0, 6.0))
inv = matrix.inv(m)
plot(matrix.det(m))
plot(matrix.trace(m))
plot(inv.get(0, 0))
plot(inv.get(0, 1))
plot(inv.get(1, 0))
plot(inv.get(1, 1))
plot(matrix.det(mk(3, 3, array.from(2.0, 0.0, 1.0, 1.0, 3.0, 2.0, 1.0, 1.0, 4.0))))`);
    expect(v[0]).toBeCloseTo(10, 10);
    expect(v[1]).toBe(10);
    expect(v.slice(2, 6)).toEqual([0.6, -0.7, -0.2, 0.4].map((x) => expect.closeTo(x, 10)));
    expect(v[6]).toBeCloseTo(18, 9);
  });

  it('a singular matrix has no inverse (na) and a determinant of 0', () => {
    const v = out(`s = mk(2, 2, array.from(1.0, 2.0, 2.0, 4.0))
plot(matrix.det(s))
plot(na(matrix.inv(s).get(0, 0)) ? 1 : 0)
plot(matrix.rank(s))`);
    expect(v).toEqual([0, 1, 1]);
  });

  it('rank and the pseudo inverse', () => {
    const v = out(`a = mk(3, 2, array.from(1.0, 0.0, 0.0, 1.0, 1.0, 1.0))
p = matrix.pinv(a)
plot(matrix.rank(a))
plot(p.rows())
plot(p.columns())
plot(p.get(0, 0))
plot(p.get(0, 1))
plot(p.get(1, 2))
d = mk(2, 2, array.from(1.0, 2.0, 2.0, 4.0))
q = matrix.pinv(d)
plot(q.get(0, 0))
plot(q.get(0, 1))
plot(q.get(1, 1))
plot(matrix.rank(mk(2, 3, array.from(1.0, 2.0, 3.0, 4.0, 5.0, 6.0))))
plot(matrix.pinv(mk(2, 3, array.from(1.0, 0.0, 0.0, 0.0, 1.0, 0.0))).rows())`);
    expect(v[0]).toBe(2);
    expect(v[1]).toBe(2);
    expect(v[2]).toBe(3);
    expect(v[3]).toBeCloseTo(2 / 3, 10);
    expect(v[4]).toBeCloseTo(-1 / 3, 10);
    expect(v[5]).toBeCloseTo(1 / 3, 10);
    expect(v[6]).toBeCloseTo(0.04, 10);
    expect(v[7]).toBeCloseTo(0.08, 10);
    expect(v[8]).toBeCloseTo(0.16, 10);
    expect(v[9]).toBe(2);
    expect(v[10]).toBe(3);
  });

  it('eigenvalues and eigenvectors of a symmetric matrix', () => {
    const v = out(`m = mk(2, 2, array.from(2.0, 1.0, 1.0, 2.0))
vals = matrix.eigenvalues(m)
vecs = matrix.eigenvectors(m)
plot(array.get(vals, 0))
plot(array.get(vals, 1))
plot(vecs.get(0, 0))
plot(vecs.get(1, 0))
plot(vecs.get(0, 1))
plot(vecs.get(1, 1))
c = mk(3, 3, array.from(4.0, 1.0, 0.0, 1.0, 3.0, 1.0, 0.0, 1.0, 2.0))
cv = matrix.eigenvalues(c)
plot(array.sum(cv))
plot(array.get(cv, 0) * array.get(cv, 1) * array.get(cv, 2))`);
    const r = Math.SQRT1_2;
    expect(v[0]).toBeCloseTo(1, 10);
    expect(v[1]).toBeCloseTo(3, 10);
    expect(v.slice(2, 6)).toEqual([r, -r, r, r].map((x) => expect.closeTo(x, 10)));
    expect(v[6]).toBeCloseTo(9, 9); // the trace
    expect(v[7]).toBeCloseTo(18, 8); // the determinant
  });

  it('says what it cannot do instead of giving a wrong answer', () => {
    expect(fails('plot(array.get(matrix.eigenvalues(mk(2, 2, array.from(1.0, 2.0, 3.0, 4.0))), 0))')).toThrow(/symmetric matrices only/);
    expect(fails('plot(matrix.det(mk(2, 3, array.from(1.0, 2.0, 3.0, 4.0, 5.0, 6.0))))')).toThrow(/square matrix/);
  });
});

describe('matrix functions: shape and content', () => {
  it('concat, reshape, reverse, submatrix', () => {
    const v = out(`a = mk(1, 2, array.from(1.0, 2.0))
matrix.concat(a, mk(2, 2, array.from(3.0, 4.0, 5.0, 6.0)))
plot(a.rows())
plot(a.get(2, 1))
matrix.reshape(a, 2, 3)
plot(a.columns())
plot(a.get(1, 0))
matrix.reverse(a)
plot(a.get(0, 0))
plot(a.get(1, 2))
s = matrix.submatrix(a, 0, 2, 1, 3)
plot(s.rows())
plot(s.columns())
plot(s.get(0, 0))`);
    expect(v).toEqual([3, 6, 3, 4, 6, 1, 2, 2, 5]);
    expect(fails('a = mk(2, 2, array.from(1.0, 2.0, 3.0, 4.0))\nmatrix.reshape(a, 3, 2)\nplot(1)')).toThrow(/cannot make 3 rows/);
    expect(fails('a = mk(2, 2, array.from(1.0, 2.0, 3.0, 4.0))\nmatrix.concat(a, mk(1, 3, array.from(1.0, 2.0, 3.0)))\nplot(1)')).toThrow(/same number of columns/);
  });

  it('sort by a column, swap rows and columns', () => {
    const v = out(`a = mk(3, 2, array.from(3.0, 1.0, 1.0, 9.0, 2.0, 5.0))
matrix.sort(a)
plot(a.get(0, 0))
plot(a.get(2, 1))
matrix.sort(a, 1, order.descending)
plot(a.get(0, 1))
plot(a.get(2, 1))
matrix.swap_rows(a, 0, 2)
plot(a.get(0, 1))
matrix.swap_columns(a, 0, 1)
plot(a.get(0, 0))`);
    expect(v).toEqual([1, 1, 9, 1, 1, 1]);
    expect(fails('a = mk(2, 2, array.from(1.0, 2.0, 3.0, 4.0))\nmatrix.swap_rows(a, 0, 5)\nplot(1)')).toThrow(/Row 5 is out of bounds/);
  });

  it('median and mode of all the elements', () => {
    expect(out(`a = mk(2, 3, array.from(5.0, 1.0, 3.0, 3.0, 9.0, 4.0))
plot(matrix.median(a))
plot(matrix.mode(a))
plot(a.median())`)).toEqual([3.5, 3, 3.5]);
  });

  it('knows the shape of a matrix', () => {
    const v = out(`z = mk(2, 2, array.from(0.0, 0.0, 0.0, 0.0))
i = mk(2, 2, array.from(1.0, 0.0, 0.0, 1.0))
d = mk(2, 2, array.from(2.0, 0.0, 0.0, 3.0))
ad = mk(2, 2, array.from(0.0, 2.0, 3.0, 0.0))
u = mk(2, 2, array.from(1.0, 2.0, 0.0, 3.0))
sy = mk(2, 2, array.from(1.0, 2.0, 2.0, 1.0))
an = mk(2, 2, array.from(0.0, 2.0, -2.0, 0.0))
st = mk(2, 2, array.from(0.5, 0.5, 0.2, 0.8))
r = mk(2, 3, array.from(1.0, 0.0, 1.0, 1.0, 1.0, 0.0))
plot(matrix.is_zero(z) ? 1 : 0)
plot(matrix.is_zero(i) ? 1 : 0)
plot(matrix.is_identity(i) ? 1 : 0)
plot(matrix.is_identity(d) ? 1 : 0)
plot(matrix.is_diagonal(d) ? 1 : 0)
plot(matrix.is_diagonal(u) ? 1 : 0)
plot(matrix.is_antidiagonal(ad) ? 1 : 0)
plot(matrix.is_antidiagonal(d) ? 1 : 0)
plot(matrix.is_triangular(u) ? 1 : 0)
plot(matrix.is_triangular(sy) ? 1 : 0)
plot(matrix.is_symmetric(sy) ? 1 : 0)
plot(matrix.is_symmetric(u) ? 1 : 0)
plot(matrix.is_antisymmetric(an) ? 1 : 0)
plot(matrix.is_antisymmetric(sy) ? 1 : 0)
plot(matrix.is_stochastic(st) ? 1 : 0)
plot(matrix.is_stochastic(u) ? 1 : 0)
plot(matrix.is_binary(r) ? 1 : 0)
plot(matrix.is_binary(d) ? 1 : 0)
plot(matrix.is_square(r) ? 1 : 0)
plot(matrix.is_square(z) ? 1 : 0)`);
    expect(v).toEqual([1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 1]);
  });
});
