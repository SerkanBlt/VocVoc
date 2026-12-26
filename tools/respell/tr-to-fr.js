/* A German, Spanish or Italian pronunciation written in Turkish letters (the respelling of a de-tr, es-tr or it-tr source) -> the same pronunciation for a French reader, syllable by
   syllable: "gut" -> "gout". One token for one word, punctuation kept. An n or m after a vowel is kept from being read nasal ("dan" -> "danne"),
   and a final German schwa is written "eu", because a French final e is silent. Spanish (profile {spanish:true}) has no schwa: e is é in an
   open syllable and è in a closed one, the jota (h in Turkish letters) is kh, ny is gn, u before a vowel is the French ou. Italian (profile {italian:true})
   reads like Spanish; kv (qu) is kou and cc (the double soft g) is ddj. */
'use strict';
const {syllables}=require('./tr-to-en.js');
const SOUND={a:'a',e:'è',i:'i',ı:'eu',o:'o',ö:'eu',u:'ou',ü:'u',â:'a',î:'i',û:'ou',W:'ou',A:'aï',O:'aou',Y:'oï',b:'b',c:'dj',ç:'tch',d:'d',f:'f',g:'g',ğ:'',h:'h',j:'j',k:'k',l:'l',m:'m',n:'n',p:'p',r:'r',s:'s',ş:'ch',t:'t',v:'v',w:'w',y:'y',z:'z'};
const VOWEL=/[aeiıoöuüâîûAOYE]/;

function word(raw,{spanish=false,italian=false}={}){
  let lower=raw.toLowerCase();
  if(italian){lower=lower.replace(/kv/g,'kW').replace(/cc/g,'dc');spanish=true;}        // W: the ou of qu, kept with its syllable
  // Spanish: ay, ey, oy are one sound only before a consonant or at the end; ny + vowel is the ñ, kept as one letter N
  const marked=spanish?lower.replace(/ny(?=[aeiou])/g,'N').replace(/ay(?![aeiou])/g,'A').replace(/ey(?![aeiou])/g,'E').replace(/oy(?![aeiou])/g,'Y').replace(/au/g,'O')
    :lower.replace(/ay/g,'A').replace(/au/g,'O').replace(/oy/g,'Y');
  const parts=syllables(marked);
  const spelled=parts.map((part,p)=>{
    const lastPart=p===parts.length-1;
    let out='';
    [...part].forEach((letter,i)=>{
      const before=part[i-1]||(parts[p-1]||'').slice(-1),after=part[i+1]||(parts[p+1]||'')[0]||'';
      let sound=SOUND[letter]??letter;
      if(spanish){
        if(letter==='e')sound=i===part.length-1?'é':'è';
        if(letter==='E')sound='èï';
        if(letter==='h')sound='kh';                                                                    // the jota
        if(letter==='N')sound='gn';
      }else{
        if(letter==='e'&&lastPart&&i===part.length-1&&parts.length>1)sound='eu';
        else if(letter==='e'&&lastPart&&i===part.length-1)sound='é';
        if(letter==='h'&&i>0&&VOWEL.test(part[i-1])&&!VOWEL.test(part[i+1]||''))sound='kh';        // the ich/ach sound
      }
      if(letter==='g'&&/^[eiü]/.test(after))sound='gu';                                               // a French g is soft before e and i
      if(letter==='s'&&VOWEL.test(before)&&VOWEL.test(after))sound='ss';                              // a French s between vowels is z
      out+=sound;
      // vowel + n/m not followed by a vowel would be read as a nasal vowel
      if((letter==='n'||letter==='m')&&VOWEL.test(part[i-1]||'')&&!VOWEL.test(after)&&after!==letter){
        const end=lastPart&&i===part.length-1;
        if(letter==='n')out+=end?'ne':'n';
        else if(/[bp]/.test(after))out+='m';
      }
    });
    return out;
  }).join('-');
  // Italian doubles the n: both go with the next syllable ("an-na" would end a part in vowel + n)
  return italian?spelled.replace(/([aiouéè])n-n/g,'$1-nn'):spelled;
}
const convert=(text,options)=>String(text).replace(/\p{L}+/gu,match=>word(match,options));
module.exports={convert,word};
