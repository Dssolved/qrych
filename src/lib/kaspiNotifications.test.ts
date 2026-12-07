import { describe, expect, it, vi } from 'vitest';

vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

const { isTakenPackage } = await import('./kaspiNotifications');

describe('collected packages', () => {
  it('takes Kaspi.kz and the collector note only', () => {
    expect(isTakenPackage('kz.kaspi.mobile')).toBe(true);
    expect(isTakenPackage('qrych')).toBe(true);
    // anything else with "kaspi" in its name is not Kaspi.kz
    expect(isTakenPackage('com.example.kaspi')).toBe(false);
    expect(isTakenPackage('kz.kaspi.mobile.fake')).toBe(false);
    expect(isTakenPackage('kz.kaspi.business')).toBe(false);
  });
});
