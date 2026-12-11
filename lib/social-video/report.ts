import {
  episodes,
  videoFeeds,
  type FeedId,
  type Platform,
  type VideoLanguage,
  type VideoMetrics,
  type VideoPost,
} from "./types";

export const metricKeys = ["views", "likes", "comments"] as const;
export const reportModes = ["video", "platform", "channel", "posts"] as const;
export const platformNames: Record<Platform, string> = {
  youtube: "YouTube",
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
};
export const feedsById = Object.fromEntries(
  videoFeeds.map((feed) => [feed.id, feed]),
) as Record<FeedId, (typeof videoFeeds)[number]>;

export type ReportMode = (typeof reportModes)[number];
export type Metric = (typeof metricKeys)[number];
export type ReportSort = "label" | "count" | Metric;
export type Filters = {
  video: string;
  platform: string;
  channel: string;
  language: string;
};

export type ReportTotals = {
  count: number;
  metrics: VideoMetrics;
  incomplete: Record<Metric, boolean>;
};

export const videoId = (post: VideoPost) => post.episode ?? post.key;

function firstTitleLine(title: string) {
  return title.split(/\r?\n/u, 1)[0]?.trim() ?? "";
}

// A title can identify a cross-post only when the language, release window and
// account distribution agree. Translated cuts are linked by their catalog IDs.
export function resolveVideoIds(posts: VideoPost[]) {
  const byTitle = new Map<string, VideoPost[]>();
  for (const post of posts) {
    if (post.episode || !post.publishedAt) continue;
    const title = firstTitleLine(post.title)
      .normalize("NFKC")
      .toLowerCase()
      .replace(/\s*\|\s*(?:islam and christianity|الإسلام والمسيحية)$/u, "")
      .replace(/[?؟]$/u, "")
      .trim()
      .replace(/\s+/gu, " ");
    if (!title) continue;
    const label = "title:" + feedsById[post.feed].language + ":" + title;
    const matching = byTitle.get(label);
    if (matching) matching.push(post);
    else byTitle.set(label, [post]);
  }

  const crossPosts = new Map<string, string>();
  const week = 7 * 24 * 60 * 60 * 1000;
  for (const [label, matching] of byTitle) {
    const accounts = new Set(matching.map(({ feed }) => feed));
    const dates = matching.map(({ publishedAt }) => Date.parse(publishedAt ?? ""));
    if (
      accounts.size < 2 ||
      accounts.size !== matching.length ||
      dates.some((date) => !Number.isFinite(date)) ||
      Math.max(...dates) - Math.min(...dates) > week
    ) continue;
    for (const { key } of matching) crossPosts.set(key, label);
  }
  return (post: VideoPost) => crossPosts.get(post.key) ?? videoId(post);
}

export function videoTitle(
  post: VideoPost,
  locale: VideoLanguage,
  untitled: string,
) {
  return (
    episodes.find((episode) => episode.id === post.episode)?.[locale] ||
    firstTitleLine(post.title) ||
    untitled
  );
}

export function filterPosts(
  posts: VideoPost[],
  filters: Filters,
  groupBy = resolveVideoIds(posts),
) {
  return posts.filter((post) => {
    const feed = feedsById[post.feed];
    return (
      (filters.video === "all" || filters.video === groupBy(post)) &&
      (filters.platform === "all" || filters.platform === feed.platform) &&
      (filters.channel === "all" || filters.channel === feed.id) &&
      (filters.language === "all" || filters.language === feed.language)
    );
  });
}

export function summarizePosts(posts: VideoPost[]): ReportTotals {
  const metrics: VideoMetrics = { views: null, likes: null, comments: null };
  const incomplete = { views: false, likes: false, comments: false };
  for (const post of posts) {
    for (const key of metricKeys) {
      const value = post.metrics[key];
      if (value === null) incomplete[key] = true;
      else metrics[key] = (metrics[key] ?? 0) + value;
    }
  }
  return { count: posts.length, metrics, incomplete };
}

export function groupPosts(
  posts: VideoPost[],
  groupBy: (post: VideoPost) => string,
) {
  const groups = new Map<string, VideoPost[]>();
  for (const post of posts) {
    const id = groupBy(post);
    const group = groups.get(id);
    if (group) group.push(post);
    else groups.set(id, [post]);
  }
  return [...groups].map(([id, members]) => ({ id, posts: members }));
}
