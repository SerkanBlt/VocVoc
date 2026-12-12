# Style: French course for English speakers (fr-en)

This course is derived from the French course for Turkish speakers (`wordbase/fr-tr`), not written from scratch:
- headwords, synonyms, antonyms and French sentences and phrases are the same;
- meanings and translations are English, written from the French (the Turkish meaning only shows which sense is meant);
- type labels are made from the Turkish ones: `noun (masculine)` · `noun (feminine)` · `noun (masculine/feminine)` · `verb` · `adjective` · `adverb` · `preposition` · `conjunction` · `pronoun` · `determiner` · `interjection` · `numeral` · `phrase`;
- respellings are made by `tools/respell/tr-to-en.js` from the Turkish-letter respellings of fr-tr, syllable by syllable (`bohn-zhoor`, `zhuh vood-reh mwah oh-see`).

Making it again: `node tools/derive.js extract fr-tr A1,A2,B1 <dir>`, write `<dir>/<file>.out.jsonl` (`{"w","m","e":[t1,t2],"x":[[meaning,translation],...]}`), then `node tools/derive.js merge fr-tr fr-en <dir>`.
A correction to a French sentence belongs in `fr-tr` first. Not yet reviewed by a speaker who knows both languages.
