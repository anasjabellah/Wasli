import { z } from 'zod';
import { ACADEMIC_LEVELS } from './academic-level.js';

const personName = z.string().trim().min(1, 'Nom requis.').max(80);
const email = z
  .string()
  .trim()
  .max(160)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Adresse e-mail invalide.')
  .transform((value) => value.toLowerCase());
const phone = z
  .string()
  .trim()
  .min(8, 'Numéro trop court.')
  .max(30)
  .regex(/^[\d\s()+-]+$/, 'Numéro de téléphone invalide.');
const notes = z.string().trim().max(500);
const day = z.string().refine(realDay, 'Date invalide.');
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure invalide.');
const weekday = z.enum(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']);

export const studentWriteSchema = z.object({
  firstName: personName,
  lastName: personName,
  dateOfBirth: day
    .nullable()
    .optional()
    .refine((value) => value == null || value <= todayIso(), 'La date ne peut pas être dans le futur.'),
  academicLevel: z.enum(ACADEMIC_LEVELS).nullable().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  notes: notes.nullable().optional(),
  classId: z.string().uuid().nullable().optional(),
  classIds: z.array(z.string().uuid()).max(40).optional(),
});

export const parentWriteSchema = z.object({
  firstName: personName,
  lastName: personName,
  email,
  phone: phone.nullable().optional(),
  password: z.string().min(8, '8 caractères minimum.').max(128).optional(),
});

export const parentLinkSchema = z.object({
  parentUserId: z.string().uuid(),
  studentId: z.string().uuid(),
  relationship: z.enum(['MOTHER', 'FATHER', 'GUARDIAN', 'OTHER']),
  canRequestPickup: z.boolean().optional(),
});

export const teacherWriteSchema = z.object({
  firstName: personName,
  lastName: personName,
  email,
  phone: phone.nullable().optional(),
  password: z.string().min(8, '8 caractères minimum.').max(128).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

const lockedCredential = z.any().optional().superRefine((value, ctx) => {
  if (value !== undefined) {
    ctx.addIssue({ code: 'custom', message: 'Ce champ ne peut pas être modifié.' });
  }
});

const lockedInvitationEmail = z.any().optional().superRefine((value, ctx) => {
  if (value !== undefined) {
    ctx.addIssue({ code: 'custom', message: 'INVITATION_EMAIL_LOCKED' });
  }
});

export const parentUpdateSchema = z.object({
  firstName: personName,
  lastName: personName,
  phone: phone.nullable().optional(),
  email: lockedInvitationEmail,
  password: lockedCredential,
}).strict();

export const teacherUpdateSchema = z.object({
  firstName: personName,
  lastName: personName,
  phone: phone.nullable().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  email: lockedInvitationEmail,
  password: lockedCredential,
}).strict();

export const classWriteSchema = z.object({
  name: z.string().trim().min(1, 'Nom requis.').max(80),
  subject: z.string().trim().max(80).nullable().optional(),
});

export const teacherAssignmentSchema = z.object({
  classId: z.string().uuid(),
  teacherUserId: z.string().uuid(),
});

export const enrollmentSchema = z.object({
  classId: z.string().uuid(),
  studentId: z.string().uuid(),
});

export const roomWriteSchema = z.object({
  name: z.string().trim().min(1, 'Nom requis.').max(80),
  description: z.string().trim().max(500).nullable().optional(),
  capacity: z.number().int().positive().max(10000).nullable().optional(),
});

export const roomUpdateSchema = roomWriteSchema.extend({
  isActive: z.boolean(),
});

export const scheduleWriteSchema = z
  .object({
    classId: z.string().uuid(),
    roomId: z.string().uuid(),
    weekday,
    startTime: clock,
    endTime: clock,
    effectiveFrom: day,
    effectiveUntil: day.nullable().optional(),
  })
  .refine((value) => value.startTime < value.endTime, {
    path: ['endTime'],
    message: 'L’heure de fin doit être après l’heure de début.',
  })
  .refine((value) => !value.effectiveUntil || value.effectiveUntil >= value.effectiveFrom, {
    path: ['effectiveUntil'],
    message: 'La date de fin doit être après la date de début.',
  });

export type StudentWrite = z.infer<typeof studentWriteSchema>;
export type ParentWrite = z.infer<typeof parentWriteSchema>;
export type ParentUpdate = z.infer<typeof parentUpdateSchema>;
export type ParentLinkWrite = z.infer<typeof parentLinkSchema>;
export type TeacherWrite = z.infer<typeof teacherWriteSchema>;
export type TeacherUpdate = z.infer<typeof teacherUpdateSchema>;
export type ClassWrite = z.infer<typeof classWriteSchema>;
export type TeacherAssignment = z.infer<typeof teacherAssignmentSchema>;
export type EnrollmentWrite = z.infer<typeof enrollmentSchema>;
export type RoomWrite = z.infer<typeof roomWriteSchema>;
export type RoomUpdate = z.infer<typeof roomUpdateSchema>;
export type ScheduleWrite = z.infer<typeof scheduleWriteSchema>;

function realDay(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const dayOfMonth = Number(match[3]);
  const date = new Date(year, month - 1, dayOfMonth);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === dayOfMonth;
}

function todayIso(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const dayOfMonth = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${dayOfMonth}`;
}
