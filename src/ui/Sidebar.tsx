import React, { useEffect, useState } from "react";
import {
  navItems,
  type Account,
  type Cart,
  type MenuItem,
  type OrderPreview,
  type PageRoute,
  type Profile,
  type RestaurantSummary,
  type Suggestion
} from "./types";

type SidebarProps = {
  open: boolean;
  onClose: () => void;
  route: PageRoute;
  navigate: (route: PageRoute) => void;
  profile: Profile;
  account: Account | null;
  profileReady: boolean;
  cart: Cart;
  activeOrderStatus?: string;
  status: string;
  token: string;
  request: (path: string, init?: RequestInit) => Promise<any>;
  weather: "clear" | "rainy" | "hot";
  setWeather: (weather: "clear" | "rainy" | "hot") => void;
  suggestions: Suggestion[];
  suggestionsLoading: boolean;
  groupCode: string;
  addToGroupOrder: (suggestion: Suggestion) => Promise<void>;
  activePreview: OrderPreview | null;
  previewHighValueApproved: boolean;
  sidebarOrderAction: string | null;
  onAddAndPreview: (dishId: string, quantity: number, label: string) => Promise<boolean>;
  onApproveHighValue: () => void;
  onPlacePreview: () => Promise<void>;
  onDismissPreview: () => void;
  onClearCart: () => Promise<void>;
  onLogOut: () => Promise<void>;
  authLoading: boolean;
};

export function Sidebar(props: SidebarProps) {
  const {
    open, onClose, route, navigate, profile, account, profileReady, cart, activeOrderStatus,
    status, token, request, weather, setWeather, suggestions, suggestionsLoading,
    groupCode, addToGroupOrder, activePreview, previewHighValueApproved, sidebarOrderAction,
    onAddAndPreview, onApproveHighValue, onPlacePreview, onDismissPreview, onClearCart,
    onLogOut, authLoading
  } = props;

  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState("");
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [hiddenUnsafeCount, setHiddenUnsafeCount] = useState(0);
  const [selectedDishId, setSelectedDishId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [quickError, setQuickError] = useState("");
  const [loadingMenu, setLoadingMenu] = useState(false);

  const cartCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);

  // Load safe open restaurants matching the user's current profile.
  useEffect(() => {
    if (!token || !profileReady) return;
    let cancelled = false;
    void request(`/api/restaurants?city=${encodeURIComponent(profile.city)}&max_price=${encodeURIComponent(String(profile.budget))}`)
      .then((list: RestaurantSummary[]) => {
        if (cancelled) return;
        setRestaurants(list);
        setSelectedRestaurantId((current) => {
          if (current && list.some((r) => r.id === current)) return current;
          return list[0]?.id ?? "";
        });
      })
      .catch(() => {
        if (!cancelled) setRestaurants([]);
      });
    return () => { cancelled = true; };
  }, [token, profileReady, profile.city, profile.diet, profile.budget, profile.allergens.join(","), request]);

  // Load safe menu for the selected restaurant.
  useEffect(() => {
    if (!token || !profileReady || !selectedRestaurantId) {
      setMenuItems([]);
      setSelectedDishId("");
      setHiddenUnsafeCount(0);
      return;
    }
    let cancelled = false;
    setLoadingMenu(true);
    setQuickError("");
    void request(`/api/restaurants/${encodeURIComponent(selectedRestaurantId)}/menu`)
      .then((menu: { items: MenuItem[]; hidden_unsafe_item_count: number }) => {
        if (cancelled) return;
        const withinBudget = menu.items.filter((item) => item.price <= profile.budget);
        const list = withinBudget.length > 0 ? withinBudget : menu.items;
        setMenuItems(list);
        setHiddenUnsafeCount(menu.hidden_unsafe_item_count);
        setSelectedDishId((current) => list.some((item) => item.id === current) ? current : (list[0]?.id ?? ""));
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setMenuItems([]);
          setSelectedDishId("");
          setQuickError(error instanceof Error ? error.message : "Could not load menu");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMenu(false);
      });
    return () => { cancelled = true; };
  }, [token, profileReady, selectedRestaurantId, profile.diet, profile.budget, profile.allergens.join(","), request]);

  const selectedDish = menuItems.find((item) => item.id === selectedDishId);
  const selectedRestaurant = restaurants.find((item) => item.id === selectedRestaurantId);

  const handleQuickPreview = async () => {
    if (!selectedDish || !selectedRestaurant) return;
    setQuickError("");
    const ok = await onAddAndPreview(selectedDish.id, quantity, `${selectedDish.name} from ${selectedRestaurant.name}`);
    if (!ok) {
      setQuickError("Could not add this dish. If your cart has another restaurant, clear it first.");
    }
  };

  const handleQuickPick = async (suggestion: Suggestion) => {
    setQuickError("");
    await onAddAndPreview(suggestion.dish_id, 1, `${suggestion.name} from ${suggestion.restaurant_name}`);
  };

  return (
    <>
      {open && <div className="sidebar-backdrop" onClick={onClose} aria-hidden="true" />}
      <aside className={`sidebar ${open ? "drawer-open" : ""}`} aria-label="Navigation and quick order">
        <div className="brand-row">
          <div className="brand-lockup" onClick={() => { navigate("/"); onClose(); }} role="button" tabIndex={0}
            onKeyDown={(event) => { if (event.key === "Enter") { navigate("/"); onClose(); } }}>
            <div className="brand-mark">t</div>
            <div><strong>twiggy</strong><span>GENIE</span></div>
          </div>
          <button className="drawer-close" type="button" onClick={onClose} aria-label="Close panel">×</button>
        </div>

        <nav className="side-nav" aria-label="Main navigation">
          {navItems.map((item) => {
            const active = route === item.path;
            return (
              <button
                key={item.path}
                type="button"
                className={`nav-link ${active ? "active" : ""}`}
                onClick={() => { navigate(item.path); onClose(); }}
                aria-current={active ? "page" : undefined}
              >
                <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                <span>{item.label}</span>
                {item.path === "/cart" && cartCount > 0 && <b className="nav-badge">{cartCount}</b>}
                {item.path === "/orders" && activeOrderStatus && !["DELIVERED", "CANCELLED"].includes(activeOrderStatus) && (
                  <i className="nav-live-dot" title="Active order" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="profile-pill" onClick={() => { navigate("/profile"); onClose(); }} role="button" tabIndex={0}
          onKeyDown={(event) => { if (event.key === "Enter") { navigate("/profile"); onClose(); } }}>
          <div>
            <strong>{account?.is_guest ? "Guest" : (account?.name ?? "Connecting")} · {profile.city}</strong>
            <span>{profile.diet.toUpperCase()} · ₹{profile.budget} cap{profile.allergens.length ? ` · No ${profile.allergens.join(", ")}` : ""}</span>
          </div>
          <em>Edit</em>
        </div>

        <section className="quick-order-panel" aria-label="Choice-only quick order">
          <div className="side-label">QUICK ORDER · CHOICE ONLY</div>
          <p className="quick-order-hint">No typing needed. Every pick passes your diet, allergy & confirmation rules.</p>

          <label className="field-label" htmlFor="qo-restaurant"><span className="step-num">1</span> Restaurant ({restaurants.length} open)</label>
          <select
            id="qo-restaurant"
            value={selectedRestaurantId}
            onChange={(event) => { setSelectedRestaurantId(event.target.value); setQuickError(""); }}
            disabled={!profileReady || restaurants.length === 0}
          >
            {restaurants.length === 0
              ? <option value="">No matching open restaurants</option>
              : restaurants.map((restaurant) => (
                <option key={restaurant.id} value={restaurant.id}>
                  {restaurant.name} ({restaurant.delivery_eta_minutes}m · ★{restaurant.rating})
                </option>
              ))}
          </select>

          <label className="field-label" htmlFor="qo-dish">
            <span><span className="step-num">2</span> Safe dish</span>
            {hiddenUnsafeCount > 0 && <span className="hidden-count">{hiddenUnsafeCount} hidden</span>}
          </label>
          <select
            id="qo-dish"
            value={selectedDishId}
            onChange={(event) => { setSelectedDishId(event.target.value); setQuickError(""); }}
            disabled={!profileReady || loadingMenu || menuItems.length === 0}
          >
            {loadingMenu
              ? <option value="">Loading safe menu…</option>
              : menuItems.length === 0
                ? <option value="">No safe dishes available</option>
                : menuItems.map((dish) => (
                  <option key={dish.id} value={dish.id}>
                    {dish.name} — ₹{dish.price} ({dish.delivery_eta_minutes}m)
                  </option>
                ))}
          </select>

          <div className="quick-qty-row">
            <span className="field-label"><span><span className="step-num">3</span> Quantity</span></span>
            <div className="qty-stepper" role="group" aria-label="Quantity selector">
              <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1}>−</button>
              <select aria-label="Choose quantity" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))}>
                {[1, 2, 3, 4, 5, 6, 8, 10, 15, 20].map((num) => (
                  <option key={num} value={num}>{num}</option>
                ))}
                {![1, 2, 3, 4, 5, 6, 8, 10, 15, 20].includes(quantity) && (
                  <option value={quantity}>{quantity}</option>
                )}
              </select>
              <button type="button" onClick={() => setQuantity((q) => Math.min(50, q + 1))} disabled={quantity >= 50}>＋</button>
            </div>
          </div>

          {selectedDish && (
            <div className="quick-meta">
              <span className={`diet-chip ${selectedDish.veg_type}`}>
                {selectedDish.veg_type === "nonveg" ? "Non-veg" : selectedDish.veg_type === "egg" ? "Egg" : "Veg"}
              </span>
              {selectedDish.jain_friendly && <span className="diet-chip jain">Jain</span>}
              <span>Est. ₹{selectedDish.price * quantity} · {selectedDish.delivery_eta_minutes} min</span>
            </div>
          )}

          {quickError && (
            <div className="quick-error">
              <span>{quickError}</span>
              {cart.items.length > 0 && (
                <button type="button" className="text-button" onClick={() => { void onClearCart(); setQuickError(""); }}>
                  Clear cart
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            className="primary-small quick-preview-btn"
            disabled={!profileReady || !selectedDish || sidebarOrderAction !== null}
            onClick={() => void handleQuickPreview()}
          >
            {sidebarOrderAction === "preview" ? "Preparing preview…" : "Add & preview order"}
          </button>

          {activePreview && (
            <div className="quick-confirm-card" role="region" aria-label="Order confirmation preview">
              <div className="quick-confirm-title">
                <span>PREVIEW READY</span>
                <strong>₹{activePreview.cart.total}</strong>
              </div>
              <div className="quick-confirm-items">
                {activePreview.cart.items.map((item) => (
                  <span key={item.dish_id}>{item.quantity} × {item.name}</span>
                ))}
              </div>
              <div className="quick-confirm-meta">
                ETA ~{activePreview.cart.delivery_eta_minutes ?? "—"} min · Single-use code active
              </div>
              {activePreview.requires_over_2000_confirmation && !previewHighValueApproved ? (
                <button
                  type="button"
                  className="approve-order full-w"
                  disabled={sidebarOrderAction !== null}
                  onClick={onApproveHighValue}
                >
                  Step 1/2: Approve ₹{activePreview.cart.total}
                </button>
              ) : (
                <button
                  type="button"
                  className="place-sidebar-order full-w"
                  disabled={sidebarOrderAction !== null}
                  onClick={() => void onPlacePreview()}
                >
                  {sidebarOrderAction === activePreview.confirmation_id
                    ? "Placing order…"
                    : activePreview.requires_over_2000_confirmation
                      ? "Step 2/2: Confirm & place order"
                      : "Confirm & place order"}
                </button>
              )}
              <button type="button" className="keep-sidebar-order full-w" disabled={sidebarOrderAction !== null} onClick={onDismissPreview}>
                Keep in cart (don't order)
              </button>
            </div>
          )}
        </section>

        <section className="suggestion-panel">
          <div className="suggestion-heading">
            <div className="side-label">SAFE PICKS</div>
            <select aria-label="Weather for suggestions" value={weather} onChange={(event) => setWeather(event.target.value as typeof weather)}>
              <option value="clear">Clear</option>
              <option value="rainy">Rainy</option>
              <option value="hot">Hot</option>
            </select>
          </div>
          {suggestionsLoading && <div className="suggestion-empty">Finding safe picks…</div>}
          {!suggestionsLoading && suggestions.length === 0 && (
            <div className="suggestion-empty">No picks match your current profile.</div>
          )}
          {suggestions.map((suggestion) => (
            <div className="suggestion-pick" key={suggestion.dish_id}>
              <button
                type="button"
                disabled={sidebarOrderAction !== null}
                onClick={() => void handleQuickPick(suggestion)}
              >
                <strong>{suggestion.name}</strong>
                <span>
                  {suggestion.restaurant_name} · ₹{suggestion.price}
                  {suggestion.delivery_eta_minutes ? ` · ${suggestion.delivery_eta_minutes}m` : ""}
                  {suggestion.spice_level ? ` · Spice ${suggestion.spice_level}/5` : ""}
                </span>
              </button>
              {groupCode && (
                <button
                  type="button"
                  className="group-add"
                  onClick={() => void addToGroupOrder(suggestion)}
                  aria-label={`Add ${suggestion.name} to group`}
                  title="Add to group order"
                >＋</button>
              )}
            </div>
          ))}
        </section>

        <div className="sidebar-bottom">
          <span className="status-dot" />
          <span className="status-text">{status}</span>
          {account && !account.is_guest ? (
            <button type="button" className="sidebar-logout-btn" disabled={authLoading} onClick={() => { onClose(); void onLogOut(); }}>
              Log out
            </button>
          ) : (
            <span className="secure-label">SECURE</span>
          )}
        </div>
      </aside>
    </>
  );
}
