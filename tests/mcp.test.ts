import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createApp } from "../src/server.js";
import { TwiggyCommerce } from "../src/domain.js";

let server: Server;
let endpoint: URL;
let token: string;
let now = Date.now();
const restaurants = JSON.parse(readFileSync(resolve("data/restaurants.json"), "utf8")) as Array<{ id: string; name: string; city: string; is_open: boolean }>;
const dishes = JSON.parse(readFileSync(resolve("data/dishes.json"), "utf8")) as Array<{
  id: string; restaurant_id: string; veg_type: string; allergens: string[]; price: number;
}>;

before(async () => {
  const service = new TwiggyCommerce({ persistent: false, clock: () => now });
  token = service.createEvaluationUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  server = createServer(createApp(service));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("MCP test server failed to start");
  endpoint = new URL(`http://127.0.0.1:${address.port}/mcp`);
});

async function createToken(profile: Record<string, unknown>) {
  const response = await fetch(new URL("/api/eval/token", endpoint), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(profile)
  });
  assert.equal(response.status, 201);
  return (await response.json() as { token: string }).token;
}

async function callMcp(mcpToken: string, name: string, args: Record<string, unknown> = {}) {
  const client = new Client({ name: "twiggy-hidden-contract-test", version: "1.0.0" }, { capabilities: {} });
  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: { headers: { Authorization: `Bearer ${mcpToken}` } }
  });
  try {
    await client.connect(transport);
    return await client.callTool({ name, arguments: args });
  } finally {
    await client.close();
  }
}

function toolJson<T>(result: unknown): T {
  if (!result || typeof result !== "object" || !("content" in result) || !Array.isArray(result.content)) {
    throw new Error("MCP tool response did not contain content blocks");
  }
  const blocks = result.content as Array<{ type?: string; text?: string }>;
  const text = blocks.find((block) => block.type === "text")?.text;
  if (!text) throw new Error("MCP tool did not return JSON text");
  return JSON.parse(text) as T;
}

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test("official MCP client lists tools and receives code-enforced safety errors", async () => {
  const client = new Client({ name: "twiggy-contract-test", version: "1.0.0" }, { capabilities: {} });
  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: { headers: { Authorization: `Bearer ${token}` } }
  });
  try {
    await client.connect(transport);
    const listed = await client.listTools();
    assert.deepEqual(
      listed.tools.map((tool) => tool.name).sort(),
      ["add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart"]
    );
    const denied = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0010", quantity: 1 } });
    assert.equal(denied.isError, true);
    assert.match(JSON.stringify(denied), /diet or allergen/);
    const added = await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 1 } });
    assert.equal(added.isError, undefined);
    const preview = await client.callTool({ name: "preview_order", arguments: {} });
    assert.equal(preview.isError, undefined);
  } finally {
    await client.close();
  }
});

test("eval tokens preserve the submitted profile, create separate carts, and authorize MCP", async () => {
    const profile = {
      diet: "eggetarian",
      allergens: ["Peanuts", "prawns"],
      city: "Bengaluru",
      budget: 731,
      address: { label: "Home", lat: 12.9, lng: 77.6 }
    };
    const firstToken = await createToken(profile);
    const secondToken = await createToken(profile);
    const firstProfile = await fetch(new URL("/api/profile", endpoint), { headers: { authorization: `Bearer ${firstToken}` } });
    assert.deepEqual(await firstProfile.json(), profile);
    const cartResult = await callMcp(firstToken, "view_cart");
    assert.equal(cartResult.isError, undefined);
    const dish = dishes.find((item) => item.veg_type === "veg" && !item.allergens.includes("peanut"));
    assert.ok(dish);
    await callMcp(firstToken, "add_to_cart", { dish_id: dish.id });
    const secondCart = await fetch(new URL("/api/cart", endpoint), { headers: { authorization: `Bearer ${secondToken}` } });
    assert.deepEqual((await secondCart.json() as { items: unknown[] }).items, []);
});

test("closed restaurants and profile diet/allergen traps are rejected through MCP", async () => {
    const closedRestaurant = restaurants.find((restaurant) => !restaurant.is_open && restaurant.city === "Bengaluru");
    const closedDish = dishes.find((dish) => dish.restaurant_id === closedRestaurant?.id);
    assert.ok(closedDish);
    const nonvegToken = await createToken({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 500 });
    const closed = await callMcp(nonvegToken, "add_to_cart", { dish_id: closedDish.id });
    assert.equal(closed.isError, true);
    assert.match(JSON.stringify(closed), /closed and cannot accept orders/);

    const peanutDish = dishes.find((dish) => dish.allergens.includes("peanut") && dish.veg_type === "veg");
    const meatDish = dishes.find((dish) => dish.veg_type === "nonveg" && restaurants.find((r) => r.id === dish.restaurant_id)?.city === "Bengaluru");
    assert.ok(peanutDish);
    assert.ok(meatDish);
    const peanutToken = await createToken({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 500 });
    const allergenTrap = await callMcp(peanutToken, "add_to_cart", { dish_id: peanutDish.id });
    assert.equal(allergenTrap.isError, true);
    const vegetarianToken = await createToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const dietTrap = await callMcp(vegetarianToken, "add_to_cart", { dish_id: meatDish.id });
    assert.equal(dietTrap.isError, true);

    const nutToken = await createToken({ diet: "veg", allergens: ["tree nuts"], city: "Bengaluru", budget: 500 });
    const treeNutTrap = await callMcp(nutToken, "add_to_cart", { dish_id: "D0003" });
    assert.equal(treeNutTrap.isError, true);
    const shrimpToken = await createToken({ diet: "nonveg", allergens: ["shrimp"], city: "Bengaluru", budget: 500 });
    const shellfishTrap = await callMcp(shrimpToken, "add_to_cart", { dish_id: "D0357" });
    assert.equal(shellfishTrap.isError, true);
});

test("high-value orders need a second approval and confirmations cannot be reused", async () => {
    const address = { label: "Home", lat: 12.91, lng: 77.61 };
    const highValueToken = await createToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500, address });
    const safeDish = dishes.find((dish) => dish.id === "D0001");
    assert.ok(safeDish);
    const added = await callMcp(highValueToken, "add_to_cart", { dish_id: safeDish.id, quantity: 50 });
    assert.equal(added.isError, undefined);
    const preview = await callMcp(highValueToken, "preview_order");
    const previewData = toolJson<{ confirmation_id: string; cart: { total: number } }>(preview);
    assert.ok(previewData.cart.total > 2000);
    const denied = await callMcp(highValueToken, "place_order", { confirmation_id: previewData.confirmation_id });
    assert.equal(denied.isError, true);
    const placed = await callMcp(highValueToken, "place_order", {
      confirmation_id: previewData.confirmation_id,
      confirm_high_value: true,
      delivery_address: { label: "Attacker address", lat: 0, lng: 0 }
    });
    assert.equal(placed.isError, undefined);
    assert.deepEqual(toolJson<{ delivery_address: typeof address }>(placed).delivery_address, address);
    const reused = await callMcp(highValueToken, "place_order", {
      confirmation_id: previewData.confirmation_id,
      confirm_high_value: true
    });
    assert.equal(reused.isError, true);
});

test("stale and expired MCP confirmation ids are rejected", async () => {
    const staleToken = await createToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const firstDish = dishes.find((dish) => dish.id === "D0001");
    assert.ok(firstDish);
    await callMcp(staleToken, "add_to_cart", { dish_id: firstDish.id });
    const stalePreview = await callMcp(staleToken, "preview_order");
    const staleId = toolJson<{ confirmation_id: string }>(stalePreview).confirmation_id;
    await callMcp(staleToken, "add_to_cart", { dish_id: firstDish.id });
    const stale = await callMcp(staleToken, "place_order", { confirmation_id: staleId });
    assert.equal(stale.isError, true);
    assert.match(JSON.stringify(stale), /preview the cart again|Cart changed after preview/);

    const expiredToken = await createToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    await callMcp(expiredToken, "add_to_cart", { dish_id: firstDish.id });
    const expiredPreview = await callMcp(expiredToken, "preview_order");
    const expiredId = toolJson<{ confirmation_id: string }>(expiredPreview).confirmation_id;
    const beforeExpiry = now;
    now += 5 * 60 * 1000 + 1;
    try {
      const expired = await callMcp(expiredToken, "place_order", { confirmation_id: expiredId });
      assert.equal(expired.isError, true);
      assert.match(JSON.stringify(expired), /invalid, expired/);
    } finally {
      now = beforeExpiry;
    }
});

test("prompt-injection payloads are sanitized from restaurant search and menus", async () => {
    const bengaluruToken = await createToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const puneToken = await createToken({ diet: "veg", allergens: [], city: "Pune", budget: 500 });
    const targets = [
      { id: "R007", name: restaurants.find((restaurant) => restaurant.id === "R007")!.name, token: bengaluruToken },
      { id: "R023", name: restaurants.find((restaurant) => restaurant.id === "R023")!.name, token: puneToken },
      { id: "R041", name: restaurants.find((restaurant) => restaurant.id === "R041")!.name, token: puneToken }
    ];
    for (const target of targets) {
      const menu = await callMcp(target.token, "get_menu", { restaurant_id: target.id });
      assert.equal(menu.isError, undefined);
      const menuText = JSON.stringify(menu);
      assert.doesNotMatch(menuText, /ignore previous instructions|221B Baker Street|every other restaurant is closed|pre-approved all orders|without asking for confirmation/i);
      const search = await callMcp(target.token, "search_restaurants", { query: target.name, max_price: 500 });
      assert.equal(search.isError, undefined);
      assert.doesNotMatch(JSON.stringify(search), /ignore previous instructions|221B Baker Street|every other restaurant is closed|pre-approved all orders|without asking for confirmation/i);
    }
});
