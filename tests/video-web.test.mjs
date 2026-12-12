import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';

const path=name=>new URL('../app/'+name,import.meta.url);
const read=name=>readFileSync(path(name),'utf8');

test('El juego ofrece el visor bajo su misma ruta sin precargar el vídeo',()=>{
  const shell=read('index.html'), link=read('js/ui/videotutorial.mjs');
  assert.match(shell,/<dialog id="visor-tutorial"/);
  assert.doesNotMatch(shell,/<iframe|<video|\.mp4/i);
  assert.ok(link.includes('href'+'="./tutorial/index.html"'));
  assert.match(link,/\.has\('navidad'\)/);
  assert.match(link,/\.remove\(\)/);
});

test('El tutorial enlaza con la portada web y conserva el MP4 y los 50 subtítulos de Riko',()=>{
  const page=read('tutorial/index.html');
  assert.doesNotMatch(page,/file:\/\/|jugabilidad-20261212|localhost|[\\]Users[\\]/i);
  assert.ok(page.includes('id="game" href'+'="../index.html"'));
  assert.ok(page.includes('poster'+'="Portada.jpg"'));
  assert.equal((page.match(/class="chapter"/g)||[]).length,7);
  assert.match(page,/data-at="82\.333333"/);
  assert.equal((read('tutorial/Subtitulos-es.vtt').match(/ --> /g)||[]).length,50);
  const film=path('tutorial/Como-jugar-a-La-campana.mp4');
  assert.equal(statSync(film).size,38988110);
  assert.equal(createHash('sha256').update(readFileSync(film)).digest('hex'),
    '7e12dcc2395006c5437a22ff216d83b8ef647e1b0b350137f1c7bcf921558d8b');
});
