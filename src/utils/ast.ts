import type {CallExpression, Identifier, Node, Expression} from 'estree';
import type {TSESLint, TSESTree} from '@typescript-eslint/utils';
import type {Rule, Scope, SourceCode} from 'eslint';

export type AnyNode = Node | TSESTree.Node;

type NodeWithParent = (Node & Rule.NodeParentExtension) | TSESTree.Node;

const arrayReturningMethods = new Set([
  'concat',
  'copyWithin',
  'fill',
  'filter',
  'flat',
  'flatMap',
  'map',
  'reverse',
  'slice',
  'sort',
  'splice',
  'split',
  'toReversed',
  'toSorted',
  'toSpliced',
  'with'
]);

/**
 * Checks if an expression is syntactically known to produce an array.
 * e.g. array literals, Array.from/of, Object.keys/values/entries, and
 * calls to array-returning methods.
 */
export function isSyntacticallyKnownArray(node: AnyNode): boolean {
  if (node.type === 'ArrayExpression') return true;
  if (node.type !== 'CallExpression') return false;
  const callee = node.callee;
  if (
    callee.type !== 'MemberExpression' ||
    callee.property.type !== 'Identifier'
  ) {
    return false;
  }
  if (
    callee.object.type === 'Identifier' &&
    callee.object.name === 'Array' &&
    (callee.property.name === 'from' || callee.property.name === 'of')
  ) {
    return true;
  }
  if (
    callee.object.type === 'Identifier' &&
    callee.object.name === 'Object' &&
    (callee.property.name === 'keys' ||
      callee.property.name === 'values' ||
      callee.property.name === 'entries')
  ) {
    return true;
  }
  return arrayReturningMethods.has(callee.property.name);
}

/**
 * Checks if a node is in a boolean context (where the result is only used as truthy/falsy).
 * e.g. if conditions, while loops, ternary tests, logical operators
 */
export function isInBooleanContext(node: AnyNode): boolean {
  const parent = (node as NodeWithParent).parent;

  if (!parent) {
    return false;
  }

  // if/while/for/do-while test
  if (
    (parent.type === 'IfStatement' && parent.test === node) ||
    (parent.type === 'WhileStatement' && parent.test === node) ||
    (parent.type === 'ForStatement' && parent.test === node) ||
    (parent.type === 'DoWhileStatement' && parent.test === node)
  ) {
    return true;
  }

  // ternaries
  if (parent.type === 'ConditionalExpression' && parent.test === node) {
    return true;
  }

  // check the parent recursively for unary ! and logical operators
  if (
    (parent.type === 'UnaryExpression' && parent.operator === '!') ||
    (parent.type === 'LogicalExpression' &&
      (parent.operator === '&&' || parent.operator === '||'))
  ) {
    return isInBooleanContext(parent);
  }

  return false;
}

/**
 * Checks if a node is undefined, null, or void 0.
 * Returns the type of nullish value or false if not nullish.
 */
export function isNullish(node: Expression): 'undefined' | 'null' | false {
  if (node.type === 'Identifier' && node.name === 'undefined') {
    return 'undefined';
  }
  if (node.type === 'Literal' && node.value === null) {
    return 'null';
  }
  // void 0
  if (
    node.type === 'UnaryExpression' &&
    node.operator === 'void' &&
    node.argument.type === 'Literal' &&
    node.argument.value === 0
  ) {
    return 'undefined';
  }
  return false;
}

/**
 * Checks if a CallExpression is a copy operation that creates a shallow copy of an array.
 * e.g. concat(), slice(), slice(0)
 */
export function isCopyCall(node: CallExpression): boolean {
  if (
    node.callee.type !== 'MemberExpression' ||
    node.callee.property.type !== 'Identifier'
  ) {
    return false;
  }

  const methodName = node.callee.property.name;

  if (
    (methodName === 'concat' || methodName === 'slice') &&
    node.arguments.length === 0
  ) {
    return true;
  }

  if (
    methodName === 'slice' &&
    node.arguments.length === 1 &&
    node.arguments[0]?.type === 'Literal' &&
    node.arguments[0].value === 0
  ) {
    return true;
  }

  return false;
}

/**
 * Extracts the array node from array copy patterns.
 */
export function getArrayFromCopyPattern(
  node: TSESTree.Node
): TSESTree.Node | null;
export function getArrayFromCopyPattern(node: Node): Node | null;
export function getArrayFromCopyPattern(node: AnyNode): AnyNode | null {
  if (
    node.type === 'CallExpression' &&
    isCopyCall(node as CallExpression) &&
    node.callee.type === 'MemberExpression'
  ) {
    return node.callee.object;
  }

  if (
    node.type === 'ArrayExpression' &&
    node.elements.length === 1 &&
    node.elements[0]?.type === 'SpreadElement'
  ) {
    return node.elements[0].argument;
  }

  return null;
}

/**
 * Whether replacing a node with a binary expression would change its grouping.
 */
export function needsParensForBinaryExpression(
  node: AnyNode,
  operator: '**' | '==='
): boolean {
  const parent = (node as NodeWithParent).parent;
  switch (parent?.type) {
    case 'ChainExpression':
      return needsParensForBinaryExpression(parent, operator);
    case 'UnaryExpression':
    case 'AwaitExpression':
    case 'TSTypeAssertion':
    case 'TSNonNullExpression':
      return true;
    case 'TSAsExpression':
    case 'TSSatisfiesExpression':
      return operator === '===';
    case 'BinaryExpression':
      // Exponentiation associates right, equality associates left.
      if (operator === '**') {
        return parent.operator === '**' && parent.left === node;
      }
      switch (parent.operator) {
        case '==':
        case '!=':
        case '===':
        case '!==':
          return parent.right === node;
        case '&':
        case '^':
        case '|':
          return false;
        default:
          return true;
      }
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

/**
 * Wraps a binary replacement only when the surrounding syntax requires it.
 */
export function wrapBinaryExpression(
  node: AnyNode,
  operator: '**' | '===',
  replacement: string,
  sourceCode: SourceCode | Readonly<TSESLint.SourceCode>
): string {
  if (!needsParensForBinaryExpression(node, operator)) return replacement;

  const source = sourceCode as SourceCode;
  const isParenthesized =
    source.getTokenBefore(node as Node)?.value === '(' &&
    source.getTokenAfter(node as Node)?.value === ')';
  return isParenthesized ? replacement : `(${replacement})`;
}

/**
 * Checks if a node needs to be wrapped in parentheses when used as the
 * object of a property access (e.g. `expr.foo()`).
 */
export function needsParensForPropertyAccess(node: AnyNode): boolean {
  switch (node.type) {
    case 'Identifier':
    case 'MemberExpression':
    case 'CallExpression':
    case 'Literal':
    case 'ArrayExpression':
    case 'ObjectExpression':
    case 'TemplateLiteral':
    case 'TaggedTemplateExpression':
    case 'ThisExpression':
    case 'NewExpression':
    case 'ChainExpression':
    case 'MetaProperty':
      return false;
    default:
      return true;
  }
}

/**
 * Checks if a copy pattern (node passed to getArrayFromCopyPattern) uses
 * optional chaining on the copy method call, e.g. `arr?.slice()`.
 */
export function isCopyPatternOptional(node: AnyNode): boolean {
  return (
    node.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    node.callee.optional === true
  );
}

/**
 * Checks if a call can be skipped by an optional chain in its callee,
 * e.g. `a?.concat(b)` or `a?.b.concat(c)`
 */
export function isOptionalCall(node: AnyNode): boolean {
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

/**
 * Formats arguments from a CallExpression as a comma-separated string.
 */
export function formatArguments(
  args: TSESTree.CallExpression['arguments'],
  sourceCode: Readonly<TSESLint.SourceCode>
): string;
export function formatArguments(
  args: CallExpression['arguments'],
  sourceCode: SourceCode
): string;
export function formatArguments(
  args: CallExpression['arguments'] | TSESTree.CallExpression['arguments'],
  sourceCode: SourceCode | Readonly<TSESLint.SourceCode>
): string {
  if (args.length === 0) {
    return '';
  }
  return args
    .map((arg) => {
      const text = (sourceCode as SourceCode).getText(arg as Node);
      return arg.type === 'SequenceExpression' ? `(${text})` : text;
    })
    .join(', ');
}

const NON_ARRAY_COPY_SOURCE_CTORS = new Set(['Set', 'Map']);
const NON_ARRAY_COPY_SOURCE_TYPES = new Set([
  'Iterable',
  'IterableIterator',
  'Iterator',
  'Map',
  'ReadonlyMap',
  'ReadonlySet',
  'Set',
  'URLSearchParams'
]);
const ITERATOR_RETURNING_METHODS = new Set(['entries', 'keys', 'values']);

function getTypeReferenceName(node: TSESTree.Node): string | null {
  if (node.type !== 'TSTypeReference') {
    return null;
  }

  const {typeName} = node;
  if (typeName.type === 'Identifier') {
    return typeName.name;
  }
  if (typeName.type === 'TSQualifiedName') {
    return typeName.right.name;
  }
  return null;
}

function hasKnownNonArrayTypeAnnotation(node: TSESTree.BindingName): boolean {
  const typeAnnotation = node.typeAnnotation;
  if (!typeAnnotation) {
    return false;
  }

  const annotation = typeAnnotation.typeAnnotation;
  if (annotation.type === 'TSUnionType') {
    return annotation.types.some((typeNode) => hasKnownNonArrayType(typeNode));
  }
  return hasKnownNonArrayType(annotation);
}

function hasKnownNonArrayType(node: TSESTree.Node): boolean {
  const typeName = getTypeReferenceName(node);
  return typeName !== null && NON_ARRAY_COPY_SOURCE_TYPES.has(typeName);
}

function isIteratorReturningCall(node: TSESTree.Node): boolean {
  return (
    node.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    node.callee.property.type === 'Identifier' &&
    ITERATOR_RETURNING_METHODS.has(node.callee.property.name) &&
    !(
      node.callee.object.type === 'Identifier' &&
      node.callee.object.name === 'Object'
    )
  );
}

function isKnownNonArrayCopySource(node: TSESTree.Node): boolean {
  return (
    isIteratorReturningCall(node) ||
    (node.type === 'NewExpression' &&
      node.callee.type === 'Identifier' &&
      NON_ARRAY_COPY_SOURCE_CTORS.has(node.callee.name))
  );
}

/**
 * Returns the variable an identifier refers to, as resolved by ESLint's scope
 * analysis, or null if it can't be statically resolved (e.g. undeclared
 * globals, or bindings in a `with` block).
 */
export function resolveVariable(
  node: TSESTree.Identifier,
  sourceCode: Readonly<TSESLint.SourceCode>
): TSESLint.Scope.Variable | null;
export function resolveVariable(
  node: Identifier,
  sourceCode: SourceCode
): Scope.Variable | null;
export function resolveVariable(
  node: Identifier | TSESTree.Identifier,
  sourceCode: SourceCode | Readonly<TSESLint.SourceCode>
): Scope.Variable | TSESLint.Scope.Variable | null {
  const scope = (sourceCode as SourceCode).getScope(node as Identifier);
  return (
    scope.references.find((ref) => ref.identifier === node)?.resolved ?? null
  );
}

/**
 * Whether the node is (or is a variable holding) a known non-array iterable,
 * such as a `Set`, `Map` or iterator, which doesn't have the array copy methods
 */
export function resolvesToKnownNonArrayCopySource(
  node: TSESTree.Node,
  context: Readonly<TSESLint.RuleContext<string, unknown[]>>
): boolean {
  if (isKnownNonArrayCopySource(node)) {
    return true;
  }

  if (node.type !== 'Identifier') {
    return false;
  }

  const variable = resolveVariable(node, context.sourceCode);

  if (!variable || variable.defs.length !== 1) {
    return false;
  }

  const def = variable.defs[0];
  if (!def || (def.type !== 'Variable' && def.type !== 'Parameter')) {
    return false;
  }

  if (hasKnownNonArrayTypeAnnotation(def.name)) {
    return true;
  }

  if (def.type !== 'Variable' || def.node.type !== 'VariableDeclarator') {
    return false;
  }

  const init = def.node.init;

  return (
    init !== null &&
    isKnownNonArrayCopySource(init) &&
    variable.references.every((ref) => !ref.isWrite() || ref.writeExpr === init)
  );
}

/**
 * Returns the list of statements held by a statement container (e.g. a block
 * or switch case), or null if the node doesn't hold a statement list.
 */
export function getStatementList(node: TSESTree.Node): TSESTree.Node[] | null {
  switch (node.type) {
    case 'Program':
    case 'BlockStatement':
    case 'StaticBlock':
      return node.body;
    case 'SwitchCase':
      return node.consequent;
    default:
      return null;
  }
}
