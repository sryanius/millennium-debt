/** 1단계 "네모 그래픽" 팔레트와 글꼴. 6단계에서 도트로 바뀌어도 이름은 유지. */
/**
 * 설계 해상도. 큰 화면(PC)은 640×360 으로 넓혀 글자·패널이 화면에서 차지하는 비율을 줄이고 지도를 더 보여 준다.
 * 폰처럼 작은 화면은 480×270(글자·버튼이 상대적으로 크다). 시작할 때 한 번 정한다.
 */
const HAS_WIN = typeof window !== 'undefined';
/** 가로로 든 화면의 긴 변·짧은 변(세로로 든 채 켜도 가로 기준으로 잡는다) */
const VW = HAS_WIN ? Math.max(window.innerWidth, window.innerHeight) : 480, VH = HAS_WIN ? Math.min(window.innerWidth, window.innerHeight) : 270;
const BIG = HAS_WIN && Math.min(VW / 640, VH / 360) >= 1.45;
export const H = BIG ? 360 : 270;
/**
 * 길쭉한 화면(요즘 폰 19.5:9 ~ 21:9)은 가로를 넓혀 좌우 검은 띠를 없앤다(2026-11-29). 16:9 보다 좁은 화면은 480(큰 화면 640) 그대로.
 * 화면 배치는 전부 W 기준(오른쪽 판은 W 에서 빼서)이라 넓어져도 맞는다.
 */
export const W = Math.round(H * Math.min(Math.max(VW / VH, 16 / 9), 21.5 / 9) / 2) * 2;
/** HD 렌더 배율: 설계는 480×270, 캔버스는 ×K(1440×810). UI 카메라를 K배로 두어 좌표는 그대로 쓴다. */
export const K = 3;
/** 초상 파일 키(public/art/portraits/<key>.png) */
export const PORTRAIT_KEYS = ['kael', 'brok', 'phoebe', 'ella', 'liesel', 'durin', 'tobias', 'rohan', 'oswin', 'shopkeeper', 'innkeeper', 'officer', 'clerk', 'guildmaster', 'healer', 'herald', 'alaric', 'isolde', 'leon', 'empress', 'recruiter', 'trader'];
/** 대사 창의 초상 이름 → 파일 키 */
export function portraitKey(label: string): string | null {
  const t = label;
  const table: [RegExp, string][] = [[/카엘/, 'kael'], [/브록/, 'brok'], [/피비/, 'phoebe'], [/엘라/, 'ella'], [/리젤/, 'liesel'], [/두린/, 'durin'], [/로한/, 'rohan'], [/알라릭/, 'alaric'], [/이졸데/, 'isolde'], [/레온/, 'leon'], [/황태후|시녀/, 'empress'], [/전령/, 'herald'], [/토비아스/, 'tobias'], [/오스윈/, 'oswin'], [/수녀|사제|치유/, 'healer'], [/장수|점주|상인/, 'shopkeeper'], [/술집/, 'innkeeper'], [/선장|문지기|경비|심판|사절|사관|수비/, 'officer'], [/길드/, 'guildmaster'], [/게시판|학자|서기/, 'clerk'], [/베라/, 'healer'], [/석문|상자/, 'kael']];
  for (const [re, k] of table) if (re.test(t)) return k;
  return null;
}

/** art/icons.png 프레임(16×16) — tools/pixel-samples.mjs 의 ICON 순서 */
export const ICON = { castleL: 0, castleM: 1, castleS: 2, gate: 3, port: 4, mine: 5, shrine: 6, trade: 7, rift: 8, flagBlue: 9, flagRed: 10, flagPurple: 11, flagGold: 12 } as const;
export function siteIcon(kind: string, size: number): number {
  if (kind === 'castle') return size >= 5 ? ICON.castleL : size >= 3 ? ICON.castleM : ICON.castleS;
  return ({ gate: ICON.gate, ward_tower: ICON.gate, port: ICON.port, mine: ICON.mine, shrine: ICON.shrine, trade_post: ICON.trade, rift: ICON.rift } as Record<string, number>)[kind] ?? ICON.trade;
}
/** art/units.png 프레임(12×16) — tools/pixel-samples.mjs 의 UNITS 순서 */
/** art/units.png 프레임(96×120, 캔버스 픽셀 1:1 → 화면에선 1/3 배 = 설계 32×40). 순서는 tools/sprites-ai.mjs 의 UNITS 와 같다 */
export const UNIT_W = 96, UNIT_H = 120;
/** 전장 배경(art/battle/<키>.jpg, 1440×810 = 화면 전체, tools/battlefields-paint.mjs). 전투가 시작될 때 그 한 장만 불러온다. 지형 글자(map.terrain) → 키 */
export const BATTLE_BG = ['plain', 'farm', 'forest', 'hills', 'mountain', 'swamp', 'shore', 'river', 'desert', 'snow', 'rift', 'siege'] as const;
export const TERRAIN_BG: Record<string, string> = { p: 'plain', R: 'farm', f: 'forest', h: 'hills', m: 'mountain', s: 'swamp', w: 'shore', W: 'shore', F: 'river', d: 'desert', n: 'snow', x: 'rift' };
/**
 * 거점에 맞는 전장 배경 키. 거점 자리의 글자는 거의 다 평지(p)라서 둘레 13×13 칸의 지형을 센다:
 * 평지는 0.6, 길(R)은 0.3 으로 낮춰 세고 가장 많은 것을 고른다. 항구는 물가, 광산은 산, 균열은 균열, 곡창·제도의 성은 농경지.
 */
export function battleBgKey(map: { width: number; height: number; terrain: string[] } | undefined, site: { x: number; y: number; kind: string; region: string; size?: number }): string {
  if (site.kind === 'port') return 'shore'; if (site.kind === 'mine') return 'mountain'; if (site.kind === 'rift') return 'rift';
  if (!map) return 'plain';
  const cnt: Record<string, number> = {}; const cx = Math.round(site.x), cy = Math.round(site.y);
  for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const y = cy + dy, x = cx + dx; if (y < 0 || y >= map.height || x < 0 || x >= map.width) continue; const ch = map.terrain[y][x]; cnt[ch] = (cnt[ch] ?? 0) + (ch === 'p' ? 0.6 : ch === 'R' ? 0.3 : 1); }
  let best = 'p', bestN = -1; for (const [ch, n] of Object.entries(cnt)) if (n > bestN) { bestN = n; best = ch; }
  if (best === 'p' && site.kind === 'castle' && (site.region === 'reg_r06' || site.region === 'reg_r01' || site.region === 'reg_r04')) return 'farm';
  return TERRAIN_BG[best] ?? 'plain';
}
/** 병사 그림(art/units.webp, 몸 키 약 205px)을 전장 설계 좌표에 놓을 때 배율 → 화면에서 키 약 45(설계) = 135px */
export const UNIT_SCALE = 0.22;
/** 지도 위 부대 표시용 배율(키 약 27) */
export const UNIT_SCALE_MAP = 0.13;
export const UNIT_FRAME: Record<string, number> = {
  kael: 0, brok: 1, phoebe: 2, ella: 3, liesel: 4, durin: 5,
  sword: 6, heavy: 7, ironclad: 8, crossbow: 9, longbow: 10, mage: 11, merchant: 12, bard: 13, mason: 14, spear: 15, axe: 16, cavalry: 17, horsearcher: 18, slinger: 19, ranger: 20, healer: 21, dancer: 22, carpenter: 23, scribe: 24,
  bandit: 25, banditArcher: 26, banditBoss: 27, rebel: 28, rebelCrossbow: 29, rebelCaptain: 30, priest: 31, escort: 32, golem: 33, spearman: 34,
};
/** 프레임 번호 → 병사 키(3D 모델 파일 이름 art/models/<키>.glb) */
export const UNIT_KEYS: string[] = Object.entries(UNIT_FRAME).sort((x, y) => x[1] - y[1]).map(e => e[0]);
/** 전투 대원 → 프레임. 적은 직업 이름으로 */
export function unitFrame(job: string, side: 'ally' | 'enemy', leaderId?: string, ranged = false): number {
  if (leaderId && UNIT_FRAME[leaderId] !== undefined) return UNIT_FRAME[leaderId];
  if (side === 'ally') return UNIT_FRAME[job] ?? (ranged ? UNIT_FRAME.crossbow : UNIT_FRAME.sword);
  if (/철갑/.test(job)) return UNIT_FRAME.ironclad;
  if (/사제/.test(job)) return UNIT_FRAME.priest;
  if (/대장/.test(job)) return UNIT_FRAME.rebelCaptain;
  if (/두목/.test(job)) return UNIT_FRAME.banditBoss;
  if (/석궁/.test(job)) return UNIT_FRAME.rebelCrossbow;
  if (/교단/.test(job)) return UNIT_FRAME.rebel;
  if (/창병/.test(job)) return UNIT_FRAME.spearman;
  if (/용병/.test(job)) return UNIT_FRAME.escort;
  if (/궁수/.test(job)) return UNIT_FRAME.banditArcher;
  return UNIT_FRAME.bandit;
}

/** 부드러운 한글 글꼴(Pretendard). 없는 기호는 Galmuri 로 넘어간다 */
export const FONT = 'Pretendard';
export const FONT_SMALL = 'Pretendard';
const FAMILY = 'Pretendard, Galmuri11, sans-serif';

export const C = {
  ink: '#17120d',
  paper: '#efe6d3',
  paperDark: '#cbbd9f',
  gold: '#f0c75e',
  goldDark: '#8a6a1c',
  red: '#e8695c',
  green: '#7fd05a',
  blue: '#6fb0f0',
  grey: '#a2977f',
  white: '#fbf6ea',
  panel: 0x241c15,
  panelLight: 0x4d4030,
  border: 0xe3b341,
  shadow: 0x000000,
  road: 0x8a6a3c,
  roadDark: 0x5a4424,
  castle: 0xe0b23c,
  gate: 0xb4b4b4,
  port: 0x6fa8e0,
  mine: 0x9a7a5a,
  shrine: 0xf0e0f0,
  tradePost: 0xd0a060,
  rift: 0xa050d0,
  flag: 0x3f6fa8,
  flagSel: 0xe0b23c,
  enemy: 0xb4302a,
};

export const SITE_COLOR: Record<string, number> = {
  castle: C.castle, gate: C.gate, port: C.port, mine: C.mine, ward_tower: C.gate, shrine: C.shrine, trade_post: C.tradePost, rift: C.rift,
};

export const REGION_COLOR: Record<string, number> = {
  reg_r01: 0x9b2335, reg_r02: 0x8a6d3b, reg_r03: 0x3f7f4f, reg_r04: 0xc08a1e, reg_r05: 0xd6a85a, reg_r06: 0x6b3fa0,
  reg_r07: 0x7a8a9a, reg_r08: 0x2a7a8a, reg_r09: 0x2f5d8a, reg_r10: 0x4a8ab0, reg_r11: 0x8a5a3a,
};

/** 글자는 렌더 배율(K)만큼 고해상도로 굽는다. 1 이면 11px 로 구운 뒤 늘려서 계단이 고르지 않다 */
/**
 * 글씨 높이(윗선·아랫선)를 PC 크롬에서 잰 값으로 못 박는다(2026-11-08).
 * Phaser 는 글자를 그려 보고 픽셀을 훑어 높이를 재는데, 안드로이드 웹뷰는 1~2px 크게 재서
 * 글씨가 아래로 밀려 소식 줄·창 제목 테두리 밖으로 삐져나갔다.
 */
export const TEXT = { fontFamily: FAMILY, fontSize: '11px', fontStyle: '600', color: C.paper, resolution: K, metrics: { ascent: 11, descent: 4, fontSize: 15 } } as const;
export const TEXT_SMALL = { fontFamily: FAMILY, fontSize: '9px', fontStyle: '600', color: C.paper, resolution: K, metrics: { ascent: 9, descent: 2, fontSize: 11 } } as const;
