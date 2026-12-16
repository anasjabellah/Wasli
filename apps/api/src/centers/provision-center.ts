import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '../generated/prisma/client.js';

type CenterStatus = 'ACTIVE' | 'PENDING_APPROVAL' | 'REJECTED' | 'SUSPENDED';

export async function provisionCenter(
  owner: PrismaClient,
  input: {
    email: string;
    centerEmail: string;
    password: string;
    name: string;
    phone?: string | null;
    city?: string;
    status?: CenterStatus;
  },
): Promise<{ userId: string; centerId: string }> {
  const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
  const user = await owner.user.create({
    data: {
      email: input.email,
      passwordHash,
      firstName: 'Sara',
      lastName: 'Alami',
      locale: 'fr',
      status: 'ACTIVE',
    },
  });
  const center = await owner.center.create({
    data: {
      name: input.name,
      slug: `fx-${randomBytes(6).toString('hex')}`,
      email: input.centerEmail,
      phone: input.phone ?? null,
      city: input.city ?? 'Rabat',
      status: input.status ?? 'ACTIVE',
    },
  });
  await owner.centerSettings.create({ data: { centerId: center.id } });
  await owner.centerMembership.create({
    data: { centerId: center.id, userId: user.id, role: 'CENTER_ADMIN', status: 'ACTIVE' },
  });
  return { userId: user.id, centerId: center.id };
}
