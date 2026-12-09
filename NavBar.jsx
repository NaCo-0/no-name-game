import "./NavBar.css";

// Rang-e har tamaddon + esm-e file-e icon-ha (public/assets/ui/<id>_<tab>.png)
export const NAV_THEMES = {
  sultanate: { name: "The Sultanate",      accent: "#4f9d6b", bar: "#2f4a4a" },
  edo:       { name: "The Edo Shogunate",  accent: "#c24a55", bar: "#2f3347" },
  steppe:    { name: "The Steppe Horde",   accent: "#d9962f", bar: "#4a2f14" },
  persia:    { name: "The Persian Empire", accent: "#4aa3a3", bar: "#2a4747" },
  rome:      { name: "The Roman Empire",   accent: "#7a1f3a", bar: "#2e2a2d" },
  frost:     { name: "The Frost Realm",    accent: "#5f7fa3", bar: "#2a3347" },
};

const TABS = [
  ["map", "Map"],
  ["army", "Army"],
  ["alliance", "Alliance"],
  ["letters", "Letters"],
  ["more", "More"],
];

// culture: "persia" | "rome" | ...   (hamoon id-ye server)
// badges:  { city: true, letters: true }
// onTab:   (tabId) => void
export default function NavBar({ culture, badges = {}, onTab = () => {} }) {
  const t = NAV_THEMES[culture];
  if (!t) return null;
  const icon = (tab) => `/assets/ui/${culture}_${tab}.png`;

  return (
    <div className="nb-bar" style={{ "--accent": t.accent, "--bar": t.bar }}>
      <button className="nb-city" onClick={() => onTab("city")}>
        <img alt="" src={icon("city")} />
        <span>City</span>
        {badges.city && <span className="nb-badge" />}
      </button>
      <div className="nb-items">
        {TABS.map(([id, label]) => (
          <button key={id} className="nb-item" onClick={() => onTab(id)}>
            <img alt="" src={icon(id)} />
            <span>{label}</span>
            {badges[id] && <span className="nb-badge" />}
          </button>
        ))}
      </div>
    </div>
  );
}
