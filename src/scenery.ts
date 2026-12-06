type Box = { x: number; y: number; w: number; h: number };
type Pt = [number, number];

const places: Record<string, string> = {
  "eiffel_01:1": "塔基拼图",
  "eiffel_02:1": "转正的铁骨",
  "eiffel_03:1": "拱门碎片",
  "eiffel_03:2": "打开的通道",
  "eiffel_04:1": "脚手架通道",
  "eiffel_05:1": "侧面的层",
  "eiffel_06:1": "第一道踏板",
  "eiffel_06:2": "第二道通道",
  "eiffel_06:3": "侧面主梁",
  "eiffel_07:1": "踏板",
  "eiffel_07:2": "带空板的通道",
  "eiffel_08:1": "冠架",
  "eiffel_08:2": "最后的通道",
  "eiffel_08:3": "侧面冠梁",
};

type Mood = "dusk" | "day" | "night" | "shop";

function moodOf(levelId: string): Mood {
  if (levelId === "eiffel_02") return "shop";
  if (levelId === "eiffel_04") return "day";
  if (levelId === "eiffel_06" || levelId === "eiffel_07" || levelId === "eiffel_08") return "night";
  return "dusk";
}

const skies: Record<Mood, [string, string, string]> = {
  dusk: ["#35577c", "#e08a62", "#f6c98a"],
  day: ["#6f93b4", "#c5d5e4", "#e7d3bc"],
  night: ["#070d18", "#15243a", "#24344c"],
  shop: ["#4a3428", "#3a281e", "#241810"],
};

export function girderPoints(x1: number, y1: number, x2: number, y2: number, width = 0.16): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (width / 2);
  const ny = (dx / len) * (width / 2);
  return `${x1 + nx},${y1 + ny} ${x2 + nx},${y2 + ny} ${x2 - nx},${y2 - ny} ${x1 - nx},${y1 - ny}`;
}

export function hexPoints(cx: number, cy: number, radius = 0.14): string {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = (Math.PI / 3) * index - Math.PI / 6;
    return `${cx + Math.cos(angle) * radius},${cy + Math.sin(angle) * radius}`;
  }).join(" ");
}

function clouds(box: Box): string {
  const puffs = [
    [0.16, 0.08, 0.42, 0.11],
    [0.28, 0.11, 0.3, 0.08],
    [0.72, 0.07, 0.5, 0.12],
    [0.84, 0.12, 0.28, 0.08],
  ];
  return puffs.map(([tx, ty, rx, ry]) => {
    const cx = box.x + box.w * tx;
    const cy = box.y + box.h * ty;
    return `<ellipse class="cloud" cx="${cx}" cy="${cy}" rx="${box.w * rx * 0.28}" ry="${ry}"/>
      <ellipse class="cloud" cx="${cx + rx * 0.35}" cy="${cy + 0.03}" rx="${box.w * rx * 0.18}" ry="${ry * 0.75}"/>`;
  }).join("");
}

function stars(box: Box, play: Box): string {
  const spots = [0.08, 0.14, 0.22, 0.31, 0.4, 0.63, 0.74, 0.83, 0.92, 0.18, 0.57, 0.88];
  return spots.map((tx, index) => {
    const cx = box.x + box.w * tx;
    const cy = box.y + box.h * (0.04 + (index % 5) * 0.025);
    if (cy > play.y - 0.2) return "";
    const r = index % 3 === 0 ? 0.035 : 0.02;
    return `<circle class="star" cx="${cx}" cy="${cy}" r="${r}"/>`;
  }).join("");
}

function skyline(box: Box, foot: number): string {
  const specs: Array<[number, number, number, "flat" | "mansard" | "spire" | "dome"]> = [
    [0.0, 0.12, 0.55, "flat"],
    [0.11, 0.08, 0.95, "spire"],
    [0.18, 0.14, 0.7, "mansard"],
    [0.31, 0.1, 0.72, "mansard"],
    [0.4, 0.11, 0.4, "flat"],
    [0.52, 0.1, 0.5, "flat"],
    [0.62, 0.1, 0.66, "mansard"],
    [0.68, 0.14, 1.05, "spire"],
    [0.8, 0.12, 0.72, "flat"],
    [0.9, 0.1, 0.5, "mansard"],
  ];
  return specs.map(([t, wFrac, h, roof], index) => {
    const x = box.x + box.w * t;
    const w = box.w * wFrac;
    const y = foot - h;
    const windows = [0.22, 0.5, 0.74].map((fx, row) => {
      if (h < 0.55 && row > 0) return "";
      return `<rect class="window" x="${x + w * fx}" y="${y + 0.16 + row * 0.22}" width="${Math.min(0.06, w * 0.16)}" height="0.08" rx="0.015"/>`;
    }).join("");
    let cap = "";
    if (roof === "mansard") cap = `<path class="roof" d="M${x - 0.02} ${y} L${x + w * 0.5} ${y - 0.16} L${x + w + 0.02} ${y} Z"/>`;
    if (roof === "spire") cap = `<path class="roof" d="M${x + w * 0.35} ${y} L${x + w * 0.5} ${y - 0.42} L${x + w * 0.65} ${y} Z"/>`;
    if (roof === "dome") cap = `<ellipse class="dome" cx="${x + w / 2}" cy="${y}" rx="${w * 0.38}" ry="0.22"/>`;
    const fill = index % 2 === 0 ? "bldg-a" : "bldg-b";
    return `<g class="${fill}"><rect x="${x}" y="${y}" width="${w}" height="${h + 0.08}"/>${cap}${windows}</g>`;
  }).join("");
}

function river(box: Box, foot: number, id: string): string {
  const y = foot + 0.02;
  const h = box.y + box.h - y;
  if (h < 0.2) return "";
  const streaks = [0.12, 0.22, 0.7, 0.82].map((t) => `<rect class="reflection" x="${box.x + box.w * t}" y="${y + h * 0.18}" width="0.035" height="${h * 0.35}" rx="0.015"/>`).join("");
  return `<rect x="${box.x}" y="${y}" width="${box.w}" height="${h}" fill="url(#${id})"/>
    <path class="wave" d="M${box.x} ${y + h * 0.35} Q${box.x + box.w * 0.25} ${y + h * 0.18} ${box.x + box.w * 0.5} ${y + h * 0.38} T${box.x + box.w} ${y + h * 0.28}"/>
    <path class="wave" d="M${box.x} ${y + h * 0.68} Q${box.x + box.w * 0.3} ${y + h * 0.52} ${box.x + box.w * 0.6} ${y + h * 0.72} T${box.x + box.w} ${y + h * 0.58}"/>
    ${streaks}`;
}

function boat(box: Box, foot: number): string {
  const y = foot + 0.22;
  const x = box.x + box.w * 0.08;
  if (y > box.y + box.h - 0.28) return "";
  return `<path class="hull" d="M${x} ${y} L${x + 0.72} ${y} L${x + 0.6} ${y + 0.16} H${x + 0.12} Z"/>
    <rect class="cabin" x="${x + 0.22}" y="${y - 0.14}" width="0.28" height="0.14" rx="0.02"/>
    <rect class="window" x="${x + 0.28}" y="${y - 0.1}" width="0.07" height="0.05"/>`;
}

function towerGeometry(box: Box, play: Box): { d: string; edge: Pt[]; cx: number; top: number; foot: number; decks: number[] } {
  const cx = box.x + box.w / 2;
  const top = box.y + 0.16;
  const foot = Math.min(box.y + box.h * 0.78, box.y + box.h - 0.7);
  const height = Math.max(1.4, foot - top);
  const yAt = (t: number) => top + height * t;
  const half = (t: number) => Math.min(box.w * 0.46, height * (0.012 + Math.pow(t, 1.18) * 0.42));
  const stageTop = Math.min(0.62, Math.max(0.22, (play.y - top) / height));
  const lip = Math.min(0.14, box.w * 0.035);
  const marks = [0.08 * stageTop, 0.42 * stageTop, 0.82 * stageTop, Math.min(0.96, stageTop + (1 - stageTop) * 0.12)];
  const rights: Pt[] = [];
  const push = (t: number, extra = 0) => rights.push([cx + half(t) + extra, yAt(t)]);
  push(0);
  push(marks[0], lip * 0.2);
  push(marks[0] + 0.012, lip);
  push(marks[0] + 0.04, lip);
  push(marks[0] + 0.055, 0);
  push(marks[1], 0);
  push(marks[1] + 0.01, lip * 1.2);
  push(marks[1] + 0.045, lip * 1.2);
  push(marks[1] + 0.06, 0);
  push(marks[2], 0);
  push(marks[2] + 0.012, lip * 1.45);
  push(marks[2] + 0.05, lip * 1.45);
  push(marks[2] + 0.065, 0);
  push(marks[3], 0);
  push(marks[3] + 0.02, lip * 1.1);
  push(marks[3] + 0.055, lip * 1.1);
  push(marks[3] + 0.07, 0);
  push(1, 0);
  const forward = rights.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(3)} ${y.toFixed(3)}`).join(" ");
  const back = [...rights].reverse().map(([x, y]) => `L${(cx - (x - cx)).toFixed(3)} ${y.toFixed(3)}`).join(" ");
  const archHalf = half(1) * 0.58;
  const archTop = yAt(marks[3] + 0.04);
  const arch = `M${(cx - archHalf).toFixed(3)} ${foot.toFixed(3)} C${(cx - archHalf).toFixed(3)} ${(archTop + (foot - archTop) * 0.2).toFixed(3)} ${(cx - archHalf * 0.2).toFixed(3)} ${archTop.toFixed(3)} ${cx.toFixed(3)} ${(archTop - 0.02).toFixed(3)} C${(cx + archHalf * 0.2).toFixed(3)} ${archTop.toFixed(3)} ${(cx + archHalf).toFixed(3)} ${(archTop + (foot - archTop) * 0.2).toFixed(3)} ${(cx + archHalf).toFixed(3)} ${foot.toFixed(3)} Z`;
  const edge = rights.concat([...rights].reverse().map(([x, y]) => [cx - (x - cx), y] as Pt));
  return { d: `${forward} ${back} Z ${arch}`, edge, cx, top, foot, decks: marks.map(yAt) };
}

function lattice(geo: { edge: Pt[]; cx: number; decks: number[] }, play: Box): string {
  const lines: string[] = [];
  const levels = geo.decks;
  for (let i = 0; i < levels.length - 1; i += 1) {
    const y1 = levels[i];
    const y2 = levels[i + 1];
    const span = geo.edge.filter(([, y]) => y >= Math.min(y1, y2) - 0.02 && y <= Math.max(y1, y2) + 0.02 && y < play.y - 0.05);
    if (span.length < 2) continue;
    const left = Math.min(...span.map(([x]) => x));
    const right = Math.max(...span.map(([x]) => x));
    if (right - left < 0.2) continue;
    lines.push(`M${left} ${y2} L${right} ${y1} M${left} ${y1} L${right} ${y2} M${left} ${(y1 + y2) / 2} H${right}`);
  }
  return lines.length ? `<path class="lattice-iron" d="${lines.join(" ")}"/>` : "";
}

function bulbsAlong(geo: { edge: Pt[]; top: number }, play: Box, lit: boolean): string {
  if (!lit) return "";
  return geo.edge.filter(([x, y], index) => index % 3 === 0 && y < play.y - 0.08 && y > geo.top + 0.05 && Math.abs(x - (geo.edge[0]?.[0] ?? x)) > 0.02).map(([x, y]) => `<circle class="festoon" cx="${x}" cy="${y}" r="0.045"/>`).join("");
}

function lampPosts(box: Box, foot: number): string {
  return [0.06, 0.94].map((t) => {
    const x = box.x + box.w * t;
    return `<path class="post" d="M${x} ${foot} V${foot - 0.42}"/><circle class="beacon" cx="${x}" cy="${foot - 0.46}" r="0.045"/>`;
  }).join("");
}

function scaffold(box: Box, play: Box, foot: number): string {
  const left = box.x + 0.08;
  const right = box.x + box.w - 0.08;
  const inset = 0.22;
  const top = box.y + 0.12;
  const poles = [left, left + inset, right - inset, right].map((x) => `<rect class="pole-fill" x="${x}" y="${top}" width="0.07" height="${foot - top}" rx="0.03"/>`).join("");
  const y1 = Math.min(play.y - 0.16, top + 0.7);
  const y2 = Math.max(play.y + play.h + 0.16, foot - 0.55);
  const boards = [y1, y2].map((y) => `<rect class="plank-fill" x="${left}" y="${y}" width="${right - left}" height="0.09" rx="0.03"/>`).join("");
  const crosses = `<path class="rope" d="M${left + 0.07} ${top + 0.15} L${left + inset} ${y1} M${left + inset} ${top + 0.15} L${left + 0.07} ${y1} M${right - inset} ${top + 0.15} L${right} ${y1} M${right} ${top + 0.15} L${right - inset} ${y1}"/>`;
  const bucket = `<rect class="bucket" x="${right - 0.34}" y="${y1 + 0.12}" width="0.16" height="0.14" rx="0.02"/>`;
  return `${poles}${boards}${crosses}${bucket}`;
}

function outdoors(levelId: string, stage: number, box: Box, play: Box, mood: Mood, gid: string): string {
  const geo = towerGeometry(box, play);
  const night = mood === "night";
  const lit = night || (levelId === "eiffel_03" && stage === 2) || (levelId === "eiffel_08" && stage >= 2);
  const sun = mood === "night"
    ? `<circle class="moon" cx="${box.x + box.w * 0.8}" cy="${box.y + box.h * 0.11}" r="0.14"/>`
    : `<circle class="sun-halo" cx="${box.x + box.w * 0.8}" cy="${box.y + box.h * 0.2}" r="0.42"/><circle class="sun" cx="${box.x + box.w * 0.8}" cy="${box.y + box.h * 0.2}" r="0.16"/>`;
  return `${mood === "night" ? stars(box, play) : clouds(box)}
    ${sun}
    ${skyline(box, geo.foot)}
    <path class="tower-body" d="${geo.d}" fill="url(#${gid}-iron)" fill-rule="evenodd"/>
    ${lattice(geo, play)}
    <path class="rail" d="${geo.decks.map((y) => {
      const half = Math.min(box.w * 0.2, (y - geo.top) * 0.35 + 0.15);
      return `M${geo.cx - half} ${y} H${geo.cx + half}`;
    }).join(" ")}"/>
    <rect class="quay" x="${box.x}" y="${geo.foot - 0.06}" width="${box.w}" height="0.14"/>
    ${river(box, geo.foot, `${gid}-water`)}
    ${boat(box, geo.foot)}
    ${lampPosts(box, geo.foot)}
    ${levelId === "eiffel_04" ? scaffold(box, play, geo.foot) : ""}
    ${bulbsAlong(geo, play, lit)}
    <circle class="beacon" cx="${geo.cx}" cy="${geo.top - 0.06}" r="0.045"/>`;
}

function workshop(box: Box, play: Box): string {
  const planks = Array.from({ length: 14 }, (_, index) => {
    const x = box.x + (box.w / 14) * index;
    return `<rect class="${index % 2 ? "plank-a" : "plank-b"}" x="${x}" y="${box.y}" width="${box.w / 14 + 0.01}" height="${box.h}"/>`;
  }).join("");
  const winX = box.x + 0.28;
  const winY = box.y + 0.55;
  const lampX = play.x + play.w / 2;
  const lampY = Math.max(box.y + 0.7, play.y - 0.85);
  const benchY = play.y + play.h + 0.22;
  return `${planks}
    <rect class="window-frame" x="${winX}" y="${winY}" width="1.15" height="0.78" rx="0.04"/>
    <rect x="${winX + 0.06}" y="${winY + 0.06}" width="1.03" height="0.66" fill="#7ea4c4"/>
    <path d="M${winX + 0.57} ${winY + 0.16} L${winX + 0.72} ${winY + 0.62} H${winX + 0.42} Z" fill="#c4845a"/>
    <path class="cord" d="M${lampX} ${box.y} V${lampY}"/>
    <path class="shade" d="M${lampX - 0.22} ${lampY} L${lampX + 0.22} ${lampY} L${lampX + 0.12} ${lampY + 0.16} H${lampX - 0.12} Z"/>
    <circle class="beacon" cx="${lampX}" cy="${lampY + 0.2}" r="0.05"/>
    <rect class="shelf" x="${box.x + box.w - 1.15}" y="${play.y - 0.55}" width="0.9" height="0.08" rx="0.02"/>
    <rect class="jar" x="${box.x + box.w - 1.02}" y="${play.y - 0.78}" width="0.12" height="0.22" rx="0.03"/>
    <rect class="jar jar-b" x="${box.x + box.w - 0.82}" y="${play.y - 0.72}" width="0.14" height="0.16" rx="0.03"/>
    <path class="tool" d="M${box.x + 0.35} ${play.y + play.h + 0.05} l0.08 -0.34 l0.1 0.04 l-0.05 0.3 Z"/>
    <rect class="bench-front" x="${box.x + 0.2}" y="${benchY}" width="${box.w - 0.4}" height="0.28" rx="0.03"/>
    <rect class="bench-top" x="${box.x + 0.16}" y="${benchY - 0.08}" width="${box.w - 0.32}" height="0.1" rx="0.03"/>`;
}

function stagePlate(play: Box, gid: string): string {
  return `<rect class="stage" fill="url(#${gid}-stage)" x="${play.x - 0.08}" y="${play.y - 0.08}" width="${play.w + 0.16}" height="${play.h + 0.16}" rx="0.22"/>`;
}

export function scenery(levelId: string, stage: number, box: Box, play: Box): string {
  const mood = moodOf(levelId);
  const [a, b, c] = skies[mood];
  const gid = `sky-${levelId}-${stage}`;
  const label = places[`${levelId}:${stage}`] ?? "";
  const plaqueW = Math.max(1.35, label.length * 0.2 + 0.36);
  const picture = mood === "shop" ? workshop(box, play) : outdoors(levelId, stage, box, play, mood, gid);
  return `<g class="scenery scene-${mood}" aria-hidden="true">
    <defs>
      <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${a}"/>
        <stop offset="0.55" stop-color="${b}"/>
        <stop offset="1" stop-color="${c}"/>
      </linearGradient>
      <linearGradient id="${gid}-iron" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="${mood === "night" ? "#6a4634" : "#e0a06a"}"/>
        <stop offset="0.45" stop-color="${mood === "night" ? "#8d5a3a" : "#c47a48"}"/>
        <stop offset="1" stop-color="${mood === "night" ? "#3a261c" : "#7a4a30"}"/>
      </linearGradient>
      <linearGradient id="${gid}-water" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${mood === "night" ? "#1a3348" : "#3d7594"}"/>
        <stop offset="1" stop-color="${mood === "night" ? "#0c1a28" : "#1c4a62"}"/>
      </linearGradient>
      <radialGradient id="${gid}-stage" cx="0.5" cy="0.42" r="0.72">
        <stop offset="0" stop-color="#1a2230" stop-opacity="0.9"/>
        <stop offset="1" stop-color="#10141c" stop-opacity="0.62"/>
      </radialGradient>
    </defs>
    <rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="url(#${gid})"/>
    ${picture}
    ${stagePlate(play, gid)}
    <rect class="plaque" x="${box.x + 0.16}" y="${box.y + 0.14}" width="${plaqueW}" height="0.38" rx="0.12"/>
    <text class="place" x="${box.x + 0.32}" y="${box.y + 0.4}">${label}</text>
  </g>`;
}
