/* A pronunciation written in Turkish letters (the respelling of a fr-tr source, which is phonetic) -> the same pronunciation for an English reader,
   syllable by syllable: "bonjur" -> "bohn-zhoor". One token for one word, punctuation kept. */
'use strict';
const SOUND={a:'ah',e:'eh',i:'ee',ı:'uh',o:'oh',ö:'uh',u:'oo',ü:'ew',â:'ah',î:'ee',û:'oo',b:'b',c:'j',ç:'ch',d:'d',f:'f',g:'g',ğ:'',h:'h',j:'zh',k:'k',l:'l',m:'m',n:'n',p:'p',r:'r',s:'s',ş:'sh',t:'t',v:'v',w:'w',y:'y',z:'z'};
const VOWEL=/[aeiıoöuüâîûAOYE]/;
// German (profile {german:true}): the diphthongs are one sound, a closed i is short, an h that closes a syllable is the ich/ach sound
const GERMAN={A:'igh',O:'ow',Y:'oy'};

// consonant between two vowels goes with the next one; of two or more, the first closes the syllable
function syllables(word){
  const out=[];let start=0;
  for(let i=0;i<word.length;i++){
    if(!VOWEL.test(word[i]))continue;
    let j=i+1;while(j<word.length&&!VOWEL.test(word[j]))j++;
    if(j>=word.length)break;                                 // the last vowel keeps the rest of the word
    const cut=j-i-1<=1?i+1:i+2;
    out.push(word.slice(start,cut));start=cut;
  }
  out.push(word.slice(start));
  return out;
}
function word(raw,{german=false,spanish=false,italian=false,turkish=false,longI=true}={}){
  if(turkish){      // profile {turkish:true}: the input is Turkish itself (its spelling is its pronunciation); ay, ey, oy before a consonant or at the end are one sound
    const sounds=raw.replace(/İ/g,'i').replace(/I/g,'ı').toLowerCase().replace(/ay(?![aeıioöuü])/g,'A').replace(/ey(?![aeıioöuü])/g,'E').replace(/oy(?![aeıioöuü])/g,'Y');
    return syllables(sounds).map(part=>[...part].map((letter,i)=>letter==='A'?(i?'igh':'eye'):letter==='E'?'ay':letter==='Y'?'oy':SOUND[letter]??letter).join('')).filter(Boolean).join('-');
  }
  if(italian){raw=raw.toLowerCase().replace(/kv/g,'kw');spanish=true;}      // Italian reads like the Spanish profile; qu, written kv in Turkish letters, is kw
  const glided=raw.toLowerCase().replace(/u(?=[aei])/g,'w').replace(/ü(?=i)/g,'w');   // oi "ua" -> wah, "üi" -> wee
  if(spanish){      // profile {spanish:true}: ay, ey, oy, au before a consonant or at the end are one sound; u before a vowel is a w
    const sounds=raw.toLowerCase().replace(/ay(?![aeiou])/g,'A').replace(/ey(?![aeiou])/g,'E').replace(/oy(?![aeiou])/g,'Y').replace(/au/g,'O').replace(/u(?=[aeio])/g,'w');
    return syllables(sounds).map(part=>[...part].map((letter,i)=>letter==='A'?(i?'igh':'eye'):letter==='E'?'ay':letter==='O'?'ow':letter==='Y'?'oy':SOUND[letter]??letter).join('')).join('-');
  }
  if(!german)return syllables(glided).map(part=>[...part].map(letter=>SOUND[letter]??letter).join('')).join('-');
  const marked=raw.toLowerCase().replace(/ay/g,'A').replace(/au/g,'O').replace(/oy/g,'Y');
  return syllables(marked).map(part=>{
    const closed=!VOWEL.test(part.slice(-1));
    return [...part].map((letter,i)=>{
      if(letter==='A'&&i===0)return 'eye';
      if(GERMAN[letter])return GERMAN[letter];
      if(letter==='ı')return part[i+1]==='r'?'e':'uh';
      if(letter==='i'&&(closed||!longI))return 'ih';          // the letters of the German word say whether an i is long (ie, ih)
      if(letter==='h'&&i>0&&VOWEL.test(part[i-1])&&!VOWEL.test(part[i+1]||''))return 'kh';
      return SOUND[letter]??letter;
    }).join('');
  }).join('-');
}
// options.source: the German sentence the pronunciation belongs to (word for word), to know which i is long
function convert(text,{german=false,spanish=false,italian=false,turkish=false,source}={}){
  const spelled=german&&source?String(source).replace(/[’']/g,'').match(/\p{L}+/gu)||[]:[];
  const same=spelled.length===(String(text).match(/\p{L}+/gu)||[]).length;
  let at=0;
  return String(text).replace(/\p{L}+/gu,match=>{const original=same?spelled[at++]:'';return word(match,{german,spanish,italian,turkish,longI:!original||/ie|ih/i.test(original)});});
}
module.exports={convert,word,syllables};
