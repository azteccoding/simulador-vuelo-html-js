# Pendientes para mejorar después (Cielos de México)

Lo que se simplificó por las prioridades de cada escenario y cómo se podría subir la calidad.

## Veracruz (prioridad: el mar y la ciudad vista desde la costa)
- La cubierta de Ulúa usa la foto cenital (0.29 m/px): por debajo de ~15 m se ve suave. Mejora: textura de piso de piedra más fina y relieve de almenas en 3D.
- Los cuatro revellines al noroeste de Ulúa son piezas sueltas, sin el puente que los une.
- El interior de las manzanas a nivel de calle está más vacío que en la ciudad real (patios de concreto con pocas casas bajas).
- La ciudad usa solo dos orientaciones de retícula: en las orillas y al suroeste las manzanas no siguen las calles reales una por una.
- Fuera de la mancha urbana (playa, lagunas y campo), el suelo de cerca sigue siendo la foto satelital borrosa.
- El rendimiento con ~30 mil edificios y ~15 mil contenedores solo se midió sin tarjeta de video; conviene probarlo en una PC real.

## Guanajuato (prioridad: la ciudad) — tras callejuelas, universidad cenital, azoteas y huizaches (5-dic)
- Callejuelas sólo en el centro (radio ~1250 m del centro); en las colonias de afuera las casas siguen siendo cajas grandes sin pasos entre ellas.
- En los cruces de dos callejuelas con distinta pendiente el empate es un corte recto (sin abanico de escalones ni cambio de piso gradual).
- La escalinata de la Universidad usa su imagen propia (más nítida) entonada a crema; no la de la foto cenital (8 px/m, borrosa de cerca).
- Costados y espalda de la Universidad repiten la imagen lateral-izq; la parte baja de esos muros es cantera lisa en mosaico.
- La Basílica por atrás es un volumen ocre liso con techo rojo liso (faltan imágenes de espalda y azotea).
- Los cerros de cerca siguen siendo la foto satelital borrosa bajo los huizaches (falta textura de suelo/matorral de cerca).
- La presa es un plano con orilla recta en algunos lados; no tiene malecón ni arbolado propio modelado.
- Todos los árboles (ciudad y cerros) son la misma imagen de huizache; faltan fresnos/laureles en imagen para variar dentro de la ciudad.
- El piso de adoquín se ve gris parejo a media distancia; los callejones no tienen faroles, macetas ni puentes.
- Rendimiento: +21 % de triángulos en Guanajuato (2.3 M); sólo medido sin tarjeta de video.

### Guanajuato — tras la 2a pasada (5-dic: cerros de cerca, presa, vida de callejones, colonias, Basílica en volumen, árboles variados)
Resuelto de la lista anterior: callejuelas en toda la mancha urbana (207 km), descansos en los cruces, Basílica en volumen (espalda, azotea, cúpula y torres), suelo de cerca en los cerros, presa con orilla y paseo, faroles/macetas/puentes, tres especies de árboles. Lo que sigue flojo:
- Macetas y bugambilias son láminas dibujadas (canvas) iluminadas como el suelo: en callejones en sombra se ven más claras que el muro, y a menos de ~2 m se nota que son dibujo. Mejora: imágenes reales de macetas/bugambilia (recortes) y sombreado según el muro.
- Los faroles siempre están "encendidos" (vidrio claro fijo); no hay modo noche ni luz sobre el muro.
- Los puentecitos chocan como caja llena hasta el suelo (el mapa de choques es de alturas): no se puede pasar volando por debajo.
- Colonias de afuera: ya tienen pasos entre las casas, pero las casas siguen siendo cajas grandes (20–34 m, cada una representa un edificio o media cuadra) y el suelo entre ellas es la foto satelital; los pasos ahí parecen veredas entre bloques sueltos. Mejora: casas de tamaño real también afuera (más instancias) y suelo de tierra/empedrado de cerca.
- Detalle por cercanía: escalones y muretes de cada celda (600 m) se arman la primera vez que la cámara se acerca a <450 m (una celda por cuadro, ~10–25 ms de tirón) y de lejos son una cinta lisa; faroles y macetas aparecen a <500 m. Puede notarse el cambio al acercarse rápido.
- Llamadas de dibujo: suben a ~580–600 con toda la ciudad a la vista (antes ~420–440), aunque los triángulos bajan. Sólo medido sin tarjeta de video.
- Basílica: la imagen de fachada y la lateral tienen escalas distintas (muro de 19.5 m contra 16.5 m), así que las torres arrancan más arriba que la cornisa del costado; la cupulita de la capilla lateral sigue pintada plana en el costado; las bóvedas son medias cañas simples; no hay atrio ni reja. La fachada da a una explanada angosta (hay casas a ~17 m del frente).
- Teatro Juárez: la espalda usa tres tramos del costado estirados 1.25×; su azotea y la de la Alhóndiga siguen siendo fotos planas (sin cúpula ni patio en relieve).
- Explanadas alrededor de Basílica, Teatro y Alhóndiga: siguen siendo pisos grandes de empedrado casi vacíos (sólo se agregó arbolado en la orilla); faltan bancas, faroles de pie, jardineras y gente.
- Árboles: la jacaranda es el huizache recoloreado (misma silueta); los laureles son la imagen del almendro en verde oscuro; entre casas, las láminas cruzadas se meten en los muros vecinos. La avenida rodea el centro, así que su arbolado casi no se ve desde el centro.
- Cruces: el descanso arregla el paso que recibe; el que llega sigue empatando con una rampa lineal, y las bocas hacia la avenida no cambiaron.
- Calidad baja: red de pasos sólo en el centro (32 km), con faroles y puentes pero sin macetas ni bugambilias.
- Plaza de la Paz: no se tocó en esta pasada.

## Baja California Sur (prioridad: cruzar la península por carretera, de mar a mar)
- La Federal 1 y la terracería a Punta Conejo son trazos aproximados (puntos a mano sobre lat/lon, suavizados), no el trazo exacto del INEGI/OSM. Mejora: importar la línea real de OpenStreetMap.
- La terracería es una textura dibujada en canvas (tierra con huellas de llantas); no tiene tráfico ni polvo propios (solo la Federal 1). Mejora: imagen real "terraceria-desierto" y unas cuantas camionetas/cuatrimotos sobre ella.
- La cinta de la carretera va 0.6 m sobre el relieve para que el terreno no la tape en las lomas (las llantas se apoyan a esa altura). En pendientes fuertes aún podría asomarse el terreno en un tramo corto.
- Desde más de ~10 km de altura la carretera (16 m) ya casi no se distingue: no hay versión "lejana" más ancha.
- No hay poblados en el trayecto (El Centenario, El Cien) ni señalamientos, topes o kilometraje.
- La Paz es la foto satelital plana: no tiene edificios.
- Pangas: siluetas cruzadas con estela simple; no hay pescadores ni redes.

## General
- arte.js pesa ~32 MB (límite de los artifacts de Claude: 32 MiB). Todo lo nuevo va en arte2.js. Si se rehace, conviene partir el arte por escenario (arte-gto.js, arte-vcz.js, arte-bcs.js) y cargar solo el del escenario elegido.
- El rendimiento solo se midió en Chrome sin tarjeta de video (SwiftShader); falta medir FPS en la PC de Jorge con cada escenario.
- Los cuadros blancos del mar en tarjetas Windows/ANGLE se atribuyeron a la función de ruido con sin(); se cambió a un hash sin seno, pero no se pudo reproducir aquí: confirmar en la PC.
- No hay modo noche ni clima (lluvia, viento racheado).

- Nubes: nube-8 (hilera alargada, escasa) y nube-9 (bola grande, poco frecuente) reemplazan a la nube-4; son láminas planas que giran hacia la cámara (no volumétricas).
- Cabina de la Cessna: el tablero nuevo (tablero-cessna.png) es una imagen plana; el coordinador de viraje y los de gasolina no se mueven (solo los 6 relojes principales llevan agujas en vivo). La tina interior es de plástico genérico.
