import { encyclopedia, hotspots, levels, panoramaMeta, postcards, rewardFor, towers } from "../src/catalog";
import {
  createPuzzle,
  currentStage,
  isLevelClear,
  mazeNeighbors,
  moveMaze,
  placeTile,
  rotateTile,
  setDepth,
  starCap,
  toggleView,
} from "../src/logic";
import { freshSave, grantClear, revealHint, startHintWait, claimHintWait } from "../src/save";
import { hotspotScreen } from "../src/pano-math";
import type { AssemblyParams, Level, MazeParams, PuzzleState, ViewpointParams } from "../src/types";

let failed = 0;
function check(cond: boolean, message: string): void {
  if (!cond) {
    failed += 1;
    console.error("FAIL", message);
  }
}

function shortest(params: MazeParams, from: number): number[] {
  const previous = new Map<number, number>([[from, -1]]);
  const queue = [from];
  while (queue.length) {
    const cell = queue.shift()!;
    if (cell === params.goal) break;
    for (const next of mazeNeighbors(params, cell)) {
      if (previous.has(next) || params.traps.includes(next)) continue;
      previous.set(next, cell);
      queue.push(next);
    }
  }
  if (!previous.has(params.goal)) throw new Error("maze has no safe path");
  const path: number[] = [];
  let cursor = params.goal;
  while (cursor !== from) {
    path.push(cursor);
    cursor = previous.get(cursor)!;
  }
  return path.reverse();
}

function playPerfect(level: Level, state = createPuzzle(level)): PuzzleState {
  let guard = 0;
  while (!isLevelClear(level, state)) {
    if (++guard > 80) throw new Error(`solver stuck ${level.level_id}`);
    const stage = currentStage(level, state);
    if (stage == null) break;
    const mechanism = level.mechanisms.find((item) => item.stage === stage);
    if (!mechanism) throw new Error(`missing stage ${level.level_id}`);
    const runtime = state.mechs[mechanism.mechanism_id];
    if (mechanism.template === "assembly") {
      const params = mechanism.params as AssemblyParams;
      const tile = params.tiles.find((item) => runtime.slot[item.id] !== item.slot);
      if (!tile) throw new Error(`assembly stuck ${level.level_id}`);
      if ((runtime.rot[tile.id] ?? 0) !== tile.rot) rotateTile(level, state, mechanism.mechanism_id, tile.id);
      else placeTile(level, state, mechanism.mechanism_id, tile.id, tile.slot);
    } else if (mechanism.template === "maze") {
      const params = mechanism.params as MazeParams;
      const next = shortest(params, runtime.cell)[0];
      moveMaze(level, state, mechanism.mechanism_id, next);
    } else {
      const params = mechanism.params as ViewpointParams;
      if (runtime.view !== "side") toggleView(level, state, mechanism.mechanism_id);
      else {
        const piece = params.pieces.find((item) => runtime.depth[item.id] !== item.depth);
        if (!piece) throw new Error(`view stuck ${level.level_id}`);
        setDepth(level, state, mechanism.mechanism_id, piece.id, piece.depth);
      }
    }
  }
  return state;
}

check(towers.map((item) => item.tower_id).join() === "eiffel,tokyo,pisa", "three towers");
check(levels.length === 8, "eight eiffel levels");
check(panoramaMeta.commercial_use === false && panoramaMeta.license_type === "placeholder", "placeholder panorama");
check(encyclopedia.fact_status === "pending_review", "encyclopedia pending");
check(hotspots.length === 4, "four hotspots");
check(new Set(hotspots.map((item) => item.category)).size === 4, "hotspot categories");

for (const level of levels) {
  check(level.hints.length === 3, `${level.level_id} hints`);
  check(level.hints.map((item) => item.gear_cost).join() === "1,2,3", `${level.level_id} costs`);
  const solved = playPerfect(level);
  check(solved.steps === level.par_steps, `${level.level_id} par ${solved.steps} != ${level.par_steps}`);
  check(
    starCap({ par: level.par_steps, steps: solved.steps, hintTier: 0, challengeBroken: false }) === 3,
    `${level.level_id} three stars`,
  );
}

const first = levels[0];
const wrong = createPuzzle(first);
const missed = placeTile(first, wrong, "eiffel_01_assembly", "A", 1);
check(missed.counted && missed.sprung && wrong.steps === 1, "wrong slot costs a step");
check(wrong.mechs.eiffel_01_assembly.slot.A == null, "wrong tile springs back");
const afterWrong = playPerfect(first, wrong);
check(afterWrong.steps === 5, "mistakes stay in the step count");
check(starCap({ par: 4, steps: 5, hintTier: 0, challengeBroken: false }) === 2, "over par is two stars");

const side = levels[4];
const front = createPuzzle(side);
const hidden = setDepth(side, front, "eiffel_05_view", "M", 1);
check(!hidden.counted && front.steps === 0, "front view does not move a beam");

const trapLevel = levels[6];
const trapState = createPuzzle(trapLevel);
while (currentStage(trapLevel, trapState) === 1) {
  const mechanism = trapLevel.mechanisms[0];
  const params = mechanism.params as AssemblyParams;
  const runtime = trapState.mechs[mechanism.mechanism_id];
  const tile = params.tiles.find((item) => runtime.slot[item.id] !== item.slot)!;
  if ((runtime.rot[tile.id] ?? 0) !== tile.rot) rotateTile(trapLevel, trapState, mechanism.mechanism_id, tile.id);
  else placeTile(trapLevel, trapState, mechanism.mechanism_id, tile.id, tile.slot);
}
const fell = moveMaze(trapLevel, trapState, "eiffel_07_maze", 1);
check(fell.sprung && trapState.mechs.eiffel_07_maze.cell === 0, "trap returns to the entrance");

const challenge = levels[3];
const rushed = createPuzzle(challenge);
for (let i = 0; i < 6; i += 1) {
  moveMaze(challenge, rushed, "eiffel_04_maze", 1);
  moveMaze(challenge, rushed, "eiffel_04_maze", 0);
}
check(rushed.steps === 12 && !rushed.challengeBroken, "detours before the limit");
playPerfect(challenge, rushed);
check(rushed.challengeBroken && isLevelClear(challenge, rushed), "step limit breaks then still clears");
check(starCap({ par: 8, steps: rushed.steps, hintTier: 0, challengeBroken: true }) === 1, "broken challenge is one star");

const save = freshSave();
check(revealHint(save, "eiffel_01", 1, 1), "buy tier 1");
check(save.gears === 2, "gear spent");
const poor = freshSave();
poor.gears = 0;
check(!revealHint(poor, "eiffel_01", 1, 1), "cannot buy without gears");
check(!poor.levels.eiffel_01.hint_seen[0], "hint stays hidden");
startHintWait(save, "eiffel_02", 1_000);
check(!claimHintWait(save, "eiffel_02", 1_000 + 59_000), "wait not ready");
check(claimHintWait(save, "eiffel_02", 1_000 + 60_000), "wait ready");

const clearSave = freshSave();
const grant = grantClear(clearSave, "eiffel_01", 3, 3, [], { panorama: false, encyclopedia: false, badge: false });
check(grant.gearsGranted === 4 && clearSave.gears === 7, "first three-star payout");
const again = grantClear(clearSave, "eiffel_01", 3, 3, [], { panorama: false, encyclopedia: false, badge: false });
check(again.gearsGranted === 0 && clearSave.gears === 7, "replay pays nothing");
grantClear(clearSave, "eiffel_08", 1, 20, rewardFor(levels[7]).postcard_ids, { panorama: true, encyclopedia: true, badge: true });
const raised = grantClear(clearSave, "eiffel_08", 3, 11, rewardFor(levels[7]).postcard_ids, { panorama: true, encyclopedia: true, badge: true });
check(raised.gearsGranted === 2 && raised.newPostcards.length === 0, "star improvement pays the difference once");

const center = hotspotScreen(0, 0, 70, 200, 200, 0, 0);
check(center != null && Math.abs(center.x - 100) < 1 && Math.abs(center.y - 100) < 1, "hotspot at camera center");
const right = hotspotScreen(0, 0, 70, 200, 200, 20, 0);
check(right != null && right.x > 100, "hotspot to the right");
check(postcards.length === 4, "four postcards");

if (failed) {
  console.error(`${failed} checks failed`);
  process.exit(1);
}
console.log("solve checks passed");
