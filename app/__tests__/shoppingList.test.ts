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
}, () => [{ conditionId: 'colyak', reason: 'gluten görünmüyor, kesin değil' }], now);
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

  it('never calls an unanswered or old product fine', () => {
    const list = build([[product('a'), null], [product('b', { checkedAt: now - 61 * day }), 'NO_ISSUE_FOUND']]);
    expect(list.buy).toEqual([]);
    expect(listText(list, { title: 'Alışveriş listesi', notice: null, now })).not.toMatch(/Engel bulunmadı/);
  });

  it('as text: groups, the demo notice and a reminder, and a name only when it is in the title', () => {
    const list = build([[product('Makarna'), 'NO_ISSUE_FOUND'], [product('Sos'), 'UNVERIFIED']]);
    const text = listText(list, { title: 'Alışveriş listesi', notice: 'Demo: kurallar ekip onayında.', now });
    expect(text).toMatch(/^Alışveriş listesi\n/);
    expect(text).toMatch(/Makarna/);
    expect(text).toMatch(/Etiketi yeniden kontrol et\n- Sos \(gluten görünmüyor, kesin değil\)/);
    expect(text).toMatch(/Demo: kurallar ekip onayında\./);
    expect(text).not.toMatch(/Elif|[Çç]ölyak/);
    expect(listText(list, { title: 'Elif için alışveriş', notice: null, named: true, now })).toMatch(/- Sos \(Çölyak: gluten görünmüyor, kesin değil\)/);
  });
});
