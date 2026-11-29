import Phaser from 'phaser';
import { Game } from '../../core/game';
import { World } from '../../core/world';
import { WORLD_DATA } from '../../data/world';
import { loadGame } from '../save';
import { makeSkin } from '../skin';
import { FONT, FONT_SMALL, K, PORTRAIT_KEYS, TEXT, W, H } from '../theme';

/** 글꼴을 기다렸다가 게임 상태를 만들고(저장이 있으면 복원) 지도·UI 장면을 띄운다. */
export class BootScene extends Phaser.Scene {
  constructor() { super('boot'); }
  preload(): void {
    this.cameras.main.setZoom(K).centerOn(W / 2, H / 2);
    this.load.image('mappaint', 'art/map-paint.jpg'); // 손그림 대륙 지도(tools/map-paint.mjs)
    this.load.spritesheet('sites', 'art/sites.webp', { frameWidth: 144, frameHeight: 144 }); // 손그림 거점 9종(tools/sites-paint.mjs), 설계 48×48 의 3배
    this.load.spritesheet('units', 'art/units.webp', { frameWidth: 288, frameHeight: 256 }); // 손그림 병사 35종(tools/units-paint.mjs), 7×5 칸
    this.load.json('unitsMeta', 'art/units.json'); // 칸마다 얼굴 자리·몸 키
    this.load.json('units3d', 'art/models/units3d.json'); // 3D 모델마다 키·머리 높이(tools/units-3d.mjs pack)
    this.load.spritesheet('items', 'art/items.webp', { frameWidth: 96, frameHeight: 96 }); // 상품·장비 아이콘(tools/items-paint.mjs)
    this.load.json('itemsMeta', 'art/items.json'); // { id: 칸 번호 }
    for (const k of PORTRAIT_KEYS) this.load.image('p_' + k, 'art/portraits/' + k + '.png'); // 손그림 초상(256×320)
    this.load.on('loaderror', (f: { key: string }) => { /* 없는 초상은 네모로 대신한다 */ void f; });
  }
  async create(): Promise<void> {
    const t = this.add.text(W / 2, H / 2, '불러오는 중…', TEXT).setOrigin(0.5);
    try {
      await Promise.all([document.fonts.load('600 11px ' + FONT), document.fonts.load('800 9px ' + FONT_SMALL), document.fonts.load('11px Galmuri11')]);
    } catch { /* 글꼴이 없으면 기본 글꼴로 간다 */ }
    makeSkin(this);
    const world = new World(WORLD_DATA);
    // ?new : 저장을 무시하고 새로 시작(검증용)
    const fresh = new URLSearchParams(location.search).has('new');
    const game = (fresh ? null : loadGame(world)) ?? (() => { const g = new Game(world, Date.now() % 100000); g.startStory(); return g; })();
    this.registry.set('game', game);
    t.destroy();
    this.scene.start('map');
    this.scene.launch('ui');
  }
}
