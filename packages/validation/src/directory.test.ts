import { describe, expect, it } from 'vitest';
import { classWriteSchema, parentUpdateSchema, scheduleWriteSchema, studentWriteSchema, teacherUpdateSchema } from './directory.js';

describe('directory validation', () => {
  it('rejects a student without a name', () => {
    expect(studentWriteSchema.safeParse({ firstName: ' ', lastName: 'Bennani' }).success).toBe(false);
    expect(studentWriteSchema.safeParse({ firstName: 'Amina', lastName: '   ' }).success).toBe(false);
    expect(studentWriteSchema.safeParse({ firstName: 'A'.repeat(81), lastName: 'Bennani' }).success).toBe(false);
  });

  it('accepts Arabic, French and Moroccan names and trims them', () => {
    const parsed = studentWriteSchema.safeParse({
      firstName: '  أمينة  ',
      lastName: "El-Alaoui O'Connor",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.firstName).toBe('أمينة');
      expect(parsed.data.lastName).toBe("El-Alaoui O'Connor");
    }
    expect(studentWriteSchema.safeParse({ firstName: 'Jean-Luc', lastName: 'Bennani' }).success).toBe(true);
  });

  it('rejects an impossible or future birth date', () => {
    expect(studentWriteSchema.safeParse({ firstName: 'Amina', lastName: 'Bennani', dateOfBirth: '2014-02-31' }).success).toBe(false);
    expect(studentWriteSchema.safeParse({ firstName: 'Amina', lastName: 'Bennani', dateOfBirth: '2999-01-01' }).success).toBe(false);
    expect(studentWriteSchema.safeParse({ firstName: 'Amina', lastName: 'Bennani', dateOfBirth: '2014-03-02' }).success).toBe(true);
    expect(studentWriteSchema.safeParse({ firstName: 'Amina', lastName: 'Bennani', dateOfBirth: null }).success).toBe(true);
  });

  it('accepts a known academic level and rejects an unsupported one', () => {
    const named = { firstName: 'Amina', lastName: 'Bennani' };
    expect(studentWriteSchema.safeParse(named).success).toBe(true);
    const empty = studentWriteSchema.safeParse({ ...named, academicLevel: null });
    expect(empty.success).toBe(true);
    if (empty.success) expect(empty.data.academicLevel).toBeNull();
    const parsed = studentWriteSchema.safeParse({ ...named, academicLevel: 'PRIMARY_4' });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.academicLevel).toBe('PRIMARY_4');
    expect(studentWriteSchema.safeParse({ ...named, academicLevel: 'PRIMARY_7' }).success).toBe(false);
    expect(studentWriteSchema.safeParse({ ...named, academicLevel: 'الأولى ابتدائي' }).success).toBe(false);
    expect(studentWriteSchema.safeParse({ ...named, academicLevel: '1re année primaire' }).success).toBe(false);
  });

  it('accepts a student with no class or with several classes', () => {
    expect(studentWriteSchema.safeParse({ firstName: 'Amina', lastName: 'Bennani' }).success).toBe(true);
    expect(studentWriteSchema.safeParse({ firstName: 'Amina', lastName: 'Bennani', classIds: [] }).success).toBe(true);
    const parsed = studentWriteSchema.safeParse({
      firstName: 'Amina',
      lastName: 'Bennani',
      classIds: ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'],
    });
    expect(parsed.success).toBe(true);
    expect(studentWriteSchema.safeParse({ firstName: 'Amina', lastName: 'Bennani', classIds: ['not-a-class'] }).success).toBe(false);
  });

  it('rejects email and password on parent and teacher updates', () => {
    const parent = { firstName: 'Nadia', lastName: 'Bennani', phone: '+212600000111' };
    expect(parentUpdateSchema.safeParse(parent).success).toBe(true);
    expect(parentUpdateSchema.safeParse({ ...parent, email: 'nadia@example.com' }).success).toBe(false);
    expect(parentUpdateSchema.safeParse({ ...parent, password: 'Correct-horse-1' }).success).toBe(false);
    const teacher = { ...parent, status: 'INACTIVE' };
    expect(teacherUpdateSchema.safeParse(teacher).success).toBe(true);
    expect(teacherUpdateSchema.safeParse({ firstName: 'Nadia', lastName: 'Bennani' }).success).toBe(true);
    expect(teacherUpdateSchema.safeParse({ ...teacher, email: 'karim@example.com' }).success).toBe(false);
    expect(teacherUpdateSchema.safeParse({ ...teacher, password: 'Correct-horse-1' }).success).toBe(false);
  });

  it('accepts a class name and subject without a free-text room', () => {
    const parsed = classWriteSchema.safeParse({ name: 'Maths', subject: 'Mathématiques', room: 'Salle 2' });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toEqual({ name: 'Maths', subject: 'Mathématiques' });
    expect(classWriteSchema.safeParse({ name: 'Arabe' }).success).toBe(true);
  });

  it('rejects a schedule that ends before it starts', () => {
    const result = scheduleWriteSchema.safeParse({
      classId: '11111111-1111-4111-8111-111111111111',
      roomId: '22222222-2222-4222-8222-222222222222',
      weekday: 'MONDAY',
      startTime: '18:00',
      endTime: '17:00',
      effectiveFrom: '2026-11-10',
    });
    expect(result.success).toBe(false);
  });
});
