/* Make a course for another native language from one that already has the learned language written: the headwords, synonyms, antonyms and sentences
   are taken over, only meanings and translations are written (by a translator, one compact line a word), type labels and respellings are made by rule.
     node tools/derive.js extract fr-tr A1,A2,B1 <dir>        one <dir>/<file>.txt per source file, to translate from
     node tools/derive.js merge fr-tr fr-en <dir>             <dir>/<file>.out.jsonl + the source -> wordbase/fr-en/src/<file>.jsonl
   The translated line: {"w":word,"m":meaning,"e":[translation1,translation2],"x":[[meaning,translation of its sentence],...]} */
'use strict';
const fs=require('fs'),path=require('path');
const {convert}=require('./respell/tr-to-en.js');
const {fillRespellings}=require('./wordbase.js');
const root=path.resolve(__dirname,'..');

// The Turkish type labels of a source, in the language of the new native
const TYPES={en:{'isim (eril)':'noun (masculine)','isim (dişil)':'noun (feminine)','isim (nötr)':'noun (neuter)','isim (eril/dişil)':'noun (masculine/feminine)',isim:'noun',fiil:'verb',sıfat:'adjective',zarf:'adverb',edat:'preposition',bağlaç:'conjunction',zamir:'pronoun',belirleyici:'determiner',ünlem:'interjection',sayı:'numeral',kalıp:'phrase',
  // the labels of a source written for French speakers (tr-fr)
  nom:'noun',verbe:'verb',adjectif:'adjective',adverbe:'adverb',préposition:'preposition',postposition:'postposition',conjonction:'conjunction',pronom:'pronoun',déterminant:'determiner',interjection:'interjection',numéral:'numeral',locution:'phrase'},
  // the English labels of a source (tr-en), for a German speaker
  de:{noun:'Nomen',verb:'Verb',adjective:'Adjektiv',adverb:'Adverb',preposition:'Präposition',postposition:'Postposition',conjunction:'Konjunktion',pronoun:'Pronomen',determiner:'Determinativ',interjection:'Interjektion',numeral:'Zahlwort',phrase:'Wendung',
    // the Turkish labels of a source (en-tr)
    'isim (eril)':'Nomen (maskulin)','isim (dişil)':'Nomen (feminin)','isim (nötr)':'Nomen (neutrum)','isim (eril/dişil)':'Nomen (maskulin/feminin)',isim:'Nomen',fiil:'Verb',sıfat:'Adjektiv',zarf:'Adverb',edat:'Präposition',bağlaç:'Konjunktion',zamir:'Pronomen',belirleyici:'Determinativ',ünlem:'Interjektion',sayı:'Zahlwort',kalıp:'Wendung'},
  // the English labels of a source (tr-en), for a Spanish speaker
  es:{noun:'sustantivo',verb:'verbo',adjective:'adjetivo',adverb:'adverbio',preposition:'preposición',postposition:'posposición',conjunction:'conjunción',pronoun:'pronombre',determiner:'determinante',interjection:'interjección',numeral:'numeral',phrase:'locución',
    // the Turkish labels of a source (fr-tr, de-tr, es-tr, it-tr, en-tr)
    'isim (eril)':'sustantivo (masculino)','isim (dişil)':'sustantivo (femenino)','isim (nötr)':'sustantivo (neutro)','isim (eril/dişil)':'sustantivo (masculino/femenino)','isim':'sustantivo','fiil':'verbo','sıfat':'adjetivo','zarf':'adverbio','edat':'preposición','bağlaç':'conjunción','zamir':'pronombre','belirleyici':'determinante','ünlem':'interjección','sayı':'numeral','kalıp':'locución'},
  // the English labels of a source (tr-en), for an Italian speaker
  it:{noun:'sostantivo',verb:'verbo',adjective:'aggettivo',adverb:'avverbio',preposition:'preposizione',postposition:'posposizione',conjunction:'congiunzione',pronoun:'pronome',determiner:'determinante',interjection:'interiezione',numeral:'numerale',phrase:'locuzione',
    // the Turkish labels of a source (fr-tr, de-tr, es-tr, it-tr, en-tr)
    'isim (eril)':'sostantivo (maschile)','isim (dişil)':'sostantivo (femminile)','isim (nötr)':'sostantivo (neutro)','isim (eril/dişil)':'sostantivo (maschile/femminile)','isim':'sostantivo','fiil':'verbo','sıfat':'aggettivo','zarf':'avverbio','edat':'preposizione','bağlaç':'congiunzione','zamir':'pronome','belirleyici':'determinante','ünlem':'interiezione','sayı':'numerale','kalıp':'locuzione'},
  // the Turkish labels of a source, for a French speaker
  fr:{'isim (eril)':'nom (masculin)','isim (dişil)':'nom (féminin)','isim (nötr)':'nom (neutre)','isim (eril/dişil)':'nom (masculin/féminin)',isim:'nom',fiil:'verbe',sıfat:'adjectif',zarf:'adverbe',edat:'préposition',bağlaç:'conjonction',zamir:'pronom',belirleyici:'déterminant',ünlem:'interjection',sayı:'numéral',kalıp:'locution',
    // the English labels of a source (tr-en), for a French speaker
    noun:'nom',verb:'verbe',adjective:'adjectif',adverb:'adverbe',preposition:'préposition',postposition:'postposition',conjunction:'conjonction',pronoun:'pronom',determiner:'déterminant',interjection:'interjection',numeral:'numéral',phrase:'locution'}};
// English sentences are respelled from a pronunciation table; the other languages from the Turkish letters of their source
const RESPELL={en:convert,fr:(text,options)=>{
  if(options.english)return enFr(text);
  if(options.turkish)return require('./respell/index.js').forPair('tr-fr')(text);
  if(options.german||options.spanish||options.italian)return trFr(text,{spanish:options.spanish,italian:options.italian});
  throw new Error('no French respelling for this source yet');
}};
const {convert:trFr}=require('./respell/tr-to-fr.js');
const {respell:enFr}=require('./respell/en-fr.js');
RESPELL.de=(text,options)=>{
  if(options.english)return enDe(text);
  if(options.turkish||options.french||options.spanish||options.italian)return trDe(text);          // those sources write their respellings in Turkish letters
  throw new Error('no German respelling for this source yet');
};
const {respell:enDe}=require('./respell/en-de.js');
const {convert:trDe}=require('./respell/tr-to-de.js');
const {toSpanish,toItalian}=require('./respell/en-romance.js');
RESPELL.es=(text,options)=>options.english?toSpanish(text):trEs(text);          // every other source writes its respellings in Turkish letters
const {convert:trEs}=require('./respell/tr-to-es.js');
RESPELL.it=(text,options)=>options.english?toItalian(text):trIt(text,{gn:options.spanish||options.french});
const {convert:trIt}=require('./respell/tr-to-it.js');

const srcDir=pair=>path.join(root,'wordbase',pair,'src');
const lines=file=>fs.readFileSync(file,'utf8').split('\n').filter(line=>line.trim());
const typeOf=(label,native)=>(label.match(/isim \([^)]*\)|[^/]+/g)||[]).map(part=>{const out=TYPES[native][part];if(!out)throw new Error('unknown type label '+part);return out;}).join('/');

function extract(source,levels,dir){
  fs.mkdirSync(dir,{recursive:true});
  let files=0,words=0;
  for(const name of fs.readdirSync(srcDir(source)).filter(name=>levels.some(level=>name.startsWith(level+'-'))).sort()){
    const out=lines(path.join(srcDir(source),name)).map(line=>{
      const raw=JSON.parse(line);words++;
      const parts=[raw.w,raw.t,raw.m,raw.e[0][0],raw.e[1][0]];
      for(const item of raw.x||[])parts.push(item[0],item[3]);
      return parts.join(' | ');
    });
    fs.writeFileSync(path.join(dir,name.replace('.jsonl','.txt')),out.join('\n')+'\n');files++;
  }
  return {files,words};
}
function merge(source,target,dir){
  const native=target.split('-')[1];
  const made=srcDir(target);fs.mkdirSync(made,{recursive:true});
  const problems=[];let files=0,words=0;
  for(const name of fs.readdirSync(dir).filter(name=>name.endsWith('.out.jsonl')).sort()){
    const file=name.replace('.out.jsonl','.jsonl'),originals=lines(path.join(srcDir(source),file)).map(line=>{const raw=JSON.parse(line);fillRespellings(raw,source);return raw;});    // empty respellings come from the source's engine
    const say=(text,sentence)=>source.startsWith('en-')&&native!=='tr'?RESPELL[native](sentence,{english:true}):source.startsWith('tr-')?RESPELL[native](sentence,{turkish:true}):RESPELL[native](text,{french:source.startsWith('fr-'),german:source.startsWith('de-'),spanish:source.startsWith('es-'),italian:source.startsWith('it-'),source:sentence});
    let translated;
    try{translated=lines(path.join(dir,name)).map(line=>JSON.parse(line));}catch(error){problems.push(`${name}: not valid JSON (${error.message})`);continue;}
    if(translated.length!==originals.length){problems.push(`${name}: ${translated.length} lines for ${originals.length} words`);continue;}
    const out=[];
    originals.forEach((raw,i)=>{
      const own=translated[i],wrong=message=>problems.push(`${name} line ${i+1} (${raw.w}): ${message}`);
      if(own.w!==raw.w)return wrong(`the word is "${own.w}"`);
      if(typeof own.m!=='string'||!own.m.trim())return wrong('no meaning');
      if(!Array.isArray(own.e)||own.e.length!==2||own.e.some(text=>typeof text!=='string'||!text.trim()))return wrong('two translations are needed');
      const phrases=raw.x||[];
      if(phrases.length&&(!Array.isArray(own.x)||own.x.length!==phrases.length||own.x.some(item=>!Array.isArray(item)||item.length!==2||item.some(text=>!String(text).trim()))))return wrong(`${phrases.length} phrases need [meaning, translation] each`);
      const record={w:raw.w,t:typeOf(raw.t,native),m:own.m.trim(),s:raw.s||[],a:raw.a||[],e:raw.e.map((example,k)=>[example[0],say(example[1],example[0]),own.e[k].trim()])};
      if(phrases.length)record.x=phrases.map((item,k)=>[item[0],say(item[1],item[0]),own.x[k][0].trim(),item[3],say(item[4],item[3]),own.x[k][1].trim()]);
      out.push(JSON.stringify(record));words++;
    });
    if(out.length===originals.length){fs.writeFileSync(path.join(made,file),out.join('\n')+'\n');files++;}
  }
  if(files&&!fs.existsSync(path.join(root,'wordbase',target,'course.json')))fs.writeFileSync(path.join(root,'wordbase',target,'course.json'),'{"version":1}\n');
  return {files,words,problems};
}
module.exports={extract,merge,typeOf};

if(require.main===module){
  const [command,...args]=process.argv.slice(2);
  if(command==='extract'){const [source,levels,dir]=args;console.log(extract(source,levels.split(','),dir));}
  else if(command==='merge'){
    const [source,target,dir]=args,result=merge(source,target,dir);
    for(const message of result.problems.slice(0,30))console.log('PROBLEM '+message);
    console.log(`${result.files} files, ${result.words} words written; ${result.problems.length} problems`);
    if(result.problems.length)process.exit(1);
  }
  else{console.error('usage: node tools/derive.js extract <source pair> <levels> <dir>   or   merge <source pair> <new pair> <dir>');process.exit(2);}
}
