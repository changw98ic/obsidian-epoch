## ADDED Requirements

### Requirement: A historical node offers exactly three persistent tasks

After a player selects a historical node and living identity, the match core SHALL read the world-frozen `frozenTaskOpportunityPoolSize` and exactly that many stored default-history opportunities, where the frozen size is in `6..12`. It SHALL filter that pool and persist exactly three distinct server-issued tasks. It MUST NOT recalculate pool size from `ImpactTier`, map size, faction count, story pressure or character state. The player MUST explicitly choose one; the other two MUST NOT become side quests, hidden tasks or fallback routes in that match.

#### Scenario: The player changes equipment after seeing the offers

- **WHEN** the same identity unequips gear, upgrades or reopens the offer page
- **THEN** the same three persisted tasks are returned
- **AND** current attributes, combat power and equipment do not alter their selection

#### Scenario: Fewer than three legal opportunities remain

- **WHEN** the server cannot prove three reachable tasks for that identity class
- **THEN** match entry is unavailable for that identity
- **AND** the system does not invent a filler task or return a shorter list

#### Scenario: Match inputs imply a different pool size

- **WHEN** the node version stores ten opportunities but current map or faction formulas would otherwise suggest twelve
- **THEN** the match validates and reads the stored ten
- **AND** it does not generate, expect or reference two nonexistent opportunities

### Requirement: Task selection reads identity history rather than current combat build

Task weighting MAY read historical relevance, true identity access, relationships, applicable knowledge and current-canon legend themes. It MUST NOT read current attributes, combat power or equipment. A dominant legend theme SHALL bias at least one offer while the final set still spans at least two objective families.

#### Scenario: A protector and a hunter enter the same node

- **WHEN** their identity, relationship, knowledge and legend profiles differ
- **THEN** their fixed offers MAY differ toward protection and combat respectively
- **AND** neither receives an offer merely because one equipped a stronger weapon

### Requirement: Match start freezes one immutable snapshot

Starting a selected task SHALL validate that the identity is living, the node is open, the selected loadout has no backup equipment, and current combat power is at most 1.5 times the node's frozen default-protagonist power. It SHALL then freeze the mission contract, world slice, character slice, ruleset, map, time budget and deterministic seeds. If power exceeds the cap, it SHALL return `ENTRY_POWER_EXCEEDED(currentPower,maxEntryPower)`, release the attempted entry lock, create no world slice, character slice or match, charge no cost, change no equipment and preserve the same three task offers.

#### Scenario: The character lowers power to enter

- **WHEN** the original loadout exceeds the cap and the player unequips enough items to meet it
- **THEN** entry succeeds using the lower current power
- **AND** excluded equipment remains unavailable for the entire match

#### Scenario: The selected loadout exceeds the cap

- **WHEN** current combat power is greater than the frozen default-protagonist power multiplied by 1.5
- **THEN** match creation is rejected with the current power and exact permitted maximum
- **AND** no slice, match, payment, automatic unequip or task-offer refresh occurs
- **AND** the player MAY unequip gear outside the match and resubmit the same offer

### Requirement: A match uses a finite connected regional map and action time

The proposed ruleset SHALL generate 7 to 12 reachable map nodes and a 360-to-720-hour in-match budget. Each action SHALL pay an explicit integer-minute cost; waiting for player or Agent thought SHALL consume no match time. Exploring one map node SHALL cost two match hours and reveal exactly five distinct facts supported by the snapshot or later ledger facts.

#### Scenario: An action cannot fit in remaining time

- **WHEN** a non-interruptible action requires more time than remains
- **THEN** the server rejects it before consuming resources
- **AND** an explicitly interruptible action MAY complete only whole fifteen-minute blocks and preserve only their real partial effects

### Requirement: Free-form action intent is adjudicated into facts

The match core SHALL accept legal free-form intent instead of requiring a server option list. It SHALL validate actor, target, location, knowledge, permission, time and resources, calculate capability, difficulty and risk, pay costs, and append a success, partial-success, failure or registered loss-of-control fact. An illegal action SHALL fail before cost; a legal failed action SHALL retain costs that actually occurred.

#### Scenario: A player attempts an unlisted rescue method

- **WHEN** the method is physically and legally expressible from the snapshot
- **THEN** the server adjudicates it through the same capability, risk and fact pipeline as predefined actions
- **AND** story prose cannot override the result

### Requirement: Narrative conflict advances through autonomous actors and fact predicates

Each match SHALL contain two to four fact-backed conflict fronts with incompatible actors, a contested object and registered pressure thresholds. NPCs SHALL act on the same in-match timeline using only their knowledge, goals, resources, relationships and risk preferences. Mission progress SHALL use success, alternative-outcome and irreversible-failure predicates over facts rather than a universal ordered step percentage. After each committed batch, those predicates SHALL derive exactly one `MissionReadiness` in order: `SUCCESS_READY`, `ALTERNATIVE_READY`, `FAILED_LOCKED`, or `IN_PROGRESS`. A readiness state alone MUST NOT end the match or freeze rewards, evaluation, or candidate history.

#### Scenario: Six hours pass during player work

- **WHEN** a player action advances match time by six hours
- **THEN** all NPC actions due within those six hours resolve in chronological order
- **AND** their own duration does not charge the player the same six hours again

#### Scenario: A mission reaches its success threshold

- **WHEN** a committed fact makes the core success predicate true and no higher-priority match terminal occurs
- **THEN** readiness becomes `SUCCESS_READY` while the match remains actionable
- **AND** later facts may change readiness until an actual terminal freezes the result

### Requirement: A ready mission can be concluded explicitly from a safe map state

A living identity SHALL be allowed to submit a typed `CONCLUDE_MATCH` intent through the ordinary match-action interface only in `ACTIVE_MAP`, outside combat and immediate hostile effects. The server SHALL accept it only when readiness is `SUCCESS_READY`, `ALTERNATIVE_READY`, or `FAILED_LOCKED`, append one accepted-conclusion fact, and charge no item, currency, or match time. If readiness is `IN_PROGRESS`, it SHALL return `MISSION_NOT_CONCLUDABLE` without appending an event or changing a version. The same still-active match MAY continue before conclusion; this MUST NOT create a continuation, resume, or reopened-branch object.

#### Scenario: The player continues after mission success

- **WHEN** readiness is `SUCCESS_READY` and the player performs another legal map action instead of concluding
- **THEN** the action resolves normally with its real time, resource and risk costs
- **AND** no task reward, grade, settlement, or candidate history was frozen at the earlier threshold

#### Scenario: The player attempts to conclude too early

- **WHEN** readiness is `IN_PROGRESS` and `CONCLUDE_MATCH` is submitted
- **THEN** the server returns `MISSION_NOT_CONCLUDABLE` with zero side effects

### Requirement: Match NPC policy and knowledge are frozen and executable

Each foreground match NPC SHALL have one immutable `MatchNpcSnapshot` containing `sourceNpcId + sourceNpcVersionId`, one frozen knowledge snapshot and hash, and one `MatchNpcPolicySnapshot`. The policy snapshot SHALL contain candidate templates, hard and forbidden predicates, goal weights, emergency actions, confidence thresholds, a `BaseCadenceMinutes` integer in `15..1440`, and the canonical deterministic tie-break rule. In-match observations SHALL append to a `MatchNpcKnowledgeOverlay`; they MUST NOT overwrite the base snapshot or world knowledge. All urgency and immediate-utility inputs SHALL be integers in `0..100`. An ordinary action SHALL require every necessary belief to have usable confidence at least `500/1000` and utility greater than zero; a registered emergency MAY use confidence `300..499` only after adding at least `20/100` risk. That risk SHALL lower the six-term utility through a versioned survival-score calculation and SHALL remain an input to action resolution; it MUST NOT be an unused field or a seventh ad-hoc utility weight. The selected NPC action SHALL be signed as a system `MatchIntent` and follow the same legality, cost and fact path as other match actions.

#### Scenario: A low-confidence rumor is the only premise

- **WHEN** an ordinary NPC action depends on one belief whose usable confidence is 499
- **THEN** the action is absent from legal candidates
- **AND** no time, item, resource or fact is consumed for it

#### Scenario: Two actions tie

- **WHEN** two legal actions have equal utility and urgency
- **THEN** the match chooses by the canonical seed ticket and stable action identity order
- **AND** retry, reconnect and replay choose the same action

#### Scenario: The NPC observes a new fact in the match

- **WHEN** a fact is within that NPC's legal perception and precedes its decision time
- **THEN** one overlay evidence row references that fact
- **AND** the frozen base knowledge and source world NPC version remain unchanged

### Requirement: Every match uses one combat fact model at two resolutions

Every match SHALL include at least one combat opportunity. Ordinary encounters SHALL resolve automatically from one frozen physical profile; elite and Boss encounters SHALL use a single-character-versus-many hex battle. Both modes MUST share the same attributes, skills, items, states, durability, death events and `FactLedger` types rather than maintain separate damage or reward truths.

#### Scenario: A state affects both combat modes

- **WHEN** an active state declares an automatic contribution and a hex effect
- **THEN** ordinary combat reads its frozen automatic definition
- **AND** hex combat applies its per-action definition
- **AND** both produce the same authoritative state and resource event types

### Requirement: Ordinary combat follows the frozen exponential clear model

At ordinary-combat entry, the server SHALL calculate all effective values once. With `r = characterPower / nodeBaselinePower`, the design curve for clear progress per complete real second SHALL be `min(100, 10 * 10^(r-1))` percentage points. Runtime SHALL read a ruleset-versioned fixed-point lookup as `clearPerSecondBp` and calculate `expectedSeconds = CEIL_DIV(10000, clearPerSecondBp)`; it MUST NOT use an unrounded continuous duration. Each complete real second SHALL advance two match hours. The server SHALL process each second atomically in the order damage and costs, death, encounter clear and match-time exhaustion.

#### Scenario: Power equals baseline

- **WHEN** `r` equals 1 and no earlier terminal event occurs
- **THEN** the encounter requires ten complete real seconds
- **AND** advances twenty match hours

#### Scenario: Power is one and a half times baseline

- **WHEN** `r` equals 1.5 and no earlier terminal event occurs
- **THEN** the fixed lookup and final ceiling require four complete real seconds
- **AND** the encounter does not end at the continuous estimate of approximately 3.16 seconds

#### Scenario: Power reaches twice baseline

- **WHEN** `r` is at least 2 and no earlier terminal event occurs
- **THEN** `clearPerSecondBp` is capped at 10000
- **AND** the encounter requires one complete real second

#### Scenario: Equipment reaches zero durability during the encounter

- **WHEN** an equipped item falls from positive durability to zero
- **THEN** each embedded core receives one independent 50-percent damage check
- **AND** the already frozen encounter summary remains unchanged until that encounter ends
- **AND** the broken item contributes no effect to the next encounter

### Requirement: Ordinary-combat item use is policy-driven and paid

Every ordinary item MAY define an active combat use. The identity SHALL configure a default auto-use policy at entry and MAY alter it only while outside combat; each ordinary encounter SHALL freeze its current policy before resolution. The server SHALL reserve and consume only items and power resources whose trigger, target and priority can legally occur. The withdrawal item SHALL never be auto-used in combat.

#### Scenario: A newly found healing item is configured

- **WHEN** the identity obtains it, remains outside combat and registers a valid health trigger
- **THEN** the next ordinary encounter MAY reserve and consume it according to that frozen trigger
- **AND** disconnecting or refreshing cannot change the result after combat starts

### Requirement: Hex combat uses explicit spatial turns

Elite battles SHALL use a radius-four hex area and Boss battles a radius-five area unless real terrain closes cells. Units SHALL receive two action points on their turn, use integer axial coordinates, pay movement, stamina, item and skill costs, and obey range, line of sight, cover, elevation, opportunity attacks, states and cooldowns. Each full round SHALL cost ten match minutes.

#### Scenario: A character attacks from behind cover

- **WHEN** range, sight, resources and action points are valid
- **THEN** hit chance, effective defense, position, cover, armor ignore, type relation and critical result are calculated from the frozen rules and independent deterministic draws
- **AND** damage and durability facts commit before death is checked

### Requirement: Combat withdrawal differs by encounter type

Ordinary combat SHALL provide no normal retreat. An elite encounter MAY allow tactical withdrawal through a real exit for one action point, retaining all costs and facts. A Boss prelude SHALL offer fight to the death, self-preserving escape or counter-betrayal as real encounter commitments; leaving a Boss encounter SHALL NOT by itself withdraw from the whole match.

#### Scenario: The player leaves an elite battle

- **WHEN** the identity reaches a valid exit and pays the tactical-withdraw action
- **THEN** the match returns to the regional map
- **AND** injury, time, consumed items, durability and mission consequences remain

### Requirement: The paid active-withdrawal item works only outside combat

The store SHALL sell the active-withdrawal item for exactly 1,000,000 coin. Using it SHALL require a living identity, a non-combat state and one uninterrupted real second. Success SHALL consume the item and end the match for scoring; if readiness is `IN_PROGRESS`, the mission SHALL settle as abandoned under its frozen failure rules. This paid early exit is distinct from zero-cost `CONCLUDE_MATCH` for a ready mission and SHALL NOT waive task failure penalties.

#### Scenario: An enemy engages during activation

- **WHEN** combat begins before the uninterrupted second completes
- **THEN** withdrawal does not occur
- **AND** consumption follows the item's registered activation-cost timing rather than an ad hoc refund rule

### Requirement: Match terminal causes have one strict order

After every atomic action or ordinary-combat second, the system SHALL check in order: accepted physical death or other irreversible identity end; successful paid active-withdrawal item; a content-declared irreversible decisive-node resolution; an accepted `CONCLUDE_MATCH`; and exhausted match time. The first satisfied cause SHALL end the match. Mission success, legal alternative, failure readiness, map-node completion, encounter completion, or technical failure MUST NOT independently end it. A decisive-node predicate SHALL be publishable only when it irreversibly closes the central event and is not an ordinary mission threshold under another name. Death SHALL immediately end the life and match, while already committed facts from the same atomic action remain eligible for evaluation.

#### Scenario: The final attack kills both Boss and identity

- **WHEN** one atomic action commits both the Boss objective fact and the identity's zero-life fact
- **THEN** the match ends by death
- **AND** the objective fact remains in evaluation and candidate history
- **AND** no survival-only encounter reward is granted

#### Scenario: Success and time exhaustion occur together

- **WHEN** one nonlethal batch makes readiness `SUCCESS_READY` and reduces remaining time to zero without an accepted conclusion
- **THEN** terminal reason is time exhaustion
- **AND** final mission outcome still reads the committed success facts

### Requirement: Mission failure carries predeclared consequences

Every mission contract SHALL contain at least one executable failure consequence and SHALL select its severity from frozen stake, verified culpability and unresolved damage. Personal deposits, actual consumption or lawful personal debt MAY settle without canon; NPC, faction, region, position and shared wanted-state effects SHALL require accepted canon.

#### Scenario: A resource farmer withdraws without helping the mission

- **WHEN** the identity deliberately abandons a high-stakes mission after spending most time on unrelated extraction
- **THEN** the frozen culpability and damage inputs select the applicable failure tier
- **AND** the character keeps legally extracted ordinary resources if it survives
- **AND** the task penalty still applies according to its ownership class

### Requirement: Evaluation prioritizes consequential deeds over damage volume

Each node SHALL freeze a 100-point evaluation with character deeds as the largest category and with mission, world or NPC result, time or resource control, and investigation or special-branch categories. Facts derived only from damage, kills or combat control SHALL contribute no more than 45 total points. Grades SHALL be failure 0-39, D 40-54, C 55-69, B 70-84, A 85-94 and S 95-100.

#### Scenario: A character kills every enemy but ignores civilians

- **WHEN** combat facts are excellent but mission and non-combat world-result facts are absent
- **THEN** combat-only contribution remains capped at 45
- **AND** prose describing the act as heroic cannot add points

### Requirement: Every S-enabled node has a verifiable S-grade path

A node SHALL freeze its maximum grade at publication. A small coverable node MAY cap at A and close when the next node in its coverage sequence is published. A major retrospective node MUST allow S and remain open until sealed. Every S-enabled node SHALL publish only after the generator proves at least one achievable path to all S-grade gates. An S outcome SHALL require at least 95 points, a valid mission or alternative outcome, at least one decisive non-combat person, resource, faction, evidence, rule or world result, and no frozen S disqualifier.

#### Scenario: A node reaches S canon

- **WHEN** an S candidate strictly replaces lower current canon
- **THEN** the world core seals the node
- **AND** later equal-S submissions cannot replace or reopen it

### Requirement: Historical extraction remains full except for repeated coin

A surviving identity SHALL receive the full actually acquired material, equipment, ordinary item and experience amounts on every legitimate repeat. Only carried coin SHALL use the integer rule `p=clamp(successfulPriorCoinExtractions,0,10)`, `multiplierBp=10000-9*p^3`, and `settledCoin=floor(acquiredCoin*multiplierBp/10000)`. The count SHALL be rebuilt from immutable `IdentityNodeCoinExtractionRecord` rows scoped to the current `identityId + lifeVersion + nodeId`; one row SHALL be appended only after a positive coin extraction commits. A new life or a new node identity SHALL start with no such records.

#### Scenario: The ninth successful coin extraction settles

- **WHEN** the identity has eight prior positive coin extractions from that node
- **THEN** the multiplier is 5392 basis points and coin is rounded down once
- **AND** material, equipment, item and experience amounts are not reduced

### Requirement: Settlement and candidate history share one frozen fact ledger

An ended match SHALL produce one personal settlement and one candidate history from the same immutable facts. Survival SHALL clear match injury but retain consumed items, durability, persistent costs, knowledge, growth and legally carried resources. Death SHALL deny all new ordinary carry-out, leave pre-entry property in the world for estate handling, and retain only knowledge through the character line.

#### Scenario: Candidate canon is not accepted

- **WHEN** the candidate grade is equal to or below current canon
- **THEN** personal settlement and first-person knowledge remain
- **AND** legend, shared relationships, offices, key-item location and shared story threads do not change

### Requirement: Results tell the story before showing system detail

After personal settlement and canon arbitration reach a stable result or explicit pending state, the result view SHALL present: historical-match story, outcome and grade, canon or sealing result, personal gains and losses, shared-world changes, then folded fact and calculation detail. Every named actor, death, item, reward and world change in prose MUST reference an authoritative fact.

#### Scenario: Story generation fails validation

- **WHEN** generated prose includes an unsupported event
- **THEN** the system rejects it and produces a deterministic fact-template story
- **AND** settlement, canon and evaluation remain unchanged
