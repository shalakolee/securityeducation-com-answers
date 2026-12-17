// Rise Review Sheet • browser console script 3.4 • matching arrows, sorting and playback speed
// In the course tab, target the /scormcontent/index.html lesson frame
// in developer tools. Run this whole file in its console. Rerun to refresh.
// The panel lives in the lesson. Close it with ×. No LMS actions are issued.
(() => {
  "use strict";

  const HOST = location.hostname;
  const isModule = host => /^custom-module-\d+\.ws01-securityeducation\.com$/i.test(host);
  const STORAGE_KEY = "rise-review-bridge-v2-records";
  const PANEL_ID = "rise-review-local-panel";
  const hint = 'In your browser’s developer tools, select the lesson frame with /scormcontent/index.html in its URL, then run the script again in that frame’s console.';

  // The shell is cross-origin. A DevTools snippet cannot inject itself into it
  // or its children via @match. A same-origin player can reach the lesson.
  function findLesson(win) {
    try {
      if (!isModule(win.location.hostname) || win.location.protocol !== "https:") return null;
      if (/\/scormcontent\/index\.html$/i.test(win.location.pathname)) return win;
      for (let i = 0; i < win.frames.length; i++) {
        const found = findLesson(win.frames[i]);
        if (found) return found;
      }
    } catch { /* Skip inaccessible frames. */ }
    return null;
  }

  const lesson = findLesson(window);
  if (!lesson || !lesson.document.body) {
    console.warn("Rise Review: no accessible Rise lesson.", hint);
    return;
  }
  const doc = lesson.document;
  const existing = doc.getElementById(PANEL_ID);
  // Replace the older snippet, including its listeners, without reloading the lesson.
  existing?.shadowRoot?.querySelector('[data-action="close"]')?.click();
  if (doc.getElementById(PANEL_ID)) return;

  const clean = value => String(value ?? "").replace(/\s+/g, " ").trim();
  const unique = values => [...new Set(values.map(clean).filter(Boolean))];
  function isVisible(el) {
    // Elements may come from another Window, with its own Element constructor.
    if (el?.nodeType !== 1 || el.closest('nav,aside,[role="navigation"],[hidden],[inert],[aria-hidden="true"],#' + PANEL_ID)) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.bottom <= 0 || r.top >= lesson.innerHeight ||
        r.right <= 0 || r.left >= lesson.innerWidth) return false;
    if (el.checkVisibility && !el.checkVisibility({opacityProperty:true, visibilityProperty:true})) return false;
    const style = lesson.getComputedStyle(el);
    return style.display !== "none" && style.visibility === "visible" && style.opacity !== "0";
  }
  function visibleText(el) {
    return isVisible(el) ? clean(el.innerText ?? el.textContent) : "";
  }
  const words = text => clean(text).normalize("NFKC").toLowerCase().replace(/[’‘']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const answerWords = text => words(text).replace(/^(?:(?:option|answer|choice) )?\d+\s*/, "");
  const control = 'button,label,[role=button],[role=radio],[role=checkbox],[role=option]';
  function answerCard(el, expected) {
    const single = node => isVisible(node) && (words(visibleText(node)) === expected || answerWords(visibleText(node)) === expected);
    const button = el.closest(control);
    if (button && single(button)) return button;
    // In a scenario the number and answer may be siblings in a plain card.
    let card = el;
    while (card.parentElement && card.parentElement !== doc.body && single(card.parentElement)) {
      card = card.parentElement;
      if (card.matches("li,[tabindex]") || /^\s*\d+/.test(visibleText(card))) break;
    }
    return card;
  }

  // Read the same published language resource as Rise. Parse JSON as data only.
  let entries=[], indexStatus="Loading course data…", current=null, explanation="";
  const marked=new Set();
  function richText(value){
    if(typeof value!=="string")return "";
    const plain=value.replace(/<\/?(?:span|strong|em|i|b|u|a|sup|sub)\b[^>]*>/gi,"").replace(/<[^>]*>/g," ");
    if(plain.includes("&")){
      const temp=doc.createElement("textarea");
      try{
        temp.innerHTML=plain.replace(/</g,"&lt;");
        return clean(temp.value);
      }catch{ /* Some pages require Trusted Types. Use plain-text decoding below. */ }
    }
    return clean(plain.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity,key)=>{
      if(key.startsWith("#")){
        const n=key[1].toLowerCase()==="x"?parseInt(key.slice(2),16):Number(key.slice(1));
        return n>0&&n<=1114111?String.fromCodePoint(n):"";
      }
      return ({amp:"&",lt:"<",gt:">",nbsp:" ",apos:"'",quot:'"',rsquo:"’",lsquo:"‘",rdquo:"”",ldquo:"“",
        ndash:"–",mdash:"—",hellip:"…",copy:"©",bull:"•"})[key]??entity;
    })).replace(/\s+([.,!?])/g,"$1");
  }
  function buildIndex(course){
    const result=[];
    function visit(obj,lessonName){
      if(!obj||typeof obj!=="object")return;
      if(Array.isArray(obj)){for(const child of obj)visit(child,lessonName);return;}
      if(obj.variant==="sorting" && Array.isArray(obj.piles) && Array.isArray(obj.items)){
        const piles=new Map(obj.piles.filter(p=>p?.id!=null).map(p=>[String(p.id),richText(p.title)]));
        const names=[...piles.values()];
        if(names.length>1 && names.every(name=>words(name)) && new Set(names.map(words)).size===names.length){
          for(const card of obj.items){
            const question=richText(card.title),target=piles.get(String(card.pileId));
            if(!words(question)||!target)continue;
            result.push({kind:"Card sorting",lessonName,question,target,
              options:names.map(text=>({text,good:text===target}))});
          }
        }
        return;
      }
      if(obj.type==="MATCHING" && Array.isArray(obj.answers)){
        const rows=obj.answers.map(a=>({left:richText(a.title),right:richText(a.matchTitle)}));
        if(rows.length && rows.every(r=>words(r.left)&&words(r.right))){
          result.push({kind:"Matching",lessonName,question:richText(obj.title)||"Match the pairs",rows,
            options:rows.map(r=>({text:r.left+" → "+r.right,good:true}))});
        }
        return;
      }
      const dialogue=obj.type==="dialogue" && obj.responses?.length>1;
      const multi=obj.type==="MULTIPLE_RESPONSE";
      if(dialogue || ((multi||["MULTIPLE_CHOICE","TRUE_FALSE"].includes(obj.type))&&Array.isArray(obj.answers))){
        const list=dialogue?obj.responses:obj.answers;
        const question=richText(dialogue?obj.description:obj.title);
        const ids=multi ? (Array.isArray(obj.corrects)?obj.corrects:[]) :
          (typeof obj.correct==="string" && obj.correct?[obj.correct]:[]);
        const hasRetry=dialogue&&list.some(c=>c.action==="tryAgain");
        const options=list.map(c=>({
          text:richText(dialogue?c.description:c.title),
          good:dialogue ? hasRetry && c.action==="continue" : ids.length?ids.includes(c.id):c.correct===true,
          feedback:richText(c.feedback)
        }));
        const good=options.filter(c=>c.good);
        if(question && good.length && (multi || good.length===1) && (!ids.length||good.length===ids.length)
           && options.every(c=>words(c.text)) && new Set(options.map(c=>words(c.text))).size===options.length){
          const why=richText(obj.feedbackCorrect)||good.map(c=>c.feedback).filter(Boolean).join(" ");
          result.push({question,options,lessonName,why,kind:dialogue?"Scenario":multi?"Select all that apply":"Single choice"});
        }
      }
      for(const child of Object.values(obj))visit(child,lessonName);
    }
    for(const lessonData of course.lessons||[])visit(lessonData,richText(lessonData.title));
    return result;
  }
  let generation=0, requestedLocale="";
  function locale(){
    // Rise may remove its JSONP script element as soon as it resolves.
    const scripts=[...doc.scripts];
    const refs=[...scripts.map(s=>s.src),...(lesson.performance?.getEntriesByType?.("resource")||[]).map(r=>r.name)];
    const folder=new URL("./locales/",doc.location.href).href;
    for(const ref of refs.reverse()){
      if(!ref.startsWith(folder))continue;
      const suffix=ref.slice(folder.length).match(/^([\w-]+)\.js(?:[?#]|$)/);
      if(suffix)return suffix[1];
    }
    const config=scripts.filter(s=>!s.src).map(s=>s.textContent.match(/window\.i18n\s*=\s*(\{[^;]*?\})\s*;/)?.[1]).find(Boolean);
    if(config){
      try{
        const settings=JSON.parse(config);
        const language=doc.documentElement.lang.toLowerCase();
        const best=settings.available?.find(x=>typeof x==="string"&&x.toLowerCase()===language)||settings.default;
        if(typeof best==="string"&&/^[\w-]+$/.test(best))return best;
      }catch{}
    }
    return "en";
  }
  function decode(value){
    const buffer=Uint8Array.from(lesson.atob(value),c=>c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(buffer));
  }
  function parseData(text){
    const source=text.trim();
    if(source.startsWith("{"))return JSON.parse(source);
    const data=source.match(/__resolveJsonp\(\s*["']course:[\w-]+["']\s*,\s*["']([a-zA-Z0-9+/=]+)["']\s*\)/);
    if(!data)throw Error("Unrecognized course format");
    return decode(data[1]);
  }
  async function loadCourse(lang=locale()){
    const version=++generation;
    requestedLocale=lang;
    entries=[];indexStatus="Loading course data…";
    try{
      let payload;
      for(const el of doc.querySelectorAll("script:not([src])")){
        const src=el.textContent;
        if(el.type==="application/json"&&/"lessons"\s*:/.test(src)){
          try{const obj=JSON.parse(src);if(Array.isArray((obj.course||obj).lessons)){payload=obj;break;}}catch{}
        }
        const inline=src.match(/__resolveJsonp\(\s*["']course:([\w-]+)["']\s*,\s*["']([a-zA-Z0-9+/=]+)["']/);
        if(inline&&inline[1]===lang){payload=decode(inline[2]);break;}
      }
      if(!payload){
        const url=new URL("./locales/"+lang+".js",doc.location.href);
        const res=await lesson.fetch(url.href,{mode:"same-origin",credentials:"same-origin",redirect:"error",signal});
        if(!res.ok)throw Error("Course file returned "+res.status);
        payload=parseData(await res.text());
      }
      if(version!==generation||signal.aborted)return;
      entries=buildIndex(payload.course||payload);
      const n=entries.filter(e=>e.target).length;
      const parts=[(entries.length-n)+" questions",n+" cards"].filter(t=>!t.startsWith("0 ")).map(t=>t.startsWith("1 ")?t.slice(0,-1):t);
      indexStatus=entries.length ? parts.join(" · ")+" · "+lang : "No supported questions found";
    }catch(err){
      if(version!==generation||signal.aborted)return;
      indexStatus="Course data unavailable · "+err.message;
    }
    refresh(true);
  }
  function setHighlight(cards=[]){
    for(const old of marked)if(!cards.includes(old))old.removeAttribute("data-rise-review-highlight");
    marked.clear();
    for(const card of cards){
      if(!card.hasAttribute("data-rise-review-highlight"))card.setAttribute("data-rise-review-highlight","true");
      marked.add(card);
    }
  }
  // Resolve the visible card separately from the category labels. Several cards
  // can share the same screen position when the app renders the entire stack.
  const sortingScope='[aria-label*="sorting activity" i], [class*="block-sorting"], [class*="sorting-activity"]';
  function frontCard(el){
    if(!doc.elementFromPoint)return true;
    const r=el.getBoundingClientRect();
    const x=(Math.max(0,r.left)+Math.min(lesson.innerWidth,r.right))/2;
    const y=(Math.max(0,r.top)+Math.min(lesson.innerHeight,r.bottom))/2;
    const top=doc.elementFromPoint(x,y);
    return !!top && (top===el || el.contains(top) || top.contains(el));
  }
  function dropZone(label,key){
    // Enlarge the outline to the tile without ever covering adjacent categories.
    let node=label;
    while(node.parentElement && node.parentElement!==doc.body){
      if(node.matches('button,[role=button],[data-droppable-id],[data-rbd-droppable-id]'))break;
      const parent=node.parentElement;
      if(words(visibleText(parent))!==key || parent.matches(sortingScope))break;
      node=parent;
    }
    return node;
  }
  function findSorting(entries,labels){
    const candidates=[];
    const visibleKeys=new Map();
    for(const {el,text} of labels){
      const k=words(text);
      if(!visibleKeys.has(k))visibleKeys.set(k,[]);
      visibleKeys.get(k).push(el);
    }
    for(const entry of entries){
      if(!entry.target)continue;
      for(const el of visibleKeys.get(words(entry.question))||[]){
        const scope=el.closest('[aria-label*="sorting activity" i]') ||
          el.closest('.block-sorting,.sorting-activity') || el.closest(sortingScope);
        const destinations=entry.options.map(opt=>{
          const key=words(opt.text);
          const all=visibleKeys.get(key)||[];
          const within=scope?all.filter(n=>scope.contains(n)):[];
          const zones=new Set((within.length?within:all).map(n=>dropZone(n,key)));
          return {opt,card:zones.size===1?[...zones][0]:null};
        });
        if(!scope && !destinations.every(d=>d.card))continue;
        candidates.push({entry,el,destinations});
      }
    }
    if(!candidates.length)return null;
    const front=candidates.filter(c=>frontCard(c.el));
    const eligible=front.length?front:candidates;
    const keys=new Set(eligible.map(c=>words(c.entry.question)+"|"+words(c.entry.target)));
    if(keys.size!==1)return null;
    const {entry,destinations}=eligible[0];
    const target=destinations.find(d=>d.opt.good)?.card;
    return {entry,target};
  }
  function updateHighlight(blocks,root){
    current=null;explanation="";
    const nodes=new Set(blocks.map(b=>b.el));
    for(const el of root.querySelectorAll(control))if(isVisible(el))nodes.add(el);
    if(entries.some(e=>e.target||e.rows)){
      // Include text with sibling drag handles, which the paragraph filter skips.
      for(const el of root.querySelectorAll('[draggable=true],[role=option],[data-rbd-droppable-id],[class*="sorting"],[class*="matching"],[aria-label*="sorting activity" i] *')){
        if(isVisible(el))nodes.add(el);
      }
    }
    const labels=[...nodes].map(el=>({el,text:visibleText(el)})).filter(o=>o.text);
    const sorting=findSorting(entries,labels);
    if(sorting){
      current=sorting;
      setHighlight(sorting.target?[sorting.target]:[]);
      return;
    }
    const textKeys=labels.map(o=>words(o.text));
    const byText=new Map();
    for(const label of labels){
      for(const k of new Set([words(label.text),answerWords(label.text)])){
        if(!byText.has(k))byText.set(k,[]);
        byText.get(k).push(label);
      }
    }
    const matches=[];
    for(const entry of entries){
      if(entry.target)continue;
      const q=words(entry.question).replace(/^question \d+ of \d+ /,"").replace(/ select all that apply$/,"");
      const promptFound=textKeys.some(t=>t===q||t.includes(q)||(t.length>34&&q.includes(t)));
      if(entry.rows){
        const seen=entry.rows.flatMap(r=>[r.left,r.right]).filter(t=>byText.has(words(t))).length;
        if((promptFound&&seen>=1)||seen>=Math.min(3,entry.rows.length*2)){
          matches.push({entry,pairs:[],rank:(promptFound?10:0)+seen});
        }
        continue;
      }
      const pairs=[];
      for(const opt of entry.options){
        const key=words(opt.text);
        const candidates=byText.get(key)||[];
        const cards=new Set(candidates.map(o=>answerCard(o.el,key)));
        const outer=[...cards].filter(c=>![...cards].some(other=>other!==c&&other.contains(c)));
        if(outer.length===1)pairs.push({opt,card:outer[0]});
      }
      const full=pairs.length===entry.options.length;
      if((promptFound&&pairs.length) || (full&&entry.options.some(o=>words(o.text).length>=18))){
        matches.push({entry,pairs,rank:(promptFound?10:0)+(full?5:0)+pairs.length});
      }
    }
    matches.sort((a,b)=>b.rank-a.rank);
    if(matches.length && matches[0].rank!==matches[1]?.rank){
      const {entry,pairs}=matches[0];
      pairs.sort((a,b)=>{const x=a.card.getBoundingClientRect(),y=b.card.getBoundingClientRect();
        return x.top-y.top||x.left-y.left||((a.card.compareDocumentPosition(b.card)&4)?-1:1);});
      current={entry,pairs};
      if(entry.rows){syncLinks(entry.rows,byText);setHighlight();return;}
      explanation=entry.why || (entry.kind==="Scenario"?"This response advances the scenario.":"The course marks this response as correct.");
      setHighlight(pairs.filter(p=>p.opt.good).map(p=>p.card));
      return;
    }
    const feedback=unique(blocks.map(b=>/^correct answer\s*:\s*(.+)$/i.exec(b.text)?.[1]));
    if(feedback.length===1){
      const cards=labels.filter(o=>o.el.matches(control)&&answerWords(o.text)===words(feedback[0]));
      if(cards.length===1){explanation="The course identifies this answer in its feedback.";setHighlight([cards[0].el]);return;}
    }
    setHighlight();
  }
  function safeUrl(value) {
    try {
      const url = new URL(value);
      if (url.hostname !== HOST || url.protocol !== "https:") return "";
      const route = url.hash.match(/^#\/lessons\/[\w-]+/)?.[0] || "";
      return url.origin + url.pathname + route;
    } catch { return ""; }
  }
  // Number badges and inner paragraphs can duplicate the same answer.
  function choiceLabel(text) {
    return clean(text).replace(/^(?:(?:option|answer|choice) )?[1-9]\d?[.)]?\s*(?=[A-Za-z“"‘])/i, "");
  }
  // Playback telemetry is independent of anything recorded by the LMS.
  let activeVideo=null;
  const changedSpeeds=new Map();
  function restoreSpeed(v){
    const prior=changedSpeeds.get(v);
    if(!prior)return;
    // Respect subsequent changes made in the native player.
    if(v.playbackRate===prior.applied)v.playbackRate=prior.original;
    changedSpeeds.delete(v);
  }
  function chooseSpeed(card,rate){
    const v=activeVideo;
    if(!v || !isVisible(v) || !card.isConnected){
      refresh(true);
      show("Bring the video into view and try again.",true);
      return;
    }
    const previous=changedSpeeds.get(v);
    const original=previous?.applied===v.playbackRate?previous.original:v.playbackRate;
    try{
      if(rate===null)restoreSpeed(v);
      else {
        v.playbackRate=rate;
        if(v.playbackRate===original)changedSpeeds.delete(v);
        else changedSpeeds.set(v,{original,applied:v.playbackRate});
      }
    }catch{
      show("This player declined the speed change.",true);
      return;
    }
    paintVideo(card,videoStats(v));
    if(rate!==null && v.playbackRate!==rate)show("Player is using "+v.playbackRate+"×.",true);
  }
  function clockText(sec){
    if(!Number.isFinite(sec))return "–:––";
    const n=Math.max(0,Math.floor(sec));
    return Math.floor(n/60)+":"+String(n%60).padStart(2,"0");
  }
  function videoStats(v){
    const duration=Number.isFinite(v.duration)&&v.duration>0?v.duration:null;
    const elapsed=v.currentTime||0,rate=v.playbackRate||1;
    const remaining=duration?Math.ceil(Math.max(0,duration-elapsed)/rate):null;
    const state=v.error?"Playback error":v.ended?"Playback ended":v.paused?"Paused":v.readyState<3?"Loading":"Playing";
    return {elapsed,duration,rate,remaining,state};
  }
  function videoDetail(s){
    return s.state+" · "+s.rate+"×"+(s.remaining===null||s.state==="Playback ended"?"":" · "+clockText(s.remaining)+" left at this speed");
  }
  function paintVideo(el,s){
    el.querySelector(".position").textContent=clockText(s.elapsed)+" / "+clockText(s.duration);
    el.querySelector(".rate").textContent=videoDetail(s);
    const meter=el.querySelector("progress");
    if(s.duration){meter.max=s.duration;meter.value=s.elapsed;}
    else meter.removeAttribute("value");
    for(const b of el.querySelectorAll("[data-speed]")){
      b.setAttribute("aria-pressed",String(Number(b.dataset.speed)===s.rate));
    }
    const reset=el.querySelector('[data-action="restore"]');
    if(reset)reset.disabled=!changedSpeeds.has(activeVideo);
  }
  function tickVideo(e){
    const change=changedSpeeds.get(e.target);
    if(e.type==="ratechange" && change && e.target.playbackRate!==change.applied){
      changedSpeeds.delete(e.target);
      if(e.target===activeVideo)show("Player speed changed to "+e.target.playbackRate+"×.");
    }
    if(e.target!==activeVideo || savedView)return;
    const card=content.querySelector(".videoInfo");
    if(card)paintVideo(card,videoStats(activeVideo));
  }
  function analyze() {
    const root = doc.querySelector('main,[role="main"]') || doc.body;
    const visible = selector => [...root.querySelectorAll(selector)].filter(isVisible);
    const players=visible("video");
    const video=players.find(v=>!v.paused&&!v.ended)||players[0];
    const blocks = [];
    for (const el of visible("h1,h2,h3,h4,p,li,div,span,label,legend,button,strong,small,[role=heading]")) {
      // Prefer a paragraph to its inline fragments, and avoid large wrapper divs.
      if (el.matches("div,li,span") && el.querySelector("h1,h2,h3,h4,p,li,div,button,label,legend")) continue;
      if (el.matches("span,strong,small") && el.parentElement?.closest("p,h1,h2,h3,h4,button,label,legend")) continue;
      const text = visibleText(el);
      if (!text || text.length > 3000 || /^(skip to lesson|close navigation menu|open navigation menu)$/i.test(text)) continue;
      const {top,left,bottom,height} = el.getBoundingClientRect();
      if (!blocks.some(b => b.text === text && Math.abs(b.top-top) < 8 && Math.abs(b.left-left) < 8)) {
        blocks.push({el,text,top,left,cy:(top+bottom)/2,height});
      }
    }
    blocks.sort((a,b) => a.top-b.top || a.left-b.left);
    updateHighlight(blocks, root);
    if(!current?.entry.rows && links.length)syncLinks([],null);
    const textBlocks = unique(blocks.map(b => b.text));
    const prompt = current?.entry.question ||
      textBlocks.find(t => t.includes("?")) ||
      textBlocks.find(t => /\b(match|drag|drop)\b/i.test(t)) ||
      textBlocks.find(t => t.length > 45) || textBlocks[0] || "";

    const choices = [], selected = [];
    for (const el of root.querySelectorAll('input[type=radio],input[type=checkbox],[role=radio],[role=checkbox],button,[role=button]')) {
      if(el.closest('.video-js,.vjs-control-bar,[aria-label="Video player" i]'))continue;
      const labels = [...(el.labels || [])].map(visibleText).filter(Boolean);
      if (!labels.length && !isVisible(el)) continue;
      const text = clean(labels.join(" ") || el.getAttribute("aria-label") || visibleText(el));
      if (!text || /^(play video|pause video|next|previous|continue|submit|restart|close|exit|menu|skip to lesson|(?:open|close) navigation menu|try again)$/i.test(text)) continue;
      if (el.matches('button,[role=button]') && el.hasAttribute("aria-expanded")) continue;
      choices.push(text);
      if (el.checked || el.getAttribute("aria-checked") === "true" || el.getAttribute("aria-pressed") === "true") selected.push(text);
    }

    // Plain numbered cards are common in Rise scenarios.
    if (prompt.includes("?") && choices.length < 2) {
      const cards = blocks.filter(b => /^[1-9]\d?[.)]?\s*[A-Za-z]/.test(b.text) && b.text.length > 5);
      if (cards.length >= 2 && cards.every((card,i) => parseInt(card.text,10) === i+1)) {
        choices.splice(0,choices.length,...cards.map(b=>b.text));
      } else {
        const badges = blocks.filter(b => /^\d{1,2}$/.test(b.text));
        const grouped = badges.map(b => visibleText(b.el.parentElement)).filter(t=>t.length>4 && t.length<700);
        if (grouped.length >= 2 && grouped.every((t,i) => parseInt(t,10) === i+1)) {
          choices.splice(0,choices.length,...grouped);
        }
      }
    }
    // Only present authored pairs. Screen alignment can be randomized.
    const matchingRows=current?.entry.rows||[];

    // "0% COMPLETE" in the sidebar and instructional prose are not feedback.
    const resultState = textBlocks.find(t => /^(incorrect|correct|passed|failed|completed?)[!.]?$/i.test(t)) || "";
    const title = clean(doc.title.split("|")[0]);
    const h1 = clean(root.querySelector("h1")?.innerText);
    const href = safeUrl(lesson.location.href);
    activeVideo=video&&!current&&!marked.size?video:null;
    if(current?.entry.target || current?.entry.rows){
      const sorting=!!current.entry.target;
      return {analyzedAt:new Date().toISOString(),href,route:new URL(href).hash||lesson.location.pathname,
        courseTitle:title,lessonTitle:current.entry.lessonName||h1||title,prompt,
        pageType:sorting?"sorting":"matching",kind:current.entry.kind,textBlocks,
        choices:[],selectedText:"",highlightedAnswer:current.entry.target||"",
        matchingRows,resultState:""};
    }
    if(activeVideo){
      const label=h1||title||"Lesson video";
      return {
        analyzedAt:new Date().toISOString(),href,route:new URL(href).hash||lesson.location.pathname,
        courseTitle:title,lessonTitle:label,prompt:label,pageType:"video",kind:"Video",
        textBlocks,choices:[],selectedText:"",matchingRows:[],resultState:"",
        video:videoStats(activeVideo)
      };
    }
    return {
      analyzedAt: new Date().toISOString(), href,
      route: new URL(href).hash || lesson.location.pathname,
      courseTitle: h1 && title.startsWith(h1 + " - ") ? title.slice(h1.length + 3) : title,
      lessonTitle: h1 || visibleText(visible("h2,h3,[role=heading]")[0]) || title,
      prompt, pageType: current ? "choice" : matchingRows.length ? "matching" : choices.length ? "choice" : "content",
      textBlocks, choices: current ? current.pairs.map(p=>p.opt.text) : unique(choices.map(choiceLabel)), selectedText: unique(selected.map(choiceLabel)).join(" | "),
      highlightedAnswer: current ? current.entry.options.filter(o=>o.good).map(o=>o.text).join(" | ") : [...marked].map(c=>choiceLabel(visibleText(c))).join(" | "),
      kind:current?.entry.kind, explanation,
      matchingRows, resultState
    };
  }

  function loadRecords() {
    const raw = lesson.localStorage.getItem(STORAGE_KEY);
    const records = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(records)) throw new Error("Saved data is not a list. No changes made.");
    return records;
  }

  function csvEscape(value) {
    let s = String(value ?? "");
    if (/^\s*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportRecords(format) {
    // Keep the original records on disk intact. Strip player URL parameters
    // (including launch tokens) from older entries when exporting them.
    const records = loadRecords().map(record => ({
      ...record,
      href: safeUrl(record.href),
      containerHref: safeUrl(record.containerHref),
      route: String(record.route || "").split("?")[0]
    }));
    const fields = ["savedAt","courseTitle","lessonTitle","route","pageType","prompt","textBlocks","choices","selectedText","highlightedAnswer","explanation","matchingRows","resultState","href"];
    let data = JSON.stringify(records, null, 2);
    if (format === "csv") {
      const rows = records.map(record => fields.map(field => {
        let val = record[field];
        if (field === "matchingRows") val = (val || []).map(r => r.left + " => " + r.right);
        return csvEscape(Array.isArray(val) ? val.join(" | ") : val);
      }).join(","));
      data = [fields.join(","), ...rows].join("\r\n");
    }
    const type = format === "csv" ? "text/csv;charset=utf-8" : "application/json";
    const url = lesson.URL.createObjectURL(new lesson.Blob([data], {type}));
    const a = doc.createElement("a");
    a.href = url;
    a.download = "rise-review-sheet-" + Date.now() + "." + format;
    doc.body.appendChild(a);
    a.click();
    a.remove();
    lesson.setTimeout(() => lesson.URL.revokeObjectURL(url), 2000);
  }

  const host = doc.createElement("div");
  const highlightStyle = doc.createElement("style");
  highlightStyle.textContent = `
    [data-rise-review-highlight="true"] {
      outline: 4px solid #00844b !important;
      outline-offset: 2px !important;
      background-color: #dcfce7 !important;
      box-shadow: 0 0 0 7px #fff, 0 4px 20px #053d2466 !important;
      color: #064e3b !important;
    }
  `;
  doc.head.appendChild(highlightStyle);
  host.id = PANEL_ID;
  host.style.cssText = "all:initial;position:fixed;bottom:14px;left:14px;z-index:2147483647;max-width:calc(100vw - 28px);color-scheme:light";
  const ui = host.attachShadow({mode:"open"});
  const controller = new lesson.AbortController();
  const signal = controller.signal;
  // Keep all artwork inside the panel's shadow root. Fixed coordinates are in
  // the lesson viewport, just like getBoundingClientRect(), even in nested frames.
  function vector(parent,tag,attrs) {
    const el=doc.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
    parent.appendChild(el);
    return el;
  }
  const lines=vector(ui,"svg",{"aria-hidden":"true",focusable:"false","data-pair-layer":"",
      style:"position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;overflow:hidden;user-select:none"});
  let arrowsOn=true, links=[], focusedPair=0, lastDrawing="", paintRequest=0;
  function matchTile(text,byText){
    const key=words(text);
    const found=byText.get(key)||[];
    const exact=found.filter(n=>words(n.text)===key);
    const nodes=new Set((exact.length?exact:found).map(({el})=>{
      // Walk out from an inner text span until its parent contains a second item.
      let tile=el;
      for(let p=el.parentElement;p&&p!==doc.body;p=p.parentElement){
        const s=words(visibleText(p));
        if(s!==key&&answerWords(s)!==key)break;
        const r=p.getBoundingClientRect();
        if(r.width>lesson.innerWidth*.64)break;
        tile=p;
      }
      return tile;
    }));
    const tiles=[...nodes].filter(t=>![...nodes].some(p=>p!==t&&p.contains(t)));
    return tiles.length===1?tiles[0]:null;
  }
  function syncLinks(rows,byText){
    links=rows.map(({left,right},i)=>({n:i+1,a:matchTile(left,byText),b:matchTile(right,byText)}));
    if(!links.length)focusedPair=0;
    paintLinks();
  }
  function paintLinks(){
    const w=lesson.innerWidth,h=lesson.innerHeight;
    const getRect=el=>{
      if(!el?.isConnected)return null;
      const r=el.getBoundingClientRect();
      const y=Math.round(r.top+r.height/2);
      if(y<0||y>h||r.width<2||r.height<2||r.right<=0||r.left>=w)return null;
      return {l:Math.round(r.left),r:Math.round(r.right),y};
    };
    const coords=arrowsOn?links.map(t=>({n:t.n,a:getRect(t.a),b:getRect(t.b)})):[];
    const key=JSON.stringify([w,h,focusedPair,coords]);
    if(key===lastDrawing)return;
    lastDrawing=key;lines.replaceChildren();
    if(!coords.length)return;
    const green="#008552",deep="#006640";
    const badge=(group,x,y,n)=>{
      x=Math.max(14,Math.min(w-14,x));
      vector(group,"circle",{cx:x,cy:y,r:12,fill:deep,stroke:"white","stroke-width":2});
      vector(group,"text",{x,y:y+4.2,fill:"white","text-anchor":"middle",
        "font-family":"Arial, sans-serif","font-size":12,"font-weight":"700"}).textContent=String(n);
    };
    // Route long connectors in separate lanes to keep crossing pairs distinct.
    const linked=coords.filter(p=>p.a&&p.b&&Math.abs(p.a.y-p.b.y)>6).sort((x,y)=>x.a.y-y.a.y);
    const active=coords.some(p=>p.n===focusedPair&&(p.a||p.b))?focusedPair:0;
    coords.sort((x,y)=>Number(x.n===active)-Number(y.n===active));
    for(const {n,a,b} of coords){
      if(!a&&!b)continue;
      const selected=n===active;
      const g=vector(lines,"g",{"data-pair":n,opacity:active && !selected ? 0.18 : 1});
      const reversed=a&&b&&a.l>b.l;
      if(a)badge(g,reversed?a.r+17:a.l-17,a.y,n);
      if(b)badge(g,reversed?b.l-17:b.r+17,b.y,n);
      if(!a||!b)continue;
      const dir=reversed?-1:1;
      const gap=reversed?a.l-b.r:b.l-a.r;
      if(gap<16)continue; // Joined cards or narrow mobile columns use the badges.
      // Stagger the two ports so paths going in opposite directions never
      // share a horizontal segment when a pair of rows is transposed.
      const offset=Math.abs(b.y-a.y)>38?10:0;
      const startY=a.y-offset, endY=b.y+offset;
      const x=(reversed?a.l:a.r)-dir*8;
      const end=(reversed?b.r:b.l)-dir*Math.min(21,gap*.35);
      const span=Math.abs(end-x),delta=endY-startY,sy=Math.sign(delta);
      const slot=linked.findIndex(t=>t.n===n);
      const shift=linked.length<2?0:(slot/(linked.length-1)-.5)*Math.min(span*.43,14*(linked.length-1));
      const lane=Math.round((x+end)/2+shift*dir);
      const radius=Math.min(9,Math.abs(delta)/2,Math.abs(lane-x)-1,Math.abs(end-lane)-5);
      let d="M "+x+" "+startY;
      if(Math.abs(delta)>6 && radius>0){
        d+=" H "+(lane-dir*radius)+" Q "+lane+" "+startY+" "+lane+" "+(startY+sy*radius)+
           " V "+(endY-sy*radius)+" Q "+lane+" "+endY+" "+(lane+dir*radius)+" "+endY;
      }
      d+=" L "+(end-dir*4)+" "+endY;
      const head="M "+end+" "+endY+" l "+(-dir*10)+" -6 v 12 Z";
      const ink=selected?deep:green;
      for(const outline of [true,false]){
        const color=outline?"white":ink;
        vector(g,"path",{d,fill:"none",stroke:color,"stroke-width":(selected?4:3)+(outline?4:0),
          "stroke-linecap":"round","stroke-linejoin":"round"});
        vector(g,"path",{d:head,fill:color,stroke:color,"stroke-width":outline?4:1,"stroke-linejoin":"round"});
        vector(g,"circle",{cx:x,cy:startY,r:outline?6:4,fill:color});
      }
    }
  }
  function repaintLinks(){
    if(!links.length||paintRequest||!arrowsOn)return;
    paintRequest=lesson.requestAnimationFrame(()=>{paintRequest=0;paintLinks();});
  }
  function focusPair(n){
    if(focusedPair===n)return;
    focusedPair=n;
    for(const row of ui.querySelectorAll("[data-match-row]")){
      row.classList.toggle("traced",Number(row.dataset.matchRow)===n);
    }
    repaintLinks();
  }
  function tracePointer(e){
    if(!links.length||!arrowsOn)return;
    const node=e.composedPath()[0];
    const row=node.closest?.("[data-match-row]");
    const pair=links.find(p=>p.a?.contains(node)||p.b?.contains(node));
    focusPair(row?Number(row.dataset.matchRow):pair?.n||0);
    if(e.buttons)repaintLinks();
  }
  doc.addEventListener("pointermove",tracePointer,{passive:true,capture:true,signal});
  doc.addEventListener("pointerleave",()=>focusPair(0),{signal});
  doc.addEventListener("scroll",repaintLinks,{passive:true,capture:true,signal});
  lesson.addEventListener("resize",repaintLinks,{passive:true,signal});
  for(const type of ["dragover","dragend","drop","pointerup","transitionend","animationend"])
    doc.addEventListener(type,repaintLinks,{passive:true,capture:true,signal});
  signal.addEventListener("abort",()=>lesson.cancelAnimationFrame(paintRequest),{once:true});
  let timer, noticeTimer, lastKey = "", savedView = false;
  function add(tag, parent, cls="", text="") {
    const el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  const paths = {
    book:"M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15",
    tick:"m5 12 4 4L19 6", save:"M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z",
    refresh:"M20 10a8 8 0 1 0-1 7M20 4v6h-6", close:"m6 6 12 12M6 18 18 6",
    hide:"M5 12h14", expand:"m6 15 6-6 6 6", swap:"M3 8h18l-4-4M21 16H3l4 4",
    copy:"M8 8h12v13H8zM4 16H3V3h12v1", download:"M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
    idea:"M9 18c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9ZM10 21h4"
  };
  function icon(parent,key,size=17) {
    const svg = doc.createElementNS("http://www.w3.org/2000/svg","svg");
    const path = doc.createElementNS(svg.namespaceURI,"path");
    for (const [k,v] of Object.entries({width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",
      "stroke-width":2,"stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":true})) svg.setAttribute(k,v);
    path.setAttribute("d",paths[key]); svg.appendChild(path); parent.appendChild(svg);
  }
  function btn(parent,action,label,key,handler,cls="") {
    const b=add("button",parent,cls);
    b.type="button"; b.dataset.action=action;
    b.title=label; b.setAttribute("aria-label",label);
    if (key) icon(b,key);
    if (!cls.includes("icon")) add("span",b,"",label);
    b.addEventListener("click",async e=>{
      e.stopPropagation();
      try { await handler(b); } catch(err){ show(err.message,true); }
    });
    return b;
  }
  add("style",ui,"",`
    * {box-sizing:border-box}
    [hidden]{display:none!important}
    section {position:relative;font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
      font-variant-numeric:tabular-nums;text-align:left;letter-spacing:normal;color:#192842;
      width:min(354px,calc(100vw - 28px));background:white;box-shadow:0 14px 42px #0c1a3936,0 2px 8px #10234619;
      border:1px solid #cfd8e5;border-radius:18px;overflow:hidden;display:flex;flex-direction:column;
      max-height:min(720px,calc(100vh - 28px));overflow-wrap:anywhere}
    header,nav,footer,.actions,.line,button,.live,.mark,.num {display:flex;align-items:center}
    header {padding:13px 12px 12px 16px;gap:4px;cursor:move;touch-action:none;user-select:none;background:#172a50;color:white}
    .mark {background:#4469e2;border-radius:9px;justify-content:center;width:31px;height:31px;margin-right:5px}
    strong {font-size:16px;letter-spacing:-.35px;font-weight:680;white-space:nowrap}
    .live {gap:5px;color:#c3fbea;font-size:11px;margin:0 auto 0 6px;font-weight:600}
    .live:before {content:"";background:#59ddb5;width:6px;height:6px;border-radius:50%}
    button {font:inherit;font-weight:600;cursor:pointer;background:transparent;border:0;padding:8px 10px;
      color:#485973;gap:7px;justify-content:center;border-radius:9px;min-height:34px}
    button:hover{background:#edf2fb;color:#163db1}
    button:focus-visible,summary:focus-visible{outline:3px solid #6398ff;outline-offset:-3px}
    button:disabled{opacity:.5;cursor:default}
    svg {flex-shrink:0}
    .icon {padding:0;width:32px;height:32px;min-height:32px}
    header button {color:#d6e2ff}
    header button:hover{background:#ffffff22;color:white}
    .body {display:flex;flex-direction:column;min-height:0;overflow:auto}
    nav {border-bottom:1px solid #e0e6ef;padding:0 16px;gap:21px}
    nav button {padding:12px 1px 10px;border-radius:0;border-bottom:3px solid transparent}
    nav button[aria-pressed=true]{border-color:#3056d4;color:#2146ba}
    .count {font-size:11px;border-radius:7px;background:#eaf0fa;color:#394b71;padding:1px 6px}
    article {padding:16px;overflow:auto;overscroll-behavior:contain;min-height:min(145px,35vh);max-height:calc(100vh - 215px);scrollbar-width:thin}
    input {font:inherit;color:inherit;border:1px solid #c9d3e2;border-radius:8px;padding:8px 10px;margin-top:9px;width:100%;background:white}
    .videoInfo {padding:13px;background:#f1f5fd;color:#1b3362;border-radius:12px}
    .position {font-size:19px;letter-spacing:-.4px;font-weight:700}
    .rate {font-size:12.5px;font-weight:550}
    .speeds {display:flex;gap:4px;flex-wrap:wrap;margin-top:12px}
    .speeds button {flex:1 0 auto;white-space:nowrap;padding:5px 6px;min-height:32px;border-radius:7px;background:white;
      border:1px solid #d1dbf0;font-size:12px;color:#233e72}
    .speeds button[aria-pressed=true]{background:#294fca;color:white;border-color:#294fca}
    .speeds button:hover:not(:disabled){border-color:#294fca}
    progress {display:block;width:100%;height:9px;accent-color:#3157ce;margin:9px 0 11px}
    .eyebrow {color:#516887;font-weight:700;font-size:10.5px;letter-spacing:1.15px;text-transform:uppercase}
    h2 {font-size:16px;line-height:1.36;font-weight:660;letter-spacing:-.23px;margin:6px 0 13px}
    .row {display:flex;align-items:flex-start;gap:10px;color:#33425b;background:#f6f8fc;
      padding:10px;border:1px solid #e5eaf2;border-radius:10px;margin-top:6px}
    .arrowControl {width:100%;background:#e5f7ee;color:#006640;justify-content:space-between;margin:8px 0 10px}
    .arrowControl[aria-pressed=false]{background:#edf2fb;color:#435b80}
    .arrowControl::after {content:"On"}
    .arrowControl[aria-pressed=false]::after {content:"Off"}
    [data-match-row] .num {background:#006640;color:white}
    [data-match-row].traced,[data-match-row]:focus-visible{background:#e8f8ef;border-color:#008552}
    .num {font-size:11px;font-weight:700;border-radius:50%;background:#e2e9f4;color:#455d80;
      width:20px;height:20px;justify-content:center;flex:none}
    .chosen {border-color:#5381e6}
    .good {border-color:#8bceb1;background:#e8f8ef;color:#11563c;font-weight:600}
    .good .num {color:white;background:#087850}
    .good>svg {margin-left:auto;color:#087850}
    output,.note {display:block;margin-top:12px;line-height:1.5;color:#475c79;font-size:12.5px}
    output {color:#14593f}
    .line {gap:5px;font-weight:700;margin-bottom:3px}
    details {border-top:1px solid #e5eaf2;margin-top:13px;padding-top:10px}
    details:first-child {margin:0;border:0;padding:0}
    summary {cursor:pointer;color:#435b80;font-weight:600}
    pre {font:inherit;color:#465776;white-space:pre-wrap;margin:8px 0 0}
    footer {border-top:1px solid #e0e6ef;gap:7px;padding:12px 15px;background:#fafbfe;flex-wrap:wrap}
    .primary,.secondary {min-height:38px;flex:1;white-space:nowrap}
    .primary {background:#294fca;color:white}
    .primary:hover {background:#1d3ca4;color:white}
    .secondary {background:white;border:1px solid #d6dfea}
    .danger {font-size:12px;color:#b02c3d}
    .notice {background:#ebf3ff;color:#163e99;font-weight:600;padding:8px 15px;font-size:12px}
    .error {background:#fff0ee;color:#a02a17}
    .mini {width:max-content;max-width:calc(100vw - 28px);border:0;border-radius:26px}
    .mini header {padding:6px 9px;cursor:move}
    .mini strong {font-size:14px}
    .mini [data-action=close],.mini [data-action=dock]{display:none}
    @media(max-width:350px){.live{font-size:0}header{gap:1px;padding:8px}.mark{display:none}strong{margin-right:auto}}
  `);
  const panel=add("section",ui);
  panel.setAttribute("aria-label","Rise Review");
  const header=add("header",panel);
  header.title="Drag to move";
  panel.addEventListener("keydown",e=>e.stopPropagation());
  icon(add("span",header,"mark"),"book",19);
  add("strong",header,"","Rise Review");
  const live=add("span",header,"live","Live");
  const body=add("div",panel,"body");
  const nav=add("nav",body);
  const now=btn(nav,"current","Current",null,()=>switchView(false));
  const saved=btn(nav,"saved","Saved",null,()=>switchView(true));
  const badge=add("span",saved,"count","0");
  const guide=btn(nav,"guide","Guide",null,()=>switchView("guide"));
  const total=add("span",guide,"count","…");
  const content=add("article",body);
  const notice=add("div",body,"notice");
  notice.setAttribute("role","status");notice.hidden=true;
  const footer=add("footer",body);
  const archive=add("footer",body);
  function show(message,error=false){
    clearTimeout(noticeTimer);
    notice.hidden=false;notice.textContent=message;
    notice.className="notice"+(error?" error":"");
    noticeTimer=setTimeout(()=>notice.hidden=true,4000);
  }
  function draw(a,parent){
    const isQuestion=a.choices?.length || a.prompt?.includes("?");
    add("div",parent,"eyebrow",a.kind || (isQuestion?"Question":a.pageType==="matching"?"Matching":"Lesson"));
    add("h2",parent,"",a.prompt?.replace(/^(?:first|second|third|next|last|final) question:\s*/i,"") || a.lessonTitle || "Waiting for lesson content");
    if(a.video){
      const card=add("div",parent,"videoInfo");
      add("div",card,"position");
      add("progress",card).setAttribute("aria-label","Video playback position");
      add("div",card,"rate");
      if(parent===content){
        const speeds=add("div",card,"speeds");
        speeds.setAttribute("role","group");speeds.setAttribute("aria-label","Playback speed");
        for(const rate of [1,2,4,6,10]){
          const b=btn(speeds,"speed-"+rate,rate+"×",null,()=>chooseSpeed(card,rate));
          b.dataset.speed=String(rate);
        }
        btn(speeds,"restore","Restore",null,()=>chooseSpeed(card,null));
        add("div",parent,"note","High speeds may mute audio. Restore returns to the previous player speed.");
      }
      paintVideo(card,a.video);
    }
    for (const [i,choice] of (a.choices||[]).entries()){
      const hit=(a.highlightedAnswer||"").split(" | ").some(text=>words(choice)===words(text));
      const selected=(a.selectedText||"").split(" | ").includes(choice);
      const row=add("div",parent,"row"+(hit?" good":"")+(selected?" chosen":""));
      add("span",row,"num",String(i+1));
      const text=add("div",row,"",choice);
      if(selected) add("div",text,"eyebrow","Selected");
      if(hit) icon(row,"tick",18);
    }
    if(a.pageType==="sorting"){
      const dest=add("div",parent,"row good");
      icon(dest,"tick",20);
      const label=add("div",dest);
      add("div",label,"eyebrow","Drag to");
      add("strong",label,"",a.highlightedAnswer);
    } else if(a.highlightedAnswer){
      const why=add("output",parent);
      const line=add("div",why,"line");icon(line,"idea",16);
      add("span",line,"","Why this answer");
      for(const val of a.highlightedAnswer.split(" | ")) if(!(a.choices||[]).some(c=>words(c)===words(val)))add("div",why,"",val);
      add("div",why,"",a.explanation);
    } else if(isQuestion && a.choices?.length && !a.resultState) {
      add("div",parent,"note",entries.length?"No unique match. Check Guide or scroll the choices into view.":indexStatus);
    }
    if(a.resultState) add("div",parent,"note","Course feedback · "+a.resultState);
    if(a.matchingRows?.length && parent===content){
      const toggle=btn(parent,"arrows","Show matching arrows",null,b=>{
        arrowsOn=!arrowsOn;
        b.setAttribute("aria-pressed",String(arrowsOn));
        focusPair(0);paintLinks();
      },"arrowControl");
      toggle.setAttribute("aria-pressed",String(arrowsOn));
      toggle.title="Show or hide arrows and paired numbers";
    }
    for(const [i,pair] of (a.matchingRows||[]).entries()){
      const cell=add("div",parent,"row");
      if(parent===content){
        cell.dataset.matchRow=String(i+1);
        cell.tabIndex=0;
        cell.addEventListener("focus",()=>focusPair(i+1));
        cell.addEventListener("blur",()=>focusPair(0));
        cell.classList.toggle("traced",focusedPair===i+1);
      }
      add("span",cell,"num",String(i+1));
      const pairText=add("div",cell);
      add("b",pairText,"",pair.left);
      add("div",pairText,"","→ "+pair.right);
    }
    const details=add("details",parent);
    add("summary",details,"","Lesson text");
    const raw=add("pre",details);
    raw.textContent=[a.lessonTitle,...(a.textBlocks||[])].filter(Boolean).join("\n\n");
  }
  function drawSaved(records) {
    content.replaceChildren();
    if(!records.length){
      add("h2",content,"","No saved pages yet");
      add("div",content,"note","Use Save page in Current to keep a copy of the question, choices and visible lesson text on this device.");
    }
    for (const record of [...records].reverse()){
      const entry=add("details",content);
      add("summary",entry,"",record.prompt || record.lessonTitle || "Saved page");
      add("div",entry,"note",new Date(record.savedAt).toLocaleString());
      entry.addEventListener("toggle",()=>{
        if(entry.open && !entry.querySelector("h2")) draw(record,entry);
      });
    }
    archive.querySelectorAll("button").forEach(b=>b.disabled=!records.length);
  }
  function refresh(force=false) {
    clearTimeout(timer);
    const a=analyze();
    live.textContent=body.hidden && a.highlightedAnswer ? (a.pageType==="sorting"&&a.highlightedAnswer.length<15?"→ "+a.highlightedAnswer:"Matched") : "Live";
    let records=[];
    try { records=loadRecords();badge.textContent=String(records.length); }
    catch(err){badge.textContent="!";show("Storage unavailable. "+err.message,true);}
    total.textContent=entries.length?String(entries.length):indexStatus.startsWith("Loading")?"…":"!";
    guide.title=indexStatus;
    if(savedView==="guide"){
      if(force){
        content.replaceChildren();
        add("div",content,"eyebrow",indexStatus);
        if(entries.length){
          const search=add("input",content);search.type="search";search.placeholder="Search questions and answers";
          search.setAttribute("aria-label",search.placeholder);
          const empty=add("div",content,"note","No matching questions.");empty.hidden=true;
          search.addEventListener("input",()=>{
            let count=0;
            for(const item of content.querySelectorAll("details")){
              item.hidden=!words(item.textContent).includes(words(search.value));
              if(!item.hidden)count++;
            }
            empty.hidden=count>0;
          });
        }
        for(const [i,entry] of entries.entries()){
          const item=add("details",content);
          add("summary",item,"",(i+1)+". "+entry.question);
          add("div",item,"note",entry.lessonName+" · "+entry.kind);
          for(const option of entry.options.filter(o=>o.good)){
            const row=add("div",item,"row good");icon(row,"tick");add("div",row,"",option.text);
          }
          if(entry.why)add("div",item,"note",entry.why);
        }
      }
      return a;
    }
    if(savedView){
      if(force) drawSaved(records);
      return a;
    }
    const key=JSON.stringify([a.route,a.pageType,a.prompt,a.choices,a.selectedText,a.highlightedAnswer,a.resultState,a.matchingRows,a.textBlocks]);
    if(a.video && content.querySelector(".videoInfo"))paintVideo(content.querySelector(".videoInfo"),a.video);
    if(force || key!==lastKey){
      const keepOpen=!force && a.pageType!=="sorting" && content.querySelector("details")?.open;
      const oldScroll=content.scrollTop;
      lastKey=key;content.replaceChildren();draw(a,content);
      if(keepOpen)content.querySelector("details").open=true;
      content.scrollTop=keepOpen?oldScroll:0;
    }
    return a;
  }
  function switchView(view){
    savedView=view;now.setAttribute("aria-pressed",String(!view));saved.setAttribute("aria-pressed",String(view===true));guide.setAttribute("aria-pressed",String(view==="guide"));
    footer.hidden=!!view;archive.hidden=view!==true;content.scrollTop=0;refresh(true);
  }
  function schedule(event){
    if(event?.target===host)return;
    clearTimeout(timer);
    timer=setTimeout(()=>{try{refresh();}catch(err){show(err.message,true);}},180);
  }
  function dock(right){
    Object.assign(host.style,{left:right?"auto":"14px",right:right?"14px":"auto",top:"auto",bottom:"14px"});
  }
  function place(x,y){
    const r=host.getBoundingClientRect();
    const left=Math.max(8,Math.min(lesson.innerWidth-r.width-8,x));
    const top=Math.max(8,Math.min(lesson.innerHeight-r.height-8,y));
    Object.assign(host.style,{left:left+"px",top:top+"px",right:"auto",bottom:"auto"});
  }
  let drag;
  header.addEventListener("pointerdown",e=>{
    if(e.button!==0 || e.target.closest("button"))return;
    const r=host.getBoundingClientRect();
    drag=[e.clientX-r.left,e.clientY-r.top];header.setPointerCapture(e.pointerId);
  });
  header.addEventListener("pointermove",e=>{if(drag)place(e.clientX-drag[0],e.clientY-drag[1]);});
  header.addEventListener("lostpointercapture",()=>drag=null);
  const resizer=lesson.ResizeObserver && new lesson.ResizeObserver(()=>{
    if(host.style.bottom==="auto"){
      const r=host.getBoundingClientRect();place(r.left,r.top);
    }
  });
  resizer?.observe(host);
  btn(header,"dock","Switch sides","swap",()=>dock(host.getBoundingClientRect().left<lesson.innerWidth/2),"icon");
  btn(header,"toggle","Minimize","hide",b=>{
    body.hidden=!body.hidden;panel.classList.toggle("mini",body.hidden);
    b.replaceChildren();icon(b,body.hidden?"expand":"hide");
    b.title=body.hidden?"Expand":"Minimize";b.setAttribute("aria-label",b.title);
    refresh();
  },"icon");
  btn(header,"close","Close until reload","close",()=>{
    clearTimeout(timer);clearTimeout(noticeTimer);observer.disconnect();resizer?.disconnect();
    for(const v of changedSpeeds.keys()){try{restoreSpeed(v);}catch{}}
    setHighlight();highlightStyle.remove();controller.abort();host.remove();
  },"icon");
  btn(footer,"save","Save page","save",()=>{
    const a=refresh();
    if(!a.video&&!a.textBlocks.length&&!a.choices.length)throw Error("No visible lesson content to save.");
    const records=loadRecords();
    records.push({recordId:lesson.crypto.randomUUID(),savedAt:new Date().toISOString(),reason:"snippet",...a});
    lesson.localStorage.setItem(STORAGE_KEY,JSON.stringify(records));
    badge.textContent=String(records.length);show("Page saved on this device.");
  },"primary");
  btn(footer,"copy","Copy","copy",async()=>{
    const a=refresh();
    const text=[a.prompt,a.video&&clockText(a.video.elapsed)+" / "+clockText(a.video.duration)+" · "+videoDetail(a.video),...a.choices.map((c,i)=>(i+1)+". "+c),...a.matchingRows.map(r=>r.left+" → "+r.right),a.highlightedAnswer&&(a.pageType==="sorting"?"Drag to: ":"Suggested answer: ")+a.highlightedAnswer,a.explanation].filter(Boolean).join("\n");
    if(!text)throw Error("No visible prompt to copy.");
    try{await lesson.navigator.clipboard.writeText(text);}
    catch{
      const temp=add("textarea",ui);temp.value=text;temp.style.position="fixed";temp.style.opacity=0;
      try{temp.select();if(!doc.execCommand?.("copy"))throw Error("Clipboard unavailable. Select the text in the panel to copy it.");}
      finally{temp.remove();}
    }
    show("Copied to clipboard.");
  },"secondary");
  btn(footer,"analyze","Refresh","refresh",()=>{if(!entries.length)loadCourse();refresh(true);show("Lesson updated.");},"icon");
  for(const format of ["json","csv"])btn(archive,format,format.toUpperCase(),"download",()=>exportRecords(format),"secondary");
  btn(archive,"clear","Clear all",null,()=>{
    const count=loadRecords().length;
    if(count && lesson.confirm("Clear all "+count+" saved Rise Review pages on this site, including earlier courses?")){
      lesson.localStorage.removeItem(STORAGE_KEY);refresh(true);show("Saved pages cleared.");
    }
  },"danger");
  for(const event of ["timeupdate","pause","playing","ratechange","durationchange","loadedmetadata","ended","error","waiting"])
    doc.addEventListener(event,tickVideo,{capture:true,passive:true,signal});
  doc.body.appendChild(host);
  const observer=new lesson.MutationObserver(changes=>{
    if(changes.some(c=>c.attributeName==="lang"||[...c.addedNodes].some(n=>n.nodeName==="SCRIPT"))){
      const lang=locale();
      if(lang!==requestedLocale)loadCourse(lang);
    }
    schedule();
  });
  observer.observe(doc.head,{childList:true,subtree:true});
  observer.observe(doc.documentElement,{attributes:true,attributeFilter:["lang"]});
  observer.observe(doc.body,{subtree:true,childList:true,characterData:true,attributes:true,
    attributeFilter:["hidden","aria-hidden","aria-checked","aria-pressed","class"]});
  for(const type of ["click","change","drop","dragend","pointerup","scroll","input","transitionend","animationend"])
    doc.addEventListener(type,schedule,{capture:true,passive:true,signal});
  lesson.addEventListener("resize",()=>{
    if(host.style.bottom==="auto"){const r=host.getBoundingClientRect();place(r.left,r.top);}
    schedule();
  },{signal});
  lesson.addEventListener("hashchange",schedule,{signal});
  lesson.addEventListener("storage",e=>{if(e.key===STORAGE_KEY)refresh(savedView);},{signal});
  switchView(false);
  loadCourse();
})();
