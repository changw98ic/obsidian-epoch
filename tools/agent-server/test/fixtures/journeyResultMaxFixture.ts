/**
 * Test-only, de-identified content boundary derived from the journey_00000028
 * audit findings. It preserves the audited shape and stress conditions without
 * copying a captured page, a real identity, a real token, or a real event ID.
 */
export const journeyResultMaxFixture = Object.freeze({
  auditSource: {
    originalRecapLengths: [64, 49, 34, 17],
    internalEventType: "information_acquisition",
    auditedMobileContentHeightPx: 3_230,
  },
  view: {
    version: 3,
    journeyId: "journey_fixture_max",
    identity: {
      displayName: "灰港长夜调查员",
    },
    mission: {
      title: "在潮汐封港前查清失踪药单去向并护送林舟穿过灰港夜市返回诊疗站",
      hook: "夜班药单在交接前失踪，诊疗站记录员林舟被困在临时封锁的灰港夜市外。",
      objective: "找回药单、确认篡改者留下的线索，并把林舟安全护送回诊疗站。",
      stakes: "如果药单未能在封港前送回，夜班病人会断药，篡改记录的人也会销毁证据。",
      urgency: "下一次潮汐警报响起前，港区闸门只剩一次通行窗口。",
    },
    outcome: {
      status: "completed",
      summary: "药单和篡改证据都已送回诊疗站，林舟安全返回，灰港守望开始追查封港名单。",
    },
    narrativeBeats: [{
      kind: "setup",
      title: "药单失踪与封港倒计时",
      observedConsequence: "林舟确认夜班药单在交接桌上被调换，港区闸门将在下一次警报后关闭。",
      whyItMatters: "药单关系到夜班病人的用药，封港也会让调换记录的人有时间销毁证据。",
      evidenceRefs: ["evidence:episode:arrival"],
    }, {
      kind: "decision",
      title: "先核对仓库签收痕迹",
      playerAction: "你放弃直接追人，先消耗体力绕到仓库核对潮湿脚印、封条和签收册。",
      observedConsequence: "签收册夹层里留下了被撕去一半的封港名单，脚印则指向夜市药材摊。",
      whyItMatters: "这次选择把一次猜测变成可核对的路线，也保住了后续追查内应的证据。",
      evidenceRefs: ["evidence:action:warehouse-check", "evidence:resolution:warehouse-check"],
    }, {
      kind: "consequence",
      title: "穿过夜市带回药单",
      playerAction: "你用急救绷带处理林舟的伤口，再从夜市侧门护送他和药单离开。",
      observedConsequence: "药单在闸门关闭前送抵诊疗站，林舟的伤势稳定，但你的体力和绷带都有实际消耗。",
      whyItMatters: "病人没有断药，结算也必须同时记下救援成本，不能只显示正向奖励。",
      evidenceRefs: ["evidence:action:night-market-exit", "evidence:settlement:consumables"],
    }, {
      kind: "resolution",
      title: "证据推动新的追查",
      playerAction: "你把封港名单残页交给灰港守望，并要求保留原始签收记录。",
      observedConsequence: "守望确认名单遭到内部篡改，林舟愿意继续协助，诊疗站恢复了夜班保障。",
      whyItMatters: "本局不仅完成护送，还留下了可继续追查的明确目标，但尚未查明内应身份。",
      evidenceRefs: ["evidence:world-commit:gray-watch", "evidence:journey:settlement"],
    }],
    grade: {
      tier: "优秀",
      scoreBps: 9_180,
      summary: "主线与适用支线全部完成，证据完整且没有失败行动；总分未达到“惊世”的 9400 分门槛。",
      criteria: [{
        key: "main_objective",
        label: "主线完成",
        achieved: "药单与林舟均已安全送回诊疗站。",
        requirement: "完成找回药单和安全护送两项目标。",
        evidenceRefs: ["evidence:resolution:night-clinic"],
      }, {
        key: "applicable_side_objectives",
        label: "适用支线",
        achieved: "封港名单残页已交给灰港守望。",
        requirement: "保留并提交可验证的篡改证据。",
        evidenceRefs: ["evidence:world-commit:gray-watch"],
      }, {
        key: "execution_quality",
        label: "执行质量",
        achieved: "关键行动完成，成本与后果都有记录。",
        requirement: "关键行动成功且结算证据闭合。",
        evidenceRefs: ["evidence:journey:settlement"],
      }, {
        key: "failed_actions",
        label: "失败行动",
        achieved: "本局没有失败行动。",
        requirement: "没有失败行动。",
        evidenceRefs: ["evidence:journey:resolutions"],
      }, {
        key: "exceptional_success",
        label: "卓越成功",
        achieved: "仓库核查保住了名单残页。",
        requirement: "至少一次行动达到卓越成功。",
        evidenceRefs: ["evidence:resolution:warehouse-check"],
      }, {
        key: "astonishing_eligibility",
        label: "惊世资格",
        achieved: "未达到 9400 分，不能获得惊世。",
        requirement: "至少 9400 分，并满足风险或重大世界影响条件。",
        evidenceRefs: ["evidence:grade:score"],
      }],
    },
    settlement: {
      resourceChanges: [{
        label: "体力",
        before: 8,
        delta: -2,
        after: 6,
        reason: "绕行仓库并穿过封锁区的行动成本。",
        evidenceRefs: ["evidence:action:warehouse-check"],
      }, {
        label: "钱币",
        before: 5,
        delta: 3,
        after: 8,
        reason: "诊疗站支付的夜间护送报酬。",
        evidenceRefs: ["evidence:settlement:reward"],
      }],
      itemChanges: [{
        label: "急救绷带",
        before: 2,
        delta: -1,
        after: 1,
        reason: "为受伤的林舟止血。",
        evidenceRefs: ["evidence:action:night-market-exit"],
      }, {
        label: "灰港通行徽记",
        before: 0,
        delta: 1,
        after: 1,
        reason: "灰港守望认可本次证据移交。",
        evidenceRefs: ["evidence:settlement:item-grant"],
      }],
      progressionChanges: [{
        label: "调查进度",
        before: 42,
        delta: 6,
        after: 48,
        reason: "核对签收册并保留封港名单残页。",
        evidenceRefs: ["evidence:resolution:warehouse-check"],
      }, {
        label: "灰港声望",
        before: 11,
        delta: 2,
        after: 13,
        reason: "守望认可你保护证据并完成护送。",
        evidenceRefs: ["evidence:world-commit:gray-watch"],
      }],
      worldChanges: [{
        kind: "npc",
        label: "林舟的信任",
        before: 1,
        delta: 2,
        after: 3,
        reason: "你在封港前完成救援并公开记录了实际成本。",
        evidenceRefs: ["evidence:world-commit:lin-zhou"],
      }, {
        kind: "region",
        label: "灰港诊疗保障",
        before: 4,
        delta: 1,
        after: 5,
        reason: "夜班药单及时送达，诊疗站避免断药。",
        evidenceRefs: ["evidence:world-commit:night-clinic"],
      }],
    },
    nextAction: {
      label: "追查封港名单背后的内应",
      instruction: "带着名单残页和林舟的证词，向灰港守望核对下一批闸门值守记录。",
    },
    continuation: {
      publicId: "continue_fixture_max",
      resumePath: "/epoch/continue/continue_fixture_max",
      expiresAt: "2026-08-09T00:00:00.000Z",
      actionLabel: "复制续局信息",
    },
  },
  technicalEvidence: {
    eventType: "information_acquisition",
    eventRef: "evidence:event:information-acquisition",
    publicLabel: "取得信息",
  },
});

export type JourneyResultMaxFixture = typeof journeyResultMaxFixture;
