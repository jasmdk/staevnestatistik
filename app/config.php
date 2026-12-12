<?php
// Kopiér denne fil til config.php og ret værdierne. config.php må ALDRIG ligge i git.
return [
  // Database (MySQL >= 5.7 / MariaDB >= 10.3). Tabellerne oprettes automatisk ved første API-kald.
  'db' => ['host' => 'localhost', 'port' => 3306, 'name' => 'c6gii5yzd_aarhusswim', 'user' => 'c6gii5yzd_aarhusswim', 'pass' => 'Ad7qcZEhLC7C7dnwB2Ep', 'prefix' => 'ss_'],
  // URL-sti til app-mappen, uden afsluttende /
  'base_path' => '/staevnestatistik',
  'mail' => [
    // 'log'  = skriv mails til var/mail.log og vis koden i API-svaret (KUN udvikling!)
    // 'mail' = PHP's mail()
    // 'smtp' = indbygget SMTP-klient (udfyld 'smtp' nedenfor)
    'mode' => 'smtp',
    'from' => 'noreply@aarhusswim.dk', 'from_name' => 'Stævnestatistik',
    // secure: 'tls' = STARTTLS (port 587), 'ssl' = implicit TLS (port 465), '' = ingen kryptering
    'smtp' => ['host' => 'send.one.com', 'port' => 587, 'user' => 'noreply@aarhusswim.dk', 'pass' => 'Egrh*%k8yJSYL?lT', 'secure' => 'tls'],
  ],
  // Valgfri: sti til en CA-certifikatfil (fx cacert.pem), hvis PHP ikke selv kan verificere HTTPS
  // ved hentning fra svømmetider.dk (typisk lokal WAMP). Tom = brug PHP's egen opsætning.
  'cainfo' => '',
  // Hvor mange dage man forbliver logget ind
  'session_days' => 60,
  // true: detaljerede fejl i JSON (kun udvikling); false i produktion
  'dev' => false,
  'cookie_path' => '/',
];
