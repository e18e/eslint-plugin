import type {Rule} from 'eslint';
import type {CallExpression} from 'estree';
import {formatArguments, type AnyNode} from '../utils/ast.js';

function getObjectPrototypeHasOwnPropertyArgs(
  node: CallExpression
): CallExpression['arguments'] | null {
  if (
    node.callee.type === 'MemberExpression' &&
    node.callee.property.type === 'Identifier' &&
    node.callee.property.name === 'call'
  ) {
    const hasOwnPropertyExpr = node.callee.object;
    if (
      hasOwnPropertyExpr.type === 'MemberExpression' &&
      hasOwnPropertyExpr.property.type === 'Identifier' &&
      hasOwnPropertyExpr.property.name === 'hasOwnProperty' &&
      hasOwnPropertyExpr.object.type === 'MemberExpression' &&
      hasOwnPropertyExpr.object.property.type === 'Identifier' &&
      hasOwnPropertyExpr.object.property.name === 'prototype' &&
      hasOwnPropertyExpr.object.object.type === 'Identifier' &&
      hasOwnPropertyExpr.object.object.name === 'Object'
    ) {
      return node.arguments;
    }
  }
  return null;
}

/**
 * Checks if a call can be skipped by an optional chain in its callee,
 * e.g. `a?.hasOwnProperty(b)` or `a?.b.hasOwnProperty(c)`
 */
function isOptionalCall(node: AnyNode): boolean {
  switch (node.type) {
    case 'CallExpression':
      return node.optional || isOptionalCall(node.callee);
    case 'MemberExpression':
      return node.optional || isOptionalCall(node.object);
    case 'TSNonNullExpression':
      return isOptionalCall(node.expression);
    default:
      return false;
  }
}

export const preferObjectHasOwn: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Prefer Object.hasOwn() over Object.prototype.hasOwnProperty.call() and obj.hasOwnProperty()',
      recommended: true
    },
    fixable: 'code',
    schema: [],
    messages: {
      preferObjectHasOwn: 'Use Object.hasOwn() instead of hasOwnProperty'
    }
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node: CallExpression) {
        // Check for Object.prototype.hasOwnProperty.call(obj, prop)
        const prototypeArgs = getObjectPrototypeHasOwnPropertyArgs(node);
        if (prototypeArgs && prototypeArgs.length === 2) {
          const argsText = formatArguments(prototypeArgs, sourceCode);

          context.report({
            node,
            messageId: 'preferObjectHasOwn',
            fix(fixer) {
              return fixer.replaceText(node, `Object.hasOwn(${argsText})`);
            }
          });
          return;
        }

        // Check for obj.hasOwnProperty(prop)
        if (
          node.callee.type === 'MemberExpression' &&
          node.callee.property.type === 'Identifier' &&
          node.callee.property.name === 'hasOwnProperty' &&
          node.callee.object.type !== 'Super' &&
          node.arguments.length === 1 &&
          !isOptionalCall(node)
        ) {
          const argsText = formatArguments(
            [node.callee.object, node.arguments[0]!],
            sourceCode
          );

          context.report({
            node,
            messageId: 'preferObjectHasOwn',
            fix(fixer) {
              return fixer.replaceText(node, `Object.hasOwn(${argsText})`);
            }
          });
        }
      }
    };
  }
};
