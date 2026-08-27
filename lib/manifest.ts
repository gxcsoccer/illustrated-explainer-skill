/**
 * 预生成清单的类型与派生视图。
 *
 * 清单本身是一个由 `npm run pregenerate` 写出的 TypeScript 模块
 * （lib/generated-manifest.ts），因此会被静态打包进构建产物——
 * 线上（Vercel）无法用 fs 读 public/ 时，仍然能准确判断哪些页面是预生成好的。
 */

import { GENERATED_MANIFEST } from "./generated-manifest";

export interface ManifestPageBase {
  id: string;
  /** 人类可读的标签，用于 README、缩略图、可下钻位置提示。不会进入提示词。 */
  label: string;
  /** 相对项目根目录的文件路径。 */
  file: string;
  /** 这一页在钻取树里的深度，首页为 0。 */
  depth: number;
  width: number;
  height: number;
}

export interface ManifestFirstPage extends ManifestPageBase {
  kind: "first";
  query: string;
}

export interface ManifestChildPage extends ManifestPageBase {
  kind: "child";
  parentId: string;
  parentClick: { x: number; y: number };
}

export type ManifestPage = ManifestFirstPage | ManifestChildPage;

export interface Manifest {
  version: string;
  defaultQuery: string | null;
  generatedAt: string | null;
  pages: ManifestPage[];
}

export const manifest: Manifest = GENERATED_MANIFEST;

const idSet = new Set(manifest.pages.map((page) => page.id));

/** 该 id 是否属于随仓库一起发布的预生成页面。 */
export function isPrebuilt(id: string): boolean {
  return idSet.has(id);
}

export function findManifestPage(id: string): ManifestPage | undefined {
  return manifest.pages.find((page) => page.id === id);
}

export interface DrillHint {
  x: number;
  y: number;
  label: string;
  childId: string;
}

/** 每个父页上「已经预生成好的可下钻位置」，用于给用户显示提示圈。 */
export function drillHintsByParent(): Record<string, DrillHint[]> {
  const hints: Record<string, DrillHint[]> = {};
  for (const page of manifest.pages) {
    if (page.kind !== "child") continue;
    const list = hints[page.parentId] ?? (hints[page.parentId] = []);
    list.push({
      x: page.parentClick.x,
      y: page.parentClick.y,
      label: page.label,
      childId: page.id,
    });
  }
  return hints;
}
