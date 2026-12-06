"use client";

import {
  BarChart3,
  ExternalLink,
  MessageCircle,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  episodes,
  videoFeeds,
  type CommentPage,
  type DashboardData,
  type FeedConnection,
  type VideoLanguage,
  type VideoPost,
} from "../../../lib/social-video/types";
import { dashboardCopy } from "./copy";
import styles from "./videoStats.module.css";

const api = "/api/social-video-stats";
const pageSize = 24;
const metricKeys = ["views", "likes", "comments"] as const;
const platforms = {
  youtube: "YouTube",
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
};
const feedDetails = Object.fromEntries(
  videoFeeds.map((feed) => [feed.id, feed]),
) as Record<VideoPost["feed"], (typeof videoFeeds)[number]>;
type Copy = (typeof dashboardCopy)[VideoLanguage];

function friendlyDate(value: string, locale: VideoLanguage) {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Cairo",
  }).format(new Date(value));
}

function Comments({
  post,
  copy,
  locale,
  connection,
}: {
  post: VideoPost;
  copy: Copy;
  locale: VideoLanguage;
  connection: FeedConnection;
}) {
  const [page, setPage] = useState<CommentPage | null>(null);
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);

  const load = useCallback(
    async (cursor: string | null = null) => {
      if (!post.canReadComments || active.current) return;
      const controller = new AbortController();
      active.current = controller;
      setBusy(true);
      const params = new URLSearchParams({ post: post.key });
      if (cursor) params.set("cursor", cursor);

      try {
        const response = await fetch(`${api}/comments?${params}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Comments unavailable");
        const incoming: CommentPage = await response.json();
        setPage((previous) => {
          if (!cursor || !previous) return incoming;
          const ids = new Set(previous.comments.map(({ id }) => id));
          return {
            ...incoming,
            comments: [
              ...previous.comments,
              ...incoming.comments.filter(({ id }) => !ids.has(id)),
            ],
          };
        });
      } catch {
        if (!controller.signal.aborted) {
          setPage((previous) => ({
            status: "unavailable",
            comments: previous?.comments ?? [],
            nextCursor: null,
          }));
        }
      } finally {
        if (active.current === controller) {
          active.current = null;
          setBusy(false);
        }
      }
    },
    [post.canReadComments, post.key],
  );

  useEffect(() => {
    void load();
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [load]);

  let message = null;
  if (!post.canReadComments) {
    message =
      connection === "setup" ? copy.commentSetup : copy.commentUnavailable;
  } else if (!page) {
    message = copy.loadingComments;
  } else {
    message = {
      ready: page.comments.length ? null : copy.noComments,
      disabled: copy.commentDisabled,
      setup: copy.commentSetup,
      unavailable: copy.commentUnavailable,
    }[page.status];
  }

  return (
    <div
      className={styles.commentPanel}
      aria-busy={post.canReadComments && busy}
    >
      <div className={styles.commentHeader}>
        <h3>{copy.comments}</h3>
        {post.canReadComments && (
          <button
            className={styles.control}
            type="button"
            disabled={busy}
            onClick={() => void load()}
          >
            {copy.refreshComments}
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {!!page?.comments.length && post.canReadComments && (
        <ul className={styles.commentList}>
          {page.comments.map((entry) => (
            <li key={entry.id}>
              <div>
                <bdi>{entry.author || copy.unnamed}</bdi>
                {entry.publishedAt && (
                  <time dateTime={entry.publishedAt}>
                    {friendlyDate(entry.publishedAt, locale)}
                  </time>
                )}
              </div>
              <p dir="auto">{entry.text}</p>
            </li>
          ))}
        </ul>
      )}
      {page?.nextCursor && post.canReadComments && (
        <button
          type="button"
          className={styles.control}
          disabled={busy}
          onClick={() => void load(page.nextCursor)}
        >
          {copy.moreComments}
        </button>
      )}
    </div>
  );
}

export function VideoStatsDashboard({
  initial,
  locale,
}: {
  initial: DashboardData;
  locale: VideoLanguage;
}) {
  const [data, setData] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<"failed" | "expired" | null>(null);
  const [language, setLanguage] = useState("all");
  const [platform, setPlatform] = useState("all");
  const [episode, setEpisode] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(pageSize);
  const active = useRef<AbortController | null>(null);
  const copy = dashboardCopy[locale];
  const connectionNotice = Object.values(data.feeds).every(
    (status) => status === "setup",
  )
    ? copy.setupNotice
    : copy.automatic;
  const formatter = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const number = (value: number | null) =>
    value === null ? "—" : formatter.format(value);

  const refresh = useCallback(async (force = false) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setRefreshing(true);
    try {
      const response = await fetch(force ? `${api}?refresh=1` : api, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.status === 401 || response.status === 403) {
        setError("expired");
        return;
      }
      if (!response.ok) throw new Error("Stats unavailable");
      const next: DashboardData = await response.json();
      setData(next);
      setError(null);
    } catch {
      if (!controller.signal.aborted) setError("failed");
    } finally {
      if (active.current === controller) {
        active.current = null;
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
    const updateIfVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const interval = window.setInterval(updateIfVisible, 120_000);
    document.addEventListener("visibilitychange", updateIfVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", updateIfVisible);
      active.current?.abort();
      active.current = null;
    };
  }, [refresh]);

  const posts = data.posts
    .filter((post) => {
      const feed = feedDetails[post.feed];
      return (
        (language === "all" || language === feed.language) &&
        (platform === "all" || platform === feed.platform) &&
        (episode === "all" || episode === post.episode)
      );
    })
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  const totals = metricKeys.map((key) => {
    const values = posts.flatMap((post) => post.metrics[key] ?? []);
    return values.length
      ? values.reduce((total, value) => total + value, 0)
      : null;
  });

  return (
    <section
      className={styles.dashboard}
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      aria-labelledby="video-stats-heading"
    >
      <header className={styles.hero}>
        <div>
          <div className={styles.title}>
            <BarChart3 aria-hidden="true" size={25} />
            <h1 id="video-stats-heading">{copy.heading}</h1>
          </div>
          <p>{copy.intro}</p>
        </div>
        <div className={styles.heroActions}>
          <a
            className={styles.control}
            href={
              locale === "ar"
                ? "/admin/video-stats"
                : "/admin/video-stats?language=ar"
            }
            lang={locale === "ar" ? "en" : "ar"}
          >
            {copy.languageSwitch}
          </a>
          <button
            className={styles.primary}
            type="button"
            disabled={refreshing || error === "expired"}
            onClick={() => void refresh(true)}
          >
            <RefreshCw aria-hidden="true" size={16} />
            {copy.refresh}
          </button>
        </div>
      </header>

      {error === "expired" ? (
        <p className={styles.notice} role="alert">
          {copy.expired} <a href="/admin/login">{copy.signIn}</a>
        </p>
      ) : (
        <>
          <p className={styles.notice} role="status">
            {error === "failed"
              ? copy.failed
              : refreshing
                ? copy.refreshing
                : connectionNotice}
          </p>
          <details className={styles.connections}>
            <summary>{copy.connection}</summary>
            <ul>
              {videoFeeds.map((feed) => (
                <li key={feed.id}>
                  <span>
                    <bdi>{platforms[feed.platform]}</bdi> ·{" "}
                    {feed.language === "ar" ? copy.arabic : copy.english}
                  </span>
                  <span
                    className={styles.badge}
                    data-state={data.feeds[feed.id]}
                  >
                    {copy[data.feeds[feed.id]]}
                  </span>
                </li>
              ))}
            </ul>
          </details>

          <div className={styles.filters}>
            <label>
              {copy.episode}
              <select
                value={episode}
                onChange={(event) => {
                  setEpisode(event.target.value);
                  setLimit(pageSize);
                }}
              >
                <option value="all">{copy.allEpisodes}</option>
                {episodes.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry[locale]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {copy.language}
              <select
                value={language}
                onChange={(event) => {
                  setLanguage(event.target.value);
                  setLimit(pageSize);
                }}
              >
                <option value="all">{copy.allLanguages}</option>
                <option value="en">{copy.english}</option>
                <option value="ar">{copy.arabic}</option>
              </select>
            </label>
            <label>
              {copy.platform}
              <select
                value={platform}
                onChange={(event) => {
                  setPlatform(event.target.value);
                  setLimit(pageSize);
                }}
              >
                <option value="all">{copy.allPlatforms}</option>
                {Object.entries(platforms).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <dl className={styles.totals}>
            <div>
              <dt>{copy.posts}</dt>
              <dd>{number(posts.length)}</dd>
            </div>
            {metricKeys.map((key, index) => (
              <div key={key}>
                <dt>{copy[key]}</dt>
                <dd>{number(totals[index])}</dd>
              </div>
            ))}
          </dl>
          <p className={styles.note}>{copy.summary}</p>

          {!posts.length && <p className={styles.empty}>{copy.empty}</p>}
          <ul className={styles.postList}>
            {posts.slice(0, limit).map((post) => {
              const feed = feedDetails[post.feed];
              const expanded = open === post.key;
              const panelId = `comments-${post.key.replace(":", "-")}`;
              return (
                <li className={styles.card} key={post.key}>
                  <div className={styles.post}>
                    <div className={styles.postText}>
                      <p className={styles.feed}>
                        <bdi>{platforms[feed.platform]}</bdi> ·{" "}
                        {feed.language === "ar" ? copy.arabic : copy.english}
                      </p>
                      <h2>
                        <bdi>{post.title || copy.unknownTitle}</bdi>
                      </h2>
                      <p className={styles.asOf}>
                        <span className={styles.badge} data-state={post.source}>
                          {copy[post.source]}
                        </span>
                        {post.updatedAt && (
                          <time dateTime={post.updatedAt}>
                            {friendlyDate(post.updatedAt, locale)}
                          </time>
                        )}
                      </p>
                    </div>
                    <dl className={styles.metrics}>
                      {metricKeys.map((key) => (
                        <div key={key}>
                          <dt>{copy[key]}</dt>
                          <dd>{number(post.metrics[key])}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className={styles.postActions}>
                      <button
                        className={styles.control}
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={panelId}
                        onClick={() => setOpen(expanded ? null : post.key)}
                      >
                        <MessageCircle aria-hidden="true" size={16} />
                        {expanded ? copy.hideComments : copy.showComments}
                      </button>
                      <a
                        className={styles.external}
                        href={post.url}
                        rel="noreferrer"
                        target="_blank"
                      >
                        {copy.viewPost}
                        <ExternalLink aria-hidden="true" size={14} />
                      </a>
                    </div>
                  </div>
                  <div id={panelId} hidden={!expanded}>
                    {expanded && (
                      <Comments
                        post={post}
                        locale={locale}
                        copy={copy}
                        connection={data.feeds[post.feed]}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {!!posts.length && (
            <p className={styles.note}>
              {copy.listed
                .replace("{shown}", number(Math.min(limit, posts.length)))
                .replace("{total}", number(posts.length))}
            </p>
          )}
          {limit < posts.length && (
            <button
              type="button"
              className={styles.control}
              onClick={() => setLimit((value) => value + pageSize)}
            >
              {copy.more}
            </button>
          )}
        </>
      )}
    </section>
  );
}
