## ADDED Requirements

### Requirement: Terminal result freezes once from the complete FactLedger
When a strict terminal is reached, the match core SHALL stop accepting new intents and atomically freeze one `ImmutableMatchResult`, one `MatchEvaluation`, one `PersonalSettlement` input, and one `CandidateHistory` from the same ordered FactLedger hash. The result SHALL retain terminal reason, node and mission versions, world- and character-slice IDs and hashes, ruleset version, all seed commitments, evaluation evidence, acquired assets, consumed assets, durability changes, knowledge, task penalties, key-item outcomes, and candidate world changes. Repeated finalization MUST return the same objects and hashes.

#### Scenario: Finalization is retried after restart
- **WHEN** the server restarts after freezing the result but before applying personal settlement
- **THEN** recovery reads the existing immutable result and does not rescore, reroll loot, rebuild facts, or create another candidate

### Requirement: Evaluation uses the six frozen grades and five dimensions
The Greyport node SHALL score exactly `100` points using the frozen default dimensions: bright deeds `40`, selected core objective `20`, NPC/region/world outcome `20`, time/resource/cost control `10`, and investigation/hidden facts/special branches `10`. Each dimension SHALL score only declared facts and round once by the ruleset integer method. Total score SHALL map to: `0..39=FAILURE`, `40..54=D`, `55..69=C`, `70..84=B`, `85..94=A`, `95..100=S`. Final grade SHALL be the lower of raw grade and the mission's frozen `MaxGrade`.

#### Scenario: Greyport evacuation scores 87
- **WHEN** the fixture facts produce dimension scores `33 + 20 + 18 + 8 + 8`
- **THEN** the total is `87` and the raw and final grades are A

#### Scenario: Score reaches a grade boundary
- **WHEN** a deterministic fixture scores exactly `95`
- **THEN** its raw grade is S before S-specific eligibility checks

### Requirement: Combat-only contribution cannot dominate the narrative score
Facts whose only effect is damage, killing, or combat control SHALL contribute at most `45` total points. A combat action MAY support additional non-combat score only when separate facts prove that it saved a person, recovered a resource, changed an allegiance, preserved evidence, opened a route, or changed another declared world state. Skill names, animations, prose, or mission labels MUST NOT bypass this cap.

#### Scenario: Character kills every enemy but ignores civilians
- **WHEN** all positive evidence is combat-only and no independent civilian, evidence, resource, route, faction, or rule result exists
- **THEN** combat-derived score cannot exceed `45`
- **THEN** the result cannot obtain S solely from kills

### Requirement: Incomplete core objectives cap the result at C
If neither the selected mission's core success predicate nor a frozen legal alternative predicate is true, the core-objective dimension SHALL score zero and final grade SHALL be capped at C. S additionally SHALL require score at least `95`, `MaxGrade=S`, a core or legal-alternative completion fact, at least one decisive non-combat result, and no frozen `SDisqualifier`. Settlement MUST NOT invent or remove an S condition after play.

#### Scenario: Resource farmer withdraws without completing escort
- **WHEN** the character survives and carries resources out through active withdrawal but no core or legal-alternative mission predicate is true
- **THEN** the core objective scores zero and final grade cannot exceed C
- **THEN** the frozen failure penalty remains part of personal settlement

### Requirement: Greyport S requires voluntary counterphase and an irreversible shared-world cost
A Greyport result SHALL be eligible for S only when the frozen ledger proves all content-specific gates: `fact_gh_three_anchor_consent` references three distinct, uncontrolled actor intents from the tower, civic, and underharbor anchors; `fact_gh_counterphase_live_closed_loop` places all responses inside one `30`-match-minute window and each uses field measurements no more than `15` match minutes old; `fact_gh_heart_spring_fused_as_seal` irreversibly transforms the world key item to `fused_underharbor_seal`; `fact_gh_fissure_contained` is true; at least `190/200` protected evacuees reach legal safety; and candidate world effects include `world_rule_gh_postseal_navigation_loss`, closure of the west deep-water berth, and `harborThroughputBp=6500`. Coerced, eye-locked, proxy-signed, or pre-scripted anchor responses SHALL disqualify S. The permanent navigation loss SHALL be a required consequence, not an avoidable-resource-loss scoring penalty, and later replacement technology MUST NOT restore the original heart spring.

#### Scenario: A lossless rescue is submitted as S
- **WHEN** a candidate saves the protected population and closes the fissure but leaves the heart spring usable in the tide bell or omits the navigation-loss world effect
- **THEN** Greyport S eligibility is rejected even when raw score is at least `95`
- **THEN** settlement does not invent heart-spring fusion, berth closure, or throughput loss to make the candidate pass

#### Scenario: One anchor is controlled
- **WHEN** all three responses occur inside the time window but one source actor is under eye-lock, coercion, or proxy control
- **THEN** `fact_gh_three_anchor_consent` is not valid and S is disqualified
- **THEN** a static sequence or player command cannot substitute for that actor's voluntary intent

### Requirement: Personal settlement is applied before canon arbitration
The application coordinator SHALL submit PersonalSettlement to the character core before recording external inflow or asking the world core to arbitrate canon. The character core SHALL apply it exactly once by `personalSettlementId + matchId + lifeIdentityId + lifeVersion` and return one immutable receipt. A later external-inflow, canon, canon-effect, or story failure MUST NOT roll back or reapply that receipt.

#### Scenario: World core is unavailable after personal application
- **WHEN** the character receipt commits and the process stops before any world write
- **THEN** the character's legal personal gains, losses, knowledge, experience, items, consumption, durability, and penalties remain committed once
- **THEN** recovery resumes from external-inflow registration with the same frozen result

### Requirement: Surviving characters carry only actually acquired ordinary results
A surviving character SHALL carry out all ordinary materials, equipment, consumable items, valid experience, and currency supported by acquisition and ownership facts, subject to load and mission rules frozen before terminal. Temporary injuries and match-only statuses SHALL clear at settlement; item consumption, ammunition use, equipment durability, core damage, and legally established personal penalties SHALL remain. Critical, unique, or plot-bound key items MUST NOT enter personal reward slots, permanent inventory, compensation, or replacement draws.

#### Scenario: Character survives with ordinary and key items
- **WHEN** the ledger proves acquisition of star-iron, one ordinary weapon, and a world-unique seal key
- **THEN** star-iron and the ordinary weapon may enter permanent character ownership
- **THEN** the seal key produces only a candidate world-custody outcome and occupies no personal reward slot

### Requirement: Death preserves knowledge but loses match-acquired ordinary carry-out
If the character core accepts physical death or another irreversible life end for the exact active identity version, PersonalSettlement SHALL grant no match-acquired ordinary currency, materials, equipment, items, or experience to that life or the next life. It SHALL retain acquired knowledge and skill knowledge for the CharacterLine, retain all actual consumptions and durability/core damage, apply valid task penalties and estate references, archive the dead identity, and prevent further actions. The next life MUST NOT inherit the old level, attributes, experience balance, activated skills, inventory, equipment, currency, relationships, position, legend, injuries, or statuses.

#### Scenario: Character learns the commander's true name and dies
- **WHEN** the knowledge fact precedes a valid death fact in the same match
- **THEN** the CharacterLine retains the sourced knowledge for the future life
- **THEN** no ordinary match loot, currency, or experience is carried into either life

### Requirement: Repeated extraction reduces only carried currency
For a surviving character with positive acquired node currency, the character core SHALL rebuild `n` from immutable positive `IdentityNodeCoinExtractionRecord` entries for the same life identity version and historical node. It SHALL set `k=clamp(n,0,10)`, `multiplierBp=10000-9*k*k*k`, and `carriedCoin=FLOOR_DIV(baseCoin*multiplierBp,10000)`. Materials, equipment, items, and experience MUST NOT use this reduction. A new life identity version or a different node SHALL start at `n=0`. A new extraction record SHALL be written only when positive currency actually settles.

#### Scenario: First positive currency extraction
- **WHEN** `n=0` and base acquired currency is `12000`
- **THEN** the multiplier is `10000` basis points and carried currency is `12000`

#### Scenario: Ninth attempt after eight successful extractions
- **WHEN** `n=8` and base acquired currency is `10000`
- **THEN** the multiplier is `5392` basis points and carried currency is `5392`
- **THEN** all valid material, equipment, item, and experience lines remain unreduced

### Requirement: Experience has one balance and one application algorithm
The character core SHALL store experience only as the remaining integer balance inside the current level-to-next-level interval and SHALL append an immutable ledger entry for every grant, skill payment, and level-up. Every positive settlement grant SHALL first process the identity's ordered cross-life skill-unlock queue without skipping the head, then apply all remaining experience to automatic level-up and repeat until no legal payment or level-up remains. Experience from a lower level interval MUST NOT pay a skill whose fixed unlock cost exceeds what that interval is allowed to pay. Experience MUST NOT be traded, transferred to another identity, or retained as an account currency.

#### Scenario: Grant can unlock queued skill and level up
- **WHEN** the incoming experience can legally pay the queue head and the remainder reaches the next-level threshold
- **THEN** the skill payment occurs first and the remaining amount levels the identity automatically
- **THEN** each step has its own ledger entry under the same settlement operation

#### Scenario: Queue head is not yet payable
- **WHEN** the current level interval cannot legally pay the fixed cost of the queue head
- **THEN** the server does not skip to a later skill
- **THEN** it still applies available experience to legal level-up and checks the same head again afterward

### Requirement: Applied carry-out is registered as external world inflow
After the character receipt commits, the coordinator SHALL submit one idempotent `ExternalInflowRecord` for every actually applied historical carry-out line that changes total currency or ordinary goods. The unique key SHALL include source type, personal settlement ID, and line index. Historical inflow SHALL not subtract current mines, warehouses, NPC inventories, or world production and SHALL not be counted as `Minted`. Failed registration SHALL be recoverable from the character receipt and MUST NOT create a second character asset.

#### Scenario: Equipment settles before inflow registration fails
- **WHEN** one equipment reward enters character ownership and the world write fails
- **THEN** retry records the same source line once without creating or transferring another equipment instance

### Requirement: Candidate history is built independently of personal rewards
CandidateHistory SHALL contain only world-relevant facts supported by the frozen ledger: task outcome, NPC survival and roles, region damage, faction actions, key-item custody and irreversible state transition, local-rule and economic-capacity effects, current-canon deed attribution, shared StoryThread changes, dependencies, evaluation grade, and source pointers. It MUST NOT treat personal loot, experience, ordinary currency, or story prose as proof of world history. Candidate creation and personal settlement SHALL share the same FactLedger hash but use separate stable IDs. A Greyport S candidate SHALL carry the fused heart-spring state, west-berth closure, and `harborThroughputBp=6500` as one inseparable world-effect set.

#### Scenario: Character receives loot from a failed candidate
- **WHEN** the character survives with valid ordinary loot but the candidate grade cannot replace current canon
- **THEN** the personal receipt remains valid
- **THEN** no shared NPC, region, faction, key-item, legend, or shared StoryThread change is applied from that candidate

### Requirement: Canon replacement requires a strictly higher grade
The world core SHALL serialize arbitration per historical node version and compare grades using `FAILURE < D < C < B < A < S`. A candidate MAY replace current canon only if its final grade is strictly higher. Equal or lower grade MUST return a non-mutating decision and MUST NOT use raw score, completion time, operation order, or random draw as a tie-break. Concurrent candidates SHALL be processed in accepted order under the same node fence.

#### Scenario: A replaces B
- **WHEN** an A-grade Greyport candidate is arbitrated against the B-grade default canon
- **THEN** it becomes current canon exactly once and produces a new node/world version

#### Scenario: A cannot replace A
- **WHEN** another A-grade candidate is later arbitrated against current A canon
- **THEN** the world returns equal-grade rejection and leaves the current-canon pointer unchanged

#### Scenario: Two A candidates race against B
- **WHEN** two A candidates arrive concurrently
- **THEN** the first accepted candidate may replace B
- **THEN** the second is rejected as equal grade after reading the resulting A canon

### Requirement: Only an accepted S canon seals the node
An S-grade candidate SHALL create a sealed-node decision only when it has first become the current canon. The world core SHALL then close new task offers and match creation for that node and create exactly one `SealedEntitlement` bound to the winning current life identity. The entitlement SHALL store its creation time and first eligible Asia/Shanghai `04:00` cutoff, but this change SHALL NOT issue daily rewards. A non-canon S, any A or lower result, or an equal-grade S MUST NOT seal or change the beneficiary.

#### Scenario: S replaces A and seals Greyport
- **WHEN** a legal S candidate is accepted against current A canon
- **THEN** the same canon decision seals the node and creates one beneficiary entitlement
- **THEN** all later task-offer and start requests for Greyport are rejected as sealed

### Requirement: Historical inertia preserves later established history
If accepted candidate effects must be merged into a later world revision, the world core SHALL build an explicit historical-inertia plan. Later established deaths, destruction, migrations, and other irreversible facts SHALL remain. A dead referenced NPC MAY be replaced only by a legal living NPC that can fill the required role, with predecessor/successor pointers and scars recorded. If no legal plan exists, canon processing SHALL enter `CANON_PENDING_REPAIR`, publish no partial revision, and leave personal settlement untouched.

#### Scenario: Original quartermaster is dead in the later world
- **WHEN** an accepted candidate requires a living quartermaster relationship but the source NPC later died and a valid successor exists
- **THEN** the later death remains true and the relationship effect points to the successor through an inertia record
- **THEN** the candidate's accepted history and later world both remain traceable

#### Scenario: No legal successor exists
- **WHEN** all possible closures violate frozen world facts or rules
- **THEN** canon remains pending repair without publishing half of the changes
- **THEN** the character's personal receipt is not revoked or repeated

### Requirement: Canon-bound character effects follow only current-canon actions
Legend, canon-recognized relationships, positions, permissions, and shared StoryThread identity effects SHALL be applied with a stable `canonDecisionId` only after canon acceptance. Legend SHALL derive solely from actions the character actually performed in current canon; it SHALL not require witnesses and SHALL not arise from speech alone. When a higher grade replaces that canon, effects supported only by the old canon SHALL be invalidated or recomputed, while personal knowledge, ordinary assets, currency, experience, consumptions, and durability remain unchanged.

#### Scenario: Old monster-kill canon is replaced by civilian rescue
- **WHEN** a higher-grade rescue history replaces a canon whose only legend source was the character's monster kills
- **THEN** the old kill-sourced legend ceases to be current and rescue-sourced effects are applied from the new facts
- **THEN** neither character loses previously settled ordinary rewards

### Requirement: Settlement stages are independently resumable
The application coordinator SHALL persist stage receipts for `RESULT_FROZEN`, `PERSONAL_APPLIED`, `INFLOW_RECORDED`, `CANON_DECIDED`, `CANON_EFFECTS_APPLIED`, and `STORY_READY`. Recovery SHALL resume from the first missing stage using the original stable IDs and hashes. A stage MUST NOT be marked complete until its authoritative owner has committed. The player read model SHALL distinguish personal settlement complete, canon pending, canon pending repair, canon rejected, canon accepted, and story pending.

#### Scenario: Process crashes after canon acceptance
- **WHEN** canon is committed but canon-bound character effects and story are not
- **THEN** recovery starts with the existing canon decision ID and applies only the missing later stages
- **THEN** it does not arbitrate another candidate or repeat personal rewards
