// JCS-inspired canonicalization (RFC 8785): sorted keys, no whitespace.
// Numbers use JSON.stringify shortest form; strings escaped per JSON.

export function canonicalizeJson(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Non-finite number not allowed');
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalizeJson).join(',') + ']';
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalizeJson((value as Record<string, unknown>)[k])).join(',') + '}';
  }
  throw new Error('Unsupported value type');
}
