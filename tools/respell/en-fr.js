/* English -> French letters (for a French reader): the respelling of an English sentence, made from the pronunciation table of en-tr
   (tools/respell/data/en-pron.tsv, CMUdict). One token for one word, punctuation kept, lower case. A word that is nowhere in the table is made
   from its base form (plural, past, -ing) or, last, from its letters (rough). A vowel followed by a final n gets an "e", so it is not read nasal. */
'use strict';
const fs=require('fs'),path=require('path');
let dict=null;
function load(){
  if(dict)return dict;
  dict=new Map();
  const file=path.join(__dirname,'data','en-pron.tsv');
  if(fs.existsSync(file))for(const line of fs.readFileSync(file,'utf8').split('\n')){const [word,phones]=line.split('\t');if(word&&phones)dict.set(word,phones);}
  return dict;
}
const MAP={AA:'a',AE:'a',AO:'o',AW:'aou',AY:'aï',EH:'è',EY:'éï',IH:'i',IY:'i',OW:'ô',OY:'oï',UH:'ou',UW:'ou',
  B:'b',CH:'tch',D:'d',DH:'z',F:'f',G:'g',HH:'h',JH:'dj',K:'k',L:'l',M:'m',N:'n',NG:'ng',P:'p',R:'r',S:'s',SH:'ch',T:'t',TH:'s',V:'v',W:'ou',Y:'y',Z:'z',ZH:'j'};
// words where the first pronunciation of the dictionary is not the one a course teaches
const WORDS={every:'È V R IY0',live:'L IH1 V',read:'R IY1 D',use:'Y UW1 Z',hello:'HH AH0 L OW1',our:'AW1 R',ours:'AW1 R Z',hour:'AW1 R',hours:'AW1 R Z',new:'N Y UW1',news:'N Y UW1 Z',
  "don't":'D OW1 N T',"doesn't":'D AH1 Z AH0 N T',"isn't":'IH1 Z AH0 N T',"can't":'K AE1 N T',"won't":'W OW1 N T',"didn't":'D IH1 D AH0 N T',"aren't":'AA1 R AH0 N T',"wasn't":'W AA1 Z AH0 N T',"haven't":'HH AE1 V AH0 N T',"hasn't":'HH AE1 Z AH0 N T',"couldn't":'K UH1 D AH0 N T',"wouldn't":'W UH1 D AH0 N T',"shouldn't":'SH UH1 D AH0 N T'};
// weak forms people say inside a sentence
const WEAK={a:'e',an:'ène',of:'ov',and:'ènd'};
const SUFFIX={m:'M',re:'ER0',ll:'AH0 L',ve:'V',d:'D'};

function phonesOf(word){
  const d=load(),has=w=>WORDS[w]||d.get(w);
  if(has(word))return has(word).replace(/^È/,'EH1');
  const [head,tail]=word.split("'");
  if(tail!==undefined&&has(head)){
    const base=has(head);
    if(tail==='s')return base+' '+(/(S|Z|SH|ZH|CH|JH)$/.test(base)?'IH0 Z':/(P|T|K|F|TH)$/.test(base)?'S':'Z');
    if(SUFFIX[tail])return base+' '+SUFFIX[tail];
  }
  const bare=word.replace(/'/g,'');
  if(has(bare))return has(bare);
  const inflect=[[/ies$/,'y','s'],[/es$/,'','s'],[/s$/,'','s'],[/ing$/,'','ing'],[/ing$/,'e','ing'],[/(.)\1ing$/,'$1','ing'],[/ied$/,'y','ed'],[/ed$/,'','ed'],[/ed$/,'e','ed'],[/(.)\1ed$/,'$1','ed'],[/ly$/,'','ly'],[/er$/,'','er'],[/est$/,'','est']];
  for(const [pattern,back,kind] of inflect){
    if(!pattern.test(word))continue;
    const stem=word.replace(pattern,back),base=stem.length>1&&has(stem);
    if(!base)continue;
    if(kind==='s')return base+' '+(/(S|Z|SH|ZH|CH|JH)$/.test(base)?'IH0 Z':/(P|T|K|F|TH)$/.test(base)?'S':'Z');
    if(kind==='ed')return base+' '+(/(T|D)$/.test(base)?'IH0 D':/(P|K|F|TH|S|SH|CH)$/.test(base)?'T':'D');
    return base+' '+({ing:'IH0 NG',ly:'L IY0',er:'ER0',est:'AH0 S T'})[kind];
  }
  return null;
}
function fromPhones(phones){
  const list=phones.split(' ').map(phone=>({base:phone.replace(/[0-9]/,''),stress:phone.replace(/[^0-9]/g,'')}));
  let out='';
  list.forEach(({base,stress},i)=>{
    const next=list[i+1]?.base||'';
    let sound=base==='AH'?(stress==='0'?'e':'eu'):base==='ER'?'eur':MAP[base]||'';
    if(base==='G'&&list[i-1]?.base==='NG')return;                      // the g of ng+g is not written
    if(base==='NG'&&next==='K')sound='n';
    if(base==='G'&&/^(IH|IY|EH|EY|AY)$/.test(next))sound='gu';         // a French g is soft before e and i
    if(base==='S'&&/[aeiouèéêïîôûù]$/.test(out)&&/^(AA|AE|AH|AO|AW|AY|EH|ER|EY|IH|IY|OW|OY|UH|UW)$/.test(next))sound='ss';   // a French s between vowels is z
    if(sound.length===1&&out.slice(-1)===sound&&!/[aeiouèéïô]/.test(sound))return;
    out+=sound;
  });
  return out.replace(/([aeiouèéïîôû])n$/,'$1ne');
}
function fromLetters(word){
  return word.replace(/tion/g,'cheune').replace(/sh/g,'ch').replace(/th/g,'s').replace(/ph/g,'f').replace(/ck/g,'k').replace(/qu/g,'kou').replace(/w/g,'ou').replace(/x/g,'ks').replace(/ee|ea/g,'i').replace(/oo/g,'ou')
    .replace(/c(?=[ei])/g,'s').replace(/c/g,'k').replace(/([aeiou])n$/,'$1ne');
}
const unknown=new Set();
function lookup(word){
  if(WEAK[word])return WEAK[word];
  const phones=phonesOf(word);
  if(phones)return fromPhones(phones);
  unknown.add(word);
  return fromLetters(word.replace(/'/g,''));
}
function respell(text){
  const parts=String(text).split(/([A-Za-z]+(?:['’][A-Za-z]+)*)/);
  const words=[];
  for(let i=1;i<parts.length;i+=2){const w=parts[i].toLowerCase().replace(/’/g,"'");words.push({index:i,w});parts[i]=w==='the'||w==='to'?w:lookup(w);}
  const VOWEL_START=/^[aeiouèéïôh]/;
  words.forEach((word,k)=>{
    if(word.w!=='to'&&word.w!=='the')return;
    const next=words[k+1],between=parts[word.index+1]||'';
    const phraseEnd=!next||/[,.;:!?)…]/.test(between);
    const vowelNext=next&&VOWEL_START.test(parts[next.index])&&!/^h/.test(parts[next.index]);
    parts[word.index]=word.w==='to'?((phraseEnd||vowelNext)?'tou':'te'):((!phraseEnd&&vowelNext)?'zi':'ze');
  });
  return parts.join('').toLowerCase();
}
module.exports={respell,phonesOf,unknownWords:()=>[...unknown]};
