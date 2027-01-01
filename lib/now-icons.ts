export type NowStatusIconCategory = "work" | "radio_travel" | "leisure" | "mood";

export type NowIconSvgPrimitive =
  | { tag: "path"; attrs: Record<string, string> }
  | { tag: "circle"; attrs: Record<string, string> }
  | { tag: "rect"; attrs: Record<string, string> }
  | { tag: "line"; attrs: Record<string, string> }
  | { tag: "polyline"; attrs: Record<string, string> }
  | { tag: "polygon"; attrs: Record<string, string> };

export interface NowStatusIconDefinition {
  id: string;
  category: NowStatusIconCategory;
  label: { zh: string; en: string };
  keywords: string;
  primitives: readonly NowIconSvgPrimitive[];
}

export const NOW_STATUS_ICON_CATEGORIES: readonly NowStatusIconCategory[] = [
  "work",
  "radio_travel",
  "leisure",
  "mood",
] as const;

export const NOW_STATUS_ICON_DEFS = [
  // ─── Work & Tech (12) ────────────────────────────────────────────────────────────────
  {
    id: "code",
    category: "work",
    label: { zh: "编码开发", en: "Coding" },
    keywords: "code dev programming build 开发 编程 代码",
    primitives: [
      { tag: "path", attrs: { d: "M7 8l-4 4l4 4" } },
      { tag: "path", attrs: { d: "M17 8l4 4l-4 4" } },
      { tag: "path", attrs: { d: "M14 4l-4 16" } },
    ],
  },
  {
    id: "terminal",
    category: "work",
    label: { zh: "终端命令行", en: "Terminal" },
    keywords: "terminal cli shell console 终端 命令行",
    primitives: [
      { tag: "path", attrs: { d: "M5 7l5 5l-5 5" } },
      { tag: "path", attrs: { d: "M12 19h7" } },
    ],
  },
  {
    id: "briefcase",
    category: "work",
    label: { zh: "日常工作", en: "Working" },
    keywords: "work office job briefcase 工作 办公 上班",
    primitives: [
      { tag: "rect", attrs: { x: "3", y: "7", width: "18", height: "13", rx: "2" } },
      { tag: "path", attrs: { d: "M8 7v-2a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v2" } },
      { tag: "path", attrs: { d: "M12 12v.01" } },
      { tag: "path", attrs: { d: "M3 13a20 20 0 0 0 18 0" } },
    ],
  },
  {
    id: "rocket",
    category: "work",
    label: { zh: "发布冲刺", en: "Shipping" },
    keywords: "rocket launch ship sprint 发布 冲刺 火箭",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M4 13a8 8 0 0 1 7 7a6 6 0 0 0 3 -5a9 9 0 0 0 6 -8a3 3 0 0 0 -3 -3a9 9 0 0 0 -8 6a6 6 0 0 0 -5 3",
        },
      },
      { tag: "path", attrs: { d: "M7 14a6 6 0 0 0 -3 6a6 6 0 0 0 6 -3" } },
      { tag: "circle", attrs: { cx: "15", cy: "9", r: "1" } },
    ],
  },
  {
    id: "tool",
    category: "work",
    label: { zh: "打磨调试", en: "Tinkering" },
    keywords: "tool wrench fix polish 打磨 调试 维护 工具",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M7 10h3v-3l-3.5 -3.5a6 6 0 0 1 8 8l6 6a2 2 0 0 1 -3 3l-6 -6a6 6 0 0 1 -8 -8l3.5 3.5",
        },
      },
    ],
  },
  {
    id: "cpu",
    category: "work",
    label: { zh: "硬件折腾", en: "Hardware" },
    keywords: "cpu chip hardware server 硬件 芯片 服务器",
    primitives: [
      { tag: "rect", attrs: { x: "5", y: "5", width: "14", height: "14", rx: "1" } },
      { tag: "path", attrs: { d: "M9 9h6v6h-6z" } },
      { tag: "path", attrs: { d: "M3 10h2" } },
      { tag: "path", attrs: { d: "M3 14h2" } },
      { tag: "path", attrs: { d: "M10 3v2" } },
      { tag: "path", attrs: { d: "M14 3v2" } },
      { tag: "path", attrs: { d: "M21 10h-2" } },
      { tag: "path", attrs: { d: "M21 14h-2" } },
      { tag: "path", attrs: { d: "M14 21v-2" } },
      { tag: "path", attrs: { d: "M10 21v-2" } },
    ],
  },
  {
    id: "bug",
    category: "work",
    label: { zh: "排查修 Bug", en: "Debugging" },
    keywords: "bug debug fix issue 除虫 排障",
    primitives: [
      { tag: "path", attrs: { d: "M9 9v-1a3 3 0 0 1 6 0v1" } },
      { tag: "path", attrs: { d: "M8 9h8a6 6 0 0 1 1 3v3a5 5 0 0 1 -10 0v-3a6 6 0 0 1 1 -3" } },
      { tag: "path", attrs: { d: "M3 13h4" } },
      { tag: "path", attrs: { d: "M17 13h4" } },
      { tag: "path", attrs: { d: "M12 20v-6" } },
      { tag: "path", attrs: { d: "M4 19l3.35 -2" } },
      { tag: "path", attrs: { d: "M20 19l-3.35 -2" } },
      { tag: "path", attrs: { d: "M4 7l3.75 2.4" } },
      { tag: "path", attrs: { d: "M20 7l-3.75 2.4" } },
    ],
  },
  {
    id: "palette",
    category: "work",
    label: { zh: "设计创作", en: "Designing" },
    keywords: "palette design ui art draw 设计 调色 创作",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M12 21a9 9 0 0 1 0 -18c4.97 0 9 3.582 9 8c0 1.06 -.474 2.078 -1.318 2.828c-.844 .75 -1.989 1.172 -3.182 1.172h-2.5a2 2 0 0 0 -1 3.75a1.3 1.3 0 0 1 -1 2.25",
        },
      },
      { tag: "circle", attrs: { cx: "8.5", cy: "10.5", r: "1", fill: "currentColor" } },
      { tag: "circle", attrs: { cx: "12.5", cy: "7.5", r: "1", fill: "currentColor" } },
      { tag: "circle", attrs: { cx: "16.5", cy: "10.5", r: "1", fill: "currentColor" } },
    ],
  },
  {
    id: "pencil",
    category: "work",
    label: { zh: "写作记录", en: "Writing" },
    keywords: "pencil write blog note draft 写作 笔记 博客",
    primitives: [
      { tag: "path", attrs: { d: "M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4" } },
      { tag: "path", attrs: { d: "M13.5 6.5l4 4" } },
    ],
  },
  {
    id: "bolt",
    category: "work",
    label: { zh: "高效专注", en: "Focused" },
    keywords: "bolt lightning focus energy fast 高效 专注 闪电",
    primitives: [{ tag: "path", attrs: { d: "M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11" } }],
  },
  {
    id: "sparkles",
    category: "work",
    label: { zh: "灵感迸发", en: "Inspired" },
    keywords: "sparkles magic idea ai 灵感 创意 星光",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6z",
        },
      },
    ],
  },
  {
    id: "bulb",
    category: "work",
    label: { zh: "思考构想", en: "Thinking" },
    keywords: "bulb idea think brainstorm 思考 构想 灯泡",
    primitives: [
      { tag: "path", attrs: { d: "M3 12h1m8 -9v1m8 8h1m-15.4 -6.4l.7 .7m12.1 -.7l-.7 .7" } },
      {
        tag: "path",
        attrs: { d: "M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3" },
      },
      { tag: "path", attrs: { d: "M9.7 17h4.6" } },
    ],
  },

  // ─── Radio & Travel (12) ─────────────────────────────────────────────────────────────
  {
    id: "antenna",
    category: "radio_travel",
    label: { zh: "空中守听", en: "On the Air" },
    keywords: "antenna radio ham qso cw signal 无线电 守听 天线 通联 电波",
    primitives: [
      { tag: "path", attrs: { d: "M12 12v9" } },
      { tag: "circle", attrs: { cx: "12", cy: "11", r: "1", fill: "currentColor" } },
      { tag: "path", attrs: { d: "M8.5 7.5a5 5 0 0 0 0 7" } },
      { tag: "path", attrs: { d: "M15.5 7.5a5 5 0 0 1 0 7" } },
      { tag: "path", attrs: { d: "M5.5 4.5a9 9 0 0 0 0 13" } },
      { tag: "path", attrs: { d: "M18.5 4.5a9 9 0 0 1 0 13" } },
    ],
  },
  {
    id: "radio",
    category: "radio_travel",
    label: { zh: "收听电台", en: "Radio" },
    keywords: "radio ham fm shortwave transceiver 电台 收音机 短波",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M14 3l-9.371 3.749a1 1 0 0 0 -.629 .928v11.323a1 1 0 0 0 1 1h14a1 1 0 0 0 1 -1v-11a1 1 0 0 0 -1 -1h-14.5",
        },
      },
      { tag: "path", attrs: { d: "M4 12h16" } },
      { tag: "path", attrs: { d: "M7 12v-2" } },
      { tag: "path", attrs: { d: "M17 16v.01" } },
      { tag: "path", attrs: { d: "M13 16v.01" } },
    ],
  },
  {
    id: "satellite",
    category: "radio_travel",
    label: { zh: "卫星通联", en: "Satellite" },
    keywords: "satellite space orbit ham amsat 卫星 轨道 航天",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M3.707 6.293l2.586 -2.586a1 1 0 0 1 1.414 0l5.586 5.586a1 1 0 0 1 0 1.414l-2.586 2.586a1 1 0 0 1 -1.414 0l-5.586 -5.586a1 1 0 0 1 0 -1.414",
        },
      },
      { tag: "path", attrs: { d: "M6 10l-3 3l3 3l3 -3" } },
      { tag: "path", attrs: { d: "M10 6l3 -3l3 3l-3 3" } },
      { tag: "path", attrs: { d: "M12 12l1.5 1.5" } },
      { tag: "path", attrs: { d: "M14.5 17a2.5 2.5 0 0 0 2.5 -2.5" } },
      { tag: "path", attrs: { d: "M15 21a6 6 0 0 0 6 -6" } },
    ],
  },
  {
    id: "plane",
    category: "radio_travel",
    label: { zh: "飞行旅途", en: "Flying" },
    keywords: "plane flight travel trip airport 飞机 飞行 旅途 出差 旅行",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M16 10h4a2 2 0 0 1 0 4h-4l-4 7h-3l2 -7h-4l-2 2h-3l2 -4l-2 -4h3l2 2h4l-2 -7h3z",
        },
      },
    ],
  },
  {
    id: "train",
    category: "radio_travel",
    label: { zh: "铁路出行", en: "By Train" },
    keywords: "train rail commute metro subway 高铁 火车 铁路 通勤",
    primitives: [
      { tag: "path", attrs: { d: "M21 13c0 -3.87 -3.37 -7 -10 -7h-8" } },
      { tag: "path", attrs: { d: "M3 15h16a2 2 0 0 0 2 -2" } },
      { tag: "path", attrs: { d: "M3 6v5h17.5" } },
      { tag: "path", attrs: { d: "M3 10v4" } },
      { tag: "path", attrs: { d: "M8 11v-5" } },
      { tag: "path", attrs: { d: "M13 11v-4.5" } },
      { tag: "path", attrs: { d: "M3 19h18" } },
    ],
  },
  {
    id: "car",
    category: "radio_travel",
    label: { zh: "自驾在路上", en: "Driving" },
    keywords: "car drive roadtrip 自驾 开车 公路",
    primitives: [
      { tag: "circle", attrs: { cx: "7", cy: "17", r: "2" } },
      { tag: "circle", attrs: { cx: "17", cy: "17", r: "2" } },
      {
        tag: "path",
        attrs: { d: "M5 17h-2v-6l2 -5h9l4 5h1a2 2 0 0 1 2 2v4h-2m-4 0h-6m-6 -6h15m-6 0v-5" },
      },
    ],
  },
  {
    id: "compass",
    category: "radio_travel",
    label: { zh: "四处探索", en: "Exploring" },
    keywords: "compass explore adventure wander 指南针 探索 漫步",
    primitives: [
      { tag: "path", attrs: { d: "M8 16l2 -6l6 -2l-2 6z" } },
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
    ],
  },
  {
    id: "map-pin",
    category: "radio_travel",
    label: { zh: "坐标打卡", en: "Checked In" },
    keywords: "map pin location checkin 坐标 地点 打卡",
    primitives: [
      { tag: "circle", attrs: { cx: "12", cy: "11", r: "3" } },
      {
        tag: "path",
        attrs: {
          d: "M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0",
        },
      },
    ],
  },
  {
    id: "mountain",
    category: "radio_travel",
    label: { zh: "登山徒步", en: "Hiking" },
    keywords: "mountain hike nature outdoor 山 徒步 登山 户外",
    primitives: [
      { tag: "path", attrs: { d: "M3 20h18l-6.921 -14.612a2.3 2.3 0 0 0 -4.158 0z" } },
      { tag: "path", attrs: { d: "M7.5 11l2 2.5l2.5 -2.5l2 3l2.5 -2" } },
    ],
  },
  {
    id: "tent",
    category: "radio_travel",
    label: { zh: "户外露营", en: "Camping" },
    keywords: "tent camp outdoor pota 露营 帐篷 野外",
    primitives: [{ tag: "path", attrs: { d: "M11 14l4 6h6l-9 -16l-9 16h6l4 -6" } }],
  },
  {
    id: "camera",
    category: "radio_travel",
    label: { zh: "扫街摄影", en: "Shooting" },
    keywords: "camera photo photography lens 摄影 拍照 相机 扫街",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2",
        },
      },
      { tag: "circle", attrs: { cx: "12", cy: "13", r: "3" } },
    ],
  },
  {
    id: "globe",
    category: "radio_travel",
    label: { zh: "远程漫游", en: "Roaming" },
    keywords: "globe world nomad remote internet 漫游 远程 世界 地球",
    primitives: [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
      { tag: "path", attrs: { d: "M3.6 9h16.8" } },
      { tag: "path", attrs: { d: "M3.6 15h16.8" } },
      { tag: "path", attrs: { d: "M11.5 3a17 17 0 0 0 0 18" } },
      { tag: "path", attrs: { d: "M12.5 3a17 17 0 0 1 0 18" } },
    ],
  },

  // ─── Leisure & Hobbies (12) ──────────────────────────────────────────────────────────
  {
    id: "gamepad",
    category: "leisure",
    label: { zh: "沉迷游戏", en: "Gaming" },
    keywords: "gamepad game play steam console 游戏 打游戏 手柄",
    primitives: [
      { tag: "rect", attrs: { x: "2", y: "6", width: "20", height: "12", rx: "2" } },
      { tag: "path", attrs: { d: "M6 12h4m-2 -2v4" } },
      { tag: "path", attrs: { d: "M15 11v.01" } },
      { tag: "path", attrs: { d: "M18 13v.01" } },
    ],
  },
  {
    id: "book",
    category: "leisure",
    label: { zh: "潜心阅读", en: "Reading" },
    keywords: "book read study learn 阅读 学习 读书 书本",
    primitives: [
      { tag: "path", attrs: { d: "M3 19a9 9 0 0 1 9 0a9 9 0 0 1 9 0" } },
      { tag: "path", attrs: { d: "M3 6a9 9 0 0 1 9 0a9 9 0 0 1 9 0" } },
      { tag: "path", attrs: { d: "M3 6v13" } },
      { tag: "path", attrs: { d: "M12 6v13" } },
      { tag: "path", attrs: { d: "M21 6v13" } },
    ],
  },
  {
    id: "headphones",
    category: "leisure",
    label: { zh: "戴耳机听歌", en: "Listening" },
    keywords: "headphones audio podcast music 耳机 听歌 播客",
    primitives: [
      { tag: "rect", attrs: { x: "4", y: "13", width: "5", height: "7", rx: "2" } },
      { tag: "rect", attrs: { x: "15", y: "13", width: "5", height: "7", rx: "2" } },
      { tag: "path", attrs: { d: "M4 15v-3a8 8 0 0 1 16 0v3" } },
    ],
  },
  {
    id: "music",
    category: "leisure",
    label: { zh: "单曲循环", en: "Music" },
    keywords: "music song album melody 音乐 歌曲 旋律",
    primitives: [
      { tag: "circle", attrs: { cx: "6", cy: "17", r: "3" } },
      { tag: "circle", attrs: { cx: "16", cy: "17", r: "3" } },
      { tag: "path", attrs: { d: "M9 17v-13h10v13" } },
      { tag: "path", attrs: { d: "M9 8h10" } },
    ],
  },
  {
    id: "movie",
    category: "leisure",
    label: { zh: "追剧观影", en: "Watching" },
    keywords: "movie film cinema anime watch 电影 追剧 观影 番剧",
    primitives: [
      { tag: "rect", attrs: { x: "4", y: "4", width: "16", height: "16", rx: "2" } },
      { tag: "path", attrs: { d: "M8 4v16" } },
      { tag: "path", attrs: { d: "M16 4v16" } },
      { tag: "path", attrs: { d: "M4 8h4" } },
      { tag: "path", attrs: { d: "M4 16h4" } },
      { tag: "path", attrs: { d: "M4 12h16" } },
      { tag: "path", attrs: { d: "M16 8h4" } },
      { tag: "path", attrs: { d: "M16 16h4" } },
    ],
  },
  {
    id: "coffee",
    category: "leisure",
    label: { zh: "咖啡时间", en: "Coffee Break" },
    keywords: "coffee cafe latte espresso 咖啡 续命 下午茶",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M3 14c.83 .642 2.077 1.017 3.5 1c1.423 .017 2.67 -.358 3.5 -1c.83 -.642 2.077 -1.017 3.5 -1c1.423 -.017 2.67 .358 3.5 1",
        },
      },
      { tag: "path", attrs: { d: "M8 3a2.4 2.4 0 0 0 -1 2a2.4 2.4 0 0 0 1 2" } },
      { tag: "path", attrs: { d: "M12 3a2.4 2.4 0 0 0 -1 2a2.4 2.4 0 0 0 1 2" } },
      { tag: "path", attrs: { d: "M3 10h14v5a6 6 0 0 1 -6 6h-2a6 6 0 0 1 -6 -6z" } },
      { tag: "path", attrs: { d: "M16.746 16.726a3 3 0 1 0 .252 -5.555" } },
    ],
  },
  {
    id: "cup",
    category: "leisure",
    label: { zh: "喝茶小憩", en: "Tea Time" },
    keywords: "tea cup drink break 茶 饮品 摸鱼",
    primitives: [
      { tag: "path", attrs: { d: "M5 11h14v-3h-14z" } },
      { tag: "path", attrs: { d: "M17.5 11l-1.5 10h-8l-1.5 -10" } },
      { tag: "path", attrs: { d: "M6 8v-1a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v1" } },
      { tag: "path", attrs: { d: "M15 5v-2" } },
    ],
  },
  {
    id: "utensils",
    category: "leisure",
    label: { zh: "觅食干饭", en: "Dining" },
    keywords: "food eat dinner lunch meal 吃饭 干饭 美食 探店",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M19 3v12h-5c-.023 -3.681 .184 -7.406 5 -12zm0 12v6h-1v-3m-10 -14v17m-3 -17v3a3 3 0 1 0 6 0v-3",
        },
      },
    ],
  },
  {
    id: "bike",
    category: "leisure",
    label: { zh: "骑行吹风", en: "Cycling" },
    keywords: "bike cycle ride bicycle 骑行 自行车 运动",
    primitives: [
      { tag: "circle", attrs: { cx: "5", cy: "18", r: "3" } },
      { tag: "circle", attrs: { cx: "19", cy: "18", r: "3" } },
      { tag: "path", attrs: { d: "M12 19v-4l-3 -3l5 -4l2 3h3" } },
      { tag: "circle", attrs: { cx: "17", cy: "5", r: "1" } },
    ],
  },
  {
    id: "run",
    category: "leisure",
    label: { zh: "运动健身", en: "Working Out" },
    keywords: "run fitness sport exercise gym 跑步 运动 健身",
    primitives: [
      { tag: "circle", attrs: { cx: "13", cy: "4", r: "1" } },
      { tag: "path", attrs: { d: "M4 17l5 1l.75 -1.5" } },
      { tag: "path", attrs: { d: "M15 21v-4l-4 -3l1 -6" } },
      { tag: "path", attrs: { d: "M7 12v-3l5 -1l3 3l3 1" } },
    ],
  },
  {
    id: "cat",
    category: "leisure",
    label: { zh: "撸猫日常", en: "With Cat" },
    keywords: "cat pet kitty animal 猫 撸猫 宠物",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M20 3v10a8 8 0 1 1 -16 0v-10l3.432 3.432a7.963 7.963 0 0 1 4.568 -1.432c1.769 0 3.403 .574 4.728 1.546z",
        },
      },
      { tag: "path", attrs: { d: "M2 16h5l-4 4" } },
      { tag: "path", attrs: { d: "M22 16h-5l4 4" } },
      { tag: "circle", attrs: { cx: "12", cy: "16", r: "1" } },
      { tag: "path", attrs: { d: "M9 11v.01" } },
      { tag: "path", attrs: { d: "M15 11v.01" } },
    ],
  },
  {
    id: "plant",
    category: "leisure",
    label: { zh: "慢生活", en: "Slow Living" },
    keywords: "plant leaf nature grow zen 植物 慢生活 养花 自然",
    primitives: [
      { tag: "path", attrs: { d: "M7 15h10v4a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2z" } },
      { tag: "path", attrs: { d: "M12 9a6 6 0 0 0 -6 -6h-3v2a6 6 0 0 0 6 6h3" } },
      { tag: "path", attrs: { d: "M12 11a6 6 0 0 1 6 -6h3v1a6 6 0 0 1 -6 6h-3" } },
      { tag: "path", attrs: { d: "M12 15v-6" } },
    ],
  },

  // ─── Mood & Life (12) ────────────────────────────────────────────────────────────────
  {
    id: "battery",
    category: "mood",
    label: { zh: "放空充电", en: "Recharging" },
    keywords: "battery recharge rest chill 充电 放空 休息",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M16 7h1a2 2 0 0 1 2 2v.5a.5 .5 0 0 0 .5 .5a.5 .5 0 0 1 .5 .5v3a.5 .5 0 0 1 -.5 .5a.5 .5 0 0 0 -.5 .5v.5a2 2 0 0 1 -2 2h-2",
        },
      },
      { tag: "path", attrs: { d: "M8 7h-2a2 2 0 0 0 -2 2v6a2 2 0 0 0 2 2h1" } },
      { tag: "path", attrs: { d: "M12 8l-2 4h3l-2 4" } },
    ],
  },
  {
    id: "moon",
    category: "mood",
    label: { zh: "深夜模式", en: "Night Owl" },
    keywords: "moon night late evening 深夜 夜晚 月亮 熬夜",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z",
        },
      },
    ],
  },
  {
    id: "sun",
    category: "mood",
    label: { zh: "晴朗心情", en: "Sunny Mood" },
    keywords: "sun sunny vacation holiday bright 晴朗 太阳 休假 心情好",
    primitives: [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "4" } },
      {
        tag: "path",
        attrs: {
          d: "M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7",
        },
      },
    ],
  },
  {
    id: "cloud-rain",
    category: "mood",
    label: { zh: "听雨发呆", en: "Rainy Day" },
    keywords: "rain cloud weather calm 下雨 听雨 发呆 雨天",
    primitives: [
      {
        tag: "path",
        attrs: { d: "M7 18a4.6 4.4 0 0 1 0 -9a5 4.5 0 0 1 11 2h1a3.5 3.5 0 0 1 0 7" },
      },
      { tag: "path", attrs: { d: "M11 13v2m0 3v2m4 -5v2m0 3v2" } },
    ],
  },
  {
    id: "home",
    category: "mood",
    label: { zh: "宅家日常", en: "At Home" },
    keywords: "home house stay wfh 宅家 在家 居家",
    primitives: [
      { tag: "path", attrs: { d: "M5 12l-2 0l9 -9l9 9l-2 0" } },
      { tag: "path", attrs: { d: "M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7" } },
      { tag: "path", attrs: { d: "M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6" } },
    ],
  },
  {
    id: "bed",
    category: "mood",
    label: { zh: "休眠补觉", en: "Resting" },
    keywords: "bed sleep nap rest afk 睡觉 休息 补觉 休眠",
    primitives: [
      { tag: "path", attrs: { d: "M3 7v11m0 -4h18m0 4v-8a2 2 0 0 0 -2 -2h-8v6" } },
      { tag: "circle", attrs: { cx: "7", cy: "10", r: "1" } },
    ],
  },
  {
    id: "heart",
    category: "mood",
    label: { zh: "满怀热爱", en: "Grateful" },
    keywords: "heart love joy happy 热爱 喜欢 开心 感恩",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572",
        },
      },
    ],
  },
  {
    id: "star",
    category: "mood",
    label: { zh: "高光时刻", en: "Highlight" },
    keywords: "star highlight milestone special 星星 高光 纪念",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873z",
        },
      },
    ],
  },
  {
    id: "flame",
    category: "mood",
    label: { zh: "干劲满满", en: "On Fire" },
    keywords: "flame fire streak passion 火焰 干劲 热情",
    primitives: [
      {
        tag: "path",
        attrs: {
          d: "M12 12c2 -2.96 0 -7 -1 -8c0 3.038 -1.773 4.741 -3 6c-1.226 1.26 -2 3.24 -2 5a6 6 0 1 0 12 0c0 -1.532 -1.056 -3.94 -2 -5c-1.786 3 -2.791 3 -4 2",
        },
      },
    ],
  },
  {
    id: "hourglass",
    category: "mood",
    label: { zh: "静候佳音", en: "Waiting" },
    keywords: "hourglass wait busy countdown 沙漏 等待 忙碌",
    primitives: [
      { tag: "path", attrs: { d: "M6.5 7h11" } },
      { tag: "path", attrs: { d: "M6.5 17h11" } },
      { tag: "path", attrs: { d: "M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1" } },
      { tag: "path", attrs: { d: "M6 4v2a6 6 0 1 0 12 0v-2a1 1 0 0 0 -1 -1h-10a1 1 0 0 0 -1 1" } },
    ],
  },
  {
    id: "clock",
    category: "mood",
    label: { zh: "平凡日常", en: "Everyday" },
    keywords: "clock time daily routine 时间 日常 时钟 平凡",
    primitives: [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
      { tag: "path", attrs: { d: "M12 7v5l3 3" } },
    ],
  },
  {
    id: "circle-dot",
    category: "mood",
    label: { zh: "在线活跃", en: "Online" },
    keywords: "dot online active status live 在线 活跃 状态",
    primitives: [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "2.5", fill: "currentColor" } },
    ],
  },
] as const satisfies readonly NowStatusIconDefinition[];

export type BuiltinNowStatusIcon = (typeof NOW_STATUS_ICON_DEFS)[number]["id"];
export type NowStatusIcon = "none" | BuiltinNowStatusIcon;
export type BuiltinNowStatusIconDef = (typeof NOW_STATUS_ICON_DEFS)[number];

const ICON_MAP = new Map<string, BuiltinNowStatusIconDef>(
  NOW_STATUS_ICON_DEFS.map((def) => [def.id, def]),
);

export function isNowStatusIcon(value: unknown): value is NowStatusIcon {
  return typeof value === "string" && (value === "none" || ICON_MAP.has(value));
}

export function getNowStatusIconDef(id: NowStatusIcon): BuiltinNowStatusIconDef | null {
  if (id === "none") return null;
  return ICON_MAP.get(id) ?? null;
}
