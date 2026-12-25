import type {TSESLint, TSESTree} from '@typescript-eslint/utils';
import {tryGetTypedParserServices} from '../utils/typescript.js';
import {isInBooleanContext} from '../utils/ast.js';

type MessageIds = 'preferTest';

function isRegExpLiteral(node: TSESTree.Node): node is TSESTree.Literal {
  return (
    node.type === 'Literal' &&
    'regex' in node &&
    node.regex !== undefined &&
    node.regex !== null
  );
}

/**
 * Checks if a node is a `new RegExp(...)`
 */
function isRegExpConstructor(node: TSESTree.Node): boolean {
  if (node.type !== 'NewExpression') {
    return false;
  }

  const {callee} = node;

  // new RegExp()
  if (callee.type === 'Identifier' && callee.name === 'RegExp') {
    return true;
  }

  // new window.RegExp() or new globalThis.RegExp()
  if (
    callee.type === 'MemberExpression' &&
    callee.object.type === 'Identifier' &&
    (callee.object.name === 'window' || callee.object.name === 'globalThis') &&
    callee.property.type === 'Identifier' &&
    callee.property.name === 'RegExp' &&
    !callee.computed
  ) {
    return true;
  }

  return false;
}

/**
 * Checks if a node is a RegExp (literal or constructor)
 */
function isRegExp(node: TSESTree.Node | null | undefined): boolean {
  return (
    node !== null &&
    node !== undefined &&
    (isRegExpLiteral(node) || isRegExpConstructor(node))
  );
}

/**
 * Checks if a node resolves to a RegExp using TypeScript types (when available)
 */
function isRegExpByType(
  node: TSESTree.Node,
  context: TSESLint.RuleContext<MessageIds, []>
): boolean {
  const services = tryGetTypedParserServices(context);
  if (!services) {
    return false;
  }

  const type = services.getTypeAtLocation(node);
  if (!type) {
    return false;
  }

  const checker = services.program.getTypeChecker();
  const typeString = checker.typeToString(type);

  return typeString === 'RegExp';
}

/**
 * Checks if a node resolves to a RegExp (literal, constructor, or by type)
 */
function resolvesToRegExp(
  node: TSESTree.Node,
  context: TSESLint.RuleContext<MessageIds, []>
): boolean {
  if (isRegExpByType(node, context)) {
    return true;
  }

  if (isRegExp(node)) {
    return true;
  }

  if (node.type !== 'Identifier') {
    return false;
  }

  const scope = context.sourceCode.getScope(node);
  const variable = scope.references.find(
    (ref) => ref.identifier === node
  )?.resolved;

  if (!variable) {
    return false;
  }

  for (const def of variable.defs) {
    if (def.type === 'Variable' && def.node.type === 'VariableDeclarator') {
      const init = def.node.init;
      if (isRegExp(init)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Determines whether a regex that is shared through a variable has the
 * global (`g`) flag. `str.match(re)` always starts at index 0 for a global
 * regex, while `re.test(str)` continues from `re.lastIndex`, so the two are
 * only interchangeable when the regex is not global.
 *
 * Returns `undefined` when the flags cannot be determined.
 */
function hasGlobalFlag(
  node: TSESTree.Node,
  context: TSESLint.RuleContext<MessageIds, []>
): boolean | undefined {
  if (node.type !== 'Identifier') {
    return undefined;
  }

  const variable = context.sourceCode
    .getScope(node)
    .references.find((ref) => ref.identifier === node)?.resolved;

  if (!variable || variable.defs.length !== 1) {
    return undefined;
  }

  const def = variable.defs[0]!;
  if (def.type !== 'Variable' || def.node.type !== 'VariableDeclarator') {
    return undefined;
  }

  // the regex must never be reassigned
  const writes = variable.references.filter((ref) => ref.isWrite());
  if (writes.length !== 1 || writes[0]!.identifier !== def.name) {
    return undefined;
  }

  const init = def.node.init;
  if (!init) {
    return undefined;
  }

  if (isRegExpLiteral(init)) {
    return 'regex' in init ? init.regex.flags.includes('g') : undefined;
  }

  if (isRegExpConstructor(init) && init.type === 'NewExpression') {
    if (init.arguments.length < 2) {
      return false;
    }
    const flags = init.arguments[1]!;
    if (flags.type === 'Literal' && typeof flags.value === 'string') {
      return flags.value.includes('g');
    }
  }

  return undefined;
}

export const preferRegexTest: TSESLint.RuleModule<MessageIds, []> = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'prefer `RegExp.test()` over `String.match()` and `RegExp.exec()` when only checking for match existence'
    },
    fixable: 'code',
    messages: {
      preferTest:
        'Prefer `regex.test(str)` over `match`/`exec` for boolean checks'
    },
    schema: []
  },
  defaultOptions: [],

  create(context) {
    return {
      CallExpression(node: TSESTree.CallExpression) {
        if (!isInBooleanContext(node)) {
          return;
        }

        const {callee} = node;

        if (callee.type !== 'MemberExpression') {
          return;
        }

        const property = callee.property;

        if (property.type !== 'Identifier' || node.arguments.length !== 1) {
          return;
        }

        let regexNode: TSESTree.Node;
        let stringNode: TSESTree.Node;

        if (property.name === 'match') {
          // str.match(regex)
          stringNode = callee.object;
          regexNode = node.arguments[0]!;
        } else if (property.name === 'exec') {
          // regex.exec(str)
          regexNode = callee.object;
          stringNode = node.arguments[0]!;
        } else {
          return;
        }

        if (!resolvesToRegExp(regexNode, context)) {
          return;
        }

        // `str.match(re)` ignores `re.lastIndex` for a global regex but
        // `re.test(str)` does not, so the rewrite can change the result when
        // the regex object is shared (a variable rather than an inline regex).
        let canFix = true;
        if (property.name === 'match' && !isRegExp(regexNode)) {
          const isGlobal = hasGlobalFlag(regexNode, context);
          if (isGlobal === true) {
            return;
          }
          canFix = isGlobal === false;
        }

        const sourceCode = context.sourceCode;
        const regexText = sourceCode.getText(regexNode);
        const stringText = sourceCode.getText(stringNode);

        context.report({
          node,
          messageId: 'preferTest',
          fix: canFix
            ? (fixer) =>
                fixer.replaceText(node, `${regexText}.test(${stringText})`)
            : null
        });
      }
    };
  }
};
