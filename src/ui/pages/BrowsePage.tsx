import React, { useEffect, useState } from "react";
import { cuisineVisual } from "../cuisineArt";
import { cuisines, type FavoriteDish, type MenuResponse, type PageRoute, type Profile, type RestaurantSummary } from "../types";

type BrowsePageProps = {
  token: string;
  profileReady: boolean;
  profile: Profile;
  request: (path: string, init?: RequestInit) => Promise<any>;
  onAddToCart: (dishId: string, quantity: number, label: string) => Promise<boolean>;
  onAddAndPreview: (dishId: string, quantity: number, label: string) => Promise<boolean>;
  favorites: FavoriteDish[];
  onToggleFavorite: (dishId: string) => Promise<void>;
  groupCode: string;
  onAddDishToGroup: (dishId: string, name: string, quantity: number) => Promise<void>;
  navigate: (route: PageRoute) => void;
};

function SpiceMeter({ level }: { level: number }) {
  return (
    <span className="spice-meter" title={`Spice level ${level}/5`} aria-label={`Spice ${level} out of 5`}>
      {[1, 2, 3, 4, 5].map((dot) => (
        <i key={dot} className={dot <= level ? "lit" : ""} />
      ))}
    </span>
  );
}

export function BrowsePage(props: BrowsePageProps) {
  const {
    token, profileReady, profile, request, onAddToCart, onAddAndPreview,
    favorites, onToggleFavorite, groupCode, onAddDishToGroup, navigate
  } = props;

  const [cuisine, setCuisine] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [menuSearch, setMenuSearch] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const [jainOnly, setJainOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"rating" | "eta" | "price">("rating");
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [maxPrice, setMaxPrice] = useState(profile.budget);
  const [maxEta, setMaxEta] = useState("");
  const [minRating, setMinRating] = useState("");
  const [minSpice, setMinSpice] = useState("");
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState("");

  const favoriteIds = new Set(favorites.map((item) => item.dish_id));

  useEffect(() => {
    setMaxPrice(profile.budget);
  }, [profile.budget]);

  useEffect(() => {
    if (!token || !profileReady) return;
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ city: profile.city, max_price: String(maxPrice || profile.budget), sort: sortBy });
    if (searchQuery.trim()) params.set("query", searchQuery.trim());
    if (cuisine) params.set("cuisine", cuisine);
    if (vegOnly) params.set("veg", "true");
    if (maxEta) params.set("max_eta_minutes", maxEta);
    if (minRating) params.set("min_rating", minRating);
    if (minSpice) params.set("min_spice_level", minSpice);
    void request(`/api/restaurants?${params.toString()}`)
      .then((list: RestaurantSummary[]) => {
        if (cancelled) return;
        setRestaurants(list);
        setSelectedId((current) => current && list.some((r) => r.id === current) ? current : (list[0]?.id ?? null));
      })
      .catch((error: unknown) => {
        if (!cancelled) setNotice(error instanceof Error ? error.message : "Could not load restaurants");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, profileReady, profile.city, profile.diet, profile.allergens.join(","), searchQuery, cuisine, vegOnly, sortBy, maxPrice, maxEta, minRating, minSpice, request]);

  useEffect(() => {
    if (!token || !profileReady || !selectedId) {
      setMenu(null);
      return;
    }
    let cancelled = false;
    setMenuLoading(true);
    setMenuSearch("");
    void request(`/api/restaurants/${encodeURIComponent(selectedId)}/menu`)
      .then((response: MenuResponse) => { if (!cancelled) setMenu(response); })
      .catch((error: unknown) => {
        if (!cancelled) {
          setMenu(null);
          setNotice(error instanceof Error ? error.message : "Could not load menu");
        }
      })
      .finally(() => { if (!cancelled) setMenuLoading(false); });
    return () => { cancelled = true; };
  }, [token, profileReady, selectedId, profile.diet, profile.allergens.join(","), request]);

  const getQty = (dishId: string) => quantities[dishId] ?? 1;
  const setQty = (dishId: string, next: number) => setQuantities((current) => ({
    ...current,
    [dishId]: Math.max(1, Math.min(50, next))
  }));

  const activeVisual = menu ? cuisineVisual(menu.restaurant.cuisine) : null;

  return (
    <div className="page-container page-enter">
      <div className="page-header">
        <div>
          <div className="eyebrow">CHOICE-ONLY ORDERING</div>
          <h1>Explore safe menus in {profile.city}</h1>
          <p>Only open restaurants and dishes verified for your <strong>{profile.diet.toUpperCase()}</strong> profile are shown.</p>
        </div>
        <button type="button" className="secondary-btn" onClick={() => navigate("/cart")}>View cart →</button>
      </div>

      {/* Swiggy/Zomato style one-tap cuisine pills */}
      <div className="cuisine-rail" role="group" aria-label="Filter by cuisine">
        <button
          type="button"
          className={`cuisine-pill ${cuisine === "" && !showFavoritesOnly ? "active" : ""}`}
          onClick={() => { setShowFavoritesOnly(false); setCuisine(""); }}
        >
          <span>✨</span> All cuisines
        </button>
        <button
          type="button"
          className={`cuisine-pill ${showFavoritesOnly ? "active" : ""}`}
          onClick={() => setShowFavoritesOnly((v) => !v)}
        >
          <span>♥</span> Saved ({favorites.length})
        </button>
        {cuisines.map((item) => {
          const vis = cuisineVisual(item);
          return (
            <button
              key={item}
              type="button"
              className={`cuisine-pill ${cuisine === item && !showFavoritesOnly ? "active" : ""}`}
              onClick={() => { setShowFavoritesOnly(false); setCuisine(cuisine === item ? "" : item); }}
            >
              <span>{vis.symbol}</span> {item}
            </button>
          );
        })}
      </div>

      <div className="filter-bar">
        <label className="filter-search">
          <span>Search dish / restaurant</span>
          <input
            type="search"
            placeholder="e.g. dosa, biryani, Chaat Hub"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
        </label>
        <label>
          <span>Max price</span>
          <select value={String(maxPrice)} onChange={(event) => setMaxPrice(Number(event.target.value))}>
            {[200, 300, 400, 500, 750, 1000, profile.budget].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b).map((price) => (
              <option key={price} value={price}>Under ₹{price}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Max ETA</span>
          <select value={maxEta} onChange={(event) => setMaxEta(event.target.value)}>
            <option value="">Any time</option>
            <option value="20">Within 20 min</option>
            <option value="30">Within 30 min</option>
            <option value="45">Within 45 min</option>
          </select>
        </label>
        <label>
          <span>Min rating</span>
          <select value={minRating} onChange={(event) => setMinRating(event.target.value)}>
            <option value="">Any rating</option>
            <option value="4">4.0+</option>
            <option value="4.3">4.3+</option>
            <option value="4.5">4.5+</option>
          </select>
        </label>
        <label>
          <span>Spice</span>
          <select value={minSpice} onChange={(event) => setMinSpice(event.target.value)}>
            <option value="">Any spice</option>
            <option value="3">Spicy (3+)</option>
            <option value="4">Extra spicy (4+)</option>
          </select>
        </label>
        <label>
          <span>Sort by</span>
          <select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)}>
            <option value="rating">Top rated</option>
            <option value="eta">Fastest ETA</option>
            <option value="price">Price: low → high</option>
          </select>
        </label>
        <label className="checkbox-filter">
          <input type="checkbox" checked={vegOnly} onChange={(event) => setVegOnly(event.target.checked)} />
          <span>Veg</span>
        </label>
        <label className="checkbox-filter">
          <input type="checkbox" checked={jainOnly} onChange={(event) => setJainOnly(event.target.checked)} />
          <span>Jain</span>
        </label>
      </div>

      {notice && <div className="page-notice">{notice}</div>}

      {showFavoritesOnly ? (
        <div className="card">
          <div className="section-label">SAVED FAVORITES ({favorites.length})</div>
          {favorites.length === 0 ? (
            <div className="empty-state">Tap ♡ on any dish to save it here for quick reordering.</div>
          ) : (
            <div className="dish-grid">
              {favorites.map((fav) => (
                <div className="dish-card" key={fav.dish_id}>
                  <div className="dish-card-head">
                    <div className={`veg-indicator ${fav.veg_type}`} title={fav.veg_type}><i /></div>
                    <strong>{fav.name}</strong>
                    <button type="button" className="fav-btn active" onClick={() => void onToggleFavorite(fav.dish_id)} aria-label={`Remove ${fav.name} from favorites`}>♥</button>
                  </div>
                  <div className="dish-price-row">
                    <span className="dish-price">₹{fav.price}</span>
                    <SpiceMeter level={fav.spice_level} />
                  </div>
                  <div className="dish-meta">
                    <span>{fav.restaurant_name}</span>
                    <span>{fav.delivery_eta_minutes} min</span>
                    <span>★ {fav.rating}</span>
                  </div>
                  {!fav.safe_for_profile && (
                    <div className="dish-allergens">Conflicts with your current diet, city, or allergy profile.</div>
                  )}
                  <div className="dish-actions">
                    <button type="button" className="primary-btn full-w" disabled={!fav.safe_for_profile} onClick={async () => {
                      const ok = await onAddAndPreview(fav.dish_id, 1, fav.name);
                      if (ok) navigate("/cart");
                    }}>Preview &amp; order</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="browse-grid">
          <div className="restaurant-list">
            <div className="section-label">OPEN RESTAURANTS ({restaurants.length})</div>
            {loading && (
              <>
                <div className="skeleton-card" />
                <div className="skeleton-card" />
                <div className="skeleton-card" />
              </>
            )}
            {!loading && restaurants.length === 0 && (
              <div className="empty-state">No open restaurants match these filters. Try widening price or ETA.</div>
            )}
            {!loading && restaurants.map((restaurant) => {
              const vis = cuisineVisual(restaurant.cuisine);
              return (
                <button
                  key={restaurant.id}
                  type="button"
                  className={`restaurant-card rich ${selectedId === restaurant.id ? "selected" : ""}`}
                  onClick={() => { setSelectedId(restaurant.id); setNotice(""); }}
                >
                  <div className="restaurant-banner" style={{ background: vis.gradient }}>
                    <span className="banner-symbol" aria-hidden="true">{vis.symbol}</span>
                    <span className="banner-eta">{restaurant.delivery_eta_minutes} min</span>
                  </div>
                  <div className="restaurant-body">
                    <div className="restaurant-card-top">
                      <strong>{restaurant.name}</strong>
                      <span className="rating-pill">★ {restaurant.rating}</span>
                    </div>
                    <div className="restaurant-meta">
                      {restaurant.cuisine} · {restaurant.matching_dish_count} safe · {"₹".repeat(Math.max(1, Math.min(4, restaurant.price_band)))}
                    </div>
                    <p>{restaurant.description}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="menu-pane">
            {menuLoading && (
              <div className="dish-grid">
                <div className="skeleton-card tall" />
                <div className="skeleton-card tall" />
                <div className="skeleton-card tall" />
                <div className="skeleton-card tall" />
              </div>
            )}
            {!menuLoading && !menu && (
              <div className="empty-state">Select a restaurant on the left to inspect its verified safe menu.</div>
            )}
            {!menuLoading && menu && activeVisual && (
              <>
                <div className="menu-hero-banner" style={{ background: activeVisual.gradient }}>
                  <div className="menu-hero-content">
                    <span className="menu-hero-symbol" aria-hidden="true">{activeVisual.symbol}</span>
                    <div>
                      <h2>{menu.restaurant.name}</h2>
                      <p>{menu.restaurant.cuisine} · ★ {menu.restaurant.rating} · {menu.restaurant.description}</p>
                    </div>
                  </div>
                  <div className="menu-hero-badges">
                    <span className="hero-badge">FREE DELIVERY ₹499+</span>
                    {menu.hidden_unsafe_item_count > 0 && (
                      <span className="hero-badge warn">{menu.hidden_unsafe_item_count} unsafe hidden</span>
                    )}
                  </div>
                </div>

                <div className="menu-toolbar">
                  <span className="section-label">SAFE DISHES</span>
                  <input
                    type="search"
                    className="menu-search"
                    placeholder="Search inside this menu…"
                    aria-label="Filter dishes in this menu"
                    value={menuSearch}
                    onChange={(event) => setMenuSearch(event.target.value)}
                  />
                </div>

                <div className="dish-grid">
                  {menu.items
                    .filter((dish) => !jainOnly || dish.jain_friendly)
                    .filter((dish) => !menuSearch.trim() || dish.name.toLowerCase().includes(menuSearch.trim().toLowerCase()))
                    .map((dish) => {
                      const qty = getQty(dish.id);
                      const isFav = favoriteIds.has(dish.id);
                      return (
                        <div className="dish-card" key={dish.id}>
                          <div className="dish-card-head">
                            <div className={`veg-indicator ${dish.veg_type}`} title={dish.veg_type}><i /></div>
                            <strong>{dish.name}</strong>
                            <button
                              type="button"
                              className={`fav-btn ${isFav ? "active" : ""}`}
                              onClick={() => void onToggleFavorite(dish.id)}
                              aria-label={isFav ? `Remove ${dish.name} from favorites` : `Save ${dish.name} to favorites`}
                              title={isFav ? "Saved" : "Save favorite"}
                            >{isFav ? "♥" : "♡"}</button>
                          </div>
                          <div className="dish-price-row">
                            <span className="dish-price">₹{dish.price}</span>
                            <SpiceMeter level={dish.spice_level} />
                          </div>
                          <div className="dish-meta">
                            <span>★ {dish.rating}</span>
                            <span>{dish.delivery_eta_minutes} min</span>
                            {dish.jain_friendly && <span className="diet-chip jain">Jain</span>}
                          </div>
                          {dish.allergens.length > 0 && (
                            <div className="dish-allergens">Contains: {dish.allergens.join(", ")}</div>
                          )}
                          <div className="dish-actions">
                            <select aria-label={`Quantity for ${dish.name}`} value={qty} onChange={(event) => setQty(dish.id, Number(event.target.value))}>
                              {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>Qty {n}</option>)}
                            </select>
                            <button type="button" className="secondary-btn" onClick={async () => {
                              const ok = await onAddToCart(dish.id, qty, dish.name);
                              if (ok) setNotice(`Added ${qty} × ${dish.name} to cart.`);
                            }}>Add</button>
                            <button type="button" className="primary-btn" onClick={async () => {
                              const ok = await onAddAndPreview(dish.id, qty, dish.name);
                              if (ok) navigate("/cart");
                            }}>Preview</button>
                            {groupCode && (
                              <button type="button" className="secondary-btn" onClick={() => void onAddDishToGroup(dish.id, dish.name, qty)}>
                                + Group
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
