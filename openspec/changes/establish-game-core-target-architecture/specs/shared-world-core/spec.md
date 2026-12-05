## ADDED Requirements

### Requirement: One mutable shared world is published through immutable revisions

The system SHALL expose one current world year and one current canon to all players. Every accepted world change SHALL create a new immutable `WorldRevision` or child revision and atomically move the current pointer; it SHALL NOT edit a published revision in place.

#### Scenario: A region is spatially transferred

- **WHEN** an accepted world fact transfers an existing region through space
- **THEN** the system publishes a new revision that preserves the region identity and history while changing its position and connection state
- **AND** active matches continue to read their original world slices

### Requirement: Geography, factions, populations and rules remain dynamic state

The world core MUST model regions, connections, populations, NPCs, factions, lairs, resources, key items and world rules as versioned objects with stable identities. Regions MAY be destroyed, moved, split, merged or inherited, and connections MAY open, close, move or fail without changing past revisions.

#### Scenario: A route is destroyed

- **WHEN** a published event destroys the only open connection between two regions
- **THEN** later movement, logistics and simulation MUST treat the regions as unreachable through that route
- **AND** display coordinates MUST NOT be used as an implicit replacement connection

### Requirement: Rule precedence is deterministic

The system SHALL resolve rule scope in the order entity or map node, location, region, world. Within the same scope, the rule that first became effective SHALL have priority. Suppressed rules SHALL remain recorded and SHALL be recalculated when higher-priority rules end.

#### Scenario: A local rule conflicts with a global rule

- **WHEN** a location rule and a global rule specify incompatible effects for the same target
- **THEN** the location rule applies in that location
- **AND** the global rule remains effective outside it

### Requirement: Historical node versions freeze impact scale and task-pool authority

Each published `HistoricalNodeVersion` SHALL freeze `NodeTier` in `1..10`, `Impact` in `0..1000`, `ImpactTier = clamp(ceil(Impact/200),1,5)`, `frozenTaskOpportunityPoolSize` in `6..12`, and exactly that many legal task opportunities. `NodeTier`, `Impact` and `ImpactTier` SHALL remain distinct quantities. Match code SHALL read these fields and MUST NOT derive a second pool size from map, faction, story or character inputs.

#### Scenario: A node with odd impact is published

- **WHEN** a tier-seven node freezes `Impact = 721`
- **THEN** it freezes `ImpactTier = 4`
- **AND** its proposed A-package experience is `25 + 15*7^2 + floor(721/2) = 1120`, not 1121
- **AND** the number of stored task opportunities equals `frozenTaskOpportunityPoolSize`

### Requirement: Four-o'clock processing uses one cutoff and two independent settlements

At 04:00 Asia/Shanghai, the system SHALL freeze one cutoff containing the current world revision, accepted canon sequence, effective entitlement-invalidation events and sealed-beneficiary identities whose `firstEligibleCutoffRealDate` has arrived. That first eligible cutoff SHALL be the first Asia/Shanghai 04:00 strictly later than entitlement creation. Annual world advancement and sealed-node entitlements SHALL read that cutoff but SHALL use separate operation identifiers, transactions and retries.

#### Scenario: Annual advancement fails but entitlement succeeds

- **WHEN** the sealed entitlement operation commits and the annual advancement operation exhausts its retries
- **THEN** the character reward remains committed exactly once
- **AND** the world year remains unchanged
- **AND** retrying annual advancement MUST NOT replay the reward

#### Scenario: A beneficiary dies during simulated aging

- **WHEN** the identity was living at the cutoff but dies during the annual simulation
- **THEN** it receives the entitlement established at that cutoff
- **AND** it receives no entitlement at the next daily cutoff

#### Scenario: Sealing occurs at the cutoff boundary

- **WHEN** one entitlement is created at 03:55 and another is created exactly at 04:00:00 Asia/Shanghai
- **THEN** the 03:55 entitlement MAY enter the cutoff five minutes later
- **AND** the 04:00:00 entitlement first enters the next day's cutoff

### Requirement: One successful annual advancement represents one full world year

Annual advancement SHALL simulate exactly twelve ordered thirty-day month slices with `monthIndex=0..11`. Each slice SHALL freeze `seasonIndex=FLOOR_DIV(monthIndex,3)`, so `0..2`, `3..5`, `6..8` and `9..11` map respectively and exclusively to spring, summer, autumn and winter. It SHALL publish only the validated full-year result. A technical retry MUST use the same input revision and deterministic random inputs; after three failed attempts the current year and revision SHALL remain unchanged.

#### Scenario: Validation detects a duplicated key item

- **WHEN** a simulated next revision contains two current instances of one key item
- **THEN** the next revision is rejected
- **AND** no month slice becomes visible as current world state

#### Scenario: A month slice has the wrong season

- **WHEN** month index 6 is recorded with any season other than autumn
- **THEN** annual validation fails
- **AND** no WorldRevision or partial season result is published

### Requirement: NPC and faction actions are bounded by real capability

NPC and faction decisions MUST be limited by their knowledge, time, health, personnel, inventory, money, authority, facilities, transport and reachable connections. The system MUST NOT create an adult, army, budget, item, route or completed project merely to satisfy a desired story outcome.

#### Scenario: A faction cannot fund a planned war

- **WHEN** the faction fails any mandatory manpower, equipment, supply, route, command, treasury or support threshold
- **THEN** it cannot start a full offensive war
- **AND** it MAY instead perform a legal defensive, retreat, negotiation, reconnaissance or limited action that it can actually pay for

### Requirement: World actors know facts through immutable evidence and versioned beliefs

Every foreground NPC and faction SHALL own immutable `WorldActorKnowledgeEvidence` records and rebuildable `WorldActorBeliefVersion` records. Evidence SHALL identify one proposition, support or opposition, acquisition kind, at least one source, at least one root source fact, acquisition time and integer confidence in `0..1000`. Direct observation confidence SHALL be the rounded product of visibility, clarity and perception; reported confidence SHALL additionally derive from source confidence, sender reliability, channel reliability and freshness; inferred confidence SHALL derive from the weakest premise and a versioned inference-rule reliability. Evidence rows that share any root source fact directly or transitively MUST form one correlation component, and that component MUST contribute at most its strongest effective evidence. Knowledge processing within a month SHALL occur in chronological order as observation, delivered report, root-evidence premise-belief rebuild, topologically ordered acyclic inference, conclusion-belief rebuild and decision. Historical inferred evidence SHALL remain auditable but MUST NOT contribute to a later decision unless the current premise versions derive it again.

#### Scenario: A rumor arrives after a decision

- **WHEN** an NPC decision occurs before a report's real delivery time
- **THEN** that report is absent from the decision's belief versions
- **AND** the same report MAY affect a later decision after delivery

#### Scenario: One fact circulates through three speakers

- **WHEN** three report chains ultimately reference the same root source fact
- **THEN** belief aggregation uses at most the strongest effective evidence for that root
- **AND** the system retains all three immutable propagation paths for audit

### Requirement: Annual NPC actions use a complete world action chain

Every new foreground NPC or faction decision SHALL consume one stable `WorldActorDecisionTrigger` derived from at least one real source and a versioned policy trigger rule; the world MUST NOT create periodic free-action ticks. Each due trigger SHALL gain exactly one `WorldActorDecisionReceipt` that either references the selected intent or records a no-action reason, while a technical failure SHALL leave no receipt. For each due foreground NPC action, the world core SHALL update legally available knowledge, enumerate candidates from a complete `NpcPolicyVersion`, reject candidates that fail state, reachability, authority, health, resource or knowledge gates, calculate the world strategic utility from eight `0..1000` inputs, select deterministically, reserve real costs, append one `WorldActionIntent`, append one `WorldActionResolution`, and append ordered cost and outcome `WorldActionFact` rows. Every policy inference-rule dependency graph SHALL be acyclic. An ordinary candidate SHALL require every necessary belief to have usable confidence at least 500 and utility greater than zero. A registered emergency candidate MAY use confidence 300 through 499 only with at least 200 added risk. A legal failed action SHALL retain costs that occurred; an invalid candidate SHALL create no cost or outcome fact.

All regional economic deltas for a month SHALL be applied before the shared world-actor queue starts. NPC and faction work SHALL share one world-level chronological queue. A duration-based action or new decision spanning more than one region SHALL execute at most once by `commitmentId` or `decisionTriggerId`, respectively.

#### Scenario: An NPC lacks a reachable route

- **WHEN** its highest-scoring candidate requires a route that is closed in the current annual draft
- **THEN** that candidate is rejected before cost reservation and intent creation
- **AND** the NPC MAY select the next legal payable candidate

#### Scenario: A due trigger has no legal candidate

- **WHEN** every candidate fails a hard, knowledge, or budget gate
- **THEN** the trigger receives one no-action receipt and creates no action cost or outcome fact
- **AND** retrying the annual draft cannot turn that same trigger into an extra free decision

#### Scenario: A legal action fails after consuming supplies

- **WHEN** the action reserved and consumed time and supplies before its deterministic outcome failed
- **THEN** cost facts precede the failure fact under the same resolution
- **AND** a technical retry does not consume the costs again

### Requirement: Duration-based world actions finish at their real world time

Every `WorldActionTemplateVersion` SHALL define actor kind, required beliefs, hard and forbidden predicates, versioned utility, integer-minute duration, start cost, elapsed cost, start-or-instant outcome, and observable-start-fact rules. A positive-duration template SHALL additionally identify a completion action template, completion outcome rule, and interruption predicates. Duration SHALL reserve actor or personnel time against every absolute monthly capacity bucket it overlaps; inventory, currency, facilities, routes and authority MUST be currently real and reservable and MUST NOT be borrowed from hypothetical future production. A world action with `durationMinutes = 0` MAY resolve immediately. A world action with positive duration SHALL initially append only costs and observable facts that occur at its start, an `ACTION_STARTED` outcome, and exactly one immutable `WorldActionCommitment`. It MUST NOT append its final outcome before the commitment's due time. Normal completion, an earlier committed interruption, actor termination, or source invalidation SHALL create at most one `WorldActionCommitmentClosure`, settle elapsed costs before outcome facts, and release unused reservation lines. An unclosed commitment SHALL survive month and year boundaries in the next `WorldRevision`.

#### Scenario: A three-day action starts on the final day of a month

- **WHEN** the start step commits before the current month ends
- **THEN** the current month contains `ACTION_STARTED` and one open commitment but no completion result
- **AND** the following month resolves or interrupts that commitment exactly once at the real event time

#### Scenario: A commitment crosses the annual boundary

- **WHEN** its due time is later than the target year's final world minute
- **THEN** the published world revision retains the open commitment and its reservation
- **AND** annual publication neither deletes nor prematurely completes it

### Requirement: Faction decisions use institutional policy and utility

Each faction SHALL own a complete `FactionPolicyVersion` containing governance procedure, quorum, authority and budget gates, one versioned observation-and-intelligence rule, strategic goals, candidate action templates, knowledge thresholds and tie-break rules. A faction's observation capability SHALL be calculated from `0..1000` member-observer coverage, intelligence-facility coverage, controlled-area access and real-channel coverage, minus intelligence disruption. The first ruleset SHALL use positive weights `3000/2500/2000/2500`, disruption weight `2000`, divide by `10000` with half-away-from-zero rounding, and clamp to `0..1000`. A local faction rule MAY replace all five weights as one version, but its four positive weights SHALL still sum to `10000`; partial overrides are invalid. Observation MUST NOT be an untraceable organization-personality value. Faction utility SHALL use strategic goal, security, member welfare, legitimacy, resource position, diplomatic alignment, casualty risk and cost stress, all in `0..1000`; it SHALL NOT reuse match-NPC immediate utility or treat personal emotion and relationship as untyped faction personality. `WarReadiness` and every other mandatory capability gate SHALL remain hard constraints regardless of utility.

#### Scenario: A faction favors war but lacks authority

- **WHEN** an offensive candidate has the highest faction utility but fails its governance or authority gate
- **THEN** the faction cannot reserve or execute the offensive
- **AND** it MAY choose a legal defensive, diplomatic, reconnaissance or support action

### Requirement: Every year contains exactly four shared siege containers

Each successfully simulated world year SHALL contain exactly one spring, summer, autumn and winter mutated-beast siege container. A container MAY affect multiple regions, but the system SHALL NOT create a fifth seasonal siege container in the same year.

#### Scenario: No active lair can attack

- **WHEN** a seasonal container has no eligible active lair
- **THEN** the system derives a traceable threat from existing ecology or a source-bounded external incursion
- **AND** records its population, origin, route and closing conditions as world facts
- **AND** MUST NOT create source-free enemies only in narrative text

### Requirement: Cleanup, regional and retrospective events follow distinct node rules

Cleanup events and regional events SHALL exist independently of seasonal sieges. Every open region SHALL receive between one and three region-specific challenge nodes per world year, based on independent real pressures. Seasonal siege, cleanup and regional nodes SHALL be coverable; qualifying major events SHALL be retrospective and SHALL offer an S-grade outcome.

#### Scenario: A city can perform frequent cleanup operations

- **WHEN** the simulated city has sufficient remaining defense, labor, supply, routes and governance
- **THEN** the world records every cleanup operation it can actually execute
- **AND** exposes at most one challenge node per region, threat source and year while retaining the other operations as causal world facts

### Requirement: Historical nodes are repeatable external resource sources

Historical node resources SHALL use a registered `historical_node_extracted` source rather than deducting the current world's mine, warehouse or NPC inventory. A normal reward MUST exist at an interactive in-match source, be actually obtained, and be carried by a surviving identity before becoming personal property.

#### Scenario: A surviving identity extracts ore from a historical node

- **WHEN** the fact ledger proves that the identity obtained the ore and survived settlement
- **THEN** the ore enters the character inventory and world goods ledger as historical external inflow
- **AND** no current-world ore deposit is reduced

#### Scenario: The identity dies before settlement

- **WHEN** the identity obtained ordinary resources but dies before the match ends
- **THEN** those newly obtained resources do not enter its permanent inventory

### Requirement: Key items remain unique world objects

A key, unique or story-bound item MUST NOT enter a repeatable reward pool, occupy a repeatable reward slot or become permanent carried property from a historical match. A key item's origin, form, location, holder or route MAY change, but the current shared world MUST retain exactly one instance.

#### Scenario: A match uses a key item

- **WHEN** an identity handles a key item inside a historical match
- **THEN** the match records a snapshot reference and the identity gains appropriate knowledge
- **AND** personal settlement does not create a permanent duplicate

### Requirement: Canon replacement uses strict grade order

The system SHALL order outcomes as failure, D, C, B, A and S. A candidate history SHALL replace current canon only when its grade is strictly higher; equal and lower grades SHALL never replace it. A node SHALL seal only when an S-grade candidate becomes its current canon.

#### Scenario: Two identities submit A-grade histories

- **WHEN** the node already has A-grade canon and a later A-grade candidate is submitted
- **THEN** current canon remains unchanged regardless of raw score or submission time

#### Scenario: An S-grade candidate replaces A-grade canon

- **WHEN** an S-grade candidate passes world invariants and becomes current canon
- **THEN** the node seals immediately
- **AND** no new match may enter that node

### Requirement: A sealed node grants five frozen A-grade packages per day

Beginning with the first 04:00 cutoff strictly later than entitlement creation, each living sealing identity SHALL receive exactly five independently materialized copies of that node's frozen A-grade repeatable package per real day. One sealed node SHALL have exactly one beneficiary identity version; the same living identity MAY accumulate entitlements from any number of different sealed nodes. Rewards SHALL continue while the player is offline and stop for future cutoffs only after an accepted life-terminal eligibility event. Each package SHALL contain its configured coin, experience, equipment draw and ordinary item or material draw, and SHALL exclude legend, key items, unique items and story-bound items.

#### Scenario: One identity has sealed multiple nodes

- **WHEN** the daily cutoff contains a living identity with three sealed-node entitlements
- **THEN** the system generates five idempotent reward slots for each node
- **AND** no global node-count cap or repeat-farming debuff reduces them

### Requirement: World economy records both production and external inflow

The system MUST satisfy auditable currency and goods equations that separately record world production, historical extraction, sealed rewards, consumption, destruction and currency burns. In the first ruleset, `Minted` SHALL equal zero and no authoritative minting object or event MAY exist. Any future minting SHALL require a new versioned world rule that declares the minting authority, inputs, quota and ledger event; historical extraction and sealed rewards SHALL remain external inflow and MUST NOT also count as minting. Trade, gifts, transport and taxes SHALL change owner or location but SHALL NOT change total quantity.

#### Scenario: Players hoard sealed rewards

- **WHEN** sealed rewards increase player-held inventory without corresponding consumption
- **THEN** total recorded supply increases by that external inflow
- **AND** the market MUST NOT invent demand, buyers or deliverable stock to conceal it

#### Scenario: A first-ruleset operation claims newly minted currency

- **WHEN** an annual draft or service decision contains a positive `Minted` amount or minting event
- **THEN** validation rejects the draft or decision
- **AND** historical-node and sealed-node coin remain recorded only as external inflow

### Requirement: Historical inertia preserves downstream results without falsifying resources

When higher-grade canon invalidates a causal dependency of later canon, the world core SHALL first find a legal replacement actor, organization, route, material, location or process. If normal replacement cannot satisfy a preserved downstream result, it MAY create a recorded historical-inertia scar that produces no tradable resource, revives no dead actor, duplicates no key item and creates no negative inventory.

#### Scenario: The original commander is dead in the new canon

- **WHEN** a later sealed result requires a qualified commander but its original actor died under replacement canon
- **THEN** the system points the role to a living, qualified and reachable replacement while preserving both old and new pointers
- **AND** the dead actor remains dead

#### Scenario: No legal repair exists

- **WHEN** preserving a downstream result would require reviving a dead actor, duplicating a key item or creating negative stock
- **THEN** personal settlement remains committed
- **AND** canon arbitration enters recoverable failure without downgrading or rerolling the candidate

### Requirement: Shared story threads are derived from unresolved canon facts

The world core SHALL create or advance a shared `StoryThread` only from a current-canon unresolved fact with typed actors, locations, evidence, pressures and completion conditions. A story thread MAY contribute opportunities to a future node only after the world simulation identifies real reachable participants and resources.

#### Scenario: Narrative text invents a threat

- **WHEN** generated prose mentions an enemy that has no supporting world fact
- **THEN** the text does not create a story thread, node, NPC or threat state
