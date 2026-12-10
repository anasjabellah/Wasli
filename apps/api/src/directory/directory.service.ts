import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ClassWrite, ParentLinkWrite, ParentUpdate, ParentWrite, RoomUpdate, RoomWrite, ScheduleWrite, StudentWrite, TeacherUpdate, TeacherWrite } from '@wasli/validation';
import type { AuthContext } from '../auth/auth.types.js';
import { InvitationService } from '../auth/invitation.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SessionLifecycleService } from '../sessions/session-lifecycle.service.js';
import { roomScheduleConflict, scheduleConflict } from './directory-conflicts.js';

type Role = 'CENTER_ADMIN' | 'RECEPTION' | 'TEACHER';
type Tx = Prisma.TransactionClient;

@Injectable()
export class DirectoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invitations: InvitationService,
    private readonly sessions: SessionLifecycleService,
  ) {}

  async summary(auth: AuthContext) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const [students, links, teachers] = await Promise.all([
        tx.student.count({ where: { deletedAt: null } }),
        tx.parentStudent.count({ where: { deletedAt: null } }),
        tx.centerMembership.count({ where: { deletedAt: null, role: 'TEACHER', status: 'ACTIVE' } }),
      ]);
      return { students, links, teachers };
    }, auth.userId);
  }

  async students(auth: AuthContext, query?: { q?: string; status?: string; classId?: string }) {
    const status = this.status(query?.status, ['ACTIVE', 'INACTIVE']);
    return this.read(auth, ['CENTER_ADMIN', 'RECEPTION', 'TEACHER'], async (tx, broad) => {
      const classIds = await this.teacherClassIds(tx, auth.userId, broad);
      const allowedClass = !query?.classId || !classIds || classIds.includes(query.classId);
      const rows = await tx.student.findMany({
        where: {
          deletedAt: null,
          ...(status ? { status } : {}),
          ...(!allowedClass ? { id: { in: [] } } : {}),
          ...(query?.classId || classIds
            ? { classEnrollments: { some: { deletedAt: null, classId: query?.classId ?? { in: classIds ?? [] } } } }
            : {}),
          ...(query?.q
            ? { OR: [{ firstName: { contains: query.q, mode: 'insensitive' } }, { lastName: { contains: query.q, mode: 'insensitive' } }] }
            : {}),
        },
        include: studentInclude,
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        take: 100,
      });
      return rows.map((row) => {
        const student = presentStudent(row);
        return broad ? student : { ...student, parents: [] };
      });
    });
  }

  async student(auth: AuthContext, id: string) {
    const scopes = this.scopes(auth, ['CENTER_ADMIN', 'RECEPTION', 'TEACHER']);
    for (const scope of scopes) {
      const found = await this.prisma.withTenant(scope.centerId, async (tx) => {
        const classIds = await this.teacherClassIds(tx, auth.userId, scope.broad);
        const row = await tx.student.findFirst({
          where: {
            id,
            deletedAt: null,
            ...(classIds ? { classEnrollments: { some: { deletedAt: null, classId: { in: classIds } } } } : {}),
          },
          include: studentDetailInclude,
        });
        if (!row) return null;
        const memberships = scope.broad
          ? await tx.centerMembership.findMany({
              where: { deletedAt: null, role: 'PARENT', userId: { in: row.parents.map((link) => link.parentUserId) } },
              select: { userId: true, status: true },
            })
          : [];
        return presentStudentDetail(row, scope.broad, memberships);
      }, auth.userId);
      if (found) return found;
    }
    throw new NotFoundException({ code: 'STUDENT_NOT_FOUND', message: 'Élève introuvable.' });
  }

  async createStudent(auth: AuthContext, input: StudentWrite) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const student = await tx.student.create({
        data: {
          centerId,
          firstName: input.firstName,
          lastName: input.lastName,
          dateOfBirth: input.dateOfBirth ? this.day(input.dateOfBirth) : null,
          status: input.status ?? 'ACTIVE',
          notes: input.notes ?? null,
        },
      });
      await this.applyClasses(tx, centerId, student.id, input);
      await this.audit(tx, centerId, auth.userId, 'student.created', 'student', student.id);
      return presentStudent(await tx.student.findFirstOrThrow({ where: { id: student.id }, include: studentInclude }));
    }, auth.userId);
  }

  async updateStudent(auth: AuthContext, id: string, input: StudentWrite) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const current = await tx.student.findFirst({ where: { id, deletedAt: null } });
      if (!current) throw new NotFoundException({ code: 'STUDENT_NOT_FOUND', message: 'Élève introuvable.' });
      await tx.student.update({
        where: { id },
        data: {
          firstName: input.firstName,
          lastName: input.lastName,
          dateOfBirth: input.dateOfBirth ? this.day(input.dateOfBirth) : null,
          status: input.status ?? current.status,
          notes: input.notes ?? null,
        },
      });
      await this.applyClasses(tx, centerId, id, input);
      await this.audit(tx, centerId, auth.userId, 'student.updated', 'student', id);
      return presentStudent(await tx.student.findFirstOrThrow({ where: { id }, include: studentInclude }));
    }, auth.userId);
  }

  async archiveStudent(auth: AuthContext, id: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const current = await tx.student.findFirst({ where: { id, deletedAt: null } });
      if (!current) throw new NotFoundException({ code: 'STUDENT_NOT_FOUND', message: 'Élève introuvable.' });
      const now = new Date();
      await tx.student.update({ where: { id }, data: { status: 'INACTIVE', deletedAt: now } });
      await tx.classEnrollment.updateMany({ where: { studentId: id, deletedAt: null }, data: { deletedAt: now } });
      await tx.parentStudent.updateMany({ where: { studentId: id, deletedAt: null }, data: { deletedAt: now } });
      await this.audit(tx, centerId, auth.userId, 'student.archived', 'student', id);
      return { id, archived: true };
    }, auth.userId);
  }

  async parents(auth: AuthContext, query?: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const memberships = await tx.centerMembership.findMany({
        where: {
          deletedAt: null,
          role: 'PARENT',
          ...(query
            ? {
                user: {
                  OR: [
                    { firstName: { contains: query, mode: 'insensitive' } },
                    { lastName: { contains: query, mode: 'insensitive' } },
                    { email: { contains: query, mode: 'insensitive' } },
                  ],
                },
              }
            : {}),
        },
        include: { user: true },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      const links = await tx.parentStudent.findMany({
        where: { deletedAt: null, parentUserId: { in: memberships.map((membership) => membership.userId) } },
        include: { student: true },
      });
      return {
        items: memberships.map((membership) => ({
          id: membership.userId,
          firstName: membership.user.firstName,
          lastName: membership.user.lastName,
          email: membership.user.email,
          phone: membership.user.phone,
          status: membership.status,
          children: links
            .filter((link) => link.parentUserId === membership.userId && !link.student.deletedAt)
            .map((link) => ({
              linkId: link.id,
              studentId: link.studentId,
              studentName: `${link.student.firstName} ${link.student.lastName}`,
              relationship: link.relationship,
              canRequestPickup: link.canRequestPickup,
            })),
        })),
      };
    }, auth.userId);
  }

  async createParent(auth: AuthContext, input: ParentWrite) {
    return this.saveAccount(auth, input, 'PARENT');
  }

  async updateParent(auth: AuthContext, userId: string, input: ParentUpdate) {
    return this.saveAccount(auth, input, 'PARENT', userId);
  }

  async linkParent(auth: AuthContext, input: ParentLinkWrite) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const parent = await tx.centerMembership.findFirst({
        where: { userId: input.parentUserId, role: 'PARENT', deletedAt: null, status: { in: ['ACTIVE', 'INVITED'] } },
      });
      const student = await tx.student.findFirst({ where: { id: input.studentId, deletedAt: null } });
      if (!parent || !student) throw new NotFoundException({ code: 'LINK_TARGET_NOT_FOUND', message: 'Parent ou élève introuvable.' });
      const existing = await tx.parentStudent.findFirst({ where: { parentUserId: input.parentUserId, studentId: input.studentId } });
      if (existing && !existing.deletedAt) {
        throw new ConflictException({ code: 'LINK_EXISTS', message: 'Ce parent est déjà lié à cet élève.' });
      }
      const data = { relationship: input.relationship, canRequestPickup: input.canRequestPickup ?? true, deletedAt: null };
      const link = existing
        ? await tx.parentStudent.update({ where: { id: existing.id }, data })
        : await tx.parentStudent.create({ data: { centerId, parentUserId: input.parentUserId, studentId: input.studentId, ...data } });
      await this.audit(tx, centerId, auth.userId, 'parent.linked', 'parent_student', link.id);
      return { id: link.id };
    }, auth.userId);
  }

  async unlinkParent(auth: AuthContext, id: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const link = await tx.parentStudent.findFirst({ where: { id, deletedAt: null } });
      if (!link) throw new NotFoundException({ code: 'LINK_NOT_FOUND', message: 'Lien introuvable.' });
      await tx.parentStudent.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.audit(tx, centerId, auth.userId, 'parent.unlinked', 'parent_student', id);
      return { id, removed: true };
    }, auth.userId);
  }

  async teachers(auth: AuthContext, query?: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const memberships = await tx.centerMembership.findMany({
        where: {
          deletedAt: null,
          role: 'TEACHER',
          ...(query
            ? {
                user: {
                  OR: [
                    { firstName: { contains: query, mode: 'insensitive' } },
                    { lastName: { contains: query, mode: 'insensitive' } },
                    { email: { contains: query, mode: 'insensitive' } },
                  ],
                },
              }
            : {}),
        },
        include: { user: true },
        take: 100,
      });
      const assignments = await tx.classTeacher.findMany({
        where: { deletedAt: null, teacherUserId: { in: memberships.map((membership) => membership.userId) } },
        include: { class: true },
      });
      return {
        items: memberships.map((membership) => ({
          id: membership.userId,
          firstName: membership.user.firstName,
          lastName: membership.user.lastName,
          email: membership.user.email,
          phone: membership.user.phone,
          status: membership.status,
          classes: assignments
            .filter((assignment) => assignment.teacherUserId === membership.userId && !assignment.class.deletedAt)
            .map((assignment) => ({ assignmentId: assignment.id, classId: assignment.classId, name: assignment.class.name })),
        })),
      };
    }, auth.userId);
  }

  async createTeacher(auth: AuthContext, input: TeacherWrite) {
    return this.saveAccount(auth, input, 'TEACHER');
  }

  async receptionStaff(auth: AuthContext) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const memberships = await tx.centerMembership.findMany({
        where: { deletedAt: null, role: 'RECEPTION', status: { in: ['ACTIVE', 'INVITED'] } },
        include: { user: true },
        orderBy: { createdAt: 'desc' },
      });
      return {
        items: memberships.map((membership) => ({
          id: membership.userId,
          firstName: membership.user.firstName,
          lastName: membership.user.lastName,
          email: membership.user.email,
          phone: membership.user.phone,
          status: membership.status,
        })),
      };
    }, auth.userId);
  }

  async createReception(auth: AuthContext, input: TeacherWrite) {
    const centerId = this.adminCenter(auth);
    try {
      return await this.prisma.withPlatformAccess(async (tx) => {
        await this.assertAdmin(tx, auth.userId, centerId);
        return this.invitations.provision(tx, {
          centerId,
          actorUserId: auth.userId,
          role: 'RECEPTION',
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email,
          phone: input.phone ?? null,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException({ code: 'MEMBERSHIP_EXISTS', message: 'Cet e-mail est déjà utilisé.' });
      }
      throw error;
    }
  }

  async generateSessions(auth: AuthContext) {
    const centerId = this.adminCenter(auth);
    await this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      await this.sessions.apply(tx, centerId);
    }, auth.userId);
    return { generated: true };
  }

  async cancelSession(auth: AuthContext, id: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const session = await tx.classSession.findFirst({ where: { id, deletedAt: null } });
      if (!session) throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Séance introuvable.' });
      if (session.status === 'COMPLETED' || session.status === 'CANCELLED') {
        throw new ConflictException({ code: 'SESSION_CLOSED', message: 'Cette séance ne peut plus être annulée.' });
      }
      await tx.classSession.update({ where: { id }, data: { status: 'CANCELLED' } });
      await this.audit(tx, centerId, auth.userId, 'session.cancelled', 'class_session', id);
      return { id, status: 'CANCELLED' as const };
    }, auth.userId);
  }

  async updateTeacher(auth: AuthContext, userId: string, input: TeacherUpdate) {
    return this.saveAccount(auth, input, 'TEACHER', userId);
  }

  async assignTeacher(auth: AuthContext, classId: string, teacherUserId: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      await this.requireClass(tx, classId);
      const teacher = await tx.centerMembership.findFirst({
        where: { userId: teacherUserId, role: 'TEACHER', status: { in: ['ACTIVE', 'INVITED'] }, deletedAt: null },
      });
      if (!teacher) throw new NotFoundException({ code: 'TEACHER_NOT_FOUND', message: 'Enseignant introuvable.' });
      const existing = await tx.classTeacher.findFirst({ where: { classId, teacherUserId } });
      if (existing && !existing.deletedAt) {
        throw new ConflictException({ code: 'ASSIGNMENT_EXISTS', message: 'Cet enseignant est déjà affecté à cette classe.' });
      }
      const row = existing
        ? await tx.classTeacher.update({ where: { id: existing.id }, data: { deletedAt: null } })
        : await tx.classTeacher.create({ data: { centerId, classId, teacherUserId } });
      await this.audit(tx, centerId, auth.userId, 'teacher.assigned', 'class_teacher', row.id);
      return { id: row.id };
    }, auth.userId);
  }

  async unassignTeacher(auth: AuthContext, id: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const found = await tx.classTeacher.findFirst({ where: { id, deletedAt: null } });
      if (!found) throw new NotFoundException({ code: 'TEACHER_ASSIGNMENT_NOT_FOUND', message: 'Affectation introuvable.' });
      await tx.classTeacher.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.audit(tx, centerId, auth.userId, 'teacher.unassigned', 'class_teacher', id);
      return { id, removed: true };
    }, auth.userId);
  }

  async classes(auth: AuthContext, query?: { q?: string; status?: string }) {
    const status = this.status(query?.status, ['ACTIVE', 'ARCHIVED']);
    return this.read(auth, ['CENTER_ADMIN', 'RECEPTION', 'TEACHER'], async (tx, broad) => {
      const rows = await tx.class.findMany({
        where: {
          deletedAt: null,
          ...(status ? { status } : {}),
          ...(broad ? {} : { teachers: { some: { teacherUserId: auth.userId, deletedAt: null } } }),
          ...(query?.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
        },
        include: classInclude,
        orderBy: { name: 'asc' },
        take: 100,
      });
      return rows.map(presentClass);
    });
  }

  async createClass(auth: AuthContext, input: ClassWrite) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const created = await tx.class.create({
        data: { centerId, name: input.name, subject: input.subject ?? null },
        include: classInclude,
      });
      await this.audit(tx, centerId, auth.userId, 'class.created', 'class', created.id);
      return presentClass(created);
    }, auth.userId);
  }

  async updateClass(auth: AuthContext, id: string, input: ClassWrite) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      await this.requireClass(tx, id, true);
      const updated = await tx.class.update({
        where: { id },
        data: { name: input.name, subject: input.subject ?? null },
        include: classInclude,
      });
      await this.audit(tx, centerId, auth.userId, 'class.updated', 'class', id);
      return presentClass(updated);
    }, auth.userId);
  }

  async archiveClass(auth: AuthContext, id: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      await this.requireClass(tx, id, true);
      await tx.class.update({ where: { id }, data: { status: 'ARCHIVED' } });
      await this.sessions.apply(tx, centerId);
      await this.audit(tx, centerId, auth.userId, 'class.archived', 'class', id);
      return { id, archived: true };
    }, auth.userId);
  }

  async enrollStudent(auth: AuthContext, classId: string, studentId: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const active = await tx.classEnrollment.findFirst({ where: { classId, studentId, deletedAt: null } });
      if (active) throw new ConflictException({ code: 'ENROLLMENT_EXISTS', message: 'Cet élève est déjà inscrit dans cette classe.' });
      const row = await this.enroll(tx, centerId, studentId, classId);
      await this.audit(tx, centerId, auth.userId, 'student.enrolled', 'class_enrollment', row.id);
      return { id: row.id };
    }, auth.userId);
  }

  async unenroll(auth: AuthContext, id: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const found = await tx.classEnrollment.findFirst({ where: { id, deletedAt: null } });
      if (!found) throw new NotFoundException({ code: 'ENROLLMENT_NOT_FOUND', message: 'Inscription introuvable.' });
      await tx.classEnrollment.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.audit(tx, centerId, auth.userId, 'student.unenrolled', 'class_enrollment', id);
      return { id, removed: true };
    }, auth.userId);
  }

  async rooms(auth: AuthContext) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const rows = await tx.room.findMany({
        orderBy: [{ name: 'asc' }],
        include: { _count: { select: { schedules: true } } },
      });
      return { items: rows.map((row) => presentRoom(row)) };
    }, auth.userId);
  }

  async room(auth: AuthContext, id: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const row = await tx.room.findFirst({ where: { id }, include: { _count: { select: { schedules: true } } } });
      if (!row) throw new NotFoundException({ code: 'ROOM_NOT_FOUND', message: 'Salle introuvable.' });
      return presentRoom(row);
    }, auth.userId);
  }

  async createRoom(auth: AuthContext, input: RoomWrite) {
    const centerId = this.adminCenter(auth);
    try {
      return await this.prisma.withTenant(centerId, async (tx) => {
        await this.assertAdmin(tx, auth.userId, centerId);
        await this.assertRoomNameAvailable(tx, input.name);
        const saved = await tx.room.create({
          data: {
            centerId,
            name: input.name,
            description: input.description || null,
            capacity: input.capacity ?? null,
          },
          include: { _count: { select: { schedules: true } } },
        });
        await this.audit(tx, centerId, auth.userId, 'room.created', 'room', saved.id);
        return presentRoom(saved);
      }, auth.userId);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException({ code: 'ROOM_NAME_EXISTS', message: 'Une salle porte déjà ce nom dans ce centre.' });
      }
      throw error;
    }
  }

  async updateRoom(auth: AuthContext, id: string, input: RoomUpdate) {
    const centerId = this.adminCenter(auth);
    try {
      return await this.prisma.withTenant(centerId, async (tx) => {
        await this.assertAdmin(tx, auth.userId, centerId);
        const locked = await this.lockRoom(tx, id);
        if (!locked) throw new NotFoundException({ code: 'ROOM_NOT_FOUND', message: 'Salle introuvable.' });
        await this.assertRoomNameAvailable(tx, input.name, id);
        const saved = await tx.room.update({
          where: { id },
          data: {
            name: input.name,
            description: input.description || null,
            capacity: input.capacity ?? null,
            isActive: input.isActive,
          },
          include: { _count: { select: { schedules: true } } },
        });
        await this.audit(tx, centerId, auth.userId, 'room.updated', 'room', saved.id);
        return presentRoom(saved);
      }, auth.userId);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException({ code: 'ROOM_NAME_EXISTS', message: 'Une salle porte déjà ce nom dans ce centre.' });
      }
      throw error;
    }
  }

  async deleteRoom(auth: AuthContext, id: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const locked = await this.lockRoom(tx, id);
      if (!locked) throw new NotFoundException({ code: 'ROOM_NOT_FOUND', message: 'Salle introuvable.' });
      const assignments = await tx.classSchedule.count({ where: { roomId: id } });
      if (assignments > 0) {
        throw new ConflictException({
          code: 'ROOM_HAS_SCHEDULES',
          message: 'Cette salle a déjà des horaires. Désactivez-la au lieu de la supprimer.',
        });
      }
      await tx.room.delete({ where: { id } });
      await this.audit(tx, centerId, auth.userId, 'room.deleted', 'room', id);
      return { id, deleted: true };
    }, auth.userId);
  }

  async schedules(auth: AuthContext) {
    return this.read(auth, ['CENTER_ADMIN', 'RECEPTION', 'TEACHER'], async (tx, broad) => {
      const rows = await tx.classSchedule.findMany({
        where: {
          deletedAt: null,
          ...(broad ? {} : { class: { teachers: { some: { teacherUserId: auth.userId, deletedAt: null } } } }),
        },
        include: scheduleInclude,
        orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
        take: 200,
      });
      return rows.map((row) => this.presentSchedule(row));
    });
  }

  async createSchedule(auth: AuthContext, input: ScheduleWrite) {
    return this.saveSchedule(auth, input);
  }

  async updateSchedule(auth: AuthContext, id: string, input: ScheduleWrite) {
    return this.saveSchedule(auth, input, id);
  }

  async deleteSchedule(auth: AuthContext, id: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const schedule = await tx.classSchedule.findFirst({ where: { id, deletedAt: null } });
      if (!schedule) throw new NotFoundException({ code: 'SCHEDULE_NOT_FOUND', message: 'Horaire introuvable.' });
      const cancelled = await this.sessions.cancelUpcoming(tx, id);
      await tx.classSchedule.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.audit(tx, centerId, auth.userId, 'schedule.deleted', 'class_schedule', id);
      return { id, deleted: true, cancelledSessions: cancelled };
    }, auth.userId);
  }

  private async saveSchedule(auth: AuthContext, input: ScheduleWrite, id?: string) {
    const centerId = this.adminCenter(auth);
    return this.prisma.withTenant(centerId, async (tx) => {
      await this.assertAdmin(tx, auth.userId, centerId);
      const course = await tx.class.findFirst({
        where: { id: input.classId, deletedAt: null, status: 'ACTIVE' },
        include: { teachers: { where: { deletedAt: null }, select: { teacherUserId: true } } },
      });
      if (!course) throw new NotFoundException({ code: 'CLASS_NOT_FOUND', message: 'Classe introuvable.' });
      const room = await this.lockRoom(tx, input.roomId);
      if (!room) throw new NotFoundException({ code: 'ROOM_NOT_FOUND', message: 'Salle introuvable.' });
      if (!room.is_active) {
        throw new ConflictException({ code: 'ROOM_INACTIVE', message: 'Cette salle est inactive et ne peut pas recevoir de créneau.' });
      }
      if (id) {
        const current = await tx.classSchedule.findFirst({ where: { id, deletedAt: null } });
        if (!current) throw new NotFoundException({ code: 'SCHEDULE_NOT_FOUND', message: 'Horaire introuvable.' });
      }
      const rows = await tx.classSchedule.findMany({
        where: { deletedAt: null },
        include: { class: { include: { teachers: { where: { deletedAt: null }, select: { teacherUserId: true } } } } },
        take: 500,
      });
      const conflict = scheduleConflict(
        {
          id: id ?? '',
          classId: input.classId,
          weekday: input.weekday,
          startTime: input.startTime,
          endTime: input.endTime,
          effectiveFrom: input.effectiveFrom,
          effectiveUntil: input.effectiveUntil ?? null,
          teacherIds: course.teachers.map((teacher) => teacher.teacherUserId),
        },
        rows.map((row) => ({
          id: row.id,
          classId: row.classId,
          weekday: row.weekday,
          startTime: row.startTime,
          endTime: row.endTime,
          effectiveFrom: row.effectiveFrom.toISOString().slice(0, 10),
          effectiveUntil: row.effectiveUntil ? row.effectiveUntil.toISOString().slice(0, 10) : null,
          teacherIds: row.class.teachers.map((teacher) => teacher.teacherUserId),
        })),
      );
      if (conflict) {
        throw new ConflictException({
          code: 'SCHEDULE_CONFLICT',
          message: conflict === 'class'
            ? 'Cet horaire chevauche un autre créneau de la classe.'
            : 'Un enseignant de cette classe a déjà un créneau à cette heure.',
        });
      }
      const roomConflict = roomScheduleConflict(
        {
          id: id ?? '',
          roomId: input.roomId,
          weekday: input.weekday,
          startTime: input.startTime,
          endTime: input.endTime,
          effectiveFrom: input.effectiveFrom,
          effectiveUntil: input.effectiveUntil ?? null,
        },
        rows.map((row) => ({
          id: row.id,
          roomId: row.roomId,
          weekday: row.weekday,
          startTime: row.startTime,
          endTime: row.endTime,
          effectiveFrom: row.effectiveFrom.toISOString().slice(0, 10),
          effectiveUntil: row.effectiveUntil ? row.effectiveUntil.toISOString().slice(0, 10) : null,
        })),
      );
      if (roomConflict) {
        throw new ConflictException({
          code: 'ROOM_SCHEDULE_CONFLICT',
          message: 'Cette salle est déjà occupée pendant ce créneau.',
        });
      }
      const data = {
        classId: input.classId,
        roomId: input.roomId,
        weekday: input.weekday,
        startTime: input.startTime,
        endTime: input.endTime,
        effectiveFrom: this.day(input.effectiveFrom),
        effectiveUntil: input.effectiveUntil ? this.day(input.effectiveUntil) : null,
      };
      let saved;
      try {
        saved = id
          ? await tx.classSchedule.update({ where: { id }, data, include: scheduleInclude })
          : await tx.classSchedule.create({ data: { centerId, ...data }, include: scheduleInclude });
      } catch (error) {
        if (isRoomExclusion(error)) {
          throw new ConflictException({
            code: 'ROOM_SCHEDULE_CONFLICT',
            message: 'Cette salle est déjà occupée pendant ce créneau.',
          });
        }
        throw error;
      }
      await this.audit(tx, centerId, auth.userId, id ? 'schedule.updated' : 'schedule.created', 'class_schedule', saved.id);
      await this.sessions.apply(tx, centerId);
      return this.presentSchedule(saved);
    }, auth.userId);
  }

  private async saveAccount(
    auth: AuthContext,
    input: ParentWrite | TeacherWrite | ParentUpdate | TeacherUpdate,
    role: 'PARENT' | 'TEACHER',
    userId?: string,
  ) {
    const centerId = this.adminCenter(auth);
    const email = 'email' in input && typeof input.email === 'string' ? input.email : undefined;
    try {
      return await this.prisma.withPlatformAccess(async (tx) => {
        await this.assertAdmin(tx, auth.userId, centerId);
        if (!userId) {
          if (!email) throw new BadRequestException({ code: 'VALIDATION', message: 'Adresse e-mail requise.' });
          return this.invitations.provision(tx, {
            centerId,
            actorUserId: auth.userId,
            role,
            firstName: input.firstName,
            lastName: input.lastName,
            email,
            phone: input.phone ?? null,
          });
        }
        const membership = userId
          ? await tx.centerMembership.findFirst({ where: { userId, centerId, role, deletedAt: null }, include: { user: true } })
          : null;
        if (userId && !membership) throw new NotFoundException({ code: 'ACCOUNT_NOT_FOUND', message: 'Compte introuvable dans ce centre.' });
        let account = membership?.user ?? (email ? await tx.user.findFirst({ where: { email, deletedAt: null } }) : null);
        const linkedExisting = !userId && Boolean(account);
        if (!userId && account) {
          const otherCenter = await tx.centerMembership.findFirst({
            where: { userId: account.id, deletedAt: null, centerId: { not: centerId } },
            select: { id: true },
          });
          if (otherCenter) {
            throw new ConflictException({ code: 'MEMBERSHIP_EXISTS', message: 'Cet e-mail est déjà utilisé.' });
          }
          const sameRole = await tx.centerMembership.findFirst({ where: { userId: account.id, centerId, role, deletedAt: null } });
          if (sameRole?.status === 'ACTIVE') {
            throw new ConflictException({ code: 'MEMBERSHIP_EXISTS', message: 'Ce compte est déjà rattaché au centre.' });
          }
        }
        if (!account) {
          throw new NotFoundException({ code: 'ACCOUNT_NOT_FOUND', message: 'Compte introuvable dans ce centre.' });
        } else if (userId) {
          account = await tx.user.update({
            where: { id: account.id },
            data: { firstName: input.firstName, lastName: input.lastName, phone: input.phone ?? null },
          });
        }
        const requestedStatus = 'status' in input && (input.status === 'ACTIVE' || input.status === 'INACTIVE') ? input.status : undefined;
        const current = await tx.centerMembership.findFirst({ where: { userId: account.id, centerId, role, deletedAt: null } });
        if (current) {
          const nextStatus = userId ? requestedStatus : (requestedStatus ?? 'ACTIVE');
          if (current.status === 'INVITED' && nextStatus === 'ACTIVE') {
            throw new BadRequestException({ code: 'INVITATION_PENDING', message: 'Le compte reste invité tant que la personne n’a pas choisi son mot de passe.' });
          }
          if (nextStatus && nextStatus !== current.status) {
            await tx.centerMembership.update({ where: { id: current.id }, data: { status: nextStatus } });
          }
        } else {
          await tx.centerMembership.create({ data: { centerId, userId: account.id, role, status: 'ACTIVE' } });
        }
        await this.audit(tx, centerId, auth.userId, userId ? `${role.toLowerCase()}.updated` : `${role.toLowerCase()}.created`, 'user', account.id);
        return { id: account.id, email: account.email, linkedExisting };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException({ code: 'MEMBERSHIP_EXISTS', message: 'Cet e-mail est déjà utilisé.' });
      }
      throw error;
    }
  }

  private async applyClasses(tx: Tx, centerId: string, studentId: string, input: StudentWrite) {
    if (input.classIds) {
      await this.syncEnrollments(tx, centerId, studentId, input.classIds);
      return;
    }
    if (input.classId) await this.enroll(tx, centerId, studentId, input.classId);
  }

  private async syncEnrollments(tx: Tx, centerId: string, studentId: string, classIds: string[]) {
    const desired = [...new Set(classIds)];
    const current = await tx.classEnrollment.findMany({
      where: { studentId, deletedAt: null },
      select: { id: true, classId: true },
    });
    const currentIds = new Set(current.map((row) => row.classId));
    for (const classId of desired) await this.requireClass(tx, classId, currentIds.has(classId));
    for (const classId of desired) {
      if (!currentIds.has(classId)) await this.enroll(tx, centerId, studentId, classId);
    }
    const stale = current.filter((row) => !desired.includes(row.classId));
    if (stale.length > 0) {
      await tx.classEnrollment.updateMany({
        where: { id: { in: stale.map((row) => row.id) } },
        data: { deletedAt: new Date() },
      });
    }
  }

  private async enroll(tx: Tx, centerId: string, studentId: string, classId: string) {
    const student = await tx.student.findFirst({ where: { id: studentId, deletedAt: null } });
    if (!student) throw new NotFoundException({ code: 'STUDENT_NOT_FOUND', message: 'Élève introuvable.' });
    await this.requireClass(tx, classId);
    const existing = await tx.classEnrollment.findFirst({ where: { classId, studentId } });
    if (existing) return tx.classEnrollment.update({ where: { id: existing.id }, data: { deletedAt: null } });
    return tx.classEnrollment.create({ data: { centerId, classId, studentId } });
  }

  private async requireClass(tx: Tx, id: string, allowArchived = false) {
    const course = await tx.class.findFirst({ where: { id, deletedAt: null, ...(allowArchived ? {} : { status: 'ACTIVE' }) } });
    if (!course) throw new NotFoundException({ code: 'CLASS_NOT_FOUND', message: 'Classe introuvable.' });
    return course;
  }

  private async read<T>(auth: AuthContext, roles: Role[], load: (tx: Tx, broad: boolean) => Promise<T[]>) {
    const scopes = this.scopes(auth, roles);
    const items: T[] = [];
    for (const scope of scopes) {
      items.push(...(await this.prisma.withTenant(scope.centerId, (tx) => load(tx, scope.broad), auth.userId)));
    }
    return { items };
  }

  private scopes(auth: AuthContext, roles: Role[]) {
    const centers = [...new Set(auth.centers.filter((center) => roles.includes(center.role as Role)).map((center) => center.centerId))];
    if (centers.length === 0) throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Action non autorisée.' });
    return centers.map((centerId) => ({
      centerId,
      broad: auth.centers.some((center) => center.centerId === centerId && (center.role === 'CENTER_ADMIN' || center.role === 'RECEPTION')),
    }));
  }

  private adminCenter(auth: AuthContext): string {
    const centers = [...new Set(auth.centers.filter((center) => center.role === 'CENTER_ADMIN').map((center) => center.centerId))];
    if (centers.length === 1) return centers[0] ?? '';
    throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Action non autorisée.' });
  }

  private async assertAdmin(tx: Tx, userId: string, centerId: string) {
    const membership = await tx.centerMembership.findFirst({
      where: { userId, centerId, role: 'CENTER_ADMIN', status: 'ACTIVE', deletedAt: null },
      include: { center: true },
    });
    const center = membership?.center;
    if (!membership || !center || center.deletedAt) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Action non autorisée.' });
    }
    if (center.status === 'PENDING_APPROVAL') {
      throw new ForbiddenException({
        code: 'CENTER_PENDING',
        message: 'Votre centre est en attente d’approbation. Le tableau de bord s’ouvrira une fois le centre activé.',
        centerName: center.name,
      });
    }
    if (center.status === 'REJECTED') {
      throw new ForbiddenException({
        code: 'CENTER_REJECTED',
        message: 'L’inscription du centre a été refusée.',
        centerName: center.name,
        rejectionReason: center.rejectionReason,
      });
    }
    if (center.status === 'SUSPENDED') {
      throw new ForbiddenException({
        code: 'CENTER_SUSPENDED',
        message: 'Ce centre est suspendu.',
        centerName: center.name,
      });
    }
    if (center.status !== 'ACTIVE') {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Action non autorisée.' });
    }
  }

  private async teacherClassIds(tx: Tx, userId: string, broad: boolean) {
    if (broad) return null;
    const rows = await tx.classTeacher.findMany({ where: { teacherUserId: userId, deletedAt: null }, select: { classId: true } });
    return rows.map((row) => row.classId);
  }

  private status<T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined {
    if (!value) return undefined;
    if ((allowed as readonly string[]).includes(value)) return value as T;
    throw new BadRequestException({ code: 'VALIDATION', message: 'Statut inconnu.' });
  }

  private async lockRoom(tx: Tx, id: string): Promise<{ id: string; is_active: boolean } | null> {
    const rows = await tx.$queryRaw<Array<{ id: string; is_active: boolean }>>`
      SELECT id, is_active FROM rooms WHERE id = CAST(${id} AS uuid) FOR UPDATE
    `;
    return rows[0] ?? null;
  }

  private async assertRoomNameAvailable(tx: Tx, name: string, exceptId?: string): Promise<void> {
    const duplicate = await tx.room.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { NOT: { id: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException({ code: 'ROOM_NAME_EXISTS', message: 'Une salle porte déjà ce nom dans ce centre.' });
    }
  }

  private day(value: string): Date {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      throw new BadRequestException({ code: 'VALIDATION', message: 'Date invalide.' });
    }
    return date;
  }

  private presentSchedule(row: {
    id: string;
    classId: string;
    roomId: string | null;
    weekday: string;
    startTime: string;
    endTime: string;
    effectiveFrom: Date;
    effectiveUntil: Date | null;
    room: { name: string } | null;
    class: { name: string; subject: string | null; teachers: { id: string; teacher: { firstName: string; lastName: string } }[] };
  }) {
    return {
      id: row.id,
      classId: row.classId,
      className: row.class.name,
      subject: row.class.subject,
      roomId: row.roomId,
      roomName: row.room?.name ?? null,
      weekday: row.weekday,
      startTime: row.startTime,
      endTime: row.endTime,
      effectiveFrom: row.effectiveFrom.toISOString().slice(0, 10),
      effectiveUntil: row.effectiveUntil ? row.effectiveUntil.toISOString().slice(0, 10) : null,
      teachers: row.class.teachers.map((teacher) => `${teacher.teacher.firstName} ${teacher.teacher.lastName}`),
    };
  }

  private audit(tx: Tx, centerId: string, actorUserId: string, action: string, entityType: string, entityId: string) {
    return tx.auditLog.create({ data: { centerId, actorUserId, action, entityType, entityId } });
  }
}

const studentInclude = {
  classEnrollments: { where: { deletedAt: null }, include: { class: true } },
  parents: { where: { deletedAt: null }, include: { parent: true } },
} satisfies Prisma.StudentInclude;

const studentDetailInclude = {
  classEnrollments: {
    where: { deletedAt: null },
    include: {
      class: {
        include: {
          teachers: { where: { deletedAt: null }, include: { teacher: true } },
          schedules: { where: { deletedAt: null }, include: { room: { select: { name: true } } } },
        },
      },
    },
  },
  parents: { where: { deletedAt: null }, include: { parent: true } },
  pickupRequests: {
    where: { deletedAt: null },
    orderBy: { requestedAt: 'desc' },
    take: 12,
    include: { requestedBy: true, classSession: { include: { class: true } } },
  },
} satisfies Prisma.StudentInclude;

const weekdayOrder = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

const scheduleInclude = {
  class: { include: { teachers: { where: { deletedAt: null }, include: { teacher: true } } } },
  room: { select: { name: true } },
} satisfies Prisma.ClassScheduleInclude;

const classInclude = {
  enrollments: { where: { deletedAt: null }, include: { student: true } },
  teachers: { where: { deletedAt: null }, include: { teacher: true } },
} satisfies Prisma.ClassInclude;

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === 'P2002';
}

function isRoomExclusion(error: unknown): boolean {
  const seen = new Set<unknown>();
  const visit = (value: unknown): boolean => {
    if (value == null || seen.has(value)) return false;
    if (typeof value === 'string') return value.includes('class_schedules_room_no_overlap') || value.includes('23P01');
    if (typeof value !== 'object') return false;
    seen.add(value);
    const record = value as { message?: unknown; code?: unknown; meta?: unknown; cause?: unknown };
    if (record.code === '23P01') return true;
    return visit(record.message) || visit(record.meta) || visit(record.cause);
  };
  return visit(error);
}

function presentRoom(row: {
  id: string;
  name: string;
  description: string | null;
  capacity: number | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  _count: { schedules: number };
}) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    capacity: row.capacity,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    scheduleCount: row._count.schedules,
  };
}

function presentStudent(student: Prisma.StudentGetPayload<{ include: typeof studentInclude }>) {
  return {
    id: student.id,
    firstName: student.firstName,
    lastName: student.lastName,
    status: student.status,
    dateOfBirth: student.dateOfBirth ? student.dateOfBirth.toISOString().slice(0, 10) : null,
    notes: student.notes,
    classes: student.classEnrollments.filter((enrollment) => !enrollment.class.deletedAt).map((enrollment) => ({
      enrollmentId: enrollment.id,
      id: enrollment.class.id,
      name: enrollment.class.name,
    })),
    parents: student.parents.map((link) => ({
      linkId: link.id,
      id: link.parentUserId,
      name: `${link.parent.firstName} ${link.parent.lastName}`,
      email: link.parent.email,
      phone: link.parent.phone,
      relationship: link.relationship,
      canRequestPickup: link.canRequestPickup,
    })),
  };
}

function presentStudentDetail(
  student: Prisma.StudentGetPayload<{ include: typeof studentDetailInclude }>,
  broad: boolean,
  memberships: { userId: string; status: string }[],
) {
  const statusByUser = new Map(memberships.map((membership) => [membership.userId, membership.status]));
  return {
    id: student.id,
    firstName: student.firstName,
    lastName: student.lastName,
    status: student.status,
    dateOfBirth: student.dateOfBirth ? student.dateOfBirth.toISOString().slice(0, 10) : null,
    notes: student.notes,
    createdAt: student.createdAt.toISOString(),
    classes: student.classEnrollments.filter((enrollment) => !enrollment.class.deletedAt).map((enrollment) => ({
      enrollmentId: enrollment.id,
      id: enrollment.class.id,
      name: enrollment.class.name,
      subject: enrollment.class.subject,
      enrolledAt: enrollment.createdAt.toISOString(),
      status: enrollment.class.status,
      room: enrollment.class.room,
      teachers: enrollment.class.teachers.map((assignment) => `${assignment.teacher.firstName} ${assignment.teacher.lastName}`),
      schedules: [...enrollment.class.schedules].sort((left, right) => (
        weekdayOrder.indexOf(left.weekday) - weekdayOrder.indexOf(right.weekday)
        || left.startTime.localeCompare(right.startTime)
        || left.effectiveFrom.toISOString().localeCompare(right.effectiveFrom.toISOString())
        || left.id.localeCompare(right.id)
      )).map((slot) => ({
        id: slot.id,
        weekday: slot.weekday,
        startTime: slot.startTime,
        endTime: slot.endTime,
        roomName: slot.room?.name ?? null,
        effectiveFrom: slot.effectiveFrom.toISOString().slice(0, 10),
        effectiveUntil: slot.effectiveUntil ? slot.effectiveUntil.toISOString().slice(0, 10) : null,
      })),
    })),
    parents: broad ? student.parents.map((link) => ({
      linkId: link.id,
      id: link.parentUserId,
      name: `${link.parent.firstName} ${link.parent.lastName}`,
      email: link.parent.email,
      phone: link.parent.phone,
      relationship: link.relationship,
      canRequestPickup: link.canRequestPickup,
      status: statusByUser.get(link.parentUserId) ?? null,
    })) : [],
    pickups: student.pickupRequests.map((request) => ({
      id: request.id,
      status: request.status,
      requestedAt: request.requestedAt.toISOString(),
      parentName: `${request.requestedBy.firstName} ${request.requestedBy.lastName}`,
      className: request.classSession.class.deletedAt ? null : request.classSession.class.name,
    })),
  };
}

function presentClass(course: Prisma.ClassGetPayload<{ include: typeof classInclude }>) {
  return {
    id: course.id,
    name: course.name,
    subject: course.subject,
    room: course.room,
    status: course.status,
    students: course.enrollments.filter((enrollment) => !enrollment.student.deletedAt).map((enrollment) => ({
      enrollmentId: enrollment.id,
      studentId: enrollment.studentId,
      name: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
    })),
    teachers: course.teachers.map((assignment) => ({
      assignmentId: assignment.id,
      teacherUserId: assignment.teacherUserId,
      name: `${assignment.teacher.firstName} ${assignment.teacher.lastName}`,
    })),
  };
}
