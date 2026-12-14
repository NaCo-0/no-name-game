/** VIP window: claim today's points, see the level, the progress and what every level gives. */
import { request } from './Inventory.js';

export const claimVipApi = () => request('POST', '/api/game/vip/claim', {});

export function createVip({ React, Icon, fmtTime }) {
  const e = React.createElement;
  return function VipSheet({ vip, serverNow, onClaim, onClose }) {
    const [busy, setBusy] = React.useState(false);
    const [, tick] = React.useState(0);
    React.useEffect(() => { const iv = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(iv); }, []);
    const next = !vip.claimed || serverNow() >= vip.nextClaimAt; // midnight passed while the window was open
    const done = vip.nextAt == null ? 1 : (vip.points - vip.floor) / (vip.nextAt - vip.floor);
    const claim = () => { setBusy(true); onClaim().finally(() => setBusy(false)); };
    return e('div', { className: 'overlay open', onClick: (ev) => { if (ev.target === ev.currentTarget) onClose(); } },
      e('div', { className: 'sheet', style: { maxHeight: '82vh', overflowY: 'auto' } },
        e('div', { className: 'sheet-head' }, e('div', { className: 'sheet-title' }, e('div', { className: 'icon-wrap' }, window.__artIcon ? window.__artIcon('crest', 'trophy') : Icon('trophy')), e('h2', null, 'VIP ' + vip.level)), e('button', { className: 'close-btn', onClick: onClose }, Icon('close'))),
        e('div', { style: { height: 10, borderRadius: 6, background: 'rgba(0,0,0,.4)', overflow: 'hidden' } },
          e('i', { style: { display: 'block', height: '100%', width: Math.round(done * 100) + '%', background: '#ffd34d' } })),
        e('p', { className: 'sheet-desc' }, vip.nextAt == null ? 'Highest level reached' : vip.points + ' / ' + vip.nextAt + ' points to VIP ' + (vip.level + 1)),
        e('p', { className: 'sheet-desc' }, 'Days in a row: ' + vip.streak),
        e('div', { className: 'action-row' }, e('button', { className: 'action-btn primary', disabled: busy || !next, onClick: claim },
          next ? 'Claim ' + vip.todayPoints + ' points' : 'Next claim in ' + fmtTime(Math.max(0, (vip.nextClaimAt - serverNow()) / 1000)))),
        vip.perks.map((p) => e('div', { key: p.level, className: 'pw-row', style: { opacity: p.active ? 1 : 0.5 } },
          e('span', null, 'VIP ' + p.level + ' \u00b7 ' + p.text), e('b', null, p.active ? '\u2713' : '')))));
  };
}
