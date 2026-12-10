# Svømmeapps: Stævnestatistik og Stævneplan

To apps, der deler login, stævner og PHP-kode:

- **Stævnestatistik** (`staevnestatistik/`) er til officials ved svømmestævner. De registrerer diskvalifikationer (DSQ) med kode og ca. meter, DNS og el-tid pr. løb, heat og bane, afstemmer pr. løb og ser statistik pr. afsnit og for hele stævnet. Startlisten indlæses fra en Swimify-PDF eller fra svømmetider.dk.
- **Stævneplan** (`staevneplan/`) er til forældre og trænere. De følger deres svømmere med fokusfarver, ser Live og Næste start, justerer tidsforskydning, laver løbsplaner til trænere og får startlisteopdateringer. Stævneplan får aldrig registreringer fra officials.

- Krav, beslutninger og åbne spørgsmål: [PLAN.md](PLAN.md)
- Arkitektur og API-kontrakt (også Stævneplan-API i §9): [docs/API.md](docs/API.md)
- Udrulning til webhotel, trin for trin: [docs/UPLOAD.md](docs/UPLOAD.md)
- Prototypen (Claude-artifact), som Stævnestatistik bygger på: [prototype/index.html](prototype/index.html)

## Krav til server

PHP 8.1+ med PDO MySQL, MySQL 5.7+ eller MariaDB 10.3+, Apache med `mod_rewrite` og `.htaccess` (AllowOverride). Ingen Composer og ingen build.

## Mappestruktur

| Mappe | Indhold |
|---|---|
| `staevnestatistik/` | Appen for officials. Serveres som én mappe, fx `/staevnestatistik/`. |
| `staevneplan/` | Appen for forældre og trænere. Serveres som én mappe, fx `/staevneplan/`. |
| `ss-shared/` | Fælles kode: `lib/` (PHP: login, database, stævner, import, mail, admin), `sql/schema.sql`, `js/` og `css/` (fælles JS og stilark), `config.sample.php`, `config.php` (hemmelig, gitignoreret) og `var/` (logfiler, gitignoreret). Serveres som `/ss-shared/`, men `lib/`, `sql/` og `var/` er låst af `.htaccess`. |
| `docs/` | API-kontrakt og udrulningsvejledning. |
| `tests/` | Tests (se nedenfor). |
| `tools/` | Udviklingsværktøjer: `dev-setup.ps1` (WAMP-junctions), `seed.php` (demo-stævne), ikonscripts og OG-billede. |

Apps og `ss-shared/` skal ligge side om side under samme webrod. Apperne finder den fælles kode via `../ss-shared/`.

## Konfiguration

- `ss-shared/config.php` (kopiér fra `config.sample.php`) indeholder database, mail, `dev`, `session_days` og `cookie_path`. Her ligger også `base_path` for Stævnestatistik, fordi den er den primære app.
- En app kan have sin egen `config.php`, der overskriver værdier fra den fælles konfiguration. Stævneplan bruger det til sin egen `base_path`.
- `cookie_path` skal være `'/'`, når begge apps skal dele login på samme domæne.
- Konfigurationsfiler (`config.php`) ligger aldrig i git og uploades aldrig fra den lokale maskine.

## Lokal udvikling (WAMP)

1. Start WAMP (Apache og MySQL).
2. Opret junctions under webroden (idempotent, kræver ikke administratorrettigheder):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File tools\dev-setup.ps1
   ```
   Scriptet laver `C:\wamp64\www\aarhusswim\staevnestatistik`, `…\staevneplan` og `…\ss-shared`, der peger ind i repoet.
3. Kopiér `ss-shared/config.sample.php` til `ss-shared/config.php` og udfyld databaseoplysningerne og `base_path` (`/aarhusswim/staevnestatistik`). Sæt `mail.mode` til `log`, så login-koden vises på skærmen og skrives til `ss-shared/var/mail.log`.
4. Kopiér `staevneplan/config.sample.php` til `staevneplan/config.php`. Den sætter `base_path` til `/aarhusswim/staevneplan`. Til testdata sættes også `db.prefix` til `sst_`, så test-data aldrig blandes ind i rigtige stævner. Scriptet `tools/seed.php` og røgtestene afbryder, hvis præfikset ikke starter med `sst_`.
5. Åbn appen i browseren, fx `http://localhost/aarhusswim/staevnestatistik/`. Tabellerne oprettes automatisk ved første kald. Den første, der logger ind, bliver administrator.
6. Demo-data til Stævneplan: `php tools/seed.php` (standard `http://localhost/aarhusswim/staevneplan`). Scriptet kalder kun API'et over HTTP og logger ind som `demo@example.test`. Login-koden vises på skærmen i dev-tilstand. Stævnet "Demo Cup (eksempel)" med fiktive svømmere og klubber kan køres igen uden at lave dubletter.

## Tests

| Kommando | Hvad | Hvor |
|---|---|---|
| `node tests/*.js` | Enhedstests i node: parser, startliste, planopdatering, live, raceplan, dokumenter, tidsplan, kerne | Ingen database |
| `php tests/stats_test.php`, `php tests/og_test.php`, `php tests/import_test.php`, `php tests/userdocs_test.php` | Statistik, Open Graph, import og brugerdokumenter | Ingen eller testdatabase |
| `php tests/api_smoke.php <base-url>` | Røgtest af Stævnestatistik-API'et | Kun mod et separat præfiks (`sst_`) |
| `php tests/plan_api_smoke.php <base-url>` | Røgtest af Stævneplan-API'et (login, rolle, dokumenter, deling) | Kun mod `sst_`; opretter og sletter egne data |
| `php tests/concurrency_test.php` | Samtidige skrivninger | Kun mod `sst_` |

Røgtest-scripts afbryder med fejl, hvis præfikset ikke starter med `sst_`. Smoke-testene opretter testbrugere og stævner og sletter dem til sidst. Kør dem derfor aldrig mod en database med rigtige stævner.

## Udrulning på webhotel

Se [docs/UPLOAD.md](docs/UPLOAD.md) for den fulde trin-for-trin-vejledning, rækkefølgen og listen over filer, der skal slettes på serveren.

Kort:

1. Upload `ss-shared/` til `/ss-shared/` (undtagen `config.php` og `var/`).
2. Flyt den eksisterende `config.php` til `/ss-shared/config.php`, og sæt `base_path` = `'/staevnestatistik'` og `cookie_path` = `'/'`.
3. Upload `staevnestatistik/` til `/staevnestatistik/` og `staevneplan/` til `/staevneplan/`.
4. Opret `staevneplan/config.php` på serveren med `base_path` = `'/staevneplan'`.
5. Slet de filer, der er flyttet eller fjernet (se UPLOAD.md).
6. Hard-refresh i browseren. Tjek `/staevnestatistik/`, `/staevneplan/` og at `/ss-shared/lib/db.php` giver 403.

Mail via SMTP kræver en postkasse på eget domæne, som også bruges som afsender (`from`). Eksempel for one.com: `host` = `send.one.com`, `port` = 587, `secure` = `tls`, `user` = postkassens fulde e-mailadresse.

## Data og privatliv

Startlister indeholder svømmernavne (personoplysninger). De ligger kun i databasen og vises kun for brugere med adgang til stævnet. Det offentlige statistiklink viser kun tal. Stævneplan viser aldrig registreringer fra officials, og løbsplaner er private, medmindre ejeren deler dem for det enkelte stævne. Rigtige start- og resultatlister må ikke lægges i git; mappen `testdata/` er udelukket i `.gitignore`.
