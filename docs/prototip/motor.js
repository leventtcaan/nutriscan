/* Kural mantığının prototip için sadeleştirilmiş hâli. Gerçek sonucu servis verir. */
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DURUM={
colyak:{ad:'Çölyak',k:'Gluten içeren tahıllar ve glutensiz beyanı',kap:'Yalnız etikette yazan tahıllara ve beyanlara bakıldı. Üretimde bulaşma ve gluten miktarı etiketten anlaşılamaz.'},
laktoz:{ad:'Laktoz intoleransı',k:'Süt ve laktoz içeren içerikler',kap:'Laktoz miktarı etikette yazmaz. Kişinin ne kadarını kaldırabildiği uygulamada bilinmez.'},
diyabet:{ad:'Diyabet',k:'100 gramdaki şeker',b:'seker',kap:'Porsiyonun ve kişisel beslenme planın hesaba katılmadı.'},
tansiyon:{ad:'Hipertansiyon',k:'100 gramdaki tuz',b:'tuz',kap:'Gün boyunca aldığın toplam tuz hesaba katılmadı.'},
bobrek:{ad:'Kronik böbrek hastalığı',k:'Tuz ve fosfatlı katkılar',b:'tuz',kap:'Fosfor ve potasyum miktarı çoğu etikette yazmaz.'},
sulfit:{ad:'Sülfit hassasiyeti',k:'Etikette yazan sülfitler',kap:'Etikette sülfit yazmaması, üründe hiç olmadığını göstermez.'},
pku:{ad:'Fenilketonüri',k:'Aspartam ve fenilalanin uyarısı',kap:'Proteinlerden gelen fenilalanin etiketten hesaplanamaz.'}};
const SONUC={NO:'Uygun değil',DK:'Dikkat',UV:'Doğrulanamadı',EB:'Engel bulunmadı'},SIRA={NO:0,DK:1,UV:2,EB:3};
const KAYNAK={tgk:['Türk Gıda Kodeksi, Gıda Etiketleme ve Tüketicileri Bilgilendirme Yönetmeliği','Ek-1, gluten içeren tahıllar','https://www.resmigazete.gov.tr/eskiler/2017/01/20170126M1-6-1.pdf'],efsa:['EFSA, laktoz eşikleri hakkında bilimsel görüş','2010, özet ve sonuç bölümü','https://doi.org/10.2903/j.efsa.2010.1777'],kil:['Türk Gıda Kodeksi, etiketleme kılavuzu','Bölüm 21.1, isteğe bağlı alerjen uyarısı','https://kms.kaysis.gov.tr/Home/Goster/204259'],t16:['Türk Gıda Kodeksi, Gıda Etiketleme ve Tüketicileri Bilgilendirme Yönetmeliği','Ek-16, glutensiz beyanı','https://www.resmigazete.gov.tr/eskiler/2017/01/20170126M1-6-1.pdf'],cod:['Codex CXS 118-1979, gluten intoleransı standardı','Bölüm 2.1.1, dipnot 1','https://www.ruokavirasto.fi/globalassets/yritykset/elintarvikeala/valmistus/elintarvikeryhmat/erityisille-ryhmille-tarkoitetut-elintarvikkeet/vanhat-erityisruokavaliovalmisteet/gluteenittomat-ja-erittain-vahagluteeniset-elintarvikkeet/codex_cxs_118e.pdf'],beyan:['AB 1924/2006, beslenme beyanları tüzüğü','Ek, düşük şeker ve düşük tuz beyanları','https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:02006R1924-20141213'],ab:['AB 1169/2011, gıda bilgilendirme tüzüğü','Ek II madde 12, sülfitler','https://eur-lex.europa.eu/eli/reg/2011/1169/oj/eng']};
const GL=/(?<![a-zçğıöşü])(buğday(?: unu| nişastası| irmiği)?|arpa(?: maltı)?|çavdar|spelt|siyez|kamut|tritikale|irmik|bulgur|kuskus|wheat(?: flour)?|barley|rye|semolina)(?![a-zçğıöşü])/gi,SUT=/(yağsız süt tozu|süt tozu|peynir altı suyu tozu|peyniraltı suyu tozu|inek sütü|laktoz(?!suz)|tereyağı|peynir(?! altı)|kefir|kazein|milk|whey|butter|cheese|cream|yoğurt(?! kültürü)|süt(?! ürünü)(?![a-zçğıöşü]))/gi,SUL=/(kükürt dioksit|sülfit|E[ -]?22[0-8])/gi,ASP=/(aspartam|E[ -]?951|E[ -]?962)/gi,FOS=/(sodyum asit pirofosfat|difosfat(?:lar)?|trifosfat(?:lar)?|E ?45[0-2]|E ?3(?:38|39|40|41))/gi;
const sayi=v=>v===undefined||String(v).trim()===''?null:Number(String(v).replace(',','.'));
const yaz=n=>String(+n.toFixed(3)).replace('.',',');
function bol(t){const iz=[];const ana=t.replace(/(?:eser miktarda[^.()]*?|[^.\],;()]*?)içerebilir/gi,m=>{iz.push(m);return ' '});return [ana,iz.join('. ')]}
function bul(re,t){return [...new Set([...t.matchAll(re)].map(x=>x[0]))]}
/* Beyan ancak açık, olumsuzlanmamış ve en az iki okunan içerikle birlikteyse sayılır */
const TANI=/^(pirinç|mısır|patates|nişasta|su|suyu|tuz|deniz|şeker|glikoz|şuru[pb]|yağ|ayçiçek|zeytin|bitkisel|palm|maya|domates|salça|soğan|sarımsak|fesleğen|baharat|karabuğday|psyllium|lesitin|kakao|fındık|fıstık|badem|süt|inek|yarım|yoğurt|laktaz|enzim|yumurta|nohut|mercimek|bezelye|elma|limon|vanil|sirke|un|unu|rice|flour|corn|potato|starch|water|salt|sugar|oil|yeast|[\d%.]+)/;
function beyan(t){const k=t.toLocaleLowerCase('tr').replace(/i\u0307/g,'i');const c=k.split(/[.,;:\n()]/).map(x=>x.trim()).filter(x=>/gluten/.test(x)&&!/glutensiz (buğday|un)/.test(x));if(!c.length||!c.every(x=>/^(ürün(ümüz)? )?(glutensiz(dir)?|glutensiz ürün|gluten içermez)$/.test(x)))return false;
 const l=k.replace(/içindekiler|glutensiz|gluten içermez/g,'').split(/[,.;:()\[\]]/).map(x=>x.trim()).filter(x=>/[a-zçğıöşü]{2}/.test(x));return l.length>=2&&l.every(x=>x.split(/\s+/).every(y=>TANI.test(y)))}
function karar(d,s){const [ana,iz]=bol(s.t);let lk=ana,h;
 const K=(o,w,x={})=>({d,o,w,h:[],...x});
 if(d==='colyak'){lk=lk.replace(/buğday(?: bazlı)? gl[iu]koz şurubu|gl[iu]koz şurubu \(buğday[^)]*\)/gi,'glikoz şurubu');h=bul(GL,lk);if(h.length)return K('NO',`Etikette “${h[0]}” yazıyor.`,{h,z:[h[0],'Buğday, arpa ya da çavdar','Gluten içeren tahıl'],kr:'Gluten içeren bir tahıl yazıyorsa sonuç “Uygun değil” olur.',src:'tgk',id:'CEL-01, sürüm 3'});
  if(/gluten içerir/i.test(lk))return K('NO','Etikette “gluten içerir” yazıyor.',{h:['Gluten İçerir'],kr:'Etikette gluten bildirilmişse sonuç “Uygun değil” olur.',src:'tgk',id:'CEL-01, sürüm 3'});
  const GY=/glutensiz yulaf|gluten-free oats?/gi,yl=bul(/yulaf|oats?(?![a-z])/gi,lk.replace(GY,' ')),gy=bul(GY,lk);
  if(yl.length)return K('NO',`Etikette “${yl[0]}” yazıyor.`,{h:yl,z:[yl[0],'Yulaf','Gluten içeren tahıl'],kr:'Yönetmelik yulafı gluten içeren tahıllar arasında sayar.',src:'tgk',id:'CEL-05, sürüm 2'});
  if(gy.length)return K('DK','Etikette glutensiz yulaf var.',{h:gy,kr:'Çoğu çölyaklı kişi glutensiz yulafı tolere eder, ancak herkes değil.',src:'cod',id:'CEL-06, sürüm 1'});
  h=bul(GL,iz).concat(bul(/yulaf|gluten/gi,iz));if(h.length)return K('DK','“İçerebilir” uyarısında gluten kaynağı var.',{h,kr:'Gluten için iz uyarısı varsa sonuç “Dikkat” olur.',src:'kil',id:'CEL-02, sürüm 3'});
  if(beyan(lk))return K('EB','Etikette “glutensiz” yazıyor ve gluten kaynağı bulunmadı.',{kr:'“Glutensiz” beyanı en fazla 20 mg/kg gluten koşuluna bağlıdır.',src:'t16',id:'CEL-03, sürüm 4'});
  return K('UV','Gluten kaynağı görünmüyor ama “glutensiz” de yazmıyor.',{kr:'Etiketin sessiz kalması, gluten olmadığını kanıtlamaz.'})}
 if(d==='laktoz'){h=bul(SUT,lk);if(h.length)return K('DK',`Etikette “${h[0]}” yazıyor. Laktoz miktarı belli değil.`,{h,z:[h[0],'Süt ürünü','Laktoz kaynağı'],kr:'Süt ya da laktoz kaynağı yazıyorsa sonuç “Dikkat” olur, çünkü miktar ve kişisel sınır bilinmez.',src:'efsa',id:'LAK-01, sürüm 3'});
  h=bul(/süt|laktoz/gi,iz);if(h.length)return K('DK','“İçerebilir” uyarısında süt var.',{h,kr:'Süt için iz uyarısı varsa sonuç “Dikkat” olur.',id:'LAK-03, ekip kararı'});
  return K('UV','Süt kaynağı görünmüyor. Bu, laktoz olmadığını kanıtlamaz.',{kr:'Eşleşme bulunmaması tek başına yeterli kanıt sayılmaz.'})}
 if(d==='diyabet'||d==='tansiyon'||d==='bobrek'){const f=DURUM[d].b,v=sayi(s.bes[f]),fos=d==='bobrek'?bul(FOS,lk):[];
  if(v===null||!Number.isFinite(v)||v<0||v>100)return K('UV',`${f==='seker'?'Şeker':'Tuz'} değeri girilmedi.${fos.length?' Etikette fosfatlı katkı da var.':''}`,{ek:f,h:fos,kr:'Miktar bilinmeden sonuç verilmez.'});
  const x=f==='seker'?v:v/2.5,l=f==='seker'?(s.ml?2.5:5):.12,yz=s.ml?'100 mililitrede':'100 gramda',ne=f==='seker'?`${yz} ${yaz(v)} g şeker var`:`${yz} ${yaz(v)} g tuz var, bu ${yaz(x)} g sodyum eder`;
  const ek={kr:`${f==='seker'?`Şeker için ${yaz(l)} g`:'Sodyum için 0,12 g'} sınırı, etikete “düşük” yazabilmek için konan yasal sınırdır. Kişisel ya da klinik bir sınır değildir.`,src:'beyan',id:{diyabet:'DM-03',tansiyon:'HT-03',bobrek:'CKD-04'}[d]};
  if(x>l)return K('DK',ne+`. Etikette “düşük ${f==='seker'?'şeker':'tuz'}” yazabilme sınırının üstünde.`,{...ek,h:fos});
  if(fos.length)return K('UV','Tuz düşük, ama fosfatlı katkının miktarı yazmıyor.',{...ek,h:fos});
  /* Düşük bir sayı tek başına olumlu sonuç vermez: porsiyon ve kişisel plan etikette yazmaz */
  return K('UV',ne+'. Sana uygun olup olmadığı porsiyonuna ve beslenme planına bağlı.',ek)}
 if(d==='sulfit'){h=bul(SUL,lk+iz);return h.length?K('DK',`Etikette ${h[0]} var.`,{h,kr:'Sülfit yazıyorsa sonuç “Dikkat” olur. Miktarı etikette yer almaz.',src:'ab',id:'SUL-01, sürüm 3'}):K('UV','Etikette sülfit yazmıyor. Az miktarda bulunabilir.',{kr:'Sülfit, üründe 10 mg/kg ya da 10 mg/L’yi aşarsa etikette bildirilmek zorundadır.',src:'ab'})}
 h=bul(ASP,lk);return h.length?K('UV','Aspartam var, ama fenilalanin miktarı yazmıyor.',{h,kr:'Aspartam fenilalanin kaynağıdır. Kişisel plana uygunluğu etiketten anlaşılmaz.'}):K('UV','Toplam fenilalanin etiketten hesaplanamaz.',{kr:'Doğal proteinlerden gelen miktar etikette yer almaz.'})}

/* Bir bakışta okunacak kısa gerekçe */
function kisa(k,s){if(k.sor)return `${k.sor==='seker'?'Şeker':'Tuz'} ${s.bes[k.sor]} g / 100 ${s.ml?'ml':'g'}, doğru mu?`;if(k.yok)return 'Etikette yazmıyor';if(k.o==='EB'&&k.d==='colyak')return 'Glutensiz yazıyor';if(k.ek)return k.ek==='seker'?'Şeker miktarı lazım':'Tuz miktarı lazım';
 const f=DURUM[k.d].b,v=f&&sayi(s.bes[f]);if(f&&v!==null&&!k.h.length)return `100 ${s.ml?'ml':'g'} içinde ${yaz(v)} g ${f==='seker'?'şeker':'tuz'}`;
 if(k.d==='bobrek')return 'Fosfat var, miktarı yazmıyor';if(k.h.length)return /^“İçer/.test(k.w)?k.h[0]+' içerebilir':k.h[0];
 return {colyak:'Gluten görünmüyor, kesin değil',laktoz:'Süt görünmüyor, kesin değil',sulfit:'Yazmıyor, kesin değil',pku:'Etiketten hesaplanamaz'}[k.d]||''}
