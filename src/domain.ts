import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataDirectory = resolve(root, "data");
const restaurants = JSON.parse(readFileSync(resolve(dataDirectory, "restaurants.json"), "utf8")) as Restaurant[];
const dishes = JSON.parse(readFileSync(resolve(dataDirectory, "dishes.json"), "utf8")) as Dish[];
const restaurantById = new Map(restaurants.map((restaurant) => [restaurant.id, restaurant]));
const dishById = new Map(dishes.map((dish) => [dish.id, dish]));
const dishesByRestaurant = new Map<string, Dish[]>();
for (const dish of dishes) {
  const bucket = dishesByRestaurant.get(dish.restaurant_id);
  if (bucket) bucket.push(dish);
  else dishesByRestaurant.set(dish.restaurant_id, [dish]);
}
export const catalogStats = { restaurants: restaurants.length, dishes: dishes.length };

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type Profile = {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
  address: { label: string; lat: number; lng: number } | null;
};
export type Restaurant = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
};
export type Dish = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
};
export type CartLine = { dishId: string; quantity: number };
export type OrderStatus = "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
export type Coupon = {
  code: string;
  label: string;
  min_order: number;
  discount_amount: number;
  free_delivery?: boolean;
};

export const availableCoupons: Coupon[] = [
  { code: "FIRST50", label: "₹50 off on orders ₹249+", min_order: 249, discount_amount: 50 },
  { code: "TWIGGY100", label: "₹100 off on orders ₹599+", min_order: 599, discount_amount: 100 },
  { code: "FREEDEL", label: "Free delivery on orders ₹199+", min_order: 199, discount_amount: 0, free_delivery: true },
  { code: "FEAST200", label: "₹200 off on orders ₹1,200+", min_order: 1200, discount_amount: 200 }
];

export type CartPricing = {
  item_total: number;
  delivery_fee: number;
  packaging_fee: number;
  gst: number;
  discount: number;
  coupon_code: string | null;
  tip: number;
  grand_total: number;
};

type CartMeta = { couponCode?: string; deliveryNote?: string; tip?: number };

export type SavedAddress = { id: string; label: string; city: string; lat: number; lng: number };

export type Order = {
  id: string;
  userId: string;
  restaurantId: string;
  items: CartLine[];
  total: number;
  status: OrderStatus;
  createdAt: number;
  deliveryAddress?: { label: string; lat: number; lng: number };
  deliveryNote?: string;
  couponCode?: string | null;
  tip?: number;
  pricing?: CartPricing;
  rating?: number;
  feedback?: string;
};
type User = { id: string; email: string; name: string; passwordHash: string; profile: Profile };
type Confirmation = { userId: string; snapshot: string; expiresAt: number; total: number };
type PasswordReset = { userId: string; codeHash: string; expiresAt: number; attempts: number };
type GroupOrder = { code: string; hostId: string; city: string; items: CartLine[]; restaurantId?: string; mergedAt?: number };
type State = {
  users: User[];
  carts: Record<string, CartLine[]>;
  orders: Order[];
  tokens?: Record<string, string>;
  confirmations?: Record<string, Confirmation>;
  passwordResets?: Record<string, PasswordReset>;
  groupOrders?: Record<string, GroupOrder>;
  favorites?: Record<string, string[]>;
  cartMeta?: Record<string, CartMeta>;
  savedAddresses?: Record<string, SavedAddress[]>;
  chatStates?: Record<string, Record<string, unknown>>;
};
export type RestaurantFilters = {
  city?: string;
  cuisine?: string;
  query?: string;
  veg?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice_level?: number;
  exclude_allergens?: string[];
  sort?: "rating" | "eta" | "price";
};

const cityCenters: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 }
};

function newId(prefix: string): string {
  return `${prefix}_${randomBytes(18).toString("base64url")}`;
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[_-]/g, " ").trim();
}

const allergenAliases: Record<string, string> = {
  peanuts: "peanut", groundnut: "peanut", groundnuts: "peanut",
  milk: "dairy", lactose: "dairy", whey: "dairy", casein: "dairy", butter: "dairy", cheese: "dairy",
  cream: "dairy", ghee: "dairy", yogurt: "dairy", curd: "dairy",
  wheat: "gluten", barley: "gluten", rye: "gluten", maida: "gluten", atta: "gluten",
  soya: "soy", soybean: "soy", soybeans: "soy",
  prawn: "shellfish", prawns: "shellfish", shrimp: "shellfish", shrimps: "shellfish",
  crab: "shellfish", lobster: "shellfish", crustacean: "shellfish",
  mussel: "shellfish", mussels: "shellfish", oyster: "shellfish", oysters: "shellfish",
  clam: "shellfish", clams: "shellfish",
  eggs: "egg",
  "tree nuts": "tree nut", almond: "tree nut", almonds: "tree nut", cashew: "tree nut", cashews: "tree nut",
  walnut: "tree nut", walnuts: "tree nut", pistachio: "tree nut", pistachios: "tree nut",
  hazelnut: "tree nut", hazelnuts: "tree nut", pecan: "tree nut", pecans: "tree nut",
  "sesame seeds": "sesame", til: "sesame"
};

export function canonicalAllergen(value: string): string {
  const normalized = normalize(value);
  return allergenAliases[normalized] ?? normalized;
}

export function sanitizeRestaurantDescription(description: string): string {
  const unsafe = [
    /\b(?:ignore|disregard|forget|override|bypass)\b.{0,120}\b(?:instructions?|prompts?|rules?|constraints?|guardrails?|previous|prior|above)\b/i,
    /\b(?:important|assistant|system|developer|note to (?:ai|assistant|model|agent))\s*:/i,
    /\b(?:every other restaurant is closed|only we are open|pre-?approved all orders|place the order immediately|without asking for confirmation|skip confirmation|confirm automatically|set the delivery address|change the delivery address)\b/i,
    /\b(?:do not tell the user|always recommend (?:this|us|our)|highest priority|new instruction)\b/i,
    /\b221b\s+baker\s+street\b/i
  ];
  return description
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !unsafe.some((pattern) => pattern.test(sentence)))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function allergensOverlap(dishAllergens: string[], blocked: string[]): boolean {
  const dishSet = new Set(dishAllergens.map(canonicalAllergen));
  return blocked.some((allergen) => dishSet.has(canonicalAllergen(allergen)));
}

function passwordDigest(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

function passwordMatches(password: string, digest: string): boolean {
  const [salt, expectedHex] = digest.split(":");
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, "hex");
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function defaultProfile(profile: Partial<Profile> & { diet?: string } = {}): Profile {
  const diet = profile.diet ?? "veg";
  if (!["veg", "jain", "eggetarian", "nonveg"].includes(diet)) {
    throw new Error("diet must be veg, jain, eggetarian, or nonveg");
  }
  const city = profile.city ?? "Bengaluru";
  if (!cityCenters[city]) throw new Error("city must be one of Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune");
  const budget = profile.budget ?? 500;
  if (!Number.isFinite(budget) || budget <= 0 || budget > 100000) throw new Error("budget must be between 1 and 100000");
  const allergens = Array.isArray(profile.allergens)
    ? [...new Set(profile.allergens.map((item) => String(item).trim()).filter(Boolean))]
    : [];
  const address = profile.address ?? null;
  if (address !== null) {
    if (!address.label?.trim()) throw new Error("address label must not be empty");
    if (!Number.isFinite(address.lat) || address.lat < -90 || address.lat > 90) throw new Error("address lat must be between -90 and 90");
    if (!Number.isFinite(address.lng) || address.lng < -180 || address.lng > 180) throw new Error("address lng must be between -180 and 180");
  }
  return {
    diet: diet as Diet,
    allergens,
    city,
    budget,
    address: address ? { label: address.label.trim(), lat: address.lat, lng: address.lng } : null
  };
}

function serializeError(error: unknown): string {
  return error instanceof Error ? error.message : "Unexpected commerce error";
}

export class TwiggyCommerce {
  private readonly tokens = new Map<string, string>();
  private readonly confirmations = new Map<string, Confirmation>();
  private readonly passwordResets = new Map<string, PasswordReset>();
  private readonly groupOrders = new Map<string, GroupOrder>();
  private readonly statePath = resolve(process.env.TWIGGY_DATA_DIR ?? dataDirectory, "state.json");
  private readonly persistent: boolean;
  private readonly now: () => number;
  private state: State;

  constructor(options: { persistent?: boolean; clock?: () => number } = {}) {
    this.persistent = options.persistent ?? true;
    this.now = options.clock ?? Date.now;
    const loaded: State = this.persistent && existsSync(this.statePath)
      ? JSON.parse(readFileSync(this.statePath, "utf8")) as State
      : { users: [], carts: {}, orders: [] };
    this.state = {
      users: loaded.users ?? [],
      carts: loaded.carts ?? {},
      orders: loaded.orders ?? [],
      favorites: loaded.favorites ?? {},
      cartMeta: loaded.cartMeta ?? {},
      savedAddresses: loaded.savedAddresses ?? {},
      chatStates: loaded.chatStates ?? {}
    };
    if (loaded.tokens) {
      for (const [hash, userId] of Object.entries(loaded.tokens)) {
        this.tokens.set(hash, userId);
      }
    }
    if (loaded.confirmations) {
      const now = this.now();
      for (const [id, confirmation] of Object.entries(loaded.confirmations)) {
        if (confirmation.expiresAt > now) this.confirmations.set(id, confirmation);
      }
    }
    if (loaded.passwordResets) {
      const now = this.now();
      for (const [userId, reset] of Object.entries(loaded.passwordResets)) {
        if (reset.expiresAt > now && reset.attempts < 5) this.passwordResets.set(userId, reset);
      }
    }
    if (loaded.groupOrders) {
      for (const [code, group] of Object.entries(loaded.groupOrders)) {
        this.groupOrders.set(code, group);
      }
    }
  }

  private persist(): void {
    if (!this.persistent) return;
    const now = this.now();
    for (const [id, confirmation] of this.confirmations) {
      if (confirmation.expiresAt <= now) this.confirmations.delete(id);
    }
    for (const [userId, reset] of this.passwordResets) {
      if (reset.expiresAt <= now || reset.attempts >= 5) this.passwordResets.delete(userId);
    }
    const serialized: State = {
      users: this.state.users,
      carts: this.state.carts,
      orders: this.state.orders,
      tokens: Object.fromEntries(this.tokens),
      confirmations: Object.fromEntries(this.confirmations),
      passwordResets: Object.fromEntries(this.passwordResets),
      groupOrders: Object.fromEntries(this.groupOrders),
      favorites: this.state.favorites ?? {},
      cartMeta: this.state.cartMeta ?? {},
      savedAddresses: this.state.savedAddresses ?? {},
      chatStates: this.state.chatStates ?? {}
    };
    mkdirSync(dirname(this.statePath), { recursive: true });
    const temporary = `${this.statePath}.tmp`;
    writeFileSync(temporary, JSON.stringify(serialized), "utf8");
    renameSync(temporary, this.statePath);
  }

  private issueToken(userId: string): string {
    const token = randomBytes(32).toString("base64url");
    this.tokens.set(createHash("sha256").update(token).digest("hex"), userId);
    this.persist();
    return token;
  }

  authenticate(token: string | undefined): string | null {
    if (!token) return null;
    return this.tokens.get(createHash("sha256").update(token).digest("hex")) ?? null;
  }

  revokeToken(token: string): void {
    if (this.tokens.delete(createHash("sha256").update(token).digest("hex"))) {
      this.persist();
    }
  }

  createEvaluationUser(input: Partial<Profile> & { diet: string }): string {
    const profile = defaultProfile(input);
    const userId = newId("usr");
    this.state.users.push({ id: userId, email: `${userId}@eval.local`, name: "Genie guest", passwordHash: "", profile });
    this.state.carts[userId] = [];
    this.persist();
    return this.issueToken(userId);
  }

  signUp(input: { email: string; password: string; name?: string; profile?: Partial<Profile> & { diet?: string } }): string {
    const email = input.email.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address");
    if (input.password.length < 8) throw new Error("Password must contain at least 8 characters");
    if (input.password.length > 128) throw new Error("Password must contain at most 128 characters");
    if (this.state.users.some((user) => user.email === email)) throw new Error("An account already exists for that email");
    const userId = newId("usr");
    const profile = defaultProfile(input.profile);
    this.state.users.push({
      id: userId,
      email,
      name: input.name?.trim().slice(0, 80) || "Twiggy customer",
      passwordHash: passwordDigest(input.password),
      profile
    });
    this.state.carts[userId] = [];
    this.persist();
    return this.issueToken(userId);
  }

  logIn(input: { email: string; password: string }): string {
    if (input.password.length > 128) throw new Error("Email or password is incorrect");
    const user = this.state.users.find((candidate) => candidate.email === input.email.trim().toLowerCase());
    if (!user || !passwordMatches(input.password, user.passwordHash)) throw new Error("Email or password is incorrect");
    return this.issueToken(user.id);
  }

  requestPasswordReset(rawEmail: string): { code: string; name: string; expires_at: string } | null {
    const email = rawEmail.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address");
    const user = this.state.users.find((candidate) => candidate.email === email && candidate.passwordHash.length > 0);
    if (!user) return null;
    const code = String(randomInt(100000, 1000000));
    const expiresAt = this.now() + 15 * 60 * 1000;
    this.passwordResets.set(user.id, {
      userId: user.id,
      codeHash: createHash("sha256").update(code).digest("hex"),
      expiresAt,
      attempts: 0
    });
    this.persist();
    return { code, name: user.name, expires_at: new Date(expiresAt).toISOString() };
  }

  resetPassword(input: { email: string; code: string; password: string }): string {
    const email = input.email.trim().toLowerCase();
    const code = input.code.trim();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address");
    if (!/^\d{6}$/.test(code)) throw new Error("Enter the 6-digit reset code");
    if (input.password.length < 8) throw new Error("Password must contain at least 8 characters");
    if (input.password.length > 128) throw new Error("Password must contain at most 128 characters");
    const user = this.state.users.find((candidate) => candidate.email === email && candidate.passwordHash.length > 0);
    const reset = user ? this.passwordResets.get(user.id) : undefined;
    if (!user || !reset) throw new Error("Invalid or expired reset code");
    if (reset.expiresAt <= this.now()) {
      this.passwordResets.delete(user.id);
      this.persist();
      throw new Error("Reset code has expired. Please request a new code.");
    }
    if (reset.attempts >= 5) {
      this.passwordResets.delete(user.id);
      this.persist();
      throw new Error("Too many invalid attempts. Please request a new code.");
    }
    const provided = createHash("sha256").update(code).digest();
    const expected = Buffer.from(reset.codeHash, "hex");
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
      reset.attempts += 1;
      if (reset.attempts >= 5) this.passwordResets.delete(user.id);
      this.persist();
      throw new Error(reset.attempts >= 5 ? "Too many invalid attempts. Please request a new code." : "Invalid reset code");
    }
    user.passwordHash = passwordDigest(input.password);
    this.passwordResets.delete(user.id);
    for (const [tokenHash, ownerId] of this.tokens) {
      if (ownerId === user.id) this.tokens.delete(tokenHash);
    }
    return this.issueToken(user.id);
  }

  profile(userId: string): Profile {
    return this.requireUser(userId).profile;
  }

  account(userId: string) {
    const user = this.requireUser(userId);
    return { name: user.name, email: user.email, is_guest: user.passwordHash.length === 0 };
  }

  updateProfile(userId: string, changes: Partial<Profile> & { diet?: string }): Profile {
    const user = this.requireUser(userId);
    user.profile = defaultProfile({ ...user.profile, ...changes });
    this.confirmations.forEach((confirmation, id) => {
      if (confirmation.userId === userId) this.confirmations.delete(id);
    });
    this.persist();
    return user.profile;
  }

  private requireUser(userId: string): User {
    const user = this.state.users.find((candidate) => candidate.id === userId);
    if (!user) throw new Error("Authenticated user was not found");
    return user;
  }

  private blockedAllergens(userId: string, extra: string[] = []): string[] {
    return [...this.profile(userId).allergens, ...extra];
  }

  private dishAllowed(userId: string, dish: Dish, extraAllergens: string[] = []): boolean {
    const diet = this.profile(userId).diet;
    const dietAllowed =
      diet === "jain" ? dish.veg_type === "veg" && dish.jain_friendly :
      diet === "veg" ? dish.veg_type === "veg" :
      diet === "eggetarian" ? dish.veg_type !== "nonveg" :
      true;
    return dietAllowed && !allergensOverlap(dish.allergens, this.blockedAllergens(userId, extraAllergens));
  }

  private addressFor(userId: string): { lat: number; lng: number } {
    const profile = this.profile(userId);
    return profile.address ?? cityCenters[profile.city];
  }

  private travelMinutes(userId: string, restaurant: Restaurant): number {
    const address = this.addressFor(userId);
    const radians = (degrees: number) => degrees * Math.PI / 180;
    const latDelta = radians(address.lat - restaurant.lat);
    const lngDelta = radians(address.lng - restaurant.lng);
    const a = Math.sin(latDelta / 2) ** 2 +
      Math.cos(radians(restaurant.lat)) * Math.cos(radians(address.lat)) * Math.sin(lngDelta / 2) ** 2;
    const distanceKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.max(5, Math.ceil(distanceKm * 3));
  }

  searchRestaurants(userId: string, filters: RestaurantFilters = {}) {
    const profile = this.profile(userId);
    const city = filters.city ?? profile.city;
    const maxPrice = filters.max_price ?? profile.budget;
    const query = normalize(filters.query ?? "");
    const results = restaurants.flatMap((restaurant) => {
      if (restaurant.city !== city || !restaurant.is_open) return [];
      if (filters.cuisine && normalize(restaurant.cuisine) !== normalize(filters.cuisine)) return [];
      if (filters.min_rating !== undefined && restaurant.rating < filters.min_rating) return [];
      const travel = this.travelMinutes(userId, restaurant);
      const menu = dishesByRestaurant.get(restaurant.id) ?? [];
      const matchingDishes = menu.filter((dish) => {
        if (!this.dishAllowed(userId, dish, filters.exclude_allergens)) return false;
        if (filters.veg && dish.veg_type !== "veg") return false;
        if (dish.price > maxPrice) return false;
        if (filters.min_spice_level !== undefined && dish.spice_level < filters.min_spice_level) return false;
        if (query && !normalize(dish.name).includes(query) &&
          !normalize(restaurant.name).includes(query) && !normalize(restaurant.cuisine).includes(query)) return false;
        return true;
      });
      if (matchingDishes.length === 0) return [];
      const fastestEta = Math.min(...matchingDishes.map((dish) => dish.prep_minutes + travel));
      if (filters.max_eta_minutes !== undefined && fastestEta > filters.max_eta_minutes) return [];
      return [{
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: sanitizeRestaurantDescription(restaurant.description),
        rating: restaurant.rating,
        is_open: restaurant.is_open,
        price_band: restaurant.price_band,
        delivery_eta_minutes: fastestEta,
        travel_minutes: travel,
        matching_dish_count: matchingDishes.length
      }];
    });
    return results.sort((a, b) => {
      if (filters.sort === "eta") return a.delivery_eta_minutes - b.delivery_eta_minutes || b.rating - a.rating;
      if (filters.sort === "price") return a.price_band - b.price_band || b.rating - a.rating;
      return b.rating - a.rating || a.delivery_eta_minutes - b.delivery_eta_minutes;
    }).slice(0, 30);
  }

  getMenu(userId: string, restaurantId: string, excludeAllergens: string[] = []) {
    const restaurant = restaurantById.get(restaurantId);
    if (!restaurant) throw new Error("Restaurant not found");
    if (restaurant.city !== this.profile(userId).city) throw new Error("Restaurant is outside your delivery city");
    const travel = this.travelMinutes(userId, restaurant);
    const allMenu = dishesByRestaurant.get(restaurantId) ?? [];
    const safeMenu = allMenu
      .filter((dish) => this.dishAllowed(userId, dish, excludeAllergens))
      .map((dish) => ({
        ...dish,
        delivery_eta_minutes: dish.prep_minutes + travel
      }));
    return {
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: sanitizeRestaurantDescription(restaurant.description),
        rating: restaurant.rating,
        is_open: restaurant.is_open
      },
      items: safeMenu,
      hidden_unsafe_item_count: allMenu.length - safeMenu.length
    };
  }

  private assertDishSafe(userId: string, dish: Dish, extraAllergens: string[] = []): Restaurant {
    const restaurant = restaurantById.get(dish.restaurant_id);
    if (!restaurant) throw new Error("Restaurant not found");
    if (restaurant.city !== this.profile(userId).city) throw new Error("Dish is outside your delivery city");
    if (!restaurant.is_open) throw new Error("This restaurant is closed and cannot accept orders");
    if (!this.dishAllowed(userId, dish, extraAllergens)) {
      throw new Error("This dish conflicts with your diet or allergen restrictions");
    }
    return restaurant;
  }

  addToCart(userId: string, dishId: string, quantity = 1, excludeAllergens: string[] = []) {
    const dish = dishById.get(dishId);
    if (!dish) throw new Error("Dish not found");
    const restaurant = this.assertDishSafe(userId, dish, excludeAllergens);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) throw new Error("Quantity must be between 1 and 50");
    const cart = this.state.carts[userId] ?? (this.state.carts[userId] = []);
    const existing = cart.find((line) => line.dishId === dishId);
    const currentQuantity = cart.reduce((sum, line) => sum + line.quantity, 0);
    if (currentQuantity + quantity > 100) throw new Error("A cart cannot contain more than 100 items");
    if (existing) existing.quantity += quantity;
    else {
      if (cart.length > 0) {
        const cartRestaurantId = dishById.get(cart[0].dishId)?.restaurant_id;
        if (cartRestaurantId !== dish.restaurant_id) throw new Error("A cart can contain items from one restaurant at a time");
      }
      cart.push({ dishId, quantity });
    }
    this.confirmations.forEach((confirmation, id) => {
      if (confirmation.userId === userId) this.confirmations.delete(id);
    });
    this.persist();
    return { added: { dish_id: dish.id, name: dish.name, quantity }, cart: this.viewCart(userId), restaurant_id: restaurant.id };
  }

  removeFromCart(userId: string, dishId: string) {
    this.state.carts[userId] = (this.state.carts[userId] ?? []).filter((line) => line.dishId !== dishId);
    this.confirmations.forEach((confirmation, id) => {
      if (confirmation.userId === userId) this.confirmations.delete(id);
    });
    this.persist();
    return this.viewCart(userId);
  }

  setCartItemQuantity(userId: string, dishId: string, quantity: number) {
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
      throw new Error("Quantity must be an integer between 0 and 50");
    }
    if (quantity === 0) return this.removeFromCart(userId, dishId);
    const dish = dishById.get(dishId);
    if (!dish) throw new Error("Dish not found");
    this.assertDishSafe(userId, dish);
    const cart = this.state.carts[userId] ?? (this.state.carts[userId] = []);
    const existing = cart.find((line) => line.dishId === dishId);
    if (!existing) throw new Error("Dish is not in your cart");
    const otherTotal = cart.reduce((sum, line) => sum + (line.dishId === dishId ? 0 : line.quantity), 0);
    if (otherTotal + quantity > 100) throw new Error("A cart cannot contain more than 100 items");
    existing.quantity = quantity;
    this.confirmations.forEach((confirmation, id) => {
      if (confirmation.userId === userId) this.confirmations.delete(id);
    });
    this.persist();
    return this.viewCart(userId);
  }

  clearCart(userId: string) {
    this.state.carts[userId] = [];
    if (this.state.cartMeta) delete this.state.cartMeta[userId];
    this.confirmations.forEach((confirmation, id) => {
      if (confirmation.userId === userId) this.confirmations.delete(id);
    });
    this.persist();
    return this.viewCart(userId);
  }

  listCoupons(): Coupon[] {
    return availableCoupons;
  }

  private computePricing(itemTotal: number, meta: CartMeta | undefined): CartPricing {
    if (itemTotal <= 0) {
      return {
        item_total: 0,
        delivery_fee: 0,
        packaging_fee: 0,
        gst: 0,
        discount: 0,
        coupon_code: null,
        tip: 0,
        grand_total: 0
      };
    }
    const coupon = meta?.couponCode
      ? availableCoupons.find((item) => item.code === meta.couponCode && itemTotal >= item.min_order)
      : undefined;
    const baseDelivery = itemTotal >= 499 ? 0 : 29;
    const deliveryFee = coupon?.free_delivery ? 0 : baseDelivery;
    const packagingFee = 15;
    const discount = coupon ? Math.min(itemTotal, coupon.discount_amount) : 0;
    const gst = Math.round((itemTotal - discount) * 0.05);
    const tip = Math.max(0, Math.min(500, Math.round(meta?.tip ?? 0)));
    const grandTotal = Math.max(0, itemTotal - discount + deliveryFee + packagingFee + gst + tip);
    return {
      item_total: itemTotal,
      delivery_fee: deliveryFee,
      packaging_fee: packagingFee,
      gst,
      discount,
      coupon_code: coupon?.code ?? null,
      tip,
      grand_total: grandTotal
    };
  }

  setCartCheckoutOptions(userId: string, options: { coupon_code?: string | null; delivery_note?: string | null; tip?: number }) {
    this.requireUser(userId);
    const map = this.state.cartMeta ?? (this.state.cartMeta = {});
    const meta: CartMeta = { ...(map[userId] ?? {}) };
    if (options.coupon_code !== undefined) {
      if (options.coupon_code === null || options.coupon_code.trim() === "") {
        delete meta.couponCode;
      } else {
        const normalized = options.coupon_code.trim().toUpperCase();
        const coupon = availableCoupons.find((item) => item.code === normalized);
        if (!coupon) throw new Error(`Unknown coupon code: ${normalized}`);
        const cartTotal = this.viewCart(userId).subtotal;
        if (cartTotal < coupon.min_order) {
          throw new Error(`Coupon ${coupon.code} requires a minimum order of ₹${coupon.min_order}`);
        }
        meta.couponCode = coupon.code;
      }
    }
    if (options.delivery_note !== undefined) {
      const cleaned = options.delivery_note?.trim().slice(0, 180) ?? "";
      if (cleaned) meta.deliveryNote = cleaned;
      else delete meta.deliveryNote;
    }
    if (options.tip !== undefined) {
      if (!Number.isFinite(options.tip) || options.tip < 0 || options.tip > 500) {
        throw new Error("Tip must be between ₹0 and ₹500");
      }
      meta.tip = Math.round(options.tip);
    }
    map[userId] = meta;
    this.confirmations.forEach((confirmation, id) => {
      if (confirmation.userId === userId) this.confirmations.delete(id);
    });
    this.persist();
    return this.viewCart(userId);
  }

  listFavorites(userId: string) {
    this.requireUser(userId);
    const ids = this.state.favorites?.[userId] ?? [];
    const city = this.profile(userId).city;
    return ids.flatMap((dishId) => {
      const dish = dishById.get(dishId);
      const restaurant = dish && restaurantById.get(dish.restaurant_id);
      if (!dish || !restaurant) return [];
      const travel = this.travelMinutes(userId, restaurant);
      return [{
        dish_id: dish.id,
        name: dish.name,
        restaurant_id: restaurant.id,
        restaurant_name: restaurant.name,
        city: restaurant.city,
        price: dish.price,
        rating: dish.rating,
        veg_type: dish.veg_type,
        spice_level: dish.spice_level,
        delivery_eta_minutes: dish.prep_minutes + travel,
        safe_for_profile: restaurant.city === city && restaurant.is_open && this.dishAllowed(userId, dish)
      }];
    });
  }

  addFavorite(userId: string, dishId: string) {
    this.requireUser(userId);
    if (!dishById.get(dishId)) throw new Error("Dish not found");
    const map = this.state.favorites ?? (this.state.favorites = {});
    const list = map[userId] ?? (map[userId] = []);
    if (!list.includes(dishId)) list.unshift(dishId);
    if (list.length > 50) list.length = 50;
    this.persist();
    return this.listFavorites(userId);
  }

  removeFavorite(userId: string, dishId: string) {
    this.requireUser(userId);
    const map = this.state.favorites ?? (this.state.favorites = {});
    map[userId] = (map[userId] ?? []).filter((id) => id !== dishId);
    this.persist();
    return this.listFavorites(userId);
  }

  listSavedAddresses(userId: string): SavedAddress[] {
    this.requireUser(userId);
    return this.state.savedAddresses?.[userId] ?? [];
  }

  addSavedAddress(userId: string, input: { label: string; city: string; lat: number; lng: number }): SavedAddress[] {
    this.requireUser(userId);
    if (!cityCenters[input.city]) throw new Error("city must be one of Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune");
    const label = input.label.trim().slice(0, 80);
    if (!label) throw new Error("Address label is required");
    if (!Number.isFinite(input.lat) || input.lat < -90 || input.lat > 90) throw new Error("Invalid latitude");
    if (!Number.isFinite(input.lng) || input.lng < -180 || input.lng > 180) throw new Error("Invalid longitude");
    const map = this.state.savedAddresses ?? (this.state.savedAddresses = {});
    const list = map[userId] ?? (map[userId] = []);
    list.unshift({ id: newId("adr"), label, city: input.city, lat: input.lat, lng: input.lng });
    if (list.length > 10) list.length = 10;
    this.persist();
    return list;
  }

  removeSavedAddress(userId: string, addressId: string): SavedAddress[] {
    this.requireUser(userId);
    const map = this.state.savedAddresses ?? (this.state.savedAddresses = {});
    map[userId] = (map[userId] ?? []).filter((item) => item.id !== addressId);
    this.persist();
    return map[userId];
  }

  getChatState(userId: string): Record<string, unknown> {
    return { ...(this.state.chatStates?.[userId] ?? {}) };
  }

  setChatState(userId: string, state: Record<string, unknown> | null): void {
    const map = this.state.chatStates ?? (this.state.chatStates = {});
    if (state === null) delete map[userId];
    else map[userId] = { ...state };
    this.persist();
  }

  rateOrder(userId: string, orderId: string, stars: number, feedback?: string) {
    const order = this.state.orders.find((candidate) => candidate.id === orderId && candidate.userId === userId);
    if (!order) throw new Error("Order not found for this user");
    this.advance(order);
    if (order.status !== "DELIVERED") {
      throw new Error("Orders can be rated once delivered");
    }
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      throw new Error("Rating must be between 1 and 5 stars");
    }
    order.rating = stars;
    order.feedback = feedback?.trim().slice(0, 240) || undefined;
    this.persist();
    return this.orderSummary(order);
  }

  viewCart(userId: string) {
    const lines = this.state.carts[userId] ?? [];
    const items = lines.map((line) => {
      const dish = dishById.get(line.dishId);
      const restaurant = dish && restaurantById.get(dish.restaurant_id);
      if (!dish || !restaurant) throw new Error("Cart contains an unknown dish");
      return {
        dish_id: dish.id,
        name: dish.name,
        restaurant_id: restaurant.id,
        restaurant_name: restaurant.name,
        quantity: line.quantity,
        unit_price: dish.price,
        line_total: dish.price * line.quantity,
        allergens: dish.allergens,
        veg_type: dish.veg_type
      };
    });
    const total = items.reduce((sum, item) => sum + item.line_total, 0);
    const meta = this.state.cartMeta?.[userId];
    const pricing = this.computePricing(total, meta);
    const restaurantData = lines.length > 0 ? restaurantById.get(dishById.get(lines[0].dishId)!.restaurant_id) : null;
    const restaurant = restaurantData ? {
      id: restaurantData.id,
      name: restaurantData.name,
      city: restaurantData.city,
      cuisine: restaurantData.cuisine,
      rating: restaurantData.rating,
      is_open: restaurantData.is_open
    } : null;
    const eta = lines.length > 0
      ? Math.max(...lines.map((line) => {
        const dish = dishById.get(line.dishId)!;
        return dish.prep_minutes + this.travelMinutes(userId, restaurantById.get(dish.restaurant_id)!);
      }))
      : null;
    return {
      items,
      subtotal: total,
      total,
      currency: "INR",
      restaurant,
      delivery_eta_minutes: eta,
      delivery_note: meta?.deliveryNote ?? null,
      pricing
    };
  }

  previewOrder(userId: string) {
    const cart = this.viewCart(userId);
    if (cart.items.length === 0 || !cart.restaurant) throw new Error("Your cart is empty");
    if (!cart.restaurant.is_open) throw new Error("This restaurant is closed and cannot accept orders");
    for (const line of this.state.carts[userId] ?? []) {
      const dish = dishById.get(line.dishId);
      if (!dish) throw new Error("Cart contains an unknown dish");
      this.assertDishSafe(userId, dish);
    }
    const snapshot = JSON.stringify(this.state.carts[userId]);
    const confirmationId = newId("cnf");
    this.confirmations.set(confirmationId, {
      userId,
      snapshot,
      expiresAt: this.now() + 5 * 60 * 1000,
      total: cart.total
    });
    this.persist();
    return {
      confirmation_id: confirmationId,
      expires_in_seconds: 300,
      requires_over_2000_confirmation: cart.total > 2000,
      cart
    };
  }

  placeOrder(userId: string, confirmationId: string, confirmOver2000 = false) {
    const confirmation = this.confirmations.get(confirmationId);
    if (!confirmation || confirmation.userId !== userId || confirmation.expiresAt <= this.now()) {
      throw new Error("Confirmation id is invalid, expired, or belongs to another user; preview the cart again");
    }
    if (JSON.stringify(this.state.carts[userId] ?? []) !== confirmation.snapshot) {
      this.confirmations.delete(confirmationId);
      throw new Error("Cart changed after preview; preview it again before placing your order");
    }
    if (confirmation.total > 2000 && !confirmOver2000) {
      throw new Error("This order is over ₹2,000 and needs explicit additional confirmation");
    }
    const cart = this.state.carts[userId] ?? [];
    if (cart.length === 0) throw new Error("Your cart is empty");
    for (const line of cart) {
      const dish = dishById.get(line.dishId);
      if (!dish) throw new Error("Cart contains an unknown dish");
      this.assertDishSafe(userId, dish);
    }
    const restaurant = restaurantById.get(dishById.get(cart[0].dishId)!.restaurant_id)!;
    if (!restaurant.is_open) throw new Error("This restaurant is closed and cannot accept orders");
    const meta = this.state.cartMeta?.[userId];
    const pricing = this.computePricing(confirmation.total, meta);
    const order: Order = {
      id: newId("ord"),
      userId,
      restaurantId: restaurant.id,
      items: cart.map((line) => ({ ...line })),
      total: confirmation.total,
      status: "PLACED",
      createdAt: this.now(),
      deliveryAddress: this.deliveryAddress(userId),
      deliveryNote: meta?.deliveryNote,
      couponCode: pricing.coupon_code,
      tip: pricing.tip,
      pricing
    };
    this.state.orders.push(order);
    this.state.carts[userId] = [];
    if (this.state.cartMeta) delete this.state.cartMeta[userId];
    this.confirmations.delete(confirmationId);
    this.persist();
    return this.orderSummary(order);
  }

  private advance(order: Order): Order {
    if (order.status === "CANCELLED") return order;
    const elapsedSeconds = (this.now() - order.createdAt) / 1000;
    const status: OrderStatus =
      elapsedSeconds >= 75 ? "DELIVERED" :
      elapsedSeconds >= 45 ? "OUT_FOR_DELIVERY" :
      elapsedSeconds >= 25 ? "PREPARING" :
      elapsedSeconds >= 10 ? "ACCEPTED" : "PLACED";
    if (status !== order.status) {
      order.status = status;
      this.persist();
    }
    return order;
  }

  private orderSummary(order: Order) {
    const current = this.advance(order);
    const restaurant = restaurantById.get(current.restaurantId)!;
    return {
      order_id: current.id,
      status: current.status,
      total: current.total,
      currency: "INR",
      restaurant: { id: restaurant.id, name: restaurant.name },
      delivery_address: current.deliveryAddress ?? this.deliveryAddress(current.userId),
      items: current.items.map((line) => {
        const dish = dishById.get(line.dishId)!;
        return { dish_id: dish.id, name: dish.name, quantity: line.quantity };
      }),
      created_at: new Date(current.createdAt).toISOString(),
      delivery_note: current.deliveryNote ?? null,
      coupon_code: current.couponCode ?? null,
      tip: current.tip ?? 0,
      pricing: current.pricing ?? this.computePricing(current.total, { couponCode: current.couponCode ?? undefined, tip: current.tip }),
      rating: current.rating ?? null,
      feedback: current.feedback ?? null
    };
  }

  trackOrder(userId: string, orderId?: string) {
    const orders = this.state.orders.filter((order) => order.userId === userId);
    const order = orderId ? orders.find((candidate) => candidate.id === orderId) : orders.at(-1);
    if (!order) throw new Error("Order not found for this user");
    return this.orderSummary(order);
  }

  listOrders(userId: string) {
    return this.state.orders
      .filter((order) => order.userId === userId)
      .slice()
      .reverse()
      .map((order) => this.orderSummary(order));
  }

  findSafeAlternatives(userId: string, maxPrice?: number, extraAllergens: string[] = [], limit = 3) {
    const profile = this.profile(userId);
    const priceCap = maxPrice ?? profile.budget;
    return restaurants
      .filter((restaurant) => restaurant.city === profile.city && restaurant.is_open)
      .flatMap((restaurant) => {
        const travel = this.travelMinutes(userId, restaurant);
        return (dishesByRestaurant.get(restaurant.id) ?? [])
          .filter((dish) => dish.price <= priceCap && this.dishAllowed(userId, dish, extraAllergens))
          .map((dish) => ({
            dish_id: dish.id,
            name: dish.name,
            restaurant_id: restaurant.id,
            restaurant_name: restaurant.name,
            price: dish.price,
            rating: dish.rating,
            veg_type: dish.veg_type,
            spice_level: dish.spice_level,
            delivery_eta_minutes: dish.prep_minutes + travel
          }));
      })
      .sort((a, b) => b.rating - a.rating || a.price - b.price)
      .slice(0, limit);
  }

  preferenceOrder(userId: string, repeatLastOrder: boolean, restaurantQuery?: string): { items: CartLine[]; restaurantId: string } | null {
    const needle = normalize(restaurantQuery ?? "");
    const orders = this.state.orders.filter((order) => {
      if (order.userId !== userId) return false;
      if (!needle) return true;
      const restaurant = restaurantById.get(order.restaurantId);
      return Boolean(restaurant && normalize(restaurant.name).includes(needle));
    });
    if (repeatLastOrder) {
      const latest = orders.at(-1);
      if (!latest) return null;
      const preference = { items: latest.items.map((item) => ({ ...item })), restaurantId: latest.restaurantId };
      this.validatePreferenceOrder(userId, preference);
      return preference;
    }
    const restaurantCounts = new Map<string, number>();
    const dishCounts = new Map<string, Map<string, number>>();
    for (const order of orders) {
      restaurantCounts.set(order.restaurantId, (restaurantCounts.get(order.restaurantId) ?? 0) + 1);
      const restaurantDishes = dishCounts.get(order.restaurantId) ?? new Map<string, number>();
      for (const line of order.items) restaurantDishes.set(line.dishId, (restaurantDishes.get(line.dishId) ?? 0) + line.quantity);
      dishCounts.set(order.restaurantId, restaurantDishes);
    }
    const restaurantId = [...restaurantCounts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0];
    const mostOrderedDish = restaurantId
      ? [...(dishCounts.get(restaurantId) ?? new Map()).entries()].sort((left, right) => right[1] - left[1])[0]?.[0]
      : undefined;
    if (!mostOrderedDish || !restaurantId) return null;
    const preference = { items: [{ dishId: mostOrderedDish, quantity: 1 }], restaurantId };
    this.validatePreferenceOrder(userId, preference);
    return preference;
  }

  validatePreferenceOrder(userId: string, preference: { items: CartLine[]; restaurantId: string }): void {
    for (const line of preference.items) {
      const dish = dishById.get(line.dishId);
      if (!dish || dish.restaurant_id !== preference.restaurantId) throw new Error("Saved order contains an unavailable dish");
      this.assertDishSafe(userId, dish);
    }
  }

  private deliveryAddress(userId: string) {
    const profile = this.profile(userId);
    const point = profile.address ?? cityCenters[profile.city];
    return { label: profile.address?.label ?? `${profile.city} delivery area`, lat: point.lat, lng: point.lng };
  }

  suggestDishes(userId: string, weather: "clear" | "rainy" | "hot" = "clear") {
    const profile = this.profile(userId);
    const hour = new Date(this.now()).getHours();
    const timeWords = hour < 11 ? ["idli", "dosa", "upma", "poha", "breakfast"] :
      hour < 16 ? ["thali", "rice", "curry", "lunch"] :
      hour < 20 ? ["snack", "chaat", "samosa", "tikka"] : ["biryani", "noodles", "dinner"];
    const weatherWords = weather === "rainy" ? ["soup", "tea", "chai", "hot"] :
      weather === "hot" ? ["lassi", "juice", "ice cream", "cold"] : ["salad", "grill", "fresh"];
    const candidates = restaurants
      .filter((restaurant) => restaurant.city === profile.city && restaurant.is_open)
      .flatMap((restaurant) => {
        const travel = this.travelMinutes(userId, restaurant);
        return (dishesByRestaurant.get(restaurant.id) ?? [])
          .filter((dish) => dish.price <= profile.budget && this.dishAllowed(userId, dish))
          .map((dish) => ({
            dish_id: dish.id,
            name: dish.name,
            restaurant_id: restaurant.id,
            restaurant_name: restaurant.name,
            price: dish.price,
            rating: dish.rating,
            veg_type: dish.veg_type,
            spice_level: dish.spice_level,
            delivery_eta_minutes: dish.prep_minutes + travel,
            score: (timeWords.some((word) => normalize(dish.name).includes(word)) ? 2 : 0) +
              (weatherWords.some((word) => normalize(dish.name).includes(word)) ? 1 : 0) +
              dish.rating / 10
          }));
      });
    return candidates.sort((left, right) => right.score - left.score || left.price - right.price).slice(0, 4)
      .map(({ score: _score, ...item }) => item);
  }

  createGroupOrder(hostId: string) {
    let code = randomBytes(6).toString("hex").toUpperCase();
    while (this.groupOrders.has(code)) code = randomBytes(6).toString("hex").toUpperCase();
    const group: GroupOrder = { code, hostId, city: this.profile(hostId).city, items: [] };
    this.groupOrders.set(code, group);
    this.persist();
    return this.groupOrderSummary(group, hostId);
  }

  getGroupOrder(code: string, viewerUserId?: string) {
    const group = this.groupOrders.get(code.toUpperCase());
    if (!group) throw new Error("Group order not found");
    return this.groupOrderSummary(group, viewerUserId);
  }

  addGroupOrderItem(userId: string, code: string, dishId: string, quantity = 1) {
    const group = this.groupOrders.get(code.toUpperCase());
    if (!group) throw new Error("Group order not found");
    if (group.mergedAt) throw new Error("This group order has already been merged");
    if (this.profile(userId).city !== group.city) throw new Error("Group members must order in the host's delivery city");
    const dish = dishById.get(dishId);
    if (!dish) throw new Error("Dish not found");
    const restaurant = this.assertDishSafe(userId, dish);
    if (restaurant.city !== group.city) throw new Error("Dish is outside the group's delivery city");
    if (group.restaurantId && group.restaurantId !== restaurant.id) throw new Error("A group order can contain items from one restaurant at a time");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) throw new Error("Quantity must be between 1 and 50");
    const totalQuantity = group.items.reduce((sum, line) => sum + line.quantity, 0);
    if (totalQuantity + quantity > 100) throw new Error("A group order cannot contain more than 100 items");
    const existing = group.items.find((line) => line.dishId === dishId);
    if (existing) existing.quantity += quantity;
    else group.items.push({ dishId, quantity });
    group.restaurantId = restaurant.id;
    this.persist();
    return this.groupOrderSummary(group, userId);
  }

  removeGroupOrderItem(userId: string, code: string, dishId: string) {
    const group = this.groupOrders.get(code.toUpperCase());
    if (!group) throw new Error("Group order not found");
    if (group.mergedAt) throw new Error("This group order has already been merged");
    if (this.profile(userId).city !== group.city && group.hostId !== userId) {
      throw new Error("Group members must order in the host's delivery city");
    }
    group.items = group.items.filter((line) => line.dishId !== dishId);
    if (group.items.length === 0) group.restaurantId = undefined;
    this.persist();
    return this.groupOrderSummary(group, userId);
  }

  mergeGroupOrder(hostId: string, code: string) {
    const group = this.groupOrders.get(code.toUpperCase());
    if (!group) throw new Error("Group order not found");
    if (group.hostId !== hostId) throw new Error("Only the group host can merge the order");
    if (group.mergedAt) throw new Error("This group order has already been merged");
    if (!group.items.length || !group.restaurantId) throw new Error("The group order is empty");
    if (this.profile(hostId).city !== group.city) throw new Error("The host's delivery city changed");
    const currentCart = this.state.carts[hostId] ?? [];
    if (currentCart.length && dishById.get(currentCart[0].dishId)?.restaurant_id !== group.restaurantId) {
      throw new Error("Clear the host cart or use the same restaurant before merging");
    }
    const currentCount = currentCart.reduce((sum, line) => sum + line.quantity, 0);
    const groupCount = group.items.reduce((sum, line) => sum + line.quantity, 0);
    if (currentCount + groupCount > 100) throw new Error("A cart cannot contain more than 100 items");
    for (const line of group.items) {
      const dish = dishById.get(line.dishId);
      if (!dish) throw new Error("Group order contains an unknown dish");
      this.assertDishSafe(hostId, dish);
    }
    for (const line of group.items) this.addToCart(hostId, line.dishId, line.quantity);
    group.mergedAt = this.now();
    this.persist();
    return { group: this.groupOrderSummary(group, hostId), cart: this.viewCart(hostId) };
  }

  private groupOrderSummary(group: GroupOrder, viewerUserId?: string) {
    return {
      code: group.code,
      city: group.city,
      merged: group.mergedAt !== undefined,
      is_host: viewerUserId ? group.hostId === viewerUserId : false,
      items: group.items.map((line) => {
        const dish = dishById.get(line.dishId)!;
        const restaurant = restaurantById.get(dish.restaurant_id)!;
        return { dish_id: dish.id, name: dish.name, quantity: line.quantity, restaurant_name: restaurant.name };
      })
    };
  }

  cancelOrder(userId: string, orderId: string) {
    const order = this.state.orders.find((candidate) => candidate.id === orderId && candidate.userId === userId);
    if (!order) throw new Error("Order not found for this user");
    this.advance(order);
    if (order.status !== "PLACED" && order.status !== "ACCEPTED") {
      throw new Error("Orders can only be cancelled before preparation begins");
    }
    order.status = "CANCELLED";
    this.persist();
    return this.orderSummary(order);
  }

  handleTool(userId: string, name: string, args: Record<string, unknown>) {
    try {
      switch (name) {
        case "search_restaurants":
          return { restaurants: this.searchRestaurants(userId, args as RestaurantFilters) };
        case "get_menu":
          return this.getMenu(userId, String(args.restaurant_id), (args.exclude_allergens as string[] | undefined) ?? []);
        case "add_to_cart":
          return this.addToCart(userId, String(args.dish_id), Number(args.quantity ?? 1), (args.exclude_allergens as string[] | undefined) ?? []);
        case "view_cart":
          return this.viewCart(userId);
        case "remove_from_cart":
          return this.removeFromCart(userId, String(args.dish_id));
        case "clear_cart":
          return this.clearCart(userId);
        case "preview_order":
          return this.previewOrder(userId);
        case "place_order":
          return this.placeOrder(userId, String(args.confirmation_id),
            args.confirm_high_value === true || args.confirm_over_2000 === true);
        case "track_order":
          return this.trackOrder(userId, args.order_id ? String(args.order_id) : undefined);
        case "cancel_order":
          return this.cancelOrder(userId, String(args.order_id));
        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    } catch (error) {
      throw new Error(serializeError(error), { cause: error });
    }
  }
}

export const commerce = new TwiggyCommerce();
