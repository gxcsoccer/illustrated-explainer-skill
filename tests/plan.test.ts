import assert from "node:assert/strict";
import { test } from "node:test";
import { childPageId, firstPageId } from "../lib/ids";
import { findChildNodes, flattenPlan, validatePlan, type PregenPlan } from "../lib/plan";

const PLAN: PregenPlan = {
  query: "火山是怎么喷发的",
  label: "火山总览",
  drills: [
    {
      x: 0.3,
      y: 0.6,
      label: "岩浆房",
      children: [{ x: 0.5, y: 0.4, label: "气泡与压力" }],
    },
    { x: 0.7, y: 0.25, label: "火山灰柱" },
  ],
};

test("计划展平成按深度分层的列表", () => {
  const levels = flattenPlan(PLAN);
  assert.equal(levels.length, 3);
  assert.deepEqual(
    levels.map((level) => level.length),
    [1, 2, 1],
  );
  assert.deepEqual(
    levels.flat().map((page) => page.label),
    ["火山总览", "岩浆房", "火山灰柱", "气泡与压力"],
  );
  assert.deepEqual(
    levels.flat().map((page) => page.depth),
    [0, 1, 1, 2],
  );
});

test("展平出来的 id 就是内容寻址算出来的 id", () => {
  const levels = flattenPlan(PLAN);
  const root = firstPageId(PLAN.query);
  assert.equal(levels[0][0].id, root);

  const magma = childPageId(root, 0.3, 0.6);
  assert.equal(levels[1][0].id, magma);
  assert.equal(levels[2][0].id, childPageId(magma, 0.5, 0.4));

  const request = levels[1][0].request;
  assert.equal(request.kind, "child");
  if (request.kind === "child") {
    assert.equal(request.parentId, root);
    assert.deepEqual(request.parentClick, { x: 0.3, y: 0.6 });
  }
});

test("findChildNodes 能顺着树找到某一页下面的下钻点", () => {
  const root = firstPageId(PLAN.query);
  assert.deepEqual(
    findChildNodes(PLAN, root).map((node) => node.label),
    ["岩浆房", "火山灰柱"],
  );
  assert.deepEqual(
    findChildNodes(PLAN, childPageId(root, 0.3, 0.6)).map((node) => node.label),
    ["气泡与压力"],
  );
  assert.deepEqual(findChildNodes(PLAN, childPageId(root, 0.7, 0.25)), []);
  assert.deepEqual(findChildNodes(PLAN, "0".repeat(40)), []);
});

test("坐标越界 / 缺 label 直接报错，不要等烧掉几分钟才发现", () => {
  assert.throws(
    () => validatePlan({ ...PLAN, drills: [{ x: 1.2, y: 0.5, label: "越界" }] }),
    /\[0,1\]/,
  );
  assert.throws(
    () => validatePlan({ ...PLAN, drills: [{ x: 0.5, y: Number.NaN, label: "非数" }] }),
    /\[0,1\]/,
  );
  assert.throws(() => validatePlan({ ...PLAN, drills: [{ x: 0.5, y: 0.5, label: "  " }] }), /label/);
  assert.throws(() => validatePlan({ ...PLAN, query: "   " }), /1–300/);
  assert.throws(() => validatePlan({ ...PLAN, label: "" }), /label/);
});

test("同一父页下坐标取整后重复会报错（否则两页静默塌成一页）", () => {
  assert.throws(
    () =>
      validatePlan({
        ...PLAN,
        drills: [
          { x: 0.401, y: 0.46, label: "甲" },
          { x: 0.404, y: 0.4649, label: "乙" },
        ],
      }),
    /取整后相同/,
  );
  // 拉开 0.01 就没问题
  assert.doesNotThrow(() =>
    validatePlan({
      ...PLAN,
      drills: [
        { x: 0.4, y: 0.46, label: "甲" },
        { x: 0.41, y: 0.46, label: "乙" },
      ],
    }),
  );
});

test("空计划也合法：只出第一页", () => {
  const levels = flattenPlan({ query: "火山是怎么喷发的", label: "火山总览", drills: [] });
  assert.equal(levels.length, 1);
  assert.equal(levels[0].length, 1);
});
