import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import { Sidebar } from "./ui/Sidebar";
import { CartPanel } from "./ui/CartPanel";
import { ChatPage } from "./ui/pages/ChatPage";
import { BrowsePage } from "./ui/pages/BrowsePage";
import { CartPage } from "./ui/pages/CartPage";
import { OrdersPage } from "./ui/pages/OrdersPage";
import { GroupPage } from "./ui/pages/GroupPage";
import { ProfilePage } from "./ui/pages/ProfilePage";
import { AuthPage } from "./ui/pages/AuthPage";
import {
  navItems,
  type Account,
  type Cart,
  type Coupon,
  type FavoriteDish,
  type GroupOrder,
  type Message,
  type OrderPreview,
  type OrderSummary,
  type PageRoute,
  type Profile,
  type SavedAddress,
  type Suggestion,
  type ToolCall
} from "./ui/types";

type RecognitionResult = { 0: { transcript: string } };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function normalizeRoute(pathname: string): PageRoute {
  if (pathname.startsWith("/browse")) return "/browse";
  if (pathname.startsWith("/cart")) return "/cart";
  if (pathname.startsWith("/orders")) return "/orders";
  if (pathname.startsWith("/group")) return "/group";
  if (pathname.startsWith("/profile")) return "/profile";
  if (pathname.startsWith("/signup")) return "/signup";
  if (pathname.startsWith("/login")) return "/login";
  return "/";
}

const defaultWelcomeMessage: Message = {
  role: "assistant",
  text: "Hey! Tell me what you’re craving — or use Quick Order in the side panel or Browse & Order to pick strictly from safe choices."
};

function chatStorageKey(token: string): string {
  return `twiggy-chat-${token.slice(0, 16)}`;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");

function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function parseJsonResponse(response: Response, fallbackMessage: string): Promise<any> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    if (!response.ok) {
      const snippet = text.trim().replace(/\s+/g, " ").slice(0, 120);
      throw new Error(
        response.status === 404
          ? `API endpoint not found (404). Check that VITE_API_BASE_URL points to your running backend.`
          : `${fallbackMessage} (${response.status}): ${snippet}`
      );
    }
    throw new Error("Server returned an invalid JSON response.");
  }
}

function loadStoredMessages(token: string): Message[] {
  if (!token) return [defaultWelcomeMessage];
  try {
    const raw = localStorage.getItem(chatStorageKey(token));
    if (!raw) return [defaultWelcomeMessage];
    const parsed = JSON.parse(raw) as Message[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [defaultWelcomeMessage];
  } catch {
    return [defaultWelcomeMessage];
  }
}

function App() {
  const [route, setRoute] = useState<PageRoute>(() => {
    const initial = normalizeRoute(window.location.pathname);
    return sessionStorage.getItem("twiggy-token") ? initial : (initial === "/signup" ? "/signup" : "/login");
  });
  const [token, setToken] = useState(() => sessionStorage.getItem("twiggy-token") ?? "");
  const [account, setAccount] = useState<Account | null>(null);
  const [profile, setProfile] = useState<Profile>({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500, address: null });
  const [allergenText, setAllergenText] = useState("");
  const [cart, setCart] = useState<Cart>({ items: [], subtotal: 0, delivery_eta_minutes: null });
  const [messages, setMessages] = useState<Message[]>(() => loadStoredMessages(sessionStorage.getItem("twiggy-token") ?? ""));
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("Connecting your Genie");
  const [lastOrder, setLastOrder] = useState<OrderSummary | null>(null);
  const [orderHistory, setOrderHistory] = useState<OrderSummary[]>([]);
  const [favorites, setFavorites] = useState<FavoriteDish[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    localStorage.getItem("twiggy-theme") === "dark" ? "dark" : "light"
  );
  const [toast, setToast] = useState<{ kind: "success" | "error" | "info"; text: string } | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionRevision, setSuggestionRevision] = useState(0);
  const [activePreview, setActivePreview] = useState<OrderPreview | null>(null);
  const [previewHighValueApproved, setPreviewHighValueApproved] = useState(false);
  const [sidebarOrderAction, setSidebarOrderAction] = useState<string | null>(null);
  const [weather, setWeather] = useState<"clear" | "rainy" | "hot">("clear");
  const [groupCode, setGroupCode] = useState("");
  const [groupCodeInput, setGroupCodeInput] = useState(() => new URLSearchParams(window.location.search).get("group") ?? "");
  const [groupOrder, setGroupOrder] = useState<GroupOrder | null>(null);
  const [readingAloud, setReadingAloud] = useState(false);
  const [listening, setListening] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [authNotice, setAuthNotice] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const suggestionRequestId = useRef(0);
  const autoJoinedGroup = useRef(false);
  const toastTimer = useRef<number | null>(null);

  const notify = useCallback((text: string, kind: "success" | "error" | "info" = "info") => {
    setStatus(text);
    setToast({ kind, text });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const navigate = useCallback((nextRoute: PageRoute) => {
    setRoute(nextRoute);
    if (window.location.pathname !== nextRoute) {
      window.history.pushState({}, "", `${nextRoute}${window.location.search}`);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("twiggy-theme", theme);
  }, [theme]);

  // Persist chat transcript per active session token so page refreshes keep history.
  useEffect(() => {
    if (!token) return;
    try {
      localStorage.setItem(chatStorageKey(token), JSON.stringify(messages.slice(-60)));
    } catch {
      // Ignore storage quota errors.
    }
  }, [token, messages]);

  useEffect(() => {
    const onPopState = () => setRoute(normalizeRoute(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const response = await fetch(apiUrl(path), {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers
      }
    });
    const body = await parseJsonResponse(response, "Request failed");
    if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : "Request failed");
    return body;
  }, [token]);

  // Live refresh active unmerged group order on the /group page.
  useEffect(() => {
    if (!token || route !== "/group" || !groupCode || groupOrder?.merged) return;
    const timer = window.setInterval(() => {
      void request(`/api/group-orders/${encodeURIComponent(groupCode)}`)
        .then((fresh: GroupOrder) => setGroupOrder(fresh))
        .catch(() => { /* ignore transient polling errors */ });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [token, route, groupCode, groupOrder?.merged, request]);

  const clearPreviewState = useCallback(() => {
    setActivePreview(null);
    setPreviewHighValueApproved(false);
  }, []);

  const refreshCart = useCallback(async () => {
    if (!token) return;
    try {
      setCart(await request("/api/cart"));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not load cart");
    }
  }, [request, token]);

  const refreshOrders = useCallback(async () => {
    if (!token) return;
    try {
      const history = await request("/api/orders/history") as { orders: OrderSummary[] };
      setOrderHistory(history.orders);
      if (history.orders.length > 0) setLastOrder(history.orders[0]);
    } catch {
      // Ignore if offline or empty.
    }
  }, [request, token]);

  useEffect(() => {
    let active = true;
    const connect = async () => {
      // Require explicit Login / Sign up (or "Continue as guest") on every fresh browser start.
      if (!token) {
        if (active) {
          setProfileReady(false);
          setAccount(null);
          setStatus("Sign in to start ordering");
        }
        return;
      }
      try {
        const [currentProfile, currentCart, currentAccount, history, favRes, couponRes, addrRes] = await Promise.all([
          request("/api/profile"),
          request("/api/cart"),
          request("/api/account"),
          request("/api/orders/history"),
          request("/api/favorites"),
          request("/api/coupons"),
          request("/api/addresses")
        ]);
        if (!active) return;
        setProfile(currentProfile);
        setAllergenText((currentProfile.allergens as string[]).join(", "));
        setCart(currentCart);
        setAccount(currentAccount);
        setOrderHistory(history.orders ?? []);
        setLastOrder(history.orders?.[0] ?? null);
        setFavorites(favRes.favorites ?? []);
        setCoupons(couponRes.coupons ?? []);
        setSavedAddresses(addrRes.addresses ?? []);
        setStatus(`Ready in ${currentProfile.city}`);
        setProfileReady(true);
      } catch {
        if (!active) return;
        sessionStorage.removeItem("twiggy-token");
        setProfileReady(false);
        setAccount(null);
        setToken("");
        navigate("/login");
      }
    };
    void connect();
    return () => { active = false; };
  }, [token, request, navigate]);

  // Auto-join group order when opened via shared ?group=CODE link.
  useEffect(() => {
    if (!profileReady || autoJoinedGroup.current) return;
    const urlCode = new URLSearchParams(window.location.search).get("group")?.trim();
    if (!urlCode) return;
    autoJoinedGroup.current = true;
    void request(`/api/group-orders/${encodeURIComponent(urlCode)}`)
      .then((group: GroupOrder) => {
        setGroupCode(group.code);
        setGroupOrder(group);
        setGroupCodeInput(group.code);
        setRoute("/group");
        setStatus(`Joined group order ${group.code}`);
      })
      .catch((error: unknown) => {
        setStatus(error instanceof Error ? error.message : "Could not join shared group link");
      });
  }, [profileReady, request]);

  useEffect(() => {
    if (route === "/") endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, route]);

  useEffect(() => {
    if (!token || !lastOrder || ["DELIVERED", "CANCELLED"].includes(lastOrder.status)) return;
    const controller = new AbortController();
    let previousStatus = "";
    const listen = async () => {
      try {
        const response = await fetch(apiUrl(`/api/orders/${lastOrder.order_id}/stream`), {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal
        });
        if (!response.ok || !response.body) throw new Error("Live order tracking is unavailable");
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        const consume = (block: string) => {
          const eventName = block.split("\n").find((line) => line.startsWith("event:"))?.slice(6).trim();
          const data = block.split("\n").find((line) => line.startsWith("data:"))?.slice(5).trim();
          if (!eventName || !data) return;
          const payload = JSON.parse(data) as OrderSummary & { error?: string };
          if (eventName === "error") throw new Error(payload.error ?? "Live order tracking failed");
          if (eventName !== "status") return;
          setLastOrder(payload);
          setOrderHistory((current) => {
            const exists = current.some((item) => item.order_id === payload.order_id);
            return exists
              ? current.map((item) => item.order_id === payload.order_id ? payload : item)
              : [payload, ...current];
          });
          if (payload.status !== previousStatus) {
            previousStatus = payload.status;
            setMessages((current) => [...current, {
              role: "assistant",
              text: `Live order update: ${payload.status.replaceAll("_", " ")}.`
            }]);
          }
        };
        while (true) {
          const { value, done } = await reader.read();
          buffer += decoder.decode(value, { stream: !done });
          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() ?? "";
          blocks.forEach(consume);
          if (done) break;
        }
        if (buffer.trim()) consume(buffer);
      } catch (error) {
        if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : "Live order tracking failed");
      }
    };
    void listen();
    return () => controller.abort();
  }, [lastOrder?.order_id, token]);

  useEffect(() => {
    if (!token) return;
    const requestId = ++suggestionRequestId.current;
    setSuggestionsLoading(true);
    void request(`/api/suggestions?weather=${weather}`)
      .then((result: { suggestions: Suggestion[] }) => {
        if (requestId === suggestionRequestId.current) setSuggestions(result.suggestions);
      })
      .catch((error: unknown) => {
        if (requestId === suggestionRequestId.current) setStatus(error instanceof Error ? error.message : "Could not load suggestions");
      })
      .finally(() => {
        if (requestId === suggestionRequestId.current) setSuggestionsLoading(false);
      });
  }, [request, token, weather, suggestionRevision]);

  const updateProfile = async (change: Partial<Profile>) => {
    const previous = profile;
    const previousAllergenText = allergenText;
    const next = { ...profile, ...change };
    setProfile(next);
    if (change.allergens) setAllergenText(change.allergens.join(", "));
    try {
      const savedProfile = await request("/api/profile", { method: "PATCH", body: JSON.stringify(change) }) as Profile;
      setProfile(savedProfile);
      setAllergenText(savedProfile.allergens.join(", "));
      clearPreviewState();
      setStatus(`Profile saved · ${savedProfile.city}`);
      await refreshCart();
      const favRes = await request("/api/favorites") as { favorites: FavoriteDish[] };
      setFavorites(favRes.favorites ?? []);
      setSuggestionRevision((revision) => revision + 1);
    } catch (error) {
      setProfile(previous);
      setAllergenText(previousAllergenText);
      notify(error instanceof Error ? error.message : "Could not save profile", "error");
    }
  };

  const authenticate = async (mode: "login" | "signup"): Promise<boolean> => {
    if (authLoading) return false;
    setAuthLoading(true);
    setAuthNotice(null);
    try {
      const path = mode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const body = mode === "signup" ? { email, password, name } : { email, password };
      const response = await fetch(apiUrl(path), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      const result = await parseJsonResponse(response, "Could not authenticate");
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Could not authenticate");
      if (typeof result.token !== "string" || !result.token) throw new Error("Authentication did not return a session token");
      sessionStorage.setItem("twiggy-token", result.token);
      setProfileReady(false);
      setAccount(null);
      setCart({ items: [], subtotal: 0, delivery_eta_minutes: null });
      clearPreviewState();
      setLastOrder(null);
      setOrderHistory([]);
      setFavorites([]);
      setSavedAddresses([]);
      setGroupCode("");
      setGroupCodeInput("");
      setGroupOrder(null);
      setMessages(loadStoredMessages(result.token));
      setToken(result.token);
      notify(mode === "signup" ? "Account created. You’re signed in!" : `Signed in as ${email.trim()}`, "success");
      setAuthNotice({ kind: "success", text: mode === "signup" ? "Account created. You’re signed in." : "You’re signed in." });
      setPassword("");
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not authenticate";
      setAuthNotice({ kind: "error", text: message });
      notify(message, "error");
      return false;
    } finally {
      setAuthLoading(false);
    }
  };

  const requestPasswordReset = async (targetEmail: string): Promise<{
    message: string;
    expires_in_minutes: number;
    email_sent: boolean;
    delivery_provider: "brevo" | "resend" | "demo";
    dev_reset_code?: string;
  } | null> => {
    if (authLoading) return null;
    setAuthLoading(true);
    setAuthNotice(null);
    try {
      const response = await fetch(apiUrl("/api/auth/forgot-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail.trim() })
      });
      const result = await parseJsonResponse(response, "Could not request password reset");
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Could not request password reset");
      const message = typeof result.message === "string"
        ? result.message
        : "If an account exists for that email, a 6-digit reset code has been generated.";
      const emailSent = Boolean(result.email_sent);
      const provider = result.delivery_provider === "brevo" || result.delivery_provider === "resend"
        ? result.delivery_provider
        : "demo";
      setAuthNotice({ kind: "success", text: message });
      notify(emailSent ? "Reset code sent to your email" : "Reset code generated (demo mode)", emailSent ? "success" : "info");
      return {
        message,
        expires_in_minutes: typeof result.expires_in_minutes === "number" ? result.expires_in_minutes : 15,
        email_sent: emailSent,
        delivery_provider: provider,
        dev_reset_code: typeof result.dev_reset_code === "string" ? result.dev_reset_code : undefined
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not request password reset";
      setAuthNotice({ kind: "error", text: message });
      notify(message, "error");
      return null;
    } finally {
      setAuthLoading(false);
    }
  };

  const resetPassword = async (payload: { email: string; code: string; password: string }): Promise<boolean> => {
    if (authLoading) return false;
    setAuthLoading(true);
    setAuthNotice(null);
    try {
      const response = await fetch(apiUrl("/api/auth/reset-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: payload.email.trim(),
          code: payload.code.trim(),
          password: payload.password
        })
      });
      const result = await parseJsonResponse(response, "Could not reset password");
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Could not reset password");
      if (typeof result.token !== "string" || !result.token) throw new Error("Password reset did not return a session token");
      sessionStorage.setItem("twiggy-token", result.token);
      setProfileReady(false);
      setAccount(null);
      setCart({ items: [], subtotal: 0, delivery_eta_minutes: null });
      clearPreviewState();
      setLastOrder(null);
      setOrderHistory([]);
      setFavorites([]);
      setSavedAddresses([]);
      setGroupCode("");
      setGroupCodeInput("");
      setGroupOrder(null);
      setMessages(loadStoredMessages(result.token));
      setToken(result.token);
      setPassword("");
      notify("Password updated. You’re signed in!", "success");
      setAuthNotice({ kind: "success", text: "Password updated. You’re signed in." });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not reset password";
      setAuthNotice({ kind: "error", text: message });
      notify(message, "error");
      return false;
    } finally {
      setAuthLoading(false);
    }
  };

  const continueAsGuest = async () => {
    if (authLoading) return;
    setAuthLoading(true);
    setAuthNotice(null);
    try {
      const response = await fetch(apiUrl("/api/eval/token"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ diet: "veg", city: "Bengaluru", allergens: [], budget: 500 })
      });
      const result = await parseJsonResponse(response, "Could not start a guest session");
      if (!response.ok || typeof result.token !== "string") {
        throw new Error(typeof result.error === "string" ? result.error : "Could not start a guest session");
      }
      sessionStorage.setItem("twiggy-token", result.token);
      setProfileReady(false);
      setAccount(null);
      setCart({ items: [], subtotal: 0, delivery_eta_minutes: null });
      clearPreviewState();
      setLastOrder(null);
      setOrderHistory([]);
      setFavorites([]);
      setSavedAddresses([]);
      setGroupCode("");
      setGroupCodeInput("");
      setGroupOrder(null);
      setMessages([defaultWelcomeMessage]);
      setToken(result.token);
      notify("Continuing as guest", "info");
      navigate("/");
    } catch (error) {
      const message = error instanceof Error ? error.message : "API is offline — start the server to connect";
      setAuthNotice({ kind: "error", text: message });
      notify(message, "error");
    } finally {
      setAuthLoading(false);
    }
  };

  const logOut = async () => {
    if (authLoading) return;
    setAuthLoading(true);
    const oldToken = token;
    try {
      if (oldToken) {
        await request("/api/auth/logout", { method: "POST", body: JSON.stringify({}) });
      }
    } catch {
      // Clear local session even if server token was already expired.
    } finally {
      if (oldToken) {
        try { localStorage.removeItem(chatStorageKey(oldToken)); } catch { /* ignore */ }
      }
      sessionStorage.removeItem("twiggy-token");
      setToken("");
      setProfileReady(false);
      setAccount(null);
      setCart({ items: [], subtotal: 0, delivery_eta_minutes: null });
      clearPreviewState();
      setLastOrder(null);
      setOrderHistory([]);
      setFavorites([]);
      setSavedAddresses([]);
      setGroupCode("");
      setGroupCodeInput("");
      setGroupOrder(null);
      setPassword("");
      setMessages([defaultWelcomeMessage]);
      setAuthNotice({ kind: "success", text: "You’re logged out. Log in or sign up to continue." });
      notify("Logged out", "success");
      setAuthLoading(false);
      navigate("/login");
    }
  };

  const addDishToCart = async (dishId: string, quantity: number, label: string): Promise<boolean> => {
    try {
      const added = await request("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({ dish_id: dishId, quantity })
      }) as { cart: Cart };
      setCart(added.cart);
      clearPreviewState();
      notify(`Added ${quantity} × ${label}`, "success");
      return true;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not add dish", "error");
      return false;
    }
  };

  const toggleFavorite = async (dishId: string) => {
    const exists = favorites.some((item) => item.dish_id === dishId);
    try {
      const response = await request(`/api/favorites/${encodeURIComponent(dishId)}`, {
        method: exists ? "DELETE" : "POST",
        body: exists ? undefined : JSON.stringify({})
      }) as { favorites: FavoriteDish[] };
      setFavorites(response.favorites);
      notify(exists ? "Removed from favorites" : "Saved to favorites ♥", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update favorites", "error");
    }
  };

  const updateCartOptions = async (options: { coupon_code?: string | null; delivery_note?: string | null; tip?: number }) => {
    try {
      const updated = await request("/api/cart/options", {
        method: "PATCH",
        body: JSON.stringify(options)
      }) as Cart;
      setCart(updated);
      clearPreviewState();
      if (options.coupon_code) notify(`Coupon ${options.coupon_code} applied`, "success");
      else if (options.coupon_code === null) notify("Coupon removed", "info");
      else if (options.tip !== undefined) notify(options.tip > 0 ? `Tip set to ₹${options.tip}` : "Rider tip removed", "info");
      else notify("Delivery note saved", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not update checkout options", "error");
    }
  };

  const requestPreview = async () => {
    if (sidebarOrderAction) return;
    setSidebarOrderAction("preview");
    try {
      const preview = await request("/api/orders/preview", {
        method: "POST",
        body: JSON.stringify({})
      }) as OrderPreview;
      setCart(preview.cart);
      setActivePreview(preview);
      setPreviewHighValueApproved(false);
      setStatus(`Preview ready · ₹${preview.cart.total}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not create preview");
    } finally {
      setSidebarOrderAction(null);
    }
  };

  const addAndPreview = async (dishId: string, quantity: number, label: string): Promise<boolean> => {
    if (sidebarOrderAction) return false;
    setSidebarOrderAction("preview");
    try {
      const added = await request("/api/cart/items", {
        method: "POST",
        body: JSON.stringify({ dish_id: dishId, quantity })
      }) as { cart: Cart };
      setCart(added.cart);
      const preview = await request("/api/orders/preview", {
        method: "POST",
        body: JSON.stringify({})
      }) as OrderPreview;
      setCart(preview.cart);
      setActivePreview(preview);
      setPreviewHighValueApproved(false);
      setStatus(`Preview ready for ${label} · ₹${preview.cart.total}`);
      return true;
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not add this dish");
      return false;
    } finally {
      setSidebarOrderAction(null);
    }
  };

  const approveActivePreviewAmount = () => {
    setPreviewHighValueApproved(true);
    setStatus("Amount approved — confirm once more to place your order");
  };

  const placeActivePreview = async () => {
    if (!activePreview || sidebarOrderAction) return;
    if (activePreview.requires_over_2000_confirmation && !previewHighValueApproved) {
      approveActivePreviewAmount();
      return;
    }
    setSidebarOrderAction(activePreview.confirmation_id);
    try {
      const order = await request("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          confirmation_id: activePreview.confirmation_id,
          ...(activePreview.requires_over_2000_confirmation ? { confirm_high_value: true } : {})
        })
      }) as OrderSummary;
      clearPreviewState();
      setLastOrder(order);
      await Promise.all([refreshCart(), refreshOrders()]);
      setMessages((current) => [...current, {
        role: "assistant",
        text: `Order placed! ${order.order_id} is ${order.status.toLowerCase()}.`
      }]);
      setStatus(`Order placed · ${order.order_id.slice(0, 12)}`);
      setDrawerOpen(false);
      navigate("/orders");
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Could not place the order";
      clearPreviewState();
      setStatus(reason);
    } finally {
      setSidebarOrderAction(null);
    }
  };

  const approveSidebarOrderAmount = (confirmationId: string) => {
    setMessages((current) => current.map((message) => message.orderPreview?.confirmation_id === confirmationId
      ? { ...message, highValueApproved: true, text: `${message.text} You approved the amount. Please confirm once more to place the order.` }
      : message));
  };

  const keepSidebarOrderInCart = (confirmationId: string) => {
    setMessages((current) => current.map((message) => message.orderPreview?.confirmation_id === confirmationId
      ? { ...message, orderPreview: undefined, text: "No order placed. The items remain in your cart." }
      : message));
  };

  const placeSidebarOrder = async (confirmationId: string) => {
    const message = messages.find((item) => item.orderPreview?.confirmation_id === confirmationId);
    const preview = message?.orderPreview;
    if (!preview || sidebarOrderAction) return;
    if (preview.requires_over_2000_confirmation && !message.highValueApproved) {
      approveSidebarOrderAmount(confirmationId);
      return;
    }
    setSidebarOrderAction(confirmationId);
    try {
      const order = await request("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          confirmation_id: confirmationId,
          ...(preview.requires_over_2000_confirmation ? { confirm_high_value: true } : {})
        })
      }) as OrderSummary;
      setLastOrder(order);
      clearPreviewState();
      await Promise.all([refreshCart(), refreshOrders()]);
      setMessages((current) => current.map((item) => item.orderPreview?.confirmation_id === confirmationId
        ? { ...item, orderPreview: undefined, text: `Order placed! ${order.order_id} is ${order.status.toLowerCase()}.` }
        : item));
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Could not place the order";
      setStatus(reason);
      setMessages((current) => current.map((item) => item.orderPreview?.confirmation_id === confirmationId
        ? { ...item, orderPreview: undefined, text: `${reason} No order was placed; review the cart and request a fresh preview.` }
        : item));
    } finally {
      setSidebarOrderAction(null);
    }
  };

  const updateCartQuantity = async (dishId: string, quantity: number) => {
    try {
      const updated = await request(`/api/cart/items/${encodeURIComponent(dishId)}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity })
      }) as Cart;
      setCart(updated);
      clearPreviewState();
      setStatus("Cart updated — preview invalidated");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not update quantity");
    }
  };

  const removeItem = async (dishId: string) => {
    try {
      setCart(await request(`/api/cart/items/${encodeURIComponent(dishId)}`, { method: "DELETE" }));
      clearPreviewState();
      setStatus("Item removed");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not remove item");
    }
  };

  const clearCart = async () => {
    try {
      setCart(await request("/api/cart", { method: "DELETE" }));
      clearPreviewState();
      setStatus("Cart cleared");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not clear cart");
    }
  };

  const saveAddress = async (label: string, city: string, lat: number, lng: number) => {
    try {
      const response = await request("/api/addresses", {
        method: "POST",
        body: JSON.stringify({ label, city, lat, lng })
      }) as { addresses: SavedAddress[] };
      setSavedAddresses(response.addresses);
      notify(`Saved address "${label}"`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not save address", "error");
    }
  };

  const deleteAddress = async (id: string) => {
    try {
      const response = await request(`/api/addresses/${encodeURIComponent(id)}`, { method: "DELETE" }) as { addresses: SavedAddress[] };
      setSavedAddresses(response.addresses);
      notify("Address removed", "info");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not delete address", "error");
    }
  };

  const rateOrder = async (orderId: string, stars: number, feedback: string) => {
    try {
      const updated = await request(`/api/orders/${encodeURIComponent(orderId)}/rate`, {
        method: "POST",
        body: JSON.stringify({ stars, feedback })
      }) as OrderSummary;
      setLastOrder(updated);
      setOrderHistory((current) => current.map((item) => item.order_id === updated.order_id ? updated : item));
      notify(`Thanks for rating ${stars}★!`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not submit rating", "error");
    }
  };

  const cancelOrder = async (orderId: string) => {
    try {
      const cancelled = await request(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
        method: "POST",
        body: JSON.stringify({})
      }) as OrderSummary;
      setLastOrder(cancelled);
      await refreshOrders();
      setMessages((current) => [...current, { role: "assistant", text: `Order ${cancelled.order_id} has been cancelled.` }]);
      setStatus("Order cancelled");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not cancel order");
    }
  };

  const reorderSafely = async (order: OrderSummary) => {
    if (!order.items?.length) return;
    try {
      await request("/api/cart", { method: "DELETE" });
      for (const item of order.items) {
        await request("/api/cart/items", {
          method: "POST",
          body: JSON.stringify({ dish_id: item.dish_id, quantity: item.quantity })
        });
      }
      const preview = await request("/api/orders/preview", {
        method: "POST",
        body: JSON.stringify({})
      }) as OrderPreview;
      setCart(preview.cart);
      setActivePreview(preview);
      setPreviewHighValueApproved(false);
      setStatus("Past order revalidated — review & confirm");
      navigate("/cart");
    } catch (error) {
      await refreshCart();
      setStatus(error instanceof Error ? error.message : "Could not safely reorder these items");
    }
  };

  const createGroupOrder = async () => {
    try {
      const group = await request("/api/group-orders", { method: "POST", body: JSON.stringify({}) }) as GroupOrder;
      setGroupCode(group.code);
      setGroupOrder(group);
      setGroupCodeInput(group.code);
      setStatus("Group order created — share its code or link");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not create a group order");
    }
  };

  const joinGroupOrder = async () => {
    try {
      const code = groupCodeInput.trim();
      const group = await request(`/api/group-orders/${encodeURIComponent(code)}`) as GroupOrder;
      setGroupCode(group.code);
      setGroupOrder(group);
      setStatus(`Joined group order ${group.code}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not find that group order");
    }
  };

  const copyGroupLink = async () => {
    if (!groupOrder) return;
    const url = `${window.location.origin}/group?group=${encodeURIComponent(groupOrder.code)}`;
    try {
      await navigator.clipboard.writeText(url);
      setStatus(`Copied share link for ${groupOrder.code}`);
    } catch {
      setStatus(`Share code: ${groupOrder.code}`);
    }
  };

  const addDishToGroup = async (dishId: string, dishName: string, quantity = 1) => {
    if (!groupCode) return;
    try {
      const group = await request(`/api/group-orders/${encodeURIComponent(groupCode)}/items`, {
        method: "POST",
        body: JSON.stringify({ dish_id: dishId, quantity })
      }) as GroupOrder;
      setGroupOrder(group);
      setStatus(`Added ${quantity} × ${dishName} to group ${group.code}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not add to group order");
    }
  };

  const addToGroupOrder = async (suggestion: Suggestion) => {
    await addDishToGroup(suggestion.dish_id, suggestion.name, 1);
  };

  const removeGroupItem = async (dishId: string) => {
    if (!groupCode) return;
    try {
      const updated = await request(`/api/group-orders/${encodeURIComponent(groupCode)}/items/${encodeURIComponent(dishId)}`, {
        method: "DELETE"
      }) as GroupOrder;
      setGroupOrder(updated);
      notify("Removed item from group order", "info");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not remove group item", "error");
    }
  };

  const mergeGroupOrder = async () => {
    if (!groupCode) return;
    try {
      const result = await request(`/api/group-orders/${encodeURIComponent(groupCode)}/merge`, {
        method: "POST",
        body: JSON.stringify({})
      }) as { group: GroupOrder };
      setGroupOrder(result.group);
      clearPreviewState();
      await refreshCart();
      setStatus("Group items passed safety checks and were merged into your cart");
      navigate("/cart");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not merge group order");
    }
  };

  const startNewChat = async () => {
    setMessages([{ role: "assistant", text: "Fresh start! What would you like to eat today?" }]);
    if (token) {
      try { localStorage.removeItem(chatStorageKey(token)); } catch { /* ignore */ }
      try { await request("/api/chat/reset", { method: "POST", body: JSON.stringify({}) }); } catch { /* ignore */ }
    }
  };

  const startVoiceInput = () => {
    const speechWindow = window as Window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setStatus("Voice input is not supported by this browser");
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "hi-IN";
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) setInput((current) => `${current}${current ? " " : ""}${transcript}`.trim());
    };
    recognition.onerror = (event) => {
      setListening(false);
      setStatus(`Voice input failed: ${event.error}`);
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  const sendText = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || loading || !token) return;
    setInput("");
    setMessages((current) => [...current, { role: "user", text }, { role: "assistant", text: "", tools: [] }]);
    setLoading(true);
    let reply = "";
    const tools: ToolCall[] = [];
    let quickReplies: string[] | undefined;
    let completion: { order?: OrderSummary; quick_replies?: string[] } | undefined;
    const updateAssistant = () => {
      setMessages((current) => {
        const lastIndex = current.length - 1;
        if (lastIndex < 0 || current[lastIndex].role !== "assistant") return current;
        return current.map((message, index) => index === lastIndex
          ? { ...message, text: reply, tools: [...tools], quickReplies }
          : message);
      });
    };
    try {
      const response = await fetch(apiUrl("/api/chat/stream"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text })
      });
      if (!response.ok) {
        const errorBody = await parseJsonResponse(response, "Chat request failed");
        throw new Error(typeof errorBody.error === "string" ? errorBody.error : "Chat request failed");
      }
      if (!response.body) throw new Error("Streaming is unavailable in this browser");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const consume = (block: string) => {
        const eventName = block.split("\n").find((line) => line.startsWith("event:"))?.slice(6).trim();
        const data = block.split("\n").find((line) => line.startsWith("data:"))?.slice(5).trim();
        if (!eventName || !data) return;
        const payload = JSON.parse(data);
        if (eventName === "tool") {
          const call = payload as ToolCall;
          tools.push(call);
          if (["add_to_cart", "remove_from_cart", "clear_cart", "place_order"].includes(call.name)) {
            clearPreviewState();
            void refreshCart();
          }
        }
        if (eventName === "token") reply += payload.text as string;
        if (eventName === "done") {
          reply = payload.reply as string;
          quickReplies = Array.isArray(payload.quick_replies) ? payload.quick_replies : undefined;
          completion = payload;
          if (readingAloud && "speechSynthesis" in window) {
            window.speechSynthesis.cancel();
            window.speechSynthesis.speak(new SpeechSynthesisUtterance(reply));
          }
        }
        if (eventName === "error") throw new Error(payload.error as string);
        updateAssistant();
      };
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";
        blocks.forEach(consume);
        if (done) break;
      }
      if (buffer.trim()) consume(buffer);
      if (!completion) throw new Error("Chat stream ended before it completed");
      if (completion.order) {
        setLastOrder(completion.order);
        await refreshOrders();
      }
      await refreshCart();
    } catch (error) {
      reply = error instanceof Error ? error.message : "Something went wrong. Please try again.";
      updateAssistant();
    } finally {
      setLoading(false);
    }
  };

  const send = async (event?: React.FormEvent) => {
    event?.preventDefault();
    await sendText(input);
  };

  const currentNav = navItems.find((item) => item.path === route) ?? navItems[0];
  const isAuthPage = !token || route === "/login" || route === "/signup";
  const authMode: "login" | "signup" = route === "/signup" ? "signup" : "login";
  const pageTitle = currentNav.label;
  const cartCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);

  if (isAuthPage) {
    return (
      <>
        <AuthPage
          mode={authMode}
          hasSession={Boolean(token)}
          account={account}
          authLoading={authLoading}
          authNotice={authNotice}
          setAuthNotice={setAuthNotice}
          theme={theme}
          toggleTheme={() => setTheme((current) => current === "dark" ? "light" : "dark")}
          name={name}
          setName={setName}
          email={email}
          setEmail={setEmail}
          password={password}
          setPassword={setPassword}
          onSubmit={authenticate}
          onForgotPassword={requestPasswordReset}
          onResetPassword={resetPassword}
          onContinueAsGuest={continueAsGuest}
          onLogOut={logOut}
          navigate={navigate}
        />
        {toast && (
          <div className={`toast-banner ${toast.kind}`} role="status" aria-live="polite">
            <span>{toast.text}</span>
            <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification">×</button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className={`app-shell ${route === "/" ? "with-cart-panel" : "full-page-mode"}`}>
      <Sidebar
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        route={route}
        navigate={navigate}
        profile={profile}
        account={account}
        profileReady={profileReady}
        cart={cart}
        activeOrderStatus={lastOrder?.status}
        status={status}
        token={token}
        request={request}
        weather={weather}
        setWeather={setWeather}
        suggestions={suggestions}
        suggestionsLoading={suggestionsLoading}
        groupCode={groupCode}
        addToGroupOrder={addToGroupOrder}
        activePreview={activePreview}
        previewHighValueApproved={previewHighValueApproved}
        sidebarOrderAction={sidebarOrderAction}
        onAddAndPreview={addAndPreview}
        onApproveHighValue={approveActivePreviewAmount}
        onPlacePreview={placeActivePreview}
        onDismissPreview={clearPreviewState}
        onClearCart={clearCart}
        onLogOut={logOut}
        authLoading={authLoading}
      />

      <main className="conversation">
        <header className="topbar">
          <button type="button" className="mobile-menu" onClick={() => setDrawerOpen(true)} aria-label="Open menu and quick order">
            ☰
          </button>
          <div className="mobile-brand" onClick={() => navigate("/")} role="button" tabIndex={0}
            onKeyDown={(event) => { if (event.key === "Enter") navigate("/"); }}>
            <span className="brand-mark">t</span> twiggy <b>GENIE</b>
          </div>
          <div className="topbar-page-title">{pageTitle}</div>
          <div className="topbar-actions">
            {lastOrder && !["DELIVERED", "CANCELLED"].includes(lastOrder.status) && (
              <button type="button" className="live-topbar-pill" onClick={() => navigate("/orders")}>
                <i className="nav-live-dot" />
                <span>{lastOrder.status.replaceAll("_", " ")}</span>
              </button>
            )}
            <div className="assistant-id"><span className="online-dot" /><span>{profile.city} · {profile.diet.toUpperCase()}</span></div>
            <button
              type="button"
              className="theme-toggle"
              onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            >
              {theme === "dark" ? "☀" : "☾"}
            </button>
            {account && !account.is_guest ? (
              <div className="topbar-auth-group">
                <button type="button" className="topbar-account-chip" onClick={() => navigate("/profile")} title="Open profile">
                  <span className="chip-avatar">{(account.name?.[0] ?? "U").toUpperCase()}</span>
                  <span className="chip-name">{account.name}</span>
                </button>
                <button type="button" className="topbar-logout-btn" disabled={authLoading} onClick={() => void logOut()}>
                  {authLoading ? "…" : "Log out"}
                </button>
              </div>
            ) : (
              <div className="topbar-auth-group">
                <button type="button" className="topbar-login-btn" onClick={() => { setAuthNotice(null); navigate("/login"); }}>
                  Log in
                </button>
                <button type="button" className="topbar-signin-btn" onClick={() => { setAuthNotice(null); navigate("/signup"); }}>
                  Sign up
                </button>
              </div>
            )}
            {route === "/" ? (
              <button type="button" className="new-chat" onClick={() => void startNewChat()}>＋ New chat</button>
            ) : (
              <button type="button" className="new-chat" onClick={() => navigate("/cart")}>Cart ({cartCount})</button>
            )}
          </div>
        </header>

        {route === "/" && (
          <ChatPage
            messages={messages}
            input={input}
            setInput={setInput}
            loading={loading}
            profileReady={profileReady}
            listening={listening}
            readingAloud={readingAloud}
            setReadingAloud={setReadingAloud}
            startVoiceInput={startVoiceInput}
            stopVoiceInput={() => recognitionRef.current?.stop()}
            send={send}
            sendText={sendText}
            sidebarOrderAction={sidebarOrderAction}
            approveSidebarOrderAmount={approveSidebarOrderAmount}
            placeSidebarOrder={placeSidebarOrder}
            keepSidebarOrderInCart={keepSidebarOrderInCart}
            endRef={endRef}
            navigate={navigate}
          />
        )}

        {route === "/browse" && (
          <BrowsePage
            token={token}
            profileReady={profileReady}
            profile={profile}
            request={request}
            onAddToCart={addDishToCart}
            onAddAndPreview={addAndPreview}
            favorites={favorites}
            onToggleFavorite={toggleFavorite}
            groupCode={groupCode}
            onAddDishToGroup={addDishToGroup}
            navigate={navigate}
          />
        )}

        {route === "/cart" && (
          <CartPage
            cart={cart}
            profile={profile}
            coupons={coupons}
            activePreview={activePreview}
            previewHighValueApproved={previewHighValueApproved}
            sidebarOrderAction={sidebarOrderAction}
            onUpdateQuantity={updateCartQuantity}
            onRemoveItem={removeItem}
            onClearCart={clearCart}
            onUpdateOptions={updateCartOptions}
            onRequestPreview={requestPreview}
            onApproveHighValue={approveActivePreviewAmount}
            onPlacePreview={placeActivePreview}
            onDismissPreview={clearPreviewState}
            navigate={navigate}
          />
        )}

        {route === "/orders" && (
          <OrdersPage
            lastOrder={lastOrder}
            orderHistory={orderHistory}
            cancelOrder={cancelOrder}
            onRateOrder={rateOrder}
            onReorder={reorderSafely}
            navigate={navigate}
          />
        )}

        {route === "/group" && (
          <GroupPage
            groupOrder={groupOrder}
            groupCodeInput={groupCodeInput}
            setGroupCodeInput={setGroupCodeInput}
            createGroupOrder={createGroupOrder}
            joinGroupOrder={joinGroupOrder}
            copyGroupLink={copyGroupLink}
            addToGroupOrder={addToGroupOrder}
            removeGroupItem={removeGroupItem}
            mergeGroupOrder={mergeGroupOrder}
            suggestions={suggestions}
            navigate={navigate}
          />
        )}

        {route === "/profile" && (
          <ProfilePage
            profile={profile}
            setProfile={setProfile}
            allergenText={allergenText}
            setAllergenText={setAllergenText}
            updateProfile={updateProfile}
            savedAddresses={savedAddresses}
            onSaveAddress={saveAddress}
            onDeleteAddress={deleteAddress}
            account={account}
            authLoading={authLoading}
            logOut={logOut}
            navigate={navigate}
          />
        )}
      </main>

      {route === "/" && (
        <CartPanel
          cart={cart}
          removeItem={removeItem}
          clearCart={clearCart}
          lastOrder={lastOrder}
          orderHistory={orderHistory}
          cancelOrder={cancelOrder}
          groupOrder={groupOrder}
          groupCodeInput={groupCodeInput}
          setGroupCodeInput={setGroupCodeInput}
          createGroupOrder={createGroupOrder}
          joinGroupOrder={joinGroupOrder}
          mergeGroupOrder={mergeGroupOrder}
          copyGroupLink={copyGroupLink}
          navigate={navigate}
        />
      )}

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {navItems.slice(0, 5).map((item) => {
          const active = route === item.path;
          return (
            <button
              key={item.path}
              type="button"
              className={active ? "active" : ""}
              onClick={() => navigate(item.path)}
            >
              <span>{item.icon}</span>
              <small>{item.short}{item.path === "/cart" && cartCount > 0 ? ` (${cartCount})` : ""}</small>
            </button>
          );
        })}
      </nav>
      {toast && (
        <div className={`toast-banner ${toast.kind}`} role="status" aria-live="polite">
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification">×</button>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<React.StrictMode><App /></React.StrictMode>);
