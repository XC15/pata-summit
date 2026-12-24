import { AudioBus } from "./audio";
import { encyclopedia, hotspots, levelById, levels, panoramaMeta, postcards, rewardFor, towers } from "./catalog";
import {
  createPuzzle,
  currentStage,
  isLevelClear,
  moveMaze,
  placeTile,
  rotateTile,
  setDepth,
  settlementReason,
  starCap,
  toggleView,
} from "./logic";
import { hotspotScreen } from "./pano-math";
import { PanoView } from "./pano-view";
import { scenery } from "./scenery";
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
import type { AssemblyParams, Level, MazeParams, Mechanism, PuzzleState, Save, TileMotif, ViewpointParams } from "./types";

type Screen =
  | { name: "boot" }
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
  private coachMap = true;
  private bootBar = false;
  private overlayReturn: { screen: Screen; overlay: Overlay } | null = null;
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
    this.screen = { name: "boot" };
    this.root.addEventListener("pointerdown", () => this.audio.setMusic(this.save.settings.music), { once: true });
    window.addEventListener("resize", () => {
      this.view?.resize();
      this.placePins();
    });
    this.render();
    this.armBoot();
  }

  private armBoot(): void {
    const reduce = this.save.settings.reduce_motion;
    window.setTimeout(() => {
      if (this.screen.name !== "boot") return;
      this.bootBar = true;
      this.render();
    }, reduce ? 0 : 300);
    window.setTimeout(() => {
      if (this.screen.name === "boot") this.go({ name: "map" });
    }, reduce ? 400 : 800);
  }

  private locked(): boolean {
    return performance.now() < this.lockUntil;
  }

  private go(screen: Screen): void {
    this.overlayReturn = null;
    this.disarmSummit();
    this.screen = screen;
    this.overlay = null;
    this.render();
  }

  private openSettings(): void {
    if (this.screen.name === "puzzle") {
      this.overlayReturn = { screen: this.screen, overlay: { name: "pause" } };
    } else if (this.screen.name === "map") {
      this.overlayReturn = { screen: this.screen, overlay: null };
    }
    this.screen = { name: "settings" };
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
    if (this.screen.name === "boot") return this.bootMarkup();
    if (this.screen.name === "summit") return this.summitMarkup();
    if (this.screen.name === "pano") return this.panoMarkup();
    return `${this.top()}${this.body()}${this.primary()}${this.dock()}${this.overlayMarkup()}`;
  }

  private gearChip(): string {
    return `<span class="gear-chip" aria-label="齿轮 ${this.save.gears}">${gearIcon()}${this.save.gears}</span>`;
  }

  private top(): string {
    const screen = this.screen;
    if (screen.name === "puzzle" && this.puzzle) return this.puzzleTop();
    if (screen.name === "collection") return `<header class="top"><b>图鉴</b>${this.gearChip()}</header>`;
    if (screen.name === "settings" || screen.name === "credits" || screen.name === "ency") {
      const title = screen.name === "ency" ? "建筑百科" : screen.name === "credits" ? "图片来源" : "设置";
      return `<header class="top"><b>${title}</b>${this.gearChip()}</header>`;
    }
    if (screen.name === "card") return `<header class="top"><b>明信片</b>${this.gearChip()}</header>`;
    if (screen.name === "levels") {
      const tower = towers.find((item) => item.tower_id === screen.towerId);
      return `<header class="top"><b>${esc(tower?.display_name_zh ?? "选关")}</b>${this.gearChip()}</header>`;
    }
    return `<header class="top">${this.gearChip()}</header>`;
  }

  private body(): string {
    const screen = this.screen;
    if (screen.name === "map") {
      return `<main class="content">${skyline()}<div class="tower-list">${towers.map((tower) => this.towerCard(tower.tower_id)).join("")}</div><p class="muted photo-credit">塔卡是维基共享资源上的实拍，作者和许可见图片来源。</p></main>`;
    }
    if (screen.name === "tower") return `<main class="content">${this.towerDetail(screen.towerId)}</main>`;
    if (screen.name === "levels") return `<main class="content">${this.levelList(screen.towerId)}</main>`;
    if (screen.name === "puzzle") return `<main class="content">${this.puzzleBody()}</main>`;
    if (screen.name === "collection") return `<main class="content">${this.collectionBody(screen.tab)}</main>`;
    if (screen.name === "card") return `<main class="content">${this.cardBody(screen.postcardId)}</main>`;
    if (screen.name === "ency") return `<main class="content ency">${this.encyBody()}</main>`;
    if (screen.name === "settings") return `<main class="content settings-list">${this.settingsBody()}</main>`;
    return `<main class="content credits"><h1>塔卡实拍</h1>${towerCredits()}<p class="group-label">全景</p><p>${esc(panoramaMeta.attribution_zh)}</p><p class="muted">许可类型：占位绘制。commercial_use = false。不能进入商店包。</p></main>`;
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

  private wrapPrimary(inner: string, extra = ""): string {
    return `<div class="thumb-stack">${extra}${inner}</div>`;
  }

  private primary(): string {
    const screen = this.screen;
    if (screen.name === "map" || (screen.name === "levels" && screen.towerId === "eiffel")) {
      const item = this.continueAction();
      const coach = screen.name === "map" && this.coachMap && (this.save.levels.eiffel_01?.best_stars ?? 0) < 1
        ? `<p class="coach-line">从埃菲尔铁塔开始</p>`
        : "";
      return this.wrapPrimary(`<button class="primary" data-act="${item.act}" data-id="${item.id ?? ""}">${esc(item.label)}</button>`, coach);
    }
    if (screen.name === "tower") {
      const unlocked = towerUnlocked(this.save, screen.towerId);
      const playable = levels.some((level) => level.tower_id === screen.towerId);
      if (!unlocked) return this.wrapPrimary(`<button class="primary" disabled>通关上一座塔后解锁</button>`);
      if (!playable) return this.wrapPrimary(`<button class="primary" disabled>关卡尚未收录</button>`);
      const item = this.continueAction();
      if ((this.save.levels.eiffel_08?.best_stars ?? 0) >= 1 && !this.save.panorama_seen.eiffel) {
        return this.wrapPrimary(`<button class="primary" data-act="summit">继续登顶</button>`);
      }
      if ((this.save.levels.eiffel_08?.best_stars ?? 0) >= 1 && levels.every((level) => (this.save.levels[level.level_id]?.best_stars ?? 0) >= 1)) {
        return this.wrapPrimary(`<button class="primary" data-act="pano">观看全景</button>`);
      }
      return this.wrapPrimary(`<button class="primary" data-act="${item.act}" data-id="${item.id ?? ""}">${item.label === "再看全景" ? "观看全景" : esc(item.label)}</button>`);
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
    const count = towerId === "eiffel" ? fragments(this.save) : 0;
    const current = unlocked && playable && (this.continueAction().id?.startsWith(towerId) ?? false);
    const cls = ["tower-card", unlocked ? "" : "is-locked", current ? "is-current" : ""].filter(Boolean).join(" ");
    return `<button class="${cls}" data-act="tower" data-id="${tower.tower_id}">${towerPhoto(tower.tower_id, "thumb")}<span><strong>${esc(tower.display_name_zh)}</strong><span class="status-pill">${esc(status)}</span><span class="muted">碎片 ${count}/8</span>${fragDots(count)}</span></button>`;
  }

  private towerDetail(towerId: string): string {
    const tower = towers.find((item) => item.tower_id === towerId)!;
    const unlocked = towerUnlocked(this.save, towerId);
    const badge = badgeState(this.save);
    const pano = (this.save.levels.eiffel_08?.best_stars ?? 0) >= 1;
    const count = towerId === "eiffel" ? fragments(this.save) : 0;
    const panoLabel = towerId === "eiffel" && pano ? (this.save.panorama_seen.eiffel ? "已观看" : "可观看") : "未开放";
    const extra = towerId === "eiffel"
      ? pano
        ? `<button class="text-row" data-act="ency"><span><strong>建筑百科</strong></span></button><button class="text-row" data-act="collection"><span><strong>明信片</strong></span></button>`
        : `<article class="text-row is-locked"><span><strong>建筑百科</strong><span class="muted">登顶后开放</span></span></article><article class="text-row is-locked"><span><strong>明信片</strong><span class="muted">登顶后开放</span></span></article>`
      : "";
    const lockNote = unlocked ? "" : `<p class="muted">这座塔还锁着。</p>`;
    const playNote = towerId === "eiffel" ? extra : unlocked ? `<p class="muted">试玩版只放入了埃菲尔铁塔的 8 关。解锁已经记下。</p>` : "";
    return `${towerPhoto(tower.tower_id, "hero")}<h1>${esc(tower.display_name_zh)}</h1><p class="lede">${esc(tower.summary_zh)}</p>
      <div class="stat-grid">
        <div class="stat-card"><span class="stat-label">碎片</span><strong>${count}/8</strong>${fragDots(count)}</div>
        <div class="stat-card"><span class="stat-label">徽章</span><strong>${towerId === "eiffel" ? badgeLabel(badge) : "未获得"}</strong></div>
        <div class="stat-card"><span class="stat-label">全景</span><strong>${panoLabel}</strong></div>
      </div>${lockNote}${playNote}`;
  }

  private levelList(towerId: string): string {
    const nextId = this.continueAction().id;
    return levels.filter((level) => level.tower_id === towerId).map((level) => {
      const open = levelOpen(this.save, level);
      const record = this.save.levels[level.level_id];
      const stars = record?.best_stars ?? 0;
      const mark = !open ? "未解锁" : stars > 0 ? `${"★".repeat(stars)}${"☆".repeat(3 - stars)}  ${record.best_steps} 步` : "未通关";
      const note = this.rowNote?.id === level.level_id ? `<p class="note">${esc(this.rowNote.text)}</p>` : "";
      const cls = ["level-row", !open ? "is-locked" : "", stars > 0 ? "is-cleared" : "", open && level.level_id === nextId ? "is-current" : ""].filter(Boolean).join(" ");
      return `<button class="${cls}" data-act="level" data-id="${level.level_id}"><span class="level-index">${level.index}</span><span><strong>${esc(level.display_name_zh)}</strong><span class="muted">${mark}</span></span></button>${note}`;
    }).join("");
  }

  private puzzleTop(): string {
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
    const stars = `<span class="stars" aria-label="当前最多还能拿到 ${cap} 星">${[1, 2, 3].map((n) => `<span class="${n <= cap ? "on" : "off"}">★</span>`).join("")}</span>`;
    return `<header class="top hud-top"><b class="hud-title">${esc(level.display_name_zh)}</b><span class="hud-meta"><span class="chip">步数 ${state.steps}</span>${stars}${cap < 3 ? `<span class="chip warn">最多${cap}星</span>` : ""}${remain != null && remain > 0 && remain <= 3 ? `<span class="chip warn">还可 ${remain} 步</span>` : ""}<span class="chip">第 ${stage}/${level.stage_count} 段</span></span></header>`;
  }

  private puzzleBody(): string {
    const level = levelById(this.screen.name === "puzzle" ? this.screen.levelId : "")!;
    const state = this.puzzle!;
    return `<div class="board-wrap">
      ${this.banner ? `<p class="banner">${esc(this.banner)}</p>` : ""}
      ${state.steps === 0 && level.intro_zh ? `<p class="intro">${esc(level.intro_zh)}</p>` : ""}
      ${this.toastText ? `<div class="toast"><p>${esc(this.toastText.text)}</p></div>` : ""}
      <div class="board-frame">${this.boardSvg(level, state)}</div>
      ${this.overlay?.name === "hint" ? this.hintMarkup(level) : ""}
    </div>`;
  }

  private boardSvg(level: Level, state: PuzzleState): string {
    const stage = currentStage(level, state) ?? level.stage_count;
    const mechanisms = level.mechanisms.filter((item) => item.stage === stage);
    const highlight = this.highlightId(level);
    const span = mechanisms.reduce((box, mechanism) => {
      const next = mechanismSpan(mechanism);
      return {
        minC: Math.min(box.minC, next.minC),
        minR: Math.min(box.minR, next.minR),
        maxC: Math.max(box.maxC, next.maxC),
        maxR: Math.max(box.maxR, next.maxR),
      };
    }, { minC: 0, minR: 0, maxC: 1, maxR: 1 });
    const pad = 1.15;
    let x = span.minC - pad;
    let y = span.minR - pad;
    let w = Math.max(1.4, span.maxC - span.minC) + pad * 2;
    let h = Math.max(1.4, span.maxR - span.minR) + pad * 2;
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
      x: span.minC - 0.45,
      y: span.minR - 0.45,
      w: Math.max(1, span.maxC - span.minC) + 0.9,
      h: Math.max(1, span.maxR - span.minR) + 0.9,
    };
    const parts = mechanisms.map((mechanism) => this.mechanismSvg(mechanism, state, highlight)).join("");
    return `<svg class="board${this.shake ? " shake" : ""}" viewBox="${x} ${y} ${w} ${h}" role="group" aria-label="机关">${scenery(level.level_id, stage, { x, y, w, h }, play)}${parts}</svg>`;
  }

  private mechanismSvg(mechanism: Mechanism, state: PuzzleState, highlight: string): string {
    if (mechanism.template === "assembly") return this.assemblySvg(mechanism.mechanism_id, mechanism.params as AssemblyParams, state, highlight);
    if (mechanism.template === "maze") return this.mazeSvg(mechanism.mechanism_id, mechanism.params as MazeParams, state);
    return this.viewSvg(mechanism.mechanism_id, mechanism.params as ViewpointParams, state, highlight);
  }

  private assemblySvg(id: string, params: AssemblyParams, state: PuzzleState, highlight: string): string {
    const runtime = state.mechs[id];
    const wells = Array.from({ length: params.cols * params.rows }, (_, index) => {
      const col = index % params.cols;
      const row = Math.floor(index / params.cols);
      const tile = params.tiles.find((item) => item.slot === index);
      return `<rect class="slot-well" data-slot="${index}" data-mech="${id}" x="${col - 0.42}" y="${row - 0.42}" width="0.84" height="0.84" rx="0.14"></rect>
        <g class="ghost" transform="translate(${col} ${row})">${tileMark(tile?.motif ?? "bar")}</g>`;
    }).join("");
    const loose = params.tiles.filter((item) => runtime.slot[item.id] == null);
    const span = Math.max(params.cols, params.tiles.length);
    const tray = `<rect class="tray" x="-0.55" y="${params.rows + 0.38}" width="${span + 0.1}" height="1.22" rx="0.18"></rect>`;
    const tiles = params.tiles.map((item) => {
      const placed = runtime.slot[item.id];
      const col = placed == null ? loose.indexOf(item) : placed % params.cols;
      const row = placed == null ? params.rows + 0.95 : Math.floor(placed / params.cols);
      const rot = runtime.rot[item.id] ?? 0;
      return `<g class="tile${placed == null ? "" : " locked"}${highlight === item.id ? " hi" : ""}" data-tile="${item.id}" data-mech="${id}" data-rot="${rot}" transform="translate(${col} ${row})" role="button" aria-label="${esc(item.label_zh)}">
        <g transform="rotate(${rot})">
          <rect class="tile-body" x="-0.32" y="-0.32" width="0.64" height="0.64" rx="0.12"></rect>
          <rect class="sheen" x="-0.24" y="-0.26" width="0.16" height="0.46" rx="0.06"></rect>
          ${tileMark(item.motif)}
          <polygon class="nock" points="0,-0.24 0.09,-0.13 -0.09,-0.13"></polygon>
          <circle class="rivet-dot" cx="-0.22" cy="-0.22" r="0.035"></circle>
          <circle class="rivet-dot" cx="0.22" cy="-0.22" r="0.035"></circle>
          <circle class="rivet-dot" cx="-0.22" cy="0.22" r="0.035"></circle>
          <circle class="rivet-dot" cx="0.22" cy="0.22" r="0.035"></circle>
        </g>
        <text class="tile-label" y="0.52">${esc(item.label_zh)}</text>
      </g>`;
    }).join("");
    return wells + tray + tiles;
  }

  private mazeSvg(id: string, params: MazeParams, state: PuzzleState): string {
    const runtime = state.mechs[id];
    const cells = Array.from({ length: params.cols * params.rows }, (_, index) => {
      const col = index % params.cols;
      const row = Math.floor(index / params.cols);
      const wall = params.walls.includes(index);
      const trap = params.traps.includes(index);
      const goal = index === params.goal;
      const kind = wall ? "maze-wall" : goal ? "maze-goal" : trap ? "maze-trap" : "maze-floor";
      const hit = wall ? "" : ` data-cell="${index}" data-mech="${id}" role="button"`;
      const grain = wall ? "" : `<path class="${trap ? "crack" : "plank-line"}" d="M${col - 0.28} ${row - 0.12} H${col + 0.28} M${col - 0.28} ${row + 0.12} H${col + 0.28}"/>`;
      const bolts = wall ? `<circle class="rivet-dot" cx="${col - 0.28}" cy="${row - 0.28}" r="0.04"></circle><circle class="rivet-dot" cx="${col + 0.28}" cy="${row + 0.28}" r="0.04"></circle>` : "";
      const gate = goal ? `<path class="archlet" d="M${col - 0.18} ${row + 0.16} Q${col} ${row - 0.22} ${col + 0.18} ${row + 0.16}"></path><text class="goal-label" x="${col}" y="${row + 0.28}">出口</text>` : "";
      const home = index === params.start ? `<circle class="start-ring" cx="${col}" cy="${row}" r="0.3"></circle>` : "";
      return `<rect class="${kind}"${hit} x="${col - 0.46}" y="${row - 0.46}" width="0.92" height="0.92" rx="0.1"></rect>${grain}${bolts}${home}${gate}`;
    }).join("");
    const col = runtime.cell % params.cols;
    const row = Math.floor(runtime.cell / params.cols);
    return `${cells}<g class="token" transform="translate(${col} ${row})"><circle class="token-body" r="0.2"></circle><circle class="token-light" cy="-0.02" r="0.07"></circle></g>`;
  }

  private viewSvg(id: string, params: ViewpointParams, state: PuzzleState, highlight: string): string {
    const runtime = state.mechs[id];
    const side = runtime.view === "side";
    const height = Math.max(0.9, params.pieces.length - 0.1);
    const lanes = side
      ? `<rect class="lane lane-near" x="-0.55" y="-0.55" width="1.1" height="${height}" rx="0.14"></rect><rect class="lane lane-far" x="1.15" y="-0.55" width="1.1" height="${height}" rx="0.14"></rect><text class="lane-label" x="0" y="-0.7">近侧</text><text class="lane-label" x="1.7" y="-0.7">远侧</text>`
      : `<rect class="pier" x="0.42" y="-0.55" width="0.86" height="${height}" rx="0.08"></rect><path class="lattice-lite" d="M0.5 -0.4 L1.2 ${height - 0.7} M1.2 -0.4 L0.5 ${height - 0.7}"></path><text class="lane-label" x="0.85" y="-0.7">正面</text>`;
    const pieces = params.pieces.map((piece, index) => {
      const x = side ? (runtime.depth[piece.id] === 1 ? 1.7 : 0) : 0.85;
      return `<g class="piece${highlight === piece.id ? " hi" : ""}" data-piece="${piece.id}" data-mech="${id}" transform="translate(${x} ${index})" role="button" aria-label="${esc(piece.label_zh)}">
        <rect class="piece-hit" x="-0.46" y="-0.24" width="0.92" height="0.48"></rect>
        <rect class="flange" x="-0.4" y="-0.18" width="0.8" height="0.08" rx="0.02"></rect>
        <rect class="web" x="-0.4" y="-0.06" width="0.8" height="0.12"></rect>
        <rect class="flange" x="-0.4" y="0.1" width="0.8" height="0.08" rx="0.02"></rect>
        <circle class="rivet-dot" cx="-0.3" cy="0" r="0.035"></circle>
        <circle class="rivet-dot" cx="0.3" cy="0" r="0.035"></circle>
        <text class="piece-label" y="0.4">${esc(piece.label_zh)}</text>
      </g>`;
    }).join("");
    const buttonY = params.pieces.length + 0.15;
    const caption = side ? "看正面" : "看侧面";
    return `${lanes}${pieces}<g data-view="1" data-mech="${id}" role="button" aria-label="${caption}"><rect class="view-btn" x="-0.2" y="${buttonY}" width="2.1" height="0.52" rx="0.2"></rect><text class="view-btn-text" x="0.85" y="${buttonY + 0.33}">${caption}</text></g>`;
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
    return `<section class="hint"><p class="hint-kicker">提示 ${Math.max(shown, next ?? shown)}/3</p>${text ? `<p>${esc(text.text_zh)}</p>${label}` : `<p class="muted">${next ? "这一级还没看。" : ""}</p>`}${next && shown > 0 ? "<p>看下一级</p>" : ""}${buttons}<p class="muted">齿轮 ${this.save.gears}</p></section>`;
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
    return `<div class="backdrop"><section class="sheet result"><p class="stars" aria-label="${item.stars} 星">${stars}</p><p>${esc(item.reason)}</p>
      <div class="reward-row"><span>${item.gears === 0 ? "这次没有新的齿轮" : `齿轮 +${item.gears}`}</span></div>
      ${item.bonus ? `<div class="reward-row"><span>含首通 +1</span></div>` : ""}
      <div class="reward-row"><span>${esc(item.fragment)}</span></div>
      ${item.postcard ? `<div class="reward-row"><span>明信片：${esc(item.postcard)}</span></div>` : ""}
      ${actions}</section></div>`;
  }

  private collectionBody(tab: "cards" | "pano" | "ency" | "badge"): string {
    const later = lockedTowerSlots(["tokyo", "pisa"]);
    if (tab === "cards") {
      const owned = new Set(Object.values(this.save.levels).flatMap((record) => record.postcard_ids));
      const lead = owned.size === 0 ? `<p class="empty-lead">登上塔后，明信片会收在这里。</p>` : "";
      const eiffel = `<p class="group-label">埃菲尔铁塔</p>` + postcards.map((card) => {
        const level = levelById(card.unlock_level_id);
        if (!owned.has(card.postcard_id)) return `<article class="text-row is-locked"><span><strong>${esc(card.title_zh)}</strong><span class="muted">通关第 ${level?.index ?? "?"} 关后收入</span></span></article>`;
        return `<button class="text-row" data-act="card" data-id="${card.postcard_id}"><span><strong>${esc(card.title_zh)}</strong><span class="status-pill">已收入</span></span></button>`;
      }).join("");
      return `${lead}${eiffel}${later}`;
    }
    if (tab === "pano") {
      const open = (this.save.levels.eiffel_08?.best_stars ?? 0) >= 1;
      const eiffel = open
        ? `<button class="text-row" data-act="pano"><span><strong>埃菲尔铁塔</strong><span class="muted">进入全景</span></span></button>`
        : `<article class="text-row is-locked"><span><strong>埃菲尔铁塔</strong><span class="muted">登顶后开放</span></span></article>`;
      return `${eiffel}${later}`;
    }
    if (tab === "ency") {
      const open = this.save.levels.eiffel_08?.encyclopedia_granted ?? false;
      const eiffel = open
        ? `<button class="text-row" data-act="ency"><span><strong>${esc(encyclopedia.title_zh)}</strong><span class="muted">可以阅读</span></span></button>`
        : `<article class="text-row is-locked"><span><strong>埃菲尔铁塔</strong><span class="muted">登顶后阅读</span></span></article>`;
      return `${eiffel}${later}`;
    }
    const badge = badgeState(this.save);
    const eiffel = `<article class="text-row${badge === "none" ? " is-locked" : ""}"><span><strong>埃菲尔铁塔</strong><span class="muted">${badge === "none" ? "登顶后获得" : badge === "gold" ? "8 关全是 3 星" : "已登顶"}</span></span></article>`;
    return `${eiffel}${later}`;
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
    const row = (key: string, label: string, on: boolean) => `<button class="text-row" data-act="toggle" data-key="${key}" aria-pressed="${on}"><span>${label}</span><span class="switch${on ? " on" : ""}" aria-hidden="true"></span></button>`;
    return `${row("music", "音乐", settings.music)}${row("sfx", "音效", settings.sfx)}${row("haptics", "震动", settings.haptics)}${row("gyro", "陀螺仪", settings.gyro)}${row("reduce_motion", "减弱动效", settings.reduce_motion)}
      <label class="text-row"><span>拖动灵敏度 ${settings.drag_sensitivity.toFixed(1)}</span><input data-set="drag" type="range" min="0.5" max="2" step="0.1" value="${settings.drag_sensitivity}"></label>
      <p class="muted">全景清晰度</p>
      <div class="pin-row seg">${([["auto", "自动"], ["low", "省流量"], ["high", "高清"]] as const).map(([id, label]) => `<button class="${settings.panorama_quality === id ? "on" : ""}" data-act="quality" data-id="${id}">${label}</button>`).join("")}</div>
      <button class="text-row" data-act="restore"><span>恢复购买</span></button>
      <button class="text-row" data-act="privacy"><span>隐私政策</span></button>
      <button class="text-row" data-act="credits"><span>图片来源</span></button>
      <button class="text-row" data-act="wipe"><span>清除本机试玩进度</span></button>
      <p class="muted">试玩 0.1 · 正式版引擎 Unity 2022 LTS</p>`;
  }

  private bootMarkup(): string {
    return `<main class="splash"><svg class="splash-mark" viewBox="0 0 84 120" aria-hidden="true"><path d="M42 8 L62 112 H22 Z" fill="none" stroke="#d7a441" stroke-width="3"/><path d="M34 40 H50 M30 68 H54 M26 94 H58" stroke="#efe6d6" stroke-width="2"/><circle cx="42" cy="14" r="4" fill="#f3ecdf"/></svg><h1>爬塔：世界之巅</h1><div class="bar${this.bootBar ? " show" : ""}" aria-hidden="${this.bootBar ? "false" : "true"}"><span></span></div></main>`;
  }

  private summitMarkup(): string {
    return `<section class="summit"><svg class="tower-rise" viewBox="0 0 120 280" aria-hidden="true"><path d="M60 8 L78 270 H42 Z" fill="none" stroke="#d7a441" stroke-width="3"/><path d="M48 70 H72 M44 130 H76 M40 190 H80" stroke="#efe6d6" stroke-width="2"/><circle cx="60" cy="16" r="4" fill="#f3ecdf"/></svg><div id="skip-slot"></div></section>`;
  }

  private panoMarkup(): string {
    const pins = hotspots.map((hot) => `<button class="pin" data-act="hotspot" data-id="${hot.hotspot_id}" style="display:none">+</button>`).join("");
    return `<main class="content pano-stage"><canvas class="pano"></canvas><div id="pins">${pins}</div><div class="loading-panel" id="pano-loading"><p class="loading-copy" id="pano-progress">正在展开全景 0%</p><div class="bar"><span id="pano-bar"></span></div></div>${this.coach ? `<p class="banner" id="coach">单指拖动环视</p>` : ""}<p class="attrib">${esc(panoramaMeta.attribution_zh)}</p></main><div id="toast"></div><div id="overlay"></div><footer class="dock wrap"><button data-act="tower" data-id="eiffel">返回</button><button data-act="hotlist">热点</button><button data-act="zoom-out">−</button><button data-act="zoom-in">+</button><button data-act="gyro">${this.save.settings.gyro ? "陀螺仪开" : "陀螺仪关"}</button><button data-act="postcard">明信片</button></footer>`;
  }

  private overlayMarkup(): string {
    if (this.overlay?.name === "settlement" && this.settlement) return this.settlementMarkup();
    if (!this.overlay) return "";
    if (this.overlay.name === "pause") {
      const level = levelById(this.screen.name === "puzzle" ? this.screen.levelId : "");
      return `<div class="backdrop" data-act="resume"><section class="card" data-act="stop"><h2>暂停</h2><p>${esc(level?.objective_zh ?? "")}</p><p class="muted">音乐 ${this.save.settings.music ? "开" : "关"} · 音效 ${this.save.settings.sfx ? "开" : "关"}</p><div class="choices"><button class="solid" data-act="resume">继续</button><button data-act="settings">设置</button></div></section></div>`;
    }
    if (this.overlay.name === "shop") {
      return `<div class="backdrop"><section class="sheet"><h2>商店</h2>
        <div class="sku"><p><strong>去广告</strong><span class="muted">之后不再请求插屏</span></p><button disabled>原型中未接通商店</button></div>
        <div class="sku"><p><strong>齿轮 20</strong></p><button disabled>原型中未接通商店</button></div>
        <div class="sku"><p><strong>齿轮 60</strong></p><button disabled>原型中未接通商店</button></div>
        <button data-act="close">关闭</button></section></div>`;
    }
    if (this.overlay.name === "confirm") {
      const copy = this.overlay.kind === "leave"
        ? ["返回选关？", "这一关要重新开始。", "返回", ""]
        : this.overlay.kind === "restart"
          ? ["重开本关？", "步数会清空。已看过的提示仍会计入星级，齿轮不退还。", "重开", ""]
          : ["打开陀螺仪？", "将跟随手机转动环视。感到不适请关闭。", "打开", "solid"];
      return `<div class="backdrop"><section class="sheet"><h2>${copy[0]}</h2><p>${copy[1]}</p><div class="row"><button class="quiet" data-act="close">取消</button><button class="${copy[3]}" data-act="confirm" data-kind="${this.overlay.kind}">${copy[2]}</button></div></section></div>`;
    }
    if (this.overlay.name === "hotspot") {
      const found = hotspots.find((item) => item.hotspot_id === (this.overlay as { id: string }).id);
      return `<div class="backdrop"><section class="sheet"><p class="muted">${esc(categoryLabel(found?.category ?? ""))}</p><h2>${esc(found?.title_zh ?? "")}</h2><p class="flag">资料未核</p><p>${esc(found?.body_zh ?? "")}</p><button data-act="close">关闭</button></section></div>`;
    }
    if (this.overlay.name === "hotlist") {
      const rows = hotspots.map((hot) => `<button class="sheet-row" data-act="focus-hot" data-id="${hot.hotspot_id}"><span>${esc(hot.title_zh)}</span><span class="muted">${esc(categoryLabel(hot.category))}</span></button>`).join("");
      return `<div class="backdrop"><section class="sheet"><h2>热点</h2>${rows}<button data-act="close">关闭</button></section></div>`;
    }
    if (this.overlay.name === "postcard") {
      return `<div class="backdrop"><section class="sheet"><canvas class="preview" id="postcard-preview"></canvas><div class="choices"><button class="${this.frame === "frame_brass" ? "solid" : "quiet"}" data-act="frame" data-id="frame_brass">黄铜</button><button class="${this.frame === "frame_white" ? "solid" : "quiet"}" data-act="frame" data-id="frame_white">白卡</button></div><input id="caption" type="text" maxlength="24" placeholder="埃菲尔铁塔塔冠" autocomplete="off"><p class="muted">署名会留在画面上</p><div class="row"><button data-act="close">返回</button><button class="solid" data-act="save-card">保存</button><button data-act="share-card">分享</button></div></section></div>`;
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
    else if (act === "settings") this.openSettings();
    else if (act === "credits") this.go({ name: "credits" });
    else if (act === "levels") this.go({ name: "levels", towerId: "eiffel" });
    else if (act === "play") {
      this.coachMap = false;
      this.startLevel(id || "eiffel_01");
    }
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
    if (screen.name === "credits") {
      this.screen = { name: "settings" };
      this.overlay = null;
      this.render();
      return;
    }
    if (screen.name === "settings" && this.overlayReturn) {
      const ret = this.overlayReturn;
      this.overlayReturn = null;
      this.screen = ret.screen;
      this.overlay = ret.overlay;
      this.render();
      return;
    }
    if (screen.name === "levels" || screen.name === "settings" || screen.name === "collection") this.go({ name: "map" });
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
    let drag: { id: number; x: number; y: number; sx: number; sy: number; tile: SVGGraphicsElement | null; cell: Element | null; piece: SVGGraphicsElement | null; view: Element | null } | null = null;
    const nearest = (selector: string, x: number, y: number, limit = 48) => {
      let best: Element | null = null;
      let score = limit;
      svg.querySelectorAll(selector).forEach((element) => {
        const rect = element.getBoundingClientRect();
        const distance = Math.hypot(x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2));
        if (distance < score) {
          score = distance;
          best = element;
        }
      });
      return { element: best, score: best ? score : Number.POSITIVE_INFINITY };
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
      const here = point(event);
      const tileHit = nearest("[data-tile]", event.clientX, event.clientY);
      const cellHit = nearest("[data-cell]", event.clientX, event.clientY, 42);
      const pieceHit = nearest("[data-piece]", event.clientX, event.clientY);
      const viewHit = nearest("[data-view]", event.clientX, event.clientY, 64);
      const pick = [tileHit, cellHit, pieceHit, viewHit].reduce((best, hit) => hit.score < best.score ? hit : best);
      drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        sx: here.x,
        sy: here.y,
        tile: pick === tileHit ? tileHit.element as SVGGraphicsElement | null : null,
        cell: pick === cellHit ? cellHit.element : null,
        piece: pick === pieceHit ? pieceHit.element as SVGGraphicsElement | null : null,
        view: pick === viewHit ? viewHit.element : null,
      };
      svg.setPointerCapture(event.pointerId);
      this.dragging = true;
    });
    svg.addEventListener("pointermove", (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) return;
      const here = point(event);
      const target = drag.tile ?? drag.piece;
      if (!target) return;
      const base = target.getAttribute("data-base") ?? target.getAttribute("transform") ?? "";
      if (!target.getAttribute("data-base")) target.setAttribute("data-base", base);
      target.setAttribute("transform", `translate(${here.x - drag.sx} ${here.y - drag.sy}) ${base}`);
    });
    svg.addEventListener("pointerup", (event) => {
      if (!drag || drag.id !== event.pointerId || !this.puzzle) return;
      const token = drag;
      drag = null;
      this.dragging = false;
      const moved = Math.hypot(event.clientX - token.x, event.clientY - token.y) >= 8;
      let result = { counted: false, sprung: false, toast: null as string | null, stageCleared: false, levelCleared: false };
      if (moved && token.tile) {
        const slot = nearest("[data-slot]", event.clientX, event.clientY, 64).element as HTMLElement | null;
        if (slot) result = placeTile(level, this.puzzle, token.tile.dataset.mech ?? "", token.tile.dataset.tile ?? "", Number(slot.dataset.slot));
      } else if (!moved && token.tile) {
        result = rotateTile(level, this.puzzle, token.tile.dataset.mech ?? "", token.tile.dataset.tile ?? "");
      } else if (!moved && token.cell) {
        const cell = token.cell as HTMLElement;
        result = moveMaze(level, this.puzzle, cell.dataset.mech ?? "", Number(cell.dataset.cell));
      } else if (moved && token.piece) {
        const here = point(event);
        result = setDepth(level, this.puzzle, token.piece.dataset.mech ?? "", token.piece.dataset.piece ?? "", here.x > 0.85 ? 1 : 0);
      } else if (!moved && token.view) {
        toggleView(level, this.puzzle, (token.view as HTMLElement).dataset.mech ?? "");
        this.render();
        return;
      }
      if (result.counted || result.toast) this.afterAction(level, result);
      else this.render();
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

function mechanismSpan(mechanism: Mechanism): { minC: number; minR: number; maxC: number; maxR: number } {
  if (mechanism.template === "assembly") {
    const params = mechanism.params as AssemblyParams;
    return { minC: 0, minR: 0, maxC: Math.max(params.cols - 1, params.tiles.length - 1), maxR: params.rows + 0.95 };
  }
  if (mechanism.template === "maze") {
    const params = mechanism.params as MazeParams;
    return { minC: 0, minR: 0, maxC: params.cols - 1, maxR: params.rows - 1 };
  }
  const count = (mechanism.params as ViewpointParams).pieces.length;
  return { minC: -0.2, minR: -0.9, maxC: 1.9, maxR: count + 0.67 };
}

function tileMark(motif: TileMotif): string {
  if (motif === "nw") return `<path class="mark" d="M-0.18 0.18 H0.18 V0.04 H-0.04 V-0.18 H-0.18 Z"/>`;
  if (motif === "ne") return `<path class="mark" d="M-0.18 0.18 H0.18 V-0.18 H0.04 V0.04 H-0.18 Z"/>`;
  if (motif === "sw") return `<path class="mark" d="M-0.18 -0.18 H-0.04 V0.18 H0.18 V0.04 H-0.18 Z"/>`;
  if (motif === "se") return `<path class="mark" d="M0.04 -0.18 H0.18 V0.18 H-0.18 V0.04 H0.04 Z"/>`;
  if (motif === "bar") return `<rect class="mark" x="-0.2" y="-0.07" width="0.4" height="0.14" rx="0.03"/>`;
  if (motif === "key") return `<rect class="mark" x="-0.2" y="-0.08" width="0.26" height="0.16" rx="0.03"/><circle class="mark" cx="0.16" cy="0" r="0.08"/>`;
  return `<circle class="mark" cx="0" cy="-0.02" r="0.1"/><rect class="mark" x="-0.04" y="-0.02" width="0.08" height="0.2"/>`;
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
  return `<svg class="card-art" viewBox="0 0 320 180"><rect width="320" height="180" rx="20" fill="#1c212b"/><path d="M160 20 L190 160 H130 Z" fill="none" stroke="${hue}" stroke-width="3"/><text x="20" y="28" fill="#efe6d6" font-size="14">试玩明信片</text></svg>`;
}

function gearIcon(): string {
  return `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="#d7a441" d="M6.6 1.2h2.8l.3 1.6a5.4 5.4 0 0 1 1.4.8l1.6-.6 1.4 2.4-1.3 1.1a5.4 5.4 0 0 1 0 1.6l1.3 1.1-1.4 2.4-1.6-.6a5.4 5.4 0 0 1-1.4.8l-.3 1.6H6.6l-.3-1.6a5.4 5.4 0 0 1-1.4-.8l-1.6.6L1.9 10l1.3-1.1a5.4 5.4 0 0 1 0-1.6L1.9 6.2 3.3 3.8l1.6.6a5.4 5.4 0 0 1 1.4-.8Zm1.4 4.2a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2Z"/></svg>`;
}

function fragDots(count: number): string {
  return `<span class="frag-dots" aria-hidden="true">${Array.from({ length: 8 }, (_, index) => `<i class="${index < count ? "on" : ""}"></i>`).join("")}</span>`;
}

function lockedTowerSlots(ids: string[]): string {
  return ids.map((id) => {
    const tower = towers.find((item) => item.tower_id === id);
    if (!tower) return "";
    return `<article class="text-row is-locked"><span><strong>${esc(tower.display_name_zh)}</strong><span class="muted">登顶后开放</span></span></article>`;
  }).join("");
}

function categoryLabel(category: string): string {
  if (category === "structure") return "建筑结构";
  if (category === "city_landmark") return "城市地标";
  if (category === "history") return "历史";
  if (category === "photo_angle") return "拍摄角度";
  return category;
}

function skyline(): string {
  return `<div class="skyline" aria-hidden="true"><svg viewBox="0 0 390 148">
    <defs>
      <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#3a4a5c" stop-opacity="0.9"/>
        <stop offset="1" stop-color="#10141c" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect width="390" height="148" fill="url(#dusk)"/>
    <g fill="none" stroke="#d7a441" stroke-width="1.6" opacity="0.9">
      <path d="M118 132 L132 18 L146 132"/>
      <path d="M124 70 H140 M122 96 H142 M120 118 H144"/>
      <circle cx="132" cy="16" r="3" fill="#f3ecdf" stroke="none"/>
    </g>
    <g fill="none" stroke="#e39a62" stroke-width="1.6" opacity="0.88">
      <path d="M214 132 L222 78 H248 L256 132"/>
      <path d="M235 78 V22"/>
      <path d="M226 96 H244 M224 112 H246"/>
      <circle cx="235" cy="18" r="3" fill="#f0d48a" stroke="none"/>
    </g>
    <g fill="none" stroke="#efe6d6" stroke-width="1.6" opacity="0.78">
      <path d="M292 132 L312 42 L318 44 L304 132"/>
      <path d="M298 88 H312 M296 108 H314"/>
    </g>
    <path d="M0 132 H390" stroke="#d7a441" stroke-opacity="0.28"/>
  </svg></div>`;
}
