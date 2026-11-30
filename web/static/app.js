'use strict';

/*
 * Aurora Watch dashboard. English is the default, ?lang=de switches to German.
 * Static English text lives in index.html, its German version in STRINGS.de.static.
 * Kp levels arrive from the API (`color`), so the thresholds are defined once,
 * in kp/models.py.
 */

const REFRESH_MS = 3 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const KP_MS = 3 * HOUR_MS;
const DAY_MS = 24 * HOUR_MS;
const HP30_MS = HOUR_MS / 2;
const L1_DISTANCE_KM = 1.5e6;
// Halfway between 4+ (4.33) and 5− (4.67): every bar above it is at least G1
const STORM_THRESHOLD = 4.5;
// Night shading: dark enough for aurora once the Sun is 12° below the horizon
// (nautical twilight), seen from the middle of Europe
const CENTRAL_EUROPE = { lat: 51, lon: 10 };
const DARK_SUN_ELEVATION = -12;
// Bars at least this wide (px) carry their value as a label
const LABEL_MIN_BAR_PX = 16;

const LEVELS = ['quiet', 'unsettled', 'active', 'minor', 'moderate', 'strong', 'severe', 'extreme'];
const STORM_LEVELS = LEVELS.slice(3);  // G1 … G5

// NOAA's codes for the spacecraft at L1
const SPACECRAFT = { SOLAR1: 'SOLAR-1 (NOAA)', ACE: 'ACE (NASA)', IMAP: 'IMAP (NASA)', DSCOVR: 'DSCOVR (NOAA)' };

// Kp classes per storm level; NOAA counts 9− as G4
const STORM_KP = { minor: '5', moderate: '6', strong: '7', severe: '8, 9−', extreme: '9' };

const STRINGS = {
  en: {
    locale: 'en-GB',
    levels: {
      quiet: 'Quiet',
      unsettled: 'Unsettled',
      active: 'Active',
      minor: 'Minor storm',
      moderate: 'Moderate storm',
      strong: 'Strong storm',
      severe: 'Severe storm',
      extreme: 'Extreme storm',
    },
    headline: {
      quiet: 'No aurora expected outside the polar regions',
      unsettled: 'No aurora expected outside the polar regions',
      active: 'Aurora in northern Scandinavia and Iceland',
      minor: 'Aurora possible in Scandinavia and Scotland',
      moderate: 'Aurora possible as far as the North Sea and Baltic coasts',
      strong: 'Aurora possible across northern Central Europe',
      severe: 'Aurora possible across most of Central Europe',
      extreme: 'Aurora likely across Central Europe, possibly in southern Europe',
    },
    hint: {
      quiet: 'The geomagnetic field is quiet. The aurora stays close to the polar regions.',
      unsettled: 'Slightly unsettled conditions. The aurora stays close to the polar regions.',
      active: 'Active conditions: aurora is likely in northern Scandinavia, but not visible further south.',
      minor: 'Minor geomagnetic storm. In southern Scandinavia and Scotland the aurora can show up in the north; from the North Sea and Baltic coasts at most a faint glow, mostly on camera.',
      moderate: 'Moderate geomagnetic storm. Look north from a dark place; the aurora will stay low on the horizon.',
      strong: 'Strong geomagnetic storm. Look north from a dark place away from city lights.',
      severe: 'Severe geomagnetic storm. The aurora may be visible even in the Alps and the south of Central Europe.',
      extreme: 'Extreme geomagnetic storm. The aurora may appear high in the sky, even overhead.',
    },
    reach: {
      minor: 'Oval at high latitudes',
      moderate: 'Oval down to ≈ 55° geomagnetic',
      strong: 'Oval down to ≈ 50° geomagnetic',
      severe: 'Oval down to ≈ 45° geomagnetic',
      extreme: 'Oval down to ≈ 40° geomagnetic',
    },
    europe: {
      minor: 'Scandinavia and Scotland; at the North Sea and Baltic low on the horizon (camera)',
      moderate: 'Down to the North Sea and Baltic coasts, low in the north',
      strong: 'Northern half of Central Europe, from Ireland to Poland',
      severe: 'Most of Central Europe',
      extreme: 'All of Central Europe, possibly overhead; low in the north as far as southern Europe',
    },
    // Paraphrased from the NOAA Space Weather Scales
    spacecraft: {
      minor: 'Minor impact on satellite operations possible',
      moderate: 'Ground control may need to correct orientation; changing drag affects orbit predictions',
      strong: 'Surface charging possible; more drag in low Earth orbit; orientation problems may need correcting',
      severe: 'Surface charging and tracking problems; orientation may need correcting',
      extreme: 'Extensive surface charging; problems with orientation, uplink, downlink and tracking',
    },
    navigation: {
      minor: '–',
      moderate: 'HF radio can fade at higher latitudes',
      strong: 'Intermittent problems with satellite and low-frequency radio navigation; HF radio intermittent',
      severe: 'HF radio sporadic; satellite navigation degraded for hours; low-frequency radio navigation disrupted',
      extreme: 'HF radio may be impossible in many areas for one to two days; satellite navigation degraded for days',
    },
    // Row labels when tables are shown as cards on small screens
    cardLabels: {
      aurora: 'Aurora in Europe¹',
      spacecraft: 'Spacecraft',
      navigation: 'Navigation and radio',
    },
    source: {
      def: 'GFZ Potsdam, definitive',
      pre: 'GFZ Potsdam, preliminary',
      gfz: 'GFZ Potsdam',
      noaa: 'NOAA SWPC, estimate',
      forecast: 'NOAA SWPC, forecast',
    },
    now: 'Now',
    nowMarker: 'now',
    forecast: 'Forecast',
    forecastPeak: (kp, level) => `up to Kp ${kp} (${level})`,
    southward: 'southward',
    northward: 'northward',
    justNow: 'just now',
    unavailable: 'Unavailable',
    errorCurrent: 'Current data could not be loaded. The page retries automatically.',
    errorUpdate: 'last update failed, retrying',
    errorHistory: 'The Kp history could not be loaded.',
    errorWind: 'Solar wind data could not be loaded.',
    errorOval: 'The aurora map could not be loaded.',
    mapCentralEurope: 'Central Europe',
    north: 'N', south: 'S', east: 'E', west: 'W',
    tipAurora: p => `Aurora overhead: ${p}`,
    tipDark: 'Dark (night side)',
    tipTwilight: 'Twilight',
    tipDay: 'Daylight',
    tipSwarm: (lat, mlt) => `Oval edge at ${lat}° geomagnetic · MLT ${mlt}`,
    swarmEdge: (lat, sat, time) => `edge at ${lat}° geomagnetic · Swarm ${sat} · ${time} UTC`,
    swarmCredit: year => `Swarm data provided by the European Space Agency (ESA). © ESA ${year}`,
    ovalLabel: (time, peak, centre) =>
      `Map of the northern hemisphere with the auroral oval forecast for ${time} UTC. Highest probability ${peak}, over Central Europe ${centre}.`,
    chartLabel: (from, to, max, at) =>
      `Bar chart of Kp values from ${from} to ${to} UTC. Highest measured value: Kp ${max} (${at}).`,
    chartForecastLabel: (max) => ` NOAA forecast up to Kp ${max}.`,
    fluxLatest: (v, day) => `${v} sfu · ${day}`,
    fluxValue: v => `${v} sfu`,
    fluxRange: (lo, hi) => (lo === hi ? `${lo} sfu` : `${lo}–${hi} sfu`),
    fluxKp: (kp, day) => `Kp ${kp} · ${day}`,
    fluxOutlookKey: day => `27-day outlook (NOAA, ${day})`,
    archivePeriod: (from, to) => `Archive, ${from} to ${to} (UTC).`,
    errorArchive: 'The archive data could not be loaded.',
    storms: {
      '1989-03-12': 'March 1989: Kp reached 9o. The storm made the power grid of Hydro-Québec in Canada collapse.',
      '2003-10-28': 'October 2003, the “Halloween storms”: six three-hour intervals at Kp 9− or 9o, in the declining phase of solar cycle 23.',
      '2022-02-02': 'February 2022: only Kp 5+ (G1), yet 38 of the 49 Starlink satellites launched on 3 February re-entered because of the higher drag.',
      '2024-05-09': 'May 2024, the “Gannon storm”: Kp 9o, the first G5 storm since 2003, with aurora seen across Europe.',
      '2024-10-09': 'October 2024: Kp 9− (G4), near the maximum of solar cycle 25.',
    },
    tipFluxDaily: v => `Daily value: ${v} sfu`,
    tipFluxMean: v => `81-day mean: ${v} sfu`,
    tipFluxOutlook: (v, ap, kp) => `NOAA outlook: ${v} sfu · Ap ${ap} · Kp up to ${kp}`,
    errorFlux: 'The solar flux data could not be loaded.',
    fluxLabel: (from, to, max, at) =>
      `Line chart of the daily solar radio flux F10.7 from ${from} to ${to}, with its 81-day mean and NOAA's 27-day outlook. Highest daily value: ${max} sfu on ${at}.`,
    fluxOpsSatLabel: ' Shaded: OPS-SAT in orbit, December 2019 to May 2024.',
  },

  de: {
    locale: 'de-DE',
    levels: {
      quiet: 'Ruhig',
      unsettled: 'Unruhig',
      active: 'Aktiv',
      minor: 'Kleiner Sturm',
      moderate: 'Mäßiger Sturm',
      strong: 'Starker Sturm',
      severe: 'Schwerer Sturm',
      extreme: 'Extremer Sturm',
    },
    headline: {
      quiet: 'Kein Polarlicht außerhalb der Polargebiete zu erwarten',
      unsettled: 'Kein Polarlicht außerhalb der Polargebiete zu erwarten',
      active: 'Polarlicht in Nordskandinavien und Island',
      minor: 'Polarlicht in Skandinavien und Schottland möglich',
      moderate: 'Polarlicht bis an Nord- und Ostsee möglich',
      strong: 'Polarlicht im Norden Mitteleuropas möglich',
      severe: 'Polarlicht in weiten Teilen Mitteleuropas möglich',
      extreme: 'Polarlicht in ganz Mitteleuropa wahrscheinlich, evtl. bis Südeuropa',
    },
    hint: {
      quiet: 'Das Erdmagnetfeld ist ruhig. Polarlichter bleiben nahe den Polargebieten.',
      unsettled: 'Leicht unruhige Bedingungen. Polarlichter bleiben nahe den Polargebieten.',
      active: 'Aktive Bedingungen: In Nordskandinavien sind Polarlichter wahrscheinlich, weiter südlich aber nicht sichtbar.',
      minor: 'Kleiner geomagnetischer Sturm. In Südskandinavien und Schottland kann im Norden Polarlicht auftauchen; an Nord- und Ostsee höchstens ein schwacher Schimmer, meist nur auf Fotos.',
      moderate: 'Mäßiger geomagnetischer Sturm. Von einem dunklen Ort nach Norden schauen; das Polarlicht bleibt tief am Horizont.',
      strong: 'Starker geomagnetischer Sturm. Von einem dunklen Ort abseits der Stadtlichter nach Norden schauen.',
      severe: 'Schwerer geomagnetischer Sturm. Polarlicht kann selbst im Alpenraum und im Süden Mitteleuropas sichtbar sein.',
      extreme: 'Extremer geomagnetischer Sturm. Polarlicht kann hoch am Himmel stehen, sogar im Zenit.',
    },
    reach: {
      minor: 'Oval in hohen Breiten',
      moderate: 'Oval bis ≈ 55° geomagnetisch',
      strong: 'Oval bis ≈ 50° geomagnetisch',
      severe: 'Oval bis ≈ 45° geomagnetisch',
      extreme: 'Oval bis ≈ 40° geomagnetisch',
    },
    europe: {
      minor: 'Skandinavien und Schottland; an Nord- und Ostsee tief am Horizont (Kamera)',
      moderate: 'Bis an Nord- und Ostsee, tief im Norden',
      strong: 'Nördliche Hälfte Mitteleuropas, von Irland bis Polen',
      severe: 'Großteil Mitteleuropas',
      extreme: 'Ganz Mitteleuropa, evtl. im Zenit; tief im Norden bis Südeuropa',
    },
    spacecraft: {
      minor: 'Geringe Auswirkungen auf den Satellitenbetrieb möglich',
      moderate: 'Bodenkontrolle muss evtl. die Lage korrigieren; veränderter Luftwiderstand verfälscht Bahnvorhersagen',
      strong: 'Oberflächenaufladung möglich; mehr Luftwiderstand im niedrigen Orbit; Lageprobleme müssen evtl. korrigiert werden',
      severe: 'Oberflächenaufladung und Probleme bei der Bahnverfolgung; Lage muss evtl. korrigiert werden',
      extreme: 'Starke Oberflächenaufladung; Probleme mit Lage, Uplink, Downlink und Bahnverfolgung',
    },
    navigation: {
      minor: '–',
      moderate: 'Kurzwellenfunk kann in höheren Breiten schwinden',
      strong: 'Zeitweise Probleme bei Satelliten- und Langwellennavigation; Kurzwellenfunk zeitweise gestört',
      severe: 'Kurzwellenfunk sporadisch; Satellitennavigation stundenlang beeinträchtigt; Langwellennavigation gestört',
      extreme: 'Kurzwellenfunk vielerorts ein bis zwei Tage womöglich unmöglich; Satellitennavigation tagelang beeinträchtigt',
    },
    cardLabels: {
      aurora: 'Polarlicht in Europa¹',
      spacecraft: 'Raumfahrzeuge',
      navigation: 'Navigation und Funk',
    },
    source: {
      def: 'GFZ Potsdam, endgültig',
      pre: 'GFZ Potsdam, vorläufig',
      gfz: 'GFZ Potsdam',
      noaa: 'NOAA SWPC, Schätzung',
      forecast: 'NOAA SWPC, Prognose',
    },
    now: 'Jetzt',
    nowMarker: 'jetzt',
    forecast: 'Prognose',
    forecastPeak: (kp, level) => `bis Kp ${kp} (${level})`,
    southward: 'südwärts',
    northward: 'nordwärts',
    justNow: 'gerade eben',
    unavailable: 'Nicht verfügbar',
    errorCurrent: 'Aktuelle Daten konnten nicht geladen werden. Die Seite versucht es automatisch erneut.',
    errorUpdate: 'letzte Aktualisierung fehlgeschlagen, neuer Versuch folgt',
    errorHistory: 'Der Kp-Verlauf konnte nicht geladen werden.',
    errorWind: 'Die Sonnenwind-Daten konnten nicht geladen werden.',
    errorOval: 'Die Polarlicht-Karte konnte nicht geladen werden.',
    mapCentralEurope: 'Mitteleuropa',
    north: 'N', south: 'S', east: 'O', west: 'W',
    tipAurora: p => `Polarlicht direkt darüber: ${p}`,
    tipDark: 'Dunkel (Nachtseite)',
    tipTwilight: 'Dämmerung',
    tipDay: 'Tag',
    tipSwarm: (lat, mlt) => `Ovalrand bei ${lat}° geomagnetisch · MLT ${mlt}`,
    swarmEdge: (lat, sat, time) => `Rand bei ${lat}° geomagnetisch · Swarm ${sat} · ${time} UTC`,
    swarmCredit: year => `Swarm-Daten bereitgestellt von der Europäischen Weltraumorganisation (ESA). © ESA ${year}`,
    ovalLabel: (time, peak, centre) =>
      `Karte der Nordhalbkugel mit dem Polarlichtoval, Vorhersage für ${time} UTC. Höchste Wahrscheinlichkeit ${peak}, über Mitteleuropa ${centre}.`,
    chartLabel: (from, to, max, at) =>
      `Balkendiagramm der Kp-Werte von ${from} bis ${to} UTC. Höchster gemessener Wert: Kp ${max} (${at}).`,
    chartForecastLabel: (max) => ` NOAA-Prognose bis Kp ${max}.`,
    fluxLatest: (v, day) => `${v} sfu · ${day}`,
    fluxValue: v => `${v} sfu`,
    fluxRange: (lo, hi) => (lo === hi ? `${lo} sfu` : `${lo}–${hi} sfu`),
    fluxKp: (kp, day) => `Kp ${kp} · ${day}`,
    fluxOutlookKey: day => `27-Tage-Vorschau (NOAA, ${day})`,
    archivePeriod: (from, to) => `Archiv, ${from} bis ${to} (UTC).`,
    errorArchive: 'Die Archivdaten konnten nicht geladen werden.',
    storms: {
      '1989-03-12': 'März 1989: Kp erreichte 9o. Der Sturm ließ das Stromnetz von Hydro-Québec in Kanada zusammenbrechen.',
      '2003-10-28': 'Oktober 2003, die „Halloween-Stürme“: sechs Drei-Stunden-Intervalle mit Kp 9− oder 9o, in der abklingenden Phase des Sonnenzyklus 23.',
      '2022-02-02': 'Februar 2022: nur Kp 5+ (G1), und doch verglühten 38 der 49 am 3. Februar gestarteten Starlink-Satelliten wegen des höheren Luftwiderstands.',
      '2024-05-09': 'Mai 2024, der „Gannon-Sturm“: Kp 9o, der erste G5-Sturm seit 2003, mit Polarlicht in ganz Europa.',
      '2024-10-09': 'Oktober 2024: Kp 9− (G4), nahe dem Maximum des Sonnenzyklus 25.',
    },
    tipFluxDaily: v => `Tageswert: ${v} sfu`,
    tipFluxMean: v => `81-Tage-Mittel: ${v} sfu`,
    tipFluxOutlook: (v, ap, kp) => `NOAA-Vorschau: ${v} sfu · Ap ${ap} · Kp bis ${kp}`,
    errorFlux: 'Die Daten zur Sonnenaktivität konnten nicht geladen werden.',
    fluxLabel: (from, to, max, at) =>
      `Liniendiagramm des täglichen solaren Radioflusses F10.7 vom ${from} bis ${to}, mit 81-Tage-Mittel und 27-Tage-Vorschau der NOAA. Höchster Tageswert: ${max} sfu am ${at}.`,
    fluxOpsSatLabel: ' Hinterlegt: OPS-SAT im Orbit, Dezember 2019 bis Mai 2024.',
    static: {
      title: 'Aurora Watch – Kp-Index-Monitor',
      tagline: 'Kp-Index-Monitor · Europa',
      languageLabel: 'Sprache',
      currentKp: 'Aktueller Kp',
      loading: 'Lädt …',
      metaInterval: 'Intervall',
      metaSource: 'Quelle',
      metaUpdated: 'Abgerufen',
      metaHp30: 'Hp30 (30 Min.)',
      metaForecast: 'Prognose, nächste 24 Std.',
      ovalTitle: 'Polarlichtoval',
      mapViewLabel: 'Kartenausschnitt',
      viewHemisphere: 'Nordhalbkugel',
      viewEurope: 'Europa',
      ovalLead: 'Wo das OVATION-Modell der NOAA in etwa einer Stunde Polarlicht direkt über dem Beobachter erwartet, berechnet aus dem Sonnenwind bei L1.',
      ovalValid: 'Gültig für',
      ovalBased: 'Sonnenwind von',
      ovalPeak: 'Höchste Wahrscheinlichkeit',
      ovalCentre: 'Über Mitteleuropa (51° N, 10° O)',
      ovalLegend: 'Wahrscheinlichkeit',
      ovalSwarm: 'Gemessen von Swarm (ESA)',
      ovalSwarmKey: 'Swarm: gemessener Rand, letzte 24 Std.',
      ovalNote: 'Das Oval liegt um den geomagnetischen Pol, der Richtung Nordkanada verschoben ist; deshalb sieht man in Nordamerika Polarlicht weiter südlich als in Europa. Die Werte gelten für Polarlicht direkt über dem Kopf; tief am Nordhorizont ist es auch mehrere hundert Kilometer weiter südlich zu sehen. Grau: Nachtseite, die Sonne steht mehr als 12° unter dem Horizont. Punkte: Hier haben die ESA-Satelliten Swarm in den letzten 24 Stunden den äquatorseitigen Rand des Ovals überflogen, abgeleitet aus feldlinienparallelen Strömen (vorläufige Daten, einige Stunden Verzug).',
      windTitle: 'Sonnenwind bei L1',
      windSpeed: 'Geschwindigkeit',
      windDensity: 'Dichte',
      windBz: 'Bz (Nord–Süd)',
      windBt: 'Bt (Gesamtfeld)',
      windNote: 'Gemessen am Lagrange-Punkt L1, etwa 1,5 Millionen km sonnenwärts; die Linien zeigen die letzten 6 Stunden. Bei der aktuellen Geschwindigkeit erreicht der Sonnenwind die Erde in etwa <span id="wind-eta">–</span> Minuten. Ein südwärts gerichtetes (negatives) Bz lässt Energie des Sonnenwinds in die Magnetosphäre: Bz unter etwa −10 nT über mehrere Stunden führt typischerweise zu einem starken Sturm.',
      chartTitle: 'Kp-Verlauf',
      rangeLabel: 'Zeitraum',
      range1: '24 Std.',
      range3: '3 Tage',
      range7: '7 Tage',
      range30: '30 Tage',
      legendQuiet: 'Ruhig (Kp 0–3)',
      legendActive: 'Aktiv (Kp 4)',
      legendStorm: 'Sturm (ab Kp 5−)',
      legendForecast: 'Prognose (NOAA)',
      legendHp30: 'Hp30 (30 Min.)',
      legendNight: 'Dunkel in Mitteleuropa',
      chartNote: 'Zeiten in UTC. Jeder Balken ist ein Drei-Stunden-Intervall; Balken über der gestrichelten Linie erreichen Sturmstärke. Schraffierte Balken rechts von „jetzt“ sind die Prognose der NOAA. Grau hinterlegt: In Mitteleuropa (51° N, 10° O) steht die Sonne mehr als 12° unter dem Horizont, dunkel genug für Polarlicht.',
      fluxTitle: 'Sonnenaktivität und Luftwiderstand',
      fluxLead: 'Die UV-Strahlung der Sonne heizt die obere Atmosphäre auf und lässt sie sich ausdehnen. Satelliten im niedrigen Erdorbit fliegen dann durch dichtere Luft, werden stärker abgebremst und verlieren schneller an Höhe. Das übliche Maß für diese Sonnenaktivität ist F10.7, die Radiostrahlung der Sonne bei 10,7 cm Wellenlänge.',
      archiveLabel: 'Vergangene Stürme',
      archiveDate: 'oder ein beliebiges Datum seit 1932',
      archiveBack: 'Zurück zu aktuellen Daten',
      storm1989: 'März 1989',
      storm2003: 'Okt. 2003',
      storm2022: 'Feb. 2022',
      storm2024May: 'Mai 2024',
      storm2024Oct: 'Okt. 2024',
      fluxAll: 'Seit 2019',
      fluxYear: '12 Monate',
      fluxLatestLabel: 'F10.7, letzter Tag',
      fluxMeanLabel: 'Mittel der letzten 81 Tage',
      fluxOutlookLabel: 'Nächste 27 Tage (NOAA)',
      fluxKpLabel: 'Höchster erwarteter Kp',
      legendFluxDaily: 'Tageswert',
      legendFluxMean: '81-Tage-Mittel',
      legendFluxOutlook: '27-Tage-Vorschau (NOAA)',
      legendOpsSat: 'OPS-SAT im Orbit',
      opsSatExample: '<strong>OPS-SAT:</strong> Das fliegende Labor der ESA startete am 18. Dezember 2019, im Monat des Sonnenminimums, in eine Bahn in 515 km Höhe. Seine Mission endete mit dem Wiedereintritt in der Nacht vom 22. auf den 23. Mai 2024. Nach Angaben der ESA erhöhte der unerwartet starke Anstieg der Sonnenaktivität ab Anfang 2024 den Luftwiderstand und leitete den frühen Abstieg ein (<a href="https://www.esa.int/articles/about-us/directorates/operations/mission-complete-for-esa-s-ops-sat-flying-laboratory">ESA</a>).',
      fluxNote: 'F10.7 wird täglich um 20 UTC, zur Mittagszeit vor Ort, am Dominion Radio Astrophysical Observatory in Penticton, Kanada, gemessen, in Solar Flux Units (1 sfu = 10⁻²² W m⁻² Hz⁻¹). Im Sonnenminimum liegt der Wert um 70 sfu. Er folgt der extremen UV-Strahlung der Sonne, die in der Thermosphäre absorbiert wird und sich vom Boden aus nicht messen lässt. Dichtemodelle wie NRLMSISE-00 verwenden F10.7 zusammen mit dem geomagnetischen Ap-Index. Das 81-Tage-Mittel glättet die 27-tägige Rotation der Sonne; auch die Vorschau der NOAA beruht auf ihr, denn aktive Regionen kommen nach etwa 27 Tagen wieder in Sicht.',
      levelsTitle: 'Was die Sturmstufen bedeuten',
      thLevel: 'Stufe',
      thAurora: 'Polarlicht in Europa¹',
      thSpacecraft: 'Satellitenbetrieb',
      thNavigation: 'Navigation und Funk',
      satExample: '<strong>Beispiel:</strong> Im Februar 2022 erhöhte ein kleiner geomagnetischer Sturm (G1) den Luftwiderstand in rund 210 km Höhe um bis zu 50 Prozent. 38 der 49 am 3. Februar gestarteten Starlink-Satelliten erreichten ihre Zielbahn nie und verglühten (<a href="https://doi.org/10.1029/2022SW003193">Fang et al., 2022</a>).',
      levelsNote: '¹ Grober Anhaltspunkt für Europa; klein darunter, wie weit das Polarlichtoval typischerweise Richtung Äquator reicht, in geomagnetischer Breite nach den NOAA Space Weather Scales. In Europa liegt die geomagnetische Breite einige Grad unter der geografischen, und Dunkelheit, klarer Himmel und lokale Substürme zählen genauso wie Kp. Unterhalb der Sturmstufen (Kp 0–4) bleibt das Polarlicht in der Polarlichtzone. Auch die Folgen für Raumfahrt und Funk folgen den NOAA-Skalen: Mehr Luftwiderstand trifft vor allem den niedrigen Erdorbit, Oberflächenaufladung vor allem höhere Bahnen wie die geostationäre.',
      aboutTitle: 'Was ist der Kp-Index?',
      aboutP1: 'Der Kp-Index ist das Standardmaß für die globale geomagnetische Aktivität. Für jedes Drei-Stunden-Intervall (00–03 UTC, 03–06 UTC, …) fasst er die Störung des Erdmagnetfelds an 13 Observatorien weltweit in einer Zahl zusammen, auf einer quasi-logarithmischen Skala von 0 (ruhig) bis 9 (extremer Sturm). Angegeben wird in Dritteln: 5− = 4,67, 5o = 5,00, 5+ = 5,33. Das ergibt 28 Stufen von 0o und 0+ bis 9− und 9o; 0− und 9+ gibt es nicht.',
      aboutP2: 'Ab Kp 5 spricht die NOAA von einem geomagnetischen Sturm (G1–G5). Je stärker der Sturm, desto weiter dehnt sich das Polarlichtoval von den Polargebieten Richtung Äquator aus. Deshalb ist Kp ein verbreiteter Anhaltspunkt für Polarlicht-Chancen in mittleren Breiten. Der Name steht für „planetarische Kennziffer“.',
      aboutP3: 'Hp30 ist das halbstündliche Gegenstück des GFZ zu Kp: ähnlich hergeleitet, aber alle 30 Minuten und ohne Obergrenze bei 9. Er zeigt deshalb kurze Aktivitätsschübe und die Spitzen extremer Stürme, die der Drei-Stunden-Wert Kp glättet.',
      dataTitle: 'Datenquellen',
      dataP1: 'Kp und Hp30 kommen vom <a href="https://kp.gfz.de/">GFZ Potsdam</a>, das den offiziellen Kp-Index erstellt. Das GFZ veröffentlicht vorläufige Werte nahezu in Echtzeit und ersetzt sie später durch endgültige.',
      dataP2: 'Hat das GFZ ein Intervall noch nicht veröffentlicht, greift der Monitor auf den <a href="https://www.swpc.noaa.gov/products/planetary-k-index">geschätzten planetaren Kp</a> des Space Weather Prediction Center (SWPC) der NOAA zurück. Auch die Kp-Prognose, der Echtzeit-Sonnenwind und das Polarlicht-Modell OVATION stammen vom SWPC. Ein Fingertipp oder Mauszeiger auf einem Balken zeigt, woher sein Wert stammt.',
      dataP3: 'Der Server hält die Quelldaten einige Minuten im Cache, die Seite aktualisiert sich alle drei Minuten. Die JSON-API dahinter ist unter <a href="/docs">/docs</a> dokumentiert.',
      footerData: 'Kp und Hp30: <a href="https://kp.gfz.de/">GFZ German Research Centre for Geosciences</a> (<a href="https://doi.org/10.5880/Kp.0001">Matzka et al., 2021</a>; <a href="https://doi.org/10.22541/essoar.171838396.68563140/v1">Yamazaki et al., 2024</a>), Lizenz <a href="https://creativecommons.org/licenses/by/4.0/deed.de">CC BY 4.0</a>. Geschätzter Kp, Prognose, Sonnenwind und Polarlicht-Modell OVATION: <a href="https://www.swpc.noaa.gov/">NOAA SWPC</a>. F10.7: Dominion Radio Astrophysical Observatory, Penticton, über GFZ und NOAA SWPC. Swarm-Daten bereitgestellt von der Europäischen Weltraumorganisation (ESA) über <a href="https://vires.services/">VirES</a>. Küstenlinien: <a href="https://www.naturalearthdata.com/">Natural Earth</a>.',
      footerProject: 'Die Polarlicht-Hinweise sind grobe Anhaltspunkte, keine Vorhersage. Open Source (MIT) auf <a href="https://github.com/Erik4444/KP-Index">GitHub</a>.',
    },
  },
};

// ─── Setup ────────────────────────────────────────────────────────────────────

const params = new URLSearchParams(location.search);
const lang = params.get('lang') === 'de' ? 'de' : 'en';
const T = STRINGS[lang];
const $ = id => document.getElementById(id);
const rootStyle = getComputedStyle(document.documentElement);
const narrowScreen = matchMedia('(max-width: 700px)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hasChartJs = typeof Chart !== 'undefined';

const fmt = {
  dateTime: new Intl.DateTimeFormat(T.locale, { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
  time: new Intl.DateTimeFormat(T.locale, { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }),
  day: new Intl.DateTimeFormat(T.locale, { timeZone: 'UTC', day: 'numeric', month: 'short' }),
  dayShort: new Intl.DateTimeFormat(T.locale, { timeZone: 'UTC', day: 'numeric', month: 'numeric' }),
  date: new Intl.DateTimeFormat(T.locale, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }),
  month: new Intl.DateTimeFormat(T.locale, { timeZone: 'UTC', month: 'short' }),
  kp: new Intl.NumberFormat(T.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  whole: new Intl.NumberFormat(T.locale, { maximumFractionDigits: 0 }),
  tenth: new Intl.NumberFormat(T.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
  signed: new Intl.NumberFormat(T.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' }),
  relative: new Intl.RelativeTimeFormat(T.locale, { numeric: 'always' }),
};

let rangeDays = 3;
// What the chart shows: Kp and Hp30 for `days`, plus NOAA's forecast; `archive` marks a past period
let chartData = { days: null, kp: [], hp30: [], forecast: [], archive: false };
// Latest Hp30 and forecast for the status card, kept apart so an archive view leaves them alone
const live = { hp30: [], forecast: [] };
// Past period shown instead of the live range: { start: 'YYYY-MM-DD' }, always ARCHIVE_DAYS long
let archive = null;
const ARCHIVE_DAYS = 4;
// Legend toggles. Hp30 is opt-in: its 30-minute steps on top of the bars make the chart harder to read.
const visible = { forecast: true, hp30: false };
let chartRequest = 0;
let chart = null;
let fetchedAt = null;
let currentFailed = false;

// ─── Helpers ──────────────────────────────────────────────────────────────────

const cssVar = name => rootStyle.getPropertyValue(name).trim();
const levelColor = level => cssVar(`--c-${level}`);

function withAlpha(hex, alpha) {
  return hex + Math.round(alpha * 255).toString(16).padStart(2, '0');
}

// Mixes a tone towards the text colour; gives the pale pastel bars a visible edge
function shade(hex, amount = 0.35) {
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const text = rgb(cssVar('--text'));
  return '#' + rgb(hex)
    .map((v, i) => Math.round(v + (text[i] - v) * amount).toString(16).padStart(2, '0'))
    .join('');
}

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

// 4.67 → "5−", 5 → "5", 5.33 → "5+"
function kpThirds(kp) {
  const thirds = Math.round(kp * 3);
  const whole = Math.floor((thirds + 1) / 3);
  return whole + { '-1': '−', 0: '', 1: '+' }[thirds - 3 * whole];
}

function formatSpan(startMs, lengthMs) {
  return `${fmt.dateTime.format(new Date(startMs))}–${fmt.time.format(new Date(startMs + lengthMs))} UTC`;
}

const formatInterval = iso => formatSpan(Date.parse(iso), KP_MS);

// "Quiet", "G1 · Minor storm", …
function levelName(level) {
  const g = LEVELS.indexOf(level) - 2;
  return (g >= 1 ? `G${g} · ` : '') + T.levels[level];
}

function sourceLabel(reading) {
  if (reading.source === 'noaa') return T.source.noaa;
  return T.source[reading.status] ?? T.source.gfz;
}

function setLevel(el, level) {
  LEVELS.forEach(l => el.classList.remove(`lvl-${l}`));
  if (level) el.classList.add(`lvl-${level}`);
}

const peakOf = readings => readings.reduce((a, b) => (b.kp > a.kp ? b : a));

// ─── Static text and tables ───────────────────────────────────────────────────

function applyLanguage() {
  document.documentElement.lang = lang;
  document.querySelectorAll('.lang-switch a').forEach(a => {
    // Keep any other URL parameters when switching the language
    const target = new URLSearchParams(params);
    target.set('lang', a.hreflang);
    a.href = `?${target}`;
    if (a.hreflang === lang) a.setAttribute('aria-current', 'true');
    else a.removeAttribute('aria-current');
  });
  if (!T.static) return;

  document.title = T.static.title;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = T.static[el.dataset.i18n] ?? el.textContent;
  });
  // Only our own strings from STRINGS end up here, never data from the API
  document.querySelectorAll('[data-i18n-html]').forEach(el => {
    el.innerHTML = T.static[el.dataset.i18nHtml] ?? el.innerHTML;
  });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => {
    el.setAttribute('aria-label', T.static[el.dataset.i18nAria] ?? el.getAttribute('aria-label'));
  });
}

function buildTables() {
  $('levels-body').innerHTML = STORM_LEVELS.map((level, i) => `
    <tr class="lvl-${level}" data-level="${level}">
      <td class="col-level"><strong>G${i + 1}</strong> · ${T.levels[level]}<span class="now">${T.now}</span>
        <span class="sub mono">Kp ${STORM_KP[level]}</span></td>
      <td data-label="${T.cardLabels.aurora}">${T.europe[level]}<span class="sub">${T.reach[level]}</span></td>
      <td data-label="${T.cardLabels.spacecraft}">${T.spacecraft[level]}</td>
      <td data-label="${T.cardLabels.navigation}">${T.navigation[level]}</td>
    </tr>`).join('');
}

// ─── Current Kp ───────────────────────────────────────────────────────────────

function renderCurrent(data) {
  const level = data.color;
  setLevel($('status'), level);
  $('kp-value').textContent = kpThirds(data.kp);
  $('kp-decimal').textContent = `Kp ${fmt.kp.format(data.kp)}`;
  $('level-name').textContent = levelName(level);
  $('status-headline').textContent = T.headline[level];
  $('status-hint').textContent = T.hint[level];
  $('meta-interval').textContent = formatInterval(data.timestamp);
  $('meta-source').textContent = sourceLabel(data);
  fetchedAt = new Date(data.fetched_at);
  renderUpdated();

  document.querySelectorAll('tbody tr[data-level]').forEach(tr => {
    tr.classList.toggle('is-current', tr.dataset.level === level);
  });
}

function renderUpdated() {
  if (!fetchedAt) return;
  const minutes = Math.round((Date.now() - fetchedAt.getTime()) / 60000);
  let text = T.justNow;
  if (minutes >= 60) text = fmt.relative.format(-Math.round(minutes / 60), 'hour');
  else if (minutes >= 1) text = fmt.relative.format(-minutes, 'minute');

  const el = $('meta-updated');
  el.textContent = currentFailed ? `${text} (${T.errorUpdate})` : text;
  el.title = `${fmt.dateTime.format(fetchedAt)} UTC`;
}

// Latest Hp30 value and the forecast peak of the next 24 hours
function renderOutlook() {
  const hp30 = live.hp30.at(-1);
  if (hp30) {
    const from = Date.parse(hp30.timestamp);
    const span = `${fmt.time.format(new Date(from))}–${fmt.time.format(new Date(from + HP30_MS))} UTC`;
    $('meta-hp30').textContent = `${kpThirds(hp30.hp30)} · ${span}`;
  } else {
    $('meta-hp30').textContent = '–';
  }

  const soon = live.forecast.filter(r => Date.parse(r.timestamp) < Date.now() + 24 * HOUR_MS);
  if (soon.length) {
    const peak = peakOf(soon);
    $('meta-forecast').textContent = T.forecastPeak(kpThirds(peak.kp), levelName(peak.color));
  } else {
    $('meta-forecast').textContent = '–';
  }
}

async function updateCurrent() {
  try {
    const data = await getJson('/api/kp/current');
    currentFailed = false;
    renderCurrent(data);
  } catch (err) {
    console.error('Failed to load current Kp:', err);
    currentFailed = true;
    if (fetchedAt) {
      renderUpdated();  // keep showing the last good values
      return;
    }
    setLevel($('status'), null);
    $('level-name').textContent = T.unavailable;
    $('status-headline').textContent = T.errorCurrent;
  }
}

// ─── Solar wind ───────────────────────────────────────────────────────────────

function latestValue(samples, key) {
  for (let i = samples.length - 1; i >= 0; i--) {
    if (samples[i][key] != null) return samples[i][key];
  }
  return null;
}

function sparkline(svg, values, withZeroLine = false) {
  const width = 120;
  const height = 32;
  const points = values.map((v, i) => [i, v]).filter(([, v]) => v != null);
  if (points.length < 2) {
    svg.innerHTML = '';
    return;
  }
  let min = Math.min(...points.map(([, v]) => v));
  let max = Math.max(...points.map(([, v]) => v));
  if (withZeroLine) {
    min = Math.min(min, 0);
    max = Math.max(max, 0);
  }
  const x = i => ((i / (values.length - 1)) * width).toFixed(1);
  const y = v => (height - 2 - ((v - min) / (max - min || 1)) * (height - 4)).toFixed(1);
  const zero = withZeroLine ? `<line class="spark-zero" x1="0" x2="${width}" y1="${y(0)}" y2="${y(0)}"/>` : '';
  svg.innerHTML = `${zero}<polyline class="spark-line" points="${points.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')}"/>`;
}

function renderSolarWind({ source, samples }) {
  const speed = latestValue(samples, 'speed');
  const density = latestValue(samples, 'density');
  const bz = latestValue(samples, 'bz');
  const bt = latestValue(samples, 'bt');
  const show = (value, format) => (value == null ? '–' : format.format(value));

  const spacecraft = SPACECRAFT[source] ?? source;
  const time = `${fmt.time.format(new Date(samples.at(-1).timestamp))} UTC`;
  $('wind-meta').textContent = spacecraft ? `${spacecraft} · ${time}` : time;
  $('wind-speed').textContent = show(speed, fmt.whole);
  $('wind-density').textContent = show(density, fmt.tenth);
  $('wind-bz').textContent = show(bz, fmt.signed).replace('-', '−');
  $('wind-bz-dir').textContent = bz ? (bz < 0 ? T.southward : T.northward) : '';
  $('wind-bt').textContent = show(bt, fmt.tenth);
  // Storm criteria after Gonzalez et al.: about −5 nT for hours means moderate, −10 nT intense storms
  $('tile-bz').classList.toggle('is-elevated', bz != null && bz <= -5 && bz > -10);
  $('tile-bz').classList.toggle('is-high', bz != null && bz <= -10);

  const eta = $('wind-eta');
  if (eta) eta.textContent = speed ? fmt.whole.format(Math.round(L1_DISTANCE_KM / speed / 60 / 5) * 5) : '–';

  sparkline($('spark-speed'), samples.map(s => s.speed));
  sparkline($('spark-density'), samples.map(s => s.density));
  sparkline($('spark-bz'), samples.map(s => s.bz), true);
  sparkline($('spark-bt'), samples.map(s => s.bt));
}

async function updateSolarWind() {
  try {
    renderSolarWind(await getJson('/api/solar-wind'));
    $('wind-error').hidden = true;
  } catch (err) {
    console.error('Failed to load solar wind:', err);
    $('wind-error').textContent = T.errorWind;
    $('wind-error').hidden = false;
  }
}

// ─── Aurora oval map ──────────────────────────────────────────────────────────

// Polar map of the northern hemisphere (azimuthal equidistant projection) with
// 10° E pointing down, so that Europe sits at the bottom. The Europe view zooms
// in on roughly 38–78° N around that meridian.
const MAP_EDGE_LAT = 35;
const MAP_CENTER_LON = 10;
const MAP_VIEWS = {
  hemisphere: { focusLat: 90, spanDeg: 90 - MAP_EDGE_LAT, round: true, meridians: 30, labelLon: -40 },
  europe: { focusLat: 58, spanDeg: 20, round: false, meridians: 10, labelLon: -11 },
};
// Probability bands of the oval (%) and their opacity; the legend in index.html matches
const OVAL_BANDS = [[5, 0.18], [10, 0.32], [20, 0.5], [35, 0.7], [50, 0.9]];

let land = null;
let oval = null;
let ovalLookup = new Map();  // "lon,lat" → probability in %
let swarm = null;
let mapView = 'hemisphere';
let mapGeometry = null;  // projection of the last drawing, reused by the tooltip

// Latest Swarm edge on the night side (magnetic local time 18–06), where aurora can be seen
function latestNightEdge() {
  const night = (swarm?.points ?? []).filter(p => p.mlt >= 18 || p.mlt < 6);
  return night.at(-1) ?? null;
}

// Projection for a square canvas of `size` CSS pixels: the pole sits at (cx, cy),
// and k pixels stand for one degree of colatitude
function mapProjection(size, viewName) {
  const view = MAP_VIEWS[viewName];
  const radius = size / 2 - 1;
  const k = radius / view.spanDeg;
  const cx = size / 2;
  const cy = size / 2 - k * (90 - view.focusLat);
  return {
    size, k, cx, cy, view,
    project(lon, lat) {
      const r = (90 - lat) * k;
      const angle = (lon - MAP_CENTER_LON) * RAD;
      return [cx + r * Math.sin(angle), cy + r * Math.cos(angle)];
    },
    invert(x, y) {
      const lon = Math.atan2(x - cx, y - cy) / RAD + MAP_CENTER_LON;
      return [((lon + 540) % 360) - 180, 90 - Math.hypot(x - cx, y - cy) / k];
    },
    inside(x, y) {
      return view.round
        ? Math.hypot(x - size / 2, y - size / 2) <= radius
        : x >= 0 && y >= 0 && x <= size && y <= size;
    },
    outline(ctx) {
      ctx.beginPath();
      if (view.round) ctx.arc(size / 2, size / 2, radius, 0, 2 * Math.PI);
      else ctx.rect(0.5, 0.5, size - 1, size - 1);
    },
  };
}

// Night side as an image in device pixels: each pixel is projected back to
// latitude and longitude and shaded when the Sun is below the darkness threshold
function nightLayer(geo, ratio, validAt) {
  const px = Math.round(geo.size * ratio);
  const layer = document.createElement('canvas');
  layer.width = layer.height = px;
  const g = layer.getContext('2d');
  const image = g.createImageData(px, px);
  const [r, gr, b] = [1, 3, 5].map(i => parseInt(cssVar('--bg-raised').slice(i, i + 2), 16));
  const { declination, hourAngle0 } = sunPosition(validAt);
  const sinDec = Math.sin(declination);
  const cosDec = Math.cos(declination);
  const threshold = Math.sin(DARK_SUN_ELEVATION * RAD);
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const cssX = (x + 0.5) / ratio;
      const cssY = (y + 0.5) / ratio;
      if (!geo.inside(cssX, cssY)) continue;
      const dx = cssX - geo.cx;
      const dy = cssY - geo.cy;
      const lat = (90 - Math.sqrt(dx * dx + dy * dy) / geo.k) * RAD;
      const lon = Math.atan2(dx, dy) + MAP_CENTER_LON * RAD;
      const sinElevation = Math.sin(lat) * sinDec + Math.cos(lat) * cosDec * Math.cos(hourAngle0 + lon);
      if (sinElevation < threshold) {
        const i = (y * px + x) * 4;
        image.data[i] = r;
        image.data[i + 1] = gr;
        image.data[i + 2] = b;
        image.data[i + 3] = 255;
      }
    }
  }
  g.putImageData(image, 0, 0);
  return layer;
}

// Adds a lon/lat rectangle to the current path
function addCell(ctx, project, lon, lat, dLon, dLat) {
  const corners = [[lon, lat], [lon + dLon, lat], [lon + dLon, lat + dLat], [lon, lat + dLat]];
  corners.forEach(([a, b], i) => {
    const [x, y] = project(a, b);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

function renderOvalMap() {
  const canvas = $('oval-map');
  const size = canvas.clientWidth;
  if (!oval || !land || !size) return;

  const ratio = window.devicePixelRatio || 1;
  canvas.width = canvas.height = Math.round(size * ratio);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const geo = mapProjection(size, mapView);
  const { project, view } = geo;
  const mono = cssVar('--font-mono');

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  geo.outline(ctx);
  ctx.clip();
  ctx.fillStyle = cssVar('--bg');
  ctx.fillRect(0, 0, size, size);

  // Night side at the time the forecast is valid for, same threshold as in the chart
  ctx.drawImage(nightLayer(geo, ratio, Date.parse(oval.forecast_for)), 0, 0, size, size);

  // Oval: one path per probability band, so neighbouring cells merge without seams
  const aurora = cssVar('--aurora');
  OVAL_BANDS.forEach(([from, opacity], i) => {
    const to = OVAL_BANDS[i + 1]?.[0] ?? Infinity;
    ctx.beginPath();
    for (const [lon, lat, p] of oval.points) {
      if (p >= from && p < to) addCell(ctx, project, lon - 0.5, lat - 0.5, 1, 1);
    }
    ctx.fillStyle = withAlpha(aurora, opacity);
    ctx.fill();
  });

  // Graticule: latitude circles every 10°, meridians as the view needs them
  ctx.strokeStyle = cssVar('--border-strong');
  ctx.lineWidth = 0.75;
  ctx.setLineDash([2, 3]);
  for (let lat = 30; lat < 90; lat += 10) {
    ctx.beginPath();
    ctx.arc(geo.cx, geo.cy, (90 - lat) * geo.k, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.strokeStyle = cssVar('--border');
  for (let lon = 0; lon < 360; lon += view.meridians) {
    const [x, y] = project(lon, 20);
    ctx.beginPath();
    ctx.moveTo(geo.cx, geo.cy);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  // Coastlines as fine contours
  ctx.strokeStyle = withAlpha(cssVar('--text'), 0.7);
  ctx.lineWidth = 0.7;
  ctx.lineJoin = 'round';
  for (const ring of land.rings) {
    ctx.beginPath();
    for (let i = 0; i < ring.length; i += 2) {
      const [x, y] = project(ring[i], ring[i + 1]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Swarm: measured equatorward edges, the latest one on the night side ringed
  ctx.fillStyle = cssVar('--text');
  ctx.strokeStyle = cssVar('--bg');
  ctx.lineWidth = 1.5;
  for (const p of swarm?.points ?? []) {
    const [x, y] = project(p.lon, p.lat);
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.fill();
  }
  const latest = latestNightEdge();
  if (latest) {
    const [x, y] = project(latest.lon, latest.lat);
    ctx.strokeStyle = cssVar('--text');
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, 2 * Math.PI);
    ctx.stroke();
  }

  // Latitude labels on the Atlantic side and the Central Europe marker
  ctx.font = `10px ${mono}`;
  ctx.fillStyle = cssVar('--text-muted');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let lat = 40; lat < 90; lat += 10) {
    const [x, y] = project(view.labelLon, lat);
    ctx.fillText(`${lat}°`, x, y);
  }

  const [gx, gy] = project(CENTRAL_EUROPE.lon, CENTRAL_EUROPE.lat);
  ctx.fillStyle = cssVar('--accent');
  ctx.beginPath();
  ctx.arc(gx, gy, 3.5, 0, 2 * Math.PI);
  ctx.fill();
  ctx.font = `11px ${mono}`;
  ctx.fillStyle = cssVar('--text');
  ctx.textAlign = 'left';
  ctx.fillText(T.mapCentralEurope, gx + 8, gy + 1);
  ctx.restore();

  ctx.strokeStyle = cssVar('--text');
  ctx.lineWidth = 1;
  geo.outline(ctx);
  ctx.stroke();
  mapGeometry = geo;
}

// "62.4° N, 12.0° E"
function formatPosition(lat, lon) {
  const ns = lat >= 0 ? T.north : T.south;
  const ew = lon >= 0 ? T.east : T.west;
  return `${fmt.tenth.format(Math.abs(lat))}° ${ns}, ${fmt.tenth.format(Math.abs(lon))}° ${ew}`;
}

// Magnetic local time in hours as "05:23"
function formatHours(hours) {
  const minutes = Math.round(hours * 60) % (24 * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

// Side of the pointer the tooltip sits on; it only changes once the pointer is
// clearly past the middle of the map, so the tooltip does not jump back and forth
const tipSide = { left: false, above: false };
const TIP_OFFSET = 14;
const TIP_HYSTERESIS = 24;

// Tooltip: position, model value and day/night under the pointer, plus the nearest Swarm point
function showMapTip(event) {
  const geo = mapGeometry;
  const tip = $('map-tip');
  if (!geo || !oval) return;
  const box = $('oval-map').getBoundingClientRect();
  const x = event.clientX - box.left;
  const y = event.clientY - box.top;
  if (!geo.inside(x, y)) {
    tip.hidden = true;
    return;
  }

  const [lon, lat] = geo.invert(x, y);
  const percent = new Intl.NumberFormat(T.locale, { style: 'percent', maximumFractionDigits: 0 });
  const cell = `${((Math.round(lon) % 360) + 360) % 360},${Math.round(lat)}`;
  const elevation = sunElevation(Date.parse(oval.forecast_for), lat, lon);
  const lines = [
    `<strong>${formatPosition(lat, lon)}</strong>`,
    T.tipAurora(percent.format((ovalLookup.get(cell) ?? 0) / 100)),
    elevation < DARK_SUN_ELEVATION ? T.tipDark : elevation < 0 ? T.tipTwilight : T.tipDay,
  ];
  const near = (swarm?.points ?? [])
    .map(p => ({ p, distance: Math.hypot(...geo.project(p.lon, p.lat).map((v, i) => v - [x, y][i])) }))
    .filter(n => n.distance <= 8)
    .sort((a, b) => a.distance - b.distance)[0];
  if (near) {
    const { p } = near;
    lines.push(`<strong>Swarm ${p.satellite}</strong> · ${fmt.dateTime.format(new Date(p.timestamp))} UTC`);
    lines.push(T.tipSwarm(fmt.tenth.format(p.qd_lat), formatHours(p.mlt)));
  }
  // Only our own strings and numbers go in here
  tip.innerHTML = lines.join('<br>');
  tip.hidden = false;

  const { width, height } = box;
  if (x > width / 2 + TIP_HYSTERESIS) tipSide.left = true;
  else if (x < width / 2 - TIP_HYSTERESIS) tipSide.left = false;
  if (y > height / 2 + TIP_HYSTERESIS) tipSide.above = true;
  else if (y < height / 2 - TIP_HYSTERESIS) tipSide.above = false;

  // Anchored at the corner facing the pointer, so longer content grows away from
  // it. A finger would cover it, so for touch it becomes a strip on the far side.
  const touch = event.pointerType !== 'mouse';
  Object.assign(tip.style, {
    left: touch ? '8px' : tipSide.left ? '' : `${x + TIP_OFFSET}px`,
    right: touch ? '8px' : tipSide.left ? `${width - x + TIP_OFFSET}px` : '',
    top: touch ? (tipSide.above ? '8px' : '') : tipSide.above ? '' : `${y + TIP_OFFSET}px`,
    bottom: touch ? (tipSide.above ? '' : '8px') : tipSide.above ? `${height - y + TIP_OFFSET}px` : '',
  });
}

function renderOvalText() {
  const percent = new Intl.NumberFormat(T.locale, { style: 'percent', maximumFractionDigits: 0 });
  const peak = oval.points.reduce((max, [, , p]) => Math.max(max, p), 0);
  // OVATION cells around the middle of Europe (lon is 0–359 in the data)
  const centre = oval.points
    .filter(([lon, lat]) => lat >= CENTRAL_EUROPE.lat - 1 && lat <= CENTRAL_EUROPE.lat + 1 && Math.abs(lon - CENTRAL_EUROPE.lon) <= 2)
    .reduce((max, [, , p]) => Math.max(max, p), 0);
  const validFor = fmt.dateTime.format(new Date(oval.forecast_for));

  $('oval-valid').textContent = `${validFor} UTC`;
  $('oval-based').textContent = `${fmt.time.format(new Date(oval.observed_at))} UTC`;
  $('oval-peak').textContent = percent.format(peak / 100);
  $('oval-centre').textContent = percent.format(centre / 100);
  $('oval-map').setAttribute('aria-label', T.ovalLabel(validFor, percent.format(peak / 100), percent.format(centre / 100)));

  const edge = latestNightEdge();
  $('oval-swarm').textContent = edge
    ? T.swarmEdge(fmt.tenth.format(edge.qd_lat), edge.satellite, fmt.time.format(new Date(edge.timestamp)))
    : '–';
  // ESA's terms ask for this credit wherever Swarm data are shown
  $('swarm-credit').textContent = T.swarmCredit(new Date().getUTCFullYear());
  $('swarm-credit').hidden = !swarm;
}

async function updateOval() {
  try {
    const [data, coastlines, edges] = await Promise.all([
      getJson('/api/aurora/oval'),
      land ? Promise.resolve(land) : getJson('/static/data/land.json'),
      // Swarm is a bonus layer: without it the map still shows the model
      getJson('/api/swarm/oval').catch(err => {
        console.warn('Swarm data unavailable:', err);
        return swarm;
      }),
    ]);
    oval = data;
    ovalLookup = new Map(data.points.map(([lon, lat, p]) => [`${lon},${lat}`, p]));
    land = coastlines;
    swarm = edges;
    $('oval-error').hidden = true;
    renderOvalText();
    renderOvalMap();
  } catch (err) {
    console.error('Failed to load the aurora map:', err);
    if (!oval) {
      $('oval-error').textContent = T.errorOval;
      $('oval-error').hidden = false;
    }
  }
}

// ─── Chart ────────────────────────────────────────────────────────────────────

// Dashed line at storm level, drawn behind the bars
const stormLine = {
  id: 'stormLine',
  beforeDatasetsDraw({ ctx, chartArea, scales }) {
    const y = Math.round(scales.y.getPixelForValue(STORM_THRESHOLD)) + 0.5;
    ctx.save();
    ctx.strokeStyle = withAlpha(cssVar('--accent'), 0.8);
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(chartArea.left, y);
    ctx.lineTo(chartArea.right, y);
    ctx.stroke();
    ctx.restore();
  },
};

// Vertical marker at the current time, between measurements and forecast
const nowLine = {
  id: 'nowLine',
  afterDatasetsDraw({ ctx, chartArea, scales }) {
    const now = Date.now();
    if (now < scales.x.min || now > scales.x.max) return;
    const x = Math.round(scales.x.getPixelForValue(now)) + 0.5;
    ctx.save();
    ctx.strokeStyle = cssVar('--text-muted');
    ctx.fillStyle = cssVar('--text-muted');
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.font = `11px ${cssVar('--font-mono')}`;
    ctx.textAlign = 'center';
    ctx.fillText(T.nowMarker, x, chartArea.top - 6);
    ctx.restore();
  },
};

// Sun elevation in degrees, low-precision formula of the Astronomical Almanac
// (good to a fraction of a degree, plenty for shading nights)
const RAD = Math.PI / 180;

// Declination of the Sun and the hour angle at longitude 0, both in radians
function sunPosition(ms) {
  const d = ms / 86_400_000 - 10_957.5;  // days since J2000.0
  const g = (357.529 + 0.98560028 * d) * RAD;
  const lambda = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const epsilon = (23.439 - 0.00000036 * d) * RAD;
  const rightAscension = Math.atan2(Math.cos(epsilon) * Math.sin(lambda), Math.cos(lambda));
  return {
    declination: Math.asin(Math.sin(epsilon) * Math.sin(lambda)),
    hourAngle0: (280.46061837 + 360.98564736629 * d) * RAD - rightAscension,
  };
}

function sunElevation(ms, latDeg, lonDeg) {
  const { declination, hourAngle0 } = sunPosition(ms);
  const lat = latDeg * RAD;
  return Math.asin(
    Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle0 + lonDeg * RAD),
  ) / RAD;
}

// Time spans in which it is dark in Central Europe, sampled every 10 minutes
const darkCache = new Map();
function darkIntervals(from, to) {
  const key = `${from}-${to}`;
  if (!darkCache.has(key)) {
    const step = 10 * 60 * 1000;
    const spans = [];
    let start = null;
    for (let t = from; t <= to; t += step) {
      const dark = sunElevation(t, CENTRAL_EUROPE.lat, CENTRAL_EUROPE.lon) < DARK_SUN_ELEVATION;
      if (dark && start === null) start = t;
      if (!dark && start !== null) {
        spans.push([start, t]);
        start = null;
      }
    }
    if (start !== null) spans.push([start, to]);
    darkCache.clear();
    darkCache.set(key, spans);
  }
  return darkCache.get(key);
}

// Night bands, drawn first so grid lines and bars stay on top
const nightBands = {
  id: 'nightBands',
  beforeDraw({ ctx, chartArea: area, scales: { x } }) {
    if (!area) return;
    ctx.save();
    ctx.fillStyle = cssVar('--bg-raised');
    for (const [from, to] of darkIntervals(x.min, x.max)) {
      const left = Math.max(area.left, x.getPixelForValue(from));
      const right = Math.min(area.right, x.getPixelForValue(to));
      if (right > left) ctx.fillRect(left, area.top, right - left, area.bottom - area.top);
    }
    ctx.restore();
  },
};

// Value on top of each bar when there is room, otherwise only on the highest measured one
const valueLabels = {
  id: 'valueLabels',
  afterDatasetsDraw(c) {
    const bars = c.getDatasetMeta(0).data;
    const points = c.data.datasets[0].data;
    if (!bars.length) return;
    const roomy = bars[0].width >= LABEL_MIN_BAR_PX;
    let peak = -1;
    points.forEach((p, i) => {
      if (p.kind === 'measured' && (peak < 0 || p.y > points[peak].y)) peak = i;
    });

    const { ctx } = c;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    bars.forEach((bar, i) => {
      if (!roomy && i !== peak) return;
      ctx.font = `${i === peak ? 700 : 400} 11px ${cssVar('--font-mono')}`;
      ctx.fillStyle = i === peak ? cssVar('--text') : cssVar('--text-muted');
      ctx.fillText(kpThirds(points[i].y), bar.x, bar.y - 3);
    });
    ctx.restore();
  },
};

// Diagonal hatching for forecast bars, drawn at device resolution
const hatchCache = new Map();
function hatch(c, color) {
  if (!hatchCache.has(color)) {
    const ratio = window.devicePixelRatio || 1;
    const size = 6;
    const tile = document.createElement('canvas');
    tile.width = tile.height = size * ratio;
    const g = tile.getContext('2d');
    g.scale(ratio, ratio);
    g.strokeStyle = shade(color);
    g.lineWidth = 1;
    g.beginPath();
    for (const offset of [-size, 0, size]) {  // three diagonals keep the tile seamless
      g.moveTo(offset, size);
      g.lineTo(offset + size, 0);
    }
    g.stroke();
    const pattern = c.ctx.createPattern(tile, 'repeat');
    pattern.setTransform(new DOMMatrix().scale(1 / ratio));
    hatchCache.set(color, pattern);
  }
  return hatchCache.get(color);
}

function barBackground(ctx) {
  const point = ctx.raw;
  if (!point) return 'transparent';
  const color = levelColor(point.reading.color);
  return point.kind === 'forecast' ? hatch(ctx.chart, color) : color;
}

// Label every 3 h … 10 days, whichever keeps the axis readable; ≥ 24 h lands on midnight UTC
const TICK_STEPS_H = [3, 6, 12, 24, 48, 120, 240];
function buildTimeTicks(scale) {
  const maxTicks = narrowScreen.matches ? 5 : 12;
  const hours = TICK_STEPS_H.find(h => (scale.max - scale.min) / (h * HOUR_MS) <= maxTicks) ?? 240;
  const step = hours * HOUR_MS;
  const ticks = [];
  for (let t = Math.ceil(scale.min / step) * step; t <= scale.max; t += step) ticks.push({ value: t });
  scale.ticks = ticks;
}

function tickLabel(ms) {
  const t = new Date(ms);
  if (t.getUTCHours() !== 0) return fmt.time.format(t);
  // "12 Mar" does not fit five times on a phone, "12/03" does
  return (narrowScreen.matches ? fmt.dayShort : fmt.day).format(t);
}

function chartSeries() {
  const { days, kp, hp30, forecast } = chartData;
  const bar = (reading, kind) => ({ x: Date.parse(reading.timestamp) + KP_MS / 2, y: reading.kp, kind, reading });
  const measured = kp.map(r => bar(r, 'measured'));

  // The forecast looks as far ahead as the range looks back, at most what NOAA provides
  const lastMeasured = kp.length ? Date.parse(kp.at(-1).timestamp) : -Infinity;
  const horizon = Date.now() + Math.min(days, 3) * 24 * HOUR_MS;
  const predicted = visible.forecast
    ? forecast
      .filter(r => Date.parse(r.timestamp) > lastMeasured && Date.parse(r.timestamp) < horizon)
      .map(r => bar(r, 'forecast'))
    : [];

  const line = visible.hp30
    ? hp30.map(r => ({ x: Date.parse(r.timestamp) + HP30_MS / 2, y: r.hp30, reading: r }))
    : [];
  return { measured, predicted, line };
}

function showChartError(message) {
  if (chart) {
    chart.destroy();
    chart = null;
  }
  $('chart-error').textContent = message;
  $('chart-error').hidden = false;
}

function renderChart() {
  if (!hasChartJs || !chartData.kp.length) {
    showChartError(T.errorHistory);
    return;
  }
  $('chart-error').hidden = true;

  const { measured, predicted, line } = chartSeries();
  const bars = [...measured, ...predicted];
  const start = Date.parse(chartData.kp[0].timestamp);
  const lastEnd = bars.at(-1).x + KP_MS / 2;
  const end = chartData.archive ? lastEnd : Math.max(lastEnd, Date.now());
  // Hp30 is open-ended, so the axis grows beyond 9 during extreme storms
  const top = Math.max(9, Math.ceil(Math.max(...bars.map(p => p.y), ...line.map(p => p.y))));
  const faint = cssVar('--text-faint');
  const border = cssVar('--border');
  const narrow = narrowScreen.matches;
  const dense = chartData.days > 3 || narrow;
  const tickFont = { size: narrow ? 11 : 12, family: cssVar('--font-mono') };

  if (chart) chart.destroy();
  chart = new Chart($('kp-chart'), {
    type: 'bar',
    data: {
      datasets: [
        {
          label: 'Kp',
          data: bars,
          halfWidth: KP_MS / 2,
          backgroundColor: barBackground,
          borderColor: ({ raw }) => (raw ? shade(levelColor(raw.reading.color)) : 'transparent'),
          borderWidth: 1,
          borderRadius: 0,
          borderSkipped: false,
          barPercentage: 0.85,
          categoryPercentage: 0.9,
          order: 1,
        },
        {
          type: 'line',
          label: 'Hp30',
          data: line,
          halfWidth: HP30_MS / 2,
          borderColor: withAlpha(cssVar('--hp30'), 0.9),
          borderWidth: dense ? 1 : 1.25,
          pointRadius: 0,
          pointHoverRadius: 3,
          pointHoverBackgroundColor: cssVar('--hp30'),
          stepped: 'middle',
          order: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reducedMotion ? false : { duration: 300 },
      layout: { padding: { top: 22 } },
      interaction: { mode: 'interval', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: cssVar('--bg-card'),
          borderColor: cssVar('--border-strong'),
          borderWidth: 1,
          titleColor: cssVar('--text'),
          bodyColor: cssVar('--text-muted'),
          padding: 10,
          cornerRadius: 0,
          displayColors: false,
          callbacks: {
            title: items => {
              const barItem = items.find(i => i.datasetIndex === 0);
              return barItem
                ? formatInterval(barItem.raw.reading.timestamp)
                : formatSpan(Date.parse(items[0].raw.reading.timestamp), HP30_MS);
            },
            label: item => {
              const { reading } = item.raw;
              if (item.datasetIndex === 1) {
                const from = Date.parse(reading.timestamp);
                return `Hp30 ${kpThirds(reading.hp30)} (${fmt.kp.format(reading.hp30)}) · ${fmt.time.format(new Date(from))}–${fmt.time.format(new Date(from + HP30_MS))}`;
              }
              const value = `Kp ${kpThirds(reading.kp)} (${fmt.kp.format(reading.kp)}) · ${levelName(reading.color)}`;
              return item.raw.kind === 'forecast'
                ? [`${T.forecast}: ${value}`, T.source.forecast]
                : [value, sourceLabel(reading)];
            },
          },
        },
      },
      scales: {
        x: {
          type: 'linear',
          min: start,
          max: end,
          grid: { display: false },
          border: { color: border },
          afterBuildTicks: buildTimeTicks,
          ticks: { color: faint, font: tickFont, maxRotation: 0, callback: tickLabel },
        },
        y: {
          min: 0,
          max: top,
          grid: { color: border },
          border: { display: false },
          title: { display: !narrow, text: 'Kp', color: faint, font: tickFont },
          ticks: { stepSize: 1, color: faint, font: tickFont },
        },
        // Right-hand axis naming the NOAA storm levels
        g: {
          position: 'right',
          min: 0,
          max: top,
          grid: { display: false },
          border: { display: false },
          ticks: {
            stepSize: 1,
            color: faint,
            font: tickFont,
            callback: value => (value >= 5 && value <= 9 ? `G${value - 4}` : ''),
          },
        },
      },
    },
    plugins: [nightBands, stormLine, valueLabels, nowLine],
  });

  const peak = peakOf(chartData.kp);
  let label = T.chartLabel(
    fmt.dateTime.format(new Date(start)),
    fmt.dateTime.format(new Date(Date.parse(chartData.kp.at(-1).timestamp) + KP_MS)),
    kpThirds(peak.kp),
    formatInterval(peak.timestamp),
  );
  if (predicted.length) label += T.chartForecastLabel(kpThirds(peakOf(predicted.map(p => p.reading)).kp));
  $('kp-chart').setAttribute('aria-label', label);
}

async function updateChart() {
  const request = ++chartRequest;
  if (archive) {
    const { start } = archive;
    try {
      const data = await getJson(`/api/kp/archive?start=${start}&days=${ARCHIVE_DAYS}`);
      if (request !== chartRequest) return;
      chartData = { days: ARCHIVE_DAYS, kp: data.readings, hp30: data.hp30, forecast: [], archive: true };
      renderChart();
    } catch (err) {
      if (request !== chartRequest) return;
      console.error('Failed to load archive:', err);
      showChartError(T.errorArchive);
    }
    return;
  }

  const days = rangeDays;
  const [kp, hp30, forecast] = await Promise.allSettled([
    getJson(`/api/kp/history?days=${days}`),
    getJson(`/api/hp30/history?days=${days}`),
    getJson('/api/kp/forecast'),
  ]);
  if (request !== chartRequest) return;  // another range was picked meanwhile
  [kp, hp30, forecast]
    .filter(r => r.status === 'rejected')
    .forEach(r => console.error('Failed to load chart data:', r.reason));

  const sameRange = !chartData.archive && chartData.days === days;
  // A failed refresh keeps the previous Hp30 and forecast rather than dropping them
  if (hp30.status === 'fulfilled') live.hp30 = hp30.value.readings;
  if (forecast.status === 'fulfilled') live.forecast = forecast.value.readings;
  if (kp.status === 'fulfilled') {
    chartData = {
      days,
      kp: kp.value.readings,
      hp30: hp30.status === 'fulfilled' ? hp30.value.readings : (sameRange ? chartData.hp30 : []),
      forecast: live.forecast,
      archive: false,
    };
    renderChart();
  } else if (!sameRange || !chartData.kp.length) {
    showChartError(T.errorHistory);  // a failed range switch must not show stale data
  }
  renderOutlook();
}

// While a past period is shown, the status card still needs the latest Hp30 and forecast
async function updateLiveOutlook() {
  const [hp30, forecast] = await Promise.allSettled([getJson('/api/hp30/history?days=1'), getJson('/api/kp/forecast')]);
  if (hp30.status === 'fulfilled') live.hp30 = hp30.value.readings;
  if (forecast.status === 'fulfilled') live.forecast = forecast.value.readings;
  renderOutlook();
}

// ─── Archive ──────────────────────────────────────────────────────────────────

const isoDay = ms => new Date(ms).toISOString().slice(0, 10);

// Shows a past period (or the live range again with null), keeps buttons and the address in step
function setArchive(start) {
  archive = start ? { start } : null;
  document.querySelectorAll('.range button[data-days]').forEach(b => {
    b.setAttribute('aria-pressed', String(!archive && Number(b.dataset.days) === rangeDays));
  });
  document.querySelectorAll('.archive-storms button').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.start === start));
  });

  const caption = $('archive-caption');
  caption.hidden = !archive;
  if (archive) {
    const from = Date.parse(start);
    const period = T.archivePeriod(fmt.date.format(new Date(from)), fmt.date.format(new Date(from + (ARCHIVE_DAYS - 1) * DAY_MS)));
    $('archive-text').textContent = T.storms[start] ? `${T.storms[start]} ${period}` : period;
  } else {
    $('archive-date').value = '';
  }

  const url = new URL(location.href);
  if (archive) url.searchParams.set('archive', start);
  else url.searchParams.delete('archive');
  history.replaceState(null, '', url);
  updateChart();
}

document.querySelectorAll('.archive-storms button').forEach(button => {
  button.addEventListener('click', () => {
    $('archive-date').value = '';
    setArchive(button.dataset.start);
  });
});

// A picked day is shown with the day before and the two after
$('archive-date').max = isoDay(Date.now());
$('archive-date').addEventListener('change', event => {
  const day = Date.parse(event.target.value);
  if (Number.isNaN(day)) return;
  setArchive(isoDay(Math.max(day - DAY_MS, Date.parse('1932-01-01'))));
});

$('archive-back').addEventListener('click', () => setArchive(null));

// ─── Solar activity ───────────────────────────────────────────────────────────

// OPS-SAT from launch to the end of its mission
const OPS_SAT = { from: Date.UTC(2019, 11, 18), to: Date.UTC(2024, 4, 23) };
const FLUX_MEAN_DAYS = 81;

let flux = null;
let fluxChart = null;
let fluxRange = 'all';  // 'all' since 2019, or 'year'
let fluxLoadedAt = 0;

// Centred running mean; days with too many gaps in their window stay empty
function centredMean(values, window) {
  const half = (window - 1) / 2;
  const sums = [0];
  const counts = [0];
  values.forEach(v => {
    sums.push(sums.at(-1) + (v ?? 0));
    counts.push(counts.at(-1) + (v == null ? 0 : 1));
  });
  return values.map((_, i) => {
    if (i < half || i >= values.length - half) return null;
    const n = counts[i + half + 1] - counts[i - half];
    return n >= window * 0.75 ? (sums[i + half + 1] - sums[i - half]) / n : null;
  });
}

function fluxSeries() {
  const start = Date.parse(flux.start);
  const point = (i, y) => ({ x: start + i * DAY_MS + DAY_MS / 2, y });
  const daily = flux.values.map((v, i) => point(i, v));
  const mean = centredMean(flux.values, FLUX_MEAN_DAYS).map((v, i) => point(i, v));
  const outlook = flux.outlook.map(d => ({ x: Date.parse(d.day) + DAY_MS / 2, y: d.f107, day: d }));
  return { daily, mean, outlook };
}

// Shaded period in which OPS-SAT was in orbit
const opsSatBand = {
  id: 'opsSatBand',
  beforeDatasetsDraw({ ctx, chartArea, scales }) {
    const from = Math.max(scales.x.getPixelForValue(OPS_SAT.from), chartArea.left);
    const to = Math.min(scales.x.getPixelForValue(OPS_SAT.to), chartArea.right);
    if (to <= from) return;
    ctx.save();
    ctx.fillStyle = withAlpha(cssVar('--hp30'), 0.12);
    ctx.fillRect(from, chartArea.top, to - from, chartArea.bottom - chartArea.top);
    ctx.fillStyle = cssVar('--hp30');
    ctx.font = `11px ${cssVar('--font-mono')}`;
    ctx.textBaseline = 'top';
    ctx.fillText('OPS-SAT', from + 6, chartArea.top + 6);
    ctx.restore();
  },
};

// Since 2019: one tick per year; 12 months: one per month. Every other one on small screens.
function fluxTicks(scale) {
  const step = narrowScreen.matches ? 2 : 1;
  const first = new Date(scale.min);
  const ticks = [];
  if (fluxRange === 'all') {
    for (let y = first.getUTCFullYear() + 1; Date.UTC(y, 0, 1) <= scale.max; y += step) {
      ticks.push({ value: Date.UTC(y, 0, 1) });
    }
  } else {
    for (let m = first.getUTCMonth() + 1; ; m += step) {
      const t = Date.UTC(first.getUTCFullYear(), m, 1);
      if (t > scale.max) break;
      ticks.push({ value: t });
    }
  }
  scale.ticks = ticks;
}

function fluxTickLabel(ms) {
  const t = new Date(ms);
  if (fluxRange === 'all') return t.getUTCFullYear();
  return t.getUTCMonth() === 0 ? [fmt.month.format(t), t.getUTCFullYear()] : fmt.month.format(t);
}

function renderFluxText() {
  const start = Date.parse(flux.start);
  const lastIndex = flux.values.findLastIndex(v => v != null);
  if (lastIndex >= 0) {
    $('flux-latest').textContent = T.fluxLatest(
      fmt.whole.format(flux.values[lastIndex]), fmt.day.format(new Date(start + lastIndex * DAY_MS)));
  }
  const recent = flux.values.slice(-FLUX_MEAN_DAYS).filter(v => v != null);
  if (recent.length) {
    $('flux-mean').textContent = T.fluxValue(fmt.whole.format(recent.reduce((a, b) => a + b, 0) / recent.length));
  }
  if (flux.outlook.length) {
    const values = flux.outlook.map(d => d.f107);
    $('flux-outlook').textContent = T.fluxRange(fmt.whole.format(Math.min(...values)), fmt.whole.format(Math.max(...values)));
    const peak = flux.outlook.reduce((a, b) => (b.kp_max > a.kp_max ? b : a));
    $('flux-kp').textContent = T.fluxKp(peak.kp_max, fmt.day.format(new Date(Date.parse(peak.day))));
  }
  if (flux.outlook_issued) $('flux-outlook-key').textContent = T.fluxOutlookKey(fmt.day.format(new Date(flux.outlook_issued)));
}

function renderFluxChart() {
  if (!hasChartJs) return;
  const { daily, mean, outlook } = fluxSeries();
  const end = Math.max(daily.at(-1).x, outlook.at(-1)?.x ?? 0) + DAY_MS / 2;
  const start = fluxRange === 'all' ? Date.parse(flux.start) : end - 365 * DAY_MS;
  const shown = [...daily, ...outlook].filter(p => p.x >= start && p.y != null);
  const top = Math.ceil(Math.max(...shown.map(p => p.y)) / 50) * 50;
  const faint = cssVar('--text-faint');
  const border = cssVar('--border');
  const narrow = narrowScreen.matches;
  const tickFont = { size: narrow ? 11 : 12, family: cssVar('--font-mono') };
  const line = { pointRadius: 0, pointHoverRadius: 3, halfWidth: DAY_MS / 2, spanGaps: false };

  if (fluxChart) fluxChart.destroy();
  fluxChart = new Chart($('flux-chart'), {
    type: 'line',
    data: {
      datasets: [
        { ...line, label: 'daily', data: daily, borderColor: withAlpha(cssVar('--text-muted'), 0.45), borderWidth: 1, order: 2 },
        { ...line, label: 'mean', data: mean, borderColor: cssVar('--text'), borderWidth: 2, order: 1 },
        { ...line, label: 'outlook', data: outlook, borderColor: cssVar('--accent'), borderWidth: 1.75, borderDash: [4, 3], order: 0 },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      parsing: false,
      normalized: true,
      animation: false,
      layout: { padding: { top: 22 } },
      interaction: { mode: 'interval', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: cssVar('--bg-card'),
          borderColor: cssVar('--border-strong'),
          borderWidth: 1,
          titleColor: cssVar('--text'),
          bodyColor: cssVar('--text-muted'),
          padding: 10,
          cornerRadius: 0,
          displayColors: false,
          callbacks: {
            title: items => fmt.date.format(new Date(items[0].raw.x)),
            label: item => {
              const value = fmt.whole.format(item.raw.y);
              if (item.datasetIndex === 0) return T.tipFluxDaily(value);
              if (item.datasetIndex === 1) return T.tipFluxMean(value);
              return T.tipFluxOutlook(value, item.raw.day.ap, item.raw.day.kp_max);
            },
          },
        },
      },
      scales: {
        x: {
          type: 'linear',
          min: start,
          max: end,
          grid: { display: false },
          border: { color: border },
          afterBuildTicks: fluxTicks,
          ticks: { color: faint, font: tickFont, maxRotation: 0, callback: fluxTickLabel },
        },
        y: {
          min: 50,
          max: Math.max(top, 200),
          grid: { color: border },
          border: { display: false },
          title: { display: !narrow, text: 'F10.7 (sfu)', color: faint, font: tickFont },
          ticks: { stepSize: 50, color: faint, font: tickFont },
        },
      },
    },
    plugins: [opsSatBand, nowLine],
  });

  const peakIndex = daily.reduce((best, p, i) => (p.x >= start && (p.y ?? 0) > (daily[best].y ?? 0) ? i : best),
    daily.findIndex(p => p.x >= start));
  document.querySelector('.key-opssat').hidden = fluxRange !== 'all';
  const label = T.fluxLabel(
    fmt.date.format(new Date(Math.max(start, daily[0].x))),
    fmt.date.format(new Date(daily.at(-1).x)),
    fmt.whole.format(daily[peakIndex].y),
    fmt.date.format(new Date(daily[peakIndex].x)),
  );
  $('flux-chart').setAttribute('aria-label', label + (fluxRange === 'all' ? T.fluxOpsSatLabel : ''));
}

async function updateFlux() {
  try {
    flux = await getJson('/api/solar-flux');
    fluxLoadedAt = Date.now();
    $('flux-error').hidden = true;
    renderFluxText();
    renderFluxChart();
  } catch (err) {
    console.error('Failed to load solar flux:', err);
    if (!flux) {
      $('flux-error').textContent = T.errorFlux;
      $('flux-error').hidden = false;
    }
  }
}

// ─── Wiring ───────────────────────────────────────────────────────────────────

if (hasChartJs) {
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.font.size = 12;

  // Hovering anywhere inside an interval picks that interval's Kp bar and Hp30 value
  Chart.Interaction.modes.interval = (c, event) => {
    const area = c.chartArea;
    if (event.x < area.left || event.x > area.right || event.y < area.top || event.y > area.bottom) return [];
    const x = c.scales.x.getValueForPixel(event.x);
    const items = [];
    c.data.datasets.forEach((dataset, datasetIndex) => {
      if (!c.isDatasetVisible(datasetIndex)) return;
      const index = dataset.data.findIndex(p => p.y != null && Math.abs(p.x - x) <= dataset.halfWidth);
      if (index !== -1) items.push({ element: c.getDatasetMeta(datasetIndex).data[index], datasetIndex, index });
    });
    return items;
  };
}

document.querySelectorAll('.range button[data-days]').forEach(button => {
  button.addEventListener('click', () => {
    rangeDays = Number(button.dataset.days);
    setArchive(null);
  });
});

document.querySelectorAll('.flux-range button').forEach(button => {
  button.addEventListener('click', () => {
    fluxRange = button.dataset.flux;
    document.querySelectorAll('.flux-range button').forEach(b => {
      b.setAttribute('aria-pressed', String(b === button));
    });
    if (flux) renderFluxChart();
  });
});

document.querySelectorAll('button.key').forEach(button => {
  button.addEventListener('click', () => {
    const series = button.dataset.series;
    visible[series] = !visible[series];
    button.setAttribute('aria-pressed', String(visible[series]));
    if (chartData.kp.length) renderChart();
  });
});

document.querySelectorAll('.map-views button').forEach(button => {
  button.addEventListener('click', () => {
    mapView = button.dataset.view;
    document.querySelectorAll('.map-views button').forEach(b => {
      b.setAttribute('aria-pressed', String(b === button));
    });
    $('map-tip').hidden = true;
    renderOvalMap();
  });
});

$('oval-map').addEventListener('pointermove', showMapTip);
$('oval-map').addEventListener('pointerdown', showMapTip);
// A mouse leaving hides the tooltip; after a tap it stays until the next tap elsewhere
$('oval-map').addEventListener('pointerleave', event => {
  if (event.pointerType === 'mouse') $('map-tip').hidden = true;
});
document.addEventListener('pointerdown', event => {
  if (event.target !== $('oval-map')) $('map-tip').hidden = true;
});

// Redraw the map at its new size; the canvas is drawn in device pixels
new ResizeObserver(() => requestAnimationFrame(renderOvalMap)).observe($('oval-map'));

narrowScreen.addEventListener('change', () => {
  if (chartData.kp.length) renderChart();
  if (flux) renderFluxChart();
});

function refresh() {
  updateCurrent();
  updateOval();
  if (archive) updateLiveOutlook();
  else updateChart();
  updateSolarWind();
  // One value per day: reloading every hour is plenty
  if (Date.now() - fluxLoadedAt > HOUR_MS) updateFlux();
}

applyLanguage();
buildTables();
const archiveParam = params.get('archive');
if (/^\d{4}-\d{2}-\d{2}$/.test(archiveParam ?? '') && archiveParam >= '1932-01-01' && archiveParam <= isoDay(Date.now())) {
  setArchive(archiveParam);  // loads the chart itself
  updateLiveOutlook();
}
refresh();
setInterval(refresh, REFRESH_MS);
setInterval(() => {
  renderUpdated();
  chart?.draw();  // moves the "now" marker
}, 30_000);
