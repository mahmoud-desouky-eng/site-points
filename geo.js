/* geo.js - WGS84 UTM (Kruger series), Vincenty distance, planar area */
(function (root) {
  var A = 6378137, F = 1 / 298.257223563, K0 = 0.9996;
  var B = A * (1 - F), E2 = F * (2 - F);
  var n = F / (2 - F), n2 = n * n, n3 = n2 * n, n4 = n3 * n;
  var AA = A / (1 + n) * (1 + n2 / 4 + n4 / 64);
  var al = [n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180, 13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440, 61 * n3 / 240 - 103 * n4 / 140, 49561 * n4 / 161280];
  var be = [n / 2 - 2 * n2 / 3 + 37 * n3 / 96 - n4 / 360, n2 / 48 + n3 / 15 - 437 * n4 / 1440, 17 * n3 / 480 - 37 * n4 / 840, 4397 * n4 / 161280];
  var de = [2 * n - 2 * n2 / 3 - 2 * n3 + 116 * n4 / 45, 7 * n2 / 3 - 8 * n3 / 5 - 227 * n4 / 45, 56 * n3 / 15 - 136 * n4 / 35, 4279 * n4 / 630];
  var D2R = Math.PI / 180;

  function zoneOf(lon) { var z = Math.floor((lon + 180) / 6) + 1; return z < 1 ? 1 : z > 60 ? 60 : z; }
  function cmOf(zone) { return (zone * 6 - 183); }

  function toUTM(lat, lon, zone) {
    if (!zone) zone = zoneOf(lon);
    var phi = lat * D2R, lam = (lon - cmOf(zone)) * D2R;
    var sp = Math.sin(phi), q = 2 * Math.sqrt(n) / (1 + n);
    var t = Math.sinh(Math.atanh(sp) - q * Math.atanh(q * sp));
    var xi = Math.atan2(t, Math.cos(lam));
    var eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
    var xs = xi, es = eta;
    for (var j = 1; j <= 4; j++) {
      xs += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
      es += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    }
    var E = 500000 + K0 * AA * es;
    var N = K0 * AA * xs + (lat < 0 ? 10000000 : 0);
    return { E: E, N: N, zone: zone, hemi: lat < 0 ? 'S' : 'N' };
  }

  function fromUTM(E, N, zone, hemi) {
    var N0 = hemi === 'S' ? 10000000 : 0;
    var xi = (N - N0) / (K0 * AA), eta = (E - 500000) / (K0 * AA);
    var xp = xi, ep = eta;
    for (var j = 1; j <= 4; j++) {
      xp -= be[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
      ep -= be[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    }
    var chi = Math.asin(Math.sin(xp) / Math.cosh(ep));
    var phi = chi;
    for (j = 1; j <= 4; j++) phi += de[j - 1] * Math.sin(2 * j * chi);
    var lam = Math.atan2(Math.sinh(ep), Math.cos(xp));
    return { lat: phi / D2R, lon: cmOf(zone) + lam / D2R };
  }

  /* Vincenty inverse on WGS84. Returns {d (m), az1, az2 (deg)} */
  function inverse(lat1, lon1, lat2, lon2) {
    var L = (lon2 - lon1) * D2R;
    var U1 = Math.atan((1 - F) * Math.tan(lat1 * D2R)), U2 = Math.atan((1 - F) * Math.tan(lat2 * D2R));
    var sU1 = Math.sin(U1), cU1 = Math.cos(U1), sU2 = Math.sin(U2), cU2 = Math.cos(U2);
    var lam = L, it = 0, sS, cS, sig, sa, c2a, c2sm, C, lamP;
    if (lat1 === lat2 && lon1 === lon2) return { d: 0, az1: 0, az2: 0 };
    do {
      var sl = Math.sin(lam), cl = Math.cos(lam);
      sS = Math.sqrt((cU2 * sl) * (cU2 * sl) + (cU1 * sU2 - sU1 * cU2 * cl) * (cU1 * sU2 - sU1 * cU2 * cl));
      if (sS === 0) return { d: 0, az1: 0, az2: 0 };
      cS = sU1 * sU2 + cU1 * cU2 * cl;
      sig = Math.atan2(sS, cS);
      sa = cU1 * cU2 * sl / sS;
      c2a = 1 - sa * sa;
      c2sm = c2a !== 0 ? cS - 2 * sU1 * sU2 / c2a : 0;
      C = F / 16 * c2a * (4 + F * (4 - 3 * c2a));
      lamP = lam;
      lam = L + (1 - C) * F * sa * (sig + C * sS * (c2sm + C * cS * (-1 + 2 * c2sm * c2sm)));
    } while (Math.abs(lam - lamP) > 1e-12 && ++it < 200);
    if (it >= 200) return haversine(lat1, lon1, lat2, lon2);
    var u2 = c2a * (A * A - B * B) / (B * B);
    var a1 = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
    var b1 = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
    var dsig = b1 * sS * (c2sm + b1 / 4 * (cS * (-1 + 2 * c2sm * c2sm) - b1 / 6 * c2sm * (-3 + 4 * sS * sS) * (-3 + 4 * c2sm * c2sm)));
    var s = B * a1 * (sig - dsig);
    var az1 = Math.atan2(cU2 * Math.sin(lam), cU1 * sU2 - sU1 * cU2 * Math.cos(lam)) / D2R;
    var az2 = Math.atan2(cU1 * Math.sin(lam), -sU1 * cU2 + cU1 * sU2 * Math.cos(lam)) / D2R;
    return { d: s, az1: (az1 + 360) % 360, az2: (az2 + 360) % 360 };
  }
  function haversine(lat1, lon1, lat2, lon2) {
    var R = 6371008.8, p1 = lat1 * D2R, p2 = lat2 * D2R, dp = p2 - p1, dl = (lon2 - lon1) * D2R;
    var a = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    var d = 2 * R * Math.asin(Math.sqrt(a));
    var y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return { d: d, az1: (Math.atan2(y, x) / D2R + 360) % 360, az2: 0 };
  }

  /* pts: [{lat,lon}] -> planar UTM polygon in one zone */
  function polygon(pts, zone) {
    if (!zone) { var s = 0; pts.forEach(function (p) { s += p.lon; }); zone = zoneOf(s / pts.length); }
    var xy = pts.map(function (p) { var u = toUTM(p.lat, p.lon, zone); return [u.E, u.N]; });
    var a = 0, per = 0, m = xy.length;
    for (var i = 0; i < m; i++) {
      var p = xy[i], q = xy[(i + 1) % m];
      a += p[0] * q[1] - q[0] * p[1];
      per += Math.hypot(q[0] - p[0], q[1] - p[1]);
    }
    return { area: Math.abs(a) / 2, perimeter: per, signed: a / 2, zone: zone, xy: xy, selfIntersect: selfX(xy) };
  }
  function ccw(a, b, c) { return (c[1] - a[1]) * (b[0] - a[0]) - (b[1] - a[1]) * (c[0] - a[0]); }
  function selfX(xy) {
    var m = xy.length; if (m < 4) return false;
    for (var i = 0; i < m; i++) for (var j = i + 1; j < m; j++) {
      if (Math.abs(i - j) === 1 || (i === 0 && j === m - 1)) continue;
      var a = xy[i], b = xy[(i + 1) % m], c = xy[j], d = xy[(j + 1) % m];
      if (ccw(a, b, c) * ccw(a, b, d) < 0 && ccw(c, d, a) * ccw(c, d, b) < 0) return true;
    }
    return false;
  }

  function norm(s) {
    s = String(s == null ? '' : s).trim();
    s = s.replace(/[\u0660-\u0669]/g, function (c) { return c.charCodeAt(0) - 0x660; })
      .replace(/[\u06F0-\u06F9]/g, function (c) { return c.charCodeAt(0) - 0x6F0; })
      .replace(/\u066B/g, '.').replace(/\u066C/g, ',').replace(/\u060C/g, ',').replace(/\u2212/g, '-').replace(/\s+/g, '');
    if (s.indexOf('.') < 0 && (s.match(/,/g) || []).length === 1 && /,\d{1,2}$/.test(s)) s = s.replace(',', '.');
    else s = s.replace(/,/g, '');
    return s;
  }
  function num(s) { var t = norm(s); if (t === '' || !/^[+-]?\d*\.?\d+(e[+-]?\d+)?$/i.test(t)) return NaN; return parseFloat(t); }
  /* decimal degrees or D M S, optional N/S/E/W */
  function angle(s) {
    var raw = String(s == null ? '' : s).replace(/[\u0660-\u0669]/g, function (c) { return c.charCodeAt(0) - 0x660; }).replace(/\u066B/g, '.').trim();
    if (!raw) return NaN;
    var neg = /^\s*-/.test(raw) || /[SWsw]\s*$/.test(raw) || /^\s*[SWsw]/.test(raw);
    var m = raw.match(/\d+(?:[.,]\d+)?/g);
    if (!m || m.length > 3) return NaN;
    var v = 0, div = 1;
    for (var i = 0; i < m.length; i++) { v += parseFloat(m[i].replace(',', '.')) / div; div *= 60; }
    return neg ? -v : v;
  }
  function dms(v, pos, negc) {
    var h = v < 0 ? negc : pos, a = Math.abs(v);
    var d = Math.floor(a), m = Math.floor((a - d) * 60), s = ((a - d) * 60 - m) * 60;
    if (s >= 59.995) { s = 0; m += 1; } if (m >= 60) { m = 0; d += 1; }
    return d + '\u00B0' + (m < 10 ? '0' : '') + m + '\u2032' + (s < 10 ? '0' : '') + s.toFixed(2) + '\u2033' + h;
  }

  var api = { toUTM: toUTM, fromUTM: fromUTM, inverse: inverse, polygon: polygon, zoneOf: zoneOf, cmOf: cmOf, norm: norm, num: num, angle: angle, dms: dms };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Geo = api;
})(typeof self !== 'undefined' ? self : this);
