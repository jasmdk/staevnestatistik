# Stævnestatistik – plan, krav og beslutninger

Statistik-modul til svømmestævner: registrering af diskvalifikationer (DSQ), DNS og el-tids-hændelser per løb/heat/bane, afstemning per løb og statistik per afsnit og samlet stævne.

- **Fase 1 (nu):** prototype som Claude artifact med storage – `staevnestatistik/index.html`.
- **Fase 2 (senere):** selvstændig webapp der kan køre på et almindeligt webhotel.

Planen vedligeholdes løbende. Nye beslutninger tilføjes nederst i beslutningsloggen med dato.

---

## 1. Krav (prototype)

### 1.1 Faser i brugerfladen
1. **Opsætning** – opret stævne, importér startliste per afsnit, vælg el-tid ja/nej.
2. **Afvikling** – indtastning for det aktuelle løb (heat → bane → hændelse).
3. **Afstemning** – per løb: antal svømmere på startlisten, antal DNS, antal DSQ, (gennemført = start − DNS − DSQ), markér som afstemt.
4. **Statistik** – tal og grafer per afsnit og samlet for stævnet.

Afvikling, afstemning og statistik skal kunne køre **offline**.

### 1.2 Import af startliste (Swimify Meet Manager)
- Upload af PDF-startliste (Swimify, fx "Datahandling: Swimify 2.12").
- Udtræk:
  - stævnenavn, sted/bassin (fx "25m"), dato
  - afsnit (ikke altid angivet i PDF'en → brugeren navngiver afsnittet ved import, standard "Afsnit N")
  - antal baner og banenumre (største banenummer set i heat-tabellerne; tomme baner står med blot et nummer)
  - løbsliste: løbsnummer, distance, disciplin, køn (Damer/Herrer/Mix), antal heats
  - svømmere per heat/bane: navn, årgang, klub, tilmeldingstid → bruges til navneopslag
- Formatet set i praksis:
  - `Løb 1, 50m Butterfly Damer Final 1 (4)` = løb 1, heat 1 af 4
  - `Løb 23, 400m Medley Damer Final` = løb med ét heat
  - `Bane Navn Født Klub 09:30Start:Tilm` = tabelhoved (starttid)
  - `2 Ella Skovsbøl 2013 Aarhus Swim - Lyseng 1:05.30` = bane, navn, år, klub, tilm.tid
  - Sidefod: `17-01-2025 20:50.06 Datahandling: Swimify 2.12 Licens til: ... Side 1/13`
  - Andre linjer (fx "Medalje overrækkelse ...") ignoreres.
- Fallback: indsæt tekst kopieret fra PDF'en.
- **Link til startliste:** ikke muligt i artifact (CSP blokerer hentning fra andre domæner). Kræver server-proxy i webhotel-versionen.
- Stævne typisk 1–5 afsnit over 1–3 dage. Hver import = ét afsnit.

### 1.3 Registreringer (afvikling)
Alle registreringer er knyttet til **afsnit → løb → heat → bane**. Når heat og bane er valgt, vises svømmerens navn.

| Type | Kræver el-tid | Ekstra data |
|---|---|---|
| DSQ | nej | diskkode, ca. meter (valgfrit, de fleste koder) |
| DNS | nej | – |
| Backuptid brugt | ja | årsag: manglende pladetid / andet (udelukker >0,3 s og spot-on) |
| Tid > 0,3 s afvigelse | ja | – |
| Spot-on tid | ja | – |

- El-tid sættes med flueben for hele stævnet og styrer om el-tids-knapperne vises.
- Aktuelt løb: man kan markere et løb som afsluttet / gå til næste løb, og kan altid gå tilbage og rette i tidligere løb.
- Minimal tastning: alt vælges med klik/tryk. Fritekst kun til navne på stævne/afsnit og evt. note.

### 1.4 Diskvalifikationskoder
- Vælges fra en oversigt grupperet efter regelområde (start, fri, ryg, bryst, butterfly, medley, holdkap, generelt).
- Hurtigt filter: søgefelt der matcher stikord i kode og tekst.
- Meter-angivelse: vælg længde (1..n ud fra distance og bassinlængde) og position i længden (start/udspring, ~5 m, midt, før vending, vending/mål) → omregnes til ca. meter.
- Kodelisten kommer fra `D:\projects\DQ-koder WA svømmeregler.docx`: 89 koder i grupperne Start, Fri, Ryg, Bryst, Butterfly, Medley, Svømning, Holdkap (10.4.x), Udstyr (14.x) og Stævnereglement (SSR, aug. 2026). Koden er regelnummeret som i dokumentet (fx `7.7-2`, `SSR 12.4`); "Område" vises under teksten og indgår i søgningen.
- Uden meter-angivelse: start, udstyr, SSR, 9.1, 9.2, 10.2.1 (DNF), 10.2.7–10.2.9 og holdkap 10.4.x.

### 1.4a Afstemning – formål
Appen samler op undervejs i stævnet. Afstemningen sker **løb for løb, mens stævnet kører**: det, der er registreret i stævnedatabasen (sekretariatets foreløbige resultat for løbet), sammenholdes med det, vi noterede, mens løbet blev afviklet. Formålet er at fange fejl i processen, fx en forkert indtastning eller en disk-seddel, der er forsvundet.

Processen for et løb:
1. Løbet afvikles; DSQ, DNS og el-tids-hændelser registreres i appen.
2. Sekretariatet indtaster løbet i stævnedatabasen (foreløbigt resultat).
3. **Afstemning**: vores tal (svømmere, DNS, DSQ og hvem/hvilken kode) holdes op mod sekretariatets foreløbige resultat; afvigelser rettes, og løbet markeres som afstemt.
4. Først derefter sendes den foreløbige resultatliste til godkendelse hos overdommeren og tilbage til sekretariatet, som gør den officiel og publicerer den.

Den publicerede resultatliste (fx "Resultatliste" på svømmetider.dk) kommer først efter stævnet og bruges **ikke** af appen.

### 1.5 Statistik
- Per afsnit og samlet for stævnet.
- DSQ fordelt på kode og køn; DSQ per regelområde.
- DNS, backuptid (fordelt på årsag), >0,3 s, spot-on.
- Vises både som tal (tabeller) og grafer hen over afsnittene.

### 1.6 Brugbarhed
- Primært iPad, skal også fungere på telefon (~400 px).
- Store trykflader (min. 44 px), lys/mørk tilstand.

---

## 2. Datamodel (prototype)

```
Meet      { id, name, venue, poolLength, electronicTiming, laneNumbers[], createdAt, updatedAt }
Session   { id, meetId, name, date, order, currentEventId, importedFrom }
Event     { id, sessionId, number, distance, stroke, gender, heats, lanes[], status: open|done, reconciled }
Entry     { eventId, heat, lane, name, birthYear, club, entryTime }       (gemmes i Event)
Record    { id, meetId, sessionId, eventId, heat, lane, type, code?, meters?, reason?, note?, createdAt, updatedAt, deleted? }
          type ∈ DSQ | DNS | BACKUP | OVER03 | SPOTON
```

---

## 3. Beslutninger (log)

| Dato | Beslutning | Begrundelse |
|---|---|---|
| 2026-12-01 | Prototype som én HTML-fil (vanilla JS, ingen build) | Let at flytte til webhotel senere; ingen toolchain. |
| 2026-12-01 | PDF læses i browseren med pdf.js (UMD fra cdnjs, kører uden separat worker) | Artifact-CSP tillader kun scripts fra cdnjs m.fl.; samme løsning virker på webhotel. |
| 2026-12-01 | Lagring: localStorage først (offline), spejles til artifact `db` når den er tilgængelig | Offline-krav; `db` giver deling/backup. Sidste skrivning vinder per post (`updatedAt`). |
| 2026-12-01 | Alle hændelser gemmes som Record per heat/bane (også el-tid) | Giver afstemning, navneopslag og statistik fra samme data. |
| 2026-12-01 | Køn for DSQ-statistik afledes af løbets køn | Startlisten har ikke køn per svømmer; Mix-løb tælles som "Mix". |
| 2026-12-01 | Grafer tegnes som inline SVG (ingen chart-bibliotek) | Færre afhængigheder, virker offline. |
| 2026-12-01 | Implementering delegeres til billigere model (Sonnet); review af Opus | Brugerens ønske. |
| 2026-12-01 | Diskkoder i prototypen: foreløbig liste efter World Aquatics SW 4–10 | Skal valideres mod DSU-liste. |
| 2026-12-01 | Højst én post af hver type per bane i et heat; ret ved at slette og registrere igen | Simpel afstemning; holdkap kræver senere flere DSQ per bane. |
| 2026-12-01 | Holdkap: DSQ angiver hvilken svømmer (1.–4. tur, ved holdmedley med svømmeart ryg/bryst/butterfly/fri) + valgfrit navn. Meter regnes for hele løbet ud fra turen. Tyvskifte (SW 10.11) kan ikke vælges for 1. svømmer; startkoder foreslår 1. svømmer | Swimify-startlister viser kun holdnavn per bane, ikke de fire svømmere (set i Midt Øst Cup 4, 2024). Record får felterne `leg` og `swimmer`. |
| 2026-12-01 | db-layout v2: `meets/{id}` = kun metadata + `sessionOrder`; `meets/{id}/sessions/{sid}` = ét afsnit (løb + startliste, klubnavne i en tabel pr. afsnit); `meets/{id}/records/{rid}` uændret. Afsnit skrives før metadata; uændrede afsnit skrives ikke igen. Gammelt format læses og migreres ved første ændring | Et dokument må højst være 256 KiB; ét dokument pr. stævne kunne sprænges ved store stævner. Nu ca. 34 KB pr. 576 starter (≈ 4.000 starter pr. afsnit). |
| 2026-12-01 | Sletning af stævne/afsnit fjerner dokumenterne fra databasen (afsnit + registreringer); kun en lille slettemarkering bliver tilbage, så andre enheder også skjuler stævnet | Tidligere blev stævnet kun markeret som slettet, og alle data (inkl. navne) blev liggende. |
| 2026-12-01 | Sletninger fra andre enheder respekteres: en lokal registrering, der mangler i databasen og ikke venter i køen, fjernes lokalt (sendes ikke op igen). Stævnernes metadata hentes hvert minut og når siden får fokus, så et stævne slettet andetsteds forsvinder | En åben side sendte slettede registreringer op igen. |
| 2026-12-01 | Webhotel-versionen får brugere med e-mail-login, administratorrolle (første bruger bliver admin, sidste admin kan ikke fjernes), admin-oversigt over brugere og adgang til stævner kun for ejer og inviterede (se §4.1–4.4) | Brugerens krav. Login og deling pr. e-mail er flyttet fra "udvidelser" til krav. |
| 2026-12-01 | Rigtig løsning: selvstændig PHP-app i undermappe af aarhusswim-sitet; samme database som WordPress med præfiks `ss_` | Brugerens valg. Uafhængig af WordPress-opdateringer, let at flytte, offline (service worker) uden konflikter; virker på webhoteller med kun én database. |
| 2026-12-01 | Afsnit og registreringer gemmes som JSON-dokumenter i MySQL (samme format som prototypen); registreringer får en server-sekvens, så enheder henter "ændringer siden" hvert 10. sek. | Genbruger prototypens frontend-model og offline-kø; enkel synkronisering uden websockets (virker på almindeligt webhotel). |
| 2026-12-01 | Login-mails: `mail.mode` = log (udvikling: koden vises på skærmen og skrives til var/mail.log), mail (PHP mail()) eller smtp | WAMP kan ikke sende mail; webhotellet kan. |
| 2026-12-01 | Admin-tabellen: "Sidst ændret" fjernet fra visningen (data gemmes stadig); navn + e-mail i én kolonne; sortering på alle kolonner. Tekst sorteres dansk, men "Aa" behandles som A, ikke Å | Brugerens ønske: "Sidst aktiv" er nok; e-mail blev brudt bogstav for bogstav; sortering på klub. "Aarhus Swim" skal stå under A. |
| 2026-12-01 | Admin viser "Sidst aktiv" (`ss_users.last_seen_at`, sættes ved login og højst hvert 10. min. ved brug) og "Sidst ændret" (`last_change_at`, sættes ved enhver vellykket ændring under `meets/…`). Databasen opgraderes automatisk (schema_version 2 i `ss_settings`) | Brugere forbliver logget ind i op til 60 dage, så "sidst logget ind" siger ikke meget om aktivitet. |
| 2026-12-01 | Backuptid, >0,3 s og spot-on udelukker hinanden: højst én af dem pr. bane i et heat. Når én er registreret, er de andre slået fra med en forklaring; man retter ved at slette den registrerede | Brugerens afklaring. Samme mønster som DSQ (slet og registrér igen). |
| 2026-12-01 | Bane-panelet lukkes ved fanebyt (hører til Afvikling); under banerne står "Tryk på en bane for at registrere …" inkl. el-tid når det er slået til | Brugeren fandt ikke el-tids-knapperne, som ligger i bane-panelet. |
| 2026-12-01 | `.htaccess` sætter `Cache-Control: no-cache` på html/js/webmanifest/svg (kræver mod_headers) | Browseren viste en gammel version efter opdatering. Lokalt er mod_headers slået fra i WAMP. |
| 2026-12-01 | Mail på one.com: `mode` = smtp via `send.one.com`, port 587 (STARTTLS), login med en postkasse på eget domæne, som også er afsender. Bekræftet af brugeren: login-mails kommer frem | one.com's anbefaling til programmer; afsender på eget domæne undgår afvisning/spam. |
| 2026-12-01 | Afstemning sker løb for løb under stævnet mod sekretariatets foreløbige resultat, før overdommeren godkender; den publicerede resultatliste bruges ikke (idéen om at indlæse resultatlisten er droppet) | Resultatlisten findes først efter stævnet; appens formål er at fange fejl undervejs (forkert indtastning, forsvundne disk-sedler). |
| 2026-12-01 | Stævner oprettes ud fra et svømmetider.dk-link (kun id bruges); serveren henter stævnesiden og startliste-PDF'erne (proxy begrænset til svømmetider.dk/filer/staevner/{id}/uploads/), PDF'erne læses i browseren med pdf.js som før | Brugerens forslag: mindre tastearbejde og flere oplysninger om stævnet. Browseren kan ikke selv hente fra et andet domæne (CORS). Kontaktpersoner gemmes ikke (personoplysninger uden formål). |
| 2026-12-01 | DSQ og DNS kan ikke registreres på en tom bane (ingen svømmer/hold på startlisten); banen viser "Tom bane – ingen svømmer på startlisten". El-tids-knapperne er uændrede | Brugerens krav. Gælder både prototype og rigtig løsning. |
| 2026-12-01 | Inviterede har samme rettigheder som ejeren (inkl. invitere andre og slette stævnet); ejeren kan ikke fjernes fra stævnet | Brugerens afklaring. Ingen "kun læse"-rolle. |
| 2026-12-01 | Offentlig deling af statistik udskydes til webhotel-versionen (unik URL pr. stævne, kun statistiksiden) | Artifact-besøgende uden login kan ikke læse databasen; brugeren foretrækker den rigtige løsning frem for øjebliksbilleder i prototypen. |
| 2026-12-01 | Ingen eksempeldata eller "Indlæs eksempel"-knap i appen | Brugeren har altid en rigtig startliste; siden indeholder dermed ingen navne i kildekoden. |
| 2026-12-01 | Diskkoder erstattet med brugerens liste (WA + SSR aug. 2026), genereret direkte fra Word-filen. Skifte-koder 10.4.4/10.4.5 kan ikke vælges for 1. svømmer | Officiel kodeliste; ordret tekst. Tidligere registreringer med gamle `SW x.y`-koder vises kun med kodenummer. |
| 2026-12-01 | Holdkap: højst én DSQ per hold (bane) | Brugerens afklaring – én er nok. |
| 2026-12-01 | Dialoger og beskeder vises i sidens flow under fanerne (ikke `position:fixed`) og scrolles ind i synsfeltet | I artifact-visningen kan rammen være lige så høj som indholdet, så en fast placeret dialog endte nederst på siden. |
| 2026-12-01 | Prototype publiceret: https://claude.ai/artifact/RZygvdqTF2mqX4RBBVvMgo (privat) | Se db-layout v2 ovenfor. |
| 2026-12-05 | Stævner kan arkiveres: de forsvinder fra listen og ligger under en sammenfoldet "Arkiverede (n)", hvor de kan vælges, tages ud af arkivet eller slettes (af ejeren). Arkivering gælder for alle med adgang, kræver net og slår det offentlige link fra; det slås ikke automatisk til igen. Alle med adgang kan arkivere | Brugerens ønske. Arkivering kan fortrydes, så den følger de inviteredes øvrige rettigheder; kun sletning er forbeholdt ejeren. |
| 2026-12-05 | Kun ejeren kan slette stævnet; inviterede ser i stedet "Kun ejeren (navn) kan slette stævnet". Serveren afviser andre med 403. Erstatter delen om sletning i beslutningen fra 2026-12-01 | Brugerens ønske. |
| 2026-12-05 | To nye el-tidsvalg: "Under 0,1 s" (UNDER01) og "Manglende backuptid" (NOBACKUP). Alle fem el-tidsvalg udelukker hinanden pr. bane og heat. Statistikken viser spot-on, under 0,1 s og >0,3 s også som andel af de målte | Under 0,1 s er ingen regel, men viser at officials er opmærksomme, når de fleste ligger der. Manglende backuptid kunne have ført til omsvømning, hvis der heller ikke var en pladetid. |
| 2026-12-05 | "Afsluttet" og "afstemt" gemmes pr. løb som egne registreringer (EVSTATE) i stedet for i afsnittets dokument; serveren afviser en anden el-tidsregistrering på samme løb/heat/bane (409), og appen fjerner så sin egen og viser en besked. Gamle værdier blev flyttet med et midlertidigt migreringsscript, som er kørt og fjernet igen; appen læser ikke længere de gamle felter | To officials kan taste i samme løb og afsnit uden at overskrive hinanden. |
| 2026-12-05 | Baner gemmes pr. løb som de baner, startlisten faktisk trykker (også tomme), fx 2–7 når bane 1 ikke bruges. Afvikling viser løbets egne baner; ældre importer uden baner pr. løb bruger afsnittets baner | Eksempel: svømmetider 13674 bruger bane 2–7. Banerne er som regel de samme i hele stævnet, men kan variere mellem løb; inden for ét løb er de ens i alle heats. |
| 2026-12-05 | Link til den offentlige statistik får forhåndsvisning (Open Graph) med stævnenavn, sted, datoer samt antal starter, DSQ og DNS, og et fast billede. `.htaccess` omskriver `stats.html` til `preview/index.php`, som indsætter tags i den eksisterende side; ugyldigt link giver generiske tags, og uden `mod_rewrite` virker siden som før uden forhåndsvisning. Kun aggregerede tal, aldrig navne, klubber eller baner | Brugerens ønske: links delt i iMessage, Messenger og Slack skal vise, hvad de peger på. Crawlere kører ikke JavaScript, så tags skal ligge i serverens HTML. Eksisterende links ændres ikke. |
| 2026-12-05 | Appen har egne PNG-ikoner (`apple-touch-icon.png` 180, `favicon-32.png`, `icon-192.png`, `icon-512.png`) ud over `icon.svg`, genereret med `php tools/make_icons.php` og linket fra `index.html`, `stats.html` og manifestet | Beskedapps og iOS bruger ikke SVG-ikoner og faldt tilbage til domænets `/favicon.ico` (værtssidens ikon). Placeringen på det nuværende domæne er midlertidig; domænenavnet under forhåndsvisningen følger dog altid den adresse, appen ligger på. |
| 2026-12-05 | Forhåndsvisningens PHP-side ligger som `preview/index.php` (ikke `stats.php`); `.htaccess` omskriver `stats.html` dertil | Webhotellet svarer 403 på alle PHP-filer, der ikke hedder `index.php` (også i undermapper). Nye PHP-indgange skal derfor altid hedde `index.php`. |
| 2026-12-06 | Startlistelinjer uden årgang (typisk holdkap) indlæses. Navn og klub skilles ud fra klubnavne, der står andre steder i samme startliste (længste match i slutningen); findes klubben ikke, bliver hele teksten navnet | Holdkaphold uden årgang blev sprunget over (fx løb 33 i stævne 13674), så starter manglede i statistikken. Allerede importerede afsnit skal indlæses igen for at få holdet med. |
| 2026-12-06 | Afstemning: et løb lukkes sammen, når det markeres afstemt, og afstemte løb skjules. "Vis afstemte løb (n)" viser dem igen; beskeden "afstemt og skjult" har Fortryd. I alt-rækken tæller stadig alle løb | Brugerens ønske: slippe for at scrolle forbi færdige løb, men kunne rette et afstemt løb. |
| 2026-12-06 | DSQ fordelt på køn vises som grupperede søjler (kønnene side om side) i stedet for stablede | Lettere at aflæse og sammenligne kønnene. |
| 2026-12-06 | DSQ-koder sorteres efter svømmeregel-nummer, numerisk pr. led (4.1.1-1 < 4.2.1 < 10.2.2-1), både i kodevælgeren og ved lige antal i statistikken | Rækkefølgen i kodelisten virkede tilfældig. |
| 2026-12-06 | CSS og JS er flyttet ud af HTML-filerne: `css/base.css` (fælles), `css/app.css`, `css/stats.css`, `js/shared.js`, `js/app.js`, `js/stats.js`. Service workerens cache er bumpet til `ss-v3` og indeholder de nye filer | Lettere at læse og vedligeholde. Ingen build-trin; filerne serveres som de er. |
| 2026-12-06 | El-tid i statistikken vises kun, når stævnet har el-tid slået til (var allerede sådan; teksten ved afkrydsningsfeltet nævner nu alle el-tidsvalg) | Opgaveliste 2026-12-06, punkt 5. |
| 2026-12-06 | Import fra Swimify Live Timing er droppet indtil videre (brugerens beslutning) | Swimifys data-API (GraphQL på data-eu.swimify.com) ligger bag Cloudflares bot-beskyttelse, så serveren kan ikke hente derfra, og vi omgår ikke beskyttelsen. Kræver aftale/adgang fra Swimify eller en anden datakilde. |
| 2026-12-09 | DSQ-vinduet åbner med kodelisten (svømmeartens gruppe foldet ud) og uden tastatur; søgning er en knap ("Søg kode eller tekst"), der kan lukkes igen. Koder kan have ekstra søgeord (`kw` i `js/shared.js`), fx tyvstart → 4.4/10.4.5, efb/"ej fortsat bevægelse" → 6.4-1, delfinspark → 7.1-1/7.1-2/7.6-2, og "ej" matcher også "ikke". SSR-koder sorteres efter tallet (SSR 11 < SSR 12.1 < SSR 14) | På mobil fyldte tastaturet det meste af skærmen, og det er ofte hurtigere at vælge i listen. Officials bruger egne betegnelser, som ikke står i regelteksten. |
| 2026-12-02 | Statistikken viser antal starter: besatte baner på startlisten minus DNS, opdelt på individuelle og holdkap (et hold = én start), samt DSQ i procent af starter – pr. afsnit og for hele stævnet | Brugerens krav: antal starter er en vigtig del af statistikken. |
| 2026-12-02 | Bunden af alle sider (app og offentlig statistik) har link til feedback-mail og GitHub-repo; login-siden har en kort introduktion rettet mod Ledende mål | Brugerens ønske, så nye brugere ved hvad de logger ind til og hvor de sender feedback. |
| 2026-12-10 | Monorepo: fælles kode (PHP, JS, CSS, SQL) ligger i `ss-shared/`, og de to apps `staevnestatistik/` og `staevneplan/` ligger side om side under webroden og bruger den via `../ss-shared/` | Begge apps skal dele login og stævnedata uden kopier, så en fejl kun rettes ét sted. Mappestrukturen på webhotellet er den samme som i git. |
| 2026-12-10 | Login og stævner deles mellem apps (`ss_users`, `ss_auth_sessions`, `ss_meets`, `ss_meet_access`), mens brugerens egne dokumenter (fokus, præferencer, løbsplaner) ligger i en egen tabel `user_docs` | Ét login for officials, forældre og trænere. Brugerdata blandes ikke ind i statistikkens tabeller, og Stævnestatistik læser dem aldrig. |
| 2026-12-10 | Brugerdokumenter synkroniseres med flet pr. felt: størst klient-tid `t` vinder, ved lighed vinder det indkomne, og sletning er et tombstone (`_deleted`) | Offline-redigering på flere enheder må ikke overskrive andre felter, og en ældre kopi må ikke genoplive et slettet dokument. |
| 2026-12-10 | Lokal test af Stævneplan bruger databasepræfikset `sst_` (`staevneplan/config.php`). Seed- og røgtests afbryder, hvis præfikset ikke starter med `sst_`, og skriver kun til testdata | Test-data må aldrig blandes ind i rigtige stævner. Præfikset er den eneste sikring mod det. |
| 2026-12-10 | Diskvalifikationer og andre registreringer sendes aldrig til Stævneplan: `meets/{id}/full` og `changes` udelader `records` og `seq` på serveren | Forældre og trænere må ikke se officials' registreringer. Det skal være fravalgt i API'et, ikke kun skjult i brugerfladen. |
| 2026-12-10 | Løbsplaner (`rp`) er private som standard og deles pr. stævne med `prefs.sharePlans = true`. Andre med adgang ser kun planer, der er delt, og ingen e-mailadresser | Planen er trænerens arbejdsredskab, og deling skal være et bevidst valg for det enkelte stævne. |
| 2026-12-10 | Opdatering af en startliste bevarer afsnits- og løb-id'er: et løb med samme løbsnummer får samme id, og kun heats, baner, svømmere og tider ændres | Fokus, præferencer og løbsplaner peger på løb-id. En ny PDF må ikke bryde dem. |
| 2026-12-10 | Starttider pr. heat (`heatTimes`) læses fra startlisten-PDF'en, og parseren genkender tiden i tabelhovedet ("Start") | Tidsplanen, "Live" og "Næste start" i Stævneplan bruger klokkeslættene fra PDF'en. |

### Status for verifikation i prototypen
- PDF-upload via pdf.js: virker – brugeren importerede klubmesterskabets PDF (24 løb) i artifactet.
- Synkronisering til `db`: virker (data set i databasen). db-layout v2 og sletning er testet mod en simuleret database.
- Telefon-layout: testet af brugeren på mobil – ser fornuftigt ud (2026-12-01).

---

## 4. Webhotel-version (under udvikling)

Projekt: `D:\projects\staevnestatistik` (git, branch `main`; skal senere på GitHub). Arkitektur og API-kontrakt: [docs/API.md](docs/API.md).
Prototypen ligger i `prototype/index.html` til reference.

Krav og overvejelser:
- **Placering:** selvstændig PHP-app i en undermappe af aarhusswim-WordPress-sitet (`/aarhusswim/staevnestatistik/`), alene fordi det sparer et separat domæne og webhotel. Ingen link eller anden integration med WordPress; appen er uafhængig af sitet og kan flyttes. Ikke et WordPress-plugin. Lokalt via WAMP (junctions fra `C:\wamp64\www\aarhusswim\staevnestatistik` til `staevnestatistik/` og `C:\wamp64\www\aarhusswim\ss-shared` til `ss-shared/`, se `tools/dev-setup.ps1`).
- **Database:** samme MySQL-database som WordPress (`aarhusswim`), egne tabeller med præfikset `ss_`. WordPress' tabeller røres ikke.
- Typisk webhotel: PHP 8 + MySQL/MariaDB, ingen Node. → Statisk frontend (samme HTML/JS) + lille PHP-API (REST/JSON), ingen Composer.
- Offline: Service worker + IndexedDB med kø af ændringer der synkroniseres når der er net (artifacts tillader ikke service workers, derfor først her).
- Hentning af startliste fra link: PHP-proxy der henter PDF'en (kun fra whitelistede domæner, fx Swimify/livetiming) og sender den til klienten.
- Alternativ import: Lenex (`.lef`/`.lxf`) stævnefil fra Swimify – mere præcis struktur (afsnit, løb, heats, køn per svømmer).
- Eksport: CSV/Excel og PDF-rapport per afsnit/stævne.
- **Offentlig deling af statistik (krav):** hvert stævne får en unik, ikke-gættelig URL (fx `/s/<tilfældigt token>`), der kan åbnes uden login og *udelukkende* viser statistiksiden for det stævne: ingen liste over stævner, ingen opsætning/afvikling/afstemning, ingen navigation til andre stævner. Siden viser live tal (ikke øjebliksbillede).
  - Indhold: kun aggregerede tal (DSQ pr. kode/område/køn, DNS, backuptid, >0,3 s, spot-on pr. afsnit og samlet + grafer). Ingen svømmernavne, heat/bane eller fritekst – derfor ingen følsomme data.
  - Ejeren kan slå delingen til/fra og generere et nyt token (gammelt link holder op med at virke).
  - API-endpoint til den offentlige side returnerer kun de aggregerede tal, så personoplysninger aldrig sendes til offentlige besøgende.
- Data skal kunne slettes per stævne (GDPR: svømmernavne er personoplysninger; opbevaringsperiode skal fastlægges).

### 4.0 Opret stævne fra svømmetider.dk (krav)
- Alle stævner findes på svømmetider.dk. "Nyt stævne" tager et link til stævnet (offentlig side eller kontoret-link); kun stævne-id'et bruges.
- Fra stævnesiden hentes og gemmes: titel, start- og slutdato, bassin, arrangør, lokalarrangør, sted (navn og adresse), filliste og løb pr. dag. Kontaktpersoner gemmes ikke.
- Startlister ("Startliste"-filer) hentes via serveren og indlæses automatisk som afsnit (ét afsnit pr. fil). Afsnittet får filens "Filnavn" fra svømmetider.dk som navn, fx "StartlisteFredag" (kan omdøbes bagefter). Brugeren ser en forhåndsvisning og kan fravælge filer.
- Startlister lægges typisk først op få dage før stævnet: knappen "Hent nye startlister" på stævnet henter filer, der ikke er importeret endnu.
- Manuel oprettelse (navn + PDF/tekst som i prototypen) bevares som reserve.
- Kontoret-links kræver login; derfor bruges id'et til at hente den offentlige side.

### 4.1 Brugere og login (krav)
- Login uden adgangskode: brugeren angiver sin e-mail og får en engangskode tilsendt; koden er tidsbegrænset (fx 15 min) og kan kun bruges én gang. Begræns antal forsøg pr. e-mail/IP.
- Første gang en bruger logger ind, spørges om **navn** og **svømmeklub**. Kan rettes senere af brugeren selv.
- Webhotellet skal kunne sende mail (SMTP); afsenderdomæne skal have SPF/DKIM, så koderne ikke havner i spam.
- Sessionen huskes på enheden (sikker, httpOnly cookie), så man ikke skal logge ind igen under et stævne – vigtigt for offline-brug.

### 4.2 Roller og administration (krav)
- **Den første bruger, der logger ind, bliver automatisk administrator.** Alle senere brugere er almindelige brugere.
- En administrator har adgang til en eller flere administrationssider med en brugeroversigt:
  - navn, e-mail, klub
  - hvornår brugeren sidst var logget ind og sidst var aktiv (har åbnet/brugt appen; opdateres højst hvert 10. min.)
  - navn og e-mail vises samlet i én kolonne; alle kolonner kan sorteres ved klik på overskriften (dansk sortering, men "Aa" som A)
  - antal stævner brugeren har oprettet
  - om brugeren er administrator
- En administrator kan gøre andre brugere til administratorer og fjerne administratorrollen igen.
- **Den sidste administrator kan ikke fjernes** – heller ikke af sig selv. Tjekket skal ligge på serveren (i samme databasetransaktion som ændringen), ikke kun i brugerfladen.
- Administratorrollen giver adgang til administrationssiderne, ikke automatisk adgang til andres stævner (se 4.3).

### 4.3 Adgang til stævner og invitationer (krav)
- En bruger ser **kun sine egne stævner og stævner, vedkommende er inviteret til**. Gælder også administratorer. Adgangen håndhæves i API'et på hvert kald, ikke kun ved at skjule ting i brugerfladen.
- Ejeren af et stævne kan invitere andre ved at angive deres e-mail.
  - Har e-mailen allerede en bruger, får vedkommende adgang med det samme og en mail om det.
  - Har e-mailen ingen bruger endnu, gemmes invitationen og der sendes en mail; adgangen træder i kraft, når personen logger ind første gang med den e-mail.
- **Inviterede får samme rettigheder som ejeren**: registrere, afstemme, importere og slette afsnit, se statistik, invitere andre og fjerne adgange. **Kun ejeren kan slette stævnet** (ændret 2026-12-05).
- Alle med adgang kan se, hvem der har adgang, og fjerne en invitation/adgang igen. Ejeren (den der oprettede stævnet) kan ikke fjernes; ejeren tæller som opretter i admin-oversigten.
- Sletning af stævnet skal bekræftes i brugerfladen (vis stævnenavn og antal afsnit/registreringer), og det logges hvem der slettede hvornår.

### 4.4 Datamodel (første udkast – erstattet af docs/API.md §3, hvor afsnit og registreringer gemmes som JSON-dokumenter som i prototypen)
```
users        (id, email UNIQUE, name, club, is_admin, created_at, last_login_at)
login_codes  (id, email, code_hash, expires_at, used_at, attempts)
meets        (id, owner_id → users, name, venue, pool_length, electronic_timing, public_token NULL, created_at, updated_at, deleted_at)
meet_access  (meet_id, user_id NULL, email, invited_by, created_at)   -- user_id udfyldes når e-mailen logger ind
sessions     (id, meet_id, name, date, sort_order, …)                  -- afsnit
events, entries, records                                                -- som i prototypen
```
- "Antal stævner pr. bruger" i admin-oversigten = antal ikke-slettede `meets` med `owner_id` = brugeren.
- Første bruger: ved oprettelse af en bruger sættes `is_admin = 1`, hvis tabellen `users` er tom (i samme transaktion, så to samtidige første-logins ikke begge bliver admin).

## 5. Udvidelser (noteret – ikke i prototypen)
- Udled de tre el-tids-optællinger (backuptid, >0,3 s, spot-on) og evt. DNS ud fra billede af el-tids-udskrift (OCR/AI).
- Filtrér relevante diskkoder ud fra det valgte løbs disciplin (fx kun bryst-koder + start/generelle ved brystløb; medley/holdkap viser flere grupper).

## 6. Åbne spørgsmål
- Administration: skal en administrator kunne deaktivere eller slette brugere (og hvad sker der så med deres stævner)?
- Skal en administrator kunne overføre ejerskab af et stævne, fx hvis ejeren stopper?
