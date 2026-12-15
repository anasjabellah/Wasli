import { describe, expect, it } from 'vitest';
import { assignmentText, staffMembers, staffStatusLabel, teacherCensus, visibleStaff } from './staff-directory';

const teacher = {
  id: 'teacher-1',
  firstName: 'Nadia',
  lastName: 'Alaoui',
  email: 'nadia@example.com',
  phone: '0600000000',
  status: 'INVITED',
  classes: [{ assignmentId: 'a1', classId: 'class-1', name: 'Math Vilons' }],
};

const reception = {
  id: 'reception-1',
  firstName: 'Imane',
  lastName: 'Tazi',
  email: 'imane@example.com',
  phone: null,
  status: 'ACTIVE',
};

describe('staff directory', () => {
  it('keeps teachers and reception staff as separate members of one list', () => {
    const rows = staffMembers([teacher], [reception, { ...reception, id: 'teacher-1', firstName: 'Nadia', lastName: 'Alaoui' }]);
    expect(rows.map((row) => row.key)).toEqual(['RECEPTION:teacher-1', 'TEACHER:teacher-1', 'RECEPTION:reception-1']);
    expect(rows.find((row) => row.kind === 'RECEPTION' && row.id === 'teacher-1')?.classes).toEqual([]);
  });

  it('filters by role, status and contact without dropping the other role', () => {
    const rows = staffMembers([teacher, { ...teacher, id: 'teacher-2', status: 'ACTIVE', lastName: 'Bennani' }], [reception]);
    expect(visibleStaff(rows, { query: '', status: '', kind: 'RECEPTION' }).map((row) => row.id)).toEqual(['reception-1']);
    expect(visibleStaff(rows, { query: 'nadia@', status: 'INVITED', kind: '' }).map((row) => row.kind)).toEqual(['TEACHER']);
    expect(visibleStaff(rows, { query: '0600', status: '', kind: 'TEACHER' })).toHaveLength(2);
  });

  it('shows class subjects for teachers and reception duty for reception staff', () => {
    const [first, second] = staffMembers([teacher], [reception]);
    const subjects = new Map([['class-1', 'Math']]);
    expect(assignmentText(first!, (id) => subjects.get(id), { reception: 'Accueil', empty: 'Aucune classe affectée.', separator: ', ' })).toBe('Math Vilons · Math');
    expect(assignmentText(second!, () => 'Ignored', { reception: 'Accueil', empty: 'Aucune classe affectée.', separator: ', ' })).toBe('Accueil');
    expect(assignmentText({ ...first!, classes: [{ assignmentId: 'a2', classId: 'class-2', name: 'Arabic' }] }, () => 'Arabic', { reception: 'Accueil', empty: 'Aucune', separator: ', ' })).toBe('Arabic');
  });

  it('counts teacher memberships without treating reception as teachers', () => {
    expect(teacherCensus([
      teacher,
      { ...teacher, id: 'teacher-2', status: 'ACTIVE', classes: [] },
      { ...teacher, id: 'teacher-3', status: 'INACTIVE', classes: [{ assignmentId: 'a2', classId: 'class-2', name: 'Arabic' }] },
    ])).toEqual({ total: 3, active: 1, inactive: 1, assigned: 2 });
  });

  it('labels an invited membership as pending acceptance', () => {
    const labels = { active: 'Actif', inactive: 'Inactif', invited: 'Invitation en attente' };
    expect(staffStatusLabel('ACTIVE', labels)).toBe('Actif');
    expect(staffStatusLabel('INACTIVE', labels)).toBe('Inactif');
    expect(staffStatusLabel('INVITED', labels)).toBe('Invitation en attente');
    expect(staffStatusLabel('EXPIRED', labels)).toBe('EXPIRED');
  });
});
