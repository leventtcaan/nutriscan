/** Lower case without Turkish marks. Keeps the length, so positions in the folded text are positions in the original. */
export function fold(text: string): string {
  return Array.from(text, (char) => {
    if (char === 'İ' || char === 'I' || char === 'ı') return 'i';
    const plain = char.normalize('NFD')[0].toLowerCase();
    return plain.length === char.length ? plain : char;
  }).join('');
}

/** Number of single-letter mistakes between two words. */
export function mistakes(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current.push(Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    previous = current;
  }
  return previous[b.length];
}
