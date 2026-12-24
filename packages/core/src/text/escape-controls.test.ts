// packages/core/src/text/escape-controls.test.ts
//
// Each escape must decode back to exactly the character it spells, so a JSON parser recovers the
// original text. Typed backslash sequences in the input stay as they are, so an escape in the
// output does not prove that a control character was there.
import { describe, expect, it } from 'vitest';
import { escapeControls, escapeJsonFormatting } from './escape-controls.js';

describe('escapeControls', () => {
  it('spells out C0, C1, format and line-separator characters as \\uXXXX', () => {
    expect(escapeControls('a\u0007b\u0085c\u202ed\u2028e\ufeff')).toBe(
      'a\\u0007b\\u0085c\\u202ed\\u2028e\\ufeff',
    );
  });

  it('leaves printable text, accents and emoji unchanged', () => {
    expect(escapeControls('café — ok 😀')).toBe('café — ok 😀');
  });

  it('spells an astral format character as a UTF-16 surrogate pair', () => {
    expect(escapeControls('\u{E0001}')).toBe('\\udb40\\udc01');
  });

  it('decodes back to the original text when read as a JSON string', () => {
    const text = 'x\u{E0001}\u202e\u0000';
    expect(JSON.parse(`"${escapeControls(text)}"`)).toBe(text);
  });
});

describe('escapeJsonFormatting', () => {
  it('escapes raw format characters in JSON strings and keeps structure and decoded values', () => {
    const value = { note: 'a\u007fb\u202ec\u2028d\u0085e\u{E0001}', count: 1 };
    const json = escapeJsonFormatting(JSON.stringify(value, null, 2));
    for (const raw of ['\u007f', '\u0085', '\u202e', '\u2028', '\u{E0001}']) {
      expect(json).not.toContain(raw);
    }
    expect(json.startsWith('{\n  "')).toBe(true);
    expect(json).toContain('\\u202e');
    expect(JSON.parse(json)).toEqual(value);
  });
});
