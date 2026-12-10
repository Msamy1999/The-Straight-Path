import assert from "node:assert/strict";
import test from "node:test";
import { initialDashboard } from "./catalog";
import { filterPosts, groupPosts, summarizePosts, videoId, videoTitle } from "./report";

test("recent releases group across all platforms and use the requested language", () => {
  const { posts } = initialDashboard();
  const grouped = groupPosts(posts, videoId);
  assert.equal(grouped.length, 6);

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
