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

const skies: Record<string, [string, string]> = {
  eiffel_01: ["#243044", "#141910"],
  eiffel_02: ["#2c241c", "#14120f"],
  eiffel_03: ["#3a2a32", "#151820"],
  eiffel_04: ["#2a3340", "#17140f"],
  eiffel_05: ["#24344a", "#2a221c"],
  eiffel_06: ["#161c28", "#101318"],
  eiffel_07: ["#141822", "#1a140f"],
  eiffel_08: ["#10141c", "#1c140e"],
};

function studs(x1: number, y1: number, x2: number, y2: number, count: number): string {
  let marks = "";
  for (let i = 1; i < count; i += 1) {
    const t = i / count;
    marks += `<circle class="stud" cx="${x1 + (x2 - x1) * t}" cy="${y1 + (y2 - y1) * t}" r="0.035"/>`;
  }
  return marks;
}

function legs(box: Box): string {
  const top = box.y + 0.22;
  const bot = box.y + box.h - 0.16;
  const mid = box.x + box.w / 2;
  const spread = Math.min(box.w * 0.42, box.w / 2 - 0.12);
  const leftTop = mid - 0.1;
  const rightTop = mid + 0.1;
  const leftBot = mid - spread;
  const rightBot = mid + spread;
  const chord = (t: number) => {
    const y = top + (bot - top) * t;
    const left = leftTop + (leftBot - leftTop) * t;
    const right = rightTop + (rightBot - rightTop) * t;
    return `<path class="chord" d="M${left} ${y} H${right}"/>`;
  };
  return `<path class="leg" d="M${leftTop} ${top} L${leftBot} ${bot}"/>
    <path class="leg" d="M${rightTop} ${top} L${rightBot} ${bot}"/>
    ${chord(0.38)}${chord(0.68)}
    ${studs(leftTop, top, leftBot, bot, 5)}
    ${studs(rightTop, top, rightBot, bot, 5)}`;
}

function seine(box: Box): string {
  const y = box.y + box.h - 0.16;
  return `<path class="river" d="M${box.x} ${y} Q${box.x + box.w * 0.28} ${y - 0.16} ${box.x + box.w * 0.55} ${y} T${box.x + box.w} ${y - 0.04}"/>
    <path class="river far" d="M${box.x} ${y + 0.1} Q${box.x + box.w * 0.4} ${y + 0.02} ${box.x + box.w} ${y + 0.08}"/>`;
}

function arch(box: Box): string {
  const y = box.y + box.h * 0.8;
  return `<path class="arch" d="M${box.x + 0.28} ${y - 0.35} Q${box.x + box.w / 2} ${box.y + box.h - 0.05} ${box.x + box.w - 0.28} ${y - 0.35}"/>`;
}

function workshop(box: Box): string {
  const top = box.y + 0.55;
  const benchY = box.y + box.h * 0.84;
  const hooks = [0.22, 0.5, 0.78].map((t) => {
    const x = box.x + box.w * t;
    return `<path class="hook" d="M${x} ${box.y + 0.15} V${top} m-0.08 0 a0.08 0.08 0 1 0 0.16 0"/>`;
  }).join("");
  const tray = [0.18, 0.28, 0.38].map((t, index) => `<circle class="spare" cx="${box.x + box.w * t}" cy="${benchY - 0.16 - (index % 2) * 0.08}" r="0.055"/>`).join("");
  return `${hooks}<rect class="bench" x="${box.x + 0.16}" y="${benchY}" width="${box.w - 0.32}" height="0.16" rx="0.04"/>${tray}`;
}

function scaffold(box: Box): string {
  const left = box.x + 0.12;
  const right = box.x + box.w - 0.12;
  const top = box.y + 0.2;
  const bot = box.y + box.h - 0.12;
  const planks = [0.28, 0.5, 0.72].map((t) => `<path class="plank" d="M${left} ${box.y + box.h * t} H${right}"/>`).join("");
  return `<path class="pole" d="M${left} ${top} V${bot}"/><path class="pole" d="M${right} ${top} V${bot}"/>${planks}
    <path class="rope" d="M${left} ${top + 0.15} Q${box.x + box.w / 2} ${top + 0.45} ${right} ${top + 0.1}"/>`;
}

function crossBracing(): string {
  return `<path class="decoy" d="M0 0 L2 2 M2 0 L0 2 M1 0 V2 M0 1 H2"/>
    ${studs(0, 0, 2, 2, 4)}${studs(2, 0, 0, 2, 4)}`;
}

function bulbString(box: Box, y: number): string {
  const bulbs = [0.15, 0.32, 0.5, 0.68, 0.85].map((t) => `<circle class="festoon" cx="${box.x + box.w * t}" cy="${y}" r="0.055"/>`).join("");
  return `<path class="wire" d="M${box.x + 0.1} ${y} H${box.x + box.w - 0.1}"/>${bulbs}`;
}

function spire(crown: boolean): string {
  const beacon = crown ? `<circle class="beacon" cx="0" cy="-1.05" r="0.09"/>` : "";
  return `<path class="spire" d="M0 -1.22 L0.28 -0.2 H-0.28 Z"/>
    <path class="chord" d="M-0.85 0.62 H0.85"/>
    <path class="chord" d="M-0.55 0.28 H0.55"/>
    ${beacon}`;
}

function stars(box: Box): string {
  const spots = [[0.12, 0.16], [0.8, 0.1], [0.7, 0.28], [0.2, 0.34], [0.88, 0.42]];
  return spots.map(([tx, ty]) => `<circle class="star" cx="${box.x + box.w * tx}" cy="${box.y + box.h * ty}" r="0.03"/>`).join("");
}

function extras(levelId: string, stage: number, box: Box): string {
  if (levelId === "eiffel_01") return `${legs(box)}${arch(box)}${seine(box)}`;
  if (levelId === "eiffel_02") return workshop(box);
  if (levelId === "eiffel_03" && stage === 1) return `${legs(box)}${arch(box)}`;
  if (levelId === "eiffel_03") return `${legs(box)}${bulbString(box, box.y + 0.42)}`;
  if (levelId === "eiffel_04") return scaffold(box);
  if (levelId === "eiffel_05") return `${legs(box)}${seine(box)}${crossBracing()}`;
  if (levelId === "eiffel_06" && stage === 1) return `${legs(box)}<path class="gate" d="M${box.x + 0.2} ${box.y + box.h * 0.78} H${box.x + box.w - 0.2}"/>`;
  if (levelId === "eiffel_06" && stage === 2) return `${legs(box)}${bulbString(box, box.y + 0.38)}`;
  if (levelId === "eiffel_06") return spire(false);
  if (levelId === "eiffel_07" && stage === 1) return `${legs(box)}<rect class="band" x="${box.x + box.w * 0.08}" y="${box.y + box.h * 0.22}" width="0.1" height="${box.h * 0.56}"/>`;
  if (levelId === "eiffel_07") return `${legs(box)}${bulbString(box, box.y + 0.36)}<rect class="band" x="${box.x + 0.16}" y="${box.y + 0.5}" width="0.1" height="${box.h * 0.45}"/>`;
  if (levelId === "eiffel_08" && stage === 1) return `${legs(box)}${stars(box)}`;
  if (levelId === "eiffel_08" && stage === 2) return `${stars(box)}${bulbString(box, box.y + 0.4)}`;
  if (levelId === "eiffel_08") return `${stars(box)}${spire(true)}`;
  return legs(box);
}

export function scenery(levelId: string, stage: number, box: Box): string {
  const [top, bottom] = skies[levelId] ?? ["#1c2430", "#12161c"];
  const id = `sky-${levelId}-${stage}`;
  const label = places[`${levelId}:${stage}`] ?? "";
  return `<g class="scenery" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>
    <rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="url(#${id})"/>
    ${extras(levelId, stage, box)}
    <text class="place" x="${box.x + 0.2}" y="${box.y + 0.36}">${label}</text>
  </g>`;
}
