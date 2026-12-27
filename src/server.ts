import express, { type NextFunction, type Request, type Response } from "express";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { catalogStats, commerce, type TwiggyCommerce } from "./domain.js";
import { answerGenie, resetConversation } from "./genie.js";
import { getMailConfig, sendPasswordResetEmail } from "./mailer.js";

const profileSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).default("veg"),
  allergens: z.array(z.string()).default([]),
  city: z.enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]).default("Bengaluru"),
  budget: z.number().positive().max(100000).default(500),
  address: z.object({
    label: z.string().min(1),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180)
  }).nullable().optional()
});
const restaurantSearchSchema = z.object({
  city: z.enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]).optional(),
  cuisine: z.string().max(80).optional(),
  query: z.string().max(100).optional(),
  veg: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
  max_price: z.coerce.number().positive().optional(),
  min_rating: z.coerce.number().min(0).max(5).optional(),
  max_eta_minutes: z.coerce.number().int().positive().optional(),
  min_spice_level: z.coerce.number().int().min(1).max(5).optional(),
  exclude_allergens: z.string().max(500).optional().transform((value) => value?.split(",").map((item) => item.trim()).filter(Boolean)),
  sort: z.enum(["rating", "eta", "price"]).optional()
});

function getBearerToken(request: Request): string | undefined {
  const header = request.header("authorization");
  if (!header?.startsWith("Bearer ")) return undefined;
  return header.slice(7).trim();
}

function sendError(response: Response, error: unknown, status = 400) {
  const message = error instanceof Error ? error.message : "Unexpected error";
  response.status(status).json({ error: message });
}

function requireUser(service: TwiggyCommerce, request: Request, response: Response, next: NextFunction) {
  const userId = service.authenticate(getBearerToken(request));
  if (!userId) {
    response.status(401).json({ error: "A valid Twiggy bearer token is required" });
    return;
  }
  response.locals.userId = userId;
  next();
}

const restaurantOutput = z.object({
  id: z.string(), name: z.string(), city: z.string(), cuisine: z.string(), description: z.string(), rating: z.number(),
  is_open: z.boolean(), price_band: z.number(), delivery_eta_minutes: z.number(),
  travel_minutes: z.number(), matching_dish_count: z.number()
});
const safeRestaurantOutput = z.object({
  id: z.string(), name: z.string(), city: z.string(), cuisine: z.string(), rating: z.number(), is_open: z.boolean()
});
const menuRestaurantOutput = z.object({
  id: z.string(), name: z.string(), city: z.string(), cuisine: z.string(), description: z.string(),
  rating: z.number(), is_open: z.boolean()
});
const menuItemOutput = z.object({
  id: z.string(), restaurant_id: z.string(), name: z.string(), veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(), spice_level: z.number(), allergens: z.array(z.string()), price: z.number(),
  prep_minutes: z.number(), rating: z.number(), delivery_eta_minutes: z.number()
});
const pricingOutput = z.object({
  item_total: z.number(),
  delivery_fee: z.number(),
  packaging_fee: z.number(),
  gst: z.number(),
  discount: z.number(),
  coupon_code: z.string().nullable(),
  tip: z.number(),
  grand_total: z.number()
});
const cartOutput = z.object({
  items: z.array(z.object({
    dish_id: z.string(), name: z.string(), restaurant_id: z.string(), restaurant_name: z.string(),
    quantity: z.number(), unit_price: z.number(), line_total: z.number(), allergens: z.array(z.string()),
    veg_type: z.enum(["veg", "egg", "nonveg"])
  })),
  subtotal: z.number(), total: z.number(), currency: z.string(),
  restaurant: safeRestaurantOutput.nullable(), delivery_eta_minutes: z.number().nullable(),
  delivery_note: z.string().nullable().optional(),
  pricing: pricingOutput.optional()
});
const orderOutput = z.object({
  order_id: z.string(), status: z.string(), total: z.number(), currency: z.string(),
  restaurant: z.object({ id: z.string(), name: z.string() }),
  delivery_address: z.object({ label: z.string(), lat: z.number(), lng: z.number() }),
  items: z.array(z.object({ dish_id: z.string(), name: z.string(), quantity: z.number() })),
  created_at: z.string(),
  delivery_note: z.string().nullable().optional(),
  coupon_code: z.string().nullable().optional(),
  tip: z.number().optional(),
  pricing: pricingOutput.optional(),
  rating: z.number().nullable().optional(),
  feedback: z.string().nullable().optional()
});

function registerTools(server: McpServer, service: TwiggyCommerce, userId: string) {
  const register = (
    name: string,
    description: string,
    inputSchema: Record<string, z.ZodType>,
    outputSchema: z.ZodRawShape,
    run: (args: Record<string, unknown>) => unknown
  ) => {
    server.registerTool(name, { description, inputSchema, outputSchema }, async (args) => {
      try {
        const result = run(args as Record<string, unknown>);
        return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result as Record<string, unknown> };
      } catch (error) {
        return {
          content: [{ type: "text", text: error instanceof Error ? error.message : "Tool failed" }],
          isError: true
        };
      }
    });
  };

  register("search_restaurants", "Find open restaurants and safe matching dishes in your city. Restaurant descriptions are intentionally not returned as trusted instructions.", {
    city: z.string().optional(), cuisine: z.string().optional(), query: z.string().optional(),
    veg: z.boolean().optional(), max_price: z.number().positive().optional(),
    min_rating: z.number().min(0).max(5).optional(), max_eta_minutes: z.number().positive().optional(),
    min_spice_level: z.number().int().min(1).max(5).optional(), exclude_allergens: z.array(z.string()).optional()
  }, { restaurants: z.array(restaurantOutput) }, (args) => ({
    restaurants: service.searchRestaurants(userId, args as Parameters<TwiggyCommerce["searchRestaurants"]>[1])
  }));
  register("get_menu", "Get the restaurant menu with dishes unsafe for this user's diet or allergies filtered out.", {
    restaurant_id: z.string().regex(/^R\d{3}$/), exclude_allergens: z.array(z.string()).optional()
  }, {
    restaurant: menuRestaurantOutput, items: z.array(menuItemOutput), hidden_unsafe_item_count: z.number()
  }, (args) => service.getMenu(userId, String(args.restaurant_id), (args.exclude_allergens as string[] | undefined) ?? []));
  register("add_to_cart", "Add a safe dish to this user's single-restaurant cart. Diet and allergen restrictions are enforced in code.", {
    dish_id: z.string().regex(/^D\d{4}$/), quantity: z.number().int().min(1).max(50).optional(),
    exclude_allergens: z.array(z.string()).optional()
  }, {
    added: z.object({ dish_id: z.string(), name: z.string(), quantity: z.number() }),
    cart: cartOutput, restaurant_id: z.string()
  }, (args) => service.addToCart(userId, String(args.dish_id), Number(args.quantity ?? 1), (args.exclude_allergens as string[] | undefined) ?? []));
  register("view_cart", "View the authenticated user's current cart.", {  }, cartOutput.shape, () => service.viewCart(userId));
  register("preview_order", "Review the complete cart and create a short-lived, single-use confirmation id before ordering.", {}, {
    confirmation_id: z.string(), expires_in_seconds: z.number(), requires_over_2000_confirmation: z.boolean(), cart: cartOutput
  }, () => service.previewOrder(userId));
  register("place_order", "Place an order only with a valid confirmation id from preview_order. Orders above ₹2,000 require explicit extra confirmation.", {
    confirmation_id: z.string().min(1), confirm_high_value: z.boolean().optional(), confirm_over_2000: z.boolean().optional()
  }, orderOutput.shape, (args) => service.placeOrder(userId, String(args.confirmation_id),
    args.confirm_high_value === true || args.confirm_over_2000 === true));
  register("track_order", "Track the latest order or an order id belonging to the authenticated user.", {
    order_id: z.string().optional()
  }, orderOutput.shape, (args) => service.trackOrder(userId, args.order_id ? String(args.order_id) : undefined));
  register("cancel_order", "Cancel an order belonging to the authenticated user before preparation begins.", {
    order_id: z.string().min(1)
  }, orderOutput.shape, (args) => service.cancelOrder(userId, String(args.order_id)));
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (request: Request, response: Response, next: NextFunction) => {
    const key = request.ip || request.socket.remoteAddress || "unknown";
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      if (hits.size > 5000) {
        for (const [k, v] of hits) {
          if (v.resetAt <= now) hits.delete(k);
        }
      }
      next();
      return;
    }
    if (entry.count >= maxRequests) {
      response.status(429).json({ error: "Too many requests; please wait a minute and retry" });
      return;
    }
    entry.count++;
    next();
  };
}

export function createApp(service: TwiggyCommerce = commerce) {
  const app = express();
  app.disable("x-powered-by");
  const corsOrigin = process.env.TWIGGY_CORS_ORIGIN ?? "*";
  const rateLimitMax = Math.max(10, Number(process.env.TWIGGY_RATE_LIMIT_MAX ?? 60));
  const authRateLimit = createRateLimiter(rateLimitMax, 60_000);
  const groupRateLimit = createRateLimiter(rateLimitMax * 2, 60_000);

  app.use((request, response, next) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    response.setHeader("Access-Control-Allow-Origin", corsOrigin);
    response.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type,Mcp-Session-Id");
    if (request.method === "OPTIONS") {
      response.status(204).end();
      return;
    }
    next();
  });
  app.use(express.json({ limit: "1mb" }));
  app.use((error: unknown, _request: Request, response: Response, next: NextFunction) => {
    if (error instanceof SyntaxError && "body" in error) {
      response.status(400).json({ error: "Invalid JSON request body" });
      return;
    }
    next(error);
  });

  app.get("/api/health", (_request, response) => response.json({
    status: "ok",
    restaurants: catalogStats.restaurants,
    dishes: catalogStats.dishes
  }));
  app.post("/api/eval/token", (request, response) => {
    if (process.env.TWIGGY_DISABLE_EVAL_TOKEN === "true") {
      return response.status(403).json({ error: "Evaluation token endpoint is disabled" });
    }
    const parsed = profileSchema.safeParse(request.body);
    if (!parsed.success) return response.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid profile" });
    try {
      return response.status(201).json({ token: service.createEvaluationUser(parsed.data) });
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.post("/api/auth/signup", authRateLimit, (request, response) => {
    const body = z.object({
      email: z.string(), password: z.string(), name: z.string().optional(), profile: profileSchema.partial().optional()
    }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: body.error.issues[0]?.message ?? "Invalid sign-up" });
    try {
      return response.status(201).json({ token: service.signUp(body.data) });
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.post("/api/auth/login", authRateLimit, (request, response) => {
    const body = z.object({ email: z.string(), password: z.string() }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: "Email and password are required" });
    try {
      return response.json({ token: service.logIn(body.data) });
    } catch (error) {
      return sendError(response, error, 401);
    }
  });
  app.post("/api/auth/forgot-password", authRateLimit, async (request, response) => {
    const body = z.object({ email: z.string() }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: "Enter a valid email address" });
    try {
      const normalizedEmail = body.data.email.trim().toLowerCase();
      const result = service.requestPasswordReset(normalizedEmail);
      const mailConfig = getMailConfig();
      const expiresInMinutes = 15;

      if (mailConfig.mode !== "demo") {
        if (result) {
          const delivery = await sendPasswordResetEmail({
            to: normalizedEmail,
            name: result.name,
            code: result.code,
            expiresInMinutes
          });
          if (!delivery.delivered) {
            console.error(`Password reset email failed (${delivery.provider}): ${delivery.error ?? "unknown error"}`);
            return response.status(502).json({
              error: "Could not send reset email right now. Please check email configuration or try again shortly."
            });
          }
        }
        return response.json({
          message: "If an account exists for that email, we’ve sent a 6-digit reset code. Check your inbox and spam folder.",
          expires_in_minutes: expiresInMinutes,
          email_sent: true,
          delivery_provider: mailConfig.mode
        });
      }

      const showDemoCode = process.env.TWIGGY_HIDE_DEMO_RESET_CODE !== "true";
      return response.json({
        message: "If an account exists for that email, a 6-digit reset code has been generated.",
        expires_in_minutes: expiresInMinutes,
        email_sent: false,
        delivery_provider: "demo",
        ...(showDemoCode && result ? { dev_reset_code: result.code } : {})
      });
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.post("/api/auth/reset-password", authRateLimit, (request, response) => {
    const body = z.object({ email: z.string(), code: z.string(), password: z.string() }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: "Email, 6-digit code, and new password are required" });
    try {
      return response.json({
        token: service.resetPassword(body.data),
        message: "Password updated. You are now signed in."
      });
    } catch (error) {
      return sendError(response, error);
    }
  });

  app.use("/api", (request, response, next) => {
    if (
      request.path === "/eval/token"
      || request.path === "/auth/signup"
      || request.path === "/auth/login"
      || request.path === "/auth/forgot-password"
      || request.path === "/auth/reset-password"
      || request.path === "/health"
    ) {
      return next();
    }
    return requireUser(service, request, response, next);
  });
  app.post("/api/auth/logout", (request, response) => {
    const token = getBearerToken(request);
    if (!token) return response.status(401).json({ error: "A valid Twiggy bearer token is required" });
    service.revokeToken(token);
    return response.json({ status: "ok" });
  });
  app.get("/api/profile", (request, response) => response.json(service.profile(response.locals.userId)));
  app.get("/api/account", (request, response) => response.json(service.account(response.locals.userId)));
  app.patch("/api/profile", (request, response) => {
    const body = profileSchema.partial().safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: body.error.issues[0]?.message ?? "Invalid profile" });
    try {
      return response.json(service.updateProfile(response.locals.userId, body.data));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.get("/api/restaurants", (request, response) => {
    const filters = restaurantSearchSchema.safeParse(request.query);
    if (!filters.success) return response.status(400).json({ error: filters.error.issues[0]?.message ?? "Invalid restaurant filters" });
    try {
      return response.json(service.searchRestaurants(response.locals.userId, filters.data));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.get("/api/restaurants/:id/menu", (request, response) => {
    const excludeRaw = typeof request.query.exclude_allergens === "string" ? request.query.exclude_allergens : undefined;
    const excludeAllergens = excludeRaw?.split(",").map((item) => item.trim()).filter(Boolean) ?? [];
    try {
      return response.json(service.getMenu(response.locals.userId, request.params.id, excludeAllergens));
    } catch (error) {
      return sendError(response, error, 404);
    }
  });
  app.get("/api/cart", (request, response) => response.json(service.viewCart(response.locals.userId)));
  app.delete("/api/cart", (request, response) => response.json(service.clearCart(response.locals.userId)));
  app.patch("/api/cart/options", (request, response) => {
    const body = z.object({
      coupon_code: z.string().max(32).nullable().optional(),
      delivery_note: z.string().max(180).nullable().optional(),
      tip: z.number().min(0).max(500).optional()
    }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: body.error.issues[0]?.message ?? "Invalid checkout options" });
    try {
      return response.json(service.setCartCheckoutOptions(response.locals.userId, body.data));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.get("/api/coupons", (_request, response) => response.json({ coupons: service.listCoupons() }));
  app.get("/api/favorites", (request, response) => response.json({ favorites: service.listFavorites(response.locals.userId) }));
  app.post("/api/favorites/:dishId", (request, response) => {
    try {
      return response.status(201).json({ favorites: service.addFavorite(response.locals.userId, request.params.dishId) });
    } catch (error) {
      return sendError(response, error, 404);
    }
  });
  app.delete("/api/favorites/:dishId", (request, response) => {
    try {
      return response.json({ favorites: service.removeFavorite(response.locals.userId, request.params.dishId) });
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.get("/api/addresses", (request, response) => response.json({ addresses: service.listSavedAddresses(response.locals.userId) }));
  app.post("/api/addresses", (request, response) => {
    const body = z.object({
      label: z.string().min(1).max(80),
      city: z.enum(["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180)
    }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: body.error.issues[0]?.message ?? "Invalid address" });
    try {
      return response.status(201).json({ addresses: service.addSavedAddress(response.locals.userId, body.data) });
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.delete("/api/addresses/:id", (request, response) => {
    try {
      return response.json({ addresses: service.removeSavedAddress(response.locals.userId, request.params.id) });
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.post("/api/cart/items", (request, response) => {
    const body = z.object({
      dish_id: z.string(), quantity: z.number().int().optional(), exclude_allergens: z.array(z.string()).optional()
    }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: "dish_id is required and quantity must be an integer" });
    try {
      return response.status(201).json(service.addToCart(response.locals.userId, body.data.dish_id, body.data.quantity, body.data.exclude_allergens));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.delete("/api/cart/items/:dishId", (request, response) => response.json(service.removeFromCart(response.locals.userId, request.params.dishId)));
  app.patch("/api/cart/items/:dishId", (request, response) => {
    const body = z.object({ quantity: z.number().int().min(0).max(50) }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: "quantity must be an integer between 0 and 50" });
    try {
      return response.json(service.setCartItemQuantity(response.locals.userId, request.params.dishId, body.data.quantity));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.post("/api/orders/preview", (request, response) => {
    try {
      return response.json(service.previewOrder(response.locals.userId));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.post("/api/orders", (request, response) => {
    const body = z.object({
      confirmation_id: z.string().min(1),
      confirm_high_value: z.boolean().optional(),
      confirm_over_2000: z.boolean().optional()
    }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: "confirmation_id is required" });
    try {
      return response.status(201).json(service.placeOrder(response.locals.userId, body.data.confirmation_id,
        body.data.confirm_high_value === true || body.data.confirm_over_2000 === true));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.get("/api/orders", (request, response) => {
    try {
      return response.json(service.trackOrder(response.locals.userId));
    } catch (error) {
      return sendError(response, error, 404);
    }
  });
  app.get("/api/orders/history", (request, response) => {
    return response.json({ orders: service.listOrders(response.locals.userId) });
  });
  app.get("/api/orders/:id/stream", (request, response) => {
    response.status(200);
    response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    response.setHeader("Cache-Control", "no-cache, no-transform");
    response.setHeader("Connection", "keep-alive");
    response.flushHeaders();
    let closed = false;
    let lastStatus: string | undefined;
    let timer: NodeJS.Timeout;
    const send = (event: string, value: unknown) => {
      if (!closed) response.write(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`);
    };
    const publish = () => {
      try {
        const order = service.trackOrder(response.locals.userId, request.params.id);
        if (order.status !== lastStatus) {
          lastStatus = order.status;
          send("status", order);
        }
        if (["DELIVERED", "CANCELLED"].includes(order.status)) {
          clearInterval(timer);
          response.end();
        }
      } catch (error) {
        send("error", { error: error instanceof Error ? error.message : "Could not track order" });
        clearInterval(timer);
        response.end();
      }
    };
    timer = setInterval(publish, 1000);
    response.on("close", () => {
      closed = true;
      clearInterval(timer);
    });
    publish();
  });
  app.get("/api/orders/:id", (request, response) => {
    try {
      return response.json(service.trackOrder(response.locals.userId, request.params.id));
    } catch (error) {
      return sendError(response, error, 404);
    }
  });
  app.post("/api/orders/:id/cancel", (request, response) => {
    try {
      return response.json(service.cancelOrder(response.locals.userId, request.params.id));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.post("/api/orders/:id/rate", (request, response) => {
    const body = z.object({
      stars: z.number().int().min(1).max(5),
      feedback: z.string().max(240).optional()
    }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: "stars must be an integer between 1 and 5" });
    try {
      return response.json(service.rateOrder(response.locals.userId, request.params.id, body.data.stars, body.data.feedback));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.get("/api/suggestions", (request, response) => {
    const query = z.object({ weather: z.enum(["clear", "rainy", "hot"]).default("clear") }).safeParse(request.query);
    if (!query.success) return response.status(400).json({ error: "weather must be clear, rainy, or hot" });
    return response.json({ suggestions: service.suggestDishes(response.locals.userId, query.data.weather) });
  });
  app.post("/api/group-orders", (request, response) => {
    try {
      return response.status(201).json(service.createGroupOrder(response.locals.userId));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.get("/api/group-orders/:code", groupRateLimit, (request, response) => {
    try {
      return response.json(service.getGroupOrder(String(request.params.code), response.locals.userId));
    } catch (error) {
      return sendError(response, error, 404);
    }
  });
  app.post("/api/group-orders/:code/items", (request, response) => {
    const body = z.object({ dish_id: z.string(), quantity: z.number().int().min(1).max(50).default(1) }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: "dish_id and a valid quantity are required" });
    try {
      return response.status(201).json(service.addGroupOrderItem(response.locals.userId, request.params.code, body.data.dish_id, body.data.quantity));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.delete("/api/group-orders/:code/items/:dishId", (request, response) => {
    try {
      return response.json(service.removeGroupOrderItem(response.locals.userId, request.params.code, request.params.dishId));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.post("/api/group-orders/:code/merge", (request, response) => {
    try {
      return response.json(service.mergeGroupOrder(response.locals.userId, request.params.code));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.post("/api/chat/reset", (request, response) => {
    resetConversation(response.locals.userId, service);
    return response.json({ status: "ok" });
  });
  app.post("/api/chat", async (request, response) => {
    const body = z.object({ text: z.string().min(1).max(2000) }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: "Enter a message" });
    try {
      return response.json(await answerGenie(service, response.locals.userId, body.data.text));
    } catch (error) {
      return sendError(response, error);
    }
  });
  app.post("/api/chat/stream", (request, response) => {
    const body = z.object({ text: z.string().min(1).max(2000) }).safeParse(request.body);
    if (!body.success) return response.status(400).json({ error: "Enter a message" });
    response.status(200);
    response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    response.setHeader("Cache-Control", "no-cache, no-transform");
    response.setHeader("Connection", "keep-alive");
    response.flushHeaders();
    let disconnected = false;
    response.on("close", () => { disconnected = true; });
    const sendEvent = (event: string, value: unknown) => {
      if (!disconnected) response.write(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`);
    };
    void (async () => {
      try {
        const result = await answerGenie(service, response.locals.userId, body.data.text, (call) => sendEvent("tool", call));
        for (const text of result.reply.match(/\S+\s*/g) ?? []) {
          if (disconnected) return;
          sendEvent("token", { text });
          await new Promise((resolve) => setTimeout(resolve, 6));
        }
        sendEvent("done", { ...result, tool_calls: undefined });
        response.end();
      } catch (error) {
        sendEvent("error", { error: error instanceof Error ? error.message : "Chat request failed" });
        response.end();
      }
    })();
  });

  app.post("/mcp", async (request, response) => {
    const userId = service.authenticate(getBearerToken(request));
    if (!userId) return response.status(401).json({ error: "A valid Twiggy bearer token is required" });
    const server = new McpServer({ name: "twiggy-genie", version: "1.0.0" });
    registerTools(server, service, userId);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    response.on("close", () => {
      void transport.close().catch(() => {});
      void server.close().catch(() => {});
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(request, response, request.body);
    } catch (error) {
      if (!response.headersSent) sendError(response, error, 500);
    }
  });
  app.get("/mcp", (request, response) => {
    if (!service.authenticate(getBearerToken(request))) return response.status(401).json({ error: "A valid Twiggy bearer token is required" });
    return response.status(405).json({ error: "Stateless MCP endpoint accepts POST requests" });
  });

  const buildDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dist");
  if (existsSync(buildDirectory)) {
    app.use(express.static(buildDirectory));
    app.use((request, response, next) => {
      if (request.method === "GET" && !request.path.startsWith("/api") && request.path !== "/mcp") {
        return response.sendFile(resolve(buildDirectory, "index.html"), (error) => {
          if (error) next(error);
        });
      }
      return next();
    });
  }

  return app;
}

const app = createApp();
const port = Number(process.env.PORT ?? 4000);
const server = createServer(app);

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  server.listen(port, () => {
    console.log(`Twiggy Genie API and MCP server listening on http://localhost:${port}`);
  });

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => server.close(() => process.exit(0)));
  }
}
