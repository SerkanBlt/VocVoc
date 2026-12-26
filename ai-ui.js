'use strict';
/* The screens of the AI features: Inbox, Chat room, Story and Sentence. screens.js owns routing and the bar; it asks this file for the routes (the Yapay Zeka section among them) and the
   inbox badge and hands over its small toolkit (h, page, heading, navigate, goBack, lang, fill). Data and the service are in ai.js. No innerHTML with data. */
(function(){
  const TEXT={
    tr:{
      inbox:'Gelen kutusu',inboxTitle:'Gelen kutusu',inboxEmpty:'Henüz mesaj yok. Sohbet odası değerlendirmeleri ve hata analizleri burada görünür.',unread:'okunmadı',delete:'Sil',
      analyzeNow:'Hatalarımı analiz et',analyzing:'Analiz ediliyor…',nothingNew:'Analiz edilecek yeni hata yok.',reportTitle:'Hata analizi',chatTitle:'Sohbet değerlendirmesi',
      score:'Puan',strengths:'İyi yaptıkların',mistakes:'Hatalar',patterns:'Tekrar eden hatalar',tips:'Öneriler',focus:'Çalışılacak kelimeler',used:'Kullanılan kelimeler',missed:'Kullanılmayanlar',advice:'Tavsiye',
      basedOn:'{n} hataya dayanır',
      aiTab:'Yapay Zeka',chatCard:'Sohbet odası',chatSub:'Kelimelerinle sesli sohbet et, sonunda değerlendirme gelsin',storyCard:'Hikâye',storySub:'Kelimelerinle seviyene uygun bir hikâye',sentenceCard:'Cümle düzeltme',sentenceSub:'Cümle yaz, yazım ve söz dizimi önerileri al',
      chatPage:'Sohbet odası',storyPage:'Hikâye',sentencePage:'Cümle düzeltme',
      needWords:'Önce listene birkaç kelime ekle.',
      start:'Başlat',talk:'Konuş',listening:'Dinliyorum…',stopTalk:'Durdur',send:'Gönder',typeHere:'Ya da buraya yaz…',you:'Sen',tutor:'Eğitmen',thinking:'Düşünüyor…',
      endChat:'Bitir ve değerlendir',evaluating:'Değerlendiriliyor…',sentToInbox:'Değerlendirme gelen kutuna gönderildi.',openInbox:'Gelen kutusunu aç',tooShort:'Değerlendirme için biraz daha konuş.',noVoiceInput:'Bu tarayıcı sesli girişi desteklemiyor; yazarak devam edebilirsin.',
      handsFree:'Eğitmen bitince otomatik dinle',
      makeStory:'Hikâye oluştur',newStory:'Yeni hikâye',showTranslation:'Çeviriyi göster',hideTranslation:'Çeviriyi gizle',listen:'Dinle',stopListen:'Durdur',tapWord:'Bir kelimeye dokunarak listene ekleyebilirsin.',
      quiz:'Test',quizDone:'{n}/{m} doğru',checkAnswers:'Cevapları kontrol et',
      sentenceFor:'Şu kelimeyle bir cümle yaz:',sentencePh:'Cümleni yaz…',check:'Kontrol et',nextWord:'Başka kelime',perfect:'Cümlen doğru görünüyor.',betterHint:'Daha iyisi — düzeltmek için dokun',applied:'Cümle düzeltildi.',
      checking:'Kontrol ediliyor…',
      errUnavailable:'Yapay zekâ özellikleri için Ayarlar’a kendi API anahtarını (Anthropic veya Google Gemini) gir.',errKey:'API anahtarı kabul edilmedi. Ayarlar’dan kontrol et.',errCredit:'Anthropic hesabında kredi kalmadı. console.anthropic.com → Plans & Billing’den kredi yükle ya da Ayarlar’da Google Gemini’ye geç.',keyProvider:'Sağlayıcı',provAnthropic:'Anthropic (Claude)',provGemini:'Google Gemini (ücretsiz katman)',keyHintGemini:'Yapay zekâ özellikleri kendi Google Gemini API anahtarınla çalışır (aistudio.google.com → Get API key). Ücretsiz katmanda günlük ve dakikalık kullanım sınırları vardır ve Google, ücretsiz katmanda gönderilen metinleri ürünlerini geliştirmek için kullanabilir. Anahtar yalnızca bu tarayıcıda saklanır, yedeğe girmez; istekler doğrudan Google’a gider.',keyPhGemini:'AIza…',errRefused:'Model bu isteği yanıtlamadı.',goSettings:'Ayarlara git',keyTitle:'Yapay zekâ anahtarı',keyHint:'Yapay zekâ özellikleri kendi Anthropic API anahtarınla çalışır (console.anthropic.com). Anahtar yalnızca bu tarayıcıda saklanır, yedeğe girmez; istekler doğrudan Anthropic’e gider ve ücreti senin hesabına yazılır. Anthropic Console’da bu anahtar için bir harcama limiti koymanı öneririz.',keyPh:'sk-ant-…',keySave:'Kaydet',keyTest:'Dene',keyRemove:'Sil',keySaved:'Anahtar kaydedildi.',keyRemoved:'Anahtar silindi.',keyTesting:'Deneniyor…',keyOk:'Anahtar çalışıyor.',keyNone:'Kayıtlı anahtar yok.',keyStored:'Kayıtlı anahtar: {k}',keyOdd:'Bu bir Anthropic anahtarına benzemiyor (sk-ant- ile başlar); yine de kaydedildi.',errOffline:'Bağlantı yok ya da servis yanıt vermedi.',errBusy:'Yapay zekâ servisi şu an çok yoğun ya da kullanım sınırına ulaşıldı. Biraz sonra tekrar dene.',errTimeout:'Servis zaman aşımına uğradı.',errBad:'Servis beklenmeyen bir yanıt verdi.',
      addWords:'Kelime ekle',removeWord:'Çıkar: {w}',storyCount:'{n}/{max} kelime',storyMin:'Hikâye için en az {min} kelime seç.',storyMax:'En fazla {max} kelime seçebilirsin.',
      pickTitle:'Kelime seç',pickSearch:'Listemde ara…',statusAll:'Tümü',statusActive:'Aktif',statusMemorized:'Ezberlenen',sortRecent:'Son eklenen',sortTag:'Etiket',sortGroup:'Tür',noTag:'Etiketsiz',pickHint:'Seçmek için aşağıdaki kelimelere dokun.',noMatch:'Aramaya uyan kelime yok.',done:'Tamam',cancel:'Vazgeç',close:'Kapat',statusFilter:'Durum',sortBy:'Sıralama',
      retry:'Tekrar dene',back:'Geri',
      chatLevel:'Seviye',chatTopic:'Konu',chatOwnTopic:'Konunu yaz',chatMin:'En az {min} kelime seç.',
      topicFree:'Serbest',topicDaily:'Günlük hayat',topicTravel:'Seyahat',topicFood:'Restoran ve kafe',topicShop:'Alışveriş',topicWork:'İş',topicSchool:'Okul',topicHealth:'Sağlık',topicOwn:'Kendi konum'
    },
    en:{
      inbox:'Inbox',inboxTitle:'Inbox',inboxEmpty:'No messages yet. Chat evaluations and mistake analyses show up here.',unread:'unread',delete:'Delete',
      analyzeNow:'Analyse my mistakes',analyzing:'Analysing…',nothingNew:'There are no new mistakes to analyse.',reportTitle:'Mistake analysis',chatTitle:'Chat evaluation',
      score:'Score',strengths:'What went well',mistakes:'Mistakes',patterns:'Repeated mistakes',tips:'Tips',focus:'Words to practise',used:'Words used',missed:'Words not used',advice:'Advice',
      basedOn:'Based on {n} mistakes',
      aiTab:'AI',chatCard:'Chat room',chatSub:'Talk with your words, get an evaluation at the end',storyCard:'Story',storySub:'A story for your words and your level',sentenceCard:'Sentence correction',sentenceSub:'Write a sentence, get spelling and word-order help',
      chatPage:'Chat room',storyPage:'Story',sentencePage:'Sentence correction',
      needWords:'Add a few words to your list first.',
      start:'Start',talk:'Talk',listening:'Listening…',stopTalk:'Stop',send:'Send',typeHere:'Or type here…',you:'You',tutor:'Tutor',thinking:'Thinking…',
      endChat:'Finish and evaluate',evaluating:'Evaluating…',sentToInbox:'The evaluation was sent to your inbox.',openInbox:'Open inbox',tooShort:'Talk a little more to get an evaluation.',noVoiceInput:'This browser has no voice input; you can type instead.',
      handsFree:'Listen automatically after the tutor',
      makeStory:'Create a story',newStory:'New story',showTranslation:'Show translation',hideTranslation:'Hide translation',listen:'Listen',stopListen:'Stop',tapWord:'Tap a word to add it to your list.',
      quiz:'Quiz',quizDone:'{n}/{m} correct',checkAnswers:'Check answers',
      sentenceFor:'Write a sentence with:',sentencePh:'Write your sentence…',check:'Check',nextWord:'Another word',perfect:'Your sentence looks right.',betterHint:'Better — tap to apply',applied:'Sentence corrected.',
      checking:'Checking…',
      errUnavailable:'To use the AI features, enter your own API key (Anthropic or Google Gemini) in Settings.',errKey:'The API key was not accepted. Check it in Settings.',errCredit:'The Anthropic account has no credit left. Add credit at console.anthropic.com → Plans & Billing, or switch to Google Gemini in Settings.',keyProvider:'Provider',provAnthropic:'Anthropic (Claude)',provGemini:'Google Gemini (free tier)',keyHintGemini:'The AI features run on your own Google Gemini API key (aistudio.google.com → Get API key). The free tier has daily and per-minute limits, and Google may use what is sent on the free tier to improve its products. The key is kept only in this browser and never goes into a backup; requests go straight to Google.',keyPhGemini:'AIza…',errRefused:'The model did not answer this request.',goSettings:'Open Settings',keyTitle:'AI key',keyHint:'The AI features run on your own Anthropic API key (console.anthropic.com). The key is kept only in this browser and never goes into a backup; requests go straight to Anthropic and are billed to your account. We suggest setting a spend limit for this key in the Anthropic Console.',keyPh:'sk-ant-…',keySave:'Save',keyTest:'Test',keyRemove:'Remove',keySaved:'Key saved.',keyRemoved:'Key removed.',keyTesting:'Testing…',keyOk:'The key works.',keyNone:'No key saved.',keyStored:'Saved key: {k}',keyOdd:'This does not look like an Anthropic key (they start with sk-ant-); it was saved anyway.',errOffline:'No connection, or the service did not answer.',errBusy:'The AI service is very busy right now, or a usage limit was reached. Try again in a little while.',errTimeout:'The service timed out.',errBad:'The service gave an unexpected answer.',
      addWords:'Add words',removeWord:'Remove: {w}',storyCount:'{n}/{max} words',storyMin:'Choose at least {min} words for a story.',storyMax:'You can choose at most {max} words.',
      pickTitle:'Choose words',pickSearch:'Search my list…',statusAll:'All',statusActive:'Active',statusMemorized:'Memorized',sortRecent:'Recently added',sortTag:'Tag',sortGroup:'Kind of word',noTag:'No tag',pickHint:'Tap the words below to choose them.',noMatch:'No word matches.',done:'Done',cancel:'Cancel',close:'Close',statusFilter:'Status',sortBy:'Sort',
      retry:'Try again',back:'Back',
      chatLevel:'Level',chatTopic:'Topic',chatOwnTopic:'Type your topic',chatMin:'Choose at least {min} words.',
      topicFree:'Free talk',topicDaily:'Daily life',topicTravel:'Travel',topicFood:'Restaurant and café',topicShop:'Shopping',topicWork:'Work',topicSchool:'School',topicHealth:'Health',topicOwn:'My own topic'
    }
  };
  const SPEECH_LANG={fr:'fr-FR',en:'en-US',de:'de-DE',es:'es-ES',it:'it-IT',tr:'tr-TR'};
  let kit=null,cleanup=null;
  const appLang=()=>{try{return typeof getAppLanguage==='function'?getAppLanguage():'tr';}catch(_){return 'tr';}};
  const t=key=>{const l=kit?kit.lang():appLang();return (TEXT[l]||TEXT.en)[key]??TEXT.en[key]??key;};
  const fill=(text,values)=>text.replace(/\{(\w+)\}/g,(_,name)=>String(values[name]));
  const AI=()=>window.VocVocAI;
  const errorText=error=>{const text=t({unavailable:'errUnavailable',key:'errKey',credit:'errCredit',refused:'errRefused',offline:'errOffline',busy:'errBusy',timeout:'errTimeout'}[error?.aiCode]||'errBad');return error?.aiCode==='bad'&&error.detail?text+' ('+error.detail+')':text;};
  const dateText=iso=>{try{return new Date(iso).toLocaleString(kit.lang()==='tr'?'tr-TR':undefined,{dateStyle:'medium',timeStyle:'short'});}catch(_){return iso;}};
  const list=items=>Array.isArray(items)?items.filter(item=>typeof item==='string'&&item.trim()):[];
  const speechLang=()=>SPEECH_LANG[AI().context().target]||'fr-FR';
  const SpeechRec=()=>window.SpeechRecognition||window.webkitSpeechRecognition||null;
  // Read sentence by sentence, so that a question, an exclamation and a plain sentence do not all sound the same.
  const sentences=text=>String(text||'').replace(/\s+/g,' ').match(/\S.*?(?:[.!?…]+["»”’)]*(?=\s|$)|$)/g)||[];
  const tone=(sentence,index)=>{const end=sentence.replace(/["»”’)\s]+$/,'').slice(-1);
    return end==='?'?{pitch:1.12,rate:.97}:end==='!'?{pitch:1.18,rate:1.04}:end==='…'?{pitch:.94,rate:.9}:{pitch:index%2?.97:1.02,rate:1};};
  let queued=[];                                                              // kept: a browser may drop the end event of an utterance nobody holds
  function speak(text,{onend}={}){
    const synth=window.speechSynthesis,parts=sentences(text);
    if(!synth||!parts.length){onend?.();return;}
    synth.cancel();
    const voice=window.VocVocSpeech?.voice(),base=(window.VocVocSpeech?.rate()||1)*.95;
    queued=parts.map((part,index)=>{
      const utterance=new SpeechSynthesisUtterance(part),{pitch,rate}=tone(part,index);
      utterance.lang=speechLang();if(voice){utterance.voice=voice;utterance.lang=String(voice.lang||utterance.lang).replace('_','-');}
      utterance.pitch=pitch;utterance.rate=base*rate;
      return utterance;
    });
    const last=queued[queued.length-1];last.onend=last.onerror=()=>onend?.();
    for(const utterance of queued)synth.speak(utterance);
  }
  const stopSpeaking=()=>{try{window.speechSynthesis?.cancel();}catch(_){}};
  // An error on a page: its text, a retry button and, when the key is missing or refused, a way to Settings.
  const showError=(node,error,retry)=>status(node,errorText(error),{error:true,retry,settings:['unavailable','key','credit'].includes(error?.aiCode)});
  function status(node,text,{error=false,retry=null,settings=false}={}){
    node.replaceChildren();node.hidden=!text;if(!text)return;
    node.className='v2-ai-status'+(error?' v2-ai-error':'');
    node.append(text);
    if(settings)node.append(' ',kit.h('button',{type:'button',class:'ui-button',onclick:()=>kit.navigate('settings')},t('goSettings')));
    else if(retry){const b=kit.h('button',{type:'button',class:'ui-button ui-button-secondary',onclick:retry},t('retry'));node.append(' ',b);}
  }
  const ensureWords=()=>AI().context().words.length>0;
  const needWordsCard=()=>kit.h('div',{class:'v2-card'},kit.h('p',{text:t('needWords')}));
  const section=(title,...kids)=>kit.h('div',{class:'v2-ai-section'},kit.h('h3',{text:title}),kids);
  const bullets=items=>kit.h('ul',{class:'v2-ai-list'},items.map(text=>kit.h('li',{text})));
  const pair=(said,better)=>kit.h('p',{class:'v2-ai-pair'},kit.h('span',{class:'v2-ai-said',text:said}),' → ',kit.h('span',{class:'v2-ai-better',text:better}));

  /* ---------- inbox ---------- */
  function messageBody(m){
    const b=m.body||{},h=kit.h,out=[];
    if(b.summary)out.push(h('p',{text:b.summary}));
    if(m.kind==='chat'){
      if(Number.isFinite(b.score))out.push(h('p',{class:'v2-ai-score',text:t('score')+': '+Math.round(b.score)+'/100'}));
      if(list(b.strengths).length)out.push(section(t('strengths'),bullets(list(b.strengths))));
      if(Array.isArray(b.mistakes)&&b.mistakes.length)out.push(section(t('mistakes'),b.mistakes.map(x=>h('div',{},pair(x.said,x.better),x.note?h('p',{class:'v2-muted',text:x.note}):null))));
      if(list(b.wordsUsed).length)out.push(section(t('used'),h('p',{text:list(b.wordsUsed).join(', ')})));
      if(list(b.wordsMissed).length)out.push(section(t('missed'),h('p',{text:list(b.wordsMissed).join(', ')})));
      if(b.advice)out.push(section(t('advice'),h('p',{text:b.advice})));
    }else{
      if(Array.isArray(b.patterns)&&b.patterns.length)out.push(section(t('patterns'),b.patterns.map(p=>h('div',{class:'v2-ai-pattern'},h('strong',{text:p.title}),h('p',{text:p.explanation}),
        (Array.isArray(p.examples)?p.examples:[]).map(x=>pair(x.said,x.better))))));
      if(list(b.tips).length)out.push(section(t('tips'),bullets(list(b.tips))));
      if(list(b.focusWords).length)out.push(section(t('focus'),h('p',{text:list(b.focusWords).join(', ')})));
      if(b.count)out.push(h('p',{class:'v2-muted',text:fill(t('basedOn'),{n:b.count})}));
    }
    return out;
  }
  function inboxScreen(){
    const h=kit.h,box=h('div',{class:'v2-ai-inbox'}),state=h('div',{role:'status','aria-live':'polite',hidden:true}),open=new Set();
    const analyze=h('button',{type:'button',class:'ui-button',onclick:async()=>{
      analyze.disabled=true;status(state,t('analyzing'));
      try{const message=await AI().analyzeMistakes();status(state,message?'':t('nothingNew'));if(message)open.add(message.id);}
      catch(error){showError(state,error,null);}
      analyze.disabled=false;
    }},t('analyzeNow'));
    async function paint(){
      const messages=await AI().listMessages();
      box.replaceChildren(...(messages.length?messages.map(m=>{
        const title=m.title||t(m.kind==='chat'?'chatTitle':'reportTitle'),isOpen=open.has(m.id);
        const head=h('button',{type:'button',class:'v2-ai-msg-head','aria-expanded':String(isOpen),onclick:async()=>{
          if(open.has(m.id))open.delete(m.id);else{open.add(m.id);if(!m.read)await AI().markRead(m.id);}
          paint();
        }},h('span',{class:'v2-ai-dot'+(m.read?'':' on'),'aria-label':m.read?'':t('unread')}),h('span',{class:'v2-ai-msg-title',text:title}),h('span',{class:'v2-muted',text:dateText(m.createdAt)}));
        return h('div',{class:'v2-card v2-ai-msg'},head,isOpen?h('div',{class:'v2-ai-msg-body'},messageBody(m),
          h('div',{class:'v2-actions'},h('button',{type:'button',class:'ui-button ui-button-secondary',onclick:async()=>{await AI().removeMessage(m.id);open.delete(m.id);}},t('delete')))):null);
      }):[h('div',{class:'v2-card'},h('p',{text:t('inboxEmpty')}))]));
    }
    const onChange=()=>paint();
    window.addEventListener('vocvoc-inbox-changed',onChange);cleanup=()=>window.removeEventListener('vocvoc-inbox-changed',onChange);
    paint();
    return kit.page(kit.heading(t('inboxTitle')),h('div',{class:'v2-actions'},analyze),state,box);
  }

  /* ---------- chat room ---------- */
  function chatScreen(){
    const h=kit.h;
    if(!ensureWords())return kit.page(kit.heading(t('chatPage')),needWordsCard());
    const ctx=AI().context(),Rec=SpeechRec();
    let setup=null;                                                              // what was chosen when the talk began: words, level, topic
    const payload=mode=>({...ctx,...setup,mode,history});
    const history=[],log=h('div',{class:'v2-ai-log',role:'log','aria-live':'polite'}),state=h('div',{role:'status','aria-live':'polite',hidden:true});
    let rec=null,busy=false,listening=false,ended=false,handsFree=true;
    const input=h('input',{type:'text',class:'ui-input v2-ai-input',placeholder:t('typeHere'),'aria-label':t('typeHere'),autocomplete:'off',autocapitalize:'off',spellcheck:'false',lang:ctx.target});
    const mic=h('button',{type:'button',class:'ui-button v2-ai-mic','aria-pressed':'false',onclick:()=>listening?stopListening():startListening()},t('talk'));
    const sendBtn=h('button',{type:'button',class:'ui-button ui-button-secondary',onclick:()=>submit(input.value)},t('send'));
    const endBtn=h('button',{type:'button',class:'ui-button ui-button-secondary',onclick:()=>finish()},t('endChat'));
    const auto=h('input',{type:'checkbox',checked:true,onchange:()=>{handsFree=auto.checked;}});
    const controls=h('div',{class:'v2-ai-controls'},Rec?mic:null,input,sendBtn);
    const setBusy=value=>{busy=value;for(const b of [mic,sendBtn,endBtn,input])b.disabled=value;};
    const line=(who,text)=>{
      const meta=h('span',{class:'v2-ai-meta'},new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}),who==='me'?h('span',{class:'v2-ai-ticks','aria-hidden':'true',text:'✓✓'}):null);
      log.append(h('p',{class:'v2-ai-line '+who},h('strong',{class:'sr-only',text:t(who==='me'?'you':'tutor')+': '}),text,meta));log.scrollTop=log.scrollHeight;
    };
    async function turn(){
      setBusy(true);status(state,t('thinking'));
      try{
        const r=await AI().call('chat',payload('turn'));
        const reply=String(r.reply||'').trim();if(!reply)throw Object.assign(new Error('empty'),{aiCode:'bad'});
        history.push({role:'assistant',text:reply});line('tutor',reply);status(state,'');setBusy(false);
        speak(reply,{onend:()=>{if(!ended&&handsFree&&Rec&&!busy&&!listening)startListening();}});
      }catch(error){showError(state,error,()=>{history.length&&history[history.length-1].role==='user'?turn():begin();});setBusy(false);}
    }
    const begin=()=>turn();
    function submit(text){
      text=String(text||'').trim();if(!text||busy)return;
      stopListening();stopSpeaking();input.value='';history.push({role:'user',text});line('me',text);turn();
    }
    function startListening(){
      if(!Rec||busy||ended)return;
      stopSpeaking();rec=new Rec();rec.lang=speechLang();rec.interimResults=false;rec.maxAlternatives=1;
      rec.onresult=event=>{const text=event.results[0]?.[0]?.transcript;listening=false;syncMic();if(text)submit(text);};
      rec.onerror=()=>{listening=false;syncMic();};
      rec.onend=()=>{listening=false;syncMic();};
      try{rec.start();listening=true;syncMic();}catch(_){listening=false;syncMic();}
    }
    function stopListening(){try{rec?.abort();}catch(_){}listening=false;syncMic();}
    function syncMic(){mic.textContent=t(listening?'listening':'talk');mic.setAttribute('aria-pressed',String(listening));mic.classList.toggle('on',listening);}
    async function finish(){
      if(history.filter(m=>m.role==='user').length<2){status(state,t('tooShort'));return;}
      ended=true;stopListening();stopSpeaking();setBusy(true);status(state,t('evaluating'));
      try{
        const result=await AI().call('chat',payload('end'));
        await AI().addMessage({kind:'chat',title:'',body:result});
        await AI().logMistakes('chat',(Array.isArray(result.mistakes)?result.mistakes:[]));
        status(state,t('sentToInbox'));controls.hidden=true;endBtn.hidden=true;
        log.after(h('div',{class:'v2-actions'},h('button',{type:'button',class:'ui-button',onclick:()=>kit.navigate('inbox')},t('openInbox'))));
        autoAnalyze();
      }catch(error){ended=false;showError(state,error,finish);setBusy(false);}
    }
    input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();submit(input.value);}});
    cleanup=()=>{ended=true;stopListening();stopSpeaking();chooser.close();follow.disconnect();};
    syncMic();
    for(const node of [controls,endBtn])node.hidden=true;                          // nothing to say or end before the talk begins
    const startBtn=h('button',{type:'button',class:'ui-button'},t('start'));
    const minimum=Math.min(STORY_MIN,listEntries().length);
    const chooser=wordChooser(ctx,(few,count)=>{startBtn.disabled=few<minimum;return few<minimum?count+' · '+fill(t('chatMin'),{min:minimum}):count;});
    const level=appDropdown('aiChatLevel',t('chatLevel'),['A1','A2','B1','B2','C1','C2'].map(value=>[value,value]),ctx.level);
    // the model reads the topic in English; an own topic goes as typed
    const TOPICS=[['topicFree',''],['topicDaily','daily life'],['topicTravel','travel'],['topicFood','at a restaurant or café'],['topicShop','shopping'],['topicWork','work'],['topicSchool','school'],['topicHealth','health'],['topicOwn',null]];
    const own=h('input',{type:'text',class:'ui-input',maxlength:'80',placeholder:t('chatOwnTopic'),'aria-label':t('chatOwnTopic'),hidden:true});
    const topic=appDropdown('aiChatTopic',t('chatTopic'),TOPICS.map(([key],index)=>[String(index),t(key)]),'0',value=>{own.hidden=TOPICS[value][1]!==null;});
    const setupBox=h('div',{class:'v2-ai-setup'},chooser.chips,chooser.count,
      h('div',{class:'v2-ai-setup-row'},h('div',{},h('span',{class:'v2-muted',text:t('chatLevel')}),level.node),h('div',{},h('span',{class:'v2-muted',text:t('chatTopic')}),topic.node)),own);
    const chosenLine=h('p',{class:'v2-muted',hidden:true});
    const card=h('div',{class:'v2-card v2-chat'},setupBox,chosenLine,
      Rec?h('label',{class:'v2-ai-check'},auto,' ',t('handsFree')):h('p',{class:'v2-muted',text:t('noVoiceInput')}),
      h('div',{class:'v2-actions'},endBtn),log,state,controls);
    const view=kit.page(kit.heading(t('chatPage')),card);
    // whatever grows under the talk, its last message stays in sight
    const follow=new ResizeObserver(()=>{log.scrollTop=log.scrollHeight;});follow.observe(log);
    // The conversation begins by itself: the tutor speaks first.
    startBtn.onclick=()=>{
      const index=Number(topic.value()),picked=TOPICS[index][1];
      setup={words:chooser.words(),level:level.value(),topic:picked===null?own.value.trim():picked};
      chosenLine.textContent=[setup.level,index&&(picked===null?setup.topic:t(TOPICS[index][0])),setup.words.join(' · ')].filter(Boolean).join(' — ');
      chosenLine.hidden=false;card.classList.add('v2-chat-live');setupBox.remove();startBtn.remove();controls.hidden=false;endBtn.hidden=false;begin();
    };
    log.before(startBtn);chooser.paint();
    return view;
  }

  /* ---------- the word picker of the story ---------- */
  // The search, the filters and the list of the Words page, as a panel where words are ticked. It works on a copy: only "Done" hands the choice back.
  const STORY_MIN=3,STORY_MAX=20,STORY_DEFAULT=10;
  const listEntries=()=>VocVocData.getProgressEntries().filter(entry=>entry.status!=='archived')
    .sort((a,b)=>String(b.firstSeenAt||'').localeCompare(String(a.firstSeenAt||'')));              // the last one added first
  function wordPicker(chosen,onDone){
    const h=kit.h,entries=listEntries(),picked=new Set(chosen),closed=new Set(),opener=document.activeElement;   // picked keeps the order of choosing
    const memorized=new Set(entries.filter(entry=>entry.status==='memorized').map(entry=>entry.word)),scores=studyScores();
    const tagsOf=new Map(VocVocData.getWords().filter(record=>record.tags?.length).map(record=>[normalizeHistoryKey(record.word),record.tags]));
    const tags=word=>tagsOf.get(normalizeHistoryKey(word))||[];
    const count=h('span',{class:'v2-muted',role:'status','aria-live':'polite'}),note=h('p',{class:'v2-ai-status v2-ai-error',role:'alert',hidden:true});
    const chosenBox=h('div',{class:'v2-ai-picker-chosen'}),listBox=h('div',{class:'v2-ai-picker-list'});
    const search=h('input',{type:'search',class:'ui-input',placeholder:t('pickSearch'),'aria-label':t('pickSearch'),autocomplete:'off',autocapitalize:'off',spellcheck:'false',oninput:()=>paint()});
    function dropdown(id,name,options){
      const label=h('span',{class:'ui-dropdown-label',text:options[0][1]}),value=h('input',{type:'hidden',value:options[0][0]});
      const node=h('div',{class:'ui-dropdown',id},
        h('button',{type:'button',class:'ui-dropdown-trigger','aria-expanded':'false','aria-label':name,onclick:()=>window.toggleUiDropdown(id)},label,h('span',{class:'ui-chevron','aria-hidden':'true'})),
        h('div',{class:'ui-dropdown-menu'},options.map(([key,text],index)=>h('button',{type:'button',class:'ui-dropdown-option'+(index?'':' selected'),'data-value':key,onclick:()=>{window.selectUiDropdown(id,key,text);paint();}},text))),value);
      return {node,value:()=>value.value};
    }
    const status=dropdown('aiPickStatus',t('statusFilter'),[['all',t('statusAll')],['active',t('statusActive')],['memorized',t('statusMemorized')]]);
    const sort=dropdown('aiPickSort',t('sortBy'),[['recent',t('sortRecent')],['az','A–Z'],['za','Z–A'],['tag',t('sortTag')],['group',t('sortGroup')]]);
    // A chip looks like the one of the Words page: the tone of its points, faded when memorized, the gender circles. A tap moves it up to the chosen words, or back down.
    function chip(word){
      const isMem=memorized.has(word),score=isMem?0:(scores.get(normalizeHistoryKey(word))||0),on=picked.has(word);
      return h('button',{type:'button',class:'history-chip ui-pill'+(isMem?' memorized':'')+' score-'+score,'data-score':String(score),'data-word':word,'aria-pressed':String(on),onclick:event=>{
        if(!on&&picked.size>=STORY_MAX){note.textContent=fill(t('storyMax'),{max:STORY_MAX});note.hidden=false;return;}
        const box=event.currentTarget.parentNode,index=[...box.querySelectorAll('.history-chip')].indexOf(event.currentTarget);
        if(on)picked.delete(word);else picked.add(word);
        note.hidden=true;paint();
        const rest=box.querySelectorAll('.history-chip');                        // the focus stays where it was, on the next chip
        (rest[Math.min(index,rest.length-1)]||search).focus({preventScroll:true});
      }},h('span',{lang:AI().context().target},word,genderKinds(word).map(([kind,name])=>h('span',{class:'gender-dot gender-'+kind,role:'img','aria-label':name,title:name}))),isMem?' ✓':null);
    }
    function chevron(){
      const NS='http://www.w3.org/2000/svg',svg=document.createElementNS(NS,'svg'),path=document.createElementNS(NS,'path');
      for(const [name,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'2.5','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(name,value);
      path.setAttribute('d','M6 9l6 6 6-6');svg.append(path);return svg;
    }
    // the same groups as the Words page: letters for A–Z and Z–A, tags, kinds of word
    function grouped(words,mode,searching){
      const collator=sortCollator(),groups=new Map();
      const add=(key,label,word)=>{let group=groups.get(key);if(!group){group={key,label,words:[]};groups.set(key,group);}group.words.push(word);};
      for(const word of words){
        if(mode==='tag'){if(tags(word).length)for(const tag of tags(word))add(tag,'#'+tag,word);else add('',t('noTag'),word);}
        else if(mode==='group'){const kind=historyTypeGroup(getHistoryWordData(word)?.type);add(kind,historyGroupLabel(kind),word);}
        else{const letter=historyLetter(word);add(letter,letter,word);}
      }
      const all=[...groups.values()],last=group=>group.key===''||group.key==='#';
      if(mode==='group')all.sort((a,b)=>HISTORY_TYPE_ORDER.indexOf(a.key)-HISTORY_TYPE_ORDER.indexOf(b.key));
      else all.sort((a,b)=>last(a)-last(b)||(mode==='za'?-1:1)*collator.compare(a.key,b.key));
      return all.flatMap(group=>{
        const key=mode+':'+group.key,shut=!searching&&closed.has(key);
        const head=h('div',{class:'history-group-head'},h('button',{type:'button',class:'history-group-btn','aria-expanded':String(!shut),onclick:()=>{if(closed.has(key))closed.delete(key);else closed.add(key);paint();}},
          h('span',{class:'history-group-chevron','aria-hidden':'true'},chevron()),h('span',{class:'history-group-name',text:group.label}),h('span',{class:'history-group-count',text:String(group.words.length)})));
        return shut?[head]:[head,...group.words.map(chip)];
      });
    }
    function paint(){
      const raw=search.value.trim(),byTag=raw.startsWith('#'),q=looseText(byTag?raw.slice(1):raw),mode=sort.value(),state=status.value();
      const words=entries.filter(entry=>state==='all'||entry.status===state).map(entry=>entry.word).filter(word=>{
        if(picked.has(word))return false;
        if(!q&&!byTag)return true;
        const hit=tags(word).map(looseText).some(tag=>byTag?tag.startsWith(q):tag.includes(q));
        return byTag?hit:hit||looseText(word).includes(q);
      });
      if(mode==='az'||mode==='za'){const collator=sortCollator();words.sort((a,b)=>(mode==='za'?-1:1)*collator.compare(a,b));}
      chosenBox.replaceChildren(...(picked.size?[...picked].map(chip):[h('p',{class:'v2-muted',text:t('pickHint')})]));
      listBox.replaceChildren(...(!words.length?[h('p',{class:'v2-muted',text:t('noMatch')})]:mode==='recent'?words.map(chip):grouped(words,mode,!!raw)));
      count.textContent=fill(t('storyCount'),{n:picked.size,max:STORY_MAX});
    }
    const overlay=h('div',{class:'word-popup-overlay open v2-ai-picker-overlay',role:'dialog','aria-modal':'true','aria-labelledby':'aiPickTitle',onclick:event=>{if(event.target===overlay)close();}});
    const closeButton=h('button',{type:'button',class:'ui-panel-close','aria-label':t('close'),onclick:()=>close()},'×');
    overlay.append(h('div',{class:'v2-ai-picker ui-panel'},
      h('div',{class:'ui-panel-header'},h('h3',{class:'ui-panel-title',id:'aiPickTitle',text:t('pickTitle')}),closeButton),
      h('div',{class:'v2-ai-picker-body ui-panel-body'},chosenBox,h('div',{class:'history-toolbar'},search,status.node,sort.node),listBox,note,
        h('div',{class:'ui-panel-actions'},count,h('button',{type:'button',class:'ui-button ui-button-secondary',onclick:()=>close()},t('cancel')),
          h('button',{type:'button',class:'ui-button',onclick:()=>{close();onDone([...picked]);}},t('done'))))));
    const onKey=event=>{if(event.key!=='Escape')return;event.preventDefault();event.stopPropagation();if(overlay.querySelector('.ui-dropdown.open'))window.closeUiDropdowns();else close();};
    function close(){
      document.removeEventListener('keydown',onKey,true);overlay.remove();window.syncPopupScrollLock?.();
      if(opener?.isConnected)opener.focus({preventScroll:true});
    }
    document.addEventListener('keydown',onKey,true);document.body.append(overlay);window.syncPopupScrollLock?.();
    paint();closeButton.focus({preventScroll:true});
    return close;
  }

  /* The chosen words as badges with "+ Add words" last; describe(n, "n/20 words") words the line under them. Starts with the last added words. */
  function wordChooser(ctx,describe){
    const h=kit.h;let selected=listEntries().slice(0,STORY_DEFAULT).map(entry=>entry.word),closePicker=null;
    const chips=h('div',{class:'v2-ai-story-words'}),count=h('p',{class:'v2-muted',role:'status','aria-live':'polite'});
    const addButton=h('button',{type:'button',class:'history-chip ui-pill v2-ai-add',onclick:()=>{closePicker=wordPicker(selected,words=>{selected=words;paint();addButton.focus({preventScroll:true});});}},'+ '+t('addWords'));
    function paint(){
      chips.replaceChildren(...selected.map(word=>h('button',{type:'button',class:'history-chip ui-pill','aria-label':fill(t('removeWord'),{w:word}),onclick:()=>{selected=selected.filter(other=>other!==word);paint();}},
        h('span',{lang:ctx.target,text:word}),h('span',{'aria-hidden':'true',text:'×'}))),addButton);      // the way to add words is the last badge of the row
      count.textContent=describe(selected.length,fill(t('storyCount'),{n:selected.length,max:STORY_MAX}));
    }
    return {chips,count,paint,words:()=>[...selected],close:()=>closePicker?.()};
  }

  function appDropdown(id,name,options,selected,onChange){
    const h=kit.h,first=options.find(([key])=>key===selected)||options[0];
    const label=h('span',{class:'settings-dropdown-label ui-dropdown-label',text:first[1]}),input=h('input',{type:'hidden',value:first[0]});
    const node=h('div',{class:'settings-dropdown ui-dropdown',id},
      h('button',{type:'button',class:'settings-dropdown-trigger ui-dropdown-trigger','aria-expanded':'false','aria-label':name,onclick:()=>window.toggleUiDropdown(id)},label,h('span',{class:'settings-dropdown-chevron ui-chevron','aria-hidden':'true'})),
      h('div',{class:'settings-dropdown-menu ui-dropdown-menu'},options.map(([key,text])=>h('button',{type:'button',class:'ui-dropdown-option'+(key===first[0]?' selected':''),'data-value':key,onclick:()=>{window.selectUiDropdown(id,key,text);onChange?.(key);}},text))),input);
    return {node,value:()=>input.value};
  }

  /* ---------- story ---------- */
  function storyScreen(){
    const h=kit.h;
    if(!ensureWords())return kit.page(kit.heading(t('storyPage')),needWordsCard());
    const ctx=AI().context(),holder=h('div'),state=h('div',{role:'status','aria-live':'polite',hidden:true});
    let reading=false,busy=false;
    const chooser=wordChooser(ctx,(n,count)=>{const few=n<STORY_MIN;button.disabled=busy||few;return few?count+' · '+fill(t('storyMin'),{min:STORY_MIN}):count;});
    const paintWords=()=>chooser.paint();
    async function make(){
      if(chooser.words().length<STORY_MIN)return;
      stopSpeaking();holder.replaceChildren();status(state,t('thinking'));busy=true;button.disabled=true;
      try{
        const used=chooser.words(),story=await AI().call('story',{...ctx,words:used});
        if(typeof story.text!=='string'||!story.text.trim())throw Object.assign(new Error('empty'),{aiCode:'bad'});
        status(state,'');holder.replaceChildren(storyView(story,used));button.textContent=t('newStory');
      }catch(error){showError(state,error,make);}
      busy=false;paintWords();
    }
    const button=h('button',{type:'button',class:'ui-button',onclick:make},t('makeStory'));
    // The model's own word list knows the forms as they stand in the story; a word it left out is looked up in the list and the ready-made words.
    let glossary=new Map();
    async function meaningOf(key){
      if(glossary.has(key))return glossary.get(key);
      let meaning=getHistoryWordData(key)?.meaning;
      if(!meaning){try{const found=await window.VocVocWordbase?.find(key);if(found?.status==='found')meaning=found.entry.meaning;}catch(_){}}
      glossary.set(key,meaning||'');return meaning||'';
    }
    function textNodes(text,words){               // the words of the story are bold: the ones the model marked with **, and exact matches of single words                    // every word is a button that opens the app's own word window, where it can be added to the list
      const fold=word=>word.replace(/^['’-]+|['’-]+$/g,'').toLocaleLowerCase(ctx.target),wanted=new Set(words.map(fold));
      const pieces=(part,marked)=>part.split(/([\p{L}\p{M}'’-]+)/u).map(piece=>{
        if(!/^[\p{L}\p{M}'’-]+$/u.test(piece))return piece;
        const word=h('button',{type:'button',class:'v2-ai-word',onclick:()=>{window.VocVocBalloon?.hide();window.openRelatedWordPopup?.(fold(piece));}},piece);
        // the meaning while the mouse rests on the word or the keyboard is on it
        let over=false;
        const show=async()=>{over=true;const meaning=await meaningOf(fold(piece));if(over&&meaning&&word.isConnected)window.VocVocBalloon?.show(word,meaning);};
        const hide=()=>{over=false;window.VocVocBalloon?.hide();};
        word.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')show();});
        word.addEventListener('pointerleave',hide);
        word.addEventListener('focus',()=>{if(word.matches(':focus-visible'))show();});
        word.addEventListener('blur',hide);
        return marked||wanted.has(fold(piece))?h('strong',{},word):word;
      });
      return text.split(/\n{2,}/).map(par=>h('p',{lang:ctx.target,class:'v2-ai-par'},par.split('**').map((part,index)=>pieces(part,index%2===1))));
    }
    function storyView(story,words){
      glossary=new Map((Array.isArray(story.glossary)?story.glossary:[]).filter(item=>item&&item.w&&item.m)
        .map(item=>[String(item.w).replace(/^['’-]+|['’-]+$/g,'').toLocaleLowerCase(ctx.target),String(item.m)]));
      let showTr=false;const tr=h('div',{class:'v2-ai-translation',hidden:true},String(story.translation||'').split(/\n{2,}/).map(p=>h('p',{text:p})));
      const trBtn=h('button',{type:'button',class:'ui-button ui-button-secondary',onclick:()=>{showTr=!showTr;tr.hidden=!showTr;trBtn.textContent=t(showTr?'hideTranslation':'showTranslation');}},t('showTranslation'));
      const listenBtn=h('button',{type:'button',class:'ui-button ui-button-secondary',onclick:()=>{
        if(reading){stopSpeaking();reading=false;listenBtn.textContent=t('listen');return;}
        reading=true;listenBtn.textContent=t('stopListen');speak(story.text.replace(/\*\*/g,'').replace(/\n+/g,' '),{onend:()=>{reading=false;listenBtn.textContent=t('listen');}});
      }},t('listen'));
      const quiz=quizView(story);
      return h('div',{},h('div',{class:'v2-card'},h('h2',{text:String(story.title||'')}),textNodes(story.text,words),h('p',{class:'v2-muted',text:t('tapWord')}),
        h('div',{class:'v2-actions'},listenBtn,trBtn),tr),quiz?h('div',{class:'v2-card v2-ai-quiz'},quiz):null);
    }
    function quizView(story){
      const questions=(Array.isArray(story.quiz)?story.quiz:[]).filter(q=>q&&Array.isArray(q.options)&&q.options.length>=2&&Number.isInteger(q.answer)&&q.options[q.answer]!=null);
      if(!questions.length)return null;
      const picked=new Map(),result=h('p',{class:'v2-ai-score',role:'status',hidden:true});
      const blocks=questions.map((q,qi)=>h('fieldset',{class:'v2-ai-q'},h('legend',{lang:ctx.target,text:q.q}),
        q.options.map((option,oi)=>h('label',{class:'v2-ai-opt'},h('input',{type:'radio',name:'story-q'+qi,onchange:()=>picked.set(qi,oi)}),' ',h('span',{lang:ctx.target,text:option})))));
      const check=h('button',{type:'button',class:'ui-button',onclick:async()=>{
        let right=0;const wrong=[];
        questions.forEach((q,qi)=>{
          const fs=blocks[qi],ok=picked.get(qi)===q.answer;if(ok)right++;
          else wrong.push({said:q.options[picked.get(qi)]??'—',better:q.options[q.answer],note:q.q,word:''});
          fs.querySelectorAll('.v2-ai-opt').forEach((label,oi)=>{label.classList.toggle('right',oi===q.answer);label.classList.toggle('wrong',oi===picked.get(qi)&&!ok);label.querySelector('input').disabled=true;});
        });
        check.disabled=true;result.hidden=false;result.textContent=fill(t('quizDone'),{n:right,m:questions.length});
        await AI().logMistakes('story',wrong.filter(x=>x.said!=='—'));
      }},t('checkAnswers'));
      return section(t('quiz'),blocks,check,result);
    }
    cleanup=()=>{stopSpeaking();chooser.close();};
    paintWords();
    return kit.page(kit.heading(t('storyPage')),h('div',{class:'v2-card'},h('p',{class:'v2-muted',text:ctx.level}),chooser.chips,chooser.count,h('div',{class:'v2-actions'},button)),state,holder);
  }

  /* ---------- sentence correction ---------- */
  // A word is checked as soon as it is finished (a space or a mark after it); the right spelling fades in at the bottom, stays a moment and fades out.
  // When the sentence is checked, a better one fades in and stays; a tap puts it in the box.
  function sentenceScreen(){
    const h=kit.h;
    if(!ensureWords())return kit.page(kit.heading(t('sentencePage')),needWordsCard());
    const ctx=AI().context();
    let word=null,spellSeq=0,popTimer=0;const checked=new Map();
    const pickWord=()=>{const pool=ctx.words.filter(w=>w!==word);word=pool[Math.floor(Math.random()*pool.length)]||ctx.words[0];};
    pickWord();
    const target=h('strong',{class:'v2-ai-target',lang:ctx.target,text:word}),state=h('div',{role:'status','aria-live':'polite',hidden:true});
    const box=h('textarea',{class:'ui-input v2-ai-sentence',rows:'3',placeholder:t('sentencePh'),'aria-label':t('sentencePh'),lang:ctx.target,autocapitalize:'off',autocorrect:'off',spellcheck:'false'});
    const popup=h('div',{class:'v2-ai-popup',role:'status','aria-live':'polite'});
    document.body.append(popup);
    function showPopup(text,{sticky=false,onclick=null,cls=''}={}){
      clearTimeout(popTimer);popup.className='v2-ai-popup '+cls;popup.textContent='';popup.append(text);
      popup.onclick=onclick;popup.style.pointerEvents=onclick?'auto':'none';
      popup.classList.remove('show');void popup.offsetWidth;popup.classList.add('show');          // fade in
      if(!sticky)popTimer=setTimeout(()=>popup.classList.remove('show'),1900);                    // a moment later: fade out
    }
    async function spellWord(token){
      const key=token.toLocaleLowerCase(ctx.target);
      let r=checked.get(key);
      if(!r){
        const seq=++spellSeq;
        try{r=await AI().call('spell',{...ctx,sentence:box.value,word:token});}catch(_){return;}
        if(seq!==spellSeq&&!box.value.includes(token))return;
        checked.set(key,r);
      }
      if(r&&r.ok===false&&r.correct&&r.correct.toLocaleLowerCase(ctx.target)!==key){
        showPopup(r.correct,{cls:'spell'});
        AI().logMistakes('sentence',[{said:token,better:r.correct,note:'',word}]);
      }
    }
    box.addEventListener('input',()=>{
      const value=box.value,m=/([\p{L}\p{M}'’-]+)[\s.,;:!?]$/u.exec(value);
      if(m&&m[1].length>1)spellWord(m[1]);
    });
    async function checkSentence(){
      const sentence=box.value.trim();if(!sentence)return;
      checkBtn.disabled=true;status(state,t('checking'));
      try{
        const r=await AI().call('improve',{...ctx,sentence,word});
        status(state,'');
        const better=String(r.better||'').trim();
        if(r.ok||!better||better===sentence)showPopup(t('perfect'),{cls:'good'});
        else showPopup(h('span',{},h('small',{text:t('betterHint')}),h('br'),better),{sticky:true,cls:'better',onclick:()=>{box.value=better;showPopup(t('applied'),{cls:'good'});box.focus();}});
        const mistakes=Array.isArray(r.mistakes)?r.mistakes:[];
        await AI().logMistakes('sentence',mistakes.map(x=>({...x,word})));
        autoAnalyze();
      }catch(error){showError(state,error,checkSentence);}
      checkBtn.disabled=false;
    }
    const checkBtn=h('button',{type:'button',class:'ui-button',onclick:checkSentence},t('check'));
    const nextBtn=h('button',{type:'button',class:'ui-button ui-button-secondary',onclick:()=>{pickWord();target.textContent=word;box.value='';popup.classList.remove('show');box.focus();}},t('nextWord'));
    cleanup=()=>{clearTimeout(popTimer);popup.remove();};
    return kit.page(kit.heading(t('sentencePage')),h('div',{class:'v2-card'},h('p',{},t('sentenceFor')+' ',target),box,h('div',{class:'v2-actions'},checkBtn,nextBtn)),state);
  }

  // Once enough new mistakes have piled up, the analysis is made by itself; the report arrives in the inbox. Failures are silent (the Inbox button tries again).
  let analyzing=false;
  async function autoAnalyze(){
    if(analyzing)return;analyzing=true;
    try{await AI().analyzeMistakes({minimum:8});}catch(_){}finally{analyzing=false;}
  }

  // The Yapay Zeka section: the cards of the AI features (they used to be on the Study page).
  function aiScreen(){
    const card=(glyph,title,sub,route)=>kit.h('button',{type:'button',class:'v2-study-card',onclick:()=>kit.navigate(route)},
      kit.h('span',{class:'v2-study-glyph','aria-hidden':'true',text:glyph}),kit.h('span',{},kit.h('span',{class:'v2-study-title',text:title}),kit.h('span',{class:'v2-study-sub',text:sub})));
    const cards=[card('💬',t('chatCard'),t('chatSub'),'chat'),card('📖',t('storyCard'),t('storySub'),'story'),card('✍',t('sentenceCard'),t('sentenceSub'),'sentence')];
    const state=kit.h('div',{role:'status','aria-live':'polite',hidden:true}),open=value=>{for(const button of cards)button.disabled=!value;};
    // with an own key and a network the cards work at once; otherwise they wait until the service at this address has answered
    open(!!AI().userKey.get()&&navigator.onLine!==false);
    AI().connected().then(value=>{open(value);if(!value)showError(state,{aiCode:navigator.onLine===false?'offline':'unavailable'},null);});
    return kit.page(kit.heading(t('aiTab')),state,...cards);
  }

  /* ---------- Settings: the user's own Anthropic API key ---------- */
  // A section of the app's settings panel (the same panel the Settings page shows), drawn here with plain DOM so the app's markup holds no key field.
  // The field never shows a saved key: only its first and last characters, as a hint of which key is in use.
  function mountKeySettings(){
    const body=document.querySelector('.settings-panel-body');
    if(!body||document.getElementById('aiKeyControls'))return;
    const el=(tag,props={},...kids)=>{const node=document.createElement(tag);Object.assign(node,props);node.append(...kids);return node;};
    const summary=el('summary'),hint=el('p',{className:'settings-hint'}),stored=el('p',{className:'settings-hint'});
    const provider=el('select',{className:'ui-input',id:'aiProviderField'});
    for(const value of AI().userKey.providers)provider.append(el('option',{value}));
    const providerLabel=el('label',{htmlFor:'aiProviderField'});
    const input=el('input',{type:'password',className:'ui-input',autocomplete:'off',spellcheck:false,id:'aiKeyField'});
    input.setAttribute('autocapitalize','off');
    const note=el('p',{className:'settings-hint'});note.setAttribute('role','status');note.setAttribute('aria-live','polite');
    const save=el('button',{type:'button',className:'ui-button'}),test=el('button',{type:'button',className:'ui-button ui-button-secondary'}),remove=el('button',{type:'button',className:'ui-button ui-button-secondary'});
    const section=el('details',{id:'aiKeyControls',className:'settings-row'},summary,providerLabel,provider,hint,input,el('div',{className:'ui-panel-actions'},save,test,remove),stored,note);
    const say=text=>{note.textContent=text||'';};
    function paint(){
      const gemini=AI().userKey.provider()==='gemini';
      summary.textContent=t('keyTitle');providerLabel.textContent=t('keyProvider');provider.value=AI().userKey.provider();
      for(const option of provider.options)option.textContent=t(option.value==='gemini'?'provGemini':'provAnthropic');
      hint.textContent=t(gemini?'keyHintGemini':'keyHint');input.placeholder=t(gemini?'keyPhGemini':'keyPh');input.setAttribute('aria-label',t('keyTitle'));
      save.textContent=t('keySave');test.textContent=t('keyTest');remove.textContent=t('keyRemove');
      const masked=AI().userKey.masked();stored.textContent=masked?fill(t('keyStored'),{k:masked}):t('keyNone');
      test.disabled=remove.disabled=!masked;
    }
    save.addEventListener('click',()=>{
      const value=input.value.trim();if(!value){input.focus();return;}
      AI().userKey.set(value);input.value='';paint();
      say(AI().userKey.provider()==='gemini'||/^sk-ant-/.test(value)?t('keySaved'):t('keyOdd'));
    });
    input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();save.click();}});
    provider.addEventListener('change',()=>{AI().userKey.setProvider(provider.value);input.value='';say('');paint();});
    remove.addEventListener('click',()=>{AI().userKey.clear();paint();say(t('keyRemoved'));});
    test.addEventListener('click',async()=>{                       // the smallest task, so a test costs next to nothing
      test.disabled=true;say(t('keyTesting'));
      try{await AI().call('spell',{target:'fr',level:'A1',sentence:'Bonjour ',word:'Bonjour'});say(t('keyOk'));}
      catch(error){say(errorText(error));}
      test.disabled=false;
    });
    paint();
    body.insertBefore(section,document.getElementById('backupControls'));
    window.addEventListener('vocvoc-language-applied',paint);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountKeySettings);else mountKeySettings();

  /* ---------- hooks for screens.js ---------- */
  const ROUTES={
    ai:{tab:'ai',title:'aiTab',build:aiScreen},
    inbox:{tab:'profile',title:'inboxTitle',build:inboxScreen},
    chat:{tab:'ai',title:'chatPage',build:chatScreen},
    story:{tab:'ai',title:'storyPage',build:storyScreen},
    sentence:{tab:'ai',title:'sentencePage',build:sentenceScreen}
  };
  window.VocVocAIScreens=Object.freeze({
    routes:Object.keys(ROUTES),
    tabOf:route=>ROUTES[route]?.tab,
    title:(route,toolkit)=>{kit=toolkit;return t(ROUTES[route].title);},
    build(route,toolkit){kit=toolkit;this.leave();return ROUTES[route].build();},
    leave(){try{cleanup?.();}catch(_){}cleanup=null;},
    label:toolkit=>{kit=toolkit;return t('inbox');}
  });
})();
