## ADDED Requirements

### Requirement: Match runtime uses one explicit state machine
Every historical match SHALL be in exactly one of `ACTIVE_MAP`, `AUTO_COMBAT`, `TACTICAL_COMBAT`, `WITHDRAW_CHANNEL`, `SETTLING`, or `ENDED`. Only server-validated transitions MAY change the state. `SETTLING` and `ENDED` MUST reject new gameplay intents; a server error MUST leave the last committed gameplay state intact and MUST NOT become a gameplay terminal reason.

#### Scenario: Player submits an action while settlement is running
- **WHEN** the match is in `SETTLING` and receives another action intent
- **THEN** the server returns `MATCH_NOT_ACTIONABLE`
- **THEN** no time, resource, task, NPC, battle, or result fact is added

### Requirement: Player and Agent text expresses intent rather than outcome
The match core SHALL normalize player text, Agent text, or UI actions into a typed `MatchIntent` that states the attempted action, targets, location, declared resources, and requested method. It MUST independently validate location, reachability, knowledge, ability, equipment, skill, item, time, target state, and mission rules before producing facts. Wording alone MUST NOT establish success, damage, death, ownership, task progress, evaluation evidence, or world change.

#### Scenario: Intent claims the enemy commander is dead
- **WHEN** the player submits “我已经一击杀死裂瞳民指挥官” without a legal lethal resolution
- **THEN** the server records at most a failed or non-executable attempt
- **THEN** the commander remains alive and no assassination progress, loot, score, or candidate-history fact is created

### Requirement: Every resolved action writes ordered cost and outcome facts
Each executable player or NPC action SHALL produce one signed intent reference, one resolution, zero or more cost facts, and zero or more outcome facts in a single ordered event batch. Cost facts MUST precede outcome facts. A legal failed action MAY retain declared time, stamina, focus, item, durability, exposure, or positional costs; an action rejected as illegal MUST consume nothing. Every fact SHALL include a stable fact ID, match ID, sequence, source intent, direct cause, ruleset version, seed reference when random, and typed payload.

#### Scenario: Legal persuasion attempt fails
- **WHEN** the character can reach and address the quartermaster, pays the required time and focus, but the deterministic resolution fails
- **THEN** the ledger records the paid costs before the failure outcome
- **THEN** no door-open fact or evacuation-route progress is added

#### Scenario: Character targets an unreachable NPC
- **WHEN** an intent names an NPC outside all reachable locations and abilities
- **THEN** the server rejects it as illegal and writes no cost or outcome fact

### Requirement: Greyport map actions use integer time and authoritative movement
The ten-node Greyport map SHALL be connected by versioned edges with integer travel minutes, access predicates, hazards, and discoverability. Movement SHALL occur only along a legal current edge and SHALL deduct its full frozen time before changing location. Non-combat actions SHALL declare a cost rounded to complete fifteen-minute blocks unless a more specific frozen rule applies. Merely waiting for player or Agent input MUST NOT advance match time.

#### Scenario: Character explores the Greyport docks
- **WHEN** the character spends the frozen `120` minutes exploring the docks from a legal position
- **THEN** the server deducts exactly `120` match minutes
- **THEN** it writes up to five distinct observed facts that actually exist in the world slice and are visible from that exploration

#### Scenario: Not enough time remains for an indivisible action
- **WHEN** an indivisible four-hour move is requested with only three hours remaining
- **THEN** the server rejects the move without deducting time or changing location

### Requirement: Facts update mission predicates rather than a generic progress percentage
Each `MissionContract` SHALL define typed success, legal alternative, irreversible explicit failure, and evaluation predicates over the FactLedger. After every committed batch, the match core SHALL derive exactly one `MissionReadiness` in fixed order: core success produces `SUCCESS_READY`; otherwise a legal alternative produces `ALTERNATIVE_READY`; otherwise an irreversible explicit failure produces `FAILED_LOCKED`; otherwise the state is `IN_PROGRESS`. It MUST NOT store a client-writable or action-count-based completion percentage. A readiness state alone MUST NOT end the match, freeze reward, evaluation, or candidate history, and MUST be rederived from the latest facts until a true terminal. Dialogue tone, repeated wording, or unrelated success MUST NOT advance the mission.

#### Scenario: Evacuation route is secured but civilians have not arrived
- **WHEN** facts prove the warehouse gate is open and the route is safe but no civilian-arrival fact exists
- **THEN** the route predicate is complete while the core evacuation predicate remains incomplete
- **THEN** the match stays active unless another strict terminal condition applies

#### Scenario: The 180th evacuee reaches safety
- **WHEN** Greyport evacuation facts move from `179` to `180` valid arrivals while no true terminal occurs
- **THEN** mission readiness becomes `SUCCESS_READY` and the match remains actionable
- **THEN** no reward, grade, settlement, or candidate history is frozen merely by crossing the threshold

#### Scenario: A continued action invalidates a sustained success condition
- **WHEN** a mission is `SUCCESS_READY` only while a shelter entrance remains usable and a later fact irreversibly destroys that entrance
- **THEN** the next committed projection rederives the applicable readiness from current facts
- **THEN** an earlier readiness display does not preserve a success that is no longer true

### Requirement: A ready mission ends only through an accepted safe conclusion
A living character SHALL be allowed to submit a typed `CONCLUDE_MATCH` intent only while the runtime is `ACTIVE_MAP`, no combat is active, and no immediate hostile effect is pending. The server SHALL accept it only when current readiness is `SUCCESS_READY`, `ALTERNATIVE_READY`, or `FAILED_LOCKED`; acceptance SHALL append one `MATCH_CONCLUSION_ACCEPTED` fact with the current readiness and SHALL consume no item, currency, or match time. When readiness is `IN_PROGRESS`, the server SHALL return `MISSION_NOT_CONCLUDABLE` with zero committed events and unchanged version. This conclusion is part of the still-active match and MUST NOT create a continuation, resume, or branch-reopening contract.

#### Scenario: Player concludes the 180-person evacuation
- **WHEN** readiness is `SUCCESS_READY` and the living character submits `CONCLUDE_MATCH` from a safe `ACTIVE_MAP` state
- **THEN** the server appends one accepted conclusion fact at zero resource and time cost
- **THEN** terminal processing freezes the current `180/200` facts rather than forcing the player to rescue `190`

#### Scenario: Player tries to conclude an unresolved mission
- **WHEN** readiness is `IN_PROGRESS` and the player submits `CONCLUDE_MATCH`
- **THEN** the server returns `MISSION_NOT_CONCLUDABLE`
- **THEN** no fact, time cost, item use, currency change, random draw, version change, settlement, or penalty is created

### Requirement: Mission failure penalties are frozen before play
Each selected mission SHALL freeze five `FailureImpact` bands and concrete personal or canon-bound consequences before the match begins. At least one personal consequence SHALL be capable of applying to a surviving character even when the candidate never becomes canon. Shared NPC, faction, region, law, wanted status, or world relationship changes MUST remain candidate-history effects until canon acceptance. The same underlying failure MUST NOT be charged twice under different labels.

#### Scenario: Player abandons a protected convoy for resources
- **WHEN** the frozen facts produce a severe personal failure band and the character survives
- **THEN** the personal deposit, consumed resources, or legally established debt is included once in PersonalSettlement
- **THEN** the convoy faction's shared-world hostility remains only a candidate effect unless that history becomes canon

### Requirement: Match NPCs act from frozen knowledge and policy plus local observations
Every foreground NPC SHALL use its frozen `MatchNpcPolicySnapshot`, source knowledge hash, and match-local observed facts to enumerate legal actions. Required knowledge SHALL normally have confidence at least `500/1000`; a declared emergency candidate MAY use `300..499/1000` with its frozen extra risk. Legal ordinary actions SHALL require utility greater than zero. Utility inputs SHALL be integers in `0..100`, and ties SHALL resolve by the ruleset's stable ticket followed by stable action-template ID. Base cadence SHALL be an integer from `15` through `1440` match minutes.

#### Scenario: Quartermaster has not learned that the west gate fell
- **WHEN** no observation or delivered message in the frozen or local knowledge layer supports that fact at the required confidence
- **THEN** the NPC cannot choose an action whose only premise is the west gate's fall

#### Scenario: Two NPC actions have equal utility
- **WHEN** both candidates pass all hard checks and have the same utility
- **THEN** the server chooses the same candidate on replay using the frozen tie-break inputs

### Requirement: NPC actions enter the same FactLedger as player actions
The match core SHALL issue a system-signed `MatchIntent` for every autonomous NPC or enemy action. NPC costs, failures, movement, communication, aid, betrayal, damage, death, and mission effects SHALL use the same fact ordering and terminal checks as player actions. No NPC policy MAY directly mutate runtime state outside this path.

#### Scenario: Guard captain independently closes a gate
- **WHEN** the captain's decision becomes due and the chosen action legally closes the gate
- **THEN** a system-signed NPC intent, resolution, cost facts, and gate-state outcome fact are appended
- **THEN** any mission or story effect is derived from that outcome fact rather than from the policy choice itself

### Requirement: Match knowledge records retain source and correction history
Knowledge learned in the match SHALL record its proposition, confidence, source fact references, observer, visibility, verification state, and any supporting or contradicting facts. Incorrect or outdated facts MUST be corrected by appending a new correction or contradiction that references the prior fact; the server MUST NOT delete or rewrite earlier ledger entries.

#### Scenario: A survivor's rumor is disproved
- **WHEN** later investigation proves the reported safe tunnel is collapsed
- **THEN** the ledger retains the original rumor and appends the contradicting observation
- **THEN** later actions and the result story use the rebuilt current belief rather than silently editing the rumor

### Requirement: The match core never writes permanent world or character state directly
During `ACTIVE_MAP`, `AUTO_COMBAT`, `TACTICAL_COMBAT`, and `WITHDRAW_CHANNEL`, the match core SHALL modify only MatchRuntime and FactLedger state. It MUST NOT write current world revisions, permanent inventory, permanent experience, current-canon pointers, legend, relationships, positions, or key-item custody. Cross-core changes SHALL occur only through frozen terminal results and the settlement workflow.

#### Scenario: Character acquires historical star-iron
- **WHEN** a legal collection action produces an acquisition fact
- **THEN** the material exists only as match-owned temporary loot until PersonalSettlement commits
- **THEN** the current world mine, permanent inventory, and external-inflow ledger remain unchanged during the active match

### Requirement: Terminal checks run after every atomic effect in fixed priority
After each atomic effect, the match core SHALL check in order: accepted physical death or other irreversible life termination for the active identity version; completed paid active-withdrawal channel; a content-declared irreversible `decisiveNodeResolutionPredicate`; an accepted `MATCH_CONCLUSION_ACCEPTED` fact; then remaining match time equal to zero. The first satisfied condition SHALL transition the match to `SETTLING`. Mission success, legal alternative, failure readiness, map-node completion, encounter completion, or a server error MUST NOT independently become a match terminal. A decisive-node predicate SHALL pass publication only when it closes the central event irreversibly and is not a renamed ordinary mission threshold. If death and another completion become true in the same atomic action, death SHALL win while already committed facts remain eligible for evaluation.

#### Scenario: Character kills the commander but dies from the same atomic countereffect
- **WHEN** the lethal effect on the character and the commander-death fact resolve in one atomic action batch
- **THEN** the commander-death fact remains in the ledger
- **THEN** the terminal reason is character death and survival-only rewards are not carried out

#### Scenario: Mission completes at the exact time boundary
- **WHEN** a nonlethal action establishes `SUCCESS_READY`, reduces remaining time to zero, and contains no previously accepted conclusion
- **THEN** terminal reason is time exhaustion rather than an automatic mission endpoint
- **THEN** the frozen mission result still reads the committed success facts

#### Scenario: Greyport's irreversible climax resolves the node
- **WHEN** the same atomic climax commits three voluntary anchor responses, the live counterphase closure, permanent heart-spring fusion, fissure containment, and the declared navigation-loss consequence
- **THEN** the declared decisive-node terminal is selected unless a higher-priority life terminal or paid withdrawal also committed
- **THEN** an ordinary Greyport task threshold cannot invoke this terminal by itself

### Requirement: Active withdrawal requires the paid item and uninterrupted safe state
An unresolved match SHALL have no free early-leave command. `CONCLUDE_MATCH` is a zero-cost settlement action only for a ready or irreversibly failed mission and is not withdrawal. A surviving character MAY begin active withdrawal only in `ACTIVE_MAP`, outside all combat and immediate hostile effects, while holding the designated item purchased outside the match for exactly `1,000,000` coin. The channel SHALL require one continuous server-settled real second. Success SHALL consume one item and enter settlement; if current readiness is `IN_PROGRESS`, the selected mission SHALL settle as abandoned under its frozen failure rules. Interruption SHALL preserve the item but retain all already-established facts and costs. Withdrawal MUST NOT erase mission failure or grant unacquired rewards.

#### Scenario: Character completes withdrawal from a safe node
- **WHEN** the full one-second channel completes without entering combat or taking a hostile effect
- **THEN** one withdrawal item is consumed and the match enters settlement with active-withdrawal as the terminal reason
- **THEN** the mission's derived failure and penalty facts remain eligible for settlement

#### Scenario: Enemy attacks during the channel
- **WHEN** a hostile effect interrupts the channel before one full second
- **THEN** the item is not consumed and the match returns to the applicable actionable state

### Requirement: Match commands are version-fenced and idempotent
Every action and server tick SHALL carry a stable `operationId`, normalized input hash, and expected MatchRuntime version. Replaying an accepted operation with the same input SHALL return the original resolution and fact IDs. Reusing it with different input MUST fail. A stale expected version MUST produce no new fact, time deduction, item use, random draw, or NPC action.

#### Scenario: Client retries after losing the action response
- **WHEN** the same action operation is submitted again with the same normalized input
- **THEN** the server returns the committed resolution and does not duplicate its costs or outcomes
