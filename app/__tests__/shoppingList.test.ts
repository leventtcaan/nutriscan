import type { Outcome } from '../src/api/types';
import { buildList, listText } from '../src/features/share/shoppingList';
import type { Product } from '../src/features/pantry/pantryStore';

const day = 86_400_000;
const now = 1_000 * day;
const product = (id: string, patch: Partial<Product> = {}): Product => ({
  id, name: id, shelf: 'buy', checkedAt: now, ingredientsText: 'x', basis: 'per_100g', nutrition: {}, complete: true, photo: null, ...patch,
});
const person = { conditions: ['colyak'] };
const build = (items: [Product, Outcome | null][]) => buildList(items.map(([item]) => item), person, (item) => {
  const outcome = items.find(([other]) => other === item)![1];
  return outcome ? { colyak: outcome } : undefined;
}, () => [{ conditionId: 'colyak', reason: 'gluten görünmüyor, kesin değil', amount: false }], now);
const names = (items: { product: Product }[]) => items.map(({ product: { name } }) => name);

describe('the shopping list', () => {
  it('sorts the "Alıyoruz" shelf by what the shopper has to do', () => {
    const list = build([
      [product('temiz'), 'NO_ISSUE_FOUND'], [product('dikkat'), 'CAUTION'], [product('belirsiz'), 'UNVERIFIED'],
      [product('uygun değil'), 'NOT_SUITABLE'], [product('almıyoruz', { shelf: 'avoid' }), 'NO_ISSUE_FOUND'], [product('cevapsız'), null],
      [product('eski', { checkedAt: now - 60 * day }), 'NO_ISSUE_FOUND'], [product('eski dikkat', { checkedAt: now - 90 * day }), 'CAUTION'],
    ]);
    expect(names(list.buy)).toEqual(['temiz']);
    expect(names(list.careful)).toEqual(['dikkat']);
    expect(names(list.check)).toEqual(['belirsiz', 'cevapsız', 'eski', 'eski dikkat']);
    expect(list.leftOut).toBe(1);
  });

  it('puts an unanswered or old product under the label-check heading with its last result and date', () => {
    const list = build([[product('a'), null], [product('b', { checkedAt: now - 61 * day }), 'NO_ISSUE_FOUND']]);
    expect(list.buy).toEqual([]);
    expect(listText(list, { title: 'Alışveriş listesi', notice: null, now })).toMatch(
      /Etikete yine bakın\n- a · Cevap alınamadı · Etikete [^\n]+\n- b · Engel bulunmadı · Etikete [^\n]+/,
    );
  });

  it('says next to an amount that the limit is a legal one, and only then', () => {
    const item = (amount: boolean) => buildList([product('Gofret')], person, () => ({ colyak: 'CAUTION' }), () => [{ conditionId: 'diyabet', reason: 'şekerler 48 g / 100 g', amount }], now);
    const note = /Yasal beyan sınırıdır; kişisel ya da klinik bir sınır değildir/;
    expect(listText(item(true), { title: 'x', notice: null, now })).toMatch(note);
    expect(listText(item(false), { title: 'x', notice: null, now })).not.toMatch(note);
  });

  it('as text: groups, the demo notice and a reminder, and a name only when it is in the title', () => {
    const list = build([[product('Makarna'), 'NO_ISSUE_FOUND'], [product('Sos'), 'UNVERIFIED']]);
    const text = listText(list, { title: 'Alışveriş listesi', notice: 'Demo: kurallar ekip onayında.', now });
    expect(text).toMatch(/^Alışveriş listesi\n/);
    expect(text).toMatch(/Makarna/);
    expect(text).toMatch(/Etikete yine bakın\n- Sos · Doğrulanamadı · Etikete [^\n]+ \(gluten görünmüyor, kesin değil\)/);
    expect(text).toMatch(/Demo: kurallar ekip onayında\./);
    expect(text).not.toMatch(/Elif|[Çç]ölyak/);
    expect(listText(list, { title: 'Elif için alışveriş', notice: null, named: true, now })).toMatch(/- Sos · Doğrulanamadı · Etikete [^\n]+ \(Çölyak: gluten görünmüyor, kesin değil\)/);
  });
});
