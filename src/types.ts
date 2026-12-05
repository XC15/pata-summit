export type DesignIntent =
  | "tutorial"
  | "familiar"
  | "combine"
  | "challenge"
  | "mislead"
  | "multistep"
  | "synthesis"
  | "summit";

export type TrussNode = {
  id: string;
  c: number;
  r: number;
  rivet_turns: number;
  rivet_dir: "cw" | "ccw";
  reset_group: string;
};

export type TrussBeam = {
  id: string;
  pivot_node: string;
  length: number;
  initial_deg: number;
  correct_deg: number;
  step_deg: number;
  reset_group: string;
};

export type TrussParams = {
  grid: { cols: number; rows: number };
  nodes: TrussNode[];
  beams: TrussBeam[];
};

export type CircuitNode = {
  id: string;
  kind: "source" | "lamp" | "junction";
  c: number;
  r: number;
  order: number | null;
  label_zh: string;
};

export type CircuitParams = {
  order_mode: "prefix" | "any";
  nodes: CircuitNode[];
  cables: { id: string; reset_group: string }[];
  solution_edges: [string, string][];
};

export type Mechanism = {
  mechanism_id: string;
  level_id: string;
  template: "truss_rivet" | "circuit";
  role: "main" | "aux";
  stage: number;
  params: TrussParams | CircuitParams;
};

export type Hint = {
  hint_id: string;
  hint_chain_id: string;
  level_id: string;
  tier: 1 | 2 | 3;
  text_zh: string;
  highlight_target_id: string;
  highlight_label_zh: string;
  gear_cost: number;
  wait_sec: number;
  allow_rewarded_ad: boolean;
};

export type Level = {
  level_id: string;
  tower_id: string;
  index: number;
  display_name_zh: string;
  design_intent: DesignIntent;
  objective_zh: string;
  intro_zh: string;
  stage_count: number;
  par_steps: number;
  step_limit: number | null;
  time_limit_sec: number | null;
  star_rule_id: string;
  hint_chain_id: string;
  reward_id: string;
  is_summit: boolean;
  panorama_id: string | null;
  mechanisms: Mechanism[];
  hints: Hint[];
};

export type Reward = {
  reward_id: string;
  fragment: number;
  postcard_ids: string[];
  grant_panorama: boolean;
  grant_encyclopedia: boolean;
  grant_badge: boolean;
};

export type Tower = {
  tower_id: string;
  display_name_zh: string;
  sort_order: number;
  unlock_after_level_id: string | null;
  main_template: string;
  aux_template: string;
  summary_zh: string;
  panorama_id: string;
  encyclopedia_id: string;
  badge_id: string;
};

export type Hotspot = {
  hotspot_id: string;
  panorama_id: string;
  category: "structure" | "city_landmark" | "history" | "photo_angle";
  title_zh: string;
  body_zh: string;
  yaw_deg: number;
  pitch_deg: number;
  fact_status: "pending_review" | "approved";
};

export type Postcard = {
  postcard_id: string;
  tower_id: string;
  title_zh: string;
  unlock_level_id: string;
  frame_id: "frame_brass" | "frame_white";
  caption_zh: string;
  burn_attribution: boolean;
};

export type Encyclopedia = {
  encyclopedia_id: string;
  tower_id: string;
  title_zh: string;
  location_zh: string;
  built_year: number;
  height_zh: string;
  summary_zh: string;
  body_zh: string;
  display_source_zh: string;
  fact_status: "pending_review" | "approved";
};

export type MechRuntime = {
  beams: Record<string, number>;
  rivets: Record<string, number>;
  edges: string[];
};

export type PuzzleState = {
  mechs: Record<string, MechRuntime>;
  steps: number;
  challengeBroken: boolean;
  announcedBreak: boolean;
};

export type ActionResult = {
  counted: boolean;
  sprung: boolean;
  toast: string | null;
  stageCleared: boolean;
  levelCleared: boolean;
};

export type Settings = {
  music: boolean;
  sfx: boolean;
  haptics: boolean;
  gyro: boolean;
  gyroConfirmed: boolean;
  drag_sensitivity: number;
  panorama_quality: "auto" | "low" | "high";
  reduce_motion: boolean;
};

export type LevelRecord = {
  best_stars: number;
  best_steps: number;
  hint_seen: [boolean, boolean, boolean];
  gears_credited_stars: number;
  first_clear_bonus_given: boolean;
  postcard_ids: string[];
  panorama_granted: boolean;
  encyclopedia_granted: boolean;
  badge_granted: boolean;
};

export type Save = {
  schema_version: 1;
  gears: number;
  remove_ads: boolean;
  levels: Record<string, LevelRecord>;
  panorama_seen: Record<string, boolean>;
  hint_wait_until: Record<string, number>;
  settings: Settings;
};
