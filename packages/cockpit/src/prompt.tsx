import { useState } from 'react';
import { Box, render, Text } from '@nemesis-oss/termina-core';
import { Select, TextInput } from '@nemesis-oss/termina-ui';

const SKIP_VALUE = '';

function Ask({ options, onAnswer }: { options: readonly string[]; onAnswer: (value: string) => void }) {
  const [done, setDone] = useState(false);
  const finish = (value: string) => {
    setDone(true);
    onAnswer(value.trim());
  };
  if (options.length === 0) return <TextInput placeholder="answer (empty to skip)" isDisabled={done} onSubmit={finish} />;
  const choices = [...options.map((option) => ({ label: option, value: option })), { label: '(skip)', value: SKIP_VALUE }];
  return (
    <Box flexDirection="column">
      <Select options={choices} isDisabled={done} onChange={finish} />
      <Text dimColor>↑↓ choose · enter confirm</Text>
    </Box>
  );
}

/** Asks one question; resolves the trimmed answer ('' when skipped). Caller must ensure a TTY. */
export function askAnswer(options: readonly string[]): Promise<string> {
  return new Promise((resolve) => {
    const app = render(
      <Ask
        options={options}
        onAnswer={(value) => {
          app.unmount();
          resolve(value);
        }}
      />,
    );
  });
}
