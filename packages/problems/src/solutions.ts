import { fileURLToPath } from 'node:url';

/** A trusted, correct solution: used to check the test data, and later by the AI feature. */
export const solutionPath = (slug: string) =>
  fileURLToPath(new URL(`../solutions/${slug}.py`, import.meta.url));
