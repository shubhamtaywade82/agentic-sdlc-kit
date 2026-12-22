import { describe, expect, it } from 'vitest';
import { renderToString } from '@nemesis-oss/termina-core';
import { Select } from '@nemesis-oss/termina-ui';

describe('prompt building blocks', () => {
  it('should render options plus the skip choice', () => {
    const output = renderToString(
      <Select options={[{ label: 'web', value: 'web' }, { label: '(skip)', value: '' }]} />,
    );
    expect(output).toContain('web');
    expect(output).toContain('(skip)');
  });
});
