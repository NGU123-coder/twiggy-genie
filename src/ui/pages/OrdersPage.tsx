import React, { useEffect, useState } from "react";
import type { OrderSummary, PageRoute } from "../types";

type OrdersPageProps = {
  lastOrder: OrderSummary | null;
  orderHistory: OrderSummary[];
  cancelOrder: (orderId: string) => Promise<void>;
  onRateOrder: (orderId: string, stars: number, feedback: string) => Promise<void>;
  onReorder: (order: OrderSummary) => Promise<void>;
  navigate: (route: PageRoute) => void;
};

const lifecycleSteps = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const feedbackChips = ["Fast delivery", "Fresh & hot", "Great taste", "Neat packaging"];

export function OrdersPage(props: OrdersPageProps) {
  const { lastOrder, orderHistory, cancelOrder, onRateOrder, onReorder, navigate } = props;
  const activeIndex = lastOrder ? lifecycleSteps.indexOf(lastOrder.status) : -1;
  const canCancel = lastOrder && (lastOrder.status === "PLACED" || lastOrder.status === "ACCEPTED");
  const isActive = lastOrder && !["DELIVERED", "CANCELLED"].includes(lastOrder.status);

  const [nowTs, setNowTs] = useState(() => Date.now());
  const [stars, setStars] = useState(lastOrder?.rating ?? 5);
  const [feedback, setFeedback] = useState(lastOrder?.feedback ?? "");

  useEffect(() => {
    setStars(lastOrder?.rating ?? 5);
    setFeedback(lastOrder?.feedback ?? "");
  }, [lastOrder?.order_id, lastOrder?.rating, lastOrder?.feedback]);

  useEffect(() => {
    if (!isActive) return;
    const timer = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isActive]);

  const createdMs = lastOrder?.created_at ? new Date(lastOrder.created_at).getTime() : 0;
  const elapsedSeconds = createdMs > 0 ? Math.max(0, Math.floor((nowTs - createdMs) / 1000)) : 0;
  const remainingSeconds = Math.max(0, 75 - elapsedSeconds);
  const progressPercent = lastOrder?.status === "DELIVERED"
    ? 100
    : lastOrder?.status === "CANCELLED"
      ? 0
      : Math.min(98, Math.round((elapsedSeconds / 75) * 100));

  return (
    <div className="page-container narrow page-enter">
      <div className="page-header">
        <div>
          <div className="eyebrow">LIVE SSE TRACKING</div>
          <h1>Your orders</h1>
          <p>Order statuses update live over Server-Sent Events. You can cancel before preparation begins, print receipts, rate delivered orders, or reorder safely.</p>
        </div>
        <button type="button" className="secondary-btn no-print" onClick={() => navigate("/browse")}>New order →</button>
      </div>

      {!lastOrder && orderHistory.length === 0 ? (
        <div className="card empty-panel">
          <div className="empty-plate"><span>◎</span></div>
          <h2>No orders yet</h2>
          <p>Once you confirm an order via chat, Quick Order, or Browse, live delivery updates will appear here.</p>
          <button type="button" className="primary-btn" onClick={() => navigate("/browse")}>Browse restaurants</button>
        </div>
      ) : (
        <>
          {lastOrder && (
            <div className="card live-order-card">
              <div className="live-order-top">
                <div>
                  <div className="section-label">LATEST ORDER</div>
                  <h2>{lastOrder.restaurant?.name ?? lastOrder.order_id}</h2>
                  <code className="order-id-text">{lastOrder.order_id}</code>
                </div>
                <div className="live-order-right">
                  <span className={`order-pill large ${lastOrder.status.toLowerCase()}`}>
                    {lastOrder.status.replaceAll("_", " ")}
                  </span>
                  <button type="button" className="secondary-btn small no-print" onClick={() => window.print()}>
                    Print receipt
                  </button>
                  {canCancel && (
                    <button type="button" className="cancel-order large no-print" onClick={() => void cancelOrder(lastOrder.order_id)}>
                      Cancel order
                    </button>
                  )}
                </div>
              </div>

              {lastOrder.status !== "CANCELLED" && (
                <>
                  <div className="delivery-progress-wrap">
                    <div className="delivery-progress-bar">
                      <i style={{ width: `${progressPercent}%` }} />
                    </div>
                    <span className="progress-caption">
                      {lastOrder.status === "DELIVERED"
                        ? "Delivered! Enjoy your meal."
                        : `Simulated arrival in ~${remainingSeconds}s`}
                    </span>
                  </div>
                  <div className="stepper" aria-label="Order lifecycle progress">
                    {lifecycleSteps.map((step, index) => {
                      const done = index <= activeIndex;
                      return (
                        <div key={step} className={`stepper-step ${done ? "done" : ""} ${index === activeIndex ? "current" : ""}`}>
                          <span className="stepper-dot">{done ? "✓" : index + 1}</span>
                          <small>{step.replaceAll("_", " ")}</small>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              <div className="order-details-grid">
                <div>
                  <span className="detail-label">Items</span>
                  <p>{lastOrder.items?.map((item) => `${item.quantity} × ${item.name}`).join(", ") || "—"}</p>
                </div>
                <div>
                  <span className="detail-label">Grand total</span>
                  <p>
                    ₹{lastOrder.pricing?.grand_total ?? lastOrder.total ?? "—"}
                    {lastOrder.coupon_code ? ` (${lastOrder.coupon_code})` : ""}
                  </p>
                </div>
                <div>
                  <span className="detail-label">Delivery address</span>
                  <p>
                    {lastOrder.delivery_address?.label ?? "—"}
                    {lastOrder.delivery_note ? ` · "${lastOrder.delivery_note}"` : ""}
                  </p>
                </div>
              </div>

              {lastOrder.pricing && (
                <div className="order-receipt-line">
                  Item ₹{lastOrder.pricing.item_total}
                  {lastOrder.pricing.discount > 0 ? ` · Discount −₹${lastOrder.pricing.discount}` : ""}
                  {` · Delivery ${lastOrder.pricing.delivery_fee === 0 ? "FREE" : `₹${lastOrder.pricing.delivery_fee}`}`}
                  {` · Packaging ₹${lastOrder.pricing.packaging_fee}`}
                  {` · GST ₹${lastOrder.pricing.gst}`}
                  {lastOrder.pricing.tip > 0 ? ` · Tip ₹${lastOrder.pricing.tip}` : ""}
                </div>
              )}

              {lastOrder.status === "DELIVERED" && (
                <div className="rating-box no-print">
                  <div className="section-label">
                    {lastOrder.rating ? `YOUR RATING (${lastOrder.rating}/5 ★)` : "RATE YOUR ORDER"}
                  </div>
                  <div className="star-row" role="radiogroup" aria-label="Rate order">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        className={`star-btn ${value <= stars ? "active" : ""}`}
                        onClick={() => setStars(value)}
                        aria-label={`${value} star${value > 1 ? "s" : ""}`}
                      >★</button>
                    ))}
                  </div>
                  <div className="chip-row">
                    {feedbackChips.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        className={`option-chip ${feedback === chip ? "active" : ""}`}
                        onClick={() => setFeedback(chip)}
                      >{chip}</button>
                    ))}
                  </div>
                  <div className="inline-input-row">
                    <input
                      placeholder="Optional feedback…"
                      maxLength={240}
                      value={feedback}
                      onChange={(event) => setFeedback(event.target.value)}
                    />
                    <button
                      type="button"
                      className="primary-btn small"
                      onClick={() => void onRateOrder(lastOrder.order_id, stars, feedback)}
                    >
                      {lastOrder.rating ? "Update rating" : "Submit rating"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="card">
            <div className="section-label">ORDER HISTORY ({orderHistory.length})</div>
            <div className="history-table">
              {orderHistory.map((order) => (
                <div className="history-card-row" key={order.order_id}>
                  <div>
                    <strong>
                      {order.restaurant?.name ?? order.order_id}
                      {order.rating ? ` · ${order.rating}★` : ""}
                    </strong>
                    <span>
                      {order.items?.map((item) => `${item.quantity} × ${item.name}`).join(", ")} · ₹{order.pricing?.grand_total ?? order.total ?? "—"}
                    </span>
                  </div>
                  <div className="history-card-actions">
                    <span className={`order-pill ${order.status.toLowerCase()}`}>{order.status.replaceAll("_", " ")}</span>
                    <button type="button" className="secondary-btn small no-print" onClick={() => void onReorder(order)}>
                      Reorder (preview)
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
