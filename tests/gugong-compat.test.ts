/**
 * 兼容性回归：用 examples/gugong 的计划展平出来的 id，必须和已经上线的
 * gxcsoccer/gugong-explainer（https://gugong-explainer.vercel.app）里那 13 张图完全一致。
 *
 * 这条测试守的是「内容寻址」这个契约：只要 hash 输入的拼法、坐标取整方式或者
 * cacheVersion 变了，这里就会红——因为那意味着所有已经出好的图全部作废。
 *
 * 这个用例只测工具箱自己，scripts/scaffold.ts 不会把它复制给使用者。
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { PLAN } from "../examples/gugong/explainer.plan";
import { CACHE_VERSION } from "../lib/config";
import { flattenPlan } from "../lib/plan";

/** 线上 demo 里真实存在的 public/generated/<id>.png。 */
const DEPLOYED: Array<{ depth: number; label: string; id: string }> = [
  { depth: 0, label: "故宫总览", id: "649e1f7c2a4dc83ee1d6e234111bd3d4509112ea" },
  { depth: 1, label: "午门", id: "fc84bd0f24b14be86118c5b591f908935a3f074e" },
  { depth: 1, label: "太和殿", id: "f9a6359a119dbd3b392e599e337bc7dfe7adf74a" },
  { depth: 1, label: "总平面与中轴线", id: "6ddc65392a8324da0091df3b0ba8f7522aff2773" },
  { depth: 1, label: "斗拱与木构架", id: "2efcdbce605f6bdac92155b8979139dbe8f7a17b" },
  { depth: 1, label: "城楼、城墙与护城河", id: "05b77b059f31263a34839ec28bdd60a80158277e" },
  { depth: 1, label: "屋脊与脊兽", id: "f0b076eaeeff4fe041d34f36133fe669c74aa601" },
  { depth: 1, label: "中轴线的象征", id: "9843ae5fc14b3e548f8b318f5c213ec9fb8c6b87" },
  { depth: 1, label: "乾清宫（后三宫）", id: "1b78a7d7028520b872aeaf068e9b2f4dc8864dfb" },
  { depth: 2, label: "琉璃瓦件", id: "65a63f5463b68178d2386179eef399b7e38db8b6" },
  { depth: 2, label: "角楼平面与柱网", id: "ebf79ebd75cd54b139143ec137d0dc678142cf67" },
  { depth: 3, label: "瓦当龙纹", id: "d7f20de3eef51f161f4087d378ee693abefbe022" },
  { depth: 4, label: "瓦当中心钮", id: "ae55bcc9ffe40c7c15b16a66b992aee7b0f8f03c" },
];

test("前提：这条用例只在 cacheVersion 为 v1 时有意义", () => {
  assert.equal(
    CACHE_VERSION,
    "v1",
    "改了 cacheVersion 就等于作废所有缓存，这条兼容性用例需要同步更新",
  );
});

test("故宫示例计划算出的 id 与线上 demo 的 13 张图逐一对应", () => {
  const flat = flattenPlan(PLAN)
    .flat()
    .map((page) => ({ depth: page.depth, label: page.label, id: page.id }));
  assert.equal(flat.length, DEPLOYED.length);
  assert.deepEqual(flat, DEPLOYED);
});

test("示例计划最深有 5 层", () => {
  const levels = flattenPlan(PLAN);
  assert.equal(levels.length, 5);
});
