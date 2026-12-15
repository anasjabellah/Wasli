import { describe, expect, it } from 'vitest';
import { enrollmentPlan } from './directory-enrollment.js';

describe('enrollment plan', () => {
  it('keeps the first occurrence of a requested class and enrolls only missing ones', () => {
    const plan = enrollmentPlan(
      [{ id: 'enroll-1', classId: 'arabic' }],
      ['math', 'arabic', 'math', 'science'],
    );
    expect(plan.desired).toEqual(['math', 'arabic', 'science']);
    expect(plan.alreadyEnrolled).toEqual(['arabic']);
    expect(plan.toEnroll).toEqual(['math', 'science']);
    expect(plan.stale).toEqual([]);
  });

  it('removes every current enrollment whose class is no longer requested', () => {
    const current = [
      { id: 'enroll-1', classId: 'arabic' },
      { id: 'enroll-2', classId: 'math' },
      { id: 'enroll-3', classId: 'math' },
    ];
    const plan = enrollmentPlan(current, ['arabic', 'arabic']);
    expect(plan.stale).toEqual([
      { id: 'enroll-2', classId: 'math' },
      { id: 'enroll-3', classId: 'math' },
    ]);
    expect(plan.toEnroll).toEqual([]);
  });

  it('treats an empty request as removing all current enrollments', () => {
    const current = [{ id: 'enroll-1', classId: 'arabic' }];
    const plan = enrollmentPlan(current, []);
    expect(plan.desired).toEqual([]);
    expect(plan.toEnroll).toEqual([]);
    expect(plan.stale).toEqual(current);
  });
});
