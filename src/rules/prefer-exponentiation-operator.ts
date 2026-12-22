import type {Rule} from 'eslint';
import type {CallExpression, Node} from 'estree';

function needsParens(node: Rule.Node): boolean {
  const parent: Node | null = node.parent;
  if (!parent) {
    return false;
  }
  switch (parent.type) {
    case 'UnaryExpression':
    case 'AwaitExpression':
      return true;
    case 'BinaryExpression':
      return parent.operator === '**' && parent.left === node;
    case 'MemberExpression':
      return parent.object === node;
    case 'CallExpression':
    case 'NewExpression':
      return parent.callee === node;
    case 'TaggedTemplateExpression':
      return parent.tag === node;
    case 'ClassDeclaration':
    case 'ClassExpression':
      return parent.superClass === node;
    default:
      return false;
  }
}

export const preferExponentiationOperator: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Prefer the exponentiation operator ** over Math.pow()',
      recommended: true
    },
    fixable: 'code',
    schema: [],
    messages: {
      preferExponentiation: 'Use the ** operator instead of Math.pow()'
    }
  },
  create(context) {
    const sourceCode = context.sourceCode;

    function isParenthesized(node: CallExpression): boolean {
      return (
        sourceCode.getTokenBefore(node)?.value === '(' &&
        sourceCode.getTokenAfter(node)?.value === ')'
      );
    }

    return {
      CallExpression(node: CallExpression & Rule.NodeParentExtension) {
        if (
          node.callee.type !== 'MemberExpression' ||
          node.callee.object.type !== 'Identifier' ||
          node.callee.object.name !== 'Math' ||
          node.callee.property.type !== 'Identifier' ||
          node.callee.property.name !== 'pow'
        ) {
          return;
        }

        const base = node.arguments[0];
        const exponent = node.arguments[1];

        if (!base || !exponent || node.arguments.length !== 2) {
          return;
        }

        const fix =
          base.type === 'SpreadElement' || exponent.type === 'SpreadElement'
            ? undefined
            : (fixer: Rule.RuleFixer) => {
                const baseText = sourceCode.getText(base);
                const exponentText = sourceCode.getText(exponent);
                const replacement = `(${baseText}) ** (${exponentText})`;

                return fixer.replaceText(
                  node,
                  needsParens(node) && !isParenthesized(node)
                    ? `(${replacement})`
                    : replacement
                );
              };

        context.report({
          node,
          messageId: 'preferExponentiation',
          fix
        });
      }
    };
  }
};
