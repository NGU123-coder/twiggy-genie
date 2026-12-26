import React, { useState } from "react";
import type { Cart, Coupon, OrderPreview, PageRoute, Profile } from "../types";

type CartPageProps = {
  cart: Cart;
  profile: Profile;
  coupons: Coupon[];
  activePreview: OrderPreview | null;
  previewHighValueApproved: boolean;
  sidebarOrderAction: string | null;
  onUpdateQuantity: (dishId: string, quantity: number) => Promise<void>;
  onRemoveItem: (dishId: string) => Promise<void>;
  onClearCart: () => Promise<void>;
  onUpdateOptions: (options: { coupon_code?: string | null; delivery_note?: string | null; tip?: number }) => Promise<void>;
  onRequestPreview: () => Promise<void>;
  onApproveHighValue: () => void;
  onPlacePreview: () => Promise<void>;
  onDismissPreview: () => void;
  navigate: (route: PageRoute) => void;
};

const quickNotes = ["Leave at door", "Call on arrival", "Avoid ringing bell", "Meet at gate"];
const tipOptions = [0, 20, 30, 50];

export function CartPage(props: CartPageProps) {
  const {
    cart, profile, coupons, activePreview, previewHighValueApproved, sidebarOrderAction,
    onUpdateQuantity, onRemoveItem, onClearCart, onUpdateOptions, onRequestPreview,
    onApproveHighValue, onPlacePreview, onDismissPreview, navigate
  } = props;

  const [couponInput, setCouponInput] = useState("");
  const [noteInput, setNoteInput] = useState(cart.delivery_note ?? "");
  const pricing = cart.pricing;
  const freeDeliveryTarget = 499;
  const remainingForFreeDelivery = Math.max(0, freeDeliveryTarget - cart.subtotal);
  const freeDeliveryUnlocked = (pricing?.delivery_fee ?? 29) === 0 && cart.subtotal > 0;
  const freeDeliveryPct = Math.min(100, Math.round((cart.subtotal / freeDeliveryTarget) * 100));
  const checkoutStep = activePreview ? (activePreview.requires_over_2000_confirmation && !previewHighValueApproved ? 2 : 3) : 1;

  return (
    <div className="page-container narrow page-enter">
      <div className="page-header">
        <div>
          <div className="eyebrow">SERVER-VERIFIED CHECKOUT</div>
          <h1>Your cart &amp; preview</h1>
          <p>Order placement always requires a fresh, single-use confirmation ID from the server. Orders above ₹2,000 require two approvals.</p>
        </div>
        {cart.items.length > 0 && (
          <button type="button" className="clear-cart large" onClick={() => void onClearCart()}>Clear cart</button>
        )}
      </div>

      {cart.items.length > 0 && (
        <div className="checkout-steps" aria-label="Checkout progress">
          {["Review cart", "Server preview", "Confirm & place"].map((label, idx) => (
            <div key={label} className={`checkout-step ${idx + 1 <= checkoutStep ? "active" : ""}`}>
              <span>{idx + 1}</span>
              <small>{label}</small>
            </div>
          ))}
        </div>
      )}

      {cart.items.length === 0 ? (
        <div className="card empty-panel">
          <div className="empty-plate"><span>✳</span></div>
          <h2>Your cart is empty</h2>
          <p>Choose dishes from the Browse page, use the Quick Order side panel, or ask Genie in chat.</p>
          <div className="empty-actions">
            <button type="button" className="primary-btn" onClick={() => navigate("/browse")}>Browse safe menus</button>
            <button type="button" className="secondary-btn" onClick={() => navigate("/")}>Ask Genie</button>
          </div>
        </div>
      ) : (
        <div className="checkout-grid">
          <div className="checkout-left">
            <div className="card">
              <div className="cart-restaurant">{cart.items[0].restaurant_name}<span>OPEN</span></div>
              <div className="free-delivery-box">
                <div className="free-delivery-label">
                  {freeDeliveryUnlocked
                    ? "🎉 Free delivery unlocked!"
                    : `Add ₹${remainingForFreeDelivery} more for FREE delivery (or use FREEDEL at ₹199+)`}
                </div>
                <div className="delivery-progress-bar">
                  <i style={{ width: `${freeDeliveryUnlocked ? 100 : freeDeliveryPct}%` }} />
                </div>
              </div>
              <div className="cart-items">
                {cart.items.map((item) => {
                  const dietClass = item.veg_type ?? "veg";
                  return (
                    <div className="cart-item checkout-item" key={item.dish_id}>
                      <div className={`veg-indicator ${dietClass}`} title={dietClass}><i /></div>
                      <div className="cart-item-main">
                        <strong>{item.name}</strong>
                        <span>₹{item.unit_price} each</span>
                      </div>
                      <div className="qty-stepper compact">
                        <button type="button" onClick={() => void onUpdateQuantity(item.dish_id, item.quantity - 1)} aria-label={`Decrease ${item.name}`}>−</button>
                        <span className="qty-value">{item.quantity}</span>
                        <button type="button" onClick={() => void onUpdateQuantity(item.dish_id, Math.min(50, item.quantity + 1))} aria-label={`Increase ${item.name}`}>＋</button>
                      </div>
                      <div className="cart-item-end">
                        <b>₹{item.line_total}</b>
                        <button type="button" onClick={() => void onRemoveItem(item.dish_id)} aria-label={`Remove ${item.name}`}>×</button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="eta-row"><span>Estimated delivery</span><strong>{cart.delivery_eta_minutes ?? "—"} min</strong></div>
              <div className="eta-row">
                <span>Delivery address (from profile)</span>
                <strong>{profile.address?.label ?? `${profile.city} delivery area`}</strong>
              </div>
            </div>

            <div className="card">
              <div className="section-label">DELIVERY INSTRUCTIONS &amp; TIP</div>
              <div className="chip-row">
                {quickNotes.map((note) => (
                  <button
                    key={note}
                    type="button"
                    className={`option-chip ${cart.delivery_note === note ? "active" : ""}`}
                    onClick={() => {
                      const next = cart.delivery_note === note ? "" : note;
                      setNoteInput(next);
                      void onUpdateOptions({ delivery_note: next || null });
                    }}
                  >{note}</button>
                ))}
              </div>
              <div className="inline-input-row">
                <input
                  placeholder="Optional note for delivery partner"
                  value={noteInput}
                  maxLength={180}
                  onChange={(event) => setNoteInput(event.target.value)}
                />
                <button type="button" className="secondary-btn" onClick={() => void onUpdateOptions({ delivery_note: noteInput || null })}>
                  Save note
                </button>
              </div>
              <div className="tip-row">
                <span>Tip rider</span>
                <div className="chip-row">
                  {tipOptions.map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      className={`option-chip ${(pricing?.tip ?? 0) === amount ? "active" : ""}`}
                      onClick={() => void onUpdateOptions({ tip: amount })}
                    >{amount === 0 ? "No tip" : `₹${amount}`}</button>
                  ))}
                </div>
              </div>
            </div>

            <div className="card">
              <div className="section-label">PROMO CODES</div>
              <div className="inline-input-row">
                <input
                  placeholder="Enter code (e.g. FIRST50)"
                  value={couponInput}
                  onChange={(event) => setCouponInput(event.target.value.toUpperCase())}
                />
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={!couponInput.trim()}
                  onClick={async () => {
                    await onUpdateOptions({ coupon_code: couponInput.trim() });
                    setCouponInput("");
                  }}
                >Apply</button>
                {pricing?.coupon_code && (
                  <button type="button" className="clear-cart" onClick={() => void onUpdateOptions({ coupon_code: null })}>
                    Remove {pricing.coupon_code}
                  </button>
                )}
              </div>
              <div className="coupon-grid">
                {coupons.map((coupon) => {
                  const eligible = cart.subtotal >= coupon.min_order;
                  const applied = pricing?.coupon_code === coupon.code;
                  return (
                    <button
                      key={coupon.code}
                      type="button"
                      className={`coupon-card ${applied ? "active" : ""}`}
                      disabled={!eligible && !applied}
                      onClick={() => void onUpdateOptions({ coupon_code: applied ? null : coupon.code })}
                    >
                      <strong>{coupon.code}</strong>
                      <span>{coupon.label}</span>
                      <em>{applied ? "Applied ✓" : eligible ? "Tap to apply" : `Add ₹${coupon.min_order - cart.subtotal} more`}</em>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="card confirmation-box">
            <div className="section-label">BILL DETAILS</div>
            {pricing && (
              <div className="bill-breakdown">
                {pricing.discount > 0 && (
                  <div className="savings-banner">You save ₹{pricing.discount} with {pricing.coupon_code}!</div>
                )}
                <div><span>Item total</span><span>₹{pricing.item_total}</span></div>
                {pricing.discount > 0 && (
                  <div className="discount-line"><span>Promo ({pricing.coupon_code})</span><span>−₹{pricing.discount}</span></div>
                )}
                <div><span>Delivery fee</span><span>{pricing.delivery_fee === 0 ? "FREE" : `₹${pricing.delivery_fee}`}</span></div>
                <div><span>Packaging</span><span>₹{pricing.packaging_fee}</span></div>
                <div><span>GST (5%)</span><span>₹{pricing.gst}</span></div>
                {pricing.tip > 0 && <div><span>Rider tip</span><span>₹{pricing.tip}</span></div>}
                <div className="bill-grand"><strong>Grand total</strong><strong>₹{pricing.grand_total}</strong></div>
              </div>
            )}

            <div className="section-label">ORDER CONFIRMATION</div>
            {!activePreview ? (
              <>
                <p>Generate a 5-minute server-side confirmation ID tied to this exact cart snapshot. Editing the cart, options, or profile invalidates it.</p>
                {cart.subtotal > 2000 && (
                  <div className="cart-high-value-note">This cart exceeds ₹2,000, so placement requires an extra explicit amount approval.</div>
                )}
                <button
                  type="button"
                  className="primary-btn full-w"
                  disabled={sidebarOrderAction !== null}
                  onClick={() => void onRequestPreview()}
                >
                  {sidebarOrderAction === "preview" ? "Creating preview…" : "Preview order & get confirmation ID"}
                </button>
              </>
            ) : (
              <>
                <div className="confirm-id-box">
                  <span>Confirmation ID</span>
                  <code>{activePreview.confirmation_id}</code>
                  <small>Valid for 5 min · single use · bound to your account</small>
                </div>
                {activePreview.requires_over_2000_confirmation && !previewHighValueApproved ? (
                  <button
                    type="button"
                    className="approve-order full-w"
                    disabled={sidebarOrderAction !== null}
                    onClick={onApproveHighValue}
                  >
                    Step 1 of 2: Explicitly approve ₹{activePreview.cart.total}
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
                        ? "Step 2 of 2: Confirm & place order"
                        : "Confirm & place order"}
                  </button>
                )}
                <button
                  type="button"
                  className="keep-sidebar-order full-w"
                  disabled={sidebarOrderAction !== null}
                  onClick={onDismissPreview}
                >
                  Cancel &amp; keep in cart
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
