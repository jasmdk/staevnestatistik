# Stævnestatistik – arkitektur og API-kontrakt

Kontrakten mellem frontend (`staevnestatistik/index.html`, `staevnestatistik/stats.html`, `staevnestatistik/js/`, `staevnestatistik/css/`, `staevnestatistik/sw.js`) og backend (`staevnestatistik/api/`, `ss-shared/lib/` og `staevnestatistik/lib/`).
Ændres kontrakten, opdateres denne fil først.

## 1. Mappestruktur og udrulning

```
staevnestatistik/            git-repo (D:\projects\staevnestatistik)
  staevnestatistik/         ← appen; mappen serveres som /aarhusswim/staevnestatistik/
    index.html               appen: kun HTML-skelet (login, opsætning, afvikling, afstemning, statistik, admin)
    stats.html               offentlig statistikside: stats.html?t=<token>  (kun statistik, intet login)
    css/base.css             fælles stilark (farver, typografi, kort, knapper, tabeller, diagrammer)
    css/app.css, css/stats.css   sidernes egne stilark, indlæses efter base.css
    js/shared.js             fælles JS (window.SS): DSQ-koder sorteret efter regelnummer, diagrammer, statistikvisning
    js/app.js                appens logik: startliste-parser, lager/synkronisering, visninger, handlinger
    js/stats.js              den offentlige statistiksides logik
    preview/index.php        serverer stats.html med Open Graph-tags (link-forhåndsvisning); .htaccess omskriver stats.html → preview/index.php (QSA)
    og-image.png             1200×630 forhåndsvisningsbillede (genereres af tools/make_og_image.php)
    sw.js                    service worker (offline app-shell)
    manifest.webmanifest
    .htaccess                beskytter lib/ og var/; ingen directory listing
    api/index.php            eneste PHP-indgang: router for /api/...
    api/.htaccess            omskriver api/<sti> → api/index.php
    lib/stats.php, dqcodes.php, og.php   app-specifik kode (ikke direkte tilgængelige)
  staevneplan/               ← appen for forældre og trænere; serveres som /aarhusswim/staevneplan/ (lokalt) eller /staevneplan/ (webhotel)
    index.html               appen: login, Svømmere, Live, Næste start, Stævner og Raceplaner
    css/plan.css             stilark
    js/                      plan.js (kerne og visninger), views-*.js, focus.js, docs.js (brugerdokumenter), planupdate.js, raceplan.js, live-logic.js, start.js
    sw.js, manifest.webmanifest, icon*.png, favicon-32.png, apple-touch-icon.png
    api/index.php            eneste PHP-indgang: router for /api/... (se §9)
    api/.htaccess            omskriver api/<sti> → api/index.php
    lib/userdocs.php         brugerens egne dokumenter (tabellen user_docs), flettning og grænser (ikke direkte tilgængelig)
    config.php               valgfri app-konfiguration, fx base_path (gitignored)
  ss-shared/                 ← fælles PHP-kode; ligger som /aarhusswim/ss-shared/ ved siden af appen, låst af .htaccess
    .htaccess                beskytter lib/, sql/, var/, config.php; ingen directory listing
    lib/*.php                http, db, auth, mail, import, meets, admin (ikke direkte tilgængelige)
    sql/schema.sql           tabeller (CREATE TABLE IF NOT EXISTS, præfiks {p})
    config.sample.php        skabelon; kopieres til config.php (gitignored)
    config.php               hemmelig konfiguration (gitignored, beskyttet)
    var/                     logfiler og cache (gitignored, beskyttet)
  docs/  prototype/  tests/  tools/  PLAN.md  README.md
```

Appen kan ligge i en vilkårlig mappe; `base_path` i `ss-shared/config.php` angiver URL-stien til appen. En app-mappe kan have sin egen `config.php`, der overskriver værdier fra den fælles (fx `base_path`). `cookie_path` sættes til `/`, hvis flere apps skal dele login på samme domæne. Ligger mappen under et andet site (fx et WordPress-site), virker det, så længe sitets omskrivningsregler lader eksisterende mapper være (WordPress' standard-.htaccess gør).

Webhotel: upload indholdet af `staevnestatistik/` til en mappe og `ss-shared/` ved siden af, opret `ss-shared/config.php`.

Krav: PHP ≥ 8.1, MySQL ≥ 5.7 / MariaDB ≥ 10.3, PDO MySQL, `mail()` eller SMTP. Ingen Composer, ingen build.

## 2. config.php (ss-shared/config.php)

```php
<?php return [
  'db' => ['host' => 'localhost', 'port' => 3306, 'name' => 'aarhusswim', 'user' => 'root', 'pass' => '', 'prefix' => 'ss_'],
  'base_path' => '/aarhusswim/staevnestatistik',   // URL-sti til app-mappen, uden afsluttende /
  'mail' => [
    'mode' => 'log',               // 'log' = skriv mails til ss-shared/var/mail.log og vis koden i API-svaret (KUN udvikling); 'mail' = PHP mail(); 'smtp' = indbygget SMTP-klient
    'from' => 'noreply@example.dk', 'from_name' => 'Stævnestatistik',
    'smtp' => ['host' => '', 'port' => 587, 'user' => '', 'pass' => '', 'secure' => 'tls'],
  ],
  'session_days' => 60,            // hvor længe man forbliver logget ind
  'dev' => true,                   // true: detaljerede fejl i JSON; false i produktion
];
```

## 3. Database (præfiks `ss_`, InnoDB, utf8mb4)

Data om afsnit og registreringer gemmes som JSON-dokumenter, præcis som i prototypen, så frontendens model genbruges.

| Tabel | Kolonner |
|---|---|
| `ss_users` | `id` INT PK AI, `email` VARCHAR(190) UNIQUE (lowercase), `name` VARCHAR(120), `club` VARCHAR(120), `is_admin` TINYINT, `created_at` DATETIME, `last_login_at` DATETIME NULL, `last_seen_at` DATETIME NULL, `last_change_at` DATETIME NULL |

Skemaændringer i en eksisterende database laves af `migrate_schema()` i `ss-shared/lib/db.php` (versionen står i `ss_settings.schema_version`); nye kolonner tilføjes også i `ss-shared/sql/schema.sql`.
| `ss_login_codes` | `id` PK AI, `email`, `code_hash` CHAR(64) (sha256 af kode + app-salt), `expires_at`, `used_at` NULL, `attempts` INT, `created_at`, `ip` VARCHAR(45) |
| `ss_auth_sessions` | `id` CHAR(64) PK (sha256 af cookie-token), `user_id`, `created_at`, `expires_at`, `last_seen_at`, `user_agent` VARCHAR(255) |
| `ss_meets` | `id` VARCHAR(32) PK (klient-genereret, `[a-z0-9]{6,32}`), `owner_id`, `meta` JSON/LONGTEXT (meet-objekt uden sessions, inkl. `sessionOrder`), `updated_at` BIGINT (ms, fra klient), `deleted_at` DATETIME NULL, `deleted_by` NULL, `public_token` CHAR(32) NULL UNIQUE, `archived_at` DATETIME NULL (skema v3), `created_at` DATETIME |
| `ss_meet_access` | `meet_id`, `email` (lowercase), `user_id` NULL, `invited_by`, `created_at`; PK (`meet_id`,`email`) |
| `ss_sessions` | `meet_id`, `id` VARCHAR(32), `data` LONGTEXT (pakket afsnit som prototypens `packSessionDoc`), `updated_at` BIGINT; PK (`meet_id`,`id`) |
| `ss_records` | `meet_id`, `id` VARCHAR(32), `data` LONGTEXT (record-objekt), `updated_at` BIGINT, `server_seq` BIGINT (global stigende, sat ved hver skrivning); PK (`meet_id`,`id`), INDEX (`meet_id`,`server_seq`) |
| `ss_audit` | `id` AI, `user_id`, `meet_id` NULL, `action` VARCHAR(40), `detail` TEXT, `created_at` |

`server_seq`: tæller fra tabellen `ss_seq` (én række, `UPDATE ss_seq SET v = LAST_INSERT_ID(v+1)`), så klienter kan hente "ændringer siden".

Skemaet oprettes automatisk ved første API-kald, hvis `ss_users` ikke findes (`ss-shared/sql/schema.sql`, `{p}` erstattes med præfiks).

## 4. Godkendelse

- Login: `POST /api/auth/request {email}` → sender 6-cifret kode (gyldig 15 min). Max 5 koder pr. e-mail pr. time og 20 pr. IP pr. time → `429`.
- `POST /api/auth/verify {email, code}` → ved korrekt kode: opret bruger hvis ny (første bruger nogensinde → `is_admin=1`, i en transaktion med `SELECT ... FOR UPDATE`/lås, så to samtidige ikke begge bliver admin), forbind ventende invitationer (`ss_meet_access.email` → `user_id`), sæt `last_login_at`, opret auth-session og cookie. Max 5 forkerte forsøg pr. kode.
- Cookie: navn `ss_auth`, værdi = tilfældigt 32-byte token (hex), `HttpOnly`, `SameSite=Lax`, `Secure` hvis HTTPS, `Path=<base_path>`, udløb `session_days`. Gemmes kun som sha256 i `ss_auth_sessions`.
$0
- `401 {error:"login_required"}` når der mangler/er udløbet session.

## 5. Svarformat

- Altid JSON, `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store`.
- Fejl: HTTP-status + `{ "error": "<kode>", "message": "<dansk tekst til brugeren>" }`. Koder: `bad_request`, `login_required`, `forbidden`, `not_found`, `conflict`, `rate_limited`, `too_large`, `server_error`.
- Tider i JSON: ISO 8601 for datoer (`last_login_at`), millisekunder for `updatedAt`.

## 6. Endpoints

Alle stier er relative til `<base_path>/api/`. `{mid}` = meet-id, `{sid}` = afsnit-id, `{rid}` = record-id.

### Konto
| Metode | Sti | Body → Svar |
|---|---|---|
| POST | `auth/request` | `{email}` → `{ok:true}` (+ `devCode` når mail.mode='log') |
| POST | `auth/verify` | `{email, code}` → `{user}` |
| POST | `auth/logout` | → `{ok:true}` (sletter sessionen) |
| GET | `me` | → `{user}` hvor `user = {id, email, name, club, isAdmin, needsProfile, lang}` (`needsProfile` = navn eller klub mangler; `lang` = `"da"`, `"en"` eller `null`) |
| PUT | `me` | `{name, club, lang?}` → `{user}`. `lang` er `"da"`, `"en"` eller `null` (andet → `400 bad_request`). Et kald med kun `{lang}` (uden `name`/`club`) ændrer kun sproget og kræver, at profilen allerede er udfyldt. |

### Stævner (kræver login; adgang = ejer eller række i `ss_meet_access` med `user_id`)
| Metode | Sti | Body → Svar |
|---|---|---|
| GET | `meets` | → `{meets:[meta…]}` – kun stævner brugeren har adgang til, ikke-slettede. `meta` = gemt meta-JSON + `{id, updatedAt, ownerId, ownerName, isOwner}` |
| PUT | `meets/{mid}` | `{meta}` → `{meet: meta}`. Opretter hvis id er nyt (ejer = brugeren, `ss_audit` 'create_meet'). Findes stævnet og brugeren har ikke adgang → `403`. Ignoreres hvis `meta.updatedAt` < gemt `updated_at` (svar med den gemte version + `stale:true`). |
| GET | `meets/{mid}/full` | → `{meta, sessions:[pakkede afsnit i sessionOrder], records:[…], seq, access:[{email, name, userId, isOwner, pending}], publicToken}` |
| DELETE | `meets/{mid}` | → `{ok:true}`. Sletter afsnit, registreringer, adgang; sætter `deleted_at`, `deleted_by`, rydder `meta` til `{"deleted":true}`; `ss_audit` 'delete_meet' med navn og antal. Kun ejeren må slette; andre med adgang får `403 {error:"owner_only"}`. |
| PUT | `meets/{mid}/sessions/{sid}` | `{data}` (pakket afsnit, `data.updatedAt`) → `{ok:true}`. Max 1 MB → `413 too_large`. |
| DELETE | `meets/{mid}/sessions/{sid}` | → `{ok:true}` |
| PUT | `meets/{mid}/records/{rid}` | `{data}` → `{ok:true, seq}`. Sidste skrivning vinder efter `data.updatedAt` (ældre ignoreres). Sletning af en registrering = `data.deleted=true` (tombstone, så andre enheder får den med i `changes`). El-tidstyperne udelukker hinanden pr. løb/heat/bane: findes der allerede en anden levende el-tidsregistrering, svares `409 {error:"el_taken", type}` (tjekkes under seq-låsen). Løbsstatus og afstemning er også registreringer: `type:"EVSTATE"`, id `es<løbs-id>` (`field:"status"`, `value:"done"|"open"`) og `er<løbs-id>` (`field:"reconciled"`, `value:true|false`); de tælles ikke i statistik. Mangler registreringen, er løbet åbent og ikke afstemt. Ældre afsnit kan have felterne `status`/`reconciled` på løbet; de bruges ikke længere (migreret december 2026). |
| GET | `meets/{mid}/changes?since={seq}` | → `{records:[… med server_seq > since], seq, metaUpdatedAt, deleted:bool}`. Kaldes hvert 10. sek. mens et stævne er åbent. `deleted:true` → klienten fjerner stævnet lokalt. |

### Adgang og deling
| Metode | Sti | Body → Svar |
|---|---|---|
| POST | `meets/{mid}/access` | `{email}` → `{access:[…]}`. Sender mail til e-mailen (eksisterende bruger: "du har fået adgang"; ny: "log ind med denne e-mail"). |
| DELETE | `meets/{mid}/access?email=…` | → `{access:[…]}`. Ejeren kan ikke fjernes → `400`. |
| POST | `meets/{mid}/share` | → `{publicToken}` (opretter eller laver nyt token; det gamle virker ikke mere). Arkiveret stævne → `409 {error:"archived"}`. |
| DELETE | `meets/{mid}/share` | → `{ok:true}` (slår offentlig deling fra) |
| PUT | `meets/{mid}/archive` | `{archived: bool}` → `{meet, publicToken}`. Alle med adgang. Arkivering sætter `archived_at` og fjerner `public_token` (`ss_audit` 'archive'); ud af arkivet rydder `archived_at`, linket forbliver slået fra ('unarchive'). `meta.archived` i alle svar kommer fra kolonnen og kan ikke ændres via `PUT meets/{mid}`. `public/{token}` svarer 404 for arkiverede. |
| GET | `public/{token}` | **Intet login.** → `{meet:{name, venue, poolLength, electronicTiming}, sessions:[{id, name, date, stats}], total: stats, generatedAt}`. `stats` er kun tal (se §7). Ingen navne, heats, baner, noter, holdsvømmernavne. Ukendt/slået fra → `404`. |

**Link-forhåndsvisning (Open Graph).** `stats.html?t=<token>` omskrives af `staevnestatistik/.htaccess` (`RewriteRule ^stats\.html$ preview/index.php [QSA,L]`) til `staevnestatistik/preview/index.php`, som læser `stats.html` fra disken og indsætter `<title>`, `og:*`, `twitter:*` og `description` i `<head>`, så crawlere (iMessage, Messenger, Slack) uden JavaScript kan vise et kort. Opslaget deler `public_meet_data()` med `public/{token}`. Gyldigt token: titel `<stævnenavn> – statistik`, beskrivelse = sted · datoer · antal starter · DSQ · DNS (kun aggregerede tal, aldrig navne, klubber, heats eller baner). Ugyldigt/ukendt/slået fra/arkiveret token, intet token eller fejl i DB/config giver generiske tags. Billedet er `og-image.png` (1200×630, lavet med `tools/make_og_image.php`). Uden `mod_rewrite` serveres `stats.html` som før (uden forhåndsvisning, men fuldt funktionel). Formateringen ligger i `staevnestatistik/lib/og.php` (testes af `tests/og_test.php`).

### Import fra svømmetider.dk (kræver login)
Alle stævner oprettes på svømmetider.dk. Brugeren indsætter et link; kun stævne-id'et bruges (resten af URL'en er kosmetisk).
Accepterede former (både `svømmetider.dk` og punycode `xn--svmmetider-1cb.dk`, med/uden `www.`, http/https):
- `https://svømmetider.dk/staevne/?13601/regionsmesterskaber_2026,_region_midtjylland` → id = første tal efter `?`
- `https://kontoret.svømmetider.dk/staevne/info?id=13601` → id = `id`-parameteren (kontoret kræver login, så den offentlige side hentes i stedet)
- Et rent tal `13601` accepteres også.

| Metode | Sti | Body → Svar |
|---|---|---|
| POST | `import/svommetider` | `{url}` → `{source:{site:"svommetider", id:13601, url:"https://svømmetider.dk/staevne/?13601"}, meet:{name, startDate:"2026-10-23", endDate:"2026-10-25", poolLength:25, organizer, localOrganizer, venue:{name, address, postcode, city}}, days:[{date:"2026-10-23", label:"Fredag", events:[{number:1, distance:200, legs:1, stroke:"Frisvømning", gender:"Herrer", round:"Direkte finale"}]}], files:[{type:"Startliste", name:"StartlisteFredag", url, date:"2026-10-21"}]}` |
| GET | `import/svommetider/file?id=13601&f=<url-kodet filnavn fra files[].url>` | Proxy: henter `https://xn--svmmetider-1cb.dk/filer/staevner/{id}/uploads/{f}` og returnerer filen (PDF) med korrekt `Content-Type`. Kun den host og den sti; `f` må ikke indeholde `/` eller `..`; max 20 MB; timeout 20 s. Bruges af frontendens pdf.js. |

- Serveren henter `https://xn--svmmetider-1cb.dk/staevne/?{id}` (User-Agent `Staevnestatistik/1.0`, timeout 15 s) og parser HTML'en med `DOMDocument`. Ukendt id / ingen titel → `404 not_found` "Stævnet blev ikke fundet på svømmetider.dk".
- Datoer på siden er danske ("23. Oktober 2026") → ISO. Bassin "Kortbane (25m)" → 25, "Langbane (50m)" → 50.
- Løbslisten: "200 Fri - Herrer", "4 x 50 HM - Mix", "1.500 Fri - Herrer"; stilarter Fri/Ryg/Bryst/Fly/IM/HM → Frisvømning/Rygsvømning/Brystsvømning/Butterfly/Medley/Medley (HM = holdmedley).
- **Gemmes ikke:** kontaktpersoner (navne, e-mails, telefonnumre) – kun arrangør, lokalarrangør og sted.
- Meta-felter på stævnet (gemmes i `meta`): `source` (som ovenfor), `startDate`, `endDate`, `organizer`, `localOrganizer`, `venue` (tekst "navn, by" – bruges også af statistiksiderne), `venueInfo` (objektet `{name, address, postcode, city}`), `files` (listen ved import/seneste opdatering; `name` = "Filnavn" som vist på siden, det rigtige filnavn står i `url`).
- Afsnit importeret fra en startliste får `name` = "Filnavn" fra siden (fx "StartlisteFredag") og `sourceFile` = filnavnet fra URL'en; "Hent nye startlister" matcher på `sourceFile`.
- HTTPS-verifikation slås aldrig fra. Har PHP ingen CA-certifikater (typisk lokal WAMP), angives en CA-fil i `ss-shared/config.php` som `'cainfo' => '<sti>'`.

### Administration (kræver `is_admin`)
| Metode | Sti | Body → Svar |
|---|---|---|
| GET | `admin/users` | → `{users:[{id, email, name, club, isAdmin, createdAt, lastLoginAt, lastSeenAt, lastChangeAt, meetsCreated}]}` (`meetsCreated` = ikke-slettede stævner med `owner_id`; `lastSeenAt` = sidst aktiv, højst 10 min. upræcis; `lastChangeAt` = sidste vellykkede ændring under `meets/…`, `null` hvis aldrig) |
| PUT | `admin/users/{id}` | `{isAdmin}` → `{users:[…]}`. At fjerne admin fra den sidste admin → `409 {error:"last_admin"}`. Tjek og opdatering i samme transaktion (`SELECT COUNT(*) … FOR UPDATE`). `ss_audit` 'admin_on'/'admin_off'. |

## 7. Statistik-objekt (bruges af `public/{token}` og kan genbruges af frontend)

```json
{ "DSQ": 3, "DNS": 1, "BACKUP": 0, "OVER03": 2, "SPOTON": 5, "UNDER01": 9, "NOBACKUP": 1, "backupPlade": 0, "backupAndet": 0,
  "gender": {"Damer": 2, "Herrer": 1, "Mix": 0},
  "byCode":  {"7.7-2": {"Damer":1,"Herrer":0,"Mix":0,"total":1}},
  "byGroup": {"Bryst":  {"Damer":1,"Herrer":0,"Mix":0,"total":1}},
  "entInd": 120, "entRelay": 8, "dnsInd": 1, "dnsRelay": 0, "dsqInd": 3, "dsqRelay": 0 }
```
Beregnes på serveren som prototypens `calcStats`: kun ikke-slettede records; køn fra løbets `gender` (afsnittets events); gruppe fra kodelisten (`staevnestatistik/lib/dqcodes.php`, samme 89 koder som prototypen; ukendt kode → "Uden kode").
`entInd`/`entRelay` er besatte baner pr. heat på startlisten (holdkap: ét pr. hold; holdkap = `relay` og `legs > 1`). Frontend viser starter = startliste − DNS, opdelt på individuelle og holdkap, samt DSQ i procent af starter.

## 8. Frontend-adfærd

- Ved start: `GET me`. `401` → loginskærm (e-mail → kode). `needsProfile` → profilskærm (navn, klub).
- Lokal cache pr. bruger i localStorage (nøgler med bruger-id), offline-kø af PUT/DELETE som i prototypen. Køen sendes i rækkefølge; netværksfejl → prøv igen om 15 s; `4xx` (undtagen 401/429) → drop elementet og vis "Sync-fejl".
- `401` midt i brugen: behold kø og lokale data, vis login; efter login sendes køen.
- Mens et stævne er åbent: `changes?since` hvert 10. sek. og når siden får fokus. Stævnelisten hentes hvert minut.
- Service worker cacher app-shell (index.html, stats.html, ikon, pdf.js fra cdnjs, fonte) så appen kan åbnes uden net, når man har været logget ind før. API-kald caches aldrig.
- Faner: Opsætning · Afvikling · Afstemning · Statistik, + Admin for administratorer. Konto-menu (navn, klub, log ud).
- Opsætning: Adgang (liste + "Inviter e-mail"), Offentligt link (slå til/fra, kopiér link, nyt link), Slet stævne med bekræftelsespanel der viser navn + antal afsnit/registreringer.

## 9. Stævneplan-API

Stævneplan (`staevneplan/`) er appen for forældre og trænere. Den bruger samme database, login og stævnetabel som Stævnestatistik (`ss-shared/lib/`), men har sin egen router `staevneplan/api/index.php` og sin egen kode i `staevneplan/lib/userdocs.php`. Alle stier er relative til `<base_path>/api/` (lokalt `/aarhusswim/staevneplan/api/`). Svarformat, fejlkoder, `X-SS`-header og login (§4–§5) gælder også her.

Stævneplan får aldrig registreringer. Routerens `full`- og `changes`-kald kører med `withRecords = false`, så `records`, `seq` og `publicToken` udelades. Ukendte stier giver `404`, også stier der findes i Stævnestatistik (fx `admin/*`, `public/*`, `meets/{mid}/records/*`, `meets/{mid}/share`, `meets/{mid}/archive`).

### 9.1 Endpoints

**Konto**
| Metode | Sti | Body → Svar |
|---|---|---|
| POST | `auth/request`, `auth/verify`, `auth/logout` | Som §6. Dev-tilstand (`mail.mode='log'`) giver `devCode` i svaret på `auth/request`. |
| GET | `me` | → `{user}` med `user.app_role`: `"parent"`, `"coach"` eller `null` (ikke valgt endnu) |
| PUT | `me` | `{name, club, app_role?, lang?}` → `{user}`. `lang` som i §6 (også `{lang}` alene). `name` og `club` er påkrævet (`400` ved tom). `app_role` skal være `parent` eller `coach`; `null` eller `""` fjerner rollen; udelades feltet, bevares rollen. Andet → `400`. |

**Stævner** (kræver login og adgang: ejer eller række i `ss_meet_access` med `user_id`)
| Metode | Sti | Body → Svar |
|---|---|---|
| GET | `meets` | → `{meets:[meta…]}` (samme som §6) |
| PUT | `meets/{mid}` | `{meta}` → `{meet}`. Samme som §6; `stale:true` hvis en nyere version findes. |
| GET | `meets/{mid}/full` | → `{meta, sessions:[…], access:[…]}`. Ingen `records`, `seq` eller `publicToken`. |
| GET | `meets/{mid}/changes?since={n}` | → `{records:[], seq, metaUpdatedAt, deleted}`. `records` er altid tom; kun stævnets `updatedAt`/`deleted` bruges. |
| DELETE | `meets/{mid}` | → `{ok:true}`. Kun ejeren (`403 owner_only` for andre). Sletter også brugerdokumenter for stævnet. |
| PUT | `meets/{mid}/sessions/{sid}` | `{data}` (pakket afsnit, som §6) → `{ok:true}`. Max 1 MB. |
| DELETE | `meets/{mid}/sessions/{sid}` | → `{ok:true}` |

**Adgang**
| Metode | Sti | Body → Svar |
|---|---|---|
| POST | `meets/{mid}/access` | `{email}` → `{access:[…]}` (samme som §6). Adgangslisten er kun synlig for brugere med adgang til stævnet. |
| DELETE | `meets/{mid}/access?email=…` | → `{access:[…]}`. Ejeren kan ikke fjernes → `400`. |

**Import fra svømmetider.dk** (kræver login)
| Metode | Sti | Body → Svar |
|---|---|---|
| POST | `import/svommetider` | `{url}` → samme svar som Stævnestatistik (§6, Import). |
| GET | `import/svommetider/file?id=…&f=…` | → startlisten som PDF (proxy, samme som §6). |

**Brugerens egne dokumenter** (kun ejeren ser dem; kræver adgang til stævnet, ellers `403`)
| Metode | Sti | Body → Svar |
|---|---|---|
| GET | `meets/{mid}/mine` | → `{docs:[…], seq}`. Kun levende dokumenter; `seq` er højeste `server_seq`. |
| GET | `meets/{mid}/mine/changes?since={seq}` | → `{docs:[…], seq}`. Dokumenter med `seq > since`, inkl. gravsten (`deleted:true`). Højst 5000 pr. kald. |
| PUT | `meets/{mid}/mine/{docId}` | `{fields:{…}}` og/eller `{deleted:bool, t}` → `{doc, seq}`. `doc` er det flettede dokument. Ingen ændring (alle indkomne felter ældre) giver samme `seq` som før. |

**Løbsplaner andre har delt** (kun læsning)
| Metode | Sti | Body → Svar |
|---|---|---|
| GET | `meets/{mid}/plans` | → `{plans:[{id, userId, ownerName, fields, updatedAt}]}`. Se §9.4. |

### 9.2 Dokumentmodel

Et dokument er en samling felter. Det gemmes på serveren som `{"fields": {"<navn>": {"v": <værdi>, "t": <ms>}}}` og returneres som:

```json
{ "id": "fc:Q2x1YmE", "kind": "fc", "fields": { "color": {"v": "pink", "t": 1765360000000} },
  "deleted": false, "updatedAt": 1765360000000, "seq": 42 }
```

- `v` er en vilkårlig JSON-værdi. `t` er klientens tidspunkt i milisekunder (heltal ≥ 0, højst 9·10¹⁵).
- **Id:** skal matche `^[A-Za-z0-9:_\-.]{1,120}$`. Kind er teksten før første `:` (eller hele id'et, hvis der ikke er kolon). Tilladte kinds:
  - `fc`: fokusfarve på en klub (`fc:<base64url af klubnøgle>`)
  - `fs`: fokusfarve på en svømmer (`fs:<base64url af svømmernøgle>`)
  - `prefs`: indstillinger for brugeren i stævnet, fx `sessionId`, `offsetMin` og `sharePlans`
  - `rp`: løbsplan for en svømmer i et løb (`rp:<løbsnummer>|<svømmernøgle>` i base64url)
  - `sn`: trænerens note om en svømmer for hele stævnet (`sn:<svømmernøgle>` i base64url; samme id-hjælper som `rp`). Felter: `note` (tekst, højst 1000 tegn) samt kontekst `swimmerName`, `club`, `birthYear`. Flettes felt for felt som de øvrige. Kun trænere skriver dem.
  
  Lange nøgler: `kind:.<to FNV-1a-hashes i hex>`. Ukendt kind → `400`. Ugyldigt id → `400`.
- **Felter:** navn `^[A-Za-z0-9_.\-]{1,64}$`. Værdier uden `t` → `400`.
- **Sletning:** `{deleted:true, t}` skriver feltet `_deleted: {v:true, t}`. Dokumentet bliver stående i databasen som gravsten, så andre enheder får sletningen i `mine/changes`. `{deleted:false, t}` gendanner det, hvis `t` er nyere end sletningen.

### 9.3 Flettning (per felt)

Serveren og klienten bruger samme regel (`ud_merge` i `staevneplan/lib/userdocs.php` og `SPDocs.merge` i `staevneplan/js/docs.js`):

1. For hvert indkomne felt: hvis feltet ikke findes, eller indkomne `t` er **større eller lig** med gemt `t`, vinder det indkomne. Ellers beholdes det gemte.
2. Felter, der ikke er i det indkomne, bevares.
3. Størst `t` vinder, og ved lighed vinder det indkomne. Dokumentets `updatedAt` er største `t` blandt felterne.
4. Hvis intet ændrer sig, skrives intet, og `seq` stiger ikke.
5. Efter en sletning (`_deleted` med størst `t`) kan et ældre felt ikke genoplive dokumentet.

### 9.4 Planer og deling

`GET meets/{mid}/plans` returnerer `rp`- og `sn`-dokumenter (løbsplaner og svømmernoter; klienten skelner på id-præfikset) fra **andre** brugere med adgang til stævnet, hvis den brugers `prefs`-dokument for det stævne har `sharePlans.v === true`.

- Standard er privat: uden `sharePlans = true` vises ingenting.
- Deling gælder kun for det stævne, hvor præferencen er sat.
- Brugerens egne planer indgår ikke (`GET meets/{mid}/mine` viser dem).
- Svaret indeholder kun `id`, `userId`, `ownerName` (visningsnavn), `fields` og `updatedAt`. Ingen e-mail, ingen `prefs`, `fc` eller `fs`.
- Gravsten og slettede planer og noter udelades.
- Noten (`sn`) deles efter samme regel som planerne (`sharePlans`) og vises skrivebeskyttet i "delte raceplaner".

### 9.4b Afsnit af slagsen deltagerliste (`kind: "entries"`)

En deltagerliste (filtypen "Deltagerliste" på svømmetider.dk, ofte udgivet længe før startlisterne) har løb og svømmere, men ingen afsnit, heat, baner eller starttider pr. svømmer. Den gemmes som et almindeligt afsnit (`PUT meets/{mid}/sessions/{sid}`, pakket som i §3) med disse forskelle:

```json
{ "id": "…", "name": "Deltagerliste", "kind": "entries", "sourceFile": "Deltagerliste.pdf", "schedFile": "Tidsplan.pdf",
  "date": "17. dec 2026 to 20. dec 2026", "dateIso": "2026-12-17", "dayName": "torsdag", "end": "15:05", "order": 1, "importedFrom": "pdf", "laneNumbers": [], "currentEventId": "…",
  "events": [{ "id": "…", "number": 1, "distance": 100, "legs": 1, "stroke": "Medley", "gender": "Herrer", "relay": false,
               "heats": 0, "lanes": [], "heatTimes": {}, "start": "10:00", "round": "Final",
               "entries": [[null, null, "Navn", 2007, 0, "53.48"]] }], "clubs": ["Klub"] }
```

- `kind: "entries"` markerer afsnittet; ældre klienter ignorerer feltet. Deltagerne er `[heat, lane, name, birthYear, clubIndex, entryTime]` med **`heat` og `lane` = `null`** (serveren validerer ikke deltagerne, så `null` er gyldigt). Nationalitet og status (fx `EFT`) gemmes ikke.
- Løbenes `stroke`, `gender`, `legs`, `distance` og `relay` læses med samme regler som startlisternes "Løb n"-overskrifter, så et løb ser ens ud uanset kilde.
- Tidsplan (filtypen "Tidsplan"): hvis den kan læses, deles deltagerlisten i ét entries-afsnit pr. tidsplan-afsnit (`name` = afsnittets navn, `dayName` + `dateIso` fra ugedag og stævnets periode, `end` = "Afsnit færdig", `schedFile` = filnøglen). Løbene får `start` ("HH:MM"), `heats` (antal heat ifølge tidsplanen) og `round`. Løb der ikke står i tidsplanen ligger i afsnittet "Deltagerliste". En tidsplan alene (uden deltagerliste) importeres ikke. En billede-PDF uden tekstlag giver ingen tidsplan; deltagerlisten hentes så som ét afsnit.
- **Opgradering:** når en startliste hentes, fjernes løb (efter løbsnummer) fra entries-afsnittene; et tomt entries-afsnit slettes (`DELETE meets/{mid}/sessions/{sid}`). Raceplaner (`rp:<løbsnummer>|<svømmernøgle>`) og fokus følger svømmernøglen `navn|klub` og overlever derfor opgraderingen.
- Stævnestatistik viser ikke entries-afsnit i afsnitsvælgeren og tæller dem ikke med i statistikken.

### 9.5 Grænser

Konstanterne står i `staevneplan/lib/userdocs.php` og i `ss-shared/lib/meets.php`.

| Grænse | Værdi | Ved overskridelse |
|---|---|---|
| Ét dokuments JSON (`UD_MAX_DATA`) | 65 536 byte | `413 too_large` |
| Felter pr. dokument (`UD_MAX_FIELDS`) | 200 | `400` |
| Dokumenter pr. bruger pr. stævne (`UD_MAX_DOCS`) | 2000 | `413 too_large` ved nyt dokument |
| Dokumenter pr. `mine/changes`-kald | 5000 | Klienten henter igen med nyt `since` |
| Id-længde | 120 tegn | `400` |
| Feltnavn | 1–64 tegn | `400` |
| Stævnets metadata (`LIM_META`) | 64 KB | `413` |
| Afsnit (`LIM_SESSION`) | 1 MB | `413` |

Store dokumenter afvises med `413` og lagres ikke; klienten skal derfor holde dokumenterne under grænsen.

### 9.6 Stævneplan og Stævnestatistik

- Samme database, samme tabeller for brugere, login og stævner (`ss_`-præfiks på webhotellet). Brugerdokumenter ligger i `ss_user_docs` og læses kun af Stævneplan.
- Sletning af et stævne fra Stævneplan (kun ejeren) sletter også `ss_user_docs` for stævnet.
- Lokal test: `staevneplan/config.php` kan sætte `db.prefix` til `sst_`. Seed (`php tools/seed.php`) og røgtests (`php tests/plan_api_smoke.php`) afbryder, hvis præfikset ikke starter med `sst_`.
