/* Climate params: date + hour + wet/dry -> RisoWindow.renderWindow params, read from data/urbana_climate.json.
   Sun and moon are computed here (Schlyter's low-precision method with the main lunar perturbations; good to a few
   arcminutes), for Urbana (meta.cityLL), geometric altitude with no refraction, moon topocentric, as the approved frames.
   Rules (Satej, 2026-12-18): the default (dry) view uses dry-day averages; a wet view uses wet-day averages; the moon is
   the one for the given year (the page passes the current year).
   Works in the browser (window.ClimateParams) and in Node (require). */
(function (global) {
  const DEG = Math.PI / 180;
  const rev = (x) => x - 360 * Math.floor(x / 360);
  const sind = (x) => Math.sin(x * DEG), cosd = (x) => Math.cos(x * DEG);
  const atan2d = (y, x) => Math.atan2(y, x) / DEG, asind = (x) => Math.asin(x) / DEG;
  const round = (x, n) => Math.round(x * 10 ** n) / 10 ** n;

  // ---------------------------------------------------------------- calendar
  const LEAP_CUM = [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335];   // leap-year day index of each month's 1st
  const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  function mdOfIndex(i) { let m = 11; while (LEAP_CUM[m] > i) m--; return [m + 1, i - LEAP_CUM[m] + 1]; }
  const indexOf = (m, d) => LEAP_CUM[m - 1] + d - 1;
  const mdIndex = (s) => { const [m, d] = s.split('-').map(Number); return indexOf(m, d); };

  // America/Chicago: CDT (UTC-5) from the 2nd Sunday of March 02:00 to the 1st Sunday of November 02:00 local, else CST (UTC-6).
  function nthSunday(y, m, n) { const dow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return 1 + ((7 - dow) % 7) + 7 * (n - 1); }
  function chicagoToUTC(y, m, d, hours) {
    const local = Date.UTC(y, m - 1, d) + hours * 3600e3;
    const dstOn = Date.UTC(y, 2, nthSunday(y, 3, 2), 2), dstOff = Date.UTC(y, 10, nthSunday(y, 11, 1), 2);
    const off = local >= dstOn && local < dstOff ? 5 : 6;
    return new Date(local + off * 3600e3);
  }

  // ---------------------------------------------------------------- sun and moon
  // d = days since 2000 Jan 0.0 UT (Schlyter's epoch).
  const dayNumber = (t) => t.getTime() / 86400e3 + 2440587.5 - 2451543.5;
  function sunEcl(d) {
    const w = 282.9404 + 4.70935e-5 * d, e = 0.016709 - 1.151e-9 * d, M = rev(356.0470 + 0.9856002585 * d);
    const E = M + e / DEG * sind(M) * (1 + e * cosd(M));
    const x = cosd(E) - e, y = Math.sqrt(1 - e * e) * sind(E);
    return { lon: rev(atan2d(y, x) + w), M, L: rev(M + w) };
  }
  function moonEcl(d, sun) {
    const N = 125.1228 - 0.0529538083 * d, i = 5.1454, w = 318.0634 + 0.1643573223 * d, a = 60.2666, e = 0.0549;
    const M = rev(115.3654 + 13.0649929509 * d);
    let E = M + e / DEG * sind(M) * (1 + e * cosd(M));
    for (let k = 0; k < 6; k++) E = E - (E - e / DEG * sind(E) - M) / (1 - e * cosd(E));
    const x = a * (cosd(E) - e), y = a * Math.sqrt(1 - e * e) * sind(E);
    const r = Math.hypot(x, y), v = atan2d(y, x);
    const xe = r * (cosd(N) * cosd(v + w) - sind(N) * sind(v + w) * cosd(i));
    const ye = r * (sind(N) * cosd(v + w) + cosd(N) * sind(v + w) * cosd(i));
    const ze = r * sind(v + w) * sind(i);
    let lon = atan2d(ye, xe), lat = atan2d(ze, Math.hypot(xe, ye)), dist = r;
    const Ms = sun.M, Lm = M + w + N, D = Lm - sun.L, F = Lm - N;
    lon += -1.274 * sind(M - 2 * D) + 0.658 * sind(2 * D) - 0.186 * sind(Ms) - 0.059 * sind(2 * M - 2 * D)
      - 0.057 * sind(M - 2 * D + Ms) + 0.053 * sind(M + 2 * D) + 0.046 * sind(2 * D - Ms) + 0.041 * sind(M - Ms)
      - 0.035 * sind(D) - 0.031 * sind(M + Ms) - 0.015 * sind(2 * F - 2 * D) + 0.011 * sind(M - 4 * D);
    lat += -0.173 * sind(F - 2 * D) - 0.055 * sind(M - F - 2 * D) - 0.046 * sind(M + F - 2 * D) + 0.033 * sind(F + 2 * D) + 0.017 * sind(2 * M + F);
    dist += -0.58 * cosd(M - 2 * D) - 0.46 * cosd(2 * D);
    return { lon: rev(lon), lat, dist };
  }
  // ecliptic (of date) -> horizon. Returns azimuth from north, clockwise, and geometric altitude.
  function horizon(lon, lat, d, t, LL) {
    const ecl = 23.4393 - 3.563e-7 * d;
    const xe = cosd(lon) * cosd(lat), ye = sind(lon) * cosd(lat), ze = sind(lat);
    const xq = xe, yq = ye * cosd(ecl) - ze * sind(ecl), zq = ye * sind(ecl) + ze * cosd(ecl);
    const ra = atan2d(yq, xq), dec = atan2d(zq, Math.hypot(xq, yq));
    const ut = (t.getTime() / 3600e3) % 24;
    const lst = rev(sunEcl(d).L + 180 + ut * 15 + LL[1]);
    const H = lst - ra, phi = LL[0];
    const alt = asind(sind(phi) * sind(dec) + cosd(phi) * cosd(dec) * cosd(H));
    const az = rev(atan2d(sind(H), cosd(H) * sind(phi) - Math.tan(dec * DEG) * cosd(phi)) + 180);
    return { az, alt };
  }
  function sunMoon(t, LL) {
    const d = dayNumber(t), s = sunEcl(d), m = moonEcl(d, s);
    const sun = horizon(s.lon, 0, d, t, LL);
    const mh = horizon(m.lon, m.lat, d, t, LL);
    mh.alt -= asind(1 / m.dist) * cosd(mh.alt);                        // topocentric parallax
    const elong = Math.acos(cosd(s.lon - m.lon) * cosd(m.lat)) / DEG;
    const lit = (1 - cosd(elong)) / 2;                                   // illuminated fraction
    return { sun, moon: { az: mh.az, alt: mh.alt, phase: lit } };
  }

  // ---------------------------------------------------------------- params
  // opts: { index (0-365, leap-year index) or month+day, hour (local, fractional, 0-24), wet (bool), year, seed }
  function paramsFor(data, opts) {
    const D = data.d, ev = data.events;
    const i = opts.index !== undefined ? opts.index : indexOf(opts.month, opts.day);
    const [m, d0] = mdOfIndex(i);
    const year = opts.year || new Date().getFullYear();
    const d = m === 2 && d0 === 29 && !isLeap(year) ? 28 : d0;     // Feb 29 in a common year: show Feb 28's sky
    const hour = opts.hour, wet = !!opts.wet;
    const t = chicagoToUTC(year, m, d, hour);
    const sky = sunMoon(t, data.meta.cityLL);

    // hourly temperature: linear between the readings at the top of each hour (hour 24 = next day's hour 0)
    const hr = wet ? D.tHrWet : D.tHrDry;
    const h0 = Math.floor(hour), f = hour - h0;
    const at = (h) => (h < 24 ? hr[i][h] : hr[(i + 1) % 366][h - 24]);
    const tempNow = at(h0) + (at(h0 + 1) - at(h0)) * f;

    // scenes exist for winter and summer only: summer runs from the median last spring freeze to the median first fall freeze
    const lf = mdIndex(ev.lastFreeze.median), ff = mdIndex(ev.firstFreeze.median);
    const season = i >= lf && i < ff ? 'summer' : 'winter';

    const dir = D.dir[i];
    const P = {
      seed: opts.seed || 7, season, wet,
      sun: { az: round(sky.sun.az, 2), alt: round(sky.sun.alt, 2) },
      moon: { az: round(sky.moon.az, 2), alt: round(sky.moon.alt, 2), phase: round(sky.moon.phase, 2) },
      cloud: (wet ? D.cloudWet[i] : D.cloudDry[i]) / 100,
      snowGround: D.ground[i] / 100,
      snowFall: D.snow[i] / 100,
      wind: { mph: D.wind[i], fromAz: 45 * dir.indexOf(Math.max(...dir)) },
      tempNow: round(tempNow, 1),
      lo: wet ? D.loWet[i] : D.loDry[i],
      hi: wet ? D.hiWet[i] : D.hiDry[i],
      ytdRain: D.ytd[i], yearRain: D.ytd[365],
    };
    if (wet) P.rainIn = D.pcpWet[i];
    return P;
  }

  const api = { paramsFor, sunMoon, chicagoToUTC, indexOf, mdOfIndex };
  global.ClimateParams = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
