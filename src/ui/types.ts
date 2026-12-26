export type PageRoute = "/" | "/browse" | "/cart" | "/orders" | "/group" | "/profile" | "/login" | "/signup";

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type VegType = "veg" | "egg" | "nonveg";

export type DeliveryAddress = { label: string; lat: number; lng: number };
export type SavedAddress = { id: string; label: string; city: string; lat: number; lng: number };

export type Profile = {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
  address: DeliveryAddress | null;
};

export type Account = { name: string; email: string; is_guest: boolean };

export type RestaurantSummary = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  is_open: boolean;
  price_band: number;
  delivery_eta_minutes: number;
  travel_minutes: number;
  matching_dish_count: number;
};

export type MenuItem = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  delivery_eta_minutes: number;
};

export type MenuResponse = {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    description: string;
    rating: number;
    is_open: boolean;
  };
  items: MenuItem[];
  hidden_unsafe_item_count: number;
};

export type CartItem = {
  dish_id: string;
  name: string;
  restaurant_id?: string;
  restaurant_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  allergens: string[];
  veg_type?: VegType;
};

export type Coupon = {
  code: string;
  label: string;
  min_order: number;
  discount_amount: number;
  free_delivery?: boolean;
};

export type CartPricing = {
  item_total: number;
  delivery_fee: number;
  packaging_fee: number;
  gst: number;
  discount: number;
  coupon_code: string | null;
  tip: number;
  grand_total: number;
};

export type FavoriteDish = {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  price: number;
  rating: number;
  veg_type: VegType;
  spice_level: number;
  delivery_eta_minutes: number;
  safe_for_profile: boolean;
};

export type Cart = {
  items: CartItem[];
  subtotal: number;
  total?: number;
  delivery_eta_minutes: number | null;
  delivery_note?: string | null;
  pricing?: CartPricing;
};

export type ToolCall = { name: string; input: Record<string, unknown>; result?: unknown; error?: string };

export type OrderPreview = {
  confirmation_id: string;
  expires_in_seconds?: number;
  requires_over_2000_confirmation: boolean;
  cart: Cart & { total: number };
};

export type Message = {
  role: "user" | "assistant";
  text: string;
  tools?: ToolCall[];
  quickReplies?: string[];
  orderPreview?: OrderPreview;
  highValueApproved?: boolean;
};

export type OrderSummary = {
  order_id: string;
  status: string;
  total?: number;
  restaurant?: { id: string; name: string };
  delivery_address?: DeliveryAddress;
  delivery_note?: string | null;
  coupon_code?: string | null;
  tip?: number;
  pricing?: CartPricing;
  rating?: number | null;
  feedback?: string | null;
  items?: Array<{ dish_id: string; name: string; quantity: number }>;
  created_at?: string;
};

export type Suggestion = {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  price: number;
  rating?: number;
  veg_type?: VegType;
  spice_level?: number;
  delivery_eta_minutes?: number;
};

export type GroupOrder = {
  code: string;
  city: string;
  merged: boolean;
  is_host?: boolean;
  items: Array<{ dish_id: string; name: string; quantity: number; restaurant_name: string }>;
};

export const cities = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
export const cuisines = [
  "South Indian", "North Indian", "Chinese", "Biryani",
  "Street Food", "Healthy", "Desserts", "Seafood"
];

export const navItems: Array<{ path: PageRoute; label: string; short: string; icon: string }> = [
  { path: "/", label: "Genie Chat", short: "Chat", icon: "✳" },
  { path: "/browse", label: "Browse & Order", short: "Browse", icon: "◈" },
  { path: "/cart", label: "Cart & Checkout", short: "Cart", icon: "⌑" },
  { path: "/orders", label: "Orders", short: "Orders", icon: "◎" },
  { path: "/group", label: "Group Order", short: "Group", icon: "⊞" },
  { path: "/profile", label: "Profile & Account", short: "Profile", icon: "◉" }
];

export const cityNeighborhoods: Record<string, DeliveryAddress[]> = {
  Bengaluru: [
    { label: "MG Road (Central)", lat: 12.9716, lng: 77.5946 },
    { label: "Indiranagar", lat: 12.9784, lng: 77.6408 },
    { label: "Koramangala", lat: 12.9352, lng: 77.6245 },
    { label: "Whitefield", lat: 12.9698, lng: 77.75 }
  ],
  Mumbai: [
    { label: "Dadar (Central)", lat: 19.076, lng: 72.8777 },
    { label: "Bandra West", lat: 19.0596, lng: 72.8295 },
    { label: "Andheri East", lat: 19.1136, lng: 72.8697 },
    { label: "Colaba", lat: 18.9067, lng: 72.8147 }
  ],
  Delhi: [
    { label: "Connaught Place", lat: 28.6139, lng: 77.209 },
    { label: "Hauz Khas", lat: 28.5494, lng: 77.2001 },
    { label: "Rohini", lat: 28.7495, lng: 77.0565 },
    { label: "Lajpat Nagar", lat: 28.57, lng: 77.24 }
  ],
  Hyderabad: [
    { label: "Banjara Hills", lat: 17.385, lng: 78.4867 },
    { label: "Hitech City", lat: 17.4435, lng: 78.3772 },
    { label: "Secunderabad", lat: 17.4399, lng: 78.4983 },
    { label: "Gachibowli", lat: 17.4401, lng: 78.3489 }
  ],
  Chennai: [
    { label: "T. Nagar", lat: 13.0827, lng: 80.2707 },
    { label: "Adyar", lat: 13.0012, lng: 80.2565 },
    { label: "Velachery", lat: 12.9815, lng: 80.218 },
    { label: "Anna Nagar", lat: 13.085, lng: 80.2101 }
  ],
  Pune: [
    { label: "Shivajinagar", lat: 18.5204, lng: 73.8567 },
    { label: "Koregaon Park", lat: 18.5362, lng: 73.8939 },
    { label: "Hinjewadi", lat: 18.5913, lng: 73.7389 },
    { label: "Kothrud", lat: 18.5074, lng: 73.8077 }
  ]
};
