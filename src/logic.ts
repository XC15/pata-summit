import type {
  ActionResult,
  AssemblyParams,
  Level,
  MazeParams,
  Mechanism,
  PuzzleState,
  ViewpointParams,
} from "./types";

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
    const rot: Record<string, number> = {};
    const slot: Record<string, number | null> = {};
    const depth: Record<string, number> = {};
    let cell = 0;
    if (mechanism.template === "assembly") {
      for (const tile of (mechanism.params as AssemblyParams).tiles) {
        rot[tile.id] = tile.initial_rot;
        slot[tile.id] = null;
      }
    } else if (mechanism.template === "maze") {
      cell = (mechanism.params as MazeParams).start;
    } else {
      for (const piece of (mechanism.params as ViewpointParams).pieces) depth[piece.id] = piece.initial_depth;
    }
    mechs[mechanism.mechanism_id] = { rot, slot, cell, depth, view: "front" };
  }
  return { mechs, steps: 0, challengeBroken: false, announcedBreak: false };
}

export function mechanismSolved(mechanism: Mechanism, state: PuzzleState): boolean {
  const runtime = state.mechs[mechanism.mechanism_id];
  if (mechanism.template === "assembly") {
    return (mechanism.params as AssemblyParams).tiles.every((tile) => runtime.slot[tile.id] === tile.slot);
  }
  if (mechanism.template === "maze") return runtime.cell === (mechanism.params as MazeParams).goal;
  return (mechanism.params as ViewpointParams).pieces.every((piece) => runtime.depth[piece.id] === piece.depth);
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
    if (mechanism.template === "assembly") {
      for (const tile of (mechanism.params as AssemblyParams).tiles) {
        runtime.rot[tile.id] = tile.initial_rot;
        runtime.slot[tile.id] = null;
      }
    } else if (mechanism.template === "maze") {
      runtime.cell = (mechanism.params as MazeParams).start;
    } else {
      runtime.view = "front";
      for (const piece of (mechanism.params as ViewpointParams).pieces) runtime.depth[piece.id] = piece.initial_depth;
    }
  }
}

export function mazeNeighbors(params: MazeParams, index: number): number[] {
  const col = index % params.cols;
  const row = Math.floor(index / params.cols);
  const found: number[] = [];
  if (col > 0) found.push(index - 1);
  if (col < params.cols - 1) found.push(index + 1);
  if (row > 0) found.push(index - params.cols);
  if (row < params.rows - 1) found.push(index + params.cols);
  return found.filter((cell) => !params.walls.includes(cell));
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

export function rotateTile(level: Level, state: PuzzleState, mechanismId: string, tileId: string): ActionResult {
  const mechanism = level.mechanisms.find((item) => item.mechanism_id === mechanismId);
  if (!mechanism || mechanism.template !== "assembly") return none();
  const blocked = gate(level, state, mechanism);
  if (blocked) return blocked;
  const params = mechanism.params as AssemblyParams;
  const tile = params.tiles.find((item) => item.id === tileId);
  const runtime = state.mechs[mechanismId];
  if (!tile || runtime.slot[tileId] != null) return none();
  runtime.rot[tileId] = ((runtime.rot[tileId] ?? 0) + 90) % 360;
  state.steps += 1;
  return finish(level, state, mechanism.stage, false, null);
}

export function placeTile(level: Level, state: PuzzleState, mechanismId: string, tileId: string, slot: number): ActionResult {
  const mechanism = level.mechanisms.find((item) => item.mechanism_id === mechanismId);
  if (!mechanism || mechanism.template !== "assembly") return none();
  const blocked = gate(level, state, mechanism);
  if (blocked) return blocked;
  const params = mechanism.params as AssemblyParams;
  const tile = params.tiles.find((item) => item.id === tileId);
  const runtime = state.mechs[mechanismId];
  if (!tile || runtime.slot[tileId] != null) return none();
  if (slot < 0 || slot >= params.cols * params.rows) return none();
  state.steps += 1;
  const occupied = params.tiles.some((item) => runtime.slot[item.id] === slot);
  if (occupied) return finish(level, state, mechanism.stage, true, "这个格子已经有一块");
  if (slot === tile.slot && (runtime.rot[tileId] ?? 0) === tile.rot) {
    runtime.slot[tileId] = slot;
    return finish(level, state, mechanism.stage, false, null);
  }
  return finish(level, state, mechanism.stage, true, "这块对不上");
}

export function moveMaze(level: Level, state: PuzzleState, mechanismId: string, to: number): ActionResult {
  const mechanism = level.mechanisms.find((item) => item.mechanism_id === mechanismId);
  if (!mechanism || mechanism.template !== "maze") return none();
  const blocked = gate(level, state, mechanism);
  if (blocked) return blocked;
  const params = mechanism.params as MazeParams;
  const runtime = state.mechs[mechanismId];
  if (runtime.cell === params.goal) return none();
  if (!mazeNeighbors(params, runtime.cell).includes(to)) return none();
  state.steps += 1;
  if (params.traps.includes(to)) {
    runtime.cell = params.start;
    return finish(level, state, mechanism.stage, true, "这块板是空的，回到入口");
  }
  runtime.cell = to;
  return finish(level, state, mechanism.stage, false, null);
}

export function toggleView(level: Level, state: PuzzleState, mechanismId: string): ActionResult {
  const mechanism = level.mechanisms.find((item) => item.mechanism_id === mechanismId);
  if (!mechanism || mechanism.template !== "viewpoint") return none();
  const blocked = gate(level, state, mechanism);
  if (blocked) return blocked;
  const runtime = state.mechs[mechanismId];
  runtime.view = runtime.view === "front" ? "side" : "front";
  return none();
}

export function setDepth(level: Level, state: PuzzleState, mechanismId: string, pieceId: string, depth: number): ActionResult {
  const mechanism = level.mechanisms.find((item) => item.mechanism_id === mechanismId);
  if (!mechanism || mechanism.template !== "viewpoint") return none();
  const blocked = gate(level, state, mechanism);
  if (blocked) return blocked;
  const params = mechanism.params as ViewpointParams;
  const piece = params.pieces.find((item) => item.id === pieceId);
  const runtime = state.mechs[mechanismId];
  if (!piece || (depth !== 0 && depth !== 1)) return none();
  if (runtime.view !== "side") {
    return { counted: false, sprung: false, toast: "先换到侧面再拨", stageCleared: false, levelCleared: false };
  }
  if (runtime.depth[pieceId] === depth) return none();
  state.steps += 1;
  if (depth === piece.depth) {
    runtime.depth[pieceId] = depth;
    return finish(level, state, mechanism.stage, false, null);
  }
  return finish(level, state, mechanism.stage, true, "这层不是它的位置");
}
