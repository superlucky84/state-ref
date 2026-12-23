/**
 * Tells a stateRef from every other type, through the TypeScript checker.
 *
 * A ref to a string is `{ value: string }`, and so are a Vue ref, a form field
 * and a config entry. Shape cannot tell them apart, so this asks where the type
 * was written: inside one of the aliases below, in state-ref's own packages.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** The parts of TypeScript's API this reads, so no import of it is needed. */
export type Type = {
  flags: number;
  types: Type[];
  symbol?: TypeSymbol;
  aliasSymbol?: TypeSymbol;
  /** Literal types only. */
  value?: unknown;
  isUnion(): boolean;
  isIntersection(): boolean;
  /** A type parameter's constraint. */
  getConstraint(): Type | undefined;
};
type TypeSymbol = { name: string; declarations?: Declaration[] };
type Declaration = {
  parent?: Declaration;
  symbol?: TypeSymbol;
  getSourceFile(): { fileName: string };
};
export type Checker = {
  getNonNullableType(type: Type): Type;
  getBaseTypeOfLiteralType(type: Type): Type;
  getPropertyOfType(type: Type, name: string): unknown;
  getUndefinedType(): Type;
} & Partial<Record<(typeof PRIMITIVES)[number], () => Type>>;

/** TypeScript 5.0 and older have no `getBigIntType`. */
const PRIMITIVES = [
  'getStringType',
  'getNumberType',
  'getBigIntType',
  'getBooleanType',
  'getESSymbolType',
  'getUndefinedType',
  'getNullType',
] as const;

/** What the rule needs from an ESTree node. */
export type Node = {
  type: string;
  parent: Node;
  // ESTree fields differ by node; the rule reads them behind a `type` check.
  [field: string]: any;
};

const PACKAGES = new Set(['state-ref', '@stateref/sync']);
const ALIASES = new Set([
  'StateRefStore',
  'ProvidedRef',
  // @stateref/sync's readonly display refs.
  'DisplayMember',
  'PresentNode',
  'OpenPaths',
]);

/**
 * The name in the nearest package.json, because folder names do not tell:
 * package managers and workspaces lay packages out as they like.
 */
const packageName = (dir: string): string | undefined => {
  try {
    const { name } = JSON.parse(
      readFileSync(join(dir, 'package.json'), 'utf8')
    );
    if (name) return name;
  } catch {
    // Not a package root.
  }
  const parent = dirname(dir);
  return parent === dir ? undefined : packageName(parent);
};

/** `field?.name` and `field?.name.first` give `undefined` without a field. */
const mayStopShort = (node: Node): boolean =>
  node.optional ||
  (node.type === 'MemberExpression' && mayStopShort(node.object)) ||
  (node.type === 'CallExpression' && mayStopShort(node.callee));

export type RefTypes = {
  /** By its type: never for `any` or an optional ref. */
  isRef(node: Node): boolean;
  isPrimitive(node: Node): boolean;
  isArray(node: Node): boolean;
  /** Whether the type of `owner` lists the key, instead of allowing any key. */
  isDeclared(owner: Node, key: Node | string, computed?: boolean): boolean;
  /** How to read the value: an optional field needs `?.` to compile. */
  accessor(node: Node): string;
};

export function refTypes(
  checker: Checker,
  typeOf: (node: Node) => Type
): RefTypes {
  const known = new WeakMap<Type, boolean>();
  const files = new Map<string, boolean>();
  const missing = checker.getUndefinedType();
  /** Without strictNullChecks an optional ref has the type of a ref. */
  const strict = checker.getNonNullableType(missing) !== missing;
  // The numbers behind `flags` changed in TypeScript 6, so ask for them.
  const primitives = new Set(PRIMITIVES.map(kind => checker[kind]?.().flags));

  const isOurFile = (fileName: string): boolean => {
    let result = files.get(fileName);
    if (result === undefined) {
      result = PACKAGES.has(packageName(dirname(fileName)) ?? '');
      files.set(fileName, result);
    }
    return result;
  };

  const isOurs = (symbol: TypeSymbol | undefined): boolean =>
    !!symbol?.declarations?.some(declaration => {
      for (let at: Declaration | undefined = declaration; at; at = at.parent)
        if (at.symbol && ALIASES.has(at.symbol.name))
          return isOurFile(declaration.getSourceFile().fileName);
      return false;
    });

  const isRefType = (type: Type): boolean => {
    let result = known.get(type);
    if (result === undefined) {
      // A type can reach itself while it is being looked at.
      known.set(type, false);
      if (type.isUnion())
        // `field?: StateRefStore<string>` may be missing, and asking is fine.
        result = type.types.every(isRefType);
      else if (type.isIntersection())
        // State with a field called `value` types `.value` as the child ref
        // and the plain value at once; at run time it is the plain value.
        // The other parts of a ref: `Iterable`, and a tuple, which has no symbol.
        result =
          type.types.some(isRefType) &&
          type.types.every(
            part =>
              isRefType(part) || !part.symbol || part.symbol.name === 'Iterable'
          );
      else {
        const constraint = type.getConstraint();
        result =
          isOurs(type.symbol) ||
          isOurs(type.aliasSymbol) ||
          (!!constraint && constraint !== type && isRefType(constraint));
      }
      known.set(type, result);
    }
    return result;
  };

  const isPrimitiveType = (type: Type): boolean => {
    const base = checker.getBaseTypeOfLiteralType(type);
    return (
      primitives.has(base.flags) ||
      (type.isUnion() && type.types.every(isPrimitiveType))
    );
  };

  const isRef = (node: Node): boolean => {
    if (node.type === 'ChainExpression' || node.type === 'TSNonNullExpression')
      return isRef(node.expression);
    const type = typeOf(node);
    if (
      node.type === 'MemberExpression' &&
      (node.computed || node.property.name !== 'value') &&
      (isRef(node.object) ||
        (!mayStopShort(node) && isRefType(typeOf(node.object))))
    )
      // Every path under a ref answers with a ref, so the `undefined` in the
      // type of an optional field belongs to its value.
      return isRefType(checker.getNonNullableType(type));
    return strict && isRefType(type);
  };

  return {
    isRef,
    isPrimitive: node => isPrimitiveType(typeOf(node)),
    isArray: node => /^(Readonly)?Array$/.test(typeOf(node).symbol?.name ?? ''),
    isDeclared(owner, key, computed) {
      const has = (name: unknown) =>
        !!checker.getPropertyOfType(typeOf(owner), String(name));
      if (typeof key === 'string') return has(key);
      if (key.type === 'PrivateIdentifier') return true;
      if (!computed)
        return key.type === 'Literal' ? has(key.value) : has(key.name);
      const type = typeOf(key);
      return (type.isUnion() ? type.types : [type]).every(
        ({ value }) => value !== undefined && has(value)
      );
    },
    accessor(node) {
      const type = typeOf(node);
      return checker.getNonNullableType(type) === type ? '.value' : '?.value';
    },
  };
}
