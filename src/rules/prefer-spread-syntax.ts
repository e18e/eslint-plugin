import type {TSESLint, TSESTree} from '@typescript-eslint/utils';
import {
  getArrayKind,
  isArrayType,
  isIterableType
} from '../utils/typescript.js';
import {isOptionalCall, isSyntacticallyKnownArray} from '../utils/ast.js';

type MessageIds =
  | 'preferSpreadArray'
  | 'preferSpreadArrayFrom'
  | 'preferSpreadObject'
  | 'preferSpreadFunction';

function isNullOrUndefined(node: TSESTree.Expression): boolean {
  if (node.type === 'Literal' && node.value === null) {
    return true;
  }
  return node.type === 'Identifier' && node.name === 'undefined';
}

const nonArrayReturningMethods = new Set([
  'charAt',
  'charCodeAt',
  'codePointAt',
  'endsWith',
  'includes',
  'indexOf',
  'join',
  'lastIndexOf',
  'localeCompare',
  'normalize',
  'padEnd',
  'padStart',
  'repeat',
  'replace',
  'replaceAll',
  'startsWith',
  'substring',
  'toExponential',
  'toFixed',
  'toLocaleLowerCase',
  'toLocaleString',
  'toLocaleUpperCase',
  'toLowerCase',
  'toPrecision',
  'toString',
  'toUpperCase',
  'trim',
  'trimEnd',
  'trimStart'
]);
const primitiveCoercionFunctions = new Set([
  'BigInt',
  'Boolean',
  'Number',
  'String'
]);

function isKnownNonArrayConcatReceiver(node: TSESTree.Node): boolean {
  switch (node.type) {
    case 'Literal':
    case 'ObjectExpression':
    case 'TemplateLiteral':
      return true;
  }

  if (node.type !== 'CallExpression') {
    return false;
  }

  const {callee} = node;
  if (
    callee.type === 'Identifier' &&
    primitiveCoercionFunctions.has(callee.name)
  ) {
    return true;
  }

  if (
    callee.type !== 'MemberExpression' ||
    callee.property.type !== 'Identifier'
  ) {
    return false;
  }

  if (
    callee.object.type === 'Identifier' &&
    callee.object.name === 'JSON' &&
    callee.property.name === 'stringify'
  ) {
    return true;
  }

  return nonArrayReturningMethods.has(callee.property.name);
}

function needsParensAsCallee(node: TSESTree.Expression): boolean {
  switch (node.type) {
    case 'Identifier':
    case 'MemberExpression':
    case 'CallExpression':
    case 'ThisExpression':
    case 'TSNonNullExpression':
      return false;
    default:
      return true;
  }
}

/**
 * Wraps an object literal replacing the node in parens if it would otherwise
 * be parsed as a block, i.e. the node starts an arrow function body or a
 * statement. A statement-leading `(` also gets a `;` unless the preceding
 * token guarantees it cannot continue the previous line as a call.
 */
function wrapObjectIfNeeded(
  replacement: string,
  node: TSESTree.Node,
  sourceCode: Readonly<TSESLint.SourceCode>
): string {
  if (sourceCode.getTokenBefore(node)?.value === '=>') {
    return `(${replacement})`;
  }
  let current: TSESTree.Node | undefined = node;
  while (current && current.range[0] === node.range[0]) {
    if (current.type === 'ExpressionStatement') {
      const tokenBefore = sourceCode.getTokenBefore(current);
      const safe =
        !tokenBefore || tokenBefore.value === ';' || tokenBefore.value === '{';
      return safe ? `(${replacement})` : `;(${replacement})`;
    }
    current = current.parent;
  }
  return replacement;
}

export const preferSpreadSyntax: TSESLint.RuleModule<MessageIds, []> = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Prefer spread syntax over Array.concat(), Array.from(), Object.assign({}, ...), and Function.apply()'
    },
    fixable: 'code',
    schema: [],
    messages: {
      preferSpreadArray:
        'Use spread syntax [...arr, ...other] instead of arr.concat(other)',
      preferSpreadArrayFrom:
        'Use spread syntax [...iterable] instead of Array.from(iterable) when no mapper function is provided',
      preferSpreadObject:
        'Use spread syntax {...a, ...b} instead of Object.assign({}, a, b)',
      preferSpreadFunction:
        'Use spread syntax fn(...args) instead of fn.apply(null/undefined, args)'
    }
  },
  defaultOptions: [],
  create(context) {
    const sourceCode = context.sourceCode;

    return {
      CallExpression(node: TSESTree.CallExpression) {
        if (
          node.callee.type !== 'MemberExpression' ||
          node.callee.object.type === 'Super'
        ) {
          return;
        }

        let messageId: MessageIds | undefined;
        let replacement: string | undefined;

        // array.concat()
        // excluding Buffer.concat()
        if (
          node.callee.property.type === 'Identifier' &&
          node.callee.property.name === 'concat' &&
          node.arguments.length > 0 &&
          !(
            node.callee.object.type === 'Identifier' &&
            node.callee.object.name === 'Buffer'
          )
        ) {
          // Spreading the result of `arr?.concat(x)` would throw when `arr` is
          // nullish, and `arr.concat(...x)` flattens each element of `x`
          if (
            isOptionalCall(node) ||
            node.arguments.some((arg) => arg.type === 'SpreadElement')
          ) {
            return;
          }

          const receiver = node.callee.object;
          const receiverArrayType = isArrayType(receiver, context);
          if (
            receiverArrayType === false ||
            (receiverArrayType !== true &&
              isKnownNonArrayConcatReceiver(receiver))
          ) {
            return;
          }

          const parts: string[] = [];

          // For array literals, inline elements; otherwise spread
          if (receiver.type === 'ArrayExpression') {
            for (const el of receiver.elements) {
              if (el) {
                parts.push(sourceCode.getText(el));
              }
            }
          } else {
            parts.push(`...${sourceCode.getText(receiver)}`);
          }

          for (const arg of node.arguments) {
            if (arg.type === 'ArrayExpression') {
              for (const el of arg.elements) {
                if (el) {
                  parts.push(sourceCode.getText(el));
                }
              }
            } else {
              const kind = getArrayKind(arg, context, true);
              if (kind === 'ambiguous') {
                return;
              }
              if (
                kind === 'array' ||
                (kind === 'unknown' && isSyntacticallyKnownArray(arg))
              ) {
                parts.push(`...${sourceCode.getText(arg)}`);
              } else {
                parts.push(sourceCode.getText(arg));
              }
            }
          }

          replacement = `[${parts.join(', ')}]`;
          messageId = 'preferSpreadArray';
        }
        // Array.from(iterable) with no mapper
        else if (
          node.callee.object.type === 'Identifier' &&
          node.callee.object.name === 'Array' &&
          node.callee.property.type === 'Identifier' &&
          node.callee.property.name === 'from' &&
          node.arguments.length === 1
        ) {
          const firstArg = node.arguments[0]!;
          if (
            firstArg.type !== 'SpreadElement' &&
            firstArg.type !== 'ObjectExpression' &&
            isIterableType(firstArg, context) !== false
          ) {
            const iterableText = sourceCode.getText(firstArg);
            replacement = `[...${iterableText}]`;
            messageId = 'preferSpreadArrayFrom';
          }
        }
        // Object.assign({...}, ...)
        else if (
          node.callee.object.type === 'Identifier' &&
          node.callee.object.name === 'Object' &&
          node.callee.property.type === 'Identifier' &&
          node.callee.property.name === 'assign' &&
          node.arguments.length >= 2
        ) {
          const firstArg = node.arguments[0]!;
          if (
            firstArg.type !== 'SpreadElement' &&
            firstArg.type === 'ObjectExpression'
          ) {
            const hasUnquotedProto = firstArg.properties.some(
              (prop) =>
                prop.type === 'Property' &&
                !prop.computed &&
                prop.key.type === 'Identifier' &&
                prop.key.name === '__proto__'
            );

            if (!hasUnquotedProto) {
              const restArgs = node.arguments.slice(1);

              // If any argument is already a spread element (e.g. ...objs),
              // we can't safely convert since Object.assign({}, ...objs) spreads
              // array elements as individual arguments, which has no simple
              // equivalent in object spread syntax.
              if (restArgs.some((arg) => arg.type === 'SpreadElement')) {
                return;
              }

              const spreadArgs = restArgs
                .map((arg) => `...${sourceCode.getText(arg)}`)
                .join(', ');

              if (firstArg.properties.length === 0) {
                replacement = `{${spreadArgs}}`;
              } else {
                const literalText = sourceCode.getText(firstArg);
                const innerContent = literalText.slice(1, -1); // Remove { and }
                const hasTrailingComma =
                  sourceCode.getLastToken(firstArg, 1)?.value === ',';
                let separator = ', ';
                if (hasTrailingComma) {
                  separator =
                    innerContent === innerContent.trimEnd() ? ' ' : '';
                }
                replacement = `{${innerContent}${separator}${spreadArgs}}`;
              }
              replacement = wrapObjectIfNeeded(replacement, node, sourceCode);
              messageId = 'preferSpreadObject';
            }
          }
        }
        // function.apply(null/undefined, args)
        else if (
          node.callee.property.type === 'Identifier' &&
          node.callee.property.name === 'apply' &&
          node.arguments.length === 2 &&
          !node.optional &&
          !node.callee.optional
        ) {
          const firstArg = node.arguments[0]!;
          if (
            firstArg.type !== 'SpreadElement' &&
            isNullOrUndefined(firstArg)
          ) {
            const fnText = sourceCode.getText(node.callee.object);
            const argsText = sourceCode.getText(node.arguments[1]!);
            const calleeText = needsParensAsCallee(node.callee.object)
              ? `(${fnText})`
              : fnText;
            replacement = `${calleeText}(...${argsText})`;
            messageId = 'preferSpreadFunction';
          }
        }

        if (messageId && replacement) {
          context.report({
            node,
            messageId,
            fix(fixer) {
              return fixer.replaceText(node, replacement!);
            }
          });
        }
      }
    };
  }
};
