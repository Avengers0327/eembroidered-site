# One-time setup (about 10 minutes)

Do this once. After that, adding photos is genuinely one click and never
involves files, folders, or re-uploading anything.

## Why this exists

Plain HTML files have no server, so a web page can't save an uploaded photo
anywhere. Cloudinary is a free image host that accepts uploads straight from a
browser. Photos live there; the Our Work page reads the list live on each visit.

---

## Step 1 — Make a free Cloudinary account

Go to **cloudinary.com** and sign up. The free tier is far more than a photo
gallery will ever use.

On your dashboard, find your **Cloud name** (top left, something like
`dxyz123ab`). Copy it.

## Step 2 — Create an unsigned upload preset

This is what lets the browser upload without a password or server.

1. **Settings** (gear icon) → **Upload** → scroll to **Upload presets**
2. Click **Add upload preset**
3. Set **Signing Mode** to **Unsigned**
4. Give it a name you'll remember, e.g. `embroidery_uploads`
5. Save, and copy the preset name

While you're in the preset, worth setting:

- **Max file size** — around 10 MB stops accidental huge uploads
- **Incoming transformation** — resize to max width 2000px to save space
- **Allowed formats** — `jpg, png, heic, webp` so only images get through

## Step 3 — Turn on the photo list

The gallery needs permission to read the list of photos.

**Settings → Security** → find **Restricted media types** and make sure
**Resource list** is *not* restricted (unchecked).

Without this the Our Work page silently falls back to the photos already
bundled in the `images` folder, so nothing breaks — the new ones just won't
appear.

## Step 4 — Fill in the config file

Open **gallery-config.js** and replace the placeholders:

```js
cloudName:    "dxyz123ab",            // from Step 1
uploadPreset: "embroidery_uploads",   // from Step 2
tag:          "ourwork",              // leave as-is
password:     "pick-something-here"   // for the footer button
```

Save. Done — that's the whole setup.

## Step 5 — Test it yourself first

1. Open the site, click the small `···` at the bottom of any page
2. Enter your password → an orange **Add Photos** button appears
3. Click it, pick a photo, wait for the green checkmark
4. Open **Our Work** — your photo should be at the top within a minute

If it appears, you're finished.

---

## What Grandma does

1. Opens the website
2. Taps the orange **Add Photos** button
3. Taps **Choose Photos**, picks them from her phone
4. Waits for green checkmarks

That's it. No files, no folders, no re-uploading the site. Newest photos show
up first on Our Work.

She only needs the password once per device — after that the button is just
always there.

## Getting her set up

Easiest path: on her phone, open the site, tap the `···`, enter the password
for her, then **add the site to her home screen** so it opens like an app.

---

## Things worth knowing

**Deleting photos.** Uploading is one-click; deleting is not. To remove a
photo, log into Cloudinary and delete it from the Media Library. It disappears
from the site within a minute. Unsigned uploads deliberately can't delete
anything, which is what keeps the upload page safe to leave public.

**The upload preset is visible in the page source.** Anyone who views the
source could technically upload an image to your Cloudinary account, and
because the gallery lists by tag, it could appear on the page. For a small
local business site this is a low risk, but it's real. Options if you want to
close it:

- Turn on **manual moderation** in the preset — uploads wait for your approval
  in Cloudinary before going live. Safest, but adds a step for you.
- If junk ever appears, change the preset name in Cloudinary and in
  `gallery-config.js`. That instantly invalidates the old one.

**The password is also in the source.** It keeps customers from wandering in;
it is not real security. Nothing sensitive sits behind it — worst case someone
finds the upload page, which the paragraph above already covers.

**Existing photos are safe.** The 48 images in your `images` folder still ship
with the site and show automatically if Cloudinary is unreachable or empty.
The page never comes up blank.

**Cost.** Free tier covers a gallery like this comfortably. Cloudinary emails
you long before any limit matters.

---

## Setting up the contact form (Formspree)

The quote form on the Contact page needs one more setup step so it actually
sends a proper email instead of relying on the visitor's own email app.

### Step 1 — Make a free Formspree account

Go to **formspree.io** and sign up. Free tier covers up to 50 submissions a
month, which is plenty for a quote form.

### Step 2 — Create a form

1. Click **New Form**
2. Name it something like "Website Quote Requests"
3. Set the email it should deliver to — **everythingembroidered@hotmail.com**
4. Formspree gives you a form endpoint that looks like:
   `https://formspree.io/f/abcdwxyz`
   Copy it.

### Step 3 — Paste it into contact.html

Open **contact.html**, find this line near the top of the form:

```html
<form action="https://formspree.io/f/YOUR_FORM_ID" method="POST">
```

Replace `YOUR_FORM_ID` with the code Formspree gave you, so it reads something
like:

```html
<form action="https://formspree.io/f/abcdwxyz" method="POST">
```

Save, replace the file in your site folder. Done.

### Step 4 — Confirm the first submission

Formspree requires one real submission to activate a new form. Fill out the
quote form on your live site once yourself — you'll get an email asking you to
confirm the form is legitimate (this is Formspree preventing spam forms, not
an error). Click confirm, and it's live from then on.

### What the email looks like

Every submission arrives as a normal email in the inbox, with the customer's
own address set as **Reply-To** — so replying goes straight to them, no
copying and pasting an address. The email lists each field (name, phone,
email, category, quantity, deadline, project details) as plain readable text.

After submitting, visitors see a small confirmation toast slide up at the
bottom of the page — no reload, no redirect, they just stay right where they
are.
---

## Hosting: Cloudflare Workers

The site runs as a Cloudflare **Worker** with static assets:

| Folder / file | What it is |
|---|---|
| `public/` | The website itself (pages, images, styles, scripts). Served as-is. |
| `src/worker.js` | The Worker: staff-page lock and the `/api/*` routes |
| `src/api/`, `src/lib/` | Orders, staff sign-in, photo admin |
| `shop-config.js` | Products, prices, colors, and the open/closed switch (server side) |
| `wrangler.jsonc` | Cloudflare settings (assets folder, KV storage for orders) |

### Create the project (one time)

1. Cloudflare → **Workers & Pages → Create application → From Git repository → Continue with GitHub**, pick `eembroidered-site`.
2. Leave **Build command** blank. Deploy command: `npx wrangler deploy`. Preview command: `npx wrangler versions upload`.
3. Deploy. The first deploy creates the `ORDERS` KV storage automatically.
4. **Settings → Variables and Secrets** → add these as **Secret**:
   - `ADMIN_PASSWORD`: the staff password (make it long)
   - `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET`: Cloudinary → Settings → API Keys
5. **Settings → Domains & Routes → Add → Custom domain** → `eembroidered.com` (the domain must be on this Cloudflare account). Add `www.eembroidered.com` as well; the Worker redirects it to the main address.
6. Trigger one more deploy so the secrets are picked up.

Every push to `main` deploys automatically.

### Test on your computer

    npx wrangler dev

with a `.dev.vars` file in the project folder containing `ADMIN_PASSWORD=anything` and `NOTIFY_FORM_URL=off`. Then open http://localhost:8787 (the address it prints).

---

## Staff portal (one sign-in for everything)

Staff go to **eembroidered.com/staff** (also the "Staff Portal" link at the bottom of every page) and sign in once per device. The password is the `ADMIN_PASSWORD` secret in Cloudflare, and the same sign-in covers every staff page. There is no password in the website's code.

| Page | What it's for |
|---|---|
| `/staff` | The portal: big buttons for everything below |
| `/orders` | Order board: New → Being made → Ready for pickup → Finished |
| `/order?staff=1` | Take an order for a customer on the phone or at the counter |
| `/mockup` | Drag a logo onto a shirt, save or send the picture |
| `/admin` | Website photos: add new work, delete old pictures |

To change the password, edit the `ADMIN_PASSWORD` secret in Cloudflare and redeploy. Every device is signed out at once.

Deleting photos needs Cloudinary's secret key, so it runs through the Worker (`src/api/photos.js`); set `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` as secrets too.

---

## Online orders

Orders are stored in the `ORDERS` KV storage. Each new order also emails the shop through the Contact page's Formspree form; to turn that off add a variable `NOTIFY_FORM_URL` with the value `off`.

### Opening the shop to the public

Open `shop-config.js`, change `open: false` to `open: true`, and push. Until then only signed-in staff can use `/order`; everyone else sees "coming soon". When it's open, an "Order Online" link appears in the top menu automatically.

Prices, products, colors and sizes are all in `shop-config.js` too.

To see the shop exactly as customers will, use **Preview the online shop** on the staff home page (`/order?preview=1`). Orders placed from the preview are real but show a **Test order** label on the Orders page, so cancel them when you're done. The cart is saved on the device, so a reload or coming back the next day keeps it (it clears after 30 days or once the order is placed).

### Payment: at pickup, or by card with Square

Nobody pays when they place an order, because the price is only final once staff look at the design. At checkout the customer picks one of two options:

- **Pay in store at pickup.** This is the default, and the only option until Square is connected.
- **Pay online by card.** On the Orders page, staff type the price and tap **💳 Make a card pay link**, then **💬 Text the pay link**. The customer pays on Square's own secure page (card, Apple Pay, Google Pay). The order switches to **✅ Paid** by itself the next time the Orders page refreshes.

Any order can also be marked **✔ Paid in store**.

To turn on card payments:

1. Sign in at developer.squareup.com with the shop's Square account and create an application (any name).
2. Under **Credentials**, switch to **Production** and copy the **Access token**. Under **Locations**, copy the Paramus Park **Location ID**.
3. In Cloudflare, open the Worker, then **Settings → Variables and Secrets**. Add `SQUARE_ACCESS_TOKEN` and `SQUARE_LOCATION_ID`, both as type **Secret**. Never put the token in this repo.
4. Optional, to test with fake cards first: use the **Sandbox** token and location instead, and add a variable `SQUARE_ENV` with the value `sandbox`. Delete it when you switch to the real ones.

Square's usual card fee applies. The money lands in the same Square account as the in-store register.

## Glitter stockings and her handwriting

Stockings have a live preview like the shirts: type a name, pick a **glitter** color (silver, gold, champagne, red, green) in the color box, and it's drawn as sparkly letters on the white cuff. The cuff stays white whatever color the stocking is. Orders say which glitter was picked (for example "Cuff · Glitter: Gold").

**Her handwriting as a font.** Until it's added, names use the closest built-in script (Great Vibes). To use the real handwriting:
1. Go to calligraphr.com (free for a basic set), download their blank template, and have her write the letters in it with a dark pen. Photograph or scan it and upload it. Pick the option for connected letters if it offers one.
2. Download the result as a font (.ttf), convert it to .woff2 (any online "ttf to woff2" converter), and save it as `public/fonts/EE-Glitter-Script.woff2`.
3. In `public/designer.js`, find `OWN_FONTS` and change it to `[{ name: "Glitter Script", url: "/fonts/EE-Glitter-Script.woff2" }]`. In the same file, in `SHAPES.stocking`, change `defaults.font` to `"Glitter Script"`. Push.

**The stocking picture** (`public/mockups/stocking.webp`) is a drawn stand-in. For a real one, photograph a blank stocking flat on a plain background, cut out the background (transparent .webp or .png), and replace that file. The white cuff area is set by the `/mockups/stocking.webp` entry in `INSIDE` in `designer.js`; adjust its corner points if the new photo's cuff is in a different spot, and the name zones are in `SHAPES.stocking`.

## Mockups: front, back and 3D

- Every item except the towel has a **Front / Back** switch above the picture. Each side keeps its own design, and orders save a picture of both sides. Staff exports (PNG, JPG, .DST) use whichever side is showing.
- On computers that can handle it, a **3D view** button lets people spin the T-shirt, hoodie, hat, tote or towel all the way around. Phones and slower computers don't see the button and use the Front / Back flip instead. Add `?no3d=1` to a page address to turn 3D off for testing.
- The 3D files: `public/models/*.glb` (T-shirt and hoodie, made from the product photos with Higgsfield) and `public/viewer3d.js`. The hat, tote and towel are built in code.
- `public/viewer3d.js` is built from `tools/3d/viewer3d.src.js`. After editing the source: `cd tools/3d`, `npm install` (first time only), `npm run build`, then commit the new `public/viewer3d.js`.
- The polo has no 3D model yet (it ran out of free Higgsfield credits). To add one: make a GLB from `mockups/polo.webp` and `mockups/polo-back.webp`, save it as `public/models/polo.glb`, add a `polo` line to `MODELS` in `viewer3d.src.js`, and add `"polo"` to `THREE_D` in `public/designer.js`.
