/**
 * 挑坐标的工具：把计划里挂在某个父页下的所有下钻点，一次性叠到父图上，
 * 一眼确认红圈落在你想钻的东西上。输出 .markers/preview-<id>.png（不进仓库）。
 *
 * 用法：
 *   npm run preview                 # 默认预览首页上的下钻点
 *   npm run preview -- <父页id>
 *   npm run preview -- <父页id> 0.42 0.74   # 临时试一个还没写进计划的坐标
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PLAN } from "../explainer.plan";
import { firstPageId } from "../lib/ids";
import { compositeRedMarker } from "../lib/marker";
import { findChildNodes, type DrillNode } from "../lib/plan";
import { imagePathForId, markerDir } from "../lib/store";

const [idArg, xArg, yArg] = process.argv.slice(2);
const parentId = idArg ?? firstPageId(PLAN.query);
const parentFile = imagePathForId(parentId);

if (!existsSync(parentFile)) {
  console.error(
    `父页图片不存在：${parentFile}\n先把这一页出出来（npm run pregenerate），再来挑坐标。`,
  );
  process.exit(1);
}

const nodes: DrillNode[] =
  xArg !== undefined && yArg !== undefined
    ? [{ x: Number(xArg), y: Number(yArg), label: "试一下" }]
    : findChildNodes(PLAN, parentId);

if (nodes.length === 0) {
  console.error(
    `计划里 ${parentId} 下面没有下钻点。\n` +
      `可以先临时试坐标：npm run preview -- ${parentId} 0.5 0.5`,
  );
  process.exit(1);
}

let buffer: Buffer = readFileSync(parentFile);
for (const node of nodes) {
  buffer = compositeRedMarker(buffer, node.x, node.y);
  console.log(`  · (${node.x}, ${node.y})  ${node.label}`);
}

mkdirSync(markerDir(), { recursive: true });
const out = path.join(markerDir(), `preview-${parentId}.png`);
writeFileSync(out, buffer);
console.log(`预览图：${out}`);
