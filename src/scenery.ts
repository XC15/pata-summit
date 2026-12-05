type Box = { x: number; y: number; w: number; h: number };

const places: Record<string, string> = {
  "eiffel_01:1": "塔基拱门",
  "eiffel_02:1": "铆钉工作台",
  "eiffel_03:1": "一层铁骨",
  "eiffel_03:2": "第一串灯",
  "eiffel_04:1": "脚手架上的一跨",
  "eiffel_05:1": "斜杆后面的正梁",
  "eiffel_06:1": "第一道闸",
  "eiffel_06:2": "第二道灯",
  "eiffel_06:3": "第三道铆钉",
  "eiffel_07:1": "灯带铁骨",
  "eiffel_07:2": "由下往上点亮",
  "eiffel_08:1": "塔冠接头",
  "eiffel_08:2": "四盏冠灯",
  "eiffel_08:3": "主铆钉",
};

const skies: Record<string, [string, string, string]> = {
  eiffel_01: ["#6d88a4", "#243246", "#141910"],
  eiffel_02: ["#3a2c22", "#241910", "#120e0c"],
  eiffel_03: ["#6a4a58", "#2a2230", "#14161c"],
  eiffel_04: ["#5d7388", "#2a3340", "#17140f"],
  eiffel_05: ["#4d6d8c", "#24344a", "#2a221c"],
  eiffel_06: ["#1c2838", "#141820", "#101318"],
  eiffel_07: ["#1a2230", "#141820", "#1a140f"],
  eiffel_08: ["#101826", "#10141c", "#1c140e"],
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

function skyline(box: Box): string {
  const base = box.y + box.h * 0.74;
  let path = `M${box.x} ${box.y + box.h} V${base}`;
  const count = 11;
  const step = box.w / count;
  for (let i = 0; i < count; i += 1) {
    const x = box.x + i * step;
    const rise = 0.12 + ((i * 5) % 4) * 0.07;
    path += ` V${base - rise} h${step * 0.62} V${base} h${step * 0.38}`;
  }
  path += ` V${box.y + box.h} Z`;
  const windows = Array.from({ length: count }, (_, i) => {
    if (i % 2 === 1) return "";
    const x = box.x + i * step;
    const rise = 0.12 + ((i * 5) % 4) * 0.07;
    return `<rect class="window" x="${x + step * 0.22}" y="${base - rise + 0.05}" width="${step * 0.16}" height="0.05"/>`;
  }).join("");
  return `<path class="skyline" d="${path}"/>${windows}`;
}

function river(box: Box): string {
  const y = box.y + box.h * 0.78;
  const h = box.y + box.h - y;
  return `<rect class="water" x="${box.x}" y="${y}" width="${box.w}" height="${h}"/>
    <path class="ripple" d="M${box.x} ${y + h * 0.28} Q${box.x + box.w * 0.25} ${y + h * 0.12} ${box.x + box.w * 0.5} ${y + h * 0.3} T${box.x + box.w} ${y + h * 0.22}"/>
    <path class="ripple" d="M${box.x} ${y + h * 0.62} Q${box.x + box.w * 0.3} ${y + h * 0.48} ${box.x + box.w * 0.62} ${y + h * 0.66} T${box.x + box.w} ${y + h * 0.55}"/>`;
}

function towerAbove(box: Box, play: Box): string {
  const mid = box.x + box.w / 2;
  const top = box.y + 0.68;
  const base = Math.min(play.y - 0.12, top + box.h * 0.28);
  if (base - top < 0.45) return "";
  const halfTop = box.w * 0.04;
  const halfBot = Math.min(box.w * 0.22, (base - top) * 0.62);
  const widthAt = (y: number) => halfTop + (halfBot - halfTop) * ((y - top) / (base - top));
  const y1 = top + (base - top) * 0.42;
  const y2 = top + (base - top) * 0.74;
  const chord = (y: number) => `M${mid - widthAt(y)} ${y} H${mid + widthAt(y)}`;
  return `<path class="tower-fill" d="M${mid - halfTop} ${top} L${mid - halfBot} ${base} H${mid + halfBot} L${mid + halfTop} ${top} Z"/>
    <path class="lattice" d="M${mid - halfTop} ${top} L${mid - halfBot} ${base} M${mid + halfTop} ${top} L${mid + halfBot} ${base} ${chord(y1)} ${chord(y2)} M${mid - widthAt(y1)} ${y1} L${mid + widthAt(y2)} ${y2} M${mid + widthAt(y1)} ${y1} L${mid - widthAt(y2)} ${y2}"/>
    <circle class="beacon" cx="${mid}" cy="${top - 0.08}" r="0.055"/>`;
}

function deck(box: Box, play: Box): string {
  const y = play.y + play.h + 0.1;
  const x = box.x + box.w * 0.06;
  const w = box.w * 0.88;
  return `<rect class="deck" x="${x}" y="${y}" width="${w}" height="0.16" rx="0.02"/>
    <path class="railing" d="M${x} ${y} H${x + w}"/>
    <path class="post" d="M${x + w * 0.08} ${y + 0.16} V${y + 0.46} M${x + w * 0.92} ${y + 0.16} V${y + 0.46}"/>`;
}

function quay(box: Box): string {
  const y = box.y + box.h * 0.74;
  return `<rect class="quay" x="${box.x}" y="${y - 0.08}" width="${box.w}" height="0.12"/>`;
}

function stars(box: Box, play: Box): string {
  const spots = [[0.08, 0.08], [0.2, 0.16], [0.78, 0.07], [0.9, 0.18], [0.62, 0.14], [0.33, 0.05], [0.48, 0.12], [0.15, 0.28]];
  return spots.map(([tx, ty]) => {
    const cx = box.x + box.w * tx;
    const cy = box.y + (play.y - box.y) * ty;
    if (cy > play.y - 0.05) return "";
    return `<circle class="star" cx="${cx}" cy="${cy}" r="${tx > 0.5 ? 0.035 : 0.025}"/>`;
  }).join("");
}

function festoon(box: Box, y: number): string {
  const bulbs = [0.12, 0.28, 0.44, 0.6, 0.76, 0.9].map((t) => `<circle class="festoon" cx="${box.x + box.w * t}" cy="${y + (t * 10 % 2) * 0.04}" r="0.055"/>`).join("");
  return `<path class="wire" d="M${box.x + box.w * 0.06} ${y} H${box.x + box.w * 0.94}"/>${bulbs}`;
}

function workshop(box: Box, play: Box): string {
  const planks = [0.16, 0.28, 0.4, 0.52, 0.64, 0.76, 0.88].map((t) => `<path class="timber" d="M${box.x} ${box.y + box.h * t} H${box.x + box.w}"/>`).join("");
  const cx = play.x + play.w / 2;
  const cy = play.y - 0.15;
  return `${planks}
    <ellipse class="worklight" cx="${play.x + play.w / 2}" cy="${play.y + play.h / 2}" rx="${play.w * 0.72}" ry="${play.h * 0.78}"/>
    <path class="hook" d="M${cx} ${box.y + 0.55} V${cy}"/>
    <circle class="spare" cx="${cx}" cy="${cy}" r="0.08"/>
    <rect class="bench" x="${box.x + box.w * 0.08}" y="${play.y + play.h + 0.18}" width="${box.w * 0.84}" height="0.2" rx="0.04"/>`;
}

function scaffold(box: Box, play: Box): string {
  const left = box.x + 0.16;
  const right = box.x + box.w - 0.16;
  const top = box.y + 0.2;
  const bot = box.y + box.h * 0.72;
  const above = play.y - 0.12;
  const below = play.y + play.h + 0.28;
  return `<path class="pole" d="M${left} ${top} V${bot}"/><path class="pole" d="M${right} ${top} V${bot}"/>
    <path class="plank" d="M${left} ${above} H${right}"/>
    <path class="plank" d="M${left} ${below} H${right}"/>
    <path class="rope" d="M${left} ${top + 0.2} Q${box.x + box.w / 2} ${top + 0.55} ${right} ${top + 0.15}"/>`;
}

function crossBracing(play: Box): string {
  const x = play.x;
  const y = play.y;
  const r = play.x + play.w;
  const b = play.y + play.h;
  return `<path class="decoy" d="M${x} ${y} L${r} ${b} M${r} ${y} L${x} ${b}"/>`;
}

function spireScene(box: Box, play: Box): string {
  const mid = play.x + play.w / 2;
  const tip = play.y + play.h * 0.2;
  const foot = box.y + box.h * 0.78;
  const half = Math.min(box.w * 0.32, Math.max(0.8, (foot - tip) * 0.28));
  return `<path class="tower-fill" d="M${mid} ${tip} L${mid + half} ${foot} H${mid - half} Z"/>
    <path class="lattice" d="M${mid} ${tip} L${mid - half} ${foot} M${mid} ${tip} L${mid + half} ${foot}"/>
    <path class="lattice" d="M${mid - half * 0.45} ${(tip + foot) / 2} H${mid + half * 0.45}"/>
    <path class="lattice" d="M${mid - half * 0.72} ${foot - (foot - tip) * 0.22} H${mid + half * 0.72}"/>
    <circle class="beacon" cx="${mid}" cy="${tip - 0.12}" r="0.08"/>
    ${stars(box, play)}`;
}

function sceneClass(levelId: string): string {
  if (levelId === "eiffel_02") return "scene-shop";
  if (levelId === "eiffel_04") return "scene-scaffold";
  if (levelId === "eiffel_08" || levelId === "eiffel_06" || levelId === "eiffel_07") return "scene-night";
  return "scene-dusk";
}

function layers(levelId: string, stage: number, box: Box, play: Box): string {
  if ((levelId === "eiffel_06" || levelId === "eiffel_08") && stage === 3) return `${spireScene(box, play)}${quay(box)}${river(box)}`;
  if (levelId === "eiffel_02") return workshop(box, play);
  const outdoor = `${skyline(box)}${quay(box)}${river(box)}${towerAbove(box, play)}${deck(box, play)}`;
  if (levelId === "eiffel_01") return outdoor;
  if (levelId === "eiffel_03" && stage === 1) return outdoor;
  if (levelId === "eiffel_03") return `${outdoor}${festoon(box, play.y - 0.28)}`;
  if (levelId === "eiffel_04") return `${skyline(box)}${quay(box)}${river(box)}${scaffold(box, play)}${deck(box, play)}`;
  if (levelId === "eiffel_05") return `${outdoor}${crossBracing(play)}`;
  if (levelId === "eiffel_06" && stage === 2) return `${stars(box, play)}${outdoor}${festoon(box, play.y - 0.28)}`;
  if (levelId === "eiffel_07") return `${stars(box, play)}${outdoor}<rect class="band" x="${box.x + 0.18}" y="${play.y}" width="0.1" height="${play.h}"/>`;
  if (levelId === "eiffel_08" && stage === 2) return `${stars(box, play)}${outdoor}${festoon(box, play.y - 0.28)}`;
  if (levelId === "eiffel_08") return `${stars(box, play)}${outdoor}`;
  return `${stars(box, play)}${outdoor}`;
}

export function scenery(levelId: string, stage: number, box: Box, play: Box): string {
  const [a, b, c] = skies[levelId] ?? ["#1c2430", "#18202a", "#12161c"];
  const id = `sky-${levelId}-${stage}`;
  const label = places[`${levelId}:${stage}`] ?? "";
  const plaqueW = Math.max(1.35, label.length * 0.2 + 0.36);
  return `<g class="scenery ${sceneClass(levelId)}" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="0.55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>
    <rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="url(#${id})"/>
    ${layers(levelId, stage, box, play)}
    <rect class="plaque" x="${box.x + 0.16}" y="${box.y + 0.14}" width="${plaqueW}" height="0.38" rx="0.08"/>
    <text class="place" x="${box.x + 0.32}" y="${box.y + 0.4}">${label}</text>
  </g>`;
}
