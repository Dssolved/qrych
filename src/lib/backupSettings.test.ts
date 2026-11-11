import { describe, expect, it } from 'vitest';

import { pickBackupSettings, readBackupSettings } from './backupSettings';

describe('settings in a backup', () => {
  const settings = {
    savedTags: ['отпуск', 'ремонт'],
    savedPlaces: ['Дом'],
    tagColors: { отпуск: 'blue' },
    statsBlocks: ['overview', 'tags'] as const,
  };

  it('takes only what the person made by hand and reads it back the same', () => {
    const picked = pickBackupSettings({ ...settings, statsBlocks: [...settings.statsBlocks], ...{ theme: 'dark' } } as never);
    expect(Object.keys(picked).sort()).toEqual(['savedPlaces', 'savedTags', 'statsBlocks', 'tagColors']);
    expect(readBackupSettings(JSON.parse(JSON.stringify(picked)))).toEqual(picked);
  });

  it('leaves the phone as it is for a backup without settings', () => {
    expect(readBackupSettings(undefined)).toBeNull();
    expect(readBackupSettings(null)).toBeNull();
    expect(readBackupSettings([1, 2])).toBeNull();
  });

  it('keeps the well-formed fields and drops the broken ones', () => {
    expect(
      readBackupSettings({
        savedTags: ['a', 'a', 'b'],
        savedPlaces: 'Дом',
        tagColors: { a: 'red', b: 5 },
        statsBlocks: ['overview', 'fromTheFuture'],
      }),
    ).toEqual({ savedTags: ['a', 'b'], tagColors: { a: 'red' }, statsBlocks: ['overview'] });
  });
});
