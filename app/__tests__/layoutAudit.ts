import { StyleSheet, type ViewStyle } from 'react-native';

type Json = null | string | { type: string; props: Record<string, any>; children?: Json[] | null } | Json[];
type Node = Exclude<Json, null | string | Json[]>;
type Style = ViewStyle & { fontSize?: number; textDecorationLine?: string };

export const SMALL_PHONE = { width: 375, height: 667, scale: 2, fontScale: 3.1 };

/** Average width of a letter in the system font, as a part of its size. Measured on bold Turkish text it is a little less. */
const LETTER = 0.56;
const number = (value: unknown) => (typeof value === 'number' ? value : 0);
const side = (style: Style, kind: 'padding' | 'margin', edge: 'Left' | 'Right') => (
  number(style[`${kind}${edge}`] ?? style[`${kind}Horizontal`] ?? style[kind])
);
const isNode = (value: Json): value is Node => typeof value === 'object' && value !== null && !Array.isArray(value);
const kids = (node: Node): Node[] => (node.children ?? []).flat().filter(isNode);
const styleOf = (node: Node): Style => (StyleSheet.flatten(node.props.style) ?? {}) as Style;
const isText = (node: Node) => node.type === 'Text' || node.type === 'TextInput';

function words(node: Json): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(words);
  return node ? (node.children ?? []).flatMap(words) : [];
}

function fontSize(node: Node, fontScale: number): number {
  const size = styleOf(node).fontSize ?? 14;
  if (node.props.allowFontScaling === false) return size;
  return size * Math.min(fontScale, node.props.maxFontSizeMultiplier || fontScale);
}

/** What a child takes for certain, so its neighbours in a row cannot have it. */
function fixedWidth(node: Node): number {
  const style = styleOf(node);
  return number(style.width ?? style.minWidth) + side(style, 'margin', 'Left') + side(style, 'margin', 'Right');
}

/**
 * Jest has no layout engine, so this works the widths out from the styles, from the outside in, and reports what cannot
 * fit: a word wider than its space, text in a row that is not allowed to shrink, and growing text in a fixed height.
 * An estimate, not a rendering. It finds the usual causes of cut text; a phone still has the last word.
 */
export function findOverflow(tree: Json, { width, fontScale }: { width: number; fontScale: number }): string[] {
  const problems: string[] = [];

  function visit(node: Node, space: number, fixedHeight: number | null) {
    const style = styleOf(node);
    const text = words(node).join('').trim();
    let inside = typeof style.width === 'number' ? Math.min(style.width, space)
      : typeof style.width === 'string' && style.width.endsWith('%') ? space * parseFloat(style.width) / 100 : space;
    inside -= side(style, 'margin', 'Left') + side(style, 'margin', 'Right') + side(style, 'padding', 'Left') + side(style, 'padding', 'Right')
      + 2 * number(style.borderWidth);

    if (isText(node)) {
      if (node.props.adjustsFontSizeToFit) return;
      const size = fontSize(node, fontScale);
      const longest = text.split(/[\s…]+/u).reduce((best, word) => (word.length > best.length ? word : best), '');
      const needed = longest.length * size * LETTER;
      if (needed > inside + 1) problems.push(`"${longest}" needs ${Math.round(needed)}, has ${Math.round(inside)} in "${text.slice(0, 40)}"`);
      if (fixedHeight !== null && size * 1.2 > fixedHeight) problems.push(`"${text.slice(0, 40)}" is taller than ${fixedHeight}`);
      if (node.props.numberOfLines && node.props.allowFontScaling !== false && !node.props.maxFontSizeMultiplier) {
        problems.push(`"${text.slice(0, 40)}" is cut after ${node.props.numberOfLines} lines at any text size`);
      }
      return;
    }

    // Jest's scroll view keeps the style of its content to itself instead of giving it to the view inside.
    const content = (StyleSheet.flatten(node.props.contentContainerStyle) ?? {}) as Style;
    inside -= side(content, 'padding', 'Left') + side(content, 'padding', 'Right');
    const children = kids(node);
    const row = style.flexDirection === 'row';
    const wraps = style.flexWrap === 'wrap';
    const flow = children.filter((child) => styleOf(child).position !== 'absolute');
    const horizontal = node.type === 'RCTScrollView' && node.props.horizontal;
    for (const child of children) {
      const childStyle = styleOf(child);
      let room = childStyle.position === 'absolute' ? width : inside;
      if (row && !wraps && !horizontal && childStyle.position !== 'absolute') {
        const others = flow.filter((item) => item !== child);
        room = inside - others.reduce((sum, item) => sum + fixedWidth(item), 0) - number(style.gap ?? style.columnGap) * others.length;
        const shrinks = number(childStyle.flex) > 0 || number(childStyle.flexShrink) > 0 || childStyle.width !== undefined;
        const own = words(child).join('').trim();
        const growing = child.props.allowFontScaling !== false;
        if (isText(child) && own && growing && !shrinks && own.length * fontSize(child, fontScale) * LETTER > room) {
          problems.push(`"${own.slice(0, 40)}" cannot shrink in its row`);
        }
      }
      if (horizontal) room = 10_000;
      const height = typeof style.height === 'number' && node.type !== 'RCTScrollView' ? style.height : fixedHeight;
      visit(child, room, childStyle.position === 'absolute' ? null : height);
    }
  }

  const roots = Array.isArray(tree) ? tree : [tree];
  roots.filter(isNode).forEach((node) => visit(node, width, null));
  return [...new Set(problems)];
}
