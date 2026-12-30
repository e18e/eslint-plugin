import type {TSESLint, TSESTree} from '@typescript-eslint/utils';
import {isStringType} from '../utils/typescript.js';

type MessageIds =
  'preferIncludes' | 'preferStartsWith' | 'preferEndsWith' | 'preferEquals';
type RuleModule = TSESLint.RuleModule<MessageIds, []>;

function isRegexLiteral(node: TSESTree.Node): node is TSESTree.RegExpLiteral {
  return node.type === 'Literal' && 'regex' in node && node.regex !== undefined;
}

const SPECIAL_CHARS_RE = /[\\.*+?()[\]{}|^$]/;

type Kind = 'includes' | 'startsWith' | 'endsWith' | 'equals';

function classifyRegex(pattern: string): {kind: Kind; literal: string} | null {
  let body = pattern;
  let hasStart = false;
  let hasEnd = false;

  if (body.startsWith('^')) {
    hasStart = true;
    body = body.slice(1);
  }
  // A trailing `$` is the end anchor unless it's preceded by an unescaped `\`
  if (body.endsWith('$') && !body.endsWith('\\$')) {
    hasEnd = true;
    body = body.slice(0, -1);
  }

  if (body.length === 0) return null;
  if (SPECIAL_CHARS_RE.test(body)) return null;

  let kind: Kind;
  if (hasStart && hasEnd) kind = 'equals';
  else if (hasStart) kind = 'startsWith';
  else if (hasEnd) kind = 'endsWith';
  else kind = 'includes';

  return {kind, literal: body};
}

function needsParens(node: TSESTree.Node): boolean {
  switch (node.type) {
    case 'Identifier':
    case 'Literal':
    case 'MemberExpression':
    case 'CallExpression':
    case 'NewExpression':
    case 'ThisExpression':
    case 'ArrayExpression':
    case 'ObjectExpression':
    case 'TemplateLiteral':
    case 'TaggedTemplateExpression':
      return false;
    default:
      return true;
  }
}

/**
 * Checks if `s === "foo"` needs parentheses in the place of `node`
 */
function needsParensForEquality(node: TSESTree.Node): boolean {
  switch (node.parent?.type) {
    case 'UnaryExpression':
    case 'AwaitExpression':
    case 'BinaryExpression':
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
    case 'TSTypeAssertion':
    case 'TSNonNullExpression':
      return true;
    case 'MemberExpression':
      return node.parent.object === node;
    default:
      return false;
  }
}

export const preferIncludesOverRegexTest: RuleModule = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Prefer String.prototype.{includes,startsWith,endsWith} over equivalent regex.test() calls'
    },
    fixable: 'code',
    schema: [],
    messages: {
      preferIncludes:
        "Prefer `s.includes('{{literal}}')` over `/{{pattern}}/.test(s)`.",
      preferStartsWith:
        "Prefer `s.startsWith('{{literal}}')` over `/^{{literal}}/.test(s)`.",
      preferEndsWith:
        "Prefer `s.endsWith('{{literal}}')` over `/{{literal}}$/.test(s)`.",
      preferEquals:
        "Prefer `s === '{{literal}}'` over `/^{{literal}}$/.test(s)`."
    }
  },
  defaultOptions: [],
  create(context) {
    const sourceCode = context.sourceCode;

    function isParenthesized(node: TSESTree.Node): boolean {
      return (
        sourceCode.getTokenBefore(node)?.value === '(' &&
        sourceCode.getTokenAfter(node)?.value === ')'
      );
    }

    return {
      CallExpression(node: TSESTree.CallExpression) {
        if (node.callee.type !== 'MemberExpression') return;
        if (node.callee.computed) return;
        if (
          node.callee.property.type !== 'Identifier' ||
          node.callee.property.name !== 'test'
        )
          return;
        if (node.arguments.length !== 1) return;

        const regex = node.callee.object;
        if (!isRegexLiteral(regex)) return;
        if (regex.regex.flags !== '') return;

        const cls = classifyRegex(regex.regex.pattern);
        if (!cls) return;

        const arg = node.arguments[0]!;
        if (arg.type === 'SpreadElement') return;
        // `.test()` converts its argument to a string, the string methods don't.
        // `any` counts as a string here, since that's what the type says.
        if (isStringType(arg, context) === false) return;
        const argText = needsParens(arg)
          ? `(${sourceCode.getText(arg)})`
          : sourceCode.getText(arg);
        const literalText = JSON.stringify(cls.literal);

        let replacement: string;
        let messageId: MessageIds;
        switch (cls.kind) {
          case 'includes':
            replacement = `${argText}.includes(${literalText})`;
            messageId = 'preferIncludes';
            break;
          case 'startsWith':
            replacement = `${argText}.startsWith(${literalText})`;
            messageId = 'preferStartsWith';
            break;
          case 'endsWith':
            replacement = `${argText}.endsWith(${literalText})`;
            messageId = 'preferEndsWith';
            break;
          case 'equals':
            replacement = `${argText} === ${literalText}`;
            if (needsParensForEquality(node) && !isParenthesized(node)) {
              replacement = `(${replacement})`;
            }
            messageId = 'preferEquals';
            break;
        }

        context.report({
          node,
          messageId,
          data: {literal: cls.literal, pattern: regex.regex.pattern},
          fix(fixer) {
            return fixer.replaceText(node, replacement);
          }
        });
      }
    };
  }
};
