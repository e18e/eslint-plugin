import {describe, expect, test} from 'vitest';
import {parse, simpleTraverse} from '@typescript-eslint/typescript-estree';
import {needsParensForBinaryExpression} from './ast.js';

describe('needsParensForBinaryExpression', () => {
  // Each snippet replaces f() with either an equality or an exponentiation.
  test.each([
    // code, ===, **
    ['!f()', true, true],
    ['await f()', true, true],
    ['!f?.()', true, true],
    ['f() ** x', true, true],
    ['x ** f()', true, false],
    ['x + f()', true, false],
    ['f() === x', false, false],
    ['x !== f()', true, false],
    ['f() & x', false, false],
    ['x && f()', false, false],
    ['f().x', true, true],
    ['x[f()]', false, false],
    ['f()()', true, true],
    ['g(x, f())', false, false],
    ['new (f())()', true, true],
    ['new X(f())', false, false],
    ['f()`x`', true, true],
    ['class X extends f() {}', true, true],
    ['const X = class extends f() {}', true, true],
    ['f() as unknown', true, false],
    ['f() satisfies unknown', true, false],
    ['<unknown>f()', true, true],
    ['f()!', true, true]
  ])('%s', (code, equality, exponentiation) => {
    expect.assertions(2);
    simpleTraverse(
      parse(code),
      {
        enter(node) {
          if (
            node.type === 'CallExpression' &&
            node.callee.type === 'Identifier' &&
            node.callee.name === 'f'
          ) {
            expect(needsParensForBinaryExpression(node, '===')).toBe(equality);
            expect(needsParensForBinaryExpression(node, '**')).toBe(
              exponentiation
            );
          }
        }
      },
      true
    );
  });
});
