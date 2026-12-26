/* English -> German letters (for a German reader): the respelling of an English sentence, made from the same pronunciation table as en-fr
   (CMUdict, through en-fr's lookup of a word and its forms). One token for one word, punctuation kept, lower case. A voiceless s before a vowel
   (and before t, p at the start of a word) is ß, so it is not read as z or sch; English w is u, v is w, th is s or ß. */
'use strict';
const {phonesOf}=require('./en-fr.js');
const MAP={AA:'a',AE:'ä',AO:'o',AW:'au',AY:'ai',EH:'e',EY:'ej',IH:'i',IY:'i',OW:'ou',OY:'oi',UH:'u',UW:'u',
  B:'b',CH:'tsch',D:'d',DH:'s',F:'f',G:'g',HH:'h',JH:'dsch',K:'k',L:'l',M:'m',N:'n',NG:'ng',P:'p',R:'r',S:'s',SH:'sch',T:'t',TH:'s',V:'w',W:'u',Y:'j',Z:'s',ZH:'sch'};
const VOWEL=/^(AA|AE|AH|AO|AW|AY|EH|ER|EY|IH|IY|OW|OY|UH|UW)$/;
// weak forms people say inside a sentence
const WEAK={a:'e',an:'en',of:'ow',and:'änd'};

// words the table does not have
const WORDS={wi:'W AY1',postcode:'P OW1 S T K OW2 D',motorway:'M OW1 T ER0 W EY2',izmir:'IH1 Z M IH0 R'};

function fromPhones(phones){
  const list=phones.split(' ').map(phone=>({base:phone.replace(/[0-9]/,''),stress:phone.replace(/[^0-9]/g,'')}));
  let out='';
  list.forEach(({base,stress},i)=>{
    const next=list[i+1]?.base||'';
    let sound=base==='AH'?(stress==='0'?'e':'a'):base==='ER'?(stress==='0'?'er':'ör'):base==='IY'&&stress==='1'?'ie':MAP[base]||'';
    if(base==='G'&&list[i-1]?.base==='NG')return;                      // the g of ng+g is not written
    if(base==='NG'&&next==='K')sound='n';
    if((base==='S'||base==='TH')&&(VOWEL.test(next)||(i===0&&(next==='T'||next==='P'))))sound='ß';
    if(sound.length===1&&out.slice(-1)===sound&&!/[aeiouäö]/.test(sound))return;
    out+=sound;
  });
  return out;
}
function fromLetters(word){
  return word.replace(/tion/g,'schen').replace(/sh/g,'sch').replace(/th/g,'s').replace(/ph/g,'f').replace(/ck/g,'k').replace(/qu/g,'ku').replace(/v/g,'w').replace(/x/g,'ks').replace(/ee|ea/g,'ie').replace(/oo/g,'u')
    .replace(/c(?=[ei])/g,'ß').replace(/c(?!h)/g,'k');
}
const unknown=new Set();
function lookup(word){
  if(WEAK[word])return WEAK[word];
  const phones=WORDS[word]||phonesOf(word);
  if(phones)return fromPhones(phones);
  unknown.add(word);
  return fromLetters(word.replace(/'/g,''));
}
function respell(text){
  const parts=String(text).normalize('NFD').replace(/\p{M}/gu,'').split(                 // café is one word: cafe
    /([A-Za-z]+(?:['’][A-Za-z]+)*)/);
  const words=[];
  for(let i=1;i<parts.length;i+=2){const w=parts[i].toLowerCase().replace(/’/g,"'");words.push({index:i,w});parts[i]=w==='the'||w==='to'?w:lookup(w);}
  words.forEach((word,k)=>{
    if(word.w!=='to'&&word.w!=='the')return;
    const next=words[k+1],between=parts[word.index+1]||'';
    const phraseEnd=!next||/[,.;:!?)…]/.test(between);
    const vowelNext=next&&/^[aeiouäö]/.test(parts[next.index]);
    parts[word.index]=word.w==='to'?((phraseEnd||vowelNext)?'tu':'te'):((!phraseEnd&&vowelNext)?'si':'se');
  });
  return parts.join('').toLowerCase();
}
module.exports={respell,unknownWords:()=>[...unknown]};
