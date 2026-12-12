/* ==========================================================
   THE SHOP — one file controls the whole online store.

   • To OPEN the order page to the public: change  open: false
     to  open: true  below, then push. That's the only switch:
     customers no longer need to sign in, and an "Order Online"
     link appears in the menu at the top of every page.
   • To change a price or add a product: edit the list below.
     "from" is the starting price shown to customers. The final
     price is always confirmed by staff before work starts.
   ========================================================== */

export default {

  // false = only logged-in staff can see and use the order page.
  open: false,

  // Shown on the confirmation screen and the order page.
  payNote: "No payment now. We'll call or text to confirm your price, and you pay in store at pickup.",

  // The colors shown as dots on the shop's main page (names must match
  // the list below). The product page and mockup tool offer every color.
  frontColors: ["White", "Black", "Red", "Navy", "Forest Green", "Sport Grey"],

  sizes: ["Youth S", "Youth M", "Youth L", "S", "M", "L", "XL", "2XL", "3XL"],

  // Every color the designer can show (Gildan names). Not every color is offered on every product: see each product's "colors" list below.
  // Gildan's own color names. Hex values are converted from the Pantone
  // match Gildan publishes for each color (Gildan 5000 / 18500 spec sheets).
  // Screens vary, so check a real swatch card before promising an exact match.
  colors: [
    { name: "White",          hex: "#FFFFFF" },
    { name: "Black",          hex: "#25282A" },  // PMS 426C
    { name: "Sport Grey",     hex: "#97999B" },  // PMS Cool Gray 7C
    { name: "Ash",            hex: "#C8C9C7" },  // PMS Cool Gray 3C
    { name: "Dark Heather",   hex: "#425563" },  // PMS 7545C
    { name: "Charcoal",       hex: "#63666A" },  // PMS Cool Gray 10C
    { name: "Navy",           hex: "#1F2A44" },  // PMS 533C
    { name: "Royal",          hex: "#1D4F91" },  // PMS 7686C
    { name: "Carolina Blue",  hex: "#7BA4DB" },  // PMS 659C
    { name: "Light Blue",     hex: "#9BCBEB" },  // PMS 543C
    { name: "Red",            hex: "#D50032" },  // PMS 199C
    { name: "Cardinal Red",   hex: "#8A1538" },  // PMS 1955C
    { name: "Maroon",         hex: "#5D2A42" },  // PMS 7644C
    { name: "Orange",         hex: "#E8703F" },  // PMS 2026C (approx.)
    { name: "Gold",           hex: "#FFB81C" },  // PMS 1235C
    { name: "Daisy",          hex: "#FED141" },  // PMS 122C
    { name: "Irish Green",    hex: "#00A651" },  // PMS 2252C (approx.)
    { name: "Forest Green",   hex: "#213D30" },  // PMS 5535C
    { name: "Military Green", hex: "#737B4C" },  // PMS 5615C
    { name: "Purple",         hex: "#4E2E83" },  // PMS 2112C (approx.)
    { name: "Light Pink",     hex: "#EBBDD0" },  // PMS 684C
    { name: "Azalea",         hex: "#E88DB5" },  // PMS 2045C (approx.)
    { name: "Heliconia",      hex: "#E31C79" },  // PMS 213C
    { name: "Sand",           hex: "#C5B9AC" },  // PMS 7528C
    { name: "Natural",        hex: "#EEE5CF" }   // PMS 2309C (approx.)
  ],

  // shape: which photo the designer shows (null = no live preview, the
  // customer just describes it). image: photo used when there is no shape.
  // colors: the short list of colors each product is offered in. The big list above is every Gildan color; only list colors the shop can actually get. Trim these to what is in stock.
  // defaultColor: the color shown first in the shop (must be one of frontColors). sized: asks for a size. blurb: the short description on the product page.
  products: [
    { id: "tshirt", defaultColor: "Navy", colors: ["White","Black","Sport Grey","Charcoal","Navy","Royal","Carolina Blue","Red","Maroon","Forest Green"],  name: "Custom T-Shirt", from: 25, shape: "tshirt", sized: true,
      blurb: "A classic tee with your logo, name or design. Add it below and see it on the shirt before you order." },
    { id: "polo", defaultColor: "Red", colors: ["White","Black","Navy","Red","Royal","Forest Green","Sport Grey"],    name: "Custom Polo Shirt", from: 25, shape: "polo", sized: true,
      blurb: "A collared polo for work, teams and events, with your logo on the chest." },
    { id: "hoodie", defaultColor: "Forest Green", colors: ["White","Black","Sport Grey","Charcoal","Navy","Royal","Red","Maroon","Forest Green"],  name: "Custom Hoodie", from: 25, shape: "hoodie", sized: true,
      blurb: "A pullover hoodie with your logo, name or design on the front." },
    { id: "hat", defaultColor: "Black", colors: ["White","Black","Navy","Red","Sport Grey"],     name: "Custom Hat", from: 25, shape: "hat", sized: false,
      blurb: "A baseball cap with your logo or words on the front." },
    { id: "tote", defaultColor: "White", colors: ["Natural","White","Black","Navy","Red","Royal"],    name: "Custom Tote Bag", from: 25, shape: "tote", sized: false,
      blurb: "A tote bag with your logo, monogram or design." },
    { id: "towel", defaultColor: "White", colors: ["White"],   name: "Custom Towel or Blanket", from: 25, shape: "towel", sized: false,
      blurb: "A towel or blanket with a name, monogram or design." },
    { id: "stocking", name: "Personalized Christmas Stocking", from: 20, shape: null, sized: false,
      image: "/images_fallback/stockings1.jpg",
      blurb: "A Christmas stocking with a name on it. Tell us the names and colors you'd like." },
    { id: "own",     name: "Bring Your Own Item", from: 20, shape: null, sized: false,
      image: "/images_fallback/monogram.jpg",
      blurb: "Already have the item? Bring it to the shop and we'll customize it. Tell us what it is and what you'd like on it." },
    { id: "other",   name: "Something Else", from: null, shape: null, sized: false,
      image: "/images_fallback/spools.jpg",
      blurb: "Don't see it here? We customize almost anything. Tell us what you need and we'll call you with a price." }
  ]
};
