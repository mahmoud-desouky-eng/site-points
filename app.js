(function () {
'use strict';
var G = window.Geo;
var $ = function (id) { return document.getElementById(id); };
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
var pts = [], sel = [], editId = null, mode = 'utm', photo = null, cvDir = 'u2l', imMode = 'utm', gpsWatch = null, lastCv = null;
var S = { zone: 36, hemi: 'N', proj: '' };
try { var sv = JSON.parse(localStorage.getItem('pts-settings') || '{}'); for (var k in sv) S[k] = sv[k]; } catch (e) {}
function saveS() { try { localStorage.setItem('pts-settings', JSON.stringify(S)); } catch (e) {} }

/* ---------- storage ---------- */
var db = null;
function openDB() {
  return new Promise(function (res) {
    try {
      var r = indexedDB.open('site-points', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('points', { keyPath: 'id' }); };
      r.onsuccess = function () { db = r.result; res(); };
      r.onerror = function () { res(); };
    } catch (e) { res(); }
  });
}
function dbAll() {
  return new Promise(function (res) {
    if (!db) { try { res(JSON.parse(localStorage.getItem('pts-fallback') || '[]')); } catch (e) { res([]); } return; }
    var q = db.transaction('points').objectStore('points').getAll();
    q.onsuccess = function () { res(q.result || []); };
    q.onerror = function () { res([]); };
  });
}
function dbPut(p) {
  return new Promise(function (res) {
    if (!db) { fb(); res(); return; }
    var t = db.transaction('points', 'readwrite'); t.objectStore('points').put(p); t.oncomplete = function () { res(); }; t.onerror = function () { res(); };
  });
}
function dbDel(ids) {
  return new Promise(function (res) {
    if (!db) { fb(); res(); return; }
    var t = db.transaction('points', 'readwrite'), st = t.objectStore('points'); ids.forEach(function (i) { st.delete(i); }); t.oncomplete = function () { res(); }; t.onerror = function () { res(); };
  });
}
function fb() { try { localStorage.setItem('pts-fallback', JSON.stringify(pts)); } catch (e) {} }

/* ---------- helpers ---------- */
var tt;
function toast(m) { var t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('on'); }, 2600); }
function f(v, d) { return (typeof v === 'number' && isFinite(v)) ? v.toFixed(d) : ''; }
function fmt(v, d) { if (!isFinite(v)) return '-'; return Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
function V(t) { return '<span class="v">' + esc(t) + '</span>'; }
function row(k, v) { return '<div><span class="k">' + k + ':</span> ' + v + '</div>'; }
function show(s) {
  document.querySelectorAll('.screen').forEach(function (e) { e.classList.toggle('on', e.id === 's-' + s); });
  document.querySelectorAll('nav button').forEach(function (b) { b.classList.toggle('on', b.dataset.s === s); });
  window.scrollTo(0, 0);
  if (s === 'list') renderList();
  if (s === 'tools') renderTools();
  if (s === 'export') { $('x-proj').value = S.proj || ''; $('s-zone').value = S.zone; $('s-hemi').value = S.hemi; $('i-zone').value = $('i-zone').value || S.zone; }
}
function nextName() {
  var n = pts.length + 1, names = {}; pts.forEach(function (p) { names[p.name] = 1; });
  while (names['P' + n]) n++;
  return 'P' + n;
}
function byId(id) { for (var i = 0; i < pts.length; i++) if (pts[i].id === id) return pts[i]; return null; }
function uid() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function mkPoint(o) {
  return { id: uid(), name: o.name, lat: o.lat, lon: o.lon, e: o.e, n: o.n, zone: o.zone, hemi: o.hemi, z: o.z == null ? null : o.z, desc: o.desc || '', photo: o.photo || null, acc: o.acc || null, ts: o.ts || Date.now() };
}
function fromEN(name, E, N, zone, hemi, z, desc) {
  var ll = G.fromUTM(E, N, zone, hemi);
  return mkPoint({ name: name, lat: ll.lat, lon: ll.lon, e: E, n: N, zone: zone, hemi: hemi, z: z, desc: desc });
}
function fromLL(name, lat, lon, zone, z, desc) {
  var u = G.toUTM(lat, lon, zone || 0);
  return mkPoint({ name: name, lat: lat, lon: lon, e: u.E, n: u.N, zone: u.zone, hemi: u.hemi, z: z, desc: desc });
}

/* ---------- list ---------- */
function renderList() {
  $('hdrCnt').textContent = pts.length ? pts.length + ' نقطة' : '';
  var h = '';
  if (!pts.length) h = '<div class="empty">لسه مفيش نقط.<br>دوس «نقطة جديدة» أو «نقطة من GPS».</div>';
  pts.forEach(function (p) {
    var si = sel.indexOf(p.id);
    h += '<div class="card pt" data-id="' + p.id + '"><button class="sel' + (si >= 0 ? ' on' : '') + '" data-a="sel">' + (si >= 0 ? (si + 1) : '') + '</button><div class="body">' +
      '<div class="nm">' + esc(p.name) + '</div>' +
      '<div class="co">E ' + fmt(p.e, 3) + '<br>N ' + fmt(p.n, 3) + ' &nbsp;(' + p.zone + p.hemi + ')<br>' + f(p.lat, 7) + ', ' + f(p.lon, 7) + (p.z != null ? '<br>Z ' + fmt(p.z, 3) : '') + '</div>' +
      (p.desc ? '<div class="ds">' + esc(p.desc) + '</div>' : '') +
      '<div class="btns" style="margin-top:8px"><button class="btn sec sm" data-a="edit">تعديل</button><button class="btn sec sm" data-a="map">🗺 خرائط</button><button class="btn bad sm" data-a="del">حذف</button></div>' +
      '</div>' + (p.photo ? '<img src="' + p.photo + '" data-a="img" alt="">' : '') + '</div>';
  });
  $('list').innerHTML = h;
}
$('list').addEventListener('click', function (e) {
  var t = e.target.closest('[data-a]'); if (!t) return;
  var id = t.closest('.pt').dataset.id, p = byId(id), a = t.dataset.a;
  if (a === 'sel') { var i = sel.indexOf(id); if (i >= 0) sel.splice(i, 1); else sel.push(id); renderList(); }
  else if (a === 'edit') openForm(p);
  else if (a === 'map') window.open('https://www.google.com/maps?q=' + p.lat.toFixed(7) + ',' + p.lon.toFixed(7), '_blank');
  else if (a === 'del') { if (confirm('تحذف النقطة ' + p.name + '؟')) { pts = pts.filter(function (x) { return x.id !== id; }); sel = sel.filter(function (x) { return x !== id; }); dbDel([id]).then(function () { renderList(); toast('اتحذفت'); }); } }
  else if (a === 'img') { var w = window.open(); if (w) { w.document.write('<img style="max-width:100%" src="' + p.photo + '">'); } }
});
$('btnSelAll').onclick = function () { sel = pts.map(function (p) { return p.id; }); renderList(); };
$('btnSelNone').onclick = function () { sel = []; renderList(); };
$('btnDelSel').onclick = function () {
  if (!sel.length) { toast('مفيش نقط محددة'); return; }
  if (!confirm('تحذف ' + sel.length + ' نقطة؟')) return;
  var ids = sel.slice(); pts = pts.filter(function (p) { return ids.indexOf(p.id) < 0; }); sel = [];
  dbDel(ids).then(function () { renderList(); toast('اتحذفت'); });
};
$('btnNew').onclick = function () { openForm(null); };
$('btnGpsQuick').onclick = function () { openForm(null); setMode('ll'); doGps(); };

/* ---------- form ---------- */
function setMode(m) {
  mode = m;
  document.querySelectorAll('#modeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.m === m); });
  $('boxUtm').style.display = m === 'utm' ? '' : 'none';
  $('boxLl').style.display = m === 'll' ? '' : 'none';
  updatePreview();
}
$('modeSeg').onclick = function (e) { var b = e.target.closest('button'); if (b) setMode(b.dataset.m); };
function openForm(p) {
  stopGps();
  editId = p ? p.id : null;
  $('formTitle').textContent = p ? 'تعديل نقطة' : 'نقطة جديدة';
  $('f-name').value = p ? p.name : nextName();
  $('f-e').value = p ? f(p.e, 3) : ''; $('f-n').value = p ? f(p.n, 3) : '';
  $('f-zone').value = p ? p.zone : S.zone; $('f-hemi').value = p ? p.hemi : S.hemi;
  $('f-lat').value = p ? f(p.lat, 8) : ''; $('f-lon').value = p ? f(p.lon, 8) : '';
  $('f-zone2').value = '';
  $('f-z').value = p && p.z != null ? p.z : '';
  $('f-desc').value = p ? p.desc : '';
  setPhoto(p ? p.photo : null);
  $('gpsMsg').textContent = '';
  setMode('utm');
  show('form');
}
function setPhoto(d) {
  photo = d;
  $('photoPrev').style.display = d ? '' : 'none'; if (d) $('photoPrev').src = d;
  $('btnPhotoDel').style.display = d ? '' : 'none';
}
$('btnPhoto').onclick = function () { $('f-photo').click(); };
$('btnPhotoDel').onclick = function () { setPhoto(null); };
$('f-photo').onchange = function () {
  var fl = this.files && this.files[0]; if (!fl) return;
  var rd = new FileReader();
  rd.onload = function () {
    var im = new Image();
    im.onload = function () {
      var s = Math.min(1, 1024 / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      setPhoto(c.toDataURL('image/jpeg', 0.75));
    };
    im.src = rd.result;
  };
  rd.readAsDataURL(fl); this.value = '';
};
function readForm() {
  var name = $('f-name').value.trim(); if (!name) return { err: 'اكتب رقم أو اسم النقطة' };
  for (var i = 0; i < pts.length; i++) if (pts[i].name === name && pts[i].id !== editId) return { err: 'الاسم ' + name + ' موجود قبل كده' };
  var zt = $('f-z').value.trim(), z = null;
  if (zt) { z = G.num(zt); if (isNaN(z)) return { err: 'المنسوب غير مفهوم' }; }
  var desc = $('f-desc').value.trim(), P;
  if (mode === 'utm') {
    var E = G.num($('f-e').value), N = G.num($('f-n').value), zone = parseInt(G.norm($('f-zone').value), 10);
    if (isNaN(E) || isNaN(N)) return { err: 'اكتب X و Y أرقام صحيحة' };
    if (!(zone >= 1 && zone <= 60)) return { err: 'Zone لازم يكون من 1 لـ 60' };
    if (E < 100000 || E > 900000) return { err: 'قيمة X خارج المدى المعقول (100,000 – 900,000)' };
    var hemi = $('f-hemi').value; if (N < 0 || N > 10000000) return { err: 'قيمة Y خارج المدى' };
    P = fromEN(name, E, N, zone, hemi, z, desc);
  } else {
    var lat = G.angle($('f-lat').value), lon = G.angle($('f-lon').value);
    if (isNaN(lat) || isNaN(lon)) return { err: 'اكتب Lat و Lon صحيحين' };
    if (Math.abs(lat) > 84 || Math.abs(lon) > 180) return { err: 'Lat/Lon خارج المدى' };
    var zn = parseInt(G.norm($('f-zone2').value), 10); if (isNaN(zn)) zn = 0;
    if (zn && !(zn >= 1 && zn <= 60)) return { err: 'Zone لازم يكون من 1 لـ 60' };
    P = fromLL(name, lat, lon, zn, z, desc);
  }
  P.photo = photo; return { p: P };
}
function updatePreview() {
  var box = $('preview'), r = '';
  try {
    if (mode === 'utm') {
      var E = G.num($('f-e').value), N = G.num($('f-n').value), zone = parseInt(G.norm($('f-zone').value), 10);
      if (!isNaN(E) && !isNaN(N) && zone >= 1 && zone <= 60) {
        var ll = G.fromUTM(E, N, zone, $('f-hemi').value);
        r = row('Lat', V(f(ll.lat, 8))) + row('Lon', V(f(ll.lon, 8))) + row('DMS', V(G.dms(ll.lat, 'N', 'S') + ' ' + G.dms(ll.lon, 'E', 'W')));
      }
    } else {
      var la = G.angle($('f-lat').value), lo = G.angle($('f-lon').value);
      if (!isNaN(la) && !isNaN(lo) && Math.abs(la) <= 84) {
        var zn = parseInt(G.norm($('f-zone2').value), 10); var u = G.toUTM(la, lo, zn >= 1 && zn <= 60 ? zn : 0);
        r = row('X (E)', V(f(u.E, 3))) + row('Y (N)', V(f(u.N, 3))) + row('Zone', V(u.zone + u.hemi)) + row('DMS', V(G.dms(la, 'N', 'S') + ' ' + G.dms(lo, 'E', 'W')));
      }
    }
  } catch (e) {}
  box.style.display = r ? '' : 'none'; box.innerHTML = r;
}
['f-e', 'f-n', 'f-zone', 'f-hemi', 'f-lat', 'f-lon', 'f-zone2'].forEach(function (i) { $(i).addEventListener('input', updatePreview); });
function save(next) {
  var r = readForm(); if (r.err) { toast(r.err); return; }
  var p = r.p;
  if (editId) {
    var old = byId(editId); p.id = editId; p.ts = old.ts; p.acc = old.acc;
    pts[pts.indexOf(old)] = p;
  } else {
    if (lastAcc) p.acc = lastAcc; pts.push(p);
  }
  lastAcc = null;
  dbPut(p).then(function () {
    toast('اتحفظت ' + p.name);
    if (next) openForm(null); else show('list');
  });
}
var lastAcc = null;
$('btnSave').onclick = function () { save(false); };
$('btnSaveNext').onclick = function () { save(true); };
$('btnCancel').onclick = function () { stopGps(); show('list'); };

/* ---------- GPS ---------- */
function stopGps() { if (gpsWatch != null) { navigator.geolocation.clearWatch(gpsWatch); gpsWatch = null; } $('btnGps').disabled = false; }
function doGps() {
  if (!navigator.geolocation) { $('gpsMsg').textContent = 'الجهاز مش بيدعم GPS'; return; }
  stopGps(); $('btnGps').disabled = true; $('gpsMsg').textContent = 'بدوّر على إشارة GPS… استنى في مكان مكشوف.';
  var best = null, t0 = Date.now();
  gpsWatch = navigator.geolocation.watchPosition(function (pos) {
    var c = pos.coords;
    if (!best || c.accuracy < best.accuracy) best = c;
    $('f-lat').value = best.latitude.toFixed(8); $('f-lon').value = best.longitude.toFixed(8);
    if (best.altitude != null && !isNaN(best.altitude)) $('f-z').value = best.altitude.toFixed(2);
    lastAcc = Math.round(best.accuracy * 10) / 10;
    updatePreview();
    var done = best.accuracy <= 5 || Date.now() - t0 > 15000;
    $('gpsMsg').innerHTML = (done ? '<span class="okc">تم.</span> ' : 'بقرّب… ') + 'الدقة ±' + lastAcc.toFixed(1) + ' م' + (best.accuracy > 15 ? ' <span class="warn">(الدقة ضعيفة، استنى أو اتحرك لمكان مكشوف)</span>' : '') + '<br><span class="small">منسوب GPS تقريبي ومش بديل عن الميزانية.</span>';
    if (done) stopGps();
  }, function (err) {
    stopGps();
    $('gpsMsg').innerHTML = '<span class="err">' + (err.code === 1 ? 'مفيش إذن للموقع. افتح إعدادات الموبايل ← التطبيقات ← «نقاط الموقع» ← الأذونات ← الموقع ← اسمح.' : 'تعذّر تحديد الموقع، جرّب تاني.') + '</span>';
  }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
}
$('btnGps').onclick = function () { setMode('ll'); doGps(); };

/* ---------- tools ---------- */
function renderTools() {
  var opts = pts.map(function (p, i) { return '<option value="' + p.id + '">' + esc(p.name) + '</option>'; }).join('');
  var a = $('d-a').value, b = $('d-b').value;
  $('d-a').innerHTML = opts; $('d-b').innerHTML = opts;
  if (a && byId(a)) $('d-a').value = a; if (b && byId(b)) $('d-b').value = b; else if (pts.length > 1) $('d-b').selectedIndex = 1;
  if (!$('c-zone').value) $('c-zone').value = S.zone;
  doConv(); doDist(); doArea();
}
$('cvSeg').onclick = function (e) {
  var b = e.target.closest('button'); if (!b) return; cvDir = b.dataset.d;
  document.querySelectorAll('#cvSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
  $('cvU').style.display = cvDir === 'u2l' ? '' : 'none'; $('cvL').style.display = cvDir === 'l2u' ? '' : 'none'; doConv();
};
function doConv() {
  var out = 'اكتب الإحداثيات وهتظهر النتيجة هنا.'; lastCv = null;
  if (cvDir === 'u2l') {
    var E = G.num($('c-e').value), N = G.num($('c-n').value), z = parseInt(G.norm($('c-zone').value), 10), h = $('c-hemi').value;
    if (!isNaN(E) && !isNaN(N) && z >= 1 && z <= 60) {
      var ll = G.fromUTM(E, N, z, h); lastCv = { lat: ll.lat, lon: ll.lon, e: E, n: N, zone: z, hemi: h };
      out = row('Lat', V(f(ll.lat, 9))) + row('Lon', V(f(ll.lon, 9))) + row('DMS', V(G.dms(ll.lat, 'N', 'S') + ' ' + G.dms(ll.lon, 'E', 'W')));
    }
  } else {
    var la = G.angle($('c-lat').value), lo = G.angle($('c-lon').value), zz = parseInt(G.norm($('c-zone2').value), 10);
    if (!isNaN(la) && !isNaN(lo) && Math.abs(la) <= 84 && Math.abs(lo) <= 180) {
      var u = G.toUTM(la, lo, zz >= 1 && zz <= 60 ? zz : 0); lastCv = { lat: la, lon: lo, e: u.E, n: u.N, zone: u.zone, hemi: u.hemi };
      out = row('X (Easting)', V(f(u.E, 3))) + row('Y (Northing)', V(f(u.N, 3))) + row('Zone', V(u.zone + u.hemi)) + row('خط الطول المركزي', V(G.cmOf(u.zone) + '°'));
    }
  }
  $('cvRes').innerHTML = out;
}
['c-e', 'c-n', 'c-zone', 'c-hemi', 'c-lat', 'c-lon', 'c-zone2'].forEach(function (i) { $(i).addEventListener('input', doConv); });
$('cvSave').onclick = function () {
  if (!lastCv) { toast('اكتب إحداثيات صحيحة الأول'); return; }
  var p = mkPoint({ name: nextName(), lat: lastCv.lat, lon: lastCv.lon, e: lastCv.e, n: lastCv.n, zone: lastCv.zone, hemi: lastCv.hemi });
  pts.push(p); dbPut(p).then(function () { toast('اتحفظت ' + p.name); });
};
function doDist() {
  var A = byId($('d-a').value), B = byId($('d-b').value);
  if (!A || !B) { $('distRes').textContent = 'أضف نقطتين على الأقل.'; return; }
  if (A.id === B.id) { $('distRes').textContent = 'اختار نقطتين مختلفتين.'; return; }
  var v = G.inverse(A.lat, A.lon, B.lat, B.lon), ua = G.toUTM(A.lat, A.lon, A.zone), ub = G.toUTM(B.lat, B.lon, A.zone);
  var dE = ub.E - ua.E, dN = ub.N - ua.N, grid = Math.hypot(dE, dN);
  var h = row('المسافة الأفقية (على الأرض)', V(fmt(v.d, 3) + ' م')) + row('المسافة على شبكة UTM', V(fmt(grid, 3) + ' م')) +
    row('ΔX', V(fmt(dE, 3))) + row('ΔY', V(fmt(dN, 3))) + row('الاتجاه (Azimuth) من ' + esc(A.name) + ' إلى ' + esc(B.name), V(G.dms(v.az1, '', '')));
  if (A.z != null && B.z != null) {
    var dz = B.z - A.z; h += row('ΔZ', V(fmt(dz, 3) + ' م')) + row('المسافة المائلة', V(fmt(Math.hypot(v.d, dz), 3) + ' م')) + (v.d > 0 ? row('الميل', V(fmt(dz / v.d * 100, 2) + ' %')) : '');
  }
  $('distRes').innerHTML = h;
}
$('d-a').onchange = doDist; $('d-b').onchange = doDist;
function plot(items, poly) {
  if (!items.length) return '';
  var P = G.polygon(items, 0), xy = P.xy, zone = P.zone, w = 320, hh = 260, pad = 34;
  var minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  xy.forEach(function (p) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]); });
  var sx = (w - 2 * pad) / Math.max(maxx - minx, 1e-6), sy = (hh - 2 * pad) / Math.max(maxy - miny, 1e-6), s = Math.min(sx, sy);
  var ox = (w - (maxx - minx) * s) / 2, oy = (hh - (maxy - miny) * s) / 2;
  var q = xy.map(function (p) { return [ox + (p[0] - minx) * s, hh - oy - (p[1] - miny) * s]; });
  var g = '<svg class="plot" viewBox="0 0 ' + w + ' ' + hh + '" xmlns="http://www.w3.org/2000/svg">';
  if (poly && q.length > 2) g += '<polygon points="' + q.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '" fill="rgba(245,165,36,.18)" stroke="#f5a524" stroke-width="1.6"/>';
  else if (q.length > 1) g += '<polyline points="' + q.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '" fill="none" stroke="#f5a524" stroke-width="1.6"/>';
  q.forEach(function (p, i) { g += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.6" fill="#fff"/><text x="' + (p[0] + 6).toFixed(1) + '" y="' + (p[1] - 6).toFixed(1) + '" font-size="11" fill="#cfe0ee" direction="ltr">' + esc(items[i].name) + '</text>'; });
  g += '<g transform="translate(' + (w - 22) + ',26)" fill="none" stroke="#8fa2b3" stroke-width="1.5"><path d="M0 12V-10M-5 -4L0 -11L5 -4"/></g><text x="' + (w - 26) + '" y="46" font-size="10" fill="#8fa2b3">N</text>';
  return g + '</svg>';
}
function doArea() {
  var items = sel.map(byId).filter(Boolean), box = $('areaRes');
  if (items.length < 3) { box.textContent = 'حدّد 3 نقط أو أكتر من شاشة «النقاط».'; $('plotBox').innerHTML = plot(items, false); return; }
  var P = G.polygon(items, 0), a = P.area, fed = a / 4200.83;
  var fd = Math.floor(fed), rem = (fed - fd) * 24, qr = Math.floor(rem), sh = (rem - qr) * 24;
  var h = row('عدد النقط', V(items.length)) + row('الترتيب', V(items.map(function (p) { return p.name; }).join(' → ') + ' → ' + items[0].name)) +
    row('المساحة', V(fmt(a, 3) + ' م²')) + row('بالفدان', V(fmt(fed, 4) + ' فدان')) + row('فدان / قيراط / سهم', V(fd + ' ف  ' + qr + ' ط  ' + sh.toFixed(2) + ' س')) +
    row('المحيط', V(fmt(P.perimeter, 3) + ' م')) + row('هكتار', V(fmt(a / 10000, 5)));
  if (P.selfIntersect) h += '<div class="warn">⚠ الحدود بتتقاطع مع نفسها. غيّر ترتيب التحديد عشان المساحة تطلع صح.</div>';
  h += '<div class="small">محسوبة على شبكة UTM Zone ' + P.zone + ' (فرق صغير جدًا عن المساحة الفعلية على الأرض).</div>';
  box.innerHTML = h; $('plotBox').innerHTML = plot(items, true);
}

/* ---------- export ---------- */
function scopePts() {
  var items = $('x-scope').value === 'sel' ? sel.map(byId).filter(Boolean) : pts.slice();
  return items;
}
function xe(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function stamp() { var d = new Date(); return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }
function fname(ext) { var p = ($('x-proj').value || S.proj || 'points').trim().replace(/[\\\/:*?"<>|]+/g, '-').replace(/\s+/g, '_'); return p + '_' + stamp() + '.' + ext; }
function buildKML(items, shape, title) {
  var k = '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>' + xe(title) + '</name>\n' +
    '<Style id="pt"><IconStyle><scale>1</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle><LabelStyle><scale>1</scale></LabelStyle></Style>\n' +
    '<Style id="ln"><LineStyle><color>ff24a5f5</color><width>3</width></LineStyle><PolyStyle><color>5524a5f5</color></PolyStyle></Style>\n';
  items.forEach(function (p) {
    var d = [];
    if (p.desc) d.push(xe(p.desc));
    d.push('X: ' + p.e.toFixed(3) + ' Y: ' + p.n.toFixed(3) + ' (UTM ' + p.zone + p.hemi + ')');
    if (p.z != null) d.push('Z: ' + p.z.toFixed(3));
    k += '<Placemark><name>' + xe(p.name) + '</name><description>' + d.join('&lt;br/&gt;') + '</description><styleUrl>#pt</styleUrl><Point><coordinates>' + p.lon.toFixed(9) + ',' + p.lat.toFixed(9) + ',' + (p.z != null ? p.z.toFixed(3) : 0) + '</coordinates></Point></Placemark>\n';
  });
  var co = items.map(function (p) { return p.lon.toFixed(9) + ',' + p.lat.toFixed(9) + ',0'; });
  if (shape === 'line' && items.length > 1) k += '<Placemark><name>' + xe(title) + ' - خط</name><styleUrl>#ln</styleUrl><LineString><tessellate>1</tessellate><coordinates>' + co.join(' ') + '</coordinates></LineString></Placemark>\n';
  if (shape === 'poly' && items.length > 2) k += '<Placemark><name>' + xe(title) + ' - مضلع</name><styleUrl>#ln</styleUrl><Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>' + co.concat([co[0]]).join(' ') + '</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>\n';
  return k + '</Document></kml>\n';
}
function csvCell(v) { v = String(v == null ? '' : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function table(items) {
  var rows = [['الاسم', 'X (E)', 'Y (N)', 'Zone', 'Lat', 'Lon', 'Z', 'الوصف', 'الوقت']];
  items.forEach(function (p) { rows.push([p.name, +p.e.toFixed(3), +p.n.toFixed(3), p.zone + p.hemi, +p.lat.toFixed(9), +p.lon.toFixed(9), p.z == null ? '' : p.z, p.desc || '', new Date(p.ts).toISOString().slice(0, 16).replace('T', ' ')]); });
  return rows;
}
function buildCSV(items) { return '\ufeff' + table(items).map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n'; }
/* minimal xlsx (zip, stored) */
var crcT = null;
function crc32(b) { if (!crcT) { crcT = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; } } var c2 = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c2 = crcT[(c2 ^ b[i]) & 255] ^ (c2 >>> 8); return (c2 ^ 0xFFFFFFFF) >>> 0; }
function zip(files) {
  var enc = new TextEncoder(), parts = [], cd = [], off = 0;
  function u16(n) { return [n & 255, (n >> 8) & 255]; } function u32(n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; }
  files.forEach(function (fl) {
    var nm = enc.encode(fl[0]), d = enc.encode(fl[1]), c = crc32(d);
    var lh = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c), u32(d.length), u32(d.length), u16(nm.length), u16(0));
    parts.push(new Uint8Array(lh), nm, d);
    cd.push({ nm: nm, c: c, len: d.length, off: off });
    off += lh.length + nm.length + d.length;
  });
  var cdStart = off, cdLen = 0;
  cd.forEach(function (e) {
    var h = [].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(e.c), u32(e.len), u32(e.len), u16(e.nm.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(e.off));
    parts.push(new Uint8Array(h), e.nm); cdLen += h.length + e.nm.length;
  });
  parts.push(new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(cd.length), u16(cd.length), u32(cdLen), u32(cdStart), u16(0))));
  return new Blob(parts, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function colL(i) { return String.fromCharCode(65 + i); }
function buildXLSX(items) {
  var rows = table(items), sd = '';
  rows.forEach(function (r, ri) {
    sd += '<row r="' + (ri + 1) + '">';
    r.forEach(function (v, ci) {
      var ref = colL(ci) + (ri + 1);
      if (typeof v === 'number') sd += '<c r="' + ref + '"><v>' + v + '</v></c>';
      else if (v === '') sd += '';
      else sd += '<c r="' + ref + '" t="inlineStr"' + (ri === 0 ? ' s="1"' : '') + '><is><t xml:space="preserve">' + xe(v) + '</t></is></c>';
    });
    sd += '</row>';
  });
  var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return zip([
    ['[Content_Types].xml', X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', X + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Points" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', X + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ['xl/worksheets/sheet1.xml', X + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><cols><col min="1" max="1" width="14" customWidth="1"/><col min="2" max="3" width="16" customWidth="1"/><col min="4" max="4" width="8" customWidth="1"/><col min="5" max="6" width="16" customWidth="1"/><col min="7" max="7" width="9" customWidth="1"/><col min="8" max="8" width="30" customWidth="1"/><col min="9" max="9" width="17" customWidth="1"/></cols><sheetData>' + sd + '</sheetData></worksheet>']
  ]);
}
function download(name, blob) {
  var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(function () { a.remove(); URL.revokeObjectURL(a.href); }, 5000);
}
function deliver(name, blob, share) {
  if (share && navigator.canShare && navigator.share) {
    try {
      var file = new File([blob], name, { type: blob.type });
      if (navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: name }).catch(function () {}); return; }
    } catch (e) {}
    toast('المشاركة مش متاحة لنوع الملف ده، هنحمّله بدل كده');
  }
  download(name, blob); toast('اتحمّل: ' + name);
}
function exportNow(kind) {
  var share = /Share$/.test(kind); kind = kind.replace('Share', '');
  S.proj = $('x-proj').value.trim(); saveS();
  if (kind === 'json') { deliver(fname('json').replace(/\.json$/, '_backup.json'), new Blob([JSON.stringify({ v: 1, points: pts }, null, 1)], { type: 'application/json' }), false); return; }
  var items = scopePts(); if (!items.length) { toast('مفيش نقط للتصدير'); return; }
  if (kind === 'kml') deliver(fname('kml'), new Blob([buildKML(items, $('x-shape').value, S.proj || 'نقاط الموقع')], { type: 'application/vnd.google-earth.kml+xml' }), share);
  else if (kind === 'csv') deliver(fname('csv'), new Blob([buildCSV(items)], { type: 'text/csv;charset=utf-8' }), share);
  else if (kind === 'xlsx') deliver(fname('xlsx'), buildXLSX(items), share);
}
document.addEventListener('click', function (e) { var b = e.target.closest('[data-x]'); if (b) exportNow(b.dataset.x); });
$('imSeg').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; imMode = b.dataset.i; document.querySelectorAll('#imSeg button').forEach(function (x) { x.classList.toggle('on', x === b); }); };
$('btnImport').onclick = function () {
  var lines = $('i-text').value.split(/\r?\n/), added = 0, bad = [], zone = parseInt(G.norm($('i-zone').value), 10) || S.zone;
  var names = {}; pts.forEach(function (p) { names[p.name] = 1; });
  var batch = [];
  lines.forEach(function (ln, i) {
    ln = ln.trim(); if (!ln) return;
    var t = ln.indexOf(',') >= 0 || ln.indexOf(';') >= 0 || ln.indexOf('\t') >= 0 ? ln.split(/[,;\t]/) : ln.split(/\s+/);
    t = t.map(function (x) { return x.trim(); });
    if (t.length < 3) { bad.push(i + 1); return; }
    var nm = t[0], a = t[1], b = t[2], z = t[3] ? G.num(t[3]) : NaN, zz = isNaN(z) ? null : z, p;
    if (imMode === 'utm') { var E = G.num(a), N = G.num(b); if (isNaN(E) || isNaN(N) || E < 100000 || E > 900000) { bad.push(i + 1); return; } p = fromEN(nm, E, N, zone, S.hemi, zz, ''); }
    else { var la = G.angle(a), lo = G.angle(b); if (isNaN(la) || isNaN(lo) || Math.abs(la) > 84 || Math.abs(lo) > 180) { bad.push(i + 1); return; } p = fromLL(nm, la, lo, 0, zz, ''); }
    var base = p.name, c = 2; while (names[p.name]) p.name = base + '_' + c++;
    names[p.name] = 1; batch.push(p);
  });
  Promise.all(batch.map(function (p) { pts.push(p); return dbPut(p); })).then(function () {
    toast('اتضافت ' + batch.length + ' نقطة' + (bad.length ? '، وسطور فيها مشكلة: ' + bad.join(', ') : ''));
    if (batch.length) $('i-text').value = '';
  });
};
$('s-zone').onchange = function () { var z = parseInt(G.norm(this.value), 10); if (z >= 1 && z <= 60) { S.zone = z; saveS(); toast('اتحفظ'); } };
$('s-hemi').onchange = function () { S.hemi = this.value; saveS(); };
$('x-proj').onchange = function () { S.proj = this.value.trim(); saveS(); };
$('btnRestore').onclick = function () { $('restoreFile').click(); };
$('restoreFile').onchange = function () {
  var fl = this.files[0]; if (!fl) return; var rd = new FileReader();
  rd.onload = function () {
    try {
      var o = JSON.parse(rd.result), arr = Array.isArray(o) ? o : o.points;
      if (!arr || !arr.length) throw 0;
      if (!confirm('هيتضاف ' + arr.length + ' نقطة للموجود. تكمل؟')) return;
      var names = {}; pts.forEach(function (p) { names[p.name] = 1; });
      arr.forEach(function (p) { p.id = uid(); var b = p.name, c = 2; while (names[p.name]) p.name = b + '_' + c++; names[p.name] = 1; pts.push(p); dbPut(p); });
      toast('اترجّعت ' + arr.length + ' نقطة');
    } catch (e) { toast('الملف مش نسخة صحيحة'); }
  };
  rd.readAsText(fl); this.value = '';
};
$('btnWipe').onclick = function () {
  if (!pts.length) return;
  if (!confirm('تحذف كل ' + pts.length + ' نقطة؟ مفيش رجوع. صدّر نسخة احتياطية الأول لو محتاج.')) return;
  var ids = pts.map(function (p) { return p.id; }); pts = []; sel = []; dbDel(ids).then(function () { toast('اتحذفت كل النقط'); });
};
document.querySelector('nav').onclick = function (e) { var b = e.target.closest('button'); if (b) { if (b.dataset.s === 'form') openForm(null); else show(b.dataset.s); } };

/* ---------- boot ---------- */
window.__app = { get pts() { return pts; }, buildKML: buildKML, buildXLSX: buildXLSX, buildCSV: buildCSV };
openDB().then(dbAll).then(function (a) { pts = a.sort(function (x, y) { return x.ts - y.ts; }); renderList(); });
$('f-zone').value = S.zone;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
})();


/* ---------- location permission prompt ---------- */
(function () {
  var ov = document.getElementById('permOv');
  var T = document.getElementById('permT'), P = document.getElementById('permP'), GO = document.getElementById('permGo'), SK = document.getElementById('permSkip');
  function close() { ov.classList.remove('on'); }
  function denied() {
    T.textContent = 'إذن الموقع مقفول';
    P.textContent = 'عشان زرار GPS يشتغل: افتح إعدادات الموبايل ← التطبيقات ← «نقاط الموقع» ← الأذونات ← الموقع ← اسمح. وتقدر تستخدم التطبيق من غير GPS وتكتب الإحداثيات بإيدك.';
    GO.style.display = 'none'; SK.textContent = 'تمام'; ov.classList.add('on');
  }
  function ask() {
    if (!navigator.geolocation) { close(); return; }
    GO.disabled = true; GO.textContent = 'استنى…';
    navigator.geolocation.getCurrentPosition(function () { close(); if (window.toast) toast('تم تفعيل الموقع'); },
      function (err) { GO.disabled = false; GO.textContent = 'السماح بالموقع'; if (err && err.code === 1) denied(); else close(); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
  }
  GO.onclick = ask;
  SK.onclick = close;
  if (!navigator.geolocation) return;
  if (navigator.permissions && navigator.permissions.query) {
    navigator.permissions.query({ name: 'geolocation' }).then(function (s) {
      if (s.state === 'prompt') ov.classList.add('on');
      else if (s.state === 'denied' && !sessionStorage.getItem('permShown')) { sessionStorage.setItem('permShown', '1'); denied(); }
    }).catch(function () { ov.classList.add('on'); });
  } else ov.classList.add('on');
})();
