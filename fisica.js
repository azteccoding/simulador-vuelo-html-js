/* ==========================================================================
   fisica.js — Motor de física de vuelo (6 grados de libertad, "arcade realista")
   Script clásico, sin módulos ni dependencias. Define window.FisicaVuelo.

   Marco del mundo : +Y arriba, -Z norte, +X este. y = altitud sobre el mar (m).
   Marco del cuerpo: adelante -Z, arriba +Y, derecha +X (compatible con three.js).
   estado.q        : cuaternión cuerpo -> mundo [x, y, z, w].

   Ecuaciones, supuestos, datos y bibliografía: ver FISICA.md.
   ========================================================================== */
(function (global) {
  'use strict';

  var G0 = 9.80665, RHO0 = 1.225, P0 = 101325, T0K = 288.15, R_AIRE = 287.05287, GAMMA = 1.4;
  var D2R = Math.PI / 180, PI = Math.PI;

  function lim(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function suave(a, b, x) { var t = lim((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  /* ====================== ATMÓSFERA ISA (OACI Doc 7488 / US Std 1976) ====================== */
  var aRho = RHO0, aT = T0K, aP = P0, aA = 340.294, aSigma = 1;
  function atm(h) {
    if (!(h > -1000)) h = -1000; else if (h > 32000) h = 32000;
    if (h <= 11000) {                      // troposfera: gradiente -6.5 K/km
      aT = T0K - 0.0065 * h;
      aP = P0 * Math.pow(aT / T0K, 5.255877);
    } else if (h <= 20000) {               // estratosfera baja: isoterma 216.65 K
      aT = 216.65;
      aP = 22632.06 * Math.exp(-(h - 11000) / 6341.62);
    } else {                               // 20-32 km: gradiente +1 K/km
      aT = 216.65 + 0.001 * (h - 20000);
      aP = 5474.889 * Math.pow(aT / 216.65, -34.16319);
    }
    aRho = aP / (R_AIRE * aT);
    aA = Math.sqrt(GAMMA * R_AIRE * aT);
    aSigma = aRho / RHO0;
  }
  function atmosfera(h) { atm(+h || 0); return { rho: aRho, T: aT, p: aP, a: aA }; }

  /* ====================== AVIONES ======================
     Los datos "publicados" llevan su fuente en `fuentes` y en FISICA.md.
     Los coeficientes marcados (est.) son estimaciones de ingeniería calibradas
     para reproducir las prestaciones publicadas.                              */
  var AVIONES = {
    triplano: {
      id: 'triplano', nombre: 'Triplano Rojo', inspiradoEn: 'tipo Fokker Dr.I, 1917',
      descripcion: 'Caza triplano de la Primera Guerra Mundial: ligerísimo, sube bien y gira en un pañuelo, pero es lento, nervioso y su motor rotativo pierde fuerza con la altura.',
      tipoMotor: 'helice', motorTexto: 'Rotativo de 9 cilindros tipo Oberursel UR.II, 110 hp (82 kW), sin sobrealimentación; hélice de madera de paso fijo',
      masaKg: 586, envergaduraM: 7.19, superficieAlarM2: 18.7, longitudM: 5.77,
      vPerdidaKmh: 72, vPerdidaLimpioKmh: 72, vCruceroKmh: 150, vMaxKmh: 180, altVMaxM: 2600, vNeKmh: 270, techoM: 6100,
      ascensoMs: 5.7, limitesG: [-2.5, 5], trenRetractil: false, postcombustion: false, flaps: false,
      // --- aerodinámica
      alargamiento: 4.04, cuerdaM: 1.0, oswald: 0.65, cd0: 0.0323, clMax: 1.255, clMaxFlaps: 1.255,
      alfa0: -2.5 * D2R, dAlfa0Flaps: 0, cdFlaps: 0, cdTren: 0, cdFrenos: 0,
      machCrit: 0.62, cdOnda: 0.05, mPerdida: 30, kPlaca: 0.85,
      cmAlfa: -0.38, cmQ: -8, dAlfaCtl: 0.36, cmPerdida: 0.05,
      clBeta: -0.035, pb2V: 0.10, clpExtra: -0.08, qAleronRef: 1e9,
      cnBeta: 0.045, cnR: -0.10, cnCtl: 0.014, cnAdv: 0.012, cnGiro: 0.015, cyBeta: -0.35,
      // --- motor
      potenciaW: 82000, altCriticaM: 0, potCritRel: 1, etaHelice: 0.74, empujeEstaticoN: 2770, diametroHeliceM: 2.6,
      tauMotor: 0.5, giroH: 1500,
      // --- suelo
      alturaTrenM: 1.5, alturaPanzaM: 1.5, anguloSueloRad: 0.22, vDescensoMaxMs: 3.2, muRodadura: 0.05, muFreno: 0.25,
      fuentes: [
        { texto: 'National Museum of the U.S. Air Force — Fokker Dr. I (motor, pesos, envergadura, techo)', url: 'https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/Display/Article/197402/fokker-dr-i/' },
        { texto: 'Wikipedia (en) — Fokker Dr.I, tabla de especificaciones (superficie alar, pérdida, ascenso, CD0, L/D)', url: 'https://en.wikipedia.org/wiki/Fokker_DR1' },
        { texto: 'Loftin, L. K. — Quest for Performance: The Evolution of Modern Aircraft, NASA SP-468 (1985): origen de CD0 = 0.0323 y L/D máx. = 8', url: 'https://ntrs.nasa.gov/citations/19850023776' }
      ]
    },

    stuka: {
      id: 'stuka', nombre: 'Halcón de Picado', inspiradoEn: 'tipo Junkers Ju 87 B, 1938',
      descripcion: 'Bombardero en picado de ala de gaviota invertida: pesado, estable y lento, con frenos de picado que le permiten bajar casi en vertical sin embalarse.',
      tipoMotor: 'helice', motorTexto: 'V12 invertido tipo Junkers Jumo 211 Da, 1 200 hp (883 kW) al despegue, con compresor; hélice de velocidad constante',
      masaKg: 4250, envergaduraM: 13.8, superficieAlarM2: 31.9, longitudM: 11.0,
      vPerdidaKmh: 112, vPerdidaLimpioKmh: 134, vCruceroKmh: 300, vMaxKmh: 385, altVMaxM: 4100, vNeKmh: 600, techoM: 8000,
      ascensoMs: 6.5, limitesG: [-3, 6], trenRetractil: false, postcombustion: false, flaps: true,
      alargamiento: 5.97, cuerdaM: 2.31, oswald: 0.78, cd0: 0.0311, clMax: 1.55, clMaxFlaps: 2.2,
      alfa0: -2.0 * D2R, dAlfa0Flaps: 7 * D2R, cdFlaps: 0.055, cdTren: 0, cdFrenos: 0.075,
      machCrit: 0.66, cdOnda: 0.05, mPerdida: 30, kPlaca: 0.85,
      cmAlfa: -0.75, cmQ: -13, dAlfaCtl: 0.34, cmPerdida: 0.06,
      clBeta: -0.075, pb2V: 0.065, clpExtra: -0.08, qAleronRef: 2.6e4,
      cnBeta: 0.085, cnR: -0.14, cnCtl: 0.020, cnAdv: 0.010, cnGiro: 0.010, cyBeta: -0.45,
      potenciaW: 883000, altCriticaM: 4100, potCritRel: 0.90, etaHelice: 0.82, empujeEstaticoN: 9970, diametroHeliceM: 3.4,
      tauMotor: 0.7, giroH: 600,
      alturaTrenM: 3.1, alturaPanzaM: 3.1, anguloSueloRad: 0.24, vDescensoMaxMs: 4.5, muRodadura: 0.05, muFreno: 0.3,
      fuentes: [
        { texto: 'Warbirds Resource Group — Junkers Ju 87 B: motor Jumo 211 Da 1 200 hp, pesos, 390 km/h, techo 8 000 m', url: 'https://warbirdsresourcegroup.org/LRG/luftwaffe_junkers_ju87_specifications_ju87b.html' },
        { texto: 'Airpages — Ju 87 B-2: 380 km/h a 4 090 m, 12 min a 4 000 m, techo 8 000 m', url: 'https://airpages.ru/eng/lw/ju87b2.shtml' },
        { texto: 'The Hugo Junkers Homepage — Junkers Ju 87: envergadura 13.80 m, superficie alar 31.90 m²', url: 'https://www.oocities.org/hjunkers/ju_ju87_a1.htm' },
        { texto: 'Wikipedia (en) — Junkers Ju 87: picado a 500–600 km/h con frenos, recuperación automática a 6 g', url: 'https://en.wikipedia.org/wiki/Stuka' }
      ]
    },

    zero: {
      id: 'zero', nombre: 'Sol Naciente', inspiradoEn: 'tipo Mitsubishi A6M2 modelo 21, 1940',
      descripcion: 'Caza embarcado muy ligero y de enorme maniobrabilidad a baja velocidad; sus alerones se endurecen mucho al acelerar y su estructura no perdona los picados largos.',
      tipoMotor: 'helice', motorTexto: 'Radial de 14 cilindros tipo Nakajima Sakae 12, 940 hp al despegue y 950 hp (710 kW) a 4 200 m; hélice de velocidad constante',
      masaKg: 2410, envergaduraM: 12.0, superficieAlarM2: 22.44, longitudM: 9.06,
      vPerdidaKmh: 105, vPerdidaLimpioKmh: 121, vCruceroKmh: 333, vMaxKmh: 533, altVMaxM: 4550, vNeKmh: 600, techoM: 10000,
      ascensoMs: 15.7, limitesG: [-3, 7], trenRetractil: true, postcombustion: false, flaps: true,
      alargamiento: 6.4, cuerdaM: 1.87, oswald: 0.80, cd0: 0.0188, clMax: 1.5, clMaxFlaps: 2.0,
      alfa0: -1.5 * D2R, dAlfa0Flaps: 6 * D2R, cdFlaps: 0.045, cdTren: 0.020, cdFrenos: 0,
      machCrit: 0.68, cdOnda: 0.05, mPerdida: 34, kPlaca: 0.85,
      cmAlfa: -0.55, cmQ: -11, dAlfaCtl: 0.34, cmPerdida: 0.05,
      clBeta: -0.07, pb2V: 0.10, clpExtra: -0.06, qAleronRef: 9000,
      cnBeta: 0.075, cnR: -0.12, cnCtl: 0.018, cnAdv: 0.010, cnGiro: 0.015, cyBeta: -0.40,
      potenciaW: 701000, altCriticaM: 4200, potCritRel: 1.013, kGagg: 0.25, etaHelice: 0.85, empujeEstaticoN: 9420, diametroHeliceM: 2.9,
      tauMotor: 0.6, giroH: 400,
      alturaTrenM: 2.1, alturaPanzaM: 0.7, anguloSueloRad: 0.22, vDescensoMaxMs: 3.8, muRodadura: 0.05, muFreno: 0.3,
      fuentes: [
        { texto: 'Wikipedia (en) — Mitsubishi A6M Zero, especificaciones del A6M2 modelo 21 (533 km/h a 4 550 m, 15.7 m/s, techo 10 000 m, VNE 600 km/h, carga alar 107.4 kg/m²)', url: 'https://en.wikipedia.org/wiki/Mitsubishi_A6M_Zero' },
        { texto: 'Pearl Harbor History Associates — Mitsubishi A6M2 "Zero" (pesos, ala, motor, techo)', url: 'https://www.ibiblio.org/phha/ZERO.html' }
      ]
    },

    f5: {
      id: 'f5', nombre: 'Tigre Azteca', inspiradoEn: 'tipo Northrop F-5E Tiger II (como los de la Fuerza Aérea Mexicana), 1972',
      descripcion: 'Caza supersónico ligero y ágil de ala pequeña: acelera con postcombustión hasta Mach 1.6 en altura, pero necesita mucha velocidad para girar y para aterrizar.',
      tipoMotor: 'reactor', motorTexto: '2 turborreactores tipo General Electric J85-GE-21: 3 500 lbf (15.6 kN) en seco y 5 000 lbf (22.2 kN) con postcombustión cada uno',
      masaKg: 6055, envergaduraM: 8.13, superficieAlarM2: 17.3, longitudM: 14.45,
      vPerdidaKmh: 246, vPerdidaLimpioKmh: 277, vCruceroKmh: 900, vMaxKmh: 1741, altVMaxM: 11000, machMax: 1.63, vNeKmh: 1300, machNe: 1.72, techoM: 15800,
      ascensoMs: 175, limitesG: [-3, 7.33], trenRetractil: true, postcombustion: true, flaps: true,
      alargamiento: 3.82, cuerdaM: 2.36, oswald: 0.66, cd0: 0.0200, clMax: 0.95, clMaxFlaps: 1.2,
      alfa0: -0.5 * D2R, dAlfa0Flaps: 5 * D2R, cdFlaps: 0.035, cdTren: 0.022, cdFrenos: 0.035,
      machCrit: 0.90, cdOnda: 0.0285, kSuper: 1.6, mPerdida: 18, kPlaca: 0.85,
      cmAlfa: -0.45, cmQ: -9, dAlfaCtl: 0.30, cmPerdida: 0.03,
      clBeta: -0.06, pb2V: 0.09, clpExtra: -0.10, qAleronRef: 1e9,
      cnBeta: 0.12, cnR: -0.28, cnCtl: 0.020, cnAdv: 0.004, cnGiro: 0.010, cyBeta: -0.60,
      empujeSecoN: 31140, empujePcN: 44480, kInstal: 1.0, TR: 1.06, tauMotor: 1.4,
      giroH: 0,
      alturaTrenM: 1.9, alturaPanzaM: 0.75, anguloSueloRad: 0.02, vDescensoMaxMs: 4.0, muRodadura: 0.03, muFreno: 0.35,
      fuentes: [
        { texto: 'Aerospaceweb.org — Northrop F-5 Freedom Fighter / Tiger II (dimensiones, ala 17.2 m², Mach 1.64 a 10 975 m, 34 500 ft/min, techo 15 790 m)', url: 'https://aerospaceweb.org/aircraft/fighter/f5' },
        { texto: 'FAS Military Analysis Network — F-5 (pesos: 9 683 lb vacío, 13 350 lb de combate; crucero máx. sin postcombustión Mach 0.98 a 36 000 ft)', url: 'https://man.fas.org/dod-101/sys/ac/f-5.htm' },
        { texto: 'Wikiwand / Wikipedia (en) — Northrop F-5, especificaciones del F-5E (CD0 = 0.0200, L/D = 10, alargamiento 3.86, Mach 1.63 a 11 000 m)', url: 'https://wikiwand.com/en/Northrop_F-5' },
        { texto: 'Wikipedia (en) — Northrop F-5: la Fuerza Aérea Mexicana recibió 10 F-5E y 2 F-5F en 1982', url: 'https://en.wikipedia.org/wiki/F-5E' },
        { texto: 'Wikipedia (en) — General Electric J85 (J85-GE-21: 3 500 lbf en seco, 5 000 lbf con postcombustión)', url: 'https://en.wikipedia.org/wiki/General_Electric_J85' },
        { texto: 'Warbirds Resource Group — F-5E Tiger II (empuje, 34 400 ft/min, techo 51 800 ft)', url: 'https://vietnam.warbirdsresourcegroup.org/f5freedomfighter-f5especs.html' }
      ]
    },

    avioneta: {
      id: 'avioneta', nombre: 'Avioneta Halcón 222', inspiradoEn: 'avioneta moderna de ala alta tipo Cessna 172S/182T',
      descripcion: 'Monomotor de ala alta, dócil y estable, ideal para aprender. El "Cessna 222" no existe como modelo: se modela con los datos del Cessna 172S Skyhawk SP.',
      tipoMotor: 'helice', motorTexto: 'Bóxer de 4 cilindros tipo Lycoming IO-360-L2A, 180 hp (134 kW), atmosférico; hélice de paso fijo',
      masaKg: 1157, envergaduraM: 11.0, superficieAlarM2: 16.2, longitudM: 8.28,
      vPerdidaKmh: 84, vPerdidaLimpioKmh: 96, vCruceroKmh: 230, vMaxKmh: 233, altVMaxM: 0, vNeKmh: 302, techoM: 4267,
      ascensoMs: 3.7, limitesG: [-1.52, 3.8], trenRetractil: false, postcombustion: false, flaps: true,
      alargamiento: 7.32, cuerdaM: 1.49, oswald: 0.75, cd0: 0.0321, clMax: 1.60, clMaxFlaps: 2.10,
      alfa0: -2.0 * D2R, dAlfa0Flaps: 8 * D2R, cdFlaps: 0.060, cdTren: 0, cdFrenos: 0,
      machCrit: 0.60, cdOnda: 0.05, mPerdida: 24, kPlaca: 0.85,
      cmAlfa: -0.89, cmQ: -12.4, dAlfaCtl: 0.38, cmPerdida: 0.06,
      clBeta: -0.089, pb2V: 0.075, clpExtra: -0.12, qAleronRef: 1e9,
      cnBeta: 0.065, cnR: -0.099, cnCtl: 0.016, cnAdv: 0.012, cnGiro: 0.008, cyBeta: -0.31,
      potenciaW: 134200, altCriticaM: 0, potCritRel: 1, etaHelice: 0.80, empujeEstaticoN: 2450, diametroHeliceM: 1.93,
      tauMotor: 0.5, giroH: 120,
      alturaTrenM: 1.4, alturaPanzaM: 1.4, anguloSueloRad: 0.0, vDescensoMaxMs: 3.5, muRodadura: 0.04, muFreno: 0.35,
      fuentes: [
        { texto: 'AOPA — Cessna 172S, ficha del avión (180 hp, 2 550 lb, ala 174 ft², VNE 163 KIAS, pérdida 48/40 KIAS, 730 ft/min, techo 14 000 ft)', url: 'https://www.aopa.org/go-fly/aircraft-and-ownership/aircraft-fact-sheets/cessna-172' },
        { texto: 'Cessna 172S — Manual de operación del piloto (POH), página de prestaciones y especificaciones (126 kt al nivel del mar, 124 kt al 75 % a 8 500 ft)', url: 'https://www.manualslib.com/manual/1253878/Cessna-172s.html?page=5' },
        { texto: 'Wikipedia (en) — Cessna 172 (alargamiento 7.32, perfil NACA 2412 modificado)', url: 'https://en.wikipedia.org/wiki/Cessna_172' }
      ]
    }
  };

  var FUENTES = [
    { texto: 'Anderson, J. D. — Introduction to Flight, McGraw-Hill (sustentación, resistencia polar, atmósfera estándar, prestaciones)', url: 'https://www.mheducation.com/highered/product/Introduction-to-Flight-Anderson.html' },
    { texto: 'Anderson, J. D. — Aircraft Performance and Design, McGraw-Hill, 1999 (velocidad máxima, ascenso, techo, pendiente de sustentación de Helmbold)', url: 'https://search.library.uitm.edu.my/Record/wils-313183/Description' },
    { texto: 'NASA Glenn Research Center — Beginner\'s Guide to Aeronautics', url: 'https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/' },
    { texto: 'NASA Glenn — Modern Drag Equation: Cd = Cd0 + Cl²/(π·AR·e)', url: 'https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/modern-drag-equation' },
    { texto: 'NASA Glenn — Lift Equation', url: 'https://www.grc.nasa.gov/WWW/K-12/airplane/lifteq.html' },
    { texto: 'NASA Glenn — Earth Atmosphere Model (unidades métricas)', url: 'https://www.grc.nasa.gov/WWW/K-12/airplane/atmosmet.html' },
    { texto: 'NOAA/NASA/USAF — U.S. Standard Atmosphere, 1976 (NASA-TM-X-74335)', url: 'https://ntrs.nasa.gov/citations/19770009539' },
    { texto: 'OACI — Manual de la atmósfera tipo de la OACI, Doc 7488', url: 'https://store.icao.int/en/manual-of-the-icao-standard-atmosphere-extended-to-80-kilometres-262500-feet-doc-7488' },
    { texto: 'Raymer, D. P. — Aircraft Design: A Conceptual Approach, AIAA Education Series (radios de giro para inercias, estimación de resistencia)', url: 'https://search.worldcat.org/title/1048659355' },
    { texto: 'Etkin, B. y Reid, L. D. — Dynamics of Flight: Stability and Control, 3.ª ed., Wiley (ecuaciones de 6 GDL y derivadas de estabilidad)', url: 'https://libcat.library.tamu.edu/Record/in00001677294' },
    { texto: 'Stevens, B. L., Lewis, F. L. y Johnson, E. N. — Aircraft Control and Simulation, 3.ª ed., Wiley (simulación con cuaterniones)', url: 'https://www.mathworks.com/academia/books/aircraft-control-and-simulation-lewis.html' },
    { texto: 'Beard, R. W. y McLain, T. W. — Small Unmanned Aircraft: Theory and Practice, Princeton University Press, 2012 (mezcla sigmoide entre sustentación lineal y placa plana tras la pérdida)', url: 'https://www.mathworks.com/academia/books/small-unmanned-aircraft-beard.html' },
    { texto: 'Gagg, R. F. y Farrar, E. V. — Altitude Performance of Aircraft Engines Equipped with Gear-Driven Superchargers, SAE Technical Paper 340096, 1934 (caída de potencia con la densidad)', url: 'https://saemobilus.sae.org/papers/altitude-performance-aircraft-engines-equipped-gear-driven-superchargers-340096' },
    { texto: 'Mattingly, J. D., Heiser, W. H. y Pratt, D. T. — Aircraft Engine Design, 2.ª ed., AIAA, 2002 (variación del empuje del turborreactor con altitud y Mach)', url: 'https://www.globalspec.com/reference/21931/203279/aircraft-engine-design-second-edition' },
    { texto: 'Gilruth, R. R. y Turner, W. N. — Lateral Control Required for Satisfactory Flying Qualities, NACA Report 715, 1941 (criterio pb/2V ≈ 0.07)', url: 'https://ntrs.nasa.gov/citations/19930091834' },
    { texto: 'Loftin, L. K. — Quest for Performance: The Evolution of Modern Aircraft, NASA SP-468, 1985', url: 'https://ntrs.nasa.gov/citations/19850023776' }
  ];

  var NOTAS = [
    'Cada avión es un cuerpo rígido con 6 grados de libertad: se suman sustentación, resistencia, empuje y peso, y se integran 120 veces por segundo.',
    'La atmósfera es la estándar internacional (ISA): al subir baja la densidad, así que hay menos sustentación, menos potencia y la velocidad indicada es menor que la real.',
    'La sustentación crece con el ángulo de ataque hasta la pérdida; pasado ese ángulo el ala se "despega", cae la sustentación, sube la resistencia y el avión tiembla (bataneo).',
    'La resistencia sigue la polar CD = CD0 + K·CL²: volar lento y con mucho ángulo de ataque también frena. Flaps, tren y frenos de picado añaden resistencia.',
    'Los motores de pistón pierden potencia con la altitud (modelo de Gagg y Farrar); los que tienen compresor la mantienen hasta su altitud crítica. La hélice empuja mucho a baja velocidad y menos al acelerar.',
    'El reactor del Tigre Azteca tarda en acelerar (inercia del compresor), su empuje cae con la altitud y la postcombustión añade cerca de un 43 % de empuje. Activar la postcombustión implica gases a fondo.',
    'Cerca de Mach 1 aparece la resistencia de onda: solo el reactor puede atravesarla. Los aviones de hélice se dañan si superan su velocidad máxima estructural (VNE) en picado.',
    'Si un ala entra en pérdida antes que la otra, el avión alabea y guiña hacia ella (inicio de barrena). Para salir: mando al centro, morro abajo y potencia.',
    'Demasiadas G o demasiada velocidad dañan la estructura poco a poco; solo un abuso sostenido la rompe.',
    'Asistencia: coordina el timón, amortigua los movimientos, nivela las alas al soltar el mando, compensa el cabeceo y limita suavemente el ángulo de ataque y las G. A muy baja velocidad el avión puede entrar en pérdida igualmente.',
    'Para aterrizar: tren abajo, flaps, descenso menor de unos 3 m/s, alas niveladas y morro ligeramente arriba, sobre tierra. El agua, las laderas y las tomas duras destruyen el avión.',
    'La "Avioneta Halcón 222" usa los datos del Cessna 172S: el "Cessna 222" no existe como modelo.',
    'Los datos de cada avión provienen de fichas y manuales públicos; los coeficientes que no se publican se estimaron y se calibraron para igualar velocidad máxima, pérdida, ascenso y techo (ver FISICA.md).'
  ];

  /* ---------- curva CL(α): mezcla sigmoide lineal / placa plana (Beard y McLain) ---------- */
  var gSig = 0;   // salida auxiliar de clFranja: fracción de flujo desprendido (0..1)
  function clFranja(alfa, a0, cla, aSp, aSn, mBl, fp) {
    var x1 = mBl * (alfa - aSp), x2 = mBl * (aSn - alfa), s;
    s = (x1 > 30 ? 1 : (x1 < -30 ? 0 : 1 / (1 + Math.exp(-x1)))) + (x2 > 30 ? 1 : (x2 < -30 ? 0 : 1 / (1 + Math.exp(-x2))));
    s = (s - 0.03) * 1.0416667;                             // soporte compacto: flujo totalmente adherido lejos de la pérdida
    if (s > 1) s = 1; else if (s < 0) s = 0;
    gSig = s;
    return (1 - s) * cla * (alfa - a0) + s * fp;
  }
  function clCurva(av, alfa, flaps, cla, dSp) {   // curva completa (uso fuera del bucle)
    var a0 = av.alfa0 - flaps * av.dAlfa0Flaps;
    return clFranja(alfa, a0, cla, a0 + dSp, a0 - av.dAlfaPerdidaNeg, av.mPerdida, av.kPlaca * Math.sin(2 * alfa));
  }

  /* ---------- pendiente de sustentación (Helmbold + Prandtl-Glauert) ---------- */
  function pendienteCL(av, mach) {
    var AR = av.alargamiento, m = mach < 0.9 ? mach : 0.9;
    var c = 2 * PI * AR / (2 + Math.sqrt(4 + AR * AR * (1 - m * m)));
    if (mach > 0.9) c *= 1 - 0.45 * lim((mach - 0.9) / 0.7, 0, 1);   // transónico/supersónico: cae hacia 4/sqrt(M²-1)
    return c;
  }
  /* ---------- resistencia de onda ---------- */
  function cdOnda(av, mach) {
    var m0 = av.machCrit; if (mach <= m0) return 0;
    var m1 = m0 + 0.18;
    if (mach < m1) { var t = (mach - m0) / 0.18; return av.cdOnda * t * t * (3 - 2 * t); }
    return av.cdOnda / (1 + 0.6 * (mach - m1));
  }
  /* ---------- potencia de pistón con la altitud (Gagg y Farrar) ---------- */
  function factorPotencia(av, h) {   // requiere atm(h) ya evaluada
    if (h <= av.altCriticaM) return av.altCriticaM > 0 ? 1 + (av.potCritRel - 1) * (h < 0 ? 0 : h) / av.altCriticaM : 1;
    var s = aSigma / av.sigmaCrit, k = av.kGagg, f = (1 + k) * s - k;       // Gagg-Farrar: k = 0.132
    return f > 0 ? av.potCritRel * f : 0;
  }
  /* ---------- empuje (N). Requiere atm(h) evaluada. pot 0..1 (real), pc 0..1 ---------- */
  function empuje(av, V, h, pot, pc) {
    if (av.tipoMotor === 'helice') {
      if (pot < 1e-4) return 0;
      var fp = factorPotencia(av, h) * pot; if (fp <= 0) return 0;
      var P = av.potenciaW * fp;
      var T0 = av.empujeEstaticoN * Math.cbrt(aSigma * fp * fp);      // empuje estático ~ (ρ·P²)^(1/3) (disco actuador)
      var Vs = av.etaHelice * P / T0;
      return av.etaHelice * P / Math.cbrt(V * V * V + Vs * Vs * Vs);    // T0 en parado y η·P/V a alta velocidad
    }
    var M = V / aA, x = 1 + 0.2 * M * M, d0 = (aP / P0) * x * x * x * Math.sqrt(x), th0 = (aT / T0K) * x, sm = Math.sqrt(M);
    var fs = 1 - 0.16 * sm, fa = 1 - 0.3 * (th0 - 1) - 0.1 * sm;
    if (th0 > av.TR) { fs -= 24 * (th0 - av.TR) / ((9 + M) * th0); fa -= 1.5 * (th0 - av.TR) / th0; }
    if (fs < 0) fs = 0; if (fa < 0) fa = 0;
    var Ts = av.empujeSecoN * d0 * fs * (0.04 + 0.96 * pot), Ta = av.empujePcN * d0 * fa;
    if (Ta < Ts) Ta = Ts;
    return av.kInstal * (Ts + (Ta - Ts) * pc);
  }

  /* ---------- derivados y calibración al cargar ---------- */
  function picoCL(av, flaps, dSp) {
    var a0 = av.alfa0 - flaps * av.dAlfa0Flaps, mx = -1e9, amx = 0, a, c;
    for (a = a0; a < a0 + 0.9; a += 0.002) { c = clCurva(av, a, flaps, av.cla0, dSp); if (c > mx) { mx = c; amx = a; } }
    gPico = amx - a0; return mx;
  }
  var gPico = 0;
  function resolverPerdida(av, flaps, clObj) {
    var lo = 0.05, hi = 1.2, i, mid;
    for (i = 0; i < 40; i++) { mid = 0.5 * (lo + hi); if (picoCL(av, flaps, mid) < clObj) lo = mid; else hi = mid; }
    return 0.5 * (lo + hi);
  }
  function preparar(av) {
    var b = av.envergaduraM, S = av.superficieAlarM2, m = av.masaKg, L = av.longitudM;
    av.K = 1 / (PI * av.oswald * av.alargamiento);
    if (av.kGagg == null) av.kGagg = 0.132;
    av.cla0 = pendienteCL(av, 0);
    av.dAlfaPerdidaNeg = 0.8 * av.clMax / av.cla0 + 0.03;
    av.dAlfaPerdida = resolverPerdida(av, 0, av.clMax); picoCL(av, 0, av.dAlfaPerdida); av.dPico = gPico;
    if (av.flaps) { av.dAlfaPerdidaFlaps = resolverPerdida(av, 1, av.clMaxFlaps); picoCL(av, 1, av.dAlfaPerdidaFlaps); av.dPicoFlaps = gPico; }
    else { av.dAlfaPerdidaFlaps = av.dAlfaPerdida; av.dPicoFlaps = av.dPico; }
    av.yFranja = 0.22 * b;                                     // brazo de las dos semialas (amortiguamiento de alabeo)
    av.clp = -2 * av.cla0 * 0.22 * 0.22 + av.clpExtra;          // Clp total equivalente
    av.clCtl = -av.pb2V * av.clp;                               // potencia de alerones para la hélice pb/2V deseada
    av.cmCtl = -av.cmAlfa * av.dAlfaCtl;
    // inercias con radios de giro adimensionales (Raymer, tabla 16.1)
    var rx = av.tipoMotor === 'reactor' ? 0.23 : 0.25, ry = 0.38, rz = av.tipoMotor === 'reactor' ? 0.52 : 0.39;
    av.Ialabeo = m * b * b * rx * rx / 4;
    av.Icabeceo = m * L * L * ry * ry / 4;
    av.Iguinada = m * (b + L) * (b + L) / 4 * rz * rz / 4;
    if (av.tipoMotor === 'helice') {
      av.areaDisco = PI * av.diametroHeliceM * av.diametroHeliceM / 4;
      if (av.altCriticaM > 0) { atm(av.altCriticaM); av.sigmaCrit = aSigma; } else av.sigmaCrit = 1;
    } else av.areaDisco = 0;
    av.peso = m * G0;
    av.vS1 = Math.sqrt(2 * av.peso / (RHO0 * S * av.clMax));          // pérdida limpia (EAS, m/s)
    av.vS0 = Math.sqrt(2 * av.peso / (RHO0 * S * av.clMaxFlaps));     // pérdida con flaps
    av.qFlaps = 0.5 * RHO0 * av.vS1 * av.vS1 * 3.2;                     // ~1.8 veces la velocidad de pérdida limpia (VFE aproximada)
    av.qElevRef = 0.5 * RHO0 * av.vS1 * av.vS1 * av.limitesG[1] * 1.9; // presión dinámica a la que la fuerza de palanca reduce a la mitad el recorrido útil
    av.qElevRefNeg = av.qElevRef * (1 - av.limitesG[0]) / (1 + av.limitesG[1]);
  }
  for (var _k in AVIONES) preparar(AVIONES[_k]);

  /* ====================== ESTADO ====================== */
  function crearTelemetria() {
    return { vAireMs: 0, vIndicadaKmh: 0, altitudM: 0, alturaSobreSueloM: 0, vVerticalMs: 0, alfaGrados: 0, betaGrados: 0,
      cargaG: 1, mach: 0, potenciaReal: 0, rpm: 0, perdida: false, avisoPerdida: false, sobrevelocidad: false, sobrecarga: false,
      enSuelo: false, choque: null, danio: 0, avisos: [] };
  }

  function ponerActitud(q, rumbo, cabeceo) {      // alas niveladas
    var sy = Math.sin(-rumbo / 2), cy = Math.cos(-rumbo / 2), sx = Math.sin(cabeceo / 2), cx = Math.cos(cabeceo / 2);
    q[0] = cy * sx; q[1] = sy * cx; q[2] = -sy * sx; q[3] = cy * cx;
  }

  function crearEstado(id, op) {
    var av = AVIONES[id] || AVIONES.avioneta; op = op || {};
    var p = op.pos || [0, 1000, 0], rumbo = +op.rumboRad || 0;
    atm(p[1]);
    var V = op.velocidad != null ? +op.velocidad : av.vCruceroKmh / 3.6;
    var vMin = 1.12 * av.vS1 / Math.sqrt(aSigma); if (!(V > vMin)) V = vMin;
    // equilibrio: L + T·sen α = W ; T·cos α = D  (iteración de punto fijo)
    var S = av.superficieAlarM2, qd = 0.5 * aRho * V * V, M = V / aA, cla = pendienteCL(av, M), K = av.K * (1 + (av.kSuper || 0) * (M > 0.9 ? M - 0.9 : 0));
    var alfa = 0, CL = 0, T = 0, i, CD;
    for (i = 0; i < 8; i++) {
      CL = (av.peso - T * Math.sin(alfa)) / (qd * S);
      alfa = av.alfa0 + CL / cla;
      CD = av.cd0 + K * CL * CL + cdOnda(av, M);
      T = qd * S * CD / Math.cos(alfa);
    }
    var aTope = av.alfa0 + av.dPico * av.cla0 / cla - 0.04; if (alfa > aTope) alfa = aTope;
    var lo = 0, hi = 1, potNec;                              // potencia necesaria (el empuje no es lineal con el mando)
    for (i = 0; i < 24; i++) { potNec = 0.5 * (lo + hi); if (empuje(av, V, p[1], potNec, 0) < T) lo = potNec; else hi = potNec; }
    potNec = 0.5 * (lo + hi);
    var pot = op.potencia != null ? lim(+op.potencia, 0, 1) : potNec;
    var e = {
      id: av.id, pos: [+p[0] || 0, +p[1] || 0, +p[2] || 0],
      vel: [V * Math.sin(rumbo), 0, -V * Math.cos(rumbo)],
      q: [0, 0, 0, 1], w: [0, 0, 0],
      pot: pot, pc: 0, flaps: 0, tren: av.trenRetractil ? 0 : 1, freno: 0,
      alfaTrim: alfa, dAlfaCmd: 0, enSuelo: false, rumbo: rumbo, cabeceo: alfa, vSuelo: 0,
      danio: 0, causaDanio: 0, destruido: false, t: 0, semilla: 123456789, raf: [0, 0, 0, 0],
      potenciaEquilibrio: potNec, textoDanio: '', pctDanio: -1, tel: crearTelemetria()
    };
    ponerActitud(e.q, rumbo, alfa);
    var tel = e.tel;
    tel.vAireMs = V; tel.vIndicadaKmh = V * Math.sqrt(aSigma) * 3.6; tel.altitudM = e.pos[1]; tel.alturaSobreSueloM = e.pos[1];
    tel.alfaGrados = alfa / D2R; tel.mach = M; tel.potenciaReal = pot; tel.rpm = pot;
    return e;
  }

  /* ====================== PASO DE SIMULACIÓN ====================== */
  var CERO3 = [0, 0, 0];
  var MSG_G = 'Estructura rota por exceso de G', MSG_V = 'Estructura rota por exceso de velocidad';

  function chocar(est, motivo) {
    var tel = est.tel;
    est.destruido = true; est.danio = 1; tel.choque = motivo; tel.danio = 1;
    est.vel[0] = est.vel[1] = est.vel[2] = 0; est.w[0] = est.w[1] = est.w[2] = 0;
    tel.vVerticalMs = 0; tel.cargaG = 0;
    return tel;
  }

  function paso(est, ctl, dt, ent) {
    var tel = est.tel;
    if (est.destruido) return tel;
    dt = +dt; if (!(dt > 0)) return tel;
    if (dt > 0.25) dt = 0.25;
    ctl = ctl || CTL0; ent = entornoNormal(ent || ENT0);
    if (dt <= 0.0125) { subpaso(est, ctl, dt, ent); return tel; }
    var n = Math.ceil(dt * 120 - 1e-6), h = dt / n, i;
    for (i = 0; i < n && !est.destruido; i++) subpaso(est, ctl, h, ent);
    return tel;
  }
  var CTL0 = { cabeceo: 0, alabeo: 0, guinada: 0, potencia: 0, postcombustion: false, flaps: 0, tren: true, frenos: false, asistencia: false };
  var ENT0 = { alturaSuelo: null, esAgua: null, viento: CERO3, turbulencia: 0 };
  // El entorno admite funciones (x, z) o valores fijos: alturaSuelo como número y esAgua como booleano.
  var ENTN = { alturaSuelo: null, esAgua: null, viento: CERO3, turbulencia: 0 }, sueloFijo = 0;
  function fSueloFijo() { return sueloFijo; }
  function fAguaFija() { return true; }
  function entornoNormal(ent) {
    var a = ent.alturaSuelo, w = ent.esAgua, fa = typeof a === 'function', fw = typeof w === 'function';
    if ((fa || a == null) && (fw || !w)) return ent;
    if (fa) ENTN.alturaSuelo = a; else if (a == null) ENTN.alturaSuelo = null; else { sueloFijo = +a; ENTN.alturaSuelo = fSueloFijo; }
    ENTN.esAgua = fw ? w : (w ? fAguaFija : null);
    ENTN.viento = ent.viento; ENTN.turbulencia = ent.turbulencia;
    return ENTN;
  }

  function subpaso(est, ctl, dt, ent) {
    var av = AVIONES[est.id], tel = est.tel, pos = est.pos, vel = est.vel, q = est.q, w = est.w, raf = est.raf, avisos = tel.avisos;
    var S = av.superficieAlarM2, b = av.envergaduraM, c = av.cuerdaM, masa = av.masaKg, W = av.peso;
    var asis = !!ctl.asistencia;
    var cab = lim(+ctl.cabeceo || 0, -1, 1), ala = lim(+ctl.alabeo || 0, -1, 1), gui = lim(+ctl.guinada || 0, -1, 1);
    var potCtl = lim(+ctl.potencia || 0, 0, 1), frenosCtl = !!ctl.frenos;
    var x, d, i;
    est.t += dt;

    /* ---- actuadores con inercia: flaps, tren, frenos aerodinámicos, motor ---- */
    x = av.flaps ? lim(+ctl.flaps || 0, 0, 1) : 0; est.flaps += lim(x - est.flaps, -0.35 * dt, 0.35 * dt);
    x = av.trenRetractil ? (ctl.tren ? 1 : 0) : 1; est.tren += lim(x - est.tren, -0.4 * dt, 0.4 * dt);
    x = (frenosCtl && !est.enSuelo && av.cdFrenos > 0) ? 1 : 0; est.freno += lim(x - est.freno, -1.5 * dt, 1.5 * dt);
    var pcOn = !!ctl.postcombustion && av.postcombustion;
    if (ctl.motorApagado) pcOn = false;
    x = ctl.motorApagado ? 0 : (pcOn ? 1 : potCtl);
    d = av.tipoMotor === 'reactor' ? av.tauMotor * (1 + 1.2 * (1 - est.pot)) : av.tauMotor;   // el reactor acelera más lento desde ralentí
    est.pot += (x - est.pot) * (dt < d ? dt / d : 1);
    x = (pcOn && est.pot > 0.9) ? 1 : 0; est.pc += lim(x - est.pc, -2.5 * dt, 1.6 * dt);
    var pot = est.pot;

    /* ---- atmósfera ---- */
    atm(pos[1]);
    var rho = aRho, sqSigma = Math.sqrt(aSigma);

    /* ---- suelo bajo el avión ---- */
    var fS = ent.alturaSuelo, hs = fS ? +fS(pos[0], pos[2]) : -1e9; if (hs !== hs) hs = -1e9;
    var hTren = av.alturaPanzaM + (av.alturaTrenM - av.alturaPanzaM) * est.tren;

    /* ---- ruido pseudoaleatorio barato (LCG) y ráfagas tipo Dryden de primer orden ---- */
    var sem = est.semilla, n1, n2, n3, n4;
    sem = (Math.imul(sem, 1664525) + 1013904223) | 0; n1 = sem / 2147483648;
    sem = (Math.imul(sem, 1664525) + 1013904223) | 0; n2 = sem / 2147483648;
    var turb = +ent.turbulencia || 0, vi = ent.viento || CERO3;

    if (est.enSuelo) { est.semilla = sem; rodar(est, av, ctl, dt, ent, hs, cab, gui, frenosCtl, pot, vi); return; }

    var vax = vel[0] - (+vi[0] || 0), vay = vel[1] - (+vi[1] || 0), vaz = vel[2] - (+vi[2] || 0);
    if (turb > 0) {
      sem = (Math.imul(sem, 1664525) + 1013904223) | 0; n3 = sem / 2147483648;
      sem = (Math.imul(sem, 1664525) + 1013904223) | 0; n4 = sem / 2147483648;
      var Vt = tel.vAireMs > 20 ? tel.vAireMs : 20, kf = Vt / 280 * dt, sg = turb * 2.2 * Math.sqrt(6 * kf);   // σ·sqrt(2·a·dt)·sqrt(3)
      if (kf > 1) kf = 1;
      raf[0] += -raf[0] * kf + sg * n1; raf[1] += -raf[1] * kf + sg * n2 * 0.8; raf[2] += -raf[2] * kf + sg * n3;
      raf[3] += -raf[3] * kf * 3 + sg * n4 * 0.035;       // gradiente lateral de ráfaga -> alabeo (rad/s equivalente)
      vax -= raf[0]; vay -= raf[1]; vaz -= raf[2];
    } else { raf[0] = raf[1] = raf[2] = raf[3] = 0; }
    est.semilla = sem;

    /* ---- matriz cuerpo->mundo ---- */
    var qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    var r00 = 1 - 2 * (qy * qy + qz * qz), r01 = 2 * (qx * qy - qz * qw), r02 = 2 * (qx * qz + qy * qw);
    var r10 = 2 * (qx * qy + qz * qw), r11 = 1 - 2 * (qx * qx + qz * qz), r12 = 2 * (qy * qz - qx * qw);
    var r20 = 2 * (qx * qz - qy * qw), r21 = 2 * (qy * qz + qx * qw), r22 = 1 - 2 * (qx * qx + qy * qy);

    /* ---- velocidad aerodinámica en ejes cuerpo, α y β ---- */
    var vbx = r00 * vax + r10 * vay + r20 * vaz, vby = r01 * vax + r11 * vay + r21 * vaz, vbz = r02 * vax + r12 * vay + r22 * vaz;
    var V = Math.sqrt(vbx * vbx + vby * vby + vbz * vbz), Vd = V > 8 ? V : 8, u = -vbz;
    var alfa = (V > 0.5) ? Math.atan2(-vby, u) : 0, sb = V > 0.5 ? vbx / V : 0;
    var Vxz = Math.sqrt(vby * vby + vbz * vbz), sa, ca;
    if (Vxz > 0.01) { sa = -vby / Vxz; ca = u / Vxz; } else { sa = 0; ca = 1; }
    var qd = 0.5 * rho * V * V, mach = V / aA;
    var flaps = est.flaps; if (qd > av.qFlaps) flaps *= av.qFlaps / qd;     // los flaps ceden con la presión dinámica (momento de charnela limitado)

    /* ---- sustentación: dos semialas (franjas) con α y velocidad locales ---- */
    var cla = pendienteCL(av, mach), rel = av.cla0 / cla;
    var a0 = av.alfa0 - flaps * av.dAlfa0Flaps;
    var aSp = a0 + (av.dAlfaPerdida + (av.dAlfaPerdidaFlaps - av.dAlfaPerdida) * flaps) * rel;
    var aPk = a0 + (av.dPico + (av.dPicoFlaps - av.dPico) * flaps) * rel;
    var aSn = a0 - av.dAlfaPerdidaNeg * rel;
    var pA = -w[2], qA = w[0], rA = -w[1];                 // alabeo a la derecha, cabeceo arriba, guiñada a la derecha
    var yF = av.yFranja, dAl = lim((pA + raf[3]) * yF / Vd, -0.35, 0.35), eps = lim(rA * yF / Vd, -0.25, 0.25);
    var fp = av.kPlaca * 2 * sa * ca, mBl = av.mPerdida;
    var clD = clFranja(alfa + dAl, a0, cla, aSp, aSn, mBl, fp), sigD = gSig;
    var clI = clFranja(alfa - dAl, a0, cla, aSp, aSn, mBl, fp), sigI = gSig;
    var CL = 0.5 * (clD * (1 - 2 * eps) + clI * (1 + 2 * eps)), sig = 0.5 * (sigD + sigI);
    var clFr = -(yF / b) * 0.5 * (clD * (1 - 2 * eps) - clI * (1 + 2 * eps));
    if (clFr * pA > 0) clFr *= asis ? 0.15 : 0.35;          // autorrotación atenuada para que la barrena sea suave

    /* ---- resistencia ---- */
    var K = av.K;
    if (av.kSuper && mach > 0.9) K *= 1 + av.kSuper * (mach - 0.9);
    x = pos[1] - hs;                                         // altura del ala sobre el terreno
    if (x < b) { x = 16 * (x > 0 ? x : 0) / b; x = x * x; K *= x / (1 + x); }               // efecto suelo (McCormick)
    var CD = av.cd0 + flaps * av.cdFlaps + (av.trenRetractil ? est.tren * av.cdTren : 0) + est.freno * av.cdFrenos +
      cdOnda(av, mach) + 0.6 * sb * sb + (1 - sig) * K * CL * CL + sig * 1.8 * sa * sa;
    var T = ctl.motorApagado ? 0 : empuje(av, V, pos[1], pot, est.pc);
    if (av.areaDisco > 0 && pot < 0.25) CD += (1 - 4 * pot) * 0.05 * av.areaDisco / S;      // hélice en molinete (solo cerca del ralentí)

    /* ---- fuerzas en ejes cuerpo ---- */
    var qS = qd * S, Lf = qS * CL, Df = qS * CD, Yf = qS * av.cyBeta * sb, iv = V > 0.01 ? 1 / V : 0;
    var fbx = Yf - Df * vbx * iv, fby = Lf * ca - Df * vby * iv, fbz = -Lf * sa - Df * vbz * iv - T;
    var nG = fby / W;

    /* ---- mandos y asistencia ---- */
    var qc = qd; if (av.areaDisco > 0 && T > 0) qc += 0.6 * T / av.areaDisco;                 // soplado de la hélice sobre la cola
    var claq = qS * cla / W;                                // G por radián de α
    var kAm = asis ? 1.7 : 1, guiEf = gui, alaEf = ala, aTrim = est.alfaTrim, cmLim = 0, rRef = rA;
    // fuerza de palanca: menos recorrido útil a alta velocidad (y menos aún empujando, donde el límite de G es menor)
    var kE = 1 / (1 + qd / (cab >= 0 ? av.qElevRef : av.qElevRefNeg)), cabEf = cab * kE;
    var vInd = V * sqSigma, b2V = b / (2 * Vd), c2V = c / (2 * Vd);
    if (asis) {
      // 1) compensación automática: con el mando suelto mantiene la trayectoria (n = cos γ / cos φ)
      var vh = Math.sqrt(vel[0] * vel[0] + vel[2] * vel[2]), vt = Math.sqrt(vh * vh + vel[1] * vel[1]);
      if (claq > 0.3 && vt > 5) {
        // n = cos γ / cos μ, con μ el alabeo alrededor del vector velocidad (hasta 60°); así la trayectoria no deriva
        var nObj = vh / vt, cmu = nObj > 0.05 ? (r11 * ca - r12 * sa) / nObj : r11;
        if (cmu > 0.5) nObj /= cmu; else if (cmu > 0) nObj *= 1 + 2 * cmu;
        // G que habría con el mando suelto = G medida menos el incremento pedido con el mando (paso anterior)
        var nNeutro = (fby * ca - fbz * sa) / W - claq * est.dAlfaCmd;
        // ganancia limitada por el amortiguamiento del modo de corto periodo (2ζω ≈ Mq/I + Lα/mV) para no excitarlo
        x = 0.35 * (qS * c * c2V * kAm * -av.cmQ / av.Icabeceo + qS * cla / (masa * Vd)); if (x > 1.6) x = 1.6;
        aTrim += lim((nObj - nNeutro) / claq, -0.06, 0.06) * dt * x * (1 - sig);
        // anticipación: al cambiar la velocidad, el α de 1 G cambia como 1/q (dα/dt = −2·(α − α0)·V̇/V)
        aTrim -= (aTrim - a0) * lim(2 * (-(fby * sa + fbz * ca) / masa - G0 * vel[1] / vt) / Vd, -0.2, 0.2) * dt * (1 - sig);
      }
      // protección de velocidad: con el mando suelto no pasa del CL de ~1.25 veces la velocidad de pérdida
      x = a0 + 0.64 * (aPk - a0); if (aTrim > x) aTrim = x; x = aSn + 0.05; if (aTrim < x) aTrim = x;
      est.alfaTrim = aTrim;
      // 2) límite suave de α y de G; a muy baja velocidad se permite llegar a la pérdida
      var lento = 1 - suave(1.05, 1.3, vInd / (av.vS1 + (av.vS0 - av.vS1) * flaps));
      var aMax = aPk - 0.012 + lento * (aSp - aPk + 0.05), aMin = aSn + 0.02;
      if (claq > 0.05) {
        x = a0 + 0.86 * av.limitesG[1] / claq; if (x < aMax) aMax = x; x = a0 + 0.86 * av.limitesG[0] / claq; if (x > aMin) aMin = x;
        // limitador de G: si α supera el correspondiente al 95 % del límite, momento recuperador adicional
        x = a0 + 0.95 * av.limitesG[1] / claq; if (alfa > x) cmLim = 3 * av.cmAlfa * (alfa - x);
        else { x = a0 + 0.95 * av.limitesG[0] / claq; if (alfa < x) cmLim = 3 * av.cmAlfa * (alfa - x); }
      }
      var aEq = aTrim + cabEf * av.dAlfaCtl;
      if (cab >= 0) { x = aMax > aTrim ? aTrim + cab * (aMax - aTrim) : aTrim; if (aEq > x) aEq = x; }
      else { x = aMin < aTrim ? aTrim + cab * (aTrim - aMin) : aTrim; if (aEq < x) aEq = x; }
      est.dAlfaCmd = aEq - aTrim;
      // anticipa el amortiguamiento de cabeceo de la maniobra estacionaria (q = Δn·g/V) para alcanzar el α pedido
      x = (aEq - aTrim) * (1 + kAm * av.cmQ * c2V * claq * G0 / (Vd * av.cmAlfa));
      cabEf = lim(x / av.dAlfaCtl * (qc > 1 ? qd / qc : 1), -1.3, 1.3);
      // 3) coordinación del timón y 4) nivelación de alas sin entrada
      guiEf = lim(gui + 5 * sb, -1, 1);
      rRef = rA - pA * lim(alfa, -0.3, 0.3);                // alabeo alrededor del vector velocidad (r = p·tan α)
      x = nG - 1; if (x < 0) x = -x; ala *= 1 / (1 + 0.12 * x); alaEf = ala;   // menos régimen de alabeo bajo G
      var libre = 1 - suave(0.03, 0.2, ala < 0 ? -ala : ala);
      if (libre > 0 && r12 > -0.9 && r12 < 0.9) {            // no nivelar con el morro casi vertical
        var phi = Math.atan2(-r10, r11);
        alaEf = ala + libre * lim(-1.3 * phi - 0.5 * pA, -0.6, 0.6) * (1 - sig);
      }
    }

    /* ---- momentos (convención aeronáutica: Lr alabeo dcha., Mp morro arriba, Nn morro a la dcha.) ---- */
    var dA = alfa - aTrim; if (dA > 0.6) dA = 0.6; else if (dA < -0.6) dA = -0.6;
    var kRig = qd / av.qAleronRef; kRig = 1 / (1 + kRig * kRig);
    var Mp = S * c * (qd * (av.cmAlfa * dA + kAm * av.cmQ * qA * c2V + cmLim - av.cmPerdida * sig * (alfa > 0 ? 1 : -1)) + qc * av.cmCtl * cabEf);
    var Lr = qS * b * (clFr + av.clBeta * sb + av.clCtl * alaEf * kRig + (av.clpExtra * (1 + 3 * sig) - (asis ? 0.05 : 0)) * pA * b2V);
    var Nn = S * b * (qd * (av.cnBeta * sb + av.cnR * (1 + 2 * sig) * (rA + (kAm - 1) * rRef) * b2V + av.cnGiro * (sigD - sigI) - av.cnAdv * alaEf * kRig * CL) + qc * av.cnCtl * guiEf);
    if (sig > 0.08) {                                       // bataneo en la pérdida
      Mp += qS * c * 0.05 * sig * n1; Lr += qS * b * 0.006 * sig * n2;
    }
    var tx = Mp, ty = -Nn, tz = -Lr;
    if (av.giroH) { x = av.giroH * (0.3 + 0.7 * pot) * (asis ? 0.3 : 1); tx += x * w[1]; ty -= x * w[0]; }   // par giroscópico de hélice/motor rotativo

    /* ---- integración (Euler semi-implícito) ---- */
    var Ix = av.Icabeceo, Iy = av.Iguinada, Iz = av.Ialabeo, wx = w[0], wy = w[1], wz = w[2];
    wx += dt * (tx - (Iz - Iy) * wy * wz) / Ix;
    wy += dt * (ty - (Ix - Iz) * wz * w[0]) / Iy;
    wz += dt * (tz - (Iy - Ix) * w[0] * w[1]) / Iz;
    wx = lim(wx, -5, 5); wy = lim(wy, -4, 4); wz = lim(wz, -8, 8);
    w[0] = wx; w[1] = wy; w[2] = wz;
    var hd = 0.5 * dt;
    var nqx = qx + hd * (qw * wx + qy * wz - qz * wy), nqy = qy + hd * (qw * wy - qx * wz + qz * wx),
      nqz = qz + hd * (qw * wz + qx * wy - qy * wx), nqw = qw + hd * (-qx * wx - qy * wy - qz * wz);
    x = 1 / Math.sqrt(nqx * nqx + nqy * nqy + nqz * nqz + nqw * nqw);
    q[0] = nqx * x; q[1] = nqy * x; q[2] = nqz * x; q[3] = nqw * x;

    var im = 1 / masa;
    var ax = (r00 * fbx + r01 * fby + r02 * fbz) * im, ay = (r10 * fbx + r11 * fby + r12 * fbz) * im - G0, az = (r20 * fbx + r21 * fby + r22 * fbz) * im;
    vel[0] += ax * dt; vel[1] += ay * dt; vel[2] += az * dt;
    pos[0] += vel[0] * dt; pos[1] += vel[1] * dt; pos[2] += vel[2] * dt;

    /* ---- límites estructurales ---- */
    var gPos = av.limitesG[1], gNeg = av.limitesG[0], exc = 0;
    if (nG > gPos) exc = nG / gPos - 1; else if (nG < gNeg) exc = (gNeg - nG) / gPos;     // exceso relativo al límite positivo
    var sobreG = exc > 0, vNe = av.vNeKmh / 3.6, sobreV = vInd > vNe || (av.machNe ? mach > av.machNe : false);
    if (exc > 0.10) { est.danio += dt * (exc - 0.10) * 1.8; est.causaDanio = 1; }
    x = vInd / vNe; if (av.machNe && mach / av.machNe > x) x = mach / av.machNe;
    if (x > 1.10) { est.danio += dt * (x - 1.10) * 1.2; est.causaDanio = 2; }

    /* ---- telemetría ---- */
    tel.vAireMs = V; tel.vIndicadaKmh = vInd * 3.6; tel.altitudM = pos[1]; tel.vVerticalMs = vel[1];
    tel.alfaGrados = alfa / D2R; tel.betaGrados = Math.asin(lim(sb, -1, 1)) / D2R; tel.cargaG = nG; tel.mach = mach;
    tel.potenciaReal = pot;
    tel.rpm = ctl.motorApagado ? lim(0.12 * vInd / vNe, 0, 0.3) : av.tipoMotor === 'reactor' ? 0.45 + 0.55 * pot : lim(0.2 + 0.68 * pot + 0.12 * vInd / vNe, 0, 1);
    tel.perdida = V > 3 && (alfa > aSp - 0.012 || alfa < aSn + 0.012);
    tel.avisoPerdida = V > 3 && (alfa > aPk - 0.045 || alfa < aSn + 0.05);
    tel.sobrevelocidad = sobreV; tel.sobrecarga = sobreG; tel.enSuelo = false; tel.danio = est.danio > 1 ? 1 : est.danio;
    avisos.length = 0;
    if (est.danio > 0.02) avisos.push(textoDanio(est));
    if (est.freno > 0.5) avisos.push(av.tipoMotor === 'reactor' ? 'Aerofreno fuera' : 'Frenos de picado fuera');
    if (est.pc > 0.5) avisos.push('Postcombustión');

    /* ---- rotura estructural ---- */
    if (est.danio >= 1) { chocar(est, est.causaDanio === 2 ? MSG_V : MSG_G); return; }

    /* ---- contacto con la superficie ---- */
    hs = fS ? +fS(pos[0], pos[2]) : -1e9; if (hs !== hs) hs = -1e9;
    var hBajo = pos[1] - hTren - hs;
    tel.alturaSobreSueloM = hBajo;
    if (av.trenRetractil && est.tren < 0.5 && hBajo < 150 && vel[1] < -0.5 && vInd < 1.7 * av.vS1 && !(ent.esAgua && ent.esAgua(pos[0], pos[2]))) avisos.push('¡Baja el tren!');
    if (hBajo <= 0) contacto(est, av, ent, hs, hTren);
  }

  function textoDanio(est) {
    var p = Math.round(est.danio * 10) * 10; if (p > 100) p = 100; if (p < 10) p = 10;
    if (p !== est.pctDanio) { est.pctDanio = p; est.textoDanio = 'Daño estructural ' + p + ' %'; }
    return est.textoDanio;
  }

  /* ---------- primer contacto con tierra o agua ---------- */
  function contacto(est, av, ent, hs, hTren) {
    var pos = est.pos, vel = est.vel, q = est.q, tel = est.tel, fS = ent.alturaSuelo;
    var vTot = Math.sqrt(vel[0] * vel[0] + vel[1] * vel[1] + vel[2] * vel[2]), kmh = Math.round(vTot * 3.6);
    pos[1] = hs + hTren; tel.altitudM = pos[1]; tel.alturaSobreSueloM = 0;
    // normal del terreno por diferencias finitas
    // (5-dic) diferencias centrales de 6 m: con 2 m hacia un solo lado, los pliegues del relieve y el
    // escalón del borde de la carretera daban pendientes falsas que sumaban la velocidad horizontal
    var dx = (fS(pos[0] + 6, pos[2]) - fS(pos[0] - 6, pos[2])) / 2, dz = (fS(pos[0], pos[2] + 6) - fS(pos[0], pos[2] - 6)) / 2;
    if (dx !== dx) dx = 0; if (dz !== dz) dz = 0;
    var gx = dx / 6, gz = dz / 6, inv = 1 / Math.sqrt(1 + gx * gx + gz * gz), nx = -gx * inv, ny = inv, nz = -gz * inv;
    var vn = -(vel[0] * nx + vel[1] * ny + vel[2] * nz);          // velocidad de cierre normal al terreno
    if (ent.esAgua && ent.esAgua(pos[0], pos[2])) {
      return chocar(est, vn > 8 || vTot > 90 ? 'Impacto contra el agua a ' + kmh + ' km/h' : 'Amerizaje: este avión no flota');
    }
    if (vn < 0) return;                                          // rozando un terreno que se aleja: solo se corrige la altura
    // en terreno casi plano (pendiente < 10 %) cuenta el descenso que marca el variómetro; en laderas, el cierre contra el suelo
    var vBaja = vel[1] < 0 ? -vel[1] : 0, vd = ny >= 0.995 ? vBaja : vn;
    var qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    var fx = -2 * (qx * qz + qy * qw), fy = -2 * (qy * qz - qx * qw), fz = -(1 - 2 * (qx * qx + qy * qy));   // morro en el mundo
    var r10 = 2 * (qx * qy + qz * qw), r11 = 1 - 2 * (qx * qx + qz * qz);
    var fh = Math.sqrt(fx * fx + fz * fz);
    if (vd > 2.2 * av.vDescensoMaxMs || fh < 0.3) return chocar(est, 'Impacto contra el terreno a ' + kmh + ' km/h');
    if (ny < 0.94) return chocar(est, 'Impacto contra una ladera a ' + kmh + ' km/h');
    if (est.tren < 0.95) return chocar(est, 'Aterrizaje con tren arriba');
    // (6-dic, Jorge) mensajes coherentes con lo que se ve en pantalla: el vario con su signo tal como lo marca el HUD (sin "−0.0"),
    // y si el golpe vino de la ladera que sube (no del descenso) se dice así, con la pendiente, en vez de compararlo con el vario
    if (vd > av.vDescensoMaxMs) {
      var vMax = av.vDescensoMaxMs.toFixed(1), vy = vel[1], varioTxt = (vy < 0.05 && vy > -0.05) ? '0.0' : (vy < 0 ? '−' : '') + (vy < 0 ? -vy : vy).toFixed(1);
      if (vd > vBaja + 1) return chocar(est, 'Chocaste contra la subida del terreno: tu vario marcaba ' + varioTxt + ' m/s, pero el suelo subía (pendiente de ' + Math.round(Math.sqrt(1 / (ny * ny) - 1) * 100) + ' %) y se te vino encima: el tren lo golpeó a ' + vd.toFixed(1) + ' m/s y solo aguanta ' + vMax + ' m/s. En terreno que sube, toca siguiendo la pendiente con el morro un poco arriba');
      return chocar(est, 'Toma demasiado dura: tocaste con el vario en −' + vd.toFixed(1) + ' m/s y este avión aguanta hasta −' + vMax + ' m/s');
    }
    var hx = fx / fh, hz = fz / fh, pend = Math.atan(hx * gx + hz * gz), cabeceo = Math.asin(lim(fy, -1, 1)) - pend;
    var alabeo = Math.atan2(-r10, r11);
    if (alabeo > 0.26 || alabeo < -0.26) return chocar(est, 'Tocó tierra con un ala: demasiado alabeo');
    if (cabeceo < -0.10) return chocar(est, 'Impacto de morro contra el suelo');
    var vLat = vel[0] * hz - vel[2] * hx; if (vLat < 0) vLat = -vLat;
    if (vLat > 12) return chocar(est, 'El tren cedió por deriva lateral');
    // toma válida: pasa a rodar
    est.enSuelo = true;
    est.rumbo = Math.atan2(hx, -hz);
    est.cabeceo = Math.asin(lim(fy, -1, 1));
    est.vSuelo = vel[0] * hx + vel[2] * hz;
    est.w[0] = est.w[1] = est.w[2] = 0;
    tel.enSuelo = true;
  }

  /* ---------- rodaje en tierra (modelo cinemático con fuerzas longitudinales) ---------- */
  function rodar(est, av, ctl, dt, ent, hs, cab, gui, frenos, pot, vi) {
    var pos = est.pos, vel = est.vel, tel = est.tel, fS = ent.alturaSuelo, avisos = tel.avisos;
    var S = av.superficieAlarM2, W = av.peso, hTren = av.alturaTrenM;
    var psi = est.rumbo, sps = Math.sin(psi), cps = Math.cos(psi), v = est.vSuelo, hx = sps, hz = -cps;
    if (ent.esAgua && ent.esAgua(pos[0], pos[2])) { chocar(est, 'El avión se metió al agua'); return; }
    // pendiente del terreno a lo largo del rumbo
    var h2 = fS ? +fS(pos[0] + hx * 4, pos[2] + hz * 4) : hs; if (h2 !== h2) h2 = hs;
    var tg = (h2 - hs) / 4, pend = Math.atan(tg), kmh = Math.round((v < 0 ? -v : v) * 3.6);
    if ((tg > 0.45 || tg < -0.7) && (v > 8 || v < -8)) { chocar(est, 'Impacto contra una ladera a ' + kmh + ' km/h'); return; }
    // aerodinámica simplificada
    var va = v - ((+vi[0] || 0) * hx + (+vi[2] || 0) * hz), Vd = va > 0 ? va : 0, qd = 0.5 * aRho * Vd * Vd, mach = Vd / aA;
    var flaps = est.flaps, cla = av.cla0, a0 = av.alfa0 - flaps * av.dAlfa0Flaps;
    var dSp = av.dAlfaPerdida + (av.dAlfaPerdidaFlaps - av.dAlfaPerdida) * flaps, aSp = a0 + dSp;
    var alfa = est.cabeceo - pend;
    var CL = clFranja(alfa, a0, cla, aSp, a0 - av.dAlfaPerdidaNeg, av.mPerdida, av.kPlaca * Math.sin(2 * alfa)), sig = gSig;
    var xg = 16 * hTren / av.envergaduraM; xg = xg * xg; xg = xg / (1 + xg);                 // efecto suelo sobre la resistencia inducida
    var CD = av.cd0 + flaps * av.cdFlaps + (av.trenRetractil ? av.cdTren : 0) + cdOnda(av, mach) + (1 - sig) * av.K * xg * CL * CL + sig * 1.8 * Math.sin(alfa) * Math.sin(alfa);
    var T = ctl.motorApagado ? 0 : empuje(av, Vd, pos[1], pot, est.pc), L = qd * S * CL, D = qd * S * CD;
    var cg = Math.cos(pend), N = W * cg - L - T * Math.sin(alfa);
    // ¿despega?
    if (N <= 0 && v > 0.6 * av.vS0) {
      est.enSuelo = false; tel.enSuelo = false;
      vel[0] = v * hx * cg; vel[1] = v * Math.sin(pend) + 0.05; vel[2] = v * hz * cg;
      est.w[0] = est.w[1] = est.w[2] = 0;
      ponerActitud(est.q, psi, est.cabeceo);
      est.alfaTrim = lim(alfa, a0 + 0.02, a0 + av.dPico - 0.04); est.dAlfaCmd = 0;
      pos[1] += 0.02;
      return;
    }
    if (N < 0) N = 0;
    var mu = av.muRodadura + (frenos ? av.muFreno : 0), Fr = mu * N;
    var a = (T * Math.cos(alfa) - D) / av.masaKg - G0 * Math.sin(pend), dv = Fr / av.masaKg * dt;
    // (8-dic, Jorge) parado, el avión no arranca hasta que el empuje vence la fricción de arranque (1.5 veces la de rodadura): con el motor casi en ralentí no se arrastra
    if (v === 0 && T * Math.cos(alfa) - D < 1.5 * Fr && Math.abs(G0 * Math.sin(pend)) * av.masaKg < 1.5 * Fr) a = 0;
    v += a * dt;
    if (v > dv) v -= dv; else if (v < -dv) v += dv; else v = 0;
    // dirección con el timón / rueda
    // (8-dic, Jorge) casi parado no gira: la rueda necesita rodar para hacer fricción; empieza a 2 m/s (7 km/h) y crece con la velocidad
    var av2 = v < 0 ? -v : v, giro = (av2 - 2) / 12; if (giro < 0) giro = 0; if (giro > 0.5) giro = 0.5; if (av2 > 12 && 5 / av2 < giro) giro = 5 / av2;
    psi += gui * giro * dt * (v >= 0 ? 1 : -1);
    // cabeceo: actitud en tierra, la cola sube con la velocidad y el mando atrás rota
    var s = suave(0.3, 0.75, Vd * Math.sqrt(aSigma) / av.vS1), rot = aSp - 0.05; if (rot > 0.26) rot = 0.26;
    var obj = pend + av.anguloSueloRad * (1 - s) + s * (cab > 0 ? cab * rot : cab * 0.03);
    est.cabeceo += (obj - est.cabeceo) * (dt * 2.5 < 1 ? dt * 2.5 : 1);
    est.rumbo = psi; est.vSuelo = v;
    sps = Math.sin(psi); cps = Math.cos(psi);
    vel[0] = v * sps * cg; vel[2] = -v * cps * cg;
    pos[0] += vel[0] * dt; pos[2] += vel[2] * dt;
    var hn = fS ? +fS(pos[0], pos[2]) : hs; if (hn !== hn) hn = hs;
    vel[1] = (hn + hTren - pos[1]) / dt; if (vel[1] > 60) vel[1] = 60; else if (vel[1] < -60) vel[1] = -60;
    pos[1] = hn + hTren;
    ponerActitud(est.q, psi, est.cabeceo);
    // telemetría
    var vInd = Vd * Math.sqrt(aSigma);
    tel.vAireMs = Vd; tel.vIndicadaKmh = vInd * 3.6; tel.altitudM = pos[1]; tel.alturaSobreSueloM = 0; tel.vVerticalMs = vel[1];
    tel.alfaGrados = alfa / D2R; tel.betaGrados = 0; tel.cargaG = cg; tel.mach = mach; tel.potenciaReal = pot;
    tel.rpm = ctl.motorApagado ? 0 : av.tipoMotor === 'reactor' ? 0.45 + 0.55 * pot : lim(0.2 + 0.68 * pot + 0.12 * vInd / (av.vNeKmh / 3.6), 0, 1);
    tel.perdida = false; tel.avisoPerdida = false; tel.sobrevelocidad = false; tel.sobrecarga = false; tel.enSuelo = true;
    tel.danio = est.danio > 1 ? 1 : est.danio;
    avisos.length = 0;
    if (est.danio > 0.02) avisos.push(textoDanio(est));
    if (frenos && av2 > 0.5) avisos.push('Frenando');
    if (est.pc > 0.5) avisos.push('Postcombustión');
  }

  /* ====================== PRESTACIONES ANALÍTICAS (para documentación y pruebas) ======================
     Equilibrio cuasiestático con el mismo modelo de fuerzas: velocidad máxima nivelada,
     pérdida y mejor régimen de ascenso a la altitud dada.                                             */
  function resistenciaNivel(av, V, flaps, tren) {      // requiere atm evaluada; devuelve D o -1 si no puede sostenerse
    var S = av.superficieAlarM2, qd = 0.5 * aRho * V * V, M = V / aA, CL = av.peso / (qd * S), cla = pendienteCL(av, M);
    var clm = (av.clMax + (av.clMaxFlaps - av.clMax) * flaps) * 1.0;
    if (CL > clm) return -1;
    var K = av.K * (1 + (av.kSuper && M > 0.9 ? av.kSuper * (M - 0.9) : 0));
    return qd * S * (av.cd0 + flaps * av.cdFlaps + (av.trenRetractil ? tren * av.cdTren : 0) + cdOnda(av, M) + K * CL * CL);
  }
  function prestaciones(id, h, pc) {
    var av = AVIONES[id]; h = +h || 0; atm(h);
    var usarPc = pc == null ? av.postcombustion : !!pc, pcv = usarPc ? 1 : 0;
    var sq = Math.sqrt(aSigma), vS = av.vS1 / sq, vTope = av.tipoMotor === 'reactor' ? 2.4 * aA : 320, V, D, T, ex, vMax = 0, roc = -1e9, vRoc = 0;
    for (V = vS; V <= vTope; V += 0.25) {
      D = resistenciaNivel(av, V, 0, 0); if (D < 0) continue;
      T = empuje(av, V, h, 1, pcv); ex = (T - D) * V / av.peso;
      if (ex >= 0) vMax = V;
      if (ex > roc) { roc = ex; vRoc = V; }
    }
    return { altitudM: h, vMaxMs: vMax, machMax: vMax / aA, vPerdidaMs: vS, vPerdidaFlapsMs: av.vS0 / sq, ascensoMs: roc, vAscensoMs: vRoc };
  }
  function techo(id, pc) {                               // altitud donde el mejor ascenso cae a 0.5 m/s (techo de servicio)
    var lo = 0, hi = 30000, i, mid;
    for (i = 0; i < 30; i++) { mid = 0.5 * (lo + hi); if (prestaciones(id, mid, pc).ascensoMs > 0.5) lo = mid; else hi = mid; }
    return 0.5 * (lo + hi);
  }

  global.FisicaVuelo = {
    AVIONES: AVIONES, FUENTES: FUENTES, NOTAS: NOTAS,
    atmosfera: atmosfera, crearEstado: crearEstado, paso: paso,
    prestaciones: prestaciones, techoServicio: techo,
    version: '1.0'
  };
})(typeof window !== 'undefined' ? window : this);
