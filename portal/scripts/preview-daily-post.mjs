/** Read-only offline preview. No credentials, Worker bindings, delivery or publication journal. */
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {build} from 'esbuild';
import satori, {init as initSatori} from 'satori/wasm';
import initYoga from 'yoga-wasm-web';
import {initWasm, Resvg} from '@resvg/resvg-wasm';
import {encode} from 'jpeg-js';

const root = fileURLToPath(new URL('../', import.meta.url));
const {values: {date, kind, out, theme, speaker}} = parseArgs({options:{date:{type:'string'}, kind:{type:'string'}, speaker:{type:'string'}, theme:{type:'string'}, out:{type:'string'}}});
if (!out || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || new Date(date).toISOString().slice(0,10) !== date)
  throw Error('Usage: npm run preview:social -- --date YYYY-MM-DD --out DIR [--kind politician] [--speaker NAME] [--theme navy|paper|photo]');
const bundle = await build({stdin:{contents: "export * from './src/daily-post'; export * from './src/story'; export * from './src/og'; export {publicationCopy} from './src/social-publication'", resolveDir:root},
  bundle:true, platform:'node', format:'esm', write:false});
const {composeDailyPost, DAILY_POST_KINDS, publicationCopy, storySlideTree, OG_FONT_FILES, photoFor, STORY_SIZES, storyFrames} =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
if (kind && !DAILY_POST_KINDS.includes(kind)) throw Error('Unknown preview kind');
const read = path => readFileSync(join(root,path));
const asset = async path => {
  try { return JSON.parse(read('public'+path)); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
};
const matches = speaker ? (await asset('/social/speeches.json')).speeches : [];
const recent = async () => matches.filter(p=>p.speaker !== speaker).map(p=>'person:'+p.speaker);
const post = await composeDailyPost(date, {asset, recent, personTopics:async()=>[]},kind ?? (speaker ? 'politician' : undefined));
if (speaker && (speaker !== post?.title || !post.slides?.[0].quotation)) throw Error('No eligible quote pair for that speaker and date');
if (!post?.slides?.length) throw Error('No local carousel for this date');
if (theme) {
  if (!['navy','paper','photo'].includes(theme) || (theme === 'photo' && !post.slides[0].photo))
    throw Error('Select navy, paper or photo (only with an approved cover photo)');
  post.slides = post.slides.map(slide=>({...slide,theme}));
}
const directory = resolve(out, date+'-'+post.kind+(speaker ? '-'+post.url.split('/').pop() : '')+(theme ? '-'+theme : ''));
mkdirSync(directory,{recursive:true});
const catalogue = await asset('/social/photos.json');
const uri = file => file ? 'data:image/jpeg;base64,'+read('public'+file).toString('base64') : null;
initSatori(await initYoga(read('node_modules/yoga-wasm-web/dist/yoga.wasm')));
await initWasm(read('node_modules/@resvg/resvg-wasm/index_bg.wasm'));
const fonts = OG_FONT_FILES.map(f=>({...f, data:read('public/fonts/og/'+f.file)}));
const copy = Object.fromEntries(['x','bluesky','facebook','instagram'].map(c=>[c,publicationCopy(post,c).text]));
const esc = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const previews = [];
for (const format of ['feed','story']) {
  const pages = format === 'story' ? storyFrames(post.slides) : post.slides.map((_,i)=>i+1);
  const cards = [];
  for (const n of pages) {
    const slide = post.slides[n-1], photo = photoFor(catalogue,slide.photo);
    const images = {photo:uri(photo?.file),credit:photo?.credit,
      inset:slide.inset ? uri('/photos/jpg/'+slide.inset+'.jpg') : null, insetCredit:slide.insetCredit};
    const size = STORY_SIZES[format];
    const svg = await satori(storySlideTree(slide,images,format), {...size,fonts});
    const renderer = new Resvg(svg), frame = renderer.render();
    const path = format+'-'+n+'.jpg';
    try { writeFileSync(join(directory,path),encode({data: frame.pixels,...size},90).data); }
    finally { frame.free(); renderer.free(); }
    cards.push('<a href="'+path+'"><img alt="'+esc(slide.alt)+'" src="'+path+'"></a>');
  }
  previews.push('<h2>'+(format==='feed'?'Feed':'Stories')+'</h2><section>'+cards.join('')+'</section>');
}
writeFileSync(join(directory,'index.html'),'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OPAX preview</title><style>body{background:#f6f4ed;color:#152d45;font:17px/1.5 system-ui;margin:4%}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:16px}img{width:100%}pre{max-width:68ch;font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}a{color:inherit}</style><h1>'+esc(post.title)+'</h1><p>Local preview for '+date+' · <a href="'+esc(post.url)+'">Read the record</a></p><p>Selection excludes live delivery history and remote topic labels.</p>'+previews.join('')+Object.entries(copy).map(([c,s])=>'<h2>'+esc(c)+'</h2><pre>'+esc(s)+'</pre>').join(''));
console.log(post.subject,join(directory,'index.html'));
