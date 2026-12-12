/* ==========================================================
   Everything Embroidered — the site's Cloudflare Worker.

   The pages, images and styles are served from the public/ folder
   by Cloudflare's static asset hosting. This script only runs for:
     • /api/*           saving orders, staff sign-in, photo admin
     • the staff pages  /staff /orders /mockup /order  (locked)
   Everything else never touches this code.
   ========================================================== */
import shop from "../shop-config.js";
import { isStaff } from "./lib/auth.js";
import * as login from "./api/login.js";
import * as orders from "./api/orders.js";
import * as photos from "./api/photos.js";
import * as shopApi from "./api/shop.js";

const API = {
  "/api/login": login,
  "/api/orders": orders,
  "/api/photos": photos,
  "/api/shop": shopApi,
};

// Staff-only pages. The server refuses to send them unless this device is
// signed in. /order opens to everyone once shop-config.js says open: true.
const STAFF_PAGES = /^\/(staff|orders|mockup|order|admin|upload)(\.html)?\/?$/;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // One address only, so Google never sees duplicates.
    if (url.hostname === "www.eembroidered.com") {
      url.hostname = "eembroidered.com";
      return Response.redirect(url.toString(), 301);
    }

    const api = API[url.pathname.replace(/\/$/, "")];
    if (url.pathname.startsWith("/api/")) {
      if (!api) return new Response(JSON.stringify({ error: "missing" }), { status: 404, headers: { "Content-Type": "application/json" } });
      const method = "onRequest" + request.method.charAt(0) + request.method.slice(1).toLowerCase();
      const handler = api[method] || api.onRequest;
      if (!handler) return new Response("Method not allowed", { status: 405 });
      return handler({ request, env, waitUntil: ctx.waitUntil.bind(ctx) });
    }

    const m = url.pathname.match(STAFF_PAGES);
    if (m && !(m[1] === "order" && shop.open && !url.searchParams.has("staff"))) {
      if (!(await isStaff(request, env))) {
        const back = url.pathname + url.search;
        return new Response(null, {
          status: 302,
          headers: { Location: "/staff-login?next=" + encodeURIComponent(back), "Cache-Control": "no-store" },
        });
      }
      const res = await env.ASSETS.fetch(request);
      const out = new Response(res.body, res);
      out.headers.set("Cache-Control", "private, no-store");
      return out;
    }

    return env.ASSETS.fetch(request);
  },
};
