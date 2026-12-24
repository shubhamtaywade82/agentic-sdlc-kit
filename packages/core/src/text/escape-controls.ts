// packages/core/src/text/escape-controls.ts
//
// Text that may hold another file's strings is spelled out before it reaches a terminal or an
// agent: a raw control or format character can start a line of its own or hide the text around it.

const CONTROL_OR_FORMAT = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
// C0 is left out: JSON.stringify already spells it out, and the newlines it writes between fields must stay raw.
const RAW_IN_JSON = /[\u007f-\u009f\p{Cf}\p{Zl}\p{Zp}]/gu;

/** Spells every control, format and line-separator character out as \uXXXX. */
export function escapeControls(text: string): string {
  return text.replace(CONTROL_OR_FORMAT, spellOut);
}

/** Spells out the raw characters left in serialised JSON; its structure and decoded values are unchanged. */
export function escapeJsonFormatting(json: string): string {
  return json.replace(RAW_IN_JSON, spellOut);
}

// One escape per UTF-16 code unit: an astral character becomes a surrogate pair, which is unambiguous and valid JSON.
function spellOut(char: string): string {
  return char
    .split('')
    .map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)
    .join('');
}
