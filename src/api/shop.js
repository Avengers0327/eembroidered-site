// GET /api/shop — the product list and whether online ordering is open.
import shop from "../../shop-config.js";
import { squareReady } from "../lib/square.js";

export function onRequestGet({ env }) {
  return new Response(JSON.stringify(Object.assign({}, shop, { cardPay: squareReady(env) })), {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60" },
  });
}
