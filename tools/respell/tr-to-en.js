/* A pronunciation written in Turkish letters (the respelling of a fr-tr source, which is phonetic) -> the same pronunciation for an English reader,
   syllable by syllable: "bonjur" -> "bohn-zhoor". One token for one word, punctuation kept. */
'use strict';
const SOUND={a:'ah',e:'eh',i:'ee',ı:'uh',o:'oh',ö:'uh',u:'oo',ü:'ew',â:'ah',î:'ee',û:'oo',b:'b',c:'j',ç:'ch',d:'d',f:'f',g:'g',ğ:'',h:'h',j:'zh',k:'k',l:'l',m:'m',n:'n',p:'p',r:'r',s:'s',ş:'sh',t:'t',v:'v',w:'w',y:'y',z:'z'};
const VOWEL=/[aeiıoöuüâîû]/;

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
function word(raw){
  const glided=raw.toLowerCase().replace(/u(?=[aei])/g,'w').replace(/ü(?=i)/g,'w');   // oi "ua" -> wah, "üi" -> wee
  return syllables(glided).map(part=>[...part].map(letter=>SOUND[letter]??letter).join('')).join('-');
}
const convert=text=>String(text).replace(/\p{L}+/gu,word);
module.exports={convert,word,syllables};
