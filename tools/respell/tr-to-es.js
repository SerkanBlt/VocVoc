/* Turkish -> Spanish letters (for a Spanish reader): the respelling of a Turkish sentence, made by rules from its spelling, syllable by
   syllable: "merhaba" -> "mer-ja-ba". One token for one word, punctuation kept, lower case. ç ch, ş sh, j zh, c dy, h j (the Spanish jota),
   g before e, i is gu; ay, ey, oy before a consonant or at the end are ai, ei, oi; a ğ that closes a syllable lengthens the vowel (written twice)
   and is silent between vowels. ı, ö and ü have no Spanish letter and stay. */
'use strict';
const {syllables}=require('./tr-to-en.js');
const SOUND={c:'dy',ç:'ch',h:'j',j:'zh',ş:'sh',â:'a',î:'i',û:'u',A:'ai',E:'ei',Y:'oi'};
const VOWEL=/[aeiıoöuüâîûAOYE]/;

function word(raw){
  const sounds=raw.replace(/İ/g,'i').replace(/I/g,'ı').toLowerCase().replace(/ay(?![aeıioöuü])/g,'A').replace(/ey(?![aeıioöuü])/g,'E').replace(/oy(?![aeıioöuü])/g,'Y');
  const parts=syllables(sounds);
  return parts.map((part,p)=>[...part].map((letter,i)=>{
    const before=part[i-1]||(parts[p-1]||'').slice(-1),after=part[i+1]||(parts[p+1]||'')[0]||'';
    if(letter==='ğ')return VOWEL.test(before)&&!VOWEL.test(after)?before:'';
    if(letter==='g'&&/[eiîE]/.test(after))return 'gu';                    // ge, gi would be read with the jota
    return SOUND[letter]??letter;
  }).join('')).filter(Boolean).join('-');
}
const convert=text=>String(text).replace(/\p{L}+/gu,word);
module.exports={convert,word};
