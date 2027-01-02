# Changelog

## [2.25.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.24.1...v2.25.0) (2027-01-02)


### Features

* **ecosystem:** register agent-tui and supercode-workflows, correct two records ([#657](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/657)) ([31f1e0e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/31f1e0e71f1f43bec1efa0a9ae759fe04169319c))
* **ecosystem:** register ruby-agent-skills-local-pack as a skill evaluation lab ([#656](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/656)) ([4cfad4a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4cfad4a1d6b6a0df1996a6a875f2393793952876))
* **ecosystem:** register rubycritic-live and test its kit sensor compatibility ([#655](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/655)) ([e958c30](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e958c30e134b842703856b7ea45cf631a6084823))


### Bug Fixes

* **approvals:** keep asking risk questions after "don't ask again" ([#651](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/651)) ([bdb7889](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bdb7889000ce70d9a3bb1568b87ae226b509a81a))
* **release:** version the llm package with the kit so npm publishing passes ([#652](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/652)) ([605e99d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/605e99dc55702da6677c1eed5aa6264ba424bed4))
* **work:** compatibility check must compare the target revision ([#654](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/654)) ([cb9c1e9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cb9c1e91fa82224cff26f935993045b3939f5460))

## [2.24.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.24.0...v2.24.1) (2027-01-02)


### Bug Fixes

* **host-instructions:** wait for the user's answer instead of defaulting after 30s ([#648](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/648)) ([9dcd6ec](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9dcd6ec136c3cf82db1b7a4eaaa94c7d3d3c0169))

## [2.24.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.23.0...v2.24.0) (2027-01-01)


### Features

* **approvals:** multiple choice questions, recommendation picks, Cursor and Antigravity relay ([#649](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/649)) ([d7dd333](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d7dd333dd080742deea34bf0a981cecb34510c31))
* **llm:** add optional Ollama assist adapter and kit llm command ([#646](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/646)) ([352b04f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/352b04fe33431b397b73436446282457556956a5))


### Bug Fixes

* **host-instructions:** make elicitation context-aware and skip no/none questions ([#645](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/645)) ([06d273a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/06d273afdfe67bf762cf5f32289711723c6d7df3))

## [2.23.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.22.1...v2.23.0) (2026-12-30)


### Features

* **cli:** retry a rejected phase up to the recovery limit in one run ([#641](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/641)) ([87dfe0b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/87dfe0b37b928dfdb8995eca913ac90003cf45ee))
* **core:** decide from the next action whether a run may continue ([#640](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/640)) ([9e61042](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9e610423d62d6f47dad0789a5eda2ba41cd13dd2))
* **core:** hold a stop that leaves the session's run unfinished ([#642](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/642)) ([07679c8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/07679c869a94dfdda56446cc4d3cf447ee60a35a))


### Bug Fixes

* **hosts:** retry a rejected phase when the kit offers a recovery hint ([#639](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/639)) ([a6dd85f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a6dd85fc813671c1f136d1f5d3cd018ac90dab1a))

## [2.22.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.22.0...v2.22.1) (2026-12-30)


### Bug Fixes

* **plugins:** remove duplicate prefixes from model-router and secret-guard ui.log (BUG-010) ([#636](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/636)) ([909345d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/909345d7783b0050e5d4acdfb813ad61975db296))

## [2.22.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.21.1...v2.22.0) (2026-12-30)


### Features

* agent-derived, evidence-gated clarification (ADR-0064) ([8b44f09](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8b44f090339a269270fe26868462e3c68abab67b))
* **elicitation:** ADR-0064, migration converter, TASK-010 ([37742b3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/37742b39482ac40088b089d58762f2fd4c28fa17))
* **elicitation:** agent-derived clarification v2 (ADR-0064) — contracts, engine, gate ([eae7ede](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/eae7ede33b7b63a073ba10b4e9e2247f507c748a))
* **elicitation:** CLI --questions flag, host instructions for agent-derived clarification ([e7350d3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e7350d30e0a8265c597717494d51430d982240fe))
* **elicitation:** demote question bank to legacy-only (TASK-008) ([09d9b35](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/09d9b3571924b493c40cc70e3fd1ec7f0600a94f))
* **elicitation:** MCP kit_elicit proposal mode (TASK-007) ([3c9bdcd](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3c9bdcda6a3dad08407714a2a8baf45ed157fc96))


### Bug Fixes

* **plugins:** deduplicate model-router turn.step logs and quiet sdlc-guard (BUG-009) ([#635](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/635)) ([ed7d2f4](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ed7d2f44490ea919a02be91503d05ee2ebb36854))
* resolve lint and type errors for agent-derived clarification ([b7cd678](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b7cd678790463c4d800ec6232de332e9dec44537))
* resolve lint type errors in human-approval-tools for proposal mode ([b460625](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b4606253d561077474b91fefcc222ae38943dd42))

## [2.21.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.21.0...v2.21.1) (2026-12-29)


### Bug Fixes

* **cli:** refuse a --model with no value or in --model=&lt;M&gt; form ([0f3e507](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0f3e507e9ec87439a17417814c1b3edaba2d9ceb))

## [2.21.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.20.0...v2.21.0) (2026-12-29)


### Features

* **cli:** kit routing choose, a read-only routing decision ([#48](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/48)) ([357907e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/357907e4ec57bde1794bc7758bfeb1a466ce5822))
* **routing:** kit routing choose decision and routing section in the serializer ([#48](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/48)) ([8e2a4ee](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8e2a4ee0d0eeeab998dd060b0c1a6eac89783f96))
* **routing:** RoutingChoice contract and routing profile section ([#48](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/48)) ([#624](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/624)) ([77cd6f2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/77cd6f272838109bd3661c6f723bb09c24edbc8e))
* **sdlc-guard:** declare KIT_HOST=opencode in the shells an OpenCode agent starts ([fa05e80](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/fa05e802d4b566a52c40a79f2e9242be61efef11))
* **sdlc-guard:** declare KIT_HOST=opencode in the shells an OpenCode agent starts ([23c03d7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/23c03d7cc93d5e9ef80658008bb1f91023e8cb33))


### Bug Fixes

* **cli:** kit verify names a subcommand or run id given as the project path ([#622](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/622)) ([f3dd4dc](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f3dd4dcec8815d95b9a34ada608ea422f2970964))
* **routing:** refuse a requested model that is not an identifier ([6a36fed](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6a36fed264b6cebaf02bd710a35f465d87f8ec97))
* **sdlc-guard:** govern Claude Code writes to kit state from outside the session directory ([35254a7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/35254a795208248b33353152d98a1face1466a66))
* **sdlc-guard:** govern Claude Code writes to kit state from outside the session directory ([5a819e6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5a819e64127c1bc890eddbab1fdde815d460904a))

## [2.20.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.19.1...v2.20.0) (2026-12-29)


### Features

* **approval:** add a line the user types to approve a Red exception ([#616](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/616)) ([da9c40d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/da9c40da6317a85bbb13de388d2845ff8a46ec8f))
* **approval:** autonomous mode decides plain approvals on cited evidence ([#618](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/618)) ([e55c608](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e55c60828e0eadeb87211ae5b2df31c31b72f8e2))

## [2.19.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.19.0...v2.19.1) (2026-12-28)


### Bug Fixes

* **cli:** kit_accept_changes accepts whichever side exists, without half saves ([#615](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/615)) ([74a45d3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/74a45d38123bc4670a3d931edd1b18f6b159aeb4))

## [2.19.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.18.1...v2.19.0) (2026-12-28)


### Features

* **approval:** let OpenCode bring back the user's answer ([c14dfe4](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c14dfe4dd5f2ec99a9011a59d7126e557593560c))
* **approval:** let OpenCode bring back the user's answer ([2fdcfbe](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2fdcfbe3150ed10840354708b6fa7209b69f73ff))
* **approvals:** add a standing approval through an in-session form ([e824d73](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e824d73fef13c8ae2ed55a537ba5aef57a529acc))
* **approvals:** add a standing approval through an in-session form ([6d659e1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6d659e16563546837f5f1d67276f53b1d5c89266))
* **host:** register kit MCP in OpenCode at user and project scope (HOST-001) ([49ccbb6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/49ccbb660aadd85a0f63c19b7b0c75c64fb90a32))
* **host:** register kit MCP in OpenCode at user and project scope (HOST-001) ([0ce107f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0ce107f32cf11799c3377cd6ff502170ca872ed3))


### Bug Fixes

* **approval:** keep quality-gate approvals out of the OpenCode relay ([24fd51e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/24fd51e68b58fdbfd26e6841cb3c7d5de8aad288))
* **approval:** refuse a confirm phrase in a relayed answer, drop expired requests ([7ae11da](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7ae11da84416244a6435e0f50ecf2420e3302824))
* **approval:** remove the feature accept entry, which names no command ([#611](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/611)) ([7ae598b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7ae598bff96f8e452973e1ec2b44425bd807fcde))
* **approvals:** quote the revoke line in the standing-approval form ([0905f5f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0905f5f4743e1d66df4087993febc6c9d671aa7a))
* **sdlc-guard:** load the OpenCode guard on OpenCode 2.x and close its path gaps ([8899c56](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8899c56c64d55a9e5f252f289350f81b2b7cef1e))
* **sdlc-guard:** load the OpenCode guard on OpenCode 2.x and close its path gaps ([0d5e7d6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0d5e7d6804ff9c0c536757a51cc5a0a8e3b4595d))

## [2.18.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.18.0...v2.18.1) (2026-12-27)


### Bug Fixes

* **code-intelligence:** count source-found callers by their marker, not only their id ([#607](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/607)) ([f0deb4a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f0deb4ae7bc8971acf5afc5f1a2c40c7594c90aa))

## [2.18.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.17.0...v2.18.0) (2026-12-27)


### Upgrading

* Kit now reads its completion-verdict signing keys and your standing approvals only from `~/.config/agentic-sdlc-kit` in your account's home directory. If you kept verdict keys under a custom `XDG_CONFIG_HOME` or `HOME`, run `kit verdict-key rotate` once. Until then, `kit verify` keeps its result but issues no signed verdict.


### Features

* **approval:** ask less for five steps that are easy to undo ([#594](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/594)) ([7662b38](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7662b3859ea3183b41a9b999a7bf740d69867e07)). An agent can now activate or reject a lesson, and reject or revert a tuning change, without asking; activating one shows a notice. `feature run` and `fix run` with `--provider` now start with a notice that the run can use paid usage, instead of a question
* **approval:** in-session human approval, standing grants, and native host interaction ([#578](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/578)) ([a77d008](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a77d008ab63eb136c06f084aab0604e2d8c7fe7a))
* **approval:** put every human step to the user inside the AI session ([#588](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/588)) ([357dbff](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/357dbff3ac2eeaaf204d0f1448b136ea13e1530f))
* **code-intelligence:** ask for a quick answer about a change ([#597](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/597)) ([f208494](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f208494347dc52ea9dbdad2ab7b7a0c03bacd589)). It needs `rfe-mcp` 0.8.0 or later; an older one gives the full answer
* **ueo:** D7 compatibility validation ([#580](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/580)) ([41a9756](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/41a9756ab589009ced142dcb150a19530a871a58))


### Bug Fixes

* **approval:** find the user's approvals without the environment ([#593](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/593)) ([5aa55c6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5aa55c6f7045daaf06a995e04130ff303fde4785))
* **code-intelligence:** say when the provider cut a list ([#596](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/596)) ([001d3e1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/001d3e157ffab2300fc4e16dd7101f26db91e36f))
* **profile:** load the approvals section and ignore repository pre-approvals ([#587](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/587)) ([ad6f315](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ad6f315962cbe0861b1c0ed5d0d68a292fbb4789))
* **verdict:** find the trusted signing keys without the environment ([#595](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/595)) ([519bcca](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/519bcca4bab7d340092a2551863494e8f8b58303))

## [2.17.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.16.0...v2.17.0) (2026-12-26)


### Features

* **ueo:** D6-HARDENING-01 hardening assessment ([eae4689](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/eae4689c27a99c7406419ea9f4a64c955d88fc58))
* **ueo:** D6-HARDENING-01 hardening assessment (contracts + core + tests) ([698152d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/698152d7f3c7a2063aae1a91e0cede7d6a90ad55))
* **ueo:** D6-HARDENING-01 hardening assessment harness ([55f9b00](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/55f9b00f74c7955561b4a1ceb004e042e8be6912))
* **ueo:** D6-HARDENING-01 hardening assessment harness ([5e1b251](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5e1b251b43b18b749e9f7bb8841a8d682c49f906))
* **ueo:** D6-MIGRATION-01 migration fixtures and read-compat tests ([3f65ee3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3f65ee33d7857b155ef0900851e2d46ff279abe7))
* **ueo:** D6-MIGRATION-01 migration fixtures and read-compat tests ([cdc805d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cdc805d254385c111eee2abd75948614b5b8bd59))
* **ueo:** D6-MIGRATION-01 migration record + migrateRecord helper ([0b458e0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0b458e0a076b46ee6962ab531001a66d37fb958b))
* **ueo:** D6-MIGRATION-01 migration record + migrateRecord helper (contracts + core + tests) ([01d25cc](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/01d25cc3cc81fec1e8f4a328f269dfbdaac762cc))
* **ueo:** D6-MIGRATION-01 read-compat and unknown-value preservation tests ([e80d882](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e80d882032144c1cfaadabf1b51338b7debf2103))
* **ueo:** D6-MIGRATION-01 read-compat and unknown-value preservation tests ([9c8b8d8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9c8b8d88eb1bf5213044157b8d19f572d84785f9))
* **ueo:** D6-MIGRATION-01 rollback drill ([64836e5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/64836e56fadc55bd9eaede5ce16f2da035940909))
* **ueo:** D6-MIGRATION-01 rollback drill (rollbackMigration + tests) ([323caa8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/323caa8b6f0fa972c5bb27e44835ff7b529d8e03))
* **ueo:** D6-PORTABILITY-01 portability assessment ([135827d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/135827d889a7fb7e98696785399e821a602bc01a))
* **ueo:** D6-PORTABILITY-01 portability assessment (contracts + core + tests) ([ec8306f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ec8306f1b8f6a0d0cc24b9e80575683d37934ac0))
* **ueo:** D6-PORTABILITY-01 portability assessment harness ([e7066b9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e7066b950330e87682ecf7518e484873237afc40))
* **ueo:** D6-PORTABILITY-01 portability assessment harness ([5283872](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/52838722f8a6666874fc9731645e41cd238e2e00))
* **ueo:** D6-ROUTING-01 baseline routing comparison harness ([a013f06](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a013f065974f1b547704ae69b41aef681dc58529))
* **ueo:** D6-ROUTING-01 baseline routing comparison harness ([736c83f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/736c83fbe27328a043ee22d0341713ffcf584319))
* **ueo:** D6-ROUTING-01 labeled routing comparison harness ([b2c8b41](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b2c8b414971866252b1aa7bcc0fd097b3867053a))
* **ueo:** D6-ROUTING-01 labeled routing comparison harness ([c17e20b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c17e20b58b748739c42a03e30daf93f47cd7ce1f))
* **ueo:** D6-ROUTING-01 shadow routing comparison harness ([5816c8e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5816c8e6ad072c21ff2531a179bdd3f88e0fd437))
* **ueo:** D6-ROUTING-01 shadow routing comparison harness ([0b97229](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0b97229cae0c0c6f01eb7b998d2452ae63fb7b6a))
* **ueo:** D6-SUPPORT-01 support declaration assessment ([c8febac](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c8febacc1a24abd8a969f5915ae3a71cfca8e3b8))
* **ueo:** D6-SUPPORT-01 support declaration assessment (contracts + core + tests) ([b1687bb](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b1687bbd352a66ef2daeef863479b74e3736bfab))
* **ueo:** D6-SUPPORT-01 support promotion harness ([3175c97](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3175c979d599f2a597ffda5a1770572020b641f8))
* **ueo:** D6-SUPPORT-01 support promotion harness ([e4b06f8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e4b06f865ea307d1634741496caa66d64a563124))


### Bug Fixes

* remove unused imports in routing harness test ([937438f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/937438f903e2107f70ea7cfa324860b1d93ac16c))

## [2.16.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.15.0...v2.16.0) (2026-12-25)


### Features

* add Aider host conformance runner (level 0 runtime instruction delivery) ([#511](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/511)) ([f5f9cd8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f5f9cd89282e5f8f6e70aaf3fbf1693321eea427))
* add Gemini CLI host conformance runner (levels 0 and 2) ([#506](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/506)) ([dd2137e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/dd2137e5fb937013d76a313e00746e45ce86c7f6))
* Antigravity CLI host conformance runner (levels 1 and 2) ([#510](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/510)) ([e09847e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e09847e497379fc0b6f4fbe9da324d14d444538d))
* **capabilities:** fail closed on untrusted or unprovenanced capabilities ([#483](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/483)) ([633c7ee](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/633c7ee645a768ba6326f7dac5d96495130a75f9))
* **cli:** kit bootstrap, mod-profile, config init, status and security check; clearer sdlc-guard dialogs ([#539](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/539)) ([30739ee](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/30739ee6dc239de3b6ee8b5979b59082189760b8))
* **contracts:** trusted verdict keys reader and run-scoped supersession ([d28c9b0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d28c9b083e0982fee6830c37ecdf05dc646e0b69))
* **contracts:** trusted verdict keys reader and run-scoped supersession (TK-02 step 2) ([168b238](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/168b2386723c5bef23b94a5a2c6db6cf775f3c85))
* **contracts:** WorkOutcome contract for non-governed work (ADR-0058, proposed) ([6c614ff](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6c614ff3ecc96866279b9c989ee00fa9d98a1729))
* **core:** issue a signed completion verdict in finalizeFeatureRun ([a612e8a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a612e8a635e623406462c026aa82f34676ed0307))
* **core:** issue a signed completion verdict in finalizeFeatureRun (TK-02 step 4) ([f4abec7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f4abec7aa366d0eb6e68a5a9297d42abc890a8d4))
* **execution:** add bounded execution request correlation and digests ([cfcca5a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cfcca5a1764f3d00962a5f6a1944584ec351aa2a))
* **execution:** add bounded execution request correlation and digests ([534ac72](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/534ac729cec4ba1303669fe7986fdf13238ac4ba))
* **feature:** refuse completion for changes outside planned likelyFiles ([1794974](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/17949745ee862ee2e80fcf9368e67da253242925))
* **feature:** refuse completion for changes outside planned likelyFiles ([9c2e2fa](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9c2e2fad0a25c2981f18e976e6c3cf6b46b636ee))
* **fix:** check repository preconditions before dispatch ([854ab9a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/854ab9ae89a802e15f0e8a8f577637c34378a1bb))
* **fix:** check repository preconditions before dispatch ([d25e784](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d25e784334df3dbfd81b7e73bdbae9f0b7475f52))
* **host-conformance:** add a real Codex conformance runner ([#465](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/465)) ([2040a61](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2040a6114182914988014179eeb50213416ed9bb))
* **host:** kit host install claude-code activates all six kit plugins ([638d2b7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/638d2b708139c7b515fd0f3ee7646f54b20f377b))
* **host:** kit host install claude-code activates all six kit plugins ([cc7e574](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cc7e574d4b17696daa0f5d8dd39d8e6411698464))
* **policy:** add action authorization and exact-action approval binding for kit fix ([e859926](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e859926b8382d16a4490a53d2da6d92b0462f7a3))
* **policy:** add action authorization and exact-action approval binding for kit fix ([9c273f4](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9c273f4a41963a847c116afb5311a30ff9adcca9))
* **policy:** enforce repository and path scope in action authorization ([5f6d82e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5f6d82ea9928c15924efd598380bca9875dd218d))
* **policy:** enforce repository and path scope in action authorization ([6c693c5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6c693c500e3507e0fba61611dc51d6fda2acee5f))
* **policy:** evaluate subprocess, network, and credential effects ([86d4dd1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/86d4dd1a17fb80c0515a7c7ee4ff1a1666667c88))
* **policy:** evaluate subprocess, network, and credential effects ([e469bcd](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e469bcd77849b21efa55df4c9c04d12fbf17d74b))
* **provider:** add OpenCode CLI execution provider ([422f448](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/422f4485a6c3ae345b8dc8d0de5c8da1a5ff8dd5))
* **provider:** add OpenCode CLI execution provider ([b580e4f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b580e4f9a6d95098c5d13a1e87abfee061b5d80e))
* **recovery:** add cancellation and timeout classification helpers ([f6de3ca](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f6de3cae097c2f5dab48e3ac18fe200b1d908b0a))
* **recovery:** add cancellation and timeout classification helpers ([3c48742](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3c48742c7e13b95928a34f05ca454cfa2556cd92))
* **recovery:** add checkpoint reconciliation helpers ([80cf469](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/80cf4699508fb7f8f0d42d8213b9ea741987640f))
* **recovery:** add checkpoint reconciliation helpers ([e6456b3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e6456b3802a9f8f478f573b0de8b5929d20d03ad))
* **recovery:** add retry identity and side-effect certainty helpers ([bba1b08](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bba1b08d45ae62bfe40b557b4c6404529df113cc))
* **recovery:** add retry identity and side-effect certainty helpers ([4bec39f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4bec39f646f1a04dc2048de498de7c21cf48d841))
* **sdlc-guard:** deny agent access to the Kit verdict key directory ([7e2cc0b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7e2cc0beed38cf85567d89a960c74b86f3f9ea4d))
* **sdlc-guard:** deny agent access to the Kit verdict key directory (TK-02 step 1) ([43d8d8e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/43d8d8e9911974d36516c9dec69e27129db33fec))
* signed verdict output, CONTRACTS 6.4, ADR-0059, golden code-state tree ([631094d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/631094dd0d5afb60ff034117da99843eca8f4309))
* signed verdict output, CONTRACTS 6.4, ADR-0059, golden code-state tree (TK-02 step 5) ([bb39fd1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bb39fd1c839a1c791d65ee23928ab44de8be0248))
* **ueo:** D5 AE-07 cross-repository harness ([d21723d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d21723d73eea12a809c2d2f7286da2600d512599))
* **ueo:** D5 AE-07 cross-repository harness (16 assertions pass) ([5b80a45](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5b80a4593a67afe09c92f37d5d8ff017eba11c01))
* **ueo:** D5-CAT-01 stable repository/component identity ([b0c392c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b0c392cc33a286007b5a511ada26acd0b45e6484))
* **ueo:** D5-CAT-01 stable repository/component identity (contracts + core + tests) ([064df38](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/064df38321c19463aaaed49aed90215928512dd2))
* **ueo:** D5-CAT-02 revision-bound contract relationship ([5ae5939](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5ae593930d872f7085d65a64d026dd8678279477))
* **ueo:** D5-CAT-02 revision-bound contract relationship (contracts + core + tests) ([5863c47](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5863c477682f5a574d028b1088bf0a1326346578))
* **ueo:** D5-CAT-03 evidence-based scope classes ([dee977c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/dee977cd574905aa15c4cb670a3e49d94640961f))
* **ueo:** D5-CAT-03 evidence-based scope classes (contracts + core + tests) ([8e4673c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8e4673c92c03eaae7b236d5a00f648589c771b72))
* **ueo:** D5-CAT-04 stale catalog detection ([d274f2d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d274f2de7048867d82ca4378f45b77bb941f8032))
* **ueo:** D5-CAT-04 stale catalog detection (contracts + core + tests) ([d7d6366](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d7d63664ebb8893d7adb8397b1c81f510822a10f))
* **ueo:** D5-EXE-01 bounded component tasks ([aab1acf](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/aab1acf12d0482b506e0d516ca55f761597eee85))
* **ueo:** D5-EXE-01 bounded component tasks (contracts + core + tests) ([dac6e3d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/dac6e3df65b555c45fea779f03c12bdfb8248b30))
* **ueo:** D5-OUT-01 per-component and aggregate outcomes ([5aaf81a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5aaf81af578eb5c328b9bb9b4daf31468ec7d7d8))
* **ueo:** D5-OUT-01 per-component and aggregate outcomes (contracts + core + tests) ([0a28ff5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0a28ff533bee983a84fbf464d6380c645fe695a5))
* **ueo:** D5-PLN-01 component workstreams and dependency edges ([d54f35d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d54f35da8bc4c333e21148c711907c413603d9cd))
* **ueo:** D5-PLN-01 component workstreams and dependency edges (contracts + core + tests) ([cdac5df](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cdac5df471d45b607698825ab42ef365291c0335))
* **ueo:** D5-PLN-02 contract and integration claims ([d8ee6e6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d8ee6e658e6ac094218836666daeaf51aff7bf3b))
* **ueo:** D5-PLN-02 contract and integration claims (contracts + core + tests) ([80d47d7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/80d47d7beda2439568822fb983f66285c2752a4f))
* **ueo:** D5-POL-01 independent per-repository permissions ([c42cab2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c42cab28906507c01b8509d296323c854776fdfb))
* **ueo:** D5-POL-01 independent per-repository permissions (contracts + core + tests) ([d78723d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d78723ddbcabf0550a205b57e392556b499ae321))
* **ueo:** D5-REC-01 cross-workstream recovery ([48afe32](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/48afe325b92b431f43de033f8756d9834c5d89b1))
* **ueo:** D5-REC-01 cross-workstream recovery (contracts + core + tests) ([f4dce0a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f4dce0a37a66d73f769b44ddc9f4204fb476ae02))
* **ueo:** D5-SKP-01 granular capability selection ([b925b23](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b925b23b4b7fd44bb18fb237fdc42ac4d2c57648))
* **ueo:** D5-SKP-01 granular capability selection (contracts + core + tests) ([005ad23](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/005ad2328a982920bcece157562f8eaa435ba286))
* **ueo:** D6-LIFECYCLE-01 single-writer assertion ([22b4209](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/22b4209c5fdbb17c58f31d3a8553172e33a91a02))
* **ueo:** D6-LIFECYCLE-01 single-writer assertion (contracts + core + tests) ([4431070](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/443107027991a531bf6747e9b5a8d04004c102e3))
* **ueo:** D6-ROUTING-01 routing comparison metrics ([cbe872f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cbe872f7c0df5f1d40d578c0bd40835979ae8610))
* **ueo:** D6-ROUTING-01 routing comparison metrics (contracts + core + tests) ([c0bdb7a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c0bdb7ab97198ed36f6342ca825610a3a93cad54))
* verdict signing key custody and human-only kit verdict-key ([a3d3c73](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a3d3c7354b335bbfd9afbe8e92a42b9053e29188))
* verdict signing key custody and human-only kit verdict-key (TK-02 step 3) ([c11adc8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c11adc8541a3e4f7c116c334f5d8539aeb933c32))
* **work:** classify existing changes conservatively in the baseline ([8191843](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8191843bee9829e6524f2a67473872160956d7e6))
* **work:** classify existing changes conservatively in the baseline ([a28fe10](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a28fe10ecdb366ebd2588231680a2bc0eab5664a))
* **work:** record a WorkOutcome for read-only explanations (KIT-C2, AE-01) ([1932110](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/19321105e4d31b418c0f0c949b8bab0a7b93fa7c))
* **work:** record a WorkOutcome for read-only explanations (KIT-C2, AE-01) ([0483c3c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0483c3ce64087a859b11b55d3eba14f45893b7e9))
* **work:** record baseline check failures and classify final failures ([6a27ca0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6a27ca09de9922419262cb2acb4eb9b0cee4ad48))
* **work:** record baseline check failures and classify final failures ([cdec73a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cdec73a29409b46dc318389ed37166030feafa34))
* **work:** record existing developer changes in the read-only baseline ([c234de3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c234de3644e92d4afaac8c0ce2185ebea750a248))


### Bug Fixes

* **ci:** remove duplicate agy-conformance job (unblocks workflow) ([9ec9fc8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9ec9fc842adde70429a43e2c565739a171c7b91f))
* **cli:** escape kit next error messages ([#531](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/531)) ([22c1117](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/22c111788bdf9a63c91f6d9c4678b1a66aad2a20))
* **cli:** escape repository text in kit feature verify and status output ([19be6ce](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/19be6ce8e7d0594e34f5d4de7f7959e7737a8e63))
* **cli:** escape repository text in kit feature verify and status output ([ea525ba](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ea525ba9f024fd577c1709c8a07410d6fc39ee2a))
* **cli:** escape the remaining repository-text output paths (follow-up to [#513](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/513)) ([ce1cc9e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ce1cc9e8281635018879eedc9e6df10aafa4643d))
* **cli:** escape the remaining repository-text output paths (follow-up to [#513](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/513)) ([a473899](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a473899a30d6f6b0af1382d016a0eed4b533df7e))
* **cli:** make the feature and fix run provider choice human-only ([#548](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/548)) ([27af618](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/27af618fce0106058cf9132aa8a551c2954061fd))
* **cli:** OpenCode provider fails closed (follow-up to [#512](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/512)) ([2af7357](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2af7357132ae5341c57add13ec3bdb685b3c9822))
* **cli:** OpenCode provider fails closed (follow-up to [#512](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/512)) ([b79f23f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b79f23facecffdca7298128caa327f9955c5ed13))
* **core:** refuse feature and run ids that escape their directory ([62fad11](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/62fad11d5db27634e845c717dd46878faf05d4d4))
* escape untrusted text in MCP errors, the session brief, kit next and dashboard ([#550](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/550)) ([32c4e59](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/32c4e5946998410497a7d1f30721a9ab60aa2237))
* **host:** a reinstall refreshes the MCP entry when only its env differs ([4e0d9e3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4e0d9e3ec1adb16f99ebe23b476cba9221a9c3d5))
* refuse Red exceptions for task ids the run does not own ([#551](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/551)) ([f444f6b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f444f6bfdd52919914f0f3215dd5e11a44869aae))
* remove explicit any in component-task test ([2cba434](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2cba434fb13935dd32d67b76f878b39ecea3b96c))
* remove unused imports in ae07 harness ([6b7939b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6b7939ba8179465b904010f3dc99512480fb27a6))
* **review:** fingerprint links and special files like the code-state digest ([bdff29e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bdff29e4d27d7c7b25ab748c01e1f218fb9280b0))
* **review:** fingerprint links and special files like the code-state digest ([61133e3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/61133e3cf8a999cefb7018868103fd9fdbcf9295))
* **sdlc-guard:** see human-only kit subcommands past flags and package names ([c0ae201](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c0ae201e83dfaf26d1c683117105bcf73a3cc063))
* **sdlc-guard:** see human-only kit subcommands past flags and package names ([87872c6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/87872c63061ecb726f1cc5a60b5d539c85e2f1c1))
* **secret-guard, sdlc-dashboard:** also watch the Monitor tool's shell command ([1446107](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/14461076dc00ae1f2b71ca87e258aa56adf2ce88))
* **secret-guard, sdlc-dashboard:** also watch the Monitor tool's shell command ([e49f9ee](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e49f9ee6a4ee307f0267e6b81c36a28c203e9d3f))
* **test:** repair main after the repository-precondition and classification merges ([8490721](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8490721414879bbb3ce12a548328c07a43b68760))
* **test:** repair main after the repository-precondition and classification merges ([38b2940](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/38b2940a959fee76ecabbc3192e9722a977046ba))
* **work:** each write kind prints a next step that can pass after a change ([3087622](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3087622637b7e86d659cf96f8ed91d71e3e94e9f))
* **work:** never record a WorkOutcome as completed on unchecked evidence ([37ec5a3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/37ec5a31b4fdbd3794ab76cee13f03b923a929ad))

## [2.15.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.14.1...v2.15.0) (2026-12-23)


### Features

* **cli:** kit tdd-gate status for hosts, with one fail-closed governed-run predicate ([842a505](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/842a505d4170b0595c1c7c68edfc2bbd637871cc))
* **cli:** kit tdd-gate status for hosts, with one fail-closed governed-run predicate ([340b441](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/340b441e8bff789cba417338222c21e7720e83d0))
* **host:** kit host install claude-code activates the sdlc-guard plugin ([95d56d8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/95d56d80698b97ded8b34fdcea398f8ca91022ae))
* **host:** kit host install claude-code activates the sdlc-guard plugin ([1855dd0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/1855dd0e1d23490153a5aa07ae9fb537b31274ae))
* **review:** ingest revision-matched CI evidence into a review ([eb61d9e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/eb61d9e2d3b44050fe025a917e19cd0daf18f4c5))
* **review:** ingest revision-matched CI evidence into a review ([b29e79f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b29e79fcb767a71f832526b19bff05d970895baa))
* **work:** granular capability descriptors for all skill packs and memory provider ([#453](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/453)) ([9a5dafd](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9a5dafd2a71e72596f2725b8fbe89ff2a941cc31))

## [2.14.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.14.0...v2.14.1) (2026-12-22)


### Bug Fixes

* repair main after [#431](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/431) (risk-band ceilings, command count) ([#440](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/440)) ([82d09a5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/82d09a542cf2bf1d1380ce52007c8a729dc97bc8))

## [2.14.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.13.0...v2.14.0) (2026-12-22)


### Features

* **testing:** make the AE-01 fixture runnable ([8ef3621](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8ef36219b92d3764ffe7a8b99e10a64c41ce1875))
* **testing:** make the AE-01 fixture runnable ([6f2d806](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6f2d806384e4ced560e8998fd800255574ed83b9))
* universal work orchestration — contracts, engine, CLI, governance, capability registry ([d1e2a26](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d1e2a26f8ef369cb89b0d6d11090c69d9969ab94))
* universal work orchestration — contracts, engine, CLI, governance, capability registry ([4b41e3a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4b41e3a2f3e44e33e2611b3c195b10dd91cfc50f))
* universal work orchestration tests, ADR-0056, and workflow-conductor delegation ([#431](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/431)) ([ade09a5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ade09a583a81d85177eed8339f3b4e8b7f624ea0))
* **work:** add kit work explain for the read-only explanation scenario ([#417](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/417)) ([3b35a6c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3b35a6c1f3643029f2a0ffa524b7eb582fc2e4fc))
* **work:** add kit work improve, experiment, feature and review subcommands ([#436](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/436)) ([b508103](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b508103a2b931d3ea7d8664fc1ff17130626449c))
* **work:** add kit work repair for the governed defect repair scenario ([96b1ebb](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/96b1ebbfd64dc936abb2ad7a695a6ee93484b4d6))
* **work:** add kit work repair for the governed defect repair scenario ([cfaac3e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cfaac3e904ca0368c894ae043d4968b0c756ae59))
* **work:** add kit work repair for the governed defect repair scenario ([25bb044](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/25bb044716791baca1904a2764a1955a568a877b))
* **work:** take route strictness from trusted Kit config, tighten only (UEO-G1) ([abdfaca](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/abdfacaa11b5a3d814e4621b7398ec728935686c))


### Bug Fixes

* **docs:** quote bare placeholders that break the VitePress build ([cdb5d6d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cdb5d6dacba4cda67e937fe6a131c7f1dd37292b))
* **docs:** quote bare placeholders that break the VitePress build ([d66accd](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d66accdf65e5494bdde83b5465227fc4828fe79b))
* **fixture:** correct the assertion indentation in the AE-01 harness ([3dee10f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3dee10f200590d450e3562d09ffeb4dc9e7c3143))
* **install:** stop claiming the .claude/plugins link activates the guard plugins ([#432](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/432)) ([2e65675](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2e656759557a13aee0299d9c3d04e1c4ee1cbde9))
* **plugins:** put session-brief and stop-gate hooks in matcher groups ([#437](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/437)) ([49aa55c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/49aa55c532a0d8bb281dd09cae8f394a8ed45e89))
* **work:** an assessment-only complexity request routes to architecture-review ([#435](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/435)) ([0c880e9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0c880e947ad6f35fd55e09b3cf7c2eafd1c804d0))
* **work:** completion verdicts satisfy their own schema (K1-K5) ([#428](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/428)) ([be3f1ea](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/be3f1eaf8ffe5eecf7fabf4c90eebba691beed36))
* **work:** documentation fixes route to document, not fix ([#430](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/430)) ([029eea0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/029eea0bde20c860714f2d37c1d3d8c4a1d32690))
* **work:** kit work orchestrate routes through routeRequest (UEO-G1) ([dc850de](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/dc850de9db34dfac07c63e6af0a721045bff374f))
* **work:** kit work repair decides governance from the route's posture ([#434](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/434)) ([4984690](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/49846900d8f3a3bf7a722d94da4233db0f4c23e9))
* **work:** readonly verify says INCOMPLETE, not PASSED, without citations ([#427](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/427)) ([a4b1df0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a4b1df0604a8f4d9c10b346fa68d65c6177f3db4))
* **work:** take route strictness from trusted Kit config, tighten only (UEO-G1) ([37fec86](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/37fec865f0171c182aeef4f9cb3bea5433aa6b0b))
* **work:** write real newlines from kit work orchestrate ([2736d94](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2736d948655bc6ea523eff2d85591a554eedebde))
* **work:** write real newlines from kit work orchestrate ([27e0e0d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/27e0e0d5faca4535d5ff516251ad4198c1783c08))

## [2.13.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.12.0...v2.13.0) (2026-12-21)


### Features

* **sdlc-guard:** clearer approval dialog with the host's button wording ([#412](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/412)) ([2af8864](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2af88647f1d993692d08d1999a5aed04b6529c90))

## [2.12.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.11.0...v2.12.0) (2026-12-21)


### Features

* **cockpit:** kit cockpit TUI and termina prompts on the kit release line ([#414](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/414)) ([e5eea79](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e5eea79a44b611def42107171e3e2f494b89c5a1))


### Bug Fixes

* **init:** keep declared reuseDecisions and codeIntelligence on --force ([#409](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/409)) ([014039e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/014039eec1047b7e4b52ca6d7de665d23b0b206b))
* **sdlc-guard:** classify destructive SQL in psql, mysql and sqlite3 heredoc bodies ([#411](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/411)) ([78756f9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/78756f9602ef46c145d4c02f81c3abbe3d52e5d9))

## [2.11.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.10.1...v2.11.0) (2026-12-21)


### Features

* **validate-plan:** warn when a later task lists a file an earlier task also lists ([#404](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/404)) ([b6e0997](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b6e0997f7fd3c2c6a0cb27c48064635458b2c2b7)), refs [#402](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/402)
* **work:** add read-only checks for changed files and citations ([#399](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/399)) ([a0b928b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a0b928b298628de602214bb4c41dd0e8d3efee9e))


### Bug Fixes

* **cli:** keep human-path tests independent of a declared host ([#395](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/395)) ([e3bd732](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e3bd732f0a8c1e96b6e4f5698683a2d24c0c536b))
* **feature:** re-run the final check of a completed task whose evidence went stale ([#405](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/405)) ([b178d14](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b178d148b3d6f08090a338bfee3d408ead47531b)), refs [#401](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/401)
* **init:** keep a declared stopGate across kit init --force ([#394](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/394)) ([35c0db5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/35c0db5c681af8ef790c4416f2b2d105a327b4d9))
* **init:** keep declared budgets and review across kit init --force ([#398](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/398)) ([acec806](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/acec80628d2891c56269e8cf74e3d9109c5e1219))
* **sdlc-guard:** one approval prompt per destructive command, and heredoc bodies are data ([#408](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/408)) ([73d857b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/73d857ba3461ecbf83dae81dfa68341055f8fcca)), refs [#406](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/406)
* **verify:** name the failing test in the report and keep the failing output ([#407](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/407)) ([0f373df](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0f373df73a6addd3cd2fb93c30e9ecf92f1ab78a)), refs [#403](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/403)

## [2.10.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.10.0...v2.10.1) (2026-12-20)


### Bug Fixes

* **init:** keep a declared strictness across kit init --force ([#391](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/391)) ([868ab2a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/868ab2ad46ba34494e399af5e12e1d52d78bffb0))

## [2.10.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.9.1...v2.10.0) (2026-12-20)


### Features

* **contracts:** Kit-issued verifiable completion verdict (TK-01) ([b8a9829](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b8a9829b5320ccb545807bad4f8c1d8b518a7bf0))
* **contracts:** verify a Kit-issued completion verdict (TK-01) ([87d27ce](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/87d27ce1bf7295418f5a97c33ca62c0e19375a98))
* **work:** pack.yields_to lets a generic pack step aside for a specific one ([3267b63](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3267b634422d240dc250a1183ab03309838da8f0))
* **work:** read project strictness from .ai-kit/project.yml (ADR-0052) ([#390](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/390)) ([432cb8b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/432cb8bf9ba6576b86dc5216090866d59b9d8065))


### Bug Fixes

* **contracts:** warn mode refuses what enforce refuses (TK-01 review B1) ([c4f4f35](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c4f4f359982966b2b942988569f8ae7ec0b23968))
* **stacks:** label browser-UI projects with their UI stacks only (ADR-0053) ([218f683](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/218f683ffcba35677602e4703658f6d4ef7c5b87))
* **stacks:** label browser-UI projects with their UI stacks only (ADR-0053) ([2af3b31](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2af3b3116b89140d5f6de565782d41afd078eecd))
* **work:** compare skill-name words case-insensitively ([9e932dc](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9e932dcf960346911755fc7cd3b7c5dbf0977b2b))
* **work:** load seam skills only for a boundary the request names ([b4ce611](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b4ce6115bed1e5a57bd7576ab81aab6bea486feb))
* **work:** read v3 adapter_skills entries as pack skills ([32deed6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/32deed6a6e840bd0f43671e894b14c41ceb3fcca))
* **work:** route named errors and raise/throw to debug ([8ebf9e7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8ebf9e7fe6dc4593c73d8293c8fbeda3733f8425))
* **work:** stricter language match, Windows-safe pack list, brief cap below one ([3d183a2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3d183a28f6f1d386f28d58083106f84e32dc0349))

## [2.9.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.9.0...v2.9.1) (2026-12-19)


### Bug Fixes

* KIT-024 to KIT-029 TDD evidence, chain policy, baseline action, host procedure, approval hardening ([#368](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/368)) ([3af9163](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3af91632d063965f9a40ca94d31412c793d3c96e))

## [2.9.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.8.0...v2.9.0) (2026-12-19)


### Features

* **opencode:** enforce kit policy in OpenCode through a guard plugin ([#363](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/363)) ([bd2e050](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bd2e050bdfca34235c15dd7045f15f88767166c0))

## [2.8.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.7.1...v2.8.0) (2026-12-18)


### Features

* **cli:** add kit lock sign/verify-lock commands (PR1d) ([38d5a30](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/38d5a3082818f66fceba0e180b2c7fd03cb80946))
* **cli:** kit lock sign/verify-lock (PR1d) ([051012c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/051012cc864dfe08f03415b6a202f94a1127d222))
* **contracts:** add schemaVersion to PackLockSchema (PR1 slice) ([#350](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/350)) ([13fd363](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/13fd3631114dc5bdbce41791ca1b6c4d6894cb3e))
* **ecosystem:** require sourceCommit and validate scanDate in registry (ECO-001) ([a53be0e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a53be0e776f84bb04be5568a78524a815987c24d))
* interactive SDLC workflow bridge (Workstreams A+B+C) ([#361](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/361)) ([1e5a9b5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/1e5a9b55310be41c4750cd1b60e3091ed6fdc3af))
* **REG-016:** generated registry evidence, run-date staleness and sourceCommit provenance ([8f058ac](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8f058ac904e488557444aee61e306fbef1289509))
* **registry:** generated per-repo evidence and staleness checks (REG-016) ([4be19f9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4be19f937bb9e27f340320bfe340341f082ecbb5))


### Bug Fixes

* **cli:** clear lock-sign lint failures ([20ef74b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/20ef74b859424e5cd5b039da5f05feac692750af))
* **core:** validate module cards, enforce journal proof for lessons, and improve exact-match gating ([f778ce7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f778ce7377f25fe6af499342e19db471da996936))
* **ecosystem:** enforce maxStaleness, type sourceCommit, fix lint (ECO-001) ([4845696](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/48456961927299bee692c7e603c3d61f644a2d8c))
* **reg-016:** keep the original error as cause when observe fails ([ca79966](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ca799667699d8224dd34f6c223d5c021dfaf6cb2))

## [2.7.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.7.0...v2.7.1) (2026-12-17)


### Bug Fixes

* **lint:** satisfy the two new @eslint/js 10 recommended rules ([cd64300](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cd6430074c991c8ac32afe96150b83c687c39391))

## [2.7.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.6.0...v2.7.0) (2026-12-16)


### Features

* **core:** add lightweight evidence verdict engine ([#338](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/338)) ([d6ba9dc](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d6ba9dc5b85bd359a27ad72ecb95ac211e9f9aac))


### Bug Fixes

* **core:** install signal forwarding before the fork (KIT-021) ([04071f3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/04071f3aa7fc957d90c60585e387f16f3dbcc54d))
* **core:** install signal forwarding before the fork (KIT-021) ([2e06f1a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2e06f1aaa3c245d8a39808b3fb54fce186bb9481))
* **packages:** exclude test sources from the tarballs (KIT-020) ([d957e50](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d957e50cb7e8dbda4d23df1bfcb0722f9342a9ce))
* **packages:** exclude test sources from the tarballs (KIT-020) ([d2cec96](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d2cec9616d873eef1e99e1c8c2a8444ccc18cc60))
* **testing:** declare vitest as a peer dependency (KIT-019) ([abd7fb8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/abd7fb81c2b0a9d375a355b195bd23f68be41207))
* **testing:** declare vitest as a peer dependency (KIT-019) ([acd85ba](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/acd85bac054dce479212c5296b358dc02c473900))

## [2.6.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.5.0...v2.6.0) (2026-12-15)


### Features

* **core:** host TDD write gate owned by the Kit (./tdd-gate entry) ([03292bf](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/03292bf699aa89fa1094650d14710902011d6562))


### Bug Fixes

* **core:** POL-06 evidence freshness for commit, push and pull request ([cbd51e3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cbd51e3547e7748f79ca4d781d5835101e19ec00))

## [2.5.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.4.0...v2.5.0) (2026-12-15)


### Features

* invariant-preserving context compaction (T4.3) ([0fb540c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0fb540c1c54ef3a458bc969bda8b04f4214c7787))
* invariant-preserving context compaction (T4.3) ([ab94fe7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ab94fe7cd91957abd0f0ce07a58d1b4d0f3e49a1))
* kit contracts, role/result contracts, worktree ownership, context tiers (XT-R1, XT-R2, T3.1, T3.4, T3.3k, T4.2) ([c9c2d6d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c9c2d6dea8524b2e05ab5aa84587e364d00d2845))


### Bug Fixes

* validate compaction budget (review [#329](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/329)) ([13f987c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/13f987c21c3486f48b618d8b5fa037e206920876))

## [2.4.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.3.0...v2.4.0) (2026-12-15)


### Features

* **core:** export the autonomy policy engine from the core root ([c9ce467](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c9ce467b5e34759cd5f06fb1347ecb9914dd914b))
* **core:** export the autonomy policy engine from the core root ([8566d9b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8566d9b147a1517d6e764a6149440d7b16da0797))
* **core:** lightweight dependency-free autonomy policy entry ([9ef9d39](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9ef9d396caed1b827a407f312b6e66c3f7d5e27a))
* **core:** lightweight dependency-free autonomy policy entry ([ae89745](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ae897457560bad17c984bfb0f3635482dca46d4d))

## [2.3.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.2.0...v2.3.0) (2026-12-14)


### Features

* **ci:** enforce plugin version consistency and bump-on-change ([3889547](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3889547737005099bde51c2abb0266c96ec5f48f))
* **contracts,core:** primary-stack commands, composition, and fail-closed manifests ([235ce56](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/235ce569d4378ecaa2158b225b7f0aa52158ee09))
* **contracts,core:** primary-stack commands, composition, and fail-closed manifests ([#318](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/318)) ([235ce56](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/235ce569d4378ecaa2158b225b7f0aa52158ee09))
* **contracts:** declare primary-only commands, exclusive tools and composition ([9e1682c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9e1682cd11baaf5d9dd3d4b7d5de31115e20bab3))


### Bug Fixes

* **ci:** report only the missing version when plugin.json has none ([2bc2d26](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2bc2d26a28be3ec522a24f37d5a8de7d61813c56))
* **core:** a package.json that is not valid JSON fails the scan ([9527c61](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9527c61f392e386188edd6952637d9e0d0d1b20c))
* **core:** report an unreadable package.json as unreadable ([fbc93a9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/fbc93a92df8facc1eb6ccef856cee8698217f817))
* **plugins:** bump sdlc-guard and secret-guard to 0.10.0 ([93cd42b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/93cd42bf0f7049eea83691b59483700aab10daa6))
* **plugins:** enforce plugin version rules and bump the guards to 0.10.0 ([cad326c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cad326cfe4c5a72f87212b13043a75eb5f7d675b))

## [2.2.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.1.0...v2.2.0) (2026-12-13)


### Features

* **ecosystem:** govern Claude settings writes; report packs, code intelligence and kit-bridge status ([#316](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/316)) ([c82af7b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c82af7b7bc621e5f20f7236f46edbd46f83edcd4))
* **sdlc-dashboard:** add Metrics and Delivery tabs and marketplace listing ([b813613](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b8136134763e730ba8defd5f6c58e2c178668e62))
* **sdlc-dashboard:** add Metrics and Delivery tabs, list in marketplace ([c91bafa](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c91bafacac0a19af30557433308903168ffefaac))


### Bug Fixes

* **sdlc-dashboard:** refuse at compile time a tally value outside its keys ([72354d4](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/72354d4d98e73696cdbc8d00f6b6e8cc8b8f8e1f))

## [2.1.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v2.0.0...v2.1.0) (2026-12-13)


### Features

* **ecosystem:** linking slice — review integrity, clarification gate, cross-host commands, packs ([d8dee99](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d8dee99cc605e7dc5d0e06deb1ee84d43943061a))
* **ecosystem:** review integrity, control-plane guard and host commands ([cc3bf1b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cc3bf1bf603675c8dc2f42e2a778124229f396b7))
* **host:** ship Cursor project commands and record unverified formats ([c81f3bb](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c81f3bb0377b0f35bd405aa96e95433476b5fe05))
* **kit:** pin plan, spec and profile at start; accept changes as one decision ([217c66f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/217c66f96a3e17d5a83f2820e8f1e0fc7174aa41))
* **review:** add review-status/1 verdict and freshness contract ([523550f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/523550f2a98802d8a25d5b67b99a30162a95a1d9))
* sdlc-dashboard live mission control over snapshot schema v2 ([ffd4abd](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ffd4abdc58e330ef65264ad913aeb15099ecdc00))
* **sdlc-guard:** govern agent writes to control-plane state ([ed426b6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ed426b69d01b10ae3cc21c64ef91e67ab4ad6197))
* **sdlc-guard:** govern Bash writes to control-plane state, fail closed ([d040378](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d040378923936f173796eab2919e99642ed1ffd5))
* **sdlc-guard:** govern kit-state relocation and runner human-only calls (B-01 c) ([f1046df](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f1046df2e06028a9d2a0efaf073fdbd55738af07))


### Bug Fixes

* **core:** a run whose builders throw no longer aborts the dashboard snapshot ([db37e9c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/db37e9c97fbd2278e0de9fe65fced1d2630503d0))
* **dashboard:** accept the fixed-pending-verify review disposition ([22b1633](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/22b16338de2597c5a3d739633b3954a16b2a01f3))
* **kit:** a review fix is verified only by re-collection on changed content ([8629705](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8629705a594618e473a2f44f4d6e3b54fd96673a))
* **kit:** refuse tampered control-pin journals (B-01 c) ([4e5bfb3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4e5bfb3c463dc5e2887554f5194bd4f51f2c858a))
* **kit:** register elicit --exempt as a flag-gated human-only entry ([0ecc51e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0ecc51e70be07232f90ceda52a31bcbd2b772d1c))
* **plugins:** align four capabilities.json versions with their plugin.json ([193f379](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/193f379db46e2cc8ebc239fb14f20e7eb25a0185))
* **sdlc-dashboard:** a failed live-state write keeps the timer armed ([b2f7174](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b2f71740ec5086cc13af259ca8c0a98daf9e14e1))
* **sdlc-dashboard:** a stale poll tick no longer cancels a newer timer ([656525d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/656525db6a421c4c39431235b3240723c77a735d))
* **sdlc-dashboard:** accept the human.clarification action ([05d37bb](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/05d37bbe6eb6286482dffaf7599965778ad06109))
* **sdlc-dashboard:** clear the open flag when the pane does not draw ([89b2ae7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/89b2ae7b0359da31399152332135c52c29e915ce))
* **sdlc-dashboard:** keep subagents visible on Activity without a run ([3a84415](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3a8441573d1afee72bbc2d8200b2a800d6c100d0))
* **sdlc-dashboard:** retire the polling state when its timer cannot start ([2d6a740](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2d6a740416a885f849bad94c867df97052179290))
* **sdlc-dashboard:** show the newest agents and close three edge cases ([d6d3c54](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d6d3c54a84d02e9031e87870d8947b005749ec9b))
* **sdlc-guard:** default decideControlPlaneWrite to repository-relative paths ([9e77f3d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9e77f3d7d2175a78aeae6437d4de73ee73e6bf81))
* **sdlc-guard:** scope the global-config rule to outside targets; name every Bash reason ([c6b2491](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c6b24918d9c69311572cf560075eac4bfe1c46b1))

## [2.0.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.32.1...v2.0.0) (2026-12-12)


### ⚠ BREAKING CHANGES

* retire the kit-internal CI agent — one CI authority (CD-01)

### Features

* application recovery and interruption/resume proofs ([5d3cada](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5d3cada8b4a745ef4eb7d2fd5c01af5048fcaa3f))
* application recovery and interruption/resume proofs ([478fe64](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/478fe64997619f3f112e88854aa3429716e73f14))
* autonomy policy engine — POL-01..12 rules and strictness modes ([1a2ea9c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/1a2ea9cc9a22a9ebecbe5fcb63d54043bab2985d))
* autonomy policy engine — POL-01..12 rules and strictness modes ([2465a8a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2465a8ae9aaf425b315269be8f47b39cf15e9552))
* control-plane contracts authority — fingerprint, schemas, ports, CD-01/CD-03 records ([edf0773](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/edf0773c25ae3d8b87cb20b9c4d3f00dbd0163c9))
* control-plane contracts authority — fingerprint, schemas, ports, CD-01/CD-03 records ([0c3bdce](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0c3bdcee699d54bf93d0a635da5e9673e883348f))
* DAG ownership map — disjoint write ownership enforced at plan validation ([94f3502](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/94f350256ebe497c838f16ee9497ab28fef81640))
* DAG ownership map — disjoint write ownership enforced at plan validation ([271062c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/271062c2eee0b10b26c60d771823078b1f9e44e5))
* impact-based verification selection and recorded red exceptions ([4a386d0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4a386d0ccdd9d8f4cb0c4d1eb27043dfbbebf114))
* impact-based verification selection and recorded red exceptions ([e7b7dbb](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e7b7dbbdf56e45eeb686670c9a091798e7751335))
* NEMESIS v1.0.0 Phase 1 control-plane foundations (K1/K2) ([cd55630](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cd55630bddaaead7ce54cd086931f0d84ce5866f))
* NEMESIS v1.0.0 Phase 1 control-plane foundations (K1/K2) ([76bdf5c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/76bdf5c4e675ef2c430f777cbe361e8e6e148a4e))
* port-based discovery engine with path budget and profile activation ([0f1a4cd](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0f1a4cd70b62f4247d84fdac1fd29f575e4e5a2f))
* port-based discovery engine with path budget and profile activation ([f8628a6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f8628a6eb05631dd16a5ca6d6b3eca9887fc0e28))
* retire the kit-internal CI agent — one CI authority (CD-01) ([59dfc27](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/59dfc27a74d1c76fbb0c59b5a0343188291c43bd))
* reviewer independence gate and release readiness verdicts ([58c9661](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/58c966127d066074afe8c927112150edaf2536e7))
* reviewer independence gate and release readiness verdicts ([cc1e31b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cc1e31bbb1a4453e4602478224e346a1109083d0))
* ST-* state model mapping, table-legality proofs, application checkpoints ([a0a74c5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a0a74c509144990e2f34930b474fd0045f72c141))
* ST-* state model mapping, table-legality proofs, application checkpoints ([fb384f9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/fb384f9c53d68f5e26c8cd5d93a1044b39b60e46))
* task-contract/1 validation, append-only amendments, G-INTAKE wiring ([5fa1ccb](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5fa1ccb12b6306eb91b495e8f00f2b804f18616e))
* task-contract/1 validation, append-only amendments, G-INTAKE wiring ([0166851](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0166851feff0acedd07b7bdcfbff2a5a8cc0cea0))

## [1.32.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.32.0...v1.32.1) (2026-12-12)


### Bug Fixes

* **ci:** vendor ci-agent quote-check fix ([df1f1c9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/df1f1c9203b24e4c10fe6be12cfa09f57a8efb7a))
* **ci:** vendor ci-agent quote-check fix ([37bf882](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/37bf8827fa5e51d53def1f768b086dcd745320ce))

## [1.32.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.31.0...v1.32.0) (2026-12-12)


### Features

* **core,cli,contracts:** first-party stack packs and the generic code-intelligence command (ARCH-11 tail, ADR-0045) ([0ad6bd2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0ad6bd2efe2e010cbbb812f4bb76a486c9e90e0e))
* first-party stack packs and the generic code-intelligence command (ARCH-11 tail, ADR-0045) ([54b3ef5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/54b3ef5144e9466d960c1d1fc4afe12593cd855e))


### Bug Fixes

* **cli:** realpath the repository root before resolving pack evidence ([29a1fee](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/29a1feecce085dc61468ced198b4900c01678efa))
* **contracts:** neutral serverId inference for hand-written codeIntelligence sections ([598478c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/598478ce0c3349fc87445546aa8617d603611d25))

## [1.31.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.30.0...v1.31.0) (2026-12-12)


### Features

* **bench:** the real agent arm — ticket delivery + kit-orchestrated runner (BENCH, ADR-0044) ([ca2a31e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ca2a31ec859a6364fd44415965c4a78cb87c7537))
* campaign final batch — PORT-10/9/11/8, BENCH, ARCH-11 (ADRs 0040-0044) ([7fd1d31](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7fd1d31aab80f34e80dc8fb72b1ec1b9a622c484))
* **cli:** human-only command registry — one list, dispatcher-enforced, guard-belted (PORT-10, ADR-0040) ([3777694](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3777694f4f32e2f1ae1ebe308615ae4d076a9c8e))
* **core:** context packs per delegate — module cards with honest [STALE] (PORT-8, ADR-0043) ([79dfeac](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/79dfeacd6506f7bb36e497252b6c21a65cb21354))
* **core:** near-clone gate at plan validation (PORT-11, ADR-0042) ([aa64d68](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/aa64d6861e6d5cb49bd261c229591b722675e7f6))
* **core:** story kinds with dynamic gate sets (PORT-9, ADR-0041) ([cf454b6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cf454b658dd32e779529089bfc5ebbd9d55ad0eb))

## [1.30.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.29.0...v1.30.0) (2026-12-12)


### Features

* **core:** guarded self-tuning loop — journal-derived scorecards, human-only decisions (PORT-7, ADR-0039) ([e600894](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e600894a27fd85ceaa8a257fda3bbfb8cee64d71))
* **core:** guarded self-tuning loop — journal-derived scorecards, human-only decisions (PORT-7, ADR-0039) ([e0d8ffb](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e0d8ffb6515bcc1d75163de7fe9d9736c868d81e))

## [1.29.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.28.1...v1.29.0) (2026-12-12)


### Features

* **core:** protected lesson lifecycle — human-only activation, trail-proof injection (PORT-6, ADR-0038) ([20e503b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/20e503b641e14835fcaf205acf119e1fc2434a0a))
* **core:** protected lesson lifecycle — human-only activation, trail-proof injection (PORT-6, ADR-0038) ([e9e563a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e9e563a4f0c763bc3fb982cec4670025bdeed5a4))


### Bug Fixes

* **learning:** unique tmp names for memory and experience atomic writes ([a3e6169](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a3e616948d4ef098e2ae34692d382da4c19bbbf1))
* **learning:** unique tmp names for memory and experience atomic writes ([68a24ab](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/68a24abce5fef9a55fd9d89dc83a8f8c71e1c9fb)), closes [#277](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/277)
* **workflows:** unique tmp name for the application persistence store ([94a0eaf](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/94a0eafac2cf1d0e8f64fc0c9fbf544babf3bbc7))
* **workflows:** unique tmp name for the application persistence store ([cfd7504](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cfd7504b09ba2d5dd35d9d9aad3e98396cc09aa5))

## [1.28.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.28.0...v1.28.1) (2026-12-11)


### Bug Fixes

* **ci:** retry npm publish per-tarball on registry-side transient errors ([4a6c6cb](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4a6c6cb9cb5a4a2b8b8701c01514aa101c52d82a))
* **ci:** retry npm publish per-tarball on registry-side transient errors ([dc6a67f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/dc6a67f6cd8aca0d94b06555a3277401289ec1ee))

## [1.28.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.27.0...v1.28.0) (2026-12-11)


### Features

* **core:** gap/attempt memory with stuck detection — stable gap IDs, never-repeat replay, oscillation naming (PORT-5, ADR-0037) ([d2c5be4](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d2c5be4fe0788642c0247a61b67eff698aabaa3d))
* **core:** gap/attempt memory with stuck detection — stable gap IDs, never-repeat replay, oscillation naming (PORT-5, ADR-0037) ([d05e8f7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d05e8f7e1f77be80b89340fa009c1ff87cc0e379))

## [1.27.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.26.0...v1.27.0) (2026-12-11)


### Features

* **core:** route verification commands through the container isolation driver (issue [#49](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/49), first increment) ([c9ab4b2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c9ab4b2b1cf44de9915751dd7b1395ba1da76a4c))

## [1.26.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.25.1...v1.26.0) (2026-12-11)


### Features

* **core:** budget ceilings in the NextAction protocol — economy-mode text at 70%/90% (PORT-4, ADR-0036) ([6f8b9c2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6f8b9c243e58d937beea452e122a0e3b344e1eaa))
* **core:** budget ceilings in the NextAction protocol — economy-mode text at 70%/90% (PORT-4, ADR-0036) ([7a81e70](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7a81e703a86338211007aa1a7f442ac63a66aa11))

## [1.25.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.25.0...v1.25.1) (2026-12-11)


### Bug Fixes

* **ci:** vendor ci-agent inline-anchor fix ([304474a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/304474a42109cb30b59248321e8787521ea23048))
* **ci:** vendor ci-agent inline-anchor fix ([5ff9cec](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5ff9cecd5340cc37a7e06f0a3fa0bacc574afbd6))

## [1.25.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.24.0...v1.25.0) (2026-12-11)


### Features

* **context:** session-start brief — kit context --session + SessionStart hook (PORT-12, ADR-0035) ([bfbc7a0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bfbc7a0c9f79354f8a27db21358b8ea71d06b1e4))
* **context:** session-start brief — kit context --session + SessionStart hook (PORT-12, ADR-0035) ([368422b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/368422bc3fff4fefda4243f1767c8e173fc93292))

## [1.24.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.23.0...v1.24.0) (2026-12-11)


### Features

* **verify:** stop-hook quality gate — feedback loop, progress digests, skip-if-unchanged (PORT-2, ADR-0034) ([c5c6ae0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c5c6ae0b2a41121ebd0d098205f54d97faaa9f65))
* **verify:** stop-hook quality gate — feedback loop, progress digests, skip-if-unchanged (PORT-2, ADR-0034) ([902086d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/902086d53ad9ce95fd25c7e91d900192e163584a))


### Bug Fixes

* **ci:** vendor ci-agent review-output fix ([88332a7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/88332a74dd94065d28f025672781a49f51ac7306))
* **ci:** vendor ci-agent review-output fix ([49778e2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/49778e2cb07ac7493a96138b3b406af8d0384b65))
* **plugin:** classic hooks.json wraps matchers under "hooks"; lint fixes ([0d9a895](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0d9a8959c2297f4ea3503e894ee1f9f653c103ec))

## [1.23.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.22.1...v1.23.0) (2026-12-11)


### Features

* **core:** hash-lock acceptance criteria at grooming (PORT-1, ADR-0033) ([c87d986](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c87d986df0b0bf9d95de3dd565a6566c7875e5d0))

## [1.22.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.22.0...v1.22.1) (2026-12-11)


### Bug Fixes

* **ci:** skip AI autofix when the failed run has no live PR to attach to ([48f035f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/48f035f058f81c480b6e1c313b9a3fec38e318cf))
* **core:** evaluator reports a line-aligned 'after' for changed assertions ([0623b73](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0623b7304fa19430fad67859b69b0dc61d54d61b))

## [1.22.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.21.0...v1.22.0) (2026-12-10)


### Features

* **ci:** architecture gate scans plugin tests/ and registers stubs+mods (ARCH-03) ([733abd3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/733abd34707347342413c0c71597f6757485b446))
* **ci:** architecture gate scans plugin tests/ and registers stubs+mods (ARCH-03) ([16b24e2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/16b24e2ac84008135c4a412e970f80f631d6be67))
* **core:** finalize reconciles qualifying state records against the journal (WF-01b) ([b5bea1b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b5bea1b5cb47583b41276928b038b9030baa8c18))
* **core:** finalize reconciles qualifying state records against the journal (WF-01b) ([c47e07b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c47e07bfcf1082462521be01e4a2aa5dd897eedf))
* **core:** hash-chain run-state records; tampered evidence fails the load (WF-01a) ([3aa7b0a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3aa7b0a6f05d96fa534bd1483ef1632187b514ee))
* **core:** hash-chain run-state records; tampered evidence fails the load (WF-01a) ([9900c79](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9900c7977af69fa22b542648b09c12aac0334ca3))
* **journal:** persist a tail anchor at each append; --verify detects truncation (WF-05) ([#240](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/240)) ([1110a6a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/1110a6a51acda32f2210a57ed12f99b34cc075e2))
* **planning:** validate-plan refuses fabricated and flags untargeted verification commands (WF-02) ([19cdfe2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/19cdfe23d78cead8333fbd86edde6f0f81a71af7))
* **planning:** validate-plan refuses fabricated and flags untargeted verification commands (WF-02) ([193d410](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/193d410af2484cd9d1369857dbefa3abb2522c95))
* **review,skills:** add develop workflow stage and deterministic local review targets ([#230](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/230)) ([44c27d1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/44c27d17b52986079356b08df892c619b0886367))
* **review:** add first-class evidence-gated code review with Ruby/Rails support ([#220](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/220)) ([6a50767](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6a507672f13067cabee85771215233fd8176c1cb))


### Bug Fixes

* **cli:** dispatch &lt;cmd&gt; --help to the command, fall back to global help ([#229](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/229)) ([8e45fd2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8e45fd2c4cdac0467d65343105c4843aaa710a4a))
* **cli:** enforce and document the Node &gt;= 22 floor ([#221](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/221)) ([980fae9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/980fae93e29442fc271f1c5b8b41e2cc3d347761))
* **cli:** keep doctor help text technology-neutral (BUG-003) ([#239](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/239)) ([8e89d57](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8e89d576ef916121adb284e18b21093d9f3e38b9))
* **core:** journal a distinct dry-run finalize status; next-action skips it (WF-07) ([26fda47](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/26fda47e61a9874aabc12f6dea0c25392b59b33d))
* **core:** journal a distinct dry-run finalize status; next-action skips it (WF-07) ([1ef7f19](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/1ef7f19c95519a284702a66d4b07fefeca518d8d))
* **core:** run.completed requires the last finalize to have passed ([#233](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/233)) ([1de28c6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/1de28c6534172d16664b9fee0c7aa56bbfc588b0))
* **core:** share ownership-aware directory lock ([7ead8d6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7ead8d6e63b1cea6b4a220f548365d4ac66a88b8))
* **persistence:** serialize journal appends, protect corrupt execution records, and block dirty worktrees ([#226](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/226)) ([921a34d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/921a34da23b55a088d09e0da540dfc78e4477dcf))
* **planning:** keep targeting.ts technology-neutral ([279c90e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/279c90e800ab1cf36715e2e31034b9e88cd91609))
* **secret-guard:** make the ignorePaths write-side skip an explicit, logged allow ([#236](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/236)) ([26872de](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/26872de48ecb2998a40d4f3618839f9c4400bcd1))
* **security:** Phase 0/1 trust & correctness hardening (HARD-001..004) ([#224](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/224)) ([c50b447](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c50b4470ce72892e950c634900781a21615729c1))
* **sec:** vendor the ci-agent action in-repo (SEC-01) — consolidated audit-backlog PR ([#253](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/253)) ([4efe90c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4efe90cb94534d0624e14ffaf3304b88ee7325b0))
* **tests:** align fixtures with the WF-02 plan gate ([ffc4d21](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ffc4d2196f0d1e4deaa6dc2b49a075be3b978117))

## [1.21.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.20.0...v1.21.0) (2026-12-09)


### Features

* **cli:** kit import tasks converts a Spec Kit or OpenSpec tasks.md into a plan ([#218](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/218)) ([9b72105](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9b721051431da6448f955e2eab7858c4b52e238f))

## [1.20.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.19.0...v1.20.0) (2026-12-09)


### Features

* **cli:** kit import openspec converts an OpenSpec change ([#214](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/214)) ([6ba04f7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6ba04f7de07c47a23a4c83e9393bba366cf5ce0e))
* **cli:** kit import spec-kit converts a GitHub Spec Kit spec.md ([#213](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/213)) ([473dbd7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/473dbd7a86cc2703296ed559ae15d06efdde4ee7))
* **cli:** kit start, one-command onboarding, plus an honest host status matrix ([#212](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/212)) ([80974c7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/80974c73a7e8c0400a7b62f22784bd2ebfbe02d0))
* **contracts,core:** add S1 protected acceptance contract evaluator ([#210](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/210)) ([a4bd591](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a4bd59174fddafd2c2587f0badc8b5b7200ca5bd))


### Bug Fixes

* **init:** derive Node lint, typecheck and build commands only from declared package.json scripts ([#215](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/215)) ([177292d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/177292d52e4295c375e3812db8d071132be928ed))

## [1.19.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.18.0...v1.19.0) (2026-12-08)


### Features

* **code-intelligence:** enhance feature impact collection by tracking working-tree changes ([b7782c9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b7782c9106e645dc5fc814b83f1c3858c13c3b9a))
* **code-intelligence:** improve feature impact analysis with committed file tracking ([75ea90c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/75ea90c1ad36bea76ee84ed1fb00bbb79ea471e7))
* **hosts:** bundle runtime plugins in CLI and expand multi-host setup ([add57cd](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/add57cdd10b295e72d1cbf35549b40eed902816c))
* **kit:** global state root, narrowed attach, state-root command, RFE contract pin ([#201](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/201)) ([025b836](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/025b83626ccec0221c0e7da4017a638130b34306))


### Bug Fixes

* **marketplace:** declare the audit-visualizer capabilities and list it ([5da957c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5da957c338d914e2da6c57a1d9a95fdeec734722))

## [1.18.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.17.0...v1.18.0) (2026-12-07)


### Features

* **profile:** require Reuse Decisions for every Rails feature ([#197](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/197)) ([777e107](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/777e107353f7e2c4cbf91339d035636ce772e3b8))


### Bug Fixes

* **profile:** a Rails repository with a Node frontend keeps Rails verification ([#195](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/195)) ([358b790](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/358b790d4395a4d702b1334e6a7d5232210b8f7a))

## [1.17.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.16.0...v1.17.0) (2026-12-07)


### Features

* **host:** claude-code project install writes the kit MCP server to .mcp.json ([#194](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/194)) ([ae90f99](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ae90f99078a43a278720218e207c2d7e9eebaab6))
* **host:** kit host install cursor writes the kit MCP server ([#189](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/189)) ([aba35d6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/aba35d6324b3756b4eeaa2275d1514d4baa52317))


### Bug Fixes

* **ci-agent:** address issue [#185](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/185) (attempt 1) ([#186](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/186)) ([e59f756](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e59f756ed8676da81175b3911bc5392287988f35))
* **host:** shared procedure uses the kit_code_* tools, not raw rfe_* tools ([#191](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/191)) ([11b7a83](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/11b7a83136109213a6cf8858312de64ddd8396af))
* **rails:** derive Rails test and lint commands from the repository ([#193](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/193)) ([3460893](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3460893e0f70dc38057738fdd1e4b83cfd57ac57))
* **rails:** one failOpen default for every Rails write path, true ([#192](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/192)) ([88fa096](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/88fa096bb7ba315809d882476b612cc3d8f211fb))

## [1.16.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.15.0...v1.16.0) (2026-12-07)


### Features

* **rails:** show RFE caller verification in code-intelligence answers ([#184](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/184)) ([6198c7c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6198c7cb8f06d75e15048709ebea717fbd04bdcb))

## [1.15.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.14.0...v1.15.0) (2026-12-07)


### Features

* **rails:** setup creates a missing profile; doctor checks RFE grants ([#176](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/176)) ([ca0b87a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ca0b87a4197a0417db4d59e714ffea994e25cbe5))

## [1.14.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.13.0...v1.14.0) (2026-12-07)


### Features

* **cli:** add kit code, a JSON entry point to the code-intelligence tools ([#174](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/174)) ([db7c62f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/db7c62f00af5441de8b5c722155be2abe16c9b3d))

## [1.13.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.12.0...v1.13.0) (2026-12-06)


### Features

* **bench:** optional runner setup and grader overlay ([#46](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/46)) ([9047f93](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9047f9308f056aafc987a052b24ad05111d3b364))
* **cli:** user-level MCP registry, gateway, code-intelligence tools and kit rails ([025da83](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/025da834b65909f29a188bfac26f3cde9f1ede3a))
* **contracts:** provider-neutral code intelligence and gateway tool contracts ([3b0c27e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3b0c27e0fa521fc94fc027355d702b585eaeafba))
* **core:** map RFE responses to the provider contract and persist codeIntelligence ([692aaa0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/692aaa07fd232a1a8fc284e37c2c2e6f660e04d6))
* graduation threshold, measured-routing rules, telemetry observations, local knowledge bundles ([f570efd](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f570efdb60397053f33bc32b543df9a4837855fd))


### Bug Fixes

* **cli:** report a provider refusal as a refusal, and caveat static caller answers ([2d0e242](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2d0e242785afad732290fbfe129ca127b91d54e1))
* **core:** analyse changed Rails classes under their own names ([ae09326](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ae0932645effdb1cfaa018bee3c6d1e09b4a2766))
* **core:** anchor symbol impact to the symbol's own name ([92caf3e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/92caf3e0e46bb94d4d8601204ad50c9e7adcc03f))

## [1.12.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.11.0...v1.12.0) (2026-12-06)


### Features

* **contracts:** graduation lifecycle and policy for learned rules ([60816f8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/60816f8240e1eb3749ed11fd25d3639e5e55b01f))
* **core:** fail-closed graduation gate driven by hold-out bench deltas ([74dd2c3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/74dd2c32e2cd9fd2df369525172daafef92f96d9))
* **knowledge:** export only graduated memory entries ([df27856](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/df278565e01aa8793969796dabd056a85303932c)), closes [#50](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/50)
* **learning:** graduate only on a delta whose 95% interval clears the minimum ([10e3a25](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/10e3a25711a9fc9321ba74f50471a7102439e4be)), closes [#47](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/47)
* **learning:** journal memory graduation and apply bench deltas from the CLI ([14cd7be](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/14cd7beda125d27805f49affa80e391a92d976c1)), closes [#47](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/47)
* **memory:** show graduation state and bench evidence with kit memory --engineering ([b9b72e0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b9b72e0fb70a548082e1f7acffe9089ba8f38ed7)), closes [#47](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/47)


### Bug Fixes

* **code-intelligence:** keep rfe_refresh_graph out of the read grant and name the tool on bad output ([a076103](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a076103aad3e4df9e7dca3026c1b37ba44b4c5bd)), closes [#144](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/144) [#147](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/147) [#151](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/151)
* **init:** keep a project's own release channel and kind on re-run ([0447737](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/04477375283a255c9a8dca5432a96610bbb164e5)), closes [#154](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/154)
* **init:** make the proposed-diff preview agree with the write decision ([5cc605b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5cc605b790558b5c98272021892c8e5e03abb186)), closes [#155](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/155)
* **learning:** retire unevaluated candidates past their TTL, and only candidates ([18001b5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/18001b5e0f3d07733b4dc4e36372e7c07fb06447)), closes [#47](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/47)
* **mcp:** bound tool-listing bytes retained across pages ([af23517](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/af235177b2d5497480846fe6ef24c331c397c58f))
* **mcp:** bound tool-listing bytes retained across pages ([9c34b61](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9c34b612e64460454dc402cb9cadb0fb07a95fdb)), closes [#140](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/140)
* **mcp:** refuse a null or scalar tool result as result_malformed ([4816402](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4816402e175f5b84e58003f2f5ed5e16a1c4a8ed)), closes [#141](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/141)
* **registry:** reject non-string values in the registry validator ([6b1bd1a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6b1bd1aeb5a936582874fcce8a701edd7e10f2dd)), closes [#148](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/148) [#149](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/149)

## [1.11.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.10.0...v1.11.0) (2026-12-05)


### Features

* **code-intelligence:** wire Rails Flow Explorer into feature verify and add reuse decisions ([#158](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/158)) ([b59e27a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b59e27ab056bc8212731d752c523a83bb559a22c))

## [1.10.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.9.0...v1.10.0) (2026-12-05)


### Features

* **code-intelligence:** integrate Rails Flow Explorer provider via external-mcp ([#143](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/143)) ([f708ede](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f708ede2f283072cfa6edc8b16af6f167a0d136b))
* **profiles,ci:** complete project profile CLI wiring, SHA pinning, and CI-006 migration ([#153](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/153)) ([3dffc40](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3dffc40ac7d0011c41a5e82408481f82ccf72fee))


### Bug Fixes

* **mcp:** hold the ledger lock by a claim, and reclaim it only when its holder is gone ([#146](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/146)) ([8c829e6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8c829e62dfbc75ff03413bd3274db0de19c2f128))

## [1.9.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.8.0...v1.9.0) (2026-12-05)


### Features

* **ci:** packed-consumer verification for the public npm packages (D4 / REL-004) ([6bdc521](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6bdc5218c8865a807a84e0123479168f8dfe522e))
* **ecosystem:** reusability foundation — registry, ADRs, profiles, guides, sync checks ([a20fd4b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a20fd4b3b43a883fd93dd3bc4ab199c4233a88ba))


### Bug Fixes

* **ci:** quoted import specifiers in the consumer probe (ADR-0029) ([978edde](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/978edde8c02d8f952506d11d7c808b7ec4de1547))
* **ecosystem:** read trailing comments on uses: lines, so an unpinned action cannot escape the pin audit ([fbc4dce](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/fbc4dce793671a297a50e21583007177e8bfdb9e))

## [1.8.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.7.1...v1.8.0) (2026-12-05)


### Features

* **mcp:** refuse malformed external listings and results by name, and bound output in UTF-8 bytes ([eaeafc0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/eaeafc02668d6649b6241db8564c732b15a752ec))
* **mcp:** verify external client over the SDK in-memory transport and enforce SDK boundary ([a2ded0c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a2ded0cc821f67ecdb1e7a9a21819c8910152ff0))


### Bug Fixes

* **ci:** read regex literals in the boundary stripper, so a regex cannot blank real code ([7c5f8ee](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7c5f8eea9d6e9772db81c341c80d6f68c28d6185))
* **ci:** skip missing SDK scan dirs in the architecture check ([8566f5d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8566f5de975221b231af8ffdc01eadcf4958ac62)), closes [#139](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/139)
* **ci:** strip comments, catch space-free statics, and walk the repo root in the SDK boundary ([abc71ab](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/abc71ab4cc84b735fc11e04869e58234eddc74e2))
* **mcp:** reject an empty listing cursor up front and cap the listed total ([4679ca2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4679ca2bee1367b9748b2c915485a4cb1e3bec9a))
* **mcp:** walk the whole repo for the SDK boundary and read no-whitespace imports ([d9e85ee](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d9e85ee097749e197cc78d5f90adbd8b0736a557))

## [1.7.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.7.0...v1.7.1) (2026-12-04)


### Bug Fixes

* **test:** assemble email fixture from fragments to clear email scan finding ([#137](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/137)) ([9fdcaac](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9fdcaac4590366439ada9c155f75b6ec2d49f917))

## [1.7.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.6.0...v1.7.0) (2026-12-03)


### Features

* **cli:** surface the cross-cutting persona pack across kit skills ([a7ae439](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a7ae439355bd2b8e9c98685fad8b9a8cbfc324b8))
* **core:** register operator-persona-skills as a cross-cutting persona pack ([f83c6bb](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f83c6bbb5c5ba95fbfd6ef0bd6f18a8e30ea7990))
* integrate operator-persona-skills as a cross-cutting persona pack ([a4cc1e4](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a4cc1e41b41074e3a09632dbad5e8b9ccc1e873f))


### Bug Fixes

* **cli:** render each pack's own license in the skills list ([5ec615d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5ec615defe38a08a53edbe5f4a65b838511936c4))
* **cli:** separate language packs from cross-cutting personas in the skills summary ([509a2aa](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/509a2aa3b40aaab6b43b00a6fa579c9d345a6bd1))
* **cli:** skip-proof the persona install fixture and render uncovered stages as '(none)' ([ebcd2cf](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ebcd2cfc65e8e25c481329a01fb6feb273fffb83))

## [1.6.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.5.0...v1.6.0) (2026-12-02)


### Features

* **mcp:** move to SDK v2 and add a policy-governed external MCP broker ([e42efbc](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e42efbcc8b34dc5403c401fa724921bb80696e2f))

## [1.5.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.4.1...v1.5.0) (2026-12-02)


### Features

* kit audit command, maintainer audit commands, and an audit visualizer mod ([c89d70f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c89d70fad24838948a0df895bae794638b33604e))


### Bug Fixes

* **audit:** address the review of c9b5141 ([942ecf8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/942ecf871b4a12defc401b1668a19d3c224dfec9))
* **audit:** bound the status read at session start ([38f8126](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/38f8126550438d823075a72cc5db2d934916e846))
* **audit:** count unreadable findings on the status line, and pin help for each subcommand ([a391553](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a391553262a9a664254413939ab9b248bf3e05a3))
* **audit:** refuse arguments a subcommand does not take, require a kit marker, bound the status child ([5bd6fc7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5bd6fc7e0ea3d8fe35a644c7fd9e511b64c56a0a))
* **audit:** refuse null report counts and report missing instruction files ([b3307e8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b3307e8c92e3519882415f531ad787ec27572788))
* **audit:** refuse unknown options and a --dir with no path ([56cc2f2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/56cc2f2794e56afc84d8996ff43f2c10bbd9f505))

## [1.4.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.4.0...v1.4.1) (2026-12-01)


### Bug Fixes

* **ci-agent:** refuse a fork head before any commit is read ([bdcebb7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bdcebb7bdbe498e6035abeb80f4fff80f1e6eb8d))

## [1.4.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.3.0...v1.4.0) (2026-12-01)


### Features

* **ci-agent:** push low-risk review fixes to the same pull request ([4026b0d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4026b0d55d3ab2581b6798dba428614f2c0fcae9))
* **ci-agent:** push low-risk review fixes to the same pull request ([d02f163](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d02f163c394b7269b2939d6ee3b6d5143cba44bb))


### Bug Fixes

* **ci-agent:** accept only the installation refusal on /user, break closing keywords whole ([508fa99](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/508fa99fe33c3cf7c60190040a46acacbff91ab5))
* **ci-agent:** accept only the installation refusal on /user, break closing keywords whole ([e7bb92b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e7bb92b7a5847503b67d0cfaf84187de68a9b1dc))
* **ci-agent:** anchor each suggestion to a shown line and its current text ([628ab71](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/628ab71aca0a39cbc543e25782a997ad85994cd2))
* **ci-agent:** break a closing keyword after a hyphen or dot when a reference follows ([bb56949](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bb56949d9f1f391788f312b571b1cb338b4ebc90))
* **ci-agent:** break a closing keyword after a hyphen or dot when a reference follows ([721f634](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/721f634cd42ea6a14fb44cc116863b40ac58e091))
* **ci-agent:** break a closing keyword glued to its reference, and cover scheme-less issue URLs ([c57bf18](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c57bf18709e86cf078ad3f64857bdec731386a53))
* **ci-agent:** break a closing keyword glued to its reference, and cover scheme-less issue URLs ([f69b88c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f69b88c158ebd6a96c36a447f88ec697edcab45a))
* **ci-agent:** break a closing keyword only when a reference follows it ([f087281](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f087281b7b9d2247487008aeddecf5c804ebe495))
* **ci-agent:** break a closing keyword only when a reference follows it ([74090b3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/74090b3c3ff88914fd759c3a8c64e5102219f15f))
* **ci-agent:** close four gaps in the autofix path found by the review of a57df95 ([8d39c6d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/8d39c6d8593d3ba4728b838d61db60fe16dfdc68))
* **ci-agent:** close the gaps in the review of eac467a ([232f00a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/232f00ad69d99761b5344d6450a2408927602ecd))
* **ci-agent:** close the gaps in the review of eac467a ([7fbfcdb](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7fbfcdb570135c51308510bf3af7fe53124600f1))
* **ci-agent:** fail closed on the token probe, scrub cross-repository closing references ([866a6a3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/866a6a3f1cf6a4d3c93d10c4d8fe6eae7e8ec9d2))
* **ci-agent:** fail closed on the token probe, scrub cross-repository closing references ([45e4c55](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/45e4c552377cc9644b1ee7486b6ec323ba0fc206))
* **ci-agent:** keep fork branches, model text and personal tokens out of issue repair ([dc049d2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/dc049d25b4a11cb9aa2c81eb1507ef5652025190))
* **ci-agent:** keep fork branches, model text and personal tokens out of issue repair ([90bffa0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/90bffa0df346391a17288fac6d1719e390ae4390))
* **ci-agent:** keep keywords inside paths alone, and cover the GH- reference form ([ccb4e48](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ccb4e48edd2b8c7ff51f1f6fe9eacf0a539561f4))
* **ci-agent:** keep keywords inside paths alone, and cover the GH- reference form ([2c02a7d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2c02a7d7817b7e67bf048360616b40a9051376ff))
* **ci-agent:** state the token-classification assumption, and log which branch ran ([403045b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/403045b0f1a229285e4ac60ff181ba085baa8d44))
* **ci-agent:** state the token-classification assumption, and log which branch ran ([eac467a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/eac467a1e45d2c9f5016c14ca66570c586037512))

## [1.3.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.2.1...v1.3.0) (2026-12-01)


### Features

* **ci-agent:** classify review comments by kind ([60eb608](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/60eb608d20c6f988577674ca11a4e90a876c1a87))
* **ci-agent:** classify review comments by kind, with one-click suggestions ([d441112](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d441112e1c466b48064b87f06286639a403de15c))
* **ci-agent:** file must-fix review findings as issues; autofix reported issues ([2a9207a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2a9207a1166b19035a1bdcf93ac0c0af8b23b641))


### Bug Fixes

* **ci-agent:** classify go.work.sum as generated ([6f9515d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6f9515d78d6130868554d0947ddff866342f6802))
* **ci-agent:** count only bot-authored attempt markers, match GitHub error codes, rank by the most urgent label ([7b8c8b5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7b8c8b56834e6f81c9f9868084e7a564bfbf21c7))
* **ci-agent:** list every review finding in the review body ([c93c872](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c93c8721c1e28739717dad1e5856c445d8ea33ba))
* **ci-agent:** rank go.sum as generated and make unlisted classes rank last ([ad9c36c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ad9c36cb2c3e465ea8dce1a20d16f6d82083d5ef))
* **ci-agent:** rank go.sum as generated and make unlisted classes rank last ([ba6b413](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ba6b41307fdda2ef8c90daebc969951c96ea61e0))
* **ci-agent:** record every issue attempt, and stop near-duplicate findings ([541f6fd](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/541f6fd46e83df4fad1ef6066fac062987c13c3f))
* **ci-agent:** stop planted text forging a finding's dedupe key, and skip only existing labels ([2ac9fbf](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2ac9fbfb33a79407380ef624606a62b6748d78b8))
* **ci-agent:** verify autofix edits at the commit's head, and re-check before filing ([6817808](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/681780840cf0a57d97ae7fcd620ffc8e78ded58d))

## [1.2.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.2.0...v1.2.1) (2026-11-30)


### Bug Fixes

* **ci-agent:** give the review model 300s by default, configurable ([d0b8e54](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d0b8e541f7f02bf26dff6fa2c3d6f6928d5417f9))

## [1.2.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.1.0...v1.2.0) (2026-11-30)


### Features

* **ci-agent:** gate AI review on green CI and focused requests ([776be1f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/776be1f8bc743b3fb60720ab113cb6caf1502d9e))
* **ci-agent:** gate AI review on green CI and focused requests ([7838843](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7838843dae93d7e78360a8ff9916012fbc9ba152))
* **cli:** opt-in kit feedback capture and kit improve issues --target kit ([a18ab0b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a18ab0b9abde5e6afb48fbb53a1113665591b3d4))
* **improve:** continuous improvement, ADR-0028 rev 2 with project and kit targets ([824fb90](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/824fb90db0ec60df4d920211b8493a916ff990e4))
* **improve:** fail-closed egress guard for all outbound text (P2.1) ([61069f1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/61069f15ff688dd5bcba04f6a9549b8da157177a))
* **improve:** GitHub REST adapter for own-repository writes (P2.2) ([95acdb5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/95acdb5ba0b2665ffbe70be887365dedafbb52f1))
* **improve:** issue keys and finding groups (P1.3) ([881922c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/881922c2e6846daaf3925a987a2d50ecfe6e0988))
* **improve:** kit improve review requests a focused ci-agent review (P2.4) ([33b2a4c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/33b2a4ce828a5ef462b5bb25af8b09358f95e21b))
* **improve:** sanitized kit feedback records (contracts and core) ([654de78](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/654de781a52ec58277e3dfa13a65edf9b454bc7b))
* **improve:** sync project findings to de-duplicated issues (P1.3, P2) ([5903b52](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5903b52334e71b9ef5aee832acc145885ed81508))
* **improve:** sync project findings to de-duplicated issues (P2.3) ([a1954d7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a1954d7677625f5fd8342e71fd1d62c4aa6e38cf))


### Bug Fixes

* **agent:** cancel reaches an execution before it is persisted or started ([75338cc](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/75338cc6a11aec2d6a0d12454cf92c16fde2716a))
* **ci-agent:** send the model context window as num_ctx ([0d7ef1e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0d7ef1eb9b94659c615179b161d37af170e6493b))
* **ci-agent:** send the model's context window as num_ctx ([a85c95c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a85c95c506d66559c803619d168ba33ad889484d))
* **ci-agent:** use the model tag Ollama Cloud lists ([e7ce935](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e7ce935654ae31ee1eae0682daef1249b28de327))
* **ci:** let the PR that introduces the PII scanner pass its own gate ([e63df83](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e63df839b8c26bba473456ea38a67cc7882d70a0))
* **ci:** remove duplicate top-level name key in pii-scan workflow ([64676b9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/64676b903a2953f81acffebf92ca0f5fa95ade70))
* **improvement:** keep kit feedback records out of git ([042c580](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/042c5800308a251e6fe9e7abc08c4e3bf978309e))

## [1.1.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.0.1...v1.1.0) (2026-11-30)


### Features

* **bench:** merge self-hosted agent benchmark engine ([#46](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/46)) ([d218567](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d2185671effc08d64786c8f62cc7ed4e6eb330f2))
* **bench:** self-hosted agent regression benchmark suite ([#46](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/46)) ([2aff86a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/2aff86a233d16ab7191b5dfcf9b3df006b58d986))

## [1.0.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v1.0.0...v1.0.1) (2026-11-30)


### Bug Fixes

* **cli:** read VERSION from package.json ([#91](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/91)) ([17f751b](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/17f751bb6f33c9aaad50b04e6ef5bce4d8763d7d))

## [1.0.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v0.10.2...v1.0.0) (2026-11-29)


### ⚠ BREAKING CHANGES

* minimum Node version is now 22 (was 20.11).

### Features

* require Node &gt;=22 ([f2233e0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f2233e07544ee55774f73f391bdeabd95748325e))

## [0.10.2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v0.10.1...v0.10.2) (2026-11-29)


### Bug Fixes

* **release:** publish with ./ so npm reads the tarball, not a GitHub shorthand ([c28d3f8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/c28d3f86ebb75c62a7548a2db0714912e0270104))
* **release:** publish with ./ so npm reads the tarball, not a GitHub shorthand ([93d3975](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/93d3975e2e52bd560ad6ec7923e57b7fb987f2b7))

## [0.10.1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v0.10.0...v0.10.1) (2026-11-29)


### Bug Fixes

* **journal:** append reads the tail of the file; a corrupt tail fails the append ([499eace](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/499eaceead04a47259a6d908a53547bc250873e7))
* **journal:** append reads the tail of the file; a corrupt tail fails the append ([#65](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/65)) ([499eace](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/499eaceead04a47259a6d908a53547bc250873e7))

## [0.10.0](https://github.com/shubhamtaywade82/agentic-sdlc-kit/compare/v0.9.1...v0.10.0) (2026-11-29)


### Features

* **bench:** agent regression benchmark harness (T6, [#46](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/46)) ([ccf3474](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ccf34749d88556d693dcf851e8563dd2209926a7))
* **cli:** kit verify --strength and kit feature strength &lt;task-id&gt; ([#45](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/45)) ([a530ff5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a530ff5ab16436ed4f7a0f2f9ad872b032c3698d))
* **cli:** serve the agent tool surface over MCP with kit mcp ([6f6107c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6f6107c0163f7bf58938a16e18743bf264e5d203))
* **constitution:** M1 enforcement pipeline and M2 read-only MCP tools (ADR-0023/0024) ([b5f0f78](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/b5f0f78488543735669599b90a29dbbe82683c5b))
* **constitution:** rule adapter boundary with ast-grep and linter adapters (T4) ([d6d688f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d6d688f014c9874dde0f1032267dd4b25552d155))
* **context:** task-scoped project context and read-only MCP tools (T3, Kit side) ([cbe8bbc](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cbe8bbcc6b68320de85568382a50264d7b04f0a2))
* **contracts:** EngineeringRule/Baseline contract + ADR-0023, ADR-0024 ([09ea2fe](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/09ea2fedfd85b6c7dbcc9712ea485cfaef8723b3))
* **contracts:** EngineeringRule/Baseline contract + ADR-0023, ADR-0024 ([7f80685](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7f8068588403ae79c218590daecc788c5f7e69a2))
* **contracts:** StrengthEvidence contract for test-strength evidence ([#45](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/45)) ([507ed07](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/507ed07ff7343ed9dc3d7dadcb05b64671271276))
* **core:** fail-closed engineering rule loader (ADR-0023 M1) ([3566d12](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/3566d1253c930e683893a316726636ed7dd1e11c))
* **core:** file-scope RuleResolver with Node-20-safe glob matcher ([90e69ee](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/90e69ee877e034c241efeb261185406b09c1f285))
* **core:** parse and serialize the profile verification.strength section ([#45](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/45)) ([49b7f59](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/49b7f59a8cc676e403a7f099f8fb7d26b21353c0))
* **core:** strength phase in the feature workflow + enforce gate at finalize ([#45](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/45)) ([fde733d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/fde733de9f26d5bdeed00ec1d62783e24f7e8e50))
* **core:** strength runner and TDD machine strength recording ([#45](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/45)) ([5643b16](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5643b16b8798289ae028634a051721ccbeb2facc))
* decision trace of offers and evidence ids in the journal ([bf3cce6](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bf3cce6a144ff8901aaef7509961b9d198b0e54c))
* **execution:** per-run isolation profile, fail-closed doctor check (T8, [#49](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/49)) ([f35729d](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f35729d21b37fdf68713e457b069874451b79268))
* feed rejected TDD attempts back with a bounded recovery hint ([ffe60e3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ffe60e32c92e5b0ad454cd3f6a433a3c31091998))
* feed rejected TDD attempts back with a bounded recovery hint ([36024e9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/36024e9c3e6d8c167c3059b6ddfc1125dd738345))
* **knowledge:** opt-in, dry-run, secret-scanned rule export design (T9, ADR-0027) ([4720808](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4720808dddc53b8579c5d869d503e863df19f6f7))
* land the agentic-mods marketplace scaffold (mods, bridge packages, workflows, presets, tooling) ([1438fe3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/1438fe36a3e91dcd46621fa8d532593ed98f3608))
* **learning:** privacy-safe learning events, memory candidates with expiry (T5, ADR-0026) ([04b0f3f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/04b0f3fc1052e18c1e653183927c47aa516f550d))
* **marketplace:** add [@agentic-mods](https://github.com/agentic-mods) packages (sdlc-bridge, workflow-ui, preset-resolver, external-mod-adapters, cockpit) ([4b52f4c](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4b52f4cbbf2f078ba23983dd78ec07b44c5cba87))
* **marketplace:** add the 8 engineering workflow mods ([4e3adc9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4e3adc9e50bbf4897f23942a7d23798001554c18))
* **marketplace:** add workflow definitions, presets, tooling and node fixture ([6a414e9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/6a414e9f87c230c25dc9da0c410235df5da6ce66))
* **onboard:** declaration conflicts and tools named but not installed (T2) ([f0c70c9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f0c70c9e0817c02014a67325e840ab4f161dfd17))
* **onboard:** kit onboard --dry-run reports declared standards (ADR-0023 §7) ([4f88fa9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4f88fa94fca105b8de4bd8be357c52062bf0ab9f))
* **onboard:** kit onboard writes proposed rules and the baseline (ADR-0023 §7) ([bbb62ca](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bbb62ca50803bfc40829206f90cc2784c7569719))
* **routing:** measured routing table beside the M12 policy (T7, [#48](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/48)) ([d11fdc3](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d11fdc3e2f1d511ed98b9fa6cd73131df987820f))
* **rules:** kit rules explain and diff-based baseline accept (T1) ([0a369d9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0a369d930b697b945710ade55504573692953889))
* test-strength evidence — mutation testing in the TDD evidence chain ([#45](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/45)) ([14ed7b8](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/14ed7b8fd25238b1692421a18d980a260629fdd6))
* typed agent tool dispatcher and strict tool schemas ([9e5f8d5](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/9e5f8d5eddc5de25321bdef10bc19e7799f00941))


### Bug Fixes

* **ci-agent:** judge autofix paths in canonical form only ([5274823](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/52748234441fa2c4a5ddb2b6a6eb68dd62855815))
* **ci:** refresh lockfile and scaffold types ([98ec0b2](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/98ec0b20cd14c078c51cab1a844ea39e63c1104b))
* **core:** forward SIGINT, SIGTERM and exit to running verification commands ([48db886](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/48db88682da281c270eadcaafaf9bfb7aab03df1))
* **core:** kill the whole command group and bound output exactly ([ccec656](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ccec656f40580131e0e155f07a1761599d43cb5c))
* harden secret-guard push scope and bound observer retention ([f068bfb](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/f068bfb23a5b33854e80b3837bcd99bbc7086d23))
* **onboard,rules:** pilot-driven fixes from ollama-sdk (T9b) ([5dc521f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/5dc521f6fae71407c2ff34a4557620752b72cbda))
* **release:** publish once per release, behind a fail-closed preflight ([bd90e9a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bd90e9a1e15aa152f74518bbe94983f853bd5ea3))
* **rule-adapters,doctor:** CI tests use resolved paths and a fast runtime probe ([e46c8d4](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/e46c8d406069b5b62311bdfbc5cc9f0740652d61))
* **rule-adapters:** linter findings through a symlinked project root were silently dropped (CI) ([bbbfb7a](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/bbbfb7af7eb2ed8f0d3b1e27e4956d997d5904d6))
* **run-observer:** bound retained run records ([4cfd214](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4cfd214a72490d2d64a0fbccfb65068555964be7))
* **run-observer:** keep state publication non-blocking ([4c130bd](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/4c130bd60255ec7547a049f4aeeea14440dee91f))
* **secret-guard:** detect git subcommands after global option values ([0beabaf](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/0beabaf3afa14217c9bea17a0a3efa9b4bf08c13))
* **secret-guard:** fail closed on repository context overrides ([cb2dbcb](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/cb2dbcbc3eea5513a9acd7c4feb051a69150de9b))
* **secret-guard:** fail closed when redaction cannot be verified ([7a90e48](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7a90e48a34d8d9cbcedd238d060c87c7477bbb36))
* **secret-guard:** reject ambiguous push targets ([08d2ff1](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/08d2ff1a8cc219279628fc3c124b73cd41b848a0))
* **secret-guard:** reject git repository environment overrides ([16890e7](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/16890e7f1fda74b31ffbfe0009c7043780dc4711))
* **secret-guard:** report ambiguous git scope accurately ([d9a34b9](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d9a34b9cd84afb0760722ae14407217f67c5441c))
* **secret-guard:** retain git command after env override detection ([d73dc04](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/d73dc04dd0f54e96be11191fd05552651c5efddd))
* **secret-guard:** reuse precompiled default rules; drop the dead confidence ternary ([ced552f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ced552fbb33bc975c0112f2cbdd403e2516f1fd8))
* **secret-guard:** reuse precompiled default rules; drop the dead confidence ternary ([7a1054e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/7a1054e02372705a785dcd0cfaf25075eb15490a))
* **secret-guard:** reuse precompiled default rules; drop the dead confidence ternary ([#64](https://github.com/shubhamtaywade82/agentic-sdlc-kit/issues/64)) ([ced552f](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/ced552fbb33bc975c0112f2cbdd403e2516f1fd8))
* **secret-guard:** scan all local refs before push ([a62cd5e](https://github.com/shubhamtaywade82/agentic-sdlc-kit/commit/a62cd5e3314f28c6057de5b5868c561b04786588))
