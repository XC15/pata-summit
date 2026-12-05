import { encyclopedia, hotspots, levels, panoramaMeta, postcards, rewardFor, towers } from "../src/catalog";
import {
  beamEnd,
  connectCable,
  createPuzzle,
  currentStage,
  isLevelClear,
  releaseBeam,
  starCap,
  tapRivet,
} from "../src/logic";
import { freshSave, grantClear, revealHint, startHintWait, claimHintWait } from "../src/save";
import { hotspotScreen } from "../src/pano-math";
import type { Level, PuzzleState, TrussParams } from "../src/types";

let failed = 0;
function check(cond: boolean, message: string): void {
  if (!cond) {
    failed += 1;
    console.error("FAIL", message);
  }
}

function playPerfect(level: Level, state = createPuzzle(level)): PuzzleState {
  let guard = 0;
  while (!isLevelClear(level, state)) {
    if (++guard > 40) throw new Error(`solver stuck ${level.level_id}`);
    const stage = currentStage(level, state);
    if (stage == null) break;
    let moved = false;
    for (const mechanism of level.mechanisms.filter((item) => item.stage === stage)) {
      if (mechanism.template === "truss_rivet") {
        const params = mechanism.params as TrussParams;
        const runtime = state.mechs[mechanism.mechanism_id];
        const beam = params.beams.find((item) => runtime.beams[item.id] !== item.correct_deg);
        if (beam) {
          releaseBeam(level, state, mechanism.mechanism_id, beam.id, beam.correct_deg);
          moved = true;
          break;
        }
        const rivet = params.nodes.find((item) => (runtime.rivets[item.id] ?? 0) < item.rivet_turns);
        if (rivet) {
          tapRivet(level, state, mechanism.mechanism_id, rivet.id);
          moved = true;
          break;
        }
      } else if (mechanism.template === "circuit") {
        const params = mechanism.params;
        const runtime = state.mechs[mechanism.mechanism_id];
        const next = params.solution_edges.find(([a, b]) => !runtime.edges.includes(a < b ? `${a}|${b}` : `${b}|${a}`));
        if (next) {
          connectCable(level, state, mechanism.mechanism_id, next[0], next[1]);
          moved = true;
          break;
        }
      }
    }
    if (!moved) throw new Error(`no move ${level.level_id} stage ${stage}`);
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
  for (const mechanism of level.mechanisms) {
    if (mechanism.template !== "truss_rivet") continue;
    const params = mechanism.params as TrussParams;
    for (const item of params.beams) {
      const pivot = params.nodes.find((node) => node.id === item.pivot_node)!;
      const end = beamEnd(pivot.c, pivot.r, item.correct_deg, item.length);
      const hit = params.nodes.some((node) => Math.hypot(node.c - end.c, node.r - end.r) < 0.02);
      check(hit, `${level.level_id} ${item.id} lands on a node`);
    }
  }
  const solved = playPerfect(level);
  check(solved.steps === level.par_steps, `${level.level_id} par ${solved.steps} != ${level.par_steps}`);
  check(
    starCap({ par: level.par_steps, steps: solved.steps, hintTier: 0, challengeBroken: false }) === 3,
    `${level.level_id} three stars`,
  );
}

const first = levels[0];
const wrong = createPuzzle(first);
const early = tapRivet(first, wrong, "eiffel_01_truss", "N3");
check(early.counted && early.sprung && wrong.steps === 1, "early rivet costs a step");
check(wrong.mechs.eiffel_01_truss.rivets.N3 === 0, "early rivet does not lock");
const missed = releaseBeam(first, wrong, "eiffel_01_truss", "B2", 45);
check(missed.sprung && wrong.mechs.eiffel_01_truss.beams.B2 === 0, "wrong beam springs back");
const afterWrong = playPerfect(first, wrong);
check(afterWrong.steps === 5, "mistakes stay in the step count");
check(starCap({ par: 3, steps: 5, hintTier: 0, challengeBroken: false }) === 2, "over par is two stars");

const challenge = levels[3];
const rushed = createPuzzle(challenge);
for (let i = 0; i < 5; i += 1) releaseBeam(challenge, rushed, "eiffel_04_truss", "B1", 45);
check(rushed.steps === 5 && !rushed.challengeBroken, "wrong snaps before the limit");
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
