export type SeedProblem = {
  slug: string;
  title: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  statement: string;
  /** In order. Programs read `input` from stdin and print to stdout. */
  tests: { input: string; output: string; sample?: true }[];
};

export const problems: SeedProblem[] = [
  {
    slug: 'two-sum',
    title: 'Two Sum',
    difficulty: 'EASY',
    statement: `Find two different positions in a list whose numbers add up to a target.

Input: the first line has n and the target. The second line has n integers.
Output: the two 0-based positions, smaller first, separated by a space.

Exactly one pair works. 2 <= n <= 10^5, and every number is between -10^9 and 10^9.`,
    tests: [
      { input: '4 9\n2 7 11 15\n', output: '0 1\n', sample: true },
      { input: '3 6\n3 2 4\n', output: '1 2\n', sample: true },
      { input: '2 6\n3 3\n', output: '0 1\n' },
      { input: '5 -8\n-1 -2 -3 -4 -5\n', output: '2 4\n' },
      { input: '4 0\n0 4 3 0\n', output: '0 3\n' },
    ],
  },
  {
    slug: 'valid-parentheses',
    title: 'Valid Parentheses',
    difficulty: 'EASY',
    statement: `Decide whether every bracket is closed by the same type, in the right order.

Input: one line containing only the characters ()[]{}.
Output: YES or NO.

The line has between 1 and 10^5 characters.`,
    tests: [
      { input: '()[]{}\n', output: 'YES\n', sample: true },
      { input: '(]\n', output: 'NO\n', sample: true },
      { input: '([)]\n', output: 'NO\n' },
      { input: '{[()]}\n', output: 'YES\n' },
      { input: '((\n', output: 'NO\n' },
      { input: ')\n', output: 'NO\n' },
    ],
  },
  {
    slug: 'maximum-subarray',
    title: 'Maximum Subarray',
    difficulty: 'MEDIUM',
    statement: `Find the largest sum of a non-empty run of neighbouring numbers.

Input: the first line has n. The second line has n integers.
Output: the largest sum.

1 <= n <= 10^5, and every number is between -10^4 and 10^4.`,
    tests: [
      { input: '9\n-2 1 -3 4 -1 2 1 -5 4\n', output: '6\n', sample: true },
      { input: '1\n1\n', output: '1\n', sample: true },
      { input: '3\n-3 -1 -2\n', output: '-1\n' },
      { input: '5\n5 4 -1 7 8\n', output: '23\n' },
      { input: '4\n8 -19 5 -4\n', output: '8\n' },
    ],
  },
];
