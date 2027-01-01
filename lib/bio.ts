export type HomeBioLocale = "zh" | "en";

export type HomeBioConfig = {
  zh: string;
  en: string;
};

export const HOME_BIO_MAX_LENGTH = 20_000;

/**
 * Default bilingual homepage bio in Markdown, matching the built-in copy.
 * Used as fallback whenever no database row exists or a locale field is empty.
 */
export const DEFAULT_HOME_BIO: HomeBioConfig = {
  zh: [
    "Hi! 我是 Timothy Yin. 一名独立开发者。",
    "我热爱将自己脑子里的灵光一闪转变为现实，基于需要和经验构建优雅的界面和产品。",
    '我贯彻 "get hands dirty" 的思想，当你想做一件事情的时候，那就立刻放手去做，不要受制于各种“先决条件”：当你想要阅读一本书，就立刻打开书开始阅读，不要泡好一杯咖啡再开始；当你想到一个 idea，就立刻打开电脑尝试实现，不要先去精通各种技术再开始。',
    "现在，得益于 AI Agents 的发展，“不要先去精通各种技术再开始”已经成为了现实，我们能够投入更多的精力在产品体验上，快速高效地实现自己的想法。",
    "除了编程之外，我还喜欢电子游戏，还会随手拍一些照片，如果你感兴趣，可以在[这里](https://lens.bh8.ga/)查看。我的梦想是踏上其他大洲的土地，进行一次旅行。",
  ].join("\n\n"),
  en: [
    "Hi! I’m Timothy Yin, an independent developer.",
    "I love turning sparks of inspiration into reality, crafting thoughtful interfaces and products grounded in real needs and experience.",
    'I live by the "get hands dirty" mindset: when you want to do something, dive right in instead of getting held back by preconditions—when you want to read a book, open it and start reading right away instead of waiting to brew a cup of coffee first; when an idea strikes, open your laptop and start building instead of waiting until you’ve mastered every technology.',
    'Today, thanks to the rise of AI Agents, "building without mastering every technology first" has become a reality, letting us pour more energy into product craft and turn ideas into reality swiftly and efficiently.',
    "Outside of coding, I enjoy video games and taking casual photos—if you’re curious, you can see them [here](https://lens.bh8.ga/). My dream is to set foot on other continents and go on a journey there.",
  ].join("\n\n"),
};

export function normalizeBioMarkdown(value: string): string {
  return value.replace(/\r\n?/g, "\n").trim();
}

export function resolveHomeBioLocale(locale: string): HomeBioLocale {
  return locale.toLowerCase().startsWith("en") ? "en" : "zh";
}

function sanitizeBioField(raw: unknown, fallback: string): string {
  if (typeof raw !== "string") return fallback;
  const normalized = normalizeBioMarkdown(raw);
  if (!normalized) return fallback;
  return normalized.slice(0, HOME_BIO_MAX_LENGTH).trim() || fallback;
}

export function sanitizeHomeBio(raw: unknown): HomeBioConfig {
  const root = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    zh: sanitizeBioField(root.zh, DEFAULT_HOME_BIO.zh),
    en: sanitizeBioField(root.en, DEFAULT_HOME_BIO.en),
  };
}

export function resolveHomeBioMarkdown(bio: HomeBioConfig, locale: string): string {
  const key = resolveHomeBioLocale(locale);
  return sanitizeBioField(bio[key], DEFAULT_HOME_BIO[key]);
}

export function isDefaultHomeBio(bio: HomeBioConfig): boolean {
  return (
    normalizeBioMarkdown(bio.zh) === normalizeBioMarkdown(DEFAULT_HOME_BIO.zh) &&
    normalizeBioMarkdown(bio.en) === normalizeBioMarkdown(DEFAULT_HOME_BIO.en)
  );
}
