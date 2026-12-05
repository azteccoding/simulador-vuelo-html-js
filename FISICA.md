# FISICA.md — Modelo de física de vuelo

Documento del motor `fisica.js` (objeto global `window.FisicaVuelo`, versión 1.0).
Explica qué ecuaciones se usan, qué se supuso, de dónde sale cada dato de cada avión y
qué tan cerca queda la simulación de las cifras publicadas.

El objetivo es un "arcade realista": las fuerzas y las prestaciones salen de ecuaciones
de la mecánica de vuelo y de datos públicos; lo que no se publica (derivadas de estabilidad,
rendimiento de hélice, etc.) se **estimó** con métodos de libro de texto y se **calibró**
para igualar velocidad máxima, pérdida, ascenso y techo. Todo lo estimado está marcado
como *(estimación)*.

---

## 1. Convenciones

| Elemento | Convención |
|---|---|
| Mundo | +Y arriba, −Z norte, +X este. `pos[1]` es la altitud sobre el nivel del mar en metros |
| Cuerpo | adelante −Z, arriba +Y, derecha +X (la de three.js) |
| Actitud | `estado.q` = cuaternión cuerpo→mundo `[x, y, z, w]` |
| Rumbo | 0 = norte (−Z), π/2 = este (+X) |
| Mandos | `cabeceo` + = morro arriba, `alabeo` + = a la derecha, `guinada` + = morro a la derecha, todos en −1..1 |
| Unidades | SI en el estado (m, m/s, rad, kg, N); la telemetría indica la unidad en el nombre del campo |
| Paso | pensado para `dt = 1/120 s`; si `dt > 1/80 s` el motor lo divide en subpasos de ≤ 1/120 s (tope 0.25 s) |

`paso()` no reserva memoria: reutiliza el objeto de telemetría (`estado.tel`) y su arreglo `avisos`.
`entorno.alturaSuelo` y `entorno.esAgua` son funciones `(x, z)`; también se aceptan un número fijo y un booleano.

---

## 2. Atmósfera estándar (ISA)

Modelo OACI Doc 7488 / U.S. Standard Atmosphere 1976, con altitud geopotencial:

- Troposfera (0–11 km): `T = 288.15 − 0.0065·h`, `p = 101325·(T/288.15)^5.2559`
- Estratosfera baja (11–20 km): `T = 216.65 K`, `p = 22632·exp(−(h − 11000)/6341.6)`
- 20–32 km: `T = 216.65 + 0.001·(h − 20000)`, `p = 5474.9·(T/216.65)^−34.163`
- `ρ = p/(R·T)` con `R = 287.053 J/(kg·K)`; velocidad del sonido `a = √(1.4·R·T)`

Comprobado: ρ₀ = 1.2250 kg/m³, a₀ = 340.3 m/s; a 11 km, 216.65 K, 22 632 Pa y 0.3639 kg/m³.

La **velocidad indicada** que entrega la telemetría es la equivalente: `V·√(ρ/ρ₀)`.
No se modelan errores de instrumento ni de compresibilidad del anemómetro.

---

## 3. Fuerzas aerodinámicas

Presión dinámica `q = ½·ρ·V²`. Ángulo de ataque `α = atan2(−v_y, −v_z)` y resbalamiento
`sin β = v_x/V`, con la velocidad respecto al aire expresada en ejes cuerpo.

### 3.1 Sustentación

Tramo lineal con la pendiente de **Helmbold** corregida por compresibilidad (Prandtl-Glauert):

```
CLα = 2π·AR / (2 + √(4 + AR²·(1 − M²)))          (M limitado a 0.9)
CL_lineal = CLα·(α − α0)
```

Por encima de Mach 0.9 la pendiente se reduce linealmente hasta un 45 % menos en Mach 1.6
(aproxima la tendencia supersónica 4/√(M²−1)) *(estimación)*.

Pérdida: mezcla sigmoide entre el tramo lineal y la placa plana (Beard y McLain):

```
CL = (1 − σ)·CLα·(α − α0) + σ·0.85·sin 2α
σ  = sigmoide(m·(α − α_p)) + sigmoide(m·(α_n − α))     (recortada para valer 0 lejos de la pérdida)
```

`m` fija lo brusca que es la pérdida (18 en el F-5, 34 en el Zero). El ángulo `α_p` **no se
escribe a mano**: al cargar se resuelve por bisección para que el máximo de la curva sea
exactamente el `CLmáx` de cada avión, limpio y con flaps. Los flaps desplazan `α0` y suben `CLmáx`.

Las velocidades de pérdida salen entonces de `Vs = √(2·W / (ρ·S·CLmáx))`.

### 3.2 Dos semialas (pérdida asimétrica y barrena suave)

El ala se evalúa en dos franjas, una por semiala, situadas a `y = 0.22·b`. Cada franja ve su
propio ángulo de ataque (`α ± p·y/V`) y su propia velocidad (`V ∓ r·y`). De ahí salen sin
más fórmulas el amortiguamiento de alabeo, el alabeo por guiñada y, pasada la pérdida, la
**autorrotación**: la semiala que baja pierde sustentación y el avión tiende a seguir girando.
Para que la barrena sea suave y recuperable, ese par se atenúa (×0.35 sin asistencia, ×0.15
con ella) y se añade un par de guiñada hacia la semiala más desprendida *(estimación)*.

### 3.3 Resistencia

```
CD = CD0 + ΔCD_flaps + ΔCD_tren + ΔCD_frenos + CD_onda(M) + 0.6·sin²β
     + (1 − σ)·K·CL² + σ·1.8·sin²α              con K = 1/(π·e·AR)
```

- Polar parabólica clásica (Anderson; NASA Glenn, *Modern Drag Equation*).
- Pasada la pérdida la resistencia tiende a la de una placa plana.
- **Efecto suelo**: K se multiplica por `(16h/b)² / (1 + (16h/b)²)` (McCormick) a menos de una envergadura de altura.
- **Resistencia de onda** (solo relevante en el F-5): subida suave entre `M_crit` y `M_crit + 0.18`
  y descenso lento después; además K crece con el Mach supersónico *(forma estimada, calibrada
  con Mach 0.98 sin postcombustión y Mach 1.63 con ella)*.
- Hélice en molinete: resistencia extra solo cerca del ralentí.
- Los flaps "ceden" si se supera 1.8 veces la velocidad de pérdida limpia: simula el límite de
  velocidad con flaps sin romper nada *(estimación)*.

### 3.4 Fuerza lateral

`CY = CYβ·sin β`, con `CYβ` de −0.31 a −0.6 *(estimación)*.

---

## 4. Propulsión

### 4.1 Motor de pistón y hélice

Potencia disponible: `P = P0·f(h)·mando`.

- Sin compresor (triplano, avioneta): ley de **Gagg y Farrar**, `f = 1.132·σ − 0.132`, con `σ = ρ/ρ₀`.
- Con compresor (Stuka, Zero): la potencia se mantiene (o varía linealmente) hasta la altitud
  crítica y, por encima, cae con la misma ley referida a la densidad en esa altitud.
  En el Zero se usó 0.25 en lugar de 0.132 para acercar el techo *(estimación)*.

Empuje: mezcla entre el empuje estático y el límite de potencia `η·P/V`:

```
T = η·P / ∛(V³ + Vs³)        con Vs = η·P/T0   y   T0 ∝ ∛(ρ·P²)   (teoría del disco actuador)
```

`η` (rendimiento de hélice en crucero) y `T0` (empuje estático) son *estimaciones* calibradas
con la velocidad máxima y el ascenso publicados. No se modelan el paso de la hélice, el par
motor ni el factor P; solo un par giroscópico de la hélice, apreciable en el triplano (motor
rotativo) y pequeño en los demás.

### 4.2 Turborreactor con postcombustión (F-5)

Forma de Mattingly, Heiser y Pratt, con las condiciones de remanso

```
δ0 = (p/p0)·(1 + 0.2·M²)^3.5        θ0 = (T/T0)·(1 + 0.2·M²)
T_seco = T_seco,0 · δ0 · (1 − 0.16·√M)                    (menos un término extra si θ0 > 1.06)
T_PC   = T_PC,0   · δ0 · (1 − 0.3·(θ0 − 1) − 0.1·√M)       (ídem)
```

- Ralentí = 4 % del empuje en seco.
- **Inercia del compresor**: el empuje sigue al mando con una constante de tiempo de 1.4 s,
  hasta 2.2 veces más lenta partiendo de ralentí.
- La postcombustión enciende con el motor por encima del 90 % y **fuerza gases a fondo**.
- Empujes al nivel del mar: 2 × 15.57 kN en seco y 2 × 22.24 kN con postcombustión (J85-GE-21).

---

## 5. Momentos, inercias e integración

Momentos con derivadas de estabilidad clásicas (Etkin y Reid):

```
Cabeceo : Cm = Cmα·(α − α_comp) + Cmq·q·c/2V + Cm_mando·δe   (+ morro abajo en la pérdida y bataneo)
Alabeo  : Cl = [dos semialas] + Clβ·β + Cl_mando·δa + Clp,extra·p·b/2V
Guiñada : Cn = Cnβ·β + Cnr·r·b/2V + Cn_mando·δr − guiñada adversa·δa·CL
```

- La eficacia de los mandos es proporcional a `q`: a baja velocidad el avión responde poco.
- **Fuerza de palanca**: el recorrido útil del timón de profundidad se reduce como
  `1/(1 + q/q_ref)`, así un tirón a fondo a alta velocidad no da 15 G instantáneos.
- **Alerones que se endurecen**: `1/(1 + (q/q_ref)²)`, muy marcado en el Zero (hecho histórico
  conocido), moderado en el Stuka.
- La potencia de alerones se dimensiona con el criterio `pb/2V` de Gilruth (NACA R-715):
  0.065 (Stuka) a 0.10 (triplano, Zero).
- El soplado de la hélice aumenta la eficacia de la cola a baja velocidad.
- Inercias con los radios de giro adimensionales de Raymer (tabla 16.1) *(estimación)*.
- Ecuaciones de Euler del sólido rígido con acoplamiento inercial, cuaternión normalizado
  en cada paso e integración de Euler semiimplícita (primero velocidades, luego posición).

Todas las derivadas de estabilidad son *estimaciones* de orden de magnitud típico; las de la
avioneta parten de los valores clásicos del Cessna 172 que se citan en los libros de dinámica de vuelo.

---

## 6. Asistencia de vuelo (pensada para mando de Xbox)

Con `controles.asistencia = true`:

1. **Compensación automática**: con el mando suelto mantiene la trayectoria (factor de carga
   `n = cos γ / cos μ`, hasta 60° de alabeo), con anticipación al cambiar la velocidad.
   No hay piloto automático de altitud: la trayectoria se conserva, no se corrige.
2. **Protección de velocidad**: con el mando suelto no deja caer la velocidad por debajo de
   unas 1.25 veces la de pérdida.
3. **Límite suave de ángulo de ataque y de G**: el mando pide un ángulo de ataque, acotado
   por la pérdida y por el 86 % del límite de G.
4. **Coordinación del timón** (anula el resbalamiento) y más amortiguamiento en los tres ejes.
5. **Nivelación de alas** al soltar el mando lateral.

La asistencia **no impide la pérdida**: por debajo de 1.3 veces la velocidad de pérdida el
límite de ángulo de ataque se relaja y con el mando atrás el avión entra en pérdida igualmente.

Sin asistencia el avión vuela con su estabilidad natural: hay que compensar, coordinar con el
timón y se puede provocar una barrena.

---

## 7. Suelo, agua y choques

Un solo punto de contacto: las ruedas (o la panza con el tren arriba) bajo el centro del avión.
El avión nunca queda por debajo del terreno.

| Situación al tocar | Resultado |
|---|---|
| Agua | `choque`: "Amerizaje: este avión no flota" o "Impacto contra el agua a N km/h" |
| Cierre contra el terreno mayor de 2.2 veces el descenso admisible, o morro casi vertical | "Impacto contra el terreno a N km/h" |
| Pendiente mayor de unos 20° | "Impacto contra una ladera a N km/h" |
| Tren arriba | "Aterrizaje con tren arriba" |
| Descenso mayor que el admisible (3.2 a 4.5 m/s según el avión) | "Toma demasiado dura: X m/s de descenso" |
| Alabeo mayor de 15° | "Tocó tierra con un ala: demasiado alabeo" |
| Morro más de 6° abajo | "Impacto de morro contra el suelo" |
| Deriva lateral mayor de 12 m/s | "El tren cedió por deriva lateral" |
| Nada de lo anterior | **rueda**: `enSuelo = true` |

Rodaje: modelo cinemático con fuerzas longitudinales (empuje, resistencia, pendiente, fricción
de rodadura 0.03–0.05 y frenos 0.25–0.35). El timón dirige, la cola sube al ganar velocidad y
el avión **vuelve a despegar** cuando la sustentación iguala al peso. No hay rebote ni
amortiguadores. Los límites de toma son *estimaciones*.

`controles.frenos` frena las ruedas en tierra; en vuelo saca los frenos de picado (Stuka) o
el aerofreno (F-5), y no hace nada en los otros tres.

---

## 8. Límites estructurales

- `sobrecarga` si se excede el límite de G; `sobrevelocidad` si se excede la VNE (o el Mach límite del F-5).
- El daño (`danio`, 0..1) solo se acumula con **más del 10 % de exceso** y de forma proporcional
  al exceso y al tiempo. Un pico breve no rompe nada.
- Con `danio = 1`: `choque` = "Estructura rota por exceso de G" o "... de velocidad".

Ejemplos medidos: la avioneta en picado de 45° a fondo avisa a los 8 s y se rompe a los 16 s;
el F-5 sin asistencia con el mando atrás a fondo a 1 100 km/h llega a 12 G y se rompe en 2 s;
con asistencia, ningún tirón a fondo causa daño.

---

## 9. Turbulencia

Opcional (`entorno.turbulencia`, 0..1): ruido pseudoaleatorio barato filtrado en primer orden
(tipo Dryden simplificado), con desviación de `2.2 m/s × turbulencia`, escala de 280 m y una
ráfaga de alabeo. `entorno.viento` es un vector constante en m/s.

---

## 10. Aviones: datos y fuentes

### Sobre el "Cessna 222"

**No existe ningún modelo Cessna 222.** La avioneta del juego se llama "Avioneta Halcón 222"
y se modela con los datos del **Cessna 172S Skyhawk SP** (ala alta, 180 hp), el monomotor de
escuela más común; el 182T es su hermano mayor y de configuración idéntica. Sus velocidades
de pérdida publicadas (48 y 40 nudos) son **indicadas**, con un error de anemómetro grande a
baja velocidad; las calibradas del manual rondan 53 y 48 nudos *(dato citado de memoria, no
verificado en línea)*. La simulación usa `CLmáx` 1.60 limpio y 2.10 con flaps, que dan 96 y
84 km/h reales, entre ambas referencias.

Los nombres de los aviones son de fantasía ("tipo ...") porque el modelo es una aproximación,
no una réplica certificada.

### Datos publicados usados

| | Triplano Rojo | Halcón de Picado | Sol Naciente | Tigre Azteca | Avioneta Halcón 222 |
|---|---|---|---|---|---|
| Tipo | Fokker Dr.I (1917) | Junkers Ju 87 B (1938) | Mitsubishi A6M2 mod. 21 (1940) | Northrop F-5E Tiger II (1972) | Cessna 172S |
| Masa simulada (kg) | 586 (máx.) | 4 250 (cargado) | 2 410 (carga alar 107.4 kg/m²) | 6 055 (peso de combate, 13 350 lb) | 1 157 (2 550 lb) |
| Envergadura (m) | 7.19 | 13.80 | 12.0 | 8.13 | 11.0 |
| Superficie alar (m²) | 18.7 | 31.9 | 22.44 | 17.3 | 16.2 (174 ft²) |
| Motor | Oberursel Ur.II, 110 hp | Jumo 211 Da, 1 200 hp | Sakae 12, 940 hp (950 hp a 4 200 m) | 2 × J85-GE-21, 3 500/5 000 lbf | Lycoming IO-360-L2A, 180 hp |
| V máx. (km/h) | 180 a 2 600 m | 380–390 a unos 4 100 m (se usó 385) | 533 a 4 550 m | Mach 1.63 a 11 000 m (1 741) | 233 (126 kt) al nivel del mar |
| Crucero (km/h) | 150 *(estimación)* | 300 *(estimación)* | 333 | 900 *(estimación)* | 230 (124 kt) |
| Pérdida (km/h) | 72 | 112 con flaps, 134 limpio *(estimación)* | 105 con flaps, 121 limpio *(estimación; publicado "por debajo de 110")* | 246 con flaps, 277 limpio *(estimación)* | 84 con flaps, 96 limpio (ver nota) |
| VNE (km/h) | 270 *(estimación)* | 600 | 600 | 1 300 indicados y Mach 1.72 *(estimación)* | 302 (163 KIAS) |
| Ascenso (m/s) | 5.7 | 6.5 *(de 12 min a 4 000 m)* | 15.7 | 175 | 3.7 (730 ft/min) |
| Techo (m) | 6 100 | 8 000 | 10 000 | 15 800 | 4 267 (14 000 ft) |
| Límites de G | −2.5 / +5 *(estimación)* | −3 / +6 (recuperación a 6 g) | −3 / +7 *(estimación)* | −3 / +7.33 *(estimación)* | −1.52 / +3.8 (categoría normal) |
| Tren | fijo | fijo | retráctil | retráctil | fijo |
| Flaps | no | sí, y frenos de picado | sí | sí, y aerofreno | sí |

Fuentes por avión (las mismas que lista `AVIONES[id].fuentes`):

- **Fokker Dr.I**: [National Museum of the U.S. Air Force](https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/Display/Article/197402/fokker-dr-i/) (motor, pesos, envergadura, techo); [Wikipedia (en)](https://en.wikipedia.org/wiki/Fokker_DR1) (superficie, pérdida, ascenso, CD0 = 0.0323, L/D = 8); [Loftin, NASA SP-468](https://ntrs.nasa.gov/citations/19850023776) (origen de CD0 y L/D).
- **Ju 87 B**: [Warbirds Resource Group](https://warbirdsresourcegroup.org/LRG/luftwaffe_junkers_ju87_specifications_ju87b.html) (motor, pesos, 390 km/h, techo); [Airpages](https://airpages.ru/eng/lw/ju87b2.shtml) (380 km/h a 4 090 m, 12 min a 4 000 m); [The Hugo Junkers Homepage](https://www.oocities.org/hjunkers/ju_ju87_a1.htm) (envergadura y superficie); [Wikipedia (en)](https://en.wikipedia.org/wiki/Stuka) (picado a 500–600 km/h con frenos, recuperación a 6 g).
- **A6M2**: [Wikipedia (en)](https://en.wikipedia.org/wiki/Mitsubishi_A6M_Zero) (especificaciones del modelo 21); [Pearl Harbor History Associates](https://www.ibiblio.org/phha/ZERO.html) (pesos, ala, motor).
- **F-5E**: [Aerospaceweb.org](https://aerospaceweb.org/aircraft/fighter/f5) (dimensiones, Mach 1.64, 34 500 ft/min, techo); [FAS](https://man.fas.org/dod-101/sys/ac/f-5.htm) (pesos, crucero máximo sin postcombustión Mach 0.98); [Wikiwand / Wikipedia (en)](https://wikiwand.com/en/Northrop_F-5) (CD0 = 0.0200, L/D = 10, alargamiento); [Wikipedia (en), F-5E](https://en.wikipedia.org/wiki/F-5E) (la Fuerza Aérea Mexicana recibió 10 F-5E y 2 F-5F en 1982); [Wikipedia (en), J85](https://en.wikipedia.org/wiki/General_Electric_J85); [Warbirds Resource Group](https://vietnam.warbirdsresourcegroup.org/f5freedomfighter-f5especs.html).
- **Cessna 172S**: [AOPA, ficha del avión](https://www.aopa.org/go-fly/aircraft-and-ownership/aircraft-fact-sheets/cessna-172); [manual de operación (POH), prestaciones](https://www.manualslib.com/manual/1253878/Cessna-172s.html?page=5); [Wikipedia (en)](https://en.wikipedia.org/wiki/Cessna_172) (alargamiento 7.32, perfil NACA 2412 modificado).

### Coeficientes calibrados (todos *estimación* salvo donde se indica)

| | Triplano | Stuka | Zero | F-5 | Avioneta |
|---|---|---|---|---|---|
| Alargamiento AR | 4.04 (publ.) | 5.97 | 6.4 (publ.) | 3.82 | 7.32 (publ.) |
| Oswald e | 0.65 | 0.78 | 0.80 | 0.66 | 0.75 |
| CD0 | 0.0323 (publ.) | 0.0311 | 0.0188 | 0.0200 (publ.) | 0.0321 |
| L/D máx. resultante | 8.0 (publ. 8) | 10.8 | 14.6 | 10.0 (publ. 10) | 11.6 |
| CLmáx limpio / flaps | 1.255 | 1.55 / 2.20 | 1.50 / 2.00 | 0.95 / 1.20 | 1.60 / 2.10 |
| Rendimiento de hélice η | 0.74 | 0.82 | 0.85 | — | 0.80 |
| Empuje estático (N) | 2 770 | 9 970 | 9 420 | 31 140 / 44 480 (publ.) | 2 450 |
| Altitud crítica (m) | 0 | 4 100 | 4 200 (publ.) | — | 0 |
| Cmα / Cmq | −0.38 / −8 | −0.75 / −13 | −0.55 / −11 | −0.45 / −9 | −0.89 / −12.4 |
| Cnβ / Cnr | 0.045 / −0.10 | 0.085 / −0.14 | 0.075 / −0.12 | 0.12 / −0.28 | 0.065 / −0.099 |
| pb/2V a fondo | 0.10 | 0.065 | 0.10 | 0.09 | 0.075 |

---

## 11. Publicado frente a simulado

Medido **volando la simulación** con un piloto automático de prueba (no con fórmulas aparte).
La pérdida es la de configuración de aterrizaje, a 1 G, en velocidad equivalente.

| Avión | V máx. publ. | V máx. sim. | Pérdida ref. | Pérdida sim. | Ascenso publ. | Ascenso sim. | Techo publ. | Techo sim. |
|---|---|---|---|---|---|---|---|---|
| Triplano Rojo | 180 km/h a 2 600 m | 178 (−0.9 %) | 72 km/h | 72 | 5.7 m/s | 5.6 | 6 100 m | 5 557 (−8.9 %) |
| Halcón de Picado | 385 km/h a 4 100 m | 385 (+0.1 %) | 112 km/h *(est.)* | 112 | 6.5 m/s | 6.6 | 8 000 m | 7 778 (−2.8 %) |
| Sol Naciente | 533 km/h a 4 550 m | 532 (−0.1 %) | 105 km/h *(est.)* | 105 | 15.7 m/s | 15.4 | 10 000 m | 11 239 (+12.4 %) |
| Tigre Azteca | 1 741 km/h, Mach 1.63, a 11 000 m | 1 717, Mach 1.62 (−1.4 %) | 246 km/h *(est.)* | 244 | 175 m/s | 164 (−6.3 %) | 15 800 m | 16 652 (+5.4 %) |
| Avioneta Halcón 222 | 233 km/h al nivel del mar | 233 (+0.1 %) | 84 km/h | 84 | 3.7 m/s | 3.6 | 4 267 m | 4 659 (+9.2 %) |

Otras comprobaciones:

| Dato | Publicado | Simulado |
|---|---|---|
| Stuka, subida a 4 000 m | 12 min | 11.2 min |
| Zero, subida a 6 000 m | 7 min 27 s | 6.8 min |
| F-5 sin postcombustión a 11 000 m | Mach 0.98 | Mach 0.99 |
| Stuka, picado a 80° con frenos | 500–600 km/h | 519 km/h indicados, sin daño |
| Stuka, picado a 80° sin frenos | — | 771 km/h indicados, con daño estructural |
| Triplano al nivel del mar | 166 km/h (museo de la USAF, sin altitud indicada) | 188 km/h |

Desviaciones conocidas y aceptadas: el techo es lo que peor ajusta (−9 % a +12 %), porque
depende de la caída de potencia con la altitud, que es lo menos documentado; el ascenso
inicial del F-5 queda un 6 % corto.

---

## 12. Supuestos y limitaciones

- Avión como sólido rígido con masa constante: no se gasta combustible ni cambia el centro de gravedad.
- Sin par motor, factor P ni estela helicoidal; solo el par giroscópico de la hélice.
- Aerodinámica cuasiestacionaria con derivadas constantes; la barrena es deliberadamente suave.
- Un solo punto de contacto con el terreno, sin rebote ni amortiguadores; rodaje cinemático.
- Postcombustión = gases a fondo. Sin consumo, sin límite de tiempo.
- Atmósfera estándar sin humedad ni variación de temperatura; viento constante y turbulencia sintética.
- El F-5 usa el peso de combate (no el máximo al despegue), que es con el que se publican sus prestaciones.
- Los flaps y el tren tardan en moverse (unos 3 s y 2.5 s).
- Las estimaciones marcadas no deben tomarse como datos del avión real.

---

## 13. Verificación

Se verificó con un guion de Node que carga `fisica.js` con un `window` simulado y vuela cada
avión. Resultado de la última ejecución: **129 de 129 comprobaciones correctas**.

1. **Estabilidad**: 60 s a velocidad de crucero a 1 500 m y 2 000 m, mandos neutros, asistencia
   y turbulencia 0.3: variación de altitud de 0 a 16 m y alabeo menor de 1° en los cinco aviones.
   También sin asistencia, con el arranque del juego (2 700 m, 75 % de gases) y con `dt = 1/30 s`.
2. **Prestaciones**: tabla de la sección 11.
3. **Suelo y choques**: toma suave (rueda, frena y vuelve a despegar) a 0 y 2 000 m, toma dura,
   amerizaje, tren arriba, picado contra el suelo y contra el agua, y vuelo contra una ladera.
4. **Robustez**: más de 800 000 pasos con mandos aleatorios bruscos, con y sin asistencia:
   ningún valor no numérico ni avión bajo el suelo.
5. **Costo**: 0.6–0.7 µs por paso en un servidor de 2.1 GHz. Aun suponiendo la Raspberry Pi 4
   diez veces más lenta, 16 pasos por cuadro cuestan cerca de 0.1 ms de los 16.7 ms del cuadro.
   No se midió en una Pi 4 real.

---

## 14. Bibliografía general

Es la misma lista que expone `FisicaVuelo.FUENTES`.

- Anderson, J. D. — *Introduction to Flight*, McGraw-Hill. <https://www.mheducation.com/highered/product/Introduction-to-Flight-Anderson.html>
- Anderson, J. D. — *Aircraft Performance and Design*, McGraw-Hill, 1999. <https://search.library.uitm.edu.my/Record/wils-313183/Description>
- NASA Glenn Research Center — *Beginner's Guide to Aeronautics*. <https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/>
- NASA Glenn — *Modern Drag Equation*. <https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/modern-drag-equation>
- NASA Glenn — *Lift Equation*. <https://www.grc.nasa.gov/WWW/K-12/airplane/lifteq.html>
- NASA Glenn — *Earth Atmosphere Model* (unidades métricas). <https://www.grc.nasa.gov/WWW/K-12/airplane/atmosmet.html>
- NOAA/NASA/USAF — *U.S. Standard Atmosphere, 1976* (NASA-TM-X-74335). <https://ntrs.nasa.gov/citations/19770009539>
- OACI — *Manual de la atmósfera tipo de la OACI*, Doc 7488. <https://store.icao.int/en/manual-of-the-icao-standard-atmosphere-extended-to-80-kilometres-262500-feet-doc-7488>
- Raymer, D. P. — *Aircraft Design: A Conceptual Approach*, AIAA. <https://search.worldcat.org/title/1048659355>
- Etkin, B. y Reid, L. D. — *Dynamics of Flight: Stability and Control*, 3.ª ed., Wiley. <https://libcat.library.tamu.edu/Record/in00001677294>
- Stevens, B. L., Lewis, F. L. y Johnson, E. N. — *Aircraft Control and Simulation*, 3.ª ed., Wiley. <https://www.mathworks.com/academia/books/aircraft-control-and-simulation-lewis.html>
- Beard, R. W. y McLain, T. W. — *Small Unmanned Aircraft: Theory and Practice*, Princeton University Press, 2012. <https://www.mathworks.com/academia/books/small-unmanned-aircraft-beard.html>
- Gagg, R. F. y Farrar, E. V. — *Altitude Performance of Aircraft Engines Equipped with Gear-Driven Superchargers*, SAE 340096, 1934. <https://saemobilus.sae.org/papers/altitude-performance-aircraft-engines-equipped-gear-driven-superchargers-340096>
- Mattingly, J. D., Heiser, W. H. y Pratt, D. T. — *Aircraft Engine Design*, 2.ª ed., AIAA, 2002. <https://www.globalspec.com/reference/21931/203279/aircraft-engine-design-second-edition>
- Gilruth, R. R. y Turner, W. N. — *Lateral Control Required for Satisfactory Flying Qualities*, NACA Report 715, 1941. <https://ntrs.nasa.gov/citations/19930091834>
- Loftin, L. K. — *Quest for Performance: The Evolution of Modern Aircraft*, NASA SP-468, 1985. <https://ntrs.nasa.gov/citations/19850023776>
- McCormick, B. W. — *Aerodynamics, Aeronautics, and Flight Mechanics*, Wiley (fórmula del efecto suelo; citado de memoria, sin enlace verificado).
