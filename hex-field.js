// The hexagon field: draws the map from map.json and handles sliding, zooming and selecting.
class HexField extends HTMLElement {
  connectedCallback() {
    const host = this;
    const c = document.createElement('canvas'); let g = c.getContext('2d');
    c.setAttribute('aria-label', 'Hexagon field, drag to slide');
    host.append(c);

    const R=28,W=Math.sqrt(3)*R;
    // Filled in once map.json has loaded.
    let COLS=0,ROWS=0,WW=0,WH=0,cells=[];
    const roadHexes=new Set();let seenRoads;
    let moving=false,heroOnly=false;
    const settled=new Map(),structures=new Map(),roads=[],rivers=[],exits=[];
    let world=null,progress=1,frame=0;
    let x=0,y=0,z=1,pick=null,drag=null,followed=null; // followed: a unit the selection keeps up with.
    const center=(col,row)=>[W*(col+.5+(row%2)/2),R*(1+1.5*row)];
    // The land changes with the season: green in spring and summer, gold in autumn, frosted in winter.
    const dark=matchMedia('(prefers-color-scheme: dark)');
    const SEASON_LOOK={
      '--grass':{l:['#c5e8a2','#a4d67c','#c4ab5c','#e6eff0'],d:['#2e5f33','#25562b','#5e5428','#3a4d54']},
      '--forest':{l:['#8fd079','#76c068','#d9a05a','#a8c4b4'],d:['#2f6a30','#285c2b','#6e4a22','#415a4c']},
      '--mountain':{l:['#c9c2b8','#c9c2b8','#c4b9aa','#e7eaf0'],d:['#77716a','#77716a','#73685c','#aab0ba']},
    };
    const LEAF=[['#4f9a3c','#3f8a3a','#c9722a','#8fa59a'],['#3c8a50','#2f7a45','#d99a2b','#9db0a6'],['#68a53a','#5a9436','#a8501f','#7d948a']];
    const SPRUCE=[['#1f5c36','#1f5c36','#1f5c36','#4f7a68'],['#17492c','#17492c','#17492c','#42705c'],['#2c6b3c','#2c6b3c','#2c6b3c','#5c8672']];
    const LEAF_LIGHT=['#a3d86a','#8fbf5a','#e8b040','#c8d8d0'];
    const seasonIdx=()=>world&&world.turn&&typeof SEASON_TURNS!=='undefined'?Math.floor((world.turn-1)/SEASON_TURNS)%4:0;
    const toRGB=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
    // Colours slide into the next season over the last quarter of each one.
    const tone=list=>{
      const i=seasonIdx(),pos=world&&world.turn&&typeof SEASON_TURNS!=='undefined'?((world.turn-1)%SEASON_TURNS)/SEASON_TURNS:0;
      const t=Math.max(0,(pos-.75)/.25),a=toRGB(list[i]),b=toRGB(list[(i+1)%4]);
      return '#'+a.map((v,n)=>Math.round(v+(b[n]-v)*t).toString(16).padStart(2,'0')).join('');
    };
    const look=name=>{const e=SEASON_LOOK[name];return e?tone(dark.matches?e.d:e.l):null;};
    // The sea: waves drifting with the wind, currents, tidal flats, and the wake and gulls of every ship.
    const WIND=[[1,0],[.5,-.87],[-.5,-.87],[-1,0],[-.5,.87],[.5,.87]];
    let flats=null;
    const landNear=(k,row)=>{
      const o=row%2;
      return [[o,-1],[1,0],[o,1],[o-1,1],[-1,0],[o-1,-1]].some(([dk,dr])=>{
        const c=cells[(row+dr)*COLS+(k+dk)];
        return k+dk>=0&&k+dk<COLS&&row+dr>=0&&c&&c.terrain!=='deep'&&c.terrain!=='shallow';
      });
    };
    const isSea=(k,row)=>{const t=cells[row*COLS+k].terrain;return t==='deep'||t==='shallow';};
    const seaFx=(r0,r1,c0,c1)=>{
      if(!world||!world.currents)return;
      // Fog banks over the sea.
      if(world.fogSet&&world.fogSet.size){
        const haze=performance.now()/1000;
        world.fogSet.forEach(key=>{
          const [k,row]=key.split(',').map(Number);
          if(row<r0||row>r1||k<c0||k>c1)return;
          const [cx,cy]=center(k,row);
          g.fillStyle=`rgba(236,241,246,${.5+.08*Math.sin(haze*.8+k+row)})`;
          g.beginPath();for(let i=0;i<6;i++){const a=Math.PI/3*i-Math.PI/2;g.lineTo(cx+R*Math.cos(a),cy+R*Math.sin(a));}
          g.closePath();g.fill();
        });
      }
      const now=performance.now()/1000,[wx,wy]=WIND[world.wind];
      if(!flats){flats=[];for(let row=0;row<ROWS;row++)for(let k=0;k<COLS;k++)if(cells[row*COLS+k].terrain==='shallow'&&landNear(k,row))flats.push([k,row]);}
      // Low tide bares the shallows beside the shore.
      if(world.tide()==='low'){
        g.fillStyle='rgba(218,194,134,.55)';
        for(const [k,row] of flats){
          if(row<r0||row>r1||k<c0||k>c1)continue;
          const [cx,cy]=center(k,row);
          g.beginPath();for(let i=0;i<6;i++){const a=Math.PI/3*i-Math.PI/2;g.lineTo(cx+R*Math.cos(a),cy+R*Math.sin(a));}
          g.closePath();g.fill();
        }
      }
      // Small waves slide along the wind and fade in and out.
      const bins=[new Path2D(),new Path2D(),new Path2D()];
      for(let row=r0;row<=r1;row++)for(let k=c0;k<=c1;k++){
        if(!isSea(k,row))continue;
        const n=noise(k+3,row+5);if(n>.55)continue;
        const [cx,cy]=center(k,row),p=(now*.1+n*7)%1,e=Math.sin(p*Math.PI);
        const x=cx+(noise(k,row+1)-.5)*R*.7+wx*(p-.5)*R*1.5,y=cy+(noise(k+1,row)-.5)*R*.7+wy*(p-.5)*R*1.5;
        const path=bins[e>.66?2:e>.33?1:0];
        path.moveTo(x-5,y+1);path.quadraticCurveTo(x-2.5,y-2.5,x,y+1);path.quadraticCurveTo(x+2.5,y+4,x+5,y+1);
      }
      g.save();g.lineWidth=1.5;g.lineCap='round';
      [.12,.26,.4].forEach((a,i)=>{g.strokeStyle=`rgba(255,255,255,${a})`;g.stroke(bins[i]);});
      // Currents: chevrons that run the way the water does.
      g.strokeStyle='rgba(255,255,255,.55)';g.lineWidth=2.2;g.lineJoin='round';
      world.currents.forEach((dir,key)=>{
        const [k,row]=key.split(',').map(Number);
        if(row<r0||row>r1||k<c0||k>c1)return;
        const [cx,cy]=center(k,row),[dx,dy]=WIND[dir],p=(now*.25)%1;
        for(let i=0;i<2;i++){
          const q=((p+i*.5)%1-.5)*R*1.3,ax=cx+dx*q,ay=cy+dy*q;
          g.save();g.translate(ax,ay);g.rotate(Math.atan2(dy,dx));g.globalAlpha=Math.sin(((p+i*.5)%1)*Math.PI);
          g.beginPath();g.moveTo(-5,-5);g.lineTo(2,0);g.lineTo(-5,5);g.stroke();g.restore();
        }
      });
      g.restore();
    };
    const isShip=u=>typeof HULL!=='undefined'&&HULL[u.type]&&!u.ghost;
    // Ripples under every ship, a wake behind the ones under way, and gulls that follow.
    const shipFx=(u,ux,uy,i)=>{
      const now=performance.now()/1000;
      g.save();g.strokeStyle='rgba(255,255,255,.45)';g.lineWidth=1.6;
      for(let r=0;r<2;r++){const q=(now*.5+r*.5)%1;g.globalAlpha=1-q;g.beginPath();g.ellipse(ux,uy+R*.38,R*(.35+q*.4),R*(.1+q*.1),0,0,7);g.stroke();}
      g.restore();
      if(progress<1&&u.trail.length>1){
        g.save();g.lineCap='round';g.lineJoin='round';
        const pts=[...u.trail.slice(0,i+1).map(p=>center(...p)),[ux,uy]];
        g.beginPath();pts.forEach((p,n)=>n?g.lineTo(p[0],p[1]+R*.3):g.moveTo(p[0],p[1]+R*.3));
        g.strokeStyle='rgba(255,255,255,.22)';g.lineWidth=R*.34;g.stroke();
        g.strokeStyle='rgba(255,255,255,.5)';g.lineWidth=R*.12;g.stroke();g.restore();
      }
    };
    const gulls=(u,ux,uy)=>{
      const now=performance.now()/1000,seed=(u.name||'').length+(u.slot||0);
      g.save();g.lineCap='round';
      for(let b=0;b<2;b++){
        const a=now*.7+b*3.1+seed,x=ux+Math.cos(a)*R*(.8+b*.15),y=uy-R*.75+Math.sin(a*1.3)*R*.18,f=Math.sin(now*9+b*2)*2.2;
        g.beginPath();g.moveTo(x-3.5,y-1+f);g.lineTo(x,y);g.lineTo(x+3.5,y-1+f);
        g.strokeStyle='rgba(30,40,60,.35)';g.lineWidth=3.4;g.stroke();g.strokeStyle='#fafafa';g.lineWidth=1.6;g.stroke();
      }
      g.restore();
    };
    // Small symbols so mountains and forests are not told apart by colour alone.
    const triangle=(cx,cy,half,height,color)=>{
      g.beginPath();g.moveTo(cx-half,cy+height/2);g.lineTo(cx,cy-height/2);g.lineTo(cx+half,cy+height/2);
      g.closePath();g.fillStyle=color;g.fill();
    };
    const house=(cx,cy,s,roof)=>{
      g.fillStyle='#f6efe2';g.fillRect(cx-s*.7,cy,s*1.4,s);
      triangle(cx,cy-s*.45,s,s*.9,roof||'#a8382c');
    };
    // Roofs lean green where you are liked more and orange where Ember House is.
    const roofAt=town=>world&&world.roofOf&&town?world.roofOf(town[0]):null;
    const buildings=(cx,cy,size,town)=>{
      const roof=roofAt(town);
      if(size===1){house(cx,cy,R*.34,roof);return;}
      house(cx-R*.32,cy-R*.2,R*.25,roof);house(cx+R*.32,cy-R*.1,R*.25,roof);house(cx-R*.05,cy+R*.25,R*.25,roof);
      if(size===3){g.fillStyle='#4a4550';g.fillRect(cx-R*.08,cy-R*.6,R*.16,R*.55);triangle(cx,cy-R*.72,R*.14,R*.26,'#4a4550');}
    };
    // A thick outline around each settlement joins its hexes into one place.
    const outline=(k,row,cx,cy,s)=>{
      const o=row%2,near=[[o,-1],[1,0],[o,1],[o-1,1],[-1,0],[o-1,-1]];
      const corner=i=>[cx+R*Math.cos(Math.PI/3*i-Math.PI/2),cy+R*Math.sin(Math.PI/3*i-Math.PI/2)];
      g.beginPath();
      near.forEach(([dk,dr],i)=>{
        if(settled.get((k+dk)+','+(row+dr))===s)return;
        g.moveTo(...corner(i));g.lineTo(...corner(i+1));
      });
      g.save();g.lineWidth=5;g.lineCap='round';g.strokeStyle='#5a2a1e';g.stroke();g.restore();
    };
    const drawRoads=()=>{
      g.save();g.lineWidth=5;g.lineCap='round';g.strokeStyle='#8a6236';g.beginPath();
      roads.forEach(([a,b])=>{g.moveTo(...center(...a));g.lineTo(...center(...b));});
      g.stroke();g.restore();
    };
    let bridgeReach=.35,houseHere='ember';
    const drawStructure=(kind,cx,cy)=>{
      const box=(x0,y0,w,h,color)=>{g.fillStyle=color;g.fillRect(cx+x0*R,cy+y0*R,w*R,h*R);};
      if(kind==='farm'){
        box(-.55,-.45,1.1,.9,'#e8c547');
        for(const dx of [-.35,-.05,.25])box(dx,-.45,.1,.9,'#9a7b1c');
      }else if(kind==='mine'){
        box(-.55,-.35,1.1,.85,'#3a2c22');box(-.3,-.1,.6,.6,'#000');box(-.55,-.45,1.1,.15,'#d08a35');
      }else if(kind==='lumber mill'){
        const box=(x0,y0,w,h,color)=>{g.fillStyle=color;g.fillRect(cx+x0*R,cy+y0*R,w*R,h*R);};
        box(-.65,-.25,.8,.65,'#b5793f');triangle(cx-R*.25,cy-R*.47,R*.55,R*.45,'#6e2f22');box(-.37,.05,.24,.35,'#3a2515');
        for(const [dx,dy] of [[.38,.28],[.66,.28],[.52,.04]]){
          g.beginPath();g.arc(cx+dx*R,cy+dy*R,R*.14,0,7);g.fillStyle='#e3b878';g.fill();
          g.lineWidth=1.5;g.strokeStyle='#5c3514';g.stroke();
        }
      }else if(kind==='pasture'){
        g.strokeStyle='#8a6236';g.lineWidth=2.5;g.strokeRect(cx-R*.55,cy-R*.4,R*1.1,R*.8);
        for(const dx of [-.55,0,.55]){g.fillStyle='#5c3514';g.fillRect(cx+dx*R-2,cy-R*.52,4,R*.24);g.fillRect(cx+dx*R-2,cy+R*.3,4,R*.24);}
      }else if(kind==='lighthouse'){
        g.fillStyle='#ffd84d';g.beginPath();g.arc(cx,cy-R*.45,R*.32,0,7);g.fill();
        g.fillStyle='#fff';g.fillRect(cx-R*.18,cy-R*.35,R*.36,R*.95);
        g.fillStyle='#c0392b';g.fillRect(cx-R*.18,cy-R*.1,R*.36,R*.2);g.fillRect(cx-R*.18,cy+R*.3,R*.36,R*.2);
        triangle(cx,cy-R*.52,R*.24,R*.28,'#333');
      }else if(kind==='bridge'){
        for(const [a,b] of roads){
          const here=[a,b].find(p=>center(...p)[0]===cx&&center(...p)[1]===cy);
          if(!here)continue;
          const [ox,oy]=center(...(here===a?b:a)),ex=cx+(ox-cx)*bridgeReach,ey=cy+(oy-cy)*bridgeReach;
          for(const [width,color] of [[13,'#4a321c'],[8,'#d9b77c']]){
            g.beginPath();g.moveTo(cx,cy);g.lineTo(ex,ey);g.lineWidth=width;g.strokeStyle=color;g.stroke();
          }
        }
      }else if(kind==='amber pit'){
        g.fillStyle='#8c7348';g.beginPath();g.ellipse(cx,cy+R*.1,R*.62,R*.42,0,0,7);g.fill();
        g.fillStyle='#4f3d24';g.beginPath();g.ellipse(cx,cy+R*.14,R*.42,R*.27,0,0,7);g.fill();
        for(const [dx,dy,r] of [[-.2,.12,.14],[.12,.2,.11],[.22,-.02,.09],[-.02,-.42,.12]]){
          g.beginPath();g.arc(cx+dx*R,cy+dy*R,r*R,0,7);g.fillStyle='#ff9d00';g.fill();
          g.lineWidth=1.2;g.strokeStyle='#7a3d00';g.stroke();
        }
      }else if(kind==='rival mansion'){
        const box=(a,b,w,h,color)=>{g.fillStyle=color;g.fillRect(cx+a*R,cy+b*R,w*R,h*R);};
        const col=HOUSES[houseHere].colour,dark=shade(col,.62),darker=shade(col,.42);
        if(houseHere==='keep'){
          // A stone keep: thick grey walls, battlements and a banner.
          box(-.72,-.05,1.44,.66,'#8d8f98');box(-.32,-.52,.64,1.13,'#a3a5ad');
          for(const a of [-.32,-.12,.1,.28])box(a,-.64,.12,.14,'#a3a5ad');
          for(const a of [-.72,-.52,-.32+.0,.5,.62])box(a,-.17,.1,.14,'#8d8f98');
          box(-.12,.28,.24,.33,'#2b2230');box(-.05,-.3,.1,.2,'#2b2b30');
          box(-.015,-1.0,.04,.38,'#222');box(.02,-1.0,.3,.2,col);
          triangle(cx-R*.8,cy+R*.1,R*.16,R*.22,dark);triangle(cx+R*.8,cy+R*.1,R*.16,R*.22,dark);
        }else{
          box(-.7,-.1,1.4,.68,'#e9d3b4');box(-.26,-.4,.52,.98,'#f5e2c6');
          triangle(cx-R*.46,cy-R*.25,R*.28,R*.3,dark);triangle(cx+R*.46,cy-R*.25,R*.28,R*.3,dark);
          triangle(cx,cy-R*.56,R*.34,R*.34,darker);
          box(-.09,.28,.18,.3,'#3b2412');
          for(const a of [-.54,-.36,.26,.44])box(a,.06,.1,.18,'#3b3b3b');
          box(-.015,-.86,.04,.22,'#222');box(.02,-.86,.26,.14,col);
          triangle(cx-R*.8,cy+R*.1,R*.16,R*.22,col);triangle(cx+R*.8,cy+R*.1,R*.16,R*.22,col);
          if(houseHere==='tide'){g.strokeStyle='#fff';g.lineWidth=2;for(const dy of [.7,.84]){g.beginPath();g.moveTo(cx-R*.5,cy+R*dy);g.quadraticCurveTo(cx-R*.25,cy+R*(dy-.1),cx,cy+R*dy);g.quadraticCurveTo(cx+R*.25,cy+R*(dy+.1),cx+R*.5,cy+R*dy);g.stroke();}}
          if(houseHere==='fair'){g.strokeStyle='#5b3a08';g.lineWidth=2;g.beginPath();g.moveTo(cx-R*.28,cy-R*.62);g.lineTo(cx+R*.28,cy-R*.62);g.moveTo(cx,cy-R*.62);g.lineTo(cx,cy-R*.42);g.stroke();box(-.34,-.6,.2,.05,'#5b3a08');box(.14,-.6,.2,.05,'#5b3a08');}
        }
      }else if(kind==='mansion'){
        const box=(a,b,w,h,color)=>{g.fillStyle=color;g.fillRect(cx+a*R,cy+b*R,w*R,h*R);};
        box(-.66,-.12,1.32,.7,'#f3e6c8');box(-.24,-.34,.48,.92,'#fbf3df');
        triangle(cx-R*.45,cy-R*.27,R*.27,R*.3,'#7a2f4a');triangle(cx+R*.45,cy-R*.27,R*.27,R*.3,'#7a2f4a');
        triangle(cx,cy-R*.5,R*.33,R*.32,'#5c1f37');
        box(-.09,.28,.18,.3,'#5c3514');
        for(const a of [-.52,-.34,.24,.42])box(a,.06,.1,.18,'#3f6f9a');
        box(-.015,-.82,.04,.2,'#333');box(.02,-.82,.24,.13,'#e0b84c');
        // Each building you add shows on the grounds.
        const has=k=>world&&world.has(k);
        if(has('workshop')){box(.5,-.52,.13,.4,'#6b4a2b');g.fillStyle='rgba(120,120,120,.6)';for(const [dx,dy,r] of [[.58,-.62,.1],[.68,-.78,.13]]){g.beginPath();g.arc(cx+dx*R,cy+dy*R,r*R,0,7);g.fill();}}
        if(has('warehouse')){box(-.84,.34,.3,.26,'#b98a4a');box(-.6,.34,.3,.26,'#a07638');box(-.72,.1,.3,.26,'#b98a4a');}
        if(has('dock')){box(.52,.48,.5,.1,'#8a5a2b');box(.62,.42,.04,.2,'#4a2c17');box(.92,.42,.04,.2,'#4a2c17');}
        if(has('barracks')){box(.72,-.1,.04,.7,'#333');box(.76,-.1,.26,.18,TEAM.light);if(has('barracks2'))box(.76,.12,.26,.14,TEAM.light);if(has('barracks3'))box(.76,.32,.26,.14,TEAM.light);}
        if(has('watchtower')){box(-.96,-.62,.22,.9,'#8f8a80');triangle(cx-R*.85,cy-R*.72,R*.18,R*.24,'#5c1f37');}
      }else if(kind==='pirate cavern'){
        g.fillStyle='#4b515a';g.beginPath();g.arc(cx,cy+R*.2,R*.68,Math.PI,0);g.lineTo(cx+R*.68,cy+R*.5);g.lineTo(cx-R*.68,cy+R*.5);g.fill();
        g.fillStyle='#000';g.beginPath();g.arc(cx,cy+R*.3,R*.32,Math.PI,0);g.lineTo(cx+R*.32,cy+R*.5);g.lineTo(cx-R*.32,cy+R*.5);g.fill();
        g.fillStyle='#fff';g.beginPath();g.arc(cx,cy-R*.18,R*.16,0,7);g.fill();
        g.fillStyle='#000';for(const dx of [-.06,.06]){g.beginPath();g.arc(cx+dx*R,cy-R*.19,R*.04,0,7);g.fill();}
      }else if(kind==='fishing spot'){
        for(const [dx,dy] of [[-.2,-.2],[.2,.2]]){
          const fx=cx+dx*R,fy=cy+dy*R;
          g.fillStyle='#fff';g.beginPath();g.ellipse(fx,fy,R*.25,R*.13,0,0,7);g.fill();
          triangle(fx+R*.3,fy,R*.1,R*.26,'#fff');
        }
      }else{
        // A harbour: a stone quay with a boathouse, stacked crates and a jetty reaching out.
        const rim=(a,b,w,h,fill)=>{box(a,b,w,h,fill);g.lineWidth=1.2;g.strokeStyle='rgba(40,25,10,.7)';g.strokeRect(cx+a*R,cy+b*R,w*R,h*R);};
        rim(-.72,.18,1.44,.36,'#9b9486');                       // The quay.
        for(const dx of [-.4,0,.4])box(dx-.01,.18,.02,.36,'rgba(60,55,48,.5)');
        rim(.3,.34,.62,.14,'#9a6a35');                         // The jetty.
        for(const dx of [.38,.62,.86])box(dx,.3,.05,.28,'#4a2c17');
        rim(-.6,-.34,.82,.52,'#d3a86a');                       // The boathouse.
        triangle(cx-R*.19,cy-R*.51,R*.5,R*.34,'#2f5f8f');
        box(-.4,-.02,.22,.2,'#3a2515');box(-.02,-.14,.14,.14,'#6e8fb0');
        rim(.34,-.1,.3,.28,'#b98a4a');box(.34,.04,.3,.02,'#7a5526');box(.49,-.1,.02,.28,'#7a5526'); // Crates.
        g.fillStyle='#6b4a2b';g.beginPath();g.ellipse(cx+R*.78,cy+R*.06,R*.12,R*.15,0,0,7);g.fill(); // A barrel.
        box(.66,.0,.24,.03,'#2b2b2b');
      }
    };
    // Meadows: the same hexes bloom every time, gathered in loose patches.
    const noise=(a,b)=>{const n=Math.sin(a*127.1+b*311.7)*43758.5453;return n-Math.floor(n);};
    function flowers(k,row,cx,cy){
      const si=seasonIdx();
      if(si===3||(si===2&&noise(k+9,row+4)>.3))return; // Meadows fade with the year.
      const patch=noise(Math.floor(k/4),Math.floor(row/3));
      if(noise(k,row)>(patch>.65?.6:.05))return;
      const colour=['#6f8fe8','#ffd84d','#f28ab2','#b28be6','#ef6b5a'][Math.floor(noise(row,k)*5)];
      for(let i=0;i<5;i++){
        const fx=cx+(noise(k+i,row)-.5)*R*1.15,fy=cy+(noise(k,row+i*7)-.5)*R*1.15;
        g.fillStyle=colour;
        for(let a=0;a<5;a++){g.beginPath();g.arc(fx+Math.cos(a*1.26)*2.3,fy+Math.sin(a*1.26)*2.3,1.9,0,7);g.fill();}
        g.fillStyle=colour==='#ffd84d'?'#8a5a12':'#f5b800';g.beginPath();g.arc(fx,fy,1.5,0,7);g.fill();
      }
      g.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--grass');
    }
    // Each forest and mountain hex gets its own look, the same every time.
    function woods(k,row,cx,cy){
      const n=i=>noise(k*3+i,row*5+i*11);
      // Neighbouring hexes lean the same way: pine, leafy or mixed.
      const stand=noise(Math.floor((k+row/2)/5)+40,Math.floor(row/4)+7);
      const spots=[[[-.3,.15],[.3,.15],[0,-.25]],[[-.28,-.14],[.27,-.2],[-.12,.27],[.3,.22]],[[-.2,.12],[.22,-.08]]][Math.floor(n(1)*3)];
      const size=spots.length>3?.82:spots.length<3?1.2:1;
      const disc=(x,y,r,colour)=>{g.fillStyle=colour;g.beginPath();g.arc(x,y,r,0,7);g.fill();};
      // Back to front, so nearer trees overlap the ones behind.
      [...spots].sort((a,b)=>a[1]-b[1]).forEach(([dx,dy],i)=>{
        const x=cx+(dx+(n(i+2)-.5)*.16)*R,y=cy+(dy+(n(i+6)-.5)*.14)*R,s=size*(.85+n(i+9)*.3);
        const leafy=stand>.66?n(i+13)<.85:stand<.4?n(i+13)<.08:n(i+13)<.45;
        const shade=Math.floor(n(i+17)*3);
        if(leafy){
          g.fillStyle='#6b4a2b';g.fillRect(x-R*.04,y,R*.08,R*.26*s);
          const green=tone(LEAF[shade===0?0:shade===1?1:2]);
          disc(x,y-R*.08*s,R*.21*s,green);disc(x-R*.12*s,y+R*.02*s,R*.14*s,green);disc(x+R*.12*s,y+R*.02*s,R*.14*s,green);
          disc(x-R*.06*s,y-R*.14*s,R*.07*s,tone(LEAF_LIGHT));
        }else{
          const green=tone(SPRUCE[shade]);
          triangle(x,y+R*.02*s,R*.22*s,R*.42*s,green);triangle(x,y-R*.14*s,R*.17*s,R*.34*s,green);
        }
      });
    }
    function mountains(k,row,cx,cy){
      const n=i=>noise(k*7+i,row*3+i*5);
      const rock=['#5b5650','#6a625a','#4f4c4e'][Math.floor(n(1)*3)];
      // A peak with its lit side, and sometimes a cap of snow.
      const peak=(x,y,half,high,snow)=>{
        triangle(x,y,half,high,rock);
        g.fillStyle='rgba(255,255,255,.16)';g.beginPath();g.moveTo(x,y-high/2);g.lineTo(x-half,y+high/2);g.lineTo(x-half*.15,y+high/2);g.fill();
        if(!snow&&seasonIdx()!==3)return; // Winter caps every peak.
        const low=y-high/2+high*.36,w=half*.36;
        g.fillStyle='#fff';g.beginPath();g.moveTo(x,y-high/2);g.lineTo(x+w,low);g.lineTo(x+w*.4,low-high*.08);g.lineTo(x,low+high*.04);g.lineTo(x-w*.45,low-high*.08);g.lineTo(x-w,low);g.closePath();g.fill();
      };
      const shape=Math.floor(n(2)*4),j=(n(3)-.5)*.2*R,side=n(4)<.5?-1:1;
      if(shape===0){ // One tall summit.
        peak(cx+j,cy-R*.04,R*.62,R*1.05,true);
      }else if(shape===1){ // Twin peaks.
        peak(cx+side*R*.22,cy-R*.06,R*.42,R*.86,n(5)<.7);
        peak(cx-side*R*.22,cy+R*.16,R*.4,R*.62,n(6)<.3);
      }else if(shape===2){ // A small range.
        peak(cx+j*.5,cy-R*.14,R*.36,R*.66,n(5)<.6);
        peak(cx-R*.34,cy+R*.18,R*.32,R*.52,false);
        peak(cx+R*.33,cy+R*.2,R*.34,R*.56,n(6)<.25);
      }else{ // A bare crag with scree at its foot.
        peak(cx+j,cy+R*.04,R*.56,R*.8,false);
        g.fillStyle='#8b837a';
        for(let i=0;i<3;i++){g.beginPath();g.arc(cx+(n(7+i)-.5)*R*1.1,cy+R*(.42+n(10+i)*.1),R*.08,0,7);g.fill();}
      }
    }
    // Flowers, trees, peaks and so on, on top of a hex's colour.
    function decorate(k,row,cx,cy,kind){
        if(kind==='--grass'&&!structures.has(k+','+row)&&!roadHexes.has(k+','+row))flowers(k,row,cx,cy);
        if(kind==='--pond'){
          g.fillStyle='#d8fff1';
          for(const [dx,dy,r] of [[-.25,-.15,.2],[.25,.1,.16],[-.1,.35,.11]]){
            const sx=cx+dx*R,sy=cy+dy*R,a=r*R;
            g.fillRect(sx-a,sy-1.2,2*a,2.4);g.fillRect(sx-1.2,sy-a,2.4,2*a);
          }
        }else if(kind==='--rocks'){
        triangle(cx-R*.22,cy+R*.05,R*.28,R*.85,'#565d66');triangle(cx+R*.26,cy+R*.2,R*.24,R*.55,'#6b737d');
        g.fillStyle='#fff';g.fillRect(cx-R*.55,cy+R*.45,R*1.1,R*.08);
      }else if(kind==='--reef'){
        g.fillStyle='#5f6b60';
        for(const [dx,dy,r] of [[-.3,-.1,.17],[.15,-.25,.11],[.22,.22,.2],[-.18,.34,.1]]){
          g.beginPath();g.arc(cx+dx*R,cy+dy*R,r*R,0,7);g.fill();
        }
      }else if(kind==='--mountain'){
          mountains(k,row,cx,cy);
        }else if(kind==='--forest'){
          woods(k,row,cx,cy);
        }
    }
    function clamp(){
      const fit=(v,world,view)=>world<view?(world-view)/2:Math.min(Math.max(v,0),world-view);
      x=fit(x,WW,c.clientWidth/z);y=fit(y,WH,c.clientHeight/z);
    }
    function draw(){
      // Roads you build (or lose) change the map: pick them up.
      if(world&&world.roadVersion!==seenRoads){
        seenRoads=world.roadVersion;
        roads.length=0;roads.push(...world.map.roads);
        roadHexes.clear();for(const road of roads)for(const p of road)roadHexes.add(p.join(','));
      }
      if(!COLS)return;
      clamp();
      const d=devicePixelRatio||1,vw=c.clientWidth,vh=c.clientHeight;
      c.width=vw*d;c.height=vh*d;
      const css=getComputedStyle(document.documentElement),col=n=>look(n)||css.getPropertyValue(n);
      g.setTransform(d*z,0,0,d*z,-x*d*z,-y*d*z);
      g.lineWidth=2;g.strokeStyle=col('--line');
      const r0=Math.max(0,Math.floor(y/(1.5*R))-1),r1=Math.min(ROWS-1,Math.ceil((y+vh/z)/(1.5*R))+1);
      const c0=Math.max(0,Math.floor(x/W)-1),c1=Math.min(COLS-1,Math.ceil((x+vw/z)/W));
      for(let row=r0;row<=r1;row++)for(let k=c0;k<=c1;k++){
        const [cx,cy]=center(k,row);
        g.beginPath();
        for(let i=0;i<6;i++){const a=Math.PI/3*i-Math.PI/2;g.lineTo(cx+R*Math.cos(a),cy+R*Math.sin(a));}
        g.closePath();
        const town=settled.get(k+','+row);
        const kind=town?'--town':'--'+cells[row*COLS+k].terrain;
        g.fillStyle=col(pick&&pick[0]===k&&pick[1]===row?'--pick':kind);
        g.fill();g.stroke();
        decorate(k,row,cx,cy,kind);
      }
      g.save();g.lineWidth=R*.38;g.lineCap='round';g.lineJoin='round';g.strokeStyle=col('--river');
      for(const river of rivers){
        g.beginPath();river.path.forEach((p,i)=>i?g.lineTo(...center(...p)):g.moveTo(...center(...p)));g.stroke();
      }
      g.restore();
      drawRoads();
      structures.forEach((kind,at)=>{
        const [sx,sy]=center(...at.split(',').map(Number));
        {const [ak,ar]=at.split(',').map(Number);houseHere=cells[ar*COLS+ak].house||'ember';}
        drawStructure(kind,sx,sy);
        const held=world&&world.heldAt&&world.heldAt(at.split(',').map(Number));
        if(held){ // A held place flies the gang's colours.
          const colour=GANG_LOOK[held.gang]||'#888';
          g.save();g.lineWidth=2;g.strokeStyle='#2e1f10';g.beginPath();g.moveTo(sx+R*.5,sy+R*.45);g.lineTo(sx+R*.5,sy-R*.7);g.stroke();
          g.beginPath();g.moveTo(sx+R*.5,sy-R*.7);g.lineTo(sx+R*1.05,sy-R*.5);g.lineTo(sx+R*.5,sy-R*.3);g.closePath();
          g.fillStyle=colour;g.fill();g.lineWidth=1.5;g.strokeStyle='#1c1c1e';g.stroke();g.restore();
        }
      });
      settled.forEach((s,key)=>{
        const [k,row]=key.split(',').map(Number),[cx,cy]=center(k,row);
        buildings(cx,cy,s.length,s);outline(k,row,cx,cy,s);
      });
      seaFx(r0,r1,c0,c1);
      // Wreckage: a broken hull and mast in a pulsing ring, with gulls overhead.
      for(const w of world.wrecks||[]){
        const [wx0,wy0]=center(...w.at),now=performance.now()/1000,b=Math.sin(now*2+w.at[0])*1.5;
        g.save();g.translate(wx0,wy0+b);g.rotate(.18);
        g.fillStyle='#6a4a2a';g.strokeStyle='#2c1c0e';g.lineWidth=1.6;
        g.beginPath();g.moveTo(-R*.45,R*.02);g.lineTo(R*.45,-R*.05);g.lineTo(R*.3,R*.26);g.lineTo(-R*.3,R*.28);g.closePath();g.fill();g.stroke();
        g.strokeStyle='#4a3320';g.lineWidth=3;g.beginPath();g.moveTo(-R*.05,R*.02);g.lineTo(R*.14,-R*.5);g.stroke();
        g.fillStyle='rgba(240,236,224,.85)';g.beginPath();g.moveTo(R*.12,-R*.46);g.lineTo(R*.36,-R*.2);g.lineTo(R*.1,-R*.22);g.closePath();g.fill();
        g.fillStyle='#8a6a40';g.fillRect(-R*.62,R*.18,R*.16,R*.06);g.fillRect(R*.5,R*.08,R*.14,R*.06);
        g.restore();
        g.save();g.setLineDash([5,5]);g.lineDashOffset=-now*12;g.lineWidth=2.2;g.strokeStyle='rgba(255,214,60,.95)';
        g.beginPath();g.arc(wx0,wy0,R*(.8+.06*Math.sin(now*3)),0,7);g.stroke();g.restore();
        if(w.survivors){g.fillStyle='#fff';g.strokeStyle='#222';g.lineWidth=2.5;g.font=`bold ${R*.38}px system-ui`;g.textAlign='center';g.strokeText('SOS',wx0,wy0-R*.62);g.fillText('SOS',wx0,wy0-R*.62);}
      }
      for(const exit of exits){
        const [ex,ey]=center(...exit);
        g.save();g.translate(ex,ey);g.fillStyle='#ffd84d';g.beginPath();g.arc(0,0,R*.7,0,7);g.fill();
        g.strokeStyle='#4a2c17';g.lineWidth=4;g.lineCap='round';g.beginPath();
        g.moveTo(R*.3,R*.3);g.lineTo(-R*.3,-R*.3);g.moveTo(-R*.3,R*.1);g.lineTo(-R*.3,-R*.3);g.lineTo(R*.1,-R*.3);
        g.stroke();g.restore();
      }
      for(const den of world.hideouts){
        const [hx,hy]=center(...den.at);
        triangle(hx-R*.1,hy+R*.12,R*.55,R*.85,'#6b4a2b');triangle(hx-R*.1,hy+R*.33,R*.18,R*.42,'#1b120a');
        g.fillStyle='#222';g.fillRect(hx+R*.4,hy-R*.6,2.5,R*1.05);
        g.fillStyle=GANG_LOOK[den.gang];g.fillRect(hx+R*.4+2,hy-R*.6,R*.42,R*.3);
      }
      // Selecting a lighthouse shows the waters it lights.
      if(pick&&cells[pick[1]*COLS+pick[0]].structure==='lighthouse'){
        g.fillStyle='rgba(255,230,120,.35)';
        for(let row=r0;row<=r1;row++)for(let k=c0;k<=c1;k++){
          if(world.distance([k,row],pick)>world.lightReach(pick)||!world.isWater([k,row]))continue;
          g.beginPath();g.arc(...center(k,row),R*.85,0,7);g.fill();
        }
      }
      // Units slide along the hexes they crossed this turn.
      for(const u of world.units){
        if(u.sunk||(world.hiddenInFog&&world.hiddenInFog(u)))continue;
        if(u.away&&(progress===1||u.trail.length===1))continue;
        const at=(heroOnly&&u!==world.hero?1:progress)*(u.trail.length-1),i=Math.floor(at),f=at-i;
        const [ax,ay]=center(...u.trail[i]),[bx,by]=center(...u.trail[Math.min(i+1,u.trail.length-1)]);
        const lower=settled.has(u.pos.join(','))||structures.has(u.pos.join(','))?R*.3:0;
        // A gang sharing a hex is spread out so all of it shows.
        const ux=ax+(bx-ax)*f+(u.gang&&!u.kind?(u.slot%3-1)*R*.48:0),uy=ay+(by-ay)*f+lower-(u.gang&&!u.kind&&u.slot>2?R*.5:0);
        if(u.ghost){
          g.save();g.beginPath();g.arc(ux,uy,R*.62,0,7);g.fillStyle='rgba(225,240,255,.85)';g.fill();
          g.setLineDash([4,4]);g.lineWidth=2;g.strokeStyle='#5b7fa6';g.stroke();
          g.globalAlpha=.4;drawUnit(g,u.type,ux,uy,R,u.kind?u.gang+'|'+u.kind:u.gang||u.name);g.restore();
        }else if(isShip(u)){
          shipFx(u,ux,uy,i);
          // Sails lean away from the wind.
          g.save();g.translate(ux,uy);g.transform(1,0,-.14*WIND[world.wind][0],1,0,0);g.translate(-ux,-uy);
          drawUnit(g,u.type,ux,uy,R,u.kind?u.gang+'|'+u.kind:u.gang||u.name,false,!!u.mine,!!u.captor,u.rival?world.houseColour(u):false);g.restore();
          gulls(u,ux,uy);
        }else drawUnit(g,u.type,ux,uy,R,u.kind?u.gang+'|'+u.kind:u.gang||u.name,u.type==='hero'&&world.isWater(u.pos),!!u.mine,!!u.captor,u.rival?world.houseColour(u):false);
        // Gold pips under your own seasoned units: one for each level above the first.
        if(u.mine&&world.skill&&world.skill(u)>1){
          const n=world.skill(u)-1;g.save();g.fillStyle='#ffd21f';g.strokeStyle='#5a3a00';g.lineWidth=1.2;
          for(let k=0;k<n;k++){g.beginPath();g.arc(ux-(n-1)*3.5+k*7,uy+R*.78,2.6,0,7);g.fill();g.stroke();}
          g.restore();
        }
        // A gold crown marks your hero.
        if(u.type==='hero'){
          g.beginPath();
          [[-.34,-.62],[-.34,-.98],[-.17,-.8],[0,-1.05],[.17,-.8],[.34,-.98],[.34,-.62]].forEach(([a,b])=>g.lineTo(ux+a*R,uy+b*R));
          g.closePath();g.fillStyle='#ffd21f';g.fill();g.lineWidth=2;g.strokeStyle='#5a3a00';g.stroke();
        }
        // A hull bar over damaged ships.
        const full=MAX[u.type];
        if(full&&u.hull<full){
          g.fillStyle='#222';g.fillRect(ux-R*.6,uy-R*.95,R*1.2,6);
          g.fillStyle=u.hull>full/2?'#5cd65c':'#ff5a4a';g.fillRect(ux-R*.6+1,uy-R*.95+1,(R*1.2-2)*u.hull/full,4);
        }
      }
      // Storms darken the sea they cover, with rain slanting through.
      if(world.storms&&world.storms.length){
        g.save();
        for(const [c,r] of world.stormHexes()){
          const [sx,sy]=center(c,r);
          g.beginPath();
          for(let i=0;i<6;i++){const a=Math.PI/3*i-Math.PI/2;g[i?'lineTo':'moveTo'](sx+R*Math.cos(a),sy+R*Math.sin(a));}
          g.closePath();g.fillStyle='rgba(25,30,55,.5)';g.fill();
          g.strokeStyle='rgba(220,230,255,.55)';g.lineWidth=Math.max(1,1.5/z);g.beginPath();
          for(const k of [-.45,-.1,.25]){g.moveTo(sx+R*k,sy-R*.35);g.lineTo(sx+R*k-R*.18,sy+R*.2);}
          g.stroke();
        }
        g.restore();
      }
      // What your steward has built: your roads in green, and a pip for each level of an improvement.
      if(world.made&&world.made.size){
        g.save();g.lineCap='round';g.lineWidth=Math.max(2,3/z);g.strokeStyle='rgba(31,209,90,.75)';g.setLineDash([R*.25,R*.2]);g.beginPath();
        for(const [a,b] of world.made.values()){g.moveTo(...center(...a));g.lineTo(...center(...b));}
        g.stroke();g.restore();
      }
      if(world.levels){
        g.save();
        for(const rec of world.levels.values()){
          const [lx,ly]=center(...rec.at);
          for(let i=0;i<rec.level;i++){g.beginPath();g.arc(lx-R*.2+i*R*.4,ly+R*.72,R*.13,0,7);g.fillStyle=TEAM.light;g.fill();g.lineWidth=1.5;g.strokeStyle='#fff';g.stroke();}
        }
        g.restore();
      }
      // The watchtower rings every bandit and pirate it can see.
      if(world.has('watchtower')){
        g.save();g.lineWidth=Math.max(2,2.5/z);g.strokeStyle='#e03a2e';
        for(const f of world.sights()){const [fx,fy]=center(...f.pos);g.beginPath();g.arc(fx,fy,R*.9,0,7);g.stroke();}
        g.restore();
      }
      // A gold dashed ring marks the unit being followed.
      if(followed&&!followed.sunk&&!followed.away&&!followed.ghost&&!followed.gone){
        const [rx,ry]=center(...followed.pos);
        g.save();g.setLineDash([6,5]);g.lineWidth=Math.max(2.5,3/z);g.strokeStyle='#ffc21a';
        g.beginPath();g.arc(rx,ry,R*.92,0,7);g.stroke();g.restore();
      }
      // A shield with a number marks any hex where units are stacked, coloured by who they are:
      // green yours, blue the guardians, black pirates, a gang's own colour for gangs, grey the rest.
      if(progress===1){
        const stacks=new Map();
        for(const u of world.units){
          if(u.sunk||u.away||u.ghost||u.type==='gulls'||u.type==='songbirds')continue;
          const key=u.pos.join(',');
          if(!stacks.has(key))stacks.set(key,[]);
          stacks.get(key).push(u);
        }
        const faction=unitFaction;
        const rank=['mine','gang','pirates','guard','civil','other'];
        for(const [key,list] of stacks){
          if(list.length<2)continue;
          const tally=new Map();
          for(const u of list){const [k,col]=faction(u);const t=tally.get(k)||{n:0,col,k};t.n++;tally.set(k,t);}
          // The biggest group sets the colour; a tie goes to the more notable one.
          const best=[...tally.values()].sort((x,y)=>y.n-x.n||rank.indexOf(x.k.split(':')[0])-rank.indexOf(y.k.split(':')[0]))[0];
          const [cx,cy]=center(...list[0].pos),w=Math.max(R*.27,9/z),sx=cx+R*.72,sy=cy-R*.62+(settled.has(key)||structures.has(key)?R*.3:0);
          g.save();g.beginPath();
          g.moveTo(sx-w,sy-w);g.lineTo(sx+w,sy-w);g.lineTo(sx+w,sy+w*.3);
          g.quadraticCurveTo(sx+w,sy+w*1.1,sx,sy+w*1.4);g.quadraticCurveTo(sx-w,sy+w*1.1,sx-w,sy+w*.3);g.closePath();
          g.fillStyle=best.col;g.fill();g.lineWidth=Math.max(1.5,1.8/z);g.strokeStyle='#fff';g.stroke();
          const light=/^#(f|e)/i.test(best.col);
          g.fillStyle=light?'#222':'#fff';g.font=`700 ${w*1.35}px system-ui,sans-serif`;g.textAlign='center';g.textBaseline='middle';
          g.fillText(list.length,sx,sy+w*.05);g.restore();
        }
      }
      // While you are moving the hero: reach this turn, and the way ahead.
      if(moving&&world.hero&&!world.hero.sunk){
        g.fillStyle='rgba(255,210,31,.35)';
        for(const p of world.heroReach()){g.beginPath();g.arc(...center(...p),R*.62,0,7);g.fill();}
        // Who he will fight: a red ring for foes beside him now, a dashed one for foes beside where he is heading.
        const h=world.hero;
        const ring=(f,dash)=>{const [fx,fy]=center(...f.pos);g.save();g.lineWidth=Math.max(2.5,3/z);g.strokeStyle='#e0301e';if(dash)g.setLineDash([5,4]);
          g.beginPath();g.arc(fx,fy,R*.85,0,7);g.stroke();g.setLineDash([]);g.lineWidth=Math.max(3,3.5/z);g.lineCap='round';const sx=fx+R*.6,sy=fy-R*.6,k=R*.22;g.beginPath();g.moveTo(sx-k,sy-k);g.lineTo(sx+k,sy+k);g.moveTo(sx+k,sy-k);g.lineTo(sx-k,sy+k);g.stroke();g.restore();};
        for(const f of world.heroTargets(h.pos))ring(f,false);
        if(h.dest)for(const f of world.heroTargets(h.dest))if(!world.heroTargets(h.pos).includes(f))ring(f,true);
        g.fillStyle='#e07b00';
        for(const p of world.heroRoute()){g.beginPath();g.arc(...center(...p),R*.17,0,7);g.fill();}
      }
      // Settlement names, kept the same size on screen whatever the zoom.
      if(z>=.5){
        g.save();g.font=`600 ${12/z}px system-ui,sans-serif`;g.textAlign='center';g.lineJoin='round';
        g.lineWidth=3/z;g.strokeStyle='#fff';g.fillStyle='#222';
        for(const places of new Set(settled.values())){
          const [k,row]=places[0],text=cells[row*COLS+k].name||'';
          // Centred under the whole place, below its lowest hex.
          const spots=places.map(q=>center(...q)),cx=spots.reduce((a,q)=>a+q[0],0)/spots.length,below=Math.max(...spots.map(q=>q[1]))+R*1.5;
          // A star for thriving towns, an arrow for destitute ones, red when hungry.
          const score=world.economy.score(places[0]),ev=world.eventAt(world.townBy(places[0])),mark=(score>=75?' \u2605':score<25?' \u25BC':'')+(ev?' '+EVENTS[ev.kind].mark:'');
          g.fillStyle=world.economy.hungry.has(places[0].join(','))?'#c0271c':ev?'#a85d00':'#222';
          g.strokeText(text+mark,cx,below);g.fillText(text+mark,cx,below);
        }
        for(const hs of world.houses||[]){if(!hs.on)continue;const [hx,hy]=center(...hs.at);g.fillStyle=HOUSES[hs.id].colour;g.save();g.strokeStyle='#fff';g.strokeText(HOUSES[hs.id].name,hx,hy+R*1.5);g.fillStyle=shade(HOUSES[hs.id].colour,.7);g.fillText(HOUSES[hs.id].name,hx,hy+R*1.5);g.restore();}
        if(world.mansion){
          const [mx,my]=center(...world.mansion);
          g.fillStyle='#222';const mname=world.nameOf(world.mansion)||'Mansion';g.strokeText(mname,mx,my+R*1.5);g.fillText(mname,mx,my+R*1.5);
        }
        g.restore();
      }
      host.dispatchEvent(new CustomEvent('zoomchange',{detail:z}));
      if(world.mansion)host.dispatchEvent(new CustomEvent('purse',{detail:{silver:world.silver(),used:world.crewSize(),cap:world.crewCap(),rep:world.rep&&{you:Math.round(world.rep.you),rival:Math.round(world.rep.best),leader:world.rep.leader}}}));
    }
    function select(p){
      pick=p;
      let info=null;
      if(p){
        const [col,row]=p,at=p.join(','),size=settled.get(at)?.length;
        info={
          col,row,
          tile:host.tilePicture(p,64),
          hero:moving&&world.hero?world.heroLine()
            :world.hero&&!world.hero.sunk&&world.hero.pos.join(',')===at?'Your hero is here. Tap this hexagon again to move him.':null,
          terrain:cells[row*COLS+col].terrain,
          feature:size?['village','town','city'][size-1]:structures.get(at),
          size,
          road:roads.some(l=>l.some(c=>c.join(',')===at)),
          name:world.hideoutAt(p)?`Hideout of the ${world.hideoutAt(p).gang}`:exits.some(e=>e.join(',')===at)?'Sea lane to the Mainland':world.nameOf(p)||rivers.find(r=>r.path.some(c=>c.join(',')===at))?.name,
          river:rivers.find(r=>r.path.some(c=>c.join(',')===at))?.name,
          goods:world.goodsAt(p),
          slots:structures.get(at)==='mansion'?[...world.slots]:null,
          mansion:structures.get(at)==='mansion'?world.mansionReport():null,
          choices:Object.keys(CRAFT),
          crew:structures.get(at)==='mansion'?world.crewReport('mansion'):size===3?world.crewReport('city'):null,
          units:world.at(p).filter(u=>!(world.hiddenInFog&&world.hiddenInFog(u))).map(u=>({type:u.type,name:u.name,called:world.called&&world.called(u),exp:world.xpReport&&world.xpReport(u),unit:u,following:u===followed,mine:!!u.mine,rival:u.rival?world.houseColour(u):false,captor:!!u.captor,gang:u.gang,kind:u.kind,ghost:!!u.ghost,afloat:u.type==='hero'&&world.isWater(u.pos),goal:u.ghost?`a ghost, returns in ${u.ghost}`:u.goal,carries:listGoods(u.hold),hull:MAX[u.type]&&`${u.hull}/${MAX[u.type]}`,now:u.hull,max:MAX[u.type],label:HULL[u.type]?'Hull':'Health'})),
        };
      }
      host.dispatchEvent(new CustomEvent('select',{detail:info}));
      draw();
    }
    function zoom(f,px=c.clientWidth/2,py=c.clientHeight/2){
      const n=Math.min(2.5,Math.max(Math.min(.2,c.clientWidth/WW),z*f));
      x+=px/z-px/n;y+=py/z-py/n;z=n;draw();
    }
    const local=e=>{const b=c.getBoundingClientRect();return[e.clientX-b.left-c.clientLeft,e.clientY-b.top-c.clientTop]};
    // Fingers on the glass: one drags the map, two pinch it in or out.
    const fingers=new Map();let pinch=null,wasPinch=false;
    const spread=()=>{const [a,b]=[...fingers.values()];return{d:Math.hypot(a.x-b.x,a.y-b.y)||1,mx:(a.x+b.x)/2,my:(a.y+b.y)/2};};
    c.onpointerdown=e=>{
      c.setPointerCapture(e.pointerId);
      const [px,py]=local(e);fingers.set(e.pointerId,{x:px,y:py});
      if(fingers.size===2){
        const s=spread();pinch={d:s.d,z,wx:x+s.mx/z,wy:y+s.my/z};drag=null;wasPinch=true;
      }else if(fingers.size===1){drag={sx:e.clientX,sy:e.clientY,x,y,moved:false};wasPinch=false;}
    };
    c.onpointermove=e=>{
      if(fingers.has(e.pointerId)){const [px,py]=local(e);fingers.set(e.pointerId,{x:px,y:py});}
      if(pinch&&fingers.size>=2){
        const s=spread(),n=Math.min(2.5,Math.max(Math.min(.2,c.clientWidth/WW),pinch.z*s.d/pinch.d));
        z=n;x=pinch.wx-s.mx/n;y=pinch.wy-s.my/n;draw();return;
      }
      if(!drag)return;
      const dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;
      if(Math.hypot(dx,dy)>5)drag.moved=true;
      if(drag.moved){x=drag.x-dx/z;y=drag.y-dy/z;draw();}
    };
    c.onpointerup=e=>{
      fingers.delete(e.pointerId);
      if(pinch){
        // A pinch never counts as a tap. If one finger stays down it carries on as a drag.
        if(fingers.size<2)pinch=null;
        drag=null;
        if(fingers.size===1){const f=[...fingers.values()][0],b=c.getBoundingClientRect();drag={sx:f.x+b.left+c.clientLeft,sy:f.y+b.top+c.clientTop,x,y,moved:true};}
        return;
      }
      if(wasPinch){if(!fingers.size)wasPinch=false;drag=null;return;}
      if(drag&&!drag.moved){
        const [px,py]=local(e),wx=x+px/z,wy=y+py/z;
        let best=null,bd=R*R;
        const near=Math.round((wy-R)/(1.5*R));
        for(let row=near-1;row<=near+1;row++){
          if(row<0||row>=ROWS)continue;
          const k=Math.round(wx/W-.5-(row%2)/2);
          if(k<0||k>=COLS)continue;
          const [cx,cy]=center(k,row),q=(wx-cx)**2+(wy-cy)**2;
          if(q<bd){bd=q;best=[k,row];}
        }
        if(best){
          const heroHere=world.hero&&!world.hero.sunk&&best.join(',')===world.hero.pos.join(',');
          if(moving&&heroHere){
            // Tapping the hero again lets go of him.
            moving=false;host.dispatchEvent(new CustomEvent('hero',{detail:false}));select(best);
          }else if(moving){world.heroOrder(best);heroOnly=true;select(best);slide();}
          else if(heroHere&&pick&&best.join(',')===pick.join(',')){
            // Tapping the selected hero again takes control of him: the way a second tap follows a unit.
            followed=null;moving=true;host.dispatchEvent(new CustomEvent('hero',{detail:true}));select(best);
          }else{
            // Tapping the selected hex again follows its first unit, or lets go.
            if(pick&&best.join(',')===pick.join(',')){
              followed=followed?null:world.at(best).find(u=>!['gulls','songbirds'].includes(u.type))||null;
            }else followed=null;
            select(best);
          }
        }
      }
      drag=null;
    };
    c.onpointercancel=e=>{fingers.delete(e.pointerId);if(fingers.size<2)pinch=null;drag=null;};
    c.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1.1:1/1.1,...local(e));},{passive:false});
    let mapData=null;
    fetch('map.json').then(r=>r.json()).then(map=>{
      mapData=map;
      COLS=map.width;ROWS=map.height;WW=W*(COLS+.5);WH=R*(1.5*(ROWS-1)+2);
      for(const cell of map.cells){
        cells[cell.row*COLS+cell.col]=cell;
        if(cell.structure)structures.set(cell.col+','+cell.row,cell.structure);
      }
      flats=null;for(const places of map.settlements)for(const p of places)settled.set(p.join(','),places);
      roads.push(...map.roads);
      for(const road of map.roads)for(const p of road)roadHexes.add(p.join(','));
      exits.push(...(map.exits||[]));
      rivers.push(...(map.rivers||[]));
      world=new World(map);
      host.dispatchEvent(new CustomEvent('ships',{detail:world.shipReport()}));
      host.dispatchEvent(new CustomEvent('load',{detail:[COLS,ROWS]}));
      host.home();
    });
    new ResizeObserver(draw).observe(c);
    matchMedia('(prefers-color-scheme:dark)').addEventListener('change',draw);
    // Your own touches: the hero's name, the Mansion's name and your team colour. Saved with the game.
    host.custom={hero:'',mansion:'',colour:'',houses:{}};
    host.customState=()=>({hero:world&&world.hero?(world.called?world.called(world.hero):world.hero.called)||'':'',mansion:world&&world.mansion?world.nameOf(world.mansion)||'Mansion':'Mansion',colour:TEAM.main,look:{...HERO_LOOK},houses:world?(world.houses||[]).slice().sort((a,b)=>HOUSE_IDS.indexOf(a.id)-HOUSE_IDS.indexOf(b.id)).map(x=>({id:x.id,name:HOUSES[x.id].name,theme:HOUSES[x.id].blurb,colour:HOUSES[x.id].colour,on:x.on})):[]});
    host.customize=c=>{
      if(!c)return;
      Object.assign(host.custom,c);
      if(host.custom.colour)setTeam(host.custom.colour);
      if(host.custom.look)setHeroLook(host.custom.look);
      if(world){
        if(host.custom.hero&&world.hero)world.hero.called=host.custom.hero;
        if(world.mansion)world.cell(world.mansion).name=host.custom.mansion||'Mansion';
        for(const [id,on] of Object.entries(host.custom.houses||{}))world.setHouseOn(id,on);
      }
      flats=null;seenRoads=NaN;
      if(world){select(pick);draw();}
    };
    host.zoomIn=()=>zoom(1.25);
    host.zoomOut=()=>zoom(.8);
    // The start is the Mansion, in the middle of the view.
    host.home=()=>{
      z=1;x=y=0;
      if(world&&world.mansion){const [cx,cy]=center(...world.mansion);x=cx-c.clientWidth/2;y=cy-c.clientHeight/2;}
      draw();
    };
    host.seaText=()=>world&&world.seaLine?world.seaLine():'';
    // The sea keeps moving while nothing else does.
    setInterval(()=>{if(world&&progress===1&&!drag&&!document.hidden)draw();},110);
    // The look of one hex on its own, for the information panel.
    host.tilePicture=(p,size)=>{
      if(!COLS)return null;
      const [k,row]=p,d=devicePixelRatio||1,cv=document.createElement('canvas'),saved=g;
      cv.width=cv.height=size*d;
      g=cv.getContext('2d');
      const css=getComputedStyle(document.documentElement),[cx,cy]=center(k,row),scale=size/(2*R)*1.08;
      g.setTransform(d*scale,0,0,d*scale,d*(size/2-cx*scale),d*(size/2-cy*scale));
      g.lineWidth=2;g.strokeStyle=css.getPropertyValue('--line');
      g.beginPath();
      for(let i=0;i<6;i++){const a=Math.PI/3*i-Math.PI/2;g.lineTo(cx+R*Math.cos(a),cy+R*Math.sin(a));}
      g.closePath();
      const town=settled.get(k+','+row),kind=town?'--town':'--'+cells[row*COLS+k].terrain;
      g.fillStyle=look(kind)||css.getPropertyValue(kind);g.fill();g.stroke();
      decorate(k,row,cx,cy,kind);
      const at=k+','+row;
      // Roads run from the middle towards each neighbour they join, as they do on the map.
      const links=roads.filter(l=>l.some(q=>q.join(',')===at));
      if(links.length&&structures.get(at)!=='bridge'){
        g.lineWidth=R*.2;g.lineCap='round';g.strokeStyle='#8a5a2b';
        g.beginPath();
        for(const [a,b] of links){const [ox,oy]=center(...(a.join(',')===at?b:a));g.moveTo(cx,cy);g.lineTo(cx+(ox-cx)*.5,cy+(oy-cy)*.5);}
        g.stroke();
      }
      bridgeReach=.5;
      houseHere=cells[row*COLS+k].house||'ember';
      if(structures.has(at))drawStructure(structures.get(at),cx,cy);
      bridgeReach=.35;
      if(town)buildings(cx,cy,town.length,town);
      g=saved;
      return cv;
    };
    host.showMansion=()=>{if(!world||!world.mansion)return;const [mx,my]=center(...world.mansion);x=mx-c.clientWidth/z/2;y=my-c.clientHeight/z/2;select(world.mansion);draw();};
    host.clearSelection=()=>{followed=null;moving=false;host.dispatchEvent(new CustomEvent('hero',{detail:false}));select(null);};
    // The hero button: find the hero, then tap hexes to send them there.
    host.moveHero=()=>{
      if(!world||!world.hero)return;
      moving=!moving;
      if(moving){
        const [hx,hy]=center(...world.hero.pos);
        x=hx-c.clientWidth/z/2;y=hy-c.clientHeight/z/2;
        select(world.hero.pos);
      }else draw();
      host.dispatchEvent(new CustomEvent('hero',{detail:moving}));
    };
    // Ride the hero towards the closest trouble.
    host.trouble=()=>{
      if(!world||!world.hero)return 'You have no hero yet: hire one at the Mansion.';
      if(world.hero.sunk)return 'Your hero is down and cannot ride yet.';
      const t=world.heroTrouble();
      if(!t)return 'Nothing to ride for: the roads are quiet.';
      moving=true;host.dispatchEvent(new CustomEvent('hero',{detail:true}));
      world.heroOrder(t.stand);heroOnly=true;
      const [hx,hy]=center(...world.hero.pos);x=hx-c.clientWidth/z/2;y=hy-c.clientHeight/z/2;
      select(world.hero.pos);slide();
      return `Riding for ${t.what}: about ${t.turns} ${t.turns===1?'turn':'turns'} away.`;
    };
    // Centre the view on your hero and show his card, without sending him anywhere.
    host.findHero=()=>{
      if(!world||!world.hero)return 'You have no hero yet: hire one at the Mansion.';
      const [hx,hy]=center(...world.hero.pos);x=hx-c.clientWidth/z/2;y=hy-c.clientHeight/z/2;
      select(world.hero.pos);draw();
      return '';
    };
    host.follow=u=>{if(!world)return;followed=followed===u?null:u;select(pick);};
    host.build=key=>{if(world){world.build(key);select(pick);draw();}};
    host.dismiss=id=>{if(world){world.dismiss(id);select(pick);}};
    host.hire=type=>{if(world){world.hire(type);select(pick);}};
    host.setOrder=(id,order)=>{if(world){world.setOrder(id,order);select(pick);}};
    host.setSlot=(i,good)=>{if(world){world.setSlot(i,good);select(pick);}};
    // Units slide from where they were to where they are.
    function slide(){
      cancelAnimationFrame(frame);
      const start=performance.now();
      const tick=now=>{
        progress=Math.min(1,Math.max(0,now-start)/600);
        draw();
        if(progress<1)frame=requestAnimationFrame(tick);
      };
      progress=0;
      frame=requestAnimationFrame(tick);
    }
    // Saving: the whole world, the roads built so far, and where you were looking.
    host.saveGame=()=>world?{format:SAVE_FORMAT,turn:world.turn,silver:world.silver?world.silver():0,saved:new Date().toISOString(),
      world:packWorld(world),roads:world.map.roads,view:{x,y,z},custom:host.custom}:null;
    host.loadGame=data=>{
      if(!mapData||!data||data.format!==SAVE_FORMAT)return false;
      try{
        mapData.roads=data.roads;
        world=unpackWorld(data.world,mapData);
      }catch(err){console.error(err);return false;}
      seenRoads=NaN;flats=null;followed=null;moving=false;heroOnly=false;progress=1;
      x=data.view.x;y=data.view.y;z=data.view.z;
      host.dispatchEvent(new CustomEvent('hero',{detail:false}));
      host.dispatchEvent(new CustomEvent('ships',{detail:world.shipReport()}));
      host.dispatchEvent(new CustomEvent('zoomchange',{detail:z}));
      host.dispatchEvent(new CustomEvent('turn',{detail:world.turn,bubbles:false}));
      host.customize(data.custom||{hero:'',mansion:'',colour:host.custom.colour,houses:{}});
      pick=null;select(null);draw();
      return true;
    };
    host.endTurn=()=>{
      if(!world)return;
      world.step();
      heroOnly=false;
      host.dispatchEvent(new CustomEvent('ships',{detail:world.shipReport()}));
      host.dispatchEvent(new CustomEvent('turn',{detail:world.turn}));
      // A followed unit takes the selection with it, and the view keeps it in sight.
      if(followed){
        if(followed.gone)followed=null;
        else if(!followed.sunk&&!followed.away&&!followed.ghost){
          pick=[...followed.pos];
          const [fx,fy]=center(...pick),vw=c.clientWidth/z,vh=c.clientHeight/z;
          if(fx<x+W||fx>x+vw-W||fy<y+2*R||fy>y+vh-2*R){x=fx-vw/2;y=fy-vh/2;}
        }
      }
      select(pick); // Refresh the panel: units may have arrived or left.
      slide();
    };
  }
}
customElements.define('hex-field', HexField);
