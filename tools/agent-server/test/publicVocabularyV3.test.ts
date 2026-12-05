import assert from "node:assert/strict";
import test from "node:test";

import {
  publicJourneyLedgerReason,
  publicV3Text,
  requirePublicRegionLabel,
  requirePublicVocabularyLabel,
} from "../lib/epoch/publicVocabulary.ts";

test("V3 public vocabulary maps canonical Journey regions and event labels", () => {
  assert.equal(requirePublicRegionLabel("region_gray_harbor"), "灰港");
  assert.equal(requirePublicRegionLabel("region_deepsea_carcass"), "深海尸骸");
  assert.equal(requirePublicVocabularyLabel("event", "information_acquisition"), "取得信息");
  assert.equal(requirePublicVocabularyLabel("journey_world", "faction"), "阵营声望");
});

test("V3 public vocabulary maps every authoritative Phase 6 task family", () => {
  const expected = new Map([
    ["resource_acquisition", "取得资源"],
    ["information_acquisition", "取得信息"],
    ["structured_challenge", "完成结构化挑战"],
    ["companion_support", "支援同伴"],
    ["resource_preservation", "保护资源"],
    ["priority_commission", "完成优先委托"],
    ["crisis_retreat", "从危机中撤退"],
    ["cultivation_material", "取得修行材料"],
    ["crafting_material", "取得制作材料"],
    ["repeated_route_audit", "检查重复路线变化"],
  ]);
  for (const [taskFamily, label] of expected) {
    assert.equal(requirePublicVocabularyLabel("journey_task", taskFamily), label);
    assert.equal(publicV3Text(`本局目标是${taskFamily}。`), `本局目标是${label}。`);
  }
});

test("V3 public vocabulary fails closed for unknown enum and object keys", () => {
  assert.throws(
    () => requirePublicRegionLabel("region_not_in_public_vocabulary"),
    /public_vocabulary_missing:region:region_not_in_public_vocabulary/,
  );
  assert.throws(
    () => requirePublicVocabularyLabel("resource", "journey_reward_internal"),
    /public_vocabulary_missing:resource:journey_reward_internal/,
  );
});

test("V3 visible prose rejects unknown snake_case values and tool names", () => {
  assert.equal(publicV3Text("服务器记录了 information_acquisition。"), "服务器记录了取得信息。");
  assert.throws(
    () => publicV3Text("默认显示 journey_reward_internal。"),
    /public_vocabulary_missing:text:journey_reward_internal/,
  );
  assert.throws(
    () => publicV3Text("调用 obsidian_epoch.resume_journey 继续。"),
    /public_vocabulary_forbidden:tool_name/,
  );
});

test("V3 Journey ledger maps canonical reasons without exposing opaque ids", () => {
  assert.equal(
    publicJourneyLedgerReason("journey_side_objective:journey_private:side_route"),
    "完成支线目标后的结算",
  );
  assert.equal(publicJourneyLedgerReason("由服务器确认的本局结算。"), "由服务器确认的本局结算。");
  assert.throws(
    () => publicJourneyLedgerReason("journey_unknown_reason:private_id"),
    /public_vocabulary_missing:journey_reason:journey_unknown_reason/,
  );
});
