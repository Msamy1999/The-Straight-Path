import type { Endpoint, PayloadRequest } from "payload";
import { isCommentCursor } from "../../lib/social-video/providers";
import {
  getVideoComments,
  getVideoDashboard,
} from "../../lib/social-video/service";
import { userRole } from "../access/editorial";

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      Vary: "Cookie, Authorization",
    },
  });
}

function requireOwner(req: PayloadRequest) {
  if (!req.user) return json({ error: "Sign in required" }, 401);
  return userRole(req.user) === "owner"
    ? null
    : json({ error: "Owner access required" }, 403);
}

export const socialVideoEndpoints: Endpoint[] = [
  {
    path: "/social-video-stats",
    method: "get",
    handler: async (req) => {
      const denied = requireOwner(req);
      if (denied) return denied;
      return json(await getVideoDashboard(req.query.refresh === "1"));
    },
  },
  {
    path: "/social-video-stats/comments",
    method: "get",
    handler: async (req) => {
      const denied = requireOwner(req);
      if (denied) return denied;

      const post = typeof req.query.post === "string" ? req.query.post : "";
      const cursor =
        typeof req.query.cursor === "string" ? req.query.cursor : null;
      if (req.query.cursor !== undefined && cursor === null)
        return json({ error: "Invalid cursor" }, 400);
      if (
        !/^[a-z]+-(en|ar):[\w-]{5,64}$/.test(post) ||
        (cursor !== null && !isCommentCursor(cursor))
      ) {
        return json({ error: "Invalid post or cursor" }, 400);
      }
      const page = await getVideoComments(post, cursor);
      return page ? json(page) : json({ error: "Video not found" }, 404);
    },
  },
];
