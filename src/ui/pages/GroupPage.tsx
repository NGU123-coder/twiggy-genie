import React from "react";
import type { GroupOrder, PageRoute, Suggestion } from "../types";

type GroupPageProps = {
  groupOrder: GroupOrder | null;
  groupCodeInput: string;
  setGroupCodeInput: (value: string) => void;
  createGroupOrder: () => Promise<void>;
  joinGroupOrder: () => Promise<void>;
  copyGroupLink: () => Promise<void>;
  addToGroupOrder: (suggestion: Suggestion) => Promise<void>;
  removeGroupItem: (dishId: string) => Promise<void>;
  mergeGroupOrder: () => Promise<void>;
  suggestions: Suggestion[];
  navigate: (route: PageRoute) => void;
};

export function GroupPage(props: GroupPageProps) {
  const {
    groupOrder, groupCodeInput, setGroupCodeInput, createGroupOrder, joinGroupOrder,
    copyGroupLink, addToGroupOrder, removeGroupItem, mergeGroupOrder, suggestions, navigate
  } = props;

  return (
    <div className="page-container narrow page-enter">
      <div className="page-header">
        <div>
          <div className="eyebrow">SHARED ORDERING</div>
          <h1>Group orders</h1>
          <p>Create a shareable link so friends can add safe dishes from one restaurant in your city. The host's diet and allergy profile is rechecked on merge.</p>
        </div>
        <button type="button" className="secondary-btn" onClick={() => navigate("/browse")}>Browse full menu →</button>
      </div>

      {!groupOrder ? (
        <div className="two-col-grid">
          <div className="card">
            <div className="section-label">START A GROUP</div>
            <h2>Host a shared cart</h2>
            <p>Generate an unguessable 12-character invite code and shareable link for friends.</p>
            <button type="button" className="primary-btn" onClick={() => void createGroupOrder()}>
              ＋ Start a group order
            </button>
          </div>
          <div className="card">
            <div className="section-label">JOIN A GROUP</div>
            <h2>Have an invite code?</h2>
            <p>Paste a friend's invite code or open their shared <code>?group=CODE</code> link.</p>
            <div className="group-join large">
              <input
                aria-label="Group order code"
                placeholder="Enter invite code"
                value={groupCodeInput}
                onChange={(event) => setGroupCodeInput(event.target.value)}
              />
              <button type="button" className="primary-btn" onClick={() => void joinGroupOrder()} disabled={!groupCodeInput.trim()}>
                Join
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="two-col-grid">
          <div className="card">
            <div className="group-hero-banner">
              <div>
                <div className="group-hero-label"><i className="nav-live-dot" /> LIVE GROUP · {groupOrder.city.toUpperCase()}</div>
                <div className="group-code large"><strong>{groupOrder.code}</strong></div>
              </div>
              <button type="button" className="hero-copy-btn" onClick={() => void copyGroupLink()}>Copy invite link</button>
            </div>

            <div className="group-items-list">
              {groupOrder.items.length === 0 ? (
                <p className="muted">No items added yet. Pick dishes on the right or from Browse &amp; Order.</p>
              ) : (
                groupOrder.items.map((item) => (
                  <div className="history-card-row" key={item.dish_id}>
                    <div>
                      <strong>{item.quantity} × {item.name}</strong>
                      <span>{item.restaurant_name}</span>
                    </div>
                    {!groupOrder.merged && (
                      <button type="button" className="clear-cart" onClick={() => void removeGroupItem(item.dish_id)}>Remove</button>
                    )}
                  </div>
                ))
              )}
            </div>

            {groupOrder.is_host !== false ? (
              <button
                type="button"
                className="primary-btn full-w"
                onClick={() => void mergeGroupOrder()}
                disabled={!groupOrder.items.length || groupOrder.merged}
              >
                {groupOrder.merged ? "Merged into your cart" : "Recheck safety & merge into my cart"}
              </button>
            ) : (
              <div className="group-waiting">
                {groupOrder.merged
                  ? "The host has merged this group order."
                  : "Waiting for the host to review safety & merge this group order."}
              </div>
            )}
          </div>

          <div className="card">
            <div className="section-label">ADD SAFE PICKS TO GROUP</div>
            <div className="group-picks-grid">
              {suggestions.map((suggestion) => (
                <div className="dish-card compact" key={suggestion.dish_id}>
                  <div className="dish-card-head">
                    <strong>{suggestion.name}</strong>
                    <span className="dish-price">₹{suggestion.price}</span>
                  </div>
                  <div className="dish-meta">{suggestion.restaurant_name}</div>
                  <button
                    type="button"
                    className="secondary-btn full-w"
                    disabled={groupOrder.merged}
                    onClick={() => void addToGroupOrder(suggestion)}
                  >
                    ＋ Add to group
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
