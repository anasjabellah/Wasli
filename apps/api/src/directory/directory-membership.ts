export function membershipStatusDecision(input: {
  current: string;
  requested: 'ACTIVE' | 'INACTIVE' | undefined;
  explicitUpdate: boolean;
}): 'ACTIVE' | 'INACTIVE' | 'INVITATION_PENDING' | null {
  const next = input.explicitUpdate ? input.requested : (input.requested ?? 'ACTIVE');
  if (input.current === 'INVITED' && next === 'ACTIVE') return 'INVITATION_PENDING';
  if (next && next !== input.current) return next;
  return null;
}
