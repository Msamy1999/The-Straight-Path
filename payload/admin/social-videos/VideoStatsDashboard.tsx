"use client";

import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  MessageCircle,
  RefreshCw,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import {
  videoFeeds,
  type CommentPage,
  type DashboardData,
  type FeedConnection,
  type FeedId,
  type VideoLanguage,
  type VideoPost,
} from "../../../lib/social-video/types";
import {
  feedsById,
  filterPosts,
  groupPosts,
  metricKeys,
  platformNames,
  reportModes,
  summarizePosts,
  resolveVideoIds,
  videoTitle,
  type Filters,
  type ReportMode,
  type ReportSort,
  type ReportTotals,
} from "../../../lib/social-video/report";
import { dashboardCopy } from "./copy";
import { reportCopy } from "./reportCopy";
import styles from "./videoStats.module.css";

const api = "/api/social-video-stats";
const pageSize = 24;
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
  const [mode, setMode] = useState<ReportMode>("video");
  const [filters, setFilters] = useState<Filters>({
    video: "all",
    platform: "all",
    channel: "all",
    language: "all",
  });
  const [sort, setSort] = useState<{
    field: ReportSort;
    direction: "ascending" | "descending";
  }>({ field: "views", direction: "descending" });
  const [group, setGroup] = useState<string | null>(null);
  const [comment, setComment] = useState<string | null>(null);
  const [limit, setLimit] = useState(pageSize);
  const active = useRef<AbortController | null>(null);
  const copy = dashboardCopy[locale];
  const labels = reportCopy[locale];
  const connectionNotice = Object.values(data.feeds).every(
    (status) => status === "setup",
  )
    ? copy.setupNotice
    : copy.automatic;
  const formatter = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  const collator = new Intl.Collator(locale, { numeric: true });
  const number = (value: number | null) =>
    value === null ? "—" : formatter.format(value);
  const channel = (feed: FeedId) => {
    const { platform, language } = feedsById[feed];
    return (
      platformNames[platform] +
      " · " +
      (language === "ar" ? copy.arabic : copy.english)
    );
  };
  const title = (post: VideoPost) =>
    videoTitle(post, locale, copy.unknownTitle);

  const refresh = useCallback(async (force = false) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setRefreshing(true);
    try {
      const response = await fetch(force ? api + "?refresh=1" : api, {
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

  const videoId = resolveVideoIds(data.posts);
  const matching = filterPosts(data.posts, filters, videoId);
  const totals = summarizePosts(matching);
  const allVideos = groupPosts(data.posts, videoId).sort((a, b) =>
    collator.compare(title(a.posts[0]), title(b.posts[0])),
  );
  const groupKey = {
    video: videoId,
    platform: (post: VideoPost) => feedsById[post.feed].platform,
    channel: (post: VideoPost) => post.feed,
    posts: (post: VideoPost) => post.key,
  }[mode];
  const rows = groupPosts(matching, groupKey)
    .map(({ id, posts }) => {
      const first = posts[0];
      const label =
        mode === "platform"
          ? platformNames[feedsById[first.feed].platform]
          : mode === "channel"
            ? channel(first.feed)
            : mode === "posts"
              ? first.title || copy.unknownTitle
              : title(first);
      return { id, posts, label, totals: summarizePosts(posts) };
    })
    .sort((a, b) => {
      const { field, direction } = sort;
      const multiplier = direction === "ascending" ? 1 : -1;
      if (field === "label")
        return multiplier * collator.compare(a.label, b.label);
      const left = field === "count" ? a.totals.count : a.totals.metrics[field];
      const right =
        field === "count" ? b.totals.count : b.totals.metrics[field];
      if (left === null && right !== null) return 1;
      if (right === null && left !== null) return -1;
      return (
        multiplier * ((left ?? 0) - (right ?? 0)) ||
        collator.compare(a.label, b.label)
      );
    });
  const column = {
    video: labels.videoColumn,
    platform: copy.platform,
    channel: labels.channelColumn,
    posts: labels.postColumn,
  }[mode];
  const headings: [ReportSort, string][] = [
    ["label", column],
    ["count", copy.posts],
    ["views", copy.views],
    ["likes", labels.likes],
    ["comments", copy.comments],
  ];

  function filter(field: keyof Filters, value: string) {
    setFilters((current) => ({ ...current, [field]: value }));
    resetRows();
  }

  function resetRows() {
    setGroup(null);
    setComment(null);
    setLimit(pageSize);
  }

  function toggleSort(field: ReportSort) {
    setSort((current) => {
      if (current.field === field) {
        return {
          field,
          direction:
            current.direction === "ascending" ? "descending" : "ascending",
        };
      }
      return {
        field,
        direction: field === "label" ? "ascending" : "descending",
      };
    });
  }

  function numberCells(total: ReportTotals) {
    return (
      <>
        <td className={styles.numeric}>{number(total.count)}</td>
        {metricKeys.map((key) => (
          <td key={key} className={styles.numeric}>
            {number(total.metrics[key])}
            {total.incomplete[key] && total.metrics[key] !== null && (
              <abbr
                className={styles.partialMark}
                title={labels.partial}
                aria-label={labels.partial}
              >
                *
              </abbr>
            )}
          </td>
        ))}
      </>
    );
  }

  function postRows(post: VideoPost, detail = false) {
    const rowId = "comments-" + post.key.replace(":", "-");
    const open = comment === post.key;
    return (
      <Fragment key={post.key}>
        <tr className={detail ? styles.detailRow : styles.postRow}>
          <th scope="row">
            <div className={styles.postLabel}>
              <bdi>{post.title || copy.unknownTitle}</bdi>
              <a
                href={post.url}
                target="_blank"
                rel="noreferrer"
                title={labels.open}
                aria-label={labels.open + " · " + channel(post.feed)}
              >
                <ExternalLink aria-hidden="true" size={13} />
              </a>
            </div>
            <div className={styles.postMeta}>
              <bdi>{channel(post.feed)}</bdi>
              <span className={styles.badge} data-state={post.source}>
                {copy[post.source]}
              </span>
              {post.updatedAt && (
                <time dateTime={post.updatedAt}>
                  {friendlyDate(post.updatedAt, locale)}
                </time>
              )}
            </div>
          </th>
          <td className={styles.numeric}>{number(1)}</td>
          <td className={styles.numeric}>{number(post.metrics.views)}</td>
          <td className={styles.numeric}>{number(post.metrics.likes)}</td>
          <td className={styles.numeric}>
            <button
              type="button"
              className={styles.commentButton}
              aria-expanded={open}
              aria-controls={rowId}
              aria-label={
                (open ? copy.hideComments : copy.showComments) +
                " · " +
                channel(post.feed)
              }
              onClick={() => setComment(open ? null : post.key)}
            >
              <MessageCircle aria-hidden="true" size={13} />
              {number(post.metrics.comments)}
            </button>
          </td>
        </tr>
        <tr hidden={!open} id={rowId} className={styles.commentsRow}>
          <td colSpan={5}>
            {open && (
              <Comments
                post={post}
                locale={locale}
                copy={copy}
                connection={data.feeds[post.feed]}
              />
            )}
          </td>
        </tr>
      </Fragment>
    );
  }

  return (
    <section
      className={styles.dashboard}
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      aria-labelledby="video-stats-heading"
    >
      <header className={styles.hero}>
        <div className={styles.title}>
          <BarChart3 aria-hidden="true" size={22} />
          <h1 id="video-stats-heading">{copy.heading}</h1>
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
            <RefreshCw aria-hidden="true" size={14} />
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
          <div className={styles.info}>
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
                {videoFeeds.map(({ id }) => (
                  <li key={id}>
                    <bdi>{channel(id)}</bdi>
                    <span className={styles.badge} data-state={data.feeds[id]}>
                      {copy[data.feeds[id]]}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </div>
          <div className={styles.filters}>
            <label>
              <span>{labels.videoFilter}</span>
              <select
                aria-label={labels.videoFilter}
                value={filters.video}
                onChange={(event) => filter("video", event.target.value)}
              >
                <option value="all">{copy.allEpisodes}</option>
                {allVideos.map(({ id, posts }) => (
                  <option value={id} key={id}>
                    {title(posts[0])}
                    {posts[0].episode ? "" : " · " + channel(posts[0].feed)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{copy.platform}</span>
              <select
                aria-label={copy.platform}
                value={filters.platform}
                onChange={(event) => filter("platform", event.target.value)}
              >
                <option value="all">{copy.allPlatforms}</option>
                {Object.entries(platformNames).map(([key, name]) => (
                  <option value={key} key={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{labels.channelColumn}</span>
              <select
                aria-label={labels.channelColumn}
                value={filters.channel}
                onChange={(event) => filter("channel", event.target.value)}
              >
                <option value="all">{labels.allChannels}</option>
                {videoFeeds.map(({ id }) => (
                  <option value={id} key={id}>
                    {channel(id)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{copy.language}</span>
              <select
                aria-label={copy.language}
                value={filters.language}
                onChange={(event) => filter("language", event.target.value)}
              >
                <option value="all">{copy.allLanguages}</option>
                <option value="en">{copy.english}</option>
                <option value="ar">{copy.arabic}</option>
              </select>
            </label>
          </div>
          <div className={styles.tabs} role="group" aria-label={labels.group}>
            {reportModes.map((next) => (
              <button
                className={styles.tab}
                type="button"
                key={next}
                aria-pressed={mode === next}
                onClick={() => {
                  setMode(next);
                  resetRows();
                }}
              >
                {labels[next]}
              </button>
            ))}
          </div>

          <div
            className={styles.sheet}
            role="region"
            aria-label={labels.grid}
            tabIndex={0}
          >
            <table>
              <thead>
                <tr>
                  {headings.map(([field, label]) => (
                    <th
                      scope="col"
                      key={field}
                      aria-sort={
                        sort.field === field ? sort.direction : undefined
                      }
                    >
                      <button
                        type="button"
                        title={labels.sort.replace("{column}", label)}
                        onClick={() => toggleSort(field)}
                      >
                        {label}
                        {sort.field === field &&
                          (sort.direction === "descending" ? (
                            <ChevronDown size={12} aria-hidden="true" />
                          ) : (
                            <ChevronUp size={12} aria-hidden="true" />
                          ))}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {!rows.length && (
                  <tr>
                    <td className={styles.empty} colSpan={5}>
                      {copy.empty}
                    </td>
                  </tr>
                )}
                {rows.slice(0, limit).map((row) => {
                  if (mode === "posts") return postRows(row.posts[0]);
                  const expanded = row.id === group;
                  return (
                    <Fragment key={row.id}>
                      <tr className={styles.groupRow}>
                        <th scope="row">
                          <button
                            className={styles.groupButton}
                            type="button"
                            title={row.label}
                            aria-expanded={expanded}
                            aria-label={(expanded
                              ? labels.collapse
                              : labels.expand
                            ).replace("{name}", row.label)}
                            onClick={() => {
                              setGroup(expanded ? null : row.id);
                              setComment(null);
                            }}
                          >
                            <ChevronDown aria-hidden="true" size={15} />
                            <bdi>{row.label}</bdi>
                          </button>
                        </th>
                        {numberCells(row.totals)}
                      </tr>
                      {expanded &&
                        row.posts.map((post) => postRows(post, true))}
                    </Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{labels.total}</th>
                  {numberCells(totals)}
                </tr>
              </tfoot>
            </table>
          </div>
          <footer className={styles.reportFooter}>
            <p>
              {labels.scope}
              {metricKeys.some(
                (key) => totals.incomplete[key] && totals.metrics[key] !== null,
              ) && " * " + labels.partial}
            </p>
            <div>
              {!!rows.length && (
                <span>
                  {labels.rows
                    .replace("{shown}", number(Math.min(limit, rows.length)))
                    .replace("{total}", number(rows.length))}
                </span>
              )}
              {limit < rows.length && (
                <button
                  className={styles.control}
                  type="button"
                  onClick={() => setLimit((value) => value + pageSize)}
                >
                  {copy.more}
                </button>
              )}
            </div>
          </footer>
        </>
      )}
    </section>
  );
}
