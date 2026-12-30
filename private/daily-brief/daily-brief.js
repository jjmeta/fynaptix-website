(function(){
'use strict';

var DATA_BASE='/private/data/daily-brief/';
var NAV_SECTORS=[
  {id:'ai',    n:'01',name:'AI & Compute',   href:'/private/ai.html'},
  {id:'robotics',n:'02',name:'Robotics',     href:'/private/robotics.html'},
  {id:'defense', n:'03',name:'Defense Tech', href:'/private/defense.html'},
  {id:'nuclear', n:'04',name:'Nuclear & SMRs',href:'/private/nuclear.html'},
  {id:'minerals',n:'05',name:'Critical Minerals',href:'/private/minerals.html'},
  {id:'space',   n:'06',name:'Space Economy',href:'/private/space.html'},
  {id:'storage', n:'07',name:'Energy Storage',href:'/private/storage.html'},
  {id:'biotech', n:'08',name:'AI Biotech & Multiomics', href:'/private/biotech.html'},
  {id:'quantum', n:'09',name:'Quantum',      href:'/private/quantum.html'},
  {id:'power',   n:'10',name:'Power & Grid Infrastructure', href:'/private/power.html'},
  {id:'cyber',   n:'11',name:'Cybersecurity & AI Security', href:'/private/cyber.html'},
  {id:'datacenters',n:'12',name:'Data Centres & Networking', href:'/private/datacenters.html'},
  {id:'digital', n:'13',name:'Digital Assets & Tokenisation', href:'/private/digital.html'},
  {id:'mobility',n:'14',name:'Autonomous Mobility', href:'/private/mobility.html'}
];
var OTHER_NAV=[
  {group:'Markets',items:[{l:'Live Watchlist',h:'/private/watchlist.html'},{l:'Catalyst Calendar',h:'/private/markets.html'},{l:'IPO Pipeline',h:'/private/markets.html#ipo'},{l:'ETF Compare',h:'/private/etfs.html'},{l:'Macro',h:'/private/macro.html'}]},
  {group:'Crypto',items:[{l:'Crypto Scanner',h:'/crypto-scanner/'},{l:'Bithumb Wake-Up',h:'/crypto-scanner/bithumb/'},{l:'Trading Bots',h:'/aibot/'}]},
  {group:'Track record',items:[{l:'Research Archive',h:'/private/archive.html'},{l:'Calibration',h:'/private/calibration.html'}]},
  {group:'Strategy',items:[{l:'Portfolio Strategy',h:'/private/strategy.html'},{l:'Decision Journal',h:'/private/journal.html'},{l:'Paper Portfolio',h:'/private/paper.html'}]},
  {group:'Fund watch',items:[{l:'ARK Invest',h:'/private/ark.html'},{l:'Baillie Gifford',h:'/private/bailliegifford.html'},{l:'Investor Voices',h:'/private/investors.html'}]}
];

var state={
  index:null,
  brief:null,
  date:null,
  sector:'All',
  query:'',
  sort:'gainers'
};

function x(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function $(id){return document.getElementById(id);}

function momentumDot(tag){
  var t=(tag||'').toLowerCase();
  if(t==='constructive')return 'var(--color-text)';
  if(t==='extreme spec')return 'var(--color-accent)';
  if(t==='bifurcated'||t==='crosscurrents')return 'var(--n600)';
  return 'var(--n400)';
}

function formatPct(n){
  if(n==null||isNaN(n))return '—';
  var sign=n>0?'+':'';
  return sign+Number(n).toFixed(2)+'%';
}
function chgClass(n,tone){
  if(tone==='success')return 'db-up';
  if(tone==='danger'||tone==='warning')return 'db-dn';
  if(n>0)return 'db-up';
  if(n<0)return 'db-dn';
  return 'db-flat';
}

function sectorStats(sector){
  var tickers=sector.tickers||[];
  var avg=tickers.length?tickers.reduce(function(sum,t){return sum+Number(t.changePct||0);},0)/tickers.length:0;
  var sorted=tickers.slice().sort(function(a,b){return b.changePct-a.changePct;});
  return {avg:avg,leader:sorted[0]||null,laggard:sorted[sorted.length-1]||null};
}

function allTickers(brief){
  return (brief.sectors||[]).reduce(function(list,s){
    return list.concat((s.tickers||[]).map(function(t){
      return {ticker:t.ticker,sector:t.sector||s.name,price:t.price,changePct:Number(t.changePct),note:t.note||''};
    }));
  },[]);
}

function renderNav(){
  var F=window.FYN_SECTORS||{};
  var sectorItems=NAV_SECTORS.map(function(s){
    var d=F[s.id]||{};
    return '<a class="hub-nav-item" href="'+s.href+'">'
      +'<span class="hub-nav-num">'+s.n+'</span><span>'+x(s.name)+'</span>'
      +'<span class="hub-nav-dot" style="background:'+momentumDot(d.momentum)+';"></span></a>';
  }).join('');
  var otherGroups=OTHER_NAV.map(function(g){
    return '<div class="hub-nav-group-label">'+x(g.group)+'</div>'
      +g.items.map(function(it){
        return '<a class="hub-nav-item" href="'+it.h+'"><span class="hub-nav-num"></span><span>'+x(it.l)+'</span><span></span></a>';
      }).join('');
  }).join('');
  $('hub-nav').innerHTML=
    '<div class="hub-nav-group-label">Research</div>'
    +'<a class="hub-nav-item" href="/private/"><span class="hub-nav-num"></span><span>Home</span><span></span></a>'
    +'<a class="hub-nav-item active" href="/private/daily-brief/"><span class="hub-nav-num">●</span><span>Daily Brief</span><span></span></a>'
    +'<a class="hub-nav-item" href="/private/overview.html"><span class="hub-nav-num">★</span><span>Weekly Brief</span><span></span></a>'
    +sectorItems+otherGroups;
}

function renderStrip(brief){
  var cells=(brief.macro||[]).map(function(m){
    return '<div class="hub-strip-cell"><div class="hub-strip-label">'+x(m.label)+'</div>'
      +'<div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;">'
      +'<span class="hub-strip-val">'+x(m.value)+'</span>'
      +'<span class="hub-strip-chg '+chgClass(m.changePct,m.tone)+'">'+x(m.detail||formatPct(m.changePct))+'</span>'
      +'</div></div>';
  }).join('');
  $('hub-strip').innerHTML=cells;
}

function renderMacro(brief){
  $('db-macro').innerHTML=(brief.macro||[]).map(function(m){
    return '<div class="db-macro-cell">'
      +'<div class="db-macro-label">'+x(m.label)+'</div>'
      +'<div class="db-macro-val">'+x(m.value)+'</div>'
      +'<div class="db-macro-detail '+chgClass(m.changePct,m.tone)+'">'+x(m.detail||formatPct(m.changePct))+'</div>'
      +'</div>';
  }).join('');
}

function renderBars(brief){
  var rows=(brief.sectors||[]).map(function(s){
    var st=sectorStats(s);
    return {name:s.name,avg:st.avg,leader:st.leader,laggard:st.laggard};
  }).sort(function(a,b){return b.avg-a.avg;});
  var maxAbs=rows.reduce(function(m,r){return Math.max(m,Math.abs(r.avg));},0.01);
  $('db-bars').innerHTML=rows.map(function(r,i){
    var width=Math.max(2,(Math.abs(r.avg)/maxAbs)*50);
    var fillClass=r.avg>=0?'pos':'neg';
    if(i===0&&r.avg>=0)fillClass+=' top';
    var meta=r.avg>=0
      ?(r.leader?'Leader: '+r.leader.ticker+' '+formatPct(r.leader.changePct):'')
      :(r.laggard?'Weakest: '+r.laggard.ticker+' '+formatPct(r.laggard.changePct):'');
    return '<div class="db-bar-row">'
      +'<div class="db-bar-name">'+x(r.name)+'</div>'
      +'<div class="db-bar-track"><span class="db-bar-mid"></span><span class="db-bar-fill '+fillClass+'" style="width:'+width.toFixed(2)+'%"></span></div>'
      +'<div class="db-bar-meta"><strong class="'+chgClass(r.avg)+'">'+formatPct(r.avg)+'</strong>'+x(meta)+'</div>'
      +'</div>';
  }).join('');
}

function renderSectors(brief){
  var cards=(brief.sectors||[]).map(function(s){
    var st=sectorStats(s);
    return {sector:s,avg:st.avg};
  }).sort(function(a,b){return b.avg-a.avg;});
  $('db-sectors').innerHTML=cards.map(function(row){
    var s=row.sector;
    var pills=(s.tickers||[]).map(function(t){
      return '<span class="db-pill '+chgClass(t.changePct)+'">'+x(t.ticker)+' '+formatPct(t.changePct)+'</span>';
    }).join('');
    return '<article class="db-sector-card">'
      +'<div class="db-sector-head"><h3 class="db-sector-name">'+x(s.name)+'</h3>'
      +'<span class="db-sector-avg '+chgClass(row.avg)+'">'+formatPct(row.avg)+'</span></div>'
      +(s.tag?'<span class="tag tag-accent">'+x(s.tag)+'</span>':'')
      +'<p class="db-sector-catalyst">'+x(s.catalyst)+'</p>'
      +'<div class="db-pills">'+pills+'</div>'
      +'</article>';
  }).join('');
}

function filteredTickers(brief){
  var q=state.query.trim().toLowerCase();
  var list=allTickers(brief).filter(function(t){
    if(state.sector!=='All'&&t.sector!==state.sector)return false;
    if(!q)return true;
    return t.ticker.toLowerCase().indexOf(q)>=0
      || t.sector.toLowerCase().indexOf(q)>=0
      || (t.note||'').toLowerCase().indexOf(q)>=0;
  });
  if(state.sort==='gainers')return list.sort(function(a,b){return b.changePct-a.changePct;});
  if(state.sort==='decliners')return list.sort(function(a,b){return a.changePct-b.changePct;});
  return list.sort(function(a,b){
    if(a.sector===b.sector)return a.ticker.localeCompare(b.ticker);
    return a.sector.localeCompare(b.sector);
  });
}

function renderTable(brief){
  var tickers=allTickers(brief);
  var shown=filteredTickers(brief);
  $('db-count').textContent='Showing '+shown.length+' of '+tickers.length+' tracked tickers';
  var filter=$('db-sector-filter');
  if(!filter.options.length){
    filter.innerHTML='<option value="All">All '+(brief.sectors||[]).length+' sectors</option>'
      +(brief.sectors||[]).map(function(s){return '<option value="'+x(s.name)+'">'+x(s.name)+'</option>';}).join('');
  }
  filter.value=state.sector;
  $('db-tbody').innerHTML=shown.map(function(t){
    return '<tr>'
      +'<td class="ticker">'+x(t.ticker)+'</td>'
      +'<td>'+x(t.sector)+'</td>'
      +'<td class="num">'+x(t.price)+'</td>'
      +'<td class="num '+chgClass(t.changePct)+'">'+formatPct(t.changePct)+'</td>'
      +'<td class="note">'+x(t.note||'—')+'</td>'
      +'</tr>';
  }).join('')||'<tr><td colspan="5">No tickers match this filter.</td></tr>';
}

function renderThemes(brief){
  $('db-themes').innerHTML=(brief.themes||[]).map(function(th,i){
    var n=String(i+1).padStart(2,'0');
    return '<div class="hub-theme-cell">'
      +'<div style="display:flex;gap:10px;align-items:baseline;justify-content:space-between;">'
      +'<div style="display:flex;gap:10px;align-items:baseline;">'
      +'<span class="hub-theme-num">'+n+'</span>'
      +'<span style="font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--n700);">'+x(th.lead)+'</span>'
      +'</div>'
      +(th.status?'<span class="db-theme-status '+x(th.tone||'')+'">'+x(th.status)+'</span>':'')
      +'</div>'
      +'<b style="font-size:18px;line-height:1.2;letter-spacing:-.01em;text-wrap:pretty;">'+x(th.title)+'</b>'
      +'<p style="margin:0;font-size:13px;line-height:1.5;color:var(--n800);text-wrap:pretty;">'+x(th.detail)+'</p>'
      +'</div>';
  }).join('');
}

function renderUpcoming(brief){
  var note=$('db-watch-note');
  if(brief.watchNote&&brief.watchNote.lead){
    note.hidden=false;
    note.innerHTML='<strong>'+x(brief.watchNote.lead)+'</strong><p>'+x(brief.watchNote.detail||'')+'</p>';
  }else{
    note.hidden=true;
    note.innerHTML='';
  }
  $('db-upcoming').innerHTML=(brief.upcoming||[]).map(function(item){
    return '<div class="hub-ahead-cell">'
      +'<span class="hub-ahead-date">'+x(item.when)+'</span>'
      +'<b style="font-size:14px;line-height:1.25;text-wrap:pretty;">'+x(item.title)+'</b>'
      +'<span style="font-size:12px;line-height:1.45;color:var(--n800);text-wrap:pretty;">'+x(item.detail)+'</span>'
      +'</div>';
  }).join('');
}

function renderArchive(){
  var briefs=((state.index&&state.index.briefs)||[]).slice().sort(function(a,b){
    return String(b.date).localeCompare(String(a.date));
  });
  $('db-archive').innerHTML=briefs.map(function(b){
    var active=b.date===state.date?' active':'';
    return '<a class="'+active.trim()+'" href="/private/daily-brief/?date='+encodeURIComponent(b.date)+'">'
      +'<span class="db-archive-date">'+x(b.date)+'</span>'
      +'<span class="db-archive-meta">'+x(b.scanDate||'')+(b.usSession?' · '+x(b.usSession):'')+'</span>'
      +'<span class="db-archive-go">'+(b.date===state.date?'Viewing':'Open')+'</span>'
      +'</a>';
  }).join('')||'<p class="db-status">No archived briefs yet.</p>';
}

function renderBrief(brief){
  document.title='Fynaptix · Daily Brief · '+(brief.date||'');
  $('db-kicker').textContent=(brief.scanDate||'Daily brief')+' · '+(brief.usSession||'');
  $('db-meta').innerHTML=
    '<span>'+x(brief.scanDate||'')+'</span>'
    +'<span>'+x(brief.usSession||'')+'</span>'
    +'<span>Mon–Sat · ~8:00 AM Brisbane</span>'
    +'<span style="color:var(--color-accent-700);">Not financial advice</span>';
  $('db-summary').textContent=brief.summary||'';
  renderStrip(brief);
  renderMacro(brief);
  renderBars(brief);
  renderSectors(brief);
  renderTable(brief);
  renderThemes(brief);
  renderUpcoming(brief);
  renderArchive();
  $('db-app').hidden=false;
  $('db-archive-section').hidden=false;
  $('db-status').hidden=true;
}

function setError(msg){
  $('db-status').hidden=false;
  $('db-status').classList.add('is-error');
  $('db-status').textContent=msg;
  $('db-app').hidden=true;
  $('db-meta').innerHTML=
    '<span>Brief unavailable</span>'
    +'<span>Mon–Sat · ~8:00 AM Brisbane</span>'
    +'<span style="color:var(--color-accent-700);">Not financial advice</span>';
  if(state.index){
    renderArchive();
    $('db-archive-section').hidden=false;
  }
}

function requestedDate(){
  var params=new URLSearchParams(window.location.search);
  return params.get('date');
}

function loadJson(url){
  return fetch(url,{cache:'no-store'}).then(function(r){
    if(!r.ok)throw new Error('Could not load '+url+' ('+r.status+')');
    return r.json();
  });
}

function bindControls(){
  var menu=$('db-menu');
  var sidebar=$('hub-sidebar');
  if(menu&&sidebar){
    menu.addEventListener('click',function(){
      var open=sidebar.classList.toggle('nav-open');
      menu.setAttribute('aria-expanded',open?'true':'false');
      menu.textContent=open?'Close menu':'Menu';
    });
    document.addEventListener('keydown',function(e){
      if(e.key==='Escape'&&sidebar.classList.contains('nav-open')){
        sidebar.classList.remove('nav-open');
        menu.setAttribute('aria-expanded','false');
        menu.textContent='Menu';
      }
    });
  }
  $('db-sector-filter').addEventListener('change',function(e){
    state.sector=e.target.value;
    renderTable(state.brief);
  });
  $('db-search').addEventListener('input',function(e){
    state.query=e.target.value;
    renderTable(state.brief);
  });
  document.querySelectorAll('.db-sort button').forEach(function(btn){
    btn.addEventListener('click',function(){
      state.sort=btn.getAttribute('data-sort');
      document.querySelectorAll('.db-sort button').forEach(function(b){b.classList.toggle('active',b===btn);});
      renderTable(state.brief);
    });
  });
}

function init(){
  renderNav();
  bindControls();
  loadJson(DATA_BASE+'index.json').then(function(index){
    state.index=index;
    var date=requestedDate()||index.latest;
    var entry=(index.briefs||[]).find(function(b){return b.date===date;});
    if(!date||!entry){
      setError('No daily brief found for '+(date||'the latest date')+'. Choose a date from the archive.');
      return;
    }
    state.date=date;
    return loadJson(DATA_BASE+(entry.file||date+'.json')).then(function(brief){
      state.brief=brief;
      renderBrief(brief);
    });
  }).catch(function(err){
    setError(err.message||'Could not load the daily brief.');
  });
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
else init();
})();
