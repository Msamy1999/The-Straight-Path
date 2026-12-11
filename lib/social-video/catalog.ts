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
  views?: number,
  likes?: number,
];

// Manually checked in the platform dashboards on 6 December at about 19:17 Cairo.
const checkedAt = "2026-12-06T19:17:00+02:00";

const launchRows: Record<Episode["id"], LaunchRow[]> = {
  "wedding-gift": [
    ["youtube-ar", "OtZoxJFt_XI", "2026-12-11T11:30:42.000Z"],
    ["facebook-ar", "2690814288087773", "2026-12-11T11:28:29.000Z"],
    ["youtube-en", "un338_B4m1I", "2026-12-11T11:29:11.000Z"],
    ["facebook-en", "1134164029388327", "2026-12-11T11:27:58.000Z"],
    ["instagram-en", "Dgzn4LbhlcV", "2026-12-11T11:29:22.000Z"],
    ["tiktok-en", "7718006904206757141", "2026-12-11"],
  ],
  "bride-consent": [
    ["youtube-ar", "THumC9D0s1c", "2026-12-10T12:28:38.000Z"],
    ["facebook-ar", "1222171017044770", "2026-12-10T11:59:43.000Z"],
    ["youtube-en", "3QDDubl3Axg", "2026-12-10T12:28:37.000Z"],
    ["facebook-en", "2344492413012619", "2026-12-10T11:56:30.000Z"],
    ["instagram-en", "DgxGpoBByTg", "2026-12-10T12:00:34.000Z"],
    ["tiktok-en", "7717643920989080840", "2026-12-10"],
  ],
  "forgive-sins": [
    ["youtube-ar", "ncZOGkdbiaQ", "2026-12-08T14:28:01.000Z"],
    ["facebook-ar", "1789647969830484", "2026-12-08T14:21:32.000Z"],
    ["youtube-en", "DaoilnBwXvE", "2026-12-08T14:30:37.000Z"],
    ["facebook-en", "1096037526775126", "2026-12-08T14:25:22.000Z"],
    ["instagram-en", "DgsN7i2q0Rr", "2026-12-08T14:28:08.000Z"],
    ["tiktok-en", "7716939492380232968", "2026-12-08"],
  ],
  "original-sin": [
    ["youtube-ar", "1QZPICexj4w", "2026-12-07T17:00:08.000Z"],
    ["facebook-ar", "1185523284030117", "2026-12-07T17:00:46.000Z"],
    ["youtube-en", "nVJKpnIM2rs", "2026-12-07T18:30:24.000Z"],
    ["facebook-en", "1090668367368463", "2026-12-07T18:31:01.000Z"],
    ["instagram-en", "DgqE_sLBtXL", "2026-12-07T18:31:24.000Z"],
    ["tiktok-en", "7716438097331899655", "2026-12-07"],
  ],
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
      metrics: {
        views: views ?? null,
        likes: likes ?? null,
        comments: views === undefined ? null : 0,
      },
      source: views === undefined ? "unavailable" : "snapshot",
      updatedAt: views === undefined ? null : checkedAt,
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
