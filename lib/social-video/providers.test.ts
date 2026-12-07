import assert from "node:assert/strict";
import test from "node:test";
import { getReader } from "./providers";

test("Facebook reports an empty reaction breakdown as zero and keeps missing data unavailable", async (context) => {
  const previousToken = process.env.SOCIAL_FACEBOOK_EN_TOKEN;
  process.env.SOCIAL_FACEBOOK_EN_TOKEN = "test-token";
  context.after(() => {
    if (previousToken === undefined) delete process.env.SOCIAL_FACEBOOK_EN_TOKEN;
    else process.env.SOCIAL_FACEBOOK_EN_TOKEN = previousToken;
  });

  const reactions = new Map<string, unknown>([
    ["10001", {}],
    ["10002", { REACTION_LIKE: 2, REACTION_LOVE: "3" }],
    ["10003", null],
    ["10004", []],
    ["10005", { REACTION_LIKE: "invalid" }],
    ["10006", 0],
    ["10007", undefined],
  ]);
  context.mock.method(globalThis, "fetch", async (request: URL) => {
    const [, , id, edge] = request.pathname.split("/");
    if (edge === "video_reels") {
      return Response.json({ data: [...reactions.keys()].map((id) => ({ id })) });
    }
    if (edge === "video_insights") {
      const data = [{ name: "fb_reels_total_plays", values: [{ value: 10 }] }];
      const value = reactions.get(id);
      return Response.json({
        data: value === undefined
          ? data
          : [...data, { name: "post_video_likes_by_reaction_type", values: [{ value }] }],
      });
    }
    return Response.json({ comments: { summary: { total_count: 0 } } });
  });

  const reader = getReader("facebook-en");
  assert.ok(reader);
  const { items, complete } = await reader.videos(AbortSignal.timeout(1000));
  const counts = new Map(items.map(({ id, metrics }) => [id, metrics.likes]));
  assert.equal(complete, true);
  assert.deepEqual(
    [...reactions.keys()].map((id) => counts.get(id)),
    [0, 5, null, null, null, 0, null],
  );
});
