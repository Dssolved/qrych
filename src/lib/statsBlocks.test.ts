import { describe, expect, it } from 'vitest';

import { DEFAULT_STATS_BLOCKS, knownStatsBlocks } from './statsBlocks';

describe('saved stats blocks', () => {
  it('«Где» becomes the one places block, in the first of the two spots', () => {
    expect(knownStatsBlocks(['overview', 'places', 'tags', 'stores'])).toEqual(['overview', 'stores', 'tags']);
    expect(knownStatsBlocks(['places', 'biggest'])).toEqual(['stores', 'biggest']);
  });

  it('unknown ids are dropped, a broken value gives the defaults', () => {
    expect(knownStatsBlocks(['trend', 'gone'])).toEqual(['trend']);
    expect(knownStatsBlocks(null)).toEqual(DEFAULT_STATS_BLOCKS);
  });
});
