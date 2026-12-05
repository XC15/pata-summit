import { AudioBus } from "./audio";
import { encyclopedia, hotspots, levelById, levels, panoramaMeta, postcards, rewardFor, towers } from "./catalog";
import {
  beamEnd,
  connectCable,
  createPuzzle,
  currentStage,
  edgeKey,
  isLevelClear,
  pointerDeg,
  releaseBeam,
  snapDeg,
  settlementReason,
  starCap,
  tapRivet,
} from "./logic";
import { hotspotScreen } from "./pano-math";
import { PanoView } from "./pano-view";
import { girderPoints, hexPoints, scenery } from "./scenery";
import {
  claimHintWait,
  freshSave,
  grantClear,
  hintTier,
  levelRecord,
  loadSave,
  revealHint,
  startHintWait,
  writeSave,
} from "./save";
import type { CircuitParams, Level, PuzzleState, Save, TrussParams } from "./types";

type Screen =
  | { name: "map" }
  | { name: "tower"; towerId: string }
  | { name: "levels"; towerId: string }
  | { name: "puzzle"; levelId: string }
  | { name: "summit" }
  | { name: "pano" }
  | { name: "collection"; tab: "cards" | "pano" | "ency" | "badge" }
  | { name: "card"; postcardId: string }
  | { name: "ency" }
  | { name: "settings" }
  | { name: "credits" };

type Overlay =
  | null
  | { name: "pause" }
  | { name: "hint" }
  | { name: "shop" }
  | { name: "confirm"; kind: "leave" | "restart" | "gyro" }
  | { name: "hotspot"; id: string }
  | { name: "hotlist" }
  | { name: "postcard" }
  | { name: "settlement" };

const esc = (value: string) =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (value: number) => (value * 180) / Math.PI;

function fragments(save: Save): number {
  return levels.filter((level) => (save.levels[level.level_id]?.best_stars ?? 0) >= 1).length;
}

function towerUnlocked(save: Save, towerId: string): boolean {
  const tower = towers.find((item) => item.tower_id === towerId);
  if (!tower?.unlock_after_level_id) return true;
  return (save.levels[tower.unlock_after_level_id]?.best_stars ?? 0) >= 1;
}

function levelOpen(save: Save, level: Level): boolean {
  if (!towerUnlocked(save, level.tower_id)) return false;
  if (level.index === 1) return true;
  const prev = levels.find((item) => item.tower_id === level.tower_id && item.index === level.index - 1);
  return (save.levels[prev?.level_id ?? ""]?.best_stars ?? 0) >= 1;
}

export class Game {
  private save: Save;
  private screen: Screen = { name: "map" };
  private overlay: Overlay = null;
  private puzzle: PuzzleState | null = null;
  private settlement: { stars: number; steps: number; reason: string; gears: number; bonus: boolean; fragment: string; postcard: string | null } | null = null;
  private settled = false;
  private puzzleToken = 0;
  private banner: string | null = null;
  private toastText: { text: string; until: number } | null = null;
  private rowNote: { id: string; text: string } | null = null;
  private lockUntil = 0;
  private dragging = false;
  private pending = false;
  private shake = false;
  private panoLive = false;
  private panoToken = 0;
  private panoSeenThisEntry = false;
  private view: PanoView | null = null;
  private frame: "frame_brass" | "frame_white" = "frame_brass";
  private coach = true;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch: number | null = null;
  private gyroOrigin: { yaw: number; pitch: number; beta: number; gamma: number } | null = null;
  private summitArmed = false;
  private summitTimers: number[] = [];
  private lastHint = 0;
  private audio = new AudioBus();
  private readonly onGyro = (event: DeviceOrientationEvent) => this.applyGyro(event);

  constructor(private root: HTMLElement) {
    this.save = loadSave();
    this.root.addEventListener("pointerdown", () => this.audio.setMusic(this.save.settings.music), { once: true });
    window.addEventListener("resize", () => {
      this.view?.resize();
      this.placePins();
    });
    this.render();
  }

  private locked(): boolean {
    return performance.now() < this.lockUntil;
  }

  private go(screen: Screen): void {
    this.disarmSummit();
    this.screen = screen;
    this.overlay = null;
    this.render();
  }

  private toast(text: string, ms = 1200): void {
    this.toastText = { text, until: performance.now() + ms };
    window.setTimeout(() => {
      if (this.toastText?.text === text) {
        this.toastText = null;
        this.render();
      }
    }, ms);
  }

  private render(): void {
    if (this.dragging) {
      this.pending = true;
      return;
    }
    if (this.screen.name === "pano" && this.panoLive) {
      this.syncPanoChrome();
      return;
    }
    if (this.panoLive) this.destroyPano();
    this.root.classList.toggle("reduce", this.save.settings.reduce_motion);
    this.root.innerHTML = this.markup();
    this.bindStatic();
    if (this.screen.name === "puzzle") this.bindPuzzle();
    if (this.screen.name === "pano") this.startPano();
    if (this.screen.name === "summit" && !this.summitArmed) this.armSummit();
  }

  private bindStatic(): void {
    this.root.onclick = (event) => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-act]");
      if (!target || !this.root.contains(target)) return;
      this.onAct(target.dataset.act ?? "", target);
    };
    this.root.querySelectorAll<HTMLInputElement>("[data-set]").forEach((input) => {
      input.addEventListener("input", () => {
        this.save.settings.drag_sensitivity = Number(input.value);
        writeSave(this.save);
      });
    });
  }

  private markup(): string {
    if (this.screen.name === "summit") return this.summitMarkup();
    if (this.screen.name === "pano") return this.panoMarkup();
    return `${this.top()}${this.body()}${this.primary()}${this.dock()}${this.overlayMarkup()}`;
  }

  private top(): string {
    if (this.screen.name === "settings" || this.screen.name === "credits" || this.screen.name === "ency") {
      return `<header class="top"><b>${this.screen.name === "ency" ? "建筑百科" : this.screen.name === "credits" ? "图片来源" : "设置"}</b><span>齿轮 ${this.save.gears}</span></header>`;
    }
    return `<header class="top"><span>齿轮 ${this.save.gears}</span></header>`;
  }

  private body(): string {
    const screen = this.screen;
    if (screen.name === "map") return `<main class="content">${towers.map((tower) => this.towerCard(tower.tower_id)).join("")}<p class="muted photo-credit">塔卡是维基共享资源上的实拍，作者和许可见图片来源。</p></main>`;
    if (screen.name === "tower") return `<main class="content">${this.towerDetail(screen.towerId)}</main>`;
    if (screen.name === "levels") return `<main class="content">${this.levelList(screen.towerId)}</main>`;
    if (screen.name === "puzzle") return `<main class="content">${this.puzzleBody()}</main>`;
    if (screen.name === "collection") return `<main class="content">${this.collectionBody(screen.tab)}</main>`;
    if (screen.name === "card") return `<main class="content">${this.cardBody(screen.postcardId)}</main>`;
    if (screen.name === "ency") return `<main class="content ency">${this.encyBody()}</main>`;
    if (screen.name === "settings") return `<main class="content settings-list">${this.settingsBody()}</main>`;
    return `<main class="content"><h1>塔卡实拍</h1>${towerCredits()}<h1>全景</h1><p>${esc(panoramaMeta.attribution_zh)}</p><p class="muted">许可类型：占位绘制。commercial_use = false。不能进入商店包。</p></main>`;
  }

  private continueAction(): { label: string; act: string; id?: string } {
    const next = levels.find((level) => levelOpen(this.save, level) && (this.save.levels[level.level_id]?.best_stars ?? 0) < 1);
    if (next && (this.save.levels.eiffel_01?.best_stars ?? 0) < 1 && next.level_id === "eiffel_01") {
      return { label: "从埃菲尔铁塔开始", act: "play", id: next.level_id };
    }
    if (next) return { label: next.index === 1 ? "从埃菲尔铁塔开始" : `继续第 ${next.index} 关`, act: "play", id: next.level_id };
    if ((this.save.levels.eiffel_08?.best_stars ?? 0) >= 1 && !this.save.panorama_seen.eiffel) return { label: "继续登顶", act: "summit" };
    if ((this.save.levels.eiffel_08?.best_stars ?? 0) >= 1) return { label: "再看全景", act: "pano" };
    return { label: "从埃菲尔铁塔开始", act: "play", id: "eiffel_01" };
  }

  private primary(): string {
    const screen = this.screen;
    if (screen.name === "map" || (screen.name === "levels" && screen.towerId === "eiffel")) {
      const item = this.continueAction();
      return `<button class="primary" data-act="${item.act}" data-id="${item.id ?? ""}">${esc(item.label)}</button>`;
    }
    if (screen.name === "tower") {
      const unlocked = towerUnlocked(this.save, screen.towerId);
      const playable = levels.some((level) => level.tower_id === screen.towerId);
      if (!unlocked) return `<button class="primary" disabled>通关上一座塔后解锁</button>`;
      if (!playable) return `<button class="primary" disabled>关卡尚未收录</button>`;
      const item = this.continueAction();
      if ((this.save.levels.eiffel_08?.best_stars ?? 0) >= 1 && !this.save.panorama_seen.eiffel) {
        return `<button class="primary" data-act="summit">继续登顶</button>`;
      }
      if ((this.save.levels.eiffel_08?.best_stars ?? 0) >= 1 && levels.every((level) => (this.save.levels[level.level_id]?.best_stars ?? 0) >= 1)) {
        return `<button class="primary" data-act="pano">观看全景</button>`;
      }
      return `<button class="primary" data-act="${item.act}" data-id="${item.id ?? ""}">${item.label === "再看全景" ? "观看全景" : esc(item.label)}</button>`;
    }
    if (screen.name === "collection") {
      return `<div class="tabs">${([["cards", "明信片"], ["pano", "全景"], ["ency", "百科"], ["badge", "徽章"]] as const).map(([id, label]) => {
        const on = screen.tab === id ? "on" : "";
        return `<button class="${on}" data-act="tab" data-tab="${id}">${label}</button>`;
      }).join("")}</div>`;
    }
    if (screen.name === "settings") {
      return `<div class="pin-row"><button data-act="shop">补充齿轮</button><button data-act="shop">去广告</button></div>`;
    }
    return "";
  }

  private dock(): string {
    const screen = this.screen;
    if (screen.name === "map") return `<footer class="dock"><button data-act="collection">图鉴</button><button data-act="settings">设置</button></footer>`;
    if (screen.name === "tower") {
      const playable = towerUnlocked(this.save, screen.towerId) && levels.some((level) => level.tower_id === screen.towerId);
      return `<footer class="dock"><button data-act="back">返回</button>${playable ? `<button data-act="levels">选关</button>` : ""}</footer>`;
    }
    if (screen.name === "levels" || screen.name === "collection" || screen.name === "settings" || screen.name === "credits" || screen.name === "ency" || screen.name === "card") {
      return `<footer class="dock"><button data-act="back">返回</button></footer>`;
    }
    if (screen.name === "puzzle") {
      if (this.overlay?.name === "settlement") return "";
      return `<footer class="dock"><button data-act="ask-leave">返回</button><button data-act="ask-restart">重开</button><button data-act="hint">提示</button><button data-act="pause">暂停</button></footer>`;
    }
    return "";
  }

  private towerCard(towerId: string): string {
    const tower = towers.find((item) => item.tower_id === towerId)!;
    const unlocked = towerUnlocked(this.save, towerId);
    const playable = levels.some((level) => level.tower_id === towerId);
    let status = "通关上一座塔后解锁";
    if (towerId === "tokyo") status = "通关埃菲尔铁塔后解锁";
    if (towerId === "pisa") status = "通关东京塔后解锁";
    if (unlocked && !playable) status = "已解锁 · 关卡未收录";
    if (unlocked && playable) {
      const open = levels.find((level) => levelOpen(this.save, level) && (this.save.levels[level.level_id]?.best_stars ?? 0) < 1);
      status = open ? `第 ${open.index} 关` : "已登顶";
    }
    return `<button class="tower-card" data-act="tower" data-id="${tower.tower_id}">${towerPhoto(tower.tower_id, "thumb")}<span><strong>${esc(tower.display_name_zh)}</strong><span class="muted">${esc(status)}</span><span class="muted">碎片 ${towerId === "eiffel" ? fragments(this.save) : 0}/8</span></span></button>`;
  }

  private towerDetail(towerId: string): string {
    const tower = towers.find((item) => item.tower_id === towerId)!;
    const unlocked = towerUnlocked(this.save, towerId);
    const badge = badgeState(this.save);
    const pano = (this.save.levels.eiffel_08?.best_stars ?? 0) >= 1;
    const extra = towerId === "eiffel" && pano
      ? `<button class="text-row" data-act="ency"><span>建筑百科</span></button><button class="text-row" data-act="collection"><span>明信片</span></button>`
      : `<p class="muted">登顶后开放百科和明信片。</p>`;
    return `${towerPhoto(tower.tower_id, "hero")}<h1>${esc(tower.display_name_zh)}</h1><p>${esc(tower.summary_zh)}</p><p>碎片 ${towerId === "eiffel" ? fragments(this.save) : 0}/8</p><p>徽章 ${towerId === "eiffel" ? badgeLabel(badge) : "未获得"}</p><p>全景 ${towerId === "eiffel" && pano ? (this.save.panorama_seen.eiffel ? "已观看" : "可观看") : "未开放"}</p>${unlocked ? "" : "<p class='muted'>这座塔还锁着。</p>"}${towerId === "eiffel" ? extra : unlocked ? "<p>试玩版只放入了埃菲尔铁塔的 8 关。解锁已经记下。</p>" : ""}`;
  }

  private levelList(towerId: string): string {
    return levels.filter((level) => level.tower_id === towerId).map((level) => {
      const open = levelOpen(this.save, level);
      const record = this.save.levels[level.level_id];
      const stars = record?.best_stars ?? 0;
      const mark = !open ? "未解锁" : stars > 0 ? `${"★".repeat(stars)}${"☆".repeat(3 - stars)}  ${record.best_steps} 步` : "未通关";
      const note = this.rowNote?.id === level.level_id ? `<span class="note">${esc(this.rowNote.text)}</span>` : "";
      return `<button class="level-row" data-act="level" data-id="${level.level_id}"><span><strong>${level.index} ${esc(level.display_name_zh)}</strong>${note}<span class="muted">${mark}</span></span></button>`;
    }).join("");
  }

  private puzzleBody(): string {
    const level = levelById(this.screen.name === "puzzle" ? this.screen.levelId : "")!;
    const state = this.puzzle!;
    const cap = starCap({
      par: level.par_steps,
      steps: state.steps,
      hintTier: hintTier(this.save, level.level_id),
      challengeBroken: state.challengeBroken,
    });
    const remain = level.step_limit == null ? null : level.step_limit - state.steps;
    const stage = currentStage(level, state) ?? level.stage_count;
    return `<div class="board-wrap">
      <p class="hud"><b>${esc(level.display_name_zh)}</b><span>步数 ${state.steps}</span><span class="stars" aria-label="当前最多还能拿到 ${cap} 星">${[1, 2, 3].map((n) => `<span class="${n <= cap ? "on" : "off"}">★</span>`).join("")}</span>${cap < 3 ? `<span>最多${cap}星</span>` : ""}${remain != null && remain > 0 && remain <= 3 ? `<span>还可 ${remain} 步</span>` : ""}<span>第 ${stage}/${level.stage_count} 段</span></p>
      ${this.banner ? `<p class="banner">${esc(this.banner)}</p>` : ""}
      ${state.steps === 0 && level.intro_zh ? `<p class="intro">${esc(level.intro_zh)}</p>` : ""}
      ${this.toastText ? `<div class="toast"><p>${esc(this.toastText.text)}</p></div>` : ""}
      ${this.boardSvg(level, state)}
      ${this.overlay?.name === "hint" ? this.hintMarkup(level) : ""}
    </div>`;
  }

  private boardSvg(level: Level, state: PuzzleState): string {
    const stage = currentStage(level, state) ?? level.stage_count;
    const mechanisms = level.mechanisms.filter((item) => item.stage === stage);
    const highlight = this.highlightId(level);
    const nodes: { c: number; r: number }[] = [];
    for (const mechanism of mechanisms) {
      if (mechanism.template === "truss_rivet") nodes.push(...(mechanism.params as TrussParams).nodes);
      else nodes.push(...(mechanism.params as CircuitParams).nodes);
    }
    let minC = 0, minR = 0, maxC = 1, maxR = 1;
    if (nodes.length) {
      minC = Math.min(...nodes.map((node) => node.c));
      maxC = Math.max(...nodes.map((node) => node.c));
      minR = Math.min(...nodes.map((node) => node.r));
      maxR = Math.max(...nodes.map((node) => node.r));
    }
    const pad = 1.35;
    let x = minC - pad;
    let y = minR - pad;
    let w = Math.max(1.2, maxC - minC) + pad * 2;
    let h = Math.max(1.2, maxR - minR) + pad * 2;
    const aspect = 1.62;
    if (h < w * aspect) {
      const next = w * aspect;
      y -= (next - h) * 0.42;
      h = next;
    } else if (w < h / aspect) {
      const next = h / aspect;
      x -= (next - w) / 2;
      w = next;
    }
    const play = {
      x: minC - 0.62,
      y: minR - 0.62,
      w: Math.max(1, maxC - minC) + 1.24,
      h: Math.max(1, maxR - minR) + 1.24,
    };
    const parts = mechanisms.map((mechanism) => mechanism.template === "truss_rivet" ? this.trussSvg(mechanism.mechanism_id, mechanism.params as TrussParams, state, highlight) : this.circuitSvg(mechanism.mechanism_id, mechanism.params as CircuitParams, state, highlight)).join("");
    return `<svg class="board${this.shake ? " shake" : ""}" viewBox="${x} ${y} ${w} ${h}" role="group" aria-label="机关">${scenery(level.level_id, stage, { x, y, w, h }, play)}${parts}</svg>`;
  }

  private trussSvg(id: string, params: TrussParams, state: PuzzleState, highlight: string): string {
    const runtime = state.mechs[id];
    const openTargets = new Set<string>();
    for (const beam of params.beams) {
      if ((runtime.beams[beam.id] ?? beam.initial_deg) === beam.correct_deg) continue;
      const pivot = params.nodes.find((node) => node.id === beam.pivot_node);
      if (!pivot) continue;
      const end = beamEnd(pivot.c, pivot.r, beam.correct_deg, beam.length);
      const hit = params.nodes.find((node) => Math.hypot(node.c - end.c, node.r - end.r) < 0.02);
      if (hit) openTargets.add(hit.id);
    }
    const nodes = params.nodes.map((node) => `<polygon class="gusset" points="${hexPoints(node.c, node.r, 0.2)}"></polygon><circle class="socket${openTargets.has(node.id) ? " target" : ""}" cx="${node.c}" cy="${node.r}" r="0.07"></circle>`).join("");
    const beams = params.beams.map((beam) => {
      const pivot = params.nodes.find((node) => node.id === beam.pivot_node)!;
      const angle = runtime.beams[beam.id] ?? beam.initial_deg;
      const end = beamEnd(pivot.c, pivot.r, angle, beam.length);
      const hi = highlight === beam.id ? " hi" : "";
      const set = angle === beam.correct_deg ? " set" : "";
      return `<g class="member${set}${hi}">
        <polygon class="girder" data-girder="${beam.id}" points="${girderPoints(pivot.c, pivot.r, end.c, end.r)}"></polygon>
        <line class="iron-core" data-beam-line="${beam.id}" x1="${pivot.c}" y1="${pivot.r}" x2="${end.c}" y2="${end.r}"></line>
        <circle class="hit" data-handle="${beam.id}" data-mech="${id}" data-step="${beam.step_deg}" data-correct="${beam.correct_deg}" data-px="${pivot.c}" data-py="${pivot.r}" cx="${end.c}" cy="${end.r}" r="0.34" role="button" aria-label="钢梁 ${beam.id}，当前 ${angle} 度"></circle>
        <polygon class="cap" data-cap="${beam.id}" points="${hexPoints(end.c, end.r)}"></polygon>
      </g>`;
    }).join("");
    const rivets = params.nodes.filter((node) => node.rivet_turns > 0).map((node) => {
      const got = runtime.rivets[node.id] ?? 0;
      const done = got >= node.rivet_turns;
      const ready = params.beams.every((beam) => runtime.beams[beam.id] === beam.correct_deg);
      const label = params.beams.length === 0 ? "主铆钉" : node.rivet_turns > 1 ? `${got}/${node.rivet_turns}` : "";
      return `<polygon class="rivet-plate" points="${hexPoints(node.c, node.r, 0.34)}"></polygon>
        <circle class="rivet${ready ? " ready" : ""}${done ? " done" : ""}${highlight === node.id ? " hi" : ""}" data-rivet="${node.id}" data-mech="${id}" cx="${node.c}" cy="${node.r}" r="0.22" role="button" aria-label="${label || "铆钉"} ${node.id}"></circle>
        <line class="slot" x1="${node.c - 0.09}" y1="${node.r}" x2="${node.c + 0.09}" y2="${node.r}"></line>
        ${label ? `<text x="${node.c}" y="${node.r + 0.52}">${label}</text>` : ""}`;
    }).join("");
    return nodes + beams + rivets;
  }

  private circuitSvg(id: string, params: CircuitParams, state: PuzzleState, highlight: string): string {
    const runtime = state.mechs[id];
    const byId = new Map(params.nodes.map((node) => [node.id, node]));
    const cables = runtime.edges.map((key) => {
      const [a, b] = key.split("|");
      const left = byId.get(a);
      const right = byId.get(b);
      if (!left || !right) return "";
      return `<line class="cable" x1="${left.c}" y1="${left.r}" x2="${right.c}" y2="${right.r}"></line>`;
    }).join("");
    const nodes = params.nodes.map((node) => {
      const lit = node.kind === "lamp" && params.solution_edges.slice(0, node.order ?? 0).every(([a, b]) => runtime.edges.includes(edgeKey(a, b)));
      const glow = lit ? `<circle class="glow" cx="${node.c}" cy="${node.r - 0.05}" r="0.62"></circle>` : "";
      const glass = node.kind === "lamp"
        ? `<path class="bulb" d="M${node.c - 0.16} ${node.r + 0.05} Q${node.c - 0.2} ${node.r - 0.28} ${node.c} ${node.r - 0.36} Q${node.c + 0.2} ${node.r - 0.28} ${node.c + 0.16} ${node.r + 0.05} Z"></path><rect class="collar" x="${node.c - 0.12}" y="${node.r + 0.04}" width="0.24" height="0.1" rx="0.02"></rect>`
        : `<polygon class="source-cap" points="${hexPoints(node.c, node.r, 0.28)}"></polygon>`;
      return `<g class="lamp-node${lit ? " lit" : ""}">${glow}${glass}<circle class="port ${node.kind}${lit ? " lit" : ""}${highlight === node.id ? " hi" : ""}" data-port="${node.id}" data-mech="${id}" cx="${node.c}" cy="${node.r}" r="0.3" role="button" aria-label="${esc(node.label_zh)}"></circle><text x="${node.c}" y="${node.r + 0.58}">${esc(node.label_zh)}</text></g>`;
    }).join("");
    return `<line id="ghost" class="cable" x1="0" y1="0" x2="0" y2="0" visibility="hidden"></line>${cables}${nodes}`;
  }

  private highlightId(level: Level): string {
    if (this.overlay?.name !== "hint") return "";
    const tier = hintTier(this.save, level.level_id);
    return level.hints.find((hint) => hint.tier === tier)?.highlight_target_id ?? "";
  }

  private hintMarkup(level: Level): string {
    const record = levelRecord(this.save, level.level_id);
    const shown = record.hint_seen[2] ? 3 : record.hint_seen[1] ? 2 : record.hint_seen[0] ? 1 : 0;
    const next = shown < 3 ? ((shown + 1) as 1 | 2 | 3) : null;
    const text = shown ? level.hints.find((hint) => hint.tier === shown) : null;
    const buy = next ? level.hints.find((hint) => hint.tier === next) : null;
    const buttons = buy ? `<div class="row">${buy.tier === 1 ? `<button data-act="wait" id="wait-label">${esc(this.waitLabel(level.level_id))}</button>` : ""}<button data-act="ad" disabled>广告暂不可用</button><button class="solid" data-act="gear">${buy.gear_cost} 齿轮</button></div>` : (shown < 3 ? "" : "");
    const label = text?.highlight_label_zh ? `<p class="muted">${esc(text.highlight_label_zh)}</p>` : "";
    return `<section class="hint"><p>提示 ${Math.max(shown, next ?? shown)}/3</p>${text ? `<p>${esc(text.text_zh)}</p>${label}` : `<p class="muted">${next ? "这一级还没看。" : ""}</p>`}${next && shown > 0 ? "<p>看下一级</p>" : ""}${buttons}<p>齿轮 ${this.save.gears}</p></section>`;
  }

  private waitLabel(levelId: string): string {
    const until = this.save.hint_wait_until[levelId] ?? 0;
    if (!until) return "等待 60 秒";
    const left = Math.ceil((until - Date.now()) / 1000);
    if (left <= 0) return "领取";
    return `等待 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  }

  private settlementMarkup(): string {
    const item = this.settlement!;
    const level = levelById(this.screen.name === "puzzle" ? this.screen.levelId : "");
    const stars = [1, 2, 3].map((n) => `<span class="${n <= item.stars ? "on" : "off"}">${n <= item.stars ? "★" : "☆"}</span>`).join("");
    const actions = level?.is_summit
      ? `<button class="solid" data-act="summit">登上塔顶</button>`
      : `<div class="row"><button data-act="levels">选关</button><button class="solid" data-act="next">下一关</button></div>`;
    return `<div class="backdrop"><section class="sheet result"><p class="stars" aria-label="${item.stars} 星">${stars}</p><p>${esc(item.reason)}</p><p>${item.gears === 0 ? "这次没有新的齿轮" : `齿轮 +${item.gears}`}</p>${item.bonus ? "<p>含首通 +1</p>" : ""}<p>${esc(item.fragment)}</p>${item.postcard ? `<p>明信片：${esc(item.postcard)}</p>` : ""}${actions}</section></div>`;
  }

  private collectionBody(tab: "cards" | "pano" | "ency" | "badge"): string {
    if (tab === "cards") {
      const owned = new Set(Object.values(this.save.levels).flatMap((record) => record.postcard_ids));
      return postcards.map((card) => {
        const level = levelById(card.unlock_level_id);
        if (!owned.has(card.postcard_id)) return `<article class="text-row"><span><strong>${esc(card.title_zh)}</strong><span class="muted">通关第 ${level?.index ?? "?"} 关后收入</span></span></article>`;
        return `<button class="text-row" data-act="card" data-id="${card.postcard_id}"><span><strong>${esc(card.title_zh)}</strong><span class="muted">已收入</span></span></button>`;
      }).join("") || `<p>登上塔后，明信片会收在这里。</p>`;
    }
    if (tab === "pano") {
      const open = (this.save.levels.eiffel_08?.best_stars ?? 0) >= 1;
      return open ? `<button class="text-row" data-act="pano"><span><strong>埃菲尔铁塔</strong><span class="muted">进入全景</span></span></button>` : `<article class="text-row"><span><strong>埃菲尔铁塔</strong><span class="muted">登顶后开放</span></span></article>`;
    }
    if (tab === "ency") {
      const open = (this.save.levels.eiffel_08?.encyclopedia_granted ?? false);
      return open ? `<button class="text-row" data-act="ency"><span><strong>${esc(encyclopedia.title_zh)}</strong><span class="muted">可以阅读</span></span></button>` : `<article class="text-row"><span><strong>埃菲尔铁塔</strong><span class="muted">登顶后阅读</span></span></article>`;
    }
    const badge = badgeState(this.save);
    return `<article class="text-row"><span><strong>埃菲尔铁塔</strong><span class="muted">${badge === "none" ? "登顶后获得" : badge === "gold" ? "8 关全是 3 星" : "已登顶"}</span></span></article>`;
  }

  private cardBody(id: string): string {
    const card = postcards.find((item) => item.postcard_id === id);
    if (!card) return "<p>没有这张明信片。</p>";
    return `${cardArt(card.postcard_id)}<h1>${esc(card.title_zh)}</h1><p>${esc(card.caption_zh)}</p>`;
  }

  private encyBody(): string {
    return `<p class="flag">百科未核</p><h1>${esc(encyclopedia.title_zh)}</h1><p>${esc(encyclopedia.location_zh)} · ${encyclopedia.built_year}</p><p>${esc(encyclopedia.height_zh)}</p><p>${esc(encyclopedia.body_zh)}</p><p class="muted">${esc(encyclopedia.display_source_zh)}</p>`;
  }

  private settingsBody(): string {
    const settings = this.save.settings;
    const row = (key: string, label: string, on: boolean) => `<button class="text-row" data-act="toggle" data-key="${key}"><span>${label}</span><span>${on ? "开" : "关"}</span></button>`;
    return `${row("music", "音乐", settings.music)}${row("sfx", "音效", settings.sfx)}${row("haptics", "震动", settings.haptics)}${row("gyro", "陀螺仪", settings.gyro)}${row("reduce_motion", "减弱动效", settings.reduce_motion)}
      <label class="text-row"><span>拖动灵敏度 ${settings.drag_sensitivity.toFixed(1)}</span><input data-set="drag" type="range" min="0.5" max="2" step="0.1" value="${settings.drag_sensitivity}"></label>
      <p class="muted">全景清晰度</p>
      <div class="pin-row">${([["auto", "自动"], ["low", "省流量"], ["high", "高清"]] as const).map(([id, label]) => `<button data-act="quality" data-id="${id}">${settings.panorama_quality === id ? "● " : ""}${label}</button>`).join("")}</div>
      <button class="text-row" data-act="restore"><span>恢复购买</span></button>
      <button class="text-row" data-act="privacy"><span>隐私政策</span></button>
      <button class="text-row" data-act="credits"><span>图片来源</span></button>
      <button class="text-row" data-act="wipe"><span>清除本机试玩进度</span></button>
      <p class="muted">试玩 0.1 · 正式版引擎 Unity 2022 LTS</p>`;
  }

  private summitMarkup(): string {
    return `<section class="summit"><svg class="tower-rise" viewBox="0 0 120 280" aria-hidden="true"><path d="M60 8 L78 270 H42 Z" fill="none" stroke="#d7a441" stroke-width="3"/><path d="M48 70 H72 M44 130 H76 M40 190 H80" stroke="#efe6d6" stroke-width="2"/><circle cx="60" cy="16" r="4" fill="#f3ecdf"/></svg><div id="skip-slot"></div></section>`;
  }

  private panoMarkup(): string {
    const pins = hotspots.map((hot) => `<button class="pin" data-act="hotspot" data-id="${hot.hotspot_id}" style="display:none">+</button>`).join("");
    return `<header class="top"></header><main class="content pano-stage"><canvas class="pano"></canvas><div id="pins">${pins}</div><p class="attrib">${esc(panoramaMeta.attribution_zh)}</p><div class="loading-panel" id="pano-loading"><p class="loading-copy" id="pano-progress">正在展开全景 0%</p><div class="bar"><span id="pano-bar"></span></div></div>${this.coach ? `<p class="banner" id="coach">单指拖动环视</p>` : ""}</main><div id="toast"></div><div id="overlay"></div><footer class="dock wrap"><button data-act="tower" data-id="eiffel">返回</button><button data-act="hotlist">热点</button><button data-act="zoom-out">−</button><button data-act="zoom-in">+</button><button data-act="gyro">${this.save.settings.gyro ? "陀螺仪开" : "陀螺仪关"}</button><button data-act="postcard">明信片</button></footer>`;
  }

  private overlayMarkup(): string {
    if (this.overlay?.name === "settlement" && this.settlement) return this.settlementMarkup();
    if (!this.overlay) return "";
    if (this.overlay.name === "pause") {
      const level = levelById(this.screen.name === "puzzle" ? this.screen.levelId : "");
      return `<div class="backdrop" data-act="resume"><section class="card" data-act="stop"><p>${esc(level?.objective_zh ?? "")}</p><p class="muted">音乐 ${this.save.settings.music ? "开" : "关"} · 音效 ${this.save.settings.sfx ? "开" : "关"}</p><div class="choices"><button class="solid" data-act="resume">继续</button><button data-act="settings">设置</button></div></section></div>`;
    }
    if (this.overlay.name === "shop") {
      return `<div class="backdrop"><section class="sheet"><p>去广告</p><button disabled>原型中未接通商店</button><p>齿轮 20</p><button disabled>原型中未接通商店</button><p>齿轮 60</p><button disabled>原型中未接通商店</button><button data-act="close">关闭</button></section></div>`;
    }
    if (this.overlay.name === "confirm") {
      const copy = this.overlay.kind === "leave"
        ? ["返回选关？", "这一关要重新开始。", "返回"]
        : this.overlay.kind === "restart"
          ? ["重开本关？", "步数会清空。已看过的提示仍会计入星级，齿轮不退还。", "重开"]
          : ["打开陀螺仪？", "将跟随手机转动环视。感到不适请关闭。", "打开"];
      return `<div class="backdrop"><section class="sheet"><h2>${copy[0]}</h2><p>${copy[1]}</p><div class="row"><button data-act="close">取消</button><button class="solid" data-act="confirm" data-kind="${this.overlay.kind}">${copy[2]}</button></div></section></div>`;
    }
    if (this.overlay.name === "hotspot") {
      const found = hotspots.find((item) => item.hotspot_id === (this.overlay as { id: string }).id);
      return `<div class="backdrop"><section class="sheet"><p class="muted">${found?.category ?? ""}</p><h2>${esc(found?.title_zh ?? "")}</h2><p class="flag">资料未核</p><p>${esc(found?.body_zh ?? "")}</p><button data-act="close">关闭</button></section></div>`;
    }
    if (this.overlay.name === "hotlist") {
      const rows = hotspots.map((hot) => `<button class="text-row" data-act="focus-hot" data-id="${hot.hotspot_id}"><span>${esc(hot.title_zh)}</span></button>`).join("");
      return `<div class="backdrop"><section class="sheet"><h2>热点</h2>${rows}<button data-act="close">关闭</button></section></div>`;
    }
    if (this.overlay.name === "postcard") {
      return `<div class="backdrop"><section class="sheet"><canvas class="preview" id="postcard-preview"></canvas><div class="choices"><button data-act="frame" data-id="frame_brass">黄铜</button><button data-act="frame" data-id="frame_white">白卡</button></div><input id="caption" maxlength="24" placeholder="埃菲尔铁塔塔冠"><p class="muted">署名会留在画面上</p><div class="row"><button data-act="close">返回</button><button class="solid" data-act="save-card">保存</button><button data-act="share-card">分享</button></div></section></div>`;
    }
    return "";
  }

  private syncPanoChrome(): void {
    const host = this.root.querySelector("#overlay");
    if (host) host.innerHTML = this.overlayMarkup();
    const toast = this.root.querySelector("#toast");
    if (toast) toast.innerHTML = this.toastText ? `<p class="banner">${esc(this.toastText.text)}</p>` : "";
    const gyro = this.root.querySelector<HTMLButtonElement>("[data-act=gyro]");
    if (gyro) gyro.textContent = this.save.settings.gyro ? "陀螺仪开" : "陀螺仪关";
    this.bindStatic();
    if (this.overlay?.name === "postcard") this.paintPostcard();
  }

  private onAct(act: string, target: HTMLElement): void {
    if (act === "stop") return;
    const id = target.dataset.id ?? "";
    if (act === "tower") this.go({ name: "tower", towerId: id || "eiffel" });
    else if (act === "back") this.back();
    else if (act === "collection") this.go({ name: "collection", tab: "cards" });
    else if (act === "settings") this.go({ name: "settings" });
    else if (act === "credits") this.go({ name: "credits" });
    else if (act === "levels") this.go({ name: "levels", towerId: "eiffel" });
    else if (act === "play") this.startLevel(id || "eiffel_01");
    else if (act === "level") this.pickLevel(id);
    else if (act === "tab") this.go({ name: "collection", tab: (target.dataset.tab as "cards") || "cards" });
    else if (act === "card") this.go({ name: "card", postcardId: id });
    else if (act === "ency") this.go({ name: "ency" });
    else if (act === "shop") { this.overlay = { name: "shop" }; this.render(); }
    else if (act === "close" || act === "resume") { this.overlay = null; this.render(); }
    else if (act === "pause") { this.overlay = { name: "pause" }; this.render(); }
    else if (act === "hint") { this.overlay = this.overlay?.name === "hint" ? null : { name: "hint" }; this.render(); }
    else if (act === "ask-leave") { this.overlay = { name: "confirm", kind: "leave" }; this.render(); }
    else if (act === "ask-restart") { this.overlay = { name: "confirm", kind: "restart" }; this.render(); }
    else if (act === "confirm") this.confirm(target.dataset.kind ?? "");
    else if (act === "wait") this.waitHint();
    else if (act === "gear") this.buyHint();
    else if (act === "next") this.nextLevel();
    else if (act === "summit") this.startSummit();
    else if (act === "skip-summit") this.enterPano();
    else if (act === "pano") this.enterPano();
    else if (act === "toggle") this.toggle(target.dataset.key ?? "");
    else if (act === "quality") {
      this.save.settings.panorama_quality = (id as "auto") || "auto";
      writeSave(this.save);
      this.render();
    } else if (act === "restore") this.toast("没有可恢复的项目");
    else if (act === "privacy") this.toast("隐私政策将在上架前提供");
    else if (act === "wipe") {
      this.save = freshSave();
      writeSave(this.save);
      this.go({ name: "map" });
    } else if (act === "gyro") this.toggleGyro();
    else if (act === "zoom-in") this.bumpFov(-10);
    else if (act === "zoom-out") this.bumpFov(10);
    else if (act === "hotspot") { this.overlay = { name: "hotspot", id }; this.render(); }
    else if (act === "hotlist") { this.overlay = { name: "hotlist" }; this.render(); }
    else if (act === "focus-hot") this.focusHot(id);
    else if (act === "postcard") { this.overlay = { name: "postcard" }; this.render(); }
    else if (act === "frame") { this.frame = (id as "frame_brass") || "frame_brass"; this.paintPostcard(); }
    else if (act === "save-card") void this.exportCard("save");
    else if (act === "share-card") void this.exportCard("share");
  }

  private back(): void {
    const screen = this.screen;
    if (screen.name === "levels" || screen.name === "settings" || screen.name === "collection" || screen.name === "credits") this.go({ name: "map" });
    else if (screen.name === "tower" || screen.name === "card" || screen.name === "ency") this.go(screen.name === "tower" ? { name: "map" } : { name: "collection", tab: screen.name === "ency" ? "ency" : "cards" });
    else if (screen.name === "pano") this.go({ name: "tower", towerId: "eiffel" });
    else this.go({ name: "map" });
  }

  private pickLevel(id: string): void {
    const level = levelById(id);
    if (!level) return;
    if (!levelOpen(this.save, level)) {
      this.rowNote = { id, text: "先通关上一关" };
      this.render();
      window.setTimeout(() => {
        if (this.rowNote?.id === id) {
          this.rowNote = null;
          this.render();
        }
      }, 1200);
      return;
    }
    this.startLevel(id);
  }

  private startLevel(id: string): void {
    const level = levelById(id);
    if (!level) return;
    this.disarmSummit();
    this.puzzleToken += 1;
    this.screen = { name: "puzzle", levelId: id };
    this.puzzle = createPuzzle(level);
    this.overlay = null;
    this.settlement = null;
    this.settled = false;
    this.banner = level.stage_count > 1 ? "第 1 段" : null;
    this.render();
    if (this.banner) {
      const token = this.puzzleToken;
      const wait = this.save.settings.reduce_motion ? 100 : 800;
      this.lockUntil = performance.now() + wait;
      window.setTimeout(() => {
        if (token !== this.puzzleToken || this.screen.name !== "puzzle") return;
        this.banner = null;
        this.render();
      }, wait);
    }
  }

  private confirm(kind: string): void {
    if (this.screen.name !== "puzzle" && kind !== "gyro") return;
    if (kind === "leave" && this.screen.name === "puzzle") this.go({ name: "levels", towerId: "eiffel" });
    else if (kind === "restart" && this.screen.name === "puzzle") this.startLevel(this.screen.levelId);
    else if (kind === "gyro") {
      this.save.settings.gyroConfirmed = true;
      writeSave(this.save);
      this.overlay = null;
      void this.enableGyro();
    }
  }

  private nextLevel(): void {
    if (this.screen.name !== "puzzle") return;
    const level = levelById(this.screen.levelId);
    const next = levels.find((item) => item.index === (level?.index ?? 0) + 1);
    if (next) this.startLevel(next.level_id);
  }

  private waitHint(): void {
    if (performance.now() - this.lastHint < 400 || this.screen.name !== "puzzle") return;
    this.lastHint = performance.now();
    const id = this.screen.levelId;
    const record = levelRecord(this.save, id);
    if (record.hint_seen[0]) return;
    if (!this.save.hint_wait_until[id]) startHintWait(this.save, id, Date.now());
    else claimHintWait(this.save, id, Date.now());
    writeSave(this.save);
    this.render();
  }

  private buyHint(): void {
    if (performance.now() - this.lastHint < 400 || this.screen.name !== "puzzle") return;
    this.lastHint = performance.now();
    const level = levelById(this.screen.levelId)!;
    const record = levelRecord(this.save, level.level_id);
    const shown = record.hint_seen[2] ? 3 : record.hint_seen[1] ? 2 : record.hint_seen[0] ? 1 : 0;
    const next = (shown + 1) as 1 | 2 | 3;
    if (next > 3) return;
    const hint = level.hints.find((item) => item.tier === next)!;
    if (this.save.gears < hint.gear_cost) {
      this.overlay = { name: "shop" };
      this.render();
      return;
    }
    revealHint(this.save, level.level_id, next, hint.gear_cost);
    writeSave(this.save);
    this.overlay = { name: "hint" };
    this.render();
  }

  private settle(level: Level): void {
    if (this.settled || !this.puzzle) return;
    this.settled = true;
    const steps = this.puzzle.steps;
    const tier = hintTier(this.save, level.level_id);
    const stars = starCap({ par: level.par_steps, steps, hintTier: tier, challengeBroken: this.puzzle.challengeBroken });
    const reward = rewardFor(level);
    const grant = grantClear(this.save, level.level_id, stars, steps, reward.postcard_ids, {
      panorama: reward.grant_panorama,
      encyclopedia: reward.grant_encyclopedia,
      badge: reward.grant_badge,
    });
    writeSave(this.save);
    const card = postcards.find((item) => item.postcard_id === grant.newPostcards[0]);
    this.settlement = {
      stars,
      steps,
      reason: settlementReason({ par: level.par_steps, steps, stars, hintTier: tier, challengeBroken: this.puzzle.challengeBroken }),
      gears: grant.gearsGranted,
      bonus: grant.bonus,
      fragment: grant.bonus ? `建筑碎片 ${fragments(this.save)}/8` : "碎片已经在塔上",
      postcard: card?.title_zh ?? null,
    };
    this.overlay = { name: "settlement" };
    this.render();
  }

  private bindPuzzle(): void {
    const svg = this.root.querySelector<SVGSVGElement>("svg.board");
    const level = levelById(this.screen.name === "puzzle" ? this.screen.levelId : "");
    if (!svg || !level || !this.puzzle) return;
    let drag: { id: number; x: number; y: number; handle: Element | null; rivet: Element | null; port: Element | null; moved: boolean } | null = null;
    const nearest = (selector: string, x: number, y: number) => {
      let best: Element | null = null;
      let score = 36;
      svg.querySelectorAll(selector).forEach((element) => {
        const rect = element.getBoundingClientRect();
        const distance = Math.hypot(x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2));
        if (distance < score) {
          score = distance;
          best = element;
        }
      });
      return best;
    };
    const point = (event: PointerEvent) => {
      const matrix = svg.getScreenCTM()?.inverse();
      const item = svg.createSVGPoint();
      item.x = event.clientX;
      item.y = event.clientY;
      const mapped = matrix ? item.matrixTransform(matrix) : item;
      return { x: mapped.x, y: mapped.y };
    };
    svg.addEventListener("pointerdown", (event) => {
      if (this.locked() || this.overlay?.name === "settlement") return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, handle: nearest("[data-handle]", event.clientX, event.clientY), rivet: nearest("[data-rivet]", event.clientX, event.clientY), port: nearest("[data-port]", event.clientX, event.clientY), moved: false };
      svg.setPointerCapture(event.pointerId);
      this.dragging = true;
    });
    svg.addEventListener("pointermove", (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) return;
      drag.moved = true;
      const here = point(event);
      if (drag.handle) {
        const handle = drag.handle as HTMLElement;
        const angle = snapDeg(pointerDeg(Number(handle.dataset.px), Number(handle.dataset.py), here.x, here.y), Number(handle.dataset.step));
        const end = beamEnd(Number(handle.dataset.px), Number(handle.dataset.py), angle, 1);
        const line = svg.querySelector(`[data-beam-line="${handle.dataset.handle}"]`);
        line?.setAttribute("x2", String(end.c));
        line?.setAttribute("y2", String(end.r));
        svg.querySelector(`[data-girder="${handle.dataset.handle}"]`)?.setAttribute("points", girderPoints(Number(handle.dataset.px), Number(handle.dataset.py), end.c, end.r));
        svg.querySelector(`[data-cap="${handle.dataset.handle}"]`)?.setAttribute("points", hexPoints(end.c, end.r));
        handle.setAttribute("cx", String(end.c));
        handle.setAttribute("cy", String(end.r));
      } else if (drag.port) {
        const port = drag.port as HTMLElement;
        const ghost = svg.querySelector("#ghost");
        ghost?.setAttribute("x1", String(port.getAttribute("cx")));
        ghost?.setAttribute("y1", String(port.getAttribute("cy")));
        ghost?.setAttribute("x2", String(here.x));
        ghost?.setAttribute("y2", String(here.y));
        ghost?.setAttribute("visibility", "visible");
      }
    });
    svg.addEventListener("pointerup", (event) => {
      if (!drag || drag.id !== event.pointerId || !this.puzzle) return;
      const token = drag;
      drag = null;
      this.dragging = false;
      const moved = Math.hypot(event.clientX - token.x, event.clientY - token.y) >= 8;
      let result = { counted: false, sprung: false, toast: null as string | null, stageCleared: false, levelCleared: false };
      if (moved && token.handle) {
        const handle = token.handle as HTMLElement;
        const here = point(event);
        const angle = snapDeg(pointerDeg(Number(handle.dataset.px), Number(handle.dataset.py), here.x, here.y), Number(handle.dataset.step));
        result = releaseBeam(level, this.puzzle, handle.dataset.mech ?? "", handle.dataset.handle ?? "", angle);
      } else if (moved && token.port) {
        const other = nearest("[data-port]", event.clientX, event.clientY) as HTMLElement | null;
        const from = token.port as HTMLElement;
        if (other && other.dataset.port !== from.dataset.port) {
          result = connectCable(level, this.puzzle, from.dataset.mech ?? "", from.dataset.port ?? "", other.dataset.port ?? "");
        }
      } else if (token.rivet) {
        const rivet = token.rivet as HTMLElement;
        result = tapRivet(level, this.puzzle, rivet.dataset.mech ?? "", rivet.dataset.rivet ?? "");
      }
      if (result.counted || result.toast) this.afterAction(level, result);
      else if (this.pending) {
        this.pending = false;
        this.render();
      } else this.render();
    });
  }

  private afterAction(level: Level, result: { counted: boolean; sprung: boolean; toast: string | null; stageCleared: boolean; levelCleared: boolean }): void {
    if (result.counted) this.audio.blip(result.sprung ? "bad" : "ok", this.save.settings.sfx);
    if (result.counted && !result.sprung && this.save.settings.haptics) navigator.vibrate?.(12);
    if (result.toast) this.toast(result.toast, result.toast.includes("限步") ? 2600 : 1200);
    this.shake = result.sprung;
    if (result.levelCleared && this.puzzle && isLevelClear(level, this.puzzle)) {
      this.audio.blip("clear", this.save.settings.sfx);
      if (this.save.settings.haptics) navigator.vibrate?.(24);
      const token = this.puzzleToken;
      const wait = this.save.settings.reduce_motion ? 80 : 600;
      this.lockUntil = performance.now() + wait;
      window.setTimeout(() => {
        if (token === this.puzzleToken) this.settle(level);
      }, wait);
    } else if (result.stageCleared) {
      const next = this.puzzle ? currentStage(level, this.puzzle) : null;
      this.banner = next ? `第 ${next} 段` : null;
      const token = this.puzzleToken;
      const wait = this.save.settings.reduce_motion ? 100 : 800;
      this.lockUntil = performance.now() + wait;
      window.setTimeout(() => {
        if (token !== this.puzzleToken || this.screen.name !== "puzzle") return;
        this.banner = null;
        this.render();
      }, wait);
    }
    this.pending = false;
    this.render();
    if (this.shake) window.setTimeout(() => { this.shake = false; }, 320);
  }

  private toggle(key: string): void {
    const settings = this.save.settings;
    if (key === "music") settings.music = !settings.music;
    if (key === "sfx") settings.sfx = !settings.sfx;
    if (key === "haptics") settings.haptics = !settings.haptics;
    if (key === "reduce_motion") settings.reduce_motion = !settings.reduce_motion;
    if (key === "gyro") {
      if (!settings.gyro) {
        this.overlay = { name: "confirm", kind: "gyro" };
        this.screen = this.screen.name === "settings" ? this.screen : this.screen;
        writeSave(this.save);
        this.render();
        return;
      }
      settings.gyro = false;
      window.removeEventListener("deviceorientation", this.onGyro);
    }
    if (key === "music") this.audio.setMusic(settings.music);
    writeSave(this.save);
    this.render();
  }

  private toggleGyro(): void {
    if (this.save.settings.gyro) {
      this.save.settings.gyro = false;
      window.removeEventListener("deviceorientation", this.onGyro);
      writeSave(this.save);
      this.render();
      return;
    }
    if (!this.save.settings.gyroConfirmed) {
      this.overlay = { name: "confirm", kind: "gyro" };
      this.render();
      return;
    }
    void this.enableGyro();
  }

  private async enableGyro(): Promise<void> {
    const Device = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof Device.requestPermission === "function") {
      try {
        const result = await Device.requestPermission();
        if (result !== "granted") {
          this.toast("未能使用陀螺仪，仍可用手指环视。");
          this.save.settings.gyro = false;
          writeSave(this.save);
          this.render();
          return;
        }
      } catch {
        this.toast("未能使用陀螺仪，仍可用手指环视。");
        return;
      }
    }
    this.save.settings.gyro = true;
    this.gyroOrigin = null;
    window.addEventListener("deviceorientation", this.onGyro);
    writeSave(this.save);
    this.render();
  }

  private applyGyro(event: DeviceOrientationEvent): void {
    if (!this.view || !this.save.settings.gyro || this.overlay) return;
    if (event.beta == null || event.gamma == null) return;
    if (!this.gyroOrigin) {
      this.gyroOrigin = { yaw: this.view.yaw, pitch: this.view.pitch, beta: event.beta, gamma: event.gamma };
      return;
    }
    this.view.yaw = this.gyroOrigin.yaw + rad(event.gamma - this.gyroOrigin.gamma);
    this.view.pitch = clamp(this.gyroOrigin.pitch + rad(event.beta - this.gyroOrigin.beta), rad(-70), rad(70));
  }

  private startSummit(): void {
    this.screen = { name: "summit" };
    this.overlay = null;
    this.summitArmed = false;
    this.render();
  }

  private armSummit(): void {
    this.summitArmed = true;
    this.clearSummitTimers();
    const reduce = this.save.settings.reduce_motion;
    if (!reduce) {
      this.summitTimers.push(window.setTimeout(() => {
        const slot = this.root.querySelector("#skip-slot");
        if (slot && this.screen.name === "summit") slot.innerHTML = `<button class="primary" data-act="skip-summit">跳过</button>`;
      }, 1500));
    }
    this.summitTimers.push(window.setTimeout(() => {
      if (this.screen.name === "summit") this.enterPano();
    }, reduce ? 400 : 7000));
  }

  private clearSummitTimers(): void {
    for (const timer of this.summitTimers) window.clearTimeout(timer);
    this.summitTimers = [];
  }

  private disarmSummit(): void {
    this.clearSummitTimers();
    this.summitArmed = false;
  }

  private enterPano(): void {
    this.disarmSummit();
    this.destroyPano();
    this.screen = { name: "pano" };
    this.overlay = null;
    this.panoSeenThisEntry = false;
    this.coach = true;
    this.render();
  }

  private startPano(): void {
    const canvas = this.root.querySelector<HTMLCanvasElement>("canvas.pano");
    if (!canvas) return;
    const token = ++this.panoToken;
    this.panoLive = true;
    this.view = new PanoView();
    const progress = (value: number) => {
      const label = this.root.querySelector("#pano-progress");
      const bar = this.root.querySelector<HTMLElement>("#pano-bar");
      if (label) label.textContent = `正在展开全景 ${value}%`;
      if (bar) bar.style.width = `${value}%`;
    };
    progress(15);
    window.setTimeout(() => {
      if (token !== this.panoToken || this.screen.name !== "pano") return;
      try {
        this.view?.mount(canvas);
        progress(100);
        this.view?.start(() => this.placePins());
        this.root.querySelector("#pano-loading")?.classList.add("hide");
        this.bindPanoGestures(canvas);
        window.requestAnimationFrame(() => {
          if (token !== this.panoToken || this.screen.name !== "pano") return;
          this.save.panorama_seen.eiffel = true;
          this.panoSeenThisEntry = true;
          writeSave(this.save);
        });
      } catch {
        const panel = this.root.querySelector("#pano-loading");
        if (panel) panel.innerHTML = `<p>全景没能展开。错误码 E-PANO-LOAD</p><button class="primary" data-act="pano">重试</button>`;
      }
    }, 280);
  }

  private bindPanoGestures(canvas: HTMLCanvasElement): void {
    canvas.addEventListener("pointerdown", (event) => {
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      canvas.setPointerCapture(event.pointerId);
      this.coach = false;
      this.root.querySelector("#coach")?.remove();
    });
    canvas.addEventListener("pointermove", (event) => {
      const previous = this.pointers.get(event.pointerId);
      if (!previous || !this.view || this.overlay) return;
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.pointers.size >= 2) {
        const [a, b] = [...this.pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch != null) this.view.fov = clamp(this.view.fov - (distance - this.pinch) * 0.004, rad(40), rad(90));
        this.pinch = distance;
        return;
      }
      const scale = 0.22 * this.save.settings.drag_sensitivity;
      this.view.yaw -= (event.clientX - previous.x) * scale * (Math.PI / 180);
      this.view.pitch = clamp(this.view.pitch - (event.clientY - previous.y) * scale * (Math.PI / 180), rad(-70), rad(70));
    });
    const end = (event: PointerEvent) => {
      this.pointers.delete(event.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
  }

  private placePins(): void {
    const canvas = this.root.querySelector("canvas.pano");
    if (!canvas || !this.view) return;
    const box = canvas.getBoundingClientRect();
    const root = this.root.getBoundingClientRect();
    this.root.querySelectorAll<HTMLElement>(".pin").forEach((pin) => {
      const hot = hotspots.find((item) => item.hotspot_id === pin.dataset.id);
      if (!hot) return;
      const point = hotspotScreen(deg(this.view!.yaw), deg(this.view!.pitch), deg(this.view!.fov), box.width, box.height, hot.yaw_deg, hot.pitch_deg);
      if (!point) {
        pin.style.display = "none";
        return;
      }
      pin.style.display = "block";
      pin.style.left = `${box.left - root.left + point.x}px`;
      pin.style.top = `${box.top - root.top + point.y}px`;
    });
  }

  private bumpFov(delta: number): void {
    if (!this.view) return;
    this.view.fov = clamp(this.view.fov + rad(delta), rad(40), rad(90));
  }

  private focusHot(id: string): void {
    const hot = hotspots.find((item) => item.hotspot_id === id);
    if (!hot || !this.view) return;
    const targetYaw = rad(hot.yaw_deg);
    const targetPitch = clamp(rad(hot.pitch_deg), rad(-70), rad(70));
    if (this.save.settings.reduce_motion) {
      this.view.yaw = targetYaw;
      this.view.pitch = targetPitch;
    } else {
      const startYaw = this.view.yaw;
      const startPitch = this.view.pitch;
      const begun = performance.now();
      const step = () => {
        if (!this.view) return;
        const t = Math.min(1, (performance.now() - begun) / 600);
        this.view.yaw = startYaw + (targetYaw - startYaw) * t;
        this.view.pitch = startPitch + (targetPitch - startPitch) * t;
        if (t < 1) requestAnimationFrame(step);
      };
      step();
    }
    this.overlay = { name: "hotspot", id };
    this.render();
  }

  private paintPostcard(): void {
    const preview = this.root.querySelector<HTMLCanvasElement>("#postcard-preview");
    const source = this.root.querySelector<HTMLCanvasElement>("canvas.pano");
    if (!preview || !source) return;
    const card = this.composeCard(source, (this.root.querySelector<HTMLInputElement>("#caption")?.value ?? "").trim() || "埃菲尔铁塔塔冠");
    const ctx = preview.getContext("2d");
    preview.width = card.width;
    preview.height = card.height;
    ctx?.drawImage(card, 0, 0);
  }

  private composeCard(source: HTMLCanvasElement, caption: string): HTMLCanvasElement {
    const card = document.createElement("canvas");
    card.width = 540;
    card.height = 675;
    const ctx = card.getContext("2d");
    if (!ctx) return card;
    ctx.fillStyle = this.frame === "frame_white" ? "#f7f4ee" : "#c9842a";
    ctx.fillRect(0, 0, 540, 675);
    ctx.drawImage(source, 24, 24, 492, 500);
    ctx.fillStyle = "#1c1915";
    ctx.font = "24px sans-serif";
    ctx.fillText(caption.slice(0, 24), 32, 570);
    ctx.font = "15px sans-serif";
    wrapText(ctx, panoramaMeta.attribution_zh, 32, 610, 476, 22);
    ctx.fillText("占位素材 · 不可商用", 32, 652);
    return card;
  }

  private async exportCard(mode: "save" | "share"): Promise<void> {
    const source = this.root.querySelector<HTMLCanvasElement>("canvas.pano");
    const caption = (this.root.querySelector<HTMLInputElement>("#caption")?.value ?? "").trim() || "埃菲尔铁塔塔冠";
    if (!source) return;
    const card = this.composeCard(source, caption);
    const blob = await new Promise<Blob | null>((resolve) => card.toBlob(resolve, "image/png"));
    if (!blob) {
      this.toast("未能保存，可以改用系统分享。");
      return;
    }
    const file = new File([blob], "eiffel-postcard.png", { type: "image/png" });
    if (mode === "share" && navigator.share) {
      try {
        await navigator.share({ files: [file], title: "登顶那一刻", text: caption });
        this.toast("已打开系统分享");
        return;
      } catch {
        /* fall through to download */
      }
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "eiffel-postcard.png";
    link.click();
    this.toast(mode === "save" ? "已开始下载" : "这台设备没有系统分享，已改为下载");
  }

  private destroyPano(): void {
    this.panoToken += 1;
    this.view?.stop();
    this.view = null;
    this.panoLive = false;
    this.pointers.clear();
    window.removeEventListener("deviceorientation", this.onGyro);
  }
}

function badgeState(save: Save): "none" | "clear" | "gold" {
  if (levels.every((level) => (save.levels[level.level_id]?.best_stars ?? 0) === 3)) return "gold";
  if ((save.levels.eiffel_08?.best_stars ?? 0) >= 1) return "clear";
  return "none";
}

function badgeLabel(state: "none" | "clear" | "gold"): string {
  if (state === "gold") return "全星";
  if (state === "clear") return "通关";
  return "未获得";
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, line: number): void {
  let row = "";
  let top = y;
  for (const char of text) {
    if (ctx.measureText(row + char).width > width) {
      ctx.fillText(row, x, top);
      row = char;
      top += line;
    } else row += char;
  }
  ctx.fillText(row, x, top);
}

const towerPhotos: Record<string, { src: string; alt: string; credit: string }> = {
  eiffel: {
    src: "/towers/eiffel.jpg",
    alt: "埃菲尔铁塔",
    credit: "埃菲尔铁塔：Adam Andrzejewski，CC BY 3.0。维基共享资源 File:Eiffel Tower Paris.jpg",
  },
  tokyo: {
    src: "/towers/tokyo.jpg",
    alt: "东京塔",
    credit: "东京塔：Eckhard Pecher，CC BY 2.5。维基共享资源 File:Tokyo Tower 20060211.JPG",
  },
  pisa: {
    src: "/towers/pisa.jpg",
    alt: "比萨斜塔",
    credit: "比萨斜塔：NotFromUtrecht，CC BY-SA 3.0。维基共享资源 File:Leaning Tower of Pisa (April 2012).jpg",
  },
};

function towerPhoto(id: string, kind: "thumb" | "hero"): string {
  const photo = towerPhotos[id] ?? towerPhotos.eiffel;
  return `<img class="${kind === "hero" ? "tower-hero" : "tower-thumb"}" src="${photo.src}" alt="${photo.alt}">`;
}

function towerCredits(): string {
  return Object.values(towerPhotos).map((photo) => `<p>${photo.credit}</p>`).join("") + `<p class="muted">塔卡按上面的知识共享许可使用，需署名。本页即署名。全景仍是占位绘制，不是这些照片。</p>`;
}

function cardArt(id: string): string {
  const hue = id.endsWith("01") ? "#e39a62" : id.endsWith("02") ? "#7eb6c9" : id.endsWith("03") ? "#d7a441" : "#f3ecdf";
  return `<svg class="card-art" viewBox="0 0 320 180"><rect width="320" height="180" fill="#1c212b"/><path d="M160 20 L190 160 H130 Z" fill="none" stroke="${hue}" stroke-width="3"/><text x="20" y="28" fill="#efe6d6" font-size="14">试玩明信片</text></svg>`;
}
