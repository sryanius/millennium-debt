/**
 * «3D 전투» 시안을 파일 하나로 묶는다(고르기용. 게임에는 안 들어간다).
 *   node mercenary/tools/3d-sample.mjs
 * 원본: docs/mercenary/art-samples/3d/sample.html — 전장과 인형 병사를 전부 코드로 만든 3D 장면(three.js r160 만 쓴다. 그림·모델 파일 없음).
 * three.min.js(같은 폴더, jsdelivr 의 three@0.160.0/build/three.min.js)와 비교용 그림(지금 게임 화면)을 안에 넣는다.
 * 결과: docs/mercenary/art-samples/3d-sample.html
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = path.join(ROOT, 'docs/mercenary/art-samples/3d');
let html = fs.readFileSync(path.join(DIR, 'sample.html'), 'utf8');
const three = fs.readFileSync(path.join(DIR, 'three.min.js'), 'utf8');
if (three.includes('</script')) throw new Error('three.min.js 안에 </script 가 있다');
if (!html.includes('<script src="./three.min.js"></script>')) throw new Error('three 불러오는 줄이 없다');
html = html.replace('<script src="./three.min.js"></script>', () => '<script>' + three + '</script>');
html = html.replace(/\.\/([\w-]+)\.(png|jpg|webp)/g, (m, name, ext) => 'data:image/' + (ext === 'jpg' ? 'jpeg' : ext) + ';base64,' + fs.readFileSync(path.join(DIR, name + '.' + ext)).toString('base64'));
const out = path.join(ROOT, 'docs/mercenary/art-samples/3d-sample.html');
fs.writeFileSync(out, html); console.log(out, Math.round(html.length / 1024) + 'KB');
