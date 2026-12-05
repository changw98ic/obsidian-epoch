## ADDED Requirements

### Requirement: Both combat modes use one frozen physical combat profile
The first slice SHALL derive every combatant's physical profile from the `combat-resolution` capability using strength, agility, physique, lifetime, stamina, weapon, armor, and range inputs frozen in the match. Ordinary auto combat and elite tactical combat MUST use the same `attack`, `attackSpeed`, `moveSpeed`, `maxLife`, `defense`, `lifeRegen`, `stamina`, `range`, hit, critical, armor-penetration, and damage rules. The match module MUST NOT maintain a second attribute mapping or use the old exploration, raid, retaliation, or Journey power formulas as combat truth.

#### Scenario: Same character enters both modes
- **WHEN** one frozen character fights an ordinary group and later enters the elite battlefield without changing equipment
- **THEN** both combat records reference the same physical-profile version and source equipment instances
- **THEN** only mode-specific aggregation or spatial inputs differ

### Requirement: Entry combat power is only a gate and clear-rate input
The integer entry combat power MAY summarize the frozen physical profile for node admission and ordinary clear-rate selection, but it MUST NOT directly determine fixed life loss, single-hit damage, hit, dodge, critical, armor penetration, tactical movement, or death. Those outcomes SHALL use their relevant profile dimensions and facts.

#### Scenario: Two characters have equal entry power but different defenses
- **WHEN** both enter the same ordinary encounter with equal summary power but different defense, attack speed, and movement speed
- **THEN** they have the same clear-rate tier only if their power ratios match
- **THEN** their life and durability outcomes may differ through the causal combat dimensions

### Requirement: Ordinary auto combat uses the frozen exponential clear-rate table
At the start of an ordinary encounter, the match core SHALL freeze both sides' profiles, `combatPowerRatioBp`, `clearPerSecondBp`, projected per-second effects, skill policy, item auto-use policy, and seed references. Complete duration SHALL equal `CEIL_DIV(10000, clearPerSecondBp)`. The first ruleset MUST satisfy exactly: ratio `10000` completes in `10` seconds, ratio `15000` completes in `4` seconds, and ratio `20000` completes in `1` second. Ratios below baseline SHALL take longer according to the same versioned exponential table and SHALL NOT introduce a `0.5×` special baseline.

#### Scenario: Baseline ordinary encounter
- **WHEN** the character-to-encounter power ratio is `10000` basis points
- **THEN** the frozen clear plan reaches `10000` progress in exactly ten complete settlement seconds

#### Scenario: One-and-a-half power encounter
- **WHEN** the ratio is `15000` basis points
- **THEN** `CEIL_DIV(10000,clearPerSecondBp)` equals four seconds

#### Scenario: Double power encounter
- **WHEN** the ratio is `20000` basis points
- **THEN** the encounter completes after one settlement second

### Requirement: Ordinary combat advances on server time and survives disconnects
Every complete auto-combat settlement second SHALL append one tick batch, advance exactly `120` match minutes, apply planned item/skill triggers, update clear progress, apply life and durability effects, and run terminal checks. The server scheduler SHALL continue accepted auto combat while the player or Agent is offline. Reads, refreshes, disconnects, or retries MUST NOT pause, accelerate, duplicate, or reroll a tick.

#### Scenario: Agent disconnects for five seconds
- **WHEN** five due settlement seconds elapse while the Agent is disconnected
- **THEN** recovery commits each missing logical tick at most once in order
- **THEN** the resulting clear progress, match time, life, items, durability, and facts equal an uninterrupted replay

### Requirement: Ordinary incoming harm follows a causal combat chain
For every ordinary tick, the match core SHALL determine whether enemies can catch or reach the character, can make contact, can penetrate defense, and can produce a life consequence. A non-penetrating attack MUST NOT reduce life. Life loss MUST be calculated directly from the frozen physical dimensions, spatial/environment modifiers, active statuses, and deterministic seed references; it MUST NOT be a fixed percentage based solely on equal or lower summary power.

#### Scenario: Enemy cannot penetrate defense
- **WHEN** the frozen enemy attack cannot penetrate the character's effective defense in a tick
- **THEN** the character loses no life from that attack
- **THEN** equipped items still receive the minimum valid durability exposure

#### Scenario: Fast enemy can catch a slow character
- **WHEN** the enemy's movement and attack timing pass the reach and contact checks and its attack penetrates defense
- **THEN** a typed life-damage fact is calculated and applied before the terminal check

### Requirement: Combat damages every equipped item according to intensity
Every equipped weapon and armor instance SHALL receive an independent durability-loss fact for each applicable combat exposure. If an attack does not penetrate, the base loss SHALL be one durability unit. If it penetrates, loss SHALL be a ruleset-determined integer from `1%` through `10%` of that equipment's maximum durability according to actual combat intensity. An equipment affix named “耐久” SHALL halve loss by preserving half-unit remainder across events; it MUST NOT grant immunity.

#### Scenario: Ten harmless contacts hit durable armor
- **WHEN** ten non-penetrating exposures apply to equipment with the durability affix
- **THEN** the equipment loses exactly five durability units after remainder accounting

#### Scenario: High-intensity penetration occurs
- **WHEN** a penetrating exposure maps to `7%` loss on equipment with maximum durability `1000` and no durability affix
- **THEN** the committed loss is exactly `70`

### Requirement: Durability zero performs one independent core-damage check per core
When an equipment instance first reaches zero durability, the settlement batch SHALL perform exactly one deterministic `50%` damage check for every core currently installed in that equipment. Checks SHALL be independent and bound to stable core slot, equipment version, source fact, and seed purpose. A damaged core SHALL receive a severity value from actual overloss, combat intensity, core tier, process quality, and its check result. An undamaged core remains intact. Technical retries MUST NOT repeat checks. A first-tier core that must fall below tier one SHALL be destroyed; other damaged cores SHALL enter a `REFORGE_REQUIRED` equipment state according to their damage and later downgrade rules.

#### Scenario: Four-core weapon reaches zero durability
- **WHEN** the weapon crosses from positive durability to zero
- **THEN** four stable independent core checks are recorded exactly once
- **THEN** retrying the tick returns those same four outcomes without another draw

### Requirement: Frozen ordinary encounter values remain stable until that encounter ends
If equipment reaches zero durability during ordinary auto combat, the current encounter SHALL continue using the profile, clear rate, per-second life plan, and per-item durability plan frozen at encounter start. The match core SHALL apply the resulting equipment state when returning to `ACTIVE_MAP` and SHALL derive a new profile before any later encounter. It MUST NOT recalculate the current tick or recursively increase damage because an item broke.

#### Scenario: Shield breaks halfway through a ten-second encounter
- **WHEN** shield durability reaches zero on tick five
- **THEN** ticks six through ten use the original encounter profile
- **THEN** the next encounter sees the shield's committed broken or reforge-required state

### Requirement: Auto-use policy controls skills and ordinary consumables
Before ordinary combat starts, the match SHALL freeze an ordered auto-use policy for each admitted active skill and ordinary consumable. A policy MUST declare trigger condition, maximum uses, priority, target rule, and resource reservation. Unlisted items or skills MUST NOT be consumed automatically. The active-withdrawal item MUST never appear in an auto-use policy. Triggered uses SHALL produce the same cost, effect, status, cooldown, and fact types as tactical use.

#### Scenario: Healing item threshold is reached
- **WHEN** life crosses the frozen threshold and a reserved healing item remains
- **THEN** the server consumes at most the configured quantity and writes its effect facts in policy order
- **THEN** replay produces the same trigger second and outcome

### Requirement: The Greyport elite battle uses a radius-four hex battlefield
The assassination route SHALL include one tactical encounter against a Rift-Eye commander group on an axial-coordinate hex battlefield of radius four. The frozen battlefield SHALL declare passable cells, movement costs, sight blockers, light/heavy cover, elevation, hazards, interactive objects, combatant starting cells, and at least one valid exit. It MUST retain at least two traversable routes between the player start area and decisive objective. The first slice SHALL support two through eight enemies and SHALL NOT use Boss multi-stage rules.

#### Scenario: Elite battlefield content is published
- **WHEN** the Greyport content package is validated
- **THEN** every combatant start, objective, and exit is reachable under the frozen movement rules
- **THEN** line-of-sight and cover fixtures produce deterministic expected results

### Requirement: Tactical turns use initiative and two action points
Tactical initiative SHALL be the versioned integer combination of `55%` move speed and `45%` attack speed with stable tie-breaking. Each acting combatant SHALL receive exactly two action points. The first slice SHALL support move, basic attack, defend, equipped active skill, carried ordinary consumable, and tactical exit actions with explicit action-point, stamina, focus, cooldown, range, line-of-sight, and target rules. One full tactical round SHALL advance the frozen integer match-time cost of ten minutes.

#### Scenario: Character moves then attacks
- **WHEN** a legal move costs one action point and leaves a target in weapon range and sight
- **THEN** the character may spend the second action point on a basic attack
- **THEN** both actions, costs, positions, and effects are committed in sequence

#### Scenario: Skill is on cooldown
- **WHEN** the character attempts the equipped active skill before its frozen cooldown expires
- **THEN** the action is illegal and consumes no action point, focus, stamina, or item

### Requirement: Tactical attacks use deterministic spatial combat resolution
For each tactical attack, the grid layer SHALL determine range, line of sight, cover, elevation, facing, and back-attack inputs. The combat-resolution layer SHALL then resolve hit, dodge, critical, armor penetration, defense, and integer damage using the frozen profiles and deterministic seed reference. One state effect SHALL have one versioned application formula; the runtime MUST NOT calculate a second chance in another layer.

#### Scenario: Target is behind heavy cover
- **WHEN** the grid layer returns the frozen heavy-cover defense modifier for a legal ranged attack
- **THEN** the combat resolver applies that modifier exactly once
- **THEN** the resulting hit and damage facts preserve the spatial input reference

### Requirement: Tactical enemy AI obeys the same legal action rules
Each enemy turn SHALL enumerate only actions legal under current action points, stamina, range, sight, movement, cooldowns, statuses, objectives, and frozen policy. Utility inputs SHALL be integers in `0..100`; the highest utility legal action SHALL be selected with deterministic stable tie-breaking. AI MUST NOT teleport, spend unavailable resources, target unseen entities, bypass terrain, or execute a result directly.

#### Scenario: Commander has no legal attack target
- **WHEN** all player targets are out of range or sight
- **THEN** the AI chooses among legal move, defend, objective, or wait actions
- **THEN** it does not fabricate an attack or damage fact

### Requirement: Tactical withdrawal requires reaching an exit
Ordinary auto combat SHALL have no tactical retreat. In the elite battle, a surviving character MAY spend one action point at a valid exit to perform tactical withdrawal and return to the Greyport map. All time, damage, item use, durability, enemy changes, mission consequences, and facts already produced SHALL remain. Tactical withdrawal is not whole-match active withdrawal and SHALL NOT consume the one-million-coin item.

#### Scenario: Character exits the elite battlefield
- **WHEN** the character reaches a valid exit and legally spends one action point
- **THEN** the tactical encounter ends and the match returns to `ACTIVE_MAP`
- **THEN** the assassination mission remains unresolved or fails according to its frozen predicates rather than ending the whole match automatically

### Requirement: Combat death is committed before any survival-only completion
After every individual damage, healing, status, item, durability, movement-trigger, or reaction effect, the match SHALL update the affected state and check life termination before displaying encounter completion or mission readiness. A combat resolver only returns typed effects; the match core writes facts and the character core classifies an irreversible player-life terminal. Death MUST stop further actions in the same logical turn except effects already frozen as part of the same atomic batch.

#### Scenario: Opportunity attack kills the moving character
- **WHEN** movement triggers a legal opportunity attack that reduces life to zero
- **THEN** the death fact and terminal classification occur before the destination interaction or objective action
- **THEN** no survival-only loot or completion reward is granted
