/* Turkish -> Italian letters (for an Italian reader): the respelling of a Turkish sentence, made by rules from its spelling, syllable by
   syllable: "merhaba" -> "mer-ha-ba". One token for one word, punctuation kept, lower case. ç is the soft c (c before e, i; ci before another
   vowel; c' when it closes a syllable), c the soft g in the same way, g before e, i is gh, ş sh, y j, j zh; ay, ey, oy before a consonant or at
   the end are ai, ei, oi; a ğ that closes a syllable lengthens the vowel (written twice) and is silent between vowels. ı, ö, ü and z stay: they
   have no Italian spelling (an Italian z would be read ts). With {gn:true} (a Spanish or French original, whose ny is one sound) ny before a
   vowel or at the end of a word is the Italian gn, which opens its syllable: "senyor" -> "se-gnor". */
'use strict';
const {syllables}=require('./tr-to-en.js');
const SOUND={N:'gn',ş:'sh',y:'j',j:'zh',â:'a',î:'i',û:'u',A:'ai',E:'ei',Y:'oi'};
const VOWEL=/[aeiıoöuüâîûAOYE]/;
const FRONT=/[eiîE]/;

function word(raw,{gn=false}={}){
  let sounds=raw.replace(/İ/g,'i').replace(/I/g,'ı').toLowerCase().replace(/ay(?![aeıioöuü])/g,'A').replace(/ey(?![aeıioöuü])/g,'E').replace(/oy(?![aeıioöuü])/g,'Y');
  if(gn)sounds=sounds.replace(/ny(?=[aeıioöuüâîûAOYE]|$|[^\p{L}])/gu,'N');
  const parts=syllables(sounds);
  return parts.map((part,p)=>[...part].map((letter,i)=>{
    const before=part[i-1]||(parts[p-1]||'').slice(-1),after=part[i+1]||(parts[p+1]||'')[0]||'',inside=part[i+1]||'';
    if(letter==='ğ')return VOWEL.test(before)&&!VOWEL.test(after)?before:'';
    if(letter==='ç'||letter==='c'){
      const soft=letter==='ç'?'c':'g';
      return FRONT.test(inside)?soft:VOWEL.test(inside)?soft+'i':soft+'\'';
    }
    if(letter==='g'&&FRONT.test(after))return 'gh';                      // ge, gi would be soft
    return SOUND[letter]??letter;
  }).join('')).filter(Boolean).join('-');
}
const convert=(text,options)=>String(text).replace(/\p{L}+/gu,raw=>word(raw,options));
module.exports={convert,word};
