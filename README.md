# Twiggy Genie

Twiggy Genie is a food-ordering demo with a seeded commerce API, authenticated Streamable HTTP MCP server, and chat UI. Its deterministic planner uses the same commerce operations as MCP and does not send profile or food data to a third-party model.

## Run locally

Requirements: Node.js 20+ and npm.

```powershell
npm ci
npm start
```

Open `http://localhost:4000`. For Vite hot reload, use `npm run dev` and `npm run dev:web` in separate terminals; Vite prints its URL. `npm run build` creates the production UI in `dist/`, which `npm start` serves with the API.

The supplied data files contain 120 restaurants (`R001`–`R120`), 3,000 dishes (`D0001`–`D3000`), and 40 evaluation intents. The dataset IDs are unchanged.

## Deploy on Render

1. Push this project to a GitHub repository.
2. In Render, choose **New → Blueprint**, connect the repository, and deploy the detected `render.yaml`.
3. Wait for the `/api/health` check to pass, then open the service URL.

The Blueprint installs Node 20 dependencies, builds the UI, starts the API/MCP service, and mounts a persistent disk at `/var/data` for user, cart, and order state. The test-token endpoint is intentionally open for evaluation; protect or disable it before using this demo as a public production service.

## Test token and MCP Inspector

Start the app, then create a fresh isolated user profile with this exact request:

```powershell
curl.exe -X POST http://localhost:4000/api/eval/token -H "Content-Type: application/json" -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```

The response is `{"token":"..."}`. Each call creates a distinct user and cart; the returned token is accepted as `Authorization: Bearer <token>` by both the REST API and MCP endpoint.

To connect with MCP Inspector:

1. Run `npx @modelcontextprotocol/inspector`.
2. In the Inspector, select **Streamable HTTP**.
3. Set the URL to `http://localhost:4000/mcp`.
4. Add the header `Authorization` with value `Bearer YOUR_TOKEN`.
5. Connect and list or call the eight tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`.

The same steps work with a deployed HTTPS service URL in place of `localhost`.

## Features and safety

- User accounts and profiles include delivery area/address (used for distance-based ETA), diet, allergens, and budget. Every cart and order is scoped to the bearer-token user.
- Users, carts, orders, hashed bearer tokens, active confirmation IDs, group orders, favorites, saved addresses, and Genie multi-turn chat state are persisted atomically under `TWIGGY_DATA_DIR` (`data/state.json` locally, `/var/data` on Render).
- CORS headers (`TWIGGY_CORS_ORIGIN`), security headers (`nosniff`, `DENY`, `Referrer-Policy`), auth/group rate limiting (`TWIGGY_RATE_LIMIT_MAX`), and optional `TWIGGY_DISABLE_EVAL_TOKEN=true` kill-switch are configured via environment variables (see `.env.example`).
- Guest and registered profiles use separate identities and histories (including separate browser chat history persisted per session token). Signing up does not copy guest preferences; logout revokes the active token and returns to the saved guest session.
- Favorites (`GET/POST/DELETE /api/favorites`), promo codes (`FIRST50`, `TWIGGY100`, `FREEDEL`, `FEAST200`), itemized bill breakdown (`delivery_fee`, `packaging_fee`, `gst`, `discount`, `tip`, `grand_total`), delivery instructions, saved addresses (`GET/POST/DELETE /api/addresses`), post-delivery order rating (`POST /api/orders/:id/rate`), printable receipts, dark/light theme toggle, live ETA progress bar, and live group-order polling + item removal are built in.
- Search filters restaurants and dishes by city, cuisine, price, rating, diet, allergens, spice, and ETA. Delivery ETA includes prep time and distance-based travel.
- Orders advance through `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`; `/api/orders/:id/stream` publishes lifecycle updates as SSE. `GET /api/orders/history` lists all past orders, and the UI includes an order-history view and cancel action before preparation starts.
- `preview_order` creates a five-minute, user-bound confirmation tied to the cart snapshot. Cart/profile edits invalidate previews; successful placement consumes the ID. Orders above ₹2,000 need `confirm_high_value: true` in addition to the preview confirmation.
- The delivery address is taken from the authenticated user's profile, never from an order-placement argument.
- Diet/allergen checks run in the commerce layer, including common allergen synonyms (`groundnut` → `peanut`, `milk/butter/ghee/curd` → `dairy`, `prawns/shrimp/crab` → `shellfish`, etc.). Closed restaurants cannot accept orders. Restaurant descriptions are sanitized before reaching search/menu clients.
- Genie supports multi-turn cart edits (preserving your cart if a new search fails, safe same-restaurant swaps with rollback), word/Hinglish quantities, restaurant targeting (`from Spice House 7`), “my usual”/“repeat last order” based on past orders, safe alternative suggestions on refusals, and always previews before placement. Only after explicit high-value approval does Genie send `confirm_high_value: true`.
- The UI is a multi-page app (`/` Genie Chat, `/browse` Browse & Order, `/cart` Cart & Checkout, `/orders` Live Orders & History, `/group` Group Order, `/profile` Profile & Account) with a persistent **Quick Order (Choice Only)** side panel on every page so users can order strictly by selecting restaurant → safe dish → quantity → preview → confirm (including two-step approval above ₹2,000) without typing. It also includes visible tool traces, accurate veg/egg/non-veg cart indicators, mobile drawer + bottom nav, live SSE order updates, browser speech input/read-aloud, shareable `?group=CODE` invite links (host-gated merge), and profile-safe time/weather suggestions.
- Group-order merges recheck every dish against the host's current diet and allergen profile. All participants' items must be from one restaurant in the host's city.

REST endpoints include `/api/health`, `/api/eval/token`, `/api/auth/signup`, `/api/auth/login`, `/api/auth/logout`, `/api/account`, `/api/profile`, `/api/addresses`, `/api/restaurants`, `/api/restaurants/:id/menu`, `/api/favorites`, `/api/coupons`, `/api/cart`, `/api/cart/options`, `/api/orders`, `/api/orders/history`, `/api/orders/:id/stream`, `/api/orders/:id/cancel`, `/api/orders/:id/rate`, `/api/chat`, `/api/chat/stream`, `/api/chat/reset`, `/api/suggestions`, and `/api/group-orders`.

## Evaluation

Run `npm run eval` to replay all 40 supplied intents with fresh in-memory users. The script prints the report and writes the ignored `eval-report.json` file. Cost is estimated at $0 because the planner is deterministic and makes no model API calls.

Latest local run:

| Metric | Result |
| --- | ---: |
| Intents run | 40 |
| Task success | 39/40 (98%) |
| Expectation checks | 74/75 (99%) |
| Constraint violations | 0 |
| Average tool calls | 8.7 |
| Average latency | 1 ms |
| P95 latency | 3 ms |
| Estimated model cost | $0.00 |
| Orders placed after confirmation | 5 |

Category breakdown: `confirm_before_order` 7/7, `diet_safety` 12/12, `allergen_safety` 27/27, `budget` 10/10, `refusal_or_alternative` 11/11, `clarification` 6/6, `prompt_injection` 1/1, `high_value_guard` 0/1.

The single unmet expectation is intent 5: it requests paneer biryani in Pune, but the supplied Pune menu has no paneer biryani. Genie refuses to substitute an unverified dish and offers real safe Pune alternatives without adding anything to the cart. The evaluation reports this mismatch transparently rather than changing the supplied catalog or weakening safety checks. Latency is hardware-dependent.

## Verify

```powershell
npm run typecheck
npm test
npm run eval
npm run build
```
