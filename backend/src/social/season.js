/**
 * The season calendar (31 server days) and the Province Conquest rounds that make up the score.
 * Days are server days (day 1 = the day the server started). `live: false` entries are only shown on the calendar.
 * Recovery / rest days are not listed: nothing special happens on them.
 */
import { DAY_MS, HOUR_MS } from './clock.js';

export const SEASON_DAYS = 31;
export const ROUND_START_HOUR = 8; // every conquest round starts at 08:00 server time of its day

/** The three phases: how much of the season's points each one is worth (the shares of their rounds add up). */
export const PHASES = [
  { id: 1, name: 'Phase 1: the outer layer', fa: 'فاز ۱: لایه بیرونی', share: 20 },
  { id: 2, name: 'Phase 2: the middle layer', fa: 'فاز ۲: لایه میانی', share: 30 },
  { id: 3, name: 'Phase 3: the central ring and the finale', fa: 'فاز ۳: حلقه مرکزی و پایان‌بندی', share: 50 },
];

/**
 * The Province Conquest rounds. filter: which provinces fight in the round (layer, and for the ring the local index inside a biome:
 * 0 and 2 are the two outer ones of the three, 1 is the middle one that stands on the entrance of the centre).
 * mode 'pairs': in every biome two neighbouring provinces open for one hour, half an hour break, the next two ... (see conquest.js)
 * mode 'together': all provinces of the round open at once for windowHours.
 * share: percent of the whole season's points that the round is worth; it is divided between the alliances by the provinces they won.
 */
export const ROUNDS = [
  { id: 'outer1', phase: 1, day: 7, days: 1, share: 10, name: 'Outer layer 1', fa: 'فتح ایالت‌های لایه بیرونی ۱', filter: { layer: 'outer' }, mode: 'pairs' },
  { id: 'outer2', phase: 1, day: 12, days: 1, share: 10, name: 'Outer layer 2', fa: 'فتح ایالت‌های لایه بیرونی ۲ (تثبیت بایوم و دروازه‌ها)', filter: { layer: 'outer' }, mode: 'pairs' },
  { id: 'mid1', phase: 2, day: 17, days: 1, share: 15, name: 'Middle layer 1: the forts', fa: 'فتح ایالت‌ها / دژهای لایه میانی ۱', filter: { layer: 'ring', locals: [0, 2] }, mode: 'together', windowHours: 8 },
  { id: 'mid2', phase: 2, day: 21, days: 1, share: 15, name: 'Middle layer 2: the entrances of the centre', fa: 'فتح دژهای لایه میانی ۲ (تصرف ورودی‌های مرکز)', filter: { layer: 'ring', locals: [1] }, mode: 'together', windowHours: 8 },
  { id: 'center1', phase: 3, day: 25, days: 2, share: 20, name: 'Central ring 1: the gate towers', fa: 'فتح حلقه مرکزی ۱ (نبرد برج‌های محافظ اطراف پایتخت)', filter: { layer: 'tower' }, mode: 'together', windowHours: 48 },
  { id: 'center2', phase: 3, day: 28, days: 2, share: 30, name: 'Central ring 2: the siege of the Grand Citadel', fa: 'فتح حلقه مرکزی ۲ (محاصره پایتخت مرکزی)', filter: { layer: 'center' }, mode: 'together', windowHours: 48 },
];

/** Does the province take part in the round? */
export const inRound = (round, info) => {
  const f = round.filter, layer = info.layer || 'outer';
  return layer === f.layer && (!f.locals || f.locals.includes(info.local));
};

/** Start of a round (ms), given the server start. */
export const roundStart = (round, serverStartMs) => serverStartMs + (round.day - 1) * DAY_MS + ROUND_START_HOUR * HOUR_MS;

/** The calendar, as shown on the events screen. kind: build | npc | elephant | train | gates | conquest | info. */
export const CALENDAR = [
  { phase: 1, day: 1, to: 2, kind: 'build', name: 'Building', fa: 'ساخت و ساز', live: true },
  { phase: 1, day: 3, to: 4, kind: 'npc', name: 'Wandering NPC armies 1', fa: 'ارتش‌های سرگردان (NPC) ۱', live: true },
  { phase: 1, day: 5, kind: 'elephant', name: 'War Elephant 1', fa: 'فیل جنگی ۱', live: true },
  { phase: 1, day: 6, kind: 'train', name: 'Troop training 1', fa: 'آموزش نیرو ۱', live: false },
  { phase: 1, day: 7, kind: 'conquest', round: 'outer1', name: 'Conquest: outer layer 1 (the first fight of the server)', fa: 'فتح ایالت‌های لایه بیرونی ۱ (باز شدن برد سرور)', live: true },
  { phase: 1, day: 10, kind: 'elephant', name: 'War Elephant 2', fa: 'فیل جنگی ۲', live: true },
  { phase: 1, day: 11, kind: 'train', name: 'Troop training 2', fa: 'آموزش نیرو ۲', live: false },
  { phase: 1, day: 12, kind: 'conquest', round: 'outer2', name: 'Conquest: outer layer 2 (securing the biome and the gates)', fa: 'فتح ایالت‌های لایه بیرونی ۲ (تثبیت بایوم و دروازه‌ها)', live: true },
  { phase: 1, day: 13, to: 14, kind: 'npc', name: 'Wandering NPC armies 2 + getting ready for the second layer', fa: 'ارتش‌های سرگردان ۲ + آماده‌سازی ورود به لایه دوم', live: true },
  { phase: 2, day: 15, kind: 'gates', name: 'The gates of the middle layer open (the first clash of the biomes)', fa: 'باز شدن دروازه‌های لایه میانی (اولین برخورد بایوم‌ها)', live: false },
  { phase: 2, day: 16, kind: 'train', name: 'Troop training 3', fa: 'آموزش نیرو ۳', live: false },
  { phase: 2, day: 17, kind: 'conquest', round: 'mid1', name: 'Conquest: provinces and forts of the middle layer 1', fa: 'فتح ایالت‌ها / دژهای لایه میانی ۱', live: true },
  { phase: 2, day: 18, kind: 'elephant', name: 'War Elephant 3', fa: 'فیل جنگی ۳', live: true },
  { phase: 2, day: 20, kind: 'train', name: 'Troop training 4', fa: 'آموزش نیرو ۴', live: false },
  { phase: 2, day: 21, kind: 'conquest', round: 'mid2', name: 'Conquest: forts of the middle layer 2 (taking the entrances of the centre)', fa: 'فتح دژهای لایه میانی ۲ (تصرف ورودی‌های مرکز)', live: true },
  { phase: 3, day: 23, kind: 'gates', name: 'The gates of the central ring open', fa: 'باز شدن دروازه‌های حلقه مرکزی', live: false },
  { phase: 3, day: 24, kind: 'elephant', name: 'War Elephant 4 (with a war camp) + the last training', fa: 'فیل جنگی ۴ (با باف جنگی) + آموزش نهایی', live: true },
  { phase: 3, day: 25, to: 26, kind: 'conquest', round: 'center1', name: 'Conquest: central ring 1 (the guard towers around the capital)', fa: 'فتح حلقه مرکزی ۱ (نبرد برج‌های محافظ اطراف پایتخت)', live: true },
  { phase: 3, day: 28, to: 29, kind: 'conquest', round: 'center2', name: 'Conquest: central ring 2 (the siege of the central capital)', fa: 'فتح حلقه مرکزی ۲ (محاصره پایتخت مرکزی)', live: true },
  { phase: 3, day: 30, kind: 'info', name: 'The final points are counted and settled', fa: 'ثبت نهایی امتیازها و تسویه‌حساب', live: true },
  { phase: 3, day: 31, kind: 'info', name: 'End of the season: hall of fame and prizes', fa: 'پایان فصل، تالار افتخارات و اهدای جوایز', live: false },
];

/**
 * The inner layers are hidden by CLOUDS on the world map until their gates open (the 'gates' days of the calendar above):
 * the middle layer (the ring provinces) on the day of phase 2's gates, the central ring (gate towers + citadel) on phase 3's.
 */
const gateDay = (phase) => (CALENDAR.find((e) => e.kind === 'gates' && e.phase === phase) || {}).day;
export const LAYER_OPENS = { ring: gateDay(2), tower: gateDay(3), center: gateDay(3) };
/** When (ms, event clock) a layer's clouds part: 08:00 of its gate day. */
export const layerOpensAt = (layer, serverStartMs) => (LAYER_OPENS[layer] ? serverStartMs + (LAYER_OPENS[layer] - 1) * DAY_MS + ROUND_START_HOUR * HOUR_MS : 0);
