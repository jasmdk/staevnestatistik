# Stævnestatistik

Registrering og statistik for officials ved svømmestævner: diskvalifikationer (DSQ) med kode og ca. meter, DNS og el-tids-hændelser (backuptid, > 0,3 s, spot-on) pr. løb, heat og bane. Afstemning pr. løb og statistik pr. afsnit og for hele stævnet. Startlisten indlæses fra en Swimify-PDF.

- Krav, beslutninger og åbne spørgsmål: [PLAN.md](PLAN.md)
- Arkitektur og API-kontrakt: [docs/API.md](docs/API.md)
- Prototypen (Claude-artifact), som løsningen bygger på: [prototype/index.html](prototype/index.html)

## Krav til server

PHP 8.1+ med PDO MySQL, MySQL 5.7+ eller MariaDB 10.3+, Apache med `mod_rewrite` og `.htaccess` (AllowOverride). Ingen Composer og ingen build.

## Mappestruktur

- `staevnestatistik/` – appen (det der udrulles som mappen `/aarhusswim/staevnestatistik/`).
- `ss-shared/` – fælles PHP-kode (`lib/`, `sql/`), `config.php` og `var/`. Uploades som `/ss-shared/` ved siden af appen.

Begge mapper skal ligge side om side under samme webrod, så appen kan finde `ss-shared/` via `../ss-shared/`.

## Lokal udvikling (WAMP)

1. Start WAMP (Apache og MySQL).
2. Opret junctions under webroden (idempotent, ingen admin-rettigheder):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File tools\dev-setup.ps1
   ```
   Scriptet laver `C:\wamp64\www\aarhusswim\staevnestatistik` og `C:\wamp64\www\aarhusswim\ss-shared` (og `staevneplan`, hvis mappen findes).
3. Kopiér `ss-shared/config.sample.php` til `ss-shared/config.php` og udfyld databaseoplysningerne og `base_path` (URL-stien til appen, fx `/aarhusswim/staevnestatistik`). Tabellerne får præfikset `ss_`, så appen kan dele database med andre systemer. Sæt `mail.mode` til `log`: så vises login-koden på skærmen og skrives til `ss-shared/var/mail.log`.
4. Åbn appen i browseren, fx http://localhost/aarhusswim/staevnestatistik/. Tabellerne oprettes automatisk ved første kald. Den første, der logger ind, bliver administrator.
5. Røgtest af API'et: `php tests/api_smoke.php http://localhost/aarhusswim/staevnestatistik` (brug et separat tabelpræfiks, så testbrugeren ikke bliver den første administrator).
6. Øvrige tests: `node tests/parser_test.js` (startliste-parseren), `php tests/stats_test.php`, `php tests/og_test.php` og `php tests/import_test.php`.

## Udrulning på webhotel

1. Upload indholdet af `staevnestatistik/` til en mappe på webhotellet, fx `/aarhusswim/staevnestatistik/`, og `ss-shared/` til en mappe ved siden af, fx `/aarhusswim/ss-shared/` (undtagen `config.php` og `var/`).
   Siderne henter stilark fra `css/` og JavaScript fra `js/`; begge mapper skal med.
   Mappen indeholder også `preview/index.php` og `og-image.png` (link-forhåndsvisning af den offentlige statistik; `og-image.png` genereres med `php tools/make_og_image.php`) samt PNG-ikonerne `apple-touch-icon.png`, `favicon-32.png`, `icon-192.png` og `icon-512.png` (genereres med `php tools/make_icons.php`). `mod_headers` er ikke påkrævet.
2. Opret `ss-shared/config.php` på serveren med webhotellets databaseoplysninger, `base_path` = URL-stien til mappen, `mail.mode` = `mail` eller `smtp`, og `dev` = `false`.
3. Log ind som den første bruger (bliver administrator), eller kør røgtesten mod en separat testinstallation.

Mail via SMTP kræver en postkasse på eget domæne, som også bruges som afsender (`from`). Eksempel for one.com: `host` = `send.one.com`, `port` = 587, `secure` = `tls`, `user` = postkassens fulde e-mailadresse.

## Data og privatliv

Startlister indeholder svømmernavne (personoplysninger). De ligger kun i databasen og vises kun for brugere med adgang til stævnet. Det offentlige statistiklink viser kun tal. Rigtige start- og resultatlister må ikke lægges i git; mappen `testdata/` er udelukket i `.gitignore`.
