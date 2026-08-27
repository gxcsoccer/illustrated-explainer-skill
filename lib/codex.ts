/**
 * 图像生成适配层：只调度本机的 Codex CLI（内置图像生成工具 image2），不接任何付费图像 API。
 *
 * 形状与 spec §8「Model-call shape」一致：(text, 可选参考图) → 图片字节。
 * 参考图通过 `codex exec -i <file>` 附在消息上，提示词原样透传给内置图像工具。
 *
 * 线上（Vercel）没有 Codex，isCodexAvailable() 返回 false，API 走「友好报错」分支。
 */

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { ASPECT_TOLERANCE, GENERATION_TIMEOUT_MS, TARGET_ASPECT } from "./config";
import { readPngSize, type PngSize } from "./marker";

export const CODEX_BIN = process.env.CODEX_BIN ?? "/home/box/.local/bin/codex";

export class GenerationError extends Error {}

export interface CodexGenerateOptions {
  /** 原样交给图像生成工具的提示词（spec §8 的两条提示词之一）。 */
  prompt: string;
  /** 目标 PNG 的绝对路径。 */
  outputPath: string;
  /** 子页要传的红圈参考图（spec §7）。 */
  referenceImagePath?: string;
  /** Codex 的工作目录（需要对 outputPath 有写权限）。 */
  cwd?: string;
  timeoutMs?: number;
  /** Codex 自身的输出回调，便于落盘排查。 */
  onLog?: (chunk: string) => void;
}

/** 本机是否可以出图。线上环境显式关闭。 */
export function isCodexAvailable(): boolean {
  if (process.env.DISABLE_CODEX === "1") return false;
  if (process.env.VERCEL) return false;
  return existsSync(CODEX_BIN);
}

/**
 * 构造给 Codex 的指令。提示词被三引号原样包住，明确要求不得改写。
 * 单独导出以便单测：断言提示词逐字出现、且没有坐标泄漏进去。
 */
export function buildCodexInstruction(options: {
  prompt: string;
  outputPath: string;
  hasReferenceImage: boolean;
}): string {
  const referenceNote = options.hasReferenceImage
    ? `随本条消息附带的图片是这本书的「上一页」，上面有一个红色圆圈标记。
请把这张图片作为图像生成工具的参考图 / 输入图一并传入（image-to-image），让新页面延续它的画风。
`
    : "";

  return `请用你的内置图像生成工具生成一张 16:9 横构图的 PNG，并保存到 ${options.outputPath}（已存在就覆盖）。
${referenceNote}
下面三引号内的提示词请原样传给图像生成工具，不要改写、不要翻译、不要精简、不要增删任何一行，也不要自己另加文字元素：

'''
${options.prompt}
'''

保存后请用下面这段命令自检（用 python3，只用标准库，不要用 PIL/pillow）：

python3 -c "import struct,os,sys; p='${options.outputPath}'; b=open(p,'rb').read(33); w,h=struct.unpack('>II', b[16:24]); n=os.path.getsize(p); print(n, w, h, w/h); sys.exit(0 if n>20000 and 1.70<=w/h<=1.84 else 1)"

如果自检不通过，就用同一段提示词重新生成一次（最多重试两次）。
最后只回复保存路径这一行，不要输出其它内容。`;
}

function assertValidPng(outputPath: string): { bytes: number; size: PngSize } {
  if (!existsSync(outputPath)) {
    throw new GenerationError(`Codex 结束了但没有产出文件：${outputPath}`);
  }
  const bytes = statSync(outputPath).size;
  if (bytes === 0) {
    throw new GenerationError(`Codex 产出的文件是空的：${outputPath}`);
  }
  let size: PngSize;
  try {
    size = readPngSize(readFileSync(outputPath));
  } catch (error) {
    throw new GenerationError(
      `Codex 产出的文件不是合法 PNG：${outputPath}（${(error as Error).message}）`,
    );
  }
  const aspect = size.width / size.height;
  if (Math.abs(aspect - TARGET_ASPECT) > ASPECT_TOLERANCE * TARGET_ASPECT) {
    throw new GenerationError(
      `Codex 产出的图片不是 16:9：${size.width}x${size.height}（比例 ${aspect.toFixed(3)}）`,
    );
  }
  return { bytes, size };
}

/**
 * 调度一次 Codex 出图。成功时返回文件大小与尺寸；失败抛 GenerationError。
 * 使用 AbortController + 超时（spec §9），不自动重试（Codex 内部最多重试两次）。
 */
export async function generateImageWithCodex(
  options: CodexGenerateOptions,
): Promise<{ bytes: number; size: PngSize }> {
  if (!isCodexAvailable()) {
    throw new GenerationError("本机没有可用的 Codex CLI，无法出图");
  }

  const cwd = options.cwd ?? process.cwd();
  const timeoutMs = options.timeoutMs ?? GENERATION_TIMEOUT_MS;
  mkdirSync(dirname(options.outputPath), { recursive: true });

  const args = ["exec", "--skip-git-repo-check", "-C", cwd, "-s", "workspace-write"];
  if (options.referenceImagePath) {
    args.push("-i", options.referenceImagePath);
  }
  // `--image` 是可变参数，把指令当位置参数传会被它吞掉；用 `-` 明确从 stdin 读指令。
  args.push("-");

  const instruction = buildCodexInstruction({
    prompt: options.prompt,
    outputPath: options.outputPath,
    hasReferenceImage: Boolean(options.referenceImagePath),
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const exitCode = await new Promise<number | null>((resolve, reject) => {
      const child = spawn(CODEX_BIN, args, {
        cwd,
        signal: controller.signal,
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, CI: "1" },
      });
      child.stdin.on("error", reject);
      child.stdin.end(instruction, "utf8");
      child.stdout.on("data", (chunk: Buffer) => options.onLog?.(chunk.toString()));
      child.stderr.on("data", (chunk: Buffer) => options.onLog?.(chunk.toString()));
      child.on("error", reject);
      child.on("close", (code) => resolve(code));
    });

    if (exitCode !== 0) {
      throw new GenerationError(`Codex 退出码 ${exitCode}`);
    }
  } catch (error) {
    if (controller.signal.aborted) {
      throw new GenerationError(`Codex 出图超时（${timeoutMs} ms）`);
    }
    if (error instanceof GenerationError) throw error;
    throw new GenerationError(`调度 Codex 失败：${(error as Error).message}`);
  } finally {
    clearTimeout(timer);
  }

  return assertValidPng(options.outputPath);
}
