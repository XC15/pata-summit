import type {
  CircuitParams,
  Encyclopedia,
  Hint,
  Hotspot,
  Level,
  Mechanism,
  Postcard,
  Reward,
  Tower,
  TrussParams,
} from "./types";

function truss(levelId: string, suffix: string, stage: number, params: TrussParams, role: "main" | "aux" = "main"): Mechanism {
  return {
    mechanism_id: `${levelId}_${suffix}`,
    level_id: levelId,
    template: "truss_rivet",
    role,
    stage,
    params,
  };
}

function circuit(levelId: string, stage: number, params: CircuitParams): Mechanism {
  return {
    mechanism_id: `${levelId}_circuit`,
    level_id: levelId,
    template: "circuit",
    role: "aux",
    stage,
    params,
  };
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

const node = (id: string, c: number, r: number, turns = 0) => ({
  id,
  c,
  r,
  rivet_turns: turns,
  rivet_dir: "cw" as const,
  reset_group: `rivet_${id}`,
});

const beam = (id: string, pivot: string, initial: number, correct: number) => ({
  id,
  pivot_node: pivot,
  length: 1,
  initial_deg: initial,
  correct_deg: correct,
  step_deg: 45,
  reset_group: `beam_${id}`,
});

function lamps(ids: { id: string; c: number; r: number; kind: "source" | "lamp"; order: number | null; label: string }[]): CircuitParams["nodes"] {
  return ids.map((item) => ({
    id: item.id,
    kind: item.kind,
    c: item.c,
    r: item.r,
    order: item.order,
    label_zh: item.label,
  }));
}

export const towers: Tower[] = [
  {
    tower_id: "eiffel",
    display_name_zh: "埃菲尔铁塔",
    sort_order: 1,
    unlock_after_level_id: null,
    main_template: "truss_rivet",
    aux_template: "circuit",
    summary_zh: "巴黎的锻铁塔，一级一级把塔身重新接上。",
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
    display_name_zh: "底层桁架",
    design_intent: "tutorial",
    objective_zh: "接通底层桁架并锁上铆钉。",
    intro_zh: "把钢梁转到圆点上，再点铆钉。",
    stage_count: 1,
    par_steps: 3,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_01",
    reward_id: "reward_eiffel_01",
    is_summit: false,
    panorama_id: null,
    mechanisms: [
      truss("eiffel_01", "truss", 1, {
        grid: { cols: 2, rows: 2 },
        nodes: [node("N1", 0, 1), node("N2", 1, 1), node("N3", 1, 0, 1), node("N4", 0, 0)],
        beams: [beam("B1", "N1", 0, 0), beam("B2", "N2", 0, 90), beam("B3", "N3", 90, 180)],
      }),
    ],
    hintLines: [
      ["先把还没接上的钢梁转到圆点上。", "", ""],
      ["转动右下角那根梁，让它朝上接到顶上的节点。", "B2", "看右下角那根还没接上的钢梁"],
      ["B1 保持 0°。B2 转到 90°，B3 转到 180°，再点一次 N3 的铆钉。", "N3", "看上方节点上的铆钉"],
    ],
  }),
  level({
    level_id: "eiffel_02",
    tower_id: "eiffel",
    index: 2,
    display_name_zh: "铆钉室",
    design_intent: "familiar",
    objective_zh: "四根梁全部接上，并拧完两处铆钉。",
    intro_zh: "工作台上收一个十字接头。梁都卡进圆点后，底部中间的铆钉要拧两下。",
    stage_count: 1,
    par_steps: 7,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_02",
    reward_id: "reward_eiffel_02",
    is_summit: false,
    panorama_id: null,
    mechanisms: [
      truss("eiffel_02", "truss", 1, {
        grid: { cols: 3, rows: 2 },
        nodes: [node("A", 0, 1), node("B", 1, 1, 2), node("C", 2, 1), node("D", 1, 0, 1)],
        beams: [beam("B1", "A", 90, 0), beam("B2", "B", 0, 90), beam("B3", "C", 90, 180), beam("B4", "D", 90, 270)],
      }),
    ],
    hintLines: [
      ["四根梁都要接到节点上。铆钉要等梁接好再点。", "", ""],
      ["底部中间的铆钉要连点两次。", "B", "看底部中间的铆钉"],
      ["B1 到 0°，B2 到 90°，B3 到 180°，B4 到 270°。B 点两次，D 点一次。", "B4", "看上方那根梁"],
    ],
  }),
  level({
    level_id: "eiffel_03",
    tower_id: "eiffel",
    index: 3,
    display_name_zh: "第一条灯线",
    design_intent: "combine",
    objective_zh: "先接通桁架，再从电源点亮两盏灯。",
    intro_zh: "先把这一跨铁骨接上。下一段从电源拉出塔身上的第一串灯。",
    stage_count: 2,
    par_steps: 5,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_03",
    reward_id: "reward_eiffel_03",
    is_summit: false,
    panorama_id: null,
    mechanisms: [
      truss("eiffel_03", "truss", 1, {
        grid: { cols: 2, rows: 2 },
        nodes: [node("N1", 0, 1), node("N2", 1, 1), node("N3", 1, 0, 1)],
        beams: [beam("B1", "N1", 45, 0), beam("B2", "N2", 0, 90)],
      }),
      circuit("eiffel_03", 2, {
        order_mode: "prefix",
        nodes: lamps([
          { id: "S", c: 0, r: 1, kind: "source", order: null, label: "电源" },
          { id: "L1", c: 1, r: 1, kind: "lamp", order: 1, label: "灯 1" },
          { id: "L2", c: 1, r: 0, kind: "lamp", order: 2, label: "灯 2" },
        ]),
        cables: [{ id: "C1", reset_group: "cable_C1" }, { id: "C2", reset_group: "cable_C2" }],
        solution_edges: [["S", "L1"], ["L1", "L2"]],
      }),
    ],
    hintLines: [
      ["这一关分成两段。先接钢梁，灯会在下一段出现。", "", ""],
      ["灯要从电源开始，按灯上的数字接。", "L1", "看标着灯 1 的圆点"],
      ["B1 到 0°，B2 到 90°，点一次 N3。然后连接电源到灯 1，再连到灯 2。", "S", "看电源"],
    ],
  }),
  level({
    level_id: "eiffel_04",
    tower_id: "eiffel",
    index: 4,
    display_name_zh: "赶工",
    design_intent: "challenge",
    objective_zh: "在 12 步以内接通六根梁和两颗铆钉。",
    intro_zh: "脚手架还围着这一跨。十二步以内把梁从底边收到顶边，松错也算一步。",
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
      truss("eiffel_04", "truss", 1, {
        grid: { cols: 3, rows: 3 },
        nodes: [node("A", 0, 2), node("B", 1, 2), node("C", 2, 2, 1), node("F", 2, 1), node("I", 2, 0, 1), node("H", 1, 0), node("G", 0, 0)],
        beams: [
          beam("B1", "A", 90, 0),
          beam("B2", "B", 90, 0),
          beam("B3", "C", 0, 90),
          beam("B4", "F", 180, 90),
          beam("B5", "I", 90, 180),
          beam("B6", "H", 90, 180),
        ],
      }),
    ],
    hintLines: [
      ["步数有限。看准再松手，松错也会记一步。", "", ""],
      ["梁要沿底边走到右边，再爬上顶边。", "B3", "看右下角那根朝上的梁"],
      ["六根梁按底边、右边、顶边的顺序转到能接上节点的角度，然后点 C 和 I。", "I", "看右上角的铆钉"],
    ],
  }),
  level({
    level_id: "eiffel_05",
    tower_id: "eiffel",
    index: 5,
    display_name_zh: "交叉支杆",
    design_intent: "mislead",
    objective_zh: "让三根梁都卡在真正的节点上。",
    intro_zh: "斜杆和空心圆点是干扰。只有带金色把手的梁，转到真正的圆点上才算接好。",
    stage_count: 1,
    par_steps: 4,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_05",
    reward_id: "reward_eiffel_05",
    is_summit: false,
    panorama_id: null,
    mechanisms: [
      truss("eiffel_05", "truss", 1, {
        grid: { cols: 3, rows: 3 },
        nodes: [node("M", 1, 1), node("E", 2, 1, 1), node("W", 0, 1), node("N", 1, 0), node("S", 1, 2), node("X", 2, 0), node("Y", 0, 2)],
        beams: [beam("P1", "M", 90, 0), beam("P2", "E", 90, 180), beam("P3", "W", 270, 0)],
      }),
    ],
    hintLines: [
      ["看上去对称的圆点，不一定是梁能卡住的方向。", "", ""],
      ["中间这根梁要横着接到右边，而不是朝上。", "P1", "看中间这根梁"],
      ["P1 到 0°，P2 到 180°，P3 到 0°，再点一次右边的铆钉。", "E", "看右边的铆钉"],
    ],
  }),
  level({
    level_id: "eiffel_06",
    tower_id: "eiffel",
    index: 6,
    display_name_zh: "三道闸",
    design_intent: "multistep",
    objective_zh: "依次完成底段桁架、灯线和顶段铆钉。",
    intro_zh: "三道平台由下往上开：先铁骨，再顺着灯，最后锁主铆钉。",
    stage_count: 3,
    par_steps: 7,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_06",
    reward_id: "reward_eiffel_06",
    is_summit: false,
    panorama_id: null,
    mechanisms: [
      truss("eiffel_06", "truss", 1, {
        grid: { cols: 2, rows: 2 },
        nodes: [node("A", 0, 1), node("B", 1, 1), node("C", 1, 0, 1)],
        beams: [beam("B1", "A", 45, 0), beam("B2", "B", 0, 90)],
      }),
      circuit("eiffel_06", 2, {
        order_mode: "prefix",
        nodes: lamps([
          { id: "S", c: 0, r: 2, kind: "source", order: null, label: "电源" },
          { id: "L1", c: 1, r: 2, kind: "lamp", order: 1, label: "灯 1" },
          { id: "L2", c: 1, r: 1, kind: "lamp", order: 2, label: "灯 2" },
          { id: "L3", c: 1, r: 0, kind: "lamp", order: 3, label: "灯 3" },
        ]),
        cables: [
          { id: "C1", reset_group: "cable_C1" },
          { id: "C2", reset_group: "cable_C2" },
          { id: "C3", reset_group: "cable_C3" },
        ],
        solution_edges: [["S", "L1"], ["L1", "L2"], ["L2", "L3"]],
      }),
      truss("eiffel_06", "crown", 3, {
        grid: { cols: 1, rows: 1 },
        nodes: [node("M1", 0, 0, 1)],
        beams: [],
      }),
    ],
    hintLines: [
      ["一共三段。下一段要等这一段锁上才肯动。", "", ""],
      ["灯按 1、2、3 的顺序从电源接上去。", "L1", "看灯 1"],
      ["先把两根梁转到 0° 和 90° 并点 C。再接电源、灯 1、灯 2、灯 3。最后点主铆钉。", "M1", "看主铆钉"],
    ],
  }),
  level({
    level_id: "eiffel_07",
    tower_id: "eiffel",
    index: 7,
    display_name_zh: "灯塔联调",
    design_intent: "synthesis",
    objective_zh: "接通整段桁架，再按顺序点亮三盏灯。",
    intro_zh: "灯带要等铁骨合拢。接线只能从电源开始，由下往上，跳号会弹开。",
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
      truss("eiffel_07", "truss", 1, {
        grid: { cols: 3, rows: 2 },
        nodes: [node("A", 0, 1), node("B", 1, 1, 1), node("C", 2, 1), node("D", 1, 0)],
        beams: [beam("B1", "A", 90, 0), beam("B2", "B", 0, 90), beam("B3", "C", 90, 180), beam("B4", "D", 90, 270)],
      }),
      circuit("eiffel_07", 2, {
        order_mode: "prefix",
        nodes: lamps([
          { id: "S", c: 0, r: 2, kind: "source", order: null, label: "电源" },
          { id: "L1", c: 1, r: 2, kind: "lamp", order: 1, label: "灯 1" },
          { id: "L2", c: 2, r: 1, kind: "lamp", order: 2, label: "灯 2" },
          { id: "L3", c: 2, r: 0, kind: "lamp", order: 3, label: "灯 3" },
        ]),
        cables: [
          { id: "C1", reset_group: "cable_C1" },
          { id: "C2", reset_group: "cable_C2" },
          { id: "C3", reset_group: "cable_C3" },
        ],
        solution_edges: [["S", "L1"], ["L1", "L2"], ["L2", "L3"]],
      }),
    ],
    hintLines: [
      ["先把铁骨收拢，灯才会按顺序接受接线。", "", ""],
      ["三盏灯必须从下往上接，跳号会弹开。", "L2", "看灯 2"],
      ["四根梁分别到 0°、90°、180°、270°，点一次 B。再按电源、灯 1、灯 2、灯 3 连接。", "B", "看底部中间的铆钉"],
    ],
  }),
  level({
    level_id: "eiffel_08",
    tower_id: "eiffel",
    index: 8,
    display_name_zh: "塔冠",
    design_intent: "summit",
    objective_zh: "装好塔冠，由下至上点亮四盏灯，锁上主铆钉。",
    intro_zh: "塔冠分三段：先收接头，再点亮四盏冠灯，最后锁上主铆钉。",
    stage_count: 3,
    par_steps: 11,
    step_limit: null,
    time_limit_sec: null,
    star_rule_id: "star_standard",
    hint_chain_id: "hint_eiffel_08",
    reward_id: "reward_eiffel_08",
    is_summit: true,
    panorama_id: "pan_eiffel",
    mechanisms: [
      truss("eiffel_08", "truss", 1, {
        grid: { cols: 3, rows: 2 },
        nodes: [node("A", 0, 1), node("B", 1, 1, 1), node("C", 2, 1), node("D", 1, 0, 1)],
        beams: [beam("B1", "A", 45, 0), beam("B2", "B", 0, 90), beam("B3", "C", 90, 180), beam("B4", "D", 180, 270)],
      }),
      circuit("eiffel_08", 2, {
        order_mode: "prefix",
        nodes: lamps([
          { id: "S", c: 0, r: 3, kind: "source", order: null, label: "电源" },
          { id: "L1", c: 1, r: 2, kind: "lamp", order: 1, label: "灯 1" },
          { id: "L2", c: 1, r: 1, kind: "lamp", order: 2, label: "灯 2" },
          { id: "L3", c: 1, r: 0, kind: "lamp", order: 3, label: "灯 3" },
          { id: "L4", c: 2, r: 0, kind: "lamp", order: 4, label: "灯 4" },
        ]),
        cables: [
          { id: "C1", reset_group: "cable_C1" },
          { id: "C2", reset_group: "cable_C2" },
          { id: "C3", reset_group: "cable_C3" },
          { id: "C4", reset_group: "cable_C4" },
        ],
        solution_edges: [["S", "L1"], ["L1", "L2"], ["L2", "L3"], ["L3", "L4"]],
      }),
      truss("eiffel_08", "crown", 3, {
        grid: { cols: 1, rows: 1 },
        nodes: [node("M1", 0, 0, 1)],
        beams: [],
      }),
    ],
    hintLines: [
      ["先完成这一层的钢梁和铆钉，再去接线。", "", ""],
      ["四盏灯要从电源开始，由下往上一盏一盏接。", "L1", "看最下面那盏还没亮的灯"],
      ["B1 到 0°，B2 到 90°，B3 到 180°，B4 到 270°，点 B 和 D。然后按电源、灯 1、灯 2、灯 3、灯 4 接线，最后点主铆钉。", "M1", "最后看主铆钉"],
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
