import type { RawLine, RawReading } from '../modules/label-ocr';
import { locateText } from '../src/features/scan/locateText';
import { parseReading } from '../src/features/scan/parseReading';
import type { ScannedLabel } from '../src/features/scan/types';

/** Real readings of real photos, recorded with modules/label-ocr/scripts/read-label.sh. */
const recorded = (name: string): RawReading => require(`./readings/${name}.json`);

function line(text: string, y: number, x = 0.1, width = 0.8, confidence = 1): RawLine {
  const words = text.split(' ');
  const step = width / words.length;
  return {
    text, confidence, box: { x, y, width, height: 0.02 },
    words: words.map((word, i) => ({ text: word, box: { x: x + i * step, y, width: step * 0.9, height: 0.02 } })),
  };
}

const reading = (lines: RawLine[], unread: RawReading['unread'] = []): RawReading =>
  ({ width: 1000, height: 2000, lines, unread, wholeMs: 0, tilesMs: 0 });

const rows = (...texts: string[]) => reading(texts.map((text, i) => line(text, 0.1 + i * 0.03)));

function label(raw: RawReading): ScannedLabel {
  const result = parseReading(raw, 'file:///photo.jpg');
  if (result.kind !== 'label') throw new Error(`expected a label, got ${result.kind}`);
  return result.label;
}

describe('ingredients block', () => {
  it('starts at the heading, also in the middle of a line, and keeps the line breaks', () => {
    expect(label(rows('KAKAOLU GOFRET - İçindekiler: Şeker, Yağsız', 'Süt Tozu, Tuz.')).ingredientsText)
      .toBe('İçindekiler: Şeker, Yağsız\nSüt Tozu, Tuz.');
  });

  it.each(['İÇİNDEKİLER:', 'Icindekiler.', 'kimdekiler:', 'İcindekller:', 'TR- İcindekiler:', 'İçindekiler / Ingredients:'])(
    'recognises the heading %p', (heading) => {
      expect(label(rows(`${heading} Şeker, Tuz.`)).ingredientsText).toBe('İçindekiler: Şeker, Tuz.');
    });

  it('recognises a heading with two misread letters and no colon, as ML Kit read it on a real wafer', () => {
    expect(label(rows('lcindeliler Buğday Unu (Gluten lçerir), Şeker')).ingredientsText)
      .toBe('İçindekiler: Buğday Unu (Gluten lçerir), Şeker');
  });

  it('does not take an ordinary word that resembles the heading for one', () => {
    expect(parseReading(rows('Paketin içindeki oyuncak yutulabilir', 'İçindeki çekirdekler çıkarılmıştır'), 'file:///photo.jpg'))
      .toMatchObject({ kind: 'no_ingredients' });
  });

  it.each([
    'Enerji ve Besin Öğeleri 100 g', 'Muhafaza Koşulları: Serin yerde', 'Tavsiye edilen tüketim tarihi: 2027',
    'Doğrudan güneş ışığına maruz bırakmayınız.', 'Ingredients: Sugar, salt', 'Состав: сахар, соль', 'GB-Ingredients: Sugar',
  ])('ends before %p', (next) => {
    expect(label(rows('İçindekiler: Şeker, Tuz.', next, 'Net 100 g')).ingredientsText).toBe('İçindekiler: Şeker, Tuz.');
  });

  it('keeps warnings printed after the end of the block, also when they wrap', () => {
    const text = label(rows(
      'İçindekiler: Şeker, Tuz.', 'Serin ve kuru yerde muhafaza ediniz. Eser miktarda Süt, Yumurta', 've Fındık içerebilir. Net 80 g',
    )).ingredientsText;
    expect(text).toBe('İçindekiler: Şeker, Tuz.\nEser miktarda Süt, Yumurta\nve Fındık içerebilir.');
  });

  it.each(['Glutensiz', 'Gluten İçerir.', 'Süt ürünü içerebilir.', 'Eser miktarda fındık bulunabilir.', 'Soya içerebllir.'])(
    'keeps the statement %p wherever it stands', (statement) => {
      expect(label(rows(statement, 'İçindekiler: Şeker.', 'Enerji ve Besin Öğeleri')).ingredientsText).toContain(statement);
      expect(label(rows('İçindekiler: Şeker.', 'Ingredients: Sugar.', statement)).ingredientsText).toContain(statement);
    });

  it('does not add a verb that lost its sentence', () => {
    expect(label(rows('İÇERMEZ', 'İçindekiler: Şeker.')).ingredientsText).toBe('İçindekiler: Şeker.');
  });

  it('reads every product of a mixed pack', () => {
    const text = label(rows('İçindekiler: Şeker.', 'Net 80 g', 'Muhafaza koşulları: serin', 'İçindekiler: Süt, tuz.')).ingredientsText;
    expect(text).toContain('Şeker.');
    expect(text).toContain('Süt, tuz.');
  });

  it('leaves out a nutrition table printed next to the block', () => {
    const text = label(reading([
      line('İçindekiler: Şeker, Yağsız Süt', 0.1, 0.05, 0.6), line('Enerji (kJ)', 0.1, 0.75, 0.2),
      line('Tozu, Tuz.', 0.13, 0.05, 0.3), line('Yağ (g)', 0.13, 0.75, 0.2),
    ])).ingredientsText;
    expect(text).toBe('İçindekiler: Şeker, Yağsız Süt\nTozu, Tuz.');
  });

  it('keeps the right half of a line that was read in two pieces', () => {
    const scanned = label(reading([
      line('İçindekiler: Şeker,', 0.1, 0.05, 0.3), line('Buğday Unu,', 0.1, 0.4, 0.3), line('Kakao Yağı, Süt Tozu, Tuz, Aroma', 0.13, 0.05, 0.8),
    ]));
    expect(scanned.ingredientsText).toContain('Buğday Unu');
  });
});

describe('text that must not get lost silently', () => {
  it('keeps a warning printed before the heading on the same line', () => {
    expect(label(rows('Eser miktarda süt içerebilir. İçindekiler: Şeker.')).ingredientsText).toContain('Eser miktarda süt içerebilir.');
  });

  it.each(['Yağsız Süt Tozu,', 'Tuz, Süt', 'Buğday Unu'])('is not complete when %p beside a short line is left out', (fragment) => {
    const scanned = label(reading([line('İçindekiler: Şeker,', 0.1, 0.05, 0.3), line(fragment, 0.1, 0.5, 0.3)]));
    expect(scanned.ingredientsText.includes(fragment) || !scanned.complete).toBe(true);
  });

  it('is not complete when the text runs off the bottom of the photo', () => {
    expect(label(reading([line('İçindekiler: Şeker,', 0.95), line('Kakao, tuz,', 0.975)])).complete).toBe(false);
  });

  it('does not call a lone heading a label', () => {
    expect(parseReading(rows('İçindekiler:', 'Enerji ve Besin Öğeleri', '100 g'), 'x').kind).toBe('unreadable');
  });
});

describe('what could not be read', () => {
  it.each(['Tuz,', 'Tuz;', 'Aroma:', 'Renklendirici (', 'Renklendirici (E102', 'Buğ-', 'Süt ve', 'Süt VE', 'İçerir:'])(
    'marks a visibly unfinished list ending in %p as incomplete', (ending) => {
      expect(label(rows(`İçindekiler: Şeker, ${ending}`, 'Enerji ve Besin Öğeleri')).complete).toBe(false);
    },
  );

  it('still sees the unfinished list before a separate, complete allergen statement', () => {
    expect(label(rows('İçindekiler: Şeker ve', 'Muhafaza koşulları: Serin yerde.', 'Gluten içerir.')).complete).toBe(false);
  });

  it.each(['Tuz.', 'Aroma (vanilya)', 'Tuz', 'Kahve', 'Güve', 'Gluten içerir'])(
    'accepts a normally ending list with %p', (ending) => {
      expect(label(rows(`İçindekiler: Şeker, ${ending}`, 'Enerji ve Besin Öğeleri')).complete).toBe(true);
    },
  );

  it('does not take the dash after a heading in another language for an unfinished word', () => {
    expect(label(rows('İçindekiler: Pirinç unu, tuz.', '3 KARAMELIZE (33,8%) KREMLI VAFLI -')).complete).toBe(true);
  });

  it('accepts a hyphen inside a word continued on the next line', () => {
    expect(label(rows('İçindekiler: Hindistan Cevi-', 'zi yağı.', 'Enerji ve Besin Öğeleri')).complete).toBe(true);
  });

  const block = [line('İçindekiler: Şeker, Tuz,', 0.1), line('Kakao, Süt.', 0.13), line('Enerji ve Besin Öğeleri', 0.4)];

  it('is complete when every detected region was read', () => {
    expect(label(reading(block)).complete).toBe(true);
  });

  it('is incomplete when text next to the block was detected but not read', () => {
    expect(label(reading(block, [{ x: 0.1, y: 0.162, width: 0.6, height: 0.02 }])).complete).toBe(false);
  });

  it('ignores unread text far from the block', () => {
    expect(label(reading(block, [{ x: 0.1, y: 0.8, width: 0.6, height: 0.02 }])).complete).toBe(true);
  });

  it('is incomplete when a line in the block is barely legible or runs off the photo', () => {
    expect(label(reading([line('İçindekiler: Şeker,', 0.1), line('Kxkao, Sut.', 0.13, 0.1, 0.8, 0.3)])).complete).toBe(false);
    expect(label(reading([line('İçindekiler: Şeker,', 0.1, 0.2, 0.8)])).complete).toBe(false);
  });

  it('is incomplete when a hole is left between the lines of the block', () => {
    expect(label(reading([
      line('İçindekiler: Şeker,', 0.1), line('Tuz, Kakao,', 0.13), line('Süt,', 0.16), line('Nişasta,', 0.25), line('Aroma.', 0.28),
    ])).complete).toBe(false);
  });

  it('is unreadable without lines or with only guesses, and names a photo of the other side', () => {
    expect(parseReading(reading([]), 'x').kind).toBe('unreadable');
    expect(parseReading(reading([line('Içnd kler Skr', 0.1, 0.1, 0.8, 0.3)]), 'x').kind).toBe('unreadable');
    expect(parseReading(rows('KAKAOLU GOFRET', 'Net 80 g'), 'x').kind).toBe('no_ingredients');
  });
});

describe('nutrition table', () => {
  it('leaves a number out when one header names both a portion and 100 g', () => {
    const table = (...header: string[]) => label(rows('İçindekiler: Pirinç unu.', 'Besin değerleri', ...header, 'Tuz (g) 0,4 1,3')).nutrition;
    expect(table('Porsiyon (30 g) / 100 g başına')).toEqual({});
    expect(table('100 g ürün başına ortalama').salt_g).toBe('0,4');
  });

  const table = (...cells: [string, number, number, number][]) =>
    reading([line('İçindekiler: Şeker, Tuz.', 0.1), ...cells.map(([text, y, x, width]) => line(text, y, x, width))]);

  it('reads the 100 g column, not the portion', () => {
    const scanned = label(table(
      ['Enerji ve Besin Öğeleri', 0.3, 0.1, 0.3], ['100 g', 0.3, 0.5, 0.1], ['1 porsiyon', 0.3, 0.7, 0.2],
      ['Karbonhidrat (g)', 0.33, 0.1, 0.3], ['60', 0.33, 0.5, 0.1], ['15', 0.33, 0.7, 0.2],
      ['- Şekerler (g)', 0.36, 0.1, 0.3], ['4.7', 0.36, 0.5, 0.1], ['1,2', 0.36, 0.7, 0.2],
      ['Tuz (g)', 0.39, 0.1, 0.2], ['0,24', 0.39, 0.5, 0.1], ['0,1', 0.39, 0.7, 0.2],
    ));
    expect(scanned.nutrition).toEqual({ carbohydrate_g: '60', sugars_g: '4,7', salt_g: '0,24' });
    expect(scanned.basis).toBe('per_100g');
  });

  it('knows drinks', () => {
    expect(label(table(['100 mL için', 0.3, 0.5, 0.2], ['Şekerler', 0.33, 0.1, 0.2], ['5,2 g', 0.33, 0.5, 0.1])).basis).toBe('per_100ml');
  });

  it('gives no number without a 100 g or 100 ml column', () => {
    expect(label(table(['1 porsiyon', 0.3, 0.5, 0.2], ['Tuz (g)', 0.33, 0.1, 0.2], ['0,2', 0.33, 0.5, 0.1])).nutrition).toEqual({});
  });

  it('finds the 100 g column inside a row that was read as one line', () => {
    const row = line('Tuz (g) 0,1 0,4', 0.33, 0.1, 0.8);
    row.words[2].box = { x: 0.5, y: 0.33, width: 0.08, height: 0.02 };
    row.words[3].box = { x: 0.75, y: 0.33, width: 0.08, height: 0.02 };
    const raw = reading([line('İçindekiler: Un.', 0.1), line('1 porsiyon', 0.3, 0.45, 0.18), line('100 g', 0.3, 0.74, 0.1), row]);
    expect(label(raw).nutrition).toEqual({ salt_g: '0,4' });
  });

  it('takes the unit from the table, not from the net quantity', () => {
    const scanned = label(table(['Net 100 ml', 0.25, 0.1, 0.2], ['100 g', 0.3, 0.5, 0.1], ['Tuz (g)', 0.33, 0.1, 0.2], ['0,2', 0.33, 0.5, 0.1]));
    expect(scanned.basis).toBe('per_100g');
  });

  it('does not turn "less than" into a number', () => {
    expect(label(table(['100 g', 0.3, 0.5, 0.1], ['Tuz (g) <0,01', 0.33, 0.1, 0.5])).nutrition).toEqual({});
  });

  it.each([
    ['Tuz 80 mg', '0,08'], ['Tuz 80mg', '0,08'], ['Tuz (mg) 80', '0,08'],
    ['Tuz 80 g', '80'], ['Tuz 80', '80'], ['Tuz >0,5 g', undefined], ['Tuz ≥0,5 g', undefined], ['Tuz <0,5 g', undefined],
  ])('reads the explicit unit and respects limits in %s', (salt, expected) => {
    expect(label(rows('İçindekiler: Un.', 'Besin değerleri', '100 g ürün başına ortalama', salt)).nutrition.salt_g).toBe(expected);
  });

  it.each([['80 mg', '0,08'], ['> 0,5 g', undefined], ['≥0,5 g', undefined]])('reads the table cell %s', (salt, expected) => {
    expect(label(table(['100 g', 0.3, 0.5, 0.1], ['Tuz', 0.33, 0.1, 0.2], [salt, 0.33, 0.5, 0.1])).nutrition.salt_g).toBe(expected);
  });

  it('uses the unit and comparison sign of the chosen column within a row', () => {
    const row = line('Tuz 50 mg > 0,5 g', 0.33, 0.1, 0.8);
    const title = (index: number) => line('100 g', 0.3, row.words[index].box.x, row.words[index].box.width);
    const salt = (index: number) => label(reading([line('İçindekiler: Un.', 0.1), title(index), row])).nutrition.salt_g;
    expect(salt(4)).toBeUndefined();
    expect(salt(1)).toBe('0,05');
  });

  describe('fat', () => {
    const at100 = (...cells: [string, number, number, number][]) => label(table(['100 g', 0.3, 0.5, 0.1], ...cells)).nutrition;

    it('reads the total and the saturated part from their own rows', () => {
      expect(at100(
        ['Yağ (g)', 0.33, 0.1, 0.2], ['12', 0.33, 0.5, 0.1], ['- Doymuş yağ (g)', 0.36, 0.1, 0.3], ['4,5', 0.36, 0.5, 0.1],
        ['Trans yağ (g)', 0.39, 0.1, 0.3], ['0', 0.39, 0.5, 0.1],
      )).toEqual({ fat_g: '12', saturated_fat_g: '4,5' });
      expect(at100(['Fat', 0.33, 0.1, 0.2], ['9', 0.33, 0.5, 0.1], ['of which saturates', 0.36, 0.1, 0.3], ['2', 0.36, 0.5, 0.1]))
        .toEqual({ fat_g: '9', saturated_fat_g: '2' });
    });

    it.each(['Doymuş yağ (g)', 'Trans yağ (g)', 'Tekli doymamış yağ (g)', 'Yağsız (g)', 'Yağ asitleri (g)', 'Yağ / Doymuş yağ (g)', 'Saturated fat (g)'])(
      'does not take %p for the total', (name) => {
        expect(at100([name, 0.33, 0.1, 0.3], ['7', 0.33, 0.5, 0.1]).fat_g).toBeUndefined();
      });

    it.each(['Yağ / Doymuş yağ (g)', 'Doymamış yağ (g)', 'Polyunsaturated (g)'])('does not take %p for the saturated part', (name) => {
      expect(at100([name, 0.33, 0.1, 0.3], ['7', 0.33, 0.5, 0.1]).saturated_fat_g).toBeUndefined();
    });

    it('leaves a wrapped "Doymuş / yağ" alone', () => {
      expect(at100(['- Doymuş', 0.33, 0.1, 0.2], ['yağ (g)', 0.36, 0.1, 0.2], ['4', 0.36, 0.5, 0.1]).fat_g).toBeUndefined();
    });

    it('drops both when the part is more than the whole', () => {
      expect(at100(['Yağ (g)', 0.33, 0.1, 0.2], ['2', 0.33, 0.5, 0.1], ['Doymuş yağ (g)', 0.36, 0.1, 0.3], ['9', 0.36, 0.5, 0.1])).toEqual({});
    });
  });

  it('drops impossible pairs instead of choosing one', () => {
    expect(label(table(
      ['100 g', 0.3, 0.5, 0.1], ['Karbonhidrat (g)', 0.33, 0.1, 0.3], ['10', 0.33, 0.5, 0.1],
      ['Şekerler (g)', 0.36, 0.1, 0.3], ['48', 0.36, 0.5, 0.1],
    )).nutrition).toEqual({});
  });
});

describe('recorded photos', () => {
  it.each([
    ['biskuvi', true], ['gofret', true], ['kuruyemis', true], ['resim_2', false], ['resim_3', true],
    ['resim_9', false], ['resim_16', false], ['resim_19', false], ['yogurt', false],
  ] as const)('keeps the completeness of the %s reading', (name, complete) => {
    expect(label(recorded(name)).complete).toBe(complete);
  });

  it('resim_2: the long glossy wrapper keeps its "içerebilir" line', () => {
    const { ingredientsText } = label(recorded('resim_2'));
    expect(ingredientsText).toMatch(/^İçindekiler: Şeker, Buğday Unu/);
    expect(ingredientsText).toMatch(/Eser miktarda Antep Fıstığı, Badem, Fındık, Soya Urünü, Susam, Yer Fıstığı ve Yumurta içerebilir/);
    expect(ingredientsText).not.toMatch(/buğda unu/);
  });

  it('gofret', () => {
    const scanned = label(recorded('gofret'));
    expect(scanned.ingredientsText).toMatch(/^İçindekiler: Kakaolu Krema [\s\S]* ve Susam içerebilir\.$/);
    expect(scanned.ingredientsText).toContain('Yağsız\nSüt Tozu');
    expect(scanned.ingredientsText).not.toMatch(/Enerj|Karbonl|Trans/);
    expect(scanned.complete).toBe(true);
  });

  it('kuruyemis', () => {
    const scanned = label(recorded('kuruyemis'));
    expect(scanned.ingredientsText).toBe(
      'İçindekiler: Kabak Çekirdeği, İç Yer Fıstığı, İç Badem,\nSarı Leblebi, İç Fındık, Kabuklu Antep Fistığı,\nBeyaz Leblebi, Tuz, '
      + 'Buğday Unu.\nGluten İçerir.');
    expect(scanned.complete).toBe(true);
  });

  it('biskuvi: block and table', () => {
    const scanned = label(recorded('biskuvi'));
    expect(scanned.ingredientsText).toMatch(/Eser\nmiktarda süt içerebilir\.$/);
    expect(scanned.nutrition).toEqual({ carbohydrate_g: '72', sugars_g: '48', salt_g: '0,3', fat_g: '24' });
    expect(scanned.complete).toBe(true);
  });

  it('yogurt: the heading is illegible, so the text is kept but never called complete', () => {
    const scanned = label(recorded('yogurt'));
    expect(scanned.ingredientsText).toMatch(/yoğurt/);
    expect(scanned.complete).toBe(false);
    expect(scanned.nutrition).toEqual({ carbohydrate_g: '6,0', sugars_g: '6,0', salt_g: '0,1', fat_g: '3,8', saturated_fat_g: '2,7' });
  });

  it('resim_9: warning before the storage text', () => {
    expect(label(recorded('resim_9')).ingredientsText).toMatch(/Badem ve Soya Ürünleri içerebilir\.$/);
  });

  it('resim_16: a badly read heading and a warning after it', () => {
    const { ingredientsText } = label(recorded('resim_16'));
    expect(ingredientsText).toMatch(/kanola yağı/);
    expect(ingredientsText).toContain('Soya ve gluten içeren tahıllar içerebilir');
  });

  it('a book page and a nutrition-only side have no ingredients', () => {
    expect(parseReading(recorded('resim_13'), 'x').kind).toBe('no_ingredients');
    expect(parseReading(recorded('resim_8'), 'x').kind).toBe('no_ingredients');
  });
});

describe('locateText', () => {
  it('gives a box on each line for a phrase that wraps', () => {
    const boxes = locateText(label(rows('İçindekiler: Şeker, Yağsız', 'Süt Tozu, Tuz.')), 'Yağsız Süt Tozu');
    expect(boxes).toHaveLength(2);
    expect(boxes[0].y).toBeCloseTo(0.1);
    expect(boxes[1].y).toBeCloseTo(0.13);
  });

  it('gives every place of a repeated phrase, whole words only, case and punctuation aside', () => {
    const scanned = label(rows('İçindekiler: SÜT, Sütlü krema, (süt)', 'tuz.'));
    expect(locateText(scanned, 'süt')).toHaveLength(2);
  });

  it('joins words split by a hyphen at the end of a line', () => {
    expect(locateText(label(rows('İçindekiler: Hindistan Cevi-', 'zi Yağı, tuz.')), 'Hindistan Cevizi Yağı')).toHaveLength(2);
  });

  it('gives nothing for text that is not on the photo', () => {
    expect(locateText(label(rows('İçindekiler: Şeker.')), 'arpa')).toEqual([]);
    expect(locateText(label(rows('İçindekiler: Şeker.')), ' , ')).toEqual([]);
  });

  it('works without word boxes', () => {
    const scanned = label(rows('İçindekiler: Şeker, Tuz'));
    const plain = { ...scanned, lines: scanned.lines.map(({ words, ...rest }) => rest) };
    const [box] = locateText(plain, 'Tuz');
    expect(box.x).toBeGreaterThan(0.7);
  });

  it('marks the milk in the gofret photo on both lines', () => {
    expect(locateText(label(recorded('gofret')), 'Yağsız Süt Tozu')).toHaveLength(2);
  });
});

it('gives only the largest words of a side without ingredients: enough for a name, not the small print', () => {
  const line = (text: string, height: number) => ({ text, confidence: 1, box: { x: 0, y: 0, width: 0.5, height }, words: [] });
  const lines = [...Array.from({ length: 20 }, (_, index) => line(`küçük yazı ${index}`, 0.01)), line('GOFRET', 0.2), line('40', 0.3)];
  const result = parseReading({ width: 1, height: 1, lines, unread: [], unreadDetectionAvailable: true }, 'file:///a.jpg');
  expect(result).toMatchObject({ kind: 'no_ingredients', text: expect.stringMatching(/^GOFRET\n/) });
  expect((result as { text: string }).text.split('\n')).toHaveLength(12);
});
