/* Olaylar ve geçişler. Fotoğraf katmanı ekranlar arasında korunur; kamera kesintisiz kayar. */
let TEL=null,onceki='';
const dur=()=>{zam.forEach(clearTimeout);zam=[]};const sonra=(f,m)=>zam.push(setTimeout(f,m));
const titre=()=>{try{S.titre&&navigator.vibrate&&navigator.vibrate(18)}catch{}};
function ciz(yeni){if(!TEL)return;TEL.dataset.e=S.e;TEL.dataset.et=S.et;TEL.classList.toggle('koyu',S.koyu);TEL.classList.toggle('can',!!yeni);if(yeni){clearTimeout(window._bit);window._bit=setTimeout(()=>TEL&&TEL.classList.remove('can'),1300)}
 const ph=TEL.children[0],ui=TEL.children[1],f=FOTOLU.has(S.e)&&S.foto,arka=S.e==='kisiler';
 if(!arka){ph.style.display=f?'':'none';if(f){const im=ph.firstElementChild,k=kadraj(S),e=ETIKET[S.et];if(im&&im.dataset.t===S.et){im.style.width=PW+'px';im.style.height=e.H*k.b+'px';im.style.transform=`translate(${k.x}px,${k.y}px) scale(${k.z})`;im.style.setProperty('--z',k.z);im.querySelector('.mk').innerHTML=isaretCiz(S,k)}else{ph.innerHTML=fotoIc(S);ph.firstElementChild.dataset.t=S.et}}}
 const od=document.activeElement,im2=!yeni&&od&&ui.contains(od)&&['a','d','n','t','v','k','ad'].map(x=>od.dataset[x]!==undefined&&`[data-${x}="${od.dataset[x]}"]`).find(Boolean);ui.innerHTML=E[S.e](S);if(im2)ui.querySelector(im2)?.focus({preventScroll:true});const ort=ui.querySelector('.ort,.pay');if(ort)[...ort.parentElement.children].forEach(x=>x!==ort&&(x.inert=true));const al=ui.querySelector('.ale button,.pay button');if(al&&!ui.contains(document.activeElement))al.focus({preventScroll:true});if(yeni&&S.dokundu&&document.activeElement===document.body){const h=ui.querySelector('h1');if(h){h.tabIndex=-1;h.focus({preventScroll:true})}}sakla();window.notYaz&&notYaz()}
/* Kendi verin yalnız bu tarayıcıda kalır; örnek aile saklanmaz */
function sakla(){if(S.ornek||!S.kisi[0]?.d.length||['acilis','kimin','durum'].includes(S.e))return;try{localStorage.setItem('nutriscan',JSON.stringify({kisi:S.kisi,dolap:S.dolap,koyu:S.koyu,titre:S.titre}))}catch{}}
function kendi(){let k=null;try{k=JSON.parse(localStorage.getItem('nutriscan'))}catch{}return k&&k.kisi?.[0]?.d?.length?Object.assign(ilk(),k,{e:'dolap',gezdi:true}):ilk()}
function git(e,x={}){dur();if(e==='@geri')e=S.metinGeri||'kamera';if(e==='@don')e=S.gGeri||'dolap';if(e==='@urun')e=S.uGeri||'dolap';if(e==='@dene'){S.dene=(S.dene||0)+1;if(S.dene<2)return ciz();S.dene=0;e='okuma'}if(e==='urun'&&['dolap','kelime','kisi'].includes(S.e))S.uGeri=S.e;if(e==='kisiler'&&!['durum','kimin'].includes(S.e))S.kGeri=S.e;if(!['deger','detay','sonuc','metin','okuma','onyuz','kisiler','durum','kimin'].includes(e)&&!(e==='kamera'&&!['dolap','defter','aile','urun'].includes(S.e)))S.hedef='';if(e!=='onyuz')S.cevir=false;if(e==='gonder'){S.gGeri=S.e;S.gitti=false;S.gkim=S.e==='kisi'?S.kp:S.suz>=0?S.suz:S.kisi.length===1?0:-1}if(e==='@cik')e=S.sekme||'dolap';if(['dolap','defter','aile'].includes(e)){S.gezdi=true;S.sekme=e}if(e==='gonder')S.gondr=false;if(e!=='dolap')S.yeni='';if(e==='onyuz')S.kesti=false;if(e==='metin')S.metinGeri=S.e==='metin'?S.metinGeri:S.e;S.uyari='';S.sor=S.sil=false;if(S.e==='durum'&&e!=='durum'&&S.yed&&!x.kaydet){const y=JSON.parse(S.yed);S.kisi=y.k;S.kim=y.i;S.ekli=false}if(S.e==='durum')S.yed=null;S.bekle=!!x.bekle;
 if(!['kisiler','durum','kimin'].includes(S.e))onceki=S.e;S.e=e;if(e!=='detay')S.sade=false;S.faz=0;S.oto=!!x.oto;
 if(e==='metin'&&['kamera','izin','izinyok','bulanik','yuzyok'].includes(S.metinGeri)){S.t='';S.bes={}}
 if(e==='kamera'){urun(S.et);S.elle=false}
 ciz(1);if(e==='kamera'&&x.oto){sonra(()=>{S.faz=1;titre();ciz()},1500)}
 if(e==='okuma')sonra(()=>{titre();git('sonuc')},1500);
 }
function urun(k){const e=ETIKET[k];Object.assign(S,{yok:{},duz:false,et:k,t:e.t,bes:{...e.bes},ml:false,foto:true,onay:{},isik:false})}
const SIRAU=['biskuvi','kuruyemis','gofret','yogurt'];const sirada=()=>urun(SIRAU[(SIRAU.indexOf(S.et)+1)%4]);
const yedek=()=>{S.yed=JSON.stringify({k:S.kisi,i:S.kim})};const uyar=m=>{S.uyari=m;ciz()};const kaydir=f=>{const g=TEL.querySelector('.gv,.dt'),y=g?g.scrollTop:0;f();ciz();const h=TEL.querySelector('.gv,.dt');if(h)h.scrollTop=y};
const EY={
 onCek(){if(S.cevir){const u=S.dolap.find(x=>x.id===S.uid),x=metinU(u);titre();Object.assign(S,{t:x.t,bes:{...x.bes},ml:x.ml,foto:false,elle:false,onay:{}});S.hedef=u.id;return git('sonuc')}S.kesti=true;titre();ciz();sonra(()=>git('kaydet'),900)},yenile(){const u=S.dolap.find(x=>x.id===S.uid),p=URUN[u.id];if(p?.et){urun(p.et);git('kamera',{oto:1});S.hedef=u.id}else{const x=metinU(u);Object.assign(S,{t:x.t,bes:{...x.bes},ml:x.ml,foto:false,elle:true,onay:{},hedef:u.id});git('metin')}},guncelle(){const u=S.dolap.find(x=>x.id===S.hedef);Object.assign(u,{bes:S.bes,ml:S.ml,ts:Date.now()},S.duz||S.elle?{t:S.t}:{},{onay:S.onay,yok:S.yok,oku:!S.elle});if(!S.duz&&!S.elle&&URUN[u.id]?.et)delete u.t;S.elle=false;S.uid=u.id;S.uGeri='dolap';S.hedef='';git('urun')},payKapat(){S.gitti=false;ciz()},payGit(){S.gitti=false;S.gondr=true;ciz()},gizle(){S.gizli=!S.gizli;S.gondr=false;ciz()},dil(){S.dil=S.dil==='en'?'tr':'en';ciz()},gonderT(){S.gitti=true;ciz()},
 urunSil(){S.dolap=S.dolap.filter(u=>u.id!==S.uid);git('dolap')},
 ben(){if(S.ekle){const i=S.kisi.findIndex(k=>k.ad==='Ben');S.ekle=false;S.yeniAd=null;if(i>=0){S.kim=i;return git(S.don||'aile')}yedek();S.kisi.push({ad:'Ben',d:[],r:'#A9B8FF'});S.ekli=true;S.kim=S.kisi.length-1;return git('durum')}S.kisi=[{ad:'Ben',d:[]}];S.kim=0;S.don='';git('durum')},
 yakin(){const a=(TEL.querySelector('#yad').value||S.yeniAd||'').trim();if(!a)return uyar('Kimin için olduğunu seç ya da adını yaz.');const y={ad:a,d:[],r:['#FFD84A','#F2A58E','#A9B8FF','#B9DDA8'][S.ekle?S.kisi.length%4:0]};if(S.ekle){yedek();S.kisi.push(y);S.ekli=true;S.kim=S.kisi.length-1}else{S.kisi=[y];S.kim=0;S.don=''}S.ekle=false;S.yeniAd=null;git('durum')},
 durumTamam(){if(!kisi(S).d.length)return uyar('En az birini seç.');if(S.yed&&!S.ekli){const i=JSON.parse(S.yed).i;if(S.don)S.kim=i}S.ekli=false;git(S.don||'izin',{kaydet:1})},
 izinSor(){S.sor=true;ciz()},izinVer(){git('kamera',{oto:1})},
 isik(){S.isik=!S.isik;ciz()},isikAc(){S.isik=true;git('kamera',{oto:1});S.isik=true},galeri(){if(!S.hedef)sirada();const h=S.hedef;git('okuma');S.hedef=h},cek(){titre();git('okuma')},
 dogru(){S.onay[DURUM[S.sec].b]=1;ciz()},sade(){kaydir(()=>S.sade=true)},
 g(){S.tml=false;S.uyari='';ciz()},ml(){S.tml=true;S.uyari='';ciz()},ksKapat(){git(S.kGeri||'kamera',{bekle:1})},degerYok(){S.yok={...S.yok,[S.alan]:1};const b={...S.bes};delete b[S.alan];S.bes=b;delete S.onay[S.alan];S.sec=kisi(S).d.find(d=>DURUM[d].b===S.alan)||S.sec;git(S.dGeri||'sonuc')},
 degerTamam(){const v=sayi(S.tus);if(v===null||!Number.isFinite(v)||v>100)return uyar(S.tus?'100’den büyük olamaz.':'Bir sayı gir ya da “Etikette yok”a dokun.');if(S.tml!==S.ml)S.bes={};S.ml=S.tml;S.bes={...S.bes,[S.alan]:S.tus};S.onay={...S.onay,[S.alan]:1};S.yok={...S.yok,[S.alan]:0};if(S.urunden){const u=S.dolap.find(x=>x.id===S.uid);if(u)Object.assign(u,{bes:S.bes,ml:S.ml,onay:S.onay})}const n=kisi(S).d.find(d=>DURUM[d].b===S.alan);S.sec=n||S.sec;git(S.dGeri||'sonuc')},
 metinTamam(){const t=TEL.querySelector('#metin').value;if(!t.trim())return uyar('Önce içindekiler listesini yaz.');const bas=['kamera','izin','izinyok','bulanik','yuzyok'].includes(S.metinGeri);if(bas){S.elle=true;S.duz=false;S.foto=false}else if(t!==S.t){S.duz=true;S.foto=false}S.t=t;git('sonuc')},
 kisiEkle(){S.don=S.e;S.yeniAd='';git('kimin');S.ekle=true;ciz()},
 koyu(){S.koyu=!S.koyu;ciz()},titre(){S.titre=!S.titre;ciz()},silSor(){S.sil=true;ciz()},silVaz(){S.sil=false;ciz()},silTamam(){try{localStorage.removeItem('nutriscan')}catch{}S=ilk();git('acilis')}};
function bagla(tel){TEL=tel;
 tel.addEventListener('click',ev=>{S.dokundu=true;const b=ev.target.closest('button');if(!b){if(ev.target.classList.contains('ksl'))git(S.kGeri||'kamera',{bekle:1});return}const d=b.dataset;
  if(d.a)return EY[d.a]();
  if(d.g==='sonuc'&&S.e==='detay'&&S.urunden){S.urunden=false;return git('urun')}if(d.g&&!['sonuc','detay','deger'].includes(d.g))S.urunden=false;
  if(d.g){if(d.yeni)sirada();if(d.g==='okuma'&&S.e==='bulanik')S.faz=0;return git(d.g,{oto:d.g==='kamera'&&!d.dur,bekle:!!d.dur})}
  if(d.d){const k=kisi(S);return kaydir(()=>{k.d=k.d.includes(d.d)?k.d.filter(x=>x!==d.d):TUM.filter(x=>x===d.d||k.d.includes(x));S.uyari=''})}
  if(d.u){S.uid=d.u;return git('urun')}
  if(d.suz!==undefined)return kaydir(()=>{S.suz=+d.suz});
  if(d.kel){S.kel=d.kel;return ciz(1)}if(d.kelg){S.kel=d.kelg;return git('defter')}if(d.kw!==undefined){S.kel=kelV(S);S.kw=+d.kw;return git('kelime')}
  if(d.kp!==undefined){S.kp=+d.kp;return git('kisi')}if(d.gk!==undefined){S.gkim=+d.gk;S.gondr=false;S.gitti=false;return ciz()}
  if(d.sk!==undefined){S.kim=+d.sk;return ciz()}
  if(d.rafd!==undefined){S.dolap.find(x=>x.id===S.uid).raf=+d.rafd;return ciz()}
  if(d.uk!==undefined){const u=S.dolap.find(x=>x.id===S.uid),p=u.t?{}:URUN[u.id]||{},x=metinU(u);S.kim=+d.uk;S.elle=false;Object.assign(S,{t:x.t,bes:{...x.bes},ml:x.ml,foto:!!p.et,et:p.et||S.et,onay:{...x.onay}});S.sec=sonuclar(S)[0].d;S.urunden=true;return git('detay')}
  if(d.raf!==undefined){let id=S.et,ad;if(S.elle){ad=tel.querySelector('#uad').value.trim();if(!ad)return uyar('Dolapta tanımak için bir ad yaz.');id='e'+Date.now()}S.dolap=[{id,ad,raf:+d.raf,ts:Date.now(),bes:S.bes,ml:S.ml,onay:S.onay,yok:S.yok,oku:!S.elle,...(S.elle||S.duz?{t:S.t}:{})},...S.dolap.filter(u=>u.id!==id)];S.suz=-1;git('dolap');S.yeni=id;titre();return ciz(1)}
  if(d.n){const ayni=S.e==='detay';S.sec=d.n;S.sade=false;if(ayni){ciz(0);TEL.querySelector('[aria-selected=true]')?.scrollIntoView({inline:'center',block:'nearest'})}else git('detay');return}
  if(d.v){S.alan=d.v;S.tus='';S.tml=S.ml;S.dGeri=S.e==='detay'?'detay':'sonuc';return git('deger')}
  if(d.t){let t=S.tus;if(d.t==='<')t=t.slice(0,-1);else if(d.t===','){if(!t.includes(','))t=(t||'0')+','}else if(t.replace(',','').length<4)t=t==='0'?d.t:t+d.t;S.tus=t;S.uyari='';return ciz()}
  if(d.ad!==undefined){S.yeniAd=d.ad;tel.querySelector('#yad').value=d.ad;tel.querySelectorAll('[data-ad]').forEach(x=>x.setAttribute('aria-pressed',x===b));return}
  if(d.k!==undefined){S.kim=+d.k;const g=['sonuc','detay'].includes(S.kGeri)?'sonuc':'kamera';return git(g,{oto:g==='kamera'})}
  if(d.kd!==undefined){yedek();S.kim=+d.kd;S.don=S.e;return git('durum')}});
 let y0=null;tel.addEventListener('pointerdown',e=>{if(e.target.closest('[data-tut]')){y0=e.clientY;e.target.setPointerCapture(e.pointerId)}});
 tel.addEventListener('pointermove',e=>{if(y0!==null){const s=tel.querySelector('.sht');s.style.transform=`translateY(${Math.max(0,e.clientY-y0)}px)`}});
 tel.addEventListener('pointerup',e=>{if(y0===null)return;const f=e.clientY-y0;y0=null;const s=tel.querySelector('.sht');if(f>70&&S.e==='detay'){const h=S.urunden?'urun':'sonuc';S.urunden=false;return git(h)};if(f>70&&S.e==='kisiler')return git(S.kGeri||'kamera',{bekle:1});if(f<-40&&S.e==='sonuc'){S.sec=sonuclar(S)[0].d;return git('detay')}s.style.transform=''});
}
