/* English -> Spanish or Italian letters (for a Spanish or Italian reader): the respelling of an English sentence, made from the same pronunciation
   table as en-fr and en-de (CMUdict, through en-fr's lookup of a word and its forms). One token for one word, punctuation kept, lower case.
   Spanish: h is j, ch ch, dg y, th z or d, w u, g before e, i is gu. Italian: ch and dg are the soft c and g (ci, gi before another vowel; c', g'
   closing a syllable), g before e, i is gh, y is j. */
'use strict';
const {phonesOf}=require('./en-fr.js');
const {respell:enDe}=require('./en-de.js');
const SHARED={AA:'a',AE:'a',AO:'o',AW:'au',AY:'ai',EH:'e',ER:'er',EY:'ei',IH:'i',IY:'i',OW:'ou',OY:'oi',UH:'u',UW:'u',
  B:'b',D:'d',F:'f',G:'g',K:'k',L:'l',M:'m',N:'n',NG:'ng',P:'p',R:'r',S:'s',SH:'sh',T:'t',V:'v',W:'u',Z:'s'};
const MAPS={es:{...SHARED,CH:'ch',DH:'d',HH:'j',JH:'y',TH:'z',Y:'i',ZH:'sh'},it:{...SHARED,CH:'c',DH:'d',HH:'h',JH:'g',TH:'s',Y:'j',ZH:'j'}};
// words the table does not have
const WORDS={wi:'W AY1',postcode:'P OW1 S T K OW2 D',motorway:'M OW1 T ER0 W EY2',izmir:'IH1 Z M IH0 R'};
const WEAK={a:'a',an:'an',of:'ov',and:'and'};

function fromPhones(phones,native){
  const list=phones.split(' ').map(phone=>({base:phone.replace(/[0-9]/,''),stress:phone.replace(/[^0-9]/g,'')}));
  const sounds=list.map(({base,stress},i)=>base==='AH'?(stress==='0'&&i>0?'e':'a'):MAPS[native][base]||'');
  let out='';
  list.forEach(({base},i)=>{
    let sound=sounds[i];
    const after=sounds[i+1]||'';
    if(base==='G'&&list[i-1]?.base==='NG')return;                      // the g of ng+g is not written
    if(base==='NG'&&list[i+1]?.base==='K')sound='n';
    if(base==='G'&&/^[ei]/.test(after))sound=native==='es'?'gu':'gh';
    if(native==='it'&&(base==='CH'||base==='JH'))sound+=/^[ei]/.test(after)?'':/^[aou]/.test(after)?'i':'\'';
    if(sound.length===1&&out.slice(-1)===sound&&!/[aeiou]/.test(sound))return;
    out+=sound;
  });
  return out;
}
const unknown=new Set();
function lookup(word,native){
  if(WEAK[word])return WEAK[word];
  const phones=WORDS[word]||phonesOf(word);
  if(phones)return fromPhones(phones,native);
  unknown.add(word);
  return word.replace(/'/g,'').replace(/w/g,'u').replace(/x/g,'ks').replace(/q/g,'k');
}
function respell(text,native){
  const parts=String(text).normalize('NFD').replace(/\p{M}/gu,'').split(                 // café is one word: cafe
    /([A-Za-z]+(?:['’][A-Za-z]+)*)/);
  const words=[];
  for(let i=1;i<parts.length;i+=2){const w=parts[i].toLowerCase().replace(/’/g,"'");words.push({index:i,w});parts[i]=w==='the'||w==='to'?w:lookup(w,native);}
  words.forEach((word,k)=>{
    if(word.w!=='to'&&word.w!=='the')return;
    const next=words[k+1],between=parts[word.index+1]||'';
    const phraseEnd=!next||/[,.;:!?)…]/.test(between);
    const vowelNext=next&&/^[aeiou]/.test(parts[next.index]);
    parts[word.index]=word.w==='to'?((phraseEnd||vowelNext)?'tu':'te'):((!phraseEnd&&vowelNext)?'di':'de');
  });
  return parts.join('').toLowerCase();
}
module.exports={toSpanish:text=>respell(text,'es'),toItalian:text=>respell(text,'it'),unknownWords:()=>[...unknown]};
