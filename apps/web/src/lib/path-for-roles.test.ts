import { describe, expect, it } from 'vitest';
import { pathForRoles } from './api';

describe('role routing', () => {
  it('sends each known role to its own destination and unknown roles to login', () => {
    expect(pathForRoles(['PLATFORM_ADMIN'])).toBe('/platform/centers');
    expect(pathForRoles(['CENTER_ADMIN'])).toBe('/app');
    expect(pathForRoles(['TEACHER'])).toBe('/app/pickups');
    expect(pathForRoles(['RECEPTION'])).toBe('/app/pickups');
    expect(pathForRoles(['PARENT'])).toBe('/parent');
    expect(pathForRoles([])).toBe('/login');
    expect(pathForRoles(['UNKNOWN'])).toBe('/login');
    expect(pathForRoles(['CENTER_ADMIN', 'PARENT'])).toBe('/app');
  });
});
