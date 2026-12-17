import {RuleTester} from 'eslint';
import css from '@eslint/css';
import eslintJson from '@eslint/json';
import * as jsonParser from 'jsonc-eslint-parser';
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
    {code: 'const x = a ?? b;', options: [{target: 'widely available'}]},
    {
      code: 'const u = new URLPattern();',
      options: [{target: 'newly available'}]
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
      options: [{target: 'widely available'}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'urlpattern', target: 'widely available'},
          line: 1,
          column: 15,
          endLine: 1,
          endColumn: 25
        }
      ]
    },
    {
      code: 'Temporal.Now.instant();',
      options: [{target: 'newly available'}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'temporal', target: 'newly available'},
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
    {code: 'const x: number = a ?? 1;', options: [{target: 'widely available'}]}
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
      options: [{target: 'widely available'}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'set-methods', target: 'widely available'},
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
      options: [{target: 'widely available'}],
      errors: [
        {
          messageId: 'unsupported',
          data: {feature: 'anchor-positioning', target: 'widely available'},
          line: 1,
          column: 6,
          endLine: 1,
          endColumn: 17
        }
      ]
    }
  ]
});

const jsonRuleTester = new RuleTester({
  files: ['**/*.json'],
  language: 'json/jsonc',
  plugins: {json: eslintJson}
});
const jsoncParserRuleTester = new RuleTester({
  languageOptions: {parser: jsonParser}
});

const tsconfigTests = {
  valid: [
    // no target allows everything
    {
      code: '{"compilerOptions": {"target": "esnext"}}',
      filename: 'tsconfig.json'
    },
    // matches the Baseline target
    {
      code: '{"compilerOptions": {"target": "es5"}}',
      filename: 'tsconfig.json',
      options: [{target: 2016}]
    },
    {
      code: '{"compilerOptions": {"target": "ES2021"}}',
      filename: 'tsconfig.json',
      options: [{target: 2020}]
    },
    {
      code: '{"compilerOptions": {"target": "es2025"}}',
      filename: 'tsconfig.json',
      options: [{target: 'widely available'}]
    },
    // unknown tsconfig target
    {
      code: '{"compilerOptions": {"target": "nope"}}',
      filename: 'tsconfig.json',
      options: [{target: 2015}]
    },
    // nested target is ignored
    {
      code: '{"foo": {"compilerOptions": {"target": "esnext"}}}',
      filename: 'tsconfig.json',
      options: [{target: 2020}]
    },
    // not a tsconfig
    {
      code: '{"compilerOptions": {"target": "esnext"}}',
      filename: 'other.json',
      options: [{target: 2020}]
    }
  ],
  invalid: [
    {
      code: '{"compilerOptions": {"target": "es2022"}}',
      filename: 'tsconfig.json',
      options: [{target: 2020}],
      errors: [
        {
          messageId: 'configTargetTooNew',
          data: {
            config: 'tsconfig',
            configTarget: 'es2022',
            target: '2020',
            suggestion: 'es2021',
            baseline: '2023'
          },
          line: 1,
          column: 32,
          endLine: 1,
          endColumn: 40
        }
      ]
    },
    // can't raise Baseline to cover a non-Baseline target
    {
      code: '{"compilerOptions": {"target": "esnext"}}',
      filename: 'tsconfig.build.json',
      options: [{target: 'newly available'}],
      errors: [
        {
          messageId: 'configTargetTooNewFixed',
          data: {
            config: 'tsconfig',
            configTarget: 'esnext',
            target: 'newly available',
            suggestion: 'es2025'
          }
        }
      ]
    },
    {
      code: '{"compilerOptions": {"target": "es2017"}}',
      filename: 'tsconfig.json',
      options: [{target: 2020}],
      errors: [
        {
          messageId: 'configTargetTooOld',
          data: {
            config: 'tsconfig',
            configTarget: 'es2017',
            target: '2020',
            suggestion: 'es2021',
            baseline: '2017'
          }
        }
      ]
    },
    // same Baseline year, so lowering Baseline isn't an option
    {
      code: '{"compilerOptions": {"target": "es2020"}}',
      filename: 'tsconfig.json',
      options: [{target: 2020}],
      errors: [
        {
          messageId: 'configTargetTooOldFixed',
          data: {
            config: 'tsconfig',
            configTarget: 'es2020',
            target: '2020',
            suggestion: 'es2021'
          }
        }
      ]
    },
    // es5 predates Baseline, so there's no year to lower to
    {
      code: '{"compilerOptions": {"target": "es5"}}',
      filename: 'tsconfig.json',
      options: [{target: 'widely available'}],
      errors: [
        {
          messageId: 'configTargetTooOldFixed',
          data: {
            config: 'tsconfig',
            configTarget: 'es5',
            target: 'widely available',
            suggestion: 'es2025'
          }
        }
      ]
    }
  ]
};

jsonRuleTester.run(
  'use-baseline (tsconfig, @eslint/json)',
  useBaseline as never,
  tsconfigTests
);
jsoncParserRuleTester.run(
  'use-baseline (tsconfig, jsonc-eslint-parser)',
  useBaseline as never,
  tsconfigTests
);

const tsdownRuleTester = new TSRuleTester();

tsdownRuleTester.run('use-baseline (tsdown)', useBaseline, {
  valid: [
    // no target allows everything
    {
      code: "export default {target: 'esnext'};",
      filename: 'tsdown.config.ts'
    },
    // matches the Baseline target
    {
      code: "export default defineConfig({target: 'es2021'});",
      filename: 'tsdown.config.ts',
      options: [{target: 2020}]
    },
    // browser and runtime targets
    {
      code: "export default {target: 'chrome100'};",
      filename: 'tsdown.config.ts',
      options: [{target: 2015}]
    },
    {
      code: "export default {target: ['es2022', 'node20.18']};",
      filename: 'tsdown.config.ts',
      options: [{target: 2020}]
    },
    // not ECMAScript targets tsdown accepts
    {
      code: "export default {target: 'es5'};",
      filename: 'tsdown.config.ts',
      options: [{target: 'widely available'}]
    },
    // no transform
    {
      code: 'export default {target: false};',
      filename: 'tsdown.config.ts',
      options: [{target: 2020}]
    },
    // computed configs
    {
      code: "export default defineConfig(() => ({target: 'esnext'}));",
      filename: 'tsdown.config.ts',
      options: [{target: 2020}]
    },
    {
      code: "const target = 'esnext';\nexport default {target};",
      filename: 'tsdown.config.ts',
      options: [{target: 2020}]
    },
    // nested target is ignored
    {
      code: "export default {css: {target: 'esnext'}};",
      filename: 'tsdown.config.ts',
      options: [{target: 2020}]
    },
    // not a tsdown config
    {
      code: "export default {target: 'esnext'};",
      filename: 'other.ts',
      options: [{target: 2020}]
    }
  ],
  invalid: [
    {
      code: "export default defineConfig({target: 'es2022'});",
      filename: 'tsdown.config.ts',
      options: [{target: 2020}],
      errors: [
        {
          messageId: 'configTargetTooNew',
          data: {
            config: 'tsdown',
            configTarget: 'es2022',
            target: '2020',
            suggestion: 'es2021',
            baseline: '2023'
          },
          line: 1,
          column: 38,
          endLine: 1,
          endColumn: 46
        }
      ]
    },
    {
      code: "export default {target: 'esnext'};",
      filename: 'tsdown.config.mts',
      options: [{target: 'newly available'}],
      errors: [
        {
          messageId: 'configTargetTooNewFixed',
          data: {
            config: 'tsdown',
            configTarget: 'esnext',
            target: 'newly available',
            suggestion: 'es2025'
          }
        }
      ]
    },
    {
      code: "export default {'target': 'es2017'} satisfies UserConfig;",
      filename: 'tsdown.config.ts',
      options: [{target: 2020}],
      errors: [
        {
          messageId: 'configTargetTooOld',
          data: {
            config: 'tsdown',
            configTarget: 'es2017',
            target: '2020',
            suggestion: 'es2021',
            baseline: '2017'
          }
        }
      ]
    },
    // es2015 is the oldest tsdown target, and is outside Baseline 2016
    {
      code: "export default {target: 'es2020'};",
      filename: 'tsdown.config.ts',
      options: [{target: 2016}],
      errors: [
        {
          messageId: 'configTargetUnavailable',
          data: {
            config: 'tsdown',
            configTarget: 'es2020',
            target: '2016',
            suggestion: 'es2015',
            baseline: '2020'
          }
        }
      ]
    },
    {
      code: "export default {target: 'es2015'};",
      filename: 'tsdown.config.mjs',
      options: [{target: 2016}],
      errors: [
        {
          messageId: 'configTargetUnavailable',
          data: {
            config: 'tsdown',
            configTarget: 'es2015',
            target: '2016',
            suggestion: 'es2015',
            baseline: '2017'
          }
        }
      ]
    },
    // es6 is an alias of es2015
    {
      code: "export default {target: 'ES6'};",
      filename: 'tsdown.config.ts',
      options: [{target: 2016}],
      errors: [
        {
          messageId: 'configTargetUnavailable',
          data: {
            config: 'tsdown',
            configTarget: 'ES6',
            target: '2016',
            suggestion: 'es2015',
            baseline: '2017'
          }
        }
      ]
    },
    {
      code: "export default {target: 'es6'};",
      filename: 'tsdown.config.ts',
      options: [{target: 2020}],
      errors: [
        {
          messageId: 'configTargetTooOld',
          data: {
            config: 'tsdown',
            configTarget: 'es6',
            target: '2020',
            suggestion: 'es2021',
            baseline: '2017'
          }
        }
      ]
    },
    // esnext isn't in Baseline, so raise to what the minimum needs
    {
      code: "export default {target: 'esnext'};",
      filename: 'tsdown.config.ts',
      options: [{target: 2016}],
      errors: [
        {
          messageId: 'configTargetUnavailable',
          data: {
            config: 'tsdown',
            configTarget: 'esnext',
            target: '2016',
            suggestion: 'es2015',
            baseline: '2017'
          }
        }
      ]
    },
    // every config is checked
    {
      code: "export default defineConfig([{target: 'es2022'}, {target: 'es2017'}]);",
      filename: 'tsdown.config.ts',
      options: [{target: 2020}],
      errors: [
        {messageId: 'configTargetTooNew', column: 39},
        {messageId: 'configTargetTooOld', column: 59}
      ]
    },
    // features are still detected
    {
      code: "const x = a ?? b;\nexport default {target: 'es2022'};",
      filename: 'tsdown.config.ts',
      options: [{target: 2019}],
      errors: [
        {messageId: 'unsupported', line: 1},
        {messageId: 'configTargetTooNew', line: 2}
      ]
    }
  ]
});
