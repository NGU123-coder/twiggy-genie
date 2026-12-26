# Architecture

## Components and request flow

```text
Genie React app ── /api/chat/stream ──> deterministic planner ──> commerce service
MCP client ────── POST /mcp ─────────> typed MCP tools ────────> commerce service
                                                        ├─ restaurant and dish data
                                                        └─ isolated users, carts, orders
```

- `src/domain.ts` owns user identity/profile state, persistent hashed bearer tokens, restaurant and menu search, ETA, diet/allergen checks, carts, order history, group orders, confirmations, and order lifecycle transitions.
- `src/server.ts` exposes REST, SSE, and stateless Streamable HTTP MCP (with clean per-request server/transport shutdown). Each authenticated request derives its user ID from the bearer token; order placement cannot supply a delivery address.
- `src/genie.ts` interprets common food constraints, cuisines, restaurant names, plural/word/Hinglish quantities, safe cart edits with rollback, preference-memory requests, and confirmation turns. It calls the same domain operations as MCP and tracks high-value approval explicitly.
- `src/main.tsx`, `src/ui/Sidebar.tsx`, `src/ui/CartPanel.tsx`, and `src/ui/types.ts` render the mobile-responsive profile drawer (including delivery area selection for ETA), chat/tool traces, profile-safe suggestions, voice controls, accurate veg/egg/non-veg cart indicators, order history with cancel actions, shareable group-order links (`?group=CODE`) with host-gated merge, and live status events.

## Safety boundaries

The commerce layer enforces profile diet and normalized allergen restrictions when searching, adding items, previewing, merging group orders, and placing orders. Jain dishes must be explicitly marked Jain-friendly. Every group item is rechecked against the host's profile before merge. Restaurant descriptions pass through a server-side sanitizer before appearing in search or menu results.

An order's address is copied from the authenticated user's profile (or the profile's city delivery-area fallback when no address is configured). The order endpoint does not accept an address override.

## Confirmation and ordering

`preview_order` creates a cryptographically random confirmation ID stored server-side with the user ID, exact cart snapshot, total, and five-minute expiration. Edits to a cart or profile invalidate previews, and placement consumes a valid ID once. A total above ₹2,000 also requires explicit `confirm_high_value: true`. Genie shows a preview and waits for affirmative confirmation; for a high-value order it obtains one approval for the amount and then asks again before placement.

## Order lifecycle and live updates

Order status advances with elapsed time through `PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, and `DELIVERED`. `GET /api/orders/:id/stream` emits status changes as server-sent events, which the UI uses to update the chat and order tracker. Cancellation is allowed before preparation begins.

## Preference memory, groups, and suggestions

“My usual” is calculated from the user's past orders: the most frequently ordered restaurant and its most ordered dish. “Repeat last order” restores the latest order's items and quantities. Both paths revalidate current restrictions and use a fresh preview/confirmation; no order is placed automatically.

Group orders use an unguessable 12-hex-char share code (and `?group=CODE` invite link). Members can add safe dishes from the host's delivery city and one restaurant; the API returns `is_host` so only the host sees the merge action, and the host's profile is rechecked when the group is merged into the host cart. Weather and time-of-day suggestions are deterministic and filtered by the authenticated user's diet, allergens, city, and budget.

## Walkthrough answers

1. **Why does `confirmation_id` live in code?** The model and MCP caller are untrusted. Keeping the ID server-side binds approval to one user, cart snapshot, total, and expiry, prevents guessed/replayed IDs, and makes cart edits invalidate approval. The model cannot manufacture or silently reuse the authority to place an order.
2. **How does Genie decide to ask versus act?** It asks a clarifying question when a request has no actionable dish/cuisine or meaningful constraint. Otherwise it searches and filters using profile and request constraints, adds only a code-verified safe dish, and displays a cart preview. It never places on the initial request; high-value carts require the additional approval step.
3. **What is one real eval failure, and what changed?** Intent 5 expects a high-value paneer-biryani order in Pune, but the supplied Pune menu contains no paneer biryani. Genie refuses rather than inventing a substitute. The eval was expanded to all 40 intents and now reports the mismatch explicitly; the catalog and safety behavior were not falsified to turn it into a pass.

## Deployment tradeoffs

Render deployment is described in `README.md` and configured by `render.yaml`. JSON state is written under `TWIGGY_DATA_DIR`; the Blueprint mounts a persistent disk there. The seeded catalog remains read-only JSON in `data/`. The deterministic planner requires no model key and estimates $0 model cost. A production service should additionally protect the open evaluation-token endpoint and add controls such as rate limiting, payment handling, address verification, and durable queueing.
