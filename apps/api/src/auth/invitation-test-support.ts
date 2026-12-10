import type { PrismaClient } from '../generated/prisma/client.js';
import { openInvitationToken, parseInvitationDeliveryKey } from './invitation-delivery-crypto.js';

export async function queuedInvitationToken(owner: PrismaClient, email: string): Promise<string> {
  const key = parseInvitationDeliveryKey(process.env.INVITATION_DELIVERY_KEY);
  if (!key) throw new Error('invitation delivery key missing');
  const user = await owner.user.findUnique({ where: { email } });
  if (!user) throw new Error('invited user missing');
  const invitation = await owner.centerInvitation.findFirst({
    where: { userId: user.id, usedAt: null, revokedAt: null },
    orderBy: { createdAt: 'desc' },
    include: { delivery: true },
  });
  if (!invitation?.delivery?.ciphertext || !invitation.delivery.nonce) throw new Error('invitation delivery missing');
  return openInvitationToken(
    { ciphertext: Buffer.from(invitation.delivery.ciphertext), nonce: Buffer.from(invitation.delivery.nonce) },
    key,
    invitation.id,
  );
}
