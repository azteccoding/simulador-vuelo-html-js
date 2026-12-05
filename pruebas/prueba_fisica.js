#!/usr/bin/env node
/* Prueba de verificación de fisica.js (simulador de vuelo).
   Uso: node /tmp/prueba_fisica.js [ruta/a/fisica.js]
   Carga el script clásico con un `window` falso y usa solo la API pública de window.FisicaVuelo. */
const path = require('path');
global.window = {};
require(path.resolve(process.argv[2] || '/mnt/project-files/simulador-vuelo/fisica.js'));
const F = global.window.FisicaVuelo, DT = 1 / 120, G2 = 57.2958;
const lim = (v, a, b) => Math.max(a, Math.min(b, v));
const ctl0 = () => ({ cabeceo: 0, alabeo: 0, guinada: 0, potencia: 0.75, postcombustion: false, flaps: 0, tren: false, frenos: false, asistencia: true });
const entPlano = (h = 0, agua = false, turb = 0) => ({ alturaSuelo: () => h, esAgua: () => agua, viento: [0, 0, 0], turbulencia: turb });
const finito = e => [...e.pos, ...e.vel, ...e.q, ...e.w].every(Number.isFinite);
function actitud(q) { const [x, y, z, w] = q, fy = -2 * (y * z - x * w), r10 = 2 * (x * y + z * w), r11 = 1 - 2 * (x * x + z * z), fx = -2 * (x * z + y * w), fz = -(1 - 2 * (x * x + y * y));
  return { cabeceo: Math.asin(lim(fy, -1, 1)), alabeo: Math.atan2(-r10, r11), rumbo: Math.atan2(fx, -fz) }; }
let fallos = 0, total = 0;
function chk(ok, txt) { total++; if (!ok) fallos++; console.log((ok ? '  ok    ' : '  FALLA ') + txt); return ok; }
const pct = (a, b) => ((a / b - 1) * 100).toFixed(1) + ' %';

/* ---------- pilotos automáticos de prueba (solo mandos públicos) ---------- */
function nivel(e, c, tel, alt) { const V = Math.max(tel.vAireMs, 10), g = tel.vVerticalMs / V, gObj = lim((alt - e.pos[1]) * 0.0008, -0.04, 0.04); c.cabeceo = lim(4 * (gObj - g), -0.6, 0.6); }
function mkVel() { let vPrev = null, dv = 0; return (e, c, tel, viObj) => { const vi = tel.vIndicadaKmh / 3.6; if (vPrev === null) vPrev = vi; dv += ((vi - vPrev) / DT - dv) * 0.02; vPrev = vi; c.cabeceo = lim(1.2 * (vi - viObj) / viObj + 1.5 * dv / viObj, -0.4, 0.4); }; }
function vmax(id, alt, pc, tMax, v0) {
  const av = F.AVIONES[id], e = F.crearEstado(id, { pos: [0, alt, 0], rumboRad: 0, velocidad: v0, potencia: 1 }); if (pc) e.pc = 1;
  const c = ctl0(); c.potencia = 1; c.postcombustion = !!pc; c.tren = !av.trenRetractil; const ent = entPlano(-5000); let tel, vPrev = 0, t = 0;
  for (let i = 0; i < tMax * 120; i++) { tel = F.paso(e, c, DT, ent); t += DT; if (tel.choque) return { err: tel.choque }; nivel(e, c, tel, alt);
    if (i % (20 * 120) === 0) { if (i > 0 && Math.abs(tel.vAireMs - vPrev) < 0.02 && Math.abs(e.pos[1] - alt) < 20) break; vPrev = tel.vAireMs; } }
  return { kmh: tel.vAireMs * 3.6, mach: tel.mach, ias: tel.vIndicadaKmh, t, h: e.pos[1], danio: tel.danio };
}
function perdida(id, flaps) {   // desacelera al ralentí manteniendo altura, sin asistencia; CL máximo alcanzado -> velocidad de pérdida a 1 g
  const av = F.AVIONES[id], alt = 1000, e = F.crearEstado(id, { pos: [0, alt, 0], rumboRad: 0, velocidad: av.vS1 * 1.4, potencia: 0 });
  const c = ctl0(); c.potencia = 0; c.asistencia = false; c.flaps = flaps; c.tren = flaps ? true : !av.trenRetractil; const ent = entPlano(-5000);
  let tel, integ = 0, aviso = null, bandera = null, clMax = 0;
  for (let i = 0; i < 300 * 120; i++) { tel = F.paso(e, c, DT, ent); if (tel.choque) return { err: tel.choque };
    const V = Math.max(tel.vAireMs, 8), er = lim((alt - e.pos[1]) * 0.002, -0.03, 0.03) - tel.vVerticalMs / V; integ = lim(integ + 0.8 * er * DT, -1, 1); c.cabeceo = lim(3 * er + integ, -1, 1);
    if (i < 6 * 120) { c.potencia = 0.6; continue; } c.potencia = 0;
    const vi = tel.vIndicadaKmh / 3.6, cl = tel.cargaG * av.masaKg * 9.80665 / (0.5 * 1.225 * vi * vi * av.superficieAlarM2); if (e.flaps === flaps && cl > clMax) clMax = cl;
    if (tel.avisoPerdida && aviso === null) aviso = tel.vIndicadaKmh;
    if (tel.perdida) { bandera = tel.vIndicadaKmh; break; } if (tel.vVerticalMs < -6) break; }
  return { v1g: Math.sqrt(2 * av.masaKg * 9.80665 / (1.225 * av.superficieAlarM2 * clMax)) * 3.6, clMax, aviso, bandera };
}
function ascenso(id, alt, pc, T, desde) {
  const av = F.AVIONES[id], pr = F.prestaciones(id, alt, pc), V = pr.vAscensoMs, g0 = Math.asin(lim(pr.ascensoMs / V, -0.3, 0.9));
  const e = F.crearEstado(id, { pos: [0, alt, 0], rumboRad: 0, velocidad: V, potencia: 1 }); e.pc = pc ? 1 : 0;
  const th = e.alfaTrim + g0; e.q[0] = Math.sin(th / 2); e.q[1] = 0; e.q[2] = 0; e.q[3] = Math.cos(th / 2); e.vel[0] = 0; e.vel[1] = V * Math.sin(g0); e.vel[2] = -V * Math.cos(g0);
  const c = ctl0(); c.potencia = 1; c.postcombustion = !!pc; c.tren = !av.trenRetractil; const ent = entPlano(-5000), ctrl = mkVel(); let tel, h0 = 0;
  const viObj = V * Math.sqrt(F.atmosfera(alt).rho / 1.225);
  for (let i = 0; i < T * 120; i++) { tel = F.paso(e, c, DT, ent); if (tel.choque) return { err: tel.choque }; ctrl(e, c, tel, viObj); if (i === desde * 120) h0 = e.pos[1]; }
  return { roc: (e.pos[1] - h0) / (T - desde), anal: pr.ascensoMs, vkmh: V * 3.6 };
}
// subida continua manteniendo la velocidad de mejor ascenso: tiempos de paso por altitudes y techo (régimen medio de 60 s < 0.5 m/s)
function subida(id, pc, hIni, marcas, hastaTecho) {
  const av = F.AVIONES[id]; let pr = F.prestaciones(id, hIni, pc);
  const e = F.crearEstado(id, { pos: [0, hIni, 0], rumboRad: 0, velocidad: pr.vAscensoMs, potencia: 1 }); e.pc = pc ? 1 : 0;
  const c = ctl0(); c.potencia = 1; c.postcombustion = !!pc; c.tren = !av.trenRetractil; const ent = entPlano(-5000), ctrl = mkVel();
  let tel, hPrev = hIni, viObj = pr.vAscensoMs * Math.sqrt(F.atmosfera(hIni).rho / 1.225); const tiempos = {}; let k = 0;
  for (let i = 1; i <= 5400 * 120; i++) { tel = F.paso(e, c, DT, ent); if (tel.choque) return { err: tel.choque }; ctrl(e, c, tel, viObj);
    while (k < marcas.length && e.pos[1] >= marcas[k]) { tiempos[marcas[k]] = i / 120; k++; }
    if (!hastaTecho && k >= marcas.length) return { tiempos };
    if (i % (10 * 120) === 0) { pr = F.prestaciones(id, e.pos[1], pc); viObj = pr.vAscensoMs * Math.sqrt(F.atmosfera(e.pos[1]).rho / 1.225); }
    if (i % (60 * 120) === 0) { const roc = (e.pos[1] - hPrev) / 60; hPrev = e.pos[1]; if (hastaTecho && i > 120 * 120 && roc < 0.5) return { tiempos, techo: e.pos[1], t: i / 120 }; } }
  return { tiempos, techo: e.pos[1], incompleto: true };
}

/* =================== (1) ESTABILIDAD: 60 s con mandos neutros =================== */
console.log('\n(1) ESTABILIDAD — 60 s, mandos neutros, turbulencia 0.3 (h = altitud, V = velocidad verdadera)');
function estab(id, alt, asis, modo, dt = DT) {
  const av = F.AVIONES[id], V = (modo === 'juego' ? 0.9 : 1) * av.vCruceroKmh / 3.6;
  const e = F.crearEstado(id, { pos: [0, alt, 0], rumboRad: 1, velocidad: V, potencia: modo === 'juego' ? 0.75 : undefined });
  const c = ctl0(); c.asistencia = asis; c.potencia = modo === 'juego' ? 0.75 : e.potenciaEquilibrio; c.tren = !av.trenRetractil; const ent = entPlano(0, false, 0.3);
  let ok = true, tel, hmin = 1e9, hmax = -1e9, bmax = 0, gmin = 9, gmax = -9, vmin = 1e9, vmx = 0;
  for (let i = 0; i < 60 / dt; i++) { tel = F.paso(e, c, dt, ent); if (!finito(e) || tel.choque || !Number.isFinite(tel.cargaG)) { ok = false; break; }
    hmin = Math.min(hmin, e.pos[1]); hmax = Math.max(hmax, e.pos[1]); bmax = Math.max(bmax, Math.abs(actitud(e.q).alabeo)); gmin = Math.min(gmin, tel.cargaG); gmax = Math.max(gmax, tel.cargaG); vmin = Math.min(vmin, tel.vAireMs); vmx = Math.max(vmx, tel.vAireMs); }
  return { ok, dh: Math.max(hmax - alt, alt - hmin), bmax: bmax * G2, gmin, gmax, vmin: vmin * 3.6, vmax: vmx * 3.6, tel };
}
for (const id in F.AVIONES) for (const alt of [1500, 2000]) {
  const r = estab(id, alt, true);
  chk(r.ok && r.dh < 60 && r.bmax < 5 && r.gmin > 0.5 && r.gmax < 1.6 && !r.tel.perdida,
    `${id.padEnd(9)} ${alt} m asistencia: Δh máx ${r.dh.toFixed(0)} m, alabeo máx ${r.bmax.toFixed(1)}°, G ${r.gmin.toFixed(2)}..${r.gmax.toFixed(2)}, V ${r.vmin.toFixed(0)}..${r.vmax.toFixed(0)} km/h`);
}
for (const id in F.AVIONES) {
  const r = estab(id, 1500, false); chk(r.ok && r.dh < 200 && r.bmax < 30, `${id.padEnd(9)} 1500 m sin asistencia (mandos fijos): Δh máx ${r.dh.toFixed(0)} m, alabeo máx ${r.bmax.toFixed(1)}°`);
  const j = estab(id, 2700, true, 'juego'); chk(j.ok && j.bmax < 5 && !j.tel.perdida, `${id.padEnd(9)} arranque como en el juego (2700 m, 0.9·crucero, 75 %): Δh ${j.dh.toFixed(0)} m, V final ${(j.tel.vAireMs * 3.6).toFixed(0)} km/h`);
  const t = estab(id, F.AVIONES[id].techoM * 0.85, true); chk(t.ok && t.gmin > 0.5 && t.gmax < 1.6, `${id.padEnd(9)} al 85 % del techo: G ${t.gmin.toFixed(2)}..${t.gmax.toFixed(2)}`);
  const d = estab(id, 1500, true, null, 1 / 30); chk(d.ok && d.dh < 80, `${id.padEnd(9)} con dt = 1/30 s (subpasos internos): Δh ${d.dh.toFixed(0)} m`);
}

/* =================== (2) PRESTACIONES SIMULADAS vs PUBLICADAS =================== */
console.log('\n(2) PRESTACIONES — medidas en la simulación con piloto automático de prueba');
const tabla = [];
for (const id in F.AVIONES) { const av = F.AVIONES[id], pc = !!av.postcombustion, pA = F.prestaciones(id, av.altVMaxM);
  const vm = vmax(id, av.altVMaxM, pc, 1500, id === 'f5' ? 280 : pA.vMaxMs * 0.9);
  const pl = perdida(id, 0), pf = av.flaps ? perdida(id, 1) : pl;
  const asc = ascenso(id, 100, pc, id === 'f5' ? 12 : 40, id === 'f5' ? 4 : 10);
  const ta = F.techoServicio(id), sb = subida(id, pc, Math.max(300, ta - (id === 'f5' ? 2500 : 1200)), [], true);
  chk(Math.abs(vm.kmh / av.vMaxKmh - 1) < 0.03, `${id.padEnd(9)} V máx nivelada a ${av.altVMaxM} m: ${vm.kmh.toFixed(0)} km/h (publicado ${av.vMaxKmh}; ${pct(vm.kmh, av.vMaxKmh)})` + (id === 'f5' ? `  Mach ${vm.mach.toFixed(2)}` : ''));
  chk(Math.abs(pf.v1g / av.vPerdidaKmh - 1) < 0.04, `${id.padEnd(9)} pérdida (configuración de aterrizaje): ${pf.v1g.toFixed(0)} km/h (referencia ${av.vPerdidaKmh}); limpio ${pl.v1g.toFixed(0)} (ref. ${av.vPerdidaLimpioKmh}); aviso a ${pl.aviso && pl.aviso.toFixed(0)}`);
  chk(Math.abs(asc.roc / av.ascensoMs - 1) < 0.12, `${id.padEnd(9)} ascenso inicial: ${asc.roc.toFixed(1)} m/s a ${asc.vkmh.toFixed(0)} km/h (publicado ${av.ascensoMs}; ${pct(asc.roc, av.ascensoMs)})`);
  chk(Math.abs(sb.techo / av.techoM - 1) < 0.20, `${id.padEnd(9)} techo de servicio: ${sb.techo.toFixed(0)} m (publicado ${av.techoM}; ${pct(sb.techo, av.techoM)}; analítico ${ta.toFixed(0)})`);
  tabla.push([av.nombre, av.vMaxKmh, vm.kmh, av.vPerdidaKmh, pf.v1g, av.ascensoMs, asc.roc, av.techoM, sb.techo]);
}
{ const s = vmax('f5', 11000, false, 900, 250); chk(Math.abs(s.mach - 0.98) < 0.05, `f5        sin postcombustión a 11 000 m: Mach ${s.mach.toFixed(2)} (publicado: crucero máx. Mach 0.98)`);
  const s0 = vmax('f5', 100, true, 600, 300); console.log(`        f5 con postcombustión al nivel del mar: Mach ${s0.mach.toFixed(2)}, ${s0.ias.toFixed(0)} km/h indicados (sin dato publicado verificado)`);
  const t0 = vmax('triplano', 100, false, 600, 45); console.log(`        triplano al nivel del mar: ${t0.kmh.toFixed(0)} km/h`);
  const st = subida('stuka', false, 50, [4000], false); chk(Math.abs(st.tiempos[4000] / 720 - 1) < 0.2, `stuka     subida a 4 000 m: ${(st.tiempos[4000] / 60).toFixed(1)} min (publicado 12 min)`);
  const sz = subida('zero', false, 50, [6000], false); chk(Math.abs(sz.tiempos[6000] / 447 - 1) < 0.2, `zero      subida a 6 000 m: ${(sz.tiempos[6000] / 60).toFixed(1)} min (publicado 7 min 27 s)`);
  // picado del Stuka a 80° con y sin frenos
  for (const fr of [true, false]) { const e = F.crearEstado('stuka', { pos: [0, 4500, 0], rumboRad: 0, velocidad: 300 / 3.6, potencia: 0.2 }); const c = ctl0(); c.tren = true; c.potencia = 0.2; c.frenos = fr; const ent = entPlano(-5000); let tel, vmx = 0;
    for (let i = 0; i < 40 * 120; i++) { tel = F.paso(e, c, DT, ent); c.cabeceo = lim(3 * (-80 / G2 - actitud(e.q).cabeceo), -1, 1); vmx = Math.max(vmx, tel.vIndicadaKmh); if (e.pos[1] < 800 || tel.choque) break; }
    chk(fr ? (vmx > 450 && vmx < 600 && tel.danio === 0) : (vmx > 620 && tel.danio > 0), `stuka     picado a 80° ${fr ? 'con' : 'sin'} frenos de picado: máx. ${vmx.toFixed(0)} km/h indicados (VNE 600), daño ${tel.danio.toFixed(2)}`); }
}
console.log('\n  Tabla publicado / simulado');
console.log('  ' + ['Avión'.padEnd(22), 'Vmáx pub', 'Vmáx sim', 'Pérd pub', 'Pérd sim', 'Asc pub', 'Asc sim', 'Techo pub', 'Techo sim'].join(' | '));
for (const r of tabla) console.log('  ' + [r[0].padEnd(22), String(r[1]).padStart(8), r[2].toFixed(0).padStart(8), String(r[3]).padStart(8), r[4].toFixed(0).padStart(8), String(r[5]).padStart(7), r[6].toFixed(1).padStart(7), String(r[7]).padStart(9), r[8].toFixed(0).padStart(9)].join(' | '));

/* =================== (2b) MANEJO: signos de mando, asistencia, pérdida y límites =================== */
console.log('\n(2b) MANEJO');
for (const id in F.AVIONES) { const av = F.AVIONES[id], ent = entPlano(-5000);
  const nuevo = (vk, asis) => { const e = F.crearEstado(id, { pos: [0, 2000, 0], rumboRad: 0, velocidad: (vk || av.vCruceroKmh) / 3.6 }); const c = ctl0(); c.asistencia = asis; c.potencia = e.potenciaEquilibrio; c.tren = !av.trenRetractil; return [e, c]; };
  const corre = (e, c, T, f) => { let tel; for (let i = 0; i < T * 120; i++) { tel = F.paso(e, c, DT, ent); if ((f && f(tel, i * DT) === false) || tel.choque) break; } return tel; };
  let [e, c] = nuevo(0, true); c.alabeo = 1; corre(e, c, 0.5); const a1 = actitud(e.q);
  [e, c] = nuevo(0, true); c.guinada = 1; corre(e, c, 3); const a2 = actitud(e.q);
  [e, c] = nuevo(0, true); c.cabeceo = 0.3; const p0 = actitud(e.q).cabeceo; corre(e, c, 1.5); const a3 = actitud(e.q);
  chk(a1.alabeo > 0.2 && a2.rumbo > 0.05 && a3.cabeceo > p0 + 0.05, `${id.padEnd(9)} signos: alabeo+ → ${(a1.alabeo * G2).toFixed(0)}° a la derecha en 0,5 s; guiñada+ → rumbo +${(a2.rumbo * G2).toFixed(0)}°; cabeceo+ → morro +${((a3.cabeceo - p0) * G2).toFixed(0)}°`);
  // tirón a fondo con asistencia a alta velocidad: sin daño
  const vAlta = Math.min(av.vNeKmh * 0.9, id === 'f5' ? 1100 : 1e9) / Math.sqrt(F.atmosfera(2000).rho / 1.225);
  [e, c] = nuevo(vAlta, true); c.cabeceo = 1; c.potencia = 1; let gmx = 0; let tel = corre(e, c, 8, t => { gmx = Math.max(gmx, t.cargaG); });
  chk(tel.danio === 0 && !tel.choque && gmx > 0.6 * av.limitesG[1], `${id.padEnd(9)} tirón a fondo con asistencia a ${vAlta.toFixed(0)} km/h: G máx ${gmx.toFixed(2)} (límite ${av.limitesG[1]}), sin daño`);
  // nivelación de alas y viraje coordinado
  [e, c] = nuevo(0, true); c.alabeo = 1; corre(e, c, 6, () => actitud(e.q).alabeo < 50 / G2); c.alabeo = 0; let tn = null; corre(e, c, 10, (t, s) => { if (tn === null && Math.abs(actitud(e.q).alabeo) < 5 / G2) tn = s; });
  [e, c] = nuevo(0, true); let bm = 0, hmin = 1e9; corre(e, c, 30, (t, s) => { c.alabeo = lim(2 * (45 / G2 - actitud(e.q).alabeo), -1, 1); if (s > 5) { bm = Math.max(bm, Math.abs(t.betaGrados)); hmin = Math.min(hmin, e.pos[1]); } });
  chk(tn !== null && tn < 6 && bm < 2 && hmin > 1900, `${id.padEnd(9)} asistencia: nivela alas desde 50° en ${tn && tn.toFixed(1)} s; viraje a 45° con β máx ${bm.toFixed(2)}° y pérdida de altura ${(2000 - hmin).toFixed(0)} m`);
  // la asistencia NO impide la pérdida a baja velocidad; se recupera al soltar
  for (const asis of [true, false]) { [e, c] = nuevo(av.vS1 * 3.6 * 1.25, asis); c.potencia = 0; c.cabeceo = 1; let perd = 0, bank = 0; corre(e, c, 8, t => { if (t.perdida) perd++; bank = Math.max(bank, Math.abs(actitud(e.q).alabeo)); });
    c.cabeceo = 0; c.potencia = 0.7; let tr = null; tel = corre(e, c, 12, (t, s) => { if (tr === null && !t.perdida && t.alfaGrados < 14 && Math.abs(e.w[1]) < 0.2 && Math.abs(e.w[2]) < 0.4) tr = s; });
    chk(perd > 60 && tr !== null && tr < 5 && finito(e) && !tel.choque, `${id.padEnd(9)} pérdida ${asis ? 'con' : 'sin'} asistencia (ralentí, mando atrás 8 s): ${(perd / 120).toFixed(1)} s en pérdida, alabeo máx ${(bank * G2).toFixed(0)}°, sale ${tr === null ? 'NO' : 'en ' + tr.toFixed(1) + ' s'} al soltar`); }
  // barrena provocada sin asistencia: rota, y sale al soltar
  { [e, c] = nuevo(av.vS1 * 3.6 * 1.2, false); c.potencia = 0; c.cabeceo = 1; c.guinada = 1; let pm = 0; corre(e, c, 8, () => { pm = Math.max(pm, Math.abs(e.w[2]), Math.abs(e.w[1])); }); c.cabeceo = 0; c.guinada = 0; c.potencia = 0.6; let tr = null;
    tel = corre(e, c, 12, (t, s) => { if (tr === null && !t.perdida && t.alfaGrados < 14 && Math.abs(e.w[1]) < 0.2 && Math.abs(e.w[2]) < 0.4) tr = s; });
    chk(pm > 0.3 && tr !== null && tr < 6 && finito(e), `${id.padEnd(9)} barrena provocada sin asistencia (mando atrás + pie): rotación máx ${(pm * G2).toFixed(0)}°/s, sale ${tr === null ? 'NO' : 'en ' + tr.toFixed(1) + ' s'} al centrar mandos`); }
}
// abuso: rotura por G (F-5 sin asistencia a alta velocidad) y por velocidad (avioneta en picado a fondo)
{ const ent = entPlano(-5000); let e = F.crearEstado('f5', { pos: [0, 2000, 0], rumboRad: 0, velocidad: 1100 / 3.6 / Math.sqrt(F.atmosfera(2000).rho / 1.225), potencia: 1 }); let c = ctl0(); c.asistencia = false; c.potencia = 1; c.cabeceo = 1; let tel, t = 0, gmx = 0, av1 = false;
  for (; t < 10 && !(tel && tel.choque); t += DT) { tel = F.paso(e, c, DT, ent); gmx = Math.max(gmx, tel.cargaG); if (tel.sobrecarga) av1 = true; }
  chk(tel.choque === 'Estructura rota por exceso de G' && av1 && t > 1, `f5        abuso sin asistencia (mando atrás a fondo a 1 100 km/h ind.): ${gmx.toFixed(1)} G → "${tel.choque}" a los ${t.toFixed(1)} s`);
  e = F.crearEstado('avioneta', { pos: [0, 3000, 0], rumboRad: 0, velocidad: 55, potencia: 1 }); c = ctl0(); c.potencia = 1; c.tren = true; let tAv = null, vmx = 0; tel = null;
  for (t = 0; t < 60 && !(tel && tel.choque); t += DT) { tel = F.paso(e, c, DT, ent); c.cabeceo = lim(3 * (-45 / G2 - actitud(e.q).cabeceo), -1, 1); vmx = Math.max(vmx, tel.vIndicadaKmh); if (tel.sobrevelocidad && tAv === null) tAv = t; }
  chk(tel.choque === 'Estructura rota por exceso de velocidad' && tAv !== null && t - tAv > 2, `avioneta  picado a 45° a fondo: aviso de sobrevelocidad a los ${tAv && tAv.toFixed(1)} s, "${tel.choque}" a los ${t.toFixed(1)} s (máx. ${vmx.toFixed(0)} km/h, VNE 302)`);
}
// robustez: mandos aleatorios bruscos, sin NaN ni hundimiento bajo el suelo
{ let s = 7, malos = 0, pasos = 0; const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) | 0; return (s >>> 8) / 16777216; };
  for (const id in F.AVIONES) for (const asis of [true, false]) for (let k = 0; k < 12; k++) { const av = F.AVIONES[id], e = F.crearEstado(id, { pos: [0, 1500 + 3000 * rnd(), 0], rumboRad: 6 * rnd(), velocidad: av.vS1 * (1.2 + 2 * rnd()) }), c = ctl0(), ent = entPlano(200, rnd() > 0.5, rnd()); c.asistencia = asis; let tel;
    for (let i = 0; i < 90 * 120; i++) { if (i % 90 === 0) { c.cabeceo = rnd() * 2 - 1; c.alabeo = rnd() * 2 - 1; c.guinada = rnd() * 2 - 1; c.potencia = rnd(); c.flaps = [0, 0.5, 1][Math.floor(rnd() * 3)]; c.tren = rnd() > 0.5; c.frenos = rnd() > 0.7; c.postcombustion = rnd() > 0.5; }
      tel = F.paso(e, c, DT, ent); pasos++; if (!finito(e) || ![tel.cargaG, tel.vIndicadaKmh, tel.alfaGrados, tel.betaGrados, tel.mach, tel.rpm, tel.potenciaReal, tel.danio].every(Number.isFinite) || e.pos[1] < 200 + av.alturaPanzaM - 0.01) { malos++; break; } if (tel.choque) break; } }
  chk(malos === 0, `mandos aleatorios bruscos (${pasos} pasos, 5 aviones, con y sin asistencia): ${malos} casos con NaN o bajo el suelo`); }

/* =================== (3) SUELO Y CHOQUES =================== */
console.log('\n(3) SUELO, AGUA Y CHOQUES');
function aproximacion(id, o = {}) {
  const av = F.AVIONES[id], hs = o.hSuelo || 0, ent = entPlano(hs, !!o.agua, 0), vRef = 1.3 * Math.sqrt(2 * av.masaKg * 9.80665 / (F.atmosfera(hs).rho * av.superficieAlarM2 * (av.flaps ? av.clMaxFlaps : av.clMax)));
  const e = F.crearEstado(id, { pos: [0, hs + 60, 0], rumboRad: 0.5, velocidad: vRef * 1.1, potencia: 0.3 }), c = ctl0(); c.flaps = av.flaps ? 1 : 0; c.tren = !o.trenArriba; c.potencia = 0.3;
  let tel, fase = 'aprox', t = 0, vvT = 0, vT = 0, tT = 0, tPar = 0, d0 = null, dFren = 0, dDesp = 0, tDesp = null, hMax = 0; const vs0 = o.vsObj != null ? o.vsObj : -2;
  for (let i = 0; i < 400 * 120; i++) { const vvPrev = tel ? tel.vVerticalMs : 0, vPrev = tel ? tel.vAireMs : 0; tel = F.paso(e, c, DT, ent); t += DT;
    if (!finito(e)) return { err: 'NaN' }; if (e.pos[1] - hs < av.alturaPanzaM - 0.01) return { err: 'bajo el suelo' }; if (tel.choque) return { choque: tel.choque, fase };
    if (fase === 'aprox') { const h = tel.alturaSobreSueloM, vsObj = o.sinFlare ? vs0 : (h > 6 ? vs0 : Math.min(-0.5, vs0 * (0.25 + 0.75 * h / 6)));
      c.cabeceo = lim(3.5 * (vsObj - tel.vVerticalMs) / Math.max(20, tel.vAireMs), -0.5, 0.6); c.potencia = lim(0.3 + 0.08 * (vRef - tel.vAireMs), 0, 1); if (h < 2 && !o.sinFlare && av.tipoMotor === 'helice') c.potencia = 0;
      if (tel.enSuelo) { fase = 'rodaje'; vvT = vvPrev; vT = vPrev; tT = t; d0 = [e.pos[0], e.pos[2]]; c.potencia = 0; c.cabeceo = 0; c.frenos = true; }
    } else if (fase === 'rodaje') { if (tel.vAireMs < 0.05) { fase = 'despegue'; tPar = t; dFren = Math.hypot(e.pos[0] - d0[0], e.pos[2] - d0[1]); c.frenos = false; c.potencia = 1; c.postcombustion = !!av.postcombustion; c.flaps = av.flaps ? 0.5 : 0; d0 = [e.pos[0], e.pos[2]]; }
    } else { c.cabeceo = tel.enSuelo ? (tel.vIndicadaKmh > 1.1 * av.vPerdidaKmh ? 0.6 : 0) : lim(0.1 * (Math.min(3, av.ascensoMs * 0.6) - tel.vVerticalMs), -0.3, 0.5);
      if (!tel.enSuelo && tDesp === null) { tDesp = t; dDesp = Math.hypot(e.pos[0] - d0[0], e.pos[2] - d0[1]); } if (!tel.enSuelo) hMax = Math.max(hMax, tel.alturaSobreSueloM);
      if (hMax > 30) return { ok: true, vvT, vT: vT * 3.6, dFren, dDesp }; if (t - tPar > 150) return { err: 'no despega' }; } }
  return { err: 'tiempo agotado en ' + fase };
}
function picado(id, agua) { const av = F.AVIONES[id], ent = entPlano(0, agua, 0), e = F.crearEstado(id, { pos: [0, 400, 0], rumboRad: 0, velocidad: av.vCruceroKmh / 3.6, potencia: 0.75 }), c = ctl0(); c.cabeceo = -0.5; let tel;
  for (let i = 0; i < 60 * 120; i++) { tel = F.paso(e, c, DT, ent); if (tel.choque) { const p = e.pos.slice(); F.paso(e, c, DT, ent); F.paso(e, c, DT, ent); return { choque: tel.choque, y: e.pos[1], quieto: p.every((v, k) => v === e.pos[k]) }; } } return {}; }
function ladera(id) { const av = F.AVIONES[id], ent = { alturaSuelo: (x, z) => Math.max(0, (-z - 2000) * 0.8), esAgua: () => false, viento: [0, 0, 0], turbulencia: 0 }, e = F.crearEstado(id, { pos: [0, 300, 0], rumboRad: 0, velocidad: av.vCruceroKmh / 3.6, potencia: 0.75 }), c = ctl0(); let tel;
  for (let i = 0; i < 120 * 120; i++) { tel = F.paso(e, c, DT, ent); if (tel.choque) return { choque: tel.choque, sobre: e.pos[1] - ent.alturaSuelo(e.pos[0], e.pos[2]) }; } return {}; }
for (const id in F.AVIONES) { const av = F.AVIONES[id];
  for (const hs of [0, 2000]) { const a = aproximacion(id, { hSuelo: hs }); chk(a.ok, `${id.padEnd(9)} toma suave en tierra a ${hs} m: ` + (a.ok ? `toca a ${a.vT.toFixed(0)} km/h y ${a.vvT.toFixed(1)} m/s, frena en ${a.dFren.toFixed(0)} m, vuelve a despegar en ${a.dDesp.toFixed(0)} m` : JSON.stringify(a))); }
  const d = aproximacion(id, { vsObj: -7, sinFlare: true }); chk(d.choque && /Toma demasiado dura|Impacto/.test(d.choque), `${id.padEnd(9)} toma dura a 7 m/s → "${d.choque}"`);
  const w = aproximacion(id, { agua: true }); chk(w.choque === 'Amerizaje: este avión no flota', `${id.padEnd(9)} amerizaje suave → "${w.choque}"`);
  if (av.trenRetractil) { const g = aproximacion(id, { trenArriba: true }); chk(g.choque === 'Aterrizaje con tren arriba', `${id.padEnd(9)} toma con el tren arriba → "${g.choque}"`); }
  const p = picado(id, false); chk(/^Impacto contra el terreno a \d+ km\/h$/.test(p.choque || '') && p.y >= 0 && p.quieto, `${id.padEnd(9)} picado contra el suelo → "${p.choque}" (queda a ${p.y.toFixed(1)} m, estado congelado)`);
  const p2 = picado(id, true); chk(/^Impacto contra el agua a \d+ km\/h$/.test(p2.choque || ''), `${id.padEnd(9)} picado contra el agua → "${p2.choque}"`);
  const l = ladera(id); chk(l.choque && l.sobre >= 0, `${id.padEnd(9)} vuelo nivelado contra una ladera → "${l.choque}"`);
}

/* =================== (4) COSTO POR PASO =================== */
console.log('\n(4) COSTO POR PASO (esta máquina)');
{ const ent = { alturaSuelo: (x, z) => 100 + 50 * Math.sin(x * 0.001) * Math.cos(z * 0.001), esAgua: () => false, viento: [3, 0, -2], turbulencia: 0.3 }; let peor = 0;
  for (const id in F.AVIONES) { const av = F.AVIONES[id], nuevo = () => F.crearEstado(id, { pos: [0, 2500, 0], rumboRad: 1, velocidad: av.vCruceroKmh / 3.6, potencia: 0.75 }); let e = nuevo(); const c = ctl0(); c.tren = !av.trenRetractil;
    for (let i = 0; i < 300000; i++) { c.cabeceo = 0.1 * Math.sin(i * 0.001); c.alabeo = 0.3 * Math.sin(i * 0.0007); if (F.paso(e, c, DT, ent).choque) e = nuevo(); }
    e = nuevo(); const N = 1500000, t0 = process.hrtime.bigint(); for (let i = 0; i < N; i++) { c.cabeceo = 0.1 * Math.sin(i * 0.001); c.alabeo = 0.3 * Math.sin(i * 0.0007); if (F.paso(e, c, DT, ent).choque) e = nuevo(); }
    const ns = Number(process.hrtime.bigint() - t0) / N; peor = Math.max(peor, ns); console.log(`        ${id.padEnd(9)} ${ns.toFixed(0)} ns/paso → ${(ns * 120 / 1e6).toFixed(3)} ms de CPU por segundo de juego a 120 Hz`); }
  // Presupuesto: aun suponiendo una Raspberry Pi 4 diez veces más lenta que esta máquina, 16 pasos por cuadro (el máximo del juego) deben costar < 1 ms
  chk(peor * 10 * 16 / 1e6 < 1, `peor caso ${peor.toFixed(0)} ns/paso; con un factor ×10 de margen para la Pi 4, 16 pasos/cuadro = ${(peor * 10 * 16 / 1e6).toFixed(2)} ms (< 1 ms de un cuadro de 16.7 ms)`);
  // telemetría reutilizable y forma de la API
  const e = F.crearEstado('zero', { pos: [0, 2000, 0], rumboRad: Math.PI / 2, velocidad: 90, potencia: 0.75 }), t1 = F.paso(e, ctl0(), DT, ent), t2 = F.paso(e, ctl0(), DT, ent);
  const campos = ['vAireMs', 'vIndicadaKmh', 'altitudM', 'alturaSobreSueloM', 'vVerticalMs', 'alfaGrados', 'betaGrados', 'cargaG', 'mach', 'potenciaReal', 'rpm', 'perdida', 'avisoPerdida', 'sobrevelocidad', 'sobrecarga', 'enSuelo', 'choque', 'danio', 'avisos'];
  const e2 = F.crearEstado('zero', { pos: [0, 2000, 0], rumboRad: Math.PI / 2, velocidad: 90 });
  chk(t1 === t2 && campos.every(k => k in t1) && Array.isArray(t1.avisos) && e2.vel[0] > 89 && Math.abs(e2.vel[2]) < 1e-6 && e2.q.length === 4, 'API: telemetría reutilizada con todos los campos; rumbo π/2 = este (+X)');
  const ids = ['triplano', 'stuka', 'zero', 'f5', 'avioneta'], cav = ['id', 'nombre', 'inspiradoEn', 'descripcion', 'tipoMotor', 'motorTexto', 'masaKg', 'envergaduraM', 'superficieAlarM2', 'vPerdidaKmh', 'vCruceroKmh', 'vMaxKmh', 'vNeKmh', 'techoM', 'limitesG', 'trenRetractil', 'postcombustion', 'flaps', 'fuentes'];
  chk(ids.every(i => F.AVIONES[i] && cav.every(k => F.AVIONES[i][k] != null)) && Object.keys(F.AVIONES).length === 5 && F.FUENTES.length > 5 && F.NOTAS.length > 5, 'API: AVIONES (5 claves y campos obligatorios), FUENTES y NOTAS');
  const a0 = F.atmosfera(0), a11 = F.atmosfera(11000), a15 = F.atmosfera(15000);
  chk(Math.abs(a0.rho - 1.225) < 1e-3 && Math.abs(a0.a - 340.29) < 0.1 && Math.abs(a11.T - 216.65) < 0.01 && Math.abs(a11.p - 22632) < 15 && Math.abs(a11.rho - 0.3639) < 5e-4 && Math.abs(a15.rho - 0.1937) < 5e-4, `atmósfera ISA: ρ0 ${a0.rho.toFixed(4)}, a0 ${a0.a.toFixed(1)} m/s, 11 km: ${a11.T.toFixed(2)} K, ${a11.p.toFixed(0)} Pa, ρ ${a11.rho.toFixed(4)}; 15 km: ρ ${a15.rho.toFixed(4)}`);
}
console.log(`\nRESULTADO: ${total - fallos}/${total} comprobaciones correctas` + (fallos ? `  —  ${fallos} FALLAS` : '  —  TODO CORRECTO'));
process.exit(fallos ? 1 : 0);
