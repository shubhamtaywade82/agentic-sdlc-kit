// packages/cli/src/application/dispatcher.ts
//
// Resolves the first non-flag argument to a registered command and runs it.
// Handles --help, --version, and unknown commands.

import { makeHelpCommand } from '../commands/help.js';
import { versionCommand } from '../commands/version.js';
import { doctorCommand } from '../commands/doctor.js';
import { quickCheckCommand } from '../commands/quick-check.js';
import { stopGateCommand } from '../commands/stop-gate.js';
import { acceptChangesCommand } from '../commands/accept-changes.js';
import { stateRootCommand } from '../commands/state-root.js';
import { tddGateCommand } from '../commands/tdd-gate.js';
import { inspectCommand } from '../commands/inspect.js';
import { initCommand } from '../commands/init.js';
import { modProfileCommand } from '../commands/mod-profile.js';
import { configCommand } from '../commands/config.js';
import { bootstrapCommand } from '../commands/bootstrap.js';
import { validateSpecCommand } from '../commands/validate-spec.js';
import { elicitCommand } from '../commands/elicit.js';
import { validatePlanCommand } from '../commands/validate-plan.js';
import { verifyCommand } from '../commands/verify.js';
import { rulesCommand } from '../commands/rules.js';
import { onboardCommand } from '../commands/onboard.js';
import { contextCommand } from '../commands/context.js';
import { codeCommand } from '../commands/code.js';
import { auditCommand } from '../commands/audit.js';
import { learningCommand } from '../commands/learning.js';
import { lessonCommand } from '../commands/lesson.js';
import { consumeHookApprovalToken } from '@agentic-sdlc-kit/core';
import { approvalsCommand } from '../commands/approvals.js';
import { humanOnlyRefusal, isHumanOnly, resolveDeclaredActor } from './human-only.js';
import { tuneCommand } from '../commands/tune.js';
import { improveCommand } from '../commands/improve.js';
import { benchCommand } from '../commands/bench.js';
import { routingCommand } from '../commands/routing.js';
import { knowledgeCommand } from '../commands/knowledge.js';
import { featureCommand } from '../commands/feature.js';
import { reviewCommand } from '../commands/review.js';
import { newCommand } from '../commands/new.js';
import { fixCommand } from '../commands/fix.js';
import { installCommand } from '../commands/install.js';
import { uninstallCommand } from '../commands/uninstall.js';
import { memoryCommand } from '../commands/memory.js';
import { evolveCommand } from '../commands/evolve.js';
import { refactorCommand } from '../commands/refactor.js';
import { importCommand } from '../commands/import.js';
import { startCommand } from '../commands/start.js';
import { securityCommand } from '../commands/security.js';
import { statusCommand } from '../commands/status.js';
import { optimizeCommand } from '../commands/optimize.js';
import { nextCommand } from '../commands/next.js';
import { dashboardCommand } from '../commands/dashboard.js';
import { cockpitCommand } from '../commands/cockpit.js';
import { mcpCommand } from '../commands/mcp.js';
import { ecosystemCommand } from '../commands/ecosystem.js';
import { workCommand } from '../commands/work.js';
import { catalogCommand } from '../commands/catalog.js';
import { packsCommand } from '../commands/packs.js';
import { lockCommand } from '../commands/lock.js';
import { verdictKeyCommand } from '../commands/verdict-key.js';
import { redExceptionCommand } from '../commands/red-exception.js';
import { codeIntelCommand } from '../commands/code-intelligence.js';
import { journalCommand } from '../commands/journal.js';
import { skillsCommand } from '../commands/skills.js';
import { attachCommand } from '../commands/attach.js';
import { hostCommand } from '../commands/host.js';
import { llmCommand } from '../commands/llm.js';
import type { Command, CommandContext, CommandResult } from '../commands/types.js';
import { createCommandRegistry, type CommandRegistry } from './registry.js';
import { VERSION } from './version.js';

export interface DispatchResult extends CommandResult {
  command?: string;
}

export interface DispatcherOptions {
  registry?: CommandRegistry;
}

export function createDispatcher(opts: DispatcherOptions = {}): {
  dispatch: (ctx: CommandContext) => Promise<DispatchResult>;
  registry: CommandRegistry;
} {
  const registry = opts.registry ?? createCommandRegistry();
  // Register default commands. Help needs the registry so it is built lazily.
  if (!registry.get('version')) registry.register(versionCommand);
  if (!registry.get('doctor')) registry.register(doctorCommand);
  if (!registry.get('quick-check')) registry.register(quickCheckCommand);
  if (!registry.get('stop-gate')) registry.register(stopGateCommand);
  if (!registry.get('state-root')) registry.register(stateRootCommand);
  if (!registry.get('tdd-gate')) registry.register(tddGateCommand);
  if (!registry.get('inspect')) registry.register(inspectCommand);
  if (!registry.get('init')) registry.register(initCommand);
  if (!registry.get('mod-profile')) registry.register(modProfileCommand);
  if (!registry.get('config')) registry.register(configCommand);
  if (!registry.get('bootstrap')) registry.register(bootstrapCommand);
  if (!registry.get('validate-spec')) registry.register(validateSpecCommand);
  if (!registry.get('elicit')) registry.register(elicitCommand);
  if (!registry.get('validate-plan')) registry.register(validatePlanCommand);
  if (!registry.get('accept-changes')) registry.register(acceptChangesCommand);
  if (!registry.get('verify')) registry.register(verifyCommand);
  if (!registry.get('rules')) registry.register(rulesCommand);
  if (!registry.get('onboard')) registry.register(onboardCommand);
  if (!registry.get('context')) registry.register(contextCommand);
  if (!registry.get('audit')) registry.register(auditCommand);
  if (!registry.get('learning')) registry.register(learningCommand);
  if (!registry.get('lesson')) registry.register(lessonCommand);
  if (!registry.get('tune')) registry.register(tuneCommand);
  if (!registry.get('improve')) registry.register(improveCommand);
  if (!registry.get('bench')) registry.register(benchCommand);
  if (!registry.get('routing')) registry.register(routingCommand);
  if (!registry.get('knowledge')) registry.register(knowledgeCommand);
  if (!registry.get('feature')) registry.register(featureCommand);
  if (!registry.get('review')) registry.register(reviewCommand);
  if (!registry.get('new')) registry.register(newCommand);
  if (!registry.get('fix')) registry.register(fixCommand);
  if (!registry.get('install')) registry.register(installCommand);
  if (!registry.get('uninstall')) registry.register(uninstallCommand);
  if (!registry.get('memory')) registry.register(memoryCommand);
  if (!registry.get('evolve')) registry.register(evolveCommand);
  if (!registry.get('refactor')) registry.register(refactorCommand);
  if (!registry.get('optimize')) registry.register(optimizeCommand);
  if (!registry.get('next')) registry.register(nextCommand);
  if (!registry.get('dashboard')) registry.register(dashboardCommand);
  if (!registry.get('cockpit')) registry.register(cockpitCommand);
  if (!registry.get('code')) registry.register(codeCommand);
  if (!registry.get('journal')) registry.register(journalCommand);
  if (!registry.get('mcp')) registry.register(mcpCommand);
  if (!registry.get('ecosystem')) registry.register(ecosystemCommand);
  if (!registry.get('work')) registry.register(workCommand);
  if (!registry.get('catalog')) registry.register(catalogCommand);
  if (!registry.get('packs')) registry.register(packsCommand);
  if (!registry.get('lock')) registry.register(lockCommand);
  if (!registry.get('verdict-key')) registry.register(verdictKeyCommand);
  if (!registry.get('red-exception')) registry.register(redExceptionCommand);
  if (!registry.get('codeintel')) registry.register(codeIntelCommand);
  if (!registry.get('skills')) registry.register(skillsCommand);
  if (!registry.get('attach')) registry.register(attachCommand);
  if (!registry.get('host')) registry.register(hostCommand);
  if (!registry.get('llm')) registry.register(llmCommand);
  if (!registry.get('start')) registry.register(startCommand);
  if (!registry.get('security')) registry.register(securityCommand);
  if (!registry.get('status')) registry.register(statusCommand);
  if (!registry.get('import')) registry.register(importCommand);
  if (!registry.get('approvals')) registry.register(approvalsCommand);
  if (!registry.get('help')) registry.register(makeHelpCommand(registry));

  return {
    registry,
    async dispatch(ctx: CommandContext): Promise<DispatchResult> {
      const argv = ctx.argv;
      // --version / -v: any position wins, and no command owns -v.
      if (argv.includes('--version') || argv.includes('-v')) {
        return { exitCode: 0, message: VERSION, command: 'version' };
      }
      // First non-flag argument is the command name.
      const first = argv.find((a) => !a.startsWith('-'));
      const wantsHelp =
        argv.length === 0 || argv.includes('--help') || argv.includes('-h');
      if (!first) {
        // No command named: bare --help/-h, no args, or non-help flags only.
        const help = registry.get('help');
        if (help) {
          const r = await help.run(ctx);
          return { ...r, command: 'help' };
        }
        return { exitCode: 1, message: 'no command' };
      }
      const cmd: Command | undefined = registry.get(first);
      if (!cmd) {
        ctx.stderr(`kit: unknown command '${first}'\nRun 'kit --help' for usage.\n`);
        return { exitCode: 1, command: first, message: 'unknown command' };
      }
      const rest = argv.filter((a) => a !== first);
      // Human-only registry (PORT-10, ADR-0040): refuse BEFORE dispatch
      // when the invocation is declared as an agent host. Per-command
      // checks remain for direct subcommand calls; this is the belt.
      const sub = rest.find((a) => !a.startsWith('-')) ?? null;
      const humanOnly = isHumanOnly(first, sub, argv);
      const declared = resolveDeclaredActor(argv);
      // Without this the command's own check would refuse the call the user has just approved.
      let approved: Pick<CommandContext, 'approvedInSession'> = {};
      if (humanOnly && declared.kind === 'agent') {
        const token = humanOnly.typedOnly ? null : await consumeHookApprovalToken(ctx.cwd, argv, ctx.cwd);
        if (token?.ok) {
          approved = { approvedInSession: { host: token.token.host } };
        } else {
          const message = humanOnlyRefusal(humanOnly, argv, declared.host ?? 'unknown');
          ctx.stderr(`kit: ${message}\n`);
          return { exitCode: 3, command: first, message };
        }
      }
      // Dispatch first: `kit <cmd> --help` reaches the command, whose own
      // help handler prints per-command usage. Fallback: if a help flag was
      // passed but the command wrote nothing to stdout (no per-command
      // handler), show the global help — so `kit <cmd> --help` never
      // silently does something else. Commands with side effects (uninstall,
      // doctor, ...) MUST handle --help before touching anything.
      let wrote = false;
      const stdout = (s: string): void => {
        wrote = true;
        ctx.stdout(s);
      };
      const r = await cmd.run({ ...ctx, ...approved, argv: rest, stdout });
      if (!wantsHelp || wrote || r.exitCode !== 0) return { ...r, command: first };
      const help = registry.get('help');
      if (help) {
        const hr = await help.run(ctx);
        return { ...hr, command: first };
      }
      return { ...r, command: first };
    },
  };
}
