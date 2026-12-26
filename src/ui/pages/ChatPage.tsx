import React from "react";
import type { Message, PageRoute } from "../types";

type ChatPageProps = {
  messages: Message[];
  input: string;
  setInput: (value: string) => void;
  loading: boolean;
  profileReady: boolean;
  listening: boolean;
  readingAloud: boolean;
  setReadingAloud: React.Dispatch<React.SetStateAction<boolean>>;
  startVoiceInput: () => void;
  stopVoiceInput: () => void;
  send: (event?: React.FormEvent) => Promise<void>;
  sendText: (text: string) => Promise<void>;
  sidebarOrderAction: string | null;
  approveSidebarOrderAmount: (confirmationId: string) => void;
  placeSidebarOrder: (confirmationId: string) => Promise<void>;
  keepSidebarOrderInCart: (confirmationId: string) => void;
  endRef: React.RefObject<HTMLDivElement | null>;
  navigate: (route: PageRoute) => void;
};

export function ChatPage(props: ChatPageProps) {
  const {
    messages, input, setInput, loading, profileReady, listening, readingAloud, setReadingAloud,
    startVoiceInput, stopVoiceInput, send, sendText, sidebarOrderAction, approveSidebarOrderAmount,
    placeSidebarOrder, keepSidebarOrderInCart, endRef, navigate
  } = props;

  const isFreshChat = messages.length <= 1;

  return (
    <div className="chat-page-layout">
      <section className="chat-scroll">
        {isFreshChat && (
          <div className="welcome">
            <div className="eyebrow"><span className="sparkle">✳</span> YOUR PERSONAL FOOD ASSISTANT</div>
            <h1>Good food.<br /><em>Good instincts.</em></h1>
            <p>
              Tell Genie what you want in English or Hinglish — or jump to{" "}
              <button type="button" className="inline-link" onClick={() => navigate("/browse")}>Browse &amp; Order</button>{" "}
              to pick visually from safe menus.
            </p>
            <div className="suggestions">
              {[
                "Hi, what can you do?",
                "Show South Indian options",
                "Something spicy under ₹300",
                "A light Jain lunch",
                "Show offers"
              ].map((suggestion) => (
                <button type="button" key={suggestion} disabled={!profileReady || loading} onClick={() => void sendText(suggestion)}>
                  {suggestion}<span>↗</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="messages">
          {messages.map((message, index) => (
            <div className={`message-row ${message.role}`} key={`${index}-${message.text.slice(0, 12)}`}>
              {message.role === "assistant" && <div className="avatar">t</div>}
              <div className="message-content">
                <div className={`message-bubble ${message.text.startsWith("Cart preview") ? "preview-bubble" : ""}`}>
                  {message.text}
                </div>
                {message.orderPreview && (
                  <div className="sidebar-order-actions">
                    {message.orderPreview.requires_over_2000_confirmation && !message.highValueApproved ? (
                      <button
                        type="button"
                        className="approve-order"
                        disabled={sidebarOrderAction !== null}
                        onClick={() => approveSidebarOrderAmount(message.orderPreview!.confirmation_id)}
                      >
                        Approve amount ₹{message.orderPreview.cart.total}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="place-sidebar-order"
                        disabled={sidebarOrderAction !== null}
                        onClick={() => void placeSidebarOrder(message.orderPreview!.confirmation_id)}
                      >
                        {sidebarOrderAction === message.orderPreview.confirmation_id ? "Placing…" : "Place order"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="keep-sidebar-order"
                      disabled={sidebarOrderAction !== null}
                      onClick={() => keepSidebarOrderInCart(message.orderPreview!.confirmation_id)}
                    >
                      Keep in cart
                    </button>
                  </div>
                )}
                {message.role === "assistant" && message.quickReplies && message.quickReplies.length > 0 && index === messages.length - 1 && !loading && (
                  <div className="quick-replies" role="group" aria-label="Suggested replies">
                    {message.quickReplies.map((chip) => (
                      <button
                        type="button"
                        key={chip}
                        disabled={!profileReady || loading}
                        onClick={() => void sendText(chip)}
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                )}
                {message.tools && message.tools.length > 0 && (
                  <details className="tool-trace">
                    <summary><span className="trace-dot" /> {message.tools.length} tool calls · view trace</summary>
                    <div className="trace-list">
                      {message.tools.map((call, callIndex) => (
                        <div className={`trace-call ${call.error ? "trace-error" : ""}`} key={`${call.name}-${callIndex}`}>
                          <strong>{call.name}</strong>
                          <span>{call.error ? `Error: ${call.error}` : JSON.stringify(call.input)}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="message-row assistant">
              <div className="avatar">t</div>
              <div className="typing" aria-label="Genie is thinking"><i /><i /><i /></div>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </section>

      <div className="composer-dock">
        <form className="composer" onSubmit={(event) => void send(event)}>
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Tell Genie what you’re craving… (English or Hinglish)"
            aria-label="Message Genie"
            disabled={!profileReady}
          />
          <button
            type="button"
            className={`voice-button ${listening ? "active" : ""}`}
            onClick={() => listening ? stopVoiceInput() : startVoiceInput()}
            disabled={!profileReady}
            aria-label={listening ? "Stop voice input" : "Start voice input"}
            title={listening ? "Stop voice input" : "Voice input"}
          >🎙</button>
          <button
            type="button"
            className={`voice-button ${readingAloud ? "active" : ""}`}
            onClick={() => setReadingAloud((value) => !value)}
            disabled={!("speechSynthesis" in window)}
            aria-pressed={readingAloud}
            aria-label={readingAloud ? "Disable read aloud" : "Enable read aloud"}
            title={readingAloud ? "Mute read aloud" : "Read replies aloud"}
          >◖</button>
          <button type="submit" disabled={!input.trim() || loading || !profileReady} aria-label="Send message">↑</button>
          <div className="composer-hint">Diet &amp; allergen checks run in code · Orders are never placed without your confirmation</div>
        </form>
      </div>
    </div>
  );
}
