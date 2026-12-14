// packages/cli/src/commands/install/args.ts
// Reading the install flags. Parsing has no side effects; the refusals are decided in install.ts.

export interface InstallArgs {
  readonly isJson: boolean;
  readonly isDryRun: boolean;
  readonly stackName: string | undefined;
  readonly installProfile: string | undefined;
  /** True when `--dir` appears at all, even without a value. */
  readonly dirGiven: boolean;
  readonly dirArg: string | undefined;
}

/** A flag's value is the argument right after it, as before. */
export function parseInstallArgs(argv: readonly string[]): InstallArgs {
  const stackIdx = argv.indexOf('--stack');
  const profileIdx = argv.indexOf('--profile');
  const dirIdx = argv.indexOf('--dir');
  return {
    isJson: argv.includes('--json'),
    isDryRun: argv.includes('--dry-run'),
    stackName: stackIdx !== -1 ? argv[stackIdx + 1] : undefined,
    installProfile: profileIdx !== -1 ? argv[profileIdx + 1] : 'full-sdlc',
    dirGiven: dirIdx !== -1,
    dirArg: dirIdx !== -1 ? argv[dirIdx + 1] : undefined,
  };
}
