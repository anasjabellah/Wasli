import { describe, expect, it } from 'vitest';
import { readableInitials, readableNameInitials } from './person-mark';

describe('readable initials', () => {
  it('keeps a pair only when both letters belong to one script', () => {
    expect(readableInitials('Adam', 'Tazi')).toBe('AT');
    expect(readableInitials('حنان', 'المنصوري')).toBe('حم');
    expect(readableNameInitials('أمين Chaimae الفاسي')).toBe('أف');
  });

  it('uses one letter when the given name and family name use different scripts', () => {
    expect(readableInitials('Souad', 'العمراني')).toBe('S');
    expect(readableInitials('Fatima-Zahra', 'الفاسي')).toBe('F');
    expect(readableNameInitials('نور Hajar العمراني')).toBe('نع');
  });

  it('returns nothing when neither name has a letter', () => {
    expect(readableInitials('', '')).toBe('');
  });
});
