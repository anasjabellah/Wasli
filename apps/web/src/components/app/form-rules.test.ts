import { describe, expect, it } from 'vitest';
import { dashCopy } from './copy';
import { staffFeedback } from './feedback';
import { hasIssues, issueText, nameIssue, paintIssue, personIssues, scheduleIssues, studentIssues } from './form-rules';
import type { ApiError } from '@/lib/api';

describe('directory field rules', () => {
  it('requires a name and rejects an invalid email or a future birth date', () => {
    const issues = {
      ...personIssues({ firstName: ' ', lastName: 'Bennani', email: 'not-an-email', phone: '12', emailRequired: true }),
      ...studentIssues({ firstName: 'Amina', lastName: 'Alaoui', dateOfBirth: '2999-01-01', notes: '' }),
    };
    expect(issues.firstName).toBe('required');
    expect(issues.email).toBe('email');
    expect(issues.phone).toBe('phone');
    expect(issues.dateOfBirth).toBe('future');
    expect(studentIssues({ firstName: 'Amina', lastName: 'Alaoui', dateOfBirth: '2014-03-02', notes: '' }).dateOfBirth).toBeUndefined();
    expect(studentIssues({ firstName: 'Amina', lastName: 'Alaoui', dateOfBirth: '2014-02-31', notes: '' }).dateOfBirth).toBe('date');
    expect(hasIssues(issues)).toBe(true);
    expect(issueText('required', dashCopy.ar)).toBe(dashCopy.ar.fieldRequired);
    expect(nameIssue('   ')).toBe('required');
    expect(nameIssue('أ'.repeat(81))).toBe('long');
    expect(nameIssue("  Jean-Luc O'Connor  ")).toBeUndefined();
    expect(nameIssue('  فاطمة الزهراء  ')).toBeUndefined();
    expect(studentIssues({ firstName: 'أمينة', lastName: 'الإدريسي', dateOfBirth: '', notes: '' }).firstName).toBeUndefined();
    const hidden = paintIssue({}, 'firstName', 'required', false);
    expect(hidden.firstName).toBeUndefined();
    const shown = paintIssue(hidden, 'firstName', 'required', true);
    expect(shown.firstName).toBe('required');
    expect(paintIssue(shown, 'firstName', nameIssue('Amina'), true).firstName).toBeUndefined();
  });

  it('rejects a schedule whose end is not after its start', () => {
    const issues = scheduleIssues({
      classId: '',
      roomId: 'room',
      startTime: '17:30',
      endTime: '16:00',
      effectiveFrom: '2026-12-08',
      effectiveUntil: '2026-12-01',
    });
    expect(issues.classId).toBe('select');
    expect(issues.endTime).toBe('time');
    expect(issues.effectiveUntil).toBe('range');
  });
});

describe('staff feedback', () => {
  it('maps a known API code and hides a technical message', () => {
    const conflict = new Error('Cette salle est déjà occupée pendant ce créneau.') as ApiError;
    conflict.code = 'ROOM_SCHEDULE_CONFLICT';
    expect(staffFeedback(conflict, dashCopy.fr)).toBe(dashCopy.fr.toastRoom);
    expect(staffFeedback(conflict, dashCopy.ar)).toBe(dashCopy.ar.toastRoom);

    const technical = new Error('Validation failed (uuid is expected)');
    expect(staffFeedback(technical, dashCopy.fr)).toBe(dashCopy.fr.toastFailed);
    expect(staffFeedback(technical, dashCopy.fr, dashCopy.fr.actionFailed)).toBe(dashCopy.fr.actionFailed);
    expect(staffFeedback(technical, dashCopy.fr)).not.toContain('uuid');

    const unavailable = new Error('Transaction already closed') as ApiError;
    unavailable.code = 'SERVICE_UNAVAILABLE';
    unavailable.status = 503;
    expect(staffFeedback(unavailable, dashCopy.fr, dashCopy.fr.actionFailed)).toBe(dashCopy.fr.serviceUnavailable);
    expect(staffFeedback(unavailable, dashCopy.ar, dashCopy.ar.actionFailed)).toBe(dashCopy.ar.serviceUnavailable);
    const internal = new Error('Internal server error') as ApiError;
    internal.status = 500;
    expect(staffFeedback(internal, dashCopy.fr, dashCopy.fr.actionFailed)).toBe(dashCopy.fr.serviceUnavailable);
    expect(staffFeedback(internal, dashCopy.fr)).not.toContain('Internal');
    const offline = new TypeError('Failed to fetch');
    expect(staffFeedback(offline, dashCopy.fr, dashCopy.fr.actionFailed)).toBe(dashCopy.fr.serviceUnavailable);
  });
});
