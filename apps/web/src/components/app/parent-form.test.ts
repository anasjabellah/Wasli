import { describe, expect, it } from 'vitest';
import { dashCopy } from './copy';
import { staffFeedback } from './feedback';
import { parentSaveRequest } from './parent-form';
import type { ApiError } from '@/lib/api';

describe('parent save request', () => {
  const draft = {
    firstName: ' Salma ',
    lastName: ' Bennani ',
    email: ' salma@example.com ',
    phone: ' +212611000111 ',
  };

  it('creates through the parent provisioning endpoint', () => {
    const request = parentSaveRequest(null, draft);
    expect(request).toEqual({
      path: '/directory/parents',
      method: 'POST',
      body: { firstName: 'Salma', lastName: 'Bennani', email: 'salma@example.com', phone: '+212611000111' },
    });
    expect(request.body).not.toHaveProperty('status');
    expect(request.body).not.toHaveProperty('password');
  });

  it('edits an existing parent without email, password, or membership status', () => {
    const request = parentSaveRequest('parent-1', { ...draft, phone: '  ' });
    expect(request).toEqual({
      path: '/directory/parents/parent-1',
      method: 'PATCH',
      body: { firstName: 'Salma', lastName: 'Bennani', phone: null },
    });
    expect(request.body).not.toHaveProperty('email');
    expect(request.body).not.toHaveProperty('status');
  });
});

describe('parent invitation feedback', () => {
  it('keeps pending acceptance, delivery, and a locked email distinct', () => {
    const pending = new Error('pending') as ApiError;
    pending.code = 'INVITATION_PENDING';
    const delivery = new Error('delivery') as ApiError;
    delivery.code = 'INVITATION_DELIVERY_UNAVAILABLE';
    const locked = new Error('locked') as ApiError;
    locked.code = 'INVITATION_EMAIL_LOCKED';
    expect(staffFeedback(pending, dashCopy.fr)).toBe(dashCopy.fr.toastInvitePending);
    expect(staffFeedback(delivery, dashCopy.fr)).toBe(dashCopy.fr.toastInviteDelivery);
    expect(staffFeedback(locked, dashCopy.fr)).toBe(dashCopy.fr.toastInviteEmail);
    expect(staffFeedback(pending, dashCopy.ar)).toBe(dashCopy.ar.toastInvitePending);
    expect(staffFeedback(delivery, dashCopy.ar)).toBe(dashCopy.ar.toastInviteDelivery);
    expect(staffFeedback(locked, dashCopy.ar)).toBe(dashCopy.ar.toastInviteEmail);
    expect(dashCopy.fr.toastInvitePending).not.toBe(dashCopy.fr.toastInviteDelivery);
    expect(dashCopy.fr.parentAdded).toContain('Invitation en attente');
  });
});
