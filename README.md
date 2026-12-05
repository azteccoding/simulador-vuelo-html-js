# Cielos de México: simulador de vuelo

Sitio estático (HTML + JS), sin servidor. Para jugar en tu PC abre `index.html` en Chrome o Edge,
o sirve la carpeta (`python -m http.server`). Para Netlify, arrastra esta carpeta completa a
https://app.netlify.com/drop (o publícala desde un repositorio; no hay comando de compilación).

Archivos:
- `index.html`: juego (escenarios, aviones, cámaras, cabina, control de Xbox, combustible y emergencias, sonido).
- `fisica.js`: motor de física de vuelo 6 GDL (ver `FISICA.md` para ecuaciones, datos y fuentes).
- `three.min.js`: three.js r128 (MIT). `sky.js`: cielo físico de Preetham (ejemplos de three.js, MIT).
- `arte.js`: imágenes del juego incrustadas (suelos, nubes, tableros, pieles de fuselaje, fachadas de la Basílica y la Universidad).
- `terreno/*.js`: relieve real (Terrain Tiles de Mapzen/AWS Open Data: SRTM, GMTED, ETOPO1).
- `terreno/*-sat.js`: color real del suelo (Copernicus Sentinel-2, procesado vía AWS Open Data).
- `manual.html`: manual del jugador.
- `pruebas/prueba_fisica.js`: pruebas del motor (`node pruebas/prueba_fisica.js`).

Las fotos de Guanajuato (Wikimedia Commons, créditos en el panel "Física y fuentes") se cargan
al jugar con internet. El mapeo del control de Xbox se cambia en el menú "Probar control" o en
`MAPEO_PROVISIONAL` dentro de `index.html`.

Para agregar o cambiar imágenes (por ejemplo `pipila-lado.png` o `lateral-universidad.png`), se vuelven a incrustar en `arte.js`;
el juego las usa en cuanto existen y, si faltan, usa el modelo geométrico.

## Armar y jugar en Windows
- `compilar.bat`: copia solo lo que el juego necesita a `dist\cielos-de-mexico\` y crea `dist\cielos-de-mexico.zip` (listo para Netlify). `compilar.bat jugar` lo abre al terminar.
- `jugar.bat`: abre el juego. Si tienes Python lo sirve en http://localhost:8080; si no, abre `index.html` directo.
- `dist/` no se sube a GitHub (está en `.gitignore`).
