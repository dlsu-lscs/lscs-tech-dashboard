import { describe, expect, test } from 'vitest';
import { parseMembers } from './parseMembers';

describe('parseMembers', () => {
  test('reads names, emails and optional GitHub usernames, and skips blank lines', () => {
    expect(
      parseMembers(' Ari Mendoza, ari@dlsu.edu.ph, @ari-gh \n\nBo Lim,bo@dlsu.edu.ph\n'),
    ).toEqual([
      { name: 'Ari Mendoza', email: 'ari@dlsu.edu.ph', githubLogin: 'ari-gh' },
      { name: 'Bo Lim', email: 'bo@dlsu.edu.ph', githubLogin: '' },
    ]);
  });

  test('names the line that is wrong', () => {
    expect(() => parseMembers('Ari, ari@dlsu.edu.ph\nBo Lim')).toThrow('Line 2');
    expect(() => parseMembers('Ari, ari@dlsu.edu.ph, a, extra')).toThrow('Line 1');
  });
});
