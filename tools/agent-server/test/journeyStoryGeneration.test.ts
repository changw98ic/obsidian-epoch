import assert from "node:assert/strict";
import test from "node:test";

import {
  buildStoryPrompt,
  collectStoryMaterial,
  validateGeneratedStory,
  type JourneyStoryMaterial,
  type StoryMaterialSource,
} from "../lib/epoch/journeyStoryGeneration.ts";

function baseSource(overrides: Partial<StoryMaterialSource> = {}): StoryMaterialSource {
  return {
    mission: {
      whyItMatters: "北境商道近来频频失货，商队急需有人查清失踪货物的下落。",
      successCondition: "找回失踪货物并确认盗匪窝点的位置。",
      startLocationName: "北境关口",
    },
    resolvedActions: [
      {
        title: "夜探商道",
        content: "你在夜间潜入商道，沿车辙追踪到一处山口。",
        location: { name: "北境关口", locationId: "loc-1", regionId: "r-north", kind: "landmark" },
        risk: "medium" as const,
      },
      {
        title: "夜探商道",
        content: "你在夜间潜入商道，沿车辙追踪到一处山口。",
        location: { name: "北境关口", locationId: "loc-1", regionId: "r-north", kind: "landmark" },
        risk: "medium" as const,
      },
      {
        title: "突入窝点",
        content: "你与守卫短兵相接，夺回了部分货物。",
        location: { name: "山口窝点", locationId: "loc-2", regionId: "r-north", kind: "search_area" },
        risk: "high" as const,
      },
    ],
    endReason: "main_completed",
    endingDetails: {
      endReason: "main_completed",
      finalRequirementId: "req-1",
      completionEvidence: "服务器在冻结历史镜像中记录了全部主线要求组。",
    },
    settlementLines: [
      {
        category: "resource",
        label: "专注力",
        before: 3,
        delta: -1,
        after: 2,
        reason: "服务器按风险规则核算了1单位专注力。",
      },
    ],
    ...overrides,
  };
}

test("collectStoryMaterial gathers facts and deduplicates repeated actions", () => {
  const material = collectStoryMaterial(baseSource());
  assert.equal(material.actions.length, 2, "duplicate action should be collapsed");
  assert.equal(material.actions[0]!.title, "夜探商道");
  assert.equal(material.actions[1]!.riskLabel, "风险较高");
  assert.equal(material.endReason, "main_completed");
  assert.deepEqual(
    material.keyChoices,
    ["夜探商道", "突入窝点"],
  );
  assert.equal(material.mission.startLocationName, "北境关口");
});

test("collectStoryMaterial never invents facts not present in the source", () => {
  const material = collectStoryMaterial(baseSource({ resolvedActions: [] }));
  assert.equal(material.actions.length, 0);
  assert.equal(material.keyChoices.length, 0);
  // mission + ending + settlement still pass through unchanged.
  assert.equal(material.mission.whyItMatters.length > 0, true);
  assert.equal(material.settlementLines.length, 1);
});

test("validateGeneratedStory accepts a grounded second-person paragraph", () => {
  const material = collectStoryMaterial(baseSource());
  const good = "你趁着夜色离开北境关口，沿商道上的车辙一路向北追踪。夜风里夹着松脂和铁锈的气味，你在山口发现了被劫的货物残骸，与守卫短兵相接后夺回了大部分货品。天亮前你把盗匪窝点的位置和剩余货物一起带回商队，掌柜清点无误后向你郑重道谢。";
  assert.ok(good.length >= 80, "fixture must be at least 80 chars");
  const verdict = validateGeneratedStory(good, material);
  assert.equal(verdict.ok, true, verdict.reason ?? "expected ok");
  assert.equal(typeof verdict.text, "string");
  assert.ok(verdict.text!.length >= 80);
});

test("validateGeneratedStory rejects a fullwidth percent sign (U+FF05)", () => {
  const material = collectStoryMaterial(baseSource());
  const leak = "你顶着风雪回到北境关口，清点本局护送的货物，发现途中损失了近50％的物资，剩余大半也已残破不堪。你把残破的账目与残余货物一并交予商队掌柜，对方沉默良久后，只拍了拍你的肩膀，没有多说什么。";
  const verdict = validateGeneratedStory(leak, material);
  assert.equal(verdict.ok, false, "fullwidth ％ must be blocked like ASCII %");
});

test("validateGeneratedStory rejects compounds split by / or |", () => {
  const material = collectStoryMaterial(baseSource());
  const leak = "你回到北境关口整理本局记录，将每一项 option/id 与 match|id 逐一核对归档，确认无误后封存入档。夜色渐深，你把卷宗交予商队掌柜，作为这趟护送的最终凭据，随后便转身离开商道。";
  const verdict = validateGeneratedStory(leak, material);
  assert.equal(verdict.ok, false, "option/id and match|id must collapse to banned compounds");
});

test("validateGeneratedStory rejects undefined and empty text", () => {
  const material = collectStoryMaterial(baseSource());
  assert.equal(validateGeneratedStory(undefined, material).ok, false);
  assert.equal(validateGeneratedStory("", material).ok, false);
  assert.equal(validateGeneratedStory("   \n  ", material).ok, false);
});

test("validateGeneratedStory rejects text that is too short", () => {
  const material = collectStoryMaterial(baseSource());
  const tooShort = "你完成了任务，回家了。";
  const verdict = validateGeneratedStory(tooShort, material);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.reason, "story_too_short");
});

test("validateGeneratedStory rejects text that exceeds the upper bound", () => {
  const material = collectStoryMaterial(baseSource());
  const tooLong = "你完成了任务。".repeat(200);
  const verdict = validateGeneratedStory(tooLong, material);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.reason, "story_too_long");
});

test("validateGeneratedStory rejects text missing a complete-sentence ending", () => {
  const material = collectStoryMaterial(baseSource());
  const noStop = "你趁着夜色离开北境关口，沿商道上的车辙一路向北追踪，夜风里夹着松脂和铁锈的气味，你在山口发现了被劫的货物残骸，与守卫短兵相接后夺回了大部分货品，天亮前你把盗匪窝点的位置和剩余货物一起带回商队";
  assert.ok(noStop.length >= 80, "fixture must be at least 80 chars");
  const verdict = validateGeneratedStory(noStop, material);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.reason, "story_not_complete_sentence");
});

test("validateGeneratedStory rejects leaked system terms (English + Chinese)", () => {
  const material = collectStoryMaterial(baseSource());
  const withServerTerm = "你回到关口时天色微明，服务器确认了你的主线要求已经全部记入历史镜像。掌柜清点货物后向你郑重道谢，把这次托付的酬金如数交到你手里，你还了礼，转身离开商道，沿途的晨雾慢慢散开。";
  assert.ok(withServerTerm.length >= 80, `fixture must be at least 80 chars, got ${withServerTerm.length}`);
  const leaked = "你在关口耐心核对 resolution 与 score，把 evidence 整理成册带回商队。掌柜对照清单连连点头，把这次的酬劳一并付给了你，你收下后踏上了回程的路，沿途山色在晨光里一点点亮起来。";
  assert.ok(leaked.length >= 80, `fixture must be at least 80 chars, got ${leaked.length}`);
  assert.equal(validateGeneratedStory(withServerTerm, material).ok, false);
  assert.equal(validateGeneratedStory(withServerTerm, material).reason, "story_banned_term");
  assert.equal(validateGeneratedStory(leaked, material).ok, false);
  assert.equal(validateGeneratedStory(leaked, material).reason, "story_banned_term");
});

test("validateGeneratedStory rejects vague cliché phrasings", () => {
  const material = collectStoryMaterial(baseSource());
  const cliche = "你做出了关键选择，现场局势随之改变。你带着本局的成果慢慢返程，心里记挂着后续要处理的事情，脚步却格外轻快，沿途的灯火一盏盏亮起来，仿佛在替你记住这一程的每个细节。";
  assert.ok(cliche.length >= 80, "fixture must be at least 80 chars");
  const verdict = validateGeneratedStory(cliche, material);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.reason, "story_cliche");
});

test("validateGeneratedStory strips surrounding quotes before judging", () => {
  const material = collectStoryMaterial(baseSource());
  const good = "你趁着夜色离开北境关口，沿商道上的车辙一路向北追踪。夜风里夹着松脂和铁锈的气味，你在山口发现了被劫的货物残骸，与守卫短兵相接后夺回了大部分货品。天亮前你把盗匪窝点的位置和剩余货物一起带回商队，掌柜清点无误后向你郑重道谢。";
  assert.ok(good.length >= 80, "fixture must be at least 80 chars");
  const verdict = validateGeneratedStory(`“${good}”`, material);
  assert.equal(verdict.ok, true);
  assert.equal(verdict.text, good);
});

test("buildStoryPrompt produces a second-person, fact-bound, system-term-free instruction", () => {
  const material: JourneyStoryMaterial = collectStoryMaterial(baseSource());
  const prompt = buildStoryPrompt(material);
  assert.equal(typeof prompt, "string");
  assert.ok(prompt.includes("第二人称"));
  assert.ok(prompt.includes("北境关口"));
  assert.ok(prompt.includes("夜探商道"));
  // The prompt must instruct the model to avoid system terms.
  assert.ok(/系统术语|服务器/.test(prompt));
  // The prompt must constrain length so the output fits the validator + contract.
  assert.ok(/600|字数|不超过/.test(prompt));
});

// ── Issue #1 (nkb.10.2 stage-2 adversarial): fact-anchor grounding ──
// validateGeneratedStory must actually use the material — a paragraph that
// invents places/people outside the server-owned facts and mentions no real
// location must be rejected. A paragraph that names a real location passes.

test("validateGeneratedStory rejects a fabricated story that names no real location", () => {
  const material = collectStoryMaterial(baseSource());
  const fabricated =
    "你独自走进幽暗的地下洞窟，火把的光在湿冷的岩壁上摇晃。独眼巨人格鲁从阴影里缓缓现身，低沉的喘息回荡在石厅之间。你握紧武器，与它周旋许久，终于在它露出破绽的一瞬将其击退，带着它遗落的徽记沿来路返回营地的篝火旁。";
  assert.ok(fabricated.length >= 80, "fixture must be at least 80 chars");
  assert.ok(!fabricated.includes("北境关口"), "fixture must not contain the real start location");
  assert.ok(!fabricated.includes("山口窝点"), "fixture must not contain a real action location");
  const verdict = validateGeneratedStory(fabricated, material);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.reason, "story_not_grounded");
});

test("validateGeneratedStory accepts an otherwise-fanciful paragraph once it names a real location", () => {
  const material = collectStoryMaterial(baseSource());
  // Same invented creature, but the protagonist departs from the real
  // start location — that anchor is enough to ground the story in the match.
  const grounded =
    "你离开北境关口后独自走进幽暗的地下洞窟，火把的光在湿冷的岩壁上摇晃。独眼巨人格鲁从阴影里缓缓现身，低沉的喘息回荡在石厅之间。你握紧武器，与它周旋许久，终于在它露出破绽的一瞬将其击退，带着它遗落的徽记沿原路返回。";
  assert.ok(grounded.length >= 80, "fixture must be at least 80 chars");
  assert.ok(grounded.includes("北境关口"), "fixture must contain the real start location");
  const verdict = validateGeneratedStory(grounded, material);
  assert.equal(verdict.ok, true, verdict.reason ?? "expected ok");
});

// ── Issue #3 (nkb.10.2 stage-2 adversarial): Chinese system terms + separator
// bypass. The prompt forbids 进度/完成度/评分/证据/百分比 and the literal % sign;
// the validator must catch them, and must not let "option id"/"match id" slip
// through just because a space splits the compound.

test("validateGeneratedStory rejects Chinese system terms forbidden by the prompt", () => {
  const material = collectStoryMaterial(baseSource());
  const tail = "确认每一项都已记入册中，掌柜点头收下货物，向你郑重道谢。随后你转身踏上回程，沿途晨雾慢慢散开，商道又恢复了往来的喧响，远处的山色在天光里一点点亮起来，夜风里带着松脂与铁锈的气味。";
  assert.ok(tail.length >= 80, "shared tail must clear the min-length bar on its own");
  const cases: Array<{ readonly term: string; readonly story: string }> = [
    { term: "进度", story: `你回到北境关口后核对本局进度，${tail}` },
    { term: "完成度", story: `你回到北境关口后核对本局完成度，${tail}` },
    { term: "评分", story: `你回到北境关口后核对本局评分，${tail}` },
    { term: "证据", story: `你回到北境关口后整理本局证据，${tail}` },
    { term: "50%", story: `你回到北境关口后清点本局50%的货物，${tail}` },
  ];
  for (const { term, story } of cases) {
    assert.ok(story.length >= 80, `fixture for ${term} must be at least 80 chars`);
    const verdict = validateGeneratedStory(story, material);
    assert.equal(verdict.ok, false, `expected rejection for term ${term}`);
    assert.equal(verdict.reason, "story_banned_term", `expected banned_term for ${term}, got ${verdict.reason}`);
  }
});

test("validateGeneratedStory rejects spaced compound system terms (option id / match id)", () => {
  const material = collectStoryMaterial(baseSource());
  const spaced = "你回到北境关口，对照 option id 与 match id 一一核对，确认没有遗漏后把记录交给了掌柜。掌柜道谢后送你出门，沿途的灯火一盏盏亮起来，夜风里带着松脂的气味。";
  assert.ok(spaced.length >= 80, "fixture must be at least 80 chars");
  const verdict = validateGeneratedStory(spaced, material);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.reason, "story_banned_term");
});
