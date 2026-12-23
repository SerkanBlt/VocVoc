/* npm install --prefix tests; npx playwright install chromium; node tests/browser.cjs
   Optional PWA_BROWSER_PATH points to a compatible Chromium executable.
   Optional --keep-going (npm run test:browser:all) does not stop at the first failed assertion: every failing scenario is listed at the end. */
const {chromium}=require('playwright'),fs=require('fs'),http=require('http'),os=require('os'),path=require('path'),hardAssert=require('node:assert/strict');
// --keep-going: a failed assertion is noted and the run goes on, so one run lists every scenario that is out of date (a timeout or any other error still stops it, as before). CI runs without it.
const keepGoing=process.argv.includes('--keep-going'),failures=[];let pending=[];
const note=e=>{if(e?.code!=='ERR_ASSERTION')throw e;pending.push([String(e.stack||'').split('\n').filter(line=>line.includes(path.basename(__filename)))[1]?.trim()||'',...String(e.message).split('\n').slice(0,8)].join('\n     '));};
const softly=(fn,self)=>(...args)=>{try{const out=fn.apply(self,args);return out&&typeof out.then==='function'?out.catch(note):out;}catch(e){note(e);}};
const assert=keepGoing?new Proxy(softly(hardAssert),{get:(target,key)=>typeof hardAssert[key]==='function'?softly(hardAssert[key],hardAssert):hardAssert[key]}):hardAssert;
const root=path.resolve(__dirname,'..'),original=path.resolve(root,'tests/fixtures/spa-v1.html');
let serveNext=false,skew=null,server,browser;const results=[]; // serveNext: serve the next deploy; skew: 'meta' = HTML still carries the old shell version, 'icon' = one shell asset is missing
const shellVersion=fs.readFileSync(path.join(root,'sw.js'),'utf8').match(/VERSION='([^']+)'/)[1],nextVersion=shellVersion.replace(/\d+$/,n=>String(Number(n)+1));
const record=(name)=>{if(pending.length){failures.push(name);console.log('FAIL',name,'\n    ',pending.join('\n    '));pending=[];return;}results.push(name);console.log('PASS',name)};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function seed(n=100){const words={},aliases={},progress={};for(let i=0;i<n;i++){const word='word'+i,id='fr:tr:'+word;words[id]={id,word,normalized:word,targetLanguage:'fr',nativeLanguage:'tr',meaning:'meaning '+i,type:'noun',synonyms:[],antonyms:[],examples:[],expressions:[],createdAt:'2026-01-01',updatedAt:'2026-01-01'};aliases[id]=id;progress[id]={wordId:id,status:i%3===0?'memorized':i%3===1?'active':'archived',firstSeenAt:'2026-01-01',lastSeenAt:'2026-01-01',statusChangedAt:'2026-01-01',memorizedAt:null,archivedAt:i%3===2?'2026-01-01':null,archiveSourceStatus:i%3===2?'memorized':null};}return {schemaVersion:1,meta:{starterWordsInitialized:true},settings:{nativeLanguage:'tr',targetLanguage:'fr',difficulty:'A1-A2',dailyLimit:'10',theme:'system',fontSize:'normal'},words,aliases,progress,dailyUsage:{date:'2026-10-05',count:7}};}
async function main(){
 server=http.createServer((req,res)=>{const url=new URL(req.url,'http://localhost');let file=url.pathname==='/baseline.html'?original:path.join(root,url.pathname.replace(/^\/VocVoc\//,''));if(url.pathname==='/VocVoc/')file=path.join(root,'index.html');try{if(serveNext&&skew==='icon'&&url.pathname.endsWith('/icons/maskable-512.png')){res.writeHead(404);res.end('missing');return;}let data=fs.readFileSync(file);if(serveNext&&file.endsWith('sw.js'))data=Buffer.from(data.toString().replace(`VERSION='${shellVersion}'`,`VERSION='${nextVersion}'`));if(serveNext&&file.endsWith('index.html')){let html=data.toString().replace('<title>VocVoc</title>','<title>VocVoc update test</title>');if(skew!=='meta')html=html.replace(`name="vocvoc-shell" content="${shellVersion}"`,`name="vocvoc-shell" content="${nextVersion}"`);data=Buffer.from(html);}res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':file.endsWith('.webmanifest')?'application/manifest+json':file.endsWith('.png')?'image/png':'text/html');res.end(data);}catch(_){res.writeHead(404);res.end('missing');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`,url=base+'/VocVoc/';
 const launch={headless:true};if(process.env.PWA_BROWSER_PATH){launch.executablePath=process.env.PWA_BROWSER_PATH;launch.args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'];}
 browser=await chromium.launch(launch);
 // Every context of the suite reports Content Security Policy violations: a normal session must never trigger one (the CSP scenario at the end causes one on purpose and removes it).
 const cspViolations=[],rawNewContext=browser.newContext.bind(browser),rawPersistent=chromium.launchPersistentContext.bind(chromium);
 // The new interface is on by default now. Most scenarios were written for the old interface, so their contexts start with it switched off (VOCVOC_UI=v1, set only when nothing is stored yet,
 // so ?ui=v2 in a scenario still wins and is remembered). The scenario that checks the default turns this off for its own context.
 let oldUiByDefault=true;
 const oldUiScript=()=>{try{if(localStorage.getItem('VOCVOC_UI')===null)localStorage.setItem('VOCVOC_UI','v1');}catch(_){}};
 chromium.launchPersistentContext=async(...args)=>{const c=await rawPersistent(...args);if(oldUiByDefault)await c.addInitScript(oldUiScript);return c;};
 // The app adds the default Watch/Listen list (watchlist/default.json) to every browser at start-up. Scenarios that count links start without it (an empty file);
 // the scenario about the default list turns this off for its own context.
 let emptyDefaultWatchlist=true;
 browser.newContext=async(...args)=>{const c=await rawNewContext(...args);if(oldUiByDefault)await c.addInitScript(oldUiScript);
  if(emptyDefaultWatchlist)await c.route('**/watchlist/default.json',route=>route.fulfill({status:200,contentType:'application/json',body:'{"items":[]}'}));
  await c.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>{if(!window.__cspExpected)console.error('CSP-VIOLATION '+e.violatedDirective+' '+e.blockedURI);},true));
  await c.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>new MutationObserver(()=>{const orb=document.getElementById('v2Orb');if(orb&&!window.__keepOrb&&!orb.classList.contains('v2-leaving'))orb.querySelector('.v2-orb-hint').click();}).observe(document.body,{childList:true})));   // the screen of Add New Words stays until its button is pressed: every scenario but its own presses it at once
  c.on('console',m=>{if(/CSP-VIOLATION|Content Security Policy/i.test(m.text()))cspViolations.push(m.text());});return c;};
 const errors=[];let context=await browser.newContext();await context.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{window.bootRenderCounts={history:0,content:0};for(const [name,key] of [['renderHistory','history'],['renderAllLocal','content']]){const original=window[name];window[name]=(...args)=>{bootRenderCounts[key]++;return original(...args);};}}));let page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const ready=async(p=page)=>{await p.waitForFunction(()=>document.getElementById('storageBoot').hidden);await p.evaluate(()=>VocVocData.flush());};
 const signIn=async(p,name='Test',email='test@example.com')=>{await p.locator('#v2AuthName').fill(name);await p.locator('#v2AuthEmail').fill(email);await p.getByRole('button',{name:/Devam et/}).click();};   // the first-run profile form
 const goTo=async(p,label)=>{await p.locator('.v2-menu-btn').click();await p.locator('.v2-nav-item',{hasText:label}).click();};   // the menu replaced the tab bar
 await page.goto(url);await ready();assert.equal(await page.evaluate(()=>VocVocData.getHistoryWords().length),3);assert.equal(await page.evaluate(()=>VocVocRegression.run().passed),true);assert.deepEqual(await page.evaluate(()=>bootRenderCounts),{history:1,content:1});assert.equal(await page.locator('#storageBoot').isVisible(),false);record('fresh initialization + 12 SPA guards + one main render pass');
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.reload();await ready();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);assert.equal((await page.evaluate(()=>VocVocPWARegression.run())).passed,true);record('online load/reload + worker activation + PWA guards');
 // Network failure path and UI must not mutate data: the word database cannot be reached.
 const before=await page.evaluate(()=>JSON.stringify(VocVocData.getDb()));await context.setOffline(true);await page.evaluate(()=>addNewWords());assert.equal(await page.evaluate(()=>JSON.stringify(VocVocData.getDb())),before);assert.match(await page.locator('#appAlertLayer').innerText(),/İnternet/);record('offline word database: localized error, no data change');
 await page.reload();await ready();assert.equal(await page.evaluate(()=>VocVocData.getHistoryWords().length),3);record('offline reload app shell + IndexedDB');
 await page.close();page=await context.newPage();await page.goto(url);await ready();record('offline cold tab start after installation');
 await context.setOffline(false);await context.close();
 // Same-origin migration is atomic, preserves source + secret separation, and is not repeated.
 context=await browser.newContext();page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));const source=seed(1000);
 await context.addInitScript(db=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem('VOCVOC_DB_V1',JSON.stringify(db));localStorage.setItem('VOCVOC_SECRET_GEMINI_API_KEY','secret-test-value');sessionStorage.setItem('seeded','1');}},source);
 const started=Date.now();await page.goto(url);await ready();const startupMs=Date.now()-started;
 assert.deepEqual(await page.evaluate(()=>VocVocData.getDb()),source);assert.equal(await page.evaluate(()=>localStorage.getItem('VOCVOC_DB_V1')),JSON.stringify(source));assert(await page.evaluate(()=>localStorage.getItem('VOCVOC_MIGRATION_BACKUP_V1')));assert.equal(await page.evaluate(async()=> (await VocVocStorage.adapter.read()).migration.phase),'complete');record('1000-word migration exact match + retained localStorage + verified marker');
 await page.evaluate(()=>markMemorized('word1'));await page.reload();await ready();assert.equal(await page.evaluate(()=>VocVocData.getWordProgress('word1').status),'memorized');record('memorize -> reload');
 const snapshot=await page.evaluate(()=>VocVocData.getWordProgress('word1'));
 await page.evaluate(async()=>{const state=await archiveWord('word1');showArchiveUndoToast(state);});assert.equal(await page.evaluate(()=>VocVocData.getWordProgress('word1').status),'archived');await page.evaluate(()=>undoLastArchive());await page.reload();await ready();assert.deepEqual(await page.evaluate(()=>VocVocData.getWordProgress('word1')),snapshot);record('memorized archive -> exact Undo -> reload');
 await page.evaluate(()=>removeMemorized('word1'));const active=await page.evaluate(()=>VocVocData.getWordProgress('word1'));await page.evaluate(async()=>showArchiveUndoToast(await archiveWord('word1')));await page.evaluate(()=>undoLastArchive());await page.reload();await ready();assert.deepEqual(await page.evaluate(()=>VocVocData.getWordProgress('word1')),active);record('active archive -> exact Undo -> reload');
 await page.evaluate(()=>archiveWord('word1'));await page.reload();await ready();assert.equal(await page.evaluate(()=>VocVocData.getWordProgress('word1').status),'archived');await page.evaluate(()=>VocVocData.restoreArchived(['word1']));await page.reload();await ready();assert.equal(await page.evaluate(()=>VocVocData.getWordProgress('word1').status),'memorized');record('archive persists + Restore keeps SPA memorized semantics');
 await page.evaluate(()=>VocVocData.deleteWords(['word2']));await page.reload();await ready();assert.equal(await page.evaluate(()=>VocVocData.getWordByText('word2')),null);assert.equal(await page.evaluate(()=>localStorage.getItem('VOCVOC_DB_V1')),JSON.stringify(source));record('delete -> reload does not resurrect from retained migration source');
 await page.evaluate(()=>VocVocData.addDailyUsage(3));const daily=await page.evaluate(()=>VocVocData.getDailyUsage());await page.reload();await ready();assert.deepEqual(await page.evaluate(()=>VocVocData.getDailyUsage()),daily);record('dailyUsage persistence');
 await page.evaluate(()=>VocVocData.updateSettings({theme:'dark',fontSize:'large',difficulty:'B1',dailyLimit:'20'}));await page.reload();await ready();assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');assert.equal(await page.evaluate(()=>document.documentElement.dataset.fontSize),'large');record('settings/theme/font persistence');
 await page.evaluate(async()=>{await VocVocData.saveAndTouch({word:'Écoute',meaning:'listen'},'écouter');await VocVocData.touchWord('écouter');});assert.equal(await page.evaluate(()=>VocVocData.getHistoryWords().filter(w=>w==='Écoute').length),1);assert.equal(await page.evaluate(()=>VocVocData.getWordByText('écouter').id),'fr:tr:ecoute');record('canonical alias + Unicode + no duplicate History');
 await page.evaluate(()=>{startQuiz();});const quiz=await page.evaluate(()=>quizSession.questions);assert.equal(quiz.length,10);assert.equal(new Set(quiz.map(q=>q.word)).size,10);assert.equal(await page.evaluate(()=>quizSession.questions.every(q=>VocVocData.getWordProgress(q.word).status==='active')),true);
 await page.evaluate(()=>startRecallQuiz());assert.equal(await page.evaluate(()=>quizSession.questions.length),10);assert.equal(await page.evaluate(()=>quizSession.questions.every(q=>VocVocData.getWordProgress(q.word).status==='memorized')),true);record('Test / Recall correct distinct 10-word pools; archived excluded');
 await page.evaluate(()=>{quizSession=null;renderAllLocal();startFlip();toggleFlipFilter('includeOther');});assert.equal(await page.evaluate(()=>flipSession.cards.every(c=>VocVocData.getWordProgress(c.word).status==='memorized')),true);await page.evaluate(()=>toggleFlipFilter('includeMemorized'));assert.equal(await page.evaluate(()=>flipSession),null);record('Flip filters + exit behavior');
 await page.evaluate(()=>{document.getElementById('historyFilterInput').value='word1';document.getElementById('historySort').value='az';renderHistory();});assert(await page.locator('.history-chip').count());assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.history-chip')].every(el=>el.textContent.toLowerCase().includes('word1'))),true);record('History filter/sort');
 await page.evaluate(()=>toggleHistoryDetail('word1'));await pause(100);assert.equal(await page.evaluate(()=>getPageScroller().classList.contains('popup-scroll-locked')),true);await page.evaluate(()=>closeHistoryDetail());await pause(100);assert.equal(await page.evaluate(()=>getPageScroller().classList.contains('popup-scroll-locked')),false);record('popup background lock / release');
 // Explicit awaited mutations: failed commit cannot leak an optimistic memory update.
 const prior=await page.evaluate(async()=>{await VocVocData.flush();return JSON.stringify(VocVocData.getDb());});assert.equal(await page.evaluate(async()=>{const adapter=VocVocStorage.adapter,write=adapter.write;adapter.write=()=>Promise.reject(new DOMException('full','QuotaExceededError'));try{await VocVocData.setStatus('word1','active');return false;}catch(_){return true;}finally{adapter.write=write;}}),true);assert.equal(await page.evaluate(()=>JSON.stringify(VocVocData.getDb())),prior);record('quota/write failure rollback retains committed runtime data');
 const backup=await page.evaluate(()=>VocVocData.export());assert(!JSON.stringify(backup).includes('secret-test-value'));assert.equal(backup.exportVersion,1);await page.evaluate(()=>VocVocData.setStatus('word1','active'));const preImport=await page.evaluate(()=>VocVocData.getDb());await page.evaluate(data=>VocVocData.import(data),backup);const imported=await page.evaluate(()=>VocVocData.getDb()),expected=Object.fromEntries(Object.entries(backup).filter(([k])=>!['exportVersion','exportedAt'].includes(k)));expected.meta.updatedAt=imported.meta.updatedAt;assert.deepEqual(imported,expected);const recovery=await page.evaluate(()=>VocVocStorage.adapter.recoveryBackup());assert.deepEqual(recovery,preImport);record('secret-free export + transactional restore + recovery snapshot');
 const valid=await page.evaluate(()=>JSON.stringify(VocVocData.getDb()));const invalidCases=[{...backup,schemaVersion:2},{...backup,progress:{bad:{wordId:'bad',status:'active'}}},{...backup,apiKey:'secret'},{...backup,exportVersion:9}];for(const invalid of invalidCases){assert.equal(await page.evaluate(async data=>{try{await VocVocData.import(data);return false;}catch(_){return true;}},invalid),true);}assert.equal(await page.evaluate(()=>JSON.stringify(VocVocData.getDb())),valid);record('invalid imports reject without changing data');
 // Second tab cannot overwrite a newer revision with a stale snapshot.
 const other=await context.newPage();await other.goto(url);await ready(other);await other.evaluate(()=>{window.syncExternalCommit=()=>{};}); // a tab that never received the broadcast (frozen in the background)
 await page.evaluate(()=>VocVocData.setStatus('word1','active'));assert.equal(await other.evaluate(async()=>{try{await VocVocData.setStatus('word1','memorized');return false;}catch(e){return e.storageCode==='conflict';}}),true);await other.close();record('multi-tab stale writer rejected');
 await context.setOffline(true);await page.reload();await ready();await page.evaluate(()=>{startQuiz();startRecallQuiz();quizSession=null;openModal();});await page.evaluate(()=>{closeModal();});await page.evaluate(()=>VocVocData.restoreArchived(['word5']));await page.evaluate(()=>VocVocData.deleteWords(['word8']));await page.evaluate(()=>VocVocData.updateSettings({theme:'light',fontSize:'xlarge'}));await page.reload();await ready();assert.equal(await page.evaluate(()=>VocVocData.getWordByText('word8')),null);assert.equal(await page.evaluate(()=>VocVocData.getSettings().theme),'light');record('offline History/Test/Recall/Archive restore/delete/Settings + reload');
 await context.setOffline(false);

 // Update is waiting until explicit user action; setting panel blocks update reload.
 await page.evaluate(()=>navigator.serviceWorker.ready);await page.reload();await ready();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);serveNext=true;await page.waitForFunction(()=>!!pwaRegistration);await page.evaluate(()=>pwaRegistration.update());await page.waitForFunction(()=>!!pwaRegistration.waiting);await page.waitForSelector('#pwaUpdate');assert.equal(await page.title(),'VocVoc');await page.evaluate(()=>openModal());await page.locator('#pwaUpdate .ui-button').click();assert.equal(await page.title(),'VocVoc');await page.evaluate(()=>closeModal());const updateWords=await page.evaluate(()=>Object.keys(VocVocData.getDb().words).length);await Promise.all([page.waitForNavigation(),page.locator('#pwaUpdate .ui-button').click()]);await ready();assert.equal(await page.title(),'VocVoc update test');assert.equal(await page.evaluate(()=>Object.keys(VocVocData.getDb().words).length),updateWords);assert.equal(await page.evaluate(async v=>{const keys=await caches.keys();return keys.some(k=>k.endsWith('-'+v.next))&&!keys.some(k=>k.endsWith('-'+v.cur));},{next:nextVersion,cur:shellVersion}),true);record('waiting update / busy protection / user refresh / obsolete cache cleanup');
 await context.setOffline(true);await page.reload();await ready();assert.equal(await page.title(),'VocVoc update test');record('new version offline reload');await context.setOffline(false);
 // Language reset is one atomic commit, preserving the configured pair across reload. (The settings list offers only the pairs that have words; the data layer changes any pair.)
 await page.evaluate(()=>VocVocData.changeLanguage({targetLanguage:'de'}));await page.reload();await ready();assert.equal(await page.evaluate(()=>VocVocData.getSettings().targetLanguage),'de');assert.equal(await page.evaluate(()=>Object.keys(VocVocData.getDb().words).length),0);record('language change + reset + reload atomic');
 // Audit P0: interface language is independent of word data, destructive resets keep a recovery copy.
 {
  await page.evaluate(async()=>{await VocVocData.addWordBatch(Array.from({length:120},(_,i)=>({word:'w'+String(i).padStart(3,'0'),meaning:'m'})));await new Promise(r=>setTimeout(r,20));await VocVocData.touchWord('w119');});
  const wordCount=()=>page.evaluate(()=>Object.keys(VocVocData.getDb().words).length),before=await wordCount();assert(before>=120);
  await page.evaluate(()=>selectUiDropdown('appLanguageDropdown','en','English'));
  await page.waitForFunction(()=>VocVocData.getSettings().appLanguage==='en'&&document.documentElement.lang==='en');await page.evaluate(()=>VocVocData.flush());
  assert.equal(await wordCount(),before);await page.reload();await ready();
  assert.equal(await page.evaluate(()=>[VocVocData.getSettings().appLanguage,VocVocData.getSettings().nativeLanguage,document.documentElement.lang].join()),'en,tr,en');
  record('interface language is independent of word data + persists');
  // Closed IndexedDB handle: the next mutation reopens it and the write is durable.
  const probe=await page.evaluate(()=>getHistory()[0]);
  await page.evaluate(()=>VocVocStorage.adapter.db.close());
  await page.evaluate(w=>VocVocData.setStatus(w,'memorized'),probe);await page.reload();await ready();
  assert.equal(await page.evaluate(w=>VocVocData.getWordProgress(w).status,probe),'memorized');
  record('closed IndexedDB connection is reopened and the write is durable');
  // A failed language change commits nothing and leaves the dialog, dropdown and data consistent.
  const priorDb=await page.evaluate(()=>JSON.stringify(VocVocData.getDb())),priorTarget=await page.evaluate(()=>VocVocData.getSettings().targetLanguage);
  await page.evaluate(async()=>{const adapter=VocVocStorage.adapter,write=adapter.write;adapter.write=()=>Promise.reject(new DOMException('full','QuotaExceededError'));try{pendingLearningLanguageChange={dropdownId:'targetLanguageDropdown',field:'targetLanguage',value:'it',label:'Italiano',current:VocVocData.getSettings().targetLanguage};document.getElementById('languageChangeOverlay').style.display='flex';await confirmLearningLanguageChange();}finally{adapter.write=write;}});
  assert.equal(await page.evaluate(()=>JSON.stringify(VocVocData.getDb())),priorDb);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.getElementById('languageChangeOverlay')).display),'none');
  assert.equal(await page.evaluate(()=>document.getElementById('targetLanguageSelect').value),priorTarget);
  assert(await page.locator('.app-alert').count()>0);
  record('failed language change leaves data, dropdown and dialog consistent');
  const recoveryCount=()=>page.evaluate(async()=>Object.keys((await VocVocData.recoveryExport()).words).length);
  await page.evaluate(()=>localStorage.setItem('VOCVOC_ACTIVITY_V1',JSON.stringify({v:1,seeded:true,testsTaken:3,badges:{test1:'2026-01-01'},quizzes:[]})));   // finished tests and badges of the new interface
  await page.evaluate(()=>resetAllProgress());await ready();assert.equal(await wordCount(),0);assert.equal(await recoveryCount(),before);
  assert.equal(await page.evaluate(()=>localStorage.getItem('VOCVOC_ACTIVITY_V1')),null,'the reset deleted the tests and badges too');
  await page.evaluate(()=>resetAllProgress());await ready();assert.equal(await recoveryCount(),before);
  record('reset keeps a recovery copy; an empty reset does not overwrite it');

 }
 await context.close();serveNext=false;
 // Languages: Türkçe (original) and Français (learning) are the defaults. A language can be chosen only when it makes a pair with a word database (OPEN_PAIRS); the others are listed with a "Yakında" tag
 {
  context=await browser.newContext();page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await ready();
  const pair=()=>page.evaluate(()=>[VocVocData.getSettings().nativeLanguage,VocVocData.getSettings().targetLanguage,document.getElementById('nativeLanguageSelect').value,document.getElementById('targetLanguageSelect').value]);
  assert.deepEqual(await pair(),['tr','fr','tr','fr']);
  const options=id=>page.evaluate(i=>Object.fromEntries([...document.querySelectorAll('#'+i+' .ui-dropdown-option')].map(o=>[o.dataset.value,[o.disabled,o.getAttribute('aria-disabled'),o.dataset.lock||'']])),id);
  const open=[false,null,''],closed=[true,'true','Yakında'];
  assert.deepEqual(await options('nativeLanguageDropdown'),{tr:open,en:open,fr:open,de:closed,es:closed,it:closed});   // fr: the two languages swap (Turkish for a French speaker)
  assert.deepEqual(await options('targetLanguageDropdown'),{fr:open,en:open,de:open,es:open,it:open,tr:open});
  // asking for a closed language does nothing, even by calling the function; the confirmation dialog stays shut
  await page.evaluate(()=>requestLearningLanguageChange('nativeLanguageDropdown','nativeLanguage','de','Deutsch'));
  assert.equal(await page.evaluate(()=>getComputedStyle(document.getElementById('languageChangeOverlay')).display),'none');
  assert.deepEqual(await pair(),['tr','fr','tr','fr']);
  // an open one is chosen after the confirmation; the locks follow the new pair
  await page.evaluate(()=>openModal());await page.locator('#targetLanguageDropdown .ui-dropdown-trigger').click();
  await page.locator('#targetLanguageDropdown .ui-dropdown-option[data-value="it"]').click();await page.locator('#languageChangeOverlay [onclick="confirmLearningLanguageChange()"]').click();
  await page.waitForFunction(()=>VocVocData.getSettings().targetLanguage==='it'&&!pendingLearningLanguageChange);await page.evaluate(()=>VocVocData.flush());
  assert.deepEqual(await pair(),['tr','it','tr','it']);
  await page.waitForFunction(()=>document.querySelector('#nativeLanguageDropdown .ui-dropdown-option[data-value="en"]').disabled);   // no Italian course for English speakers
  assert.equal(await page.locator('#appLanguageDropdown .ui-dropdown-option:not([disabled])').count(),6);   // the interface language is still free to choose
  await page.evaluate(()=>changeAppLanguage('en'));
  assert.equal(await page.evaluate(()=>document.querySelector('#nativeLanguageDropdown .ui-dropdown-option[data-value="de"]').dataset.lock),'Soon');
  record('languages: Türkçe and Français are the defaults; only pairs with a word database can be chosen, the others are listed with a "Yakında"/"Soon" tag, the locks follow the pair, and the interface language stays free');
  await context.close();
 }
 // Interrupted migration after copy retries verification instead of duplicating.
 context=await browser.newContext();page=await context.newPage();await page.goto(base+'/baseline.html');await page.evaluate(async db=>{const req=indexedDB.open('VOCVOC_PWA',1);await new Promise((resolve,reject)=>{req.onupgradeneeded=()=>{req.result.createObjectStore('state');req.result.createObjectStore('control');};req.onerror=()=>reject(req.error);req.onsuccess=resolve;});const tx=req.result.transaction(['state','control'],'readwrite');tx.objectStore('state').put(db,'schema-v1');tx.objectStore('control').put(1,'revision');tx.objectStore('control').put({phase:'copied'},'migration');await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=reject;});req.result.close();localStorage.setItem('VOCVOC_DB_V1',JSON.stringify(db));},seed(120));await page.goto(url);await ready();assert.equal(await page.evaluate(()=>Object.keys(VocVocData.getDb().words).length),120);assert.equal(await page.evaluate(async()=> (await VocVocStorage.adapter.read()).migration.phase),'complete');record('interrupted migration copied phase safe retry');await context.close();
 // Invalid source must fail visibly without overwriting or deleting it.
 context=await browser.newContext();await context.addInitScript(()=>localStorage.setItem('VOCVOC_DB_V1','{broken'));page=await context.newPage();await page.goto(url);await page.waitForFunction(()=>!document.getElementById('storageRetry').hidden);assert.equal(await page.evaluate(()=>document.getElementById('storageBoot').hidden),false);assert.equal(await page.evaluate(()=>localStorage.getItem('VOCVOC_DB_V1')),'{broken');assert(!(await page.locator('#storageBootMessage').textContent()).includes('Arayüz'));record('corrupt migration blocks bootstrap safely with recovery message');await context.close();
 // An interface (render) failure is not a database failure: distinct message, storage already initialized, open DB exportable.
 context=await browser.newContext();await context.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{window.renderHistory=()=>{throw new Error('forced interface failure');};}));page=await context.newPage();await page.goto(url);await page.waitForFunction(()=>!document.getElementById('storageRetry').hidden);
 const uiMessage=await page.locator('#storageBootMessage').textContent();assert(uiMessage.includes('Arayüz')&&!/Veritaban|Veri geçersiz/.test(uiMessage));assert.equal(await page.evaluate(()=>document.getElementById('storageBoot').hidden),false);
 assert.equal(await page.evaluate(async()=>(await VocVocStorage.adapter.read()).migration.phase),'complete');
 const [uiDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#legacyBackup').click()]);assert.equal(JSON.parse(fs.readFileSync(await uiDownload.path(),'utf8')).exportVersion,1);
 record('interface startup failure is reported separately from database failure');await context.close();
 // persist() missing or refused must neither break the app nor read like data loss.
 for(const [label,init] of [['unsupported',()=>Object.defineProperty(navigator,'storage',{get:()=>undefined,configurable:true})],['refused',()=>{StorageManager.prototype.persist=async()=>false;StorageManager.prototype.persisted=async()=>false;}]]){
  context=await browser.newContext();await context.addInitScript(init);page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await ready();
  await page.mouse.click(5,5);await page.evaluate(()=>{openModal();document.getElementById('backupControls').open=true;});
  await page.waitForFunction(()=>!document.getElementById('persistNotice').hidden);
  const note=await page.locator('#persistNotice').textContent();assert(note.includes('JSON')&&!/silin|kayb|delete|lost/i.test(note),label);
  assert.equal(await page.locator('.app-alert').count(),0,label);assert.equal(await page.evaluate(()=>document.getElementById('storageBoot').hidden),true,label);
  await context.close();
 }
 record('persist() unsupported or refused keeps the app working with a calm note');
 // Responsive, theme and pointer smoke on actual Chromium, not mocked DOM.
 for(const width of [390,1280]){context=await browser.newContext({viewport:{width,height:844},hasTouch:width===390,isMobile:width===390});page=await context.newPage();await page.goto(url);await ready();for(const theme of ['light','dark']){await page.evaluate(t=>applyTheme(t),theme);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.evaluate(()=>toggleHistoryDetail('Bonjour'));await pause(60);const box=await page.locator('#historyDetails .history-detail-card').boundingBox();assert(box.x>=0&&box.x+box.width<=width+1);await page.evaluate(()=>closeHistoryDetail());}await context.close();}record('390px touch/mobile + desktop 1280px / light and dark popup bounds');
 // Search, the random button, the synonym/antonym tags and "Add new words" read the word database (no AI): a word that is looked up is only shown, adding is a durable commit of its own.
 context=await browser.newContext();page=await context.newPage();await page.goto(url);await ready();
 {
  const frOrder=JSON.parse(fs.readFileSync(path.join(root,'packs','fr-tr','order.json'),'utf8')),levelWords=levels=>frOrder.chunks.filter(chunk=>levels.includes(chunk.level)).flatMap(chunk=>chunk.words);
  const listed=()=>page.evaluate(()=>getHistory());
  // a tag in a word's details opens the word window with the word from the database; nothing is added until the button is pressed
  await page.evaluate(()=>toggleHistoryDetail('Bonjour'));await page.evaluate(()=>{document.querySelector('#historyDetails details.fold').open=true;});
  await page.locator('#historyDetails .clickable-badge').first().click();
  await page.waitForSelector('#relatedWordPopup [data-add-related-word]');
  assert.equal(await page.locator('#relatedWordPopup .word-title').first().textContent(),'salut');
  assert.equal(await page.evaluate(()=>VocVocData.getWordByText('salut')),null);assert.equal(await page.locator('#relatedWordPopup .card-archive-btn').count(),0);
  await page.evaluate(()=>{closeRelatedWordPopup();closeHistoryDetail();});
  // "Add new words": the next ten words of the chosen level in one durable commit that counts towards the daily goal
  const first=await listed(),revision=await page.evaluate(()=>VocVocStorage.adapter.revision);
  await page.evaluate(()=>addNewWords());
  const added=(await listed()).filter(word=>!first.includes(word));
  assert.equal(added.length,10);assert.equal(await page.evaluate(()=>VocVocData.getDailyUsage().count),10);assert.equal(await page.evaluate(()=>VocVocStorage.adapter.revision),revision+1);
  assert.deepEqual(added.slice().sort(),levelWords(['A1']).filter(word=>!first.map(x=>x.toLowerCase()).includes(word)).slice(0,10).sort(),'the first words of the chosen level, in the order of the course');
  assert.equal(await page.locator('#contentArea .main-word-card').count(),first.length+10);
  // search: a word of another level is shown with the Add button and is not added; the button adds it, without counting as a daily word
  const other=levelWords(['C1','C2'])[0];
  await page.evaluate(word=>{document.getElementById('searchInput').value=word;return handleSearch();},other);
  await page.waitForSelector('#relatedWordPopup [data-add-related-word]');
  assert.equal(await page.locator('#relatedWordPopup .word-title').first().textContent(),other);
  assert.equal(await page.evaluate(word=>VocVocData.getWordByText(word),other),null);assert.equal(await page.locator('#relatedWordPopup .card-archive-btn').count(),0);
  await page.evaluate(word=>addRelatedWordToList(word),other);
  assert(await page.evaluate(word=>VocVocData.getHistoryWords().includes(word),other));assert.equal(await page.evaluate(()=>VocVocData.getDailyUsage().count),10);
  const known=(await listed()).length;
  // a word that is not in the database says so
  await page.evaluate(()=>{document.getElementById('searchInput').value='zzzxqjk';return handleSearch();});
  await page.waitForSelector('#relatedWordPopup .error-box');
  assert.match(await page.locator('#relatedWordPopup .error-box').textContent(),/veritabanında yok/);assert.equal((await listed()).length,known);
  await page.evaluate(()=>closeRelatedWordPopup());
  await page.reload();await ready();assert(await page.evaluate(word=>VocVocData.getHistoryWords().includes(word),other));assert.equal((await listed()).length,known);
 }
 record('Search / Random / synonym tags show the word database in the word window without adding; Add new words is one atomic batch; Add keeps what was shown; persistence');await context.close();
 // Tags: a word of the list can be labelled; the labels are found by the History filter and by "#tag" in the search box. The Tags section is closed to one line (the title and a +) until the + is pressed.
 {
  context=await browser.newContext({viewport:{width:1000,height:850}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await ready();
  const tagsOf=word=>page.evaluate(w=>VocVocData.getWordByText(w).tags||[],word);
  const listed=()=>page.locator('#historyArea .history-chip span').allTextContents();
  const openDetails=async word=>{await page.evaluate(w=>toggleHistoryDetail(w),word);await page.waitForSelector('#historyDetails .tags-section');};
  const suggestions=()=>page.locator('#historyDetails .tag-existing button').allTextContents();
  const plus='#historyDetails [data-section-toggle="tags"]';
  const openSection=async()=>{if(await page.locator(plus).getAttribute('aria-expanded')!=='true')await page.locator(plus).click();await page.waitForSelector('#historyDetails .tag-input',{state:'visible'});};
  await openDetails('Bonjour');
  // closed by default: the title and one button, the +; nothing else shows, and there is no "no tags yet" line anywhere
  assert.equal(await page.locator('#historyDetails .tags-section .section-body').isHidden(),true);
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#historyDetails .tags-section .section-head button')].map(button=>[button.getAttribute('aria-label'),button.getAttribute('aria-expanded'),button.textContent.trim()])),[['Etiket ekle','false','+']]);
  assert.equal(await page.locator('#historyDetails .tags-section .tag-empty').count(),0);
  await page.locator(plus).click();                                                                   // open: the field and the tags in use show at once, the tag list does not (the word has none)
  assert.equal(await page.evaluate(()=>document.activeElement.classList.contains('tag-input')),true);
  assert.equal(await page.locator('#historyDetails .tags-section .tag-list').count(),0);assert.match(await page.locator('#historyDetails .tags-section').textContent(),/^\s*Etiketler\s+\+\s+Ekle\s*$/);
  // typed with a # and capital letters, added with Enter: stored clean, and the field is ready for the next tag
  await page.locator('#historyDetails .tag-input').fill('  #Selam ');await page.keyboard.press('Enter');
  await page.waitForFunction(()=>VocVocData.getWordByText('Bonjour').tags?.[0]==='selam');
  assert.deepEqual(await page.locator('#historyDetails .tag-chip-main').allTextContents(),['#selam']);
  assert.equal(await page.evaluate(()=>document.activeElement.classList.contains('tag-input')),true);
  await page.locator('#historyDetails .tag-input').fill('günlük');await page.locator('#historyDetails .tag-add-btn').click();
  await page.waitForFunction(()=>VocVocData.getWordByText('Bonjour').tags?.length===2);
  assert.deepEqual(await tagsOf('Bonjour'),['selam','günlük']);
  assert.equal(await page.locator('#historyDetails .tags-section .tag-count').textContent(),'2');
  // the same tag again changes nothing; a tag that is already on the word is shown with a tick and cannot be added again
  await page.locator('#historyDetails .tag-input').fill('SELAM');await page.keyboard.press('Enter');await pause(200);
  assert.deepEqual(await tagsOf('Bonjour'),['selam','günlük']);
  await page.locator('#historyDetails .tag-input').fill('');
  assert.deepEqual(await suggestions(),['#günlük ✓','#selam ✓']);
  await page.locator('#historyDetails .tag-suggest',{hasText:'#selam'}).click({force:true});await pause(200);                       // aria-disabled: a press does nothing
  assert.deepEqual(await tagsOf('Bonjour'),['selam','günlük']);
  // another word: the section is closed again (it is closed every time a word is shown, like the folds); opened, the field and the tags in use are there, most used first
  await page.evaluate(()=>closeHistoryDetail());await openDetails('Merci');
  assert.deepEqual(await page.evaluate(()=>[document.querySelector('#historyDetails [data-section-toggle="tags"]').getAttribute('aria-expanded'),document.querySelector('#historyDetails .tags-section .section-body').hidden]),['false',true]);
  await page.locator(plus).click();assert.equal(await page.locator('#historyDetails .tag-input').isVisible(),true);
  assert.deepEqual(await suggestions(),['#günlük','#selam']);
  // typing narrows them (accents and case do not matter), so an existing tag is seen before a new one is made; what is typed and does not exist is offered as new
  await page.locator('#historyDetails .tag-input').fill('GUN');assert.deepEqual(await suggestions(),['#günlük','Yeni etiket: gun']);
  await page.locator('#historyDetails .tag-input').fill('zzz');assert.deepEqual(await suggestions(),['Yeni etiket: zzz']);
  await page.locator('#historyDetails .tag-input').fill('selam');assert.deepEqual(await suggestions(),['#selam']);                 // exact: no "new" offer
  await page.locator('#historyDetails .tag-input').fill('s');assert.deepEqual(await suggestions(),['#selam','Yeni etiket: s']);
  await page.locator('#historyDetails .tag-input').fill('');
  await page.locator('#historyDetails .tag-suggest',{hasText:'#selam'}).click();
  await page.waitForFunction(()=>VocVocData.getWordByText('Merci').tags?.[0]==='selam');
  assert.deepEqual(await suggestions(),['#selam ✓','#günlük']);                                // selam is now on two words, so it comes first
  // a new tag is made from what was typed, with the offer button
  await page.locator('#historyDetails .tag-input').fill('yeni etiket');await page.locator('#historyDetails .tag-new').click();
  await page.waitForFunction(()=>VocVocData.getWordByText('Merci').tags?.includes('yeni etiket'));
  // the + closes the section (it turns into a × while open) and opens it again
  assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('#historyDetails [data-section-toggle="tags"] span')).transform!=='none'),true,'the + is turned into a ×');
  await page.locator(plus).click();
  assert.deepEqual(await page.evaluate(()=>[document.querySelector('#historyDetails .tags-section .section-body').hidden,document.querySelector('#historyDetails [data-section-toggle="tags"]').getAttribute('aria-expanded')]),[true,'false']);
  await page.locator(plus).click();await page.locator('#historyDetails [data-tag-remove="'+await page.evaluate(()=>encodeDomText('yeni etiket'))+'"]').click();
  await page.waitForFunction(()=>VocVocData.getWordByText('Merci').tags?.join()==='selam');
  // a word that is not in the list has no tags section
  await page.evaluate(()=>openRelatedWordPopup('maison'));await page.waitForSelector('#relatedWordPopup [data-add-related-word]');
  assert.equal(await page.locator('#relatedWordPopup .tags-section').count(),0);
  await page.evaluate(()=>closeRelatedWordPopup());
  // tapping a tag shows the words that carry it: the details close, the History filter reads #selam
  await page.locator('#historyDetails .tag-chip-main').first().click();
  assert.equal(await page.locator('#historyDetails.open').count(),0);
  assert.equal(await page.inputValue('#historyFilterInput'),'#selam');
  assert.deepEqual((await listed()).sort(),['Bonjour','Merci']);
  // the History filter finds tags too, also without the # and without accents or case
  await page.fill('#historyFilterInput','gunluk');assert.deepEqual(await listed(),['Bonjour']);
  await page.fill('#historyFilterInput','JE');assert.deepEqual(await listed(),['Je']);                  // a word, not a tag
  await page.fill('#historyFilterInput','#');assert.deepEqual((await listed()).sort(),['Bonjour','Merci']);   // # alone: every word that has a tag
  // the search box: #tag opens the list, a tag nobody has says so, and nothing is looked up in the word database
  await page.fill('#historyFilterInput','');
  await page.evaluate(()=>{document.getElementById('searchInput').value='#günlük';return handleSearch();});
  assert.equal(await page.inputValue('#historyFilterInput'),'#günlük');assert.deepEqual(await listed(),['Bonjour']);
  assert.equal(await page.locator('#relatedWordPopup.open').count(),0);
  await page.evaluate(()=>{document.getElementById('searchInput').value='#yok';return handleSearch();});
  await page.waitForFunction(()=>/“yok” etiketli kelime yok/.test(document.querySelector('.app-alert .app-alert-text')?.textContent||''));
  await page.evaluate(()=>{showError('');document.getElementById('historyFilterInput').value='';renderHistory();});
  // removing a tag; the tags survive a reload and are part of the backup
  await openDetails('Bonjour');await page.locator(plus).click();
  await page.locator('#historyDetails [data-tag-remove]').first().click();
  await page.waitForFunction(()=>VocVocData.getWordByText('Bonjour').tags?.join()==='günlük');
  const exported=await page.evaluate(()=>VocVocData.export());
  assert.deepEqual(Object.values(exported.words).find(word=>word.word==='Bonjour').tags,['günlük']);
  await page.reload();await ready();assert.deepEqual(await tagsOf('Bonjour'),['günlük']);assert.deepEqual(await tagsOf('Merci'),['selam']);
  // a word keeps at most 12 tags: the field is replaced by a note
  await page.evaluate(()=>VocVocData.setWordTags('Je',Array.from({length:12},(_,i)=>'etiket'+i)));
  await openDetails('Je');await page.locator(plus).click();
  assert.equal(await page.locator('#historyDetails .tag-input').count(),0);assert.match(await page.locator('#historyDetails .tag-note').textContent(),/en çok 12 etiket/);assert.equal(await page.locator('#historyDetails .tag-note').isVisible(),true);
  await page.evaluate(()=>closeHistoryDetail());
  // removing a tag from a word with 12 gives the field back; the controls have names
  await openDetails('Je');await page.locator(plus).click();await page.locator('#historyDetails [data-tag-remove]').first().click();
  await page.waitForSelector('#historyDetails .tag-input',{state:'visible'});
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('#historyDetails .tags-section button,#historyDetails .tags-section input')].filter(el=>!(el.getAttribute('aria-label')||el.textContent||'').trim()).length),0);
  // nothing is remembered: after a reload the section of the same word is closed again
  await page.reload();await ready();await openDetails('Je');
  assert.equal(await page.locator(plus).getAttribute('aria-expanded'),'false');assert.equal(await page.evaluate(()=>localStorage.getItem('VOCVOC_DETAIL_SECTIONS')),null);
  await context.close();
 }
 record('Tags: closed to one line (the title and a +) until the + is pressed; the field and the tags in use show then and narrow as you type (a tag already on the word is ticked, a new one is offered); added with Enter or a button, removed, found by the History filter and by #tag in the search box, kept in the backup, at most 12 a word, none on a word that is not in the list; no "no tags yet" line');
 // The word window for a word that is already in the list has no second Close button, and search finds words typed with Turkish letters and suggests words that look alike
 {
  context=await browser.newContext({viewport:{width:1000,height:850}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await ready();
  const search=text=>page.evaluate(value=>{document.getElementById('searchInput').value=value;return handleSearch();},text);
  const title=()=>page.locator('#relatedWordPopup .word-title').first().textContent();
  // already in the list: the note and the × only
  await search('bonjour');await page.waitForSelector('#relatedWordPopup .related-listed');
  assert.equal(await page.locator('#relatedWordPopup .related-listed').textContent(),'Bu kelime zaten listende.');
  assert.equal(await page.locator('#relatedWordPopup .related-actions button').count(),0);
  assert.equal(await page.locator('#relatedWordPopup .word-popup-close').count(),1);
  await page.locator('#relatedWordPopup .word-popup-close').click();assert.equal(await page.locator('#relatedWordPopup.open').count(),0);
  // a Turkish keyboard has no î: ı, I and i all find île
  for(const typed of ['ıle','ILE','ile','İle']){await search(typed);await page.waitForSelector('#relatedWordPopup [data-add-related-word]');assert.equal(await title(),'île',typed);}
  // a typo: not in the database, but the words that look like it are offered, and one opens its word window (still not added)
  await search('maisson');await page.waitForSelector('#relatedWordPopup .error-box');
  assert.match(await page.locator('#relatedWordPopup .error-box').textContent(),/“maisson” kelime veritabanında yok/);
  assert.equal(await page.locator('#relatedWordPopup .similar-words .section-title').textContent(),'Benzer kelimeler');
  assert.equal(await page.locator('#relatedWordPopup .similar-words .clickable-badge').first().textContent(),'maison');
  const before=await page.evaluate(()=>getHistory().length);
  await page.locator('#relatedWordPopup .similar-words .clickable-badge').first().click();
  await page.waitForSelector('#relatedWordPopup [data-add-related-word]');assert.equal(await title(),'maison');assert.equal(await page.evaluate(()=>getHistory().length),before);
  // a found word brings its spelling variants: ou - où
  await search('ou');await page.waitForSelector('#relatedWordPopup [data-add-related-word]');
  assert.equal(await title(),'ou');assert(await page.locator('#relatedWordPopup .similar-words .clickable-badge',{hasText:'où'}).count()>0);
  // nonsense has nothing to suggest
  await search('zzzxqjk');await page.waitForSelector('#relatedWordPopup .error-box');assert.equal(await page.locator('#relatedWordPopup .similar-words').count(),0);
  await page.locator('#relatedWordPopup .word-popup-close').click();
  // like a dictionary: nothing under three letters; from the third the words that begin with them are listed, picked with the arrow keys + Enter or with the pointer
  const offered=()=>page.locator('#searchSuggest .search-suggest-word').allTextContents();
  await page.locator('#searchInput').fill('ma');assert.deepEqual([await offered(),await page.locator('#searchInput').getAttribute('aria-expanded')],[[],'false']);
  await page.locator('#searchInput').fill('maiso');await page.waitForSelector('#searchSuggest .search-suggest-item');
  const words=await offered();assert.equal(words[0],'maison');assert.equal(words.length<=8&&words.every(word=>word.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().startsWith('maiso')),true);
  assert.equal(await page.locator('#searchInput').getAttribute('aria-expanded'),'true');
  await page.keyboard.press('ArrowDown');assert.equal(await page.locator('#searchSuggest .search-suggest-item').first().getAttribute('aria-selected'),'true');
  assert.equal(await page.locator('#searchInput').getAttribute('aria-activedescendant'),'searchSuggest0');
  await page.keyboard.press('Enter');await page.waitForSelector('#relatedWordPopup [data-add-related-word]');
  assert.equal(await title(),'maison');assert.equal(await page.locator('#searchSuggest .search-suggest-item').count(),0);            // the list is closed and the word window is open
  await page.locator('#relatedWordPopup .word-popup-close').click();
  await page.locator('#searchInput').fill('maiso');await page.locator('#searchSuggest .search-suggest-item').first().click();
  await page.waitForSelector('#relatedWordPopup [data-add-related-word]');assert.equal(await title(),'maison');                          // the pointer does the same
  await page.locator('#relatedWordPopup .word-popup-close').click();
  await page.locator('#searchInput').fill('maiso');await page.waitForSelector('#searchSuggest .search-suggest-item');await page.keyboard.press('Escape');
  assert.equal(await page.locator('#searchSuggest .search-suggest-item').count(),0);                                                     // Escape closes the list
  await page.locator('#searchInput').fill('#abc');assert.equal(await page.locator('#searchSuggest .search-suggest-item').count(),0);   // a #tag is not a word
  await context.close();
 }
 record('Search: a word already in the list shows only the note (no second Close button); ı, İ and i find île; a typo shows the words that look like it; a found word shows its spelling variants; from the third letter the words that begin with it are listed under the box, picked with the keys or the pointer');
 // Points: a word that is not memorized yet earns 1 for picking its badge in the word list, 1 for listening to its pronunciation, 1 for opening it and seeing its meaning, 1 for opening the example sentences or idioms,
 // 1 for listening to them, 1 for being turned over on a Flip card, 2 for a right pair in the Matching test and 2 for a right answer in a test (10 in all); the chip of the word and the word on its card and in its window take a tone that follows the points
 {
  context=await browser.newContext({viewport:{width:390,height:844}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await ready();
  const study=word=>page.evaluate(w=>VocVocData.getWordByText(w).study||{},word);
  const score=word=>page.evaluate(w=>VocVocData.studyScore(VocVocData.getWordByText(w)),word);
  const chip=word=>page.locator('#historyArea .history-chip',{hasText:word});
  const card=word=>page.locator('#contentArea .main-word-card',{hasText:word});
  const spoken=(word,kind)=>page.evaluate(([w,k])=>window.dispatchEvent(new CustomEvent('vocvoc-spoken',{detail:{word:w,kind:k}})),[word,kind]);
  assert.deepEqual(await page.evaluate(()=>VocVocData.STUDY_POINTS),{picked:1,heard:1,opened:1,explored:1,read:1,flipped:1,match:2,quiz:2});
  assert.equal(await score('Bonjour'),0);assert.equal(await chip('Bonjour').getAttribute('data-score'),'0');
  // opening the card and seeing the meaning: +1
  await card('Bonjour').locator('.main-word-toggle').click();
  await page.waitForFunction(()=>VocVocData.getWordByText('Bonjour').study?.opened===true);
  assert.equal(await score('Bonjour'),1);
  assert.deepEqual([await chip('Bonjour').getAttribute('data-score'),await card('Bonjour').getAttribute('data-score')],['1','1']);   // the chip and the card follow at once
  // the points of the word in its window: the total is on the right of the title and the list is folded; the toggle after the total opens it and the choice is remembered
  assert.match(await card('Bonjour').locator('.study-total').textContent(),/1 \/ 10/);
  assert.equal(await card('Bonjour').locator('.study-section .section-body').isHidden(),true);
  assert.deepEqual(await card('Bonjour').locator('.study-section .section-head button').evaluateAll(buttons=>buttons.map(button=>[button.dataset.sectionToggle,button.getAttribute('aria-label'),button.getAttribute('aria-expanded')])),[['study','Puan: 1 / 10','false']]);        // the badge with the total is the button: no arrow beside it
  const headBox=await card('Bonjour').locator('.study-section .section-head').boundingBox(),totalBox=await card('Bonjour').locator('.study-total').boundingBox();
  assert(totalBox.x+totalBox.width>=headBox.x+headBox.width-2&&totalBox.x>headBox.x+headBox.width/2,'the badge is at the right end of the line: '+JSON.stringify({headBox,totalBox}));
  assert.equal(await card('Bonjour').locator('.study-section .section-head button').count(),1);   // and there is nothing else to press in it
  await card('Bonjour').locator('.study-section [data-section-toggle]').click();
  assert.equal(await card('Bonjour').locator('.study-list').isVisible(),true);assert.equal(await card('Bonjour').locator('.study-list li').count(),8);
  await card('Bonjour').locator('.study-section .section-title').click();assert.equal(await card('Bonjour').locator('.study-list').isHidden(),true);      // the whole line is the button, not only the badge
  await card('Bonjour').locator('.study-section [data-section-toggle]').click();assert.equal(await card('Bonjour').locator('.study-list').isVisible(),true);
  assert.equal(await card('Bonjour').locator('.study-list li.done').count(),1);
  assert.deepEqual(await card('Bonjour').locator('.study-list .study-points').allTextContents(),['+1','+1','+1','+1','+1','+1','+2','+2']);
  assert.match(await card('Bonjour').locator('.study-list').textContent(),/Kelime listesinden kelime rozetini seçtin[^]*Okunuşunu dinledin[^]*Kelimeyi açıp anlamına baktın[^]*Flip kartında kelimeyi görüp çevirdin[^]*Eşleştirmeyi doğru yaptın[^]*Testte doğru cevapladın/);
  // opening the example sentences (or the idioms): +1, once
  await card('Bonjour').locator('details[data-study-fold] summary').first().click();
  await page.waitForFunction(()=>VocVocData.getWordByText('Bonjour').study?.explored===true);
  assert.equal(await score('Bonjour'),2);
  await card('Bonjour').locator('details[data-study-fold] summary').first().click();await card('Bonjour').locator('details[data-study-fold] summary').first().click();   // closed and opened again
  await pause(300);assert.equal(await score('Bonjour'),2);
  // listening to the word: +1; listening to a sentence or an idiom: +1 (the read-aloud button of the new interface tells the app)
  await spoken('Bonjour','word');await page.waitForFunction(()=>VocVocData.getWordByText('Bonjour').study?.heard===true);
  await spoken('Bonjour','sentence');await page.waitForFunction(()=>VocVocData.getWordByText('Bonjour').study?.read===true);
  assert.equal(await score('Bonjour'),4);assert.match(await card('Bonjour').locator('.study-total').textContent(),/4 \/ 10/);
  assert.match(await chip('Bonjour').getAttribute('title'),/ · Puan: 4 \/ 10$/);
  assert.equal(await card('Bonjour').locator('.study-list li.done').count(),4);                // the open list is redrawn, not folded, by a new point
  assert.equal(await card('Bonjour').locator('.study-list').isVisible(),true);
  // the badge of the word in the word list: picking it (and only that) is worth a point, once; the word in the window takes the tone of its points, and follows them
  await chip('Bonjour').click();await page.waitForFunction(()=>VocVocData.getWordByText('Bonjour').study?.picked===true);
  assert.equal(await score('Bonjour'),5);
  assert.deepEqual(await page.evaluate(()=>{const panel=document.querySelector('#historyDetails .word-detail-panel'),title=panel.querySelector('.word-title'),probe=document.createElement('span');probe.style.color='var(--score-ink)';panel.append(probe);const ink=getComputedStyle(probe).color;probe.remove();return [panel.dataset.score,getComputedStyle(title).color===ink,ink!==getComputedStyle(document.body).color];}),['5',true,true]);
  await page.evaluate(()=>closeHistoryDetail());
  await chip('Bonjour').click();await pause(300);assert.equal(await score('Bonjour'),5);await page.evaluate(()=>closeHistoryDetail());      // picked again: nothing more
  // a Flip card that is seen and turned over: +1 for its word, once (turning it back and over again earns nothing more)
  await page.evaluate(()=>startFlip());await page.waitForSelector('#flipOverlay.open #flipCard');
  for(let guard=0;guard<40&&await page.evaluate(()=>flipSession.cards[flipSession.index].word)!=='Bonjour';guard++)await page.evaluate(()=>moveFlip(1));
  assert.equal(await page.evaluate(()=>flipSession.cards[flipSession.index].word),'Bonjour');
  assert.equal((await study('Bonjour')).flipped,undefined);                                    // looking at the front earns nothing
  await page.evaluate(()=>toggleFlip());await page.waitForFunction(()=>VocVocData.getWordByText('Bonjour').study?.flipped===true);
  assert.equal(await score('Bonjour'),6);assert.equal(await chip('Bonjour').getAttribute('data-score'),'6');
  await page.evaluate(()=>toggleFlip());await page.evaluate(()=>toggleFlip());await pause(300);assert.equal(await score('Bonjour'),6);
  await page.evaluate(()=>closeFlip());
  // a right answer in a test: +2 for each word that was asked (a wrong one earns nothing)
  await page.evaluate(()=>VocVocData.addWordBatch(Array.from({length:12},(_,i)=>({word:'pt'+String(i).padStart(2,'0'),meaning:'anlam '+i}))));
  await page.evaluate(()=>startQuiz());await page.waitForSelector('#contentArea .quiz-option');
  const asked=[];
  for(let question=0;question<10;question++){
   const answer=await page.evaluate(()=>quizSession.questions[quizSession.index].word);asked.push(answer);
   const wrong=question===0;                                                                    // the first one is answered wrong on purpose
   const pick=wrong?await page.evaluate(correct=>[...document.querySelectorAll('#contentArea .quiz-option')].map(node=>node.textContent).find(text=>text.toLowerCase()!==correct.toLowerCase()),answer):answer;
   await page.locator('#contentArea .quiz-option:not([disabled])',{hasText:new RegExp('^'+pick.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')}).click();
   await page.waitForFunction(count=>quizSession.index>count,question);
  }
  const quizPoints=await page.evaluate(words=>words.map(word=>[word,VocVocData.getWordByText(word).study?.quiz===true]),asked);
  assert.equal(quizPoints[0][1],false);                                                         // the wrong answer
  assert.equal(quizPoints.slice(1).every(([,earned])=>earned),true);
  const quizzed=quizPoints[1][0];assert.equal(await score(quizzed)>=2,true);
  // memorized words do not earn points any more, a word that is not in the list never does
  const merciBefore=await score('Merci');                                                      // 2 when the quiz happened to ask Merci, otherwise 0: what was earned stays, nothing is added
  await page.evaluate(()=>markMemorized('Merci'));await page.waitForFunction(()=>VocVocData.getWordProgress('Merci').status==='memorized');
  await spoken('Merci','word');await spoken('maison','word');await pause(300);
  assert.deepEqual([await score('Merci'),await page.evaluate(()=>VocVocData.getWordByText('maison'))],[merciBefore,null]);
  assert.equal(await chip('Merci').getAttribute('data-score'),'0');
  await page.evaluate(()=>startFlip());await page.waitForSelector('#flipOverlay.open #flipCard');
  for(let guard=0;guard<40&&await page.evaluate(()=>flipSession.cards[flipSession.index].word)!=='Merci';guard++)await page.evaluate(()=>moveFlip(1));
  await page.evaluate(()=>toggleFlip());await pause(300);assert.equal(await score('Merci'),merciBefore);await page.evaluate(()=>closeFlip());      // a memorized word turned over earns nothing either
  // the points are saved (reload, backup) and every score has its own tone
  await page.reload();await ready();
  const askedRight=quizPoints.some(([word,earned])=>word==='Bonjour'&&earned);                 // Bonjour may have been one of the ten questions
  assert.equal(await score('Bonjour'),askedRight?8:6);assert.equal(await chip('Bonjour').getAttribute('data-score'),askedRight?'8':'6');
  const exported=await page.evaluate(()=>VocVocData.export());assert.deepEqual(Object.values(exported.words).find(word=>word.word==='Bonjour').study,{picked:true,opened:true,explored:true,heard:true,read:true,flipped:true,...(askedRight?{quiz:true}:{})});
  const tones=await page.evaluate(()=>{const out={};for(let n=0;n<=10;n++){const probe=document.createElement('button');probe.className='history-chip ui-pill score-'+n;probe.dataset.score=String(n);document.getElementById('historyArea').append(probe);out[n]=getComputedStyle(probe).borderTopColor;probe.remove();}return out;});
  assert.equal(new Set(Object.values(tones)).size,11,'eleven different tones: '+JSON.stringify(tones));
  // opening a word window (History) gives the "opened" point too, and the window shows the section for a word that is not memorized only
  await page.evaluate(()=>toggleHistoryDetail('pt11'));await page.waitForSelector('#historyDetails .study-section');
  await page.waitForFunction(()=>VocVocData.getWordByText('pt11').study?.opened===true);
  assert.equal(await page.evaluate(()=>VocVocData.getWordByText('pt11').study?.picked),undefined);    // opened without the chip (a quiz, a link): no point for picking it
  await page.evaluate(()=>closeHistoryDetail());await page.evaluate(()=>toggleHistoryDetail('Merci'));await page.waitForSelector('#historyDetails.open');
  assert.equal(await page.locator('#historyDetails .study-section').count(),0);
  await context.close();
 }
 record('Points: the badge picked in the word list +1, opening a word +1, its examples or idioms opened +1, the word listened to +1, a sentence or idiom listened to +1, a Flip card turned over +1, a right pair in Matching +2, a right answer in a test +2 (10 in all), each once; none for a memorized word or one that is not in the list; the chip and the word in its window take a tone from the points, the window lists them in a folding section whose badge is the toggle, they are saved and in the backup');
 // On the home screen the WORD takes the tone of its points (a darker tone in the light theme, a lighter one in the dark theme, readable on the card); the border of the card stays as it is. The meaning sits close under the line.
 {
  context=await browser.newContext({viewport:{width:390,height:844}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await ready();
  const probe=(theme)=>page.evaluate(theme=>{
   document.documentElement.setAttribute('data-theme',theme);
   const card=document.querySelector('#contentArea .main-word-card'),title=card.querySelector('.word-title'),out={};
   const toRgb=color=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);const [r,g,b,a]=ctx.getImageData(0,0,1,1).data;return [r,g,b,a/255];};
   const light=([r,g,b])=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);};return .2126*f(r)+.7152*f(g)+.0722*f(b);};
   const backdrop=()=>{let node=card;while(node){const rgba=toRgb(getComputedStyle(node).backgroundColor);if(rgba[3]===1)return rgba;node=node.parentElement;}return toRgb('#ffffff');};
   for(let n=0;n<=10;n++){
    card.dataset.score=String(n);card.className=card.className.replace(/\bscore-\d+\b/g,'').trim()+' score-'+n;
    const ink=toRgb(getComputedStyle(title).color),back=backdrop(),hi=Math.max(light(ink),light(back)),lo=Math.min(light(ink),light(back));
    out[n]={ink:getComputedStyle(title).color,border:getComputedStyle(card).borderTopColor,contrast:(hi+.05)/(lo+.05)};
   }
   document.documentElement.removeAttribute('data-theme');
   return out;
  },theme);
  for(const theme of ['light','dark']){
   const result=await probe(theme);
   assert.equal(new Set(Object.values(result).map(item=>item.ink)).size,11,theme+': eleven different word colours '+JSON.stringify(result));                // 0 is the normal colour
   assert.equal(new Set(Object.values(result).map(item=>item.border)).size,1,theme+': the border of the card does not change');
   for(const n of Object.keys(result))if(n!=='0')assert(result[n].contrast>=4.5,theme+' tone '+n+' on the card: contrast '+result[n].contrast.toFixed(2));
  }
  // the meaning sits close under the line below the word
  const first=page.locator('#contentArea .main-word-card').first();
  if(await first.getAttribute('class').then(value=>!/\bopen\b/.test(value)))await first.locator('.main-word-toggle').click();
  await page.waitForSelector('#contentArea .main-word-card.open .main-word-body .section-title');
  const gap=await page.evaluate(()=>{const open=document.querySelector('#contentArea .main-word-card.open');return open.querySelector('.main-word-body .section-title').getBoundingClientRect().top-open.querySelector('.main-word-toggle').getBoundingClientRect().bottom;});
  assert(gap>=0&&gap<=8,'"Anlam" starts '+gap+'px under the word row');
  // little room under the meaning (the next line starts close), and a separator above the Points and above the Tags, like the one above each fold
  const spacing=await page.evaluate(()=>{
   const open=document.querySelector('#contentArea .main-word-card.open'),meaning=open.querySelector('.meaning-section p').getBoundingClientRect(),fold=open.querySelector('.meaning-section').nextElementSibling.getBoundingClientRect();
   const line=name=>{const section=open.querySelector('.'+name+'-section'),style=getComputedStyle(section);return [style.borderTopWidth,style.borderTopStyle];};
   return {meaningToLine:Math.round(fold.top-meaning.bottom),points:line('study'),tags:line('tags')};
  });
  assert(spacing.meaningToLine>=0&&spacing.meaningToLine<=12,'the line under the meaning is '+spacing.meaningToLine+'px away');
  assert.deepEqual([spacing.points,spacing.tags],[['1px','solid'],['1px','solid']]);
  // the closed Points and Tags lines are as high as the fold lines above them (also with a larger text), the + is a plain sign at the right end, and the card has little room above its word
  for(const size of ['normal','large']){
   await page.evaluate(value=>applyFontSize(value),size);
   const rows=await page.evaluate(()=>{const open=document.querySelector('#contentArea .main-word-card.open'),h=el=>Math.round(el.getBoundingClientRect().height*10)/10;return {folds:[...open.querySelectorAll('details.fold')].map(h),study:h(open.querySelector('.study-section')),tags:h(open.querySelector('.tags-section'))};});
   assert(rows.folds.length>=1&&rows.folds.every(height=>Math.abs(height-rows.study)<=0.6&&Math.abs(height-rows.tags)<=0.6),size+': '+JSON.stringify(rows));
  }
  await page.evaluate(()=>applyFontSize('normal'));
  const plusInfo=await page.evaluate(()=>{const open=document.querySelector('#contentArea .main-word-card.open'),button=open.querySelector('.tags-section .section-add'),style=getComputedStyle(button),box=button.getBoundingClientRect(),row=open.querySelector('.tags-section').getBoundingClientRect(),fold=open.querySelector('details.fold').getBoundingClientRect();return {border:style.borderTopWidth,background:style.backgroundColor,rightGap:Math.round(row.right-box.right),sameRight:Math.abs(row.right-fold.right)<1,padTop:parseFloat(getComputedStyle(open).paddingTop)};});
  assert.deepEqual([plusInfo.border,plusInfo.background,plusInfo.sameRight],['0px','rgba(0, 0, 0, 0)',true]);assert(plusInfo.rightGap>=0&&plusInfo.rightGap<=6,'the + is at the right end: '+plusInfo.rightGap);assert(plusInfo.padTop<=10,'the card has little room above: '+plusInfo.padTop);
  await page.locator('#contentArea .main-word-card.open .study-section [data-section-toggle]').click();await page.locator('#contentArea .main-word-card.open .tags-section [data-section-toggle]').click();
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#contentArea .main-word-card.open [data-section-toggle]')].map(button=>button.getAttribute('aria-expanded'))),['true','true']);
  await page.locator('#contentArea .main-word-card.open .main-word-toggle').click();await page.locator('#contentArea .main-word-card .main-word-toggle').nth(1).click();      // another card opens: its Points and Tags are closed, whatever was done in the first one
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#contentArea .main-word-card.open [data-section-toggle]')].map(button=>button.getAttribute('aria-expanded'))),['false','false']);
  await context.close();
 }
 record('Home cards: the word takes the tone of its points in the light and the dark theme (readable, contrast at least 4.5), the border of the card does not change, and "Anlam" starts right under the line');
 // The triangle of an open card is level with the word, also when its type wraps onto a second line
 {
  context=await browser.newContext({viewport:{width:390,height:844}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(url);await ready();
  const levels=()=>page.evaluate(()=>[...document.querySelectorAll('#contentArea .main-word-card')].map(card=>{const middle=el=>{const box=el.getBoundingClientRect();return box.top+box.height/2;};return {open:card.classList.contains('open'),title:Math.round(middle(card.querySelector('.word-title'))*10)/10,triangle:Math.round(middle(card.querySelector('.main-card-chevron'))*10)/10,header:Math.round(card.querySelector('.word-header').getBoundingClientRect().height)};}));
  const closed=await levels();
  assert(closed.every(item=>Math.abs(item.title-item.triangle)<=1),'closed: '+JSON.stringify(closed));
  await page.locator('#contentArea .main-word-card',{hasText:'Bonjour'}).locator('.main-word-toggle').click();
  const open=(await levels()).find(item=>item.open);
  assert(open.header>closed[0].header*1.2,'the open card has a taller header: '+JSON.stringify(open));    // the type of Bonjour wraps onto a second line
  assert(Math.abs(open.title-open.triangle)<=1,'open: '+JSON.stringify(open));
  await context.close();
 }
 record('Cards: the triangle is vertically level with the word, closed and open, also when the type wraps onto a second line');
 // Actual pointer drags execute the async commit callbacks on every card family.
 context=await browser.newContext({viewport:{width:1000,height:850}});page=await context.newPage();await page.goto(url);await ready();
 const drag=async(selector,amount)=>{const box=await page.locator(selector).first().boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+amount,y+5,{steps:8});await page.mouse.up();};
 await page.evaluate(()=>toggleHistoryDetail('Bonjour'));await drag('#historyDetails .word-panel-scroll-body .section p',150);await page.waitForFunction(()=>VocVocData.getWordProgress('Bonjour').status==='memorized');
 await page.evaluate(()=>toggleHistoryDetail('Bonjour'));await drag('#historyDetails .word-panel-scroll-body .section p',-150);await page.waitForFunction(()=>VocVocData.getWordProgress('Bonjour').status==='active');record('History pointer swipe memorize/unmemorize persists');
 await page.evaluate(()=>openRelatedWordPopup('Merci'));await drag('#relatedWordPopup .word-panel-scroll-body .section p',150);await page.waitForFunction(()=>VocVocData.getWordProgress('Merci').status==='memorized');record('Related pointer swipe commits and closes');
 await page.evaluate(()=>{closeRelatedWordPopup();closeHistoryDetail();renderAllLocal();});await drag('#contentArea .main-word-card .main-word-toggle',150);await page.waitForFunction(()=>VocVocData.getWordProgress('Bonjour').status==='memorized');record('ContentArea pointer right swipe commits');
 await page.evaluate(()=>startFlip());const flipWord=await page.evaluate(()=>flipSession.cards[flipSession.index].word);const flipStatus=await page.evaluate(w=>VocVocData.getWordProgress(w).status,flipWord);await drag('#flipCard',flipStatus==='memorized'?-150:150);await page.waitForFunction(({w,status})=>VocVocData.getWordProgress(w).status!==status,{w:flipWord,status:flipStatus});await page.evaluate(()=>closeFlip());record('Flip pointer drag commits status');
 const pure=await page.evaluate(async()=>{const adapter=VocVocStorage.adapter,revision=adapter.revision,read=adapter.read;adapter.read=()=>{throw new Error('render read disk');};try{for(let i=0;i<100;i++){renderWordCard({word:'Je',meaning:'meaning'});VocVocData.getWordByText('Je');}return revision===adapter.revision;}finally{adapter.read=read;}});assert(pure);record('render/getter hot paths do not write/read IndexedDB');
 // Data safety: hostile backup files never reach storage, the API key never leaves in a backup, bulk deletes keep the recovery copy.
 {
  const KEY='AIza-SECRET-REGRESSION-KEY',dump=()=>page.evaluate(()=>JSON.stringify(VocVocData.getDb()));
  let dialogs=0;const onDialog=d=>{dialogs++;d.dismiss();};page.on('dialog',onDialog);
  await page.evaluate(k=>{localStorage.setItem('VOCVOC_SECRET_GEMINI_API_KEY',JSON.stringify(k));openModal();document.getElementById('backupControls').open=true;},KEY);
  const stable=await dump(),envelope=JSON.parse(stable);
  const hostile={
   'larger than 10 MB':Buffer.alloc(10*1024*1024+1,32),
   'corrupt JSON':Buffer.from('{"exportVersion":1,"schemaVersion":1,"words":'),
   'wrong schema version':Buffer.from(JSON.stringify({exportVersion:1,...envelope,schemaVersion:2})),
   'secret field':Buffer.from(JSON.stringify({exportVersion:1,...envelope,apiKey:KEY})),
   'not an object':Buffer.from('[1,2,3]')
  };
  for(const [label,buffer] of Object.entries(hostile)){
   await page.locator('#importDataFile').setInputFiles({name:'bad.json',mimeType:'application/json',buffer});
   await page.waitForFunction(()=>document.querySelector('.app-alert'));
   assert.equal(await dump(),stable,label);assert.equal(await page.evaluate(()=>document.querySelector('.container').inert),false,label);
   await page.evaluate(()=>showError(''));await page.waitForFunction(()=>!document.querySelector('.app-alert'));
  }
  assert.equal(dialogs,0);page.off('dialog',onDialog);
  record('hostile backup files (oversize, corrupt, wrong schema, secret field) reject without changing data');
  const plain=JSON.stringify(await page.evaluate(()=>VocVocData.export()));assert(!plain.includes(KEY)&&!/GEMINI_API_KEY|VOCVOC_SECRET|"apiKey"|api_key/i.test(plain));
  await page.evaluate(()=>VocVocData.addWordBatch(Array.from({length:6},(_,i)=>({word:'seedword'+i,meaning:'m'}))));
  const names=await page.evaluate(()=>Object.values(VocVocData.getDb().words).map(w=>w.word));assert(names.length>=6);
  const recoveryOf=()=>page.evaluate(async()=>{const r=await VocVocData.recoveryExport();return r&&JSON.stringify(r.words);}),rec0=await recoveryOf();
  await page.evaluate(w=>VocVocData.deleteWords([w]),names[0]);assert.equal(await recoveryOf(),rec0); // single delete leaves the copy alone
  const idsBefore=Object.keys(JSON.parse(await dump()).words);
  await page.evaluate(w=>VocVocData.deleteWords(w),[names[1],names[2]]);
  assert.deepEqual(Object.keys(JSON.parse(await recoveryOf())).sort(),idsBefore.sort()); // copy = state right before the bulk delete
  assert.equal(Object.keys(JSON.parse(await dump()).words).length,idsBefore.length-2);
  const [recoveryDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#recoveryDataBtn').click()]);
  const recoveryFile=fs.readFileSync(await recoveryDownload.path(),'utf8'),recovered=JSON.parse(recoveryFile);
  assert(!recoveryFile.includes(KEY));assert.equal(recovered.exportVersion,1);assert(Object.values(recovered.words).some(w=>w.word===names[1]));
  record('API key absent from exports; bulk delete keeps a secret-free recovery copy');
  await page.evaluate(()=>{document.getElementById('backupControls').open=false;closeModal();}); // leave the UI as the next scenario expects
 }
 await page.evaluate(()=>openModal());await page.locator('#backupLabel').click();const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#exportDataBtn').click()]);const exportPath=await download.path();const exported=JSON.parse(fs.readFileSync(exportPath,'utf8'));assert.equal(exported.exportVersion,1);assert(!JSON.stringify(exported).includes('GEMINI_API_KEY')&&!JSON.stringify(exported).includes('AIza-SECRET-REGRESSION-KEY'));
 const restoreWord=exported.words[Object.keys(exported.words)[0]].word;await page.evaluate(w=>VocVocData.deleteWords([w]),restoreWord);page.once('dialog',dialog=>dialog.accept());await Promise.all([page.waitForNavigation(),page.locator('#importDataFile').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(exported))})]);await ready();assert(await page.evaluate(w=>!!VocVocData.getWordByText(w),restoreWord));record('Settings JSON download / confirmed file restore / reload');await context.close();
 // Baseline layout geometry is unchanged at zero safe-area inset.
 for(const width of [390,1280]){const geometries=[];for(const baseline of [true,false]){context=await browser.newContext({viewport:{width,height:844}});page=await context.newPage();await page.goto(baseline?base+'/baseline.html':url);if(!baseline){await ready();await page.evaluate(()=>document.querySelectorAll('.card-group-label').forEach(label=>{label.style.display='none';}));}geometries.push(await page.evaluate(()=>Object.fromEntries(['.container','#topChrome','#contentArea','.main-word-card','#historyArea'].map(selector=>{const el=document.querySelector(selector),rect=el.getBoundingClientRect(),css=getComputedStyle(el);return [selector,{x:rect.x,y:rect.y,width:rect.width,height:rect.height,font:css.fontSize,overflow:css.overflow}];}))));await context.close();}const diffs=[];for(const selector of Object.keys(geometries[0]))for(const key of Object.keys(geometries[0][selector]))if(geometries[0][selector][key]!==geometries[1][selector][key])diffs.push(`${selector}.${key} is ${geometries[1][selector][key]} (baseline ${geometries[0][selector][key]})`);assert.equal(diffs.length,0,`layout at ${width}px differs from the baseline: ${diffs.join('; ')}`);}record('SPA baseline geometry unchanged: mobile + desktop');
 // ===== Service Worker / offline / update matrix =====
 {
  const swAssets=JSON.parse(fs.readFileSync(path.join(root,'sw.js'),'utf8').match(/const ASSETS=(\[[^;]+\]);/)[1].replaceAll("'",'"'));
  const shellUrls=[...new Set(swAssets.map(asset=>new URL(asset,url).href))].sort(),cacheName=`vocvoc-shell-${encodeURIComponent('/VocVoc/')}-${shellVersion}`;
  const track=p=>{p.on('pageerror',e=>errors.push(e.message));return p;};
  // A fresh browser context with the CURRENT worker installed and controlling the page.
  const installed=async()=>{const c=await browser.newContext(),p=track(await c.newPage());await p.goto(url);await ready(p);await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await ready(p);await p.waitForFunction(()=>!!navigator.serviceWorker.controller);return {c,p};};
  const cacheEntries=p=>p.evaluate(async()=>{const out={};for(const key of await caches.keys()){const cache=await caches.open(key);out[key]=(await cache.keys()).map(request=>request.url).sort();}return out;});
  const swState=p=>p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return {installing:!!r.installing,waiting:!!r.waiting,active:!!r.active};});
  // Serve the next deploy and ask for an update. window.__installOutcome settles with the state the NEW worker ends in ('installed' or 'redundant' when
  // its install failed), so tests wait for the event instead of guessing a delay.
  const deploy=async(p,variant)=>{serveNext=true;skew=variant;await p.waitForFunction(()=>!!pwaRegistration);return p.evaluate(()=>{
    window.__installOutcome=new Promise(resolve=>{const timer=setTimeout(()=>resolve('no new worker found'),30000);
     pwaRegistration.addEventListener('updatefound',()=>{const worker=pwaRegistration.installing;worker.addEventListener('statechange',()=>{if(['installed','activated','redundant'].includes(worker.state)){clearTimeout(timer);resolve(worker.state);}});},{once:true});});
    return pwaRegistration.update().then(()=>'resolved',()=>'rejected');});};
  const installOutcome=p=>p.evaluate(()=>window.__installOutcome);

  // --- 1/2: first load + reload; nothing but the shell is ever cached
  {
   const {c,p}=await installed();const entries=await cacheEntries(p);
   assert.deepEqual(Object.keys(entries),[cacheName]);assert.deepEqual(entries[cacheName],shellUrls);
   record('SW: online first load + reload leave one versioned cache holding exactly the complete shell');
   // the word database is read from this site's packs/ folder into a cache of its own; the shell cache never takes a pack file
   await p.evaluate(word=>{document.getElementById('searchInput').value=word;return handleSearch();},'maison');
   await p.waitForSelector('#relatedWordPopup [data-add-related-word]');
   const after=await cacheEntries(p);
   assert.deepEqual(after[cacheName],entries[cacheName]);assert.deepEqual(Object.keys(after).sort(),[cacheName,'vocvoc-packs-v1'].sort());
   assert(after['vocvoc-packs-v1'].some(entry=>entry.endsWith('/packs/fr-tr/order.json'))&&after['vocvoc-packs-v1'].some(entry=>/\/packs\/fr-tr\/A1-\d\d\.json$/.test(entry)));
   record('SW: the word database goes into its own cache; the shell cache stays exactly the shell');
   await c.close();
  }
  // --- 3: install is all-or-nothing and verifies the shell belongs to the worker
  {
   const {c,p}=await installed();const words=await p.evaluate(()=>Object.keys(VocVocData.getDb().words).length);
   for(const variant of ['icon','meta']){ // 'icon': one shell file 404s; 'meta': new worker but old HTML (skewed/partial deploy)
    await deploy(p,variant);assert.equal(await installOutcome(p),'redundant',`${variant}: the install must fail`);
    assert.deepEqual(await swState(p),{installing:false,waiting:false,active:true},variant);
    assert.deepEqual(Object.keys(await cacheEntries(p)),[cacheName],variant); // no half-built next cache left behind
    assert.equal(await p.locator('#pwaUpdate').count(),0,variant);assert.equal(await p.title(),'VocVoc');
   }
   assert.equal(await p.evaluate(()=>Object.keys(VocVocData.getDb().words).length),words);
   await deploy(p,null);await p.waitForFunction(()=>!!pwaRegistration.waiting);await p.waitForSelector('#pwaUpdate'); // the next healthy deploy is not blocked by the earlier failures
   record('SW: broken or skewed deploy never replaces a working install; the next healthy deploy installs');
   serveNext=false;skew=null;await c.close();
  }
  // --- 4: cache evicted by the browser
  {
   const {c,p}=await installed();
   await p.evaluate(async()=>{for(const key of await caches.keys())await caches.delete(key);});
   await p.reload();await ready(p);assert.equal(await p.title(),'VocVoc'); // served from the network instead of a dead page
   await p.waitForFunction(async n=>{const keys=await caches.keys();return keys.length===1&&(await (await caches.open(keys[0])).keys()).length===n;},shellUrls.length);
   await c.setOffline(true);await p.reload();await ready(p);assert.equal(await p.title(),'VocVoc');
   record('SW: evicted cache is rebuilt from the network and serves offline again');await c.close();
  }
  // --- 5: banner dismissed, every tab closed: the update still arrives by itself, the database is untouched
  {
   const {c,p}=await installed();const before=await p.evaluate(()=>({revision:VocVocStorage.adapter.revision,words:Object.keys(VocVocData.getDb().words).length}));
   await deploy(p,null);await p.waitForFunction(()=>!!pwaRegistration.waiting);await p.waitForSelector('#pwaUpdate');await p.locator('#pwaUpdate .app-alert-close').click();await p.close();
   // Once the last client is gone the browser activates the waiting worker by itself. Watch that from a page OUTSIDE the scope
   // (it is not controlled, so it does not hold the old worker alive), and only then open the app again, as a user would.
   const watcher=await c.newPage();await watcher.goto(base+'/baseline.html');
   await watcher.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration('/VocVoc/');return !!r&&!r.waiting&&!r.installing&&r.active?.state==='activated';},null,{timeout:30000});await watcher.close();
   // Chromium can leave the very first navigation made right after a worker swap pending (it reproduces with the original sw.js too);
   // a stuck attempt is abandoned after 10 s. What must hold is that the update gets served without any user action on the update UI.
   const tries=[];let fresh=null;for(let i=0;i<6&&!fresh;i++){const q=track(await c.newPage());let title='(navigation did not finish)';try{await q.goto(url,{timeout:10000});title=await q.title();}catch(_){}tries.push(title);if(title==='VocVoc update test')fresh=q;else{await q.close();await pause(500);}}
   assert(fresh,`a waiting update must apply by itself once every tab is closed (titles seen: ${tries.join(' | ')})`);await ready(fresh);
   assert.deepEqual(await fresh.evaluate(async()=>({revision:VocVocStorage.adapter.revision,words:Object.keys(VocVocData.getDb().words).length,phase:(await VocVocStorage.adapter.read()).migration.phase})),{...before,phase:'complete'});
   record('update: dismissed banner still applies once every tab is closed; revision/words unchanged');serveNext=false;await c.close();
  }
  // --- 6: the worker never takes over: the interface is handed back, not left inert
  {
   const {c,p}=await installed();await deploy(p,null);await p.waitForFunction(()=>!!pwaRegistration.waiting);await p.waitForSelector('#pwaUpdate');
   await p.evaluate(()=>{window.__stillHere=true;pwaRegistration.waiting.postMessage=()=>{};}); // simulate an activation that never happens
   await p.locator('#pwaUpdate .ui-button').click();await p.waitForFunction(()=>document.querySelector('.container').inert===true);
   await p.waitForFunction(()=>document.querySelector('.container').inert===false,null,{timeout:20000});
   assert.match(await p.locator('#appAlertLayer').innerText(),/Güncelleme şu an etkinleştirilemedi/);assert.equal(await p.evaluate(()=>window.__stillHere),true); // no reload happened
   record('update: a worker that never takes over hands the interface back with a message');serveNext=false;await c.close();
  }
  // --- 7: old shell + current DB. A tab keeps running old code while another tab activates the update.
  {
   const {c,p:A}=await installed(),B=track(await c.newPage());await B.goto(url);await ready(B);
   await deploy(B,null);await B.waitForFunction(()=>!!pwaRegistration.waiting);await B.waitForSelector('#pwaUpdate');await A.evaluate(()=>{window.__oldShell=true;window.syncExternalCommit=()=>showPwaUpdate(true);}); // an old shell has no adoption: it only shows the banner
   await Promise.all([B.waitForNavigation(),B.locator('#pwaUpdate .ui-button').click()]);await ready(B);assert.equal(await B.title(),'VocVoc update test');
   assert.equal(await A.evaluate(()=>[window.__oldShell,document.title,document.querySelector('.container').inert].join()),'true,VocVoc,false'); // not reloaded, not frozen
   await B.evaluate(()=>VocVocData.setStatus('Bonjour','memorized')); // the new shell commits
   assert.equal(await A.evaluate(async()=>{try{await VocVocData.setStatus('Merci','memorized');return 'written';}catch(e){return e.storageCode||e.name;}}),'conflict'); // the old shell cannot overwrite it
   assert.equal(await A.evaluate(()=>VocVocData.getWordProgress('Bonjour').status),'active'); // its stale cache is untouched until it reloads
   await A.reload();await ready(A);assert.equal(await A.title(),'VocVoc update test');
   assert.deepEqual(await A.evaluate(()=>[VocVocData.getWordProgress('Bonjour').status,VocVocData.getWordProgress('Merci').status]),['memorized','active']);
   record('lifecycle: old shell + current DB: stale write rejected, no forced reload, reload gets new shell + current data');serveNext=false;await c.close();
  }
  // --- 8: new shell + migration-required DB (IndexedDB gone, legacy source retained)
  {
   const c=await browser.newContext(),p=track(await c.newPage());await p.goto(base+'/baseline.html');await p.evaluate(db=>localStorage.setItem('VOCVOC_DB_V1',JSON.stringify(db)),seed(120));
   await p.goto(url);await ready(p);await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await ready(p);await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
   await deploy(p,null);await p.waitForFunction(()=>!!pwaRegistration.waiting);await p.waitForSelector('#pwaUpdate');
   await Promise.all([p.waitForNavigation(),p.locator('#pwaUpdate .ui-button').click()]);await ready(p);assert.equal(await p.title(),'VocVoc update test');
   await p.evaluate(async()=>{VocVocStorage.adapter.close();await new Promise((resolve,reject)=>{const q=indexedDB.deleteDatabase('VOCVOC_PWA');q.onsuccess=resolve;q.onerror=()=>reject(q.error);q.onblocked=()=>reject(new Error('blocked'));});});
   await p.reload();await ready(p);
   assert.deepEqual(await p.evaluate(async()=>({ids:Object.keys(VocVocData.getDb().words).sort(),phase:(await VocVocStorage.adapter.read()).migration.phase})),{ids:Object.keys(seed(120).words).sort(),phase:'complete'});
   record('lifecycle: new shell + migration-required DB rebuilds from the retained source exactly once');serveNext=false;await c.close();
  }
  // --- 9: DB written by a NEWER schema is never modified; Retry lets a waiting worker take over
  {
   const {c,p}=await installed();
   const raw=()=>p.evaluate(()=>new Promise((resolve,reject)=>{const q=indexedDB.open('VOCVOC_PWA');q.onerror=()=>reject(q.error);q.onsuccess=()=>{const db=q.result,tx=db.transaction(['state','control']),out={};tx.objectStore('state').get('schema-v1').onsuccess=e=>out.state=e.target.result;tx.objectStore('control').get('revision').onsuccess=e=>out.revision=e.target.result;tx.objectStore('control').get('migration').onsuccess=e=>out.migration=e.target.result;tx.oncomplete=()=>{db.close();resolve(JSON.stringify(out));};tx.onerror=()=>reject(tx.error);};}));
   await p.evaluate(()=>new Promise((resolve,reject)=>{VocVocStorage.adapter.close();const q=indexedDB.open('VOCVOC_PWA');q.onerror=()=>reject(q.error);q.onsuccess=()=>{const db=q.result,tx=db.transaction(['state','control'],'readwrite');tx.objectStore('state').put({schemaVersion:2,futureField:{keep:'me'}},'schema-v1');tx.objectStore('control').put(7,'revision');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};}));
   const before=await raw();await p.reload();await p.waitForFunction(()=>!document.getElementById('storageRetry').hidden);
   assert.match(await p.locator('#storageBootMessage').textContent(),/Veri geçersiz/);assert.equal(await raw(),before); // the shell refuses it and writes nothing
   serveNext=true;skew=null;await Promise.all([p.waitForNavigation({timeout:30000}),p.locator('#storageRetry').click()]);
   await p.waitForFunction(()=>!document.getElementById('storageRetry').hidden);assert.equal(await p.title(),'VocVoc update test'); // Retry picked up the new deploy
   assert.equal(await raw(),before);record('lifecycle: newer-schema DB untouched by old and new shell; Retry takes over a waiting worker');serveNext=false;await c.close();
  }
  // --- 10: offline, through the real UI
  {
   context=await browser.newContext();page=track(await context.newPage());
   await page.goto(base+'/baseline.html');await page.evaluate(db=>localStorage.setItem('VOCVOC_DB_V1',JSON.stringify(db)),seed(100));
   await page.goto(url);await ready();await page.evaluate(()=>navigator.serviceWorker.ready);await page.reload();await ready();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
   await context.setOffline(true);await page.reload();await ready();
   const data=seed(100),named=status=>Object.values(data.progress).filter(p=>status?p.status===status:p.status!=='archived').map(p=>data.words[p.wordId].word).sort();
   const chips=async()=>(await page.locator('.history-chip').allTextContents()).map(t=>t.replace(/ ✓$/,'').trim());
   const pick=async(dropdown,value)=>{await page.locator(`#${dropdown} .ui-dropdown-trigger`).click();await page.locator(`#${dropdown} .ui-dropdown-option[data-value="${value}"]`).click();};
   // History + Memorized + filtering/sorting
   assert.deepEqual((await chips()).sort(),named());
   await page.fill('#historyFilterInput','word1');assert.deepEqual((await chips()).sort(),named().filter(w=>w.includes('word1')));await page.fill('#historyFilterInput','');
   await pick('historyStatusDropdown','memorized');assert.deepEqual((await chips()).sort(),named('memorized'));
   assert.equal(await page.locator('.history-chip:not(.memorized)').count(),0);await pick('historyStatusDropdown','all');
   await pick('historySortDropdown','za');assert.deepEqual(await chips(),[...named()].sort((a,b)=>b.localeCompare(a,'fr',{sensitivity:'base'})));await pick('historySortDropdown','none');
   record('offline UI: History, Memorized, filtering and sorting');
   // Saved word details, Archive, Undo
   await page.locator('.history-chip',{hasText:/^word1$/}).click();await page.waitForSelector('#historyDetails.open');
   assert.equal(await page.locator('#historyDetails .word-title').textContent(),'word1');assert.match(await page.locator('#historyDetails .section p').first().textContent(),/meaning 1/);
   await page.locator('#historyDetails .card-archive-btn').click();await page.waitForSelector('#archiveUndoToast.show');
   assert.equal(await page.evaluate(()=>VocVocData.getWordProgress('word1').status),'archived');assert.equal(await page.locator('.history-chip',{hasText:/^word1$/}).count(),0);
   await page.locator('#archiveUndoBtn').click();await page.waitForFunction(()=>VocVocData.getWordProgress('word1').status==='active');assert.equal(await page.locator('.history-chip',{hasText:/^word1$/}).count(),1);
   record('offline UI: saved word details, Archive and Undo');
   // Archive panel restore
   const archivedBefore=await page.evaluate(()=>VocVocData.getArchivedEntries().length);
   await page.locator('[onclick="openModal()"]').click();await page.locator('#archiveShowBtn').click();await page.waitForSelector('#archiveOverlay.open .archive-word');
   assert.equal(await page.locator('.archive-word').count(),archivedBefore);const archivedWord=(await page.locator('.archive-word').first().textContent()).trim().replace(/^✓\s*/,'');
   await page.locator('.archive-word').first().click();await page.locator('#archiveRestoreBtn').click();await page.waitForFunction(n=>VocVocData.getArchivedEntries().length===n-1,archivedBefore);
   assert.equal(await page.evaluate(w=>VocVocData.getWordProgress(w).status,archivedWord),'memorized');await page.locator('#archiveOverlay .ui-panel-close').click();
   record('offline UI: Archive panel restore');
   // Test + Recall
   for(const [button,count] of [['#testButton','Test'],['#recallButton','Recall']]){
    await page.locator(button).click();await page.waitForSelector('.quiz-option');assert.equal(await page.locator('.quiz-option').count(),4,count);
    await page.locator('.quiz-option').first().click();await page.waitForFunction(()=>document.querySelector('.quiz-count-v91')?.textContent.includes('2/10'));
   }
   record('offline UI: Test and Recall');
   // Settings persist across an offline reload
   await page.locator('[onclick="openModal()"]').click();await pick('themeDropdown','dark');                                            // no Save button: the choice is saved at once
   assert.equal(await page.evaluate(()=>document.documentElement.getAttribute('data-theme')),'dark');
   await page.waitForFunction(()=>VocVocData.getSettings().theme==='dark');await page.evaluate(()=>VocVocData.flush()); // Save is asynchronous: wait for the commit before reloading
   await page.reload();await ready();
   assert.deepEqual(await page.evaluate(()=>[document.documentElement.getAttribute('data-theme'),VocVocData.getSettings().theme]),['dark','dark']);
   record('offline UI: Settings saved and restored after an offline reload');
   // Everything that needs the word database fails gracefully and changes nothing (none of it was downloaded in this profile)
   await page.evaluate(()=>VocVocData.updateSettings({dailyLimit:'unlimited'}));const snapshot=await page.evaluate(()=>JSON.stringify(VocVocData.getDb()));
   const failsGracefully=async(label,action,where)=>{await action();await page.waitForSelector(where);assert.match(await page.locator(where).first().innerText(),/İnternet/,label);
    assert.equal(await page.evaluate(()=>JSON.stringify(VocVocData.getDb())),snapshot,label);assert.equal(await page.evaluate(()=>[document.querySelector('[onclick="addNewWords()"]').disabled,document.querySelector('.container').inert].join()),'false,false',label+': app usable');
    await page.evaluate(()=>{showError('');closeRelatedWordPopup();});await page.waitForFunction(()=>!document.querySelector('.app-alert')&&!document.querySelector('#relatedWordPopup.open'));};
   await failsGracefully('search',async()=>{await page.fill('#searchInput','inconnuword');await page.locator('[onclick="handleSearch()"]').click();},'#relatedWordPopup .error-box');
   await failsGracefully('add new words',()=>page.locator('[onclick="addNewWords()"]').click(),'.app-alert');
   record('offline UI: word-database actions fail gracefully and leave data untouched');await context.close();
  }
  // --- 11: true cold start. Brand-new browser process, same profile, server gone (connection refused): only the worker can answer.
  {
   const coldServer=http.createServer(server.listeners('request')[0]);await new Promise(r=>coldServer.listen(0,'127.0.0.1',r));const coldUrl=`http://127.0.0.1:${coldServer.address().port}/VocVoc/`;
   const profile=fs.mkdtempSync(path.join(os.tmpdir(),'vocvoc-profile-'));
   try{
    let pc=await chromium.launchPersistentContext(profile,launch),p=pc.pages()[0]||await pc.newPage();
    await p.goto(coldUrl);await ready(p);await p.evaluate(()=>navigator.serviceWorker.ready);await p.reload();await ready(p);await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await p.evaluate(()=>VocVocData.addWordBatch([{word:'persisted',meaning:'kept offline'}]));await p.evaluate(()=>VocVocData.flush());await pc.close();
    coldServer.closeAllConnections?.();await new Promise(r=>coldServer.close(r)); // from here on the network path to the app is dead
    const probe=p=>p.evaluate(async()=>({title:document.title,controlled:!!navigator.serviceWorker.controller,word:VocVocData.getWordByText('persisted')?.meaning,booted:document.getElementById('storageBoot').hidden,caches:(await caches.keys()).length}));
    pc=await chromium.launchPersistentContext(profile,launch);p=pc.pages()[0]||await pc.newPage();await p.goto(coldUrl);await ready(p);
    assert.deepEqual(await probe(p),{title:'VocVoc',controlled:true,word:'kept offline',booted:true,caches:1});await pc.close();
    record('offline cold start: new browser process, server unreachable, shell + IndexedDB data load from the worker');
    // The window of an installed PWA: a standalone app window opened on start_url.
    pc=await chromium.launchPersistentContext(profile,{...launch,args:[...(launch.args||[]),'--app='+coldUrl]});p=pc.pages()[0]||await pc.waitForEvent('page');await p.waitForURL(coldUrl,{timeout:20000});await ready(p);
    assert.deepEqual({...await probe(p),standalone:await p.evaluate(()=>matchMedia('(display-mode: standalone)').matches),start:p.url()},{title:'VocVoc',controlled:true,word:'kept offline',booted:true,caches:1,standalone:true,start:coldUrl});await pc.close();
    record('offline cold start: standalone app window (installed-PWA equivalent) opens from start_url with the server unreachable');
   }finally{coldServer.closeAllConnections?.();coldServer.close();fs.rmSync(profile,{recursive:true,force:true});}
  }
 }
 // ===== Word database: failures, the free word limit, the level-up question, and that nothing talks to an AI service =====
 {
  const frOrder=JSON.parse(fs.readFileSync(path.join(root,'packs','fr-tr','order.json'),'utf8')),levelWords=levels=>frOrder.chunks.filter(chunk=>levels.includes(chunk.level)).flatMap(chunk=>chunk.words);
  const aiRequests=[];
  const fresh=async()=>{                                                                          // a new profile that has downloaded nothing yet
   const c=await browser.newContext(),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
   await p.route('https://generativelanguage.googleapis.com/**',route=>{aiRequests.push(route.request().url());return route.abort();});
   await p.goto(url);await ready(p);return {c,p};
  };
  const snapshotOf=p=>p.evaluate(()=>JSON.stringify(VocVocData.getDb()));
  const alertSays=(p,pattern)=>p.waitForFunction(source=>new RegExp(source).test(document.querySelector('.app-alert .app-alert-text')?.textContent||''),pattern.source);
  const clearAlert=async p=>{await p.evaluate(()=>showError(''));await p.waitForFunction(()=>!document.querySelector('.app-alert'));};
  const overlayShown=p=>p.waitForFunction(()=>getComputedStyle(document.getElementById('levelUpOverlay')).display!=='none');
  const overlayState=p=>p.evaluate(()=>[getComputedStyle(document.getElementById('levelUpOverlay')).display,VocVocData.getSettings().difficulty].join());

  // the files cannot be had: a calm message, nothing changes, the controls stay usable, and the next try works
  {
   const {c,p}=await fresh();
   await p.route('**/packs/**',route=>route.abort());
   const before=await snapshotOf(p);
   await p.evaluate(()=>addNewWords());await alertSays(p,/ulaşılamıyor/);
   assert.equal(await snapshotOf(p),before);
   assert.equal(await p.evaluate(()=>[document.querySelector('[onclick="addNewWords()"]').disabled,document.querySelector('.container').inert].join()),'false,false');
   await clearAlert(p);await p.unroute('**/packs/**');
   await p.evaluate(()=>addNewWords());await p.waitForFunction(()=>VocVocData.getDailyUsage().count===10);
   await c.close();
  }
  // a damaged chunk is never used: the same calm message, nothing changes, and the next try with a good file works
  {
   const {c,p}=await fresh();
   await p.route('**/packs/fr-tr/A1-01.json',route=>route.fulfill({status:200,contentType:'application/json',body:'{ not json'}));
   const before=await snapshotOf(p);
   await p.evaluate(()=>addNewWords());await alertSays(p,/ulaşılamıyor/);
   assert.equal(await snapshotOf(p),before);
   await clearAlert(p);await p.unroute('**/packs/fr-tr/A1-01.json');
   await p.evaluate(()=>addNewWords());await p.waitForFunction(()=>VocVocData.getDailyUsage().count===10);
   await c.close();
  }
  record('word database: unreachable files and a damaged chunk give a calm message and change nothing; the next try works');

  // the free plan gives 40 words from each of the six levels (A1 … C2): Add new words fills exactly what is left of the chosen level, a looked-up word is held to
  // the allowance of ITS level (another level is still open, also the next one), and after the 40th word of a level that level needs Premium
  {
   const {c,p}=await fresh();
   const a1=levelWords(['A1']),a2=levelWords(['A2']),b1=levelWords(['B1']),c1=levelWords(['C1']);
   const usedOf=list=>p.evaluate(words=>words.filter(word=>!!VocVocData.getWordProgress(word)).length,list);   // the course has pairs that differ only by an accent (ou / où): one of them in the list counts for both
   const reaches=(list,count)=>p.waitForFunction(([words,wanted])=>words.filter(word=>!!VocVocData.getWordProgress(word)).length>=wanted,[list,count]);
   await p.evaluate(async list=>{await VocVocData.updateSettings({dailyLimit:'unlimited'});const fresh=list.filter(word=>!VocVocData.getWordProgress(word));const have=list.length-fresh.length;const key=word=>word.normalize('NFD').replace(/[̀-ͯ]/g,'').toLocaleLowerCase('fr'),twins=new Map();for(const word of list)twins.set(key(word),(twins.get(key(word))||0)+1);await VocVocData.addWordBatch(fresh.filter(word=>twins.get(key(word))===1).slice(0,37-have).map(word=>({word,meaning:'m'})));},a1);
   assert.equal(await usedOf(a1),37);
   await p.evaluate(()=>addNewWords());
   await reaches(a1,40);                                                                    // only the words that are still free
   await alertSays(p,/A1 seviyesinden 40 kelime/);                                            // and it says why there are no more, and what can be done
   const full=await snapshotOf(p);
   await p.evaluate(()=>addNewWords());await alertSays(p,/A1 seviyesinden 40 kelime/);assert.equal(await snapshotOf(p),full);
   await clearAlert(p);
   // a word of A1 that is not in the list yet cannot be added any more ...
   const extra=await p.evaluate(list=>list.find(word=>!VocVocData.getWordProgress(word)),a1);
   await p.evaluate(word=>{document.getElementById('searchInput').value=word;return handleSearch();},extra);
   await p.locator('#relatedWordPopup [data-add-related-word]').click();
   await alertSays(p,/A1 seviyesinden 40 kelime/);assert.equal(await snapshotOf(p),full);
   await clearAlert(p);
   // ... but a word of A2, B1 or C1 can: those levels have their own 40 (A2 is not part of A1 any more)
   for(const word of [a2[0],b1[0],c1[0]]){
    await p.evaluate(value=>{document.getElementById('searchInput').value=value;return handleSearch();},word);
    await p.locator('#relatedWordPopup [data-add-related-word]').click();
    await p.waitForFunction(value=>!!VocVocData.getWordProgress(value),word);
   }
   assert((await usedOf(a1))<=44,'the free level did not grow beyond its allowance (an accent twin may count for two)');
   // choosing B1 in Settings opens Add new words again (10 more words of that level)
   await p.evaluate(()=>VocVocData.updateSettings({difficulty:'B1'}));await p.evaluate(()=>addNewWords());
   await reaches(b1,11);
   // Premium has no limit in any level; when the plan ends nothing is removed and nothing more is added to a full group
   await p.evaluate(()=>VocVocPlan.set('premium'));await clearAlert(p);
   const beforePremium=await usedOf(a1);
   await p.evaluate(()=>VocVocData.updateSettings({difficulty:'A1'}));await p.evaluate(()=>addNewWords());await reaches(a1,beforePremium+10);
   await p.evaluate(()=>VocVocPlan.set('free'));await clearAlert(p);
   await p.evaluate(()=>VocVocData.addDailyUsage(-VocVocData.getDailyUsage().count));   // a new day, so the daily goal is not what answers
   await p.evaluate(()=>addNewWords());await alertSays(p,/A1 seviyesinden 40 kelime/);
   assert((await usedOf(a1))>=beforePremium+10,'nothing was taken away');
   await c.close();
  }
  record('free plan: 40 words from each of the six levels, Add new words fills exactly what is left of the chosen level, a looked-up word uses the allowance of its own level (A2 is open when A1 is full), Premium has none');

  // every word of the chosen level is in the list: the level-up question (No keeps the level, Yes does what Settings does), and the final note at the end of the course
  {
   const {c,p}=await fresh();
   await p.evaluate(async list=>{VocVocPlan.set('premium');await VocVocData.updateSettings({dailyLimit:'unlimited'});await VocVocData.addWordBatch(list.map(word=>({word,meaning:'m'})));},levelWords(['A1']));
   await p.evaluate(()=>addNewWords());await overlayShown(p);
   assert.equal(await p.locator('#levelUpCopy').textContent(),'Tebrikler! Bu seviyedeki tüm kelimeleri listene aldın, yeni seviyeye geçmek ister misin?');
   assert.deepEqual(await p.evaluate(()=>[document.getElementById('levelUpTitle').textContent,document.activeElement.id]),['Tebrikler!','levelUpYesBtn']);assert.equal(await p.locator('#levelUpNoBtn').isVisible(),true);
   await p.locator('#levelUpNoBtn').click();assert.equal(await overlayState(p),'none,A1');
   await p.evaluate(()=>addNewWords());await overlayShown(p);
   await p.locator('#levelUpYesBtn').click();
   await p.waitForFunction(()=>VocVocData.getSettings().difficulty==='A2');
   assert.equal(await p.evaluate(()=>document.getElementById('difficultySelect').value),'A2');await alertSays(p,/A2/);
   const b1=levelWords(['A2']).slice(0,10);
   await p.evaluate(()=>addNewWords());await p.waitForFunction(()=>VocVocData.getDailyUsage().count===10);
   assert.deepEqual(await p.evaluate(list=>list.filter(word=>!!VocVocData.getWordProgress(word)),b1),b1);
   await p.evaluate(async()=>{await VocVocData.updateSettings({difficulty:'C2'});offerNextLevel();});      // the last level: nothing comes after it
   await overlayShown(p);
   assert.equal(await p.locator('#levelUpCopy').textContent(),'Tebrikler! Tüm seviyeleri tamamladın, bendeki kelimelerin hepsini çektin.');
   assert.equal(await p.locator('#levelUpYesBtn').textContent(),'Tamam');
   assert.equal(await p.locator('#levelUpNoBtn').isVisible(),false);
   await p.locator('#levelUpYesBtn').click();assert.equal(await overlayState(p),'none,C2');
   await c.close();
  }
  record('level-up: asked when every word of the level is in the list, No keeps the level, Yes sets the next one like Settings, the end of the course gets its own note');
  assert.deepEqual(aiRequests,[],'no request ever went to an AI service');
  record('no request to an AI service in any word-database scenario');
 }
 // ===== Accessibility (keyboard only, no pointer) =====
 {
  context=await browser.newContext({viewport:{width:1000,height:800}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);await ready(); // fresh data: the Bonjour / Merci / Je starters
  const press=key=>page.keyboard.press(key);
  const active=()=>page.evaluate(()=>{const a=document.activeElement;return {id:a.id||'',tag:a.tagName,cls:String(a.className||''),text:(a.textContent||'').trim().slice(0,40),dialog:a.closest('[role="dialog"]')?.id||'',history:a.dataset?.historyWord||''};});
  const shown=id=>page.evaluate(i=>getComputedStyle(document.getElementById(i)).display!=='none',id);
  const waitShown=(id,on=true)=>page.waitForFunction(([i,want])=>(getComputedStyle(document.getElementById(i)).display!=='none')===want,[id,on]);
  const dialogInfo=id=>page.evaluate(i=>{const el=document.getElementById(i);return [el.getAttribute('role'),el.getAttribute('aria-modal'),(el.getAttribute('aria-labelledby')||'').split(' ').map(x=>document.getElementById(x)?.textContent||'').join(' ').trim()||el.getAttribute('aria-label')||''];},id);
  const tabUntil=async(test,limit=40)=>{for(let i=0;i<limit;i++){if(test(await active()))return true;await press('Tab');}return false;};
  const trapped=async(id,presses=40)=>{for(let i=0;i<presses;i++){await press('Tab');assert.equal((await active()).dialog,id,`Tab #${i} left ${id}`);}for(let i=0;i<8;i++){await press('Shift+Tab');assert.equal((await active()).dialog,id,`Shift+Tab #${i} left ${id}`);}};
  const unnamed=()=>page.evaluate(()=>{
   const visible=el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'&&!el.closest('[hidden],[inert]');
   const text=id=>document.getElementById(id)?.textContent||'';
   const nameOf=el=>{const by=el.getAttribute('aria-labelledby');if(by)return by.split(/\s+/).map(text).join(' ').trim();const label=el.getAttribute('aria-label');if(label&&label.trim())return label.trim();
    if(el.labels&&el.labels.length)return [...el.labels].map(l=>l.textContent).join(' ').trim();if(/^(BUTTON|A|SUMMARY)$/.test(el.tagName)||el.getAttribute('role')==='button')return (el.textContent||'').trim()||(el.getAttribute('title')||'').trim();return '';};
   return [...document.querySelectorAll('input:not([type=hidden]),select,textarea,button,summary,a[href],[role=button]')].filter(visible).filter(el=>!nameOf(el)).map(el=>el.outerHTML.slice(0,140));
  });
  // --- names: every visible control has an accessible name, in every main view
  assert.deepEqual(await unnamed(),[],'main view');
  assert.deepEqual(await page.evaluate(()=>[document.documentElement.lang,document.getElementById('searchInput').lang,document.getElementById('searchInput').getAttribute('aria-label')]),['tr','fr','Kelime girin...']);
  record('a11y: every control in the main view has an accessible name; search input is named and marked as the target language');

  // --- Settings: dialog semantics, focus trap, Escape, focus return, labelled controls, keyboard dropdowns
  await page.locator('[onclick="openModal()"]').focus();await press('Enter');await waitShown('modalOverlay');
  assert.deepEqual(await dialogInfo('modalOverlay'),['dialog','true','Ayarlar']);assert.equal((await active()).dialog,'modalOverlay');
  await page.evaluate(()=>{document.getElementById('backupControls').open=true;});
  assert.deepEqual(await unnamed(),[],'settings');
  assert.deepEqual(await page.evaluate(()=>['dailyLimitInput'].map(id=>[...document.getElementById(id).labels].map(l=>l.textContent).join(''))),['Günlük kelime limiti']);
  await trapped('modalOverlay',45);
  // a dropdown works from the keyboard: Enter opens on the current value, arrows move, Enter chooses and focus returns to the button
  await page.locator('#themeDropdown .ui-dropdown-trigger').focus();
  assert.match(await page.evaluate(()=>{const b=document.querySelector('#themeDropdown .ui-dropdown-trigger');return b.getAttribute('aria-labelledby').split(' ').map(id=>document.getElementById(id).textContent).join(' ');}),/Tema.*Sistem/);
  await press('Enter');assert.match((await active()).cls,/ui-dropdown-option/);assert.equal(await page.evaluate(()=>document.activeElement.dataset.value),'system');
  await press('ArrowDown');await press('Enter');
  assert.deepEqual([await page.evaluate(()=>document.getElementById('themeSelect').value),(await active()).cls.includes('ui-dropdown-trigger'),await page.locator('#themeDropdown.open').count()],['light',true,0]);
  await press('Enter');await press('Escape'); // Escape closes only the open menu, the dialog stays
  assert.deepEqual([await page.locator('#themeDropdown.open').count(),await shown('modalOverlay'),(await active()).cls.includes('ui-dropdown-trigger')],[0,true,true]);
  // destructive confirmations: the safe button has focus, Escape cancels, focus goes back to where it was
  await page.locator('#resetProgressBtn').focus();await press('Enter');await waitShown('resetConfirmOverlay');
  assert.deepEqual(await dialogInfo('resetConfirmOverlay'),['dialog','true','İlerlemeyi Sıfırla']);assert.equal((await active()).id,'resetCancelBtn');
  await trapped('resetConfirmOverlay',12);await press('Escape');await waitShown('resetConfirmOverlay',false);
  assert.deepEqual([await shown('modalOverlay'),(await active()).id],[true,'resetProgressBtn']);
  await page.locator('#nativeLanguageDropdown .ui-dropdown-trigger').focus();await press('Enter');await press('ArrowDown');await press('Enter'); // the next open language: the confirmation dialog asks first
  await waitShown('languageChangeOverlay');assert.equal((await active()).id,'languageChangeCancelBtn');assert.match((await dialogInfo('languageChangeOverlay'))[2],/Dil seçimi/);
  await press('Escape');await waitShown('languageChangeOverlay',false);
  assert.deepEqual([await page.evaluate(()=>document.getElementById('nativeLanguageSelect').value),(await active()).cls.includes('ui-dropdown-trigger')],['tr',true]); // nothing changed
  await press('Escape');await waitShown('modalOverlay',false);assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('onclick')),'openModal()');
  record('a11y: Settings + confirmation dialogs: role/aria-modal/name, focus trap, Escape, focus return, keyboard dropdowns, labelled fields');

  // --- Archive dialog
  await page.evaluate(()=>VocVocData.setStatus('Merci','archived'));
  await page.locator('[onclick="openModal()"]').focus();await press('Enter');await waitShown('modalOverlay');
  await page.waitForFunction(()=>!document.getElementById('archiveShowBtn').disabled); // Settings syncs this button one frame after opening
  await page.locator('#archiveShowBtn').focus();await press('Enter');await waitShown('archiveOverlay');
  assert.deepEqual(await dialogInfo('archiveOverlay'),['dialog','true','Arşiv']);assert.equal((await active()).dialog,'archiveOverlay');
  assert.deepEqual(await unnamed(),[],'archive');await trapped('archiveOverlay',20);
  await press('Escape');await waitShown('archiveOverlay',false);assert.notEqual((await active()).tag,'BODY'); // focus is not lost
  await page.evaluate(()=>VocVocData.setStatus('Merci','active'));await page.evaluate(()=>{renderHistory();renderAllLocal();});
  record('a11y: Archive dialog semantics, trap, Escape, focus not lost');

  // --- History details: dialog, target-language markup, no status buttons (the swipe does that), focus return
  const chip=word=>page.locator('.history-chip',{hasText:new RegExp(`^${word}( ✓)?$`)});
  await chip('Bonjour').focus();await press('Enter');await waitShown('historyDetails');
  assert.deepEqual(await dialogInfo('historyDetails'),['dialog','true','Bonjour']);assert.equal((await active()).dialog,'historyDetails');
  assert.deepEqual(await page.evaluate(()=>[document.querySelector('#historyDetails .word-title').lang,document.querySelector('#historyDetails .fr-text').lang,document.querySelector('.history-chip span').lang,document.querySelector('#historyDetails .section p').lang||'(inherits)']),['fr','fr','fr','(inherits)']);
  assert.deepEqual(await unnamed(),[],'history details');
  assert.deepEqual(await page.evaluate(()=>[document.querySelectorAll('#historyDetails .word-status-actions,#historyDetails [data-word-status]').length,document.querySelectorAll('#historyDetails .swipe-footer').length]),[0,1]);
  await press('Escape');await waitShown('historyDetails',false);
  assert.equal(await page.evaluate(()=>VocVocData.getWordProgress('Bonjour').status),'active');   // nothing changed without a swipe
  assert.equal((await active()).history,await page.evaluate(()=>encodeDomText('Bonjour'))); // back on the same chip
  await press('Enter');await waitShown('historyDetails');await press('Escape');await waitShown('historyDetails',false);assert.equal((await active()).history,await page.evaluate(()=>encodeDomText('Bonjour')));
  record('a11y: History details dialog; no status buttons under the card, swipe hints shown; target language marked; Escape returns focus to the chip');

  // --- Related word popup (opened from a synonym) stacks on top of the details dialog
  // the word comes from the word database (no AI): its headword is written the way the database has it
  await chip('Bonjour').focus();await press('Enter');await waitShown('historyDetails');
  await page.evaluate(()=>{document.querySelector('#historyDetails details.fold').open=true;});
  assert.equal(await tabUntil(a=>a.cls.includes('clickable-badge')),true);await press('Enter');await waitShown('relatedWordPopup');
  await page.waitForFunction(()=>!!document.querySelector('#relatedWordPopup [data-add-related-word]'));
  assert.deepEqual(await dialogInfo('relatedWordPopup'),['dialog','true','salut']);assert.equal((await active()).dialog,'relatedWordPopup');await trapped('relatedWordPopup',25);
  await press('Escape');await waitShown('relatedWordPopup',false);assert.deepEqual([await shown('historyDetails'),(await active()).cls.includes('clickable-badge')],[true,true]);
  await press('Escape');await waitShown('historyDetails',false);
  record('a11y: related word popup is a stacked dialog (trap, Escape closes only the top one, focus returns to the synonym)');

  // --- Main word card: opens from the keyboard; memorizing and closing are swipes, so there are no buttons under the card
  await page.evaluate(()=>{document.getElementById('searchInput').value='';renderAllLocal();});
  await page.locator('.main-word-toggle').first().focus();await press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-expanded')),'true');
  const cardWord=await page.evaluate(()=>decodeDomText(document.activeElement.closest('.main-word-card').dataset.word));
  assert.deepEqual(await page.evaluate(()=>[document.querySelectorAll('#contentArea .main-word-card.open .word-status-actions,#contentArea .main-word-card.open button[data-card-memorize],#contentArea .main-word-card.open button[data-card-dismiss]').length,document.querySelectorAll('#contentArea .main-word-card.open .swipe-footer').length]),[0,1]);
  await page.evaluate(()=>{renderHistory();renderAllLocal();});
  record('a11y: main card opens from the keyboard and has no status buttons; the swipe hints are shown');

  // --- Flip: keyboard shortcuts, focus kept; no status button under the card (the swipe does that)
  await page.locator('#flipButton').focus();await press('Enter');await waitShown('flipOverlay');
  assert.deepEqual(await dialogInfo('flipOverlay'),['dialog','true','Anlamı görmek için dokun']);assert.equal((await active()).id,'flipCard');
  assert.deepEqual(await unnamed(),[],'flip');
  await press('f');assert.equal(await page.locator('#flipRotator.is-flipped').count(),1);await press('f');assert.equal(await page.locator('#flipRotator.is-flipped').count(),0);
  const firstCard=await page.locator('#flipCard').textContent();await press('ArrowRight');await page.waitForFunction(text=>document.querySelector('#flipCard').textContent!==text,firstCard);
  const flipWord=(await page.locator('#flipCard').textContent()).trim(),before=await page.evaluate(w=>VocVocData.getWordProgress(w).status,flipWord);
  await press('m');await page.waitForFunction(([w,was])=>VocVocData.getWordProgress(w).status!==was,[flipWord,before]);
  assert.equal(await page.evaluate(()=>document.activeElement.classList.contains('flip-card')),true); // focus is back on the card after the re-render
  await press('m');await page.waitForFunction(([w,was])=>VocVocData.getWordProgress(w).status===was,[flipWord,before]); // the same shortcut undoes it
  assert.equal(await page.locator('#flipOverlay [data-flip-status],#flipOverlay .flip-actions').count(),0);
  await page.locator('[data-flip-face="front"] [data-flip-nav="1"]').focus();await press('Enter');assert.equal(await page.evaluate(()=>document.activeElement.dataset.flipNav),'1'); // next-card button keeps focus
  await press('Escape');await waitShown('flipOverlay',false);assert.equal((await active()).id,'flipButton');
  record('a11y: Flip is fully keyboard-driven (F flips, arrows move, M memorizes/undoes, Escape closes), has no status button, and focus is kept/returned');

  // --- Test (quiz) with the keyboard only
  await page.evaluate(()=>VocVocData.addWordBatch(Array.from({length:12},(_,i)=>({word:'quizword'+i,meaning:'anlam '+i}))));await page.evaluate(()=>{renderHistory();renderAllLocal();});
  await page.locator('#testButton').focus();await press('Enter');
  await page.waitForFunction(()=>document.activeElement.classList.contains('quiz-option'));assert.equal(await page.locator('.quiz-option').first().getAttribute('lang'),'fr');
  assert.deepEqual(await unnamed(),[],'quiz');
  for(let q=1;q<=10;q++){
   await page.waitForFunction(n=>document.querySelector('.quiz-count-v91')?.textContent.includes(`${n}/10`)&&document.activeElement.classList.contains('quiz-option'),q);
   await press('Enter');
  }
  await page.waitForFunction(()=>document.activeElement.classList.contains('quiz-restart-btn'));
  await page.waitForFunction(()=>/^(doğru|yanlış)/.test(document.getElementById('a11yAnnouncer')?.textContent||''));
  record('a11y: Test runs with the keyboard only: focus moves to the first option of every question, result screen, answers announced');
  await context.close();
 }
 // ===== Localization =====
 {
  context=await browser.newContext();page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);await ready();
  const languages=['en','tr','fr','de','es','it'];
  // Product behaviour kept as is: the interface follows the original (native) language.
  const useLanguage=async lang=>{await page.evaluate(l=>VocVocData.updateSettings({nativeLanguage:l}),lang);await page.evaluate(()=>applyAppLanguage());};
  // 1) Each supported language renders without raw keys / undefined, and shows its own words.
  for(const lang of languages){
   await useLanguage(lang);
   const view=await page.evaluate(()=>{
    document.getElementById('backupControls').open=true;
    const camelKeys=Object.keys(I18N.en).filter(key=>/[a-z][A-Z]/.test(key));
    const attributes=[...document.querySelectorAll('[aria-label],[title],[placeholder]')].map(el=>[el.getAttribute('aria-label'),el.title,el.placeholder].join(' ')).join(' ');
    const clone=document.body.cloneNode(true);clone.querySelectorAll('script,style').forEach(el=>el.remove());const text=clone.textContent+' '+attributes; // visible and hidden UI text, without the code itself
    return {html:document.documentElement.lang,leaked:camelKeys.filter(key=>text.includes(key)),broken:/undefined|\[object |NaN/.test(text.replace(/AIza/g,'')),
     settings:document.getElementById('settingsTitle').textContent,search:document.getElementById('searchInput').placeholder,
     fonts:[...document.querySelectorAll('#fontSizeDropdown .ui-dropdown-option')].map(o=>o.textContent),expected:{settings:I18N[document.documentElement.lang].settings,search:I18N[document.documentElement.lang].searchPlaceholder,fonts:['fontSmall','fontNormal','fontLarge','fontXLarge'].map(key=>I18N[document.documentElement.lang][key])}};
   });
   assert.equal(view.html,lang);assert.deepEqual(view.leaked,[],`${lang}: raw translation keys on screen`);assert.equal(view.broken,false,`${lang}: undefined/NaN on screen`);
   assert.deepEqual([view.settings,view.search,view.fonts],[view.expected.settings,view.expected.search,view.expected.fonts],lang);
  }
  await useLanguage('tr');
  const turkish=await page.evaluate(()=>[...document.querySelectorAll('#modalOverlay, #archiveOverlay, #resetConfirmOverlay, #languageChangeOverlay, .study-actions, header')].map(el=>el.textContent+' '+[...el.querySelectorAll('[aria-label],[title]')].map(x=>x.getAttribute('aria-label')+' '+x.title).join(' ')).join(' '));
  assert.doesNotMatch(turkish,/\b(Settings|Archive|Delete|Cancel|Reset progress|Show archive|Save|Close|Search|Daily|Random word)\b/,'English text left in the Turkish interface');
  record('i18n: all six languages render complete (no raw keys, no undefined); Turkish interface has no English leftovers');
  // 2) A missing key, language or data layer never makes the interface fail.
  const robust=await page.evaluate(()=>{
   const out={};
   out.unknownKey=t('definitelyMissingKey');out.vars=t('only {n} left',{n:3});out.nullVars=t('cancel',null);
   delete I18N.tr.cancel;out.keyMissingInLanguage=t('cancel');I18N.tr.cancel='Vazgeç';           // falls back to English, then restores
   VocVocData.updateSettings({nativeLanguage:'xx'});                                           // a language with no table
   return VocVocData.flush().then(()=>{
    out.unknownLanguage=t('cancel');
    const original=VocVocData.getSettings;VocVocData.getSettings=()=>{throw new Error('unavailable');};                  // data layer not ready
    try{out.noData=[t('cancel'),getAppLanguage()];}catch(error){out.noData='THREW '+error.message;}finally{VocVocData.getSettings=original;}
    return out;
   });
  });
  assert.deepEqual(robust,{unknownKey:'definitelyMissingKey',vars:'only 3 left',nullVars:'Vazgeç',keyMissingInLanguage:'Cancel',unknownLanguage:'Cancel',noData:['Vazgeç','tr']});
  await useLanguage('tr');
  record('i18n: unknown key, key missing in one language, unknown language and an unavailable data layer all fall back without throwing');
  // 3) One helper decides what "unlimited" means, in every language.
  const unlimited=await page.evaluate(()=>({
   own:Object.keys(I18N).map(lang=>isUnlimitedText(I18N[lang].unlimited)),
   typed:['Sinirsiz','SINIRSIZ',' sınırsız ','Unlimited','illimité','Unbegrenzt','ILIMITADO','illimitato','∞'].map(isUnlimitedText),
   no:['','10','unlimit','abc',null,undefined,'0'].map(isUnlimitedText)
  }));
  assert.deepEqual(unlimited,{own:[true,true,true,true,true,true],typed:Array(9).fill(true),no:Array(7).fill(false)});
  await page.evaluate(()=>VocVocPlan.set('premium'));                                                            // "unlimited" can only be saved on Premium; the free plan is covered by its own scenario
  for(const [lang,word] of [['de','Unbegrenzt'],['es','Ilimitado'],['it','Illimitato'],['fr','Illimité'],['tr','Sınırsız'],['en','Unlimited']]){
   await useLanguage(lang);
   const result=await page.evaluate(async typed=>{
    const input=document.getElementById('dailyLimitInput');input.value=typed;syncDailyLimitSelection();
    const highlighted=document.querySelector('.daily-limit-menu .ui-dropdown-option[data-value="unlimited"]').classList.contains('selected');
    await saveSettings();                                                                                      // reads the field, stores the limit
    return {highlighted,stored:VocVocData.getSettings().dailyLimit,shown:input.value,expected:t('unlimited')};
   },word);
   assert.deepEqual([result.highlighted,result.stored,result.shown],[true,'unlimited',result.expected],lang);
   await page.evaluate(()=>VocVocData.updateSettings({dailyLimit:'10'}));
  }
  await useLanguage('tr');
  record('i18n: "unlimited" is recognized in every language by one helper (highlight, save, display)');
  await context.close();
 }
 // ===== Large vocabularies (performance work) =====
 {
  // 450 active words: more than one page of chips (400) and of cards (100).
  context=await browser.newContext({viewport:{width:1000,height:800}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/baseline.html');
  await page.evaluate(()=>{const base=Date.parse('2026-01-01T00:00:00Z'),words={},aliases={},progress={};
   for(let i=0;i<450;i++){const word='mot'+String(i).padStart(4,'0'),id='fr:tr:'+word,stamp=new Date(base+i*60000).toISOString();
    words[id]={id,word,normalized:word,targetLanguage:'fr',nativeLanguage:'tr',type:'nom',meaning:'anlam '+word,synonyms:['syn'+i],antonyms:[],examples:[{text:'Exemple '+word,phonetic:'',translation:'örnek '+word}],expressions:[],createdAt:stamp,updatedAt:stamp};
    aliases[id]=id;progress[id]={wordId:id,status:'active',firstSeenAt:stamp,lastSeenAt:stamp,statusChangedAt:stamp,memorizedAt:null,archivedAt:null,archiveSourceStatus:null};}
   localStorage.setItem('VOCVOC_DB_V1',JSON.stringify({schemaVersion:1,meta:{starterWordsInitialized:true},settings:{nativeLanguage:'tr',targetLanguage:'fr',difficulty:'A1-A2',dailyLimit:'unlimited',theme:'system',fontSize:'normal'},words,aliases,progress,dailyUsage:{date:null,count:0}}));});
  await page.goto(url);await ready();
  const counts=()=>page.evaluate(()=>({chips:document.querySelectorAll('#historyArea .history-chip').length,cards:document.querySelectorAll('#contentArea .main-word-card').length,
   chipMore:document.querySelector('#historyArea [data-show-more]')?.textContent||'',cardMore:document.querySelector('#contentArea [data-show-more]')?.textContent||'',
   bodiesBuilt:document.querySelectorAll('.main-word-body[data-filled]').length,footers:document.querySelectorAll('.swipe-footer').length,nodes:document.getElementsByTagName('*').length}));
  const first=await counts();
  assert.deepEqual([first.chips,first.cards,first.chipMore,first.cardMore,first.bodiesBuilt,first.footers],[400,100,'Daha fazla göster (50)','Daha fazla göster (350)',0,0]); // a page, a button, no hidden detail built
  assert.equal(await page.evaluate(()=>VocVocData.getHistoryWords().length),450);                                                     // all words are still there
  // old words stay reachable: through the filter (searches everything) ...
  await page.fill('#historyFilterInput','mot0000');assert.deepEqual(await page.locator('#historyArea .history-chip').allTextContents(),['mot0000']);await page.fill('#historyFilterInput','');
  assert.equal((await counts()).chips,400);                                                                                           // clearing the filter returns to the first page
  // ... and through "Show more", which keeps keyboard focus on the first new item
  await page.locator('#historyArea [data-show-more]').focus();await page.keyboard.press('Enter');
  const all=await counts();assert.deepEqual([all.chips,all.chipMore],[450,'']);assert.equal(await page.evaluate(()=>document.activeElement.classList.contains('history-chip')&&document.activeElement.textContent),'mot0049');
  await page.locator('#contentArea [data-show-more]').click();assert.deepEqual([(await counts()).cards,(await counts()).cardMore],[200,'Daha fazla göster (250)']);
  // a status change re-renders but does not collapse what the user expanded
  await page.evaluate(()=>VocVocData.setStatus('mot0449','memorized').then(()=>{renderHistory();renderAllLocal();}));
  assert.deepEqual([(await counts()).chips,(await counts()).cards],[450,200]);
  // sorting/filtering start again from the first page
  await page.evaluate(()=>{document.getElementById('historySort').value='za';renderHistory();});assert.equal((await counts()).chips,400);
  assert.equal(await page.locator('#historyArea .history-chip').first().textContent(),'mot0449 ✓');                                    // Z-A over ALL words, not just the page
  await page.evaluate(()=>{document.getElementById('historySort').value='none';renderHistory();});
  // card details are built only when a card is opened
  await page.locator('#contentArea .main-word-toggle').first().focus();await page.keyboard.press('Enter');
  assert.deepEqual([(await counts()).bodiesBuilt,(await counts()).footers],[1,1]);
  assert.equal(await page.locator('#contentArea .main-word-card.open .section p').first().textContent(),'anlam mot0000');   // the first card is the first word pulled (all are earlier days and have no points)
  assert.equal(await page.locator('#contentArea .main-word-card.open .word-status-actions').count(),0);
  assert.deepEqual(await page.evaluate(()=>{const unnamed=[...document.querySelectorAll('.show-more-btn')].filter(b=>!b.textContent.trim()).length;return [unnamed,document.querySelectorAll('[data-show-more]').length];}),[0,2]); // one for the chips, one for the cards
  record('large vocabulary: pages of chips/cards, every word still reachable (filter, Show more, status changes keep expansion), card details built on first open');
  await context.close();
 }
 // ===== Archive paging =====
 {
  context=await browser.newContext({viewport:{width:1000,height:800}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/baseline.html');
  await page.evaluate(()=>{const base=Date.parse('2026-01-01T00:00:00Z'),words={},aliases={},progress={};
   for(let i=0;i<430;i++){const word='arc'+String(i).padStart(4,'0'),id='fr:tr:'+word,stamp=new Date(base+i*60000).toISOString(),archived=i>=10; // 420 archived, 10 active
    words[id]={id,word,normalized:word,targetLanguage:'fr',nativeLanguage:'tr',type:'nom',meaning:'anlam '+word,synonyms:[],antonyms:[],examples:[],expressions:[],createdAt:stamp,updatedAt:stamp};
    aliases[id]=id;progress[id]={wordId:id,status:archived?'archived':'active',firstSeenAt:stamp,lastSeenAt:stamp,statusChangedAt:stamp,memorizedAt:null,archivedAt:archived?stamp:null,archiveSourceStatus:archived?'active':null};}
   localStorage.setItem('VOCVOC_DB_V1',JSON.stringify({schemaVersion:1,meta:{starterWordsInitialized:true},settings:{nativeLanguage:'tr',targetLanguage:'fr',difficulty:'A1-A2',dailyLimit:'unlimited',theme:'system',fontSize:'normal'},words,aliases,progress,dailyUsage:{date:null,count:0}}));});
  await page.goto(url);await ready();
  const archiveState=()=>page.evaluate(()=>({words:document.querySelectorAll('#archiveList .archive-word').length,more:document.querySelector('#archiveList [data-show-more]')?.textContent||'',meta:document.getElementById('archiveMeta').textContent}));
  const openArchiveFromSettings=async()=>{await page.evaluate(()=>openModal());await page.waitForFunction(()=>!document.getElementById('archiveShowBtn').disabled);await page.locator('#archiveShowBtn').click();await page.waitForFunction(()=>document.querySelectorAll('#archiveList .archive-word').length>0);};
  await openArchiveFromSettings();
  assert.deepEqual(await archiveState(),{words:400,more:'Daha fazla göster (20)',meta:'420 kelime'});                       // a page, the real total in the header
  await page.fill('#archiveSearchInput','arc0429');assert.deepEqual((await archiveState()).words,1);await page.fill('#archiveSearchInput',''); // the filter reaches words beyond the page
  assert.equal((await archiveState()).words,400);
  await page.locator('#archiveList [data-show-more]').click();assert.deepEqual([(await archiveState()).words,(await archiveState()).more],[420,'']);
  assert.equal(await page.evaluate(()=>document.activeElement.classList.contains('archive-word')),true);                           // focus lands on the first new item
  await page.locator('#archiveList .archive-word').last().click();await page.locator('#archiveRestoreBtn').click();                  // selecting and restoring still works on a later page
  await page.waitForFunction(()=>VocVocData.getArchivedEntries().length===419);
  await page.evaluate(()=>closeArchive());await openArchiveFromSettings();
  await page.waitForFunction(()=>document.querySelectorAll('#archiveList .archive-word').length===400,null,{timeout:5000}).catch(()=>{});   // the first page is drawn a moment after the dialog opens
  assert.equal((await archiveState()).words,400);                                                                                  // reopening starts at the first page
  record('archive paging: a page of 400, every word reachable (filter, Show more, restore from a later page), reopening starts over');
  await context.close();
 }
 // ===== The "Reload" button of an update banner is blocked only by something really open =====
 {
  context=await browser.newContext({viewport:{width:1000,height:900}});
  const A=await context.newPage();A.on('pageerror',e=>errors.push(e.message));await A.goto(url);await ready(A);
  await A.evaluate(()=>VocVocData.addWordBatch(Array.from({length:30},(_,i)=>({word:'mot'+String(i).padStart(2,'0'),meaning:'anlam '+i}))));await A.evaluate(()=>{renderHistory();renderAllLocal();});
  const alertText=()=>A.evaluate(()=>document.querySelector('.app-alert .app-alert-text')?.textContent||'');
  assert.equal(await A.evaluate(()=>operationBusy()),false);
  // a Test that is running blocks the reload and says why; nothing reloads
  await A.evaluate(()=>{window.__sameDocument=true;startQuiz();showPwaUpdate(true);});
  assert.equal(await A.evaluate(()=>operationBusy()),true);
  await A.locator('#pwaUpdate .ui-button').click();await A.waitForFunction(()=>/Önce açık işlemi tamamlayın/.test(document.querySelector('.app-alert .app-alert-text')?.textContent||''));
  assert.equal(await A.evaluate(()=>window.__sameDocument),true);
  // the Test is finished and its result is on screen: nothing is open any more
  for(let question=0;question<10;question++){await A.locator('.quiz-option:not([disabled])').first().click();await A.waitForFunction(count=>quizSession.index>count,question);}
  await A.waitForSelector('.quiz-result-card');
  assert.deepEqual(await A.evaluate(()=>[!!quizSession,operationBusy()]),[true,false]);               // the finished session is still around, but it does not count
  // another tab commits while the result is on screen: the data is adopted, the result screen is not replaced, the stale banner goes away
  const B=await context.newPage();B.on('pageerror',e=>errors.push(e.message));await B.goto(url);await ready(B);
  await B.evaluate(()=>markMemorized('mot00'));
  await A.waitForFunction(()=>VocVocData.getWordProgress('mot00').status==='memorized'&&!document.getElementById('pwaUpdate'));
  assert.equal(await A.locator('.quiz-result-card').count(),1);await B.close();
  record('two tabs: a finished Test\'s result screen is not replaced by the other tab\'s commit (the data still follows)');
  // and now the button works: the page reloads
  await A.evaluate(()=>showPwaUpdate(true));
  await Promise.all([A.waitForNavigation(),A.locator('#pwaUpdate .ui-button').click()]);await ready(A);
  assert.equal(await A.evaluate(()=>window.__sameDocument===undefined),true);assert.equal(await A.evaluate(()=>VocVocData.getWordProgress('mot00').status),'memorized');
  record('update button: a running Test blocks it with an explanation, a finished Test (result on screen) does not');
  await context.close();
 }
 // ===== New interface (prototype): off by default; opt-in tab bar, simulated sign-in, simulated Free/Premium =====
 {
  // off by default: nothing of it is on the page
  context=await browser.newContext({viewport:{width:390,height:844}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const packRequests=[];page.on('request',r=>{if(r.url().includes('/packs/'))packRequests.push(r.url());});
  await page.goto(url);await ready();await pause(500);
  assert.deepEqual([packRequests,await page.evaluate(()=>document.querySelectorAll('.v2-speak,.v2-pack').length)],[[],0]);   // no download, no buttons
  assert.deepEqual(await page.evaluate(()=>[!!document.getElementById('v2Root'),document.body.classList.contains('v2'),typeof VocVocPlan,VocVocPlan.get(),VocVocPlan.has('stats'),!!document.getElementById('v2Dashboard'),getComputedStyle(document.querySelector('.study-actions')).display!=='none',localStorage.getItem('VOCVOC_ACTIVITY_V1')]),[false,false,'object','free',false,false,true,null]);
  await context.close();
  record('new interface: ?ui=v1 (remembered) turns it off (no menu, no first-run form); the plan helper exists and says Free');

  // on by default, on every device: no ?ui=v2 needed. The first-run form asks for a display name and an email, both required
  oldUiByDefault=false;
  context=await browser.newContext({viewport:{width:390,height:844}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  oldUiByDefault=true;
  await context.addInitScript(()=>{if(!localStorage.getItem('VOCVOC_PROFILE')&&!localStorage.getItem('VOCVOC_SIM_PROFILE'))localStorage.setItem('VOCVOC_SIM_PROFILE',JSON.stringify({mode:'google-sim',name:'Ayşe'}));});   // what the old simulated sign-in left behind
  await page.goto(url);await ready();await page.waitForSelector('#v2Auth.v2-open');
  assert.deepEqual(await page.evaluate(()=>[!!document.getElementById('v2Root'),localStorage.getItem('VOCVOC_UI'),document.activeElement.id,document.getElementById('v2Root').inert,document.querySelector('.container').inert,document.getElementById('v2Auth').getAttribute('role')]),[true,null,'v2AuthTitle',true,true,'dialog']);
  assert.equal(await page.getByRole('button',{name:/Google|Misafir/}).count(),0,'no simulated sign-in choices');assert.doesNotMatch(await page.locator('#v2Auth').textContent(),/imülasyon/);
  assert.equal(await page.locator('#v2AuthName').inputValue(),'Ayşe','the name of the old profile is offered again');assert.equal(await page.locator('#v2AuthEmail').inputValue(),'');
  // nothing typed, then a bad email: each field says what is wrong, nothing is saved, the form stays
  await page.locator('#v2AuthName').fill('');await page.getByRole('button',{name:/Devam et/}).click();
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('v2AuthNameError').textContent,document.getElementById('v2AuthEmailError').textContent,document.activeElement.id,localStorage.getItem('VOCVOC_PROFILE')]),['Görünen adını yaz.','Geçerli bir e-posta adresi yaz.','v2AuthName',null]);
  await page.locator('#v2AuthName').fill('Ayşe');await page.locator('#v2AuthEmail').fill('ayse@örnek');await page.getByRole('button',{name:/Devam et/}).click();
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('v2AuthNameError').textContent,document.getElementById('v2AuthEmail').getAttribute('aria-invalid'),document.activeElement.id,document.getElementById('v2Auth').classList.contains('v2-open')]),['','true','v2AuthEmail',true]);
  await page.locator('#v2AuthEmail').fill(' ayse@example.com ');await page.locator('#v2AuthEmail').press('Enter');
  await page.waitForSelector('#v2Auth:not(.v2-open)',{state:'attached'});
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('v2Root').inert,document.querySelector('.container').inert,JSON.parse(localStorage.getItem('VOCVOC_PROFILE')),localStorage.getItem('VOCVOC_SIM_PROFILE')]),[false,false,{name:'Ayşe',email:'ayse@example.com'},null]);
  await page.reload();await ready();await pause(300);
  assert.equal(await page.evaluate(()=>document.getElementById('v2Auth').classList.contains('v2-open')),false,'a saved profile is not asked for again');
  await page.evaluate(()=>{location.hash='#/profile';});await page.waitForSelector('#v2Screen[data-route="profile"] .v2-rows');
  assert.match(await page.locator('#v2Screen .v2-profile-head').textContent(),/Ayşe[^]*ayse@example\.com/);
  // a profile without an email (anything an older version saved) is asked again
  await page.evaluate(()=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe'})));await page.reload();await ready();await page.waitForSelector('#v2Auth.v2-open');
  await signIn(page,'Ayşe','ayse@example.com');await page.waitForSelector('#v2Auth:not(.v2-open)',{state:'attached'});   // the scenarios below go on signed in
  // the details can be edited from the Profile page: the form comes with what is saved, checks as the first run did, Cancel and Escape leave everything as it was
  await page.evaluate(()=>{location.hash='#/profile';});await page.waitForSelector('#v2Screen[data-route="profile"] [data-v2-focus="editProfile"]');
  const profileNow=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('VOCVOC_PROFILE')));
  await page.getByRole('button',{name:'Bilgilerimi düzenle'}).click();await page.waitForSelector('#v2Auth.v2-open');
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('v2AuthTitle').textContent,document.getElementById('v2AuthName').value,document.getElementById('v2AuthEmail').value,document.getElementById('v2Root').inert,document.querySelectorAll('#v2Auth .ui-button').length]),['Bilgilerimi düzenle','Ayşe','ayse@example.com',true,2]);
  await page.locator('#v2AuthEmail').fill('yanlis');await page.getByRole('button',{name:'Kaydet'}).click();
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('v2AuthEmailError').textContent,document.getElementById('v2Auth').classList.contains('v2-open')]),['Geçerli bir e-posta adresi yaz.',true]);
  await page.keyboard.press('Escape');await page.waitForSelector('#v2Auth:not(.v2-open)',{state:'attached'});
  assert.deepEqual([await profileNow(),await page.evaluate(()=>document.activeElement.getAttribute('data-v2-focus'))],[{name:'Ayşe',email:'ayse@example.com'},'editProfile']);
  await page.getByRole('button',{name:'Bilgilerimi düzenle'}).click();await page.waitForSelector('#v2Auth.v2-open');
  await page.locator('#v2AuthName').fill('Zeynep');await page.getByRole('button',{name:'Vazgeç'}).click();await page.waitForSelector('#v2Auth:not(.v2-open)',{state:'attached'});
  assert.deepEqual(await profileNow(),{name:'Ayşe',email:'ayse@example.com'});
  await page.getByRole('button',{name:'Bilgilerimi düzenle'}).click();await page.waitForSelector('#v2Auth.v2-open');
  await page.locator('#v2AuthName').fill('Zeynep');await page.locator('#v2AuthEmail').fill('zeynep@example.com');await page.getByRole('button',{name:'Kaydet'}).click();await page.waitForSelector('#v2Auth:not(.v2-open)',{state:'attached'});
  assert.deepEqual(await profileNow(),{name:'Zeynep',email:'zeynep@example.com'});
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('v2Root').inert,document.querySelector('.v2-profile-name').textContent,document.querySelector('.v2-profile-mode').textContent,document.querySelector('.v2-avatar-dot').textContent,document.querySelector('.v2-avatar-btn').getAttribute('aria-label'),window.location.hash,document.activeElement.getAttribute('data-v2-focus')]),[false,'Zeynep','zeynep@example.com','Z','Profil: Zeynep','#/profile','editProfile']);
  await page.getByRole('button',{name:'Bilgilerimi düzenle'}).click();await page.waitForSelector('#v2Auth.v2-open');   // back to the name the scenarios below expect
  await page.locator('#v2AuthName').fill('Ayşe');await page.locator('#v2AuthEmail').fill('ayse@example.com');await page.locator('#v2AuthEmail').press('Enter');await page.waitForSelector('#v2Auth:not(.v2-open)',{state:'attached'});
  await page.evaluate(()=>{location.hash='#/today';});await page.waitForSelector('#v2Screen[data-route="today"] h1');   // and on the page the next scenario starts from
  record('new interface: on by default without ?ui=v2; the first-run form asks for a display name and an email (both required, validated), blocks what is behind it, replaces the simulated sign-in, is remembered and can be edited from the Profile page (Cancel and Escape change nothing)');

  // menu: the entries the tab bar had (Badges moved into Today), Settings last; Words is the existing home screen (search, word cards, the list), Today and the others are pages
  const entries=()=>page.evaluate(()=>[...document.querySelectorAll('.v2-nav-item')].map(item=>item.textContent+(item.getAttribute('aria-current')==='page'?'*':'')));
  assert.deepEqual(await entries(),['Bugün*','Kelimeler','Çalış','Yapay Zeka','İstatistik','Profil','Ayarlar']);
  assert.equal(await page.evaluate(()=>document.querySelectorAll('.v2-tabs,.v2-tab,[data-route="badges"]').length),0);   // no bar at the bottom, no Badges page
  assert.deepEqual(await page.evaluate(()=>[document.querySelector('.container').classList.contains('v2-away'),document.getElementById('v2Screen').dataset.route,document.querySelector('#v2Screen h1').textContent]),[true,'today','Bugün']);   // Today is a page
  for(const [entry,heading] of [['Çalış','Çalış'],['Yapay Zeka','Yapay Zeka'],['İstatistik','İstatistikler'],['Profil','Profil'],['Bugün','Bugün']]){
   await goTo(page,entry);
   assert.equal(await page.locator('#v2Screen h1').textContent(),heading);
   assert.equal(await page.evaluate(()=>document.activeElement.tagName),'H1');                                       // focus moves to the new page's heading
   assert.equal((await entries()).filter(label=>label.endsWith('*')).length,1);
   assert.equal(await page.evaluate(()=>document.querySelector('.container').classList.contains('v2-away')),true);  // the home screen steps aside
   assert.equal(await page.evaluate(()=>document.getElementById('v2Drawer').classList.contains('v2-open')),false);  // choosing an entry closes the menu
  }
  await goTo(page,'Kelimeler');                                                                          // the existing home screen takes over
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('v2Screen').hidden,document.querySelector('.container').classList.contains('v2-away'),!!document.getElementById('searchInput').offsetParent,!![...document.querySelectorAll('.all-words-link')].find(node=>node.offsetParent),document.querySelector('.v2-nav-item[aria-current="page"]').textContent]),[true,false,true,true,'Kelimeler']);
  await goTo(page,'Bugün');
  record('new interface: the menu has the six pages and Settings, Words is the existing home screen, Today and the others are full pages, the heading takes focus, one entry is current');

  // Today: daily goal, ready-made words, the three counts and the last seven days under them; no greeting, streak label, shortcut row, word cards or list; the old study row steps aside
  const dash=()=>page.evaluate(()=>({goal:document.querySelector('.v2-goal-value')?.textContent,bar:document.querySelector('#v2Dashboard .v2-bar')?.getAttribute('aria-valuenow'),stats:[...document.querySelectorAll('.v2-stat strong')].map(node=>node.textContent),oldRow:getComputedStyle(document.querySelector('.study-actions')).display,
   crowd:document.querySelectorAll('#v2Screen .v2-quick-btn,#v2Screen .v2-streak,#v2Screen #contentArea,#v2Screen #historyPanel,#v2Screen #searchInput').length,title:document.querySelector('#v2Screen h1').textContent,days:document.querySelectorAll('#v2Dashboard .v2-day').length,
   chartUnderCounts:document.querySelector('#v2Dashboard .v2-statline').nextElementSibling?.querySelector('.v2-days')!==null}));
  assert.deepEqual(await dash(),{goal:'0 / 10 kelime',bar:'0',stats:['3','0','0'],oldRow:'none',crowd:0,title:'Bugün',days:7,chartUnderCounts:true});
  assert(!/Merhaba|Seri:/.test(await page.locator('#v2Screen').textContent()));
  await page.evaluate(()=>VocVocData.addDailyUsage(3));                                                 // the dashboard follows every change of the data
  await page.evaluate(()=>VocVocData.addWordBatch(Array.from({length:12},(_,i)=>({word:'hubword'+i,meaning:'anlam '+i}))));
  await page.waitForFunction(()=>document.querySelector('.v2-goal-value')?.textContent==='3 / 10 kelime'&&document.querySelector('.v2-stat strong')?.textContent==='15');
  await page.evaluate(()=>markMemorized('hubword0'));
  await page.waitForFunction(()=>[...document.querySelectorAll('.v2-stat strong')].map(node=>node.textContent).join()==='14,1,1');
  assert.equal((await dash()).bar,'3');
  assert.match(await page.locator('#v2Dashboard .v2-day').last().locator('.sr-only').textContent(),/: 12 eklendi, 1 ezberlendi, 0 test$/);   // the chart follows the data too (the starters are not counted)
  record('new interface: Today shows the daily goal, the counts and the last seven days (no greeting, streak label, shortcuts or word list) and follows every data change');

  // Test page: its own page, immersive (no tab bar), with a progress bar; closing abandons it
  await goTo(page,'Çalış');
  assert.match(await page.locator('.v2-study-card',{hasText:'Test'}).textContent(),/14 aktif kelimeden 10 soru/);
  await page.locator('.v2-study-card',{hasText:'Test'}).click();await page.waitForSelector('#v2QuizHost .quiz-option');
  const testState=()=>page.evaluate(()=>({hash:location.hash,running:!!quizSession,tabs:getComputedStyle(document.querySelector('.v2-appbar')).display,count:document.getElementById('v2QuizCount').textContent,now:document.getElementById('v2QuizProgress').getAttribute('aria-valuenow'),inHost:!!document.querySelector('#v2QuizHost .quiz-card'),inList:!!document.querySelector('#contentArea .quiz-card'),focus:document.activeElement.classList.contains('quiz-option')}));
  assert.deepEqual(await testState(),{hash:'#/test',running:true,tabs:'none',count:'Soru 1/10',now:'0',inHost:true,inList:false,focus:true});
  await page.locator('#v2QuizHost .quiz-option').first().click();await page.waitForFunction(()=>document.getElementById('v2QuizCount').textContent==='Soru 2/10');
  assert.equal((await testState()).now,'1');
  await page.getByRole('button',{name:'Kapat'}).click();
  assert.deepEqual(await page.evaluate(()=>[location.hash,!!quizSession,getComputedStyle(document.querySelector('.v2-appbar')).display,document.getElementById('v2Screen').dataset.route]),['#/study',false,'flex','study']);
  // finishing: the result is on the page, "new test" starts again on the same page
  await page.locator('.v2-study-card',{hasText:'Test'}).click();await page.waitForSelector('#v2QuizHost .quiz-option');
  for(let question=0;question<10;question++){await page.locator('#v2QuizHost .quiz-option:not([disabled])').first().click();await page.waitForFunction(count=>quizSession.index>count,question);}
  await page.waitForSelector('#v2QuizHost .quiz-result-card');
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('v2QuizCount').textContent,document.getElementById('v2QuizProgress').getAttribute('aria-valuenow'),operationBusy()]),['Tamamlandı','10',false]);
  await page.locator('#v2QuizHost .quiz-restart-btn').click();await page.waitForSelector('#v2QuizHost .quiz-option');
  assert.deepEqual(await page.evaluate(()=>[!!quizSession,document.getElementById('v2QuizCount').textContent,!!document.querySelector('#contentArea .quiz-card')]),[true,'Soru 1/10',false]);
  await page.goBack();                                                                                   // the Android back button leaves the Test
  assert.deepEqual(await page.evaluate(()=>[!!quizSession,document.getElementById('v2Screen').dataset.route]),[false,'study']);
  // Recall needs 10 memorized words: until then the page says how many there are
  await page.locator('.v2-study-card',{hasText:'Hatırla'}).click();
  assert.match(await page.locator('#v2Screen').textContent(),/en az 10 ezberlenmiş kelime gerekir. Şu an 1 var/);
  assert.equal(await page.evaluate(()=>!!quizSession),false);await page.getByRole('button',{name:'Bugün ekranına dön'}).click();
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('v2Screen').hidden,document.getElementById('v2Screen').dataset.route]),[false,'today']);
  record('new interface: the Test is a page of its own (no tab bar, progress, result, new test), closing and the back button abandon it, Recall explains when there are too few words');

  // Flip page: the app's own Flip dialog shown like a page and tied to the address; every way of closing it returns
  await goTo(page,'Çalış');await page.locator('.v2-study-card',{hasText:'Flip'}).click();
  await page.waitForSelector('#flipOverlay.open [data-flip-face="front"]');
  assert.deepEqual(await page.evaluate(()=>[location.hash,!!flipSession,document.getElementById('v2Screen').dataset.route,getComputedStyle(document.getElementById('flipOverlay')).backgroundColor!=='rgba(0, 0, 0, 0.48)']),['#/flip',true,'flip',true]);
  await page.goBack();                                                                                   // Android back closes it
  assert.deepEqual(await page.evaluate(()=>[location.hash,!!flipSession,document.getElementById('flipOverlay').classList.contains('open')]),['#/study',false,false]);
  await page.locator('.v2-study-card',{hasText:'Flip'}).click();await page.waitForSelector('#flipOverlay.open [data-flip-face="front"]');
  await page.locator('#flipOverlay .flip-close').click();               // its own close button
  await page.waitForFunction(()=>location.hash==='#/study');
  assert.equal(await page.evaluate(()=>!!flipSession),false);
  await page.locator('.v2-study-card',{hasText:'Flip'}).click();await page.waitForSelector('#flipOverlay.open [data-flip-face="front"]');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>location.hash==='#/study');         // Escape
  record('new interface: Flip is tied to the address: Android back, its close button and Escape all close it and return to the study page');

  // Free: Statistics are locked and lead to Premium; simulating Premium unlocks them and switches the API key off
  await goTo(page,'İstatistik');
  assert.equal(await page.locator('#v2Screen .v2-locked').count(),1);
  await page.getByRole('button',{name:"Premium'a geç"}).click();assert.equal(await page.locator('#v2Screen h1').textContent(),'Premium');
  assert.match(await page.locator('#v2Screen').textContent(),/Her seviyede ilk 40 kelimeden sonrası, 10 bine yakın kelime deposu/);assert.doesNotMatch(await page.locator('#v2Screen').textContent(),/cümle kurma/,'the sentence line is gone from the Premium card');assert.doesNotMatch((await page.evaluate(()=>[...document.querySelectorAll('#v2Screen .v2-plan')].filter(card=>['Free','Premium'].includes(card.querySelector('.v2-plan-name').textContent)).map(card=>card.textContent))).join(' '),/API|yapay zek/i,'Free and Premium are not about a key or an AI');
  // a card for each plan: Free 0 USD a month; Premium 1.99 USD a month or 19.90 USD a year (two months free), switched with Monthly / Yearly
  const plans=()=>page.evaluate(()=>[...document.querySelectorAll('#v2Screen .v2-plan')].map(card=>({name:card.querySelector('.v2-plan-name').textContent,amount:card.querySelector('.v2-plan-amount').textContent,unit:card.querySelector('.v2-plan-unit').textContent,current:!!card.querySelector('.v2-chip:not(.v2-chip-soon)'),ribbon:card.querySelector('.v2-plan-ribbon')?.textContent||'',items:card.querySelectorAll('.v2-feature-list li').length,sub:card.querySelector('.v2-plan-sub')?.textContent||''})));
  assert.deepEqual((await plans()).map(({name,amount,unit,current,ribbon,items})=>({name,amount,unit,current,ribbon,items})),[
   {name:'Ücretsiz',amount:'0 USD',unit:'/ ay',current:true,ribbon:'',items:6},
   {name:'Premium',amount:'19,90 USD',unit:'/ yıl',current:false,ribbon:'★ 2 ay bedava',items:4},
   {name:'Premium Plus',amount:'29,90 USD',unit:'/ yıl',current:false,ribbon:'',items:5},
   {name:'Exclusive',amount:'49,90 USD',unit:'/ yıl',current:false,ribbon:'',items:3}]);                  // the year is the default, and it is the better deal
  assert.match((await plans())[1].sub,/23,88 USD.*12 ay yerine 10 ay öde.*Aylık ≈ 1,66 USD/);
  assert.equal(await page.locator('.v2-billing-btn[aria-pressed="true"]').textContent(),'Yıllık2 ay bedava');
  await page.locator('.v2-billing-btn',{hasText:'Aylık'}).click();
  assert.deepEqual((await plans())[1],{name:'Premium',amount:'1,99 USD',unit:'/ ay',current:false,ribbon:'',items:4,sub:''});
  assert.equal(await page.evaluate(()=>localStorage.getItem('VOCVOC_SIM_BILLING')),'monthly');
  await page.locator('.v2-billing-btn',{hasText:'Yıllık'}).click();assert.equal((await plans())[1].amount,'19,90 USD');
  const look=await page.evaluate(()=>{const card=document.querySelector('#v2Screen .v2-plan-premium'),style=getComputedStyle(card);return {image:style.backgroundImage,color:style.color,radius:style.borderTopLeftRadius};});
  assert(/linear-gradient/.test(look.image)&&look.color==='rgb(255, 255, 255)'&&parseFloat(look.radius)>=20,'the Premium card is a coloured gradient card with white text: '+JSON.stringify(look));
  assert.equal(await page.locator('#v2Screen .v2-plan').count(),4);assert.equal(await page.locator('#v2Screen .v2-plan-btn:disabled').count(),2,'Plus and Exclusive are still coming soon: their buttons cannot be pressed');
  await page.locator('.v2-billing-btn',{hasText:'Aylık'}).click();assert.deepEqual((await plans()).map(plan=>plan.amount),['0 USD','1,99 USD','2,99 USD','4,99 USD'],'one switch changes the price of every card');await page.locator('.v2-billing-btn',{hasText:'Yıllık'}).click();
  await page.getByRole('button',{name:"Premium'u simüle et"}).click();
  assert.deepEqual(await page.evaluate(()=>[VocVocPlan.get(),VocVocPlan.has('stats'),VocVocPlan.has('sentenceBuilder'),VocVocPlan.bandWordLimit(),localStorage.getItem('VOCVOC_SIM_PLAN')]),['premium',true,true,Infinity,'premium']);
  assert.deepEqual((await plans()).map(plan=>plan.current),[false,true,false,false],'the current-plan label moves to the Premium card');
  assert.equal(await page.getByRole('button',{name:'Ücretsiz plana dön'}).count(),1);
  await goTo(page,'İstatistik');assert.equal(await page.locator('#v2Screen .v2-locked').count(),0);
  record('new interface: Statistics are locked on Free, "Premium" simulation unlocks them and lifts the free word allowance; the Premium page is a card for each plan with the prices and a Monthly / Yearly switch, and says nothing about a key or an AI');

  // the choices survive a reload and a normal page does not ask for sign-in again
  await page.goto(url+'#/profile');await ready();
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('v2Auth').classList.contains('v2-open'),VocVocPlan.get(),document.querySelector('#v2Screen h1')?.textContent]),[false,'premium','Profil']);
  assert.match(await page.locator('#v2Screen').textContent(),/Ayşe/);
  // Android back button: pages are history entries
  await page.getByRole('button',{name:/Gizlilik Politikası/}).click();assert.equal(await page.locator('#v2Screen h1').textContent(),'Gizlilik Politikası');
  await page.goBack();assert.equal(await page.locator('#v2Screen h1').textContent(),'Profil');
  record('new interface: plan and profile survive a reload, the route comes from the address, and the back button returns to the previous page');

  // the text pages say what the app really does, and are marked as drafts
  for(const [row,heading,expected] of [['Gizlilik Politikası','Gizlilik Politikası',/Kelime veritabanı/],['Kullanım Şartları','Kullanım Şartları',/Google Play/],['Yardım','Yardım',/Ezberimde/],['Hakkında','Hakkında',/Sürüm\s*\d+\.\d+\.\d+/]]){
   await page.locator('#v2Screen').getByRole('button',{name:new RegExp(row)}).click();
   assert.equal(await page.locator('#v2Screen h1').textContent(),heading);assert.match(await page.locator('#v2Screen').textContent(),expected);
   if(/Gizlilik|Kullanım/.test(row))assert.match(await page.locator('#v2Screen .v2-note').first().textContent(),/Taslak/);
   await page.goBack();
  }
  // the pages look like documents: the legal pages are numbered cards with a contents list, Help is a list of folding questions, About does not repeat the other three
  await page.evaluate(()=>{location.hash='#/privacy';});await page.waitForSelector('#v2Screen[data-route="privacy"] .v2-doc-section');
  assert.deepEqual(await page.evaluate(()=>[document.querySelectorAll('.v2-doc-section').length,document.querySelectorAll('.v2-doc-section h2').length,document.querySelectorAll('.v2-doc-toc button').length,document.querySelector('.v2-doc-chip')?.textContent,/\d{4}/.test(document.querySelector('.v2-doc-meta').textContent),document.querySelector('.v2-doc-toc').getAttribute('aria-label')]),[5,5,5,'Taslak',true,'Bu sayfada']);
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.v2-doc-section a')].map(link=>[link.textContent,link.getAttribute('href')])),[['serbalta@gmail.com','mailto:serbalta@gmail.com']]);   // the contact is a real address, not a placeholder
  await page.locator('.v2-doc-toc button').nth(3).click();await pause(800);
  assert.deepEqual(await page.evaluate(()=>[document.activeElement.id,document.getElementById('v2doc-h-3').getBoundingClientRect().top<innerHeight]),['v2doc-h-3',true]);
  await page.evaluate(()=>{location.hash='#/help';});await page.waitForSelector('#v2Screen[data-route="help"] .v2-doc-fold');
  assert.deepEqual(await page.evaluate(()=>[document.querySelectorAll('.v2-doc-fold').length,[...document.querySelectorAll('.v2-doc-fold')].map(node=>node.open).join(),document.querySelector('.v2-doc-chip'),document.querySelector('.v2-doc-toc')]),[9,'true,false,false,false,false,false,false,false,false',null,null]);
  assert.equal(await page.evaluate(()=>document.querySelector('.v2-doc-fold-body a')?.getAttribute('href')),'mailto:serbalta@gmail.com');
  await page.locator('.v2-doc-fold summary').nth(1).click();assert.equal(await page.evaluate(()=>document.querySelectorAll('.v2-doc-fold[open]').length),2,'the questions fold open one by one');
  await page.evaluate(()=>{location.hash='#/about';});await page.waitForSelector('#v2Screen[data-route="about"] .v2-facts');
  assert.deepEqual(await page.evaluate(()=>[document.querySelectorAll('#v2Screen .v2-row,#v2Screen .v2-rows').length,[...document.querySelectorAll('#v2Screen button')].map(node=>node.textContent),document.querySelector('.v2-about-name').textContent,[...document.querySelectorAll('.v2-facts dt')].map(node=>node.textContent).join(),document.querySelector('.v2-about-logo').naturalWidth>0]),[0,['‹ Geri'],'VocVoc','Sürüm,Veriler',true]);
  await page.evaluate(()=>{location.hash='#/profile';});await page.waitForSelector('#v2Screen[data-route="profile"] .v2-rows');
  // signing out only asks again; the learning data stays. The Profile page has no way back to the old interface (?ui=v1 still turns the new one off).
  const wordCount=await page.evaluate(()=>VocVocData.getWords().length);
  await page.getByRole('button',{name:/Çıkış yap/}).click();await page.waitForSelector('#v2Auth.v2-open');
  assert.equal(await page.evaluate(()=>VocVocData.getWords().length),wordCount);
  await signIn(page);await page.waitForSelector('#v2Auth:not(.v2-open)',{state:'attached'});
  await page.evaluate(()=>{location.hash='#/profile';});await page.waitForSelector('#v2Screen[data-route="profile"] .v2-rows');
  assert.equal(await page.getByRole('button',{name:/Eski arayüze dön/}).count(),0);assert.equal(await page.locator('#v2Screen').getByText(/eski arayüz/i).count(),0);
  await page.goto(url+'?ui=v1');await ready();
  assert.deepEqual(await page.evaluate(()=>[!!document.getElementById('v2Root'),localStorage.getItem('VOCVOC_UI')]),[false,'v1']);
  record('new interface: draft policy/terms/help/about pages, sign-out keeps the data, no "old interface" row on the Profile page, ?ui=v1 turns the new one off');
  await context.close();
 }
 // ===== New interface: finished tests are recorded, badges are earned, statistics and badges screens =====
 {
  const quizWords=n=>Array.from({length:n},(_,index)=>({word:'qa'+index,meaning:'anlam '+index}));
  // a finished Test is recorded; a perfect one earns badges, announced once
  context=await browser.newContext({viewport:{width:390,height:844}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url+'?ui=v2');await ready();await page.waitForSelector('#v2Auth.v2-open');await signIn(page);await page.waitForSelector('#v2Auth:not(.v2-open)',{state:'attached'});
  const activity=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')));
  assert.deepEqual(await page.evaluate(()=>[JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')).seeded,document.getElementById('v2Celebrate')?.classList.contains('v2-on')||false]),[true,false]);   // the very first look is silent
  await page.evaluate(words=>VocVocData.addWordBatch(words),quizWords(12));
  await page.evaluate(()=>{location.hash='#/test';});await page.waitForSelector('#v2QuizHost .quiz-option');
  for(let question=0;question<10;question++){
   const answer=await page.evaluate(()=>quizSession.questions[quizSession.index].word);
   await page.locator('#v2QuizHost .quiz-option:not([disabled])',{hasText:new RegExp('^'+answer.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')}).click();
   await page.waitForFunction(count=>quizSession.index>count,question);
  }
  await page.waitForSelector('#v2QuizHost .quiz-result-card');
  // the close button is at the right of the bar (after the title and the count), not at the left
  assert.equal(await page.evaluate(()=>{const bar=document.querySelector('.v2-study-bar'),close=bar.querySelector('.v2-close').getBoundingClientRect(),title=bar.querySelector('h1').getBoundingClientRect();return close.left>title.right&&Math.abs(close.right-bar.getBoundingClientRect().right)<2;}),true);
  // 10/10: the confetti flies slowly (2.5 s or more) from the middle in random directions, and a second look is not the same as the first
  const confetti=()=>page.evaluate(()=>[...document.querySelectorAll('.quiz-confetti i')].map(piece=>({dx:Number(piece.style.getPropertyValue('--dx').replace('px','')),dy:Number(piece.style.getPropertyValue('--dy').replace('px','')),seconds:parseFloat(piece.style.getPropertyValue('--duration')),name:getComputedStyle(piece).animationName})));
  const pieces=await confetti();
  assert.equal(pieces.length>=30,true);
  assert.equal(pieces.every(piece=>piece.seconds>=2.5&&piece.name==='confettiDrift'),true);
  assert.deepEqual([pieces.some(piece=>piece.dx>40),pieces.some(piece=>piece.dx<-40),pieces.some(piece=>piece.dy>20),pieces.some(piece=>piece.dy<-20)],[true,true,true,true]);   // every direction, not only down
  await page.evaluate(()=>{renderQuizQuestion();});
  assert.notDeepEqual((await confetti()).map(piece=>piece.dx),pieces.map(piece=>piece.dx));
  const todayDay=await page.evaluate(()=>VocVocStats.localDay(new Date().toISOString()));
  const saved=await activity();
  assert.deepEqual([saved.testsTaken,saved.quizzes.length,saved.quizzes[0].mode,saved.quizzes[0].score,saved.quizzes[0].total,saved.quizzes[0].wrong],[1,1,'active',10,10,[]]);
  assert.deepEqual([saved.badges.test1,saved.badges.perfect,saved.badges.words50],[todayDay,todayDay,undefined]);
  await page.waitForSelector('#v2Celebrate.v2-on');
  assert.deepEqual([await page.locator('.v2-celebrate-kicker').textContent(),await page.locator('.v2-celebrate-name').textContent()],['2 yeni rozet!','İlk test, Kusursuz']);
  // the same finished Test is not recorded twice (the result screen is drawn again, for example on a language change)
  await page.evaluate(()=>{renderQuizQuestion();renderQuizQuestion();});assert.equal((await activity()).testsTaken,1);
  await page.reload();await ready();
  assert.deepEqual(await page.evaluate(()=>[JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')).testsTaken,document.getElementById('v2Celebrate')?.classList.contains('v2-on')||false]),[1,false]);   // remembered, not announced again
  // resetting the progress deletes the finished tests and the badges as well, and the pages follow
  await page.evaluate(()=>{location.hash='#/today';});await page.waitForSelector('#v2Screen[data-route="today"] .v2-pack-text');
  assert.match(await page.locator('#v2Screen').textContent(),/[1-9]\d* \/ 26 rozet kazanıldı/);
  await page.evaluate(()=>resetAllProgress());
  await page.waitForFunction(()=>/0 \/ 26 rozet kazanıldı/.test(document.getElementById('v2Screen').textContent));
  assert.deepEqual(await page.evaluate(()=>{const record=JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')||'null');return record?[record.testsTaken,record.quizzes.length,Object.keys(record.badges).length]:[0,0,0];}),[0,0,0]);
  await page.evaluate(()=>{location.hash='#/study';});await page.waitForSelector('#v2Screen[data-route="study"] .v2-study-card');
  assert.equal(await page.locator('#v2Screen .v2-testlist li').count(),0,'no finished test is listed after the reset');
  await context.close();
  record('new interface: a finished Test is recorded once, a perfect one earns badges that are announced once, the first look is silent; resetting the progress deletes the tests and badges too');
 }
 {
  // seeded history: 30 words (12 memorized on days 0..9, two days after being added), 3 finished tests, a signed-in profile, Premium
  const noon=back=>{const date=new Date();date.setHours(12,0,0,0);date.setDate(date.getDate()-back);return date.toISOString();};
  const seedHistory=([stamps,quizDays,seeded])=>{
   if(sessionStorage.getItem('seededHistory'))return;sessionStorage.setItem('seededHistory','1');
   const words={},aliases={},progress={};
   for(let i=0;i<30;i++){const word='s'+i,id='fr:tr:'+word,memorizedWord=i<12,added=memorizedWord?stamps[(i%10)+2]:stamps[i%7],memorized=memorizedWord?stamps[i%10]:null;
    words[id]={id,word,normalized:word,targetLanguage:'fr',nativeLanguage:'tr',type:'isim',meaning:'anlam '+i,synonyms:[],antonyms:[],examples:[],expressions:[],createdAt:added,updatedAt:added};aliases[id]=id;
    progress[id]={wordId:id,status:memorizedWord?'memorized':'active',firstSeenAt:added,lastSeenAt:added,statusChangedAt:memorized||added,memorizedAt:memorized,archivedAt:null,archiveSourceStatus:null};}
   localStorage.setItem('VOCVOC_DB_V1',JSON.stringify({schemaVersion:1,meta:{starterWordsInitialized:true},settings:{nativeLanguage:'tr',targetLanguage:'fr',difficulty:'A1-A2',dailyLimit:'10',theme:'system',fontSize:'normal'},words,aliases,progress,dailyUsage:{date:null,count:0}}));
   localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'}));localStorage.setItem('VOCVOC_SIM_PLAN','premium');
   localStorage.setItem('VOCVOC_ACTIVITY_V1',JSON.stringify({v:1,seeded,testsTaken:3,badges:{},quizzes:[
    {t:quizDays[0],mode:'active',score:6,total:10,wrong:['s20','s21','s22','s23']},{t:quizDays[1],mode:'recall',score:9,total:10,wrong:['s20']},{t:quizDays[2],mode:'active',score:10,total:10,wrong:[]}]}));
  };
  const open=async seeded=>{
   const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
   await c.addInitScript(seedHistory,[Array.from({length:14},(_,back)=>noon(back)),[noon(1),noon(0),noon(0)],seeded]);
   await p.goto(url+'?ui=v2');await ready(p);await p.waitForFunction(()=>!!document.getElementById('v2Root'));
   return {c,p};
  };
  const route=async(p,name)=>{await p.evaluate(r=>{location.hash='#/'+r;},name);await p.waitForSelector(`#v2Screen[data-route="${name}"] h1`);};

  // statistics (Premium): every number worked out from the seeded history
  {
   const {c,p}=await open(true);await route(p,'stats');
   assert.deepEqual(await p.locator('.v2-statline-4 .v2-stat').evaluateAll(nodes=>nodes.map(node=>node.textContent)),['30Toplam kelime','12Ezberlenen','12Seri (gün)','12En uzun seri']);
   assert.equal(await p.locator('.v2-day').count(),7);
   assert.match(await p.locator('.v2-day').last().locator('.sr-only').textContent(),/: 3 eklendi, 2 ezberlendi, 2 test$/);
   assert.equal(await p.locator('.v2-curve').getAttribute('aria-label'),'30 gün önce 0, şimdi 12 ezberlenmiş kelime.');
   assert.deepEqual(await p.locator('#v2Screen .v2-statline:not(.v2-statline-4) .v2-stat strong').evaluateAll(nodes=>nodes.map(node=>node.textContent)),['3','83%','10/10']);
   assert.equal(await p.locator('.v2-testlist').count(),0);                                          // the latest tests are listed at the bottom of the Study page, not here
   assert.deepEqual(await p.locator('.v2-chips li').evaluateAll(nodes=>nodes.map(node=>node.textContent.replace(/\s+/g,' ').trim())),['s20 ×2','s21 ×1','s22 ×1','s23 ×1']);
   // a word you miss is a pill that opens its panel, like a chip of the History list; a word that left the list is plain text (pressing it would only start a search)
   assert.equal(await p.locator('.v2-chips li button.history-chip').count(),4);
   await p.locator('.v2-chips li button.history-chip').first().click();await p.waitForSelector('#historyDetails.open .word-title');
   assert.equal(await p.locator('#historyDetails .word-title').first().textContent(),'s20');
   await p.evaluate(()=>closeHistoryDetail());
   await p.evaluate(()=>archiveWord('s23'));await route(p,'today');await route(p,'stats');
   assert.deepEqual(await p.locator('.v2-chips li').evaluateAll(nodes=>nodes.map(node=>[node.querySelector('button')!==null,node.textContent.replace(/\s+/g,' ').trim()])),[[true,'s20 ×2'],[true,'s21 ×1'],[true,'s22 ×1'],[false,'s23 ×1']]);
   assert.match(await p.locator('#v2Screen').textContent(),/2 gün \(12 kelimeye göre\)/);
   // the Study page: the same Tests panel on top, the latest tests at the very bottom, newest first, a bullet by score (10 and 9 green, 6 orange)
   await route(p,'study');
   assert.deepEqual(await p.locator('#v2Screen .v2-statline .v2-stat strong').evaluateAll(nodes=>nodes.map(node=>node.textContent)),['3','83%','10/10']);
   assert.equal(await p.locator('#v2Screen .v2-page').evaluate(node=>[...node.children].map(child=>child.tagName+(child.querySelector('.v2-testlist')?'-list':'')).join()),'H1,P,SECTION,BUTTON,BUTTON,BUTTON,BUTTON,BUTTON,BUTTON,BUTTON,SECTION-list');   // the line of suggestions, the figures of the tests, the five tests, then the cards of Flip and of the Watch/Listen list
   assert.deepEqual(await p.locator('.v2-testlist li strong').evaluateAll(nodes=>nodes.map(node=>node.textContent)),['10/10','9/10','6/10']);
   assert.deepEqual(await p.locator('.v2-testlist .v2-bullet').evaluateAll(nodes=>nodes.map(node=>node.className.replace('v2-bullet ',''))),['v2-bullet-great','v2-bullet-great','v2-bullet-fair']);
   // Today shows the last seven days of the same history (the streak is on the Statistics page)
   await route(p,'today');assert.equal(await p.locator('#v2Dashboard .v2-day').count(),7);
   assert.match(await p.locator('#v2Dashboard .v2-day').last().locator('.sr-only').textContent(),/: 3 eklendi, 2 ezberlendi, 2 test$/);
   assert.equal(await p.locator('.v2-streak').count(),0);
   await c.close();
  }
  // badges (free): earned ones with their real dates first, the others with their progress
  {
   const {c,p}=await open(false);await route(p,'today');
   assert.equal(await p.locator('.v2-badges-section > .v2-muted').textContent(),'8 / 26 rozet kazanıldı');                  // the seven that were there, and the first Recall test (this history has one)
   assert.equal(await p.locator('.v2-days').count(),1);                                                // right under the last seven days
   assert.equal(await p.locator('.v2-days').evaluate(node=>node.closest('.v2-card').nextElementSibling.className),'v2-badges-section');
   const names=selector=>p.locator(selector).evaluateAll(nodes=>nodes.map(node=>node.querySelector('h3').textContent));
   // six cards hold the eight goals reached: memorized words, streak days and tests show the goal still ahead (quiet again) with the goals reached under it; the others are done
   assert.deepEqual((await names('.v2-badge')).sort(),['Bir ay','Düzenli çalışan','Elli kelime','Güçlü hafıza','Kusursuz','İlk hatırlama'].sort());
   assert.deepEqual((await names('.v2-badge.v2-earned')).sort(),['Güçlü hafıza','Kusursuz','İlk hatırlama'].sort());
   const tiersOf=title=>p.locator('.v2-badge',{has:p.locator('h3',{hasText:title})}).locator('.v2-tier-name').allTextContents();
   assert.deepEqual([await tiersOf('Elli kelime'),await tiersOf('Bir ay'),await tiersOf('Düzenli çalışan'),await tiersOf('Kusursuz')],[['İlk adım','On kelime'],['Isınma','Bir hafta'],['İlk test'],[]]);
   assert.match(await p.locator('.v2-earned .v2-badge-date').first().textContent(),/^Kazanıldı: \d{1,2} \p{L}+ \d{4}$/u);
   assert.match(await p.locator('.v2-tier-date').first().textContent(),/^Kazanıldı: \d{1,2} \p{L}+ \d{4}$/u);
   const fifty=p.locator('.v2-badge',{has:p.locator('h3',{hasText:'Elli kelime'})});
   assert.match(await fifty.textContent(),/12 \/ 50/);assert.equal(await fifty.locator('[role="progressbar"]').getAttribute('aria-valuenow'),'12');
   assert.deepEqual(await fifty.evaluate(card=>[card.classList.contains('v2-earned'),card.querySelector('.v2-badge-icon svg')!==null,getComputedStyle(card.querySelector('.v2-badge-icon')).backgroundImage,[...card.querySelectorAll('.v2-tier-dot')].map(dot=>/^linear-gradient\(135deg, rgb\(\d+, \d+, \d+\), rgb\(124, 58, 237\)\)$/.test(getComputedStyle(dot).backgroundImage))]),[false,true,'none',[true,true]],'quiet again for the next goal, the goals reached are gradients');
   // three tabs: Earned (open, with counts), Started (closest first, with their progress), Waiting (nothing done yet)
   const tabLabels=()=>p.locator('.v2-subtab').evaluateAll(nodes=>nodes.map(node=>node.textContent.replace(/\s+/g,' ').trim()+(node.getAttribute('aria-selected')==='true'?'*':'')));
   assert.deepEqual(await tabLabels(),['Kazandıkların 6*','Başladıkların 1','Bekleyenler 10']);
   assert.deepEqual(await p.evaluate(()=>[document.querySelector('.v2-subtabs').getAttribute('role'),[...document.querySelectorAll('.v2-subtab')].map(tab=>[tab.getAttribute('role'),tab.tabIndex]),document.getElementById('v2BadgePanel').getAttribute('role'),document.getElementById('v2BadgePanel').getAttribute('aria-labelledby')]),['tablist',[['tab',0],['tab',-1],['tab',-1]],'tabpanel','v2BadgeTab-earned']);
   await p.getByRole('tab',{name:/Başladıkların/}).click();
   assert.deepEqual(await names('.v2-badge'),['Koleksiyoncu']);                                        // started, no goal reached yet (the cards with a goal reached are under Earned)
   await p.getByRole('tab',{name:/Bekleyenler/}).click();
   assert.deepEqual(await names('.v2-badge'),['Hedef tamam','İlk 10 puan','İlk eşleştirme','Flip meraklısı','A1 tamam','A2 tamam','B1 tamam','B2 tamam','C1 tamam','C2 tamam']);
   assert.deepEqual(await tabLabels(),['Kazandıkların 6','Başladıkların 1','Bekleyenler 10*']);
   await route(p,'study');await route(p,'today');                                                       // the tab you picked stays picked
   assert.deepEqual(await tabLabels(),['Kazandıkların 6','Başladıkların 1','Bekleyenler 10*']);
   // the keyboard moves between the tabs: arrows (they wrap), Home and End; the focus follows
   await p.getByRole('tab',{name:/Bekleyenler/}).focus();await p.keyboard.press('ArrowRight');
   assert.deepEqual([await p.evaluate(()=>document.activeElement.id),(await tabLabels())[0]],['v2BadgeTab-earned','Kazandıkların 6*']);
   await p.keyboard.press('End');assert.equal(await p.evaluate(()=>document.activeElement.id),'v2BadgeTab-waiting');
   await p.keyboard.press('Home');await p.keyboard.press('ArrowLeft');assert.equal(await p.evaluate(()=>document.activeElement.id),'v2BadgeTab-waiting');
   await p.getByRole('tab',{name:/Kazandıkların/}).click();
   // the first look recorded them silently (no announcement), with the days they were really earned
   assert.deepEqual(await p.evaluate(()=>[document.getElementById('appAlertLayer').classList.contains('show'),Object.keys(JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')).badges).length,JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')).seeded]),[false,8,true]);
   // a badge once earned stays earned when the words behind it are gone
   await p.evaluate(async()=>{for(let i=0;i<12;i++)await VocVocData.setStatus('s'+i,'active');});
   await route(p,'study');await route(p,'today');
   assert.equal(await p.locator('.v2-tier-name',{hasText:'On kelime'}).count(),1);                      // the goal reached stays on its card
   await c.close();
  }
  // a profile that already has history and badges is announced when it is a later look (new badges), by two names and a count
  {
   const {c,p}=await open(true);
   await p.waitForSelector('#v2Celebrate.v2-on');
   assert.equal(await p.locator('.v2-celebrate-kicker').textContent(),'8 yeni rozet!');
   assert.match(await p.locator('.v2-celebrate-name').textContent(),/^.+, .+ \+6$/);
   await c.close();
  }
  record('new interface: Statistics (Premium) and Badges (free) are computed from the history: numbers, charts, dates, progress, kept badges, silent first look');
 }
 // ===== New interface: bullets of the latest tests, the new-badge card, the bottom edge of every page =====
 {
  const words=n=>Array.from({length:n},(_,index)=>({word:'cw'+index,meaning:'anlam '+index}));
  const openGuest=async({scores,width=360,height=640,context:options={}}={})=>{
   const c=await browser.newContext({viewport:{width,height},...options}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
   if(scores)await c.addInitScript(list=>{if(!localStorage.getItem('VOCVOC_ACTIVITY_V1'))localStorage.setItem('VOCVOC_ACTIVITY_V1',JSON.stringify({v:1,seeded:false,testsTaken:list.length,badges:{},quizzes:list.map((score,index)=>({t:new Date(Date.now()-(list.length-index)*864e5).toISOString(),mode:'active',score,total:10,wrong:[]}))}));},scores);
   await p.goto(url+'?ui=v2');await ready(p);await p.waitForSelector('#v2Auth.v2-open');await signIn(p);await p.waitForSelector('#v2Auth:not(.v2-open)',{state:'attached'});
   return {c,p};
  };
  const openStudy=async p=>{await p.evaluate(()=>{location.hash='#/study';});await p.waitForSelector('#v2Screen[data-route="study"] h1');};

  // the latest tests are on the Study page (free): a bullet by score, 9-10 green, 7-8 blue, 5-6 orange, below that red; every edge of every band
  for(const [scores,shown,classes] of [
   [[4,5,7,9,10],[10,9,7,5,4],['great','great','good','fair','low']],
   [[6,8,2,10,9],[9,10,2,8,6],['great','great','low','good','fair']]]){
   const {c,p}=await openGuest({scores});await openStudy(p);
   assert.equal(await p.evaluate(()=>VocVocPlan.get()),'free');                                       // not a Premium page
   assert.deepEqual(await p.locator('.v2-testlist li strong').evaluateAll(nodes=>nodes.map(node=>node.textContent)),shown.map(score=>score+'/10'));
   assert.deepEqual(await p.locator('.v2-testlist .v2-bullet').evaluateAll(nodes=>nodes.map(node=>node.className.replace('v2-bullet v2-bullet-',''))),classes);
   assert.equal(await p.locator('.v2-testlist li').first().evaluate(node=>node.firstElementChild.classList.contains('v2-bullet')),true);   // the bullet starts the line
   if(scores[0]===4){
    const colours=await p.locator('.v2-testlist .v2-bullet').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node,'::before').backgroundColor));
    assert.equal(new Set(colours).size,4,'four bands, four colours: '+colours);
   }
   await c.close();
  }
  {
   const {c,p}=await openGuest();await openStudy(p);                                                   // no test yet
   assert.deepEqual(await p.locator('#v2Screen .v2-statline .v2-stat strong').evaluateAll(nodes=>nodes.map(node=>node.textContent)),['0','–','–']);
   assert.equal(await p.locator('.v2-testlist').count(),0);
   assert.match(await p.locator('#v2Screen').textContent(),/Henüz tamamlanmış test yok/);
   await c.close();
  }
  record('Study page: the Tests panel on top and the latest tests at the bottom for a free user, a coloured bullet by score at every band edge, an empty state');

  // a new badge: in the middle, with a burst, away by itself, never in the way; several in a row wait their turn
  {
   const {c,p}=await openGuest({height:700});
   await p.evaluate(list=>VocVocData.addWordBatch(list),words(12));
   await p.evaluate(()=>{window.__seen=[];new MutationObserver(()=>{for(const node of document.querySelectorAll('.v2-celebrate-name'))if(!window.__seen.some(item=>item.name===node.textContent))window.__seen.push({name:node.textContent,at:performance.now()});}).observe(document.body,{childList:true,subtree:true});});
   await p.evaluate(()=>markMemorized('cw0'));
   await p.waitForSelector('#v2Celebrate.v2-on');await p.waitForTimeout(900);                          // the entrance is over
   const card=await p.evaluate(()=>{
    const box=document.querySelector('.v2-celebrate-card').getBoundingClientRect(),host=document.getElementById('v2Celebrate');
    return {dx:Math.round(Math.abs(box.left+box.width/2-innerWidth/2)),dy:Math.round(Math.abs(box.top+box.height/2-innerHeight/2)),role:host.getAttribute('role'),events:getComputedStyle(host).pointerEvents,
     sparks:document.querySelectorAll('.v2-spark').length,motion:[getComputedStyle(document.querySelector('.v2-medal')).animationName,getComputedStyle(document.querySelector('.v2-spark')).animationName],
     text:[...document.querySelectorAll('.v2-celebrate-kicker,.v2-celebrate-name,.v2-celebrate-desc')].map(node=>node.textContent),hiddenArt:document.querySelector('.v2-celebrate-art').getAttribute('aria-hidden')};
   });
   assert.deepEqual(card,{dx:0,dy:card.dy,role:'status',events:'none',sparks:12,motion:['v2-medal-in','v2-spark'],text:['Yeni rozet!','İlk adım','Bir kelimeyi ezberle.'],hiddenArt:'true'});
   assert(card.dy<=2,'centred vertically: '+card.dy);
   await goTo(p,'Çalış');                                                                              // it never blocks a tap
   assert.equal(await p.evaluate(()=>document.getElementById('v2Screen').dataset.route),'study');
   for(let index=1;index<10;index++)await p.evaluate(number=>markMemorized('cw'+number),index);       // the tenth memorized word earns the next badge while the first card is still up
   await p.waitForFunction(()=>window.__seen.length===2,null,{timeout:12000});
   const seen=await p.evaluate(()=>window.__seen);
   assert.deepEqual(seen.map(item=>item.name),['İlk adım','On kelime']);                                // one after the other, in order ...
   assert(seen[1].at-seen[0].at>=3000,'... the second card waits until the first is gone: '+(seen[1].at-seen[0].at)+' ms');
   await p.waitForFunction(()=>!document.getElementById('v2Celebrate').classList.contains('v2-on'),null,{timeout:8000});
   assert.equal(await p.evaluate(()=>document.getElementById('v2Celebrate').children.length),0);        // gone by itself
   await c.close();
  }
  {
   const {c,p}=await openGuest({height:700,context:{reducedMotion:'reduce'}});                          // reduced motion: a plain fade, no burst
   await p.evaluate(list=>VocVocData.addWordBatch(list),words(12));
   await p.evaluate(()=>markMemorized('cw0'));await p.waitForSelector('#v2Celebrate.v2-on');
   assert.deepEqual(await p.evaluate(()=>[getComputedStyle(document.querySelector('.v2-spark')).display,getComputedStyle(document.querySelector('.v2-medal')).animationName,getComputedStyle(document.querySelector('.v2-celebrate-card')).animationName]),['none','none','v2-fade-in']);
   await p.waitForFunction(()=>!document.getElementById('v2Celebrate').classList.contains('v2-on'),null,{timeout:8000});
   await c.close();
  }
  record('new badge: a card in the middle with a burst, never blocks a tap, away by itself, badges earned in a row come one after the other, reduced motion is a plain fade');

  // the bottom edge of the last panel is visible on every page, on a short phone screen; the last card of the main list is not painted over (default interface too)
  const lastCardEdge=p=>p.evaluate(()=>{const cards=document.querySelectorAll('#contentArea .main-word-card'),card=cards[cards.length-1];card.scrollIntoView({block:'center'});const box=card.getBoundingClientRect(),x=box.left+box.width/2;return [1,2,4].map(inset=>!!document.elementsFromPoint(x,box.bottom-inset)[0]?.closest('.main-word-card'));});
  {
   const {c,p}=await openGuest();
   await p.evaluate(list=>VocVocData.addWordBatch(list),words(30));await p.evaluate(()=>VocVocPlan.set('premium'));
   await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();await p.waitForFunction(()=>document.querySelector('.v2-goal-value')?.textContent==='10 / 10 kelime');
   const ends={};
   for(const route of ['today','words','study','stats','profile','premium']){
    await p.evaluate(name=>{location.hash='#/'+name;},route);
    await (route==='words'?p.waitForSelector('#contentArea .main-word-card'):p.waitForSelector('#v2Screen[data-route="'+route+'"] h1'));
    ends[route]=await p.evaluate(()=>{
     const container=document.querySelector('.container'),away=container.classList.contains('v2-away'),screen=document.getElementById('v2Screen');
     const scroller=away?screen:container;scroller.scrollTop=scroller.scrollHeight;
     const last=away?screen.querySelector('.v2-page').lastElementChild:document.getElementById('historyPanel');
     return {gap:Math.round(innerHeight-last.getBoundingClientRect().bottom),scrolls:scroller.scrollHeight>scroller.clientHeight};
    });
   }
   for(const route of ['today','words','stats'])assert.equal(ends[route].scrolls,true,route+' must really scroll for this check to mean anything');
   for(const [route,end] of Object.entries(ends))assert(end.gap>=8,route+': the last panel ends '+end.gap+'px from the bottom of the screen (hidden when negative)');
   await p.evaluate(()=>{location.hash='#/words';});await p.waitForSelector('#contentArea .main-word-card');
   assert.deepEqual(await lastCardEdge(p),[true,true,true]);                                            // the last card's own bottom edge is on top, not covered by the toolbar below it
   await c.close();
  }
  {
   const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));       // the default interface had the same cut
   await p.goto(url);await ready(p);
   await p.evaluate(async()=>{await VocVocData.addWordBatch(Array.from({length:6},(_,index)=>({word:'edge'+index,meaning:'anlam '+index})));quizSession=null;loadSavedWords();renderHistory();renderAllLocal();});
   await p.waitForSelector('#contentArea .main-word-card');
   assert.deepEqual(await lastCardEdge(p),[true,true,true]);
   await c.close();
  }
  record('main list: the bottom edge of the last card is not painted over, in both interfaces, and the last panel of every page ends above the bottom of the screen');
 }
 // ===== New interface: the bar at the top of every page and the menu that slides in from the left =====
 {
  const openSignedIn=async({width=390,height=844,context:options={},profile={name:'Ayşe',email:'ayse@example.com'}}={})=>{
   const c=await browser.newContext({viewport:{width,height},...options}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
   await c.addInitScript(value=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify(value)),profile);
   await p.goto(url+'?ui=v2');await ready(p);await p.waitForSelector('#v2Screen[data-route="today"] h1');
   return {c,p};
  };
  {
   const {c,p}=await openSignedIn();
   // on every page: fixed and as wide as the screen, the menu button first, VocVoc, the round profile button at the far right; the page starts under it
   for(const route of ['today','words','study','stats','profile','premium','help']){
    await p.evaluate(name=>{location.hash='#/'+name;},route);
    await p.waitForFunction(name=>name==='words'?document.querySelector('.container:not(.v2-away)'):document.querySelector('#v2Screen[data-route="'+name+'"] h1'),route);
    const bar=await p.evaluate(()=>{
     const box=document.querySelector('.v2-appbar').getBoundingClientRect(),avatar=document.querySelector('.v2-avatar-btn').getBoundingClientRect(),menu=document.querySelector('.v2-menu-btn').getBoundingClientRect(),brand=document.querySelector('.v2-appbar .v2-brand').getBoundingClientRect();
     const words=!!document.querySelector('.container:not(.v2-away)'),under=(words?document.querySelector('.top-chrome'):document.getElementById('v2Screen')).getBoundingClientRect().top;
     return {full:box.width===innerWidth&&box.left===0&&box.top===0,fixed:getComputedStyle(document.querySelector('.v2-appbar')).position,text:document.querySelector('.v2-appbar .v2-brand').textContent,order:menu.right<=brand.left+1&&brand.right<=avatar.left+1,farRight:Math.round(innerWidth-avatar.right)<=12,round:getComputedStyle(document.querySelector('.v2-avatar-dot')).borderRadius==='50%',under:Math.round(under)>=Math.round(box.bottom),
      // the title of the page is next to VocVoc, after a thin grey vertical line, in grey; the page's own heading is out of sight (it stays for screen readers)
      title:document.querySelector('.v2-bar-title').textContent,after:document.querySelector('.v2-bar-title').getBoundingClientRect().left>=document.querySelector('.v2-bar-sep').getBoundingClientRect().right-1&&document.querySelector('.v2-bar-sep').getBoundingClientRect().left>=brand.right-1,
      sep:(sep=>[Math.round(sep.width),Math.round(sep.height)>=20])(document.querySelector('.v2-bar-sep').getBoundingClientRect()),
      // VocVoc and the title stand on the same line (the same baseline), whatever their sizes; a zero-size marker inside each text shows where its baseline is
      baseline:(()=>{const mark=element=>{const probe=document.createElement('span');probe.style.cssText='display:inline-block;width:0;height:0;vertical-align:baseline';element.append(probe);const y=probe.getBoundingClientRect().bottom;probe.remove();return y;};return Math.abs(mark(document.querySelector('.v2-appbar .v2-brand'))-mark(document.querySelector('.v2-bar-title')))<=1;})(),
      grey:getComputedStyle(document.querySelector('.v2-bar-title')).color===getComputedStyle(document.querySelector('.v2-menu-btn')).color?'same as the text':'grey',
      headingHidden:(rect=>rect.width<=1&&rect.height<=1)(document.querySelector('#v2Screen h1')?.getBoundingClientRect()||{width:0,height:0})};
    });
    assert.deepEqual(bar,{full:true,fixed:'fixed',text:'VocVoc',order:true,farRight:true,round:true,under:true,title:{today:'Bugün',words:'Kelimeler',study:'Çalış',stats:'İstatistikler',profile:'Profil',premium:'Premium',help:'Yardım'}[route],after:true,sep:[1,true],baseline:true,grey:'grey',headingHidden:true},route);
    if(route!=='words')assert.equal(await p.locator('#v2Screen h1').textContent(),bar.title);                  // the heading is still there for screen readers, with the same words
   }
   // the round button shows the first letter of the name and leads to the profile
   assert.deepEqual(await p.evaluate(()=>[document.querySelector('.v2-avatar-dot').textContent,document.querySelector('.v2-avatar-btn').getAttribute('aria-label')]),['A','Profil: Ayşe']);
   await p.evaluate(()=>{location.hash='#/words';});await p.waitForSelector('.container:not(.v2-away)');
   await p.locator('.v2-avatar-btn').click();
   assert.deepEqual(await p.evaluate(()=>[location.hash,document.querySelector('#v2Screen h1').textContent]),['#/profile','Profil']);
   // the Test has its own bar with a close button: no top bar while it runs
   await p.evaluate(()=>{location.hash='#/test';});await p.waitForSelector('#v2Screen[data-route="test"]');
   assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.v2-appbar')).display),'none');
   await p.evaluate(()=>{location.hash='#/today';});await p.waitForSelector('#v2Screen[data-route="today"] h1');
   // the menu: closed it cannot be reached; opened it slides in from the left to the right and everything behind it is out of reach
   assert.deepEqual(await p.evaluate(()=>{const drawer=document.getElementById('v2Drawer');return [drawer.inert,getComputedStyle(drawer).visibility,drawer.classList.contains('v2-open'),document.querySelector('.v2-menu-btn').getAttribute('aria-expanded')];}),[true,'hidden',false,'false']);
   const slide=await p.evaluate(async()=>{const panel=document.querySelector('.v2-drawer-panel');document.querySelector('.v2-menu-btn').click();await new Promise(resolve=>requestAnimationFrame(resolve));const early=panel.getBoundingClientRect().left;await new Promise(resolve=>setTimeout(resolve,600));return {early:Math.round(early),late:Math.round(panel.getBoundingClientRect().left)};});
   assert(slide.early<-20&&slide.late===0,'the menu slides in: '+JSON.stringify(slide));
   assert.deepEqual(await p.evaluate(()=>{const drawer=document.getElementById('v2Drawer');return [drawer.inert,document.querySelector('.container').inert,document.getElementById('v2Screen').inert,document.querySelector('.v2-appbar').inert,document.querySelector('.v2-menu-btn').getAttribute('aria-expanded'),document.activeElement.textContent,drawer.getAttribute('aria-modal')];}),[false,true,true,true,'true','Bugün','true']);
   // Settings is the last entry, at the very bottom, away from the six pages
   assert.deepEqual(await p.evaluate(()=>{const items=[...document.querySelectorAll('.v2-nav-item')],last=items[items.length-1].getBoundingClientRect(),previous=items[items.length-2].getBoundingClientRect(),panel=document.querySelector('.v2-drawer-panel').getBoundingClientRect();return {settings:items[items.length-1].classList.contains('v2-nav-settings'),text:items[items.length-1].textContent,apart:last.top>previous.bottom+100,atBottom:panel.bottom-last.bottom<24,entries:items.length};}),{settings:true,text:'Ayarlar',apart:true,atBottom:true,entries:7});
   // Escape and the dimmed page close it; the focus goes back to the button and the page is reachable again
   await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.getElementById('v2Drawer').classList.contains('v2-open'));
   assert.deepEqual(await p.evaluate(()=>[document.activeElement.className,document.querySelector('.container').inert,document.getElementById('v2Screen').inert,document.querySelector('.v2-appbar').inert,document.getElementById('v2Drawer').inert]),['v2-menu-btn',false,false,false,true]);
   await p.locator('.v2-menu-btn').click();await p.locator('.v2-scrim').click({position:{x:370,y:400}});
   await p.waitForFunction(()=>!document.getElementById('v2Drawer').classList.contains('v2-open'));
   // Settings is a page like the others (the app's own panels shown in the page, not a dialog), and the menu is closed behind it
   await p.locator('.v2-menu-btn').click();await p.locator('.v2-nav-settings').click();
   await p.waitForSelector('#v2Screen[data-route="settings"] .settings-panel-body');
   assert.equal(await p.evaluate(()=>document.getElementById('v2Drawer').classList.contains('v2-open')),false);
   assert.deepEqual(await p.evaluate(()=>[location.hash,document.querySelector('.v2-bar-title').textContent,document.querySelector('#v2Screen h1').textContent,document.querySelector('.v2-nav-settings').getAttribute('aria-current'),getComputedStyle(document.getElementById('modalOverlay')).display,document.querySelectorAll('#modalOverlay .settings-panel-body').length,document.querySelectorAll('#v2Screen .settings-panel-body > .settings-row').length,document.getElementById('v2Screen').dataset.route]),['#/settings','Ayarlar','Ayarlar','page','none',0,15,'settings']);
   // the panels are the same as ever and work in the page: a choice is saved at once
   await p.locator('#themeDropdown .ui-dropdown-trigger').click();await p.locator('#themeDropdown .ui-dropdown-option[data-value="dark"]').click();
   await p.waitForFunction(()=>VocVocData.getSettings().theme==='dark');
   // a limit that was typed and not left yet is saved when the page is left, and the panels go back to the old dialog (the old interface still has them)
   await p.locator('#dailyLimitInput').fill('14');
   await p.evaluate(()=>{location.hash='#/today';});await p.waitForSelector('#v2Screen[data-route="today"]');
   await p.waitForFunction(()=>String(VocVocData.getSettings().dailyLimit)==='14');
   assert.deepEqual(await p.evaluate(()=>[document.querySelectorAll('#modalOverlay .settings-panel-body').length,document.querySelectorAll('#v2Screen .settings-panel-body').length]),[1,0]);
   // whatever opens Settings (the old bar button, the profile page row) comes to the page
   await p.evaluate(()=>openModal());await p.waitForSelector('#v2Screen[data-route="settings"] .settings-panel-body');
   await p.evaluate(()=>{location.hash='#/profile';});await p.waitForSelector('#v2Screen[data-route="profile"]');
   await p.locator('#v2Screen .v2-row',{hasText:'Ayarlar'}).click();await p.waitForSelector('#v2Screen[data-route="settings"] .settings-panel-body');
   await p.evaluate(()=>{location.hash='#/today';});await p.waitForSelector('#v2Screen[data-route="today"]');
   await c.close();
  }
  {
   const {c,p}=await openSignedIn({profile:{name:'zeynep',email:'zeynep@example.com'}});                                  // the letter of the display name, in capitals
   assert.equal(await p.evaluate(()=>document.querySelector('.v2-avatar-dot').textContent),'Z');
   await c.close();
  }
  {
   const {c,p}=await openSignedIn({context:{reducedMotion:'reduce'}});                                  // reduced motion: it simply appears
   const left=await p.evaluate(async()=>{document.querySelector('.v2-menu-btn').click();await new Promise(resolve=>requestAnimationFrame(resolve));return Math.round(document.querySelector('.v2-drawer-panel').getBoundingClientRect().left);});
   assert.equal(left,0);
   await c.close();
  }
  {
   const {c,p}=await openSignedIn({width:320,height:600});                                              // the narrowest phone: the bar and the menu fit
   assert.deepEqual(await p.evaluate(()=>{const brand=document.querySelector('.v2-appbar .v2-brand');return [document.querySelector('.v2-menu-btn').getBoundingClientRect().left>=0,document.querySelector('.v2-avatar-btn').getBoundingClientRect().right<=innerWidth,brand.scrollWidth<=brand.clientWidth];}),[true,true,true]);
   assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.v2-subtab')].filter(tab=>tab.scrollWidth>tab.clientWidth).map(tab=>tab.textContent)),[]);   // the three badge tabs fit too
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.getElementById('v2Screen').scrollWidth<=innerWidth),true);   // and nothing on Today pushes the page sideways
   await p.locator('.v2-menu-btn').click();
   assert.deepEqual(await p.evaluate(()=>{const box=document.querySelector('.v2-drawer-panel').getBoundingClientRect();return [box.width<=innerWidth*0.85,[...document.querySelectorAll('.v2-nav-label')].filter(label=>label.scrollWidth>label.clientWidth).length];}),[true,0]);
   await c.close();
  }
  record('new interface: a bar with the menu button, VocVoc and the round profile button on every page, a menu that slides in from the left (closed by Escape, the dimmed page or an entry) with Settings at the bottom');
 }
 // ===== New interface: the words behind a bar of the last seven days, the profile photo =====
 {
  const noon=back=>{const date=new Date();date.setHours(12,0,0,0);date.setDate(date.getDate()-back);return date.toISOString();};
  // 30 words: 12 memorized (on days 0..9, two days after being added), the rest added over the last seven days; a signed-in profile, Premium
  const seedWords=stamps=>{
   if(sessionStorage.getItem('seededWords'))return;sessionStorage.setItem('seededWords','1');
   const words={},aliases={},progress={};
   for(let i=0;i<30;i++){const word='s'+i,id='fr:tr:'+word,memorizedWord=i<12,added=memorizedWord?stamps[(i%10)+2]:stamps[i%7],memorized=memorizedWord?stamps[i%10]:null;
    words[id]={id,word,normalized:word,targetLanguage:'fr',nativeLanguage:'tr',type:'isim',meaning:'anlam '+i,synonyms:[],antonyms:[],examples:[],expressions:[],createdAt:added,updatedAt:added};aliases[id]=id;
    progress[id]={wordId:id,status:memorizedWord?'memorized':'active',firstSeenAt:added,lastSeenAt:added,statusChangedAt:memorized||added,memorizedAt:memorized,archivedAt:null,archiveSourceStatus:null};}
   localStorage.setItem('VOCVOC_DB_V1',JSON.stringify({schemaVersion:1,meta:{starterWordsInitialized:true},settings:{nativeLanguage:'tr',targetLanguage:'fr',difficulty:'A1-A2',dailyLimit:'10',theme:'system',fontSize:'normal'},words,aliases,progress,dailyUsage:{date:null,count:0}}));
   localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'}));localStorage.setItem('VOCVOC_SIM_PLAN','premium');
   localStorage.setItem('VOCVOC_ACTIVITY_V1',JSON.stringify({v:1,seeded:false,testsTaken:0,badges:{},quizzes:[]}));
  };
  const openSeeded=async(route='stats')=>{
   const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
   await c.addInitScript(seedWords,Array.from({length:14},(_,back)=>noon(back)));
   await p.goto(url+'?ui=v2#/'+route);await ready(p);await p.waitForSelector('#v2Screen[data-route="'+route+'"] .v2-days');
   return {c,p};
  };

  // a bar with something in it is a button; pressing it (or resting a mouse on it for a moment) shows that day's words as pills
  {
   const {c,p}=await openSeeded();
   assert.equal(await p.locator('.v2-slot-btn').count(),14);
   const bar=p.locator('.v2-slot-btn').first();
   const label=await bar.getAttribute('aria-label');
   assert.match(label,/^\d{1,2} \p{L}+ \p{L}+, Eklenen: \d+ kelime\. Kelimeleri göster$/u);
   const count=Number(label.match(/: (\d+) kelime/)[1]);
   await bar.click();
   assert.deepEqual(await p.evaluate(()=>{const popup=document.getElementById('v2DayWords');return [popup.getAttribute('role'),popup.getAttribute('aria-modal'),document.getElementById('v2Screen').inert,document.activeElement.className];}),['dialog','true',true,'v2-popup-close']);
   assert.equal(await p.locator('#v2DayWords .v2-pills li').count(),count);
   assert.match(await p.locator('#v2DayWordsTitle').textContent(),/ · Eklenen$/);
   assert.equal(await p.locator('#v2DayWords .v2-popup-card > p').first().textContent(),count+' kelime');
   // a pill opens the word's own panel above the popup; Escape closes the panel first, then the popup, and the focus goes back to the bar
   const word=await p.locator('#v2DayWords .history-chip').first().textContent();
   await p.locator('#v2DayWords .history-chip').first().click();await p.waitForSelector('#historyDetails.open .word-title');
   assert.equal(await p.locator('#historyDetails .word-title').first().textContent(),word);
   assert.equal(await p.evaluate(()=>!!document.elementFromPoint(innerWidth/2,innerHeight/2).closest('#historyDetails')),true);   // the panel is on top
   await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.querySelector('#historyDetails.open'));
   assert.equal(await p.evaluate(()=>!!document.getElementById('v2DayWords')),true);
   await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.getElementById('v2DayWords'));
   assert.deepEqual(await p.evaluate(()=>[document.activeElement.className,document.getElementById('v2Screen').inert,document.querySelector('.v2-appbar').inert]),['v2-slot v2-slot-btn',false,false]);
   // the dimmed page and the close button close it too; a word that left the list is plain text in it (pressing it would only start a search)
   await bar.click();await p.locator('#v2DayWords .v2-scrim').click({position:{x:5,y:5}});assert.equal(await p.locator('#v2DayWords').count(),0);
   await p.evaluate(name=>archiveWord(name),word);
   await bar.click();
   assert.deepEqual(await p.evaluate(name=>{const pill=[...document.querySelectorAll('#v2DayWords .v2-pills li > *')].find(node=>node.textContent===name);return [pill.tagName,pill.classList.contains('v2-wordplain')];},word),['SPAN',true]);
   await p.locator('.v2-popup-close').click();assert.equal(await p.locator('#v2DayWords').count(),0);
   // a mouse resting on a bar opens it after a moment, not at once, and not when it only passes by
   const other=p.locator('.v2-slot-btn').nth(3);
   await other.hover();await pause(250);assert.equal(await p.locator('#v2DayWords').count(),0);
   await p.waitForSelector('#v2DayWords',{timeout:3000});
   await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.getElementById('v2DayWords'));
   await p.mouse.move(2,2);
   await other.hover();await p.mouse.move(2,2);await pause(1100);assert.equal(await p.locator('#v2DayWords').count(),0);
   // the memorized bars list the memorized words of the day; Today has the same chart and the same panels
   await p.locator('.v2-slot-btn-memorized,.v2-slot-btn').nth(1).click();
   assert.match(await p.locator('#v2DayWordsTitle').textContent(),/ · (Eklenen|Ezberlenen)$/);
   await p.keyboard.press('Escape');
   await p.evaluate(()=>{location.hash='#/today';});await p.waitForSelector('#v2Screen[data-route="today"] .v2-slot-btn');
   await p.locator('#v2Screen .v2-slot-btn').last().click();assert.equal(await p.locator('#v2DayWords .v2-pills li').count()>0,true);
   await c.close();
  }
  // in the Added panel a memorized word looks faded, as it does in the History list; in the Memorized panel nothing is
  {
   const {c,p}=await openSeeded();
   const faded=[],plain=[];
   const bars=await p.locator('.v2-slot-btn').count();
   for(let index=0;index<bars;index++){
    const bar=p.locator('.v2-slot-btn').nth(index),added=/Eklenen/.test(await bar.getAttribute('aria-label'));
    await bar.click();
    const pills=await p.evaluate(()=>{const memorized=new Set(getMemorizedWords());return [...document.querySelectorAll('#v2DayWords .v2-pills li > button')].map(pill=>({word:pill.textContent,faded:pill.classList.contains('v2-faded'),memorized:memorized.has(pill.textContent),opacity:getComputedStyle(pill).opacity}));});
    for(const pill of pills){
     assert.equal(pill.faded,added&&pill.memorized,(added?'added':'memorized')+' panel, '+pill.word);
     if(pill.faded)faded.push(pill);else if(added)plain.push(pill);
    }
    await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.getElementById('v2DayWords'));
   }
   assert.equal(faded.length>0&&plain.length>0,true,'the seeded days must have both kinds of word in the Added panel');
   assert.equal(faded.every(pill=>pill.opacity==='0.43')&&plain.every(pill=>pill.opacity==='1'),true);
   await c.close();
  }
  record('new interface: in the Added panel of the last seven days a memorized word is faded like in the History list, in the Memorized panel none is');
  {
   const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
   await c.addInitScript(()=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Test',email:'test@example.com'})));
   await p.goto(url+'?ui=v2');await ready(p);await p.waitForSelector('#v2Screen[data-route="today"] .v2-days');
   assert.deepEqual(await p.evaluate(()=>[document.querySelectorAll('.v2-slot-btn').length,document.querySelectorAll('.v2-slot').length,[...document.querySelectorAll('.v2-slot')].every(node=>node.tagName==='SPAN'&&node.getAttribute('aria-hidden')==='true')]),[0,14,true]);   // empty bars are not buttons
   await c.close();
  }
  record('Last 7 days: a bar with words is a button (press, or a mouse resting on it) that shows the words of the day as pills; a pill opens the word panel above, Escape closes them in order, empty bars are not buttons');

  // the profile photo: chosen from the device, moved and zoomed under a round window (mouse, wheel, slider, keys, two fingers), kept as a small square JPEG, shown round in the bar and on the profile
  {
   const c=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
   await c.addInitScript(()=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'})));
   await p.goto(url+'?ui=v2#/profile');await ready(p);await p.waitForSelector('#v2Screen[data-route="profile"] h1');
   const choose=(options={})=>p.evaluate(async({type='image/png',size=0,text=null})=>{
    let picture;
    if(text!==null)picture=new File([text],'a.png',{type});
    else if(size)picture=new File([new Uint8Array(size)],'big.png',{type});
    else{const canvas=document.createElement('canvas');canvas.width=600;canvas.height=400;const context2d=canvas.getContext('2d');
     context2d.fillStyle='#d00';context2d.fillRect(0,0,300,400);context2d.fillStyle='#00d';context2d.fillRect(300,0,300,400);context2d.fillStyle='#0a0';context2d.fillRect(250,150,100,100);   // left red, right blue, a green square in the middle
     picture=new File([await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))],'two-colours.png',{type:'image/png'});}
    const transfer=new DataTransfer();transfer.items.add(picture);const input=document.getElementById('v2PhotoInput');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
   },options);
   const saved=()=>p.evaluate(async()=>{
    const url=localStorage.getItem('VOCVOC_SIM_PHOTO');if(!url)return null;
    const bytes=Uint8Array.from(atob(url.split(',')[1]),letter=>letter.charCodeAt(0)),bitmap=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));
    const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const context2d=canvas.getContext('2d');context2d.drawImage(bitmap,0,0);
    const dominant=([r,g,b])=>r>g&&r>b?'red':g>r&&g>b?'green':'blue',at=(x,y)=>[...context2d.getImageData(x,y,1,1).data].slice(0,3);
    return {type:url.slice(0,23),size:[bitmap.width,bitmap.height],row:[32,128,224].map(x=>dominant(at(x,128))),corners:[[2,2],[253,2],[2,253],[253,253]].map(([x,y])=>at(x,y).every(value=>value>235))};
   });
   // nothing yet: the first letter (not a button), and one action: a pencil icon laid over the edge of the picture
   const photoButtons=()=>p.evaluate(()=>[...document.querySelectorAll('#v2Screen .v2-photo-btn')].map(button=>[button.getAttribute('aria-label'),button.title,button.textContent,!!button.querySelector('svg')]));
   assert.deepEqual(await p.evaluate(()=>[document.querySelector('.v2-avatar-dot').textContent,document.querySelector('.v2-avatar-dot canvas'),document.querySelector('.v2-avatar-open'),document.querySelectorAll('#v2Screen .ui-button').length]),['A',null,null,0]);
   assert.deepEqual(await photoButtons(),[['Fotoğraf ekle','Fotoğraf ekle','',true]]);
   // bad files are refused with a message, no dialog: not a picture, and too large
   await choose({type:'image/png',text:'this is not a picture'});await p.waitForFunction(()=>/resim olarak açılamadı/.test(document.querySelector('.app-alert-text')?.textContent||''));
   await choose({type:'image/png',size:16*1024*1024});await p.waitForFunction(()=>/resim olarak açılamadı/.test(document.querySelector('.app-alert-text')?.textContent||''));
   assert.deepEqual([await p.locator('#v2Crop').count(),await saved()],[0,null]);
   // the dialog: modal, the page behind it is out of reach, the picture covers the round window from the start
   await choose();await p.waitForSelector('#v2Crop');
   assert.deepEqual(await p.evaluate(()=>[document.getElementById('v2Crop').getAttribute('role'),document.getElementById('v2Crop').getAttribute('aria-modal'),document.getElementById('v2Screen').inert,document.querySelector('.v2-appbar').inert,document.activeElement.className,document.querySelector('.v2-crop-zoom input').value]),['dialog','true',true,true,'v2-crop-stage','100']);
   // Escape cancels: nothing is kept
   await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.getElementById('v2Crop'));
   assert.deepEqual([await saved(),await p.evaluate(()=>document.querySelector('.v2-avatar-dot canvas'))],[null,null]);
   // saved as it is: the middle of the picture
   await choose();await p.waitForSelector('#v2Crop');await p.getByRole('button',{name:'Kaydet'}).click();await p.waitForFunction(()=>!document.getElementById('v2Crop')&&document.querySelector('.v2-avatar-dot canvas'));
   assert.deepEqual(await saved(),{type:'data:image/jpeg;base64,',size:[256,256],row:['red','green','blue'],corners:[false,false,false,false]});
   assert.deepEqual(await p.evaluate(()=>[document.querySelector('.v2-avatar-dot').textContent,!!document.querySelector('.v2-avatar canvas'),getComputedStyle(document.querySelector('.v2-avatar-dot')).borderRadius,[...document.querySelectorAll('#v2Screen .v2-photo-btn')].map(button=>button.getAttribute('aria-label')),document.activeElement.getAttribute('data-v2-focus')]),['',true,'50%',['Fotoğrafı değiştir','Fotoğrafı kaldır'],'photo']);
   // the two actions are icons (pencil, bin) laid over the picture's lower corners: change at the right, remove at the left
   assert.deepEqual(await photoButtons(),[['Fotoğrafı değiştir','Fotoğrafı değiştir','',true],['Fotoğrafı kaldır','Fotoğrafı kaldır','',true]]);
   assert.deepEqual(await p.evaluate(()=>{
    const box=document.querySelector('.v2-photo-wrap').getBoundingClientRect(),centre=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return [r.left+r.width/2-box.left,r.top+r.height/2-box.top];};
    const [ex,ey]=centre('.v2-photo-edit'),[rx,ry]=centre('.v2-photo-remove'),big=document.querySelector('.v2-avatar-open').getBoundingClientRect();
    return {onTheEdge:[ex>box.width*0.7&&ey>box.height*0.7,rx<box.width*0.3&&ry>box.height*0.7],larger:big.width>=88&&big.height>=88,round:getComputedStyle(document.querySelector('.v2-photo-edit')).borderRadius==='50%'};
   }),{onTheEdge:[true,true],larger:true,round:true});
   // the picture opens a larger view: modal, the page behind it out of reach, focus on its close button; Escape or the dark area close it and focus returns to the picture
   await p.locator('.v2-avatar-open').click();await p.waitForSelector('#v2PhotoView');
   assert.deepEqual(await p.evaluate(()=>{const view=document.getElementById('v2PhotoView'),big=view.querySelector('canvas').getBoundingClientRect();return [view.getAttribute('role'),view.getAttribute('aria-modal'),view.getAttribute('aria-label'),document.getElementById('v2Screen').inert,document.querySelector('.v2-appbar').inert,document.activeElement.className,big.width>=200&&big.width<=346&&Math.round(big.width)===Math.round(big.height),big.width>document.querySelector('.v2-avatar-open').getBoundingClientRect().width*1.8];}),['dialog','true','Profil fotoğrafı',true,true,'v2-view-close',true,true]);
   await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.getElementById('v2PhotoView'));
   assert.deepEqual(await p.evaluate(()=>[document.getElementById('v2Screen').inert,document.querySelector('.v2-appbar').inert,document.activeElement.classList.contains('v2-avatar-open')]),[false,false,true]);
   await p.locator('.v2-avatar-open').click();await p.waitForSelector('#v2PhotoView');await p.mouse.click(8,8);await p.waitForFunction(()=>!document.getElementById('v2PhotoView'));
   await p.locator('.v2-avatar-open').click();await p.waitForSelector('#v2PhotoView');await p.locator('.v2-view-close').click();await p.waitForFunction(()=>!document.getElementById('v2PhotoView'));
   // removing asks first: the safe answer has the focus; Escape and Cancel keep the picture
   await p.locator('.v2-photo-remove').click();await p.waitForSelector('#v2Confirm');
   assert.deepEqual(await p.evaluate(()=>{const ask=document.getElementById('v2Confirm');return [ask.getAttribute('role'),ask.getAttribute('aria-modal'),ask.querySelector('h2').textContent,document.activeElement.textContent,document.getElementById('v2Screen').inert,[...ask.querySelectorAll('button')].map(button=>button.textContent)];}),['alertdialog','true','Fotoğraf kaldırılsın mı?','Vazgeç',true,['Vazgeç','Kaldır']]);
   await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.getElementById('v2Confirm'));
   assert.deepEqual(await p.evaluate(()=>[!!localStorage.getItem('VOCVOC_SIM_PHOTO'),document.activeElement.classList.contains('v2-photo-remove'),document.getElementById('v2Screen').inert]),[true,true,false]);
   await p.locator('.v2-photo-remove').click();await p.waitForSelector('#v2Confirm');await p.getByRole('button',{name:'Vazgeç'}).click();await p.waitForFunction(()=>!document.getElementById('v2Confirm'));
   assert.equal(await p.evaluate(()=>!!localStorage.getItem('VOCVOC_SIM_PHOTO')),true);
   // zoom in with the slider and move it with the mouse: the part under the window is what is kept (and it never leaves an empty edge)
   await choose();await p.waitForSelector('#v2Crop');
   const box=await p.locator('.v2-crop-stage').boundingBox(),cx=box.x+box.width/2,cy=box.y+box.height/2;
   await p.locator('.v2-crop-zoom input').fill('250');
   await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx-60,cy,{steps:6});await p.mouse.move(cx-80,cy+10,{steps:4});await p.mouse.up();
   await p.getByRole('button',{name:'Kaydet'}).click();await p.waitForFunction(()=>!document.getElementById('v2Crop'));
   assert.deepEqual((await saved()).row,['green','green','blue']);                                    // moved to the right part of the picture, zoomed on the green square
   // far too far: the picture still covers the whole window
   await choose();await p.waitForSelector('#v2Crop');
   await p.locator('.v2-crop-zoom input').fill('300');
   await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx+400,cy-400,{steps:8});await p.mouse.up();
   await p.getByRole('button',{name:'Kaydet'}).click();await p.waitForFunction(()=>!document.getElementById('v2Crop'));
   assert.deepEqual((await saved()).corners,[false,false,false,false]);
   // the wheel and the keyboard: + zooms, the arrows move; the slider follows
   await choose();await p.waitForSelector('#v2Crop');
   await p.mouse.move(cx,cy);await p.mouse.wheel(0,-400);
   const afterWheel=Number(await p.locator('.v2-crop-zoom input').inputValue());assert(afterWheel>100,'the wheel zooms in: '+afterWheel);
   await p.locator('.v2-crop-stage').focus();await p.keyboard.press('+');
   assert(Number(await p.locator('.v2-crop-zoom input').inputValue())>afterWheel);
   for(let press=0;press<14;press++)await p.keyboard.press('-');
   assert.equal(await p.locator('.v2-crop-zoom input').inputValue(),'100');                          // it never zooms out beyond covering the window
   // two fingers zoom, one finger moves
   const cdp=await c.newCDPSession(p);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:cx-20,y:cy,id:1},{x:cx+20,y:cy,id:2}]});
   for(let step=1;step<=8;step++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:cx-20-step*10,y:cy,id:1},{x:cx+20+step*10,y:cy,id:2}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   assert(Number(await p.locator('.v2-crop-zoom input').inputValue())>=300,'a pinch zooms in');
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:cx,y:cy,id:1}]});
   for(let step=1;step<=6;step++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:cx-step*12,y:cy,id:1}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await p.getByRole('button',{name:'Kaydet'}).click();await p.waitForFunction(()=>!document.getElementById('v2Crop'));
   assert.deepEqual((await saved()).row,['green','green','blue']);                                    // zoomed on the middle (the green square), then moved a little to the right
   // it stays: after a reload the bar and the profile show it; removing it brings the letter back and deletes it from the device
   await p.reload();await ready(p);await p.waitForFunction(()=>document.querySelector('.v2-avatar-dot canvas')&&document.querySelector('.v2-avatar canvas'));
   await p.getByRole('button',{name:'Fotoğrafı kaldır'}).click();await p.waitForSelector('#v2Confirm');await p.getByRole('button',{name:'Kaldır',exact:true}).click();await p.waitForFunction(()=>!document.getElementById('v2Confirm'));
   assert.deepEqual(await p.evaluate(()=>[document.querySelector('.v2-avatar-dot').textContent,document.querySelector('.v2-avatar-dot canvas'),localStorage.getItem('VOCVOC_SIM_PHOTO'),[...document.querySelectorAll('#v2Screen .v2-photo-btn')].map(button=>button.getAttribute('aria-label')),document.activeElement.getAttribute('data-v2-focus'),document.getElementById('v2Screen').inert]),['A',null,null,['Fotoğraf ekle'],'photo',false]);
   // signing out takes the photo of the profile with it
   await choose();await p.waitForSelector('#v2Crop');await p.getByRole('button',{name:'Kaydet'}).click();await p.waitForFunction(()=>!document.getElementById('v2Crop'));
   await p.getByRole('button',{name:/Çıkış yap/}).click();await p.waitForSelector('#v2Auth.v2-open');
   assert.equal(await p.evaluate(()=>localStorage.getItem('VOCVOC_SIM_PHOTO')),null);
   await c.close();
  }
  record('profile photo: choose, move and zoom under a round window (mouse, wheel, slider, keys, two fingers), never an empty edge, saved as a small JPEG, round in the bar and on the profile, kept after a reload, removable, bad and oversized files refused, taken away by signing out');
 }
 // ===== New interface: the interface language follows the Settings; the pronunciation stays in the user's original language =====
 {
  const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  await c.addInitScript(()=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'})));
  await p.goto(url+'?ui=v2');await ready(p);await p.waitForSelector('#v2Screen[data-route="today"] h1');
  const snapshot=()=>p.evaluate(()=>({bar:document.querySelector('.v2-bar-title').textContent,heading:document.querySelector('#v2Screen h1')?.textContent,menu:[...document.querySelectorAll('.v2-nav-label')].map(node=>node.textContent),menuButton:document.querySelector('.v2-menu-btn').getAttribute('aria-label'),avatar:document.querySelector('.v2-avatar-btn').getAttribute('aria-label'),daily:document.querySelector('.v2-goal .ui-button')?.textContent,pageLang:document.querySelector('.v2-page')?.lang}));
  assert.deepEqual(await snapshot(),{bar:'Bugün',heading:'Bugün',menu:['Bugün','Kelimeler','Çalış','Yapay Zeka','İstatistik','Profil','Ayarlar'],menuButton:'Menü',avatar:'Profil: Ayşe',daily:'Yeni Kelime Ekle',pageLang:'tr'});
  // through the real Settings page: the bar, the menu and the page itself (Settings) change at once (the menu and the bar used to stay in the old language)
  await p.locator('.v2-menu-btn').click();await p.locator('.v2-nav-settings').click();await p.waitForSelector('#v2Screen[data-route="settings"] #appLanguageDropdown');
  await p.locator('#appLanguageDropdown .ui-dropdown-trigger').click();await p.locator('#appLanguageDropdown .ui-dropdown-option[data-value="en"]').click();
  await p.waitForFunction(()=>document.querySelector('.v2-bar-title').textContent==='Settings');
  assert.deepEqual(await snapshot(),{bar:'Settings',heading:'Settings',menu:['Today','Words','Study','AI','Stats','Profile','Settings'],menuButton:'Menu',avatar:'Profile: Ayşe',daily:undefined,pageLang:'en'});
  await p.evaluate(()=>{location.hash='#/today';});await p.waitForSelector('#v2Screen[data-route="today"] h1');
  assert.equal(await p.evaluate(()=>document.querySelector('.v2-goal-add').textContent),'Add New Words');
  // another page: a change made while it is open redraws it in the new language and keeps its place
  await p.evaluate(()=>{location.hash='#/study';});await p.waitForSelector('#v2Screen[data-route="study"] .v2-study-card');
  assert.deepEqual(await p.locator('.v2-study-title').allTextContents(),['Test','Recall','Fill in the blank','Matching','Write the Word','Flip','Watch/Listen List']);
  await p.evaluate(()=>{document.getElementById('v2Screen').scrollTop=60;});
  await p.evaluate(()=>changeAppLanguage('tr'));
  await p.waitForFunction(()=>document.querySelector('.v2-study-title')?.textContent==='Test'&&document.querySelectorAll('.v2-study-title')[1].textContent==='Hatırla');
  assert.deepEqual([await p.locator('.v2-study-title').allTextContents(),await p.locator('.v2-bar-title').textContent(),await p.evaluate(()=>document.getElementById('v2Screen').scrollTop>0||document.getElementById('v2Screen').scrollHeight<=document.getElementById('v2Screen').clientHeight)],[['Test','Hatırla','Boşluk Doldurma','Eşleştirme','Kelimeyi Yaz','Flip','İzleme/Dinleme Listesi'],'Çalış',true]);
  // French, German, Spanish and Italian have their own texts on every page of the new interface: bar, menu, page language, and no English left over
  await p.evaluate(()=>VocVocPlan.set('premium'));                                                 // the statistics page is complete only with Premium
  const wanted={fr:['Étudier','Aujourd’hui,Mots,Étudier,IA,Statistiques,Profil,Réglages'],de:['Lernen','Heute,Wörter,Lernen,KI,Statistik,Profil,Einstellungen'],es:['Estudiar','Hoy,Palabras,Estudiar,IA,Estadísticas,Perfil,Ajustes'],it:['Studia','Oggi,Parole,Studia,IA,Statistiche,Profilo,Impostazioni']};
  for(const [code,[studyTitle,menu]] of Object.entries(wanted)){
   await p.evaluate(language=>changeAppLanguage(language),code);
   await p.evaluate(()=>{location.hash='#/study';});await p.waitForFunction(title=>document.querySelector('.v2-bar-title').textContent===title,studyTitle);
   assert.deepEqual(await p.evaluate(()=>[document.documentElement.lang,document.querySelector('.v2-page').lang,[...document.querySelectorAll('.v2-nav-label')].map(node=>node.textContent).join()]),[code,code,menu]);
   const leftovers=[];
   for(const route of ['today','study','stats','profile','premium','help','privacy','terms','about']){
    await p.evaluate(target=>{location.hash='#/'+target;},route);await p.waitForSelector(`#v2Screen[data-route="${route}"] h1`,{state:'attached'});
    leftovers.push(...await p.evaluate(target=>{
     document.querySelectorAll('#v2Screen details').forEach(node=>{node.open=true;});           // the folds of Help hide their text until opened
     const {TEXT,PAGES}=VocVocScreens,language=document.documentElement.lang,text=document.getElementById('v2Screen').innerText;
     const english=Object.entries(TEXT.en).filter(([key,value])=>value.length>14&&!/\{/.test(value)&&value!==TEXT[language][key]).map(([,value])=>value);
     if(PAGES[target])for(const section of PAGES[target].en.sections)english.push(...section.p.filter(paragraph=>paragraph!==PAGES[target][language].sections[PAGES[target].en.sections.indexOf(section)].p[section.p.indexOf(paragraph)]));
     return english.filter(value=>text.includes(value)).map(value=>target+': '+value);
    },route));
   }
   assert.deepEqual(leftovers,[],code+': English text left over on the new screens');
  }
  await p.evaluate(()=>VocVocPlan.set('free'));
  // the interface language never touches the original (native) language or the learned one, so the pronunciation guides stay in the original language
  await p.evaluate(()=>changeAppLanguage('en'));
  assert.deepEqual(await p.evaluate(()=>[getNativeLanguageCode(),getTargetLanguageCode(),VocVocData.getSettings().appLanguage]),['tr','fr','en']);
  await p.evaluate(()=>{location.hash='#/today';});await p.waitForSelector('#v2Screen[data-route="today"] .v2-pack-text');
  await p.getByRole('button',{name:'Add New Words'}).click();await p.waitForFunction(()=>!!VocVocData.getWordByText('au revoir'));
  const auRevoir=JSON.parse(fs.readFileSync(path.join(root,'packs','fr-tr','A1-01.json'),'utf8')).words.find(entry=>entry.word==='au revoir');   // the course the Daily button draws from
  assert.deepEqual(await p.evaluate(()=>{const word=VocVocData.getWordByText('au revoir');return [word.meaning,word.examples[0].phonetic,word.examples[0].translation];}),[auRevoir.meaning,auRevoir.examples[0].phonetic,auRevoir.examples[0].translation]);   // meaning, respelling and translation in Turkish with the interface in English
  assert.match(auRevoir.meaning,/hoşça kal/);
  await c.close();
  record('language: changing the interface language in Settings redraws the bar, the menu and the open page at once (Turkish, English, French, German, Spanish, Italian: every page without English left over); the original language and the pronunciation guides stay the same');
 }
 // ===== New interface: no scrollbar anywhere, and everything still scrolls =====
 {
  const c=await browser.newContext({viewport:{width:390,height:500}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  await c.addInitScript(()=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'})));
  await p.goto(url+'?ui=v2');await ready(p);await p.waitForSelector('#v2Screen[data-route="today"] .v2-pack-text');
  await p.evaluate(()=>VocVocData.updateSettings({dailyLimit:'unlimited'}));
  for(let press=0;press<2;press++){await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();await pause(500);}
  const check=async(selector,label)=>{
   const info=await p.evaluate(sel=>{const node=document.querySelector(sel);if(!node)return null;const style=getComputedStyle(node);return {none:style.scrollbarWidth,gutter:node.offsetWidth-node.clientWidth,scrolls:node.scrollHeight>node.clientHeight};},selector);
   assert(info,label+': not found');assert.deepEqual([info.none,info.gutter,info.scrolls],['none',0,true],label+' must scroll without a scrollbar: '+JSON.stringify(info));
   const moved=await p.evaluate(sel=>{const node=document.querySelector(sel);node.scrollTop=120;return node.scrollTop;},selector);
   assert(moved>0,label+' still scrolls ('+moved+')');
  };
  await check('#v2Screen','Today');                                                                       // the page of Today
  await p.evaluate(()=>{location.hash='#/words';});await p.waitForSelector('.container:not(.v2-away)');
  await check('.container','the Words list');
  await p.evaluate(()=>toggleHistoryDetail('Bonjour'));await p.waitForSelector('#historyDetails.open .word-panel-scroll-body');
  await p.evaluate(()=>{for(const details of document.querySelectorAll('#historyDetails details.fold'))details.open=true;});
  await check('#historyDetails .word-panel-scroll-body','the word panel');
  await p.evaluate(()=>closeHistoryDetail());
  await p.evaluate(()=>openModal());await p.waitForSelector('#v2Screen[data-route="settings"] .settings-panel-body');
  await check('#v2Screen','Settings');                                                                     // the page of Settings (its panels scroll with the page)
  assert.equal(await p.evaluate(()=>[document.documentElement,document.body].every(node=>getComputedStyle(node).scrollbarWidth==='none')),true);
  await c.close();
  record('scrollbars: none is drawn on any page, list, dialog or panel of the new interface, and each of them still scrolls');
 }
 // ===== New interface: the Fill in the blank test =====
 {
  const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  await c.addInitScript(()=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'})));
  await p.goto(url+'?ui=v2');await ready(p);await p.waitForSelector('#v2Screen[data-route="today"] .v2-pack-text');
  // how the blank is made (it must leave the word out, find it also as written in an inflected form, and not invent one)
  assert.deepEqual(await p.evaluate(()=>{
   const blank=(sentence,word)=>{const parts=blankSentenceParts(sentence,word);return parts?[parts.text,parts.found]:null;};                // the sentence with the blank, and what was taken out of it
   return [blank('Je mange du pain.','pain'),blank('Bonjour, madame.','bonjour'),blank('Je mange une pomme.','manger'),
    blank("Un café, s'il vous plaît.","s'il vous plaît"),blank('Il est trois heures.','être'),blank("L'eau est froide.",'eau'),
    blank('Le chat dort.','main'),blank('','pain'),blank('Le pain.','')];}),
   [['Je mange du _____.','pain'],['_____, madame.','Bonjour'],['Je _____ une pomme.','mange'],["Un café, _____.","s'il vous plaît"],null,["L'_____ est froide.",'eau'],null,null,null]);
  // not enough words with a sentence: the page says how many there are, and nothing starts
  await p.evaluate(()=>{location.hash='#/cloze';});await p.waitForSelector('#v2Screen[data-route="cloze"] .v2-card');
  assert.match(await p.locator('#v2Screen').textContent(),/Boşluk Doldurma için cümlesi olan en az 10 kelime gerekir\. Şu an \d+ var\./);
  assert.equal(await p.evaluate(()=>!!quizSession),false);
  // enough words: the Study page offers it between Recall and Flip
  await p.evaluate(()=>VocVocData.updateSettings({dailyLimit:'unlimited'}));
  for(let press=0;press<2;press++){await p.evaluate(()=>{location.hash='#/today';});await p.waitForSelector('#v2Screen[data-route="today"] .v2-pack-text');await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();await pause(500);}
  await p.evaluate(()=>{location.hash='#/study';});await p.waitForSelector('#v2Screen[data-route="study"] .v2-study-card');
  assert.deepEqual(await p.locator('.v2-study-title').allTextContents(),['Test','Hatırla','Boşluk Doldurma','Eşleştirme','Kelimeyi Yaz','Flip','İzleme/Dinleme Listesi']);
  assert.match(await p.locator('.v2-study-card',{hasText:'Boşluk Doldurma'}).textContent(),/\d+ kelimenin cümlesinden 10 soru/);
  await p.locator('.v2-study-card',{hasText:'Boşluk Doldurma'}).click();await p.waitForSelector('#v2QuizHost .quiz-option');
  assert.deepEqual(await p.evaluate(()=>[location.hash,document.querySelector('.v2-study-bar h1').textContent,document.querySelector('.v2-appbar')&&getComputedStyle(document.querySelector('.v2-appbar')).display,quizSession.mode,quizSession.questions.length]),['#/cloze','Boşluk Doldurma','none','cloze',10]);
  // a question: the sentence of the word with a blank, its translation as a hint, four different words, one of them the answer
  const ask=()=>p.evaluate(()=>{const q=quizSession.questions[quizSession.index],sentence=document.querySelector('#v2QuizHost .quiz-word-v91').textContent;return {answer:q.word,sentence,hint:document.querySelector('#v2QuizHost .quiz-cloze-hint')?.textContent||'',options:[...document.querySelectorAll('#v2QuizHost .quiz-option')].map(node=>node.textContent),blank:sentence.includes('_____'),original:q.cloze.text===sentence};});
  const first=await ask();
  assert.deepEqual([first.blank,first.original,first.options.length,new Set(first.options).size,first.options.includes(first.answer),first.hint.length>0],[true,true,4,4,true,true]);
  assert(!new RegExp('(^|[^\\p{L}])'+first.answer.replace(/[.*+?^\${}()|[\]\\]/g,'\\$&')+'([^\\p{L}]|$)','iu').test(first.sentence),'the sentence must not show the word: '+first.sentence);
  // answer: the first one wrongly, the rest rightly
  const pick=text=>p.locator('#v2QuizHost .quiz-option:not([disabled])').evaluateAll((nodes,wanted)=>nodes.find(node=>node.textContent===wanted).click(),text);
  const wrong=first.options.find(option=>option!==first.answer);
  await pick(wrong);await p.waitForFunction(()=>quizSession.index===1);
  for(let question=1;question<10;question++){const now=await ask();await pick(now.answer);await p.waitForFunction(count=>quizSession.index>count,question);}
  await p.waitForSelector('#v2QuizHost .quiz-result-card');
  assert.deepEqual(await p.evaluate(()=>[document.getElementById('v2QuizCount').textContent,quizSession.score,quizSession.wrongWords.length,document.querySelectorAll('#v2QuizHost .quiz-wrong-badge').length]),['Tamamlandı',9,1,1]);
  // it is recorded as a Fill in the blank test (it counts as a test; the Recall badge is for Recall only)
  const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')));
  assert.deepEqual([saved.testsTaken,saved.quizzes.at(-1).mode,saved.quizzes.at(-1).score,saved.quizzes.at(-1).wrong.length,saved.badges.recall8],[1,'cloze',9,1,undefined]);
  // "new test" starts another one of the same kind; the list on the Study page names it
  await p.locator('#v2QuizHost .quiz-restart-btn').click();await p.waitForSelector('#v2QuizHost .quiz-option');
  assert.equal(await p.evaluate(()=>quizSession.mode),'cloze');
  await p.evaluate(()=>{location.hash='#/study';});await p.waitForSelector('.v2-testlist li');
  assert.deepEqual(await p.locator('.v2-testlist li').first().evaluate(item=>[item.querySelector('.v2-muted').textContent,item.querySelector('strong').textContent,item.querySelector('.v2-bullet').className]),['Boşluk','9/10','v2-bullet v2-bullet-great']);
  await c.close();
  record('Fill in the blank: a sentence of the word with a blank and its translation, four words to choose from, ten questions, recorded as a test of its own kind; too few words say so; it sits between Recall and Flip');
 }
 // ===== New interface: the Write the Word test, the ring of tests by kind and the line of suggestions on the Study page, the example sentences under the Flip card =====
 {
  const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  await c.addInitScript(()=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'})));
  await p.goto(url+'?ui=v2');await ready(p);await p.waitForSelector('#v2Screen[data-route="today"] .v2-pack-text');
  // what counts as the same word: a letter without its mark, capitals, ligatures, the two apostrophes, spaces and punctuation at the ends; but not another letter
  assert.deepEqual(await p.evaluate(()=>[writeKey('Père')===writeKey('pere'),writeKey('ÉCOLE')===writeKey('école'),writeKey('œuf')===writeKey('oeuf'),writeKey(' s’il ')===writeKey("s'il"),writeKey('Ça va.')===writeKey('ca va'),writeKey('pere')===writeKey('pare'),writeKey('')===writeKey('a')]),[true,true,true,true,true,false,false]);
  // not enough words with a sentence: the page says how many there are, and nothing starts
  await p.evaluate(()=>{location.hash='#/write';});await p.waitForSelector('#v2Screen[data-route="write"] .v2-card');
  assert.match(await p.locator('#v2Screen').textContent(),/Kelimeyi Yaz için cümlesi olan en az 10 kelime gerekir\. Şu an \d+ var\./);
  assert.equal(await p.evaluate(()=>!!quizSession),false);
  await p.evaluate(()=>VocVocData.updateSettings({dailyLimit:'unlimited'}));
  for(let press=0;press<2;press++){await p.evaluate(()=>{location.hash='#/today';});await p.waitForSelector('#v2Screen[data-route="today"] .v2-pack-text');await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();await pause(500);}
  await p.evaluate(()=>{location.hash='#/study';});await p.waitForSelector('#v2Screen[data-route="study"] .v2-study-card');
  // the Study page: the five tests, each with the number of tests of its kind taken so far on its right (nothing taken yet); the ring of them is on the Statistics page, not here
  assert.deepEqual(await p.evaluate(()=>{
   const cards=[...document.querySelectorAll('.v2-study-card-test')];
   return [cards.map(card=>card.querySelector('.v2-study-title').textContent).join(),cards.map(card=>card.querySelector('.v2-study-count').textContent).join(),cards.every(card=>{const count=card.querySelector('.v2-study-count').getBoundingClientRect(),box=card.getBoundingClientRect();return count.left>box.left+box.width/2&&box.right-count.right<=24;}),!!document.querySelector('#v2Screen .v2-donut'),!!document.querySelector('#v2Screen .v2-dot')];
  }),['Test,Hatırla,Boşluk Doldurma,Eşleştirme,Kelimeyi Yaz','0,0,0,0,0',true,false,false]);
  // "Let's work on these today": the two ways of studying used least, as links; Recall is left out (no memorized words yet), the others have not been used: the first two in the order of the page
  assert.deepEqual(await p.evaluate(()=>[document.querySelector('.v2-suggest').textContent.startsWith('Hadi bugün şunlara çalışalım; '),[...document.querySelectorAll('.v2-suggest .v2-link')].map(node=>node.textContent),document.querySelector('.v2-suggest').firstElementChild.tagName]),[true,['Test','Boşluk Doldurma'],'BUTTON']);
  await p.locator('.v2-suggest .v2-link',{hasText:'Boşluk Doldurma'}).click();await p.waitForSelector('#v2Screen[data-route="cloze"]');
  assert.equal(await p.evaluate(()=>location.hash),'#/cloze');
  await p.evaluate(()=>{location.hash='#/study';});await p.waitForSelector('#v2Screen[data-route="study"] .v2-study-card');
  // Write the Word: the sentence with the blank and its translation, a field (not four words to choose from), a check button
  assert.match(await p.locator('.v2-study-card',{hasText:'Kelimeyi Yaz'}).textContent(),/\d+ kelimenin cümlesinden 10 soru, boşluğa yaz/);
  await p.locator('.v2-study-card',{hasText:'Kelimeyi Yaz'}).click();await p.waitForSelector('#v2QuizHost #writeInput');
  assert.deepEqual(await p.evaluate(()=>[location.hash,document.querySelector('.v2-study-bar h1').textContent,quizSession.mode,quizSession.questions.length,document.activeElement.id]),['#/write','Kelimeyi Yaz','write',10,'writeInput']);
  const ask=()=>p.evaluate(()=>{const q=quizSession.questions[quizSession.index],sentence=document.querySelector('#v2QuizHost .quiz-word-v91').textContent;return {found:q.cloze.found,word:q.word,sentence,hint:document.querySelector('#v2QuizHost .quiz-cloze-hint')?.textContent||'',options:document.querySelectorAll('#v2QuizHost .quiz-option').length,lang:document.getElementById('writeInput').lang,check:!!document.querySelector('#v2QuizHost .write-check'),next:!!document.getElementById('writeNext')};});
  const first=await ask();
  assert.deepEqual([first.sentence.includes('_____'),first.hint.length>0,first.options,first.lang,first.check,first.next],[true,true,0,'fr',true,false]);
  // nothing typed: nothing is checked
  await p.locator('#v2QuizHost .write-check').click();
  assert.deepEqual(await p.evaluate(()=>[quizSession.answered,quizSession.score,document.activeElement.id]),[false,0,'writeInput']);
  // a wrong word: it says so, shows the right one, the field is locked and an arrow (not the check button) goes on
  await p.locator('#writeInput').fill('zzz');await p.locator('#writeInput').press('Enter');
  assert.deepEqual(await p.evaluate(()=>[document.querySelector('.write-result').className,document.querySelector('.write-result strong').textContent,document.querySelector('.write-answer').textContent,document.getElementById('writeInput').disabled,!!document.querySelector('#v2QuizHost .write-check'),document.activeElement.id,document.getElementById('writeNext').getAttribute('aria-label'),quizSession.wrongWords.length]),['write-result wrong','yanlış',first.found,true,false,'writeNext','Sonraki kelime',1]);
  await p.locator('#writeNext').click();
  assert.deepEqual(await p.evaluate(()=>[quizSession.index,document.getElementById('writeInput').value,document.getElementById('writeInput').disabled,document.activeElement.id]),[1,'',false,'writeInput']);
  // the others rightly, each written in capitals and without the marks of its letters: still right, and the right spelling is shown
  let accented=0;
  for(let question=1;question<10;question++){
   const now=await ask(),typed=now.found.normalize('NFD').replace(/\p{M}/gu,'').toUpperCase();
   if(typed!==now.found.toUpperCase())accented++;
   await p.locator('#writeInput').fill(typed);await p.locator('#writeInput').press('Enter');
   assert.deepEqual(await p.evaluate(()=>[document.querySelector('.write-result').className,document.querySelector('.write-answer').textContent]),['write-result correct',now.found],'question '+question+': '+typed);
   await p.locator('#writeNext').click();
  }
  await p.waitForSelector('#v2QuizHost .quiz-result-card');
  assert.deepEqual(await p.evaluate(()=>[document.getElementById('v2QuizCount').textContent,quizSession.score,quizSession.wrongWords.length]),['Tamamlandı',9,1]);
  // a word with a mark on a letter, written without it, is right; the right spelling is shown
  await p.locator('#v2QuizHost .quiz-restart-btn').click();await p.waitForSelector('#writeInput');
  await p.evaluate(()=>{const q=quizSession.questions[0];quizSession.questions[0]={...q,cloze:{text:'Mon _____ travaille.',found:'père',translation:'Babam çalışıyor.'}};renderQuizQuestion();});
  await p.locator('#writeInput').fill('PERE');await p.locator('#writeInput').press('Enter');
  assert.deepEqual(await p.evaluate(()=>[document.querySelector('.write-result').className,document.querySelector('.write-result').textContent,quizSession.score]),['write-result correct','doğru · Doğrusu: père',1]);
  // a different letter is not the same word
  await p.evaluate(()=>{quizSession.index=1;quizSession.answered=false;const q=quizSession.questions[1];quizSession.questions[1]={...q,cloze:{text:'Mon _____ travaille.',found:'père',translation:'Babam çalışıyor.'}};renderQuizQuestion();});
  await p.locator('#writeInput').fill('pare');await p.locator('#writeInput').press('Enter');
  assert.equal(await p.evaluate(()=>document.querySelector('.write-result').className),'write-result wrong');
  // it is recorded as a test of its own kind, and counted: the first one finished (the one above was not)
  const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')));
  assert.deepEqual([saved.testsTaken,saved.quizzes.at(-1).mode,saved.quizzes.at(-1).score,saved.modes],[1,'write',9,{active:0,recall:0,cloze:0,match:0,write:1}]);
  // the Study page: its number, the line of tests names it, and the links no longer offer it
  await p.evaluate(()=>{location.hash='#/study';});await p.waitForSelector('#v2Screen[data-route="study"] .v2-study-card-test');
  assert.deepEqual(await p.evaluate(()=>[[...document.querySelectorAll('.v2-study-count')].map(node=>node.textContent).join(),document.querySelector('.v2-study-card-test[data-v2-focus="write"] .v2-study-count').title,!!document.querySelector('#v2Screen .v2-donut'),[...document.querySelectorAll('.v2-suggest .v2-link')].map(node=>node.textContent),document.querySelector('.v2-testlist li .v2-muted').textContent]),['0,0,0,0,1','1 test',false,['Test','Boşluk Doldurma'],'Yaz']);
  // the example sentences of the word under the Flip card, in small type, on both sides; not their meaning, not their pronunciation
  await p.evaluate(()=>{location.hash='#/flip';});await p.waitForSelector('#flipOverlay.open [data-flip-face="front"]');
  const shown=await p.evaluate(()=>{
   const card=flipSession.cards[flipSession.index],data=VocVocData.getWordByText(card.word),faces=[...document.querySelectorAll('#flipOverlay .flip-panel')];
   const extra=(data.examples||[]).flatMap(example=>[example.translation,example.tr,example.phonetic].filter(Boolean));
   return {sentences:(data.examples||[]).slice(0,2).map(example=>example.text),faces:faces.map(face=>{const box=face.querySelector('.flip-examples');return {texts:[...box.querySelectorAll('p')].map(node=>node.textContent),lang:box.lang,size:parseFloat(getComputedStyle(box).fontSize),inside:box.getBoundingClientRect().bottom<=face.getBoundingClientRect().bottom+0.5,leaked:extra.some(text=>box.textContent.includes(text))};})};
  });
  assert(shown.sentences.length>0&&shown.faces.length===2,'the word has example sentences');
  for(const face of shown.faces)assert.deepEqual([face.texts,face.lang,face.size<=13,face.inside,face.leaked],[shown.sentences,'fr',true,true,false]);
  // the next card has its own sentences
  await p.locator('[data-flip-face="front"] [data-flip-nav="1"]').click();await pause(900);
  assert.deepEqual(await p.evaluate(()=>{const card=flipSession.cards[flipSession.index],data=VocVocData.getWordByText(card.word);return [[...document.querySelectorAll('#flipOverlay [data-flip-face="front"] .flip-examples p')].map(node=>node.textContent).join('|'),(data.examples||[]).slice(0,2).map(example=>example.text).join('|')];}).then(pair=>pair[0]===pair[1]),true);
  await c.close();
  record('Write the Word: the sentence with a blank, a field and a check button, a letter without its mark is accepted, the right spelling is shown, an arrow goes on, recorded as a test of its own kind; the Study page: five tests with the number taken of each kind on their right, the two ways used least as links; Flip: the example sentences under the card, small, on both sides, without meaning or pronunciation');
 }
 // ===== New interface: Statistics: the ring of tests by kind, the line of memorized words =====
 {
  const record0=JSON.stringify({v:1,seeded:true,testsTaken:12,flips:0,watches:0,modes:{active:6,recall:3,cloze:2,match:1,write:0},quizzes:[],badges:{}});
  const open=async(activity,colorScheme)=>{
   const c=await browser.newContext({viewport:{width:390,height:844},colorScheme}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
   await c.addInitScript(([record,keep])=>{localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'}));localStorage.setItem('VOCVOC_SIM_PLAN','premium');if(keep&&!localStorage.getItem('VOCVOC_ACTIVITY_V1'))localStorage.setItem('VOCVOC_ACTIVITY_V1',record);},[record0,activity]);
   await p.goto(url+'?ui=v2#/stats');await ready(p);await p.waitForSelector('#v2Screen[data-route="stats"] .v2-curve');
   return {c,p};
  };
  for(const colorScheme of ['light','dark']){
   const {c,p}=await open(true,colorScheme);
   // the ring: one arc for each kind that was taken, as long as its share (a 2 px gap between arcs), the total in the middle, every number and share in the legend
   const ring=await p.evaluate(()=>{
    const mix=document.querySelector('.v2-mix'),svg=mix.querySelector('svg.v2-donut'),arcs=[...svg.querySelectorAll('.v2-donut-arc')];
    return {heading:mix.parentElement.querySelector('h2').textContent,total:svg.querySelector('.v2-donut-total').textContent,label:svg.getAttribute('aria-label'),arcs:arcs.map(arc=>[arc.style.stroke,parseFloat(arc.getAttribute('stroke-dasharray')),arc.querySelector('title')?.textContent||null]),legend:[...mix.querySelectorAll('.v2-mix-legend li')].map(li=>[li.querySelector('.v2-mix-name').textContent,li.querySelector('strong').textContent,li.querySelector('.v2-mix-share').textContent,getComputedStyle(li.querySelector('.v2-dot')).backgroundColor])};
   });
   assert.deepEqual([ring.heading,ring.total,ring.arcs.length,ring.arcs.slice(1).map(arc=>arc[2])],['Test dağılımı','12',5,['Test: 6 (50%)','Hatırla: 3 (25%)','Boşluk Doldurma: 2 (17%)','Eşleştirme: 1 (8%)']]);
   assert.deepEqual(ring.legend.map(row=>row.slice(0,3)),[['Test','6','50%'],['Hatırla','3','25%'],['Boşluk Doldurma','2','17%'],['Eşleştirme','1','8%'],['Kelimeyi Yaz','0','0%']]);
   assert.equal(new Set(ring.legend.map(row=>row[3])).size,5,'five colours');
   assert.match(ring.label,/Test 6, Hatırla 3, Boşluk Doldurma 2, Eşleştirme 1, Kelimeyi Yaz 0/);
   const circumference=2*Math.PI*46;
   assert(Math.abs(ring.arcs[1][1]-(circumference/2-2))<0.6&&ring.arcs.slice(1).every(arc=>arc[1]<circumference),'an arc is as long as its share, less the gap: '+JSON.stringify(ring.arcs.map(arc=>arc[1])));
   // the line of memorized words is thicker and its colour changes along it
   const line=await p.evaluate(()=>{const polyline=document.querySelector('.v2-curve polyline'),stops=[...document.querySelectorAll('#v2CurveGradient stop')].map(stop=>getComputedStyle(stop).stopColor);return {width:parseFloat(getComputedStyle(polyline).strokeWidth),stroke:getComputedStyle(polyline).stroke,units:document.getElementById('v2CurveGradient').getAttribute('gradientUnits'),stops};});
   assert.deepEqual([line.width>=3,/url\(/.test(line.stroke),line.units,line.stops.length,line.stops[0]!==line.stops[1]],[true,true,'userSpaceOnUse',2,true],`${colorScheme}: ${JSON.stringify(line)}`);
   await c.close();
  }
  {
   // no test yet: the card says so instead of showing an empty ring
   const {c,p}=await open(false,'light');
   assert.deepEqual(await p.evaluate(()=>{const card=document.querySelector('.v2-mix')?.parentElement||[...document.querySelectorAll('#v2Screen h2')].find(node=>node.textContent==='Test dağılımı').parentElement;return [card.querySelector('h2').textContent,!!card.querySelector('svg'),card.querySelector('p')?.textContent];}),['Test dağılımı',false,'Henüz tamamlanmış test yok. Bir test bitirince sonuçların burada görünür.']);
   await c.close();
  }
  record('Statistics: a ring of the tests taken of each kind (an arc as long as its share, a legend with every number, the total in the middle, five colours), a note when there is no test yet; the line of memorized words is thicker and its colour changes along it, in light and dark');
 }
 // ===== New interface: the Matching test =====
 {
  const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  await c.addInitScript(()=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'})));
  await p.goto(url+'?ui=v2');await ready(p);await p.waitForSelector('#v2Screen[data-route="today"] .v2-pack-text');
  const studyOf=word=>p.evaluate(w=>VocVocData.getWordByText(w)?.study||{},word);
  // not enough active words: the page says how many there are, and nothing starts
  await p.evaluate(()=>{location.hash='#/match';});await p.waitForSelector('#v2Screen[data-route="match"] .v2-card');
  assert.match(await p.locator('#v2Screen').textContent(),/Eşleştirme için en az 10 aktif kelime gerekir\. Şu an \d+ var\./);
  assert.equal(await p.evaluate(()=>!!quizSession),false);
  // twelve more words; two of them share a meaning (they must never be in one round, or the pairs could not be told apart)
  await p.evaluate(()=>VocVocData.addWordBatch([...Array.from({length:12},(_,i)=>({word:'ma'+String(i).padStart(2,'0'),meaning:'anlam '+i})),{word:'twin1',meaning:'ortak'},{word:'twin2',meaning:'ortak'}]));
  // a memorized word is not asked
  await p.evaluate(()=>markMemorized('ma11'));await p.waitForFunction(()=>VocVocData.getWordProgress('ma11').status==='memorized');
  assert.equal(await p.evaluate(()=>getMatchPool().some(entry=>entry.word==='ma11')),false);
  // the Study page offers it between Fill in the blank and Flip
  await p.evaluate(()=>{location.hash='#/study';});await p.waitForSelector('#v2Screen[data-route="study"] .v2-study-card');
  assert.deepEqual(await p.locator('.v2-study-title').allTextContents(),['Test','Hatırla','Boşluk Doldurma','Eşleştirme','Kelimeyi Yaz','Flip','İzleme/Dinleme Listesi']);
  assert.match(await p.locator('.v2-study-card',{hasText:'Eşleştirme'}).textContent(),/\d+ aktif kelimeyle 10 tur, her turda 4 eşleme/);
  await p.locator('.v2-study-card',{hasText:'Eşleştirme'}).click();await p.waitForSelector('#v2QuizHost .match-item');
  assert.deepEqual(await p.evaluate(()=>[location.hash,document.querySelector('.v2-study-bar h1').textContent,document.querySelector('.v2-appbar')&&getComputedStyle(document.querySelector('.v2-appbar')).display,quizSession.mode,quizSession.questions.length,document.getElementById('v2QuizCount').textContent]),['#/match','Eşleştirme','none','match',10,'Soru 1/10']);
  // ten rounds of four pairs: four different words and four different meanings in each
  const shape=await p.evaluate(()=>quizSession.questions.map(round=>({pairs:round.pairs.length,words:new Set(round.pairs.map(pair=>pair.word.toLowerCase())).size,meanings:new Set(round.pairs.map(pair=>pair.meaning.toLowerCase())).size,left:[...round.left].sort().join(),right:[...round.right].sort().join()})));
  assert.deepEqual(shape.map(round=>[round.pairs,round.words,round.meanings,round.left,round.right]),Array.from({length:10},()=>[4,4,4,'0,1,2,3','0,1,2,3']));
  assert.equal(await p.evaluate(()=>quizSession.questions.some(round=>round.pairs.some(pair=>pair.word==='ma11'))),false);
  // the board: the prompt, the words on one side and their meanings on the other, all visible without scrolling on a phone
  assert.equal(await p.locator('#v2QuizHost .quiz-word-v91').textContent(),'Kelimeleri anlamlarıyla eşleştir');
  assert.deepEqual(await p.evaluate(()=>[document.querySelectorAll('#v2QuizHost .match-word').length,document.querySelectorAll('#v2QuizHost .match-meaning').length,document.querySelector('#v2QuizHost .quiz-count-v91').textContent]),[4,4,'Eşleştirme 1/10']);
  const fits=await p.evaluate(()=>[...document.querySelectorAll('#v2QuizHost .match-item')].every(node=>{const box=node.getBoundingClientRect();return box.left>=0&&box.right<=innerWidth&&box.bottom<=innerHeight&&box.height>=44;}));
  assert.equal(fits,true,'every tile is on the screen and at least 44px high');
  // the tiles of a round are all as high as each other (the word next to its row-mate, the rows alike); a long meaning makes them higher, twice as high at most, and scrolls inside its tile without a scrollbar
  const heights=()=>p.evaluate(()=>[...document.querySelectorAll('#v2QuizHost .match-item')].map(node=>Math.round(node.getBoundingClientRect().height)));
  const usual=await heights();assert.equal(new Set(usual).size,1,'equal tiles: '+usual);assert(usual[0]>=56&&usual[0]<=112,'the height of a round: '+usual[0]);
  await p.evaluate(()=>{quizSession.questions[0].pairs[1].meaning='Bu çok uzun bir anlam metnidir: birkaç satıra yayılır ve iki katı yüksekliği aşarsa kendi içinde kaydırılır, kaydırma çubuğu görünmez. Daha da uzatalım ki taşsın: bir iki üç dört beş altı yedi sekiz dokuz on on bir on iki on üç.';renderQuizQuestion();});
  const tall=await heights();assert.equal(new Set(tall).size,1,'still equal tiles: '+tall);assert.equal(tall[0],112,'twice the usual height (56) at most: '+tall);
  assert.deepEqual(await p.evaluate(()=>{const node=document.querySelector('#v2QuizHost .match-meaning[data-match-index="1"]');const scrolls=node.scrollHeight>node.clientHeight;node.scrollTop=24;return [scrolls,node.scrollTop>0,getComputedStyle(node).scrollbarWidth,node.offsetWidth-node.clientWidth<=2,getComputedStyle(node).overflowY];}),[true,true,'none',true,'auto']);
  const tile=(side,index)=>p.locator(`#v2QuizHost .match-item[data-match-side="${side}"][data-match-index="${index}"]`);
  const pair=(index)=>tile('word',index).click().then(()=>tile('meaning',index).click());
  // round 1: a wrong try first (a word with another word's meaning): both tiles flash, both words are listed as wrong, nothing is paired; a tap on the picked tile lets it go
  const firstRound=await p.evaluate(()=>quizSession.questions[0].pairs.map(item=>item.word));
  await tile('word',0).click();assert.equal(await tile('word',0).getAttribute('aria-pressed'),'true');
  await tile('word',0).click();assert.equal(await tile('word',0).getAttribute('aria-pressed'),'false');
  await tile('word',0).click();await tile('meaning',1).click();
  assert.deepEqual(await p.evaluate(()=>[document.querySelectorAll('#v2QuizHost .match-item.wrong').length,document.querySelectorAll('#v2QuizHost .match-item.matched').length,quizSession.wrongWords.length,document.querySelectorAll('#v2QuizHost .quiz-wrong-badge').length]),[2,0,2,2]);
  await p.waitForFunction(()=>!document.querySelector('#v2QuizHost .match-item.wrong'));
  // the right pairs stay together (each pair its own colour, no longer pressable); the 2 words of the wrong try earn no point, the other 2 do
  await pair(0);await pair(1);
  assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('#v2QuizHost .match-item.matched')].map(node=>[node.disabled,node.dataset.tone]).sort().join('|')),'true,0|true,0|true,1|true,1');
  await pair(2);await pair(3);
  await p.waitForFunction(()=>quizSession.index===1);                                          // a round that is complete moves on by itself
  assert.equal(await p.evaluate(()=>quizSession.score),0);                                     // round 1 had a wrong try: no score for it
  await p.waitForFunction(words=>VocVocData.getWordByText(words[2]).study?.match===true&&VocVocData.getWordByText(words[3]).study?.match===true,firstRound);
  assert.deepEqual([await studyOf(firstRound[0]),await studyOf(firstRound[1])].map(study=>study.match),[undefined,undefined]);
  assert.equal(await p.evaluate(words=>VocVocData.studyScore(VocVocData.getWordByText(words[2])),firstRound)>=2,true);    // a right pair is worth 2
  assert.equal(await p.locator('#v2QuizCount').textContent(),'Soru 2/10');
  // round 2 with the keyboard: Tab reaches the tiles, Enter picks one and the focus stays on it; the pair is made with two Enters
  await tile('word',0).focus();await p.keyboard.press('Enter');
  assert.deepEqual(await p.evaluate(()=>[document.activeElement.dataset.matchSide,document.activeElement.dataset.matchIndex,document.activeElement.getAttribute('aria-pressed')]),['word','0','true']);
  await tile('meaning',0).focus();await p.keyboard.press('Enter');
  assert.equal(await tile('word',0).isDisabled(),true);
  assert.equal(await p.evaluate(()=>document.activeElement.classList.contains('match-item')&&!document.activeElement.disabled),true);   // the focus moved to a tile that can still be used
  await pair(1);await pair(2);await pair(3);await p.waitForFunction(()=>quizSession.index===2);
  assert.equal(await p.evaluate(()=>quizSession.score),1);
  // the other eight rounds, all right (through the test's own answer function)
  for(let round=2;round<10;round++){
   await p.evaluate(()=>{for(let index=0;index<4;index++){pickMatch('word',index);pickMatch('meaning',index);}});
   await p.waitForFunction(count=>quizSession.index>count,round);
  }
  await p.waitForSelector('#v2QuizHost .quiz-result-card');
  assert.deepEqual(await p.evaluate(()=>[document.getElementById('v2QuizCount').textContent,quizSession.score,quizSession.wrongWords.length,document.querySelectorAll('#v2QuizHost .quiz-wrong-badge').length]),['Tamamlandı',9,2,2]);
  // every word of rounds 2 to 10 was paired right without a wrong try: each earned its point; the two words of the wrong try are listed under the result
  const later=await p.evaluate(()=>[...new Set(quizSession.questions.slice(1).flatMap(round=>round.pairs.map(item=>item.word)))].map(word=>[word,VocVocData.getWordByText(word).study?.match===true]));
  assert.equal(later.length>=6,true);assert.deepEqual(later.filter(([,earned])=>!earned),[]);
  assert.deepEqual((await p.locator('#v2QuizHost .quiz-wrong-badge').allTextContents()).sort(),[firstRound[0],firstRound[1]].sort());
  // it is recorded as a Matching test of its own kind
  const saved=await p.evaluate(()=>JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')));
  assert.deepEqual([saved.testsTaken,saved.quizzes.at(-1).mode,saved.quizzes.at(-1).score,saved.quizzes.at(-1).total,saved.quizzes.at(-1).wrong.length,saved.badges.recall8],[1,'match',9,10,2,undefined]);
  // the points are in the backup
  const exported=await p.evaluate(()=>VocVocData.export());
  assert.equal(Object.values(exported.words).filter(word=>word.study?.match===true).length>=6,true);
  // "new test" starts another one of the same kind; the list on the Study page names it
  await p.locator('#v2QuizHost .quiz-restart-btn').click();await p.waitForSelector('#v2QuizHost .match-item');
  assert.deepEqual(await p.evaluate(()=>[quizSession.mode,quizSession.index,quizSession.questions.length]),['match',0,10]);
  await p.evaluate(()=>{location.hash='#/study';});await p.waitForSelector('.v2-testlist li');
  assert.deepEqual(await p.locator('.v2-testlist li').first().evaluate(item=>[item.querySelector('.v2-muted').textContent,item.querySelector('strong').textContent,item.querySelector('.v2-bullet').className]),['Eşleştirme','9/10','v2-bullet v2-bullet-great']);
  await c.close();
  record('Matching: ten rounds of four words and their four meanings (no shared meaning in a round), a wrong try flashes and is listed, a right pair stays together, a pair made without a wrong try earns its word a point, mouse and keyboard, recorded as a test of its own kind; too few words say so; it sits between Fill in the blank and Flip');
 }
 // ===== Settings: a panel for each setting (its name at the left, its choice or button at the right), saved at once, no Save button, no line of text under the title =====
 {
  const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);await ready(p);
  await p.evaluate(()=>openModal());await p.waitForFunction(()=>getComputedStyle(document.getElementById('modalOverlay')).display==='flex');
  assert.deepEqual(await p.evaluate(()=>[document.getElementById('settingsSubtitle'),document.getElementById('settingsSaveBtn'),document.querySelector('.settings-panel-footer')]),[null,null,null]);
  assert.equal(await p.locator('#settingsTitle').textContent(),'Ayarlar');
  const rows=await p.evaluate(()=>[...document.querySelectorAll('#modalOverlay .settings-panel-body > .settings-row')].map(row=>{const style=getComputedStyle(row),box=row.getBoundingClientRect(),title=row.tagName==='DETAILS'?row.querySelector('summary'):row.querySelector('label'),label=title.getBoundingClientRect(),control=(row.tagName==='DETAILS'?row.querySelector('summary'):row.querySelector('.ui-dropdown,.ui-combo,.ui-button')).getBoundingClientRect();return {name:title.textContent.trim(),panel:parseFloat(style.borderTopWidth)>0&&parseFloat(style.borderTopLeftRadius)>0,labelLeft:label.left<control.left||row.tagName==='DETAILS',controlRight:Math.round(box.right-control.right)<=14,sameLine:Math.abs((label.top+label.height/2)-(control.top+control.height/2))<=4||row.tagName==='DETAILS'};}));
  assert.deepEqual(rows.map(row=>row.name),['Uygulama dili','Orijinal dil','Öğrenilen dil','Kelime zorluk derecesi','Günlük kelime limiti','Yazı boyutu','Tema','Yapay zekâ anahtarı','Veri yedeği (JSON)','Arşivi göster','İlerlemeyi Sıfırla']);
  assert.deepEqual(rows.filter(row=>!(row.panel&&row.labelLeft&&row.controlRight&&row.sameLine)),[],'every setting is a panel: '+JSON.stringify(rows));
  assert.deepEqual(await p.evaluate(()=>['archiveShowBtn','resetProgressBtn'].map(id=>{const button=document.getElementById(id);return [button.textContent.trim(),button.getAttribute('aria-label'),button.closest('.settings-row').contains(button)];})),[['Aç','Arşivi göster',true],['Sıfırla','İlerlemeyi Sıfırla',true]]);
  // each change is saved when it is made: the difficulty, the theme, the text size, a limit from the list, a limit that is typed (when the field is left), a typed limit that is still in the field when the dialog closes
  const pickOption=async(id,value)=>{await p.locator('#'+id+' .ui-dropdown-trigger').click();await p.locator('#'+id+' .ui-dropdown-option[data-value="'+value+'"]').click();};
  const saved=()=>p.evaluate(()=>{const settings=VocVocData.getSettings();return [settings.difficulty,settings.theme,settings.fontSize,String(settings.dailyLimit)];});
  await pickOption('difficultyDropdown','B2');await p.waitForFunction(()=>VocVocData.getSettings().difficulty==='B2');
  await pickOption('themeDropdown','dark');await p.waitForFunction(()=>VocVocData.getSettings().theme==='dark');
  assert.equal(await p.evaluate(()=>document.documentElement.getAttribute('data-theme')),'dark');
  await pickOption('fontSizeDropdown','large');await p.waitForFunction(()=>VocVocData.getSettings().fontSize==='large');
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.fontSize),'large');
  await p.locator('#dailyLimitCombo .daily-limit-toggle').click();await p.locator('#dailyLimitCombo .ui-dropdown-option[data-value="20"]').click();await p.waitForFunction(()=>String(VocVocData.getSettings().dailyLimit)==='20');
  await p.locator('#dailyLimitInput').fill('15');await p.locator('#dailyLimitInput').press('Tab');await p.waitForFunction(()=>String(VocVocData.getSettings().dailyLimit)==='15');
  await p.locator('#dailyLimitInput').fill('12');await p.locator('#modalOverlay .settings-close').click();
  await p.waitForFunction(()=>String(VocVocData.getSettings().dailyLimit)==='12');
  assert.deepEqual(await saved(),['B2','dark','large','12']);
  assert.equal(await p.evaluate(()=>getComputedStyle(document.getElementById('modalOverlay')).display),'none');
  // what was saved is there after a reload; the free limit still holds (a typed 75 becomes 20 and says why)
  await p.evaluate(()=>VocVocData.flush());await p.reload();await ready(p);
  assert.deepEqual(await saved(),['B2','dark','large','12']);
  await p.evaluate(()=>openModal());await p.locator('#dailyLimitInput').fill('75');await p.locator('#dailyLimitInput').press('Enter');
  await p.waitForFunction(()=>String(VocVocData.getSettings().dailyLimit)==='20');
  assert.equal(await p.inputValue('#dailyLimitInput'),'20');
  // the backup row is a panel that opens
  await p.locator('#backupControls summary').click();assert.equal(await p.locator('#exportDataBtn').isVisible(),true);
  await c.close();
 }
 record('Settings: a panel for each setting (name at the left, choice or button at the right, also Show archive and Reset progress), no subtitle and no Save button, every change saved at once (difficulty, theme, text size, a limit from the list or typed), a typed limit is kept when the dialog is closed, the free limit still holds');
 // ===== Words page: three lists (Today, Yesterday, Earlier) each under a label; in each list more points first, the same points in the order they were pulled =====
 {
  context=await browser.newContext({viewport:{width:390,height:844}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await context.addInitScript(()=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Test',email:'test@example.com'})));          // signed in as a guest: the new interface has its menu
  await page.goto(url+'?ui=v2');await ready();
  await page.evaluate(()=>VocVocData.updateSettings({appLanguage:'en'}));await page.reload();await ready();
  await page.evaluate(()=>VocVocData.addWordBatch(Array.from({length:11},(_,i)=>'w'+(i+1)).map(word=>({word,meaning:'anlam '+word}))));
  // w1, w2 and w6 were pulled today (0, 2 and 5 points); w3 and w4 yesterday at noon (5 and 1), w7 an hour after them (1), w9 and w10 together at 2 pm (1 and 1);
  // w5, w8 and w11 earlier (0, 0 and 3), w8 before w5 although it was stored after it
  await page.evaluate(async()=>{
   const backup=await VocVocData.export(),at=(daysAgo,hour)=>{const d=new Date();d.setDate(d.getDate()-daysAgo);d.setHours(hour,0,0,0);return d.toISOString();},now=new Date().toISOString();
   const plan={w1:[now,[]],w2:[now,['opened','heard']],w6:[now,['picked','opened','heard','explored','read']],
    w3:[at(1,12),['picked','opened','heard','explored','read']],w4:[at(1,12),['opened']],w7:[at(1,13),['opened']],w9:[at(1,14),['opened']],w10:[at(1,14),['opened']],
    w5:[at(3,12),[]],w8:[at(4,12),[]],w11:[at(5,12),['picked','opened','heard']]};
   for(const record of Object.values(backup.words)){const entry=plan[record.word];if(!entry)continue;const [stamp,keys]=entry;backup.progress[record.id].firstSeenAt=stamp;if(keys.length)record.study=Object.fromEntries(keys.map(key=>[key,true]));}
   await VocVocData.import(backup);renderHistory();renderAllLocal();
  });
  const order=()=>page.evaluate(()=>[...document.querySelectorAll('#contentArea .main-word-card .word-title')].map(node=>node.textContent.trim()).filter(word=>/^w\d+$/.test(word)));
  // the labels and the words under each of them, in the order of the page
  const lists=()=>page.evaluate(()=>{const out=[];for(const child of document.querySelectorAll('#contentArea > *')){const node=child.classList.contains('card-group-row')?child.firstElementChild:child;   // the first heading shares its row with the All words link
   if(node.classList.contains('card-group-label'))out.push({group:node.dataset.cardGroup,label:node.textContent.trim(),role:node.getAttribute('role'),words:[]});
   else{const title=node.querySelector('.word-title');if(title&&out.length)out[out.length-1].words.push(title.textContent.trim());}}
   return out;});
  const all=['w6','w2','w1','w3','w4','w7','w9','w10','w11','w8','w5'];
  assert.deepEqual(await order(),all);
  let groups=await lists();
  assert.deepEqual(groups.map(g=>g.group),['groupToday','groupYesterday','groupEarlier']);
  assert.deepEqual(groups.map(g=>g.label),['Today','Yesterday','Earlier']);
  assert.equal(groups.every(g=>g.role==='heading'),true);
  const only=g=>g.words.filter(word=>/^w\d+$/.test(word));
  assert.deepEqual(only(groups[0]),['w6','w2','w1']);                                           // 5 points, 2 points, then 0 points
  assert.deepEqual(only(groups[1]),['w3','w4','w7','w9','w10']);                               // 5 points, then the 1 point words as they were pulled (w9 and w10 at the same time: as stored)
  assert.deepEqual(only(groups[2]),['w11','w8','w5']);                                          // 3 points, then 0 points: w8 was pulled before w5
  // the starters were pulled before w1 on the same day with no points: they are in the first list, above w1
  assert.deepEqual(groups[0].words.filter(word=>!/^w\d+$/.test(word)),['Bonjour','Merci','Je']);
  assert.equal(groups[0].words.indexOf('Je')<groups[0].words.indexOf('w1'),true);
  // a point earned while the cards are on the screen does not move them; the next time they are drawn the order follows the points (w5 now has 2)
  await page.evaluate(async()=>{await VocVocData.markStudy('w5','heard');await VocVocData.markStudy('w5','read');});
  await page.waitForFunction(()=>VocVocData.getWordByText('w5').study?.read===true);
  assert.deepEqual(await order(),all);
  await goTo(page,'Today');assert.deepEqual(await order(),all);                                   // on another page the cards are as they were
  await goTo(page,'Words');                                                                         // entering the Words page draws the cards again
  assert.deepEqual(await order(),['w6','w2','w1','w3','w4','w7','w9','w10','w11','w5','w8']);
  // a memorized word is not listed, the order of the others stays
  await page.evaluate(()=>markMemorized('w6'));await page.waitForFunction(()=>VocVocData.getWordProgress('w6').status==='memorized');
  await page.evaluate(()=>renderAllLocal());
  assert.deepEqual(await order(),['w2','w1','w3','w4','w7','w9','w10','w11','w5','w8']);
  // a list with no card has no label: when every word of today is memorized the first label is Yesterday
  groups=await lists();assert.deepEqual(groups.map(g=>g.group),['groupToday','groupYesterday','groupEarlier']);
  await page.evaluate(async()=>{for(const word of ['w2','w1','Bonjour','Merci','Je'])await markMemorized(word);});
  await page.waitForFunction(()=>VocVocData.getWordProgress('Je').status==='memorized'&&VocVocData.getWordProgress('w1').status==='memorized');
  await page.evaluate(()=>renderAllLocal());
  groups=await lists();assert.deepEqual(groups.map(g=>g.group),['groupYesterday','groupEarlier']);
  // the labels follow the language of the app
  await page.evaluate(()=>VocVocData.updateSettings({appLanguage:'tr'}));await page.reload();await ready();
  assert.deepEqual((await lists()).map(g=>g.label),['Dün','Öncekiler']);
  await context.close();
 }
  record('Words page: the cards are in three lists (Today, Yesterday, Earlier) each under a label, in each list more points first and the same points in the order they were pulled (the order is worked out when the cards are drawn)');
 // ===== Six levels in Settings (A1 A2 B1 B2 C1 C2), and the setting of older versions =====
 {
  const c=await browser.newContext({viewport:{width:1000,height:850}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);await ready(p);
  // a profile saved before the six levels says "B1-B2": it is read as B1 (the first level of the group)
  await p.evaluate(()=>VocVocData.updateSettings({difficulty:'B1-B2'}));await p.reload();await ready(p);                   // the dialog is filled from the saved settings when the page starts
  await p.evaluate(()=>openModal());await p.waitForFunction(()=>getComputedStyle(document.getElementById('modalOverlay')).display==='flex');
  assert.equal(await p.evaluate(()=>document.getElementById('difficultySelect').value),'B1');
  assert.equal((await p.locator('#difficultyDropdown .ui-dropdown-label').textContent()).trim(),'B1 · Orta');
  assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('#difficultyDropdown .ui-dropdown-option')].map(option=>[option.dataset.value,option.textContent.trim()])),
   [['A1','A1 · Başlangıç'],['A2','A2 · Temel'],['B1','B1 · Orta'],['B2','B2 · Orta üstü'],['C1','C1 · İleri'],['C2','C2 · Uzman']]);
  // choosing one of the six in the dialog and saving keeps exactly that level
  await p.locator('#difficultyDropdown .ui-dropdown-trigger').click();await p.locator('#difficultyDropdown .ui-dropdown-option[data-value="B2"]').click();
  await p.evaluate(()=>saveSettings());await p.waitForFunction(()=>VocVocData.getSettings().difficulty==='B2');
  // the names follow the interface language
  await p.evaluate(()=>changeAppLanguage('en'));await p.evaluate(()=>openModal());await p.waitForFunction(()=>getComputedStyle(document.getElementById('modalOverlay')).display==='flex');
  assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('#difficultyDropdown .ui-dropdown-option')].map(option=>option.textContent.trim())),['A1 · Beginner','A2 · Elementary','B1 · Intermediate','B2 · Upper intermediate','C1 · Advanced','C2 · Proficient']);
  // the words come from the chosen level only: B2 words, not B1 ones
  await p.evaluate(()=>closeModal());
  const words=await p.evaluate(async()=>{await VocVocData.updateSettings({dailyLimit:'unlimited'});VocVocPlan.set('premium');const found=await VocVocWordbase.next(5);return found.map(entry=>entry.word);});
  const b2=JSON.parse(fs.readFileSync(path.join(root,'packs','fr-tr','order.json'),'utf8')).chunks.filter(chunk=>chunk.level==='B2').flatMap(chunk=>chunk.words);
  assert.deepEqual(words,b2.slice(0,5));
  await c.close();
 }
 record('levels: Settings offers A1, A2, B1, B2, C1 and C2 with names in the interface language; an older "B1-B2" setting is read as B1; the words come from the level that was chosen');
 // ===== New badges: the first 10 points, the first Recall and Matching test, more than 10 / 30 / 50 Flip cards, a badge for each level passed; gradients that end in purple =====
 {
  const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  await c.addInitScript(()=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'})));
  await p.goto(url+'?ui=v2');await ready(p);await p.waitForSelector('#v2Screen[data-route="today"] .v2-pack-text');
  const activity=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')||'{}'));
  const badgeList=()=>p.evaluate(()=>VocVocStats.compute({words:[],quizzes:[],today:'2026-10-17'}).badges.length);
  assert.equal(await badgeList(),26);
  // the first look only records what is already true (no fanfare); then a Flip card turned over counts, every time
  const evaluate=()=>p.evaluate(()=>window.dispatchEvent(new Event('vocvoc-storage-committed')));   // the page looks at the badges after every change of the data
  await evaluate();
  await p.evaluate(()=>startFlip());await p.waitForSelector('#flipOverlay.open #flipCard');
  for(let turn=1;turn<=3;turn++){await p.evaluate(()=>toggleFlip());await p.waitForFunction(count=>JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')||'{}').flips===count,turn);await p.evaluate(()=>toggleFlip());}   // front -> back counts, back -> front does not
  assert.equal((await activity()).flips,3);
  // 11 flips: "more than 10" is earned (and announced), 10 are not enough
  await p.evaluate(()=>{const record=JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1'));record.flips=9;localStorage.setItem('VOCVOC_ACTIVITY_V1',JSON.stringify(record));});
  for(let turn=0;turn<1;turn++){await p.evaluate(()=>toggleFlip());await p.waitForFunction(()=>JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')).flips===10);await p.evaluate(()=>toggleFlip());}
  assert.equal(!!(await activity()).badges.flip10,false,'10 flips are not more than 10');
  await p.evaluate(()=>toggleFlip());await p.waitForFunction(()=>JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')).flips===11);
  await p.waitForFunction(()=>!!JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')).badges.flip10);
  assert.equal(!!(await activity()).badges.flip30,false);
  await p.waitForSelector('#v2Celebrate.v2-on .v2-celebrate-name');assert.equal(await p.locator('#v2Celebrate .v2-celebrate-name').textContent(),'Flip meraklısı');
  assert.equal(await p.locator('#v2Celebrate .v2-celebrate-desc').textContent(),'10’dan fazla Flip kartı çevir.');
  await p.evaluate(()=>closeFlip());
  // 31 and 51 flips: the other two
  await p.evaluate(()=>{const record=JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1'));record.flips=50;localStorage.setItem('VOCVOC_ACTIVITY_V1',JSON.stringify(record));});
  await p.evaluate(()=>startFlip());await p.waitForSelector('#flipOverlay.open #flipCard');await p.evaluate(()=>toggleFlip());
  await p.waitForFunction(()=>{const badges=JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')).badges;return !!badges.flip30&&!!badges.flip50;});
  await p.evaluate(()=>closeFlip());
  // the points of all words together: 10 earn the badge
  await p.evaluate(async()=>{for(const key of ['picked','heard','opened','explored','read','flipped'])await VocVocData.markStudy('Bonjour',key);});
  await pause(300);assert.equal(!!(await activity()).badges.points10,false,'6 points are not enough');
  await p.evaluate(async()=>{await VocVocData.markStudy('Bonjour','match');await VocVocData.markStudy('Je','quiz');});
  await p.waitForFunction(()=>!!JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')).badges.points10);
  // the first Recall test and the first Matching test (whatever the score) are earned by finishing one
  await p.evaluate(()=>{const record=JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1'));record.quizzes=[{t:new Date().toISOString(),mode:'recall',score:3,total:10,wrong:[]},{t:new Date().toISOString(),mode:'match',score:5,total:10,wrong:[]}];record.testsTaken=2;localStorage.setItem('VOCVOC_ACTIVITY_V1',JSON.stringify(record));});
  await evaluate();
  await p.waitForFunction(()=>{const badges=JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')).badges;return !!badges.recall1&&!!badges.match1&&!!badges.test1;});
  assert.equal(!!(await activity()).badges.recall8,false,'3/10 is not the Recall 8/10 badge');
  // a level is passed when all its words are in the list: the badge of that level (and only that level)
  await p.evaluate(async()=>{VocVocPlan.set('premium');await VocVocData.updateSettings({dailyLimit:'unlimited'});await VocVocWordbase.ready();const order=VocVocWordbase.state.course;const a1=order.chunks.filter(chunk=>chunk.level==='A1').flatMap(chunk=>chunk.words);await VocVocData.addWordBatch(a1.slice(0,a1.length-1).map(word=>({word,meaning:'m'})));});
  await pause(500);assert.equal(!!(await activity()).badges.lvlA1,false,'one word is still missing');
  await p.evaluate(async()=>{const a1=VocVocWordbase.state.course.chunks.filter(chunk=>chunk.level==='A1').flatMap(chunk=>chunk.words);await VocVocData.addWordBatch(a1.filter(word=>!VocVocData.getWordProgress(word)).map(word=>({word,meaning:'m'})));});
  await p.waitForFunction(()=>!!JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')).badges.lvlA1,null,{timeout:20000});
  assert.deepEqual(Object.keys((await activity()).badges).filter(id=>/^lvl/.test(id)),['lvlA1']);
  // the Badges list: the new ones are there, earned ones are gradients whose second colour is purple, the level badge shows its level
  await p.evaluate(()=>{location.hash='#/today';});await p.waitForSelector('.v2-badges-section');
  await p.locator('#v2BadgeTab-earned').click();                                                       // the tab that was picked when the list was first drawn stays picked
  assert.match(await p.locator('.v2-badges-section p.v2-muted').first().textContent(),/ \/ 26 rozet kazanıldı/);
  const earned=await p.evaluate(()=>[...document.querySelectorAll('.v2-badges .v2-badge-icon,.v2-badges .v2-tier-dot')].filter(icon=>!icon.querySelector('svg')).map(icon=>({name:icon.closest('.v2-badge').querySelector('h3').textContent,glyph:icon.textContent,image:getComputedStyle(icon).backgroundImage})));   // a gradient wherever a goal is reached (a card that works towards its next goal has a lock instead)
  assert(earned.every(item=>/^linear-gradient\(135deg, rgb\(\d+, \d+, \d+\), rgb\(124, 58, 237\)\)$/.test(item.image)),'every earned badge ends in purple: '+JSON.stringify(earned.map(item=>item.image)));
  assert.equal(earned.find(item=>item.name==='A1 tamam')?.glyph,'A1');
  // the three Flip goals are reached: one card, done, showing the last goal with the other two under it
  assert.deepEqual(await p.evaluate(()=>{const card=[...document.querySelectorAll('.v2-badges .v2-badge')].find(item=>item.querySelector('h3').textContent==='Flip ustası');return card&&[card.classList.contains('v2-earned'),[...card.querySelectorAll('.v2-tier-name')].map(node=>node.textContent)];}),[true,['Flip meraklısı','Flip tutkunu','Flip ustası']]);
  assert(new Set(earned.map(item=>item.image)).size>=5,'the first colours differ from badge to badge');
  await p.evaluate(()=>{location.hash='#/today';});
  // waiting badges are plain (a lock), and the six level badges are among them
  await p.locator('#v2BadgeTab-waiting').click();
  assert.equal(await p.evaluate(()=>[...document.querySelectorAll('.v2-badges .v2-badge')].filter(card=>/^[ABC][12] tamam$/.test(card.querySelector('h3').textContent)).length),5);
  assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.v2-badges .v2-badge-icon')).backgroundImage),'none');
  // resetting the activity deletes the Flip count, the tests and the badges that depended on them (what the words in the list still say, such as their points, is worked out again)
  await p.evaluate(()=>VocVocScreens.resetActivity());
  await p.waitForFunction(()=>{const record=JSON.parse(localStorage.getItem('VOCVOC_ACTIVITY_V1')||'{"flips":0}'),badges=record.badges||{};return record.flips===0&&!(record.quizzes||[]).length&&!badges.flip10&&!badges.recall1&&!badges.match1&&!badges.test1;});
  await c.close();
 }
 record('badges: the first 10 points, the first Recall and Matching test, more than 10 / 30 / 50 Flip cards (counted when a card is turned over), one badge for each level passed; earned badges are gradients that end in purple, the level badge shows its level');
 // ===== Word panel (the default interface): two examples, idioms as pills with the sentence that uses them =====
 {
  const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);await ready(p);
  await p.evaluate(()=>VocVocData.addWordBatch([{word:'idiomtest',type:'isim',meaning:'bir anlam',
   examples:[{text:'First sentence.',phonetic:'ilk',translation:'Birinci cümle.'},{text:'Second sentence.',phonetic:'ikinci',translation:'İkinci cümle.'}],
   expressions:[{text:'break a leg',phonetic:'breyk ı leg',translation:'bol şans',exampleText:'Break a leg tonight!',examplePhonetic:'breyk ı leg tunayt',exampleTranslation:'Bu akşam bol şans!'},
                {text:'no sentence idiom',phonetic:'nou sentıns idiyım',translation:'cümlesiz deyim'}]}]));
  await p.evaluate(()=>toggleHistoryDetail('idiomtest'));await p.waitForSelector('#historyDetails.open .word-title');
  assert.equal(await p.locator('#historyDetails .example-item').count(),2);
  assert.deepEqual(await p.locator('#historyDetails .expression-pill').evaluateAll(nodes=>nodes.map(node=>[node.textContent,getComputedStyle(node).borderRadius!=='0px'])),[['break a leg',true],['no sentence idiom',true]]);
  // with a sentence: the pill, then the sentence with its pronunciation and meaning (not the idiom's own); without one: the idiom's own pronunciation and meaning stand in
  await p.evaluate(()=>{for(const details of document.querySelectorAll('#historyDetails details.fold'))details.open=true;});
  const items=await p.locator('#historyDetails .expression-item').evaluateAll(nodes=>nodes.map(node=>[...node.children].map(child=>child.className.split(' ')[0]+':'+child.innerText.replace(/\s+/g,' ').trim())));
  assert.deepEqual(items,[['fr-text:break a leg','expression-example:Break a leg tonight! Okunuş: breyk ı leg tunayt Bu akşam bol şans!'],['fr-text:no sentence idiom','phonetic-text:Okunuş: nou sentıns idiyım','tr-text:cümlesiz deyim']]);
  await c.close();
  record('word panel: two example sentences, idioms as pills with the sentence that uses them (their own pronunciation and meaning only when there is no sentence)');
 }
 // ===== New interface: ready-made word packs and read-aloud =====
 {
  const signedIn=()=>{localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'}));};
  // French is a course now (chunk files); the four other pairs are still single 40-word packs. The scenarios of the single-pack code run on French served as such a pack (a fixture);
  // openPage({course:true}) leaves the real files alone, so the course scenarios run on what ships.
  const legacyPack=fs.readFileSync(path.join(root,'tests/fixtures/fr-tr-pack.json'),'utf8');
  const asSinglePack=async p=>{
   await p.route('**/packs/index.json',async route=>{
    let index;try{index=await (await route.fetch()).json();}catch(_){await route.abort();return;}           // offline: the request fails, as it would without the route
    index.courses=index.courses.filter(course=>course.id!=='fr-tr');
    index.packs.push({id:'fr-tr',target:'fr',native:'tr',level:'A1-A2',version:2,words:40,bytes:Buffer.byteLength(legacyPack)});
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(index)});
   });
   await p.route('**/packs/fr-tr.json',route=>route.fulfill({status:200,contentType:'application/json',body:legacyPack}));
  };
  const openPage=async(options={})=>{
   const c=await browser.newContext({viewport:{width:390,height:844},...options.context}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
   const seen={gemini:0,pack:0,index:0};
   await p.route('https://generativelanguage.googleapis.com/**',r=>{seen.gemini++;r.abort();});
   if(!options.course)await asSinglePack(p);
   if(options.withoutLevels)await p.route('**/packs/fr-tr/order.json',async route=>{                       // the course as it was before these levels were written
    let order;try{order=await (await route.fetch()).json();}catch(_){await route.abort();return;}
    order.chunks=order.chunks.filter(chunk=>!options.withoutLevels.includes(chunk.level));
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(order)});
   });
   seen.chunks=[];                                                                                         // order.json and the chunk files of the French course, in the order they were asked for
   p.on('request',r=>{if(r.url().endsWith('/packs/fr-tr.json'))seen.pack++;if(r.url().endsWith('/packs/index.json'))seen.index++;const part=/\/packs\/fr-tr\/(order|[A-C][12]-\d\d)\.json$/.exec(r.url());if(part)seen.chunks.push(part[1]);});
   await c.addInitScript(signedIn);if(options.init)await c.addInitScript(options.init,options.initArg);
   await p.goto(url+'?ui=v2');await ready(p);
   return {c,p,seen};
  };
  const packText=p=>p.evaluate(()=>document.querySelector('.v2-pack .v2-pack-text')?.textContent||'');
  const waitPack=(p,text)=>p.waitForFunction(expected=>document.querySelector('.v2-pack .v2-pack-text')?.textContent===expected,text);

  // the pack of the pair is downloaded once; the Daily button takes its next words from it: no key, no AI, counted towards the goal
  {
   const {c,p,seen}=await openPage();
   await waitPack(p,'2 / 40 kelime eklendi');                                                        // Bonjour and Merci are the starters
   assert.equal(seen.pack,1);
   const before=await p.evaluate(()=>getHistory().length);
   await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();
   await p.waitForFunction(()=>document.querySelector('.v2-goal-value')?.textContent==='10 / 10 kelime');
   const history=await p.evaluate(()=>getHistory());
   assert.equal(history.length,before+10);
   for(const word of ['au revoir',"s'il vous plaît",'oui','non','pardon','eau','pain','café','maison','ami'])assert(history.includes(word),word+' was not added');
   assert.equal(await p.evaluate(()=>VocVocData.getWordByText('maison').meaning),'ev');
   assert.equal(await p.evaluate(()=>VocVocData.getWordByText('maison').examples[0].phonetic),'la mezon e grand');
   const maison=await p.evaluate(()=>VocVocData.getWordByText('maison'));                             // two examples, and idioms with the sentence that uses each
   assert.deepEqual([maison.examples.length,maison.examples[1].text,maison.expressions.map(item=>item.text),maison.expressions[0].exampleText],[2,'Ma maison est près de la gare.',['faire comme chez soi','à la maison'],'Faites comme chez vous !']);
   // the words just added are pills under the button, in the order they were added; a pill opens the word's panel
   assert.deepEqual(await p.locator('.v2-added .history-chip').evaluateAll(nodes=>nodes.map(node=>node.textContent)),['au revoir',"s'il vous plaît",'oui','non','pardon','eau','pain','café','maison','ami']);
   await p.locator('.v2-added .history-chip',{hasText:'maison'}).click();await p.waitForSelector('#historyDetails.open .word-title');
   assert.equal(await p.locator('#historyDetails .word-title').first().textContent(),'maison');
   assert.equal(await p.locator('#historyDetails .example-item').count(),2);
   assert.deepEqual(await p.locator('#historyDetails .expression-pill').evaluateAll(nodes=>nodes.map(node=>node.textContent)),['faire comme chez soi','à la maison']);
   // under an idiom: the sentence that uses it with its pronunciation and meaning, and nothing else (not the idiom's own pronunciation and meaning)
   assert.deepEqual(await p.locator('#historyDetails .expression-item').first().evaluate(item=>[item.querySelectorAll('.phonetic-text').length,item.querySelector('.phonetic-text').textContent,item.querySelectorAll('.tr-text').length,item.querySelector('.tr-text').textContent,item.querySelector('.expression-example .fr-text').textContent]),[1,'Okunuş: fet kom şe vu',1,'Kendi evinizdeymiş gibi davranın!','Faites comme chez vous !']);
   await p.evaluate(()=>closeHistoryDetail());
   await waitPack(p,'12 / 40 kelime eklendi');
   await goTo(p,'Kelimeler');                                          // the cards are on the Words tab
   const titles=await p.locator('#contentArea .main-word-card .word-title').evaluateAll(nodes=>nodes.map(node=>node.textContent));
   assert.equal(titles[0],'maison');                                                                // it was opened, so it has a point and the Words page put it on top when it was entered
   assert.deepEqual(titles.slice(1,4),['Bonjour','Merci','Je']);                                    // the starters were pulled first
   assert.deepEqual(titles.slice(4,13).sort(),['au revoir',"s'il vous plaît",'oui','non','pardon','eau','pain','café','ami'].sort());   // the new words follow them, in the order they were pulled
   assert.equal(titles.length,13);                                                                  // and the three starters are still there
   assert.equal(seen.gemini,0);                                                                      // no AI, no key needed
   await goTo(p,'Bugün');
   // the daily limit applies to the pack as it does to the AI
   await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();
   await p.waitForFunction(()=>!!document.querySelector('.app-alert .app-alert-text'));
   assert.equal(await p.evaluate(()=>getHistory().length),before+10);
   // offline: the pack comes from the device and keeps working; it was fetched from the network only once
   await p.evaluate(()=>VocVocData.updateSettings({dailyLimit:'unlimited'}));
   await c.setOffline(true);await p.reload();await ready(p);
   await waitPack(p,'12 / 40 kelime eklendi');
   await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();
   await waitPack(p,'22 / 40 kelime eklendi');
   assert.deepEqual([seen.pack,seen.gemini],[1,0]);
   await c.close();
  }
  record('word packs: the pack of the language pair is downloaded once and kept; the Daily button adds its next words in order, without a key, within the daily limit, also offline');

  // Add New Words: the words are known at once, so a circle throws them out one by one (every second), each in a big badge, in a random direction, in slow motion;
  // every word stays where it landed (inside the screen, clear of the circle and of the other words) and, once the last one has landed, the screen waits for a tap
  {
   // The circle throws the words in random directions and puts each where there is room, so a run with other random numbers can end with two words that touch or with
   // a word that is not where the checks below look for it: this page gets a fixed series of random numbers, the same on every machine (mulberry32), and the words are set
   // in a font every machine has with the same letter widths (Arial; Liberation Sans, which Chrome brings to Linux, is metric-compatible), so that the words are as wide
   // here as on CI and the room they need is the same.
   const {c,p}=await openPage({course:true,init:()=>{window.__keepOrb=true;document.addEventListener('DOMContentLoaded',()=>{const style=document.createElement('style');style.textContent='.v2-fling,.v2-orb-count,.v2-orb-memo,.v2-orb-new,.v2-orb-hint,.v2-orb-meaning{font-family:Arial,"Liberation Sans",sans-serif!important}';document.head.append(style);});let seed=20261031;Math.random=()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}});          // the other scenarios of the suite dismiss the circle by themselves (see newContext above)
   await p.waitForSelector('.v2-pack-text');
   await p.evaluate(()=>{
    window.__flung=[];
    new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.classList?.contains('v2-fling')){
     const host=document.getElementById('v2Orb'),older=[...document.querySelectorAll('.v2-fling')].slice(0,-1);
     window.__flung.push({word:node.textContent,at:performance.now(),duration:getComputedStyle(node).animationDuration,lang:node.lang,fontSize:parseFloat(getComputedStyle(node).fontSize),
      dx:parseFloat(node.style.getPropertyValue('--dx')),dy:parseFloat(node.style.getPropertyValue('--dy')),olderVisible:older.every(item=>getComputedStyle(item).opacity==='1'),olderCount:older.length,done:host.classList.contains('v2-done')});
    }}).observe(document.body,{childList:true,subtree:true});
   });
   await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();
   await p.waitForSelector('#v2Orb');
   assert.deepEqual(await p.evaluate(()=>{const host=document.getElementById('v2Orb'),style=getComputedStyle(host);return [style.pointerEvents,style.cursor,style.position,host.getAttribute('aria-hidden')];}),['auto','auto','fixed',null]);   // the screen is not a button (and not hidden from assistive technology: its two buttons are not)
   assert.match(await p.evaluate(()=>getComputedStyle(document.getElementById('v2Orb')).backdropFilter),/blur\(8px\)/,'the page behind is blurred');
   // the first word fades in inside the circle (still in its middle, not yet fully there) and is thrown out afterwards
   await p.waitForSelector('#v2Orb .v2-fling');await pause(250);
   const fade=await p.evaluate(()=>{const word=document.querySelector('.v2-fling').getBoundingClientRect(),orb=document.querySelector('.v2-orb').getBoundingClientRect();return {off:Math.hypot(word.left+word.width/2-(orb.left+orb.width/2),word.top+word.height/2-(orb.top+orb.height/2)),opacity:Number(getComputedStyle(document.querySelector('.v2-fling')).opacity),inside:word.width<=orb.width};});
   assert(fade.off<3&&fade.opacity>0&&fade.opacity<1&&fade.inside,'it fades in inside the circle: '+JSON.stringify(fade));
   await pause(1800);
   assert(await p.evaluate(()=>{const word=document.querySelector('.v2-fling').getBoundingClientRect(),orb=document.querySelector('.v2-orb').getBoundingClientRect();return Math.hypot(word.left+word.width/2-(orb.left+orb.width/2),word.top+word.height/2-(orb.top+orb.height/2))>orb.width/2;}),'and then it leaves the circle');
   await p.waitForFunction(()=>window.__flung.length===10,null,{timeout:20000});
   const flung=await p.evaluate(()=>window.__flung),pills=await p.locator('.v2-added .history-chip').evaluateAll(nodes=>nodes.map(node=>node.textContent));
   assert.deepEqual(flung.map(item=>item.word),pills,'every word that was added, in the order it was added');
   const gaps=flung.slice(1).map((item,index)=>item.at-flung[index].at);
   assert(gaps.every(gap=>gap>=850&&gap<=1400),'one word every second: '+gaps.map(Math.round));
   assert(flung.every(item=>item.duration==='0.6s, 2.6s'&&item.lang==='fr'),'slow motion: '+JSON.stringify(flung.map(item=>item.duration)));
   assert(flung.every(item=>item.fontSize>=20),'big words: '+JSON.stringify(flung.map(item=>item.fontSize)));
   // the words that came before stay: when a word comes, all the earlier ones are still there and fully visible; the screen is not done until the last one has landed
   assert(flung.every((item,index)=>item.olderCount===index&&item.olderVisible),'the words do not disappear: '+JSON.stringify(flung.map(item=>[item.olderCount,item.olderVisible])));
   assert.equal(flung[9].done,false,'not done when the last word starts');
   assert.equal(await p.evaluate(()=>document.getElementById('v2Orb').classList.contains('v2-done')),false);
   await p.waitForSelector('#v2Orb.v2-done',{timeout:6000});
   // after the last word: nothing goes away by itself; the hint says what to do, and a new-badge card (the daily goal is reached) waits for the screen to go
   await pause(4000);
   assert.deepEqual(await p.evaluate(()=>[document.querySelectorAll('#v2Orb .v2-fling').length,[...document.querySelectorAll('.v2-fling')].every(item=>getComputedStyle(item).opacity==='1'),getComputedStyle(document.querySelector('.v2-orb-hint')).opacity,document.querySelector('.v2-orb-hint').textContent,!!document.querySelector('#v2Celebrate.v2-on'),document.querySelector('.v2-orb-count').textContent]),[10,true,'1','Kapatmak için dokun',false,'10 / 10']);
   // the circle says New Word now (a button), the ring is closed
   assert.deepEqual(await p.evaluate(()=>[document.querySelector('.v2-orb-new').textContent,getComputedStyle(document.querySelector('.v2-orb-new')).opacity,document.querySelector('.v2-orb-new').disabled]),['Yeni Kelimeler','1',false]);
   // in two lines: "Yeni" above "Kelimeler", both inside the circle
   assert.deepEqual(await p.evaluate(()=>{const lines=[...document.querySelectorAll('.v2-orb-new span')].map(node=>node.getBoundingClientRect()),orb=document.querySelector('.v2-orb').getBoundingClientRect();return [lines.length,lines[1].top>=lines[0].bottom-1,lines.every(box=>box.left>=orb.left&&box.right<=orb.right)];}),[2,true,true]);
   // the ten words of the first batch share one gradient
   const gradientOf=()=>p.evaluate(()=>[...document.querySelectorAll('#v2Orb .v2-fling')].map(node=>node.style.getPropertyValue('--grad-from')+'>'+node.style.getPropertyValue('--grad-to')));
   assert.equal(new Set(await gradientOf()).size,1,'a batch comes in one gradient');
   // where they landed: inside the screen above the hint, clear of the circle, clear of each other, in different directions
   const geometry=await p.evaluate(()=>{
    const rect=node=>{const box=node.getBoundingClientRect();return {left:box.left,right:box.right,top:box.top,bottom:box.bottom};},orb=document.querySelector('.v2-orb').getBoundingClientRect();
    return {view:[document.getElementById('v2Orb').clientWidth,document.getElementById('v2Orb').clientHeight],hint:rect(document.querySelector('.v2-orb-hint')),radius:orb.width/2,centre:[orb.left+orb.width/2,orb.top+orb.height/2],words:[...document.querySelectorAll('.v2-fling')].map(rect)};
   });
   assert(geometry.words.every(box=>box.left>=0&&box.top>=0&&box.right<=geometry.view[0]&&box.bottom<=geometry.hint.top),'inside the screen, above the hint: '+JSON.stringify(geometry.words.map(box=>[box.left,box.right,box.top,box.bottom].map(Math.round))));
   const gap=box=>Math.hypot(Math.max(box.left-geometry.centre[0],geometry.centre[0]-box.right,0),Math.max(box.top-geometry.centre[1],geometry.centre[1]-box.bottom,0));
   assert(geometry.words.every(box=>gap(box)>geometry.radius),'outside the circle: '+JSON.stringify(geometry.words.map(box=>Math.round(gap(box)))));
   const crossed=[];geometry.words.forEach((a,i)=>geometry.words.forEach((b,j)=>{if(j>i&&Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)crossed.push([i,j]);}));
   assert.deepEqual(crossed,[],'no word on top of another');
   const angle=item=>(Math.atan2(item.dx,-item.dy)*180/Math.PI+360)%360,apart=flung.slice(1).map((item,index)=>{const turn=Math.abs(angle(item)-angle(flung[index]));return Math.min(turn,360-turn);});
   assert(apart.every(turn=>turn>=48),'directions are apart (never within 50 degrees of the last one): '+apart.map(Math.round));
   assert(new Set(flung.map(item=>Math.round(angle(item)/30))).size>=4,'the words go in different directions');
   // a landed word can be held and carried across the screen: it follows the pointer (kept inside the screen above the hint), the others keep out of its way, nothing is
   // on top of anything while it is held or after it is let go, it stays where it is let go, and none of this closes the screen
   const boxes=()=>p.evaluate(()=>[...document.querySelectorAll('.v2-fling')].map(node=>{const box=node.getBoundingClientRect();return {x:box.left+box.width/2,y:box.top+box.height/2,w:box.width,h:box.height};}));
   const piled=list=>{const found=[];list.forEach((a,i)=>list.forEach((b,j)=>{if(j>i&&Math.min(a.x+a.w/2,b.x+b.w/2)-Math.max(a.x-a.w/2,b.x-b.w/2)>2&&Math.min(a.y+a.h/2,b.y+b.h/2)-Math.max(a.y-a.h/2,b.y-b.h/2)>2)found.push([i,j]);}));return found;};
   const start=await boxes(),view=geometry.view,hintTop=geometry.hint.top;
   assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.v2-fling')).cursor),'grab');
   await p.mouse.move(start[0].x,start[0].y);await p.mouse.down();await p.mouse.move(start[1].x,start[1].y,{steps:15});await pause(2200);
   const held=await boxes();
   const wanted={x:Math.min(Math.max(start[1].x,12+held[0].w/2),view[0]-12-held[0].w/2),y:Math.min(Math.max(start[1].y,12+held[0].h/2),view[1]-84-held[0].h/2)};   // where the pointer is, kept inside the screen above the hint (the held word is drawn 6% larger, hence the margin)
   assert(Math.hypot(held[0].x-wanted.x,held[0].y-wanted.y)<14,'the held word follows the pointer: '+JSON.stringify([held[0],wanted]));
   assert(Math.hypot(held[1].x-start[1].x,held[1].y-start[1].y)>10,'the word it was carried onto moved out of its way');
   assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.v2-held')).cursor),'grabbing');
   assert.deepEqual(piled(held).filter(pair=>pair.includes(0)),[],'no word is left under the held one');
   const reachOf=(point,from,to)=>{const lx=to.x-from.x,ly=to.y-from.y,t=Math.max(0,Math.min(1,((point.x-from.x)*lx+(point.y-from.y)*ly)/(lx*lx+ly*ly||1)));return Math.hypot(point.x-(from.x+t*lx),point.y-(from.y+t*ly));};   // how far a word is from the straight way the held one was carried
   const untouched=index=>reachOf(start[index],start[0],start[1])>start[0].w/2+start[index].w/2+start[0].h+start[index].h+40;
   assert(held.every((box,index)=>index<2||!untouched(index)||Math.hypot(box.x-start[index].x,box.y-start[index].y)<2),'only a word the held one lies on moves: the others stay still');
   // while a word is held its meaning shows at the bottom, in the place of the hint (the others glide out of its way slowly, hence the long waits here)
   const meaningOfHeld=await p.evaluate(word=>VocVocData.getWordByText(word).meaning,pills[0]);
   assert.deepEqual(await p.evaluate(()=>[document.querySelector('.v2-orb-meaning').textContent,getComputedStyle(document.querySelector('.v2-orb-meaning')).opacity,getComputedStyle(document.querySelector('.v2-orb-hint')).opacity]),[meaningOfHeld,'1','0']);
   assert(meaningOfHeld.length>0,'the word has a meaning');
   // and the circle says "Ezberimde" in place of "Yeni Kelimeler" while the word is held
   assert.deepEqual(await p.evaluate(()=>[document.querySelector('.v2-orb-memo').textContent,getComputedStyle(document.querySelector('.v2-orb-memo')).opacity,getComputedStyle(document.querySelector('.v2-orb-new')).opacity]),['Ezberimde','1','0']);
   await p.mouse.up();await pause(2200);
   assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.v2-orb-meaning')).opacity),'0','the meaning goes when the word is let go');
   assert.deepEqual(await p.evaluate(()=>[getComputedStyle(document.querySelector('.v2-orb-memo')).opacity,getComputedStyle(document.querySelector('.v2-orb-new')).opacity]),['0','1'],'the circle says New Words again when it is let go');
   const dropped=await boxes();
   assert(Math.hypot(dropped[0].x-held[0].x,dropped[0].y-held[0].y)<4,'it stays where it was let go');
   assert.deepEqual(piled(dropped).filter(pair=>pair.includes(0)),[],'no word is left under the one that was let go');
   assert(dropped.every(box=>box.x-box.w/2>=0&&box.x+box.w/2<=view[0]&&box.y-box.h/2>=0&&box.y+box.h/2<=hintTop),'every word is still inside the screen above the hint');
   assert.equal(await p.locator('#v2Orb:not(.v2-leaving)').count(),1,'carrying a word is not a tap');
   // held by its ear: a word grabbed near one end sags around that point (it turns), and it turns back to the tilt it landed with when it is let go; grabbed in the middle it does not turn
   const angleOf=index=>p.evaluate(at=>{const matrix=new DOMMatrix(getComputedStyle(document.querySelectorAll('.v2-fling')[at]).transform);return Math.atan2(matrix.b,matrix.a)*180/Math.PI;},index);
   const hanging=await boxes(),earIndex=[2,3,4,5,6].find(index=>hanging[index].w>90)??3,ear=hanging[earIndex],landedAngle=await angleOf(earIndex);
   await p.mouse.move(ear.x-ear.w*.35,ear.y);await p.mouse.down();await pause(1200);
   const sagged=await angleOf(earIndex);
   assert(Math.abs(sagged-landedAngle)>6,'grabbed by one end the word sags around that point: '+JSON.stringify([landedAngle,sagged]));
   await p.mouse.up();await pause(2200);
   assert(Math.abs(await angleOf(earIndex)-landedAngle)<1.5,'it turns back to the tilt it landed with');
   const middle=(await boxes())[earIndex];                                                      // where the word is now (its neighbours may have moved it a little)
   await p.mouse.move(middle.x,middle.y);await p.mouse.down();await pause(900);
   assert(Math.abs(await angleOf(earIndex)-landedAngle)<4,'grabbed in the middle it hardly turns: '+JSON.stringify([landedAngle,await angleOf(earIndex),ear,middle]));
   await p.mouse.up();await pause(500);
   // a word pushed by hand (let go while it is moving) goes on for a little in the direction it was pushed and stays inside the screen; one let go standing still did not move (above)
   const resting=await boxes(),roomOf=box=>box.x<view[0]/2?box.x-box.w/2:view[0]-box.x-box.w/2;
   const pushed=resting.map((box,index)=>[roomOf(box),index]).filter(([,index])=>![0,1,9].includes(index)).sort((a,b)=>b[0]-a[0])[0][1],outward=resting[pushed].x<view[0]/2?-1:1;
   await p.mouse.move(resting[pushed].x,resting[pushed].y);await p.mouse.down();await p.mouse.move(resting[pushed].x+outward*60,resting[pushed].y,{steps:6});await p.mouse.up();
   const letGo=(await boxes())[pushed];await pause(1600);
   const coasted=(await boxes())[pushed];
   assert(Math.sign(coasted.x-letGo.x)===outward&&Math.abs(coasted.x-letGo.x)>15,'it goes on in the direction it was pushed: '+JSON.stringify([letGo,coasted]));
   assert(coasted.x-coasted.w/2>=0&&coasted.x+coasted.w/2<=view[0],'and stays inside the screen');
   // a word let go inside the circle fades out at once and goes to the memorized words; the circle shows it while the word is over it
   const circle=await p.evaluate(()=>{const box=document.querySelector('.v2-orb').getBoundingClientRect();return {x:box.left+box.width/2,y:box.top+box.height/2};});
   await p.mouse.move(dropped[9].x,dropped[9].y);await p.mouse.down();await p.mouse.move(circle.x,circle.y,{steps:15});await pause(500);
   assert.equal(await p.locator('.v2-orb.v2-over').count(),1,'the circle shows that the word will be memorized');
   await p.mouse.up();
   await p.waitForFunction(()=>document.querySelectorAll('.v2-fling').length===9,null,{timeout:4000});
   await p.waitForFunction(word=>VocVocData.getWordProgress(word)?.status==='memorized',pills[9],{timeout:4000});
   assert.equal(await p.locator('.v2-orb.v2-over').count(),0);
   assert.equal(await p.locator('#v2Orb:not(.v2-leaving)').count(),1,'the screen stays; the other nine words are still there');
   // touching the screen does nothing (and the page underneath is not touched); only the button at the bottom takes the screen away; then the card that waited comes
   await p.mouse.click(195,300);await pause(700);
   assert.equal(await p.locator('#v2Orb:not(.v2-leaving)').count(),1,'touching the screen does not close it');
   await p.locator('#v2Orb .v2-orb-hint').click();
   await p.waitForFunction(()=>!document.getElementById('v2Orb'),null,{timeout:4000});
   await p.waitForSelector('#v2Celebrate.v2-on .v2-celebrate-name');assert.equal(await p.locator('#v2Celebrate .v2-celebrate-name').textContent(),'Hedef tamam, İlk adım');   // the daily goal, and the first memorized word
   // the button closes it at once while the words are still coming; so does Escape
   await p.evaluate(async()=>{VocVocPlan.set('premium');await VocVocData.updateSettings({dailyLimit:'unlimited'});});await p.waitForFunction(()=>!document.querySelector('#v2Celebrate.v2-on'),null,{timeout:8000});   // the free plan stops at 20 words a day
   await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();await p.waitForSelector('#v2Orb .v2-fling');
   assert.equal(await p.evaluate(()=>document.getElementById('v2Orb').classList.contains('v2-done')),false);
   await p.locator('#v2Orb .v2-orb-hint').click();await p.waitForFunction(()=>!document.getElementById('v2Orb'),null,{timeout:4000});
   await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();await p.waitForSelector('#v2Orb .v2-fling');
   await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.getElementById('v2Orb'),null,{timeout:4000});
   assert.equal(await p.locator('.v2-fling').count(),0);
   // a word let go in the circle while the words are still coming is replaced by a new one (it does not count towards the daily goal); once every word is out the circle says
   // New Word and a press brings one more (it does count)
   const progressCount=()=>p.evaluate(()=>Object.keys(VocVocData.getDb().progress).length),usedToday=()=>p.evaluate(()=>VocVocData.getDailyUsage().count);
   const wordsBefore=await progressCount(),usedBefore=await usedToday();
   await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();await p.waitForSelector('#v2Orb .v2-fling.v2-landed',{timeout:10000});
   const landed=await p.evaluate(()=>{const node=document.querySelector('.v2-fling.v2-landed'),box=node.getBoundingClientRect(),orb=document.querySelector('.v2-orb').getBoundingClientRect();return {x:box.left+box.width/2,y:box.top+box.height/2,word:node.textContent,mx:orb.left+orb.width/2,my:orb.top+orb.height/2,done:document.getElementById('v2Orb').classList.contains('v2-done')};});
   assert.equal(landed.done,false,'the words are still coming');
   // carried into the circle and let go standing still (a word let go while the pointer is still moving is thrown on and may leave the circle: that is tested below)
   await p.mouse.move(landed.x,landed.y);await p.mouse.down();await p.mouse.move(landed.mx,landed.my,{steps:15});await pause(400);await p.mouse.up();
   await p.waitForFunction(word=>VocVocData.getWordProgress(word)?.status==='memorized',landed.word,{timeout:10000});
   await p.waitForSelector('#v2Orb.v2-done',{timeout:30000});
   assert.deepEqual(await p.evaluate(()=>document.querySelectorAll('#v2Orb .v2-fling').length),10,'ten words on the screen: the memorized one is gone, its replacement is there');
   assert.deepEqual([await progressCount()-wordsBefore,await usedToday()-usedBefore],[11,10],'eleven words were added, ten of them count towards the daily goal');
   await p.locator('.v2-orb-new').click();
   await p.waitForFunction(()=>document.querySelectorAll('#v2Orb .v2-fling').length===20,null,{timeout:20000});
   await p.waitForSelector('#v2Orb.v2-done',{timeout:30000});
   assert.deepEqual([await progressCount()-wordsBefore,await usedToday()-usedBefore],[21,20],'the ten words asked for in the circle count (ten by ten)');
   // every batch has a gradient of its own: the first ten (the replacement has the colours of the word it replaced) and the ten asked for in the circle
   const gradients=await gradientOf();
   assert(new Set(gradients.slice(0,10)).size===1&&new Set(gradients.slice(10)).size===1&&gradients[0]!==gradients[10]&&gradients.every(value=>/^#[0-9a-f]{6}>#[0-9a-f]{6}$/.test(value)),'a gradient for each batch: '+JSON.stringify(gradients));
   await p.locator('#v2Orb .v2-orb-hint').click();await p.waitForFunction(()=>!document.getElementById('v2Orb'),null,{timeout:4000});
   await c.close();
  }
  // a device that asks for less motion gets the words without the circle
  {
   const {c,p}=await openPage({course:true,context:{reducedMotion:'reduce'}});
   await p.waitForSelector('.v2-pack-text');
   await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();
   await p.waitForFunction(()=>document.querySelector('.v2-goal-value')?.textContent==='10 / 10 kelime');
   await pause(800);
   assert.deepEqual(await p.evaluate(()=>[document.querySelectorAll('#v2Orb,.v2-fling').length,document.querySelectorAll('.v2-added .history-chip').length]),[0,10]);
   await c.close();
  }
  record('Add New Words: the added words are thrown out of a circle one every second, each in a big badge, in a random direction and in slow motion; they stay where they land (inside the screen, outside the circle, clear of each other) and the screen waits for a tap or Escape after the last one, a tap earlier closes it too; left out for reduced motion');

  // a pair without a pack says so; a damaged copy on the device is replaced
  {
   const {c,p,seen}=await openPage();
   await waitPack(p,'2 / 40 kelime eklendi');
   await p.evaluate(()=>VocVocData.changeLanguage({nativeLanguage:'en',targetLanguage:'es'}));         // Spanish for an English speaker: no pack
   await p.waitForFunction(()=>/no word database/.test(document.querySelector('.v2-pack .v2-pack-text')?.textContent||''));
   const words=await p.evaluate(()=>getHistory().length);
   await p.getByRole('button',{name:'Add New Words'}).click();
   await p.waitForFunction(()=>!!document.querySelector('.app-alert .app-alert-text'));
   assert.deepEqual([await p.evaluate(()=>getHistory().length),seen.gemini],[words,0]);              // no key: nothing is added and nothing is sent
   await c.close();
  }
  {
   const {c,p}=await openPage();
   await waitPack(p,'2 / 40 kelime eklendi');
   await p.evaluate(async()=>{const cache=await caches.open('vocvoc-packs-v1');await cache.put(new URL('./packs/fr-tr.json',location.href).href,new Response('{ this is not json'));});
   await p.reload();await ready(p);await waitPack(p,'2 / 40 kelime eklendi');                         // replaced by a fresh download
   assert.equal(await p.evaluate(async()=>{const cache=await caches.open('vocvoc-packs-v1');return (await (await cache.match(new URL('./packs/fr-tr.json',location.href).href)).json()).words.length;}),40);
   await c.close();
  }
  record('word packs: a pair without a word database says so and adds nothing; a damaged copy on the device is replaced');

  // the pack is used up: a pair with only a starter pack has no next level, so the app says that every word was taken; there is no AI to go on with
  for(const plan of ['free','premium']){
   const {c,p,seen}=await openPage({init:value=>{if(value==='premium')localStorage.setItem('VOCVOC_SIM_PLAN','premium');},initArg:plan});
   await waitPack(p,'2 / 40 kelime eklendi');
   await p.evaluate(()=>VocVocData.updateSettings({dailyLimit:'unlimited'}));
   await p.evaluate(async()=>{const pack=await (await fetch('./packs/fr-tr.json')).json();await VocVocData.addWordBatch(pack.words.filter(entry=>!VocVocData.getWordProgress(entry.word)));});   // the whole pack is known now
   await waitPack(p,'Paketteki tüm kelimeleri ekledin.');
   const count=await p.evaluate(()=>getHistory().length);
   await p.getByRole('button',{name:'Yeni Kelime Ekle'}).click();
   if(plan==='free'){                                                                                // the 40 words of the starter pack are the whole free allowance of its level: the free limit answers first
    await p.waitForFunction(()=>/A1 seviyesinden 40 kelime/.test(document.querySelector('.app-alert .app-alert-text')?.textContent||''));
    assert.equal(await p.evaluate(()=>getComputedStyle(document.getElementById('levelUpOverlay')).display),'none');
    assert.deepEqual([await p.evaluate(()=>getHistory().length),seen.gemini],[count,0]);
    await c.close();continue;
   }
   await p.waitForFunction(()=>getComputedStyle(document.getElementById('levelUpOverlay')).display!=='none');
   assert.equal(await p.locator('#levelUpCopy').textContent(),'Tebrikler! Tüm seviyeleri tamamladın, bendeki kelimelerin hepsini çektin.');
   assert.equal(await p.locator('#levelUpNoBtn').isVisible(),false);
   await p.locator('#levelUpYesBtn').click();
   assert.equal(await p.evaluate(()=>getComputedStyle(document.getElementById('levelUpOverlay')).display),'none');
   assert.deepEqual([await p.evaluate(()=>getHistory().length),seen.gemini],[count,0]);
   await c.close();
  }
  record('word packs: when a pack is used up the app says so (no next level for a starter pack; on the free plan its 40 words are the whole allowance, so the free limit is what is said) and sends nothing anywhere; the AI is gone');

  // the French course (what ships): the Daily button draws from the band of the difficulty setting and downloads only the chunks it needs
  const courseOrder=JSON.parse(fs.readFileSync(path.join(root,'packs','fr-tr','order.json'),'utf8'));
  const bandWords=levels=>courseOrder.chunks.filter(chunk=>levels.includes(chunk.level)).flatMap(chunk=>chunk.words);
  const dailyButton=p=>p.getByRole('button',{name:'Yeni Kelime Ekle'});
  const haveOf=(p,words)=>p.evaluate(list=>list.filter(word=>!!VocVocData.getWordProgress(word)),words);
  {
   const {c,p,seen}=await openPage({course:true,init:value=>localStorage.setItem('VOCVOC_SIM_PLAN',value),initArg:'premium'});   // Premium: below the whole first chunk is added by hand, more words than the free plan holds
   const words=bandWords(['A1']),total=words.length;
   const known=await haveOf(p,words);
   await waitPack(p,`${known.length} / ${total} kelime eklendi`);
   assert.equal(await p.locator('.v2-pack .v2-goal-label').textContent(),'Hazır kelimeler · Başlangıç (A1)');          // the setting this profile was saved with is "A1-A2" (before the six levels): it is read as A1
   assert.deepEqual(seen.chunks,['order']);                                                           // the order counts the progress: no chunk is downloaded yet
   await dailyButton(p).click();
   await p.waitForFunction(()=>document.querySelector('.v2-goal-value')?.textContent==='10 / 10 kelime');
   const expected=words.filter(word=>!known.includes(word)).slice(0,10);                              // the next ten words of the course, in its order
   assert.deepEqual((await p.evaluate(()=>[...document.querySelectorAll('.v2-added .history-chip')].map(node=>node.textContent))),expected);
   assert.deepEqual(seen.chunks,['order','A1-01']);                                                   // only the first chunk
   await waitPack(p,`${known.length+10} / ${total} kelime eklendi`);
   const first=await p.evaluate(word=>VocVocData.getWordByText(word),expected[0]);                    // a full card: two examples with respelling, meaning, kind
   assert.deepEqual([first.examples.length,!!first.examples[0].phonetic,!!first.meaning,!!first.type],[2,true,true,true]);
   assert.equal(seen.gemini,0);
   // the chunk is on the device now: it keeps working offline; a chunk that was never downloaded cannot be had, and nothing is added then
   await p.evaluate(()=>VocVocData.updateSettings({dailyLimit:'unlimited'}));
   await p.evaluate(async()=>{const chunk=await (await fetch('./packs/fr-tr/A1-01.json')).json();await VocVocData.addWordBatch(chunk.words.filter(entry=>!VocVocData.getWordProgress(entry.word)));});   // all of the first chunk is known now
   const count=await p.evaluate(()=>getHistory().length);
   await c.setOffline(true);
   await dailyButton(p).click();
   await p.waitForFunction(()=>/ulaşılamıyor/.test(document.querySelector('.app-alert .app-alert-text')?.textContent||''));
   assert.equal(await p.evaluate(()=>getHistory().length),count);
   await c.setOffline(false);
   await dailyButton(p).click();
   await p.waitForFunction(n=>getHistory().length===n+10,count);
   assert.deepEqual([...new Set(seen.chunks.filter(id=>id!=='order'))],['A1-01','A1-02']);              // never a chunk of a later level
   await c.close();
  }
  record('French course: the Daily button takes the next ten words in the course order from the first chunk, counts them towards the goal, downloads one chunk at a time, and adds nothing when the next chunk cannot be had offline');

  // the Today card has a Words button next to the Daily button; a daily goal above 20 words is a Premium feature
  {
   const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
   await c.addInitScript(()=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Test',email:'test@example.com'})));
   await p.goto(url+'?ui=v2');await ready(p);await p.waitForSelector('#v2Screen[data-route="today"] .v2-goal-actions');
   assert.deepEqual(await p.locator('.v2-goal-actions button').allTextContents(),['Yeni Kelime Ekle','Kelimelerime Git']);
   // the two buttons are the same size, and wear the two gradients: Add New Words green to purple, Go to My Words orange to purple, both from the lower left to the upper right
   const look=await p.evaluate(()=>[...document.querySelectorAll('.v2-goal-actions button')].map(node=>{const box=node.getBoundingClientRect();return {w:box.width,h:box.height,image:getComputedStyle(node).backgroundImage,color:getComputedStyle(node).color};}));
   assert(Math.abs(look[0].w-look[1].w)<=1&&Math.abs(look[0].h-look[1].h)<=1,'the two buttons are the same size: '+JSON.stringify(look));
   assert(look.every(item=>/^linear-gradient/.test(item.image)&&item.color==='rgb(255, 255, 255)'));
   assert(look[0].image.includes('rgb(21, 128, 61)')&&look[0].image.includes('rgb(109, 40, 217)'),'green to purple: '+look[0].image);
   assert(look[1].image.includes('rgb(194, 65, 12)')&&look[1].image.includes('rgb(109, 40, 217)'),'orange to purple: '+look[1].image);
   assert(look.every(item=>item.image.startsWith('linear-gradient(to right top,')),'from the lower left corner to the upper right one: '+look.map(item=>item.image));
   assert(look[0].image.indexOf('rgb(21, 128, 61)')<look[0].image.indexOf('rgb(109, 40, 217)')&&look[1].image.indexOf('rgb(194, 65, 12)')<look[1].image.indexOf('rgb(109, 40, 217)'),'green and orange at the start (lower left), purple at the end (upper right)');
   assert.equal(await p.evaluate(()=>{const [daily,words]=[...document.querySelectorAll('.v2-goal-actions button')].map(node=>node.getBoundingClientRect());return words.left>daily.right&&Math.abs(words.top-daily.top)<2;}),true);   // side by side
   await p.getByRole('button',{name:'Kelimelerime Git'}).click();
   await p.waitForFunction(()=>location.hash==='#/words'&&document.getElementById('v2Screen').hidden);                    // the Words page is the app's own home screen: the page of the new interface steps aside
   await p.evaluate(()=>{location.hash='#/today';});await p.waitForSelector('#v2Screen[data-route="today"] .v2-goal-actions');
   // free plan: whatever is stored, the goal stops at 20
   await p.evaluate(()=>VocVocData.updateSettings({dailyLimit:'unlimited'}));
   assert.equal(await p.evaluate(()=>getDailyLimit()),20);
   await p.evaluate(()=>VocVocData.updateSettings({dailyLimit:'50'}));
   assert.equal(await p.evaluate(()=>getDailyLimit()),20);
   await p.evaluate(()=>VocVocData.updateSettings({dailyLimit:'15'}));
   assert.equal(await p.evaluate(()=>getDailyLimit()),15);
   // Settings: the options above 20 are tagged Premium and only say so; a typed number above 20 is kept at 20 when saved
   await p.evaluate(async()=>{await VocVocData.updateSettings({dailyLimit:'50'});openModal();});
   await p.waitForFunction(()=>document.getElementById('dailyLimitInput').value==='20');                 // the field shows what is in force
   assert.deepEqual(await p.locator('.daily-limit-menu .ui-dropdown-option.locked').evaluateAll(nodes=>nodes.map(node=>[node.dataset.value,node.dataset.lock])),[['30','Premium'],['50','Premium'],['100','Premium'],['unlimited','Premium']]);
   await p.evaluate(()=>toggleDailyLimitMenu());
   await p.locator('.daily-limit-menu .ui-dropdown-option[data-value="100"]').click();
   assert.match(await p.locator('.app-alert-text').textContent(),/^20 kelimenin üzerindeki günlük hedef Premium ile açılır.$/);
   assert.equal(await p.evaluate(()=>document.getElementById('dailyLimitInput').value),'20');
   await p.evaluate(()=>toggleDailyLimitMenu());await p.locator('.daily-limit-menu .ui-dropdown-option[data-value="20"]').click();   // 20 itself is free
   assert.equal(await p.evaluate(()=>document.getElementById('dailyLimitInput').value),'20');
   await p.evaluate(()=>{showError('');document.getElementById('dailyLimitInput').value='75';return saveSettings();});
   assert.equal(await p.evaluate(()=>VocVocData.getSettings().dailyLimit),'20');
   assert.match(await p.locator('.app-alert-text').textContent(),/Premium ile açılır/);
   // Premium: nothing is tagged, any limit can be chosen and kept
   await p.evaluate(()=>{showError('');VocVocPlan.set('premium');openModal();});
   await p.waitForFunction(()=>document.querySelectorAll('.daily-limit-menu .ui-dropdown-option.locked').length===0&&!!document.querySelector('#v2Screen[data-route="settings"] #dailyLimitInput'));
   await p.evaluate(()=>toggleDailyLimitMenu());await p.locator('.daily-limit-menu .ui-dropdown-option[data-value="100"]').click();
   assert.equal(await p.evaluate(()=>document.getElementById('dailyLimitInput').value),'100');
   await p.evaluate(()=>saveSettings());
   assert.deepEqual(await p.evaluate(()=>[VocVocData.getSettings().dailyLimit,getDailyLimit()]),['100',100]);
   await p.evaluate(()=>VocVocData.updateSettings({dailyLimit:'unlimited'}));
   assert.equal(await p.evaluate(()=>getDailyLimit()),Infinity);
   // and when the plan ends the stored 'unlimited' is held at 20 again
   await p.evaluate(()=>VocVocPlan.set('free'));
   assert.equal(await p.evaluate(()=>getDailyLimit()),20);
   await c.close();
  }
  record('new interface: the Today card has two equal gradient buttons (green-purple and orange-purple, lower left to upper right), Add New Words and Go to My Words; a daily goal above 20 words is Premium (tagged options, kept at 20 when saved, held at 20 when the plan ends)');

  // a level that has no words yet says so; the card follows the difficulty setting.
  // The course is served without its C1 and C2 chunks, so this keeps holding as long as some level could be missing
  {
   const {c,p,seen}=await openPage({course:true,withoutLevels:['C1','C2']});
   await p.waitForFunction(()=>/kelime eklendi/.test(document.querySelector('.v2-pack .v2-pack-text')?.textContent||''));
   await p.evaluate(()=>VocVocData.updateSettings({difficulty:'C1-C2'}));                               // an older setting is read as its first level
   await p.waitForFunction(()=>document.querySelector('.v2-pack .v2-goal-label')?.textContent==='Hazır kelimeler · İleri (C1)');
   await p.evaluate(()=>VocVocData.updateSettings({difficulty:'C2'}));
   await p.waitForFunction(()=>document.querySelector('.v2-pack .v2-goal-label')?.textContent==='Hazır kelimeler · Uzman (C2)');
   assert.match(await packText(p),/henüz hazırlanıyor/);
   assert.equal(await p.locator('.v2-pack .v2-bar').count(),0);                                         // nothing to count: no bar
   const words=await p.evaluate(()=>getHistory().length);
   await dailyButton(p).click();
   await p.waitForFunction(()=>/henüz hazırlanıyor/.test(document.querySelector('.app-alert .app-alert-text')?.textContent||''));
   assert.equal(await p.evaluate(()=>getComputedStyle(document.getElementById('levelUpOverlay')).display),'none');   // not a "you have them all": nothing was written for this level
   assert.deepEqual([await p.evaluate(()=>getHistory().length),seen.gemini,seen.chunks],[words,0,['order']]);
   await p.evaluate(()=>VocVocData.updateSettings({difficulty:'A1'}));
   await p.waitForFunction(()=>document.querySelector('.v2-pack .v2-goal-label')?.textContent==='Hazır kelimeler · Başlangıç (A1)');
   await c.close();
  }
  record('French course: a level without ready-made words says so (no congratulation, nothing downloaded); the card follows the difficulty setting');

  // a word of another level that the user adds (a looked-up word, a synonym tag, the random word) counts in the card as soon as that level is chosen
  {
   const {c,p}=await openPage({course:true});
   const a1=bandWords(['A1']),b1=bandWords(['B1']);
   const knownA=(await haveOf(p,a1)).length;
   await waitPack(p,`${knownA} / ${a1.length} kelime eklendi`);
   await p.evaluate(word=>{document.getElementById('searchInput').value=word;return handleSearch();},b1[0]);
   await p.waitForSelector('#relatedWordPopup [data-add-related-word]');
   await pause(300);assert.equal(await packText(p),`${knownA} / ${a1.length} kelime eklendi`);            // only shown: the card has not moved
   await p.locator('#relatedWordPopup [data-add-related-word]').click();
   await p.waitForFunction(word=>!!VocVocData.getWordProgress(word),b1[0]);
   await pause(300);assert.equal(await packText(p),`${knownA} / ${a1.length} kelime eklendi`);            // another level: not counted while A1 is chosen
   await p.evaluate(()=>VocVocData.updateSettings({difficulty:'B1'}));
   await waitPack(p,`1 / ${b1.length} kelime eklendi`);                                                  // and counted once B1 is chosen
   await c.close();
  }
  record('word packs: a word of another level that the user adds counts in the "Ready-made words" number when that level is chosen, not before');

  // a damaged chunk on the device is downloaded again; a newer course version in the index makes the device fetch order.json again
  {
   const {c,p,seen}=await openPage({course:true});
   await p.waitForFunction(()=>/kelime eklendi/.test(document.querySelector('.v2-pack .v2-pack-text')?.textContent||''));
   await p.evaluate(()=>VocVocData.updateSettings({dailyLimit:'unlimited'}));
   await dailyButton(p).click();
   await p.waitForFunction(()=>document.querySelectorAll('.v2-added .history-chip').length===10);
   await p.evaluate(async()=>{const cache=await caches.open('vocvoc-packs-v1');await cache.put(new URL('./packs/fr-tr/A1-01.json',location.href).href,new Response('{ this is not json'));});
   await dailyButton(p).click();
   await p.waitForFunction(()=>document.querySelectorAll('.v2-added .history-chip').length===10&&getHistory().length>=23);
   assert.deepEqual(seen.chunks.filter(id=>id==='A1-01'),['A1-01','A1-01']);                            // the second copy replaced the damaged one
   assert.equal(seen.chunks.filter(id=>id==='order').length,1);
   await p.route('**/packs/index.json',async route=>{
    const index=await (await route.fetch()).json();index.courses.find(course=>course.id==='fr-tr').version=99;
    await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(index)});
   });
   await p.reload();await ready(p);await p.waitForFunction(()=>/kelime eklendi/.test(document.querySelector('.v2-pack .v2-pack-text')?.textContent||''));
   assert.equal(seen.chunks.filter(id=>id==='order').length,2);                                        // a copy older than the index says is fetched again
   await c.close();
  }
  record('French course: a damaged chunk on the device is replaced, and a newer course version in the index makes the device fetch order.json again');

  // read-aloud: the device's voice, Premium only; the app's own markup stays as it is
  const speechMock=([voices])=>{
   const calls=[];window.__speech=calls;
   window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
   Object.defineProperty(window,'speechSynthesis',{configurable:true,value:voices===null?undefined:{getVoices:()=>voices,speak(utterance){calls.push({text:utterance.text,lang:utterance.lang,voice:utterance.voice&&utterance.voice.name,rate:utterance.rate});setTimeout(()=>utterance.onend&&utterance.onend(),40);},cancel(){calls.push({cancel:true});}}});
  };
  const FRENCH=[{lang:'fr-FR',name:'Fake French',localService:true},{lang:'tr-TR',name:'Fake Turkish',localService:true}];
  {
   const {c,p}=await openPage({init:speechMock,initArg:[FRENCH]});
   const calls=()=>p.evaluate(()=>window.__speech);
   await p.evaluate(()=>toggleHistoryDetail('Bonjour'));await p.waitForSelector('#historyDetails.open .v2-speak');
   const labels=await p.locator('#historyDetails .v2-speak').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')));
   assert(labels.length>=3&&labels.every(label=>label==='Sesli oku (Premium)'),JSON.stringify(labels));      // title, an example, an expression: locked on Free
   await p.locator('#historyDetails .v2-speak').first().click();
   await p.waitForFunction(()=>/Premium/.test(document.querySelector('.app-alert-text')?.textContent||'')&&document.getElementById('appAlertLayer').classList.contains('show'));
   assert.deepEqual(await calls(),[]);                                                                // a free user does not start speech
   await p.evaluate(()=>VocVocPlan.set('premium'));
   assert.equal(await p.locator('#historyDetails .v2-speak').first().getAttribute('aria-label'),'Sesli oku: Bonjour');
   await p.locator('#historyDetails .v2-speak').first().click();
   assert.deepEqual((await calls()).filter(call=>!call.cancel),[{text:'Bonjour',lang:'fr-FR',voice:'Fake French',rate:1}]);
   await p.waitForFunction(()=>VocVocData.getWordByText('Bonjour').study?.heard===true);                 // listening to the word earns a point
   await p.waitForFunction(()=>document.querySelector('#historyDetails .v2-speak').getAttribute('aria-pressed')==='false');   // ended
   // an example sentence is read as written; the same sentence pressed again is read at 0.5, then at 1.0 again, then at 0.5 ...
   await p.evaluate(()=>{for(const details of document.querySelectorAll('#historyDetails details.fold'))details.open=true;});
   const sentence=await p.locator('#historyDetails .example-item .fr-text').first().evaluate(node=>node.firstChild.textContent.trim());
   await p.evaluate(()=>{window.__speech.length=0;window.__utterances=[];window.speechSynthesis.speak=function(utterance){window.__utterances.push(utterance);window.__speech.push({text:utterance.text,lang:utterance.lang,rate:utterance.rate});};});   // it never ends by itself now
   const example=p.locator('#historyDetails .example-item .v2-speak').first();
   const spoken=async()=>(await calls()).filter(call=>call.text);
   await example.click();assert.deepEqual([(await spoken())[0].text,await example.getAttribute('aria-pressed'),await example.getAttribute('data-rate')],[sentence,'true','1×']);
   await p.waitForFunction(()=>VocVocData.getWordByText('Bonjour').study?.read===true);                  // so does listening to a sentence or an idiom
   for(let press=0;press<4;press++)await example.click();
   assert.deepEqual((await spoken()).map(call=>call.rate),[1,0.7,1,0.7,1]);                          // normal, slow, normal, slow, normal
   assert.deepEqual([await example.getAttribute('data-rate'),await example.getAttribute('aria-label')],['1×',`Sesli oku: ${sentence} (normal)`]);
   // pressing while it is being read does not stop it, it starts again at the next speed; an older reading that ends late does not switch the new one off
   await p.evaluate(()=>window.__utterances[0].onend());
   assert.equal(await example.getAttribute('aria-pressed'),'true');
   await p.evaluate(()=>window.__utterances[4].onend());
   assert.equal(await example.getAttribute('aria-pressed'),'false');
   // another text starts at normal speed again; the first one is at normal speed again when it is pressed next
   await p.locator('#historyDetails .word-panel-fixed-header .v2-speak').click();
   assert.deepEqual([(await spoken()).pop().rate,await example.getAttribute('data-rate')],[1,null]);   // the speed badge belongs to the one read last
   await example.click();assert.equal((await spoken()).pop().rate,1);
   // on a phone the button is at the right of the sentence, in its first line, not below it
   assert.deepEqual(await p.evaluate(()=>{const row=document.querySelector('#historyDetails .example-item .fr-text'),button=row.querySelector('.v2-speak').getBoundingClientRect(),box=row.getBoundingClientRect();return {sameLine:button.top-box.top<14,atTheRight:button.right<=box.right+1&&button.left>box.left+box.width/2};}),{sameLine:true,atTheRight:true});
   await p.evaluate(()=>closeHistoryDetail());
   // a noun is read with its article, so that the gender is heard; the word on the page and the button's name stay as they are
   await p.evaluate(async()=>{await VocVocData.saveAndTouch({word:'maison',meaning:'ev',type:'isim (dişil)'},'maison');renderHistory();renderAllLocal();window.__speech.length=0;toggleHistoryDetail('maison');});await p.waitForSelector('#historyDetails.open .word-panel-fixed-header .v2-speak');
   await p.locator('#historyDetails .word-panel-fixed-header .v2-speak').click();
   assert.deepEqual([(await spoken())[0].text,await p.locator('#historyDetails .word-title').first().textContent()],['la maison','maison']);
   await p.evaluate(()=>closeHistoryDetail());
   const said=word=>p.evaluate(w=>spokenForm(w.trim()),word);   // what the voice is given for a word of the list
   // the main card: its speaker sits in the header row, to the right of the title (not on a row of its own below it), also while the card is closed
   await goTo(p,'Kelimeler');
   const firstCard=p.locator('#contentArea .main-word-card').first();
   await p.evaluate(()=>{window.__speech.length=0;});
   await firstCard.locator(':scope > .v2-speak-corner').click();
   assert.equal(await firstCard.evaluate(card=>card.classList.contains('open')),false);                // it does not open the card
   assert.equal((await spoken())[0].text,await said(await firstCard.locator('.word-title').textContent()));
   await firstCard.locator('.main-word-toggle').click();await p.waitForSelector('#contentArea .main-word-card.open > .v2-speak-corner');
   assert.deepEqual(await p.evaluate(()=>{const card=document.querySelector('#contentArea .main-word-card.open'),button=card.querySelector(':scope > .v2-speak-corner').getBoundingClientRect(),title=card.querySelector('.word-title').getBoundingClientRect(),box=card.getBoundingClientRect();return {rightOfTitle:button.left>=title.right-1,notBelow:button.top<title.bottom,inside:button.right<=box.right&&button.top>=box.top&&button.left>=box.left};}),{rightOfTitle:true,notBelow:true,inside:true});
   const cardWord=await p.locator('#contentArea .main-word-card.open .word-title').textContent();
   await p.evaluate(()=>{window.__speech.length=0;});
   await p.locator('#contentArea .main-word-card.open > .v2-speak-corner').click();
   assert.equal((await calls()).find(call=>call.text).text,await said(cardWord));
   await p.evaluate(()=>{location.hash='#/flip';});await p.waitForSelector('#flipOverlay.open [data-flip-face="front"] .flip-word-text');
   assert.equal(await p.locator('#flipOverlay .v2-speak').count(),1);                                      // one speaker for both faces, under the card
   const flipWord=await p.locator('#flipOverlay [data-flip-face="front"] .flip-word-text').textContent();
   await p.evaluate(()=>{window.__speech.length=0;});
   await p.locator('#flipOverlay .flip-sound .v2-speak').click();
   assert.equal((await calls()).find(call=>call.text).text,await said(flipWord));
   // leaving the page stops the voice
   await p.evaluate(()=>{window.speechSynthesis.speak=function(utterance){window.__speech.push({text:utterance.text});};});
   await p.evaluate(()=>{window.__speech.length=0;});
   await p.locator('#flipOverlay .flip-sound .v2-speak').click();
   await p.goBack();await p.waitForFunction(()=>window.__speech.some(call=>call.cancel));
   await c.close();
  }
  {
   // no voice for the language, and no speech at all: told in words, nothing breaks
   const noFrench=await openPage({init:speechMock,initArg:[[{lang:'tr-TR',name:'Fake Turkish',localService:true}]],context:{}});
   await noFrench.p.evaluate(()=>{localStorage.setItem('VOCVOC_SIM_PLAN','premium');});await noFrench.p.reload();await ready(noFrench.p);
   await noFrench.p.evaluate(()=>toggleHistoryDetail('Bonjour'));await noFrench.p.waitForSelector('#historyDetails.open .v2-speak');
   await noFrench.p.locator('#historyDetails .v2-speak').first().click();
   await noFrench.p.waitForFunction(()=>document.querySelector('.app-alert-text')?.textContent==='Bu cihazda Fransızca sesi yok.');
   assert.deepEqual((await noFrench.p.evaluate(()=>window.__speech)).filter(call=>call.text),[]);
   await noFrench.c.close();
   const none=await openPage({init:speechMock,initArg:[null]});
   await none.p.evaluate(()=>{localStorage.setItem('VOCVOC_SIM_PLAN','premium');});await none.p.reload();await ready(none.p);
   await none.p.evaluate(()=>toggleHistoryDetail('Bonjour'));await none.p.waitForSelector('#historyDetails.open .v2-speak');
   await none.p.locator('#historyDetails .v2-speak').first().click();
   await none.p.waitForFunction(()=>document.querySelector('.app-alert-text')?.textContent==='Bu tarayıcı sesli okumayı desteklemiyor.');
   await none.c.close();
  }
  record('read-aloud: locked on Free, the device voice for the word, example, main card and Flip on Premium, the same text pressed again is read slower, faster, slower ..., the button of a card in its header row, stop on leaving, clear messages without a voice');

  // Flip: a lock at the bottom of the page (off at the first card; on reads every new card by itself) and three dots at the lower left of the card that open the word's panel
  {
   const {c,p}=await openPage({init:speechMock,initArg:[FRENCH]});
   const spoken=async()=>(await p.evaluate(()=>window.__speech)).filter(call=>call.text);
   const flipText=()=>p.locator('#flipOverlay [data-flip-face="front"] .flip-word-text').textContent();
   await p.evaluate(()=>{location.hash='#/flip';});await p.waitForSelector('#flipOverlay.open .flip-bottom .v2-flip-auto');
   const lock=p.locator('#flipOverlay .v2-flip-auto');
   // Free: the lock is there but locked; pressing says why and nothing changes
   assert.equal(await lock.getAttribute('aria-pressed'),'false');
   await lock.click();await p.waitForFunction(()=>/Premium/.test(document.querySelector('.app-alert-text')?.textContent||''));
   assert.equal(await lock.getAttribute('aria-pressed'),'false');
   await p.evaluate(()=>VocVocPlan.set('premium'));
   // where they are: the big speaker under the card, the lock below it, the three dots at the lower left of the card; round, one tap big
   assert.deepEqual(await p.evaluate(()=>{const card=document.querySelector('#flipRotator').getBoundingClientRect(),panel=document.querySelector('#flipOverlay [data-flip-face="front"]'),box=panel.getBoundingClientRect(),speak=document.querySelector('#flipOverlay .flip-sound .v2-speak').getBoundingClientRect(),auto=document.querySelector('#flipOverlay .flip-bottom .v2-flip-auto').getBoundingClientRect(),more=panel.querySelector(':scope > .v2-flip-more').getBoundingClientRect();
    return {speakerUnderCard:speak.top>=card.bottom-1,lockBelowSpeaker:auto.top>=speak.bottom-1,dotsLowerLeft:more.left<box.left+box.width/3&&more.bottom>box.bottom-box.height/3&&more.top>box.top+box.height/2,big:[speak,auto,more].every(item=>item.width>=32&&item.height>=32)};}),{speakerUnderCard:true,lockBelowSpeaker:true,dotsLowerLeft:true,big:true});
   assert.equal(await lock.getAttribute('aria-label'),'Kart değişince kelimeyi otomatik oku');
   // off at the first card: nothing is read when the Flip opens or when the lock is pressed; only a change of card is read
   assert.deepEqual(await spoken(),[]);
   await lock.click();assert.deepEqual([await lock.getAttribute('aria-pressed'),(await spoken()).length],['true',0]);
   assert.equal(await p.locator('#flipOverlay .v2-flip-auto[aria-pressed="true"]').count(),1);               // one lock for the page, not one for each face
   const before=await flipText();
   await p.locator('#flipOverlay [data-flip-face="front"] [data-flip-nav="1"]').click();
   await p.waitForFunction(old=>document.querySelector('#flipOverlay [data-flip-face="front"] .flip-word-text')?.textContent!==old,before);
   const said=word=>p.evaluate(w=>spokenForm(w.trim()),word),second=await said(await flipText()),first=await said(before);
   await p.waitForFunction(word=>window.__speech.some(call=>call.text===word),second);
   assert.deepEqual((await spoken()).map(call=>[call.text,call.lang,call.rate]),[[second,'fr-FR',1]]);   // the new card, by itself, at normal speed
   assert.equal(await p.locator('#flipOverlay .v2-flip-auto').getAttribute('aria-pressed'),'true');   // the lock stays on while the cards change
   await p.locator('#flipOverlay [data-flip-face="front"] [data-flip-nav="-1"]').click();
   await p.waitForFunction(word=>window.__speech.some(call=>call.text===word),first);
   assert.deepEqual((await spoken()).map(call=>call.text),[second,first]);
   // turning the face does not read anything; the lock off again: the next card is silent
   await p.locator('#flipOverlay [data-flip-face="front"] .flip-card').click();await p.locator('#flipCardBack').click();assert.equal((await spoken()).length,2);
   await lock.click();assert.equal(await p.locator('#flipOverlay .v2-flip-auto').getAttribute('aria-pressed'),'false');
   await p.locator('#flipOverlay [data-flip-face="front"] [data-flip-nav="1"]').click();
   await p.waitForFunction(old=>document.querySelector('#flipOverlay [data-flip-face="front"] .flip-word-text')?.textContent!==old,before);
   await pause(300);assert.equal((await spoken()).length,2);
   // the three dots: the word's own panel above the Flip, like a chip of the History list; its keys belong to it, Escape closes it first
   const current=await flipText();
   await p.locator('#flipOverlay [data-flip-face="front"] .v2-flip-more').click();await p.waitForSelector('#historyDetails.open .word-title');
   assert.equal(await p.locator('#historyDetails .word-title').first().textContent(),current);
   assert.equal(await p.evaluate(()=>!!document.elementFromPoint(innerWidth/2,innerHeight/2).closest('#historyDetails')),true);        // on top of the Flip
   await p.keyboard.press('ArrowRight');await pause(400);assert.equal(await flipText(),current);                                       // the Flip behind did not move
   await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.querySelector('#historyDetails.open'));
   assert.deepEqual(await p.evaluate(()=>[!!document.querySelector('#flipOverlay.open'),location.hash]),[true,'#/flip']);              // only the panel closed
   // the sentences button: the word, then its example sentences (it turns the lock on), and auto-advance waits until the reading is over
   await p.evaluate(()=>{window.__speech.length=0;window.__ends=[];window.speechSynthesis.speak=function(utterance){window.__speech.push({text:utterance.text});window.__ends.push(()=>utterance.onend());};});
   const card=await p.evaluate(()=>flipSession.cards[flipSession.index]);
   await p.locator('#flipOverlay .v2-flip-sentences').click();
   assert.deepEqual([await p.locator('#flipOverlay .v2-flip-sentences').getAttribute('aria-pressed'),await lock.getAttribute('aria-pressed')],['true','true']);
   await p.locator('#flipOverlay .v2-flip-play').click();
   await pause(2600);assert.equal(await p.evaluate(()=>!!flipSession.flipped),false,'the card stays while it is read');
   for(let read=0;read<=card.examples.length;read++){await p.waitForFunction(count=>window.__speech.filter(call=>call.text).length>count,read);await p.evaluate(index=>window.__ends[index](),read);}
   assert.deepEqual((await spoken()).map(call=>call.text),[await said(card.word),...card.examples]);
   await p.waitForFunction(()=>!!flipSession.flipped);                                                        // then it goes on by itself
   await p.locator('#flipOverlay .v2-flip-play').click();await p.locator('#flipOverlay .v2-flip-sentences').click();await lock.click();
   // closing the Flip and opening it again: the lock is off again at its first card
   await lock.click();assert.equal(await p.locator('#flipOverlay .v2-flip-auto').getAttribute('aria-pressed'),'true');
   await p.keyboard.press('Escape');await p.waitForFunction(()=>location.hash==='#/study');
   await p.evaluate(()=>{location.hash='#/flip';});await p.waitForSelector('#flipOverlay.open .flip-bottom .v2-flip-auto');
   assert.equal(await p.locator('#flipOverlay .v2-flip-auto').getAttribute('aria-pressed'),'false');
   await c.close();
  }
  record('Flip: a lock below the speaker (locked on Free, off at the first card, on reads each new card by itself and goes off when the Flip closes) and three dots at the lower left that open the word panel above the Flip');
  {
   const {c,p}=await openPage({init:speechMock,initArg:[FRENCH]});
   await goTo(p,'Kelimeler');
   assert.equal(await p.locator('#historyPanel').isVisible(),false);                              // the list is not on the page any more
   await p.locator('.all-words-link:visible').click();
   await p.locator('#historyArea .history-chip').first().waitFor({state:'visible'});
   await p.locator('#historyArea .history-chip[data-history-word]').first().click();await p.waitForSelector('#historyDetails.open .word-title');
   await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.querySelector('#historyDetails.open'));
   assert.equal(await p.locator('#historyPanel').isVisible(),true);                              // Escape closed the word, not the list
   await p.keyboard.press('Escape');await p.locator('#historyPanel').waitFor({state:'hidden'});
   await p.evaluate(()=>toggleHistoryDetail('Bonjour'));await p.waitForSelector('#historyDetails.open .ex-word',{state:'attached'});
   await p.evaluate(()=>{for(const details of document.querySelectorAll('#historyDetails details.fold'))details.open=true;});
   await p.locator('#historyDetails .ex-word',{hasText:'comment'}).first().click();await p.waitForSelector('#relatedWordPopup.open');
   await p.evaluate(()=>{closeRelatedWordPopup();closeHistoryDetail();location.hash='#/flip';});
   const sentence=p.locator('#flipOverlay [data-flip-face="front"] .flip-examples p').first();await sentence.waitFor();
   const meaning=await sentence.getAttribute('data-meaning');assert.ok(meaning);
   await sentence.hover();assert.equal(await p.locator('.v2-meaning-balloon').textContent(),meaning);
   await p.mouse.move(2,2);await p.locator('.v2-meaning-balloon').waitFor({state:'detached'});
   await c.close();
  }
  record('Words: the list opens from the link above the cards and closes with Escape; a word of an example sentence opens its window; a Flip sentence shows its meaning on hover');
  {
   const {c,p}=await openPage({init:speechMock,initArg:[FRENCH]});
   await goTo(p,'Kelimeler');
   const heights=await p.locator('#contentArea .main-word-card').evaluateAll(cards=>cards.map(card=>Math.round(card.getBoundingClientRect().height)));
   assert.equal(new Set(heights).size,1,JSON.stringify(heights));                                 // a long word type does not make a card taller
   await p.evaluate(()=>{location.hash='#/flip';});await p.waitForSelector('#flipOverlay.open .flip-full-btn');
   await p.locator('#flipOverlay .flip-full-btn').click();
   assert.deepEqual(await p.evaluate(()=>{const box=document.querySelector('#flipRotator').getBoundingClientRect();return [Math.round(box.width)===innerWidth,Math.round(box.height)===innerHeight];}),[true,true]);
   assert.equal(await p.locator('#flipOverlay .flip-bottom').isVisible(),false);
   await p.locator('#flipOverlay .flip-menu-btn').click();
   for(const selector of ['.flip-filters','.flip-sound .v2-speak','.flip-bottom .v2-flip-auto','[data-flip-face="front"] .v2-flip-more'])
    assert.equal(await p.locator('#flipOverlay '+selector).isVisible(),true,selector);
   await p.keyboard.press('Escape');assert.equal(await p.locator('#flipOverlay .flip-bottom').isVisible(),false);   // first the menu
   await p.keyboard.press('Escape');                                                              // then full screen, not the Flip
   assert.deepEqual(await p.evaluate(()=>[document.getElementById('flipOverlay').classList.contains('flip-full'),location.hash]),[false,'#/flip']);
   assert.equal(await p.locator('#flipOverlay .flip-close').isVisible(),true);
   await c.close();
  }
  record('Cards keep one height; the Flip fills the screen on its button, the other buttons wait in the menu, Escape leaves the menu and then full screen');
 }
 // ===== New interface: the Watch/Listen list on the Study page (web links as a to-do list) =====
 {
  const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
  await c.addInitScript(()=>localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'})));
  await c.route('https://example.com/**',route=>route.fulfill({status:200,contentType:'text/html',body:'<title>ok</title>'}));   // no real network: the "Watch" tab opens a page of this address
  await p.goto(url+'?ui=v2#/study');await ready(p);await p.waitForSelector('#v2Screen[data-route="study"] [data-v2-focus="watch"]');
  const stored=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('VOCVOC_WATCHLIST_V1')||'null'));
  // the card sits after Flip and before the last tests, and looks like the other cards
  assert.deepEqual(await p.evaluate(()=>{const cards=[...document.querySelectorAll('#v2Screen .v2-study-card')],watch=document.querySelector('[data-v2-focus="watch"]'),last=[...document.querySelectorAll('#v2Screen h2')].find(node=>node.textContent==='Son testler');const after=(a,b)=>!!(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING);return [cards.indexOf(watch),cards.length,after(cards[cards.length-2],watch),after(watch,last),watch.querySelector('.v2-study-title').textContent,watch.querySelector('.v2-study-sub').textContent,watch.className===cards[cards.length-2].className];}),[6,7,true,true,'İzleme/Dinleme Listesi','0 bağlantı',true]);
  await p.locator('[data-v2-focus="watch"]').click();await p.waitForSelector('#v2Screen[data-route="watch"] .v2-watch-bar');
  // the page: Back on the left and + (new link) on the right, the list below; no form and no button at the bottom, nothing to choose first; the bar says where we are
  assert.deepEqual(await p.evaluate(()=>{const bar=document.querySelector('.v2-watch-bar'),back=bar.querySelector('.v2-back').getBoundingClientRect(),plus=document.querySelector('.v2-watch-plus').getBoundingClientRect();return [location.hash,document.querySelector('.v2-bar-title').textContent,document.querySelector('#v2Screen h1').textContent,!!document.getElementById('v2Watch'),document.getElementById('v2Screen').inert,document.querySelector('.v2-watch-empty').hidden,!!document.getElementById('v2WatchUrlIn'),!!document.querySelector('#v2Screen .v2-actions'),back.right<=plus.left,Math.abs(plus.right-bar.getBoundingClientRect().right)<=8,document.querySelector('.v2-watch-plus').getAttribute('aria-label')];}),['#/watch','İzleme/Dinleme Listesi','İzleme/Dinleme Listesi',false,false,false,false,false,true,true,'Yeni bağlantı ekle']);
  const openAdd=async()=>{await p.getByRole('button',{name:'Yeni bağlantı ekle'}).click();await p.waitForSelector('#v2WatchAdd');};
  const addLink=async(title,address)=>{await openAdd();await p.locator('#v2WatchTitleIn').fill(title);await p.locator('#v2WatchUrlIn').fill(address);await p.getByRole('button',{name:'Ekle',exact:true}).click();};
  // + opens the form of a new link as a panel above the list (the list cannot be reached meanwhile); only http(s) addresses get in
  await openAdd();
  assert.deepEqual(await p.evaluate(()=>[document.getElementById('v2WatchAdd').getAttribute('role'),document.getElementById('v2WatchAdd').getAttribute('aria-modal'),document.getElementById('v2Screen').inert,document.getElementById('v2WatchAddHeading').textContent,document.activeElement.id,document.getElementById('v2WatchTitleIn').value+document.getElementById('v2WatchUrlIn').value]),['dialog','true',true,'Yeni bağlantı ekle','v2WatchTitleIn','']);
  await p.locator('#v2WatchUrlIn').fill('javascript:alert(1)');await p.getByRole('button',{name:'Ekle',exact:true}).click();
  assert.deepEqual([await p.locator('#v2WatchAddError').textContent(),await stored(),await p.evaluate(()=>[document.activeElement.id,!!document.getElementById('v2WatchAdd')])],['Geçerli bir web adresi yaz (https://…).',null,['v2WatchUrlIn',true]]);
  await p.locator('#v2WatchUrlIn').fill('file:///c:/secret');await p.getByRole('button',{name:'Ekle',exact:true}).click();assert.equal(await stored(),null);
  await p.keyboard.press('Escape');await p.waitForSelector('#v2WatchAdd',{state:'detached'});          // Escape closes the form, not the list
  assert.deepEqual(await p.evaluate(()=>[location.hash,document.getElementById('v2Screen').inert,document.activeElement.className.includes('v2-watch-plus')]),['#/watch',false,true]);
  await openAdd();await p.locator('#v2WatchTitleIn').fill('Not added');await p.getByRole('button',{name:'Vazgeç'}).click();await p.waitForSelector('#v2WatchAdd',{state:'detached'});
  assert.equal(await stored(),null);
  await openAdd();assert.equal(await p.locator('#v2WatchTitleIn').inputValue(),'','the form opens empty');
  await p.locator('#v2WatchTitleIn').fill('Podcast');await p.locator('#v2WatchUrlIn').fill('example.com/podcast');await p.locator('#v2WatchUrlIn').press('Enter');await p.waitForSelector('#v2WatchAdd',{state:'detached'});
  await addLink('','https://example.com/video');await p.waitForSelector('#v2WatchAdd',{state:'detached'});
  assert.deepEqual((await stored()).map(item=>[item.title,item.url,item.done]),[['Podcast','https://example.com/podcast',false],['','https://example.com/video',false]]);
  assert.deepEqual(await p.evaluate(()=>[[...document.querySelectorAll('.v2-watch-name')].map(node=>node.textContent),document.querySelector('.v2-watch-empty').hidden,document.activeElement.getAttribute('aria-label')]),[['Podcast','example.com/video'],true,'İzle: example.com/video']);   // the new link is shown and its Watch button has the focus
  // one line per link (the title, or the address without a title); the hover tip has the whole of it; a long address is cut with an ellipsis and the row is no taller
  assert.deepEqual(await p.evaluate(()=>[document.querySelectorAll('.v2-watch-url').length,[...document.querySelectorAll('.v2-watch-main')].map(node=>node.title)]),[0,['Podcast\nhttps://example.com/podcast','https://example.com/video']]);
  await addLink('','https://example.com/'+'long-segment-'.repeat(25));await p.waitForSelector('#v2WatchAdd',{state:'detached'});
  assert.deepEqual(await p.evaluate(()=>{const rows=[...document.querySelectorAll('.v2-watch-item')],name=rows[2].querySelector('.v2-watch-name'),style=getComputedStyle(name);return [rows.length,Math.round(rows[2].getBoundingClientRect().height)===Math.round(rows[1].getBoundingClientRect().height),name.scrollWidth>name.clientWidth,style.textOverflow,style.whiteSpace,rows[2].querySelector('.v2-watch-main').title.length>300];}),[3,true,true,'ellipsis','nowrap',true]);
  await p.locator('.v2-watch-item').nth(2).getByRole('button',{name:/^Sil: /}).click();
  // each link's box ends with Edit, Delete and, to the right of Delete, Watch; nothing needs choosing first
  assert.deepEqual(await p.evaluate(()=>{const row=document.querySelector('.v2-watch-item'),buttons=[...row.querySelectorAll('button')],boxes=buttons.map(node=>node.getBoundingClientRect()),rowBox=row.getBoundingClientRect();return [buttons.map(node=>node.getAttribute('aria-label')),boxes[1].right<=boxes[2].left+1,boxes[2].right<=rowBox.right+0.5&&boxes[2].left>=rowBox.left,document.querySelectorAll('#v2Screen .v2-watch-list [aria-pressed]').length];}),[['Düzenle: Podcast','Sil: Podcast','İzle: Podcast'],true,true,0]);
  // ticking strikes the name through and is remembered
  await p.getByRole('checkbox',{name:'Tamamlandı: Podcast'}).check();
  assert.deepEqual([(await stored())[0].done,await p.evaluate(()=>getComputedStyle(document.querySelector('.v2-watch-done .v2-watch-name')).textDecorationLine)],[true,'line-through']);
  // Watch opens that link in a new tab (the default browser of the device)
  const [popup]=await Promise.all([c.waitForEvent('page'),p.getByRole('button',{name:'İzle: example.com/video',exact:true}).click()]);
  await popup.waitForLoadState();assert.equal(popup.url(),'https://example.com/video');await popup.close();
  // edit: the fields come with the saved values, a bad address is refused, Escape leaves the edit (not the panel), Enter saves
  await p.getByRole('button',{name:'Düzenle: Podcast'}).click();
  assert.deepEqual(await p.evaluate(()=>[document.getElementById('v2WatchEditTitle').value,document.getElementById('v2WatchEditUrl').value,document.activeElement.id]),['Podcast','https://example.com/podcast','v2WatchEditTitle']);
  await p.locator('#v2WatchEditUrl').fill('not a link');await p.locator('#v2WatchEditUrl').press('Enter');
  assert.deepEqual([await p.locator('#v2WatchEditError').textContent(),(await stored())[0].url],['Geçerli bir web adresi yaz (https://…).','https://example.com/podcast']);
  await p.keyboard.press('Escape');
  assert.deepEqual(await p.evaluate(()=>[location.hash,!!document.getElementById('v2WatchEditUrl'),document.activeElement.getAttribute('data-watch-edit')!==null]),['#/watch',false,true]);
  await p.getByRole('button',{name:'Düzenle: Podcast'}).click();
  await p.locator('#v2WatchEditTitle').fill('Fransızca podcast');await p.locator('#v2WatchEditUrl').fill('example.com/fr');await p.locator('#v2WatchEditUrl').press('Enter');
  assert.deepEqual((await stored()).map(item=>[item.title,item.url,item.done]),[['Fransızca podcast','https://example.com/fr',true],['','https://example.com/video',false]]);
  // delete
  await p.getByRole('button',{name:'Sil: example.com/video'}).click();
  assert.deepEqual([(await stored()).length,await p.evaluate(()=>document.querySelectorAll('.v2-watch-item').length)],[1,1]);
  // it is all still there after a reload (the address says the page); Escape does nothing here; Back returns to the Study page, whose card says how many
  await p.reload();await ready(p);await p.waitForSelector('#v2Screen[data-route="watch"] .v2-watch-item');
  assert.deepEqual(await p.evaluate(()=>[document.querySelector('.v2-watch-name').textContent,!!document.querySelector('.v2-watch-done'),document.querySelectorAll('.v2-watch-item').length]),['Fransızca podcast',true,1]);
  await p.keyboard.press('Escape');assert.equal(await p.evaluate(()=>location.hash),'#/watch');await p.getByRole('button',{name:'‹ Geri'}).click();await p.waitForSelector('#v2Screen[data-route="study"] [data-v2-focus="watch"]');
  assert.deepEqual(await p.evaluate(()=>[document.getElementById('v2Screen').inert,document.querySelector('.v2-appbar').inert,document.querySelector('[data-v2-focus="watch"] .v2-study-sub').textContent,location.hash]),[false,false,'1 bağlantı','#/study']);
  record('new interface: the Watch/Listen list sits between Flip and the last tests; the list is a page of its own (#/watch) with Back and a + that opens the form of a new link as a panel (only http/https; Escape and Cancel close it); each link has Edit, Delete and Watch in its box; links are ticked off (struck through), edited, deleted and opened in a new tab; kept after a reload');
  await c.close();
 }
 // ===== New interface: the default Watch/Listen list comes from watchlist/default.json =====
 {
  const file=JSON.parse(fs.readFileSync(path.join(root,'watchlist/default.json'),'utf8')),count=file.items.length;
  const open=async(own)=>{
   emptyDefaultWatchlist=false;const c=await browser.newContext({viewport:{width:390,height:844}}),p=await c.newPage();emptyDefaultWatchlist=true;
   p.on('pageerror',e=>errors.push(e.message));
   await c.addInitScript(own=>{localStorage.setItem('VOCVOC_PROFILE',JSON.stringify({name:'Ayşe',email:'ayse@example.com'}));if(own&&!localStorage.getItem('VOCVOC_WATCHLIST_V1'))localStorage.setItem('VOCVOC_WATCHLIST_V1',JSON.stringify(own));},own||null);
   return {c,p};
  };
  const list=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('VOCVOC_WATCHLIST_V1')||'[]'));
  {
   const {c,p}=await open();
   await p.goto(url+'?ui=v2#/study');await ready(p);await p.waitForFunction(n=>JSON.parse(localStorage.getItem('VOCVOC_WATCHLIST_V1')||'[]').length===n,count);
   let items=await list(p);
   assert.deepEqual([items.length,items[0].title,items[0].url,items[0].done,items[count-1].url],[count,file.items[0].title,file.items[0].url,false,file.items[count-1].url],'every link of the file, oldest first, none ticked');
   await p.waitForFunction(text=>document.querySelector('[data-v2-focus="watch"] .v2-study-sub')?.textContent===text,count+' bağlantı');   // the card shows the count at once
   // a reload offers nothing twice
   await p.reload();await ready(p);await pause(500);assert.equal((await list(p)).length,count);
   // a link the learner deleted does not come back; a link added to the file later comes once
   await p.locator('[data-v2-focus="watch"]').click();await p.waitForSelector('#v2Screen[data-route="watch"] .v2-watch-item');
   await p.getByRole('button',{name:/^Sil: /}).first().click();await p.keyboard.press('Escape');assert.equal(await p.evaluate(()=>location.hash),'#/watch');await p.getByRole('button',{name:'‹ Geri'}).click();await p.waitForSelector('#v2Screen[data-route="study"] [data-v2-focus="watch"]');
   await p.route('**/watchlist/default.json',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({items:[...file.items,{title:'Yeni video',url:'https://www.youtube.com/watch?v=AAAAAAAAAAA'}]})}));
   await p.reload();await ready(p);await p.waitForFunction(()=>JSON.parse(localStorage.getItem('VOCVOC_WATCHLIST_V1')).some(item=>item.url.endsWith('AAAAAAAAAAA')));
   items=await list(p);assert.deepEqual([items.length,items.some(item=>item.url===file.items[0].url),items.at(-1).title],[count,false,'Yeni video']);
   await p.reload();await ready(p);await pause(500);assert.equal((await list(p)).length,count,'the new link came once');
   // a file that cannot be used changes nothing
   await p.route('**/watchlist/default.json',route=>route.fulfill({status:200,contentType:'application/json',body:'this is not json'}));
   await p.reload();await ready(p);await pause(500);assert.equal((await list(p)).length,count);
   await p.route('**/watchlist/default.json',route=>route.fulfill({status:404,body:'missing'}));
   await p.reload();await ready(p);await pause(500);assert.equal((await list(p)).length,count);
   await c.close();
  }
  {
   // the learner already has a list: it stays as it is, ticks included, and the default links come after it
   const {c,p}=await open([{id:'mine',title:'Benim bağlantım',url:'https://example.com/mine',done:true}]);
   await p.goto(url+'?ui=v2#/study');await ready(p);await p.waitForFunction(n=>JSON.parse(localStorage.getItem('VOCVOC_WATCHLIST_V1')||'[]').length===n,count+1);
   const items=await list(p);
   assert.deepEqual([items[0].id,items[0].title,items[0].done,items[1].url],['mine','Benim bağlantım',true,file.items[0].url]);
   await c.close();
  }
  record('new interface: the default Watch/Listen list is read from watchlist/default.json (oldest first), added once, a deleted link stays deleted, a new line in the file comes once, a broken file changes nothing, the learner\'s own list is kept');
 }
 // ===== New interface: WCAG AA contrast of its screens, light and dark =====
 {
 const MEASURE=([selector,pseudo])=>{
   const el=document.querySelector(selector);if(!el)return null;
   const parse=c=>{const m=c.match(/rgba?\(([^)]+)\)/);if(!m)return null;const p=m[1].split(/[ ,\/]+/).filter(Boolean).map(Number);return {r:p[0],g:p[1],b:p[2],a:p.length>3?p[3]:1};};
   const blend=(top,bottom)=>({r:top.r*top.a+bottom.r*(1-top.a),g:top.g*top.a+bottom.g*(1-top.a),b:top.b*top.a+bottom.b*(1-top.a),a:1});
   const fg=parse(getComputedStyle(el,pseudo).color)||{r:0,g:0,b:0,a:1};
   const stack=[];for(let n=el;n;n=n.parentElement){const c=parse(getComputedStyle(n).backgroundColor);if(c&&c.a>0)stack.push(c);if(c&&c.a===1)break;}
   let base=stack.length&&stack[stack.length-1].a===1?stack.pop():parse(getComputedStyle(document.documentElement).backgroundColor)||{r:255,g:255,b:255,a:1};if(base.a<1)base=blend(base,{r:255,g:255,b:255,a:1});
   while(stack.length)base=blend(stack.pop(),base);
   const lum=c=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b);};
   const ratioOn=bg=>{const text=fg.a<1?blend(fg,bg):fg,L1=lum(text),L2=lum(bg);return (Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);},stops=[...getComputedStyle(el).backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map(match=>parse(match[0])).filter(Boolean),ratio=stops.length?Math.min(...stops.map(stop=>ratioOn(blend(stop,base)))):ratioOn(base);   // a gradient background: the worst of its colours
   const style=getComputedStyle(el);return {ratio:Math.round(ratio*100)/100,size:parseFloat(style.fontSize),weight:style.fontWeight};
 };
  const checks=[['',[['#v2Auth h1'],['#v2Auth p'],['#v2Auth label'],['#v2Auth .ui-button-success'],['#v2Auth .ui-input'],['#v2Auth .v2-field-error'],['#v2Auth .v2-note']]],
   ['#/today',[['#v2Screen h1'],['.v2-goal-label'],['.v2-goal-value'],['.v2-pack .v2-goal-label'],['.v2-pack-text'],['.v2-goal .ui-button'],['.v2-goal-words'],['.v2-stat strong'],['.v2-stat span'],['#v2Dashboard .v2-day-label'],['#v2Dashboard .v2-day-num'],['#v2Dashboard .v2-legend'],['#v2Dashboard .v2-card h2'],['.v2-subtab[aria-selected="true"]'],['.v2-subtab[aria-selected="false"]'],['.v2-subtab-count']]],
   ['#/test',[['.v2-study-bar h1'],['#v2QuizCount'],['.v2-close'],['#v2QuizHost .quiz-option'],['#v2QuizHost .quiz-word-v91']]],
   ['#/cloze',[['.v2-study-bar h1'],['#v2QuizCount'],['#v2QuizHost .quiz-option'],['#v2QuizHost .quiz-word-v91'],['#v2QuizHost .quiz-cloze-hint']]],
   ['#/study',[['.v2-appbar .v2-brand'],['.v2-bar-title'],['.v2-avatar-dot'],['.v2-menu-btn'],['.v2-study-title'],['.v2-study-sub'],['.v2-suggest'],['.v2-link'],['.v2-study-count'],['#v2Screen h1'],['.v2-card h2'],['.v2-statline .v2-stat strong'],['.v2-statline .v2-stat span'],
    ['.v2-testlist .v2-bullet-great'],['.v2-testlist .v2-bullet-good'],['.v2-testlist .v2-bullet-fair'],['.v2-testlist .v2-bullet-low'],['.v2-test-day'],['.v2-testlist .v2-muted'],['.v2-testlist strong']]],
   ['#/stats',[['.v2-locked h2'],['.v2-locked p'],['.v2-locked .ui-button']]],
   ['#/profile',[['.v2-profile-name'],['.v2-chip'],['.v2-profile-head .v2-muted'],['.v2-row'],['.v2-row-end'],['.v2-row[data-danger]'],['.v2-page > .v2-muted']]],
   ['#/premium',[['.v2-back'],['.v2-plan-free .v2-plan-name'],['.v2-plan-free .v2-plan-amount'],['.v2-plan-free .v2-plan-unit'],['.v2-plan-free .v2-feature-list li'],['.v2-plan-premium .v2-plan-name'],['.v2-plan-premium .v2-plan-amount'],['.v2-plan-premium .v2-plan-unit'],['.v2-plan-premium .v2-plan-sub'],['.v2-plan-premium .v2-plan-caption'],['.v2-plan-premium .v2-feature-list li'],['.v2-plan-premium .v2-plan-ribbon'],['.v2-billing-btn[aria-pressed="true"]'],['.v2-billing-btn[aria-pressed="false"]'],['.v2-billing-tag'],['.v2-plan-premium .v2-plan-btn'],['.v2-page > .v2-muted']]],
   ['#/privacy',[['.v2-note'],['.v2-page h2'],['.v2-page p:not(.v2-note)'],['.v2-doc-lead'],['.v2-doc-meta'],['.v2-doc-chip'],['.v2-doc-toc-title'],['.v2-doc-toc button'],['.v2-doc-num'],['.v2-doc-section p'],['.v2-doc-link']]],
   ['#/help',[['.v2-doc-fold summary'],['.v2-doc-fold-body p'],['.v2-doc-lead'],['.v2-doc-meta']]],
   ['#/about',[['.v2-about-name'],['.v2-about-tag'],['.v2-facts dt'],['.v2-facts dd'],['.v2-card h2'],['.v2-card p'],['.v2-note']]]];
  let measured=0;
  for(const colorScheme of ['light','dark']){
   context=await browser.newContext({viewport:{width:390,height:844},colorScheme});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await context.addInitScript(()=>{const day=back=>new Date(Date.now()-back*864e5).toISOString();if(!localStorage.getItem('VOCVOC_ACTIVITY_V1'))localStorage.setItem('VOCVOC_ACTIVITY_V1',JSON.stringify({v:1,seeded:false,testsTaken:5,badges:{},quizzes:[3,5,7,9,10].map((score,index)=>({t:day(5-index),mode:'active',score,total:10,wrong:[]}))}));});
   await page.goto(url+'?ui=v2');await ready();await page.waitForSelector('#v2Auth.v2-open');
   const failures=[];
   const measureAll=async list=>{for(const [selector] of list){const result=await page.evaluate(MEASURE,[selector,null]);assert(result,`${selector} not found (${colorScheme})`);measured++;const need=(result.size>=24||(result.size>=18.66&&Number(result.weight)>=700))?3:4.5;if(result.ratio<need)failures.push(`${selector} ${result.ratio}:1 < ${need}`);}};
   await measureAll(checks[0][1]);
   await signIn(page);await page.waitForSelector('#v2Auth:not(.v2-open)',{state:'attached'});
   await page.evaluate(()=>VocVocData.addWordBatch(Array.from({length:12},(_,i)=>({word:'contrast'+i,meaning:'anlam '+i,examples:[{text:'This is contrast'+i+' here.',phonetic:'dis iz kontrast here',translation:'Bu burada.'}],...(i===1?{expressions:[{text:'an idiom',translation:'bir deyim',exampleText:'An example.',examplePhonetic:'en igzempıl',exampleTranslation:'Bir örnek.'}]}:{})}))));
   for(const [hash,list] of checks.slice(1)){await page.evaluate(h=>{location.hash=h;},hash);await page.waitForSelector(hash==='#/today'?'#v2Screen[data-route="today"] .v2-pack-text':`#v2Screen[data-route="${hash.slice(2)}"] h1`);if(hash==='#/test'||hash==='#/cloze')await page.waitForSelector('#v2QuizHost .quiz-option');await measureAll(list);}
   await page.evaluate(()=>{VocVocPlan.set('premium');location.hash='#/premium';});await page.waitForSelector('#v2Screen[data-route="premium"] .v2-chip-on-dark');await measureAll([['.v2-chip-on-dark'],['.v2-plan-btn-quiet']]);
   await page.evaluate(()=>markMemorized('contrast0'));await page.waitForFunction(()=>VocVocData.getWordProgress('contrast0').status==='memorized');
   await page.waitForSelector('#v2Celebrate.v2-on');await measureAll([['.v2-celebrate-kicker'],['.v2-celebrate-name'],['.v2-celebrate-desc'],['.v2-medal']]);   // the new-badge card
   await page.evaluate(()=>toggleHistoryDetail('contrast0'));await page.waitForSelector('#historyDetails.open .v2-speak');await measureAll([['#historyDetails .v2-speak']]);await page.evaluate(()=>closeHistoryDetail());
   for(const [hash,list] of [['#/stats',[['.v2-statline-4 .v2-stat strong'],['.v2-statline-4 .v2-stat span'],['.v2-day-label'],['.v2-day-num'],['.v2-legend'],['.v2-curve-range'],['.v2-card h2'],['.v2-card h3'],['.v2-card .v2-muted'],['.v2-page > .v2-muted']]],['#/today',[['.v2-badge-body h3'],['.v2-badge-body p.v2-muted'],['.v2-badge-date'],['.v2-badge-icon'],['.v2-badges-section > .v2-muted'],['.v2-badges-section h2']]]]){await page.evaluate(h=>{location.hash=h;},hash);await page.waitForSelector(`#v2Screen[data-route="${hash.slice(2)}"] h1`);await measureAll(list);}
   await page.locator('.v2-menu-btn').click();await measureAll([['.v2-drawer-head .v2-brand'],['.v2-nav-item'],['.v2-nav-item[aria-current="page"]'],['.v2-nav-settings'],['.v2-drawer-close']]);await page.keyboard.press('Escape');   // the open menu
   // the pills under the Daily button, the words of a day, the photo dialog, an idiom in the word panel
   await page.evaluate(()=>{location.hash='#/today';});await page.waitForSelector('#v2Screen[data-route="today"] .v2-pack-text');
   await page.getByRole('button',{name:'Yeni Kelime Ekle'}).click();await page.waitForSelector('.v2-added .v2-wordpill');await measureAll([['.v2-added .v2-goal-label'],['.v2-added .v2-wordpill']]);
   await page.locator('#v2Screen .v2-slot-btn').first().click();await page.waitForSelector('#v2DayWords');await measureAll([['#v2DayWordsTitle'],['#v2DayWords .v2-popup-card > p'],['#v2DayWords .v2-wordpill'],['.v2-popup-close']]);await page.keyboard.press('Escape');
   await page.evaluate(()=>{location.hash='#/profile';});await page.waitForSelector('#v2PhotoInput',{state:'attached'});
   await page.evaluate(async()=>{const canvas=document.createElement('canvas');canvas.width=300;canvas.height=200;canvas.getContext('2d').fillRect(0,0,300,200);const file=new File([await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))],'a.png',{type:'image/png'});const transfer=new DataTransfer();transfer.items.add(file);const input=document.getElementById('v2PhotoInput');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));});
   await page.waitForSelector('#v2Crop');await measureAll([['.v2-crop-card h2'],['.v2-crop-card p'],['.v2-crop-zoom span'],['.v2-crop-card .ui-button-secondary'],['.v2-crop-card .ui-button-success']]);await page.keyboard.press('Escape');
   await page.evaluate(()=>toggleHistoryDetail('contrast1'));await page.waitForSelector('#historyDetails.open .expression-pill',{state:'attached'});await page.evaluate(()=>{for(const details of document.querySelectorAll('#historyDetails details.fold'))details.open=true;});await measureAll([['#historyDetails .expression-pill']]);await page.evaluate(()=>closeHistoryDetail());
   assert.deepEqual(failures,[],`contrast below WCAG AA in the ${colorScheme} theme`);
   await context.close();
  }
  record(`new interface: every checked text of its screens meets WCAG AA contrast in both themes (${measured} measurements)`);
 }
 // ===== Two tabs: an idle tab follows the other one, a busy tab is protected =====
 {
  context=await browser.newContext({viewport:{width:1000,height:800}});
  const A=await context.newPage();A.on('pageerror',e=>errors.push(e.message));await A.goto(url);await ready(A);
  const B=await context.newPage();B.on('pageerror',e=>errors.push(e.message));await B.goto(url);await ready(B);
  const cards=p=>p.evaluate(()=>[...document.querySelectorAll('#contentArea .main-word-card')].map(card=>card.querySelector('.word-title')?.textContent.trim()));
  const revision=p=>p.evaluate(()=>VocVocStorage.adapter.revision);
  const banner=p=>p.evaluate(()=>document.getElementById('pwaUpdate')?.dataset.kind||null);
  assert.deepEqual((await cards(A)).sort(),['Bonjour','Je','Merci']);
  await A.evaluate(()=>{window.__sameDocument=true;});
  // 1. B memorizes a word: A, idle, adopts it without a reload, without a banner, and can write right away
  await B.evaluate(()=>markMemorized('Merci'));
  await A.waitForFunction(()=>VocVocData.getWordProgress('Merci').status==='memorized');
  assert.deepEqual((await cards(A)).sort(),['Bonjour','Je']);assert.equal(await banner(A),null);
  assert.equal(await A.evaluate(()=>window.__sameDocument),true);assert.equal(await revision(A),await revision(B));
  await A.evaluate(()=>VocVocData.setStatus('Je','memorized'));                                    // no conflict: the cache and revision were adopted
  await B.waitForFunction(()=>VocVocData.getWordProgress('Je').status==='memorized');
  assert.deepEqual(await cards(B),['Bonjour']);assert.equal(await banner(B),null);
  record('two tabs: an idle tab adopts the other tab\'s commit (lists, revision) without reload or banner, and its own next write succeeds');
  // 2. a theme change in B reaches A, and a card A's reader has opened stays open
  await A.locator('#contentArea .main-word-toggle').first().click();
  assert.equal(await A.evaluate(()=>document.querySelectorAll('#contentArea .main-word-card.open').length),1);
  await A.waitForFunction(()=>VocVocData.getWords().some(word=>word.study?.opened===true));       // opening a card earns its word a point: a commit of A's own, which B has to adopt before it writes
  await A.evaluate(()=>VocVocData.flush());const settled=await revision(A);await B.waitForFunction(rev=>VocVocStorage.adapter.revision===rev,settled);
  await B.evaluate(()=>VocVocData.updateSettings({theme:'dark'}));
  await A.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
  assert.equal(await A.evaluate(()=>document.querySelectorAll('#contentArea .main-word-card.open').length),1);assert.equal(await A.evaluate(()=>document.getElementById('themeSelect').value),'dark');
  record('two tabs: settings (theme) follow the other tab and an opened card is not collapsed by it');
  // 3. a search result on screen is not replaced; the History chips still follow
  await A.fill('#searchInput','zzz');const shown=await A.evaluate(()=>document.getElementById('contentArea').innerHTML);
  await B.evaluate(()=>markMemorized('Bonjour'));
  await A.waitForFunction(()=>VocVocData.getWordProgress('Bonjour').status==='memorized');
  assert.equal(await A.evaluate(()=>document.getElementById('contentArea').innerHTML),shown);
  assert.equal(await A.evaluate(()=>[...document.querySelectorAll('#historyArea .history-chip.memorized')].length),3);
  await A.fill('#searchInput','');
  record('two tabs: a query being typed keeps its content; the History chips follow');
  // 4. a busy tab (Settings open) does not swap its data underneath: it shows the banner instead; its stale write is rejected
  await A.evaluate(()=>openModal());
  await B.evaluate(()=>VocVocData.setStatus('Bonjour','active'));
  await A.waitForFunction(()=>document.getElementById('pwaUpdate')?.dataset.kind==='external');
  assert.equal(await A.evaluate(()=>VocVocData.getWordProgress('Bonjour').status),'memorized');           // untouched while busy
  assert.equal(await A.evaluate(async()=>{try{await VocVocData.setStatus('Merci','active');return 'written';}catch(e){return e.storageCode||e.name;}}),'conflict');
  record('two tabs: a busy tab keeps its data and shows the reload banner; a stale write is still rejected');
  // 5. once it is idle again, the next commit is adopted and the external banner goes away by itself
  await A.evaluate(()=>closeModal());
  await B.evaluate(()=>VocVocData.setStatus('Merci','active'));
  await A.waitForFunction(()=>VocVocData.getWordProgress('Merci').status==='active'&&!document.getElementById('pwaUpdate'));
  assert.equal(await A.evaluate(()=>VocVocData.getWordProgress('Bonjour').status),'active');                  // it also caught up with what it had missed
  assert.deepEqual((await cards(A)).sort(),['Bonjour','Merci']);assert.equal(await revision(A),await revision(B));
  record('two tabs: back to idle, the tab catches up on everything it missed and the banner disappears');
  // 6. a burst of commits ends in the final state with no banner
  await B.evaluate(async()=>{for(const word of ['Je','Merci','Bonjour'])await VocVocData.setStatus(word,'memorized');});
  await A.waitForFunction(()=>['Je','Merci','Bonjour'].every(word=>VocVocData.getWordProgress(word).status==='memorized'));
  assert.equal(await banner(A),null);assert.equal(await revision(A),await revision(B));
  record('two tabs: a burst of commits is adopted completely');
  await context.close();
 }
 // ===== Flip: the previous/next arrows have no borders =====
 {
  for(const colorScheme of ['light','dark']){
   context=await browser.newContext({viewport:{width:390,height:844},colorScheme});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(url);await ready();await page.evaluate(()=>startFlip());await page.waitForSelector('#flipOverlay [data-flip-face="front"] .flip-nav');
   const arrows=await page.evaluate(()=>[...document.querySelectorAll('#flipOverlay .flip-nav')].map(button=>{const style=getComputedStyle(button);return [style.borderTopWidth,style.borderRightWidth,style.borderBottomWidth,style.borderLeftWidth,style.borderStyle].join(' ');}));
   assert.equal(arrows.length,4);                                                                   // two arrows on each of the two faces
   assert(arrows.every(border=>/^0px 0px 0px 0px /.test(border)),`the arrows still have a border (${colorScheme}): ${arrows}`);
   // hovering an arrow changes the colour of the arrow, not the background of the button
   const arrowLook=()=>page.evaluate(()=>{const style=getComputedStyle(document.querySelector('#flipOverlay [data-flip-face="front"] [data-flip-nav="1"]'));return [style.backgroundColor,style.color];});
   const resting=await arrowLook();await page.hover('#flipOverlay [data-flip-face="front"] [data-flip-nav="1"]');await pause(400);const hovered=await arrowLook();
   assert.equal(hovered[0],resting[0],`the arrow's background changes on hover (${colorScheme}): ${resting[0]} -> ${hovered[0]}`);assert.notEqual(hovered[1],resting[1],`the arrow keeps its colour on hover (${colorScheme})`);
   await context.close();
  }
  record('Flip: the previous/next arrows have no border on either face, in the light and the dark theme');
 }
 // ===== Popup headword: selectable and copyable; the rest of the header is a swipe surface =====
 {
  context=await browser.newContext({viewport:{width:1000,height:800}});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);await ready();
  await page.evaluate(()=>toggleHistoryDetail('Bonjour'));await page.waitForSelector('#historyDetails.open');
  const style=selector=>page.evaluate(selector=>getComputedStyle(document.querySelector(selector)).userSelect,selector);
  assert.deepEqual([await style('#historyDetails .word-title'),await style('#historyDetails .word-type'),await style('#historyDetails .ui-panel-header')],['text','none','none']);
  // a real double-click selects the headword; the same gesture on the part-of-speech label selects nothing
  await page.dblclick('#historyDetails .word-title');assert.equal(await page.evaluate(()=>getSelection().toString().trim()),'Bonjour');
  await page.evaluate(()=>getSelection().removeAllRanges());await page.dblclick('#historyDetails .word-type');assert.equal(await page.evaluate(()=>getSelection().toString().trim()),'');
  // selectstart (its target is a text node) and the context menu are only blocked on the swipe surface, and nothing throws
  const prevented=await page.evaluate(()=>{
   const fire=(node,type)=>{const event=new Event(type,{bubbles:true,cancelable:true});node.dispatchEvent(event);return event.defaultPrevented;};
   const title=document.querySelector('#historyDetails .word-title'),label=document.querySelector('#historyDetails .word-type'),close=document.querySelector('#historyDetails .word-popup-close');
   return {titleText:fire(title.firstChild,'selectstart'),titleMenu:fire(title,'contextmenu'),labelText:fire(label.firstChild,'selectstart'),labelMenu:fire(label,'contextmenu'),closeMenu:fire(close,'contextmenu')};});
  assert.deepEqual(prevented,{titleText:false,titleMenu:false,labelText:true,labelMenu:true,closeMenu:true});
  // a press that selected the headword and then became a swipe leaves no selection behind
  assert.equal(await page.evaluate(()=>{getSelection().selectAllChildren(document.querySelector('#historyDetails .word-title'));const before=getSelection().toString().trim();releaseCardSwipeGesture();claimCardSwipeGesture({cancelable:false});const after=getSelection().toString();releaseCardSwipeGesture();return before+'|'+after;}),'Bonjour|');
  record('popup headword: selectable and copyable (double-click, context menu), the rest of the header stays a swipe surface, a swipe clears the selection');
  await context.close();
 }
 // ===== Backup file name carries the user's local day =====
 {
  context=await browser.newContext({timezoneId:'Pacific/Auckland'});page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);await ready();
  await page.clock.setFixedTime(new Date('2026-10-05T23:30:00Z'));                                   // 12:30 on 6 October in Auckland, still 5 October in UTC
  assert.deepEqual(await page.evaluate(()=>[new Date().toISOString().slice(0,10),backupDateStamp()]),['2026-10-05','2026-10-06']);
  await page.evaluate(()=>openModal());await page.locator('#backupLabel').click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#exportDataBtn').click()]);
  assert.equal(download.suggestedFilename(),'VocVoc-backup-2026-10-06.json');
  record('backup file name uses the local date (6 October in Auckland, not the UTC 5 October)');
  await context.close();
 }
 // ===== Content Security Policy =====
 {
  context=await browser.newContext();page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://generativelanguage.googleapis.com/**',route=>route.fulfill({status:200,contentType:'application/json',body:'{}'}));   // would answer if the browser let the request out
  await page.route('https://example.com/**',route=>route.fulfill({status:200,contentType:'text/plain',body:'reachable'}));   // would answer if the browser let the request out
  await page.goto(url);await ready();
  assert((await page.evaluate(()=>document.querySelector('meta[http-equiv="Content-Security-Policy"]').content)).includes("connect-src 'self' https://api.anthropic.com https://generativelanguage.googleapis.com;"));
  const mark=cspViolations.length;
  const probe=await page.evaluate(async()=>{
   window.__cspExpected=true;const seen=[],out={};document.addEventListener('securitypolicyviolation',e=>seen.push(e.violatedDirective));
   for(const [name,target,method] of [['sameOrigin',location.href,'GET'],['aiService','https://api.openai.com/v1/chat/completions','POST'],['other','https://example.com/','GET']]){
    try{out[name]='reachable '+(await fetch(target,{method})).status;}catch(error){out[name]=error.name;}}
   await new Promise(resolve=>setTimeout(resolve,100));out.violations=seen;return out;});
  assert.deepEqual(probe,{sameOrigin:'reachable 200',aiService:'TypeError',other:'TypeError',violations:['connect-src','connect-src']});
  await pause(300);assert(cspViolations.splice(mark).length>=1,'the violation collector did not see the blocked request');   // caused on purpose; proves the suite-wide collector works
  record('CSP: requests to this origin pass, a request to any other origin (another AI service included) is blocked by connect-src');
  await context.close();
 }
 assert.deepEqual(errors,[]);record('no browser JavaScript errors');
 assert.deepEqual(cspViolations,[]);record('CSP: the whole suite (every screen, backup, update, offline, word-database calls) ran without a single policy violation');
 if(failures.length){console.log(`\n${failures.length} scenario(s) failed (--keep-going), ${results.length} passed:`);for(const name of failures)console.log(' -',name);process.exitCode=1;return;}
 console.log(JSON.stringify({passed:results.length,startup1000ms:startupMs,results},null,2));fs.writeFileSync(path.join(root,'tests','browser-results.json'),JSON.stringify({passed:results.length,startup1000ms:startupMs,results},null,2));
}
main().catch(e=>{console.error(e);console.error(`
Last scenario that passed: ${results[results.length-1]||'(none)'}
The failing scenario is the next one in tests/browser.cjs.`);process.exitCode=1;}).finally(async()=>{await browser?.close();server?.close();});
