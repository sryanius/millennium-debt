import Phaser from 'phaser';
import { ARENA, type Battle, type BattleUnit } from '../../core/battle';
import { ATTACK_MODE_LABEL, FORMATIONS } from '../../core/formation';
import type { Game } from '../../core/game';
import { levelOf } from '../../core/squad';
import { hash } from '../../core/market';
import { Window, makeButton, isTap } from '../Window';
import { drawFormation, formationMods, shortName } from '../formationView';
import { AUDIO } from '../audio';
import { nine } from '../skin';
import { FX_S, makeFx, numberSprite } from '../fx';
import { UNIT_FH, UNIT_FOOT, UNIT_FW, faceAvatar, unitAvatar, unitMeta } from '../unitArt';
import { C, H, K, TEXT, TEXT_SMALL, UNIT_KEYS, UNIT_SCALE, W, battleBgKey, unitFrame } from '../theme';
import type { Act, KindInfo, ScreenPos, Stage3D, UnitSpec } from '../battle3d';

/** 큰 화면(640×360)에서는 전장도 그만큼 크게 */
const F = H / 270;
/** 위 판(양쪽 무리) · 아래 판(기록·대원 카드·단추) */
const TOP_H = 28, DOCK_H = 50, DOCK_Y = H - DOCK_H;
const LOG_W = Math.round(92 * F), ACT_W = 58;
/** 싸움 계산 좌표(가로 ±100, 세로 ±50) → 3D 전장(m) */
const SX3 = 0.085, SZ3 = 0.072;

/**
 * 전투 화면(GDD §7.3): 화면 전체를 손그림 전장으로 덮는다.
 * 위에는 양쪽 무리의 체력, 아래에는 전투 기록 · 대원 카드 · 명령 단추. 전장을 누르면 멈추고 전투 명령 팝업.
 */
export class BattleScene extends Phaser.Scene {
  g!: Game;
  private battle: Battle | null = null;
  private dots = new Map<string, Dot>();
  /** 날아가는 화살·마법탄 */
  private shots: { img: Phaser.GameObjects.Image; x0: number; y0: number; x1: number; y1: number; t0: number; magic: boolean }[] = [];
  private now = 0; private elapsed = 0;
  private popup: Window | null = null;
  /** 3D 전장(battle3d.ts — three.js 를 끌고 오므로 첫 전투 때 불러온다). 못 쓰는 기기에서는 null 인 채 2D 그림으로 싸운다 */
  private stage: Stage3D | null = null; private stageFail = false;
  /** 이번 전투를 3D 로 그리고 있나 · 모델을 읽는 중인가 */
  private use3d = false; private loading3d = false; private loadText: Phaser.GameObjects.Text | null = null;
  private sp: ScreenPos = { x: 0, y: 0, top: 0, h: 0, on: false };
  /** 2D 전장에서만 보이는 것(바닥 칠·전장 그림·햇살·알갱이) */
  private flat: { setVisible(v: boolean): unknown }[] = [];
  /** 병사 띠: 배경의 빈 땅(지평선 아래 ~ 아래 판 위) */
  private cx = W / 2; private cy = 158 * F; private sx = 2.15 * (W / 480); private sy = 1.2 * F;
  /** 앞뒤 깊이 0(맨 뒤)~1(맨 앞) */
  private depthOf(u: BattleUnit): number { return Math.max(0, Math.min(1, (u.y + ARENA.ry) / (ARENA.ry * 2))); }
  /** 깊이에 따른 크기 배율: 뒤 0.8배 ~ 앞 1.18배 */
  private persp(u: BattleUnit): number { return (0.8 + 0.38 * this.depthOf(u)) * F; }
  private bg!: Phaser.GameObjects.Image; private bgFill!: Phaser.GameObjects.Rectangle; private bgWant = ''; private bgKey = '';
  private fxLayer!: Phaser.GameObjects.Container; private motes: { img: Phaser.GameObjects.Image; vx: number; vy: number; ph: number }[] = [];
  // 위 판
  private hud!: Phaser.GameObjects.Graphics; private hudKey = '';
  private eName!: Phaser.GameObjects.Text; private eSub!: Phaser.GameObjects.Text; private aName!: Phaser.GameObjects.Text; private aSub!: Phaser.GameObjects.Text; private clock!: Phaser.GameObjects.Text;
  private eFace: Phaser.GameObjects.Image | null = null; private aFace: Phaser.GameObjects.Image | null = null; private speedBtn!: Phaser.GameObjects.Container;
  // 아래 판
  private logLines: Phaser.GameObjects.Text[] = []; private logSeen = -1;
  private cards: Card[] = []; private cardLayer!: Phaser.GameObjects.Container;
  private resultShown = false;
  onResultClosed?: () => void;

  constructor() { super('battle'); }
  create(): void {
    this.g = this.registry.get('game') as Game;
    this.cameras.main.setZoom(K).centerOn(W / 2, H / 2);
    makeFx(this);
    // 바닥: 그림이 올 때까지 지형색, 그 위에 전장 그림(화면 전체)
    this.bgFill = this.add.rectangle(-8, -8, W + 16, H + 16, 0x6a5a3a).setOrigin(0).setDepth(0); // 화면이 흔들려도 뒤 지도가 안 보이게 조금 넘치게
    this.bg = this.add.image(-6, -4, '__DEFAULT').setOrigin(0).setDepth(1).setVisible(false);
    // 전장 누르기 = 멈춤 + 명령 팝업. 화면 전체를 덮어 아래(지도·UI)로 누름이 새지 않게 한다
    const hit = this.add.rectangle(0, 0, W, H, 0, 0).setOrigin(0).setInteractive().setDepth(2);
    hit.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => ev.stopPropagation());
    hit.on('pointerup', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); if (isTap(p) && this.battle && !this.battle.result && !this.popup) this.openCommands(); });
    // 분위기: 햇살 · 떠다니는 빛 알갱이 · 가장자리 어둡게(병사 위)
    this.flat.push(this.bgFill, this.add.image(0, 0, 'fx_rays').setOrigin(0).setDisplaySize(W, H).setDepth(7).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.7));
    for (let i = 0; i < 18; i++) { const img = this.add.image(Math.random() * W, 60 * F + Math.random() * (DOCK_Y - 70 * F), 'fx_dot').setScale(FX_S * (0.35 + Math.random() * 0.5)).setDepth(7).setBlendMode(Phaser.BlendModes.ADD); this.motes.push({ img, vx: 5 + Math.random() * 9, vy: -(2 + Math.random() * 4), ph: Math.random() * 6.28 }); this.flat.push(img); }
    this.add.image(0, 0, 'fx_vig').setOrigin(0).setDisplaySize(W, H).setDepth(7.5);
    this.fxLayer = this.add.container(0, 0).setDepth(8);
    this.buildTop(); this.buildDock();
    this.scene.sleep();
  }

  // ───── 위 판: 적 무리 ← 체력 ⚔ 체력 → 아군 부대 ─────
  private topW = W - 8 - ACT_W - 4;
  private buildTop(): void {
    const x0 = 4, y0 = 4, pw = this.topW, mid = x0 + pw / 2;
    nine(this, x0, y0, pw, TOP_H, 'sk_panel').setDepth(10);
    nine(this, x0 + 4, y0 + 4, 20, 20, 'sk_card_red').setDepth(10); nine(this, x0 + pw - 24, y0 + 4, 20, 20, 'sk_card_gold').setDepth(10);
    this.eName = this.add.text(x0 + 28, y0 + 2.5, '', { ...TEXT, fontStyle: '800', color: C.white }).setDepth(11);
    this.eSub = this.add.text(mid - 26, y0 + 4.5, '', { ...TEXT_SMALL, color: C.paperDark }).setOrigin(1, 0).setDepth(11);
    this.aName = this.add.text(x0 + pw - 28, y0 + 2.5, '', { ...TEXT, fontStyle: '800', color: C.white }).setOrigin(1, 0).setDepth(11);
    this.aSub = this.add.text(mid + 26, y0 + 4.5, '', { ...TEXT_SMALL, color: C.paperDark }).setDepth(11);
    nine(this, mid - 21, y0 + 6, 42, 16, 'sk_pill').setDepth(10);
    this.clock = this.add.text(mid, y0 + 14, '0:00', { ...TEXT_SMALL, fontStyle: '800', color: '#f6d98a' }).setOrigin(0.5).setDepth(11);
    this.hud = this.add.graphics().setDepth(11);
    // 오른쪽: 속도 · 명령
    const bx = W - 4 - ACT_W;
    this.speedBtn = makeButton(this, bx, y0, '▶1', () => { const c = this.g.clock; c.speed = c.speed === 1 ? 2 : c.speed === 2 ? 4 : 1; }, { w: 27, h: TOP_H - 1, small: true }).setDepth(10);
    makeButton(this, bx + 30, y0, '명령', () => { if (this.battle && !this.battle.result && !this.popup) this.openCommands(); }, { w: 28, h: TOP_H - 1, small: true }).setDepth(10);
  }
  /** 무리 체력 막대(가운데에서 바깥으로 닳는다) */
  private drawBars(er: number, ar: number): void {
    const key = Math.round(er * 200) + ':' + Math.round(ar * 200); if (key === this.hudKey) return; this.hudKey = key;
    const x0 = 4, y = 4 + 19.5, pw = this.topW, mid = x0 + pw / 2, h = 4.6; const g = this.hud; g.clear();
    const l0 = x0 + 28, l1 = mid - 25, r0 = mid + 25, r1 = x0 + pw - 28;
    g.fillStyle(0x0e0a06, 0.75).fillRoundedRect(l0 - 0.6, y - 0.6, l1 - l0 + 1.2, h + 1.2, 2.6).fillRoundedRect(r0 - 0.6, y - 0.6, r1 - r0 + 1.2, h + 1.2, 2.6);
    const lw = (l1 - l0) * er, rw = (r1 - r0) * ar;
    if (lw > 1.5) g.fillStyle(0xe8695c, 1).fillRoundedRect(l1 - lw, y, lw, h, 2.2).fillStyle(0xffb4a0, 0.55).fillRoundedRect(l1 - lw + 1, y + 0.6, Math.max(0, lw - 2), 1.2, 0.6);
    if (rw > 1.5) g.fillStyle(0x62a3ea, 1).fillRoundedRect(r0, y, rw, h, 2.2).fillStyle(0xc4e0ff, 0.55).fillRoundedRect(r0 + 1, y + 0.6, Math.max(0, rw - 2), 1.2, 0.6);
  }

  // ───── 아래 판: 기록 · 대원 카드 · 단추 ─────
  private buildDock(): void {
    nine(this, -8, DOCK_Y, W + 16, DOCK_H + 10, 'sk_panel').setDepth(10);
    this.add.rectangle(0, DOCK_Y + 0.3, W, 2 / K, 0xe3b341, 0.6).setOrigin(0).setDepth(10);
    const swallow = this.add.rectangle(0, DOCK_Y, W, DOCK_H, 0, 0).setOrigin(0).setInteractive().setDepth(10);
    swallow.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => ev.stopPropagation());
    swallow.on('pointerup', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => ev.stopPropagation());
    for (let i = 0; i < 3; i++) this.logLines.push(this.add.text(7, DOCK_Y + 8 + i * 12, '', { ...TEXT_SMALL, color: i === 2 ? C.white : C.grey }).setDepth(11).setAlpha(i === 2 ? 1 : 0.55 + i * 0.2));
    this.cardLayer = this.add.container(0, 0).setDepth(11);
    const bx = W - 4 - ACT_W;
    makeButton(this, bx, DOCK_Y + 6, '대열·명령', () => { if (this.battle && !this.battle.result && !this.popup) this.openOrders(); }, { w: ACT_W, h: 18, small: true }).setDepth(11);
    makeButton(this, bx, DOCK_Y + 27, '전체 퇴각', () => { const b = this.battle; if (b && !b.result && !this.popup) b.retreatAll(); }, { w: ACT_W, h: 18, small: true, color: 0x7a342c }).setDepth(11);
  }
  /** 아군 대원 카드: 5명까지는 큰 카드 한 줄, 넘으면 작은 카드 두 줄 */
  private buildCards(b: Battle): void {
    this.cardLayer.removeAll(true); this.cards = [];
    const list = b.allies.filter(u => !u.wall); const n = list.length; if (!n) return;
    const x0 = 7 + LOG_W + 5, avail = W - 4 - ACT_W - 5 - x0; const two = n > 5; const per = two ? Math.ceil(n / 2) : n; const gap = 3;
    const cw = Math.min(two ? 80 : 74, Math.floor((avail - gap * (per - 1)) / per)); const ch = two ? 19 : 40; const top = DOCK_Y + (two ? 5 : 5.5);
    const total = per * cw + (per - 1) * gap; const left = x0 + Math.max(0, (avail - total) / 2);
    list.forEach((u, i) => {
      const x = Math.round(left + (i % per) * (cw + gap)), y = top + Math.floor(i / per) * (ch + 2.5);
      const bgc = nine(this, x, y, cw, ch, u.isLeader ? 'sk_card_gold' : 'sk_card'); const av = two ? 13 : 17;
      const frame = this.frameOf(u); const face = (u.isLeader ? faceAvatar(this, x + 3, y + 3, av, b.squad.id) : null) ?? unitAvatar(this, x + 3, y + 3, av, frame);
      const tx = x + av + 6; const lv = u.person && !u.isLeader ? levelOf(u.person.stats.e) : 0;
      const name = this.add.text(tx, y + (two ? 1.2 : 2), '', { ...TEXT_SMALL, fontStyle: '700', color: u.isLeader ? '#f6d98a' : C.white });
      let nm = shortName(u.name, 7); name.setText(nm); while (name.width > cw - av - 9 && nm.length > 1) { nm = nm.slice(0, -1); name.setText(nm); }
      const objs: Phaser.GameObjects.GameObject[] = [bgc, face, name];
      let hpText: Phaser.GameObjects.Text | null = null;
      if (!two) { const sub = this.add.text(tx, y + 12, u.isLeader ? '부대장' : u.job + (lv > 0 ? ' ' + lv + '단계' : ''), { ...TEXT_SMALL, color: C.grey }); let s = sub.text; while (sub.width > cw - av - 8 && s.length > 1) { s = s.slice(0, -1); sub.setText(s); } objs.push(sub); hpText = this.add.text(x + cw - 3, y + ch - 3, '', { ...TEXT_SMALL, color: C.paperDark }).setOrigin(1, 1); objs.push(hpText); }
      const bx = two ? tx : x + 3, by = two ? y + 13.2 : y + ch - 8.6, bw = two ? cw - av - 9 : cw - 6 - 41;
      const barBg = this.add.rectangle(bx, by, bw, two ? 3 : 3.6, 0x0e0a06, 0.8).setOrigin(0); const bar = this.add.rectangle(bx + 0.4, by + 0.4, bw - 0.8, two ? 2.2 : 2.8, 0x7fd05a).setOrigin(0);
      objs.push(barBg, bar); this.cardLayer.add(objs);
      const hk = K; bgc.setInteractive(new Phaser.Geom.Rectangle(0, 0, cw * hk, ch * hk), Phaser.Geom.Rectangle.Contains);
      bgc.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => ev.stopPropagation());
      bgc.on('pointerup', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); if (isTap(p) && this.battle && !this.battle.result && !this.popup) this.openUnit(u); });
      this.cards.push({ u, bg: bgc, bar, bw: bw - 0.8, hpText, objs, key: '' });
    });
  }
  private frameOf(u: BattleUnit): number {
    const leaderId = u.isLeader ? this.battle!.squad.id : u.person?.job === 'golem' ? 'golem' : undefined;
    return unitFrame(u.person?.job ?? u.job, u.side, leaderId, u.range > 0);
  }

  get current(): Battle | null { return this.battle; }
  /** UIScene 이 전투 시작을 알리면 깨운다 */
  begin(b: Battle): void {
    this.battle = b; this.resultShown = false; this.elapsed = 0; this.logSeen = -1; this.hudKey = '';
    for (const s of this.shots) s.img.destroy(); this.shots = [];
    for (const d of this.dots.values()) d.c.destroy(); this.dots.clear(); this.fxLayer.removeAll(true);
    for (const u of b.units) this.makeDot(u);
    this.popup?.destroy(); this.popup = null;
    this.drawFloor();
    void this.start3d(b);
    // 위 판 글자·얼굴
    this.eName.setText(b.enemyName + (b.kind === 'siege' ? ' · 공성전' : '')); this.aName.setText(b.squad.name);
    this.eFace?.destroy(); this.aFace?.destroy();
    const boss = b.enemies.find(u => !u.wall && /두목|대장/.test(u.job)) ?? b.enemies.find(u => !u.wall);
    this.eFace = boss ? unitAvatar(this, 9, 9, 18, this.frameOf(boss)).setDepth(11) : null;
    this.aFace = (faceAvatar(this, 4 + this.topW - 23, 9, 18, b.squad.id) ?? unitAvatar(this, 4 + this.topW - 23, 9, 18, this.frameOf(b.allies[0])))?.setDepth(11) ?? null;
    this.buildCards(b); for (const t of this.logLines) t.setText('');
  }
  /** 이 전투가 벌어지는 땅의 종류(전장 분위기 키) */
  private terrainKey(): string {
    const g = this.g; const sq = g.squads[g.battleSquad] ?? g.squad; const siteId = sq.siteId ?? (sq.pos.kind === 'road' ? sq.pos.to : null);
    return this.battle?.kind === 'siege' ? 'siege' : siteId ? battleBgKey(g.world.map, g.world.site(siteId)) : 'plain';
  }
  private actOf(u: BattleUnit): Act { return u.heal > 0 || /마법|사제/.test(u.job) || u.person?.job === 'mage' ? 'cast' : u.range > 0 ? 'bow' : 'melee'; }
  /** 3D 전장을 켠다: 처음이면 battle3d(three.js)를 불러오고, 병사 모델이 다 올 때까지 싸움을 멈춰 둔다. 실패하면 2D 그대로 */
  private async start3d(b: Battle): Promise<void> {
    this.set3d(false);
    if (this.stageFail || new URLSearchParams(location.search).has('2d')) return;
    this.loading3d = true; b.paused = true;
    this.loadText?.destroy(); this.loadText = this.add.text(W / 2, 70 * F, '전장으로 가는 중…', { ...TEXT, color: '#f6d98a', stroke: '#1a1008', strokeThickness: 3 }).setOrigin(0.5).setDepth(9);
    try {
      if (!this.stage) {
        const m = await import('../battle3d');
        const parent = this.game.canvas.parentElement!; this.stage = new m.Stage3D(parent, W, H, K);
        const fit = () => this.stage?.fit(this.game.canvas); fit(); this.scale.on('resize', fit); window.addEventListener('resize', () => setTimeout(fit, 150));
      }
      const info = (this.cache.json.get('units3d') ?? {}) as Record<string, KindInfo>;
      const specs: UnitSpec[] = b.units.map(u => ({ id: u.id, kind: UNIT_KEYS[this.frameOf(u)] ?? 'sword', side: u.side, act: this.actOf(u), leader: u.isLeader, wall: u.wall }));
      this.stage.fit(this.game.canvas);
      await this.stage.begin(this.terrainKey(), specs, info);
      if (this.battle !== b) return; // 그새 다른 전투로 넘어갔다
      this.set3d(true);
    } catch (e) { console.warn('[3D] 전장을 못 켰다 — 2D 로 싸운다', e); this.stageFail = true; this.stage?.end(); }
    finally { if (this.battle === b) { this.loading3d = false; this.loadText?.destroy(); this.loadText = null; if (!this.popup) b.paused = false; this.banner('교전 시작'); } }
  }
  /** 3D 로 그릴 때는 2D 병사·전장 그림을 숨기고, 뒤의 지도·UI 장면도 그리지 않는다(뒤 캔버스가 비쳐 보이게) */
  private set3d(on: boolean): void {
    this.use3d = on;
    for (const o of this.flat) o.setVisible(!on); this.bg.setVisible(!on && this.bgKey !== '');
    this.scene.setVisible(!on, 'map'); this.scene.setVisible(!on, 'ui');
    for (const d of this.dots.values()) { d.shadow.setVisible(!on && d.body instanceof Phaser.GameObjects.Image); d.ring?.setVisible(!on); if (d.body instanceof Phaser.GameObjects.Image) d.body.setVisible(!on); else d.body.setAlpha(on ? 0.001 : 1); d.hit.setVisible(on); }
    if (!on) this.stage?.end();
  }
  /** 화면에서 그 병사의 키(설계 px) */
  private tall(u: BattleUnit): number {
    if (this.use3d && this.stage) return Math.max(8, (u.wall ? this.stage.wallScreen(this.sp) : this.stage.screenOf(u.id, this.sp)).h);
    return (this.dots.get(u.id)?.bodyH ?? 40) * (u.wall ? 1 : this.persp(u));
  }
  /** 싸우는 거점의 지형에 맞는 전장 그림(art/battle/<지형>.jpg). 공성전은 성벽 앞. 한 장씩만 올려 둔다(폰 그래픽 메모리) */
  private drawFloor(): void {
    const g = this.g; const sq = g.squads[g.battleSquad] ?? g.squad; const siteId = sq.siteId ?? (sq.pos.kind === 'road' ? sq.pos.to : null);
    const key = this.battle?.kind === 'siege' ? 'siege' : siteId ? battleBgKey(g.world.map, g.world.site(siteId)) : 'plain';
    const FILL: Record<string, number> = { plain: 0x7f9a4c, farm: 0xd0a850, forest: 0x5a6a38, hills: 0x7a7038, mountain: 0x6a625a, swamp: 0x6a6238, shore: 0xd0b080, river: 0xa89a58, desert: 0xd8a868, snow: 0xdfe6ee, rift: 0x3a2c48, siege: 0xb08a58 };
    this.bgFill.setFillStyle(FILL[key] ?? 0x6a5a3a);
    const tk = 'bfp_' + key; this.bgWant = tk;
    const apply = () => {
      if (this.bgWant !== tk || !this.textures.exists(tk)) return;
      this.bg.setTexture(tk).setDisplaySize(W + 12, H + 8).setVisible(true);
      if (this.bgKey && this.bgKey !== tk && this.textures.exists(this.bgKey)) this.textures.remove(this.bgKey);
      this.bgKey = tk;
    };
    if (this.textures.exists(tk)) { apply(); return; }
    this.bg.setVisible(false);
    this.load.image(tk, 'art/battle/' + key + '.jpg'); this.load.once('complete', apply); this.load.start();
  }
  /** 전장 좌표 → 화면. 뒤쪽은 가로도 좁아져 땅이 멀어지는 느낌(사다리꼴) */
  private toScreen(u: BattleUnit): { x: number; y: number } { const k = 0.84 + 0.3 * this.depthOf(u); return { x: this.cx + u.x * this.sx * k, y: this.cy + u.y * this.sy }; }
  /** 화면에 그리는 자리(벌려 선 만큼 더한 것) */
  private posOf(u: BattleUnit): { x: number; y: number } {
    if (this.use3d && this.stage) { const p = u.wall ? this.stage.wallScreen(this.sp) : this.stage.screenOf(u.id, this.sp); return { x: p.x, y: p.y }; }
    const d = this.dots.get(u.id); return d ? { x: d.bx + d.sepX, y: d.by + d.sepY } : this.toScreen(u);
  }
  private makeDot(u: BattleUnit): void {
    const c = this.add.container(0, 0);
    const ally = u.side === 'ally';
    const frame = this.frameOf(u); const meta = unitMeta(this, frame);
    const tint = ally && !u.isLeader && u.person ? [0xffffff, 0xffe9d6, 0xe2f2ff, 0xeaffe0, 0xfff4c8, 0xf3e2ff, 0xffe2e2, 0xe0fff6][hash(u.person.id) % 8] : 0xffffff;
    const body: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle = u.wall
      ? this.add.rectangle(0, -20 * F, 14 * F, 56 * F, 0x8a8278, 0.3).setStrokeStyle(1, 0x3a3028, 0.5)
      : this.add.image(0, 0, 'units', frame).setOrigin(0.5, UNIT_FOOT).setScale(UNIT_SCALE).setFlipX(ally).setTint(tint); // 그림은 오른쪽을 본다 → 아군(오른쪽에 섬)은 뒤집어 적을 본다
    const shadow = this.add.image(0, 0, 'fx_shadow').setScale(FX_S * 1.25).setVisible(!u.wall);
    const ring = u.isLeader ? this.add.image(0, 0, 'fx_ring').setScale(FX_S * 1.2) : null;
    const bw = (u.isLeader || /두목|대장/.test(u.job) ? 20 : 15) * F;
    const barBg = this.add.rectangle(-bw / 2 - 0.5, 0, bw + 1, 3.4, 0x120c06, 0.85).setOrigin(0, 0.5);
    const bar = this.add.rectangle(-bw / 2, 0, bw, 2.4, ally ? 0x7fd05a : 0xe8695c).setOrigin(0, 0.5);
    const lv = u.person && !u.isLeader ? levelOf(u.person.stats.e) : 0;
    const label = u.wall ? '성벽' : u.isLeader ? '★ ' + shortName(u.name, 4) : /두목|대장/.test(u.job) ? u.job : lv >= 6 ? '★★' : lv >= 3 ? '★' : '';
    const mark = this.add.text(0, 0, label, { ...TEXT_SMALL, fontStyle: '800', color: ally ? '#f6d98a' : '#ffb9a6', stroke: '#1a1008', strokeThickness: 2.4 }).setOrigin(0.5, 1);
    // 3D 전장에서 병사를 누르는 자리(보이지 않는 네모, 매 화면 병사 키에 맞춘다)
    const hit = this.add.rectangle(0, 0, 20, 40, 0, 0).setOrigin(0.5, 1).setVisible(false);
    hit.setInteractive(new Phaser.Geom.Rectangle(0, 0, 20, 40), Phaser.Geom.Rectangle.Contains);
    hit.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => ev.stopPropagation());
    hit.on('pointerup', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); if (isTap(p) && this.battle && !this.battle.result && !this.popup) this.openUnit(u); });
    c.add(ring ? [ring, shadow, body, hit, barBg, bar, mark] : [shadow, body, hit, barBg, bar, mark]); c.setDepth(5);
    if (u.wall) body.setInteractive({ useHandCursor: true });
    else body.setInteractive(new Phaser.Geom.Rectangle(UNIT_FW / 2 - 52, UNIT_FH * UNIT_FOOT - meta.h - 4, 104, meta.h + 6), Phaser.Geom.Rectangle.Contains);
    body.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => ev.stopPropagation());
    body.on('pointerup', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); if (isTap(p) && this.battle && !this.battle.result && !this.popup) this.openUnit(u); });
    this.dots.set(u.id, { c, body, hit, bar, barBg, mark, bw, shadow, ring, tint, bodyH: u.wall ? 46 * F : meta.h * UNIT_SCALE, ph: Math.random() * 6.28, bx: 0, by: 0, sepX: 0, sepY: 0, fx: 0, fy: 0, px: u.x, py: u.y, prevFlash: u.flash, prevHit: u.hitFlash, prevHp: u.hp, flashUntil: 0, deadAt: 0, walk: 0 });
  }

  // ───── 효과 ─────
  private banner(s: string): void {
    const t = this.add.text(W / 2, 62 * F, s, { ...TEXT, fontSize: '22px', fontStyle: '900', color: '#ffe07a', stroke: '#5a2408', strokeThickness: 5, metrics: undefined }).setOrigin(0.5).setDepth(9).setScale(1.8).setAlpha(0);
    this.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 160, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: t, alpha: 0, delay: 800, duration: 260, onComplete: () => t.destroy() });
  }
  /** 베는 빛 */
  private slash(x: number, y: number, dir: number): void {
    const s = this.add.image(x, y, 'fx_slash').setScale(FX_S * 0.5 * F).setBlendMode(Phaser.BlendModes.ADD).setAngle(dir > 0 ? Phaser.Math.Between(-30, 10) : Phaser.Math.Between(150, 190)).setFlipY(dir < 0);
    this.fxLayer.add(s);
    this.tweens.add({ targets: s, scale: FX_S * 1.25 * F, angle: s.angle + 40 * dir, alpha: 0, duration: 230, ease: 'Cubic.easeOut', onComplete: () => s.destroy() });
  }
  /** 맞은 자리: 불티 + 발밑 먼지 + 피해 숫자 */
  private impact(x: number, y: number, footY: number, dmg: number, big: boolean, dir: number): void {
    for (let i = 0; i < (big ? 7 : 4); i++) {
      const sp = this.add.image(x, y, 'fx_dot').setScale(FX_S * (big ? 1.3 : 0.9)).setBlendMode(Phaser.BlendModes.ADD); this.fxLayer.add(sp);
      const a = Math.random() * 6.28, d = (10 + Math.random() * (big ? 26 : 14)) * F;
      this.tweens.add({ targets: sp, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, scale: FX_S * 0.2, alpha: 0, duration: 380, ease: 'Cubic.easeOut', onComplete: () => sp.destroy() });
    }
    for (let i = 0; i < 3; i++) {
      const p = this.add.image(x + (Math.random() - 0.5) * 12, footY - 1, 'fx_puff').setScale(FX_S * 0.6); this.fxLayer.add(p);
      this.tweens.add({ targets: p, x: p.x + dir * (4 + Math.random() * 12), y: footY - 4 - Math.random() * 8, scale: FX_S * 1.7, alpha: 0, duration: 520, ease: 'Cubic.easeOut', onComplete: () => p.destroy() });
    }
    if (dmg >= 1) this.floatNum(x + (Math.random() - 0.5) * 8, y - 6 * F, String(dmg), big ? 'g' : 'w', big ? 1.5 : 1);
    if (big) { if (this.use3d) this.stage?.shake(0.07); else this.cameras.main.shake(120, 0.0011); } // 세기 × 화면 폭 × 배율(K) 만큼 흔들린다 → 설계 3px 안팎
  }
  private floatNum(x: number, y: number, s: string, style: 'w' | 'g' | 'h', size: number): void {
    const z = 0.54 * size * F; const n = numberSprite(this, s, style).setPosition(x, y).setScale(0.5 * z); this.fxLayer.add(n);
    this.tweens.add({ targets: n, scale: 1.25 * z, y: y - 7 * F, duration: 110, ease: 'Cubic.easeOut', onComplete: () => this.tweens.add({ targets: n, scale: z, y: y - 20 * F, alpha: { from: 1, to: 0 }, duration: 620, ease: 'Sine.easeIn', onComplete: () => n.destroy() }) });
  }
  private healFx(x: number, y: number, h: number, amount: number): void {
    for (let i = 0; i < 5; i++) {
      const p = this.add.image(x + (Math.random() - 0.5) * 22 * F, y - Math.random() * h * 0.7, 'fx_heal').setScale(FX_S * 1.2).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD); this.fxLayer.add(p);
      this.tweens.add({ targets: p, y: p.y - 20 * F, alpha: { from: 1, to: 0 }, delay: i * 55, duration: 700, ease: 'Cubic.easeOut', onComplete: () => p.destroy() });
    }
    this.floatNum(x, y - h * 0.6, '+' + amount, 'h', 1);
  }

  // ───── 명령 팝업(원작: 전투명령 / 전체퇴각 / 개별퇴각 / 전투재개) ─────
  private openPopup(w: number, h: number, title: string): Window {
    this.popup?.destroy();
    const win = new Window(this, Math.round((W - w) / 2), Math.round((H - h) / 2), w, h, title, { closable: false });
    win.setDepth(50); this.popup = win; this.battle!.paused = true; return win;
  }
  private closePopup(resume = true): void { this.popup?.destroy(); this.popup = null; if (this.loading3d) return; if (resume && this.battle) this.battle.resume(); }
  private openCommands(): void {
    const w = this.openPopup(180, 18 + 4 + 4 * 28 + 6, '전투 중');
    w.menu([
      { label: '전투명령', onClick: () => this.openOrders() },
      { label: '전체퇴각', onClick: () => { this.battle!.retreatAll(); this.closePopup(); } },
      { label: '개별퇴각', onClick: () => { this.closePopup(false); this.hint('후퇴시킬 대원을 클릭'); } },
      { label: '전투재개', onClick: () => this.closePopup() },
    ], { h: 24 });
  }
  /** 전투명령 하위 메뉴(원작 미확인 → 우리 설계): 대열 8종 + 공격 방식 */
  private openOrders(): void {
    const b = this.battle!;
    const w = this.openPopup(470, 214, '전투명령 — 대열 / 공격 방식');
    FORMATIONS.forEach((f, i) => {
      const x = 6 + (i % 4) * 76, y = 4 + Math.floor(i / 4) * 26;
      w.button(x, y, f.name, () => { b.setFormation(f.id); this.openOrders(); }, { w: 72, h: 22, small: true, selected: b.formation.id === f.id });
    });
    const desc = w.small(6, 56, '▶ ' + b.formation.name + ': ' + b.formation.desc, { color: C.gold, wordWrap: { width: 300 } });
    formationMods(w, 6, Math.min(72, 56 + desc.height), b.formation);
    drawFormation(w, 312, 4, 148, 102, b.formation, b.squad.people);
    (['melee', 'ranged', 'siege'] as const).forEach((m, i) => w.button(6 + i * 76, 84, ATTACK_MODE_LABEL[m], () => { b.setAttackMode(m); this.openOrders(); }, { w: 72, h: 22, disabled: m === 'siege' && b.kind !== 'siege', selected: b.attackMode === m }));
    w.small(6, 112, '사격: 사격 대원이 자리를 지키며 쏜다 · 백병전: 전원 돌격 · 공성: 성벽에 피해 ×3(점령지 탈환전에서만). 성벽이 선 동안 수비대는 방어 ×1.5.', { color: C.grey, wordWrap: { width: 300 } });
    w.button(w.bw - 96, w.bodyH - 30, '전투재개', () => this.closePopup(), { w: 84, h: 24 });
  }
  /** 대원 정보 팝업(원작 확인: 이름·HP·능력치 + 후퇴. 적도 클릭 가능) */
  private openUnit(u: BattleUnit): void {
    const w = this.openPopup(270, 126, u.name + ' (' + u.job + ')');
    if (!u.wall) { w.card(6, 4, 38, 38, u.side === 'ally' ? (u.isLeader ? 'gold' : '') : 'red'); w.avatar(8, 6, 34, u.isLeader ? { key: this.battle!.squad.id, frame: this.frameOf(u) } : { frame: this.frameOf(u) }); }
    const r = Math.max(0, u.hp / u.maxHp); const X = u.wall ? 6 : 50;
    w.text(X, 3, '체력 ' + Math.max(0, Math.round(u.hp)) + '/' + u.maxHp, { fontStyle: '800', color: C.white }); w.bar(X + 78, 9, 110, 5, r, u.side === 'enemy' ? 0xe8695c : r > 0.5 ? 0x7fd05a : r > 0.25 ? 0xe0c050 : 0xe8695c);
    w.small(X, 19, '공격 ' + u.atk + '   방어 ' + u.def + '   피로 ' + u.fatigue + '   회복약 ' + u.potions, { color: C.paper });
    w.small(X, 31, (u.range > 0 ? '사격 사거리 ' + u.range : '백병') + '   상태 ' + ({ fight: '교전', retreat: '후퇴 중', fled: '이탈', dead: '전사' } as const)[u.state], { color: C.paperDark });
    if (u.person) { const s = u.person.stats; w.small(6, 48, levelOf(s.e) + '단계(경험 ' + s.e + ') · 상업 ' + s.t + ' · 공연 ' + s.p + ' · 건축 ' + s.b, { color: C.grey }); }
    if (u.side === 'ally' && u.state === 'fight') w.button(6, w.bodyH - 30, '후퇴', () => { this.battle!.retreatUnit(u.id); this.closePopup(); }, { w: 70, h: 24, color: 0x5a3a2a });
    w.button(w.bw - 96, w.bodyH - 30, '전투재개', () => this.closePopup(), { w: 84, h: 24 });
  }
  private hintText?: Phaser.GameObjects.Text;
  private hint(s: string): void { this.hintText?.destroy(); this.hintText = this.add.text(W / 2, 40, s, { ...TEXT, backgroundColor: '#000a', padding: { x: 4, y: 2 } }).setOrigin(0.5, 0).setDepth(60); this.time.delayedCall(1500, () => this.hintText?.destroy()); }

  private openResult(): void {
    const b = this.battle!; this.resultShown = true; AUDIO.sfx(b.result === 'victory' ? 'win' : 'lose', 1);
    const won = b.result === 'victory';
    const w = this.openPopup(348, 176, won ? '승리' : b.result === 'retreat' ? '퇴각' : '패배');
    // 왼쪽: 결과 그림(이겼을 때·물러났을 때·졌을 때), 오른쪽: 전리품·전사·전과
    w.picture(6, 4, 100, 134, won ? 'res_win' : b.result === 'retreat' ? 'res_retreat' : 'res_lose');
    const X = 114, TW = 222;
    w.text(X, 3, b.squad.name + ' 대 ' + b.enemyName, { fontStyle: '800', color: won ? C.gold : '#ffb9a6', wordWrap: { width: TW } });
    let y = 22;
    if (b.bounty) { w.card(X, y, TW, 20, 'gold'); w.small(X + 6, y + 5, '전리품', { color: C.gold }); w.small(X + TW - 6, y + 5, b.bounty.toLocaleString('en-US') + '골', { fontStyle: '800', color: C.white }).setOrigin(1, 0); y += 23; }
    w.card(X, y, TW, 20, b.dead.length ? 'red' : ''); w.small(X + 6, y + 5, '전사', { color: b.dead.length ? '#ffb9a6' : C.paperDark }); w.fit(X + 34, y + 5, b.dead.length ? b.dead.map(p => p.name).join(', ') : '없음', TW - 40, { color: C.white }); y += 23;
    const kills = b.allies.filter(u => u.kills > 0).map(u => shortName(u.name, 4) + ' ' + u.kills).join(' · ');
    w.card(X, y, TW, 20); w.small(X + 6, y + 5, '전과', { color: C.paperDark }); w.fit(X + 34, y + 5, kills || '없음', TW - 40, { color: C.white }); y += 23;
    if (b.grown.length) { w.fit(X + 2, y + 1, '★ 단계 상승: ' + b.grown.map(x => x.name + ' ' + x.level + '단계').join(', '), TW - 4, { color: C.gold }); y += 13; }
    w.small(X + 2, y + 2, b.events.slice(-2).map(e => e.text).join('\n'), { color: C.grey, wordWrap: { width: TW - 4 } });
    w.button(w.bw - 84, w.bodyH - 30, '닫기', () => {
      this.closePopup(false); this.battle = null; for (const d of this.dots.values()) d.c.destroy(); this.dots.clear();
      for (const s of this.shots) s.img.destroy(); this.shots = []; this.fxLayer.removeAll(true); this.cardLayer.removeAll(true); this.cards = [];
      this.set3d(false); this.scene.sleep(); this.onResultClosed?.();
    }, { w: 72, h: 24 });
  }

  update(_t: number, delta: number): void {
    const b = this.battle; if (!b) return;
    const dt = Math.min(0.1, delta / 1000); this.now += dt; if (!b.paused && !b.result) this.elapsed += dt * (this.g.clock.speed || 1);
    const s3 = this.use3d ? this.stage : null;
    if (s3) {
      // 3D: 싸움 계산의 자리·겨눈 상대를 알려 주고 한 화면 그린다(겹침 벌리기·걷기·카메라는 3D 쪽이 한다)
      for (const u of b.units) { if (u.wall) { s3.setWall(u.x * SX3 - 0.4, u.state === 'fight'); continue; } s3.place(u.id, u.x * SX3, u.y * SZ3, u.state === 'fled'); s3.aim(u.id, u.state === 'fight' ? u.targetId : null); }
      s3.update(dt);
    }
    // (2D) 겹쳐 선 병사를 화면에서만 살짝 벌린다(싸움 계산은 그대로). 세로는 조금만 달라도 덜 겹쳐 보이니 가로 위주로 민다
    for (const u of b.units) { const d = this.dots.get(u.id)!; const p0 = this.toScreen(u); d.bx = p0.x; d.by = p0.y; d.fx = 0; d.fy = 0; }
    const live = s3 ? [] : b.units.filter(u => !u.wall && u.state === 'fight'); const MIN = 23 * F;
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = this.dots.get(live[i].id)!, q = this.dots.get(live[j].id)!;
      const dx = (q.bx + q.sepX) - (a.bx + a.sepX), dy = ((q.by + q.sepY) - (a.by + a.sepY)) * 2.4; const dist = Math.hypot(dx, dy);
      if (dist >= MIN) continue;
      const f = (MIN - dist) * 0.5; const nx = dist > 0.01 ? dx / dist : (i % 2 ? 1 : -1), ny = dist > 0.01 ? dy / dist / 2.4 : 0;
      a.fx -= nx * f; a.fy -= ny * f; q.fx += nx * f; q.fy += ny * f;
    }
    for (const d of this.dots.values()) { d.sepX = Phaser.Math.Clamp((d.sepX + d.fx * 0.4) * 0.94, -30 * F, 30 * F); d.sepY = Phaser.Math.Clamp((d.sepY + d.fy * 0.4) * 0.94, -10 * F, 10 * F); }
    for (const u of b.units) {
      const d = this.dots.get(u.id)!; const c = d.c; const p = this.posOf(u);
      c.setVisible(u.state !== 'fled');
      // 걷기: 자리가 바뀌었으면 위아래로 까딱
      const moved = Math.abs(u.x - d.px) + Math.abs(u.y - d.py) > 0.01; d.px = u.x; d.py = u.y;
      d.walk = moved ? d.walk + dt : 0;
      let ox = 0, oy = moved && !u.wall && !s3 ? -Math.abs(Math.sin(d.walk * 14)) * 2 * F : 0;
      // 공격: 상대 쪽으로 몸을 내지른다(처음 0.18초)
      if (!s3 && u.flash < 0.18 && u.targetId && !u.wall) { const t = b.unit(u.targetId); if (t) { const q = this.posOf(t); const len = Math.hypot(q.x - p.x, q.y - p.y) || 1; const e = 1 - u.flash / 0.18; const k = (u.range > 0 ? 2.5 : 8) * F * e * e; ox += (q.x - p.x) / len * k; oy += (q.y - p.y) / len * k * 0.5; } }
      // 맞음: 뒤로 밀리며 흔들
      if (!s3 && u.hitFlash < 0.18 && !u.wall) ox += Math.sin(u.hitFlash * 70) * 2.2 * F * (1 - u.hitFlash / 0.18);
      c.setPosition(p.x + ox, p.y + oy);
      const body = d.body; const k = u.wall ? 1 : this.persp(u); const top = s3 ? this.tall(u) : d.bodyH * k;
      if (s3 && !u.wall) { const hw = Math.max(14, top * 0.5); d.hit.setSize(hw, top); (d.hit.input!.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, hw, top); }
      if (u.state === 'dead') {
        if (!d.deadAt) { d.deadAt = this.now; s3?.die(u.id); d.hit.setVisible(false); if (!u.wall) { if (!s3) { body.setAngle(u.side === 'ally' ? 80 : -80); body.setY(-6 * F); } for (let i = 0; i < 4; i++) { const pf = this.add.image(p.x + (Math.random() - 0.5) * 20, p.y - 2, 'fx_puff').setScale(FX_S); this.fxLayer.add(pf); this.tweens.add({ targets: pf, y: p.y - 10 - Math.random() * 10, scale: FX_S * 2.4, alpha: 0, duration: 700, onComplete: () => pf.destroy() }); } } d.barBg.setVisible(false); d.bar.setVisible(false); d.mark.setVisible(false); d.ring?.setVisible(false); }
        const since = this.now - d.deadAt; const alpha = since < 1.2 ? 0.6 : Math.max(0, 0.6 - (since - 1.2) / 1.5);
        c.setAlpha(alpha); if (alpha <= 0) c.setVisible(false);
      }
      c.setDepth(5 + p.y / 1000);
      if (!s3 && !u.wall && body instanceof Phaser.GameObjects.Image) {
        // 숨쉬기: 서 있을 때 키가 아주 조금 늘었다 줄었다
        const br = u.state === 'dead' ? 1 : 1 + 0.013 * Math.sin(this.now * 2.3 + d.ph);
        body.setScale(UNIT_SCALE * k, UNIT_SCALE * k * br); d.shadow.setScale(FX_S * 1.25 * k); d.ring?.setScale(FX_S * 1.2 * k);
        if (d.flashUntil && this.now >= d.flashUntil) { d.flashUntil = 0; body.setTintMode(Phaser.TintModes.MULTIPLY).setTint(d.tint); }
      }
      d.barBg.setY(-top - 4 * F); d.bar.setY(-top - 4 * F); d.mark.setY(-top - 6.5 * F);
      const r = Math.max(0, u.hp / u.maxHp); d.bar.width = d.bw * r; if (u.side === 'ally') d.bar.setFillStyle(r > 0.5 ? 0x7fd05a : r > 0.25 ? 0xe0c050 : 0xe8695c);
      // 새 공격(flash 가 작아졌다) → 사격이면 화살·마법탄, 백병이면 상대 자리에 베는 빛
      if (u.flash < d.prevFlash && u.targetId) {
        const t = b.unit(u.targetId);
        if (t) {
          const q = this.posOf(t); const th = this.tall(t); s3?.attack(u.id);
          if (u.range > 0) {
            const magic = /마법|사제|mage/.test(u.job);
            const img = this.add.image(p.x, p.y - top * 0.6, magic ? 'fx_orb' : 'fx_arrow').setScale(FX_S * (magic ? 1.5 : 1.1) * F).setOrigin(magic ? 0.5 : 0.9, 0.5).setDepth(8); if (magic) img.setBlendMode(Phaser.BlendModes.ADD);
            this.shots.push({ img, x0: p.x, y0: p.y - top * 0.6, x1: q.x, y1: q.y - th * 0.55, t0: this.now, magic }); AUDIO.sfx('shoot', 0.09);
          } else this.slash(q.x, q.y - th * 0.5, q.x >= p.x ? 1 : -1);
        }
      }
      d.prevFlash = u.flash;
      // 맞았다: 흰 번쩍임 + 불티·먼지·숫자. 크게 맞으면(체력의 30% 이상) 금색 큰 숫자와 화면 흔들림
      if (u.hitFlash < d.prevHit) {
        const dmg = Math.round(d.prevHp - u.hp); const big = dmg >= Math.max(10, u.maxHp * 0.3);
        if (s3) s3.hit(u.id); else if (!u.wall && body instanceof Phaser.GameObjects.Image) { body.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL); d.flashUntil = this.now + 0.075; }
        this.impact(p.x, p.y - top * 0.55, p.y, dmg, big, u.side === 'ally' ? 1 : -1); AUDIO.sfx('hit', 0.07);
        const card = this.cards.find(cd => cd.u === u); if (card) { card.bg.setTint(0xff9a8a); this.time.delayedCall(140, () => card.bg.clearTint()); }
      } else if (u.hp > d.prevHp + 1.5 && u.state === 'fight') this.healFx(p.x, p.y, top, Math.round(u.hp - d.prevHp));
      d.prevHit = u.hitFlash; d.prevHp = u.hp;
    }
    // 화살·마법탄: 0.26초 동안 포물선으로
    const FLY = 0.26;
    this.shots = this.shots.filter(sh => { if (this.now - sh.t0 < FLY) return true; sh.img.destroy(); return false; });
    for (const sh of this.shots) {
      const k = (this.now - sh.t0) / FLY; const lift = (sh.magic ? 4 : 12) * F; const x = sh.x0 + (sh.x1 - sh.x0) * k, y = sh.y0 + (sh.y1 - sh.y0) * k - Math.sin(k * Math.PI) * lift;
      sh.img.setPosition(x, y); if (!sh.magic) sh.img.setRotation(Math.atan2((sh.y1 - sh.y0) - Math.cos(k * Math.PI) * Math.PI * lift, sh.x1 - sh.x0)); else sh.img.setScale(FX_S * (1.3 + 0.4 * Math.sin(this.now * 30)) * F);
    }
    // 떠다니는 빛 알갱이
    if (!s3) for (const m of this.motes) { let x = m.img.x + m.vx * dt, y = m.img.y + m.vy * dt; if (x > W + 4) x = -4; if (y < 40 * F) y = DOCK_Y - 6; m.img.setPosition(x, y).setAlpha(0.25 + 0.3 * (1 + Math.sin(this.now * 1.3 + m.ph)) / 2); }
    // 위 판
    const alive = (us: BattleUnit[]) => us.filter(u => !u.wall && u.state === 'fight').length;
    const ratio = (us: BattleUnit[]) => { const l = us.filter(u => !u.wall); return l.reduce((a, u) => a + (u.state === 'fled' ? 0 : Math.max(0, u.hp)), 0) / Math.max(1, l.reduce((a, u) => a + u.maxHp, 0)); };
    this.drawBars(ratio(b.enemies), ratio(b.allies));
    const es = '남은 적 ' + alive(b.enemies); if (this.eSub.text !== es) this.eSub.setText(es);
    const as = b.formation.name + ' · ' + ATTACK_MODE_LABEL[b.attackMode]; if (this.aSub.text !== as) this.aSub.setText(as);
    const sec = Math.floor(this.elapsed); const cs = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); if (this.clock.text !== cs) this.clock.setText(cs);
    const sp = this.g.clock.speed === 0 ? '멈춤' : '▶' + this.g.clock.speed; const st = this.speedBtn.getAt<Phaser.GameObjects.Text>(1); if (st.text !== sp) st.setText(sp);
    // 아래 판: 기록 세 줄
    if (b.events.length !== this.logSeen) {
      this.logSeen = b.events.length; const last = b.events.slice(-3);
      for (let i = 0; i < 3; i++) { const t = this.logLines[i]; let s = last[i - (3 - last.length)]?.text ?? ''; t.setText(s); while (t.width > LOG_W && s.length > 2) { s = s.slice(0, -2) + '…'; t.setText(s); } }
    }
    for (const cd of this.cards) {
      const u = cd.u; const r = Math.max(0, u.hp / u.maxHp); const key = u.state + ':' + Math.round(u.hp);
      if (key === cd.key) continue; cd.key = key;
      cd.bar.width = cd.bw * r; cd.bar.setFillStyle(r > 0.5 ? 0x7fd05a : r > 0.25 ? 0xe0c050 : 0xe8695c);
      cd.hpText?.setText(u.state === 'dead' ? '전사' : u.state === 'fled' ? '이탈' : Math.max(0, Math.round(u.hp)) + '/' + u.maxHp);
      const a = u.state === 'dead' || u.state === 'fled' ? 0.45 : 1; for (const o of cd.objs) (o as unknown as Phaser.GameObjects.Components.Alpha).setAlpha(a);
    }
    if (b.result && !this.resultShown) this.openResult();
  }
}

/** 전장 위 병사 하나의 그림과 움직임 상태 */
interface Dot { c: Phaser.GameObjects.Container; body: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle; hit: Phaser.GameObjects.Rectangle; bar: Phaser.GameObjects.Rectangle; barBg: Phaser.GameObjects.Rectangle; mark: Phaser.GameObjects.Text; shadow: Phaser.GameObjects.Image; ring: Phaser.GameObjects.Image | null; tint: number; bodyH: number; ph: number; bx: number; by: number; sepX: number; sepY: number; fx: number; fy: number; bw: number; px: number; py: number; prevFlash: number; prevHit: number; prevHp: number; flashUntil: number; deadAt: number; walk: number }
/** 아래 판의 대원 카드 */
interface Card { u: BattleUnit; bg: Phaser.GameObjects.NineSlice; bar: Phaser.GameObjects.Rectangle; bw: number; hpText: Phaser.GameObjects.Text | null; objs: Phaser.GameObjects.GameObject[]; key: string }

export { makeButton };
