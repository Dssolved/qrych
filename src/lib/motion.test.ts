import { describe, expect, it } from 'vitest';

import { direction } from './motion';

describe('month change motion', () => {
  it('next month comes from the right, previous from the left', () => {
    expect(direction('2026-11', '2026-12')).toBe(1);
    expect(direction('2026-01', '2025-12')).toBe(-1);
    expect(direction('2026-10-26', '2026-11-02')).toBe(1);
    expect(direction('2026-11', '2026-11')).toBe(0);
  });
});
