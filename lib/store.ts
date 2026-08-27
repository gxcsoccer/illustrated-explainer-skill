/**
 * 磁盘缓存 + 进程内串行化（spec §6 / §9）。
 */

import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { GENERATED_DIR_SEGMENTS, GENERATED_URL_PREFIX } from "./config";
import { isPrebuilt } from "./manifest";

export function generatedDir(): string {
  return path.join(process.cwd(), ...GENERATED_DIR_SEGMENTS);
}

/** 红圈参考图的临时目录，不进仓库、不对外暴露。 */
export function markerDir(): string {
  return path.join(process.cwd(), ".markers");
}

export function ensureGeneratedDir(): string {
  const dir = generatedDir();
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** 文件路径完全由 id 派生，客户端无法指定文件名（spec §10：无路径穿越风险）。 */
export function imagePathForId(id: string): string {
  return path.join(generatedDir(), `${id}.png`);
}

export function imageUrlForId(id: string): string {
  return `${GENERATED_URL_PREFIX}/${id}.png`;
}

/** 本机磁盘上是否存在且非空。 */
export function existsOnDisk(id: string): boolean {
  const file = imagePathForId(id);
  try {
    return existsSync(file) && statSync(file).size > 0;
  } catch {
    return false;
  }
}

/**
 * 缓存是否命中：本机磁盘命中，或属于随仓库发布的预生成页面。
 * 后者让线上（读不到 public/）也能秒开。
 */
export function isCached(id: string): boolean {
  return existsOnDisk(id) || isPrebuilt(id);
}

/**
 * 出图请求在进程内严格串行（spec §9：一个 promise 尾巴就够了）。
 * 挂在 globalThis 上，避免 dev 模式下模块热重载把队列丢掉。
 */
const LOCK_KEY = "__explainer_generation_tail__";

type GlobalWithTail = typeof globalThis & { [LOCK_KEY]?: Promise<unknown> };

export function withGenerationLock<T>(task: () => Promise<T>): Promise<T> {
  const scope = globalThis as GlobalWithTail;
  const previous = scope[LOCK_KEY] ?? Promise.resolve();
  const result = previous.then(task, task);
  // 无论成败都把尾巴接上，并吞掉 rejection，避免影响后续排队者。
  scope[LOCK_KEY] = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
