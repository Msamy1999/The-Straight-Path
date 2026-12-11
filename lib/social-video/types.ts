export const videoFeeds = [
  { id: "youtube-ar", platform: "youtube", language: "ar" },
  { id: "facebook-ar", platform: "facebook", language: "ar" },
  { id: "youtube-en", platform: "youtube", language: "en" },
  { id: "facebook-en", platform: "facebook", language: "en" },
  { id: "instagram-en", platform: "instagram", language: "en" },
  { id: "tiktok-en", platform: "tiktok", language: "en" },
] as const;

export type VideoFeed = (typeof videoFeeds)[number];
export type FeedId = VideoFeed["id"];
export type VideoLanguage = VideoFeed["language"];
export type Platform = VideoFeed["platform"];
export type FeedConnection = "connected" | "partial" | "setup" | "unavailable";

export const episodes = [
  { id: "wedding-gift", en: "Who Owns the Wedding Gift?", ar: "مين صاحب المهر؟" },
  { id: "bride-consent", en: "Can Someone Say Yes for the Bride?", ar: "ينفع حد يوافق على الجواز بدل العروسة؟" },
  { id: "forgive-sins", en: "Who Can Forgive Sins?", ar: "مين يقدر يغفر الخطايا؟" },
  { id: "original-sin", en: "Can You Inherit Someone Else’s Sin?", ar: "ينفع ترث ذنب حد تاني؟" },
  { id: "jesus-prayer", en: "Jesus Prayer", ar: "ليه يسوع صلّى للآب؟" },
  { id: "joseph", en: "Joseph Faces His Brothers", ar: "يوسف وإخواته" },
  { id: "who-was-jesus", en: "Who Was Jesus?", ar: "مين هو عيسى؟" },
] as const;

export type VideoMetrics = {
  views: number | null;
  likes: number | null;
  comments: number | null;
};

export type VideoPost = {
  key: string;
  feed: FeedId;
  episode: string | null;
  title: string;
  url: string;
  publishedAt: string | null;
  metrics: VideoMetrics;
  source: "live" | "snapshot" | "stale" | "unavailable";
  updatedAt: string | null;
  canReadComments: boolean;
};

export type DashboardData = {
  posts: VideoPost[];
  feeds: Record<FeedId, FeedConnection>;
};

export type VideoComment = {
  id: string;
  author: string | null;
  text: string;
  publishedAt: string | null;
};

export type CommentPage = {
  status: "ready" | "setup" | "unavailable" | "disabled";
  comments: VideoComment[];
  nextCursor: string | null;
};
