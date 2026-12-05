## 1. Freeze the only public contract

- [x] 1.1 Add strict version-1 schemas for JourneyReadContext, JourneyCommandContext, JourneyLocationRef/locationContext, JourneyTaskChoice, JourneyMatchState, branch tasks, JourneyActionResolution, JourneyEndReason, JourneyMatchResult, public result routes, and stable error envelopes; write valid, invalid, forbidden-field, and maximum-size tests first.
- [x] 1.2 Add MCP discovery tests that require list_journey_tasks, select_journey_task, journey_status, and act_journey, while keeping authorized domain tools available and rejecting every legacy Journey prepare/start/compact/proposal/commit/intent/option/GM/recall/resume/continuation operation.
- [x] 1.3 Add authentication tests proving the human player comes from player token and current identity/current match come from server session state; status accepts no arbitrary match or identity selector; list/select/identity inputs may not author player ownership, identity, origin/destination, task content, branch, reward, historical period, deadline, credential, or hidden offer data, while Journey-correlated domain tools may reference only server-issued locationId/regionId values from the current mirror context.
- [x] 1.4 Define ordinary-language errors, retryability, refresh instructions, and exact HTTP/MCP mappings for auth, missing identity, missing/mismatched Journey context, market unavailable, stale snapshot, unavailable task, active match, version conflict, idempotency conflict, unsupported/invalid action, unknown Journey location, ended match, rate limit, invalid params, method not found, and public result not found.
- [ ] 1.5 Add contract-consistency and source-policy gates proving runtime schemas, HTTP, MCP definitions, Agent Console types, generated registries, package examples, and documentation use identical fields and contain no action option, nextAction, continuation, private public-result field, or legacy result contract.

## 2. Build the new canonical persistence model

- [ ] 2.1 Add new tables and strict stores for task snapshots/offers, matches, requirement/extra events, action receipts, terminal records, settlements/ledger entries, public results/routes, and solidification outbox; do not reuse legacy Journey rows.
- [ ] 2.2 Add database constraints for one in-progress match per identity, one claim per offer, one terminal/settlement/result/public ID per match, pre-match selection receipts unique by player/select-operation/key, active-match command receipts unique by player/identity/match/tool-operation/key, one evidence consumption per source event, and one solidification per settlement effect.
- [ ] 2.3 Add transactional tests for rollback, concurrent offer claim, action version races, exact replay, changed-input conflicts, duplicate evidence, terminal uniqueness, closed ledgers, public ID uniqueness, and outbox replay.
- [ ] 2.4 Add restart hydration tests proving frozen task, historical window, world slice reference, real deadline, progress, accepted action response, terminal fence, settlement, result URL, and outbox survive without reading story or old Journey data.
- [ ] 2.5 Wire stores and fixtures into runtime construction without exposing the new public tools until their full services pass integration tests.

## 3. Implement server tasks, historical mirror freeze, and deadline

- [ ] 3.1 Refactor task publication so the public list contains only taskOfferId, title, whatToDo, successCondition, whyItMatters, server-issued startLocation/objectiveLocations, historicalSetting, difficulty, timeLimitGameDays, realTimeLimitSeconds, rewardPreview, expiresAt, and marketSnapshotVersion.
- [ ] 3.2 Implement deterministic server ordering and a one-to-six item complete task list; attempt bounded replenishment toward three-to-six, return one or two real tasks when that is all that exists, and return market unavailable rather than filler when none exists.
- [ ] 3.3 Build and validate server-owned nonempty acyclic main graphs, branch groups, extras, rewards, historical duration, mirror requirements, tool-usable start/objective locations, and at least one supported reach-or-discover path; enforce 1-10 requirement groups, 2-4 routes per branch, 1-6 child tasks per route, and at most 24 branch child tasks before publication.
- [ ] 3.4 Implement the default Journey conversion of 30 real seconds per game day, prove 30 days produces 900 seconds, and add a gate proving the conversion neither reads nor mutates the global shared-world clock.
- [ ] 3.5 Implement one selection transaction that rechecks player/current identity/snapshot, freezes historicalMirrorTimeWindow, worldSlice, start/objective/initial known-reachable locations, creates acceptedAtRealTime and dueAtRealTime, claims the offer, creates the match, and stores its idempotent response.
- [ ] 3.6 Add tests for stable snapshots, strict no-filter list input, stale and expired offers, sampling failure, mirror reservation failure, invalid/missing/inaccessible locations, hidden-location discovery, invented location rejection, invalid task graph, rollback, offer races, one-active-match enforcement, exact retry, changed-key reuse, rate limits, and restart.
- [ ] 3.7 Add isolation tests proving live shared-world time/events cannot alter a selected match and separate matches cannot read or mutate each other's frozen historical slice.

## 4. Make main mission progress authoritative and first

- [ ] 4.1 Implement fixed ordered requirement groups: each linear step counts once and each branch group counts once regardless of alternative route length; validate nonempty, acyclic, reachable graphs and every fixed complexity bound.
- [ ] 4.2 Implement branch state transitions from canonical evidence: all children start pending/uncounted; sort qualifiers by acceptedActionSequence, canonicalEventSequence, and frozen routeOrder; atomically select the unique lowest route and make siblings permanently unselected; selected children contribute to the group and unselected children remain unfinished with countsTowardProgress=false.
- [ ] 4.3 Implement the pure MainMissionProgress projector with completed/total requirement counts, floor percent, completed/current/unfinished requirements, all branch children, and idempotent source-event consumption.
- [ ] 4.4 Add tests for linear and unequal-length branches, one batch qualifying multiple routes, one event qualifying multiple routes, out-of-order replay, immutable route selection, death before selection, selected completion, unselected visibility, duplicate evidence, partial progress, exact 100 percent, and no zero-denominator task.
- [ ] 4.5 Separate extra definitions, events, progress, and rewards; prove extra completion/score/reward/story cannot change main counts or directly choose the ending, while canonical killed or permanent-blocking facts produced during an extra action still reach the terminal service.
- [ ] 4.6 Implement main-first JourneyMatchState, Agent briefing, album summary, and prompt serialization: mission/success/importance/progress/current requirement plus current/objective/known-reachable server location IDs first, real time second, extras and recent consequences later, with no action option or nextAction.
- [ ] 4.7 Add ordinary-language validation fixtures that reject vague mission, current-requirement, consequence, unfinished, and ending copy while preserving exact structured facts.

## 5. Replace every option and GM path with free authoritative actions

- [ ] 5.1 Add failing contract tests for JourneyReadContext, JourneyCommandContext, and act_journey input intentText plus JourneyCommandContext; cover strict bounds and reject optionId, turnId, signature, proposed outcome, claimed success, identity override, or client-authored canonical changes.
- [ ] 5.2 Implement the free-action adjudication pipeline against player/current identity, frozen historical worldSlice, game rules, resources, targets, action costs, and mission rules; model output may propose a typed interpretation but cannot bypass schema or deterministic validation.
- [ ] 5.3 Emit canonical action, consequence, identity, mirror-world, ledger, and evidence events, then return attempted action, legality, success, concrete explanation, observed consequences, canonical changes, progress before/after, new version, and state/result.
- [ ] 5.4 Add a common Journey context gateway for authorized domain MCP tools: reads require JourneyReadContext and query mirror facts; writes require JourneyCommandContext and additionally capture acceptedAt, operation-scoped idempotency, event observation, and terminal evaluation; reject missing/mismatched context and tools without historical-mode support instead of mixing with live world.
- [ ] 5.5 Add read/write tests for missing context, mismatched match, stale version, exact operation replay, changed-input key reuse, nearby places, inventory, relationships, movement, trade, social, investigation, combat, location discovery, unknown location IDs, later live-world facts, and one unsupported tool; prove reads stay in the mirror and all writes use the same observer.
- [ ] 5.6 Add free-action tests for success, partial success, rule failure, missing resources, unknown target, illegal action, narrative-only success claim, model timeout, invalid model structure, duplicate replay, changed-key conflict, concurrent version race, and response copy concreteness.
- [ ] 5.7 Delete the authoritative option mapper, signed turn generation/verification, proposal/commit/intent variants, free-text GM state and transition/settle paths after the common free-action integration passes.

## 6. Implement the four terminal conditions once

- [ ] 6.1 Add one JourneyTerminalService with exhaustive main_completed, identity_killed, main_blocked, and timed_out reasons, immutable event watermark, unique terminal record, and match-level serialization fence.
- [ ] 6.2 Implement main_completed only from all completed requirement groups and test that extras, score, story, evaluation, and player claims cannot complete or reverse it.
- [ ] 6.3 Add canonical cause=killed to the identity lifecycle and bridge only a lethal event for the current match identity; test injury, unconsciousness, low viability, social defeat, disappearance, aging, archive, and free-text reasons as non-kill.
- [ ] 6.4 Implement main_blocked with first unreachable counted requirement, exact source event/fact, and proof every legal route is permanently closed; test destroyed target, all alternatives closed, server invalidation, blocking consequences from an extra-objective action, still-reachable difficulty, failed attempts, inactivity, detours, and player stop requests.
- [ ] 6.5 Implement deadline fencing from immutable dueAtRealTime and atomically recorded acceptedAtRealTime; test one millisecond before, exactly at, one millisecond after, long pre-deadline execution, offline recovery, status-triggered timeout, and independence from shared-world time.
- [ ] 6.6 Implement precedence main_completed over identity_killed over main_blocked over timed_out and retain losing facts as consequences; test fatal final success, death during an extra-objective action, simultaneous death/block, completion at deadline, and timeout racing with a lethal event.
- [ ] 6.7 Call the terminal service from status, act_journey, every Journey-correlated domain mutation, post-action observer, lethal identity event, route invalidation, maintenance, and startup recovery; prove all races yield one ending.
- [ ] 6.8 Reject every new post-terminal mutation with journey_match_ended and the immutable result reference while exact replay of the terminal action returns its original successful response.

## 7. Build settlement, solidification, canonical result, and public page

- [ ] 7.1 Build terminal commit from one immutable event snapshot so terminal, closed settlement ledger, shared canonical effects, result snapshot, and outbox share one match version and watermark.
- [ ] 7.2 Implement closed attributed ledgers for resources, items, progression, identity, NPC, faction, region, rewards, and no-change explanations; prove before plus delta equals after and unrelated concurrent events are excluded.
- [ ] 7.3 Implement mirror-only action state and evidence-based solidification at settlement; every promoted effect must name rule, entity, before/change/after, settlement ID, and source events, while unsupported story claims produce no shared-world mutation.
- [ ] 7.4 Implement ending-specific reward rules, including fatal main completion, no unearned main reward on death/block/timeout, explicit server-withdrawal compensation, preserved committed outcomes, and independent earned extras.
- [ ] 7.5 Implement one immutable JourneyMatchResult with ending-specific details, all branch tasks, exact settlement and world changes, at most 12 story beats and 20 collapsed action records; preserve one beat/record per completed requirement group within the ten-group bound, then branch commitments and recent actions deterministically; include no next/continue/resume fields.
- [ ] 7.6 Implement a permanent read-only URL with at least 192 random bits, anonymous access, generic not-found behavior, no public index, sanitized allowlist persistence, safe HTML serialization, and no link to private or mutation APIs.
- [ ] 7.7 Update result HTML, Agent Console result panel, album, briefing, MCP and HTTP to consume the same stored result; add deterministic factual fallback when generated story fails or conflicts.
- [ ] 7.8 Add unit/integration/browser tests for all four endings, fatal completion, selected/unselected branches, maximum story/review, exact gains/losses, zero world changes, public anonymous access, private-field absence, immutable URL, desktop/mobile order, accessibility, and screenshots.

## 8. Destructively purge all legacy Journey data and effects

- [ ] 8.1 Build a read-only preflight inventory for every legacy offer/claim, match status, proposal/option/turn/episode, GM state, action, progress, result/page/album, continuation/credential, memory, settlement, solidification, outbox, receipt, idempotency, prompt cache, and Journey-specific event.
- [ ] 8.2 Build a causal-lineage graph over journey/match/source/correlation/settlement/result/continuation IDs, outbox lineage, projection lineage, and dependency edges; recursively mark every downstream event or record that exists only because of old Journey state.
- [ ] 8.3 Fail preflight on unknown or ambiguous lineage and produce operator-readable counts and samples; do not silently retain unknown legacy data or guess a compensating delta.
- [ ] 8.4 Implement the maintenance-only purge engine and exercise it against database copies or rollback-only transactions: stop dependent writes in the fixture, create an encrypted offline rollback snapshot, delete the entire legacy causal closure and obsolete schema, and discard every affected stored projection; never activate a production replacement in this task.
- [ ] 8.5 Replay identities, balances, inventory, NPC, faction, region, world, search, memory, and other affected projections only from remaining non-legacy canonical events; include downstream records in deletion when they depend on a removed event.
- [ ] 8.6 Add fixtures for every old status and product, mixed legacy/independent projections, transitive downstream effects, duplicate lineage, unknown lineage, mid-purge failure, replay mismatch, candidate rejection, rollback simulation, and old URL generic not found.
- [ ] 8.7 Add a post-purge validator proving zero legacy Journey rows/references/schema/routes, referential integrity, all unique constraints, and byte- or semantic-equivalent projection replay from remaining events.
- [ ] 8.8 Document and test candidate creation, validation, rejection and rollback without production activation; hand the verified purge executable, causal report, replay report and rollback procedure to the final cutover task.

## 9. Execute one atomic data-and-runtime cutover

- [ ] 9.1 Build the cutover binary and assets with the four Journey operations, common domain context/action gateway, new clients, new result page and no legacy handlers, schemas, stores, routes, keys, prompts, result builders or continuation code; do not expose them to production before the pre-cutover gate passes.
- [ ] 9.2 Require the recorded pre-cutover gate from section 13, enter one maintenance window, stop Journey and every dependent writer, rerun production preflight, and create the single encrypted offline rollback snapshot.
- [ ] 9.3 Execute causal-closure deletion and remaining-event projection replay into the production replacement candidate; abort before activation on any lineage, replay, schema, ownership, balance, identity or world invariant failure.
- [ ] 9.4 Atomically switch the authoritative database, MCP/HTTP runtime, routes, Agent Console, result pages and published package to the new contract under one activation fence; health-check failure rolls back both data pointer and runtime rather than serving mixed versions.
- [ ] 9.5 Make old prepare/start/option/proposal/commit/intent/compact/recall/resume/GM/continuation/V2/V3 calls return method not found or generic URL not found, with no adapter or old-data reader.
- [ ] 9.6 Run immediate cutover invariants proving zero legacy rows/references, one active match per identity, valid projection replay, only four Journey operations, server-issued locations, and no live-world mixing.
- [ ] 9.7 Keep the offline snapshot inaccessible to runtime until post-cutover acceptance; do not destroy it or declare release inside the cutover step.

## 10. Implement the complete visible player experience

- [ ] 10.1 Build typed Agent Console clients for task list, task selection, status, free-action resolution, supported domain-action results, canonical result, and public result page; delete old option/intent/GM/continuation clients.
- [ ] 10.2 Build the task page for one-to-six server tasks with exact objective, success condition, importance, server-issued start/objective places, historical setting, game-day duration, real duration, difficulty and reward preview; selection always waits for the player's explicit task choice.
- [ ] 10.3 Build the active page with main mission, why it matters, completed/total/percent, current requirement, current/objective/known-reachable locations with copyable tool IDs, missing evidence and real remaining time first; show every branch task with selected/unselected/pending and count status; place extras later.
- [ ] 10.4 Build natural-language action submission and concrete resolution display without server options; prevent duplicate submit, recover exact idempotent responses, refresh on version conflict, and explain unsupported tools without claiming the match is blocked.
- [ ] 10.5 Build the result page and panel in the fixed priority order, with public URL copy/open behavior, no auth gate, collapsed read-only action review, and no continuation or next-match controls.
- [ ] 10.6 Add responsive/accessibility tests and reproducible browser checks for task, active, every ending, fatal completion, public anonymous opening, heading order, keyboard disclosure, focus, contrast, long Chinese text, and no horizontal overflow at desktop/mobile widths.

## 11. Implement identity handoff and hard match boundaries

- [ ] 11.1 Update briefing/status so an ended match is immutable history, a living current identity is recovered from server ownership, and no-active-match is stated without prescribing or preselecting a task.
- [ ] 11.2 Reject task operations for killed/archived identities and require the separate server next-identity issuance lifecycle before another Journey; forbid identity creation or switching in Journey input.
- [ ] 11.3 Add cross-host tests proving the same authenticated player recovers the living identity and active match without a continuation credential while another player cannot read or act for it.
- [ ] 11.4 Add fresh-next-match tests proving living identities always relist/reselect current server tasks and prior results, stories, locations, extras, or world changes never auto-create the next match.
- [ ] 11.5 Add fatal-main-completion handoff proving endReason remains main_completed, identity is archived as killed, result stays public, and future Journey waits for a new server identity.

## 12. Rewrite guidance and generated artifacts

- [ ] 12.1 Rewrite package Skill and player playbook as list tasks, player selects, read main-first status, use any suitable domain tool or act_journey, then read the finished public result; explain that there are no action options and no credential text in chat.
- [ ] 12.2 Rewrite protocol, quickstart, architecture, deployment and troubleshooting docs to distinguish human player/current identity, server-provided tool-usable locations, frozen historical mirror/shared world, game-day duration/real deadline, branch counting, four endings, public result privacy, retries, and hard match boundaries.
- [ ] 12.3 Rewrite operator runbooks for preflight, causal-closure purge, maintenance lock, offline snapshot, projection replay, atomic activation, rollback before acceptance, snapshot destruction, terminal/outbox recovery, and forbidden mixed-version service.
- [ ] 12.4 Regenerate MCP registries, install manifests, package registries and distributable artifacts; add assertions that generated content uses only the new Journey contract and carries no continuation route or legacy result.
- [ ] 12.5 Run documentation, world-content, package-integrity, generated-file, repository-import, forbidden-term and secret checks and record exact results.

## 13. Pass the isolated pre-cutover gate

- [ ] 13.1 Run a full isolated main_completed match from server list through explicit task selection, server location IDs, multiple free/domain reads and writes, branch selection, 100 percent main completion, one settlement, solidification, public result and post-terminal rejection.
- [ ] 13.2 Run equivalent isolated matches for identity_killed, main_blocked and timed_out with exact unfinished requirements, unselected-task counting, identity state, ending-specific ledger, no unearned reward, immutable URL and no further action.
- [ ] 13.3 Run offer/action/deadline/terminal concurrency and restart soak tests, including mirror reads, idempotency, version races, outbox recovery, anonymous result reads and no orphaned state.
- [ ] 13.4 Run the purge against a production-like database copy, boot the new runtime exclusively on the validated replacement candidate, and prove all remaining identity, balance, inventory, NPC, faction, region and world projections equal replay.
- [ ] 13.5 Run one real player-token natural-language MCP session for each ending in the isolated environment and capture task/location list, explicit player task choice, multiple tool forms, main-first status, terminal JSON and public URL with no client-authored task, location or option.
- [ ] 13.6 Use browser automation to open every isolated public result anonymously at desktop and mobile widths; retain screenshots and assert exact content order, branch counting, accessibility and no next action.
- [ ] 13.7 Run targeted and full repository gates, inspect the candidate MCP tools/routes/package/schema/bundle, and produce one immutable pre-cutover report; any failure blocks production purge and cutover.

## 14. Verify the activated system and release

- [ ] 14.1 After the atomic cutover, keep Journey and every dependent real write entry point closed while verifying health, zero legacy data/references, remaining-event projection equality, four Journey operations, domain mirror reads/writes, server-issued locations, public URL access and all uniqueness constraints.
- [ ] 14.2 Run one disposable isolated-tenant or rollback-only-transaction match for each of main_completed, identity_killed, main_blocked and timed_out through the activated MCP/HTTP/runtime and visible result page; discard the fixture writes and confirm no call reaches an old or mixed-version path.
- [ ] 14.3 Repeat anonymous desktop/mobile result checks and inspect active MCP tools, HTTP routes, built package, database schema, task/active/result JSON and browser bundle for forbidden legacy contracts.
- [ ] 14.4 While real writes remain closed, monitor terminal fences, deadline worker, projection replay and solidification outbox through the acceptance window; if an invariant fails, roll back data pointer and runtime together before any new real write is accepted.
- [ ] 14.5 When every acceptance check passes, destroy the temporary offline rollback snapshot, verify no old Journey archive remains, and only then reopen real write entry points.
- [ ] 14.6 After writes reopen, forbid rollback to the old snapshot or old format; a newly discovered defect requires closing writes and forward repair from the new canonical state. Release only when the pre-cutover report, atomic cutover report, four isolated activated matches, browser evidence, data invariants and forbidden-legacy scans all pass.
