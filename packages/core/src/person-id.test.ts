import { describe, expect, it } from 'vitest';
import { InvalidPersonIdError, isPersonId, parsePersonId } from './person-id.js';

describe('parsePersonId', () => {
  it('splits an address into handle and server', () => {
    expect(parsePersonId('ravi@sharma-home.example')).toEqual({
      handle: 'ravi',
      server: 'sharma-home.example',
      id: 'ravi@sharma-home.example',
    });
  });

  it('normalises case and surrounding whitespace', () => {
    expect(parsePersonId('  Ravi@Sharma-Home.Example ').id).toBe('ravi@sharma-home.example');
  });

  it('accepts a local server with a port', () => {
    expect(parsePersonId('mom@localhost:8080').server).toBe('localhost:8080');
  });

  it.each([
    '',
    'ravi',
    '@sharma-home.example',
    'ravi@',
    'ra vi@sharma-home.example',
    '.ravi@sharma-home.example',
    'ravi@-sharma.example',
    'ravi@sharma..example',
  ])('rejects %j', (input) => {
    expect(() => parsePersonId(input)).toThrow(InvalidPersonIdError);
  });
});

describe('isPersonId', () => {
  it('answers without throwing', () => {
    expect(isPersonId('priya@friends.example')).toBe(true);
    expect(isPersonId('priya')).toBe(false);
  });
});
