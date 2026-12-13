/* Square card payments (optional).

   Turned on by two Cloudflare secrets (see SETUP.md):
     SQUARE_ACCESS_TOKEN   from developer.squareup.com → your app → Credentials
     SQUARE_LOCATION_ID    from the same app → Locations
   Optional:
     SQUARE_ENV            "sandbox" to use Square's test system

   No secrets live in this file. Without the two secrets, the shop simply
   offers "pay at pickup" and the pay-link buttons stay hidden. */

export const squareReady = (env) => !!(env.SQUARE_ACCESS_TOKEN && env.SQUARE_LOCATION_ID);

function base(env) {
  return env.SQUARE_ENV === "sandbox" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com";
}

async function call(env, path, body) {
  const r = await fetch(base(env) + path, {
    method: "POST",
    headers: { Authorization: "Bearer " + env.SQUARE_ACCESS_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = (data.errors && data.errors[0]) || {};
    throw new Error(e.detail || "Square said no (" + r.status + ").");
  }
  return data;
}

// "$45.50" or "45" → 4550 cents. 0 if it isn't a sensible price.
export function cents(price) {
  const n = parseFloat(String(price || "").replace(/[^0-9.]/g, ""));
  return n > 0 && n <= 20000 ? Math.round(n * 100) : 0;
}

// A Square checkout page for one order, charging the price staff confirmed.
export async function createPayLink(env, order, amount) {
  const digits = String(order.customer.phone || "").replace(/\D/g, "");
  const pre = {};
  if (digits.length === 10) pre.buyer_phone_number = "+1" + digits;
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(order.customer.email || "")) pre.buyer_email = order.customer.email;
  const data = await call(env, "/v2/online-checkout/payment-links", {
    idempotency_key: order.id + "-" + amount + "-" + Date.now(),
    description: "Everything Embroidered order " + order.id,
    order: {
      location_id: env.SQUARE_LOCATION_ID,
      reference_id: order.id,
      line_items: [{
        name: "Custom order " + order.id,
        quantity: "1",
        base_price_money: { amount, currency: "USD" },
      }],
    },
    checkout_options: { ask_for_shipping_address: false },
    pre_populated_data: pre,
  });
  const link = data.payment_link || {};
  return { url: link.url, id: link.id, orderId: link.order_id, amount, created: new Date().toISOString() };
}

// Which of these Square orders have been paid? → { squareOrderId: cents }
export async function paidOrders(env, ids) {
  if (!ids.length) return {};
  const data = await call(env, "/v2/orders/batch-retrieve", { location_id: env.SQUARE_LOCATION_ID, order_ids: ids.slice(0, 100) });
  const out = {};
  for (const o of data.orders || []) {
    const paid = (o.tenders || []).reduce((n, t) => n + ((t.amount_money && t.amount_money.amount) || 0), 0);
    if (paid > 0 || o.state === "COMPLETED") out[o.id] = paid || (o.total_money && o.total_money.amount) || 0;
  }
  return out;
}
