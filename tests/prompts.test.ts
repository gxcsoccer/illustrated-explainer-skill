import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCodexInstruction } from "../lib/codex";
import { CHILD_PAGE_PROMPT, STYLE_DESCRIPTION, buildFirstPagePrompt } from "../lib/prompts";

test("风格描述是唯一来源：两条提示词都逐字包含它", () => {
  assert.ok(buildFirstPagePrompt("火山是怎么喷发的").includes(STYLE_DESCRIPTION));
  assert.ok(CHILD_PAGE_PROMPT.includes(STYLE_DESCRIPTION));
});

test("风格描述包含 spec §8 的关键约束", () => {
  for (const fragment of [
    "Light warm paper background with generous margins",
    "consistent thin line weight",
    "A large serif title printed at the top center of the image",
    'No tourist map roads, landmarks, transit, or "traveler-guide" framing',
  ]) {
    assert.ok(STYLE_DESCRIPTION.includes(fragment), `缺少：${fragment}`);
  }
});

test("首页提示词只有一个用户槽位，且会 trim", () => {
  const prompt = buildFirstPagePrompt("  火山是怎么喷发的  ");
  assert.ok(prompt.includes("Subject: 火山是怎么喷发的\n"));
  assert.ok(prompt.includes("Output a single PNG image, 16:9."));
});

test("子页提示词没有任何槽位，也不含坐标", () => {
  assert.ok(!/\{[a-z]+\}/i.test(CHILD_PAGE_PROMPT));
  assert.ok(!/\b0\.\d+\b/.test(CHILD_PAGE_PROMPT), "子页提示词里不应出现坐标数字");
  assert.ok(CHILD_PAGE_PROMPT.includes("A red circle marks"));
  assert.ok(CHILD_PAGE_PROMPT.includes("Do NOT include the red circle"));
});

test("交给 Codex 的指令原样包住提示词，并要求不得改写", () => {
  const instruction = buildCodexInstruction({
    prompt: CHILD_PAGE_PROMPT,
    outputPath: "/tmp/out.png",
    hasReferenceImage: true,
  });
  assert.ok(instruction.includes(CHILD_PAGE_PROMPT), "提示词必须逐字出现");
  assert.ok(instruction.includes("原样传给图像生成工具"));
  assert.ok(instruction.includes("/tmp/out.png"));
  assert.ok(instruction.includes("参考图"), "有参考图时必须告诉 Codex 传入参考图");
});

test("首页指令不提参考图", () => {
  const instruction = buildCodexInstruction({
    prompt: buildFirstPagePrompt("火山是怎么喷发的"),
    outputPath: "/tmp/out.png",
    hasReferenceImage: false,
  });
  assert.ok(!instruction.includes("参考图 / 输入图"));
});

test("自检命令只用 python3 标准库（沙箱里没有 PIL）", () => {
  const instruction = buildCodexInstruction({
    prompt: "x",
    outputPath: "/tmp/out.png",
    hasReferenceImage: false,
  });
  assert.ok(instruction.includes("python3 -c"));
  assert.ok(!/\bPIL\b|pillow|from PIL/.test(instruction.replace("不要用 PIL/pillow", "")));
});
