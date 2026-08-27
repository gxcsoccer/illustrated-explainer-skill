/**
 * 页面对象、请求校验、以及「命中缓存直接返回 / 未命中就出图」的核心逻辑。
 * API 路由和预生成脚本共用这里的实现，保证线上线下算出的 id 完全一致。
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_QUERY, QUERY_MAX_LENGTH, QUERY_MIN_LENGTH } from "./config";
import { GenerationError, generateImageWithCodex, isCodexAvailable } from "./codex";
import { childPageId, firstPageId, isPageId } from "./ids";
import { compositeRedMarker } from "./marker";
import { CHILD_PAGE_PROMPT, buildFirstPagePrompt } from "./prompts";
import {
  ensureGeneratedDir,
  existsOnDisk,
  imagePathForId,
  imageUrlForId,
  isCached,
  markerDir,
  withGenerationLock,
} from "./store";

/** spec §3 的页面模型。 */
export interface Page {
  id: string;
  imageUrl: string;
  parentId: string | null;
  parentClick: { x: number; y: number } | null;
  initialQuery: string | null;
}

export type PageRequest =
  | { kind: "first"; query: string }
  | { kind: "child"; parentId: string; parentClick: { x: number; y: number } };

/** 带 HTTP 状态码和用户可读提示的错误，路由直接转成 JSON。 */
export class AppError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

function parseCoordinate(value: unknown, axis: "x" | "y"): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new AppError(`坐标 ${axis} 必须是有限浮点数`, 400, "bad_coordinate");
  }
  if (value < 0 || value > 1) {
    throw new AppError(`坐标 ${axis} 必须落在 [0, 1] 区间内`, 400, "bad_coordinate");
  }
  return value;
}

/** 严格校验请求体（spec §5 / §10）。 */
export function parsePageRequest(body: unknown): PageRequest {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new AppError("请求体必须是 JSON 对象", 400, "bad_body");
  }
  const raw = body as Record<string, unknown>;

  if (raw.query !== undefined) {
    if (typeof raw.query !== "string") {
      throw new AppError("query 必须是字符串", 400, "bad_query");
    }
    const query = raw.query.trim();
    if (query.length < QUERY_MIN_LENGTH || query.length > QUERY_MAX_LENGTH) {
      throw new AppError(
        `主题长度必须在 ${QUERY_MIN_LENGTH}–${QUERY_MAX_LENGTH} 个字符之间`,
        400,
        "bad_query",
      );
    }
    return { kind: "first", query };
  }

  if (raw.parentId !== undefined) {
    if (!isPageId(raw.parentId)) {
      throw new AppError("parentId 格式不合法", 400, "bad_parent_id");
    }
    const click = raw.parentClick;
    if (typeof click !== "object" || click === null || Array.isArray(click)) {
      throw new AppError("parentClick 必须是 { x, y } 对象", 400, "bad_coordinate");
    }
    const { x, y } = click as Record<string, unknown>;
    return {
      kind: "child",
      parentId: raw.parentId,
      parentClick: { x: parseCoordinate(x, "x"), y: parseCoordinate(y, "y") },
    };
  }

  throw new AppError("请求体必须包含 query 或 parentId", 400, "bad_body");
}

/** 请求 → 确定性 id（spec §6）。 */
export function pageIdForRequest(request: PageRequest): string {
  return request.kind === "first"
    ? firstPageId(request.query)
    : childPageId(request.parentId, request.parentClick.x, request.parentClick.y);
}

export function buildPage(request: PageRequest, id: string): Page {
  return request.kind === "first"
    ? {
        id,
        imageUrl: imageUrlForId(id),
        parentId: null,
        parentClick: null,
        initialQuery: request.query,
      }
    : {
        id,
        imageUrl: imageUrlForId(id),
        parentId: request.parentId,
        parentClick: request.parentClick,
        initialQuery: null,
      };
}

/** 把红圈合成图写到临时目录，返回路径（spec §7 的第 2 步）。 */
export function writeMarkerReference(
  parentId: string,
  childId: string,
  x: number,
  y: number,
): string {
  if (!existsOnDisk(parentId)) {
    throw new AppError(
      "父页面的图片不在本机缓存里，无法生成子页面",
      409,
      "parent_image_missing",
    );
  }
  const composited = compositeRedMarker(readFileSync(imagePathForId(parentId)), x, y);
  const dir = markerDir();
  mkdirSync(dir, { recursive: true });
  const markerPath = path.join(dir, `${childId}.png`);
  writeFileSync(markerPath, composited);
  return markerPath;
}

export interface ResolveResult {
  page: Page;
  cached: boolean;
}

export interface ResolveOptions {
  /** 出图日志回调（预生成脚本会把它落盘）。 */
  onLog?: (chunk: string) => void;
  /** true 时忽略缓存强制重新出图。 */
  force?: boolean;
  /**
   * 是否进程内串行（默认 true，spec §9）。
   * 只有离线预生成脚本会传 false —— 那里兄弟页面互不依赖，可以并行出图。
   */
  serialize?: boolean;
}

/**
 * 命中缓存就直接返回，未命中则调度 Codex 出图。
 * 缓存命中也放在锁里（spec §9：这样更简单）。
 */
export function resolvePage(
  request: PageRequest,
  options: ResolveOptions = {},
): Promise<ResolveResult> {
  const run =
    options.serialize === false
      ? (task: () => Promise<ResolveResult>) => task()
      : withGenerationLock;

  return run(async () => {
    const id = pageIdForRequest(request);
    const page = buildPage(request, id);

    if (!options.force && isCached(id)) {
      return { page, cached: true };
    }

    if (!isCodexAvailable()) {
      throw new AppError(
        "这一页还没有预生成，而当前环境不能现场出图。请点击画面里已经准备好的位置，或在本地运行本项目来生成新页面。",
        503,
        "generation_unavailable",
      );
    }

    ensureGeneratedDir();
    const outputPath = imagePathForId(id);

    try {
      if (request.kind === "first") {
        await generateImageWithCodex({
          prompt: buildFirstPagePrompt(request.query),
          outputPath,
          onLog: options.onLog,
        });
      } else {
        const markerPath = writeMarkerReference(
          request.parentId,
          id,
          request.parentClick.x,
          request.parentClick.y,
        );
        await generateImageWithCodex({
          prompt: CHILD_PAGE_PROMPT,
          outputPath,
          referenceImagePath: markerPath,
          onLog: options.onLog,
        });
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof GenerationError) {
        throw new AppError(`出图失败：${error.message}`, 500, "generation_failed");
      }
      throw error;
    }

    return { page, cached: false };
  });
}

/** 默认主题的首页 id；没有配默认主题时返回 null。 */
export function defaultFirstPageId(): string | null {
  return DEFAULT_QUERY ? firstPageId(DEFAULT_QUERY) : null;
}
