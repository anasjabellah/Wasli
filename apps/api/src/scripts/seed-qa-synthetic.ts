/**
 * Synthetic QA center for wasli_qa only.
 * Refuses staging, production, and NODE_ENV=production before opening a database client.
 * Also refuses to run unless DATABASE_URL, APP_DATABASE_URL, and current_database() all name wasli_qa.
 * Cleanup removes this center and its synthetic accounts, and nothing else.
 */
import argon2 from 'argon2';
import dotenv from 'dotenv';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { applyPlatformScope } from '../prisma/tenant-scope.js';
import { createPrismaClient } from '../prisma/prisma-client.js';
import { assertQaSeedEnvironment, openQaSeedClients } from './qa-seed-guard.js';
import { dateOnly } from '../sessions/session-clock.js';
import { buildQaCatalog, sessionsFor, type AccountPlan, type PickupPlan, type QaCatalog, type SessionPlan } from './qa-synthetic/catalog.js';
import { QA_CENTER_SLUG, QA_PASSWORD, protectedFixtureEmails, qaCenterId, stableId } from './qa-synthetic/identity.js';

const HASH_OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;
type Tx = Prisma.TransactionClient;
type Fingerprint = {
  otherCenters: number;
  otherUsers: number;
  googleIdentities: number;
  protectedUsers: string;
  protectedMemberships: string;
};

const shell = { APP_ENV: process.env.APP_ENV, NODE_ENV: process.env.NODE_ENV };
dotenv.config({ override: true });
assertQaSeedEnvironment(shell);

const cleanup = process.argv.includes('--cleanup');
if (process.argv.slice(2).some((arg) => arg !== '--cleanup')) {
  throw new Error('Usage: tsx src/scripts/seed-qa-synthetic.ts [--cleanup]');
}

const owner = await openQaDatabase();
try {
  const before = await fingerprint(owner);
  if (cleanup) {
    const removed = await owner.$transaction(async (tx) => {
      await applyPlatformScope(tx);
      await assertDatabase(tx);
      return removeSyntheticCenter(tx);
    }, { maxWait: 15_000, timeout: 120_000 });
    await assertPreserved(owner, before);
    console.log(JSON.stringify({ mode: 'cleanup', removed, unrelatedFixtures: 'unchanged' }, null, 2));
  } else {
    const catalog = buildQaCatalog();
    const passwordHash = await argon2.hash(QA_PASSWORD, HASH_OPTIONS);
    const summary = await owner.$transaction(async (tx) => {
      await applyPlatformScope(tx);
      await assertDatabase(tx);
      await assertNoIdentityCollision(tx, catalog);
      await writeCatalog(tx, catalog, passwordHash);
      const verified = await verifyCatalog(tx, catalog);
      return verified;
    }, { maxWait: 15_000, timeout: 180_000 });
    await assertPreserved(owner, before);
    console.log(JSON.stringify({ mode: 'seed', ...summary, unrelatedFixtures: 'unchanged' }, null, 2));
    console.log(`Center ${summary.centerId}`);
    console.log(`Login ${catalog.admin.email}`);
    console.log(`Password ${QA_PASSWORD}`);
    console.log('This password is stored only when a synthetic account is first created. Later runs do not reset it.');
  }
} finally {
  await owner.$disconnect();
}

async function openQaDatabase(): Promise<PrismaClient> {
  const { owner: ownerClient, app: appClient } = openQaSeedClients(process.env, createPrismaClient);
  try {
    await assertConnection(ownerClient, 'DATABASE_URL');
    await assertConnection(appClient, 'APP_DATABASE_URL');
  } catch (error) {
    await ownerClient.$disconnect();
    await appClient.$disconnect();
    throw error;
  }
  await appClient.$disconnect();
  return ownerClient;
}

async function assertConnection(client: PrismaClient, label: string): Promise<void> {
  const rows = await client.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
  if (rows[0]?.name !== 'wasli_qa') throw new Error(`${label} current database is not wasli_qa`);
}

async function assertDatabase(tx: Tx): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
  if (rows[0]?.name !== 'wasli_qa') throw new Error('Refusing to write because the current database is not wasli_qa');
}

async function fingerprint(client: PrismaClient | Tx): Promise<Fingerprint> {
  const protectedUsers = await client.user.findMany({
    where: { email: { in: [...protectedFixtureEmails] } },
    select: { id: true, email: true, passwordHash: true, status: true },
    orderBy: { email: 'asc' },
  });
  const memberships = await client.centerMembership.findMany({
    where: { userId: { in: protectedUsers.map((user) => user.id) }, deletedAt: null },
    select: { id: true, userId: true, centerId: true, role: true, status: true },
    orderBy: { id: 'asc' },
  });
  return {
    otherCenters: await client.center.count({ where: { slug: { not: QA_CENTER_SLUG } } }),
    otherUsers: await client.user.count({ where: { NOT: { email: { endsWith: '@qa-synthetic.wasli.test' } } } }),
    googleIdentities: await client.googleIdentity.count(),
    protectedUsers: JSON.stringify(protectedUsers),
    protectedMemberships: JSON.stringify(memberships),
  };
}

async function assertPreserved(client: PrismaClient, before: Fingerprint): Promise<void> {
  const after = await fingerprint(client);
  if (JSON.stringify(after) !== JSON.stringify(before)) {
    throw new Error('Synthetic seed changed an unrelated QA fixture. No further cleanup was attempted.');
  }
}

async function assertNoIdentityCollision(tx: Tx, catalog: QaCatalog): Promise<void> {
  const accounts = allAccounts(catalog);
  const emails = accounts.map((account) => account.email);
  if (emails.some((email) => protectedFixtureEmails.includes(email))) {
    throw new Error('Synthetic emails overlap a protected fixture');
  }
  const identities = await tx.googleIdentity.findMany({
    where: { OR: [{ userId: { in: accounts.map((account) => account.id) } }, { email: { in: emails } }] },
    select: { id: true },
  });
  if (identities.length > 0) throw new Error('Refusing to modify an account that has a Google identity');
}

async function writeCatalog(tx: Tx, catalog: QaCatalog, passwordHash: string): Promise<void> {
  const centerId = catalog.center.id;
  const slugOwner = await tx.center.findUnique({ where: { slug: catalog.center.slug } });
  if (slugOwner && slugOwner.id !== centerId) throw new Error('Refusing to overwrite a center that is not the synthetic QA center');
  const idOwner = await tx.center.findUnique({ where: { id: centerId } });
  if (idOwner && idOwner.slug !== catalog.center.slug) throw new Error('Synthetic center id is already used by another center');
  await tx.center.upsert({
    where: { id: centerId },
    create: {
      id: centerId,
      slug: catalog.center.slug,
      name: catalog.center.name,
      city: catalog.center.city,
      addressLine: catalog.center.addressLine,
      phone: catalog.center.phone,
      email: catalog.center.email,
      timezone: 'Africa/Casablanca',
      languages: ['FR', 'AR'],
      status: 'ACTIVE',
    },
    update: {
      name: catalog.center.name,
      city: catalog.center.city,
      addressLine: catalog.center.addressLine,
      phone: catalog.center.phone,
      email: catalog.center.email,
      status: 'ACTIVE',
      deletedAt: null,
    },
  });
  await tx.centerSettings.upsert({
    where: { centerId },
    create: { id: stableId('settings'), centerId, pickupLeadMinutes: 90, requestExpiryMinutes: 120, pinLength: 6 },
    update: {},
  });

  for (const account of allAccounts(catalog)) await ensureUser(tx, account, passwordHash);
  for (const account of allAccounts(catalog)) await ensureMembership(tx, centerId, account);

  for (const room of catalog.rooms) {
    await tx.room.upsert({
      where: { id: room.id },
      create: { id: room.id, centerId, name: room.name, description: room.description, capacity: room.capacity, isActive: true },
      update: { name: room.name, description: room.description, capacity: room.capacity, isActive: true },
    });
  }
  for (const course of catalog.classes) {
    await tx.class.upsert({
      where: { id: course.id },
      create: { id: course.id, centerId, name: course.name, subject: course.subject, status: 'ACTIVE' },
      update: { name: course.name, subject: course.subject, status: 'ACTIVE', deletedAt: null },
    });
  }
  for (const student of catalog.students) {
    await tx.student.upsert({
      where: { id: student.id },
      create: {
        id: student.id,
        centerId,
        firstName: student.firstName,
        lastName: student.lastName,
        dateOfBirth: student.dateOfBirth ? day(student.dateOfBirth) : null,
        academicLevel: student.academicLevel,
        status: student.status,
        notes: student.notes,
      },
      update: {
        firstName: student.firstName,
        lastName: student.lastName,
        dateOfBirth: student.dateOfBirth ? day(student.dateOfBirth) : null,
        academicLevel: student.academicLevel,
        status: student.status,
        notes: student.notes,
        deletedAt: null,
      },
    });
  }
  for (const assignment of catalog.assignments) {
    const teacher = catalog.teachers[assignment.teacherIndex];
    const course = catalog.classes[assignment.classIndex];
    if (!teacher || !course) throw new Error('Teacher assignment is incomplete');
    const id = stableId(`teach:${course.id}:${teacher.id}`);
    const existing = await tx.classTeacher.findFirst({ where: { classId: course.id, teacherUserId: teacher.id, deletedAt: null } });
    if (existing && existing.centerId !== centerId) throw new Error('Teacher assignment belongs to another center');
    if (!existing) {
      await tx.classTeacher.create({ data: { id, centerId, classId: course.id, teacherUserId: teacher.id } });
    }
  }
  for (const student of catalog.students) {
    for (const classIndex of student.classIndexes) {
      const course = catalog.classes[classIndex];
      if (!course) throw new Error('Student enrollment is incomplete');
      const id = stableId(`enroll:${course.id}:${student.id}`);
      const existing = await tx.classEnrollment.findFirst({ where: { classId: course.id, studentId: student.id, deletedAt: null } });
      if (existing && existing.centerId !== centerId) throw new Error('Enrollment belongs to another center');
      if (!existing) {
        await tx.classEnrollment.create({ data: { id, centerId, classId: course.id, studentId: student.id } });
      }
    }
  }
  for (const row of catalog.links) {
    const parent = catalog.parents[row.parentIndex];
    const student = catalog.students[row.studentIndex];
    if (!parent || !student) throw new Error('Parent link is incomplete');
    const existing = await tx.parentStudent.findFirst({ where: { parentUserId: parent.id, studentId: student.id, deletedAt: null } });
    if (existing && existing.centerId !== centerId) throw new Error('Parent link belongs to another center');
    if (!existing) {
      await tx.parentStudent.create({
        data: {
          id: row.id,
          centerId,
          parentUserId: parent.id,
          studentId: student.id,
          relationship: row.relationship,
          canRequestPickup: row.canRequestPickup,
        },
      });
    }
  }
  for (const schedule of catalog.schedules) {
    const course = catalog.classes[schedule.classIndex];
    const room = catalog.rooms[schedule.roomIndex];
    if (!course || !room) throw new Error('Schedule is incomplete');
    await tx.classSchedule.upsert({
      where: { id: schedule.id },
      create: {
        id: schedule.id,
        centerId,
        classId: course.id,
        roomId: room.id,
        weekday: schedule.weekday,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        effectiveFrom: day(schedule.effectiveFrom),
      },
      update: {
        classId: course.id,
        roomId: room.id,
        weekday: schedule.weekday,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        effectiveFrom: day(schedule.effectiveFrom),
        effectiveUntil: null,
        deletedAt: null,
      },
    });
  }

  const now = new Date();
  const sessions = sessionsFor(catalog.schedules, now);
  const sessionIds = new Map<string, string>();
  for (const session of sessions) {
    const schedule = catalog.schedules.find((row) => row.key === session.scheduleKey);
    const course = schedule ? catalog.classes[schedule.classIndex] : undefined;
    if (!schedule || !course) throw new Error('Session schedule is missing');
    const sessionDate = dateOnly(session.sessionDate);
    const existing = await tx.classSession.findFirst({
      where: { scheduleId: schedule.id, sessionDate, deletedAt: null },
    });
    if (existing && existing.centerId !== centerId) throw new Error('Class session belongs to another center');
    if (existing) {
      await tx.classSession.update({
        where: { id: existing.id },
        data: { classId: course.id, startsAt: session.startsAt, scheduledEndAt: session.endsAt, status: session.status },
      });
      sessionIds.set(session.key, existing.id);
    } else {
      const id = stableId(`session:${session.key}`);
      await tx.classSession.create({
        data: {
          id,
          centerId,
          classId: course.id,
          scheduleId: schedule.id,
          sessionDate,
          startsAt: session.startsAt,
          scheduledEndAt: session.endsAt,
          status: session.status,
        },
      });
      sessionIds.set(session.key, id);
    }
  }

  for (const pickup of catalog.pickups) {
    const session = chooseSession(sessions, pickup.scheduleKey, now);
    const sessionId = sessionIds.get(session.key);
    const student = catalog.students[pickup.studentIndex];
    const parent = catalog.parents[pickup.parentIndex];
    if (!sessionId || !student || !parent) throw new Error('Pickup request is incomplete');
    const times = pickupTimes(pickup, session.startsAt);
    await tx.pickupRequest.upsert({
      where: { id: pickup.id },
      create: { id: pickup.id, centerId, studentId: student.id, classSessionId: sessionId, requestedById: parent.id, ...times },
      update: { studentId: student.id, classSessionId: sessionId, requestedById: parent.id, deletedAt: null, ...times },
    });
  }
  for (const notice of catalog.notifications) {
    const pickup = catalog.pickups[notice.pickupIndex];
    const parent = pickup ? catalog.parents[pickup.parentIndex] : undefined;
    if (!pickup || !parent) throw new Error('Notification is incomplete');
    await tx.notification.upsert({
      where: { id: notice.id },
      create: {
        id: notice.id,
        centerId,
        userId: parent.id,
        pickupRequestId: pickup.id,
        channel: notice.channel,
        status: notice.status,
        title: notice.title,
        body: notice.body,
      },
      update: {
        userId: parent.id,
        pickupRequestId: pickup.id,
        channel: notice.channel,
        status: notice.status,
        title: notice.title,
        body: notice.body,
      },
    });
  }
}

async function verifyCatalog(tx: Tx, catalog: QaCatalog): Promise<{ centerId: string; counts: Record<string, number>; checks: Record<string, number> }> {
  const centerId = catalog.center.id;
  const counts = {
    centers: await tx.center.count({ where: { id: centerId, slug: QA_CENTER_SLUG } }),
    centerAdmins: await tx.centerMembership.count({ where: { centerId, role: 'CENTER_ADMIN', status: 'ACTIVE', deletedAt: null } }),
    teachers: await tx.centerMembership.count({ where: { centerId, role: 'TEACHER', status: 'ACTIVE', deletedAt: null } }),
    receptionAgents: await tx.centerMembership.count({ where: { centerId, role: 'RECEPTION', status: 'ACTIVE', deletedAt: null } }),
    parents: await tx.centerMembership.count({ where: { centerId, role: 'PARENT', status: 'ACTIVE', deletedAt: null } }),
    students: await tx.student.count({ where: { centerId, deletedAt: null } }),
    classes: await tx.class.count({ where: { centerId, deletedAt: null } }),
    rooms: await tx.room.count({ where: { centerId } }),
    classSchedules: await tx.classSchedule.count({ where: { centerId, deletedAt: null } }),
    teacherAssignments: await tx.classTeacher.count({ where: { centerId, deletedAt: null } }),
    enrollments: await tx.classEnrollment.count({ where: { centerId, deletedAt: null } }),
    parentLinks: await tx.parentStudent.count({ where: { centerId, deletedAt: null } }),
    sessions: await tx.classSession.count({ where: { centerId, deletedAt: null } }),
    pickupRequests: await tx.pickupRequest.count({ where: { centerId, deletedAt: null } }),
    notifications: await tx.notification.count({ where: { centerId } }),
  };
  const expected: Record<string, number> = {
    centers: 1,
    centerAdmins: 1,
    teachers: 12,
    receptionAgents: 3,
    parents: 40,
    students: 100,
    classes: 12,
    rooms: 6,
    classSchedules: 30,
    teacherAssignments: catalog.assignments.length,
    enrollments: catalog.students.reduce((sum, student) => sum + student.classIndexes.length, 0),
    parentLinks: catalog.links.length,
    pickupRequests: 50,
    notifications: 30,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (counts[key as keyof typeof counts] !== value) throw new Error(`Expected ${value} ${key}, found ${counts[key as keyof typeof counts]}`);
  }
  if (counts.sessions < catalog.schedules.length) throw new Error(`Expected at least ${catalog.schedules.length} sessions, found ${counts.sessions}`);
  const strayStudents = await tx.student.count({ where: { id: { in: catalog.students.map((student) => student.id) }, NOT: { centerId } } });
  const strayClasses = await tx.class.count({ where: { id: { in: catalog.classes.map((course) => course.id) }, NOT: { centerId } } });
  const badEnrollments = await tx.classEnrollment.count({
    where: { centerId, deletedAt: null, OR: [{ student: { centerId: { not: centerId } } }, { class: { centerId: { not: centerId } } }] },
  });
  const schedulesWithoutRooms = await tx.classSchedule.count({ where: { centerId, deletedAt: null, roomId: null } });
  const pickupRows = await tx.pickupRequest.findMany({
    where: { centerId, deletedAt: null },
    select: {
      studentId: true,
      student: { select: { centerId: true } },
      classSession: {
        select: {
          centerId: true,
          class: { select: { enrollments: { where: { deletedAt: null }, select: { studentId: true } } } },
        },
      },
    },
  });
  const badPickups = pickupRows.filter((pickup) =>
    pickup.student.centerId !== centerId
    || pickup.classSession.centerId !== centerId
    || !pickup.classSession.class.enrollments.some((enrollment) => enrollment.studentId === pickup.studentId),
  ).length;
  const roomOverlaps = await tx.$queryRaw<Array<{ left_id: string }>>`
    SELECT a.id AS left_id
    FROM class_schedules a
    JOIN class_schedules b
      ON a.id < b.id
     AND a.room_id = b.room_id
     AND a.weekday = b.weekday
     AND a.deleted_at IS NULL
     AND b.deleted_at IS NULL
     AND a.center_id = ${centerId}::uuid
     AND b.center_id = ${centerId}::uuid
     AND int4range(
       (split_part(a.start_time, ':', 1)::int * 60 + split_part(a.start_time, ':', 2)::int),
       (split_part(a.end_time, ':', 1)::int * 60 + split_part(a.end_time, ':', 2)::int),
       '[)'
     ) && int4range(
       (split_part(b.start_time, ':', 1)::int * 60 + split_part(b.start_time, ':', 2)::int),
       (split_part(b.end_time, ':', 1)::int * 60 + split_part(b.end_time, ':', 2)::int),
       '[)'
     )
     AND daterange(a.effective_from, COALESCE(a.effective_until, 'infinity'::date), '[]')
      && daterange(b.effective_from, COALESCE(b.effective_until, 'infinity'::date), '[]')
  `;
  for (const size of [10, 20, 50]) {
    const page = await tx.student.findMany({
      where: { centerId, deletedAt: null },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: size,
    });
    if (page.length !== size) throw new Error(`Pagination of ${size} returned ${page.length} students`);
  }
  const checks = {
    strayStudents,
    strayClasses,
    badEnrollments,
    schedulesWithoutRooms,
    badPickups,
    roomOverlaps: roomOverlaps.length,
  };
  for (const [key, value] of Object.entries(checks)) {
    if (value !== 0) throw new Error(`Relationship check ${key} failed with ${value}`);
  }
  return { centerId, counts, checks };
}

async function removeSyntheticCenter(tx: Tx): Promise<Record<string, number>> {
  const center = await tx.center.findUnique({ where: { slug: QA_CENTER_SLUG } });
  if (center && center.id !== qaCenterId) throw new Error('Refusing to clean a center that is not the synthetic QA center');
  const removed: Record<string, number> = {};
  if (center) {
    const triggers = await tx.$queryRaw<Array<{ tgname: string }>>`
      SELECT tgname FROM pg_trigger
      WHERE tgname IN ('pickup_events_append_only', 'audit_logs_append_only') AND NOT tgisinternal
    `;
    if (triggers.length !== 2) throw new Error('Refusing cleanup because the append-only triggers are not the expected ones');
    await tx.$executeRaw`ALTER TABLE pickup_events DISABLE TRIGGER pickup_events_append_only`;
    await tx.$executeRaw`ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_append_only`;
    const centerId = center.id;
    removed.notificationOutbox = (await tx.notificationOutbox.deleteMany({ where: { centerId } })).count;
    removed.notifications = (await tx.notification.deleteMany({ where: { centerId } })).count;
    removed.pickupVerifications = (await tx.pickupVerification.deleteMany({ where: { centerId } })).count;
    removed.pickupEvents = (await tx.pickupEvent.deleteMany({ where: { centerId } })).count;
    removed.pickupRequests = (await tx.pickupRequest.deleteMany({ where: { centerId } })).count;
    removed.sessions = (await tx.classSession.deleteMany({ where: { centerId } })).count;
    removed.classSchedules = (await tx.classSchedule.deleteMany({ where: { centerId } })).count;
    removed.enrollments = (await tx.classEnrollment.deleteMany({ where: { centerId } })).count;
    removed.teacherAssignments = (await tx.classTeacher.deleteMany({ where: { centerId } })).count;
    removed.classes = (await tx.class.deleteMany({ where: { centerId } })).count;
    removed.rooms = (await tx.room.deleteMany({ where: { centerId } })).count;
    removed.authorizedPickups = (await tx.authorizedPickup.deleteMany({ where: { centerId } })).count;
    removed.parentLinks = (await tx.parentStudent.deleteMany({ where: { centerId } })).count;
    removed.students = (await tx.student.deleteMany({ where: { centerId } })).count;
    removed.auditLogs = (await tx.auditLog.deleteMany({ where: { centerId } })).count;
    removed.invitationDeliveries = (await tx.invitationDelivery.deleteMany({ where: { centerId } })).count;
    removed.invitations = (await tx.centerInvitation.deleteMany({ where: { centerId } })).count;
    removed.memberships = (await tx.centerMembership.deleteMany({ where: { centerId } })).count;
    removed.settings = (await tx.centerSettings.deleteMany({ where: { centerId } })).count;
    removed.subscriptions = (await tx.centerSubscription.deleteMany({ where: { centerId } })).count;
    removed.centers = (await tx.center.deleteMany({ where: { id: centerId, slug: QA_CENTER_SLUG } })).count;
    await tx.$executeRaw`ALTER TABLE pickup_events ENABLE TRIGGER pickup_events_append_only`;
    await tx.$executeRaw`ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_append_only`;
  }
  removed.users = await removeSyntheticUsers(tx, center?.id ?? null);
  return removed;
}

async function removeSyntheticUsers(tx: Tx, centerId: string | null): Promise<number> {
  const catalog = buildQaCatalog();
  const accounts = allAccounts(catalog);
  const ids: string[] = [];
  for (const account of accounts) {
    const user = await tx.user.findUnique({ where: { id: account.id } });
    if (!user) continue;
    if (user.email !== account.email) throw new Error('Refusing to delete a synthetic id that belongs to another account');
    if (protectedFixtureEmails.includes(user.email)) throw new Error('Refusing to delete a protected fixture account');
    const identity = await tx.googleIdentity.findUnique({ where: { userId: user.id } });
    if (identity) throw new Error('Refusing to delete an account that has a Google identity');
    const outside = await tx.centerMembership.count({
      where: { userId: user.id, deletedAt: null, ...(centerId ? { NOT: { centerId } } : {}) },
    });
    if (outside > 0) throw new Error(`Refusing to delete ${account.email} because it belongs to another center`);
    ids.push(user.id);
  }
  if (ids.length === 0) return 0;
  await tx.refreshToken.deleteMany({ where: { userId: { in: ids } } });
  await tx.passwordResetToken.deleteMany({ where: { userId: { in: ids } } });
  await tx.pushToken.deleteMany({ where: { userId: { in: ids } } });
  const deleted = await tx.user.deleteMany({ where: { id: { in: ids } } });
  return deleted.count;
}

async function ensureUser(tx: Tx, account: AccountPlan, passwordHash: string): Promise<void> {
  const byEmail = await tx.user.findUnique({ where: { email: account.email } });
  if (byEmail && byEmail.id !== account.id) throw new Error(`Refusing to reuse ${account.email} because it belongs to another account`);
  const existing = await tx.user.findUnique({ where: { id: account.id } });
  if (existing && existing.email !== account.email) throw new Error('Synthetic user id is already used by another account');
  const identity = await tx.googleIdentity.findUnique({ where: { userId: account.id } });
  if (identity) throw new Error('Refusing to modify an account that has a Google identity');
  if (!existing) {
    await tx.user.create({
      data: {
        id: account.id,
        email: account.email,
        passwordHash,
        firstName: account.firstName,
        lastName: account.lastName,
        phone: account.phone,
        locale: account.locale,
        status: 'ACTIVE',
      },
    });
    return;
  }
  await tx.user.update({
    where: { id: account.id },
    data: { firstName: account.firstName, lastName: account.lastName, phone: account.phone, locale: account.locale, status: 'ACTIVE', deletedAt: null },
  });
}

async function ensureMembership(tx: Tx, centerId: string, account: AccountPlan): Promise<void> {
  const id = stableId(`membership:${account.role}:${account.id}`);
  const existing = await tx.centerMembership.findFirst({
    where: { centerId, userId: account.id, role: account.role, deletedAt: null },
  });
  if (existing && existing.id !== id) return;
  await tx.centerMembership.upsert({
    where: { id },
    create: { id, centerId, userId: account.id, role: account.role, status: 'ACTIVE' },
    update: { centerId, userId: account.id, role: account.role, status: 'ACTIVE', deletedAt: null },
  });
}

function chooseSession(sessions: SessionPlan[], scheduleKey: string, now: Date): SessionPlan {
  const rows = sessions.filter((session) => session.scheduleKey === scheduleKey).sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime());
  const chosen = rows.find((session) => session.endsAt > now) ?? rows[rows.length - 1];
  if (!chosen) throw new Error(`No session exists for ${scheduleKey}`);
  return chosen;
}

function pickupTimes(pickup: PickupPlan, startsAt: Date): {
  status: PickupPlan['status'];
  requestedAt: Date;
  eligibleAt: Date;
  notifiedAt: Date | null;
  preparingAt: Date | null;
  readyAt: Date | null;
  handedOverAt: Date | null;
  expiresAt: Date;
  cancelledReason: string | null;
  rejectedReason: string | null;
  priorityScore: number;
} {
  const requestedAt = new Date(startsAt.getTime() - 30 * 60_000);
  const plus = (minutes: number) => new Date(requestedAt.getTime() + minutes * 60_000);
  const progressed = pickup.status === 'NOTIFIED' || pickup.status === 'PREPARING' || pickup.status === 'READY' || pickup.status === 'HANDED_OVER';
  return {
    status: pickup.status,
    requestedAt,
    eligibleAt: requestedAt,
    notifiedAt: progressed ? plus(5) : null,
    preparingAt: pickup.status === 'PREPARING' || pickup.status === 'READY' || pickup.status === 'HANDED_OVER' ? plus(10) : null,
    readyAt: pickup.status === 'READY' || pickup.status === 'HANDED_OVER' ? plus(15) : null,
    handedOverAt: pickup.status === 'HANDED_OVER' ? plus(20) : null,
    expiresAt: pickup.status === 'EXPIRED' ? new Date(requestedAt.getTime() - 60_000) : plus(120),
    cancelledReason: pickup.status === 'CANCELLED' ? 'Le parent a reporté la sortie.' : null,
    rejectedReason: pickup.status === 'REJECTED' ? 'La séance est déjà terminée.' : null,
    priorityScore: pickup.index,
  };
}

function allAccounts(catalog: QaCatalog): AccountPlan[] {
  return [catalog.admin, ...catalog.teachers, ...catalog.reception, ...catalog.parents];
}

function day(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}
