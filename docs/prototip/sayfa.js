{
const $=q=>document.querySelector(q),main=$('#main');
/* ad, ne yapar, neden böyle, arkada ne olur, ne zaman */
const NOT={
"acilis": [
"Karşılama",
"Ne işe yaradığını okutmadan gösterir.",
"Tek görüntü, tek cümle, tek düğme.",
"İstek gitmez.",
[
"ok",
"Demoda"
]
],
"kimin": [
"Kimin için?",
"Kendin ya da bir yakının için kullanırsın.",
"Alışverişi çoğu zaman başkası için de yaparız. Ad, sonucu kişisel kılar.",
"Ad yalnız telefonda durur. Servise yalnız seçilen durumlar gider.",
[
"ok",
"Demoda"
]
],
"durum": [
"Neye dikkat ediyor?",
"Yedi durumdan seçilir.",
"Liste okumak yerine resme dokunulur.",
"Liste servisten gelir: GET /v1/conditions.",
[
"ok",
"Demoda"
]
],
"izin": [
"Kamera izni",
"İzin istemeden önce nedenini gösterir.",
"Önce amaç, sonra telefonun kendi penceresi.",
"Telefonun izin sistemi.",
[
"ok",
"Demoda"
]
],
"kamera": [
"Kamera",
"İçindekiler listesini göster, çek.",
"Bir elde paket, bir elde telefon var. Tek büyük düğme. Hazır çerçeve nereye tutacağını söyler.",
"Çerçeve bulunca renk değişir, çekimi kullanıcı yapar.",
[
"ok",
"Demoda"
]
],
"okuma": [
"Okuyor",
"Fosforlu kalem satırların üstünden geçer.",
"Beklerken ne yapıldığı görünür. Dönen simge yok.",
"Yazı telefonda okunur. Okunan metin POST /v1/analyses ile değerlendirilir.",
[
"ok",
"Demoda"
]
],
"sonuc": [
"Sonuç",
"Önce cevap, sonra ayrıntı.",
"En önemli sonuç tek bakışta, işaret paketin üstünde. Diğer durumlar birer satır.",
"Sonuç yanıttaki results alanından, işaretin yeri telefondaki okuma kutularından gelir.",
[
"ok",
"Demoda"
]
],
"detay": [
"Neden?",
"Fotoğraf ilgili kelimeye yaklaşır.",
"Kanıt okutulmaz, gösterilir. Sayıya dayanan sonuçta okunan sayı tek dokunuşla doğrulanır.",
"Kural, sürüm ve kaynak yanıttaki reasons alanından gelir.",
[
"ok",
"Demoda"
]
],
"deger": [
"Eksik sayı",
"Yalnız gereken tek sayı sorulur.",
"Bütün besin tablosunu doldurtmak yerine tek soru. Etikette yoksa geçilir.",
"Değer isteğe eklenir, sonuç yeniden hesaplanır.",
[
"ok",
"Demoda"
]
],
"metin": [
"Metni düzelt",
"Yanlış okunan yer düzeltilir ya da liste elle yazılır.",
"Herkesin önüne konmaz. İhtiyacı olan açar.",
"Düzeltilen metin yeniden değerlendirilir.",
[
"ok",
"Demoda"
]
],
"kisiler": [
"Kişi değiştir",
"Kimin için baktığını değiştirirsin.",
"Aynı ürün yeniden taranmadan başka kişi için sonuçlanır.",
"Metin aynı kalır, durum listesi değişir.",
[
"",
"Demodan sonra"
]
],
"dolap": [
"Dolap",
"Senin kaydettiğin ürünler.",
"Herkesin tanıdığı mutfak dolabı. “Alıyoruz” ve “Almıyoruz” ayrımını kullanıcı yapar.",
"Kayıtlar yalnız telefonda. Sonuç kaydedilmez, etiketten yeniden hesaplanır.",
[
"ok",
"Demoda"
]
],
"onyuz": [
"Ön yüzü",
"Ürünü dolapta tanıyabilmen için ön yüzü çekilir.",
"Kimse ürünü arkasından tanımaz. İsteyen atlar.",
"Demoda bu adım yok, “Dolaba koy” doğrudan raf sorusuna gider.",
[
"",
"Demodan sonra"
]
],
"kaydet": [
"Hangi rafa?",
"Tek soru, iki büyük cevap.",
"Uygulama “uygun” demez, kullanıcı “alıyoruz” der.",
"Telefondaki kayda raf ve tarih eklenir.",
[
"ok",
"Demoda"
]
],
"urun": [
"Ürün",
"Bir ürüne ailedeki herkes için tek yerden bakılır.",
"Etiketin tarihi üstünde durur. Eski etiket yeniden baktırılır.",
"Kayıtlı metin her kişi için yeniden değerlendirilir.",
[
"",
"Demodan sonra"
]
],
"defter": [
"Defter",
"Gluten, süt ve şekerin etiketteki adları.",
"Gördüğün her yeni kelime, kendi paketinden bir parça olarak yapışır.",
"Dolaptaki etiketlerde geçen adlar sayılır.",
[
"",
"Demodan sonra"
]
],
"kelime": [
"Kelime",
"Bir adın nerede çıktığını gösterir.",
"Kendi paketinde görülen kelime akılda kalır.",
"Aynı kayıtlardan hesaplanır.",
[
"",
"Demodan sonra"
]
],
"aile": [
"Aile",
"Kim için baktığını toplar.",
"Hastalık listesi değil, insan listesi.",
"Kişiler telefonda durur.",
[
"",
"Demodan sonra"
]
],
"kisi": [
"Kişi sayfası",
"Dolaptakiler bu kişiye göre nasıl?",
"Sağlık puanı değil, elimizdeki gerçek veri.",
"Dolaptaki etiketlerden hesaplanır.",
[
"",
"Demodan sonra"
]
],
"kart": [
"Kart",
"Telefonu uzatıp gösterirsin.",
"Okulda, lokantada, yurt dışında İngilizce.",
"İnternet gerekmez.",
[
"",
"Demodan sonra"
]
],
"gonder": [
"Listeyi gönder",
"Alışverişi başkası yapacaksa ona resim gider.",
"Alan kişinin uygulama kurması gerekmez.",
"Resim telefonda hazırlanır.",
[
"",
"Demodan sonra"
]
],
"ayarlar": [
"Ayarlar",
"Az sayıda, işe yarayan ayar.",
"Uzun ayar listesi yorar.",
"Telefonda saklanır.",
[
"ok",
"Demoda"
]
],
"gizlilik": [
"Verilerim",
"Ne kalır, ne gider, ne kaydedilmez.",
"Uzun politika metni yerine üç satır.",
"Metin ve durumlar servise gider, saklanmaz.",
[
"ok",
"Demoda"
]
],
"kaynaklar": [
"Kaynaklar",
"Kuralların dayandığı belgeler.",
"Merak eden bulur, etmeyen görmez.",
"data/kaynaklar.csv.",
[
"",
"Demodan sonra"
]
],
"hakkinda": [
"Hakkında",
"Sınırı açıkça söyler.",
"Tek ekran.",
"İstek gitmez.",
[
"ok",
"Demoda"
]
],
"bulanik": [
"Bulanık",
"Ne yapacağını söyler, suçlamaz.",
"Tek öneri ve bir kaçış yolu.",
"Okuma güveni düşükse sonuç hesaplanmaz.",
[
"ok",
"Demoda"
]
],
"yuzyok": [
"Yanlış yüz",
"Paketi çevirmesini ister.",
"En olası hatayı adıyla söyler.",
"Metinde “içindekiler” bulunamazsa açılır.",
[
"ok",
"Demoda"
]
],
"karanlik": [
"Karanlık",
"Işığı açmayı önerir.",
"Sorun ve çözüm aynı yerde.",
"Kameranın ışık ölçümü.",
[
"",
"Demodan sonra"
]
],
"cevrimdisi": [
"İnternet yok",
"Fotoğraf kaybolmaz.",
"Markette bağlantı kopması beklenen bir durum.",
"Okunan metin bellekte bekler.",
[
"ok",
"Demoda"
]
],
"yogun": [
"Cevap yok",
"Sorunun bizde olduğunu söyler.",
"Kullanıcı kendi hatası sanmaz.",
"Servis hata döndüğünde açılır.",
[
"ok",
"Demoda"
]
],
"izinyok": [
"Kamera kapalı",
"Çıkmaz sokak bırakmaz.",
"İki yol: izni aç ya da elle yaz.",
"Telefon ayarlarına yönlendirir.",
[
"ok",
"Demoda"
]
]
};
const GRUP=[['İlk açılış',['acilis','kimin','durum','izin']],['Tara',['kamera','okuma','sonuc','detay','deger','metin','kisiler']],['Dolap',['onyuz','kaydet','dolap','urun','gonder']],['Defter',['defter','kelime']],['Aile',['aile','kisi','kart','ayarlar','gizlilik','kaynaklar','hakkinda']],['İşler ters giderse',['bulanik','yuzyok','karanlik','cevrimdisi','yogun','izinyok']]];
const st=x=>`<span class="st ${x[0]}">${x[1]}</span>`;
let vPrev='';
window.notYaz=()=>{const p=$('#not');if(!p)return;const n=NOT[S.e]||NOT.dolap;p.innerHTML=`<p class="pen">${n[0]}</p><p style="margin:0;font-size:21px;line-height:1.4">${n[1]}</p><dl><dt>Neden böyle?</dt><dd>${n[2]}</dd><dt>Arkada ne oluyor?</dt><dd>${n[3]}</dd><dt>Ne zaman?</dt><dd>${st(n[4])}</dd></dl>`;document.querySelectorAll('[data-et]').forEach(b=>b.tagName==='BUTTON'&&b.setAttribute('aria-pressed',b.dataset.et===S.et));document.querySelectorAll('[data-ek]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.ek===S.e))};
const kab='<div class="phone" id="tel"><div class="ph"></div><div class="ui"></div></div>';
const ornek=(e,x={})=>{const s=['acilis','kimin','durum','izin'].includes(e)?ilk():dolu();if(x.et){const t=ETIKET[x.et];Object.assign(s,{et:x.et,t:t.t,bes:{...t.bes}})}Object.assign(s,{e},x);if(e==='kamera'||e==='okuma')s.faz=1;if(!s.uid)s.uid='gevrek';if(e==='gonder'&&s.gkim===undefined)s.gkim=0;if(e==='detay'&&!kisi(s).d.includes(s.sec)){const i=s.kisi.findIndex(k=>k.d.includes(s.sec));if(i>=0)s.kim=i}return s};
const EK={kamera:[['kamera',{},'Kamera']],sonuc:[['sonuc',{kim:1},'Sonuç, Annem'],['sonuc',{et:'gofret'},'Sonuç, gofret'],['sonuc',{et:'yogurt',kim:2},'Sonuç, yoğurt'],['sonuc',{koyu:true},'Sonuç, koyu']],detay:[['detay',{sec:'tansiyon',onay:{tuz:1}},'Neden? Miktar'],['detay',{sec:'laktoz',et:'kuruyemis'},'Neden? Doğrulanamadı']],dolap:[['dolap',{suz:0},'Dolap, Elif’e göre'],['dolap',{dolap:[]},'Dolap, ilk gün'],['dolap',{koyu:true},'Dolap, koyu']],urun:[['urun',{uid:'yogurt'},'Ürün, eski etiket']],defter:[['defter',{kel:'sut'},'Defter, süt']],gonder:[['gonder',{gkim:-1},'Liste, kişi seçimi']],kisi:[['kisi',{kp:1},'Kişi, Annem']],kart:[['kart',{kp:1},'Kart, Annem']]};
const SAYFA={
uygulama:()=>kab,
prototip:()=>`<h1>NutriScan. Arkasına bak.</h1><p class="lead">Üç aydır kullanan bir ailenin telefonu. Gez, bir ürün tara. Kendi dolabını kurmak için telefonundan <a href="#uygulama" style="color:inherit;font-weight:700">tam ekran aç</a>, koydukların o tarayıcıda kalır.</p><div class="two"><div>${kab}<p class="alt">Örnek ürünler ve örnek sonuçlar. Gerçek ürün kararı değildir.</p></div><div class="notes"><div class="opts"><button data-mod="dolu">3 ay sonra</button><button data-mod="ilk">İlk açılış</button></div><div id="not"></div>${GRUP.map(([g,l])=>`<p style="margin:20px 0 8px;font-weight:750">${g}</p><div class="opts" style="margin:0">${l.map(k=>`<button data-ek="${k}">${NOT[k][0]}</button>`).join('')}</div>`).join('')}</div></div>`,
ekranlar:()=>{const L=[];const h=GRUP.map(([g,l])=>`<h2>${g}</h2>`+l.flatMap(k=>[[k,{},NOT[k][0]],...(EK[k]||[])]).map(([e,x,a])=>{const i=L.push([e,x])-1;return `<figure><div class="mini" role="button" tabindex="0" data-w="${i}" aria-label="${a}, prototipte aç"><div inert data-m="${i}"></div></div><figcaption><b>${a}</b><br>${st(NOT[e][4])}</figcaption></figure>`}).join('')).join('');window._L=L;const n=L.length;return `<h1>Bütün ekranlar</h1><p class="lead">${GRUP.flatMap(g=>g[1]).length} ekran, farklı hâlleriyle ${n} görüntü. Birine dokun, prototipte açılsın.</p><div class="wall">${h}</div>`},
rehber:()=>`<h1>Tasarım rehberi</h1><p class="lead"><b>28 Aralık 2026:</b> uygulamanın görünümü bu prototipten ayrıldı. Güncel görünüm kuralları <code>docs/prototip/README.md</code> dosyasında.</p><p class="lead">Bir ekran eklerken ya da değiştirirken bu sayfaya uy. Ölçüler ve renkler <code>tel.css</code> ve <code>ev.css</code> dosyalarında.</p>
<h2>Fikir</h2><p style="max-width:66ch">Etiketin kendisi arayüzdür. Bilgi, paketin üstüne kalemle eklenir. Kullanıcı rafın önünde, tek eli dolu ve acelesi var.</p>
<h2>Dört bölüm</h2><div class="tbl"><table><tr><th>Bölüm</th><th>Hangi soruya cevap?</th></tr>${[['Tara','Bu pakette bize uymayan ne var?'],['Dolap','Bunu alıyor muyduk?'],['Defter','Gluten, süt, şeker hangi kelimelerde?'],['Aile','Kim, neye dikkat ediyor?']].map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>
<h2>Sonuç dili</h2><div class="tbl"><table><tr><th>Sonuç</th><th>İşaret</th><th>Ne zaman?</th></tr>${[['NO','Kırmızı kalemle daire','Etikette kurala takılan bir içerik var'],['DK','Fosforlu sarı','İz uyarısı, miktar ya da kişisel tolerans belirsiz'],['UV','Mor soru işareti','Bilgi yetmiyor. Neyin eksik olduğu yazılır'],['EB','Gri çizgi','Kapsamımızda bir engel görülmedi. “Güvenli” demek değildir']].map(r=>`<tr><td><span class="vr ${r[0]}" style="display:inline-flex;gap:8px;align-items:center">${isr(r[0],24)}<b>${SONUC[r[0]]}</b></span></td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</table></div><p style="max-width:66ch">Renk hiçbir zaman tek başına kullanılmaz: simge ve yazı hep yanındadır. Yeşil onay ve puan yoktur.</p>
<h2>Yap</h2><ul style="max-width:66ch;padding-left:22px"><li>Ekranda bir ana düğme. Başparmağın ulaştığı yerde, en az 44 nokta yüksek.</li><li>Önce cevap, sonra neden, en altta kaynak.</li><li>Kısa cümle. Kullanıcıya “sen” diye konuş.</li><li>Her hata ekranında tek öneri ve bir kaçış yolu.</li><li>Dinamik yazı boyutu, koyu görünüm, ekran okuyucu etiketi ve azaltılmış hareket her ekranda çalışır.</li><li>Hareket bir şey anlatır: fotoğraf kelimeye yaklaşır, kalem kelimeyi çizer.</li></ul>
<h2>Yapma</h2><ul style="max-width:66ch;padding-left:22px"><li>Gradyan, cam efekti, robot, sohbet kutusu, puan, seri, rozet.</li><li>“Güvenli”, “zararlı”, “tetikler”, “tedavi” kelimeleri.</li><li>Kart içinde kart, gösterge paneli, uzun açıklama.</li><li>Kural kimliği ya da teknik terim ilk bakışta. Yeri “Kural özeti”nin içi.</li></ul>
<h2>Demoda hangileri var?</h2><p style="max-width:66ch">“Tüm ekranlar” sayfasında her ekranın altında yazar. Dolap’ın demodaki hâli sade: kaydet, iki raf, sil.</p>
<h2>Görseller</h2><p style="max-width:66ch">Ürün ön yüzleri, market fotoğrafı ve çizimler yapay zekâyla üretildi, markalar hayalî. Kuruyemiş, gofret ve yoğurdun arka yüzleri ekibin çektiği gerçek etiketler.</p>`};
function rota(){dur();const h=location.hash.slice(1),v=SAYFA[h]?h:'prototip';document.body.classList.toggle('tamekran',v==='uygulama');PW=390;PH=844;main.innerHTML=SAYFA[v]();
 document.querySelectorAll('#nav a').forEach(a=>a.getAttribute('href')==='#'+v?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));TEL=null;
 if(v==='uygulama'){PW=innerWidth;PH=innerHeight}
 if(v==='ekranlar')_L.forEach(([e,x],i)=>{document.querySelector(`[data-m="${i}"]`).innerHTML=tam(ornek(e,x)).replace(/ id="[^"]*"/g,'')});
 if(v==='prototip'||v==='uygulama'){bagla($('#tel'));if(v==='uygulama')S=kendi();else if(!window._gel){window._gel=1;S=dolu()}if(window._ac){const [e,x]=window._ac;window._ac=null;S=ornek(e,x);S.oto=false}ciz(1)}
 if(vPrev)scrollTo(0,0);vPrev=v}
main.addEventListener('click',e=>{const b=e.target.closest('.mini,button');if(!b||b.closest('#tel'))return;const {et,ek,w,mod}=b.dataset;if(mod){dur();S=mod==='ilk'?ilk():dolu();window._mod=mod;ciz(1);return}if(et){const m=S.e;urun(et);['sonuc','detay','kamera'].includes(m)?git(m):git('sonuc')}else if(ek){if(['acilis','kimin','durum','izin'].includes(ek)){dur();S=ilk();S.e=ek;return ciz(1)}if(!kisi(S)?.d.length||(!S.dolap.length&&ek!=='dolap'))S={...dolu(),et:S.et};S.uid=S.uid||'gevrek';if(ek==='metin')S.e='sonuc';if(ek!=='metin'&&!S.t)urun(S.et);if(ek==='deger')S.tus='';if(ek==='kisiler'&&S.e==='kisiler')return;dur();if(['okuma','kamera'].includes(ek)){S.e=ek;S.faz=1;S.oto=false;ciz(1)}else git(ek)}else if(w!==undefined){window._ac=_L[w];location.hash='prototip'}});
main.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('.mini')){e.preventDefault();e.target.click()}});
addEventListener('resize',()=>{if(vPrev==='uygulama'){PW=innerWidth;PH=innerHeight;ciz()}});addEventListener('hashchange',rota);rota();
}
