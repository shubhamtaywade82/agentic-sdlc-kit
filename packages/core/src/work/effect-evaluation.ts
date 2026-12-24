// Subprocess, network and credential effect evaluation (D3-POL-03).
//
// Pure. A command being named `test`, `build` or `lint` does not make it safe:
// the evaluator reports what it can establish and asks for approval where a
// fact (destination, credential class, shell metacharacter) cannot be bounded.

export type EffectVerdict = 'allowed' | 'denied' | 'approval_required';

export interface ExecutionEffectEvaluation {
  readonly subprocess: EffectVerdict;
  readonly network: EffectVerdict;
  readonly credentials: EffectVerdict;
  readonly verdict: 'ALLOW' | 'ASK' | 'DENY';
  readonly reasons: readonly string[];
}

export interface ExecutionEffectInput {
  readonly execution?: {
    readonly command?: readonly string[];
    readonly env?: readonly string[];
    readonly workingDirectory?: string;
  };
  readonly access?: {
    readonly subprocess?: boolean;
    readonly networkDestinations?: readonly string[];
    readonly credentialClasses?: readonly string[];
    readonly allowedNetworkDestinations?: readonly string[];
    readonly allowedCredentialClasses?: readonly string[];
  };
}

const SHELL_META = /[;&|`$(){}<>]/;

export function evaluateExecutionEffects(input: ExecutionEffectInput): ExecutionEffectEvaluation {
  const reasons: string[] = [];
  const command = input.execution?.command ?? [];
  const access = input.access ?? {};

  let subprocess: EffectVerdict = 'allowed';
  if (command.length > 0 && access.subprocess !== true) {
    subprocess = 'denied';
    reasons.push('subprocess execution is not permitted');
  } else if (
    command.some((part) => SHELL_META.test(part)) ||
    (/(^|\/)(sh|bash|zsh)$/.test(command[0] ?? '') && command.includes('-c'))
  ) {
    subprocess = 'denied';
    reasons.push('command invokes a shell or contains shell metacharacters');
  }

  let network: EffectVerdict = 'allowed';
  const destinations = access.networkDestinations ?? [];
  const allowedNetwork = access.allowedNetworkDestinations ?? [];
  if (destinations.length > 0) {
    const unknown = destinations.filter((destination) => !allowedNetwork.includes(destination));
    if (unknown.length > 0) {
      network = 'approval_required';
      reasons.push(`network destinations require approval: ${unknown.join(', ')}`);
    }
  }

  let credentials: EffectVerdict = 'allowed';
  const classes = access.credentialClasses ?? [];
  const allowedCredentials = access.allowedCredentialClasses ?? [];
  if (classes.length > 0) {
    const unknown = classes.filter((credentialClass) => !allowedCredentials.includes(credentialClass));
    if (unknown.length > 0) {
      credentials = 'approval_required';
      reasons.push(`credential classes require approval: ${unknown.join(', ')}`);
    }
  }

  const verdict =
    (subprocess as EffectVerdict) === 'denied' ||
    (network as EffectVerdict) === 'denied' ||
    (credentials as EffectVerdict) === 'denied'
      ? 'DENY'
      : (subprocess as EffectVerdict) === 'approval_required' ||
          (network as EffectVerdict) === 'approval_required' ||
          (credentials as EffectVerdict) === 'approval_required'
        ? 'ASK'
        : 'ALLOW';

  return { subprocess, network, credentials, verdict, reasons };
}
