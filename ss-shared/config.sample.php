<?php
// Kopiér denne fil til config.php og ret værdierne. config.php må ALDRIG ligge i git.
return [
  // Database (MySQL >= 5.7 / MariaDB >= 10.3). Tabellerne oprettes automatisk ved første API-kald.
  'db' => ['host' => 'localhost', 'port' => 3306, 'name' => 'aarhusswim', 'user' => 'root', 'pass' => '', 'prefix' => 'ss_'],
  // URL-sti til app-mappen, uden afsluttende /
  // En app-mappe (fx staevnestatistik/) kan have sin egen config.php, der returnerer fx
  // ['base_path' => '/staevneplan'] og overskriver de værdier, der står her.
  'base_path' => '/aarhusswim/staevnestatistik',
  // Sæt til '/' når flere apps (fx Stævneplan) skal dele login på samme domæne. Tom = appens base_path.
  'cookie_path' => '',
  'mail' => [
    // 'log'  = skriv mails til var/mail.log og vis koden i API-svaret (KUN udvikling!)
    // 'mail' = PHP's mail()
    // 'smtp' = indbygget SMTP-klient (udfyld 'smtp' nedenfor)
    'mode' => 'log',
    'from' => 'noreply@example.dk', 'from_name' => 'Stævnestatistik',
    // secure: 'tls' = STARTTLS (port 587), 'ssl' = implicit TLS (port 465), '' = ingen kryptering
    'smtp' => ['host' => '', 'port' => 587, 'user' => '', 'pass' => '', 'secure' => 'tls'],
  ],
  // Valgfri: sti til en CA-certifikatfil (fx cacert.pem), hvis PHP ikke selv kan verificere HTTPS
  // ved hentning fra svømmetider.dk (typisk lokal WAMP). Tom = brug PHP's egen opsætning.
  'cainfo' => '',
  // Hvor mange dage man forbliver logget ind
  'session_days' => 60,
  // true: detaljerede fejl i JSON (kun udvikling); false i produktion
  'dev' => true,
];
