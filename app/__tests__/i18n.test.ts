import tr from '../src/i18n/tr.json';
import { t } from '../src/i18n';
import { findForbidden, FORBIDDEN_ALLOWLIST_KEYS } from '../src/i18n/forbidden';

describe('i18n', () => {
  it('returns the Turkish text for a known key', () => {
    expect(t('profile.titleSelf')).toBe((tr as Record<string, string>)['profile.titleSelf']);
  });

  it('throws for an unknown key (no silent fallback to the key itself)', () => {
    expect(() => t('does.not.exist' as never)).toThrow();
  });

  it('substitutes {name} placeholders', () => {
    const key = Object.keys(tr).find((k) => (tr as Record<string, string>)[k].includes('{'));
    if (!key) return; // no parameterised text yet
    const text = t(key as never, { count: 3, name: 'X' });
    expect(text).not.toMatch(/\{(count|name)\}/);
  });

  it('carries the four outcome labels verbatim', () => {
    expect(t('outcome.NOT_SUITABLE')).toBe('Uygun değil');
    expect(t('outcome.CAUTION')).toBe('Dikkat');
    expect(t('outcome.NO_ISSUE_FOUND')).toBe('Engel bulunmadı');
    expect(t('outcome.UNVERIFIED')).toBe('Doğrulanamadı');
  });
});

describe('forbidden-word scan (07 §4 rule 4, red line 2)', () => {
  it.each([
    'Bu ürün güvenli',
    'GÜVENLİDİR',
    'zararlı madde',
    'ZARARLIDIR',
    'migreni tetikler',
    'tetikleyebilir',
    'tedavi eder',
    'TEDAVİSİ',
    'kalp krizini önler',
    'önleyici etki',
    'teşhis koyar',
    'migreni tetikliyor',
    'KRİZİ ÖNLÜYOR',
  ])('flags %p', (text) => {
    expect(findForbidden(text).length).toBeGreaterThan(0);
  });

  it.each(['Engel bulunmadı', 'Doğrulanamadı', 'İçindekiler metnini düzeltin', 'Tekrar dene', 'önce profil seçin'])(
    'does not flag %p',
    (text) => {
      expect(findForbidden(text)).toEqual([]);
    },
  );

  it('no user-facing text outside the allowlist contains a forbidden word', () => {
    const offenders = Object.entries(tr as Record<string, string>)
      .filter(([key]) => !FORBIDDEN_ALLOWLIST_KEYS.includes(key))
      .flatMap(([key, text]) => findForbidden(text).map((w) => `${key}: ${w}`));
    expect(offenders).toEqual([]);
  });
});
