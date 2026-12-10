# Upload til webhotel – trin for trin

Gælder udrulning af Stævnestatistik og Stævneplan i den nye monorepo-struktur. Den sidst uploadede version er antaget at være `d59da86` (holdkap, afstemning, DSQ-søgning, CSS/JS-opdeling). Hvis andet er uploadet, så kør listen i punkt 4 igen med den version.

Målstruktur under webroden (side om side):

```
/ss-shared/        ← fra ss-shared/ (uden config.php og var/)
/staevnestatistik/ ← fra staevnestatistik/
/staevneplan/      ← fra staevneplan/ (uden config.php)
```

Rækkefølgen er vigtig: `ss-shared/` først, så apperne altid finder deres fælles kode. Første gang skal config flyttes, før apperne tages i brug.

## 0. Før du starter

- [ ] Tag en sikkerhedskopi af databasen og af de gamle filer på serveren (især `config.php`).
- [ ] Lokalt: `git status` skal være rent, og `php -l` skal være grønt på de ændrede PHP-filer.
- [ ] Upload **aldrig** `config.php` eller `var/` fra den lokale maskine. Hemmelig konfiguration lever kun på serveren.
- [ ] Hav FTP/filhåndteringen klar. Du skal kunne hente den gamle `config.php` og slette filer.

## 1. Upload `ss-shared/` først

- [ ] Opret mappen `/ss-shared/` under webroden.
- [ ] Upload indholdet af den lokale `ss-shared/`: `.htaccess`, `lib/`, `sql/`, `js/`, `css/` og `config.sample.php`.
- [ ] **Spring over** `config.php` og `var/`. `config.php` flyttes i næste trin, og `var/` oprettes på serveren.
- [ ] Tjek at `/ss-shared/lib/db.php` giver **403** (tidligt tjek, før apperne er uploadet).

## 2. Flyt konfigurationen

- [ ] Hent den gamle `config.php` fra den gamle app-mappe (`/staevnestatistik/config.php`).
- [ ] Læg den som `/ss-shared/config.php`.
- [ ] Ret i `/ss-shared/config.php`:
  - `'base_path' => '/staevnestatistik'` (URL-stien til Stævnestatistik)
  - `'cookie_path' => '/'` (så login deles mellem Stævnestatistik og Stævneplan)
  - `'dev' => false` (produktion: ingen detaljerede fejl i JSON)
  - `'mail'` skal være `'mail'` eller `'smtp'` (ikke `'log'`)
- [ ] Tjek at `/ss-shared/config.php` giver **403** (filen må ikke kunne læses via browseren).

## 3. Upload apperne

**Stævnestatistik**

- [ ] Upload indholdet af den lokale `staevnestatistik/` til `/staevnestatistik/` og overskriv eksisterende filer. `.htaccess`, `api/`, `css/`, `js/`, `lib/` (dqcodes, og, stats) og `preview/` skal med.
- [ ] Ingen `config.php` i `/staevnestatistik/`. Konfigurationen ligger i `/ss-shared/`.

**Stævneplan**

- [ ] Upload indholdet af den lokale `staevneplan/` til `/staevneplan/`, men **spring over** `config.php`, hvis den findes lokalt.
- [ ] Opret `/staevneplan/config.php` på serveren med præcis dette indhold:
  ```php
  <?php return ['base_path' => '/staevneplan'];
  ```

## 4. Slet filer på serveren

Disse filer er flyttet eller erstattet i den nye struktur. De skal slettes fra den gamle app-mappe på serveren (`/staevnestatistik/`). **Kør kun punktet efter at `config.php` er flyttet.** Liste ud fra hvad der er flyttet siden `d59da86`:

**Slet på serveren**

| Fil (relativt til app-mappen på serveren) | Hvorfor |
|---|---|
| `lib/admin.php` | Flyttet til `ss-shared/lib/` |
| `lib/auth.php` | Flyttet til `ss-shared/lib/` |
| `lib/db.php` | Flyttet til `ss-shared/lib/` |
| `lib/http.php` | Flyttet til `ss-shared/lib/` |
| `lib/import.php` | Flyttet til `ss-shared/lib/` |
| `lib/mail.php` | Flyttet til `ss-shared/lib/` |
| `lib/meets.php` | Flyttet til `ss-shared/lib/` |
| `sql/` (hele mappen: `schema.sql`, `.htaccess`) | Flyttet til `ss-shared/sql/` |
| `config.php` | **Først** flyttet til `/ss-shared/config.php` (punkt 2). Slet den gamle kopi bagefter. |
| `config.sample.php` | Flyttet til `ss-shared/config.sample.php` |
| `shared.js` (i roden, hvis den stadig findes) | Flyttet til `js/shared.js` |
| `css/base.css` | Flyttet til `ss-shared/css/base.css` |
| `var/` (hvis den findes i app-mappen) | Logfiler. Flyttes til `ss-shared/var/` eller slettes. |

**Behold** (de ligger stadig samme sted i den nye struktur og bliver bare overskrevet): `index.html`, `stats.html`, `sw.js`, `manifest.webmanifest`, `.htaccess`, `api/`, `preview/`, `og-image.png`, ikonerne, `lib/.htaccess`, `lib/dqcodes.php`, `lib/og.php`, `lib/stats.php`.

- [ ] Slet listen ovenfor (kun de filer, der står der).
- [ ] Når den nye installation virker (punkt 6), kan den gamle mappe slettes helt, hvis den ikke længere bruges. Det er permanent sletning: kun efter at sikkerhedskopien er lagt væk.

## 5. Hard-refresh

Service workerne cacher app-skallen, og versionerne er bumpet. Derfor skal browseren have den nye version:

- [ ] Stævnestatistik: `Ctrl+F5` (Windows) eller `Cmd+Shift+R` (Mac). På telefonen: luk fanen og åbn den igen.
- [ ] Stævneplan: samme, og afregistrer evt. service workeren under browserens udviklerværktøjer, hvis siden stadig viser gammel kode.
- [ ] Log ud og ind igen, hvis en gammel session giver fejl.

## 6. Kontrol

**Adresser**

- [ ] `https://<domæne>/staevnestatistik/` viser login-skærmen (eller appen, hvis man er logget ind).
- [ ] `https://<domæne>/staevneplan/` viser login-skærmen.
- [ ] `https://<domæne>/staevnestatistik/api/me` giver `401` og JSON med `login_required`, når man er logget ud.
- [ ] `https://<domæne>/staevneplan/api/me` giver `401` og JSON med `login_required`, når man er logget ud.
- [ ] `https://<domæne>/ss-shared/lib/db.php` giver **403**.
- [ ] `https://<domæne>/ss-shared/config.php` giver **403**.
- [ ] `https://<domæne>/staevnestatistik/lib/db.php` giver **403** (filen er slettet, og `lib/` er låst af `.htaccess`).

**Funktion**

- [ ] Log ind i Stævnestatistik, og åbn så Stævneplan i samme browser. Man skal være logget ind uden at logge ind igen (fælles login, `cookie_path = '/'`).
- [ ] Åbn et stævne, du har adgang til, i Stævnestatistik. Tjek at det vises i Stævneplan (stævner deles mellem apperne), og at ændringer i Stævneplan kommer igen i Stævnestatistik.
- [ ] Stævneplan må aldrig vise registreringer fra officials (DSQ, DNS, el-tid).

## 7. Hvis noget går galt

- **Siden viser en blank side eller gammel version:** hard-refresh igen (punkt 5). Tjek at `/staevneplan/sw.js` og `/staevnestatistik/sw.js` er de nye filer.
- **`500` eller `Der opstod en serverfejl`:** tjek at `/ss-shared/config.php` findes, at `base_path` er rigtig, og at databaseoplysningerne er rette. Med `dev => true` vises detaljerne i JSON; slå det fra igen bagefter.
- **Login virker i den ene app, men ikke i den anden:** tjek `cookie_path = '/'` i `/ss-shared/config.php`.
- **`404` på API-kald:** tjek `base_path` i den tilhørende config og at `api/.htaccess` er uploadet.
- **Kode i `/ss-shared/` kan ikke findes:** tjek at mappen ligger ved siden af apperne under webroden, og at `../ss-shared/` peger rigtigt.
