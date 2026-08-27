/**
 * 服务端组件：只负责把「哪些页面已经预生成」「本机能不能现场出图」这些事实
 * 交给客户端组件。提示词和模型调用永远留在服务端（spec §10）。
 */

import Explainer from "./explainer";
import { isCodexAvailable } from "@/lib/codex";
import { config } from "@/lib/config";
import { drillHintsByParent, manifest } from "@/lib/manifest";
import { defaultFirstPageId } from "@/lib/pages";

export const dynamic = "force-dynamic";

export default function Home() {
  const labels: Record<string, string> = {};
  for (const page of manifest.pages) labels[page.id] = page.label;

  return (
    <Explainer
      appName={config.appName}
      tagline={config.tagline}
      defaultQuery={config.defaultQuery}
      defaultPageId={defaultFirstPageId()}
      presets={config.presets}
      hints={drillHintsByParent()}
      labels={labels}
      canGenerate={isCodexAvailable()}
      prebuiltCount={manifest.pages.length}
    />
  );
}
