(function () {
  var Q = window.QK;
  var site = document.querySelector('.q-site');
  var framed = site.classList.contains('is-framed');
  var hdr = site.querySelector('#hdr');

  Q.initTheme(site);
  Q.initLang(site);
  var choices = hdr.querySelectorAll('details.settings');
  function closePanels(except) {
    choices.forEach(function (box) { if (box !== except) box.open = false; });
  }
  choices.forEach(function (box) {
    box.addEventListener('click',function (ev) {
      closePanels(box);
      if (ev.target.closest('button')) {
        box.open=false;
        box.querySelector('summary').focus({preventScroll:true});
      }
    });
    box.addEventListener('focusout', function (ev) {
      if(ev.relatedTarget && !box.contains(ev.relatedTarget)) box.open=false;
    });
  });
  document.addEventListener('click',function (ev) {
    if (!ev.target.closest('.settings')) closePanels();
  });
  document.addEventListener('keydown',function (ev) {
    var open=hdr.querySelector('details.settings[open]');
    if(open && ev.key==='Escape'){closePanels();open.querySelector('summary').focus({preventScroll:true});}
  });
  function showLanguage() {
    var active=hdr.querySelector('[data-q-lang][aria-pressed="true"]');
    if(!active)return;
    hdr.querySelector('[data-active-lang]').textContent=active.dataset.short;
    hdr.querySelector('.locale summary').setAttribute('aria-label',Q.t('ui.lang')+' · '+active.textContent);
    if(globe)globe.redraw();
  }
  showLanguage();Q.onLang(showLanguage);
  function setSkin(value) {
    if(!['ice','iris','jade'].includes(value))value='ice';
    site.dataset.skin=value;
    if(!framed)document.documentElement.dataset.skin=value;
    hdr.querySelectorAll('[data-paint]').forEach(function(b){b.setAttribute('aria-pressed',String(value===b.dataset.paint));});
    if(globe)globe.redraw();
    if(field)field.recolor();
    site.dispatchEvent(new Event('palettechange'));
  }
  var skin='ice';
  try {skin=localStorage.getItem('qorovul.skin')||skin;}catch(e){}
  setSkin(skin);
  hdr.querySelectorAll('[data-paint]').forEach(function(b){
    b.addEventListener('click',function(){
      setSkin(b.dataset.paint);
      try {localStorage.setItem('qorovul.skin',b.dataset.paint);}catch(e){}
    });
  });
  site.querySelectorAll('[data-wave]').forEach(function (el) { Q.wave(el, parseInt(el.getAttribute('data-wave'), 10)); });
  var scrub = !Q.reduced();
  // Chapters moved by src/motion.js. Everything else fades in once, so nothing stays half visible when scrolling stops.
  if (scrub) site.querySelectorAll('#how .reveal,#problem .reveal,#solution .reveal,#privacy .reveal,#market .reveal').forEach(function (el) { el.classList.remove('reveal'); el.classList.add('sc'); });
  Q.reveal(site);
  Q.counters(site);
  Q.tilt(site);
  Q.pipeline(site.querySelector('[data-pipeline]'));
  Q.bindSounds(site);
  var MODEL_BASE = site.getAttribute('data-models') || '/assets/models/';
  var globeEl = site.querySelector('[data-globe]');
  var globe = globeEl && Q.globe ? Q.globe(globeEl, { world: window.QWORLD || globeEl.getAttribute('data-world'), tip: site.querySelector('.globe-tip'), label: function () { return Q.t('gl.zone'); } }) : null;
  if (globe) globeEl._q = globe;
  // 3D scroll story; falls back to the console demo without WebGL or with reduced motion
  var storyEl = site.querySelector('[data-story]'), story = null;
  var caps = site.querySelectorAll('[data-st-cap]'), railItems = site.querySelectorAll('[data-st-rail]');
  var storyBar = site.querySelector('.story-bar'), storyHint = site.querySelector('.story-hint');
  var hud = site.querySelector('[data-hud]'), hudWord = site.querySelector('[data-hud-word]'), hudPct = site.querySelector('[data-hud-pct]'), hudBar = site.querySelector('[data-hud-bar]'), hudState = site.querySelector('[data-hud-state]');
  var sigTag = site.querySelector('[data-sigtag]'), sigTagText = site.querySelector('[data-sigtag-text]');
  var sfx = Q.storySound();
  // fallback film (no WebGL, lost GL context, reduced motion): a short recording of the 3D story
  var vidFig = site.querySelector('[data-story-video]'), vidShown = false;
  function showVideo() {
    if (vidShown || !vidFig) return;
    var v = vidFig.querySelector('video'), src = v.getAttribute('data-src');
    if (!src && window.QVIDEO) {
      try { var r = atob(window.QVIDEO), u = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); src = URL.createObjectURL(new Blob([u], { type: 'video/mp4' })); } catch (e) {}
    }
    if (!src) { if (document.readyState !== 'complete') window.addEventListener('load', showVideo, { once: true }); return; }
    vidShown = true; v.src = src; vidFig.hidden = false;
    if (Q.reduced()) { v.controls = true; v.loop = false; return; }
    var play = function () { var pr = v.play(); if (pr && pr.catch) pr.catch(function () { v.controls = true; }); };
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) play(); else v.pause(); }); }, { threshold: 0.3 }).observe(v);
    else play();
  }
  var storyOpts = {
    text: function (k) { return Q.t(k); },
    logo: site.querySelector('img[data-logo="dark"]').src,
    onStage: function (s) {
      caps.forEach(function (c) { c.setAttribute('aria-hidden',String(+c.getAttribute('data-st-cap')!==s)); c.classList.toggle('is-on', +c.getAttribute('data-st-cap') === s); });
      railItems.forEach(function (li, idx) {
        li.setAttribute('aria-pressed',String(idx===s)); li.classList.toggle('is-on', idx === s); li.classList.toggle('is-done', idx < s);
        li.classList.toggle('is-threat', idx === s && (s === 2 || s === 3));
      });
      Q.blip(s === 4 ? 'press' : 'hover');
      if (s === 4) Q.chime();
    },
    onProgress: function (p, info) {
      sfx.update(p, info);
      storyBar.style.setProperty('--p', p.toFixed(4)); storyHint.style.opacity = p > 0.04 ? 0 : 1;
      if (!info) return;
      // label that rides with the call on screen
      var L = info.label;
      sigTag.hidden = !L.show;
      if (L.show) {
        sigTag.style.left = (L.x * 100).toFixed(2) + '%'; sigTag.style.top = (L.y * 100).toFixed(2) + '%';
        sigTag.classList.toggle('is-flagged', L.flagged);
        sigTagText.textContent = Q.t(L.flagged ? 'sig.scam' : 'sig.call');
      }
      // the 1% → 100% score while the rack analyses the call
      hud.hidden = !info.hud;
      hud.classList.toggle('is-3d', !!info.monitor);
      if (!info.hud) return;
      var word = Q.t('hud.code'), n = Math.max(1, Math.round(word.length * Math.min(1, info.score / 70)));
      hudWord.textContent = '«' + word.slice(0, n) + (n >= word.length ? '»' : '');
      hudPct.textContent = info.score; hudBar.style.width = info.score + '%';
      hud.classList.toggle('is-done', info.done);
      hudState.textContent = Q.t(info.sent ? 'hud.sent' : info.done ? 'hud.done' : 'hud.work');
    }
  };
  Q.onLang(function () { if (story) story.relabel(); });
  storyOpts.onLost = function () { site.classList.add('no-3d'); showVideo(); };
  storyOpts.onRestored = function () { site.classList.remove('no-3d'); if (window.__qScroll) window.__qScroll(); };
  var storyPin = storyEl ? storyEl.querySelector('.story-pin') : null;
  var MODEL_NAMES = ['district'];
  function modelsReady() {
    if (!window.QMODELS && window.QEMBED) return null; // one-file builds: the models script is still on its way
    if (!window.QMODELS) return { district: MODEL_BASE + 'district.glb' };
    return MODEL_NAMES.every(function (n) { return window.QMODELS[n]; }) ? window.QMODELS : null;
  }
  // the 3D bundle may arrive after this script (one-file builds load heavy parts last): mount when it is there
  function mountStory() {
    if (story || !storyEl || Q.reduced() || !window.QScene) return;
    var models = modelsReady(); if (!models) return;
    storyOpts.models = models;
    story = window.QScene.mount(storyEl.querySelector('.story-pin'), storyOpts);
    if (story) { storyEl._story = story; site.classList.remove('no-3d'); if (window.__qScroll) window.__qScroll(); }
    else { site.classList.add('no-3d'); showVideo(); }
  }
  if (Q.reduced() || !storyEl) { site.classList.add('no-3d'); showVideo(); }
  else {
    mountStory();
    if (!story) {
      // show the console demo right away; swap to 3D only if the bundle arrives
      site.classList.add('no-3d');
      document.addEventListener('qscene', mountStory);
      var note = site.querySelector('[data-story-note]');
      if (note && window.QFULL_URL) setTimeout(function () {
        if (story) return;
        showVideo();
        note.querySelector('a').href = window.QFULL_URL; note.querySelector('a').textContent = window.QFULL_URL; note.hidden = false;
      }, 2500);
    }
  }
  var hero = site.querySelector('.hero');
  var field = Q.field(hero, site.querySelector('[data-field]'));
  if (field) site.classList.add('has-field');
  site.querySelectorAll('[data-q-theme]').forEach(function (b) { b.addEventListener('click', function () { if (globe) globe.redraw(); if (field) field.recolor(); if (story) story.theme(); }); });


  // Keyboard and pointer access for the five camera landmarks.
  var stops=[0,.322,.481,.783,.975];
  var playBtn=site.querySelector('[data-film-play]'), playFrame=0;
  function playLabel(){
    playBtn.setAttribute('aria-label',Q.t(playFrame?'st.pause':'st.play'));
    playBtn.title=playBtn.getAttribute('aria-label');
    playBtn.classList.toggle('playing',!!playFrame);
  }
  function stopFilm(){
    if(playFrame)cancelAnimationFrame(playFrame);
    playFrame=0;playLabel();
  }
  function toggleFilm(){
    if(playFrame){stopFilm();return;}
    if(!story||!story.ready)return;
    var owner=framed?site:window;
    var start=storyEl.getBoundingClientRect().top+(framed?site.scrollTop-site.getBoundingClientRect().top:window.scrollY);
    var span=storyEl.offsetHeight-storyPin.offsetHeight;
    var fraction=Math.max(0,((framed?site.scrollTop:window.scrollY)-start)/span);
    if(fraction>.965)fraction=0;
    var since=performance.now()-fraction*22000;
    function playStep(time){
      var k=clamp01((time-since)/22000);
      owner.scrollTo({top:start+span*k,behavior:'instant'});
      if(k===1){stopFilm();return}
      playFrame=requestAnimationFrame(playStep);
    }
    playFrame=requestAnimationFrame(playStep);playLabel();
  }
  playLabel();Q.onLang(playLabel);
  playBtn.addEventListener('click',toggleFilm);
  ['wheel','touchstart','pointerdown','keydown','resize','visibilitychange'].forEach(function(name){
    window.addEventListener(name,function(e){
      if(!playFrame||e.target instanceof Node&&playBtn.contains(e.target)&&name!=='wheel')return;
      stopFilm();
    },{capture:true,passive:true});
  });

  railItems.forEach(function(item,i){
    item.setAttribute('role','button');item.tabIndex=0;
    function jump(){
      stopFilm();
      var container=framed?site:window;
      var start=storyEl.getBoundingClientRect().top+(framed?site.scrollTop-site.getBoundingClientRect().top:window.scrollY);
      container.scrollTo({top:start+(storyEl.offsetHeight-storyPin.offsetHeight)*stops[i],behavior:Q.reduced()?'auto':'smooth'});
    }
    item.addEventListener('click',jump);
    item.addEventListener('keydown',function(e){
      if(['Enter',' '].includes(e.key)){e.preventDefault();jump();}
      if(['ArrowRight','ArrowLeft'].includes(e.key)){
        e.preventDefault();
        var k=(i+(e.key==='ArrowRight'?1:4))%5;
        railItems[k].focus({preventScroll:true});railItems[k].click();
      }
    });
  });
  function railLabels(){
    railItems.forEach(function(item){item.setAttribute('aria-label',item.querySelector('.nm').textContent)});
  }
  railLabels();Q.onLang(railLabels);
  var tracks=[];
  function track(selector,draw){
    var el=site.querySelector(selector);
    if(el)tracks.push({el:el,draw:draw});
  }
  function clamp01(x){return Math.max(0,Math.min(1,x))}
  if(scrub){
    // The trace changes from a speech waveform to a lock as the three solution cards come into view.
    var steps=site.querySelector('.steps');
    var route=document.createElement('div');
    route.className='flow-route';route.setAttribute('aria-hidden','true');
    var trace='M 0 40 H 144 L 152 29 L 158 53 L 164 15 L 172 65 L 180 21 L 188 52 L 196 31 L 202 40 H 465 L 478 40 L 488 21 L 501 64 L 514 8 L 529 53 L 537 40 H 780 Q 820 40 833 13 Q 846 40 886 40 H 1000';
    route.innerHTML='<svg viewBox="0 0 1000 80" preserveAspectRatio="none"><path d="'+trace+'"/><path class="flow-ink" pathLength="1" d="'+trace+'"/><circle r="5"/></svg>';
    steps.parentNode.insertBefore(route,steps);
    var livePath=route.querySelector('.flow-ink'),cursor=route.querySelector('circle'),len=livePath.getTotalLength();
    track('.flow-route',function(x){
      livePath.style.strokeDashoffset=1-x;
      var point=livePath.getPointAtLength(x*len);
      cursor.setAttribute('cx',point.x);cursor.setAttribute('cy',point.y);
      Array.prototype.forEach.call(steps.children,function(card,i){
        card.classList.toggle('lit',x>(i+.5)/3);
      })
    });
    track('.path-track',function(x){this.el.style.setProperty('--journey',x)});
    track('#privacy .grid',function(x){
      this.el.style.setProperty('--scan',x);
      Array.prototype.forEach.call(this.el.children,function(el,i){el.classList.toggle('verified',x>(i+.45)/4)})
    });
    track('#problem .grid',function(x){this.el.style.setProperty('--risk',x)});
    var navLinks=site.querySelectorAll('.hdr nav a[data-nav]');
    var sections=Array.from(navLinks,function(link){return site.querySelector(link.getAttribute('href'))});
    // On wide screens these tracks belong to src/motion.js. All positions are read first and written after.
    var motion=function(vh,origin){
      if(site.querySelector('.is-wide'))return;
      var tops=tracks.map(function(t){return t.el.getBoundingClientRect().top});
      var where=site.classList.contains('orchestrated')?null:sections.map(function(el){return el.getBoundingClientRect().top});
      tracks.forEach(function(t,i){
        var p=clamp01((vh*.96-tops[i]+origin)/(vh*.54));
        if(t.p!==p){t.draw(p);t.p=p}
      });
      if(!where)return;
      var n=-1;
      where.forEach(function(top,i){if(top-origin<vh*.45)n=i});
      navLinks.forEach(function(link,i){link.classList.toggle('current',i===n)});
    }
    window.addEventListener('resize',function(){requestAnimationFrame(onScroll)});
  }

  // scroll: progress bar, 3D story, hero parallax (only where src/motion.js does not run it)
  var bar = site.querySelector('.scroll-bar');
  var copy = site.querySelector('.hero-copy'), gwrap = site.querySelector('.globe-wrap');
  var ticking = false;
  function onScroll() {
    ticking = false;
    var top = framed ? site.scrollTop : window.scrollY;
    var max = (framed ? site.scrollHeight - site.clientHeight : document.documentElement.scrollHeight - window.innerHeight) || 1;
    var vh = framed ? site.clientHeight : window.innerHeight;
    var siteTop = framed ? site.getBoundingClientRect().top : 0;
    if (story) {
      var sr = storyEl.getBoundingClientRect(), span = sr.height - (storyPin ? storyPin.offsetHeight : vh);
      story.setProgress(span > 0 ? (siteTop - sr.top) / span : 0);
    }
    if (motion && !Q.reduced()) motion(vh, siteTop);
    bar.style.setProperty('--sp', Math.min(1, Math.max(0, top / max)).toFixed(4));
    if (Q.reduced()) return;
    if (globe && globe.setScroll && top < vh * 2.5) globe.setScroll(top);
    if (site.classList.contains('orchestrated')) return;
    var hh = hero.offsetHeight || 1, y = Math.min(top, hh), k = y / hh;
    copy.style.transform = 'translate3d(0,' + (y * 0.12).toFixed(1) + 'px,0)';
    copy.style.opacity = (1 - k * 0.85).toFixed(3);
    gwrap.style.transform = 'translate3d(0,' + (-y * 0.05).toFixed(1) + 'px,0)';
  }
  (framed ? site : window).addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  if(window.QMotion)window.QMotion(site,Q);  window.__qScroll = onScroll;
  if(location.hash==='#demo') window.addEventListener('load',function(){
    if(story)storyEl.scrollIntoView({block:'start'});
    else site.querySelector('#how').scrollIntoView();
  },{once:true});
  onScroll();

  var partner = site.querySelector('#partner');
  // Once an application is sent, the card says so instead of asking for another one. Remembered for 30 days.
  var SENT = 'qorovul.applied';
  function showSent() {
    partner.hidden = true;
    site.querySelector('[data-apply-title]').dataset.i18n = 'ct.sent';
    site.querySelector('[data-apply-lead]').dataset.i18n = 'ct.thanks';
    site.querySelector('#contact .contact').classList.add('is-sent');
    Q.setLang(Q.lang, site);
  }
  try { if (Date.now() - Number(localStorage.getItem(SENT) || 0) < 30 * 864e5) showSent(); } catch (e) {}
// Only source-backed observations are selectable, including the partial year.
  const chart=site.querySelector('.trend'),cursorLine=chart.querySelector('.cross');
  const observations=[[2019,863],[2021,4865],[2024,58800],[2025,62440]];
  const points=observations.map(([year,count])=>[15+(year-2019)*95,166-count/435]);
  const path=points.map(([x,y],i)=>(i?'L':'M')+x+' '+y).join(' ');
  chart.querySelector('.trace').setAttribute('d',path);
  chart.querySelector('.wash').setAttribute('d',path+'V178H15Z');
  const years=Array.from(chart.querySelectorAll('button'));
  let pick=3;
  function selectPoint(i){
    pick=i;
    const [x,y]=points[i];
    cursorLine.setAttribute('transform','translate('+x+',0)');
    cursorLine.querySelector('circle').setAttribute('cy',y);
    chart.querySelector('.amount').textContent=Q.fmt(observations[i][1],0);
    chart.querySelector('.period').textContent=i===3?Q.t('pr.period'):observations[i][0];
    years.forEach((b,k)=>b.setAttribute('aria-pressed',String(i===k)));
  }
  years.forEach((b,i)=>{
    b.style.left=(points[i][0]/6)+'%';
    b.addEventListener('click',()=>selectPoint(i));
    b.addEventListener('focus',()=>selectPoint(i));
    b.addEventListener('keydown',e=>{
      if(!['ArrowRight','ArrowLeft'].includes(e.key))return;
      e.preventDefault();years[Math.max(0,Math.min(3,i+(e.key==='ArrowRight'?1:-1)))].focus({preventScroll:true});
    });
  });
  const plot=chart.querySelector('.plot');
  function trackPoint(e){
    const r=plot.getBoundingClientRect(),x=(e.clientX-r.left)*600/r.width;
    const i=points.reduce((n,pt,k)=>Math.abs(pt[0]-x)<Math.abs(points[n][0]-x)?k:n,0);
    if(i!==pick)selectPoint(i);
  }
  plot.addEventListener('pointermove',trackPoint);
  plot.addEventListener('pointerdown',trackPoint);
  selectPoint(3);Q.onLang(()=>selectPoint(pick));
  const modal=site.querySelector('#apply'),form=modal.querySelector('form'),done=modal.querySelector('.thanks'),
        submit=form.querySelector('[type=submit]'),status=form.querySelector('[role=alert]');
  let busy=false;
  const staticFile=location.protocol==='file:' || !!window.QSTATIC;
  function notice(key){
    status.dataset.i18n=key;status.textContent=key?Q.t(key):'';
    if(!key)delete status.dataset.i18n;
  }
  partner.addEventListener('click',()=>{
    if(!busy){form.hidden=false;done.hidden=true;notice(staticFile?'ct.offline':'');submit.disabled=staticFile;}
    if(!modal.open)modal.showModal();
    if(!busy)form.elements.namedItem('name').focus({preventScroll:true});
  });
  modal.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>modal.close()));
  modal.addEventListener('click',e=>{if(e.target===modal&&!busy)modal.close()});
  modal.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  form.addEventListener('submit', async e=>{
    e.preventDefault();
    if(busy||staticFile)return;
    const values=Object.fromEntries(new FormData(form));
    if(values.name.trim().length<2||!values.company.trim())return notice('ct.invalid');
    busy=true;modal.querySelector('.x-close').disabled=true;submit.disabled=true;form.classList.add('pending');notice('');
    const controller=new AbortController(),cutoff=setTimeout(()=>controller.abort(),18000);
    try {
      const response=await fetch('/api/applications',{method:'POST',headers:{'content-type':'application/json','x-qorovul':'1'},body:JSON.stringify({...values,lang:Q.lang}),signal:controller.signal});
      if(!response.ok)return notice(response.status===429?'ct.limit':response.status===400?'ct.invalid':'ct.fail');
      const answer=await response.json();
      if(!answer.ok)return notice('ct.fail');
      if(!Q.reduced())await new Promise(resolve=>setTimeout(resolve,470));
      try{localStorage.setItem(SENT,String(Date.now()))}catch(e){}
      form.reset();form.hidden=true;done.hidden=false;showSent();done.focus({preventScroll:true});
    }catch(error){notice('ct.fail')}
    finally{clearTimeout(cutoff);busy=false;modal.querySelector('.x-close').disabled=false;submit.disabled=false;form.classList.remove('pending')}
  });
  const beacon=site.querySelector('.beacon');
  beacon.innerHTML='<div class="rose">'+Array.from({length:30},(_,i)=>'<i style="--n:'+i+'"></i>').join('')+'</div><svg viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="3"><path d="M9 35L71 10L49 71L35 45Z" fill="currentColor" fill-opacity=".16"/><path d="M35 45L71 10M35 45V63L43 56"/></svg>';
  const cta=site.querySelector('.contact');
  if('IntersectionObserver' in window){
    const watch=new IntersectionObserver(es=>es.forEach(entry=>entry.target.classList.toggle('watching',entry.isIntersecting)));
    watch.observe(cta);watch.observe(chart);
  }else{cta.classList.add('watching');chart.classList.add('watching')}


  // content saved in /javohir09 — the same for every visitor; the page keeps its defaults if the API is unreachable
  function applyContent(c) {
    if (!c || typeof c !== 'object') return;
    var texts = c.texts || {};
    ['uz', 'uz-Cyrl', 'kk', 'ru', 'en'].forEach(function (l) {
      var o = texts[l]; if (!o) return;
      Object.keys(o).forEach(function (k) { if (typeof o[k] === 'string' && window.QI18N[l]) window.QI18N[l][k] = o[k]; });
    });
    var nums = c.nums || {};
    site.querySelectorAll('[data-num]').forEach(function (el) {
      var v = nums[el.getAttribute('data-num')];
      if (typeof v !== 'number') return;
      el.setAttribute('data-count', String(v));
      if (el._done) el.querySelector('.v').textContent = Q.fmt(v, parseInt(el.getAttribute('data-dec') || '0', 10));
    });
    var im = c.images || {};
    var safe = function (u) { return typeof u === 'string' && /^\/media\/[A-Za-z0-9_-]{16,64}$/.test(u); };
    if (safe(im.logoDark)) site.querySelectorAll('img[data-logo="dark"]').forEach(function (i) { i.src = im.logoDark; });
    if (safe(im.logoLight)) site.querySelectorAll('img[data-logo="light"]').forEach(function (i) { i.src = im.logoLight; });
    if (safe(im.founder)) {
      var f = site.querySelector('img[data-founder]');
      f.src = im.founder; f.hidden = false; f.nextElementSibling.hidden = true;
    }
    Q.setLang(Q.lang, site);
  }
  if (!framed && window.fetch && location.protocol !== 'file:' && !window.QSTATIC) {
    fetch('/api/content', { credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(applyContent)
      .catch(function () {});
  }

  // mobile menu
  var menuBtn = site.querySelector('[data-menu]');
  menuBtn.addEventListener('click', function () {
    var open = !hdr.classList.contains('is-open');
    hdr.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
  });

  // in-page navigation: scroll the right container, never the host page
  var scroller = framed ? site : window;
  site.querySelectorAll('a[data-nav]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var id = a.getAttribute('href').slice(1);
      var target = id === 'top' ? null : site.querySelector('#' + id);
      e.preventDefault();
      hdr.classList.remove('is-open');
      menuBtn.setAttribute('aria-expanded', 'false');
      var top = 0;
      if (target) {
        var base = framed ? site.getBoundingClientRect().top - site.scrollTop : -window.scrollY;
        top = target.getBoundingClientRect().top - base - hdr.offsetHeight + 1;
      }
      if(target && site._chapterDestination){
        var chapterTop=site._chapterDestination(target);
        if(chapterTop!=null) top=chapterTop;
      }
      scroller.scrollTo({ top: Math.max(0, top), behavior: Q.reduced() ? 'auto' : 'smooth' });
    });
  });
})();


