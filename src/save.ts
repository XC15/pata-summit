import type { LevelRecord, Save, Settings } from "./types";

export const INITIAL_GEARS = 3;
export const GEARS_BY_STAR = [0, 1, 2, 3];
export const FIRST_CLEAR_BONUS = 1;

export function defaultSettings(): Settings {
  return {
    music: true,
    sfx: true,
    haptics: true,
    gyro: false,
    gyroConfirmed: false,
    drag_sensitivity: 1,
    panorama_quality: "auto",
    reduce_motion: false,
  };
}

export function emptyLevel(): LevelRecord {
  return {
    best_stars: 0,
    best_steps: 0,
    hint_seen: [false, false, false],
    gears_credited_stars: 0,
    first_clear_bonus_given: false,
    postcard_ids: [],
    panorama_granted: false,
    encyclopedia_granted: false,
    badge_granted: false,
  };
}

export function freshSave(): Save {
  return {
    schema_version: 1,
    gears: INITIAL_GEARS,
    remove_ads: false,
    levels: {},
    panorama_seen: {},
    hint_wait_until: {},
    settings: defaultSettings(),
  };
}

export function levelRecord(save: Save, levelId: string): LevelRecord {
  if (!save.levels[levelId]) save.levels[levelId] = emptyLevel();
  return save.levels[levelId];
}

export function hintTier(save: Save, levelId: string): number {
  const seen = save.levels[levelId]?.hint_seen ?? [false, false, false];
  if (seen[2]) return 3;
  if (seen[1]) return 2;
  if (seen[0]) return 1;
  return 0;
}

export function revealHint(save: Save, levelId: string, tier: 1 | 2 | 3, cost: number): boolean {
  const record = levelRecord(save, levelId);
  if (record.hint_seen[tier - 1]) return true;
  if (tier > 1 && !record.hint_seen[tier - 2]) return false;
  if (save.gears < cost) return false;
  save.gears -= cost;
  record.hint_seen[tier - 1] = true;
  delete save.hint_wait_until[levelId];
  return true;
}

export function startHintWait(save: Save, levelId: string, now: number): void {
  const record = levelRecord(save, levelId);
  if (record.hint_seen[0] || save.hint_wait_until[levelId]) return;
  save.hint_wait_until[levelId] = now + 60_000;
}

export function claimHintWait(save: Save, levelId: string, now: number): boolean {
  const until = save.hint_wait_until[levelId];
  if (until == null || now < until) return false;
  const record = levelRecord(save, levelId);
  if (!record.hint_seen[0]) record.hint_seen[0] = true;
  delete save.hint_wait_until[levelId];
  return true;
}

export function grantClear(save: Save, levelId: string, stars: number, steps: number, postcardIds: string[], flags: {
  panorama: boolean;
  encyclopedia: boolean;
  badge: boolean;
}): { gearsGranted: number; bonus: boolean; newPostcards: string[] } {
  const record = levelRecord(save, levelId);
  const previous = record.best_stars;
  let gearsGranted = 0;
  if (stars > previous) gearsGranted += GEARS_BY_STAR[stars] - GEARS_BY_STAR[previous];
  let bonus = false;
  if (!record.first_clear_bonus_given) {
    gearsGranted += FIRST_CLEAR_BONUS;
    record.first_clear_bonus_given = true;
    bonus = true;
  }
  save.gears += gearsGranted;
  if (record.best_stars === 0 || stars > record.best_stars) record.best_steps = steps;
  else if (stars === record.best_stars && steps < record.best_steps) record.best_steps = steps;
  record.best_stars = Math.max(record.best_stars, stars);
  record.gears_credited_stars = Math.max(record.gears_credited_stars, stars);
  const newPostcards = postcardIds.filter((id) => !record.postcard_ids.includes(id));
  record.postcard_ids.push(...newPostcards);
  if (flags.panorama) record.panorama_granted = true;
  if (flags.encyclopedia) record.encyclopedia_granted = true;
  if (flags.badge) record.badge_granted = true;
  return { gearsGranted, bonus, newPostcards };
}

const KEY = "pata-save-v1";

export function loadSave(): Save {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return freshSave();
    const parsed = JSON.parse(raw) as Save;
    if (parsed.schema_version !== 1) return freshSave();
    parsed.settings = { ...defaultSettings(), ...parsed.settings };
    return parsed;
  } catch {
    return freshSave();
  }
}

export function writeSave(save: Save): void {
  localStorage.setItem(KEY, JSON.stringify(save));
}
