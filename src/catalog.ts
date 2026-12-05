import type {
  AssemblyParams,
  Encyclopedia,
  Hint,
  Hotspot,
  Level,
  MazeParams,
  Mechanism,
  Postcard,
  Reward,
  TileMotif,
  Tower,
  ViewpointParams,
} from "./types";

function mech(levelId: string, suffix: string, stage: number, template: Mechanism["template"], params: Mechanism["params"], role: "main" | "aux" = "main"): Mechanism {
  return { mechanism_id: `${levelId}_${suffix}`, level_id: levelId, template, role, stage, params };
}

function tile(id: string, slot: number, motif: TileMotif, label: string, initial = 0) {
  return { id, slot, rot: 0, motif, label_zh: label, initial_rot: initial };
}

function hints(levelId: string, lines: [string, string, string][]): Hint[] {
  return lines.map((line, index) => {
    const tier = (index + 1) as 1 | 2 | 3;
    return {
      hint_id: `hint_${levelId}_t${tier}`,
      hint_chain_id: `hint_${levelId}`,
      level_id: levelId,
      tier,
      text_zh: line[0],
      highlight_target_id: line[1],
      highlight_label_zh: line[2],
      gear_cost: tier,
      wait_sec: tier === 1 ? 60 : 0,
      allow_rewarded_ad: true,
    };
  });
}

function assembly(cols: number, rows: number, tiles: ReturnType<typeof tile>[]): AssemblyParams {
  return { cols, rows, tiles };
}

function maze(cols: number, rows: number, walls: number[], start: number, goal: number, traps: number[] = []): MazeParams {
  return { cols, rows, walls, traps, start, goal };
}

function view(pieces: ViewpointParams["pieces"]): ViewpointParams {
  return { pieces };
}

export const towers: Tower[] = [
  {
    tower_id: "eiffel",
    display_name_zh: "埃菲尔铁塔",
    sort_order: 1,
    unlock_after_level_id: null,
    main_template: "assembly",
    aux_template: "maze",
    summary_zh: "巴黎的锻铁塔。拼上塔基，穿过通道，再换个侧面把梁拨正。",
    panorama_id: "pan_eiffel",
    encyclopedia_id: "enc_eiffel",
    badge_id: "badge_eiffel",
  },
  {
    tower_id: "tokyo",
    display_name_zh: "东京塔",
    sort_order: 2,
    unlock_after_level_id: "eiffel_08",
    main_template: "frequency",
    aux_template: "neon_symbol",
    summary_zh: "东京的红白信号塔，把频率调到该亮的灯。",
    panorama_id: "pan_tokyo",
    encyclopedia_id: "enc_tokyo",
    badge_id: "badge_tokyo",
  },
  {
    tower_id: "pisa",
    display_name_zh: "比萨斜塔",
    sort_order: 3,
    unlock_after_level_id: "tokyo_08",
    main_template: "tilt_balance",
    aux_template: "ball_path",
    summary_zh: "比萨的钟塔，让倾斜的坡把球送进钟室。",
    panorama_id: "pan_pisa",
    encyclopedia_id: "enc_pisa",
    badge_id: "badge_pisa",
  },
];

export const rewards: Reward[] = [
  { reward_id: "reward_eiffel_01", fragment: 1, postcard_ids: [], grant_panorama: false, grant_encyclopedia: false, grant_badge: false },
  { reward_id: "reward_eiffel_02", fragment: 1, postcard_ids: [], grant_panorama: false, grant_encyclopedia: false, grant_badge: false },
  { reward_id: "reward_eiffel_03", fragment: 1, postcard_ids: ["pc_eiffel_01"], grant_panorama: false, grant_encyclopedia: false, grant_badge: false },
  { reward_id: "reward_eiffel_04", fragment: 1, postcard_ids: [], grant_panorama: false, grant_encyclopedia: false, grant_badge: false },
  { reward_id: "reward_eiffel_05", fragment: 1, postcard_ids: ["pc_eiffel_02"], grant_panorama: false, grant_encyclopedia: false, grant_badge: false },
  { reward_id: "reward_eiffel_06", fragment: 1, postcard_ids: [], grant_panorama: false, grant_encyclopedia: false, grant_badge: false },
  { reward_id: "reward_eiffel_07", fragment: 1, postcard_ids: ["pc_eiffel_03"], grant_panorama: false, grant_encyclopedia: false, grant_badge: false },
  { reward_id: "reward_eiffel_08", fragment: 1, postcard_ids: ["pc_eiffel_04"], grant_panorama: true, grant_encyclopedia: true, grant_badge: true },
];

export const postcards: Postcard[] = [
  { postcard_id: "pc_eiffel_01", tower_id: "eiffel", title_zh: "铁塔灯火", unlock_level_id: "eiffel_03", frame_id: "frame_brass", caption_zh: "第一条灯线亮起", burn_attribution: false },
  { postcard_id: "pc_eiffel_02", tower_id: "eiffel", title_zh: "塞纳河黄昏", unlock_level_id: "eiffel_05", frame_id: "frame_brass", caption_zh: "河面只剩一盏灯", burn_attribution: false },
  { postcard_id: "pc_eiffel_03", tower_id: "eiffel", title_zh: "塔身灯带", unlock_level_id: "eiffel_07", frame_id: "frame_white", caption_zh: "灯顺着铁骨往上走", burn_attribution: false },
  { postcard_id: "pc_eiffel_04", tower_id: "eiffel", title_zh: "登顶那一刻", unlock_level_id: "eiffel_08", frame_id: "frame_brass", caption_zh: "埃菲尔铁塔塔冠", burn_attribution: true },
];

export const encyclopedia: Encyclopedia = {
  encyclopedia_id: "enc_eiffel",
  tower_id: "eiffel",
  title_zh: "埃菲尔铁塔",
  location_zh: "法国巴黎",
  built_year: 1889,
  height_zh: "塔身约 300 米，含天线后常被写成约 330 米。这两个数字待核对现行测量值。",
  summary_zh: "巴黎的锻铁塔，1889 年世博会时落成。正式数据待核对。",
  body_zh: "埃菲尔铁塔位于法国巴黎。它在 1889 年世博会期间落成，塔身以锻铁桁架和铆接闻名。\n\n高度和设计署名必须核对之后才能当作正式百科。这一版是开发用占位文案。",
  display_source_zh: "数据待核",
  fact_status: "pending_review",
};

export const hotspots: Hotspot[] = [
  { hotspot_id: "hs_eiffel_truss", panorama_id: "pan_eiffel", category: "structure", title_zh: "铁塔桁架", body_zh: "塔身由大量锻铁构件铆接而成。具体构件数量以审核后的资料为准。", yaw_deg: 20, pitch_deg: -15, fact_status: "pending_review" },
  { hotspot_id: "hs_eiffel_river", panorama_id: "pan_eiffel", category: "city_landmark", title_zh: "塞纳河方向", body_zh: "画面里的河岸是示意，不是实地照片。正式文案要按真实全景朝向改写。", yaw_deg: 140, pitch_deg: -8, fact_status: "pending_review" },
  { hotspot_id: "hs_eiffel_1889", panorama_id: "pan_eiffel", category: "history", title_zh: "1889", body_zh: "这座塔与 1889 年巴黎世博会相关。年份和事由待核对后再开放。", yaw_deg: 230, pitch_deg: 5, fact_status: "pending_review" },
  { hotspot_id: "hs_eiffel_photo", panorama_id: "pan_eiffel", category: "photo_angle", title_zh: "仰看塔身", body_zh: "靠近塔基向上看，桁架会充满画面。拍摄建议待素材审核时再确认。", yaw_deg: 300, pitch_deg: 25, fact_status: "pending_review" },
];

export const panoramaMeta = {
  panorama_id: "pan_eiffel",
  tower_id: "eiffel",
  license_type: "placeholder" as const,
  commercial_use: false,
  review_status: "draft" as const,
  attribution_required: true,
  attribution_zh: "占位全景，程序绘制，来源待审核，不可用于商店包",
};

function level(partial: Omit<Level, "hints" | "mechanisms"> & { mechanisms: Mechanism[]; hintLines: [string, string, string][] }): Level {
  const { hintLines, ...rest } = partial;
  return { ...rest, hints: hints(rest.level_id, hintLines) };
}

export const levels: Level[] = [
  level({
    level_id: "eiffel_01",
    tower_id: "eiffel",
    index: 1,
    display_name_zh: "塔基拼图",
    design_intent: "tutorial",
    objective_zh: "把四块塔基放进对应的格子。",
    intro_zh: "看格子里的淡影，把四块塔基拖进去。放错会弹回去。",
    stage_count: 1,
    par_steps: 4,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_01",
    reward_id: "reward_eiffel_01",
    is_summit: false,
    panorama_id: null,
    mechanisms: [
      mech("eiffel_01", "assembly", 1, "assembly", assembly(2, 2, [
        tile("A", 0, "nw", "左上拱"),
        tile("B", 1, "ne", "右上拱"),
        tile("C", 2, "sw", "左柱"),
        tile("D", 3, "se", "右柱"),
      ])),
    ],
    hintLines: [
      ["格子里的淡影就是每一块该在的样子。", "", ""],
      ["先放左上那块拱，纹样和淡影重合再松手。", "A", "看托盘里的左上拱"],
      ["左上、右上、左柱、右柱各放一块。这一关不用旋转。", "D", "看右柱"],
    ],
  }),
  level({
    level_id: "eiffel_02",
    tower_id: "eiffel",
    index: 2,
    display_name_zh: "转正的铁骨",
    design_intent: "familiar",
    objective_zh: "把转反的一块转正，再把四块都放进格子。",
    intro_zh: "有一块方向反了。点一下转动，三角朝上再拖进格子。",
    stage_count: 1,
    par_steps: 5,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_02",
    reward_id: "reward_eiffel_02",
    is_summit: false,
    panorama_id: null,
    mechanisms: [
      mech("eiffel_02", "assembly", 1, "assembly", assembly(2, 2, [
        tile("A", 0, "nw", "左上拱"),
        tile("B", 1, "ne", "右上拱", 270),
        tile("C", 2, "sw", "左柱"),
        tile("D", 3, "se", "右柱"),
      ])),
    ],
    hintLines: [
      ["点碎片会顺时针转 90°。三角朝上才放得进。", "", ""],
      ["右上拱现在是歪的，点一次就正了。", "B", "看右上拱"],
      ["右上拱点一次，再把四块按淡影放进格子。", "B", "还是看右上拱"],
    ],
  }),
  level({
    level_id: "eiffel_03",
    tower_id: "eiffel",
    index: 3,
    display_name_zh: "拱门通道",
    design_intent: "combine",
    objective_zh: "先拼好拱门，再从入口走到出口。",
    intro_zh: "先把三块拱门拼上。通道打开后，点相邻的格子往出口走。",
    stage_count: 2,
    par_steps: 7,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_03",
    reward_id: "reward_eiffel_03",
    is_summit: false,
    panorama_id: null,
    mechanisms: [
      mech("eiffel_03", "assembly", 1, "assembly", assembly(3, 1, [
        tile("A", 0, "nw", "左拱"),
        tile("B", 1, "bar", "中梁"),
        tile("C", 2, "ne", "右拱"),
      ])),
      mech("eiffel_03", "maze", 2, "maze", maze(3, 3, [4], 0, 8), "aux"),
    ],
    hintLines: [
      ["这一关两段。拼图完成，通道才会出现。", "", ""],
      ["通道中间有一根挡梁，从左边绕下去再横着走到出口。", "8", "看出口"],
      ["三块拱按从左到右放下。通道走左边：下、下、右、右。", "A", "看左拱"],
    ],
  }),
  level({
    level_id: "eiffel_04",
    tower_id: "eiffel",
    index: 4,
    display_name_zh: "赶工",
    design_intent: "challenge",
    objective_zh: "在 12 步以内走出脚手架通道。",
    intro_zh: "从入口走到出口。绕路也算一步，十二步用完这一段会重置。",
    stage_count: 1,
    par_steps: 8,
    step_limit: 12,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_04",
    reward_id: "reward_eiffel_04",
    is_summit: false,
    panorama_id: null,
    mechanisms: [
      mech("eiffel_04", "maze", 1, "maze", maze(5, 5, [3, 5, 6, 8, 16, 17, 18], 0, 24)),
    ],
    hintLines: [
      ["有一条短的，也有一条绕远的。步数很紧。", "", ""],
      ["先沿上边走到第三格，再向下，不要钻进死角。", "2", "看上边可以转弯的那一格"],
      ["最短是 8 步：右、右、下、下、右、右、下、下。", "24", "看出口"],
    ],
  }),
  level({
    level_id: "eiffel_05",
    tower_id: "eiffel",
    index: 5,
    display_name_zh: "错层",
    design_intent: "mislead",
    objective_zh: "在侧面把两根梁拨到正确的一层。",
    intro_zh: "正面看起来是齐的。换到侧面，只拨那些不在正确一层的梁。",
    stage_count: 1,
    par_steps: 2,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_05",
    reward_id: "reward_eiffel_05",
    is_summit: false,
    panorama_id: null,
    mechanisms: [
      mech("eiffel_05", "view", 1, "viewpoint", view([
        { id: "N", label_zh: "上梁", initial_depth: 0, depth: 0 },
        { id: "M", label_zh: "中梁", initial_depth: 0, depth: 1 },
        { id: "F", label_zh: "下梁", initial_depth: 1, depth: 0 },
      ])),
    ],
    hintLines: [
      ["正面看不出前后。先换到侧面。", "", ""],
      ["上梁已经在近侧，拨它会弹回来。", "N", "看上梁"],
      ["中梁拨到远侧，下梁拨到近侧。上梁不要动。", "M", "看中梁"],
    ],
  }),
  level({
    level_id: "eiffel_06",
    tower_id: "eiffel",
    index: 6,
    display_name_zh: "三道闸",
    design_intent: "multistep",
    objective_zh: "拼踏板、穿过通道，再在侧面拨正主梁。",
    intro_zh: "三道闸：先拼踏板，再走通道，最后换到侧面拨主梁。",
    stage_count: 3,
    par_steps: 8,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_06",
    reward_id: "reward_eiffel_06",
    is_summit: false,
    panorama_id: null,
    mechanisms: [
      mech("eiffel_06", "assembly", 1, "assembly", assembly(2, 1, [
        tile("A", 0, "key", "左踏板"),
        tile("B", 1, "bolt", "右踏板", 270),
      ])),
      mech("eiffel_06", "maze", 2, "maze", maze(3, 3, [4], 0, 8), "aux"),
      mech("eiffel_06", "view", 3, "viewpoint", view([
        { id: "M", label_zh: "主梁", initial_depth: 0, depth: 1 },
      ]), "aux"),
    ],
    hintLines: [
      ["一段完成，下一段才打开。", "", ""],
      ["右踏板要先点一次转正。通道从左边绕过中间的挡梁。", "B", "看右踏板"],
      ["右踏板点一次后两块都放下。通道下、下、右、右。主梁换到侧面再拨到远侧。", "M", "看主梁"],
    ],
  }),
  level({
    level_id: "eiffel_07",
    tower_id: "eiffel",
    index: 7,
    display_name_zh: "踏板联调",
    design_intent: "synthesis",
    objective_zh: "拼好三块踏板，再避开空板走到出口。",
    intro_zh: "先把踏板拼正。通道右上角有一块空板，踩上去会回到入口。",
    stage_count: 2,
    par_steps: 8,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_07",
    reward_id: "reward_eiffel_07",
    is_summit: false,
    panorama_id: null,
    mechanisms: [
      mech("eiffel_07", "assembly", 1, "assembly", assembly(3, 1, [
        tile("A", 0, "nw", "左踏板"),
        tile("B", 1, "bar", "中踏板", 270),
        tile("C", 2, "ne", "右踏板"),
      ])),
      mech("eiffel_07", "maze", 2, "maze", maze(3, 3, [4], 0, 8, [1]), "aux"),
    ],
    hintLines: [
      ["中踏板的方向不对。通道里带裂纹的那格是空的。", "", ""],
      ["不要走右上角。从左边绕下去。", "1", "看入口右边那块空板"],
      ["中踏板点一次，三块按淡影放下。通道走左：下、下、右、右。", "B", "看中踏板"],
    ],
  }),
  level({
    level_id: "eiffel_08",
    tower_id: "eiffel",
    index: 8,
    display_name_zh: "塔冠",
    design_intent: "summit",
    objective_zh: "拼上冠架，穿过最后的通道，再在侧面拨正两根梁。",
    intro_zh: "塔冠分三段：先拼冠架，再走最后的通道，最后换到侧面把两根梁拨正。",
    stage_count: 3,
    par_steps: 14,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_08",
    reward_id: "reward_eiffel_08",
    is_summit: true,
    panorama_id: "pan_eiffel",
    mechanisms: [
      mech("eiffel_08", "assembly", 1, "assembly", assembly(2, 2, [
        tile("A", 0, "nw", "左冠"),
        tile("B", 1, "ne", "右冠", 270),
        tile("C", 2, "sw", "左脚", 270),
        tile("D", 3, "se", "右脚"),
      ])),
      mech("eiffel_08", "maze", 2, "maze", maze(4, 4, [3, 5, 10, 12], 0, 15), "aux"),
      mech("eiffel_08", "view", 3, "viewpoint", view([
        { id: "H", label_zh: "上冠", initial_depth: 0, depth: 1 },
        { id: "L", label_zh: "下冠", initial_depth: 1, depth: 0 },
      ]), "aux"),
    ],
    hintLines: [
      ["三段都要过。正面看齐的梁，侧面未必在正确的一层。", "", ""],
      ["右冠和左脚各点一次。通道先向右再向下绕开挡梁。", "B", "看右冠"],
      ["右冠、左脚各转一次，四块按淡影放下。通道 6 步走到右下。侧面把上冠拨到远侧，下冠拨到近侧。", "H", "看上冠"],
    ],
  }),
];

export function rewardFor(level: Level): Reward {
  const reward = rewards.find((item) => item.reward_id === level.reward_id);
  if (!reward) throw new Error(`missing reward ${level.reward_id}`);
  return reward;
}

export function levelById(id: string): Level | undefined {
  return levels.find((item) => item.level_id === id);
}

export function towerById(id: string): Tower | undefined {
  return towers.find((item) => item.tower_id === id);
}
