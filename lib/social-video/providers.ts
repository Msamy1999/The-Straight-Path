import { facebookPages, launchPosts, youtubeChannels } from "./catalog";
import type { CommentPage, FeedId, VideoComment, VideoMetrics } from "./types";

type Json = Record<string, unknown>;
type Params = Record<string, string | undefined>;
type Reader = (path: string, params: Params) => Promise<Json>;
type Page<T> = { items: T[]; next: string | null };

export type ProviderPost = {
  id: string;
  publicId: string;
  title: string;
  url: string;
  publishedAt: string | null;
  metrics: VideoMetrics;
};

type FeedReader = {
  videos: (
    signal: AbortSignal,
  ) => Promise<{ items: ProviderPost[]; complete: boolean }>;
  comments: (
    id: string,
    cursor: string | null,
    signal: AbortSignal,
  ) => Promise<CommentPage>;
};

export const emptyMetrics: VideoMetrics = {
  views: null,
  likes: null,
  comments: null,
};

function object(input: unknown): Json {
  return input && typeof input === "object" && !Array.isArray(input)
    ? (input as Json)
    : {};
}

function rows(input: unknown): Json[] {
  if (!Array.isArray(input)) throw new Error("Invalid provider response");
  return input.map(object);
}

function token(input: unknown): string | null {
  if (typeof input === "string" && /^[\w.+/=-]{1,512}$/.test(input))
    return input;
  if (typeof input === "number" && Number.isSafeInteger(input) && input >= 0)
    return String(input);
  return null;
}

export function isCommentCursor(input: string) {
  return token(input) !== null;
}

function idOf(input: unknown, pattern = /^[0-9]{5,40}$/) {
  return typeof input === "string" && pattern.test(input) ? input : null;
}

function text(input: unknown, limit = 1000) {
  return typeof input === "string" ? input.trim().slice(0, limit) : "";
}

function count(input: unknown) {
  const value =
    typeof input === "string" && /^\d+$/.test(input) ? Number(input) : input;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

function date(input: unknown) {
  const epoch = count(input);
  const value =
    epoch === null ? text(input, 80) : epoch < 1e12 ? epoch * 1000 : epoch;
  if (value === "") return null;
  const result = new Date(value);
  return Number.isNaN(result.getTime()) ? null : result.toISOString();
}

function summary(input: unknown) {
  return count(object(object(input).summary).total_count);
}

function metric(input: Json, name: string) {
  const data = rows(input.data).find((item) => item.name === name);
  return object(Array.isArray(data?.values) ? data.values.at(-1) : null).value;
}

function sumCounts(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    return count(input);
  const parts = Object.values(input).map(count);
  return parts.every((part) => part !== null)
    ? parts.reduce<number>((total, part) => total + (part ?? 0), 0)
    : null;
}

function graphCursor(data: Json) {
  const paging = object(data.paging);
  return paging.next ? token(object(paging.cursors).after) : null;
}

class ProviderError extends Error {
  constructor(
    readonly status: number,
    readonly commentsDisabled = false,
  ) {
    super("Video platform request failed");
  }
}

function reader(
  base: string,
  signal: AbortSignal,
  headers: HeadersInit,
): Reader {
  return async (path, params) => {
    const url = new URL(`${base}${path}`);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, value);
    }
    const response = await fetch(url, {
      headers,
      signal: AbortSignal.any([signal, AbortSignal.timeout(7_000)]),
      cache: "no-store",
      redirect: "error",
    });
    const data = object(await response.json());
    if (
      !response.ok ||
      data.error ||
      (data.code !== undefined && data.code !== 0)
    ) {
      const errors = object(data.error).errors;
      const disabled =
        Array.isArray(errors) &&
        errors.some((error) => object(error).reason === "commentsDisabled");
      throw new ProviderError(response.status, disabled);
    }
    return data;
  };
}

async function paginate<T>(load: (cursor: string | null) => Promise<Page<T>>) {
  const items: T[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < 20; page++) {
    let result: Page<T>;
    try {
      result = await load(cursor);
    } catch (error) {
      if (page === 0) throw error;
      return { items, complete: false };
    }
    items.push(...result.items);
    cursor = result.next;
    if (!cursor) return { items, complete: true };
    if (seen.has(cursor)) break;
    seen.add(cursor);
  }
  return { items, complete: false };
}

async function inBatches<T, R>(
  items: T[],
  size: number,
  task: (item: T) => Promise<R>,
) {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += size) {
    results.push(
      ...(await Promise.all(items.slice(start, start + size).map(task))),
    );
  }
  return results;
}

function comment(
  id: unknown,
  author: unknown,
  body: unknown,
  published: unknown,
): VideoComment[] {
  const key = token(id);
  const content = text(body, 12000);
  return key && content
    ? [
        {
          id: key,
          author: text(author, 180) || null,
          text: content,
          publishedAt: date(published),
        },
      ]
    : [];
}

function commentPage(
  comments: VideoComment[],
  nextCursor: string | null,
): CommentPage {
  return { status: "ready", comments, nextCursor };
}

function youtube(feed: keyof typeof youtubeChannels, key: string): FeedReader {
  const api = (signal: AbortSignal) =>
    reader("https://www.googleapis.com/youtube/v3/", signal, {
      "X-Goog-Api-Key": key,
    });
  return {
    async videos(signal) {
      const request = api(signal);
      const result = await request("channels", {
        part: "contentDetails",
        id: youtubeChannels[feed],
      });
      const uploads = idOf(
        object(object(rows(result.items)[0]?.contentDetails).relatedPlaylists)
          .uploads,
        /^[\w-]{10,100}$/,
      );
      if (!uploads) throw new Error("YouTube uploads are unavailable");
      return paginate(async (cursor) => {
        const page = await request("playlistItems", {
          part: "contentDetails",
          playlistId: uploads,
          maxResults: "50",
          pageToken: cursor ?? undefined,
        });
        const ids = rows(page.items).flatMap(
          (item) =>
            idOf(object(item.contentDetails).videoId, /^[\w-]{11}$/) ?? [],
        );
        const videos = ids.length
          ? await request("videos", {
              part: "snippet,statistics,status",
              id: ids.join(","),
            })
          : { items: [] };
        return {
          next: token(page.nextPageToken),
          items: rows(videos.items).flatMap((item) => {
            const id = idOf(item.id, /^[\w-]{11}$/);
            const snippet = object(item.snippet);
            const stats = object(item.statistics);
            if (
              !id ||
              snippet.channelId !== youtubeChannels[feed] ||
              object(item.status).privacyStatus !== "public"
            )
              return [];
            return [
              {
                id,
                publicId: id,
                url: `https://www.youtube.com/watch?v=${id}`,
                title: text(snippet.title, 240),
                publishedAt: date(snippet.publishedAt),
                metrics: {
                  views: count(stats.viewCount),
                  likes: count(stats.likeCount),
                  comments: count(stats.commentCount),
                },
              },
            ];
          }),
        };
      });
    },
    async comments(id, cursor, signal) {
      try {
        const result = await api(signal)("commentThreads", {
          part: "snippet",
          videoId: id,
          order: "time",
          textFormat: "plainText",
          maxResults: "25",
          pageToken: cursor ?? undefined,
        });
        return commentPage(
          rows(result.items).flatMap((item) => {
            const top = object(object(item.snippet).topLevelComment);
            const body = object(top.snippet);
            return comment(
              top.id,
              body.authorDisplayName,
              body.textDisplay,
              body.publishedAt,
            );
          }),
          token(result.nextPageToken),
        );
      } catch (error) {
        if (error instanceof ProviderError && error.commentsDisabled)
          return { status: "disabled", comments: [], nextCursor: null };
        throw error;
      }
    },
  };
}

function graph(access: string, signal: AbortSignal) {
  return reader("https://graph.facebook.com/v27.0/", signal, {
    Authorization: `Bearer ${access}`,
  });
}

function facebook(
  feed: keyof typeof facebookPages,
  access: string,
): FeedReader {
  return {
    async videos(signal) {
      const request = graph(access, signal);
      const known = launchPosts
        .filter((post) => post.feed === feed)
        .map((post) => ({
          id: post.key.split(":")[1],
          title: post.title,
          created_time: post.publishedAt,
        }));
      const result = await paginate(async (cursor) => {
        const page = await request(`${facebookPages[feed]}/video_reels`, {
          fields: "id,title,description,created_time",
          limit: "50",
          after: cursor ?? undefined,
        });
        return { items: rows(page.data), next: graphCursor(page) };
      }).catch(() => ({ items: [], complete: false }));
      const all = new Map<string, Json>(known.map((item) => [item.id, item]));
      for (const item of result.items) {
        const id = idOf(item.id);
        if (id) all.set(id, item);
      }
      const items = await inBatches([...all], 4, async ([id, item]) => {
        const [insights, counts] = await Promise.allSettled([
          request(`${id}/video_insights`, {
            metric: "fb_reels_total_plays,post_video_likes_by_reaction_type",
          }),
          request(id, { fields: "comments.limit(0).summary(true)" }),
        ]);
        const views =
          insights.status === "fulfilled"
            ? count(metric(insights.value, "fb_reels_total_plays"))
            : null;
        const likes =
          insights.status === "fulfilled"
            ? sumCounts(
                metric(insights.value, "post_video_likes_by_reaction_type"),
              )
            : null;
        const comments =
          counts.status === "fulfilled" ? summary(counts.value.comments) : null;
        return {
          id,
          publicId: id,
          url: `https://www.facebook.com/reel/${id}/`,
          title: text(item.title || item.description, 160),
          publishedAt: date(item.created_time),
          metrics: { views, likes, comments },
        };
      });
      return { items, complete: result.complete };
    },
    async comments(id, cursor, signal) {
      const result = await graph(access, signal)(`${id}/comments`, {
        fields: "id,from{name},message,created_time",
        filter: "toplevel",
        limit: "25",
        after: cursor ?? undefined,
      });
      return commentPage(
        rows(result.data).flatMap((entry) =>
          comment(
            entry.id,
            object(entry.from).name,
            entry.message,
            entry.created_time,
          ),
        ),
        graphCursor(result),
      );
    },
  };
}

function instagram(access: string, accountId?: string): FeedReader {
  return {
    async videos(signal) {
      const request = graph(access, signal);
      const account =
        accountId ??
        idOf(
          object(
            (
              await request(facebookPages["facebook-en"], {
                fields: "instagram_business_account",
              })
            ).instagram_business_account,
          ).id,
        );
      if (!account) throw new Error("Instagram account is unavailable");
      const result = await paginate(async (cursor) => {
        const page = await request(`${account}/media`, {
          fields:
            "id,caption,media_type,permalink,like_count,comments_count,timestamp",
          limit: "50",
          after: cursor ?? undefined,
        });
        return { items: rows(page.data), next: graphCursor(page) };
      });
      const videos = result.items.flatMap((row) => {
        const id = idOf(row.id);
        const link = text(row.permalink, 400).match(
          /^https:\/\/(?:www\.)?instagram\.com\/(reel|p|tv)\/([\w-]{5,64})\/?(?:\?.*)?$/,
        );
        return row.media_type === "VIDEO" && id && link
          ? [{ row, id, kind: link[1], slug: link[2] }]
          : [];
      });
      const items = await inBatches(
        videos,
        6,
        async ({ row, id, kind, slug }) => {
          const insight = await request(`${id}/insights`, { metric: "views" })
            .then((response) => count(metric(response, "views")))
            .catch(() => null);
          return {
            id,
            publicId: slug,
            url: `https://www.instagram.com/${kind}/${slug}/`,
            title: text(row.caption, 160),
            publishedAt: date(row.timestamp),
            metrics: {
              views: insight,
              likes: count(row.like_count),
              comments: count(row.comments_count),
            },
          };
        },
      );
      return { items, complete: result.complete };
    },
    async comments(id, cursor, signal) {
      const result = await graph(access, signal)(`${id}/comments`, {
        fields: "id,username,text,timestamp,hidden",
        limit: "25",
        after: cursor ?? undefined,
      });
      return commentPage(
        rows(result.data).flatMap((entry) =>
          entry.hidden === true
            ? []
            : comment(entry.id, entry.username, entry.text, entry.timestamp),
        ),
        graphCursor(result),
      );
    },
  };
}

function tiktok(access: string, accountId: string): FeedReader {
  const api = (signal: AbortSignal) =>
    reader("https://business-api.tiktok.com/open_api/v1.3/business/", signal, {
      "Access-Token": access,
    });
  return {
    videos(signal) {
      return paginate(async (cursor) => {
        const result = object(
          (
            await api(signal)("video/list/", {
              business_id: accountId,
              max_count: "20",
              cursor: cursor ?? undefined,
              fields: JSON.stringify([
                "item_id",
                "caption",
                "likes",
                "comments",
                "video_views",
                "create_time",
              ]),
            })
          ).data,
        );
        return {
          next: result.has_more ? token(result.cursor) : null,
          items: rows(result.videos ?? result.list).flatMap((item) => {
            const id = idOf(item.item_id);
            return id
              ? [
                  {
                    id,
                    publicId: id,
                    url: `https://www.tiktok.com/@straightpathislamen/video/${id}`,
                    title: text(item.caption, 160),
                    publishedAt: date(item.create_time),
                    metrics: {
                      views: count(item.video_views),
                      likes: count(item.likes),
                      comments: count(item.comments),
                    },
                  },
                ]
              : [];
          }),
        };
      });
    },
    async comments(id, cursor, signal) {
      const result = object(
        (
          await api(signal)("comment/list/", {
            business_id: accountId,
            video_id: id,
            max_count: "25",
            cursor: cursor ?? undefined,
          })
        ).data,
      );
      return commentPage(
        rows(result.comments).flatMap((entry) =>
          entry.status === "HIDDEN"
            ? []
            : comment(
                entry.comment_id,
                entry.display_name || entry.username,
                entry.text,
                entry.create_time,
              ),
        ),
        result.has_more ? token(result.cursor) : null,
      );
    },
  };
}

export function getReader(feed: FeedId): FeedReader | null {
  switch (feed) {
    case "youtube-ar":
    case "youtube-en":
      return process.env.SOCIAL_YOUTUBE_API_KEY
        ? youtube(feed, process.env.SOCIAL_YOUTUBE_API_KEY)
        : null;
    case "facebook-ar":
    case "facebook-en": {
      const access =
        feed === "facebook-ar"
          ? process.env.SOCIAL_FACEBOOK_AR_TOKEN
          : process.env.SOCIAL_FACEBOOK_EN_TOKEN;
      return access ? facebook(feed, access) : null;
    }
    case "instagram-en": {
      const access = process.env.SOCIAL_INSTAGRAM_TOKEN;
      return access
        ? instagram(
            access,
            idOf(process.env.SOCIAL_INSTAGRAM_ACCOUNT_ID) ?? undefined,
          )
        : null;
    }
    case "tiktok-en": {
      const access = process.env.SOCIAL_TIKTOK_BUSINESS_TOKEN;
      const account = idOf(
        process.env.SOCIAL_TIKTOK_BUSINESS_ID,
        /^[\w-]{3,96}$/,
      );
      return access && account ? tiktok(access, account) : null;
    }
  }
}
