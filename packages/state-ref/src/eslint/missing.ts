/**
 * Finds refs that TypeScript says are there but may not be.
 *
 * Without `noUncheckedIndexedAccess`, `refs[i]` has the type of a ref for any
 * `i`. Asking whether it is there is correct code, and `.value` would throw on
 * the missing one, so a condition on it must not be reported. The type does not
 * tell, so this looks at where the ref came from.
 */
import type { Node, RefTypes } from './ref-type';

type Variable = {
  defs: { name: Node }[];
  references: { identifier: Node; isWrite(): boolean }[];
};
export type Scope = { set: Map<string, Variable>; upper: Scope | null };

export function missingRefs(
  { isRef, isArray, isDeclared }: RefTypes,
  scopeOf: (node: Node) => Scope
): (node: Node) => boolean {
  const visiting = new Set<Variable>();

  const variableOf = ({ name }: Node, from: Scope) => {
    for (let scope: Scope | null = from; scope; scope = scope.upper) {
      const variable = scope.set.get(name);
      if (variable) return variable;
    }
    return undefined;
  };

  /** Iterating a ref gives refs. Any other list may hold failed lookups. */
  const holdsOnlyRefs = (list: Node): boolean =>
    isRef(list) ||
    (list.type === 'ArrayExpression' &&
      list.elements.every(
        (item: Node | null) =>
          item &&
          (item.type === 'SpreadElement'
            ? holdsOnlyRefs(item.argument)
            : !mayBeMissing(item))
      ));

  /** `name` is where a variable is declared or assigned. */
  const receivesMissing = (name: Node): boolean => {
    const { parent } = name;
    switch (parent.type) {
      case 'VariableDeclarator': {
        if (parent.init) return mayBeMissing(parent.init);
        const loop = parent.parent.parent;
        return loop.type === 'ForOfStatement' && !holdsOnlyRefs(loop.right);
      }
      case 'AssignmentExpression':
      case 'AssignmentPattern':
        return mayBeMissing(parent.right);
      case 'ArrayPattern':
        return !isDeclared(parent, String(parent.elements.indexOf(name)));
      case 'Property':
        return isLookup(parent.parent, parent.key, parent.computed);
      case 'ArrowFunctionExpression':
      case 'FunctionExpression': {
        const { type, callee, arguments: args } = parent.parent;
        return (
          type === 'CallExpression' &&
          args.includes(parent) &&
          callee.type === 'MemberExpression' &&
          isArray(callee.object) &&
          !holdsOnlyRefs(callee.object)
        );
      }
      default:
        return false;
    }
  };

  /** A key the type does not list. Under a ref every key gives a ref. */
  const isLookup = (owner: Node, key: Node, computed: boolean) =>
    !isRef(owner) && !isDeclared(owner, key, computed);

  const mayBeMissing = (node: Node): boolean => {
    switch (node.type) {
      case 'Identifier': {
        const variable = variableOf(node, scopeOf(node));
        if (!variable || visiting.has(variable)) return false;
        visiting.add(variable);
        const result = [
          ...variable.defs.map(({ name }) => name),
          ...variable.references
            .filter(reference => reference.isWrite())
            .map(({ identifier }) => identifier),
        ].some(receivesMissing);
        visiting.delete(variable);
        return result;
      }
      case 'MemberExpression':
        return isLookup(node.object, node.property, node.computed);
      case 'ConditionalExpression':
        return mayBeMissing(node.consequent) || mayBeMissing(node.alternate);
      case 'LogicalExpression':
        return mayBeMissing(node.right);
      case 'ChainExpression':
      case 'TSAsExpression':
      case 'TSSatisfiesExpression':
        return mayBeMissing(node.expression);
      default:
        return false;
    }
  };

  return mayBeMissing;
}
