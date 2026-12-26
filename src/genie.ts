import { commerce as defaultCommerce, type Dish, type RestaurantFilters, type TwiggyCommerce } from "./domain.js";

type ToolTrace = { name: string; input: Record<string, unknown>; result?: unknown; error?: string };
type ToolObserver = (call: Pick<ToolTrace, "name" | "input" | "error">) => void;
type DishOption = {
  dishId: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  price: number;
  spiceLevel: number;
  eta: number;
  rating: number;
};
type GenieState = {
  lastDishId?: string;
  lastDishName?: string;
  lastSpiceLevel?: number;
  lastPrice?: number;
  lastEta?: number;
  lastQuantity?: number;
  lastOptions?: DishOption[];
  pendingConfirmationId?: string;
  pendingCartSignature?: string;
  awaitingHighValueApproval?: boolean;
  highValueApproved?: boolean;
  awaitingOrderApproval?: boolean;
};

type GenieReply = {
  reply: string;
  tool_calls: ToolTrace[];
  quick_replies?: string[];
  cart?: unknown;
  order?: unknown;
};

export function resetConversation(userId: string, service: TwiggyCommerce = defaultCommerce): void {
  try {
    service.setChatState(userId, null);
  } catch {
    // Ignore if user no longer exists.
  }
}

const foodWords = [
  "chicken", "biryani", "prawn", "curry", "egg", "fried rice", "paneer", "dosa", "pizza", "burger",
  "noodles", "idli", "sushi", "fish", "mutton", "dessert", "sweet", "cake", "ice cream", "chocolate",
  "tikka", "masala", "samosa", "thali", "pasta", "salad", "taco", "soup", "sandwich", "chole",
  "dal", "roti", "naan", "paratha", "uttapam", "vada", "chaat", "roll", "wrap", "momos", "pulao"
];

const supportedCuisines = [
  "south indian", "north indian", "chinese", "biryani", "street food",
  "healthy", "desserts", "seafood", "italian", "mexican"
];

const allergenWords: Record<string, string[]> = {
  peanut: ["peanut", "peanuts", "groundnut", "groundnuts"],
  dairy: ["dairy", "milk", "butter", "cheese", "lactose", "ghee", "cream", "curd", "yogurt"],
  gluten: ["gluten", "wheat", "maida", "barley", "rye"],
  soy: ["soy", "soya", "soybean", "soybeans"],
  shellfish: ["shellfish", "prawn", "prawns", "shrimp", "shrimps", "crab", "lobster", "mussel", "oyster", "clam"],
  egg: ["egg", "eggs"],
  tree_nut: ["tree nut", "tree nuts", "almond", "almonds", "cashew", "cashews", "walnut", "walnuts", "pistachio", "pistachios"],
  sesame: ["sesame", "til"]
};

const wordNumbers: Record<string, number> = {
  a: 1, an: 1, one: 1, ek: 1,
  two: 2, do: 2,
  three: 3, teen: 3,
  four: 4, char: 4,
  five: 5, paanch: 5, panch: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10, das: 10
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isYes(text: string): boolean {
  return /^(yes|yeah|yep|sure|confirm|place it|place order|go ahead|do it|okay|ok|haan|han|bilkul|theek hai|chalo|done|yes,?\s*(please|place|i approve))\b/i.test(text.trim());
}

function isNo(text: string): boolean {
  return /^(no|nope|cancel|stop|nahi|nahin|mat karo|rehne do|no,?\s*(keep|cancel|thanks))\b/i.test(text.trim());
}

function isGreetingOrHelp(text: string): boolean {
  return /^(hi|hello|hey|yo|namaste|namaskar|hola|good\s+(morning|afternoon|evening)|help|what can you do|who are you|how does this work)\b/i.test(text.trim());
}

function isProfileQuestion(text: string): boolean {
  return /\b(my profile|my diet|my allergies|my allergens|my budget|my address|what are my preferences|show profile)\b/i.test(text);
}

function isOrderHistoryQuestion(text: string): boolean {
  return /\b(my orders|order history|past orders|previous orders|recent orders)\b/i.test(text);
}

function isBrowseRequest(text: string): boolean {
  if (/\b(order|add|buy|get me|send|bhejo|manga|place)\b/i.test(text)) return false;
  return /\b(show|list|browse|options|menu|what do you have|which restaurants|suggestions|suggest|recommend|ideas|surprise me)\b/i.test(text);
}

function detectWeather(text: string): "clear" | "rainy" | "hot" | undefined {
  if (/\b(rain|rainy|raining|barish|monsoon|chilly|cold weather)\b/i.test(text)) return "rainy";
  if (/\b(hot weather|summer|garmi|scorching|humid|refreshing|cool drink)\b/i.test(text)) return "hot";
  return undefined;
}

function parseOptionChoice(text: string): number | null {
  const trimmed = text.trim().toLowerCase();
  const numeric = trimmed.match(/^(?:option|pick|number|#|dish)?\s*([1-5])$/);
  if (numeric) return Number(numeric[1]) - 1;
  if (/^(?:the\s+)?(?:first|1st)(?:\s+one)?$/i.test(trimmed)) return 0;
  if (/^(?:the\s+)?(?:second|2nd)(?:\s+one)?$/i.test(trimmed)) return 1;
  if (/^(?:the\s+)?(?:third|3rd)(?:\s+one)?$/i.test(trimmed)) return 2;
  if (/^(?:the\s+)?(?:fourth|4th)(?:\s+one)?$/i.test(trimmed)) return 3;
  if (/^(?:the\s+)?(?:fifth|5th)(?:\s+one)?$/i.test(trimmed)) return 4;
  return null;
}

function parseSetQuantity(text: string): number | null {
  const match = text.match(/\b(?:make it|change(?: it)? to|set(?: it)? to|update(?: it)? to|quantity)\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch|panch|das)\b/i);
  if (!match) return null;
  const raw = match[1].toLowerCase();
  const value = /^\d+$/.test(raw) ? Number(raw) : wordNumbers[raw];
  return value ? Math.max(1, Math.min(50, value)) : null;
}

function requestedAllergens(text: string): string[] {
  const lower = text.toLowerCase();
  if (!/\b(no|without|allergic|allergy|avoid|exclude|free from)\b|-[ ]?free\b|\bfree\b/i.test(lower)) return [];
  return Object.entries(allergenWords)
    .filter(([, words]) => words.some((word) => new RegExp(`\\b${escapeRegex(word)}\\b`, "i").test(lower)))
    .map(([allergen]) => allergen);
}

function priceLimit(text: string): number | undefined {
  const match = text.match(/(?:under|below|less than|within|max|maximum|budget(?: of)?)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})/i)
    ?? text.match(/(\d{2,5})\s*ke\s+andar/i)
    ?? text.match(/(?:₹|rs\.?|inr)\s*(\d{2,5})\s*(?:or less|max)/i);
  return match ? Number(match[1]) : undefined;
}

function quantityFor(text: string): number {
  const leading = text.match(/^\s*(\d{1,2})\b/);
  if (leading) return Math.max(1, Math.min(50, Number(leading[1])));
  const leadingWord = text.match(/^\s*(one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch|panch|das)\b/i);
  if (leadingWord) return wordNumbers[leadingWord[1].toLowerCase()] ?? 1;

  const firstFoodIndex = foodWords.reduce((first, word) => {
    const match = new RegExp(`\\b${escapeRegex(word)}(?:e?s)?\\b`, "i").exec(text);
    const index = match?.index ?? -1;
    return index >= 0 && (first < 0 || index < first) ? index : first;
  }, -1);
  const prefix = firstFoodIndex < 0 ? "" : text.slice(0, firstFoodIndex).trim();
  const explicitDigit = prefix.match(/\b(\d{1,2})$/);
  if (explicitDigit) return Math.max(1, Math.min(50, Number(explicitDigit[1])));
  const explicitWord = prefix.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch|panch|das)$/i);
  if (explicitWord) return wordNumbers[explicitWord[1].toLowerCase()] ?? 1;

  const forCount = text.match(/\bfor\s+(two|2|three|3|four|4|five|5|six|6|ten|10)\b/i);
  if (forCount) {
    const key = forCount[1].toLowerCase();
    return /^\d+$/.test(key) ? Number(key) : (wordNumbers[key] ?? 1);
  }
  return 1;
}

function requestedFood(text: string): string[] {
  return foodWords.filter((word) => new RegExp(`\\b${escapeRegex(word)}(?:e?s)?\\b`, "i").test(text));
}

function requestedRestaurant(text: string): string | undefined {
  const match = text.match(/\bfrom\s+([A-Za-z0-9 '&-]{2,40}?)(?=\s*(?:,|please|whatever|and|under|below|without|with|\?|$))/i);
  if (!match) return undefined;
  const candidate = match[1].trim().replace(/[?.!,]+$/, "");
  if (/^(my|the|a|an|me|here|there|home|office)$/i.test(candidate)) return undefined;
  return candidate;
}

function cartSignature(cart: { items: Array<{ dish_id: string; quantity: number }> }): string {
  return JSON.stringify(cart.items.map((item) => [item.dish_id, item.quantity]));
}

function specificityScore(dish: Dish, words: string[]): number {
  if (words.length === 0) return 1;
  const name = dish.name.toLowerCase();
  const matched = words.filter((word) => name.includes(word));
  if (words.includes("dessert") || words.includes("sweet")) {
    if (/dessert|sweet|cake|ice cream|gulab|jamun|halwa|kheer|brownie|laddu|payasam/i.test(name)) {
      return matched.length + 2;
    }
  }
  return matched.length === words.length ? matched.length + 2 : 0;
}

function formatPreviewReply(
  heading: string,
  preview: {
    requires_over_2000_confirmation: boolean;
    cart: {
      items: Array<{ name: string; quantity: number; unit_price?: number; line_total?: number }>;
      total: number;
      delivery_eta_minutes: number | null;
      restaurant?: { name: string; rating?: number } | null;
    };
  },
  profile: { diet: string; allergens: string[]; city: string; address: { label: string } | null },
  extraNote?: string
): { reply: string; quick_replies: string[] } {
  const lines = preview.cart.items.map((item) => {
    const unit = item.unit_price !== undefined ? ` (₹${item.unit_price} each)` : "";
    return `• ${item.quantity} × ${item.name}${unit}`;
  });
  const restaurantLine = preview.cart.restaurant
    ? `${preview.cart.restaurant.name}${preview.cart.restaurant.rating ? ` (★ ${preview.cart.restaurant.rating})` : ""}`
    : profile.city;
  const checks = [
    profile.diet.toUpperCase(),
    ...(profile.allergens.length ? [`no ${profile.allergens.join(", ")}`] : [])
  ].join(" · ");
  const address = profile.address?.label ?? `${profile.city} delivery area`;
  const note = extraNote ? `\n${extraNote}` : "";
  const footer = preview.requires_over_2000_confirmation
    ? "\n\nThis order is over ₹2,000. Do you explicitly approve this amount? Reply yes to continue; I will ask again before placing."
    : "\n\nSay yes to place this order, or tell me what to change (e.g. \"make it 2\", \"less spicy\", \"cheaper\").";

  return {
    reply: `${heading}\n${lines.join("\n")}\n\nFrom: ${restaurantLine}\nTotal: ₹${preview.cart.total} · ETA: ~${preview.cart.delivery_eta_minutes ?? "—"} min\nDeliver to: ${address}\nSafety checked: ${checks}${note}${footer}`,
    quick_replies: preview.requires_over_2000_confirmation
      ? ["Yes, I approve the amount", "No, cancel"]
      : ["Yes, place order", "Make it 2", "Something less spicy", "No, keep in cart"]
  };
}

function buildAlternatives(
  service: TwiggyCommerce,
  userId: string,
  state: GenieState,
  maxPrice?: number,
  excludeAllergens: string[] = []
): string {
  const alternatives = service.findSafeAlternatives(userId, maxPrice, excludeAllergens, 3);
  if (!alternatives.length) return "Want to try another cuisine or raise your budget?";
  state.lastOptions = alternatives.map((item) => ({
    dishId: item.dish_id,
    name: item.name,
    restaurantId: item.restaurant_id,
    restaurantName: item.restaurant_name,
    price: item.price,
    spiceLevel: item.spice_level,
    eta: item.delivery_eta_minutes,
    rating: item.rating
  }));
  const list = alternatives.map((item, idx) => `${idx + 1}. ${item.name} from ${item.restaurant_name} (₹${item.price})`).join("\n");
  return `Want a safe alternative instead? Reply with a number to preview:\n${list}`;
}

function tool(
  service: TwiggyCommerce,
  userId: string,
  trace: ToolTrace[],
  name: string,
  input: Record<string, unknown>,
  observer?: ToolObserver
): unknown {
  try {
    const result = service.handleTool(userId, name, input);
    trace.push({ name, input, result });
    observer?.({ name, input });
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Tool failed";
    trace.push({ name, input, error: message });
    observer?.({ name, input, error: message });
    throw error;
  }
}

function previewCartAndRespond(
  service: TwiggyCommerce,
  userId: string,
  state: GenieState,
  trace: ToolTrace[],
  runTool: (name: string, input: Record<string, unknown>) => unknown,
  heading: string,
  extraNote?: string
): GenieReply {
  const profile = service.profile(userId);
  const preview = runTool("preview_order", {}) as {
    confirmation_id: string;
    requires_over_2000_confirmation: boolean;
    cart: {
      items: Array<{ dish_id: string; name: string; quantity: number; unit_price?: number; line_total?: number }>;
      total: number;
      delivery_eta_minutes: number | null;
      restaurant?: { name: string; rating?: number } | null;
    };
  };
  state.pendingConfirmationId = preview.confirmation_id;
  state.pendingCartSignature = cartSignature(preview.cart);
  state.highValueApproved = false;
  state.awaitingHighValueApproval = preview.requires_over_2000_confirmation;
  state.awaitingOrderApproval = !preview.requires_over_2000_confirmation;
  const formatted = formatPreviewReply(heading, preview, profile, extraNote);
  return { ...formatted, tool_calls: trace, cart: preview.cart };
}

export async function answerGenie(
  service: TwiggyCommerce = defaultCommerce,
  userId: string,
  text: string,
  onToolCall?: ToolObserver
): Promise<GenieReply> {
  const trace: ToolTrace[] = [];
  const runTool = (name: string, input: Record<string, unknown>) => tool(service, userId, trace, name, input, onToolCall);
  const state = service.getChatState(userId) as GenieState;
  const finish = (reply: GenieReply): GenieReply => {
    service.setChatState(userId, state as Record<string, unknown>);
    return reply;
  };
  const resetAndFinish = (reply: GenieReply): GenieReply => {
    service.setChatState(userId, null);
    return reply;
  };
  const message = text.trim();
  const profile = service.profile(userId);

  // Sync stale conversational approval state if cart was modified externally (UI or API).
  const liveCart = service.viewCart(userId);
  const liveSignature = cartSignature(liveCart);
  if (state.pendingCartSignature && state.pendingCartSignature !== liveSignature) {
    state.pendingConfirmationId = undefined;
    state.pendingCartSignature = undefined;
    state.awaitingOrderApproval = false;
    state.awaitingHighValueApproval = false;
    state.highValueApproved = false;
  }
  if (liveCart.items.length === 0) {
    state.lastDishId = undefined;
    state.lastDishName = undefined;
    state.lastSpiceLevel = undefined;
    state.lastPrice = undefined;
    state.lastEta = undefined;
    state.lastQuantity = undefined;
  }

  // Friendly greeting / help / capabilities response with live profile picks.
  if (isGreetingOrHelp(message)) {
    const picks = service.suggestDishes(userId, "clear").slice(0, 3);
    state.lastOptions = picks.map((item) => ({
      dishId: item.dish_id,
      name: item.name,
      restaurantId: item.restaurant_id,
      restaurantName: item.restaurant_name,
      price: item.price,
      spiceLevel: item.spice_level,
      eta: item.delivery_eta_minutes,
      rating: item.rating
    }));
    const allergyText = profile.allergens.length ? ` (avoiding ${profile.allergens.join(", ")})` : "";
    const picksText = picks.length
      ? `\n\nSafe picks in ${profile.city} right now:\n${picks.map((item, idx) => `${idx + 1}. ${item.name} — ${item.restaurant_name} (₹${item.price})`).join("\n")}\n\nReply with a number to preview, or tell me what you're craving!`
      : "";
    return finish({
      reply: `Hey! I'm Genie — your safety-checked food assistant for ${profile.city}.\nActive profile: ${profile.diet.toUpperCase()}${allergyText}, budget ₹${profile.budget}.\n\nI can search safe menus, handle Hinglish, edit your cart ("make it 3", "less spicy", "cheaper"), repeat your usual, and track or cancel orders. I never place an order without your preview + yes.${picksText}`,
      tool_calls: trace,
      quick_replies: picks.length
        ? ["Option 1", "Something spicy under ₹300", "Show options", "My usual"]
        : ["Something spicy under ₹300", "A light Jain lunch", "My profile"]
    });
  }

  if (isProfileQuestion(message)) {
    const address = profile.address?.label ?? `${profile.city} center (default)`;
    return {
      reply: `Your current food profile:\n• Diet: ${profile.diet.toUpperCase()}\n• City: ${profile.city}\n• Delivery area: ${address}\n• Allergens avoided: ${profile.allergens.length ? profile.allergens.join(", ") : "None set"}\n• Default budget: ₹${profile.budget}\n\nYou can update any of these on the Profile page.`,
      tool_calls: trace,
      quick_replies: ["Show safe options", "My orders", "Something under ₹300"]
    };
  }

  if (isOrderHistoryQuestion(message)) {
    const orders = service.listOrders(userId).slice(0, 5);
    if (!orders.length) {
      return {
        reply: "You haven't placed any orders yet. Tell me what you'd like to eat, and I'll build a safe preview for you!",
        tool_calls: trace,
        quick_replies: ["Show options", "Something spicy under ₹300"]
      };
    }
    const list = orders.map((order, idx) =>
      `${idx + 1}. ${order.restaurant.name} — ₹${order.total} · ${order.status.replaceAll("_", " ")} (${order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")})`
    ).join("\n");
    return {
      reply: `Your recent orders:\n${list}`,
      tool_calls: trace,
      quick_replies: ["Repeat last order", "My usual", "Track order"]
    };
  }

  // Coupons / promo offers support in chat.
  if (/\b(coupons?|offers?|promos?|discounts?)\b/i.test(message) && !/\bapply\b/i.test(message)) {
    const coupons = service.listCoupons();
    const list = coupons.map((c) => `• ${c.code} — ${c.label}`).join("\n");
    return {
      reply: `Available Twiggy promo codes:\n${list}\n\nSay "apply coupon FIRST50" once you have items in your cart, or apply one on the Cart page.`,
      tool_calls: trace,
      quick_replies: coupons.slice(0, 3).map((c) => `Apply coupon ${c.code}`)
    };
  }

  const applyCouponMatch = message.match(/\bapply\s+(?:coupon|code|promo)?\s*([A-Z0-9]{4,16})\b/i);
  if (applyCouponMatch) {
    try {
      const code = applyCouponMatch[1].toUpperCase();
      const updated = service.setCartCheckoutOptions(userId, { coupon_code: code });
      const savings = updated.pricing.discount > 0
        ? `Saved ₹${updated.pricing.discount}.`
        : "Free delivery applied!";
      return {
        reply: `Applied coupon ${code}! ${savings} Estimated grand total: ₹${updated.pricing.grand_total} (including delivery, packaging & GST).`,
        tool_calls: trace,
        cart: updated,
        quick_replies: ["Show cart", "Remove coupon"]
      };
    } catch (error) {
      return {
        reply: error instanceof Error ? error.message : "Could not apply that coupon.",
        tool_calls: trace,
        quick_replies: ["Show offers", "Show cart"]
      };
    }
  }

  if (/\b(remove|clear)\s+coupon\b/i.test(message)) {
    const updated = service.setCartCheckoutOptions(userId, { coupon_code: null });
    return {
      reply: `Coupon removed. Current item total: ₹${updated.subtotal} (grand total ₹${updated.pricing.grand_total}).`,
      tool_calls: trace,
      cart: updated,
      quick_replies: ["Show offers", "Show cart"]
    };
  }

  if (/\b(my favo(?:u)?rites?|saved dishes|favorite dishes)\b/i.test(message)) {
    const safeFavs = service.listFavorites(userId).filter((fav) => fav.safe_for_profile);
    if (!safeFavs.length) {
      return {
        reply: "You don't have any profile-safe saved favorites yet. Tap ♡ on any dish in Browse & Order to save it!",
        tool_calls: trace,
        quick_replies: ["Show options", "My usual"]
      };
    }
    state.lastOptions = safeFavs.slice(0, 5).map((fav) => ({
      dishId: fav.dish_id,
      name: fav.name,
      restaurantId: fav.restaurant_id,
      restaurantName: fav.restaurant_name,
      price: fav.price,
      spiceLevel: fav.spice_level,
      eta: fav.delivery_eta_minutes,
      rating: fav.rating
    }));
    const list = safeFavs.slice(0, 5).map((fav, idx) =>
      `${idx + 1}. ${fav.name} — ₹${fav.price} · ${fav.delivery_eta_minutes} min (${fav.restaurant_name})`
    ).join("\n");
    return finish({
      reply: `Your safe saved favorites:\n${list}\n\nReply with a number to preview one!`,
      tool_calls: trace,
      quick_replies: safeFavs.slice(0, 3).map((_, idx) => `Option ${idx + 1}`)
    });
  }

  const desiredQty = parseSetQuantity(message);
  const isSetQty = desiredQty !== null;
  const isMinusOne = /\b(one less|minus one|ek kam|reduce by one|decrease)\b/i.test(message);
  const isSwap = /\b(swap|replace|switch|less spicy|milder|kam teekha|spicier|more spicy|extra spicy swap|cheaper|sasta|faster|quicker|jaldi)\b/i.test(message);
  const wantsLessSpicy = /\b(less spicy|milder|not spicy|not too spicy|mild|kam teekha)\b/i.test(message);
  const wantsSpicier = /\b(spicier|more spicy|zyada teekha)\b/i.test(message);
  const wantsCheaper = /\b(cheaper|less expensive|lower price|sasta|affordable)\b/i.test(message);
  const wantsFaster = /\b(faster|quicker|quickest|fastest|asap|jaldi)\b/i.test(message);
  const wantsTopRated = /\b(best|top rated|highest rated|top)\b/i.test(message);
  const isOneMore = /\b(ek aur kar do|ek aur|one more|another one|add one more)\b/i.test(message);
  const repeatLastOrder = /\b(repeat last order|repeat my last order|last order again|same as last order)\b/i.test(message);
  const usualOrder = /\b(my usual|usual order|usual from)\b/i.test(message);
  const isEditing = isSetQty || isMinusOne || isSwap || isOneMore;

  if (/^(clear|empty)\s+(my\s+)?cart\b/i.test(message)) {
    const cleared = runTool("clear_cart", {});
    return resetAndFinish({
      reply: "Your cart is cleared. Tell me what you'd like to order next!",
      tool_calls: trace,
      cart: cleared,
      quick_replies: ["Show options", "Something spicy under ₹300", "My usual"]
    });
  }

  if (/^(show|view|check)\s+(my\s+)?cart\b|^what'?s in my cart\b/i.test(message)) {
    const cart = runTool("view_cart", {}) as { items: Array<{ name: string; quantity: number; line_total: number }>; total: number; delivery_eta_minutes: number | null };
    if (!cart.items.length) {
      return {
        reply: "Your cart is empty right now. What are you craving?",
        tool_calls: trace,
        cart,
        quick_replies: ["Show options", "Something spicy under ₹300", "My usual"]
      };
    }
    const summary = cart.items.map((item) => `• ${item.quantity} × ${item.name} — ₹${item.line_total}`).join("\n");
    return {
      reply: `Your cart right now:\n${summary}\n\nTotal: ₹${cart.total} · ETA: ~${cart.delivery_eta_minutes ?? "—"} min.`,
      tool_calls: trace,
      cart,
      quick_replies: ["Clear cart", "Make it 2", "Something less spicy"]
    };
  }

  // Handle selecting a numbered option from the last shown list / alternatives.
  const optionIndex = parseOptionChoice(message);
  if (optionIndex !== null && state.lastOptions && state.lastOptions[optionIndex] && !state.awaitingHighValueApproval && !state.awaitingOrderApproval) {
    const chosen = state.lastOptions[optionIndex];
    try {
      const currentCart = runTool("view_cart", {}) as { items: Array<{ dish_id: string }> };
      for (const item of currentCart.items) runTool("remove_from_cart", { dish_id: item.dish_id });
      runTool("add_to_cart", { dish_id: chosen.dishId, quantity: 1 });
      state.lastDishId = chosen.dishId;
      state.lastDishName = chosen.name;
      state.lastPrice = chosen.price;
      state.lastSpiceLevel = chosen.spiceLevel;
      state.lastEta = chosen.eta;
      state.lastQuantity = 1;
      state.lastOptions = undefined;
      return finish(previewCartAndRespond(service, userId, state, trace, runTool, `Cart preview (selected option ${optionIndex + 1}):`));
    } catch (error) {
      return {
        reply: `${error instanceof Error ? error.message : "Could not add that option."} Want to try another pick?`,
        tool_calls: trace,
        quick_replies: ["Show options", "My profile"]
      };
    }
  }

  if (state.awaitingHighValueApproval) {
    if (isNo(message)) {
      state.awaitingHighValueApproval = false;
      state.highValueApproved = false;
      state.pendingConfirmationId = undefined;
      state.pendingCartSignature = undefined;
      return finish({
        reply: "No order placed. Your cart is still available if you want to revise it.",
        tool_calls: trace,
        quick_replies: ["Show cart", "Something cheaper", "Clear cart"]
      });
    }
    if (!isYes(message) && !isEditing) {
      return finish({
        reply: "Please reply yes to explicitly approve this cart over ₹2,000, or no to cancel.",
        tool_calls: trace,
        quick_replies: ["Yes, I approve the amount", "No, cancel"]
      });
    }
    if (isYes(message)) {
      state.awaitingHighValueApproval = false;
      state.highValueApproved = true;
      state.awaitingOrderApproval = true;
      const cart = runTool("view_cart", {}) as { total: number };
      return finish({
        reply: `Thanks. Your cart is over ₹2,000. Please review the cart preview and reply yes once more to place the ₹${cart.total} order.`,
        tool_calls: trace,
        cart,
        quick_replies: ["Yes, place order", "No, cancel"]
      });
    }
    state.awaitingHighValueApproval = false;
    state.highValueApproved = false;
    state.awaitingOrderApproval = false;
    state.pendingConfirmationId = undefined;
    state.pendingCartSignature = undefined;
  }

  if (state.awaitingOrderApproval && state.pendingConfirmationId && !isEditing) {
    if (isNo(message)) {
      state.awaitingOrderApproval = false;
      state.highValueApproved = false;
      state.pendingConfirmationId = undefined;
      state.pendingCartSignature = undefined;
      return finish({
        reply: "No order placed. Your cart is still available if you want to revise it.",
        tool_calls: trace,
        quick_replies: ["Show cart", "Make it 2", "Clear cart"]
      });
    }
    if (!isYes(message)) {
      return finish({
        reply: "Please reply yes to place the order, or no to leave it in your cart.",
        tool_calls: trace,
        quick_replies: ["Yes, place order", "No, keep in cart", "Make it 2"]
      });
    }
    try {
      const order = runTool("place_order", {
        confirmation_id: state.pendingConfirmationId,
        ...(state.highValueApproved ? { confirm_high_value: true } : {})
      }) as { order_id: string; status: string; total: number; restaurant: { name: string }; delivery_address: { label: string } };
      return resetAndFinish({
        reply: `Order placed! Order ${order.order_id} from ${order.restaurant.name} (₹${order.total}) is ${order.status.toLowerCase()}.\nDelivering to: ${order.delivery_address.label}. I'll push live updates right here.`,
        tool_calls: trace,
        order,
        quick_replies: ["Track order", "Cancel order", "My orders"]
      });
    } catch (error) {
      state.awaitingOrderApproval = false;
      state.highValueApproved = false;
      state.pendingConfirmationId = undefined;
      state.pendingCartSignature = undefined;
      return finish({
        reply: `${error instanceof Error ? error.message : "Could not place the order."} Please review the cart again.`,
        tool_calls: trace,
        quick_replies: ["Show cart", "Show options"]
      });
    }
  }

  if (state.awaitingOrderApproval && isEditing) {
    state.awaitingOrderApproval = false;
    state.highValueApproved = false;
    state.pendingConfirmationId = undefined;
    state.pendingCartSignature = undefined;
  }

  // Handle "one less" / decrement directly on the active cart.
  if (isMinusOne) {
    if (!state.lastDishId) {
      return {
        reply: "Your cart doesn't have a dish to reduce yet. What would you like to order?",
        tool_calls: trace,
        quick_replies: ["Show options", "Something spicy under ₹300"]
      };
    }
    const line = liveCart.items.find((item) => item.dish_id === state.lastDishId);
    if (!line || line.quantity <= 1) {
      runTool("remove_from_cart", { dish_id: state.lastDishId });
      state.lastDishId = undefined;
      state.lastQuantity = undefined;
      return finish({
        reply: "Removed that item — your cart is now empty. Want to pick something else?",
        tool_calls: trace,
        quick_replies: ["Show options", "My usual"]
      });
    }
    const updatedQty = line.quantity - 1;
    runTool("remove_from_cart", { dish_id: state.lastDishId });
    runTool("add_to_cart", { dish_id: state.lastDishId, quantity: updatedQty });
    state.lastQuantity = updatedQty;
    return finish(previewCartAndRespond(service, userId, state, trace, runTool, `Cart preview (updated to ${updatedQty}):`));
  }

  if (isEditing && !state.lastDishId) {
    return {
      reply: "What dish would you like me to change? Tell me what you want to order first.",
      tool_calls: trace,
      quick_replies: ["Something spicy under ₹300", "Chicken biryani for two", "Show options"]
    };
  }

  if (/^(track|where is|status of|cancel)\b/i.test(message)) {
    try {
      if (/^cancel\b/i.test(message)) {
        const explicitId = message.match(/ord_[\w-]+/)?.[0];
        const targetId = explicitId ?? (runTool("track_order", {}) as { order_id: string }).order_id;
        const order = runTool("cancel_order", { order_id: targetId }) as { status: string; order_id: string };
        return {
          reply: `Order ${order.order_id} is now ${order.status.toLowerCase()}.`,
          tool_calls: trace,
          order,
          quick_replies: ["My orders", "Repeat last order", "Show options"]
        };
      }
      const order = runTool("track_order", {}) as { status: string; order_id: string; restaurant: { name: string }; total: number };
      return {
        reply: `Your order ${order.order_id} from ${order.restaurant.name} (₹${order.total}) is currently ${order.status.toLowerCase()}.`,
        tool_calls: trace,
        order,
        quick_replies: order.status === "PLACED" || order.status === "ACCEPTED"
          ? ["Cancel order", "My orders"]
          : ["My orders", "Repeat last order"]
      };
    } catch (error) {
      return {
        reply: error instanceof Error ? error.message : "I could not find an order.",
        tool_calls: trace,
        quick_replies: ["Show options", "My orders"]
      };
    }
  }

  const restaurantName = requestedRestaurant(message);

  if (repeatLastOrder || usualOrder) {
    try {
      const preference = service.preferenceOrder(userId, repeatLastOrder, restaurantName);
      if (!preference) {
        return {
          reply: restaurantName
            ? `I don't have a past order from ${restaurantName} yet. Tell me what you'd like to try there!`
            : repeatLastOrder
              ? "I don't have a previous order to repeat yet. Tell me what you'd like, and I'll save your usual after your first order."
              : "I don't know your usual yet. Place an order first, and I'll remember your most-ordered dish.",
          tool_calls: trace,
          quick_replies: ["Show options", "Something spicy under ₹300"]
        };
      }
      const currentCart = runTool("view_cart", {}) as { items: Array<{ dish_id: string }> };
      for (const item of currentCart.items) runTool("remove_from_cart", { dish_id: item.dish_id });
      for (const item of preference.items) {
        runTool("add_to_cart", { dish_id: item.dishId, quantity: item.quantity });
      }
      const firstItem = preference.items[0];
      const firstDish = service.getMenu(userId, preference.restaurantId).items.find((item) => item.id === firstItem.dishId);
      state.lastDishId = firstItem.dishId;
      state.lastDishName = firstDish?.name;
      state.lastSpiceLevel = firstDish?.spice_level;
      state.lastPrice = firstDish?.price;
      state.lastQuantity = firstItem.quantity;
      const heading = repeatLastOrder ? "Here's your last order (cart preview):" : "Here's your usual (cart preview):";
      return finish(previewCartAndRespond(service, userId, state, trace, runTool, heading));
    } catch (error) {
      return {
        reply: `${error instanceof Error ? error.message : "I couldn't safely prepare that saved order."} Your cart was not ordered.`,
        tool_calls: trace,
        quick_replies: ["Show options", "My profile"]
      };
    }
  }

  // Weather-aware suggestion request without specific dish.
  const weather = detectWeather(message);
  if (weather && !requestedFood(message).length && !isEditing) {
    const picks = service.suggestDishes(userId, weather);
    if (picks.length) {
      state.lastOptions = picks.map((item) => ({
        dishId: item.dish_id,
        name: item.name,
        restaurantId: item.restaurant_id,
        restaurantName: item.restaurant_name,
        price: item.price,
        spiceLevel: item.spice_level,
        eta: item.delivery_eta_minutes,
        rating: item.rating
      }));
      const list = picks.map((item, idx) => `${idx + 1}. ${item.name} — ${item.restaurant_name} (₹${item.price})`).join("\n");
      return finish({
        reply: `Great picks for ${weather} weather in ${profile.city} (safe for ${profile.diet.toUpperCase()}):\n${list}\n\nReply with a number to preview one!`,
        tool_calls: trace,
        quick_replies: picks.slice(0, 3).map((_, idx) => `Option ${idx + 1}`)
      });
    }
  }

  const etaMatch = message.match(/(?:arrive|delivery|delivered|in)\s*(?:within\s*)?(\d{1,3})\s*(?:minutes|min)\b/i);
  const filters: RestaurantFilters = {
    city: profile.city,
    max_price: priceLimit(message) ?? profile.budget,
    veg: /\b(veg|veggie|veggies|vegetarian)\b/i.test(message) || undefined,
    min_spice_level: isSwap || wantsLessSpicy ? 1
      : /\b(very spicy|extra spicy|super spicy)\b/i.test(message) ? 4
      : /\b(spicy|hot|teekha)\b/i.test(message) ? 3 : undefined,
    max_eta_minutes: etaMatch ? Number(etaMatch[1]) : undefined,
    exclude_allergens: requestedAllergens(message)
  };
  if ((isSetQty || isOneMore) && state.lastDishName) {
    filters.query = state.lastDishName;
  } else if (restaurantName && !isSwap) {
    filters.query = restaurantName;
  }

  const food = isSwap ? [] : requestedFood(message);
  const cuisine = supportedCuisines.find((candidate) => new RegExp(`\\b${escapeRegex(candidate)}\\b`, "i").test(message));
  if (cuisine) filters.cuisine = cuisine.replace(/\b\w/g, (letter) => letter.toUpperCase());

  const browsing = isBrowseRequest(message);
  const intentIsVague = !food.length && !isEditing && !cuisine && !restaurantName && !browsing &&
    !/\b(light|lunch|dinner|breakfast|spicy|veg|veggie|veggies|vegetarian|jain|vegan|nonveg|non-veg|dessert|something|food|kuch|recommend)\b/i.test(message);
  const isTooVague = /^(something nice|anything|food|something|make it two|order something)$/i.test(message) && !isSetQty;
  if (isTooVague || intentIsVague) {
    return {
      reply: "What are you in the mood for? You can name a dish or cuisine, add a budget or delivery-time limit, or ask me to \"show options\" to browse safe picks.",
      tool_calls: trace,
      quick_replies: ["Show options", "Something spicy under ₹300", "A light Jain lunch", "Chicken biryani for two"]
    };
  }

  const currentCart = runTool("view_cart", {}) as {
    items: Array<{ dish_id: string; restaurant_id: string; quantity: number }>;
  };
  const editingExisting = isEditing || /\b(add|more)\b/i.test(message);

  const restaurantsResult = runTool("search_restaurants", filters) as {
    restaurants: Array<{ id: string; name: string; rating: number; delivery_eta_minutes: number }>;
  };

  const currentRestaurantId = currentCart.items[0]?.restaurant_id;
  const orderedRestaurants = isSwap && currentRestaurantId
    ? [
      ...restaurantsResult.restaurants.filter((restaurant) => restaurant.id === currentRestaurantId),
      ...restaurantsResult.restaurants.filter((restaurant) => restaurant.id !== currentRestaurantId)
    ]
    : restaurantsResult.restaurants;

  const scanLimit = restaurantName ? 5 : food.length > 0 ? 15 : 10;
  const candidates: Array<{ dish: Dish; eta: number; score: number; restaurantName: string; restaurantRating: number; sameRestaurant: boolean }> = [];
  for (const restaurant of orderedRestaurants.slice(0, scanLimit)) {
    const menu = runTool("get_menu", {
      restaurant_id: restaurant.id,
      exclude_allergens: filters.exclude_allergens
    }) as { items: Array<Dish & { delivery_eta_minutes: number }> };
    for (const dish of menu.items) {
      if (dish.price > filters.max_price!) continue;
      if (filters.min_spice_level && dish.spice_level < filters.min_spice_level) continue;
      if (filters.max_eta_minutes && dish.delivery_eta_minutes > filters.max_eta_minutes) continue;
      if ((isSetQty || isOneMore) && dish.id !== state.lastDishId) continue;
      if (isSwap && dish.id === state.lastDishId) continue;
      if (wantsLessSpicy && !isSwap && dish.spice_level > 2) continue;
      if (wantsCheaper && state.lastPrice !== undefined && dish.price >= state.lastPrice) continue;
      if (wantsFaster && state.lastEta !== undefined && dish.delivery_eta_minutes >= state.lastEta) continue;
      const score = specificityScore(dish, food);
      if (score > 0) {
        candidates.push({
          dish,
          eta: dish.delivery_eta_minutes,
          score,
          restaurantName: restaurant.name,
          restaurantRating: restaurant.rating,
          sameRestaurant: Boolean(currentRestaurantId && restaurant.id === currentRestaurantId)
        });
      }
    }
  }

  const requestedSpecificFood = food.length > 0;
  const matching = candidates
    .filter((candidate) => !requestedSpecificFood || candidate.score >= food.length + 2)
    .sort((a, b) => {
      if (isSwap) {
        const restCmp = Number(b.sameRestaurant) - Number(a.sameRestaurant);
        if (restCmp !== 0) return restCmp;
      }
      if (wantsCheaper) return a.dish.price - b.dish.price || b.dish.rating - a.dish.rating;
      if (wantsFaster) return a.eta - b.eta || b.dish.rating - a.dish.rating;
      if (wantsTopRated) return b.dish.rating - a.dish.rating || b.restaurantRating - a.restaurantRating;
      return b.score - a.score || b.dish.rating - a.dish.rating || b.restaurantRating - a.restaurantRating;
    });

  if (!matching.length) {
    const requested = food.join(" ");
    const altHint = buildAlternatives(service, userId, state, filters.max_price, filters.exclude_allergens);
    const reason = requestedSpecificFood
      ? `I couldn't find a verified ${requested} option in ${profile.city} that satisfies your ${profile.diet.toUpperCase()} diet, allergen, budget (₹${filters.max_price}), and delivery limits. I haven't added anything.`
      : wantsCheaper
        ? "I couldn't find a cheaper safe dish matching those filters. Your cart wasn't changed."
        : wantsFaster
          ? "I couldn't find a faster safe dish matching those filters. Your cart wasn't changed."
          : "I couldn't find a dish that meets all your safety and delivery constraints.";
    return finish({
      reply: `${reason} ${altHint}`,
      tool_calls: trace,
      quick_replies: state.lastOptions?.slice(0, 3).map((_, idx) => `Option ${idx + 1}`)
    });
  }

  // If the user explicitly asked to browse/show options, list top 4 without touching the cart.
  if (browsing) {
    const top = matching.slice(0, 4);
    state.lastOptions = top.map((c) => ({
      dishId: c.dish.id,
      name: c.dish.name,
      restaurantId: c.dish.restaurant_id,
      restaurantName: c.restaurantName,
      price: c.dish.price,
      spiceLevel: c.dish.spice_level,
      eta: c.eta,
      rating: c.dish.rating
    }));
    const list = top.map((c, idx) =>
      `${idx + 1}. ${c.dish.name} — ₹${c.dish.price} · ${c.eta} min · ★${c.dish.rating} · Spice ${c.dish.spice_level}/5 (${c.restaurantName})`
    ).join("\n");
    return finish({
      reply: `Here are ${top.length} verified safe options in ${profile.city}:\n${list}\n\nReply with a number (e.g. "1") to preview it in your cart!`,
      tool_calls: trace,
      quick_replies: top.slice(0, 3).map((_, idx) => `Option ${idx + 1}`)
    });
  }

  let selectedCandidate = matching[0];
  if (isSwap && state.lastDishId && wantsLessSpicy && state.lastSpiceLevel !== undefined) {
    const sameRestLessSpicy = matching.filter((candidate) => candidate.sameRestaurant && candidate.dish.spice_level < state.lastSpiceLevel!);
    const anyLessSpicy = matching.filter((candidate) => candidate.dish.spice_level < state.lastSpiceLevel!);
    const canSwitchRestaurant = currentCart.items.length <= 1;
    const picked = sameRestLessSpicy[0] ?? (canSwitchRestaurant ? anyLessSpicy[0] : undefined);
    if (!picked) {
      return {
        reply: "I couldn't find a less-spicy safe replacement. Your cart has not been changed.",
        tool_calls: trace,
        quick_replies: ["Something cheaper", "Show options"]
      };
    }
    selectedCandidate = picked;
  } else if (isSwap && state.lastDishId && wantsSpicier && state.lastSpiceLevel !== undefined) {
    const sameRestSpicier = matching.filter((candidate) => candidate.sameRestaurant && candidate.dish.spice_level > state.lastSpiceLevel!);
    const anySpicier = matching.filter((candidate) => candidate.dish.spice_level > state.lastSpiceLevel!);
    const canSwitchRestaurant = currentCart.items.length <= 1;
    const picked = sameRestSpicier[0] ?? (canSwitchRestaurant ? anySpicier[0] : undefined);
    if (!picked) {
      return {
        reply: "I couldn't find a spicier safe replacement. Your cart has not been changed.",
        tool_calls: trace,
        quick_replies: ["Something cheaper", "Show options"]
      };
    }
    selectedCandidate = picked;
  } else if (isSwap && currentCart.items.length > 1) {
    const sameRest = matching.find((candidate) => candidate.sameRestaurant);
    if (!sameRest) {
      return {
        reply: "I couldn't find a safe replacement at the same restaurant. Your cart has not been changed.",
        tool_calls: trace,
        quick_replies: ["Clear cart", "Show options"]
      };
    }
    selectedCandidate = sameRest;
  }

  const selected = selectedCandidate.dish;
  const quantity = isSetQty ? desiredQty! : isOneMore ? 1 : quantityFor(message);
  const removedForRollback: Array<{ dish_id: string; quantity: number }> = [];
  try {
    if (!editingExisting && currentCart.items.length) {
      for (const item of currentCart.items) {
        removedForRollback.push({ dish_id: item.dish_id, quantity: item.quantity });
        runTool("remove_from_cart", { dish_id: item.dish_id });
      }
    } else if (isSetQty || isSwap) {
      const previousLine = currentCart.items.find((item) => item.dish_id === state.lastDishId);
      if (previousLine) {
        removedForRollback.push({ dish_id: previousLine.dish_id, quantity: previousLine.quantity });
        runTool("remove_from_cart", { dish_id: state.lastDishId! });
      }
    }

    runTool("add_to_cart", {
      dish_id: selected.id,
      quantity,
      exclude_allergens: filters.exclude_allergens
    });
    state.lastDishId = selected.id;
    state.lastDishName = selected.name;
    state.lastSpiceLevel = selected.spice_level;
    state.lastPrice = selected.price;
    state.lastEta = selectedCandidate.eta;
    state.lastQuantity = isOneMore ? (state.lastQuantity ?? 0) + quantity : quantity;
    state.lastOptions = undefined;

    const noteParts: string[] = [];
    if (isSwap && wantsLessSpicy) noteParts.push(`Swapped to a milder option (spice ${selected.spice_level}/5).`);
    else if (isSwap && wantsSpicier) noteParts.push(`Swapped to a spicier option (spice ${selected.spice_level}/5).`);
    else if (isSwap && wantsCheaper) noteParts.push("Swapped to a more affordable option.");
    else if (isSwap && wantsFaster) noteParts.push("Swapped to a faster delivery option.");
    else noteParts.push(`Spice level: ${selected.spice_level}/5 · Rating: ★ ${selected.rating}`);

    return finish(previewCartAndRespond(service, userId, state, trace, runTool, "Cart preview:", noteParts.join(" ")));
  } catch (error) {
    for (const line of removedForRollback) {
      try {
        service.addToCart(userId, line.dish_id, line.quantity);
      } catch {
        // Best-effort rollback; preserve original error message.
      }
    }
    return {
      reply: error instanceof Error ? error.message : "I couldn't update your cart safely.",
      tool_calls: trace,
      quick_replies: ["Show cart", "Show options"]
    };
  }
}
