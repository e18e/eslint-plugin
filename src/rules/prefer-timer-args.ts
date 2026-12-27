import type {Rule, SourceCode} from 'eslint';
import type {
  CallExpression,
  Expression,
  Identifier,
  SpreadElement
} from 'estree';
import {resolveVariable} from '../utils/ast.js';

function isNullOrUndefined(node: Expression): boolean {
  if (node.type === 'Literal' && node.value === null) {
    return true;
  }
  return node.type === 'Identifier' && node.name === 'undefined';
}

function isTimerCall(node: CallExpression): boolean {
  if (
    node.callee.type === 'Identifier' &&
    (node.callee.name === 'setTimeout' || node.callee.name === 'setInterval')
  ) {
    return true;
  }
  if (
    node.callee.type === 'MemberExpression' &&
    node.callee.object.type === 'Identifier' &&
    (node.callee.object.name === 'window' ||
      node.callee.object.name === 'globalThis') &&
    node.callee.property.type === 'Identifier' &&
    (node.callee.property.name === 'setTimeout' ||
      node.callee.property.name === 'setInterval')
  ) {
    return true;
  }
  return false;
}

/**
 * Checks if the binding can have another value when the callback runs than
 * when the timer is set
 */
function canChange(sourceCode: SourceCode, node: Identifier): boolean {
  const variable = resolveVariable(node, sourceCode);
  return (
    variable !== null &&
    (variable.references.some((ref) => !ref.init && ref.isWrite()) ||
      // e.g. `const id = setInterval(() => fn(id), 100)`, where `id` doesn't
      // exist yet when the timer is set
      variable.defs.some(
        (def) =>
          (def.type === 'Variable' || def.type === 'ClassName') &&
          def.node.range![1] > node.range![0]
      ))
  );
}

function isSafeArgument(
  arg: Expression | SpreadElement,
  evaluatedEagerly: boolean,
  sourceCode: SourceCode | null
): boolean {
  if (arg.type === 'SpreadElement') {
    return (
      evaluatedEagerly &&
      arg.argument.type === 'Identifier' &&
      isSafeArgument(arg.argument, evaluatedEagerly, sourceCode)
    );
  }

  switch (arg.type) {
    case 'Identifier':
      return sourceCode === null || !canChange(sourceCode, arg);

    case 'Literal':
      return true;

    case 'TemplateLiteral':
      return arg.expressions.every((expr) =>
        isSafeArgument(expr, evaluatedEagerly, sourceCode)
      );

    case 'MemberExpression':
      if (
        !evaluatedEagerly ||
        arg.object.type === 'Super' ||
        arg.property.type === 'PrivateIdentifier'
      ) {
        return false;
      }
      if (!isSafeArgument(arg.object, evaluatedEagerly, sourceCode)) {
        return false;
      }
      if (arg.computed) {
        return isSafeArgument(arg.property, evaluatedEagerly, sourceCode);
      }
      return true;

    case 'ArrayExpression':
      return arg.elements.every(
        (el) => el === null || isSafeArgument(el, evaluatedEagerly, sourceCode)
      );

    case 'ObjectExpression':
      return arg.properties.every((prop) => {
        if (prop.type === 'SpreadElement') {
          return (
            evaluatedEagerly &&
            isSafeArgument(prop.argument, evaluatedEagerly, sourceCode)
          );
        }
        const valueType = prop.value.type;
        if (
          valueType === 'ObjectPattern' ||
          valueType === 'ArrayPattern' ||
          valueType === 'RestElement' ||
          valueType === 'AssignmentPattern'
        ) {
          return false;
        }
        return isSafeArgument(prop.value, evaluatedEagerly, sourceCode);
      });

    case 'UnaryExpression':
      if (arg.operator === 'delete') {
        return false;
      }
      return isSafeArgument(arg.argument, evaluatedEagerly, sourceCode);

    case 'BinaryExpression':
    case 'LogicalExpression':
      return (
        arg.left.type !== 'PrivateIdentifier' &&
        isSafeArgument(arg.left, evaluatedEagerly, sourceCode) &&
        isSafeArgument(arg.right, evaluatedEagerly, sourceCode)
      );

    case 'ConditionalExpression':
      return (
        isSafeArgument(arg.test, evaluatedEagerly, sourceCode) &&
        isSafeArgument(arg.consequent, evaluatedEagerly, sourceCode) &&
        isSafeArgument(arg.alternate, evaluatedEagerly, sourceCode)
      );

    // CallExpression, NewExpression, etc.
    default:
      return false;
  }
}

export const preferTimerArgs: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Prefer passing function and arguments directly to setTimeout/setInterval instead of wrapping in an arrow function or using bind',
      recommended: true
    },
    fixable: 'code',
    schema: [],
    messages: {
      preferArgs:
        'Pass function and arguments directly to timer function to avoid allocating an extra function'
    }
  },
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node: CallExpression) {
        if (!isTimerCall(node)) {
          return;
        }

        if (node.arguments.length < 2) {
          return;
        }

        const firstArg = node.arguments[0];
        if (!firstArg || firstArg.type === 'SpreadElement') {
          return;
        }

        const delayText = sourceCode.getText(node.arguments[1]!);
        const timerCall = sourceCode.getText(node.callee);

        let replacement: string | null = null;

        // simple arrow functions, e.g. () => fn(args)
        if (firstArg.type === 'ArrowFunctionExpression') {
          // skip if it is a block body
          if (firstArg.body.type === 'BlockStatement') {
            return;
          }

          // skip if it has parameters
          if (firstArg.params.length > 0) {
            return;
          }

          if (firstArg.body.type !== 'CallExpression') {
            return;
          }

          const callExpression = firstArg.body;
          const callee = callExpression.callee;
          const callArgs = callExpression.arguments;

          if (callee.type !== 'Identifier' || canChange(sourceCode, callee)) {
            return;
          }

          if (
            !callArgs.every((arg) => isSafeArgument(arg, false, sourceCode))
          ) {
            return;
          }

          const calleeText = sourceCode.getText(callee);

          if (callArgs.length === 0) {
            replacement = `${timerCall}(${calleeText}, ${delayText})`;
          } else {
            const argsTexts = callArgs.map((arg) => sourceCode.getText(arg));
            replacement = `${timerCall}(${calleeText}, ${delayText}, ${argsTexts.join(', ')})`;
          }
        }
        // fn.bind(null/undefined, args)
        else if (firstArg.type === 'CallExpression') {
          const bindCall = firstArg;

          if (
            bindCall.callee.type !== 'MemberExpression' ||
            bindCall.callee.property.type !== 'Identifier' ||
            bindCall.callee.property.name !== 'bind' ||
            bindCall.arguments.length === 0
          ) {
            return;
          }

          const bindContext = bindCall.arguments[0];
          if (!bindContext || bindContext.type === 'SpreadElement') {
            return;
          }

          if (!isNullOrUndefined(bindContext)) {
            return;
          }

          const fnText = sourceCode.getText(bindCall.callee.object);
          const bindArgs = bindCall.arguments.slice(1);

          // Check if any bind argument contains a call expression or other unsafe construct
          if (!bindArgs.every((arg) => isSafeArgument(arg, true, null))) {
            return;
          }

          if (bindArgs.length === 0) {
            replacement = `${timerCall}(${fnText}, ${delayText})`;
          } else {
            const argsTexts = bindArgs.map((arg) => sourceCode.getText(arg));
            replacement = `${timerCall}(${fnText}, ${delayText}, ${argsTexts.join(', ')})`;
          }
        } else {
          return;
        }

        if (replacement) {
          context.report({
            node,
            messageId: 'preferArgs',
            fix(fixer) {
              return fixer.replaceText(node, replacement);
            }
          });
        }
      }
    };
  }
};
