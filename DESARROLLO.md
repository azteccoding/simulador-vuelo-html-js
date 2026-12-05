# Cielos de México: guía de desarrollo

Este documento es para quien retome el juego después, sea una persona, otro chat u otro proyecto. Explica cómo está hecho, cómo se trabaja con Jorge, qué funcionó, qué falló y por qué, y da recetas paso a paso. Léelo completo antes de tocar el código. Lo que falta o se simplificó está en `PENDIENTES.md`; la física, en `FISICA.md`.

---

## 1. Qué es

Simulador de vuelo web, con interfaz en español y pensado para jugarse en PC con control de Xbox (también funciona con teclado). Usa three.js r128 sin compilación: todo es estático y se abre `index.html` o se sube la carpeta a Netlify Drop. Tiene tres escenarios a escala real y cinco aviones.

| Escenario | Clave en `ESC` | Lo importante (decisión de Jorge) |
|---|---|---|
| Guanajuato capital | `guanajuato` | **La ciudad.** Es el "mapa estrella" y debe ser el más impresionante. |
| Puerto de Veracruz | `veracruz` | **El mar y la ciudad vista desde la costa.** La ciudad puede estar incompleta. |
| Baja California Sur | `baja` | **Cruzar la península por carretera, de mar a mar.** |

Los cinco aviones son el triplano, el Stuka, el Zero, el F-5 y la avioneta (Halcón 222, inspirada en la Cessna 172/182; la "Cessna 222" no existe).

---

## 2. Archivos

```
simulador-vuelo/
  index.html      ~450 KB. TODO el juego en un <script> grande (escenarios, modelos, cabina, HUD, tutorial, audio, control)
  fisica.js       motor de vuelo de 6 grados de libertad (ver FISICA.md); pruebas en pruebas/prueba_fisica.js
  arte.js         ~32 MB. window.ARTE = {clave: dataURL} + window.ARTE_INFO {promedio, medidores, aspecto, presa}. NO CRECERLO
  arte2.js        ~5.5 MB. Arte nuevo: Object.assign(window.ARTE,{...}); Object.assign(window.ARTE_INFO.aspecto,{...})
  terreno/<id>.js       relieve: TERRENO.<id> = {n, size, datos(base64 Int16 en medios metros)}
  terreno/<id>-sat.js   foto satelital del escenario (Sentinel-2), SATELITE.<id> = dataURL
  sky.js, three.min.js  cielo de Preetham y three.js r128
  manual.html     manual del jugador (lo mantiene OTRO hilo; ver §9)
  PENDIENTES.md   lo simplificado y cómo mejorarlo
  DESARROLLO.md   este documento
```

`index.html` carga en este orden: three, sky, fisica, terreno, arte.js, **arte2.js** (justo después de arte.js) y luego el script principal.

**Límites que mandan en la arquitectura:**
- **32 MiB por archivo** en los artifacts de Claude. arte.js ya está en ~31.9 MB; por eso existe arte2.js. Si se rehace, conviene partir el arte por escenario.
- **25 MB** como máximo para copiar un archivo a la PC de Jorge por el puente de dispositivos. El zip (~33 MB o más) no cabe: se entrega adjunto en el hilo, y `index.html` y `arte2.js` se dejan sueltos en `Downloads\arte` para que los copie.
- **Carpetas de trabajo:** `/mnt/project-files/simulador-vuelo-trabajo/` guarda los puntos de control, scripts, capturas de revisión y el registro `progreso-gto.md`.

---

## 3. Arquitectura del script principal (index.html)

Para orientarse, búsquense estos nombres con grep.

**Ayudantes globales**
- `bx(p,w,h,d,col,x,y,z,...)`: caja de color.
- `cajaTex(p,clave,col,w,h,d,x,y,z,tile,ry)`: caja texturizada con UV a escala real. Si la imagen no existe, cae a `bx`.
- `cartaArte(p,clave,w,h,x,y,z,ry,emis)`: lámina recortada (con alphaTest). Devuelve null si no hay arte.
- `texArte(clave,rep)`: textura desde `ARTE` con caché, sRGB y anisotropía 8. Con `rep`, se repite.
- `texArteSinBlanco` y `texArteProc(k,nom,fn)`: variantes procesadas en canvas (quitar fondo blanco, recolorear).
- `geo(id,lat,lon)`: convierte coordenadas geográficas a mundo `[x,z]`, con el centro en `ESC[id].centro`. x crece al este y **z crece al sur** (norte = −z).
- **Rumbo:** 0 = norte, calculado como `atan2(dx,-dz)` en grados.
- **Obstáculos sólidos (choques):** `obst(x,z,w,d,ry,top)` registra un rectángulo con altura en la rejilla `OBST`. `obstGrupo(objeto,minH)` registra todas las cajas de un grupo y `obstAlto(x,z)` consulta. Todos los edificios son sólidos; en Guanajuato hay ~70 mil cajas, así que aterrizar en una calle exige caber.
- **Carreteras aterrizables:** `carrSeg(ax,az,bx,bz,mediaAnchura)` registra el segmento en `CARR` y `enCarretera(x,z,extra)` consulta. `superficie(x,z)` = `Hs` + `ESC_ACT.carrAlto` (0.3 m por omisión; 0.6 en Baja California Sur) sobre una carretera. El minimapa dibuja en amarillo todo lo registrado en `CARR`.
- **Vegetación:** `anilloPlantas(g,Hs,{tex,asp,celda,lado,porCelda,alto,dens,...})` siembra plantas como imágenes cruzadas en anillo alrededor del avión, en una InstancedMesh que se recicla por celdas. La usan los cardones, matorral y huizaches.
- **Detalle cercano:** `mallasCercanas` enciende solo a <~500 m de la cámara las cosas pesadas (faroles, macetas y escalones de Guanajuato).

**Escenarios**
- `ESC = {guanajuato:{...}, veracruz:{...}, baja:{...}}`. Cada uno tiene `nombre`, `lugar`, `desc`, `centro:[lat,lon]`, `base` (altura del borde), `mar`, `cielo`, `sol`, `suelo:[k1,k2]`, `terrenoArte:{...}`, `inicio:{x,y,z,rumbo}`, `mares`, `color(x,z,h,pendiente)` y `decorar(g,Hs,q)`. `q` es la calidad alta.
- **Ganchos opcionales:**
  - `relieve(h,N0,celda)`: modifica el relieve crudo; Veracruz lo usa para excavar la dársena.
  - `piso(x,z)`: piso extra para la física, como la cubierta de Ulúa.
  - `aplana`: discos [lat,lon,radio,altura]. Ojo con §7.
  - `carrAlto` y `borreguitos:true` (espuma del mar abierto, solo Veracruz).
- **Construcción del mundo:** `construirMundo(id)` decodifica el relieve, aplica `limpiaRelieve` y `E.relieve`, arma la malla del terreno (n = 450 celdas; Baja California Sur mide 90 km, o sea 200 m por celda), aplica `matTerreno(sat)` (shader con #defines por escenario: T_GTO, T_CIUDAD, T_PUERTO…), el mar (`matAgua`) y luego llama a `E.decorar`.
- **Alturas:** `Hs(x,z)` es la altura bilineal del relieve. Las cintas de carretera usan `Hs` + un margen, porque la malla del terreno no coincide exactamente entre vértices (ver §7).

**Aviones**
- `MODELOS[id]()`: geometría procedural; `ala()`, `aleta()`, `fuselaje()` y `helice()` arman las piezas.
- `ponerPiel`: aplica las texturas de fuselaje.
- `pegarCalcos`: insignias proyectadas como calcomanías.
- `CAMS[id]`: posiciones de cámara.
- `SIS_AV[id]`: sistemas: tanques, consumo, bomba y tipo de arranque.
- **Cabina:**
  - `crearTablero()` arma el tablero desde la imagen `tablero-<id>` y los medidores de `ARTE_INFO.medidores`.
  - `CAB_INT[id]` define los materiales por época: el triplano lleva madera y cuero, el Stuka metal y cuero, el Zero metal, el F-5 cabina de jet y la avioneta plástico.
  - `cabinaInterior()` arma la tina elíptica curva, el mamparo, los rieles, la ceja y el acelerador. Todo con `depthTest:false` y renderOrder 14+, para que el fuselaje exterior no lo tape.

**Pausa y avisos**
- Pausa: botón `#btnPausa` arriba al centro, tecla P o Esc, botón Menú del control (9). Esc ya NO manda al menú principal (eso está dentro de la pausa).
- Avisos (`consejo`): se cierran con la tachita o tocando la caja.

**Bucle y sistemas**
- `bucle()` → física (fisica.js) → `sistemas` (combustible, fallas) → `camara` → `hud` → `mapa` (minimapa, clic = zoom de 3, 8 o 20 km) → render.
- **Control:** `leePad` y `MAPEO` (guardado en localStorage `cielos-mapeo4`):
  - L3 mantenido: arranque.
  - R3 tocado: modo mirar. Mantenido 0.4 s: mezcla o postcombustión.
  - LB+RB: frenos de rueda.
  - B: aerofrenos (alterna). La sirena del Stuka solo suena con B puesto.
  - Stick derecho: giro fino.
- **Tutorial (5-dic tarde):** termina con un ATERRIZAJE REAL guiado (aproximación → flaps → tren si es retráctil → descenso a 30 m sobre tierra, avisa si hay agua → bengala y contacto `tel.enSuelo` → frenar hasta <4 km/h). Fallar o chocar en cualquiera regresa al inicio del aterrizaje, cerca de donde ibas. La parte de combustible explica los dos tanques y tiene un paso propio para CAMBIAR DE TANQUE con el selector (`tut.lleno`). Se distinguen claro las dos emergencias: MOTOR APAGADO (sin humo, se vuelve a arrancar) y FALLA DE MOTOR / motor dañado (con humo, no se arranca; cerrar combustible). El suelo es aterrizable si la pendiente es < ~20° (ny ≥ 0.94 en fisica.js), tren abajo y descenso < vDescensoMaxMs.
- **Tutorial:** `pasosTut` tiene 30 pasos. Guarda el avance en localStorage `cielos-tut`; `reanudaTut()` lo retoma después de estrellarse. Las velocidades de aterrizaje vienen de `vAterrizaje(id)` (1.3·Vs aproximación, 1.1·Vs toque). `consejo(txt,seg,clave)` muestra consejos que se desvanecen, y `consejosVuelo(dt)` vigila velocidad, descenso, motor y combustible.
- **Ganchos de prueba:** `window.__sim` ofrece `ev(código)` (evalúa dentro del script), `tp(x,y,z,rumbo)`, `esc` (escenario activo) y `obstAlto`.

---

## 4. Cómo está hecho cada escenario

### Guanajuato (mapa estrella)
- **Ciudad continua:**
  - La mancha urbana se lee de la foto satelital (`URB_GTO`, `urbDens`).
  - `casasGto` arma las casas en instancias. Las azoteas usan azotea-1/2 y techo-1/2 a escala real, con desplazamiento y giro por instancia (atributo `celda`).
  - Las casas humildes casa-7/8 van en las afueras.
- **Callejuelas:** `callejuelasGto` crea 1,360 pasos y 207 km en calidad alta, con escalinatas de cantera, empedrado o adoquín, muretes y descansos en los cruces. Se arma en celdas de 600 m con dos niveles de detalle.
- **Vida de callejones:** `vidaCallejones` pone ~6,300 faroles, ~19,500 macetas, ~1,700 bugambilias y ~387 puentecitos. Los puentes chocan como caja llena: no se puede pasar por debajo.
- **Monumentos:**
  - Plaza de la Paz (`monumentoPaz`): **no tocar**.
  - Jardín de la Unión, túnel, Pípila, Basílica (`basilicaGto`, en volumen), Teatro Juárez, Alhóndiga y Cristo Rey.
  - Presa de la Olla (`presaGto`, sobre un parche de relieve fino).
  - Universidad en L: foto cenital como tapa, cuerpo de cantera, ala blanca de 90 m a lo largo de Lascuráin de Retana, escalinata recorrida hacia arriba y torre = unión entre la fachada y el ala.
- **Cerros:** el define T_GTO mezcla suelo-matorral (tendido) y suelo-roca (empinado) en 3 escalas, junto con huizaches.
- **Árboles:** huizache, laurel (arbol-almendro recoloreado) y jacaranda (huizache con el follaje vuelto lila).
- **Banderas:** 160 en balcones; ~40 % usan `bandera-mexico-desgastada`, con el fondo negro recortado.
- **Rendimiento:** ~2.0–2.2 M de triángulos y ~250–600 llamadas de dibujo. Medido solo sin tarjeta de video.

### Veracruz
- **Mar:** solo `mar-golfo` y `mar-golfo-2`, mezclados por ruido (`MEZCLA_RUIDO`). Nunca mar-cortes. Hay espuma de orilla y borreguitos (`espuma-mar-abierto`), arrecifes con máscaras orgánicas y agua somera.
- **San Juan de Ulúa** (`vczUlua`): la huella real se recorta de la foto `ulua-isla-cenital`, con murallas texturizadas, garitas, Caballero Alto, cubierta transitable (`piso`) y un halo de arrecife.
- **Puerto** (`vczPuerto`), según satélite:
  - terminales, espigones, escolleras, muelles con bitas, grúas y bodegas
  - ~15 mil contenedores 3D (`contenedores-lados`)
  - 54 tanques
  - barcos (3 navegando lento, el resto atracados)
  - 14 motos acuáticas
- **Ciudad** (`vczCiudad`):
  - ~30 mil edificios sobre la retícula real, con fachadas veracruz-edificio-1/2/3 y planta baja con tiendas en ~40 %.
  - Faro Carranza con la retícula de manzanas alrededor.
  - Gran Café de la Parroquia al sur del faro.
  - Asta monumental con explanada de cantera.
  - ~4,200 almendros.
  - Suelo de calles nítido (T_CIUDAD).
- **Aterrizables:** el bulevar costero (24 m) y seis avenidas largas (Díaz Mirón, Cuauhtémoc, Las Américas, Miguel Alemán, Ruiz Cortines…), marcadas en el minimapa.

### Baja California Sur
- **Inicio:** **todos los aviones arrancan sobre la Federal 1** (decisión de Jorge), alineados con la carretera a 450 m. El inicio se calcula en `decorar` (`this.inicio`, `this.inicioCarretera`).
- **Federal 1** (trazo aproximado, La Paz → El Centenario → NO): mide 16 m, es aterrizable, tiene acotamiento y tráfico (tráileres, autos y motos con polvo). Las cuatrimotos cruzan el desierto.
- **Terracería a Punta Conejo:** 8 m, aterrizable, sale del punto de la Federal 1 más cercano a Punta Conejo. Con ella el cruce por tierra es de mar a mar: bahía de La Paz → Federal 1 → terracería → Pacífico.
- **Suelo:** desierto-baja, arido-baja-rocas en laderas, acantilados, playa y dunas. Cardones y matorral en anillo, sin pisar la carretera.
- **Pangas:** 1–2 por zona y, con 18 % de probabilidad, "temporada" con 6–12 en una zona. Las zonas son el golfo junto al inicio, la bahía de La Paz y el Pacífico por Punta Conejo. La mitad navega con estela.

---

## 5. Arte: cómo se pide y cómo se incrusta

**Cómo trabaja Jorge el arte:** lo genera en ChatGPT y lo guarda en `C:\Users\jorge\Downloads\arte`. Los nombres de archivo son las claves (por ejemplo, `casa-7.png` → `ARTE['casa-7']`).

**Antes de pedir arte:**
1. Revisa TODO lo que ya hay en su carpeta. Ya pasó varias veces que se pidió algo que él ya había mandado (tiles-muralla, arrecife, techo-1/2, asfalto) y se molestó.
2. Audita el juego con capturas y arma **una sola lista completa**: nombre de archivo + prompt **en inglés**, copiable, con fondo blanco liso para recortes o "seamless tileable texture, top-down, no perspective" para texturas.
3. Espera a que lo mande. No entregues nada mientras tanto.

**Incrustar:**
1. Trae los archivos al contenedor con `device_stage_files` desde `C:\Users\jorge\Downloads\arte\<clave>.png`. Quedan en `/mnt/user-data/uploads/arte/`.
2. Ejecuta `python3 scripts/add_a2.py recortes texturas [lado_max]`. Recibe las claves separadas por comas, por ejemplo `add_a2.py casa-9,farol texturas-nuevas 1024`. Copia en `simulador-vuelo-trabajo/scripts/add_a2.py`.
   - **Recortes:** quita el fondo claro conectado al borde por relleno (flood fill) y guarda WEBP con alfa y su `aspecto` (ancho/alto).
   - **Texturas:** JPEG q86.
   - Escribe en `arte2.js`, conservando lo que ya tenía.
   - `add3.py` es el viejo que escribía en arte.js. Ya no se usa, porque arte.js está en el límite.
3. En el código, siempre con respaldo: `const t=texArte('clave'); if(t){...usar...} else {...geometría o canvas...}`. Así el juego funciona aunque falte una imagen.
4. Para el tamaño de una lámina usa `ARTE_INFO.aspecto[clave]`, para que no se estire.
5. Para un suelo nuevo que se mezcla en el shader, agrega su color medio a `ARTE_INFO.promedio` (o deja que `prAuto` lo calcule). Así se entona con la foto satelital y no se ve el cambio.

**Errores de arte que Jorge detecta siempre** (revísalos antes de mostrar):
- mosaico evidente: cuadros repetidos o rayas rectas;
- texturas estiradas, que hay que repetir con UV a escala real;
- láminas planas donde debería haber volumen;
- recortes con halo blanco;
- texturas pixeleadas de cerca, que necesitan detalle a varias escalas.

---

## 6. Pruebas con capturas (sin tarjeta de video)

- **Servidor:** sirve una COPIA, no la carpeta compartida (el modo automático bloquea servir `/mnt/project-files`):
  ```
  mkdir -p /tmp/sv && cp -r /mnt/project-files/simulador-vuelo /tmp/sv/
  cd /tmp/sv && python3 -m http.server 8765 --bind 127.0.0.1
  ```
  Un reinicio del contenedor borra `/tmp`: hay que repoblar.
- **Navegador:** Chrome sin pantalla por CDP con `node scripts/cdp.mjs URL "paso;;paso;;..." /tmp/h/prefijo`. Un paso es una expresión JS, `wait N` o `shot N`. La GPU es SwiftShader: lenta y con una precisión distinta a la de una tarjeta real.
- **Secuencia típica:**
  1. `wait 20000` para que cargue arte.js.
  2. Clic en `btnInicioVen`, luego en el avión ("Halcón 222") y en el escenario (texto del botón).
  3. `wait 16000`, clic en `btnIr`, `wait 4000`.
  4. Usar `__sim.tp(...)` y `__sim.ev(...)`.
- **Hojas de contacto:**
  - `scripts/aud.sh 'Botón' PREFIJO "VISTAS_JS" N` fija la cámara en N vistas `[cx,cy,cz, lx,ly,lz]`.
  - `aud2.sh` es la versión mejorada: **teletransporta el avión a cada vista**, porque el detalle (plantas, faroles) y el nivel de detalle se arman alrededor del avión. Una vista de 8 elementos `[x,y,z,_,_,_,rumbo,1]` usa la cámara del juego con el HUD visible (sirve para el minimapa).
  - En Guanajuato con faroles y macetas, usa `scripts/gto2/sh.sh` con `extra.txt`.
- **Sintaxis antes de probar:** extrae el `<script>` más grande a un .js y ejecuta `node --check`.
- **Edición segura:** escribe `index.html.tmp` y luego `mv`. Antes de cada cambio grande, copia `index.antes-<cosa>.html` a la carpeta de trabajo.
- **Depurar invisibles:** recorre `scene.traverse` buscando la malla y revisa la caja envolvente, `visible` y el material. Lanza un `Raycaster` vertical solo contra mallas, porque los sprites rompen `intersectObjects`, y compara alturas. Así se encontró la carretera boca abajo (§7).

---

## 7. Aciertos y errores técnicos (no repetirlos)

| Problema | Causa | Solución |
|---|---|---|
| **Carretera de Baja California Sur invisible desde el aire** (solo salía en el minimapa) | Los triángulos de la cinta se armaban con el orden `b,b+2,b+1` y miraban hacia abajo; con FrontSide no se dibujaban | Orden `b,b+1,b+2 / b+1,b+3,b+2`. **Al armar una cinta, comprueba que la normal apunte hacia arriba (y > 0)** |
| Huecos en la carretera sobre lomas | La malla del terreno interpola distinto que `Hs`; la cinta a +0.3 m quedaba debajo | Cinta a +0.6 m y `carrAlto:.6` para que llantas y tráfico se apoyen a esa altura |
| Cuadros blancos en el mar (en Windows/ANGLE) | Hash `fract(sin(dot(...))*43758)` sin precisión en la GPU | Hash sin seno (`fract(vec3(p.xyx)*vec3(.1031,...))`). No se pudo reproducir en SwiftShader |
| Mar con cuadros simétricos y rayas rectas | Textura repetida a una sola escala | Dos texturas mezcladas por ruido, varias escalas y máscaras orgánicas |
| Texturas estiradas (arrecife, muelles, puente) | Un solo canvas de 512 estirado a cientos de metros | UV a escala real (`cajaTex` y repetición), máscaras por objeto |
| "Plano horrible recto" en la cabina | Fondo oscuro plano detrás del tablero | Tina elíptica curva con materiales de época, `depthTest:false` y renderOrder alto |
| Tutorial atorado o que empezaba de cero al estrellarse | No guardaba el paso | localStorage `cielos-tut` + `reanudaTut` (sube el avión a 900 m o más sobre el suelo y reinicia el temporizador del paso) |
| Manchas en el satélite junto al puerto | Discos `aplana` hacían domos | Se quitó `aplana`; `E.relieve` (vczRelieve) excava la dársena |
| Rendimiento con 70 mil cajas en Guanajuato | Una malla por casa | InstancedMesh, celdas que se arman al acercarse, una celda por cuadro y descarte por cámara |
| arte.js en el límite de 32 MiB | Todo el arte en un archivo | arte2.js. Para el futuro: un archivo de arte por escenario |
| El zip no llega a la PC (límite de 25 MB) | Límite del puente | El zip se adjunta en el hilo; index.html y arte2.js van sueltos en Downloads\arte |
| **Reinicios del contenedor perdieron trabajo** (2 veces; Jorge se enojó) | Avance solo en /tmp y agentes largos sin guardar | Bloques de ~20 min, cada uno con un punto de control en `simulador-vuelo-trabajo/` y una nota en `progreso-gto.md`. Un agente largo debe guardar parches reproducibles (`scripts/gto2/p/tN.py`) |
| Ojos de buey, consejos encima del HUD | Posición fija | `#consejo` a bottom:31 %, desvanecido y con límite de frecuencia |
| Cabina de la Cessna tapada por láminas azules | Ventanas y parabrisas eran planos opacos sin mapa: `ponerPiel` les ponía la piel del fuselaje | Vidrio transparente (`transparent:true`, `ponerPiel` lo salta). Todo vidrio debe ser transparente desde el modelo |
| Tablero "a la derecha" en la Cessna | El ojo iba en el asiento izquierdo real (x −.28) | Jorge quiere el tablero y la nariz al frente: ojo y piloto en x = 0. Tamaño del tablero por avión con `CAB_INT[id].tab` (Cessna 1.2) |
| Tutorial daba por terminado tras fallar el paso 27 | Al reintentar tras chocar volvía con velocidad de crucero y el paso de recuperación ("acelerador a fondo, >1.6 Vs") se cumplía solo | Pasos de flaps, bengala y recuperación con `dep:true` (al chocar se vuelve a ATERRIZAJE); la recuperación exige 2 s, acelerador >90 %. Al llegar al último paso se borra `cielos-tut` y no sale "Sigues en el paso…". Al reintentar, el tutorial te deja donde ibas (`tut.ult`: posición y rumbo del último cuadro en vuelo), a 900 m sobre el suelo, no en el inicio del escenario |
| Un recorte con huecos blancos (huizache) | Fondo claro dentro de la silueta | Recortar solo el fondo conectado al borde; volver a recortar |

---

## 8. Decisiones de Jorge (respetarlas)

- **Orden de trabajo:** pedir TODO el arte → esperar → incrustar → probar con capturas → al final, un solo zip. **Nunca** mandar el zip y luego pedir prompts. No rehacer el zip hasta que él avise.
- **Usar todo:** "usa TODO lo que hay en esa carpeta donde y si es que hace sentido". Al final, decirle qué quedó sin usar y por qué.
- **Calidad:** "no espero menos de ti excepto perfección". Sus mensajes cortos son **pedidos**, no quejas. Ejemplo: "en baja california sur el avión empieza volando sobre la carretera" era lo que quería, no lo que pasaba.
- **Nombres:** siempre "Baja California Sur", nunca solo "Baja". La "Cessna 222" no existe.
- **Agentes:** la integración la hace un agente Fable con esfuerzo alto, por pedido explícito suyo.
- **No interrumpir:** trabajar de corrido hasta terminar, guardando todo.
- **Cabina:** tablero y nariz al frente (asiento centrado); la referencia buena son las cabinas del Stuka y del F-5. Datos grandes (velocidad y altitud) también en pantalla en la vista de cabina.
- **Nubes:** la nube-4 (torre, "parece pirámide") la borró; ahora nube-8 (hilera, peso .3) y nube-9 (bola grande, peso .22, poco frecuente). Las nubes sobre fondo blanco se recortan con relleno desde el borde (blanco ≥247) + desenfoque de 2 px en el alfa (script /tmp/nub/nubes.py, copia en trabajo/scripts).
- **Tablero de la Cessna:** tablero-cessna.png de Jorge, recortado y llevado a 3:1 transparente, guardado en arte2 con la clave tablero-avioneta. Los centros de los 6 relojes (velocidad, horizonte, altímetro, vario, rumbo, RPM) están fijos en index.html (constante CESSNA), medidos con HoughCircles de OpenCV; el radio de la cara = 0.86 × el del bisel. Pedir siempre tableros SIN agujas: el juego dibuja caras y agujas encima.
- **Entrega:** todo dentro de un solo zip, nada suelto afuera.
- **Por escenario:**
  - Plaza de la Paz: no tocar.
  - nube-4: no le gustó; queda pendiente reemplazarla.
  - Veracruz: solo mar del Golfo.
  - Baja California Sur: arranque sobre la Federal 1.
  - Pangas: 1 o 2, a veces hasta 12 (temporada).
- **Publicar** el artifact solo con su OK.
- **Comunicación:** respuestas cortas, en español; los términos técnicos se explican con palabras sencillas (también en el manual).

---

## 9. Entrega

1. Avisa al hilo del manual (otro hilo mantiene `manual.html`) de cada cambio de controles o funciones, y espera su versión antes de armar el zip.
2. Arma el zip:
   ```
   cd /mnt/project-files && zip -qr /tmp/sv.zip simulador-vuelo -x 'simulador-vuelo/*.tmp' && cp /tmp/sv.zip simulador-vuelo.zip
   ```
   Debe llevar arte2.js, manual.html, PENDIENTES.md y DESARROLLO.md.
3. Adjunta el zip en el hilo. Si el dispositivo está conectado, copia `index.html` y `arte2.js` a `Downloads\arte` con `device_commit_files`.
4. Publica el artifact (`eac35d98-a34b-4efc-b137-503af46055ed`) solo con su OK.

---

## 10. Recetas

### Agregar un escenario
1. **Relieve:** baja los Terrain Tiles (AWS Open Data, SRTM) del área. Muestrea una rejilla n×n (450) sobre `size` metros, centrada en `centro`. Guarda Int16 en medios metros, en base64, en `terreno/<id>.js` como `TERRENO.<id>={n,size,fuente,datos}`.
2. **Foto:** Sentinel-2 del mismo cuadro, en `terreno/<id>-sat.js` (`SATELITE.<id>`).
3. **Carga:** agrega los `<script src>` en index.html junto a los otros.
4. **Datos del escenario:** en `ESC`, agrega `<id>:{nombre,lugar,desc,centro,base,mar,cielo,sol,suelo,inicio,color,decorar(g,Hs,q){...}}`. Copia la estructura de `baja` (es el más sencillo).
5. **Decorar:** usa `geo(id,lat,lon)` para colocar cosas, `carrSeg` para lo aterrizable, `obst`/`obstGrupo` para lo sólido y `anilloPlantas` para la vegetación.
6. **Botón:** el menú lista `ESC` solo.
7. **Pruebas:** captúralo con aud2.sh. Revisa el minimapa, el inicio (que no arranque dentro de un cerro) y el rendimiento (`renderer.info.render`).
8. **Manual:** avisa al hilo del manual.

### Agregar un avión
1. **Modelo:** agrega `MODELOS.<id>=()=>{...}` con `ala`, `aleta`, `fuselaje` y `helice`. Toma medidas reales.
2. **Física:** agrega sus datos aerodinámicos en fisica.js (ver FISICA.md: masas, áreas, CL/CD, empuje) y corre `node pruebas/prueba_fisica.js`.
3. **Cámara y sistemas:** `CAMS.<id>`, `SIS_AV.<id>` (tanques, consumo, arranque) y `CAB_INT.<id>` (materiales de su época).
4. **Tablero:** imagen `tablero-<id>` (la pide Jorge) y medidores en `ARTE_INFO.medidores[id]` (centro x, y y radio relativos).
5. **Apariencia:** piel en `ponerPiel` e insignias en `pegarCalcos`.
6. **Tutorial:** revisa `vAterrizaje` (Vs) y los textos.

### Agregar o cambiar una textura
1. Pídela con nombre y prompt en inglés (sin costuras si es suelo).
2. Tráela con `device_stage_files` y ejecuta `add_a2.py` (como recorte o como textura).
3. Úsala con `texArte('clave',1)` y repetición a escala real (metros por repetición). Ponle respaldo si falta.
4. Si es suelo que se mezcla en el shader: agrega su promedio, define un `#define` en `matTerreno` solo para ese escenario y fúndela con la foto satelital por distancia.
5. Captura de cerca, a media distancia y de lejos. Busca mosaico, estiramiento y halos.

### Agregar una carretera aterrizable
1. Haz una lista de puntos [lat,lon] → `geo`. Suaviza con Catmull-Rom cada ~20–40 m.
2. Ejecuta `carrSeg` por tramo, con la media anchura.
3. Arma una cinta con normales **hacia arriba**: altura `Hs+0.6` y polygonOffset negativo.
4. Si el escenario no lo tiene, pon `carrAlto` igual a la altura de la cinta.
5. Verifica que el minimapa la dibuje en amarillo y que aterrizar ahí no cuente como choque.

## Stick derecho más suave (5-dic)
- Giro fino: curva cuadrática `curva(v)=v*|v|`, alabeo `FINO_ALA=.16`, cabeceo `FINO=.25` (antes .35 lineal) y filtro propio `finoS` (dt*2.5). Stick izquierdo sin cambios.
- Modo mirar (cabina/hélice): velocidad 0.9 / 0.7 rad/s (antes 2.2 / 1.6) con curva cuadrática y arranque/frenado suave `mirV` (dt*4).

## Tutorial: tolerancias y progreso (5-dic)
- Rangos cerrados sobre el valor MOSTRADO (Math.round): alabeo 30° = 21–39°, acelerador ≥96%, mitad 46–54% sostenido 1 s, lista de emergencia ¼ = 21–29%. Los textos muestran el valor en vivo.
- Progreso por avión: localStorage 'cielos-tut-'+AV_ID ({av,i,k}, k = claveTut). Pausa → "Tutorial: ir al aterrizaje". Triplano: subir pide 40 m.

## Toma de tierra (5-dic, e67562d)
- contacto() mide la normal del terreno con diferencias centrales de 6 m; en suelo casi plano (<10 %) la toma dura se juzga con el vario; en lomas reales cuenta el cierre normal y el mensaje lo explica.

## Ramas y entrega
- Todo va directo a main. production = Netlify, solo cuando Jorge lo pide. Sin zips: los cambios se hacen directo en esta carpeta; después de cada cambio, compilar.bat.

## Horizontes (5-dic)
- `construyeFalda(E,a,L)`: rejilla de `a.size/80` que se extiende 40 km más allá de la zona volable. En la orilla copia en espejo el relieve (`Hs`) y la foto satelital, así que en el límite el terreno sigue igual; lejos se le suman cerros con `fbm`. En escenarios de mar, el agua de la orilla sigue como agua (−18 m).
- `alturaFuera(x,z)`: lo que devuelve `Hs` fuera de la rejilla detallada (interpola la falda), para que la física y la cámara vean el mismo suelo.
- Cortina de 400 m bajo la orilla del relieve detallado, para tapar rendijas entre las dos rejillas.
- `crestasLejanas(E,a,L)`: tres cilindros a 50, 72 y 96 km con siluetas de cordillera pintadas en canvas, cada vez más azuladas y con bruma al pie. Solo se levantan en los rumbos donde detrás hay tierra. Veracruz: crestas oscuras y el Pico de Orizaba nevado al oeste (rumbo 262°).
- Parámetros por escenario en `LEJOS` (amplitud y escala de cerros, colores de suelo, colores y alturas de las crestas, pico).

## Vario y toma de tierra en los textos (5-dic)
- El vario de bajada siempre se escribe con signo − (−1.5, −3.2). `vAterrizaje(id)` da `aprox`, `toque`, `vvAprox` (senda de 3°), `vvToque` (mitad del máximo, sin pasar de 2) y `vvMax` (`vDescensoMaxMs`). Los consejos 'aterriza', 'rapido' y 'duro', el tutorial y la tabla del manual usan esas cifras.
- Dos límites distintos: más fuerte que −3.2 al tocar daña la hélice o las tomas de aire en cualquier avión (`sistemas`); más fuerte que `vDescensoMaxMs` es choque (`fisica.js`, `contacto`).
