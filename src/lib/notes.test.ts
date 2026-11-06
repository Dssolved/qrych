import { describe, expect, it } from 'vitest';

import { normalizeTag, suggestNotes, suggestTags } from './notes';

describe('tags', () => {
  it('normalizes what was typed', () => {
    expect(normalizeTag(' #Поездка, ')).toBe('поездка');
    expect(normalizeTag('#')).toBe('');
  });

  it('suggests known tags by use', () => {
    const uses = [
      { tags: ['поездка'], last: '2026-10-01' },
      { tags: ['поездка', 'друзья'], last: '2026-10-02' },
      { tags: ['друзья'], last: '2026-10-05' },
      { tags: ['подарок'], last: '2026-09-01' },
    ];
    expect(suggestTags(uses, '', 5)).toEqual(['друзья', 'поездка', 'подарок']);
    expect(suggestTags(uses, 'по', 5)).toEqual(['поездка', 'подарок']);
    expect(suggestTags(uses, 'поездка', 5)).toEqual([]); // already typed in full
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
