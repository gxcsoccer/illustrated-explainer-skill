/**
 * 预生成计划：要提前出好哪一页、以及在那一页上提前钻好哪些位置。
 *
 * 坐标是归一化的 (0–1)，按画面上的实际内容挑——点哪儿钻哪儿。
 * label 只用于界面提示与文档，**不会进入提示词**（spec §7：提示词里不写坐标也不写标签）。
 *
 * 挑坐标的正确顺序是：先出第一页 → `npm run preview` 看红圈落在哪 → 再写死坐标。
 * 下面是占位示例，请改成你自己的主题。
 */

import type { PregenPlan } from "./lib/plan";

export const PLAN: PregenPlan = {
  query: "火山是怎么喷发的",
  label: "火山总览",
  drills: [
    // { x: 0.5, y: 0.5, label: "岩浆房", children: [{ x: 0.3, y: 0.4, label: "气泡与压力" }] },
  ],
};
