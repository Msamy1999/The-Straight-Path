import { launchPosts } from "./catalog";
import { emptyMetrics, getReader, type ProviderPost } from "./providers";
import {
  videoFeeds,
  type CommentPage,
  type DashboardData,
  type FeedConnection,
  type FeedId,
  type VideoPost,
} from "./types";

const refreshInterval = 120_000;
const failureRetryInterval = 30_000;
const manualRefreshInterval = 15_000;

type FeedResult = {
  status: FeedConnection;
  posts: VideoPost[];
  providerIds: Map<string, string>;
};

const cache = new Map<
  FeedId,
  { refreshedAt: number; expires: number; result: FeedResult }
>();
const pending = new Map<FeedId, Promise<FeedResult>>();

function snapshot(feed: FeedId, status: "setup" | "unavailable"): FeedResult {
  const posts = launchPosts.filter((post) => post.feed === feed);
  // Instagram shortcodes require a separate, API-discovered media ID.
  const canReadComments = status === "unavailable" && feed !== "instagram-en";
  return {
    status,
    posts: posts.map((post) => ({ ...post, canReadComments })),
    providerIds: new Map(
      canReadComments
        ? posts.map((post) => [post.key, post.key.split(":")[1]])
        : [],
    ),
  };
}

function stale(post: VideoPost): VideoPost {
  return {
    ...post,
    source: post.source === "live" ? "stale" : post.source,
  };
}

function toPost(
  feed: FeedId,
  video: ProviderPost,
  previous: VideoPost | undefined,
  now: string,
): VideoPost {
  const reported = Object.values(video.metrics).some((value) => value !== null);
  return {
    key: `${feed}:${video.publicId}`,
    feed,
    episode: previous?.episode ?? null,
    title: previous?.episode
      ? previous.title
      : video.title || previous?.title || "",
    url: previous?.episode ? previous.url : video.url,
    publishedAt: previous?.episode ? previous.publishedAt : video.publishedAt,
    metrics: reported ? video.metrics : (previous?.metrics ?? emptyMetrics),
    source: reported
      ? "live"
      : previous
        ? stale(previous).source
        : "unavailable",
    updatedAt: reported ? now : (previous?.updatedAt ?? null),
    canReadComments: true,
  };
}

async function fetchFeed(
  feed: FeedId,
  previous?: FeedResult,
): Promise<FeedResult> {
  const reader = getReader(feed);
  if (!reader) return snapshot(feed, "setup");
  const older = previous ?? snapshot(feed, "unavailable");
  try {
    const response = await reader.videos(AbortSignal.timeout(18_000));
    const posts = new Map(
      response.items.map((video) => [`${feed}:${video.publicId}`, video]),
    );
    const olderPosts = new Map(older.posts.map((post) => [post.key, post]));
    const now = new Date().toISOString();
    const refreshed = [...posts].map(([key, video]) =>
      toPost(feed, video, olderPosts.get(key), now),
    );
    const skipped = older.posts.filter(
      (post) => !posts.has(post.key) && (post.episode || !response.complete),
    );
    const missingMetrics = refreshed.some(
      (post) =>
        post.source !== "live" || Object.values(post.metrics).includes(null),
    );
    const providerIds = new Map(
      [...posts].map(([key, video]) => [key, video.id]),
    );
    for (const post of skipped) {
      const id = older.providerIds.get(post.key);
      if (id) providerIds.set(post.key, id);
    }
    return {
      status:
        response.complete && !missingMetrics && !skipped.length
          ? "connected"
          : "partial",
      posts: [...refreshed, ...skipped.map(stale)],
      providerIds,
    };
  } catch {
    return { ...older, status: "unavailable", posts: older.posts.map(stale) };
  }
}

async function getFeed(feed: FeedId, force = false): Promise<FeedResult> {
  const current = cache.get(feed);
  const inFlight = pending.get(feed);
  if (inFlight) return inFlight;
  const deadline =
    current &&
    (force ? current.refreshedAt + manualRefreshInterval : current.expires);
  if (current && deadline && deadline > Date.now()) return current.result;
  const request = fetchFeed(feed, current?.result)
    .then((result) => {
      const interval =
        result.status === "unavailable"
          ? failureRetryInterval
          : refreshInterval;
      const refreshedAt = Date.now();
      cache.set(feed, { refreshedAt, expires: refreshedAt + interval, result });
      return result;
    })
    .finally(() => pending.delete(feed));
  pending.set(feed, request);
  return request;
}

export async function getVideoDashboard(force = false): Promise<DashboardData> {
  const results = await Promise.all(
    videoFeeds.map(async ({ id }) => [id, await getFeed(id, force)] as const),
  );
  return {
    feeds: Object.fromEntries(
      results.map(([id, result]) => [id, result.status]),
    ) as DashboardData["feeds"],
    posts: results.flatMap(([, result]) => result.posts),
  };
}

export async function getVideoComments(
  key: string,
  cursor: string | null,
): Promise<CommentPage | null> {
  const feed = videoFeeds.find(({ id }) => key.startsWith(`${id}:`));
  if (!feed) return null;

  const reader = getReader(feed.id);
  const result = await getFeed(feed.id);
  const known = result.posts.find((post) => post.key === key);
  if (!known) return null;
  if (!reader) return { status: "setup", comments: [], nextCursor: null };

  const id = result.providerIds.get(key);
  if (!id) return { status: "unavailable", comments: [], nextCursor: null };
  try {
    return await reader.comments(id, cursor, AbortSignal.timeout(8_000));
  } catch {
    return { status: "unavailable", comments: [], nextCursor: null };
  }
}
