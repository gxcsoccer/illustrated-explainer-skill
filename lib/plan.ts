/**
 * 预生成计划：一棵归一化坐标的树，描述「要提前钻好哪些位置」。
 *
 * 计划里的 id 完全由内容决定（spec §6），所以整棵树在出图之前就能算出来——
 * 这也是 `--plan` 能只打印 id 树的原因。
 */

import { childPageId, firstPageId, roundCoordinate } from "./ids";
import { QUERY_MAX_LENGTH, QUERY_MIN_LENGTH } from "./config";

export interface DrillNode {
  /** 归一化横坐标 0–1，指向父页画面上的一个具体东西。 */
  x: number;
  /** 归一化纵坐标 0–1。 */
  y: number;
  /** 人类可读的标签，只用于界面提示与文档，不会进入提示词。 */
  label: string;
  children?: DrillNode[];
}

export interface PregenPlan {
  /** 第一页的主题。 */
  query: string;
  /** 第一页的标签。 */
  label: string;
  drills: DrillNode[];
}

export type PlannedRequest =
  | { kind: "first"; query: string }
  | { kind: "child"; parentId: string; parentClick: { x: number; y: number } };

export interface PlannedPage {
  id: string;
  label: string;
  depth: number;
  request: PlannedRequest;
}

/**
 * 校验计划。宁可在出图之前报错，也不要烧掉几分钟才发现坐标写错了。
 *
 * 特别检查同一个父页下「取整后重复」的坐标：id 只保留 2 位小数，
 * (0.401, 0.46) 和 (0.404, 0.46) 会算出同一个 id，两个计划节点会静默塌成一页。
 */
export function validatePlan(plan: PregenPlan): void {
  const query = plan.query?.trim() ?? "";
  if (query.length < QUERY_MIN_LENGTH || query.length > QUERY_MAX_LENGTH) {
    throw new Error(`计划里的 query 长度必须在 ${QUERY_MIN_LENGTH}–${QUERY_MAX_LENGTH} 之间`);
  }
  if (!plan.label?.trim()) {
    throw new Error("计划里的 label 不能为空");
  }

  const walk = (nodes: DrillNode[], trail: string): void => {
    const seen = new Map<string, string>();
    for (const node of nodes) {
      const where = `${trail} → ${node.label || "(无标签)"}`;
      for (const [axis, value] of [
        ["x", node.x],
        ["y", node.y],
      ] as const) {
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
          throw new Error(`${where} 的 ${axis} 必须是 [0,1] 区间内的有限浮点数，收到 ${value}`);
        }
      }
      if (!node.label?.trim()) {
        throw new Error(`${trail} 下有一个下钻点没写 label`);
      }
      const key = `${roundCoordinate(node.x)},${roundCoordinate(node.y)}`;
      const clash = seen.get(key);
      if (clash) {
        throw new Error(
          `${trail} 下「${clash}」和「${node.label}」的坐标取整后相同（${key}），` +
            `会算出同一个页面 id。请把它们拉开至少 0.01。`,
        );
      }
      seen.set(key, node.label);
      walk(node.children ?? [], where);
    }
  };
  walk(plan.drills, plan.label);
}

/**
 * 把计划展平成一棵按深度分层的列表：levels[0] 是首页，levels[1] 是它的直接下钻页……
 * 同一层之间互不依赖，可以并行出图；下一层必须等父页出完。
 */
export function flattenPlan(plan: PregenPlan): PlannedPage[][] {
  validatePlan(plan);

  const rootId = firstPageId(plan.query);
  const levels: PlannedPage[][] = [
    [{ id: rootId, label: plan.label, depth: 0, request: { kind: "first", query: plan.query } }],
  ];

  let frontier: Array<{ id: string; nodes: DrillNode[] }> = [{ id: rootId, nodes: plan.drills }];
  let depth = 1;
  while (frontier.some((entry) => entry.nodes.length > 0)) {
    const level: PlannedPage[] = [];
    const next: Array<{ id: string; nodes: DrillNode[] }> = [];
    for (const entry of frontier) {
      for (const node of entry.nodes) {
        const id = childPageId(entry.id, node.x, node.y);
        level.push({
          id,
          label: node.label,
          depth,
          request: {
            kind: "child",
            parentId: entry.id,
            parentClick: { x: node.x, y: node.y },
          },
        });
        next.push({ id, nodes: node.children ?? [] });
      }
    }
    levels.push(level);
    frontier = next;
    depth += 1;
  }
  return levels;
}

/** 找出计划里挂在某个父页下面的下钻点（红圈预览用）。 */
export function findChildNodes(plan: PregenPlan, parentId: string): DrillNode[] {
  const rootId = firstPageId(plan.query);
  if (parentId === rootId) return plan.drills;

  const walk = (currentId: string, nodes: DrillNode[]): DrillNode[] | null => {
    for (const node of nodes) {
      const id = childPageId(currentId, node.x, node.y);
      if (id === parentId) return node.children ?? [];
      const found = walk(id, node.children ?? []);
      if (found) return found;
    }
    return null;
  };
  return walk(rootId, plan.drills) ?? [];
}
