import {
  episodes,
  videoFeeds,
  type DashboardData,
  type FeedId,
  type VideoPost,
} from "./types";

type Episode = (typeof episodes)[number];
type LaunchRow = [
  feed: FeedId,
  publicId: string,
  publishedAt: string,
  views: number,
  likes: number,
];

// Manually checked in the platform dashboards on 6 December at about 19:17 Cairo.
const checkedAt = "2026-12-06T19:17:00+02:00";

const launchRows: Record<Episode["id"], LaunchRow[]> = {
  "jesus-prayer": [
    ["youtube-ar", "9ThMCDnZdI8", "2026-12-06", 848, 25],
    ["facebook-ar", "2642737112861203", "2026-12-06", 550, 15],
    ["youtube-en", "LEE6vZIAM-E", "2026-12-06", 289, 8],
    ["facebook-en", "1699726271857294", "2026-12-06", 245, 1],
    ["instagram-en", "DgmajxzhSJ2", "2026-12-06", 128, 3],
    ["tiktok-en", "7716103269273177364", "2026-12-06", 58, 2],
  ],
  joseph: [
    ["youtube-ar", "v1YA9c5UKOw", "2026-12-05", 706, 27],
    ["facebook-ar", "1521240163219821", "2026-12-05", 229, 0],
    ["youtube-en", "PrOjHL_GKP8", "2026-12-05", 30, 0],
    ["facebook-en", "1106828415730751", "2026-12-05", 0, 0],
    ["instagram-en", "DgkrDsnKAsT", "2026-12-05", 28, 0],
    ["tiktok-en", "7715852390586535186", "2026-12-05", 104, 3],
  ],
  "who-was-jesus": [
    ["youtube-ar", "sJ5FJs335aI", "2026-12-05", 1181, 22],
    ["facebook-ar", "30336463962607132", "2026-12-05", 1, 0],
    ["youtube-en", "Lq1EB1VAI8g", "2026-12-05", 34, 0],
    ["facebook-en", "994317073317695", "2026-12-05", 196, 0],
    ["instagram-en", "DgkPgaRhlYb", "2026-12-05", 14, 0],
    ["tiktok-en", "7715790978866482439", "2026-12-05", 0, 0],
  ],
};

export const youtubeChannels = {
  "youtube-ar": "UCmX__naf7qeL1_cTLtmRUnA",
  "youtube-en": "UCHUEiOFXk2oZBHZFsDTbd1w",
};

export const facebookPages = {
  "facebook-ar": "1468503086349344",
  "facebook-en": "1380001888538959",
};

function socialLink(feed: FeedId, id: string) {
  if (feed.startsWith("youtube")) return `https://www.youtube.com/shorts/${id}`;
  if (feed.startsWith("facebook"))
    return `https://www.facebook.com/reel/${id}/`;
  if (feed === "instagram-en") return `https://www.instagram.com/reel/${id}/`;
  return `https://www.tiktok.com/@straightpathislamen/video/${id}`;
}

export const launchPosts = episodes.flatMap((episode) =>
  launchRows[episode.id].map(
    ([feed, publicId, publishedAt, views, likes]): VideoPost => ({
      key: `${feed}:${publicId}`,
      feed,
      episode: episode.id,
      title: episode[feed.endsWith("-ar") ? "ar" : "en"],
      url: socialLink(feed, publicId),
      publishedAt,
      metrics: { views, likes, comments: 0 },
      source: "snapshot",
      updatedAt: checkedAt,
      canReadComments: false,
    }),
  ),
);

export function initialDashboard(): DashboardData {
  return {
    posts: launchPosts,
    feeds: Object.fromEntries(
      videoFeeds.map(({ id }) => [id, "setup"]),
    ) as DashboardData["feeds"],
  };
}
