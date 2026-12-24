import {RuleTester} from 'eslint';
import {preferTimerArgs} from './prefer-timer-args.js';

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module'
  }
});

ruleTester.run('prefer-timer-args', preferTimerArgs, {
  valid: [
    // Already using timer args correctly
    'setTimeout(doSomething, 100)',
    'setTimeout(doSomething, 100, a, b)',

    // Arrow functions with block bodies (multiple statements or return)
    'setTimeout(() => { doSomething(a, b); }, 100)',
    'setTimeout(() => { console.log("hi"); doSomething(); }, 100)',
    'setTimeout(() => { return doSomething(a); }, 100)',

    // Arrow functions with parameters
    'setTimeout((x) => doSomething(x), 100)',

    // Function expressions
    'setTimeout(function() { doSomething(); }, 100)',

    // Non-timer calls
    'requestAnimationFrame(() => render())',

    // Arrow function body is not a call expression
    'setTimeout(() => a + b, 100)',
    'setTimeout(() => obj.prop, 100)',

    // bind() with non-null/undefined context (skipped, could change behavior)
    'setTimeout(fn.bind(this, a, b), 100)',
    'setTimeout(fn.bind(obj, a, b), 100)',

    // bind() with no arguments
    'setTimeout(fn.bind(), 100)',

    // Non-bind method calls
    'setTimeout(fn.call(null, a, b), 100)',
    'setTimeout(fn.apply(null, args), 100)',

    // Unsafe transformations - arguments contain call expressions
    'setTimeout(() => fn(getData()), 100)',
    'setTimeout(() => fn(obj.method()), 100)',
    'setTimeout(() => fn(a + getData()), 100)',
    'setTimeout(() => fn([getData()]), 100)',
    'setTimeout(() => fn({key: getData()}), 100)',
    'setTimeout(fn.bind(null, getData()), 100)',

    // Unsafe transformations - arguments mutate state
    'setTimeout(() => fn(i++), 100)',
    'setTimeout(() => fn(--i), 100)',
    'setTimeout(() => fn(delete obj.key), 100)',
    'setTimeout(fn.bind(null, i++), 100)',

    // Unsafe transformations - template literals containing calls
    'setTimeout(() => fn(`${getData()}`), 100)',
    'setTimeout(() => fn(`${i++}`), 100)',

    // Member expressions may change between scheduling and firing
    'setTimeout(() => fn(obj.prop), 100)',
    'setTimeout(() => fn(obj[key]), 100)',
    'setTimeout(() => fn(a, obj.prop), 100)',
    'setTimeout(() => fn(obj.prop + 1), 100)',
    'setTimeout(() => fn([obj.prop]), 100)',
    'setTimeout(() => fn({key: obj.prop}), 100)',
    'setTimeout(() => fn(`${obj.prop}`), 100)',

    // Reassigned bindings may change between scheduling and firing
    'let a = 1; setTimeout(() => fn(a), 100); a = 2;',
    'let a; a = 1; setTimeout(() => fn(a), 100);',
    'let a = 1; setTimeout(() => fn(a + 1), 100); a++;',
    'let a = 1; setTimeout(() => fn(`${a}`), 100); a += 1;',
    'let fn = f; setTimeout(() => fn(), 100); fn = g;',
    'function f(a) { a = 2; setTimeout(() => fn(a), 100); }',

    // Bindings that don't have a value yet when the timer is set
    'const id = setInterval(() => poll(id), 100);',
    'let id = setInterval(() => poll(`${id}`), 100);',
    'setTimeout(() => later(), 100); const later = () => {};',
    'setTimeout(() => fn(a), 100); var a = 1;',
    'setTimeout(() => fn(A), 100); class A {}',

    // Spread contents may change between scheduling and firing
    'setTimeout(() => fn(...args), 100)',
    'setTimeout(() => fn([...arr]), 100)',
    'setTimeout(() => fn({...obj}), 100)',

    // Non-identifier callees may change between scheduling and firing
    'setTimeout(() => getFn()(), 100)',
    'setTimeout(() => (a || b)(), 100)',
    'setTimeout(() => fns[0](), 100)',

    // window.setTimeout examples
    'window.setTimeout(doSomething, 100)',
    'window.setTimeout(() => { doSomething(a); }, 100)',
    'window.setTimeout((x) => doSomething(x), 100)',
    'window.setTimeout(fn.bind(this, a), 100)',

    // globalThis.setTimeout examples
    'globalThis.setTimeout(doSomething, 100, a, b)',
    'globalThis.setTimeout(() => { doSomething(a); }, 100)',
    'globalThis.setTimeout(fn.bind(this, a), 100)',

    // setInterval examples
    'setInterval(doSomething, 100)',
    'setInterval(() => { doSomething(a); }, 100)',
    'setInterval((x) => doSomething(x), 100)',
    'setInterval(fn.bind(this, a), 100)',
    'setInterval(() => fn(getData()), 100)',
    'window.setInterval(() => { fn(a); }, 100)',
    'globalThis.setInterval(fn.bind(obj, a), 100)',

    // Edge cases
    'setTimeout()',
    'setTimeout(() => fn())',
    'notSetTimeout(() => doSomething(a), 100)',

    // Method calls should not be transformed (could lose `this` binding)
    'setTimeout(() => obj.method(arg), 100)',
    'setTimeout(() => arr.filter(fn).map(transform), 100)',

    // References to `this` should not be transformed (would lose binding)
    'setTimeout(() => this.foo(), 100)',
    'setTimeout(() => this.handler.process(data), 500)',
    'setTimeout(() => fn(this.value), 100)',
    'setTimeout(() => fn(a, this.b, c), 100)',
    'setInterval(() => this.tick(), 1000)',
    'window.setTimeout(() => this.render(), 16)'
  ],

  invalid: [
    // Basic case
    {
      code: 'setTimeout(() => doSomething(a, b), 100)',
      output: 'setTimeout(doSomething, 100, a, b)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // No arguments to the inner function
    {
      code: 'setTimeout(() => doSomething(), 100)',
      output: 'setTimeout(doSomething, 100)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // Single argument
    {
      code: 'setTimeout(() => fn(x), 1000)',
      output: 'setTimeout(fn, 1000, x)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // Multiple arguments
    {
      code: 'setTimeout(() => process(a, b, c), 0)',
      output: 'setTimeout(process, 0, a, b, c)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // Complex expressions as arguments (safe - no calls)
    {
      code: 'setTimeout(() => fn(a + b, c * d), 100)',
      output: 'setTimeout(fn, 100, a + b, c * d)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // Multiple occurrences
    {
      code: `setTimeout(() => fn1(a), 100);
setTimeout(() => fn2(b, c), 200);`,
      output: `setTimeout(fn1, 100, a);
setTimeout(fn2, 200, b, c);`,
      errors: [
        {
          messageId: 'preferArgs'
        },
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // In different contexts
    {
      code: 'const timer = setTimeout(() => cleanup(resource), 5000)',
      output: 'const timer = setTimeout(cleanup, 5000, resource)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // bind() with spread arguments
    {
      code: 'setTimeout(fn.bind(null, ...args, [...arr], {...obj}), 100)',
      output: 'setTimeout(fn, 100, ...args, [...arr], {...obj})',
      errors: [
        {
          messageId: 'preferArgs',
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 60
        }
      ]
    },

    // Bindings that are never reassigned
    {
      code: 'const a = 1; let b = 2; setTimeout(() => fn(a, b), 100);',
      output: 'const a = 1; let b = 2; setTimeout(fn, 100, a, b);',
      errors: [
        {
          messageId: 'preferArgs',
          line: 1,
          column: 25,
          endLine: 1,
          endColumn: 56
        }
      ]
    },

    // Bindings that already have a value when the timer is set
    {
      code: 'setTimeout(() => fn(a), 100); function fn() {} function a() {}',
      output: 'setTimeout(fn, 100, a); function fn() {} function a() {}',
      errors: [{messageId: 'preferArgs'}]
    },
    {
      code: 'function f(a) { setTimeout(() => fn(a), 100); }',
      output: 'function f(a) { setTimeout(fn, 100, a); }',
      errors: [{messageId: 'preferArgs'}]
    },
    {
      code: 'for (const a of b) { setTimeout(() => fn(a), 100); }',
      output: 'for (const a of b) { setTimeout(fn, 100, a); }',
      errors: [{messageId: 'preferArgs'}]
    },

    // bind() allows re-assignments
    {
      code: 'let a = 1; setTimeout(fn.bind(null, a), 100); a = 2;',
      output: 'let a = 1; setTimeout(fn, 100, a); a = 2;',
      errors: [
        {
          messageId: 'preferArgs',
          line: 1,
          column: 12,
          endLine: 1,
          endColumn: 45
        }
      ]
    },

    // bind() with null context
    {
      code: 'setTimeout(fn.bind(null, a, b), 100)',
      output: 'setTimeout(fn, 100, a, b)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // bind() with undefined context
    {
      code: 'setTimeout(fn.bind(undefined, x), 200)',
      output: 'setTimeout(fn, 200, x)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // bind() with null and multiple arguments
    {
      code: 'setTimeout(process.bind(null, arg1, arg2, arg3), 500)',
      output: 'setTimeout(process, 500, arg1, arg2, arg3)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // bind() with undefined and no additional arguments
    {
      code: 'setTimeout(doSomething.bind(undefined), 1000)',
      output: 'setTimeout(doSomething, 1000)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // bind() on method with null context
    {
      code: 'setTimeout(obj.method.bind(null, arg), 100)',
      output: 'setTimeout(obj.method, 100, arg)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // bind() on this.method with null context
    {
      code: 'setTimeout(this.method.bind(null, arg), 100)',
      output: 'setTimeout(this.method, 100, arg)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // bind() with member expression arguments
    {
      code: 'setTimeout(fn.bind(null, obj.prop, arr[0]), 100)',
      output: 'setTimeout(fn, 100, obj.prop, arr[0])',
      errors: [
        {
          messageId: 'preferArgs',
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 49
        }
      ]
    },

    // bind() with null in complex expression
    {
      code: 'const timer = setTimeout(handler.bind(null, event, data), 0)',
      output: 'const timer = setTimeout(handler, 0, event, data)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // Multiple occurrences with mixed patterns
    {
      code: `setTimeout(() => fn1(a), 100);
setTimeout(fn2.bind(null, b, c), 200);`,
      output: `setTimeout(fn1, 100, a);
setTimeout(fn2, 200, b, c);`,
      errors: [
        {
          messageId: 'preferArgs'
        },
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // window.setTimeout with arrow function
    {
      code: 'window.setTimeout(() => doSomething(a, b), 100)',
      output: 'window.setTimeout(doSomething, 100, a, b)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // window.setTimeout with no arguments
    {
      code: 'window.setTimeout(() => fn(), 1000)',
      output: 'window.setTimeout(fn, 1000)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // window.setTimeout with bind(null)
    {
      code: 'window.setTimeout(fn.bind(null, arg1, arg2), 500)',
      output: 'window.setTimeout(fn, 500, arg1, arg2)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // window.setTimeout with bind(undefined)
    {
      code: 'window.setTimeout(handler.bind(undefined, data), 0)',
      output: 'window.setTimeout(handler, 0, data)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // globalThis.setTimeout with arrow function
    {
      code: 'globalThis.setTimeout(() => doSomething(a, b), 100)',
      output: 'globalThis.setTimeout(doSomething, 100, a, b)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // globalThis.setTimeout with bind(null)
    {
      code: 'globalThis.setTimeout(fn.bind(null, arg1, arg2), 500)',
      output: 'globalThis.setTimeout(fn, 500, arg1, arg2)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // Multiple matches with different setTimeout variants
    {
      code: `setTimeout(() => fn1(a), 100);
window.setTimeout(fn2.bind(null, b), 200);
globalThis.setTimeout(() => fn3(c), 300);`,
      output: `setTimeout(fn1, 100, a);
window.setTimeout(fn2, 200, b);
globalThis.setTimeout(fn3, 300, c);`,
      errors: [
        {
          messageId: 'preferArgs'
        },
        {
          messageId: 'preferArgs'
        },
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // setInterval with arrow function
    {
      code: 'setInterval(() => doSomething(a, b), 100)',
      output: 'setInterval(doSomething, 100, a, b)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // setInterval with bind(null)
    {
      code: 'setInterval(fn.bind(null, arg1, arg2), 500)',
      output: 'setInterval(fn, 500, arg1, arg2)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // window.setInterval
    {
      code: 'window.setInterval(() => fn(x), 1000)',
      output: 'window.setInterval(fn, 1000, x)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // globalThis.setInterval
    {
      code: 'globalThis.setInterval(() => process(data), 100)',
      output: 'globalThis.setInterval(process, 100, data)',
      errors: [
        {
          messageId: 'preferArgs'
        }
      ]
    },

    // Mixed setTimeout and setInterval
    {
      code: `setTimeout(() => fn1(a), 100);
setInterval(() => fn2(b), 200);`,
      output: `setTimeout(fn1, 100, a);
setInterval(fn2, 200, b);`,
      errors: [
        {
          messageId: 'preferArgs'
        },
        {
          messageId: 'preferArgs'
        }
      ]
    }
  ]
});
