import React, { useState } from "react";
import { cities, cityNeighborhoods, type Account, type Diet, type PageRoute, type Profile, type SavedAddress } from "../types";

type ProfilePageProps = {
  profile: Profile;
  setProfile: React.Dispatch<React.SetStateAction<Profile>>;
  allergenText: string;
  setAllergenText: (value: string) => void;
  updateProfile: (change: Partial<Profile>) => Promise<void>;
  savedAddresses: SavedAddress[];
  onSaveAddress: (label: string, city: string, lat: number, lng: number) => Promise<void>;
  onDeleteAddress: (id: string) => Promise<void>;
  account: Account | null;
  authLoading: boolean;
  logOut: () => Promise<void>;
  navigate: (route: PageRoute) => void;
};

export function ProfilePage(props: ProfilePageProps) {
  const {
    profile, setProfile, allergenText, setAllergenText, updateProfile,
    savedAddresses, onSaveAddress, onDeleteAddress, account, authLoading, logOut, navigate
  } = props;

  const neighborhoods = cityNeighborhoods[profile.city] ?? [];
  const selectedAddressLabel = profile.address?.label ?? "";
  const [newLabel, setNewLabel] = useState("");
  const [newArea, setNewArea] = useState(neighborhoods[0]?.label ?? "");

  const commitAllergens = () => {
    const parsed = allergenText.split(",").map((item) => item.trim()).filter(Boolean);
    void updateProfile({ allergens: parsed });
  };

  const handleSaveAddress = async (event: React.FormEvent) => {
    event.preventDefault();
    const area = neighborhoods.find((item) => item.label === newArea) ?? neighborhoods[0];
    if (!area || !newLabel.trim()) return;
    await onSaveAddress(`${newLabel.trim()} — ${area.label}`, profile.city, area.lat, area.lng);
    setNewLabel("");
  };

  return (
    <div className="page-container narrow page-enter">
      <div className="page-header">
        <div>
          <div className="eyebrow">SAFETY &amp; PREFERENCES</div>
          <h1>Food profile &amp; addresses</h1>
          <p>Changes here immediately apply to chat, Quick Order, Browse, and MCP calls — and invalidate any pending order preview.</p>
        </div>
      </div>

      <div className="profile-hero-banner">
        <div className="profile-hero-avatar">{(account?.is_guest ? "G" : (account?.name?.[0] ?? "T")).toUpperCase()}</div>
        <div className="profile-hero-meta">
          <h2>{account?.is_guest ? "Guest Session" : (account?.name ?? "Twiggy Customer")}</h2>
          <p>{account?.is_guest ? "Using an isolated guest profile. Sign in to sync your own account." : account?.email}</p>
        </div>
        <div className="profile-hero-stats">
          <div><span>DIET</span><strong>{profile.diet.toUpperCase()}</strong></div>
          <div><span>CITY</span><strong>{profile.city}</strong></div>
          <div><span>BUDGET</span><strong>₹{profile.budget}</strong></div>
        </div>
        <div className="profile-hero-cta">
          {account?.is_guest ? (
            <button type="button" className="hero-copy-btn" onClick={() => navigate("/login")}>
              Log in / Sign up
            </button>
          ) : (
            <button type="button" className="hero-copy-btn" disabled={authLoading} onClick={() => void logOut()}>
              {authLoading ? "Logging out…" : "Log out"}
            </button>
          )}
        </div>
      </div>

      <div className="two-col-grid">
        <div className="card profile-form-card">
          <div className="section-label">YOUR FOOD PROFILE</div>

          <label className="field-label" htmlFor="pf-diet">Dietary preference</label>
          <select id="pf-diet" value={profile.diet} onChange={(event) => void updateProfile({ diet: event.target.value as Diet })}>
            <option value="veg">Vegetarian</option>
            <option value="jain">Jain</option>
            <option value="eggetarian">Eggetarian</option>
            <option value="nonveg">Non-vegetarian</option>
          </select>

          <label className="field-label" htmlFor="pf-city">Delivery city</label>
          <select id="pf-city" value={profile.city} onChange={(event) => {
            const nextCity = event.target.value;
            setNewArea((cityNeighborhoods[nextCity] ?? [])[0]?.label ?? "");
            void updateProfile({ city: nextCity, address: null });
          }}>
            {cities.map((city) => <option key={city}>{city}</option>)}
          </select>

          <label className="field-label" htmlFor="pf-address">Active delivery area (sets ETA)</label>
          <select id="pf-address" value={selectedAddressLabel} onChange={(event) => {
            const chosen = neighborhoods.find((area) => area.label === event.target.value)
              ?? savedAddresses.find((addr) => addr.label === event.target.value)
              ?? null;
            void updateProfile({ address: chosen ? { label: chosen.label, lat: chosen.lat, lng: chosen.lng } : null });
          }}>
            <option value="">City center (default)</option>
            {neighborhoods.map((area) => <option key={area.label} value={area.label}>{area.label}</option>)}
            {savedAddresses.filter((addr) => addr.city === profile.city).map((addr) => (
              <option key={addr.id} value={addr.label}>★ {addr.label}</option>
            ))}
          </select>

          <label className="field-label" htmlFor="pf-allergens">Allergies &amp; avoidances (comma-separated)</label>
          <input
            id="pf-allergens"
            placeholder="e.g. peanuts, dairy, shellfish"
            value={allergenText}
            onChange={(event) => setAllergenText(event.target.value)}
            onBlur={commitAllergens}
            onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
          />

          <label className="field-label" htmlFor="pf-budget">Default budget (₹)</label>
          <input
            id="pf-budget"
            type="number"
            min="1"
            max="100000"
            value={profile.budget}
            onChange={(event) => setProfile((current) => ({ ...current, budget: Number(event.target.value) || 1 }))}
            onBlur={() => void updateProfile({ budget: profile.budget })}
            onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
          />

          <div className="profile-note">
            <span className="shield">✓</span>
            <span>Allergen synonyms (groundnut → peanut, milk/ghee/butter → dairy, prawns/shrimp → shellfish) are enforced server-side.</span>
          </div>
        </div>

        <div className="card">
          <div className="section-label">SAVED ADDRESSES</div>
          <form className="saved-address-form" onSubmit={(event) => void handleSaveAddress(event)}>
            <input
              placeholder="Label (e.g. Home, Office)"
              value={newLabel}
              maxLength={40}
              onChange={(event) => setNewLabel(event.target.value)}
              required
            />
            <select value={newArea} onChange={(event) => setNewArea(event.target.value)} aria-label="Neighborhood">
              {neighborhoods.map((area) => <option key={area.label} value={area.label}>{area.label}</option>)}
            </select>
            <button type="submit" className="secondary-btn" disabled={!newLabel.trim()}>Save</button>
          </form>
          {savedAddresses.length === 0 ? (
            <p className="muted">No saved addresses yet. Add Home or Office to switch delivery ETAs in one tap.</p>
          ) : (
            <div className="saved-address-list">
              {savedAddresses.map((addr) => {
                const isActive = profile.address?.label === addr.label;
                return (
                  <div className={`saved-address-row ${isActive ? "active" : ""}`} key={addr.id}>
                    <div>
                      <strong>{addr.label}</strong>
                      <span>{addr.city}</span>
                    </div>
                    <div className="history-card-actions">
                      <button
                        type="button"
                        className={isActive ? "primary-btn small" : "secondary-btn small"}
                        onClick={() => void updateProfile({ city: addr.city, address: { label: addr.label, lat: addr.lat, lng: addr.lng } })}
                      >{isActive ? "Active" : "Use"}</button>
                      <button type="button" className="clear-cart" onClick={() => void onDeleteAddress(addr.id)} aria-label={`Delete ${addr.label}`}>×</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
