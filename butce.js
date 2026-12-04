// Bütçe sekmesi: aylık net maaş, dağılım kuralı, acil durum fonu, bileşik getiri
// index.html'deki ortak yardımcıları kullanır: $, tl, sayi, oku, esc, api, ls, yukle, alimlar, nakit, maaslar, ayarlar

const KURALLAR = {
  '50-30-20': [50, 30, 20],
  '60-20-20': [60, 20, 20],
  '70-20-10': [70, 20, 10],
  '40-30-30': [40, 30, 30],
};
const KALEMLER = [
  { k: 'ihtiyac', ad: 'İhtiyaçlar', renk: 'var(--c-ihtiyac)', ac: 'Kira, faturalar, market, ulaşım, sağlık, kredi/kart asgari ödemeleri' },
  { k: 'istek', ad: 'Kişisel harcamalar', renk: 'var(--c-istek)', ac: 'Dışarıda yemek, giyim, hobi, eğlence, tatil, abonelikler' },
  { k: 'birikim', ad: 'Birikim ve yatırım', renk: 'var(--c-birikim)', ac: 'Önce acil durum fonu, sonra yatırım (altın vb.)' },
];

const ayAdi = ay => { const [y, m] = ay.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }); };
const buAy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const gelir = m => m.tutar + (m.ekGelir || 0);
const altinAy = ay => alimlar.filter(a => a.tarih.slice(0, 7) === ay).reduce((s, a) => s + a.toplam, 0);

function oranlar() {
  const k = ayarlar.kural || '50-30-20';
  if (k === 'ozel') {
    const o = [ayarlar.ihtiyac, ayarlar.istek, ayarlar.birikim].map(v => Number(v) || 0);
    const t = o.reduce((a, b) => a + b, 0);
    return t > 0 ? o.map(v => v / t * 100) : [50, 30, 20];
  }
  return KURALLAR[k] || [50, 30, 20];
}
const dagit = toplam => { const o = oranlar(); return { ihtiyac: toplam * o[0] / 100, istek: toplam * o[1] / 100, birikim: toplam * o[2] / 100 }; };

let ayarKayitTimer, bekleyenAyar = {};
function ayarKaydet(degisim) {
  Object.assign(ayarlar, degisim);
  Object.assign(bekleyenAyar, degisim);
  clearTimeout(ayarKayitTimer);
  ayarKayitTimer = setTimeout(() => { const g = bekleyenAyar; bekleyenAyar = {}; api('ayarlar', 'PUT', g).catch(() => {}); }, 400);
}

// ---------- Sekmeler ----------
function sayfaGoster(ad) {
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.sayfa === ad));
  $('#sayfa-portfoy').hidden = ad !== 'portfoy';
  $('#sayfa-butce').hidden = ad !== 'butce';
  ls.set('sayfa', ad);
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => sayfaGoster(b.dataset.sayfa));
sayfaGoster(ls.get('sayfa') === 'butce' ? 'butce' : 'portfoy');

// ---------- Donut ----------
function donut(dilimler, merkezUst, merkezAlt) {
  const r = 70, c = 2 * Math.PI * r, toplam = dilimler.reduce((s, d) => s + d.deger, 0) || 1;
  let ofs = 0;
  const yaylar = dilimler.map(d => {
    const uz = d.deger / toplam * c, bosluk = dilimler.length > 1 ? 2 : 0;
    const el = `<circle cx="100" cy="100" r="${r}" fill="none" stroke="${d.renk}" stroke-width="26" stroke-dasharray="${Math.max(uz - bosluk, 0)} ${c}" stroke-dashoffset="${-ofs}" transform="rotate(-90 100 100)"><title>${esc(d.ad)}: ${tl(d.deger, 0)}</title></circle>`;
    ofs += uz; return el;
  }).join('');
  return `<svg width="200" height="200" viewBox="0 0 200 200" role="img" aria-label="Bütçe dağılımı">
    <circle cx="100" cy="100" r="${r}" fill="none" stroke="var(--track)" stroke-width="26"/>${yaylar}
    <text x="100" y="96" text-anchor="middle" font-size="12" fill="var(--muted)">${esc(merkezUst)}</text>
    <text x="100" y="116" text-anchor="middle" font-size="17" font-weight="700" fill="var(--text)">${esc(merkezAlt)}</text></svg>`;
}

// ---------- Ana çizim ----------
function butceCiz() {
  const sirali = [...maaslar].sort((a, b) => b.ay.localeCompare(a.ay));
  const o = oranlar();

  // Ay seçici
  const sec = $('#planAy'), onceki = sec.value;
  sec.innerHTML = sirali.length ? sirali.map(m => `<option value="${m.ay}">${ayAdi(m.ay)}</option>`).join('') : '<option value="">Henüz maaş girilmedi</option>';
  if (sirali.some(m => m.ay === onceki)) sec.value = onceki;
  const secili = sirali.find(m => m.ay === sec.value) || sirali[0];

  // Kural seçici
  $('#kural').value = ayarlar.kural || '50-30-20';
  const ozel = $('#kural').value === 'ozel';
  $('#ozelForm').hidden = !ozel;
  if (ozel) {
    const f = $('#ozelForm');
    for (const k of ['ihtiyac', 'istek', 'birikim']) if (document.activeElement !== f[k]) f[k].value = ayarlar[k] ?? { ihtiyac: 50, istek: 30, birikim: 20 }[k];
    const t = ['ihtiyac', 'istek', 'birikim'].reduce((s, k) => s + (oku(f[k].value) || 0), 0);
    $('#ozelHint').textContent = Math.abs(t - 100) < 0.01 ? 'Toplam %100.' : `Toplam %${sayi(t, 1)}. Oranlar %100'e göre ölçeklenerek kullanılıyor.`;
  }

  // Acil durum fonu
  const acilAy = Number(ayarlar.acilAy) || 6;
  const topNakit = toplamNakitTL(); // dövizler TL'ye çevrilmiş
  const plan = secili ? dagit(gelir(secili)) : null;
  const acilHedef = plan ? plan.ihtiyac * acilAy : 0;
  const acilEksik = Math.max(acilHedef - topNakit, 0);
  const acilPay = plan ? Math.min(acilEksik, plan.birikim * 0.5) : 0;
  const yatirimPay = plan ? plan.birikim - acilPay : 0;

  // Özet kartları
  const acilYuzde = acilHedef ? Math.min(topNakit / acilHedef * 100, 100) : 0;
  $('#butceOzet').innerHTML = secili ? `
    <div class="stat main"><div class="lbl">${ayAdi(secili.ay)} net gelir</div><div class="val">${tl(gelir(secili), 0)}</div><div class="sub" style="color:var(--muted)">${secili.ekGelir ? 'maaş ' + tl(secili.tutar, 0) + ' + ek ' + tl(secili.ekGelir, 0) : 'kesintiler sonrası'}</div></div>
    <div class="stat"><div class="lbl">İhtiyaçlar için</div><div class="val">${tl(plan.ihtiyac, 0)}</div><div class="sub" style="color:var(--muted)">%${sayi(o[0], 1)}</div></div>
    <div class="stat"><div class="lbl">Kişisel harcama limitin</div><div class="val">${tl(plan.istek, 0)}</div><div class="sub" style="color:var(--muted)">%${sayi(o[1], 1)} · günde ~${tl(plan.istek / 30, 0)}</div></div>
    <div class="stat"><div class="lbl">Birikim ve yatırım</div><div class="val" style="color:var(--c-birikim)">${tl(plan.birikim, 0)}</div><div class="sub" style="color:var(--muted)">%${sayi(o[2], 1)} · yılda ${tl(plan.birikim * 12, 0)}</div></div>
    <div class="stat"><div class="lbl">Acil durum fonu</div><div class="val">%${sayi(acilYuzde, 0)}</div><div class="sub" style="color:var(--muted)">${acilAy} aylık hedefin</div></div>`
    : `<div class="stat main" style="grid-column:1/-1"><div class="lbl">Başlamak için</div><div class="val" style="font-size:17px">Aşağıya bu ayki net maaşını gir.</div><div class="sub" style="color:var(--muted)">Plan, grafik ve öneriler otomatik oluşur.</div></div>`;

  // Plan
  if (!secili) {
    $('#planIcerik').innerHTML = '<div class="empty">Maaş girdiğinde dağılım burada görünecek.</div>';
  } else {
    const yatirilan = altinAy(secili.ay);
    const ilerleme = plan.birikim ? Math.min(yatirilan / plan.birikim * 100, 100) : 0;
    const legend = KALEMLER.map((k, i) => `<div class="leg"><span class="sw" style="background:${k.renk}"></span>
      <div><div class="ad">${k.ad} <span class="mini">%${sayi(o[i], 1)}</span></div><div class="ac">${k.ac}</div>
      ${k.k === 'birikim' ? `<div class="ac" style="margin-top:4px">${acilPay > 0 ? `↳ Acil durum fonuna: <b>${tl(acilPay, 0)}</b><br>↳ Yatırıma: <b>${tl(yatirimPay, 0)}</b>` : `↳ Acil durum fonun tamam, tamamı yatırıma: <b>${tl(yatirimPay, 0)}</b>`}</div>` : ''}</div>
      <div class="tt">${tl(plan[k.k], 0)}</div></div>`).join('');
    let mesaj;
    if (yatirilan <= 0) mesaj = `Bu ay henüz altın alımı girilmedi. Yatırım için ayırabileceğin tutar <b>${tl(plan.birikim, 0)}</b>. "Önce kendine öde": maaş yatınca bu payı hemen ayır.`;
    else if (yatirilan >= plan.birikim) mesaj = `Bu ay altına <b>${tl(yatirilan, 0)}</b> yatırdın, birikim hedefin ${tl(plan.birikim, 0)} idi (%${sayi(yatirilan / plan.birikim * 100, 0)}). ${yatirilan > plan.birikim * 1.25 ? 'Hedefin oldukça üstündesin; ihtiyaç ve acil durum fonu payını zorlamadığından emin ol.' : 'Hedefe ulaştın. 👏'}`;
    else mesaj = `Bu ay altına <b>${tl(yatirilan, 0)}</b> yatırdın. Hedefe ulaşmak için <b>${tl(plan.birikim - yatirilan, 0)}</b> daha ayırabilirsin.`;
    $('#planIcerik').innerHTML = `<div class="donut-wrap">${donut(KALEMLER.map(k => ({ ad: k.ad, deger: plan[k.k], renk: k.renk })), 'Net gelir', tl(gelir(secili), 0))}<div class="legend">${legend}</div></div>
      <div class="callout">${mesaj}<div class="bar" style="margin-top:8px"><div style="width:${ilerleme}%;background:var(--c-birikim)"></div></div></div>`;
  }

  // Acil durum fonu kartı
  $('#acilIcerik').innerHTML = !plan ? '<div class="empty">Maaş girdiğinde hesaplanır.</div>' : `
    <label style="grid-auto-flow:column;justify-content:start;align-items:center;gap:6px;margin-bottom:10px">Hedef:
      <select id="acilAySec">${[3, 6, 9, 12].map(n => `<option value="${n}" ${n === acilAy ? 'selected' : ''}>${n} aylık zorunlu gider</option>`).join('')}</select></label>
    <div class="kv"><span>Hedef (${acilAy} × ${tl(plan.ihtiyac, 0)})</span><b>${tl(acilHedef, 0)}</b></div>
    <div class="kv"><span>Şu anki nakit + döviz (TL)</span><b>${tl(topNakit, 0)}</b></div>
    <div class="bar" style="margin:8px 0"><div style="width:${acilYuzde}%;background:${acilYuzde >= 100 ? 'var(--green)' : 'var(--c-ihtiyac)'}"></div></div>
    <div class="mini">${acilEksik > 0
      ? `Hedefe <b>${tl(acilEksik, 0)}</b> kaldı. Birikim payının yarısını (${tl(plan.birikim * 0.5, 0)}) ayırırsan yaklaşık <b>${Math.ceil(acilEksik / (plan.birikim * 0.5 || 1))} ayda</b> tamamlanır. Bu parayı kolay erişilebilir bir yerde (vadesiz/günlük getirili hesap gibi) tutmak önerilir.`
      : 'Acil durum fonun tamam. Birikim payının tamamını yatırıma yönlendirebilirsin.'}
      <br>Aylık zorunlu gider olarak planındaki ihtiyaç tutarı kullanılıyor.</div>`;
  const acilSec = $('#acilAySec');
  if (acilSec) acilSec.onchange = () => { ayarKaydet({ acilAy: Number(acilSec.value) }); butceCiz(); };

  // Bileşik getiri
  const bf = $('#bilesikForm');
  const reel = ayarlar.reelGetiri ?? 3, yil = ayarlar.yil ?? 10;
  if (document.activeElement !== bf.reelGetiri) bf.reelGetiri.value = sayi(reel, 2);
  if (document.activeElement !== bf.yil) bf.yil.value = yil;
  if (!plan) $('#bilesikIcerik').innerHTML = '<div class="empty">Maaş girdiğinde hesaplanır.</div>';
  else {
    const aylik = plan.birikim, n = Math.round(yil * 12), rm = Math.pow(1 + reel / 100, 1 / 12) - 1;
    const deger = rm ? aylik * (Math.pow(1 + rm, n) - 1) / rm : aylik * n;
    const yatirilanTop = aylik * n, kazanc = deger - yatirilanTop;
    const pY = deger > 0 ? yatirilanTop / deger * 100 : 100;
    $('#bilesikIcerik').innerHTML = `
      <div class="mini">Her ay <b>${tl(aylik, 0)}</b> biriktirip yıllık %${sayi(reel, 2)} reel (enflasyon üstü) getiriyle değerlendirirsen ${yil} yıl sonra bugünün parasıyla:</div>
      <div style="font-size:24px;font-weight:700;margin:8px 0;color:var(--c-birikim)">${tl(deger, 0)}</div>
      <div class="bar" style="display:flex"><div style="width:${pY}%;background:var(--c-ihtiyac);border-radius:6px 0 0 6px"></div><div style="width:${100 - pY}%;background:var(--c-birikim);border-radius:0 6px 6px 0"></div></div>
      <div class="kv" style="margin-top:6px"><span><span class="sw" style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--c-ihtiyac)"></span> Senin koyduğun</span><b>${tl(yatirilanTop, 0)}</b></div>
      <div class="kv"><span><span class="sw" style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--c-birikim)"></span> Getirinin getirisi</span><b>${tl(kazanc, 0)}</b></div>
      <div class="note">Varsayımsal örnektir. Reel getiri garanti değildir, negatif de olabilir.</div>`;
  }

  // Aylık grafik (son 12 ay)
  const son12 = sirali.slice(0, 12).reverse();
  const maxG = Math.max(...son12.map(m => Math.max(gelir(m), altinAy(m.ay))), 1);
  $('#aylikGrafik').innerHTML = son12.length ? `<div style="display:grid;gap:10px">${son12.map(m => {
      const g = gelir(m), d = dagit(g), y = altinAy(m.ay);
      return `<div style="display:grid;grid-template-columns:110px 1fr;gap:10px;align-items:center">
        <div class="mini" style="text-transform:capitalize">${ayAdi(m.ay)}</div>
        <div style="display:grid;gap:3px">
          <div style="display:flex;height:16px;width:${g / maxG * 100}%;border-radius:5px;overflow:hidden" title="Net gelir ${tl(g, 0)}">
            ${KALEMLER.map(k => `<div style="flex:${d[k.k]};background:${k.renk}" title="${k.ad}: ${tl(d[k.k], 0)}"></div>`).join('')}
          </div>
          <div style="height:6px;width:${y / maxG * 100}%;min-width:${y ? 3 : 0}px;background:var(--green);border-radius:3px" title="Altına yatırılan: ${tl(y, 0)}"></div>
        </div></div>`;
    }).join('')}
    <div class="chips" style="gap:14px;margin-top:4px">${KALEMLER.map(k => `<span class="mini"><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${k.renk}"></span> ${k.ad}</span>`).join('')}<span class="mini"><span style="display:inline-block;width:10px;height:4px;border-radius:2px;background:var(--green);vertical-align:middle"></span> Altına yatırılan</span></div></div>`
    : '<div class="empty">Henüz veri yok.</div>';

  // Tablo
  $('#maasTablo').innerHTML = sirali.length ? sirali.map(m => {
    const g = gelir(m), d = dagit(g), y = altinAy(m.ay), p = d.birikim ? y / d.birikim * 100 : 0;
    return `<tr><td style="text-transform:capitalize">${ayAdi(m.ay)}</td><td>${esc(m.not)}</td><td>${tl(g, 0)}</td><td>${tl(d.ihtiyac, 0)}</td><td>${tl(d.istek, 0)}</td><td>${tl(d.birikim, 0)}</td><td>${tl(y, 0)}</td>
      <td class="${p >= 100 ? 'pos' : ''}">${y ? (p >= 100 ? 'Hedefte ✓' : '%' + sayi(p, 0)) : '–'}</td>
      <td><div class="actions"><button class="ghost small" onclick="maasDuzenle('${m.id}')">Düzenle</button><button class="ghost small" onclick="maasSil('${m.id}')">Sil</button></div></td></tr>`;
  }).join('') : '<tr><td colspan="9" class="empty">Henüz maaş girilmedi.</td></tr>';
}
window.butceCiz = butceCiz;

// ---------- Formlar ----------
const mf = $('#maasForm');
let maasDuzenlenen = null;
function maasSifirla() { mf.reset(); maasDuzenlenen = null; mf.ay.value = buAy(); $('#maasBtn').textContent = 'Kaydet'; $('#maasIptal').hidden = true; $('#maasErr').textContent = ''; }
$('#maasIptal').onclick = maasSifirla;
mf.onsubmit = async e => {
  e.preventDefault();
  const veri = { ay: mf.ay.value, tutar: oku(mf.tutar.value), ekGelir: oku(mf.ekGelir.value) || 0, not: mf.not.value };
  try {
    // Aynı ay için ikinci kayıt açmak yerine mevcut olanı güncelle
    const id = maasDuzenlenen || (maaslar.find(m => m.ay === veri.ay) || {}).id;
    if (id) await api('maaslar/' + id, 'PUT', veri); else await api('maaslar', 'POST', veri);
    maasSifirla();
    $('#planAy').value = veri.ay;
    await yukle();
    $('#planAy').value = veri.ay; butceCiz();
  } catch (err) { $('#maasErr').textContent = err.message; }
};
window.maasDuzenle = id => {
  const m = maaslar.find(x => x.id === id); if (!m) return;
  maasDuzenlenen = id; mf.ay.value = m.ay; mf.tutar.value = sayi(m.tutar); mf.ekGelir.value = m.ekGelir ? sayi(m.ekGelir) : ''; mf.not.value = m.not || '';
  $('#maasBtn').textContent = 'Güncelle'; $('#maasIptal').hidden = false; mf.scrollIntoView({ behavior: 'smooth', block: 'center' });
};
window.maasSil = async id => {
  const m = maaslar.find(x => x.id === id);
  if (!m || !confirm(`${ayAdi(m.ay)} maaş kaydı silinsin mi?`)) return;
  await api('maaslar/' + id, 'DELETE'); await yukle();
};

$('#planAy').onchange = butceCiz;
$('#kural').onchange = () => { ayarKaydet({ kural: $('#kural').value }); butceCiz(); };
$('#ozelForm').oninput = () => {
  const f = $('#ozelForm'), d = {};
  for (const k of ['ihtiyac', 'istek', 'birikim']) { const v = oku(f[k].value); if (v != null && v >= 0) d[k] = v; }
  ayarKaydet(d); butceCiz();
};
$('#bilesikForm').oninput = () => {
  const f = $('#bilesikForm'), r = oku(f.reelGetiri.value), y = oku(f.yil.value), d = {};
  if (r != null && r > -50 && r < 100) d.reelGetiri = r;
  if (y > 0 && y <= 60) d.yil = y;
  ayarKaydet(d); butceCiz();
};
$('#reelForm').oninput = () => {
  const f = $('#reelForm'), n = oku(f.nominal.value), e = oku(f.enflasyon.value);
  const r = n != null && e != null && e > -100 ? ((1 + n / 100) / (1 + e / 100) - 1) * 100 : null;
  $('#reelSonuc').textContent = r == null || !isFinite(r) ? '–' : '%' + sayi(r, 2);
  $('#reelSonuc').className = r > 0 ? 'pos' : r < 0 ? 'neg' : '';
};
document.querySelectorAll('#reelForm, #bilesikForm, #ozelForm').forEach(f => f.onsubmit = e => e.preventDefault());

maasSifirla();
butceCiz();
