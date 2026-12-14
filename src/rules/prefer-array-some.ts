import type {Rule} from 'eslint';
import type {TSESLint, TSESTree} from '@typescript-eslint/utils';
import type ts from 'typescript';
import type {
  BinaryExpression,
  BinaryOperator,
  CallExpression,
  Expression,
  Literal,
  Identifier,
  PrivateIdentifier,
  MemberExpression,
  Node,
  UnaryExpression
} from 'estree';
import {
  formatArguments,
  isInBooleanContext,
  isNullish,
  needsParensForPropertyAccess
} from '../utils/ast.js';
import {tryGetTypedParserServices} from '../utils/typescript.js';

// How the find() result is checked: by truthiness, or against undefined
type FindCheck = 'falsy' | 'undefined';

/**
 * The values an element can hold that would make find() look like it found
 * nothing: falsy values for a truthiness check, undefined for an undefined
 * check. Returns undefined if this TypeScript version can't create them
 */
function getMissingValues(
  checker: ts.TypeChecker,
  check: FindCheck
): ts.Type[] | undefined {
  if (
    typeof checker.getUndefinedType !== 'function' ||
    typeof checker.getStringLiteralType !== 'function' ||
    typeof checker.getNumberLiteralType !== 'function' ||
    typeof checker.getBigIntLiteralType !== 'function' ||
    typeof checker.getFalseType !== 'function' ||
    typeof checker.getNullType !== 'function'
  ) {
    return undefined;
  }

  if (check === 'undefined') {
    return [checker.getUndefinedType()];
  }

  return [
    checker.getStringLiteralType(''),
    checker.getNumberLiteralType(0),
    checker.getBigIntLiteralType({negative: false, base10Value: '0'}),
    checker.getFalseType(),
    checker.getNullType(),
    checker.getUndefinedType()
  ];
}

/**
 * Checks whether an element of this type could hold one of those values
 */
function canLookMissing(
  type: ts.Type,
  missingValues: ts.Type[],
  checker: ts.TypeChecker
): boolean {
  // a branded primitive like `string & {__brand: 1}` can still be falsy
  if (type.isUnion() || type.isIntersection()) {
    return type.types.some((t) => canLookMissing(t, missingValues, checker));
  }

  // a type parameter without a constraint can be anything
  if (type.isTypeParameter()) {
    const constraint = checker.getBaseConstraintOfType(type);
    return (
      constraint === undefined ||
      canLookMissing(constraint, missingValues, checker)
    );
  }

  return missingValues.some((value) => checker.isTypeAssignableTo(value, type));
}

/**
 * Checks whether replacing find() with some() keeps the result, which needs
 * types to rule out elements that would look like a missing one
 */
function isSafeToFix(
  context: Rule.RuleContext,
  arrayNode: Node,
  check: FindCheck
): boolean {
  const services = tryGetTypedParserServices(
    context as unknown as Readonly<TSESLint.RuleContext<string, unknown[]>>
  );
  if (!services) {
    return false;
  }

  const checker = services.program.getTypeChecker();
  const missingValues = getMissingValues(checker, check);
  if (missingValues === undefined) {
    return false;
  }

  // without strictNullChecks, any element could be null or undefined
  if (
    checker.isTypeAssignableTo(
      checker.getUndefinedType(),
      checker.getStringType()
    )
  ) {
    return false;
  }

  const arrayType = services.getTypeAtLocation(
    arrayNode as unknown as TSESTree.Node
  );
  // ts.IndexKind.Number
  const elementType = checker.getIndexTypeOfType(
    checker.getApparentType(arrayType),
    1
  );

  return (
    elementType !== undefined &&
    !canLookMissing(elementType, missingValues, checker)
  );
}

function isIdentifierOrStringLiteral(
  identifierName: string,
  node: Expression | PrivateIdentifier
): node is Identifier | Literal {
  return (
    (node.type === 'Identifier' && node.name === identifierName) ||
    (node.type === 'Literal' && node.value === identifierName)
  );
}

function isArrayMethodCall(
  methodName: string
): (node: Expression) => node is CallExpression {
  return function (node: Expression): node is CallExpression {
    return (
      node.type === 'CallExpression' &&
      node.callee.type === 'MemberExpression' &&
      isIdentifierOrStringLiteral(methodName, node.callee.property) &&
      node.arguments.length >= 1
    );
  };
}

const isFindCall = isArrayMethodCall('find');
const isFilterCall = isArrayMethodCall('filter');

function isFilterLengthCall(node: Expression): node is MemberExpression {
  return (
    node.type === 'MemberExpression' &&
    isIdentifierOrStringLiteral('length', node.property) &&
    node.object.type === 'CallExpression' &&
    isFilterCall(node.object)
  );
}

function reportFind(
  context: Rule.RuleContext,
  node: Node,
  findCall: CallExpression,
  shouldNegate: boolean,
  check: FindCheck
) {
  if (findCall.callee.type !== 'MemberExpression') {
    return;
  }

  const sourceCode = context.sourceCode;
  const arrayNode = findCall.callee.object;
  const rawArrayText = sourceCode.getText(arrayNode);
  const arrayText = needsParensForPropertyAccess(arrayNode)
    ? `(${rawArrayText})`
    : rawArrayText;
  const argsText = formatArguments(findCall.arguments, sourceCode);

  const replacement = shouldNegate
    ? `!${arrayText}.some(${argsText})`
    : `${arrayText}.some(${argsText})`;

  const fix = (fixer: Rule.RuleFixer) => fixer.replaceText(node, replacement);

  if (isSafeToFix(context, arrayNode, check)) {
    context.report({node, messageId: 'preferArraySome', fix});
    return;
  }

  context.report({
    node,
    messageId: 'preferArraySome',
    suggest: [
      {
        messageId:
          check === 'falsy' ? 'suggestSomeFalsy' : 'suggestSomeUndefined',
        fix
      }
    ]
  });
}

function reportFilterLength(
  context: Rule.RuleContext,
  node: Node,
  filterLengthCall: MemberExpression,
  shouldNegate: boolean
) {
  if (filterLengthCall.object.type !== 'CallExpression') {
    return;
  }
  if (filterLengthCall.object.callee.type !== 'MemberExpression') {
    return;
  }

  const sourceCode = context.sourceCode;
  const arrayNode = filterLengthCall.object.callee.object;
  const rawArrayText = sourceCode.getText(arrayNode);
  const arrayText = needsParensForPropertyAccess(arrayNode)
    ? `(${rawArrayText})`
    : rawArrayText;
  const argsText = formatArguments(
    filterLengthCall.object.arguments,
    sourceCode
  );

  const replacement = shouldNegate
    ? `!${arrayText}.some(${argsText})`
    : `${arrayText}.some(${argsText})`;

  context.report({
    node,
    messageId: 'preferArraySome',
    fix(fixer) {
      return fixer.replaceText(node, replacement);
    }
  });
}

function checkBinaryExpression(
  node: BinaryExpression & Rule.NodeParentExtension,
  context: Rule.RuleContext
) {
  const {left, right, operator} = node;

  if (left.type === 'PrivateIdentifier') {
    return;
  }

  let findCall: CallExpression | undefined;
  let filterLengthCall: MemberExpression | undefined;
  let constantSide: Expression;

  if (isFindCall(left)) {
    findCall = left;
    constantSide = right;
  } else if (isFindCall(right)) {
    findCall = right;
    constantSide = left;
  } else if (isFilterLengthCall(left)) {
    filterLengthCall = left;
    constantSide = right;
  } else if (isFilterLengthCall(right)) {
    filterLengthCall = right;
    constantSide = left;
  } else {
    return;
  }

  if (findCall !== undefined) {
    const nullishType = isNullish(constantSide);
    if (!nullishType) {
      return;
    }

    if (operator === '===' || operator === '!==') {
      if (nullishType !== 'undefined') {
        return;
      }
      const shouldNegate = operator === '===';
      reportFind(context, node, findCall, shouldNegate, 'undefined');
      return;
    }
  } else if (filterLengthCall !== undefined) {
    // Map the operator direction to effectively be filterLengthSide <op> constantSide
    let ltrOperator = operator;
    if (left === constantSide) {
      ltrOperator =
        (
          {
            '>': '<',
            '<': '>',
            '<=': '>=',
            '>=': '<='
          } as Partial<Record<BinaryOperator, BinaryOperator>>
        )[operator] ?? operator;
    }

    if (constantSide.type === 'Literal' && constantSide.value === 0) {
      if (ltrOperator === '===' || ltrOperator === '<=') {
        reportFilterLength(context, node, filterLengthCall, true);
      } else if (ltrOperator === '!==' || ltrOperator === '>') {
        reportFilterLength(context, node, filterLengthCall, false);
      }
    } else if (constantSide.type === 'Literal' && constantSide.value === 1) {
      if (ltrOperator === '<') {
        reportFilterLength(context, node, filterLengthCall, true);
      } else if (ltrOperator === '>=') {
        reportFilterLength(context, node, filterLengthCall, false);
      }
    }
  }
}

function checkUnaryExpression(
  node: UnaryExpression & Rule.NodeParentExtension,
  context: Rule.RuleContext
) {
  // !arr.find(fn) -> !arr.some(fn)
  if (node.operator === '!' && isFindCall(node.argument)) {
    reportFind(context, node, node.argument, true, 'falsy');
    return;
  }

  // !arr.filter(fn).length -> !array.some(fn)
  if (node.operator === '!' && isFilterLengthCall(node.argument)) {
    reportFilterLength(context, node, node.argument, true);
    return;
  }

  // !!arr.find(fn) -> arr.some(fn)
  if (
    node.operator === '!' &&
    node.argument.type === 'UnaryExpression' &&
    node.argument.operator === '!' &&
    isFindCall(node.argument.argument)
  ) {
    reportFind(context, node, node.argument.argument, false, 'falsy');
    return;
  }

  // !!arr.filter(fn).length -> arr.some(fn)
  if (
    node.operator === '!' &&
    node.argument.type === 'UnaryExpression' &&
    node.argument.operator === '!' &&
    isFilterLengthCall(node.argument.argument)
  ) {
    reportFilterLength(context, node, node.argument.argument, false);
  }
}

export const preferArraySome: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Prefer Array.some() over Array.find() and Array.filter().length checks when checking for element existence',
      recommended: true
    },
    fixable: 'code',
    hasSuggestions: true,
    schema: [],
    messages: {
      preferArraySome:
        'Use Array.some() instead of Array.find() and Array.filter().length checks when checking for element existence',
      suggestSomeFalsy:
        'Replace with Array.some(). This changes the result if the found element can be falsy',
      suggestSomeUndefined:
        'Replace with Array.some(). This changes the result if the found element can be undefined'
    }
  },
  create(context) {
    return {
      BinaryExpression(node: BinaryExpression & Rule.NodeParentExtension) {
        checkBinaryExpression(node, context);
      },
      UnaryExpression(node: UnaryExpression & Rule.NodeParentExtension) {
        // Skip inner ! if it's inside !! (the outer will handle it)
        if (node.operator === '!' && node.parent) {
          if (
            node.parent.type === 'UnaryExpression' &&
            node.parent.operator === '!'
          ) {
            return;
          }
        }

        checkUnaryExpression(node, context);
      },
      CallExpression(node: CallExpression & Rule.NodeParentExtension) {
        // Skip if handled by UnaryExpression or BinaryExpression
        if (
          node.parent?.type === 'UnaryExpression' ||
          node.parent?.type === 'BinaryExpression'
        ) {
          return;
        }

        if (!isFindCall(node)) {
          return;
        }

        if (isInBooleanContext(node)) {
          reportFind(context, node, node, false, 'falsy');
        }
      },
      MemberExpression(node: MemberExpression & Rule.NodeParentExtension) {
        // Skip if handled by UnaryExpression or BinaryExpression
        if (
          node.parent?.type === 'UnaryExpression' ||
          node.parent?.type === 'BinaryExpression'
        ) {
          return;
        }

        if (!isFilterLengthCall(node)) {
          return;
        }

        if (isInBooleanContext(node)) {
          reportFilterLength(context, node, node, false);
        }
      }
    };
  }
};
