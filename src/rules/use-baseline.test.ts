import {RuleTester} from 'eslint';
import css from '@eslint/css';
import {RuleTester as TSRuleTester} from '@typescript-eslint/rule-tester';
import {useBaseline} from './use-baseline.js';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';

const rootDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const typedRuleTester = new TSRuleTester({
  languageOptions: {
    parserOptions: {
      projectService: {
        allowDefaultProject: ['*.ts'],
        defaultProject: './tsconfig.json'
      },
      tsconfigRootDir: rootDir
    }
  }
});
const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module'
  }
});

ruleTester.run('use-baseline (untyped)', useBaseline as never, {
  valid: [
    // no target allows everything
    'Temporal.Now.instant();',
    {code: 'Temporal.Now.instant();', options: [{}]},

    // year target
    {code: 'const x = a ?? b;', options: [{target: 2020}]},
    {code: 'const x = a ?? b;', options: [{target: 2024}]},

    // status targets
    {code: 'const x = a ?? b;', options: [{target: 'high'}]},
    {code: 'const u = new URLPattern();', options: [{target: 'low'}]},

    // status alias targets
    {code: 'const x = a ?? b;', options: [{target: 'widely-available'}]},
    {
      code: 'const u = new URLPattern();',
      options: [{target: 'newly-available'}]
    },

    // unknown to baseline
    {code: 'foo();', options: [{target: 2015}]}
  ],
  invalid: [
    {
      code: 'const x = a ?? b;',
      options: [{target: 2019}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'nullish-coalescing', target: '2019'},
          line: 1,
          column: 11,
          endLine: 1,
          endColumn: 17
        }
      ]
    },
    {
      code: 'const u = new URLPattern();',
      options: [{target: 'high'}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'urlpattern', target: 'high'},
          line: 1,
          column: 15,
          endLine: 1,
          endColumn: 25
        }
      ]
    },
    {
      code: 'Temporal.Now.instant();',
      options: [{target: 'low'}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'temporal', target: 'low'},
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 9
        }
      ]
    },
    {
      code: 'const u = new URLPattern();',
      options: [{target: 'widely-available'}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'urlpattern', target: 'widely-available'},
          line: 1,
          column: 15,
          endLine: 1,
          endColumn: 25
        }
      ]
    },
    {
      code: 'Temporal.Now.instant();',
      options: [{target: 'newly-available'}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'temporal', target: 'newly-available'},
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 9
        }
      ]
    },
    {
      // not baseline at all, so no year satisfies it
      code: 'Temporal.Now.instant();',
      options: [{target: 2099}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'temporal', target: '2099'}
        }
      ]
    },
    {
      // every occurrence is reported
      code: 'const a = x ?? y;\nconst b = z ?? w;',
      options: [{target: 2019}],
      errors: [
        {messageId: 'unsupported', line: 1, column: 11},
        {messageId: 'unsupported', line: 2, column: 11}
      ]
    }
  ]
});

typedRuleTester.run('use-baseline (typed)', useBaseline, {
  valid: [
    'const x: number = a ?? 1;',
    {code: 'const x: number = a ?? 1;', options: [{target: 2020}]},
    {code: 'const x: number = a ?? 1;', options: [{target: 'high'}]}
  ],
  invalid: [
    {
      code: 'declare const a: number | null;\nconst x: number = a ?? 1;',
      options: [{target: 2019}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'nullish-coalescing', target: '2019'},
          line: 2,
          column: 19
        }
      ]
    },
    {
      // only detectable with type information
      code: 'function f(s: Set<number>) {\n  return s.union(s);\n}',
      options: [{target: 'high'}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'set-methods', target: 'high'},
          line: 2,
          column: 12,
          endLine: 2,
          endColumn: 17
        }
      ]
    }
  ]
});

const cssRuleTester = new RuleTester({
  plugins: {css},
  language: 'css/css'
});

cssRuleTester.run('use-baseline (css)', useBaseline as never, {
  valid: [
    // no target allows everything
    {code: 'a { text-wrap: balance; }', filename: 'test.css'},
    {
      code: 'a { color: red; }',
      filename: 'test.css',
      options: [{target: 2019}]
    },
    {
      code: 'a { text-wrap: balance; }',
      filename: 'test.css',
      options: [{target: 2024}]
    },
    // guarded by feature detection
    {
      code: '@supports (text-wrap: balance) { a { text-wrap: balance; } }',
      filename: 'test.css',
      options: [{target: 2023}]
    }
  ],
  invalid: [
    {
      code: 'a { text-wrap: balance; }',
      filename: 'test.css',
      options: [{target: 2023}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'text-wrap', target: '2023'},
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 14
        },
        {
          messageId: 'unsupported',
          data: {feature: 'text-wrap-balance', target: '2023'},
          line: 1,
          column: 16,
          endLine: 1,
          endColumn: 23
        }
      ]
    },
    {
      code: '.a { anchor-name: --a; }',
      filename: 'test.css',
      options: [{target: 'high'}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'anchor-positioning', target: 'high'},
          line: 1,
          column: 6,
          endLine: 1,
          endColumn: 17
        }
      ]
    }
  ]
});
