import React from "react";
import type { Cart, GroupOrder, OrderSummary, PageRoute } from "./types";

type CartPanelProps = {
  cart: Cart;
  removeItem: (dishId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  lastOrder: OrderSummary | null;
  orderHistory: OrderSummary[];
  cancelOrder: (orderId: string) => Promise<void>;
  groupOrder: GroupOrder | null;
  groupCodeInput: string;
  setGroupCodeInput: (value: string) => void;
  createGroupOrder: () => Promise<void>;
  joinGroupOrder: () => Promise<void>;
  mergeGroupOrder: () => Promise<void>;
  copyGroupLink: () => Promise<void>;
  navigate: (route: PageRoute) => void;
};

export function CartPanel(props: CartPanelProps) {
  const {
    cart, removeItem, clearCart, lastOrder, orderHistory, cancelOrder,
    groupOrder, groupCodeInput, setGroupCodeInput, createGroupOrder,
    joinGroupOrder, mergeGroupOrder, copyGroupLink, navigate
  } = props;

  const canCancel = lastOrder && (lastOrder.status === "PLACED" || lastOrder.status === "ACCEPTED");
  const pricing = cart.pricing;
  const freeDelRemaining = Math.max(0, 499 - cart.subtotal);
  const freeDelUnlocked = (pricing?.delivery_fee ?? 29) === 0 && cart.subtotal > 0;
  const freeDelPct = Math.min(100, Math.round((cart.subtotal / 499) * 100));

  return (
    <aside className="cart-panel" aria-label="Cart and orders">
      <div className="cart-heading">
        <div>
          <div className="side-label">YOUR ORDER</div>
          <h2>Cart <span>{cart.items.reduce((sum, item) => sum + item.quantity, 0)}</span></h2>
        </div>
        <div className="cart-heading-actions">
          {cart.items.length > 0 && (
            <button type="button" className="clear-cart" onClick={() => void clearCart()}>Clear</button>
          )}
          <div className="bag-icon">⌑</div>
        </div>
      </div>

      {cart.items.length === 0 ? (
        <div className="empty-cart">
          <div className="empty-plate"><span>✳</span></div>
          <strong>Your cart is waiting</strong>
          <p>Tell Genie what you’re in the mood for and your preview will show up here.</p>
        </div>
      ) : (
        <>
          <div className="cart-restaurant">{cart.items[0].restaurant_name}<span>OPEN</span></div>
          <div className="mini-free-del">
            <span>{freeDelUnlocked ? "🎉 Free delivery unlocked" : `₹${freeDelRemaining} away from free delivery`}</span>
            <div className="delivery-progress-bar slim">
              <i style={{ width: `${freeDelUnlocked ? 100 : freeDelPct}%` }} />
            </div>
          </div>
          <div className="cart-items">
            {cart.items.map((item) => {
              const dietClass = item.veg_type ?? "veg";
              const dietLabel = dietClass === "nonveg" ? "Non-veg" : dietClass === "egg" ? "Egg" : "Veg";
              return (
                <div className="cart-item" key={item.dish_id}>
                  <div className={`veg-indicator ${dietClass}`} title={dietLabel} aria-label={dietLabel}><i /></div>
                  <div className="cart-item-main">
                    <strong>{item.name}</strong>
                    <span>{item.quantity} × ₹{item.unit_price}</span>
                  </div>
                  <div className="cart-item-end">
                    <b>₹{item.line_total}</b>
                    <button type="button" onClick={() => void removeItem(item.dish_id)} aria-label={`Remove ${item.name}`}>×</button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="cart-total"><span>Subtotal</span><strong>₹{cart.subtotal}</strong></div>
          {pricing && pricing.discount > 0 && (
            <div className="eta-row discount-line"><span>Promo ({pricing.coupon_code})</span><strong>−₹{pricing.discount}</strong></div>
          )}
          <div className="eta-row"><span>Estimated delivery</span><strong>{cart.delivery_eta_minutes ?? "—"} min</strong></div>
          {pricing && (
            <div className="eta-row"><span>Est. grand total</span><strong>₹{pricing.grand_total}</strong></div>
          )}
          {cart.subtotal > 2000 && (
            <div className="cart-high-value-note">Orders above ₹2,000 require an extra explicit approval.</div>
          )}
          <button type="button" className="primary-btn full-w panel-checkout-btn" onClick={() => navigate("/cart")}>
            Go to checkout →
          </button>
          <div className="cart-confirm-note"><span>✳</span> Genie will always ask before placing this order.</div>
        </>
      )}

      {lastOrder && (
        <div className="order-status">
          <div className="order-status-head">
            <div className="side-label">ORDER TRACKING</div>
            {canCancel && (
              <button type="button" className="cancel-order" onClick={() => void cancelOrder(lastOrder.order_id)}>Cancel</button>
            )}
          </div>
          <strong>{lastOrder.order_id.slice(0, 14)}</strong>
          <span className={`order-pill ${lastOrder.status.toLowerCase()}`}>{lastOrder.status.replaceAll("_", " ")}</span>
        </div>
      )}

      {orderHistory.length > 1 && (
        <details className="order-history">
          <summary>Recent orders ({orderHistory.length})</summary>
          <div className="history-list">
            {orderHistory.slice(0, 5).map((order) => (
              <div className="history-row" key={order.order_id}>
                <div>
                  <strong>{order.restaurant?.name ?? order.order_id.slice(0, 10)}</strong>
                  <span>{order.total ? `₹${order.total}` : ""}</span>
                </div>
                <span className={`order-pill ${order.status.toLowerCase()}`}>{order.status.replaceAll("_", " ")}</span>
              </div>
            ))}
          </div>
        </details>
      )}

      <section className="group-panel">
        <div className="side-label">GROUP ORDER</div>
        {!groupOrder ? (
          <>
            <button type="button" className="group-create" onClick={() => void createGroupOrder()}>＋ Start a group order</button>
            <div className="group-join">
              <input
                aria-label="Group order code"
                placeholder="Enter invite code"
                value={groupCodeInput}
                onChange={(event) => setGroupCodeInput(event.target.value)}
              />
              <button type="button" onClick={() => void joinGroupOrder()} disabled={!groupCodeInput.trim()}>Join</button>
            </div>
          </>
        ) : (
          <>
            <div className="group-code-row">
              <div className="group-code">Share code <strong>{groupOrder.code}</strong></div>
              <button type="button" className="copy-link" onClick={() => void copyGroupLink()}>Copy link</button>
            </div>
            <div className="group-items">
              {groupOrder.items.length
                ? groupOrder.items.map((item) => <span key={item.dish_id}>{item.quantity} × {item.name}</span>)
                : <span>Invite friends to add dishes from the sidebar picks.</span>}
            </div>
            {groupOrder.is_host !== false ? (
              <button
                type="button"
                className="group-merge"
                onClick={() => void mergeGroupOrder()}
                disabled={!groupOrder.items.length || groupOrder.merged}
              >
                {groupOrder.merged ? "Merged into cart" : "Merge into my cart"}
              </button>
            ) : (
              <div className="group-waiting">
                {groupOrder.merged ? "Host has merged this group order." : "Waiting for the host to review & merge."}
              </div>
            )}
          </>
        )}
      </section>

      <div className="cart-footer">
        <div><span className="footer-dot" /> Allergen-aware by design</div>
        <a href="https://modelcontextprotocol.io/" target="_blank" rel="noreferrer">MCP enabled ↗</a>
      </div>
    </aside>
  );
}
