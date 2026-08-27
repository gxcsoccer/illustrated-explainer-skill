/**
 * 内容寻址的页面 id（spec §6）。
 *
 * - 首页 id  = hash("first" + version + normalize(query))
 * - 子页 id  = hash("child" + version + parentId + round(x,2) + round(y,2))
 *
 * id 是确定性的：同一个主题永远得到同一张首页，点同一个位置永远得到同一张子页，
 * 所以 Back 与缩略图跳转都是零成本的，改 cacheVersion 可以一次性作废全部缓存。
 */

import { createHash } from "node:crypto";
import { CACHE_VERSION } from "./config";

/** id 形状：40 位小写十六进制。用于严格校验客户端传来的 parentId。 */
export const ID_REGEX = /^[0-9a-f]{40}$/;

export function isPageId(value: unknown): value is string {
  return typeof value === "string" && ID_REGEX.test(value);
}

/** normalize：trim、折叠空白、转小写。 */
export function normalizeQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ").toLowerCase();
}

function fingerprint(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex").slice(0, 40);
}

export function firstPageId(query: string): string {
  return fingerprint(`first${CACHE_VERSION}${normalizeQuery(query)}`);
}

/** 坐标保留 2 位小数，防止像素级抖动把缓存打散。 */
export function roundCoordinate(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return (rounded === 0 ? 0 : rounded).toFixed(2);
}

export function childPageId(parentId: string, x: number, y: number): string {
  return fingerprint(
    `child${CACHE_VERSION}${parentId}${roundCoordinate(x)}${roundCoordinate(y)}`,
  );
}
