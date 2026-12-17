/**
 * Market building sheet (3 tabs):
 *   Exchange   sell / buy / swap resources with the NPC market (dynamic prices, world events)
 *   Merchant   the travelling caravan: limited offers that refresh every few hours
 *   Alliance   send resources to a member of your alliance (daily cap + tax)
 * All numbers come from the server (state.market, GET /api/game/market/quote); nothing is calculated here
 * except the countdowns.
 */
import { getToken, ApiError } from '../../src/api.js';

async function request(method, path, body) {
  const headers = { Authorization: `Bearer ${getToken()}` };
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { method, headers, body: body && JSON.stringify(body), cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new ApiError(res.status, data?.message || 'request failed', data || {});
  return data;
}
/** body = { mode: 'sell'|'buy'|'swap', res, to?, amount }  -> the whole economy state (same as /state) */
export const marketTradeApi = (body) => request('POST', '/api/game/market/trade', body);
export const marketOfferApi = (offerId) => request('POST', '/api/game/market/merchant', { offerId });
export const marketItemApi = (body) => request('POST', '/api/game/market/item', body);
export const marketAllyApi = (playerId, res, amount) => request('POST', '/api/game/market/ally', { playerId, res, amount });
export const marketQuoteApi = ({ mode, res, to, amount }) => {
  const q = new URLSearchParams({ mode, res, amount: String(amount) });
  if (to) q.set('to', to);
  return request('GET', '/api/game/market/quote?' + q.toString());
};

const CSS = `
.mk-tabs { display: flex; gap: 6px; padding: 10px 14px 0; }
.mk-event { margin: 12px 14px 0; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--border-color); background: var(--paneldeep-color); font-size: 12px; color: var(--inksoft-color); }
.mk-event b { color: var(--ink-color); font-size: 13px; }
.mk-event.hot { border-color: var(--highlight-color); background: color-mix(in srgb, var(--highlight-color) 10%, var(--paneldeep-color)); }
.mk-chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
.mk-chip { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: var(--panel-color); border: 1px solid var(--border-color); }
.mk-chip.up { color: #e0655a; } .mk-chip.down { color: #6fd37a; }
.mk-chip .icon { width: 12px; height: 12px; }
.mk-prices { margin: 12px 14px 0; display: grid; gap: 6px; }
.mk-price { display: grid; grid-template-columns: 1.2fr 1fr 1fr 0.8fr; gap: 6px; align-items: center; padding: 8px 10px; border-radius: 10px; background: var(--paneldeep-color); border: 1px solid var(--border-color); font-size: 12px; font-variant-numeric: tabular-nums; cursor: pointer; }
.mk-price.sel { border-color: var(--accent-color); }
.mk-price.head { cursor: default; background: none; border: none; font-size: 10.5px; text-transform: uppercase; letter-spacing: .05em; color: var(--inksoft-color); padding-bottom: 0; }
.mk-price .name { display: flex; align-items: center; gap: 6px; font-weight: 700; }
.mk-price .icon { width: 24px; height: 24px; object-fit: contain; }
.mk-price .arrow.up { color: #e0655a; } .mk-price .arrow.down { color: #6fd37a; } .mk-price .arrow.flat { color: var(--inksoft-color); }
.mk-form { margin: 12px 14px 0; padding: 12px; border-radius: 12px; border: 1px solid var(--border-color); background: var(--paneldeep-color); }
.mk-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 8px; }
.mk-row label { font-size: 11px; color: var(--inksoft-color); min-width: 44px; }
.mk-input { flex: 1; min-width: 90px; padding: 8px 10px; border-radius: 9px; border: 1px solid var(--border-color); background: var(--panel-color); color: var(--ink-color); font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }
.mk-quick { padding: 6px 9px; border-radius: 8px; border: 1px solid var(--border-color); background: var(--panel-color); color: var(--inksoft-color); font-size: 11px; font-weight: 700; cursor: pointer; }
.mk-form { display: grid; gap: 12px; padding: 12px; }
.mk-ev-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 2px; }
.mk-ev-top .mk-chips { margin-top: 0; flex: none; }
.mk-seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 4px; border-radius: 14px; background: var(--panel-color); border: 1px solid var(--border-color); }
.mk-seg-btn { padding: 10px 0; border-radius: 10px; border: 0; background: none; color: var(--inksoft-color); font-size: 14px; font-weight: 700; cursor: pointer; transition: background .15s, color .15s, transform .1s; }
.mk-seg-btn:active { transform: scale(.96); }
.mk-seg-btn.active { background: var(--accent-color); color: #fff; box-shadow: inset 0 1px 0 rgba(255,255,255,.2), 0 2px 8px rgba(0,0,0,.3); }
.mk-field { display: grid; gap: 8px; }
.mk-field > label { display: flex; justify-content: space-between; align-items: baseline; min-width: 0; font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--inksoft-color); }
.mk-field > label em { font-style: normal; font-weight: 600; letter-spacing: 0; text-transform: none; font-size: 12px; opacity: .85; }
.mk-res-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.mk-res { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; padding: 9px 4px 8px; min-width: 0; border-radius: 14px; border: 1px solid var(--border-color); background: var(--panel-color); color: var(--inksoft-color); font-size: 12.5px; font-weight: 700; cursor: pointer; transition: background .15s, border-color .15s, transform .1s; }
.mk-res .icon { width: 32px; height: 32px; object-fit: contain; filter: drop-shadow(0 1px 0 rgba(0,0,0,.35)); }
.mk-res .pr { font-size: 11.5px; font-weight: 600; font-variant-numeric: tabular-nums; opacity: .85; display: flex; align-items: baseline; gap: 4px; }
.mk-res .tr { font-style: normal; font-size: 10px; font-weight: 700; }
.mk-res .tr.up { color: #e0655a; } .mk-res .tr.down { color: #6fd37a; }
.mk-res.active .tr { color: #fff; }
.mk-res span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mk-res:active { transform: scale(.95); }
.mk-res.active { background: color-mix(in srgb, var(--accent-color) 85%, #000); border-color: var(--highlight-color); color: #fff; box-shadow: inset 0 1px 0 rgba(255,255,255,.18); }
@media (hover: hover) { .mk-res:not(.active):hover, .mk-seg-btn:not(.active):hover { filter: brightness(1.2); } }
.mk-amount { display: flex; gap: 8px; align-items: stretch; }
.mk-amount .mk-input { min-width: 0; height: 46px; padding: 0 14px; font-size: 18px; border-radius: 12px; }
.mk-quick { min-width: 52px; padding: 0 10px; border-radius: 12px; font-size: 12.5px; }
.mk-result { min-height: 36px; display: flex; align-items: center; justify-content: center; text-align: center; padding: 8px 12px; border-radius: 12px; border: 1px dashed var(--border-color); font-size: 14px; font-weight: 700; color: var(--ink-color); }
.mk-form .mk-go.mk-go.action-btn.primary { width: 100%; min-height: 50px; font-size: 16px; letter-spacing: .02em; }
.mk-form .mk-go.mk-go.action-btn.primary:disabled { opacity: .45; box-shadow: none; }
.mk-result.err { color: #e0655a; font-weight: 600; font-size: 12px; border-color: color-mix(in srgb, #e0655a 50%, transparent); }
.mk-bar { height: 6px; border-radius: 4px; background: var(--panel-color); overflow: hidden; margin-top: 4px; }
.mk-bar i { display: block; height: 100%; background: var(--accent-color); }
.mk-note { margin: 10px 14px 0; font-size: 11.5px; color: var(--inksoft-color); }
.mk-offers { margin: 12px 14px 0; display: grid; gap: 10px; }
.mk-offer { padding: 12px; border-radius: 12px; border: 1px solid var(--border-color); background: var(--paneldeep-color); display: grid; gap: 8px; }
.mk-offer.done { opacity: .5; }
.mk-offer .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.mk-offer .title { font-size: 14px; font-weight: 800; color: var(--ink-color); }
.mk-offer .kind { font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: var(--inksoft-color); }
.mk-off { padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 800; background: #2f7d45; color: #fff; }
.mk-cost { display: flex; flex-wrap: wrap; gap: 6px; }
.mk-log { margin: 12px 14px 14px; font-size: 11.5px; color: var(--inksoft-color); display: grid; gap: 4px; }
`;
export function injectMarketCss() {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('mk-css');
  if (!el) { el = document.createElement('style'); el.id = 'mk-css'; document.head.appendChild(el); }
  el.textContent = CSS;
}

const RES = ['food', 'wood', 'stone', 'iron'];

export function createMarketUI({ React, Icon, fmt, fmtTime, resIcon, socialApi }) {
  const e = React.createElement;
  // names of the resources in the civilization's own words; the sheet sets them from its `names` prop
  let resName = (r) => (r === 'coin' ? 'Coins' : r[0].toUpperCase() + r.slice(1));
  const { useState, useEffect, useRef } = React;
  const useSecond = () => {
    const [, set] = useState(0);
    useEffect(() => { const iv = setInterval(() => set((n) => n + 1), 1000); return () => clearInterval(iv); }, []);
  };
  const num = (v) => Math.max(0, Math.floor(Number(String(v).replace(/[^0-9]/g, '')) || 0));
  const money = (n) => (n >= 100 ? Math.round(n).toLocaleString('en-US') : n >= 10 ? n.toFixed(1) : n.toFixed(2));
  const pct = (m) => (m >= 1 ? '+' : '') + Math.round((m - 1) * 100) + '%';
  const costChips = (cost, have) => Object.entries(cost).map(([r, v]) => e('div', { key: r, className: 'cost-chip' + ((have[r] || 0) < v ? ' insufficient' : '') }, resIcon(r), fmt(v)));

  const shell = (title, level, onClose, tab, setTab, ...body) => e('div', { className: 'overlay open', onClick: (ev) => { if (ev.target === ev.currentTarget) onClose(); } },
    e('div', { className: 'sheet', style: { maxHeight: '88vh', overflowY: 'auto' } },
      e('div', { className: 'sheet-head' },
        e('div', { className: 'sheet-title' }, e('div', { className: 'icon-wrap' }, (window.__artIcon ? window.__artIcon('bld:market', 'scale') : Icon('scale'))), e('div', null, e('h2', null, title), e('div', { className: 'level-row' }, e('span', { className: 'level-pill' }, 'LEVEL ' + level)))),
        e('button', { className: 'close-btn', onClick: onClose }, Icon('close'))),
      e('div', { className: 'mk-tabs' }, [['exchange', 'Exchange'], ['items', 'Items'], ['merchant', 'Merchant'], ['alliance', 'Alliance']].map(([id, name]) =>
        e('button', { key: id, className: 'chat-tab' + (tab === id ? ' active' : ''), onClick: () => setTab(id) }, name))),
      ...body));

  // ---------- Exchange ----------
  function Exchange({ market, resources, serverNow, onTrade }) {
    const [mode, setMode] = useState('sell');
    const [res, setRes] = useState('wood');
    const [to, setTo] = useState('iron');
    const [amount, setAmount] = useState('');
    const [quote, setQuote] = useState(null);
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
    const seq = useRef(0);
    const n = num(amount);
    const target = mode === 'swap' && to === res ? (RES.find((r) => r !== res)) : to;

    useEffect(() => {
      setQuote(null); setErr('');
      if (n < market.minTrade) return undefined;
      const id = ++seq.current;
      const t = setTimeout(() => {
        marketQuoteApi({ mode, res, to: mode === 'swap' ? target : undefined, amount: n })
          .then((q) => { if (id === seq.current) setQuote(q); })
          .catch((er) => { if (id === seq.current) setErr(er.message); });
      }, 250);
      return () => clearTimeout(t);
    }, [mode, res, target, n, resources.food, resources.wood, resources.stone, resources.iron, resources.coin]);

    const ev = market.event;
    const touched = Object.entries(ev.mult || {});
    const go = async () => {
      if (busy || !quote) return;
      setBusy(true);
      const ok = await onTrade({ mode, res, to: mode === 'swap' ? target : undefined, amount: n });
      setBusy(false);
      if (ok) setAmount('');
    };
    const left = Math.max(0, market.intake.cap - market.intake.earned);
    const quick = (f) => {
      const have = Math.floor(resources[res] || 0);
      setAmount(String(mode === 'buy' ? Math.max(market.minTrade, Math.floor(Math.max(0, (market.storage || 0) - have) * f)) : Math.floor(have * f)));
    };
    const give = quote && Object.entries(quote.give)[0], get = quote && Object.entries(quote.get)[0];
    // the summary line only exists while there is something to say, so it never leaves an empty gap above the button
    const resultText = quote && give && get
      ? (mode === 'buy' ? 'Pay ' + fmt(give[1]) + ' ' + resName('coin') + ' → get ' + fmt(n) + ' ' + resName(res)
        : mode === 'sell' ? 'Get ' + fmt(get[1]) + ' ' + resName('coin') + ' for ' + fmt(n) + ' ' + resName(res)
          : 'Get ' + fmt(get[1]) + ' ' + resName(get[0]) + ' for ' + fmt(n) + ' ' + resName(res))
      : (n > 0 && n < market.minTrade ? 'Minimum trade: ' + market.minTrade : '');
    const result = err ? e('div', { className: 'mk-result err' }, err) : resultText ? e('div', { className: 'mk-result' }, resultText) : null;


    const resCard = (r, active, onClick, side) => {
      const p = market.prices[r], v = side === 'buy' ? p.buy : p.sell, d = Math.round(((p.mid / p.base) - 1) * 100);
      return e('button', { key: r, className: 'mk-res' + (active ? ' active' : ''), onClick },
        resIcon(r), e('span', { className: 'nm' }, resName(r)),
        e('span', { className: 'pr' }, money(v * 100), d ? e('i', { className: 'tr ' + (d > 0 ? 'up' : 'down') }, (d > 0 ? '▲' : '▼') + Math.abs(d) + '%') : null));
    };
    return e(React.Fragment, null,
      e('div', { className: 'mk-event' + (touched.length ? ' hot' : '') },
        e('div', { className: 'mk-ev-top' },
          e('div', null, e('b', null, ev.name), ' · ' + fmtTime((ev.endsAt - serverNow()) / 1000) + ' left'),
          touched.length > 0 && e('div', { className: 'mk-chips' }, touched.map(([r, m]) => e('span', { key: r, className: 'mk-chip ' + (m > 1 ? 'up' : 'down') }, resIcon(r), pct(m))))),
        e('div', null, ev.desc)),
      e('div', { className: 'mk-form' },
        e('div', { className: 'mk-seg' }, [['sell', 'Sell'], ['buy', 'Buy'], ['swap', 'Swap']].map(([id, name]) =>
          e('button', { key: id, className: 'mk-seg-btn' + (mode === id ? ' active' : ''), onClick: () => setMode(id) }, name))),
        e('div', { className: 'mk-field' }, e('label', null, mode === 'buy' ? 'Buy' : 'Give', e('em', null, mode === 'buy' ? 'Market asks, per 100' : 'Market pays, per 100')),
          e('div', { className: 'mk-res-grid' }, RES.map((r) => resCard(r, res === r, () => { setRes(r); if (to === r) setTo(RES.find((x) => x !== r)); }, mode === 'buy' ? 'buy' : 'sell')))),
        mode === 'swap' && e('div', { className: 'mk-field' }, e('label', null, 'For', e('em', null, 'Market asks, per 100')),
          e('div', { className: 'mk-res-grid' }, RES.filter((r) => r !== res).map((r) => resCard(r, target === r, () => setTo(r), 'buy')))),
        e('div', { className: 'mk-field' }, e('label', null, 'Amount', e('em', null, 'You have ' + fmt(resources[res] || 0))),
          e('div', { className: 'mk-amount' },
            e('input', { className: 'mk-input', inputMode: 'numeric', placeholder: 'min ' + market.minTrade, value: amount, onChange: (ev) => setAmount(ev.target.value.replace(/[^0-9]/g, '')) }),
            [0.25, 0.5, 1].map((f) => e('button', { key: f, className: 'mk-quick', onClick: () => quick(f) }, f === 1 ? 'Max' : f * 100 + '%')))),
        result,
        e('button', { className: 'action-btn primary mk-go', disabled: !quote || busy, onClick: go }, mode === 'sell' ? 'Sell' : mode === 'buy' ? 'Buy' : 'Swap')),
      e('div', { className: 'mk-note' },
        mode === 'sell' || mode === 'swap' ? 'Selling lowers YOUR price for that resource; it recovers over a few hours. ' : '',
        'The market pays ' + Math.round(market.sellFactor * 100) + '% and asks ' + Math.round(market.buyFactor * 100) + '% of the middle price (upgrade the Market to narrow it).',
        e('div', { className: 'mk-bar' }, e('i', { style: { width: Math.min(100, 100 * market.intake.earned / market.intake.cap) + '%' } })),
        'Coins paid to you today: ' + fmt(market.intake.earned) + ' / ' + fmt(market.intake.cap) + ' · resets in ' + fmtTime((market.intake.resetsAt - serverNow()) / 1000) + (left <= 0 ? ' · limit reached' : '')));
  }

  // ---------- Items ----------
  function Items({ market, resources, serverNow, onItem }) {
    const [qty, setQty] = useState(1);
    const [busy, setBusy] = useState('');
    const go = async (mode, it) => { setBusy(mode + it.id); await onItem({ mode, item: it.id, count: qty }); setBusy(''); };
    const left = Math.max(0, market.intake.cap - market.intake.earned);
    return e(React.Fragment, null,
      e('div', { className: 'mk-event' }, e('b', null, 'Items'),
        e('div', null, 'Sell spare items for coins or buy the ones you need. Prices are fixed. Item sales count toward the daily coin limit (' + fmt(market.intake.earned) + ' / ' + fmt(market.intake.cap) + ').')),
      e('div', { className: 'mk-row', style: { margin: '10px 14px 0' } }, e('label', null, 'Amount'),
        [1, 5, 10].map((q) => e('button', { key: q, className: 'chat-tab' + (qty === q ? ' active' : ''), onClick: () => setQty(q) }, '×' + q))),
      e('div', { className: 'mk-offers' }, market.items.map((it) => e('div', { key: it.id, className: 'mk-offer' },
        e('div', { className: 'top' }, e('div', { className: 'title' }, it.name), e('span', { className: 'kind' }, 'You have ' + it.have)),
        e('div', { className: 'action-row' },
          e('button', { className: 'action-btn secondary', disabled: it.have < qty || it.sell * qty > left || busy === 'sell' + it.id, onClick: () => go('sell', it) }, 'Sell ' + fmt(it.sell * qty) + ' ' + resName('coin')),
          it.buy != null && e('button', { className: 'action-btn primary', disabled: (resources.coin || 0) < it.buy * qty || busy === 'buy' + it.id, onClick: () => go('buy', it) }, 'Buy ' + fmt(it.buy * qty) + ' ' + resName('coin')))))));
  }

  // ---------- Merchant ----------
  function Merchant({ market, resources, serverNow, onBuy }) {
    const m = market.merchant;
    const [busy, setBusy] = useState('');
    const buy = async (o) => { setBusy(o.id); await onBuy(o); setBusy(''); };
    return e(React.Fragment, null,
      e('div', { className: 'mk-event hot' }, e('b', null, 'Travelling Merchant'), ' · new offers in ' + fmtTime((m.endsAt - serverNow()) / 1000),
        e('div', null, 'A caravan stops here every ' + market.slotHours + ' hours with a few limited offers. Leftovers leave with it.')),
      e('div', { className: 'mk-offers' }, m.offers.map((o) => {
        const done = o.bought >= o.stock;
        const poor = Object.entries(o.cost).some(([r, v]) => (resources[r] || 0) < v);
        const reward = o.reward.items ? Object.entries(o.reward.items).map(([id, n]) => (n > 1 ? n + '× ' : '') + o.title).join(', ') : fmt(o.reward.res.coin) + ' ' + resName('coin');
        return e('div', { key: o.id, className: 'mk-offer' + (done ? ' done' : '') },
          e('div', { className: 'top' }, e('div', null, e('div', { className: 'kind' }, o.kind === 'pack' ? 'Resource pack' : o.kind === 'item' ? 'Item' : 'Barter'), e('div', { className: 'title' }, reward)),
            o.discount > 0 && e('span', { className: 'mk-off' }, '-' + o.discount + '%')),
          e('div', { className: 'mk-cost' }, costChips(o.cost, resources), o.listPrice && e('span', { style: { fontSize: 11, opacity: .6, alignSelf: 'center' } }, 'usually ' + fmt(o.listPrice))),
          e('div', { className: 'action-row' }, e('button', { className: 'action-btn primary', disabled: done || poor || busy === o.id, onClick: () => buy(o) },
            done ? 'Bought' : poor ? 'Not enough' : 'Buy' + (o.stock > 1 ? ' (' + (o.stock - o.bought) + ' left)' : ''))));
      })),
      e('div', { className: 'mk-note' }, 'Packs go to your bag (Inventory). Prices follow today\'s world event.'));
  }

  // ---------- Alliance ----------
  function Ally({ market, resources, me, serverNow, onSend }) {
    const a = market.ally;
    const [members, setMembers] = useState(null);
    const [to, setTo] = useState(null);
    const [res, setRes] = useState('wood');
    const [amount, setAmount] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => { socialApi.getAlliance().then((r) => setMembers((r.alliance?.members || []).filter((m) => m.id !== me))).catch(() => setMembers([])); }, [me]);
    const n = num(amount), tax = Math.floor(n * a.tax), net = n - tax;
    const value = Math.ceil(n * a.unitValue[res]);
    const room = a.cap - a.sent;
    const why = !to ? 'Choose a member' : n < a.minAmount ? 'Minimum ' + a.minAmount : n > (resources[res] || 0) ? 'Not enough ' + resName(res) : value > room ? 'Over your daily limit' : '';
    const go = async () => { setBusy(true); const ok = await onSend(to, res, n); setBusy(false); if (ok) setAmount(''); };
    return e(React.Fragment, null,
      e('div', { className: 'mk-event' }, e('b', null, 'Alliance trade'),
        e('div', null, 'Send resources to a member of your alliance. ' + Math.round(a.tax * 100) + '% of each transfer is destroyed (tax). Coins can not be sent.'),
        e('div', { className: 'mk-bar' }, e('i', { style: { width: Math.min(100, 100 * a.sent / a.cap) + '%' } })),
        'Sent today: ' + fmt(a.sent) + ' / ' + fmt(a.cap) + ' coin-value (1000 wood = 80) · resets in ' + fmtTime((a.resetsAt - serverNow()) / 1000)),
      members && !members.length && e('p', { className: 'sheet-desc', style: { padding: '0 14px' } }, 'Join an alliance to trade with its members.'),
      members && members.length > 0 && e('div', { className: 'mk-form' },
        e('div', { className: 'mk-row' }, e('label', null, 'To'), members.map((m) => e('button', { key: m.id, className: 'chat-tab' + (to === m.id ? ' active' : ''), onClick: () => setTo(m.id) }, m.username))),
        e('div', { className: 'mk-field' }, e('label', null, 'Send'), e('div', { className: 'mk-res-grid' }, RES.map((r) => e('button', { key: r, className: 'mk-res' + (res === r ? ' active' : ''), onClick: () => setRes(r) }, resIcon(r), e('span', null, resName(r)))))),
        e('div', { className: 'mk-row' }, e('label', null, 'Amount'),
          e('input', { className: 'mk-input', inputMode: 'numeric', placeholder: 'min ' + a.minAmount, value: amount, onChange: (ev) => setAmount(ev.target.value.replace(/[^0-9]/g, '')) }),
          e('button', { className: 'mk-quick', onClick: () => setAmount(String(Math.floor(resources[res] || 0))) }, 'Max')),
        e('div', { className: 'mk-result' + (why && n ? ' err' : '') }, n >= a.minAmount && !why ? 'They receive ' + fmt(net) + ' (tax ' + fmt(tax) + ')' : n ? why : ''),
        e('div', { className: 'action-row' }, e('button', { className: 'action-btn primary', disabled: !!why || busy, onClick: go }, 'Send'))),
      a.log.length > 0 && e('div', { className: 'mk-log' }, e('b', null, 'Recent transfers'),
        a.log.map((l, i) => e('div', { key: i }, (l.dir === 'sent' ? 'Sent ' + fmt(l.amount) + ' ' + resName(l.res) + ' to ' : 'Received ' + fmt(l.net) + ' ' + resName(l.res) + ' from ') + l.who + (l.dir === 'sent' ? ' (they got ' + fmt(l.net) + ')' : '')))));
  }

  function MarketSheet({ market, resources, names, me, serverNow, onClose, onUpgrade, onTrade, onTradeItem, onBuyOffer, onSendAlly }) {
    useSecond();
    if (names) resName = (r) => names[r] || (r === 'coin' ? 'Coins' : r);
    const [tab, setTab] = useState('exchange');
    if (!market) return null;
    return shell('Market', market.level, onClose, tab, setTab,
      tab === 'exchange' && e(Exchange, { market, resources, serverNow, onTrade }),
      tab === 'items' && e(Items, { market, resources, serverNow, onItem: onTradeItem }),
      tab === 'merchant' && e(Merchant, { market, resources, serverNow, onBuy: onBuyOffer }),
      tab === 'alliance' && e(Ally, { market, resources, me, serverNow, onSend: onSendAlly }),
      e('div', { className: 'action-row', style: { padding: '12px 14px' } },
        e('button', { className: 'action-btn secondary', onClick: onUpgrade }, 'Upgrade the Market'),
        e('button', { className: 'action-btn secondary', onClick: onClose }, 'Close')));
  }
  return { MarketSheet };
}
