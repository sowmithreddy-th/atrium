import { describe, expect, it } from 'vitest';
import {
  HANDLE_RESERVED,
  HANDLE_RULES,
  handleProblem,
  InvalidPersonIdError,
  isPersonId,
  isStandIn,
  newStandInHandle,
  parsePersonId,
} from './person-id.js';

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

describe('handleProblem: a username being chosen', () => {
  it.each(['priya', 'priya.k', 'priya_k', 'p.r.i', 'Priya', 'a', 'a'.repeat(30)])(
    'takes %j',
    (handle) => {
      expect(handleProblem(handle)).toBeUndefined();
    },
  );

  it.each([
    'priya-k',
    'priya..k',
    'priya._k',
    'priya__k',
    '.priya',
    'priya.',
    'pri ya',
    'a'.repeat(31),
    '',
  ])('refuses %j with the rules', (handle) => {
    expect(handleProblem(handle)).toBe(HANDLE_RULES);
  });

  it('keeps names for the service', () => {
    expect(handleProblem('admin')).toBe(HANDLE_RESERVED);
    expect(handleProblem('Support')).toBe(HANDLE_RESERVED);
    expect(handleProblem('mom')).toBeUndefined();
  });

  it('keeps an invitation’s stand-in usernames for invitations', () => {
    const standIn = newStandInHandle();
    expect(standIn).toMatch(/^invited\.[a-z2-9]{8}$/);
    expect(isStandIn(standIn)).toBe(true);
    expect(isStandIn(`${standIn}@smith`)).toBe(true);
    expect(isStandIn('priya')).toBe(false);
    expect(handleProblem(standIn)).toBe(HANDLE_RESERVED);
    expect(handleProblem('invited')).toBeUndefined();
  });

  it('never stops an address chosen before the rule from being read', () => {
    expect(parsePersonId('priya..k@home.example').id).toBe('priya..k@home.example');
    expect(parsePersonId('mary-jane@home.example').id).toBe('mary-jane@home.example');
  });
});
