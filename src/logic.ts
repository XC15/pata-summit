import type {
  ActionResult,
  CircuitParams,
  Level,
  Mechanism,
  PuzzleState,
  TrussParams,
} from "./types";

export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function snapDeg(deg: number, step: number): number {
  const circle = ((deg % 360) + 360) % 360;
  const snapped = Math.round(circle / step) * step;
  return snapped % 360;
}

export function beamEnd(c: number, r: number, deg: number, length: number): { c: number; r: number } {
  const rad = (deg * Math.PI) / 180;
  return { c: c + Math.cos(rad) * length, r: r - Math.sin(rad) * length };
}

export function pointerDeg(pivotX: number, pivotY: number, x: number, y: number): number {
  const rad = Math.atan2(-(y - pivotY), x - pivotX);
  const deg = (rad * 180) / Math.PI;
  return deg < 0 ? deg + 360 : deg;
}

export function limit2Steps(par: number): number {
  return Math.floor((par * 150 + 99) / 100);
}

export function starCap(input: {
  par: number;
  steps: number;
  hintTier: number;
  challengeBroken: boolean;
}): number {
  let cap = 3;
  if (input.challengeBroken) cap = Math.min(cap, 1);
  if (input.hintTier > 1) cap = Math.min(cap, 1);
  else if (input.hintTier > 0) cap = Math.min(cap, 2);
  if (input.steps > limit2Steps(input.par)) cap = Math.min(cap, 1);
  else if (input.steps > input.par) cap = Math.min(cap, 2);
  return Math.max(1, cap);
}

export function settlementReason(input: {
  par: number;
  steps: number;
  stars: number;
  hintTier: number;
  challengeBroken: boolean;
}): string {
  if (input.stars === 3) return `没有用提示，步数 ${input.steps}/${input.par}`;
  if (input.challengeBroken) return "限步已用完";
  if (input.hintTier >= 2) return `用过 ${input.hintTier} 级提示`;
  if (input.hintTier === 1 && input.stars >= 2) return "用过 1 级提示";
  if (input.stars === 2) return `步数 ${input.steps}，3 星需要在 ${input.par} 步内`;
  return `步数 ${input.steps}，已超过 2 星步数`;
}

export function createPuzzle(level: Level): PuzzleState {
  const mechs: PuzzleState["mechs"] = {};
  for (const mechanism of level.mechanisms) {
    const beams: Record<string, number> = {};
    const rivets: Record<string, number> = {};
    if (mechanism.template === "truss_rivet") {
      const params = mechanism.params as TrussParams;
      for (const beam of params.beams) beams[beam.id] = beam.initial_deg;
      for (const node of params.nodes) {
        if (node.rivet_turns > 0) rivets[node.id] = 0;
      }
    }
    mechs[mechanism.mechanism_id] = { beams, rivets, edges: [] };
  }
  return { mechs, steps: 0, challengeBroken: false, announcedBreak: false };
}

export function mechanismSolved(mechanism: Mechanism, state: PuzzleState): boolean {
  const runtime = state.mechs[mechanism.mechanism_id];
  if (mechanism.template === "truss_rivet") {
    const params = mechanism.params as TrussParams;
    for (const beam of params.beams) {
      if (runtime.beams[beam.id] !== beam.correct_deg) return false;
    }
    for (const node of params.nodes) {
      if ((runtime.rivets[node.id] ?? 0) < node.rivet_turns) return false;
    }
    return true;
  }
  const params = mechanism.params as CircuitParams;
  const have = new Set(runtime.edges);
  return params.solution_edges.every(([a, b]) => have.has(edgeKey(a, b)));
}

export function stageSolved(level: Level, state: PuzzleState, stage: number): boolean {
  return level.mechanisms.filter((item) => item.stage === stage).every((item) => mechanismSolved(item, state));
}

export function currentStage(level: Level, state: PuzzleState): number | null {
  for (let stage = 1; stage <= level.stage_count; stage += 1) {
    if (!stageSolved(level, state, stage)) return stage;
  }
  return null;
}

export function isLevelClear(level: Level, state: PuzzleState): boolean {
  return currentStage(level, state) === null;
}

function none(): ActionResult {
  return { counted: false, sprung: false, toast: null, stageCleared: false, levelCleared: false };
}

function resetStage(level: Level, state: PuzzleState, stage: number): void {
  for (const mechanism of level.mechanisms) {
    if (mechanism.stage !== stage) continue;
    const runtime = state.mechs[mechanism.mechanism_id];
    runtime.edges = [];
    if (mechanism.template !== "truss_rivet") continue;
    const params = mechanism.params as TrussParams;
    for (const beam of params.beams) runtime.beams[beam.id] = beam.initial_deg;
    for (const node of params.nodes) {
      if (node.rivet_turns > 0) runtime.rivets[node.id] = 0;
    }
  }
}

function afterStep(level: Level, state: PuzzleState, stage: number): string | null {
  if (level.step_limit != null && state.steps > level.step_limit && !state.challengeBroken) {
    state.challengeBroken = true;
    state.announcedBreak = true;
    resetStage(level, state, stage);
    return "限步已用完，本关最高 1 星。重开可以再冲 3 星。";
  }
  return null;
}

function finish(level: Level, state: PuzzleState, stage: number, sprung: boolean, localToast: string | null): ActionResult {
  const breakToast = afterStep(level, state, stage);
  return {
    counted: true,
    sprung: sprung || breakToast != null,
    toast: breakToast ?? localToast,
    stageCleared: stageSolved(level, state, stage),
    levelCleared: isLevelClear(level, state),
  };
}

function gate(level: Level, state: PuzzleState, mechanism: Mechanism): ActionResult | null {
  const stage = currentStage(level, state);
  if (stage == null) return none();
  if (mechanism.stage > stage) {
    return { counted: false, sprung: false, toast: "先完成这一层", stageCleared: false, levelCleared: false };
  }
  if (mechanism.stage < stage) return none();
  return null;
}

export function releaseBeam(level: Level, state: PuzzleState, mechanismId: string, beamId: string, rawDeg: number): ActionResult {
  const mechanism = level.mechanisms.find((item) => item.mechanism_id === mechanismId);
  if (!mechanism || mechanism.template !== "truss_rivet") return none();
  const blocked = gate(level, state, mechanism);
  if (blocked) return blocked;
  const params = mechanism.params as TrussParams;
  const beam = params.beams.find((item) => item.id === beamId);
  if (!beam) return none();
  const runtime = state.mechs[mechanismId];
  const snapped = snapDeg(rawDeg, beam.step_deg);
  if (snapped === runtime.beams[beamId]) return none();
  state.steps += 1;
  if (snapped === beam.correct_deg) {
    runtime.beams[beamId] = snapped;
    return finish(level, state, mechanism.stage, false, null);
  }
  return finish(level, state, mechanism.stage, true, "这段机关复位了");
}

export function tapRivet(level: Level, state: PuzzleState, mechanismId: string, nodeId: string): ActionResult {
  const mechanism = level.mechanisms.find((item) => item.mechanism_id === mechanismId);
  if (!mechanism || mechanism.template !== "truss_rivet") return none();
  const blocked = gate(level, state, mechanism);
  if (blocked) return blocked;
  const params = mechanism.params as TrussParams;
  const node = params.nodes.find((item) => item.id === nodeId);
  if (!node || node.rivet_turns <= 0) return none();
  const runtime = state.mechs[mechanismId];
  if ((runtime.rivets[nodeId] ?? 0) >= node.rivet_turns) return none();
  const beamsReady = params.beams.every((beam) => runtime.beams[beam.id] === beam.correct_deg);
  state.steps += 1;
  if (!beamsReady) return finish(level, state, mechanism.stage, true, "这段机关复位了");
  runtime.rivets[nodeId] = (runtime.rivets[nodeId] ?? 0) + 1;
  return finish(level, state, mechanism.stage, false, null);
}

export function connectCable(level: Level, state: PuzzleState, mechanismId: string, a: string, b: string): ActionResult {
  const mechanism = level.mechanisms.find((item) => item.mechanism_id === mechanismId);
  if (!mechanism || mechanism.template !== "circuit") return none();
  const blocked = gate(level, state, mechanism);
  if (blocked) return blocked;
  if (a === b) return none();
  const params = mechanism.params as CircuitParams;
  const key = edgeKey(a, b);
  const runtime = state.mechs[mechanismId];
  if (runtime.edges.includes(key)) return none();
  const known = params.solution_edges.some(([left, right]) => edgeKey(left, right) === key);
  let acceptable = known;
  if (params.order_mode === "prefix") {
    const next = params.solution_edges.find(([left, right]) => !runtime.edges.includes(edgeKey(left, right)));
    acceptable = next != null && edgeKey(next[0], next[1]) === key;
  }
  state.steps += 1;
  if (!acceptable) return finish(level, state, mechanism.stage, true, "这段机关复位了");
  runtime.edges.push(key);
  return finish(level, state, mechanism.stage, false, null);
}
