import {RuleTester} from 'eslint';
import {RuleTester as TSRuleTester} from '@typescript-eslint/rule-tester';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {preferArraySome} from './prefer-array-some.js';

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module'
  }
});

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

ruleTester.run('prefer-array-some', preferArraySome, {
  valid: [
    'if (arr.some(fn)) {}',
    'const found = arr.some(fn)',
    'if (!arr.some(fn)) {}',

    // find calls where the result is used
    'const item = arr.find(fn)',
    'const item = arr.find(x => x.id === 1)',
    'function foo() { return arr.find(fn); }',
    'obj.item = arr.find(fn)',

    // find with result used in expression
    'const item = arr.find(fn) || defaultValue',
    'const name = arr.find(fn)?.name',
    'processItem(arr.find(fn))',

    // find compared to other values
    'if (arr.find(fn) === someValue) {}',
    'if (arr.find(fn) !== someValue) {}',

    // strict equality with null
    'if (arr.find(fn) === null) {}',
    'if (arr.find(fn) !== null) {}',

    // loose equality
    'if (arr.find(fn) == undefined) {}',
    'if (arr.find(fn) != undefined) {}',
    'if (arr.find(fn) == null) {}',
    'if (arr.find(fn) != null) {}',

    // --- filter().length cases that should NOT be flagged ---

    // result used as a number, not a boolean existence check
    'const count = arr.filter(fn).length',
    'console.log(arr.filter(fn).length)',
    'function foo() { return arr.filter(fn).length }',
    'const n = arr.filter(fn).length + 1',
    'Math.max(arr.filter(fn).length, 1)',

    // quantity comparisons (not "does any exist?")
    'if (arr.filter(fn).length > 1) {}',
    'if (arr.filter(fn).length >= 2) {}',
    'if (arr.filter(fn).length === 3) {}',
    'if (arr.filter(fn).length !== 1) {}',
    'if (arr.filter(fn).length < 3) {}',
    'if (arr.filter(fn).length <= 2) {}',
    'if (2 > arr.filter(fn).length) {}',
    'if (3 === arr.filter(fn).length) {}',

    // filter() with no arguments — .some() would throw a TypeError
    'if (arr.filter().length > 0) {}',
    'if (arr.filter().length) {}',

    // always-true / always-false logic bugs — don't suggest some(), these are broken
    'if (arr.filter(fn).length >= 0) {}',
    'if (arr.filter(fn).length > -1) {}',
    'if (arr.filter(fn).length < 0) {}',
    'if (0 > arr.filter(fn).length) {}',

    // loose equality — only strict === / !== are flagged
    'if (arr.filter(fn).length == 0) {}',
    'if (arr.filter(fn).length != 0) {}'
  ],

  invalid: [
    // !arr.find(fn) -> !arr.some(fn)
    {
      code: 'if (!arr.find(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 18,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'if (!arr.some(fn)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'if (!arr.find(x => x.id === 1)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 31,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'if (!arr.some(x => x.id === 1)) {}'
            }
          ]
        }
      ]
    },

    // !!arr.find(fn) -> arr.some(fn)
    {
      code: 'if (!!arr.find(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 19,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'if (arr.some(fn)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'const exists = !!arr.find(fn);',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 16,
          endLine: 1,
          endColumn: 30,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'const exists = arr.some(fn);'
            }
          ]
        }
      ]
    },

    // arr.find(fn) in condition -> arr.some(fn)
    {
      code: 'if (arr.find(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 17,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'if (arr.some(fn)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'while (arr.find(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 8,
          endLine: 1,
          endColumn: 20,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'while (arr.some(fn)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'for (; arr.find(fn);) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 8,
          endLine: 1,
          endColumn: 20,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'for (; arr.some(fn);) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'do {} while (arr.find(fn))',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 14,
          endLine: 1,
          endColumn: 26,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'do {} while (arr.some(fn))'
            }
          ]
        }
      ]
    },
    {
      code: 'const result = arr.find(fn) ? "yes" : "no";',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 16,
          endLine: 1,
          endColumn: 28,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'const result = arr.some(fn) ? "yes" : "no";'
            }
          ]
        }
      ]
    },
    {
      code: 'if (arr.find(fn) && otherCondition) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 17,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'if (arr.some(fn) && otherCondition) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'if (otherCondition || arr.find(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 23,
          endLine: 1,
          endColumn: 35,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'if (otherCondition || arr.some(fn)) {}'
            }
          ]
        }
      ]
    },

    // arr.find(fn) === undefined -> !arr.some(fn)
    {
      code: 'if (arr.find(fn) === undefined) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 31,
          suggestions: [
            {
              messageId: 'suggestSomeUndefined',
              output: 'if (!arr.some(fn)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'if (undefined === arr.find(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 31,
          suggestions: [
            {
              messageId: 'suggestSomeUndefined',
              output: 'if (!arr.some(fn)) {}'
            }
          ]
        }
      ]
    },

    // arr.find(fn) !== undefined -> arr.some(fn)
    {
      code: 'if (arr.find(fn) !== undefined) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 31,
          suggestions: [
            {
              messageId: 'suggestSomeUndefined',
              output: 'if (arr.some(fn)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'const exists = arr.find(fn) !== undefined;',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 16,
          endLine: 1,
          endColumn: 42,
          suggestions: [
            {
              messageId: 'suggestSomeUndefined',
              output: 'const exists = arr.some(fn);'
            }
          ]
        }
      ]
    },

    // void 0 (alternative to undefined)
    {
      code: 'if (arr.find(fn) === void 0) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 28,
          suggestions: [
            {
              messageId: 'suggestSomeUndefined',
              output: 'if (!arr.some(fn)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'if (arr.find(fn) !== void 0) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 28,
          suggestions: [
            {
              messageId: 'suggestSomeUndefined',
              output: 'if (arr.some(fn)) {}'
            }
          ]
        }
      ]
    },

    // member expressions and what not
    {
      code: 'if (this.items.find(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 24,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'if (this.items.some(fn)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'if (obj.data.arr.find(x => x.id === id)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 40,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'if (obj.data.arr.some(x => x.id === id)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'if (getArray().find(item => item.active)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 41,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'if (getArray().some(item => item.active)) {}'
            }
          ]
        }
      ]
    },

    // with thisArg parameter
    {
      code: 'if (arr.find(fn, thisArg)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 26,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'if (arr.some(fn, thisArg)) {}'
            }
          ]
        }
      ]
    },

    // --- filter().length cases ---

    // filter().length > 0 -> arr.some(fn)
    {
      code: 'if (arr.filter(fn).length > 0) {}',
      output: 'if (arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 30
        }
      ]
    },
    {
      code: 'if (arr.filter(x => x.active).length > 0) {}',
      output: 'if (arr.some(x => x.active)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 41
        }
      ]
    },

    // filter().length !== 0 -> arr.some(fn)
    {
      code: 'if (arr.filter(fn).length !== 0) {}',
      output: 'if (arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 32
        }
      ]
    },

    // filter().length >= 1 -> arr.some(fn)
    {
      code: 'if (arr.filter(fn).length >= 1) {}',
      output: 'if (arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 31
        }
      ]
    },

    // filter().length === 0 -> !arr.some(fn)
    {
      code: 'if (arr.filter(fn).length === 0) {}',
      output: 'if (!arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 32
        }
      ]
    },

    // filter().length < 1 -> !arr.some(fn)
    {
      code: 'if (arr.filter(fn).length < 1) {}',
      output: 'if (!arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 30
        }
      ]
    },

    // flipped operands: 0 < filter().length -> arr.some(fn)
    {
      code: 'if (0 < arr.filter(fn).length) {}',
      output: 'if (arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 30
        }
      ]
    },
    {
      code: 'if (0 !== arr.filter(fn).length) {}',
      output: 'if (arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 32
        }
      ]
    },
    {
      code: 'if (1 <= arr.filter(fn).length) {}',
      output: 'if (arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 31
        }
      ]
    },
    {
      code: 'if (0 === arr.filter(fn).length) {}',
      output: 'if (!arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 32
        }
      ]
    },
    {
      code: 'if (1 > arr.filter(fn).length) {}',
      output: 'if (!arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 30
        }
      ]
    },

    // filter().length in boolean context (truthy)
    {
      code: 'if (arr.filter(fn).length) {}',
      output: 'if (arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 26
        }
      ]
    },
    {
      code: 'while (arr.filter(fn).length) {}',
      output: 'while (arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 8,
          endLine: 1,
          endColumn: 29
        }
      ]
    },
    {
      code: 'const result = arr.filter(fn).length ? "yes" : "no";',
      output: 'const result = arr.some(fn) ? "yes" : "no";',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 16,
          endLine: 1,
          endColumn: 37
        }
      ]
    },

    // !filter().length -> !arr.some(fn)
    {
      code: 'if (!arr.filter(fn).length) {}',
      output: 'if (!arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 27
        }
      ]
    },

    // !!filter().length -> arr.some(fn)
    {
      code: 'if (!!arr.filter(fn).length) {}',
      output: 'if (arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 28
        }
      ]
    },
    {
      code: 'const exists = !!arr.filter(fn).length;',
      output: 'const exists = arr.some(fn);',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 16,
          endLine: 1,
          endColumn: 39
        }
      ]
    },

    // with thisArg
    {
      code: 'if (arr.filter(fn, thisArg).length > 0) {}',
      output: 'if (arr.some(fn, thisArg)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 39
        }
      ]
    },

    // member expression / chained object access
    {
      code: 'if (this.items.filter(fn).length > 0) {}',
      output: 'if (this.items.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 37
        }
      ]
    },
    {
      code: 'if (obj.data.arr.filter(x => x.id === id).length > 0) {}',
      output: 'if (obj.data.arr.some(x => x.id === id)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 53
        }
      ]
    },
    {
      code: 'if (getArray().filter(item => item.active).length > 0) {}',
      output: 'if (getArray().some(item => item.active)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 54
        }
      ]
    },

    // bracket notation for .length
    {
      code: 'if (arr.filter(fn)["length"] > 0) {}',
      output: 'if (arr.some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 33
        }
      ]
    },

    // used in logical expression
    {
      code: 'if (arr.filter(fn).length > 0 && otherCondition) {}',
      output: 'if (arr.some(fn) && otherCondition) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 30
        }
      ]
    },

    // assignment context (exists as boolean)
    {
      code: 'const exists = arr.filter(fn).length > 0;',
      output: 'const exists = arr.some(fn);',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 16,
          endLine: 1,
          endColumn: 41
        }
      ]
    },

    // chained filter — fixes the outer .filter().length, leaves inner .filter() in place;
    // arr.filter(fn1).some(fn2) is correct, just not maximally optimal
    {
      code: 'if (arr.filter(fn1).filter(fn2).length > 0) {}',
      output: 'if (arr.filter(fn1).some(fn2)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 43
        }
      ]
    },

    // arrays which need parentheses when used as the object of a property access
    {
      code: '(a ?? b).filter(fn).length === 0',
      output: '!(a ?? b).some(fn)',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 33
        }
      ]
    },
    {
      code: '(a ?? b).find(fn) === undefined',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 32,
          suggestions: [
            {
              messageId: 'suggestSomeUndefined',
              output: '!(a ?? b).some(fn)'
            }
          ]
        }
      ]
    },
    {
      code: 'if ((a ?? b).find(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 22,
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'if ((a ?? b).some(fn)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'if ((a ?? b).filter(fn).length) {}',
      output: 'if ((a ?? b).some(fn)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 5,
          endLine: 1,
          endColumn: 31
        }
      ]
    },
    {
      code: '(x ? a : b).filter(fn).length === 0',
      output: '!(x ? a : b).some(fn)',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 36
        }
      ]
    },
    {
      code: 'async function f() { return (await x).filter(fn).length === 0; }',
      output: 'async function f() { return !(await x).some(fn); }',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 29,
          endLine: 1,
          endColumn: 62
        }
      ]
    },
    {
      code: '(a, b).filter(fn).length > 0',
      output: '(a, b).some(fn)',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 29
        }
      ]
    },

    // sequence expression arguments must stay parenthesised
    {
      code: 'arr.filter((a, fn)).length === 0',
      output: '!arr.some((a, fn))',
      errors: [
        {
          messageId: 'preferArraySome',
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 33
        }
      ]
    }
  ]
});

typedRuleTester.run('prefer-array-some (typed)', preferArraySome as never, {
  valid: [],
  invalid: [
    // elements can't be falsy, so the fix keeps the result
    {
      code: 'declare const arr: {id: number}[]; if (arr.find((x) => x.id === 1)) {}',
      output:
        'declare const arr: {id: number}[]; if (arr.some((x) => x.id === 1)) {}',
      errors: [{messageId: 'preferArraySome'}]
    },
    {
      code: 'declare const arr: ("a" | "b")[]; if (!arr.find((x) => x === "a")) {}',
      output:
        'declare const arr: ("a" | "b")[]; if (!arr.some((x) => x === "a")) {}',
      errors: [{messageId: 'preferArraySome'}]
    },
    {
      code: 'declare const arr: readonly [1, true]; const has = !!arr.find(Boolean);',
      output:
        'declare const arr: readonly [1, true]; const has = arr.some(Boolean);',
      errors: [{messageId: 'preferArraySome'}]
    },
    {
      code: 'function f<T extends object>(arr: T[]) { return arr.find(Boolean) ? 1 : 2; }',
      output:
        'function f<T extends object>(arr: T[]) { return arr.some(Boolean) ? 1 : 2; }',
      errors: [{messageId: 'preferArraySome'}]
    },
    // elements can be falsy (0, "", false, null), so it's only a suggestion
    {
      code: 'declare const arr: number[]; if (arr.find((x) => x < 1)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output:
                'declare const arr: number[]; if (arr.some((x) => x < 1)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'declare const arr: string[]; if (!arr.find((x) => x.length < 2)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output:
                'declare const arr: string[]; if (!arr.some((x) => x.length < 2)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'declare const arr: boolean[]; if (arr.find((x) => !x)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output:
                'declare const arr: boolean[]; if (arr.some((x) => !x)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'declare const arr: (0 | 1)[]; if (arr.find((x) => x === 0)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output:
                'declare const arr: (0 | 1)[]; if (arr.some((x) => x === 0)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'declare const arr: ({id: number} | null)[]; if (arr.find((x) => x === null)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output:
                'declare const arr: ({id: number} | null)[]; if (arr.some((x) => x === null)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'declare const arr: Uint8Array; if (arr.find((x) => x === 0)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output:
                'declare const arr: Uint8Array; if (arr.some((x) => x === 0)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'declare const arr: any[]; if (arr.find(Boolean)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'declare const arr: any[]; if (arr.some(Boolean)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'declare const arr: unknown[]; if (arr.find(Boolean)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'declare const arr: unknown[]; if (arr.some(Boolean)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'declare const arr: any; if (arr.find(Boolean)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output: 'declare const arr: any; if (arr.some(Boolean)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'function f<T>(arr: T[]) { return arr.find(Boolean) ? 1 : 2; }',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output:
                'function f<T>(arr: T[]) { return arr.some(Boolean) ? 1 : 2; }'
            }
          ]
        }
      ]
    },
    {
      code: 'declare const arr: (string & {__brand: 1})[]; if (arr.find(Boolean)) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output:
                'declare const arr: (string & {__brand: 1})[]; if (arr.some(Boolean)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'function f<T extends string>(arr: T[]) { return arr.find(Boolean) ? 1 : 2; }',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeFalsy',
              output:
                'function f<T extends string>(arr: T[]) { return arr.some(Boolean) ? 1 : 2; }'
            }
          ]
        }
      ]
    },
    // compared to undefined: only an undefined element changes the result
    {
      code: 'declare const arr: void[]; if (arr.find(Boolean) !== undefined) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeUndefined',
              output: 'declare const arr: void[]; if (arr.some(Boolean)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'declare const arr: number[]; if (arr.find((x) => x === 0) !== undefined) {}',
      output: 'declare const arr: number[]; if (arr.some((x) => x === 0)) {}',
      errors: [{messageId: 'preferArraySome'}]
    },
    {
      code: 'declare const arr: (string | null)[]; const none = arr.find((x) => !x) === undefined;',
      output:
        'declare const arr: (string | null)[]; const none = !arr.some((x) => !x);',
      errors: [{messageId: 'preferArraySome'}]
    },
    {
      code: 'declare const arr: (string | undefined)[]; if (arr.find((x) => !x) !== undefined) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeUndefined',
              output:
                'declare const arr: (string | undefined)[]; if (arr.some((x) => !x)) {}'
            }
          ]
        }
      ]
    },
    {
      code: 'declare const arr: unknown[]; if (arr.find(Boolean) !== undefined) {}',
      errors: [
        {
          messageId: 'preferArraySome',
          suggestions: [
            {
              messageId: 'suggestSomeUndefined',
              output: 'declare const arr: unknown[]; if (arr.some(Boolean)) {}'
            }
          ]
        }
      ]
    },
    // filter().length is unaffected by the element type
    {
      code: 'declare const arr: number[]; if (arr.filter((x) => x < 1).length > 0) {}',
      output: 'declare const arr: number[]; if (arr.some((x) => x < 1)) {}',
      errors: [{messageId: 'preferArraySome'}]
    }
  ]
});
