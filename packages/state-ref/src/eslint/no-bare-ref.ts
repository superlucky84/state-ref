import { missingRefs } from './missing';
import type { Scope } from './missing';
import { refTypes } from './ref-type';
import type { Checker, Node, Type } from './ref-type';

type Message = 'condition' | 'compare' | 'text' | 'draw';
type Data = { ref: string; read: string };
type Context = {
  report(problem: {
    node: Node;
    messageId: Message;
    data: Data;
    suggest: {
      desc: string;
      fix(fixer: { replaceText(node: Node, text: string): unknown }): unknown;
    }[];
  }): void;
  sourceCode: {
    getText(node: Node): string;
    getScope(node: Node): Scope;
    parserServices?: {
      program?: { getTypeChecker(): Checker } | null;
      getTypeAtLocation?(node: Node): Type;
    };
  };
};

const MESSAGES: Record<Message, string> = {
  condition:
    '`{{ref}}` is a stateRef, which is truthy whatever its value is. Check `{{read}}` instead.',
  compare:
    '`{{ref}}` is a stateRef, not its value, so this check never changes its answer. Check `{{read}}` instead.',
  text: '`{{ref}}` is a stateRef, which throws when converted to a string or a number. Use `{{read}}` instead.',
  draw: '`{{ref}}` is a stateRef, which an element cannot render. Use `{{read}}` instead.',
};

/** Appending `.value` to anything else needs parentheses around it. */
const APPENDABLE =
  /^(Identifier|MemberExpression|CallExpression|TSNonNullExpression|ChainExpression)$/;

/**
 * `<p>`, `<svg:a>` and `<React.Fragment>` draw what they are given. A component
 * or a custom element may well want the ref.
 */
const draws = ({ name }: Node) =>
  name.type === 'JSXMemberExpression'
    ? name.property.name === 'Fragment'
    : name.type === 'JSXNamespacedName' ||
      /^([a-z][^-]*|Fragment)$/.test(name.name);

/** React's `ref` and Solid's `use:` directives are given the ref itself. */
const takesRef = ({ name }: Node) =>
  name.name === 'ref' || name.namespace?.name === 'use';

/** Array methods that only ask whether the callback's result is truthy. */
const PREDICATE = /^(filter|find|findIndex|findLast|findLastIndex|some|every)$/;

const isCallTo = (node: Node, object: string, property: string) =>
  node.callee.type === 'MemberExpression' &&
  node.callee.object.name === object &&
  node.callee.property.name === property;

/**
 * Reports a stateRef where only its value makes sense.
 *
 * TypeScript lets these through because a ref is an ordinary object to it, and
 * the conditions and comparisons do not fail at run time either: `if (ref.on)`
 * is true when `on` is `false`. Handing a ref over is never reported, nor is
 * asking whether an optional ref is there.
 */
export const noBareRef = {
  meta: {
    type: 'problem' as const,
    docs: {
      description: 'Require `.value` where a stateRef is used as its value',
      url: 'https://github.com/superlucky84/state-ref/tree/main/packages/state-ref#eslint-rule',
    },
    hasSuggestions: true,
    schema: [],
    messages: MESSAGES,
  },
  create(context: any): Record<string, (node: any) => void> {
    const { sourceCode } = context as Context;
    const services = sourceCode.parserServices;
    const program = services?.program;
    if (!program || !services.getTypeAtLocation)
      throw new Error(
        "state-ref/no-bare-ref needs type information. Put `stateRef.configs.recommended` in the `extends` of the config that sets typescript-eslint's `parserOptions.projectService: true`, so both cover the same files."
      );
    const types = refTypes(program.getTypeChecker(), node =>
      services.getTypeAtLocation!(node)
    );
    const { isRef, isPrimitive, isArray, accessor } = types;
    const mayBeMissing = missingRefs(types, node => sourceCode.getScope(node));

    const check = (node: Node, messageId: Message) => {
      if (!isRef(node)) return;
      if (/^(condition|compare)$/.test(messageId) && mayBeMissing(node)) return;
      const ref = sourceCode.getText(node);
      const read = APPENDABLE.test(node.type)
        ? ref + accessor(node)
        : `(${ref})${accessor(node)}`;
      (context as Context).report({
        node,
        messageId,
        data: { ref, read },
        suggest: [
          { desc: `Use ${read}`, fix: fixer => fixer.replaceText(node, read) },
        ],
      });
    };

    /** The left side of a logical expression is checked where it is visited. */
    const condition = (node: Node | null) => {
      if (node?.type === 'LogicalExpression') condition(node.right);
      else if (node) check(node, 'condition');
    };
    const drawn = (node: Node) => {
      if (node.type === 'ConditionalExpression') {
        drawn(node.consequent);
        drawn(node.alternate);
      } else if (node.type === 'LogicalExpression') drawn(node.right);
      else if (node.type !== 'JSXEmptyExpression') check(node, 'draw');
    };
    const test = (node: Node) => condition(node.test);
    const isPredicate = (callback: Node) => {
      const { type, callee, arguments: args } = callback.parent;
      return (
        type === 'CallExpression' &&
        args[0] === callback &&
        callee.type === 'MemberExpression' &&
        PREDICATE.test(callee.property.name) &&
        isArray(callee.object)
      );
    };

    return {
      IfStatement: test,
      WhileStatement: test,
      DoWhileStatement: test,
      ForStatement: test,
      ConditionalExpression: test,
      ArrowFunctionExpression(node) {
        if (node.body.type !== 'BlockStatement' && isPredicate(node))
          condition(node.body);
      },
      ReturnStatement(node) {
        let callback = node.parent;
        while (callback && !/Function/.test(callback.type))
          callback = callback.parent;
        if (callback && isPredicate(callback)) condition(node.argument);
      },
      SwitchStatement({ discriminant, cases }) {
        if (cases.some(({ test }: Node) => test && isPrimitive(test)))
          check(discriminant, 'compare');
      },
      LogicalExpression({ left }) {
        // `(ref.on && ref.name) || 'x'` gets one report, on `ref.on`.
        if (left.type !== 'LogicalExpression') check(left, 'condition');
      },
      UnaryExpression({ operator, argument, parent }) {
        if (operator === '!') condition(argument);
        else if (operator === 'typeof') {
          if (/^(BinaryExpression|SwitchStatement)$/.test(parent.type))
            check(argument, 'compare');
        } else if (operator === '+' || operator === '-')
          check(argument, 'text');
      },
      BinaryExpression({ operator, left, right }) {
        if (/^[!=]==?$/.test(operator)) {
          // Two refs may be compared to see whether they are the same one.
          if (isPrimitive(right)) check(left, 'compare');
          else if (isPrimitive(left)) check(right, 'compare');
        } else if (operator === 'instanceof') check(left, 'compare');
        else if (operator !== 'in') {
          check(left, 'text');
          check(right, 'text');
        }
      },
      AssignmentExpression({ operator, right }) {
        if (operator === '+=') check(right, 'text');
      },
      CallExpression(node) {
        const [first] = node.arguments;
        if (!first || first.type === 'SpreadElement') return;
        if (node.callee.name === 'Boolean') condition(first);
        else if (/^(String|Number)$/.test(node.callee.name))
          check(first, 'text');
        else if (isCallTo(node, 'Array', 'isArray')) check(first, 'compare');
      },
      TemplateLiteral(node) {
        if (node.parent.type !== 'TaggedTemplateExpression')
          for (const part of node.expressions) check(part, 'text');
      },
      JSXExpressionContainer(node) {
        const { parent } = node;
        if (
          parent.type === 'JSXFragment' ||
          (parent.type === 'JSXElement' && draws(parent.openingElement)) ||
          (parent.type === 'JSXAttribute' &&
            !takesRef(parent) &&
            draws(parent.parent))
        )
          drawn(node.expression);
      },
    };
  },
};
