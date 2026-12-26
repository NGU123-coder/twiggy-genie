export type CuisineVisual = {
  symbol: string;
  gradient: string;
  accent: string;
};

const visuals: Record<string, CuisineVisual> = {
  "South Indian": {
    symbol: "🥘",
    gradient: "linear-gradient(135deg, #27583f 0%, #589167 100%)",
    accent: "#27583f"
  },
  "North Indian": {
    symbol: "🍛",
    gradient: "linear-gradient(135deg, #7c3f23 0%, #c9733b 100%)",
    accent: "#8f4a28"
  },
  Chinese: {
    symbol: "🥡",
    gradient: "linear-gradient(135deg, #7a2c2c 0%, #c15c45 100%)",
    accent: "#8a3333"
  },
  Biryani: {
    symbol: "🍚",
    gradient: "linear-gradient(135deg, #6c4619 0%, #b98932 100%)",
    accent: "#7a511c"
  },
  "Street Food": {
    symbol: "🥙",
    gradient: "linear-gradient(135deg, #6e3552 0%, #b35f6f 100%)",
    accent: "#793d5a"
  },
  Healthy: {
    symbol: "🥗",
    gradient: "linear-gradient(135deg, #265c4f 0%, #5fa37e 100%)",
    accent: "#265c4f"
  },
  Desserts: {
    symbol: "🍮",
    gradient: "linear-gradient(135deg, #5e3866 0%, #a56c8e 100%)",
    accent: "#6b3f74"
  },
  Seafood: {
    symbol: "🦐",
    gradient: "linear-gradient(135deg, #1d4e68 0%, #3d8ea8 100%)",
    accent: "#1d4e68"
  }
};

export function cuisineVisual(cuisine: string): CuisineVisual {
  return visuals[cuisine] ?? {
    symbol: "🍽️",
    gradient: "linear-gradient(135deg, #204535 0%, #5c8e58 100%)",
    accent: "#204535"
  };
}
