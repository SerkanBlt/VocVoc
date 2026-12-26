/* Turkish -> German letters (for a German reader): the respelling of a Turkish sentence, made by rules from its spelling, syllable by syllable:
   "merhaba" -> "mer-ha-ba". One token for one word, punctuation kept, lower case. ç tsch, c dsch, ş and j sch, y j, v w, z s; an s before a vowel
   is ß (a German s would be voiced there); ay, ey, oy before a consonant or at the end are ai, ej, oi; an h that closes a syllable is ch; a ğ
   that closes a syllable lengthens the vowel (h) and is silent between vowels. The dotless ı has no German letter and stays. */
'use strict';
const {syllables}=require('./tr-to-en.js');
const SOUND={b:'b',c:'dsch',ç:'tsch',j:'sch',ş:'sch',v:'w',y:'j',z:'s',â:'a',î:'i',û:'u',A:'ai',E:'ej',Y:'oi'};
const VOWEL=/[aeiıoöuüâîûAOYE]/;

function word(raw){
  const sounds=raw.replace(/İ/g,'i').replace(/I/g,'ı').toLowerCase().replace(/ay(?![aeıioöuü])/g,'A').replace(/ey(?![aeıioöuü])/g,'E').replace(/oy(?![aeıioöuü])/g,'Y');
  const parts=syllables(sounds);
  return parts.map((part,p)=>[...part].map((letter,i)=>{
    const before=part[i-1]||(parts[p-1]||'').slice(-1),after=part[i+1]||(parts[p+1]||'')[0]||'';
    if(letter==='ğ')return VOWEL.test(before)&&!VOWEL.test(after)?'h':'';
    if(letter==='s'&&(VOWEL.test(after)||(p===0&&i===0&&/[pt]/.test(after))))return 'ß';            // word-initial sp, st would be read schp, scht
    if(letter==='h'&&VOWEL.test(before)&&!VOWEL.test(after))return 'ch';
    return SOUND[letter]??letter;
  }).join('')).filter(Boolean).join('-');
}
const convert=text=>String(text).replace(/\p{L}+/gu,word);
module.exports={convert,word};
