import { describe, expect, it } from 'vitest';
import { floorRandom, formatRunCode, parseRunCode, runLink } from '../RunCode';

describe('Run codes', () => {
  it.each([0, 1, 0x00ab00cd, 0x80000000, 0xffffffff])('round-trips seed %i', seed => {
    const code = formatRunCode(seed);
    expect(code).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(parseRunCode(code)).toBe(seed);
    expect(parseRunCode(' ' + code.toLowerCase().replace('-', '') + ' ')).toBe(seed);
  });

  it.each([null, '', 'ABC', '123456789', '1234----5678', 'ZZZZ-1234', '01234567x', '0x123456'])(
    'rejects malformed codes like %s',
    input => expect(parseRunCode(input)).toBeNull()
  );

  it('links to the current game path without unrelated query or hash data', () => {
    expect(runLink('https://example.org/tac-force/?foo=bar#debug', 0xabc123))
      .toBe('https://example.org/tac-force/?run=00AB-C123');
  });

  it('keeps levels and streams independent', () => {
    const sample = (floor: number, stream: number) => Array.from({ length: 20 }, floorRandom(0, floor, stream));
    expect(sample(1, 0)).toEqual(sample(1, 0));
    expect(sample(1, 0)).not.toEqual(sample(2, 0));
    expect(sample(1, 0)).not.toEqual(sample(1, 1));
    expect(sample(1, 0).every(value => value >= 0 && value < 1)).toBe(true);
  });
});
