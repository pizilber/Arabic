import globals from 'globals';
import { exported } from './tools/modules.mjs';

// A name that one of our modules exports is ours, even where the browser has one like it. Then a missing import is seen
const environment = { ...globals.browser, ...globals.serviceworker, ...globals.node };
for (const name of exported.keys()) delete environment[name];

export default [
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: { ecmaVersion: 2025, sourceType: 'module', globals: environment },
    linterOptions: { reportUnusedDisableDirectives: true },
    rules: {
      // mistakes
      'no-undef': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-const-assign': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      'no-self-assign': 'error',
      'no-unsafe-finally': 'error',
      'no-cond-assign': ['error', 'except-parens'],
      // the code stays easy to read and to change
      'one-var': ['error', { initialized: 'never', uninitialized: 'consecutive' }],
      'prefer-const': ['error', { destructuring: 'all' }],
      curly: ['error', 'multi-line', 'consistent'],
      'no-else-return': 'error',
      'object-shorthand': 'error',
      'max-len': [
        'error',
        { code: 120, comments: 120, ignoreStrings: true, ignoreTemplateLiterals: true, ignoreRegExpLiterals: true },
      ],
      'max-lines': ['error', 400],
      'max-depth': ['error', 5],
      complexity: ['error', 22],
    },
  },
  { files: ['**/*-worklet.js'], languageOptions: { globals: globals.audioWorklet } },
];
