/**
 * The matrix arithmetic behind the profile sampler and the reliability of a
 * scale.
 *
 * @module paracosm/engine/conversation-twin/matrix
 */

/** A square matrix, by rows. */
export type Matrix = readonly (readonly number[])[];

/**
 * The lower triangular matrix whose product with its own transpose is
 * `matrix` (Cholesky). Undefined when the matrix is not positive definite:
 * no distribution has it as its correlations. Only the lower triangle is
 * read.
 */
export function choleskyFactor(matrix: Matrix): number[][] | undefined {
  const lower: number[][] = [];
  for (let i = 0; i < matrix.length; i++) {
    const row: number[] = [];
    for (let j = 0; j < i; j++) {
      let rest = matrix[i][j];
      for (let k = 0; k < j; k++) rest -= row[k] * lower[j][k];
      row.push(rest / lower[j][j]);
    }
    let rest = matrix[i][i];
    for (const value of row) rest -= value * value;
    if (!(rest > 0)) return undefined;
    row.push(Math.sqrt(rest));
    lower.push(row);
  }
  return lower;
}
