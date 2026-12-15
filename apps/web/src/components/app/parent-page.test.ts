import { describe, expect, it } from 'vitest';
import { parentCensus, parentChildOptions, parentDirectoryRows, parentMatchesQuery, parentSearchItems, parentSearchPath, parentSearchWaiting, type ParentRow } from './parent-page';

const amina: ParentRow = {
  id: 'p1',
  firstName: 'Amina',
  lastName: 'Alaoui',
  email: 'amina@example.com',
  phone: '+212 611-000111',
  status: 'ACTIVE',
  children: [
    { studentId: 's1', studentName: 'Anas Alaoui' },
    { studentId: 's2', studentName: 'Nour Alaoui' },
  ],
};
const invited: ParentRow = {
  id: 'p2',
  firstName: 'Youssef',
  lastName: 'Bennani',
  email: 'youssef@example.com',
  phone: null,
  status: 'INVITED',
  children: [],
};
const inactive: ParentRow = {
  id: 'p3',
  firstName: 'Salma',
  lastName: 'Idrissi',
  email: 'salma@example.com',
  phone: '0611222333',
  status: 'INACTIVE',
  children: [{ studentId: 's3', studentName: 'Lina Idrissi' }],
};

describe('parent directory', () => {
  it('counts the parents the directory returned, including invited accounts only in the total', () => {
    expect(parentCensus([amina, invited, inactive])).toEqual({ total: 3, active: 1, inactive: 1, unlinked: 1, links: 3 });
  });

  it('matches a parent by name, email, or phone without dropping the other fields', () => {
    expect(parentMatchesQuery(amina, '')).toBe(true);
    expect(parentMatchesQuery(amina, 'alaoui')).toBe(true);
    expect(parentMatchesQuery(amina, 'Amina Alaoui')).toBe(true);
    expect(parentMatchesQuery(amina, 'AMINA@example.com')).toBe(true);
    expect(parentMatchesQuery(amina, '611 000')).toBe(true);
    expect(parentMatchesQuery(invited, '0611')).toBe(false);
  });

  it('keeps every linked child when filtering and does not duplicate a parent found by both sources', () => {
    const outside: ParentRow = { ...amina, id: 'p4', firstName: 'Karim', email: 'karim@example.com', children: [{ studentId: 's9', studentName: 'Adam Karim' }] };
    const rows = parentDirectoryRows([amina, invited, inactive], [outside, amina], 'karim', '', '');
    expect(rows.map((parent) => parent.id)).toEqual(['p4']);
    expect(parentDirectoryRows([amina, invited], [], '', 'ACTIVE', 's2')).toEqual([amina]);
    expect(parentDirectoryRows([amina, invited, inactive], [], '0611', 'INACTIVE', '')).toEqual([inactive]);
    expect(parentDirectoryRows([amina], [amina], 'amina', '', '')).toEqual([amina]);
  });

  it('uses a searched response only after it matches the query on screen', () => {
    const path = parentSearchPath('Alaoui');
    expect(parentSearchItems([amina], path, 'Alaoui', 'Alaoui')).toEqual([amina]);
    expect(parentSearchItems([amina], path, 'Ala', 'Alaoui')).toEqual([]);
    expect(parentSearchItems([amina], parentSearchPath('Ala'), 'Alaoui', 'Alaoui')).toEqual([]);
    expect(parentSearchItems([amina], path, '  ', 'Alaoui')).toEqual([]);
    expect(parentSearchWaiting('Ala', 'Alaoui', path, false, false)).toBe(true);
    expect(parentSearchWaiting('Alaoui', 'Alaoui', path, false, true)).toBe(true);
    expect(parentSearchWaiting('Alaoui', 'Alaoui', path, false, false)).toBe(false);
    expect(parentSearchWaiting('Alaoui', 'Alaoui', null, true, false)).toBe(false);
    expect(parentSearchWaiting('', '', null, false, false)).toBe(false);
  });

  it('offers each linked child once, then any student who is not already linked', () => {
    expect(parentChildOptions(
      [{ id: 's1', firstName: 'Anas', lastName: 'Alaoui' }, { id: 's4', firstName: 'Adam', lastName: 'Zeroual' }],
      [amina],
      'fr',
    )).toEqual([
      { id: 's4', name: 'Adam Zeroual', detail: '' },
      { id: 's1', name: 'Anas Alaoui', detail: '' },
      { id: 's2', name: 'Nour Alaoui', detail: '' },
    ]);
    expect(parentChildOptions(
      [{ id: 's4', firstName: 'Adam', lastName: 'Zeroual', classes: [{ name: 'CE2' }, { name: 'Arabe' }] }],
      [],
      'fr',
    )).toEqual([{ id: 's4', name: 'Adam Zeroual', detail: 'CE2, Arabe' }]);
  });
});
