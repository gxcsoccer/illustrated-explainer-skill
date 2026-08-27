/**
 * 提示词的唯一来源（spec §8）。
 *
 * STYLE_DESCRIPTION 是唯一的风格描述字符串，两条提示词都通过「包含」引用它，
 * 绝不在别处重写风格。提示词全部硬编码在服务端，浏览器永远拿不到（spec §10）。
 *
 * 这里逐字照抄 spec §8，请不要按主题改写它——画风一致靠的就是「所有页面共用同一段描述」。
 * 真要换画风（例如改成工程蓝图风），改这一段并同时把 cacheVersion 加一，让旧缓存整体作废。
 */

export const STYLE_DESCRIPTION = `Painting style (must remain consistent across every page):
- Light warm paper background with generous margins
- Clean, even dark gray or black ink outlines, consistent thin line weight
- Soft watercolor washes, pale palette: ivory, pale green, pale blue, light gray, with restrained warm accents
- A large serif title printed at the top center of the image
- Calm, well-composed scene with breathing room

Strict exclusions:
- No decorative borders, seals, parchment aging, ornate fonts, or vintage texture
- No 3D render, photorealism, neon, dark themes, or modern app UI cards
- No dense paragraphs of text, watermarks, or tiny unreadable labels
- No tourist map roads, landmarks, transit, or "traveler-guide" framing`;

/**
 * 首页提示词。{query} 是唯一由用户控制的槽位，代入前必须 trim 且长度在 1–300 之间。
 */
export function buildFirstPagePrompt(query: string): string {
  return `${STYLE_DESCRIPTION}

Subject: ${query.trim()}

Compose a single 16:9 illustrated explainer page about the subject above.
Let the scene's content (objects, layout, metaphor) be whatever best
explains the subject — cross-section, exploded view, timeline, anatomy,
flow, comparison, or scene — chosen to fit this specific topic.

Output a single PNG image, 16:9. Print the title clearly inside the image.`;
}

/**
 * 子页提示词：没有任何槽位。「读者点了哪里」这个信号完全通过红圈参考图传递（spec §7），
 * 提示词里不出现坐标，也不出现下钻目标的名字。
 */
export const CHILD_PAGE_PROMPT = `${STYLE_DESCRIPTION}

You are continuing an illustrated explainer book.
The provided image is the previous page. A red circle marks
the area the reader pointed at.

Generate the next page: a single 16:9 image that goes deeper
into whatever the red circle is on — zoom in, expand its inner
structure, or show its mechanism.

Critical: match the painting style of the provided image exactly
— same line weight, same paper tone, same pastel palette, same
title typography. The two pages must feel like consecutive spreads
in the same hand-drawn book.

Do NOT include the red circle or any cursor mark in the output.

Output a single PNG image, 16:9.`;
