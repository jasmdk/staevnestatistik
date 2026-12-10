<?php
declare(strict_types=1);

/**
 * Seed til lokal udvikling af Stævneplan. Opretter demo-stævnet "Demo Cup (eksempel)" med fiktive
 * svømmere og klubber ved at kalde API'et over HTTP (ingen SQL, ingen PDO).
 *
 *   php tools/seed.php [base-url]          (standard: http://localhost/aarhusswim/staevneplan)
 *
 * Kører KUN mod en testdatabase: db-prefix skal starte med "sst_" (samme sikring som tests/plan_api_smoke.php).
 * Idempotent: faste id'er (democup26 / demodag01), så en ny kørsel overskriver demo-data.
 * Logger ind som demo@example.test via auth/request + auth/verify. Kræver mail.mode='log' (dev-tilstand),
 * hvor login-koden vises på skærmen og i svaret; scriptet bruger den selv og skriver den ikke ud.
 * Alle navne er opdigtede.
 */

const SEED_EMAIL = 'demo@example.test';
const SEED_MEET = 'democup26';
const SEED_SESSION = 'demodag01';

if (PHP_SAPI !== 'cli') {
    exit("Kun fra kommandolinjen.\n");
}

// ---- Sikring: samme config-fletning som tests/plan_api_smoke.php. Indholdet udskrives aldrig. ----
$root = dirname(__DIR__);
$sharedCfg = $root . '/ss-shared/config.php';
if (!is_file($sharedCfg)) {
    fwrite(STDERR, "Afbrudt: ss-shared/config.php findes ikke.\n");
    exit(2);
}
$cfg = require $sharedCfg;
$appCfg = $root . '/staevneplan/config.php';
if (is_file($appCfg)) {
    $cfg = array_replace_recursive($cfg, (array)(require $appCfg));
}
if (!str_starts_with((string)($cfg['db']['prefix'] ?? ''), 'sst_')) {
    fwrite(STDERR, "Afbrudt: hverken ss-shared/config.php eller staevneplan/config.php peger på et testprefix (sst_...). Seed'en skriver data.\n");
    exit(2);
}
unset($cfg);

$base = rtrim((string)($argv[1] ?? 'http://localhost/aarhusswim/staevneplan'), '/');
$jar = tempnam(sys_get_temp_dir(), 'ssseed');

/** Kald API'et. Returnerer [status, json|null, rå tekst]. */
function api(string $method, string $path, ?array $body = null): array
{
    global $base, $jar;
    $ch = curl_init($base . '/api/' . $path);
    $headers = ['Accept: application/json'];
    $opt = [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_COOKIEFILE => $jar,
        CURLOPT_COOKIEJAR => $jar,
        CURLOPT_TIMEOUT => 30,
    ];
    if ($method !== 'GET') {
        $headers[] = 'X-SS: 1';
    }
    if ($body !== null) {
        $opt[CURLOPT_POSTFIELDS] = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        $headers[] = 'Content-Type: application/json';
    }
    $opt[CURLOPT_HTTPHEADER] = $headers;
    curl_setopt_array($ch, $opt);
    $raw = (string)curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($code === 0) {
        fail("$method $path: ingen forbindelse til $base ($err)");
    }
    return [$code, json_decode($raw, true), $raw];
}

function fail(string $msg): never
{
    global $jar;
    fwrite(STDERR, "FEJL: $msg\n");
    if (is_file($jar)) {
        unlink($jar);
    }
    exit(1);
}

/** Kald der skal lykkes; ellers afbrydes med svarets fejltekst. */
function must(string $method, string $path, ?array $body = null): array
{
    [$s, $j, $raw] = api($method, $path, $body);
    if ($s < 200 || $s >= 300) {
        fail("$method $path gav HTTP $s: " . substr($raw, 0, 300));
    }
    return $j ?? [];
}

// ---- 1. Login ----
[$s, $j, $raw] = api('POST', 'auth/request', ['email' => SEED_EMAIL]);
if ($s !== 200 || !isset($j['devCode'])) {
    fail("auth/request gav ikke devCode (HTTP $s). Tjek at mail.mode = 'log' i config. $raw");
}
must('POST', 'auth/verify', ['email' => SEED_EMAIL, 'code' => (string)$j['devCode']]);
echo "Login: " . SEED_EMAIL . " (login-koden vises på skærmen i dev-tilstand; seed'en bruger den automatisk)\n";

// ---- 2. Profil: navn, klub og rolle (PUT me kræver navn og klub) ----
must('PUT', 'me', ['name' => 'Demo Træner', 'club' => 'Demo Svømmeklub', 'app_role' => 'coach']);
echo "Profil: Demo Træner, Demo Svømmeklub, rolle coach\n";

// ---- 3. Fiktive svømmere, klubber og løb ----
$today = date('Y-m-d');
$now = (int)round(microtime(true) * 1000);
$clubs = ['Demo Svømmeklub Alfa', 'Demo Svømmeklub Beta', 'Demo Svømmeklub Gamma'];

/** Sekunder -> "m:ss.hh" */
function fmtTime(float $sec): string
{
    $m = (int)floor($sec / 60);
    return sprintf('%d:%05.2f', $m, $sec - $m * 60);
}

/* Løbene: "heats" = antal besatte baner pr. heat (lanes 1..n). Individuelle svømmere trækkes fra en pulje
   på 25 ud fra løbsnummer og position, så samme svømmer ikke står to gange i samme løb. */
$specs = [
    ['no' => 1, 'leg' => 50,  'legs' => 1, 'stroke' => 'Fri',    'gender' => 'Damer',  'heats' => [6, 6, 4], 'base' => 35],
    ['no' => 2, 'leg' => 100, 'legs' => 1, 'stroke' => 'Ryg',    'gender' => 'Herrer', 'heats' => [6, 6],    'base' => 75],
    ['no' => 3, 'leg' => 200, 'legs' => 1, 'stroke' => 'Medley', 'gender' => 'Damer',  'heats' => [6, 6],    'base' => 170],
    ['no' => 4, 'leg' => 50,  'legs' => 4, 'stroke' => 'Fri',    'gender' => 'Mix',    'heats' => [4, 2],    'base' => 150], // holdkap 4x50 m, uden årgang
    ['no' => 5, 'leg' => 100, 'legs' => 1, 'stroke' => 'Bryst',  'gender' => 'Herrer', 'heats' => [6, 6],    'base' => 85],
    ['no' => 6, 'leg' => 50,  'legs' => 1, 'stroke' => 'Ryg',    'gender' => 'Damer',  'heats' => [6, 6],    'base' => 40],
];

$events = [];
$swimmersSeen = [];
$slot = 0; // heat-nummer over hele afsnittet, 3 minutter pr. heat fra 09:00
foreach ($specs as $spec) {
    $distance = $spec['leg'] * $spec['legs'];
    $heatTimes = [];
    $entries = [];
    $pos = 0;
    $relay = $spec['legs'] > 1;

    if ($relay) {
        $teamNo = 0;
        foreach ($spec['heats'] as $hIdx => $n) {
            for ($lane = 1; $lane <= $n; $lane++, $teamNo++) {
                $entries[] = [$hIdx + 1, $lane, 'Hold ' . chr(65 + $teamNo), null, $teamNo % 3, fmtTime($spec['base'] + $teamNo * 2.5)];
            }
        }
    } else {
        foreach ($spec['heats'] as $hIdx => $n) {
            for ($lane = 1; $lane <= $n; $lane++, $pos++) {
                $idx = ($spec['no'] * 7 + $pos) % 25;
                $swimmersSeen[$idx] = true;
                $entries[] = [
                    $hIdx + 1,
                    $lane,
                    sprintf('Demo Svømmer %02d', $idx + 1),
                    2008 + ($idx % 9),
                    $idx % 3,
                    fmtTime($spec['base'] + ($idx % 20) * 0.37),
                ];
            }
        }
    }
    foreach ($spec['heats'] as $hIdx => $_) {
        $heatTimes[(string)($hIdx + 1)] = sprintf('%02d:%02d', intdiv(9 * 60 + 3 * $slot, 60), (9 * 60 + 3 * $slot) % 60);
        $slot++;
    }

    $events[] = [
        'id' => 'e' . $spec['no'],
        'number' => $spec['no'],
        'distance' => $distance,
        'legs' => $spec['legs'],
        'stroke' => $spec['stroke'],
        'gender' => $spec['gender'],
        'relay' => $relay,
        'heats' => count($spec['heats']),
        'lanes' => range(1, 6),
        'heatTimes' => (object)$heatTimes,
        'entries' => $entries,
    ];
}

// Afsnit i pakket form (som ss-shared/js/core.js packSessionDoc): klubber i en liste, starter som tupler.
$session = [
    'id' => SEED_SESSION,
    'name' => 'Afsnit 1 (formiddag)',
    'date' => date('d-m-Y'),
    'dateIso' => $today,
    'order' => 1,
    'currentEventId' => 'e1',
    'importedFrom' => 'demo',
    'laneNumbers' => range(1, 6),
    'clubs' => $clubs,
    'events' => $events,
    'updatedAt' => $now,
];
$meta = [
    'v' => 2,
    'id' => SEED_MEET,
    'name' => 'Demo Cup (eksempel)',
    'venue' => 'Demohallen (fiktiv)',
    'poolLength' => 25,
    'electronicTiming' => false,
    'laneNumbers' => range(1, 6),
    'sessionOrder' => [SEED_SESSION],
    'createdAt' => $now,
    'updatedAt' => $now,
];

// ---- 4. Skriv: stævnet først (opretter det), derefter afsnittet (kræver at stævnet findes) ----
$put = must('PUT', 'meets/' . SEED_MEET, ['meta' => $meta]);
if (!empty($put['stale'])) {
    fail('Stævnet svarede stale: der findes en nyere version på serveren. Kør igen.');
}
must('PUT', 'meets/' . SEED_MEET . '/sessions/' . SEED_SESSION, ['data' => $session]);
echo 'Stævne: ' . SEED_MEET . ' "' . $meta['name'] . '" (' . count($events) . " løb, " . count($swimmersSeen) . " fiktive svømmere, " . count($clubs) . " fiktive klubber)\n";

// ---- 5. Verificér med GET meets/{id}/full ----
$full = must('GET', 'meets/' . SEED_MEET . '/full');
$found = null;
foreach ($full['sessions'] ?? [] as $sess) {
    if (($sess['id'] ?? '') === SEED_SESSION) {
        $found = $sess;
    }
}
if ($found === null) {
    fail('Verifikation: afsnittet ' . SEED_SESSION . ' findes ikke i meets/full.');
}
echo 'Verificeret: meets/' . SEED_MEET . '/full → afsnit ' . SEED_SESSION . ' med ' . count($found['events'] ?? []) . " løb, dato " . ($found['dateIso'] ?? '?') . "\n";
echo "Åbn Stævneplan og log ind med " . SEED_EMAIL . " (koden vises på skærmen).\n";

api('POST', 'auth/logout', []);
if (is_file($jar)) {
    unlink($jar);
}
exit(0);
