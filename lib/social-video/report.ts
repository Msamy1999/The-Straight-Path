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

export function videoTitle(
  post: VideoPost,
  locale: VideoLanguage,
  untitled: string,
) {
  return (
    episodes.find((episode) => episode.id === post.episode)?.[locale] ||
    post.title.split(/\r?\n/u, 1)[0]?.trim() ||
    untitled
  );
}

export function filterPosts(posts: VideoPost[], filters: Filters) {
  return posts.filter((post) => {
    const feed = feedsById[post.feed];
    return (
      (filters.video === "all" || filters.video === videoId(post)) &&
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
