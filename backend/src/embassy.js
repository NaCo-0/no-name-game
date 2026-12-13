/** Embassy (the alliance_hall building): troops donated by alliance members. They defend this castle. Pure. */
import { techLevel } from './research.js';

export const EMBASSY_PER_LEVEL = 50;
const sum = (m) => Object.values(m || {}).reduce((a, n) => a + n, 0);
export const embassyOf = (d, c) => d?.embassy?.[c] || { troops: {}, incoming: [] };
export const embassyCap = (d, c) => {
  const level = d?.buildings?.[c]?.find((b) => b.id === 'alliance_hall')?.level || 1;
  return Math.floor(EMBASSY_PER_LEVEL * level * (1 + 0.08 * techLevel(d, c, 'diplomacy')));
};
export const embassyUsed = (d, c) => { const e = embassyOf(d, c); return sum(e.troops) + e.incoming.reduce((a, x) => a + sum(x.troops), 0); };
export const embassyView = (d, c) => ({ ...embassyOf(d, c), cap: embassyCap(d, c), used: embassyUsed(d, c) });

/** Moves the donations that have arrived into the embassy (mutates d). */
export function settleEmbassy(d, c, now) {
  const e = d.embassy?.[c];
  if (!e) return;
  e.incoming = e.incoming.filter((x) => {
    if (x.arriveAt > now) return true;
    for (const [id, n] of Object.entries(x.troops)) e.troops[id] = (e.troops[id] || 0) + n;
    return false;
  });
}

export const merge = (a, b) => { const o = { ...a }; for (const [id, n] of Object.entries(b || {})) o[id] = (o[id] || 0) + n; return o; };
/** Shares the defenders' losses between the owner's troops and the embassy troops, in proportion. */
export function splitLosses(own, guests, losses) {
  const mine = {}, theirs = {};
  for (const [id, n] of Object.entries(losses || {})) {
    const g = guests[id] || 0, o = own[id] || 0;
    const k = Math.min(g, n, Math.round((n * g) / (g + o || 1)));
    if (k) theirs[id] = k;
    if (n - k) mine[id] = n - k;
  }
  return { mine, theirs };
}
export const withEmbassy = (data, c, troops) => ({ ...data, embassy: { ...(data.embassy || {}), [c]: { ...embassyOf(data, c), troops } } });
