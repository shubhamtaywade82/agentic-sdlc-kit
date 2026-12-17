import { promises as fs } from 'node:fs';
import path from 'node:path';
import { canonicalizeJson, ensureKeyPair } from '@agentic-sdlc-kit/contracts';
import type { Command, CommandContext, CommandResult } from './types.js';

const USAGE = 'Usage: kit lock sign | verify-lock [--pubkey <path>] [--allow-unsigned]\n';

export const lockCommand: Command = {
  name: 'lock',
  summary: 'Sign and verify the project pack lock.',
  async run(ctx: CommandContext): Promise<CommandResult> {
    const [sub, ...rest] = ctx.argv;
    const root = await realRoot(ctx.cwd);
    if (sub === 'sign') return sign(ctx, root);
    if (sub === 'verify-lock') return verify(ctx, root, rest);
    ctx.stderr(USAGE);
    return { exitCode: 2, message: 'kit lock: expected sign or verify-lock' };
  },
};

async function realRoot(cwd: string): Promise<string> {
  return fs.realpath(cwd).catch(() => cwd);
}

async function sign(ctx: CommandContext, root: string): Promise<CommandResult> {
  const signerId = process.env['AGENTIC_SDLC_KIT_SIGNER_ID'];
  if (!signerId) {
    ctx.stderr('kit lock sign: AGENTIC_SDLC_KIT_SIGNER_ID is required\n');
    return { exitCode: 2, message: 'kit lock sign: missing signer id' };
  }
  const allowlist = process.env['AGENTIC_SDLC_KIT_SIGNER_ALLOWLIST'];
  if (allowlist && !allowlist.split(',').includes(signerId)) {
    ctx.stderr('kit lock sign: signer not in allowlist\n');
    return { exitCode: 2, message: 'kit lock sign: signer not allowed' };
  }
  const lockPath = path.join(root, '.ai-kit', 'packs.lock.json');
  let lock: unknown;
  try {
    lock = JSON.parse(await fs.readFile(lockPath, 'utf8'));
  } catch {
    ctx.stderr('kit lock sign: cannot read lock file\n');
    return { exitCode: 1, message: 'kit lock sign: lock not found' };
  }
  const canonical = canonicalizeJson(lock);
  const { privateKeyPath } = ensureKeyPair();
  const { createPrivateKey } = await import('node:crypto');
  const fsMod = await import('node:fs');
  const priv = createPrivateKey(fsMod.readFileSync(privateKeyPath, 'utf8'));
  const { signLock } = await import('@agentic-sdlc-kit/contracts');
  const sig = signLock(canonical, priv);
  const sigPath = lockPath + '.sig';
  await fs.writeFile(sigPath, sig.toString('base64'), 'utf8');
  ctx.stdout(`signed ${lockPath}\n`);
  return { exitCode: 0 };
}

async function verify(ctx: CommandContext, root: string, args: string[]): Promise<CommandResult> {
  const pubkeyPath = args.find((_a, i) => args[i-1] === '--pubkey');
  const allowUnsigned = args.includes('--allow-unsigned');
  if (!pubkeyPath) {
    ctx.stderr('kit verify-lock: --pubkey <path> required\n');
    return { exitCode: 2, message: 'kit verify-lock: missing pubkey' };
  }
  const lockPath = path.join(root, '.ai-kit', 'packs.lock.json');
  const sigPath = lockPath + '.sig';
  let lock: unknown;
  try {
    lock = JSON.parse(await fs.readFile(lockPath, 'utf8'));
  } catch {
    ctx.stderr('kit verify-lock: cannot read lock file\n');
    return { exitCode: 1, message: 'kit verify-lock: lock not found' };
  }
  const canonical = canonicalizeJson(lock);
  let sig: Buffer | null = null;
  try {
    sig = Buffer.from(await fs.readFile(sigPath, 'utf8'), 'base64');
  } catch {
    sig = null;
  }
  if (!sig) {
    if (allowUnsigned) {
      ctx.stdout(JSON.stringify({ valid: true, reason: 'unsigned-but-allowed', unsigned: true }) + '\n');
      return { exitCode: 3, message: 'unsigned but allowed' };
    }
    ctx.stderr('kit verify-lock: no signature found\n');
    return { exitCode: 1, message: 'kit verify-lock: unsigned' };
  }
  const { createPublicKey } = await import('node:crypto');
  const fsMod = await import('node:fs');
  const pub = createPublicKey(fsMod.readFileSync(pubkeyPath, 'utf8'));
  const { verifyLock } = await import('@agentic-sdlc-kit/contracts');
  const valid = verifyLock(canonical, sig, pub);
  if (valid) {
    ctx.stdout(JSON.stringify({ valid: true, reason: 'valid' }) + '\n');
    return { exitCode: 0 };
  }
  ctx.stderr('kit verify-lock: invalid signature\n');
  return { exitCode: 1, message: 'kit verify-lock: invalid' };
}
