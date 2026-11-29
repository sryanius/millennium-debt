/**
 * «3D 전투» 시안을 파일 하나로 묶는다(고르기용. 게임에는 안 들어간다).
 *   node mercenary/tools/3d-sample.mjs
 * 원본: docs/mercenary/art-samples/3d/sample.html — 저녁 밀밭 전장은 전부 코드로 만든 3D 장면이고,
 *   병사는 두 가지를 견준다: 코드로 빚은 것 / 로컬 AI 로 만든 3D 모델(3d/models/*.glb — tools/units-3d.mjs).
 * three-r187.min.js(같은 폴더): three 0.187 + GLTFLoader + MeshoptDecoder 를 한 파일로 묶은 것. 다시 만들기(베르단 쪽에 깔린 three 를 쓴다):
 *   verdan/ 에서  npx rolldown <entry.js> --format iife --name THREE --minify --file three-r187.min.js
 *   entry.js = export * from 'three'; export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'; export { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
 * 비교용 그림(지금 게임 화면)과 모델 파일도 안에 넣는다.
 * 결과: docs/mercenary/art-samples/3d-sample.html
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = path.join(ROOT, 'docs/mercenary/art-samples/3d');
let html = fs.readFileSync(path.join(DIR, 'sample.html'), 'utf8');
const three = fs.readFileSync(path.join(DIR, 'three-r187.min.js'), 'utf8');
if (three.includes('</script')) throw new Error('three 묶음 안에 </script 가 있다');
if (!html.includes('<script src="./three-r187.min.js"></script>')) throw new Error('three 불러오는 줄이 없다');
html = html.replace('<script src="./three-r187.min.js"></script>', () => '<script>' + three + '</script>');
html = html.replace(/\.\/([\w-]+)\.(png|jpg|webp)/g, (m, name, ext) => 'data:image/' + (ext === 'jpg' ? 'jpeg' : ext) + ';base64,' + fs.readFileSync(path.join(DIR, name + '.' + ext)).toString('base64'));
html = html.replace(/\.\/models\/([\w-]+)\.glb/g, (m, name) => 'data:model/gltf-binary;base64,' + fs.readFileSync(path.join(DIR, 'models', name + '.glb')).toString('base64'));
const out = path.join(ROOT, 'docs/mercenary/art-samples/3d-sample.html');
fs.writeFileSync(out, html); console.log(out, Math.round(html.length / 1024) + 'KB');
