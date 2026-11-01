import { describe, expect, it } from 'vitest';

import { completeTag, extractTags, suggestNotes, suggestTags, typedTag } from './notes';

describe('tags', () => {
  it('extracts, lowercases and dedupes', () => {
    expect(extractTags('Ужин #Поездка-Алматы и #поездка-алматы, #work_2')).toEqual(['поездка-алматы', 'work_2']);
    expect(extractTags('без тегов')).toEqual([]);
    expect(extractTags('#Қазақ')).toEqual(['қазақ']);
  });

  it('finds the tag being typed at the end', () => {
    expect(typedTag('ужин #по')).toBe('по');
    expect(typedTag('ужин #')).toBe('');
    expect(typedTag('#отпуск')).toBe('отпуск');
    expect(typedTag('ужин #по ')).toBeNull();
    expect(typedTag('цена#5')).toBeNull(); // "#" inside a word is not a tag
  });

  it('completes the typed tag', () => {
    expect(completeTag('ужин #по', 'поездка')).toBe('ужин #поездка ');
    expect(completeTag('#', 'отпуск')).toBe('#отпуск ');
  });

  it('suggests known tags by use', () => {
    const notes = [
      { note: 'такси #поездка', last: '2026-10-01' },
      { note: 'ужин #поездка #друзья', last: '2026-10-02' },
      { note: 'кино #друзья', last: '2026-10-05' },
      { note: 'пицца #подарок', last: '2026-09-01' },
    ];
    expect(suggestTags(notes, '', 5)).toEqual(['друзья', 'поездка', 'подарок']);
    expect(suggestTags(notes, 'по', 5)).toEqual(['поездка', 'подарок']);
    expect(suggestTags(notes, 'поездка', 5)).toEqual([]); // already typed in full
  });
});

describe('suggestNotes', () => {
  const history = [
    { note: 'Обед в столовой', categoryId: 2, count: 5, last: '2026-10-20' },
    { note: 'Кофе', categoryId: 2, count: 2, last: '2026-10-25' },
    { note: 'Кофе с собой', categoryId: 7, count: 9, last: '2026-10-26' },
    { note: 'Такси домой', categoryId: 3, count: 4, last: '2026-10-10' },
  ];

  it('without a query: only the category, most used first', () => {
    expect(suggestNotes(history, { query: '', categoryId: 2, limit: 3 })).toEqual(['Обед в столовой', 'Кофе']);
    expect(suggestNotes(history, { query: '', categoryId: null, limit: 3 })).toEqual([]);
  });

  it('with a query: the category first, then the rest; word starts before middles', () => {
    expect(suggestNotes(history, { query: 'ко', categoryId: 2, limit: 5 })).toEqual(['Кофе', 'Кофе с собой']);
    expect(suggestNotes(history, { query: 'дом', categoryId: 2, limit: 5 })).toEqual(['Такси домой']);
    expect(suggestNotes(history, { query: 'кофе', categoryId: 2, limit: 5 })).toEqual(['Кофе с собой']); // exact match is not suggested
  });
});
