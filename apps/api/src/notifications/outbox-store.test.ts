import { describe, expect, it } from 'vitest';
import { pendingClaimWhere } from './outbox-store.js';

describe('outbox claim', () => {
  it('updates only the pending row at the expected attempt', () => {
    expect(pendingClaimWhere('outbox-1', 2)).toEqual({
      id: 'outbox-1',
      status: 'PENDING',
      attemptCount: 2,
    });
  });
});
