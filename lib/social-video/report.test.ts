import assert from "node:assert/strict";
import test from "node:test";
import { initialDashboard } from "./catalog";
import { filterPosts, groupPosts, resolveVideoIds, summarizePosts, videoId, videoTitle } from "./report";

test("recent releases group across all platforms and use the requested language", () => {
  const { posts } = initialDashboard();
  const grouped = groupPosts(posts, videoId);
  assert.equal(grouped.length, 7);

  const bride = grouped.find(({ id }) => id === "bride-consent");
  assert.ok(bride);
  assert.equal(bride.posts.length, 6);
  assert.equal(new Set(bride.posts.map(({ feed }) => feed)).size, 6);
  assert.equal(videoTitle(bride.posts[0], "en", "Untitled"), "Can Someone Say Yes for the Bride?");
  assert.equal(videoTitle(bride.posts[0], "ar", "Untitled"), "ينفع حد يوافق على الجواز بدل العروسة؟");
  assert.deepEqual(summarizePosts(bride.posts).metrics, {
    views: null,
    likes: null,
    comments: null,
  });
  assert.ok(bride.posts.every(({ source, updatedAt }) => source === "unavailable" && updatedAt === null));

  const matching = filterPosts(posts, {
    video: "original-sin",
    platform: "facebook",
    channel: "all",
    language: "ar",
  });
  assert.deepEqual(matching.map(({ key }) => key), ["facebook-ar:1185523284030117"]);
});

test("unregistered posts display the first line of the provider caption", () => {
  const post = {
    ...initialDashboard().posts[0],
    episode: null,
    title: "A short title?\r\n\r\nThis is the rest of the caption.",
  };
  assert.equal(videoTitle(post, "en", "Untitled"), "A short title?");
});

test("groups matching recent titles across platforms and keeps ambiguous matches separate", () => {
  const seed = initialDashboard().posts[0];
  const post = (feed: typeof seed.feed, id: string, publishedAt: string) => ({
    ...seed,
    key: `${feed}:${id}`,
    feed,
    episode: null,
    publishedAt,
    title: "A new release? | Islam and Christianity\nCaption text",
  });
  const youtube = post("youtube-en", "first", "2026-12-11");
  const instagram = post("instagram-en", "second", "2026-12-12");
  const arabic = post("youtube-ar", "third", "2026-12-11");
  const posts = [youtube, instagram, arabic];
  const resolve = resolveVideoIds(posts);
  assert.equal(resolve(youtube), resolve(instagram));
  assert.notEqual(resolve(arabic), resolve(youtube));
  assert.deepEqual(filterPosts(posts, {
    video: resolve(youtube), platform: "instagram", channel: "all", language: "all",
  }, resolve), [instagram]);
  assert.notEqual(
    resolveVideoIds([...posts, post("youtube-en", "other", "2026-12-12")])(youtube),
    resolve(instagram),
  );
  const later = post("instagram-en", "later", "2026-12-22");
  const separate = resolveVideoIds([youtube, later]);
  assert.notEqual(separate(youtube), separate(later));
});

test("the Wedding Gift episode has one row, with all six public placements", () => {
  const posts = initialDashboard().posts;
  const group = groupPosts(posts, resolveVideoIds(posts)).find(({ id }) => id === "wedding-gift");
  assert.ok(group);
  assert.equal(group.posts.length, 6);
  assert.equal(new Set(group.posts.map(({ key }) => key)).size, 6);
  assert.equal(videoTitle(group.posts[0], "ar", "Untitled"), "مين صاحب المهر؟");
  assert.equal(summarizePosts(group.posts).metrics.views, null);
});