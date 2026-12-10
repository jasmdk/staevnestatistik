<?php
declare(strict_types=1);

/**
 * To enheder i samme stævne: el-tidsreglen håndhæves af serveren, og løbsstatus/afstemning gemmes
 * som egne registreringer, så de ikke overskriver hinanden.
 *   php tests/concurrency_test.php http://localhost/aarhusswim/staevnestatistik
 * Kører KUN mod en testdatabase: ss-shared/config.php skal have et db-prefix, der starter med "sst_".
 */

if ($argc < 2) {
    fwrite(STDERR, "Brug: php concurrency_test.php <base-url>\n");
    exit(2);
}
$cfg = require __DIR__ . '/../ss-shared/config.php';
if (!str_starts_with((string)($cfg['db']['prefix'] ?? ''), 'sst_')) {
    fwrite(STDERR, "Afbrudt: ss-shared/config.php peger ikke på et testprefix (sst_...). Testen opretter og sletter data.\n");
    exit(2);
}
$base = rtrim($argv[1], '/');
$pass = 0;
$failN = 0;

function client(): array
{
    return ['jar' => tempnam(sys_get_temp_dir(), 'ssjar')];
}
function call(array $c, string $method, string $path, ?array $body = null): array
{
    global $base;
    $ch = curl_init($base . '/api/' . $path);
    $h = ['X-SS: 1', 'Accept: application/json'];
    $opt = [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEFILE => $c['jar'], CURLOPT_COOKIEJAR => $c['jar'], CURLOPT_TIMEOUT => 30];
    if ($body !== null) {
        $opt[CURLOPT_POSTFIELDS] = json_encode($body, JSON_UNESCAPED_UNICODE);
        $h[] = 'Content-Type: application/json';
    }
    $opt[CURLOPT_HTTPHEADER] = $h;
    curl_setopt_array($ch, $opt);
    $raw = (string)curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    return [$code, json_decode($raw, true), $raw];
}
function check(string $name, bool $ok, string $info = ''): void
{
    global $pass, $failN;
    if ($ok) {
        $pass++;
        echo "PASS  $name\n";
    } else {
        $failN++;
        echo "FAIL  $name" . ($info !== '' ? "  -> $info" : '') . "\n";
    }
}
function login(array $c, string $email): void
{
    [, $j] = call($c, 'POST', 'auth/request', ['email' => $email]);
    call($c, 'POST', 'auth/verify', ['email' => $email, 'code' => $j['devCode'] ?? '']);
}

$run = substr(bin2hex(random_bytes(4)), 0, 8);
$email = "conc_$run@example.com";
$mid = 'cnc' . $run;
$sid = 'ses' . $run;
$e1 = 'eva' . $run;
$e2 = 'evb' . $run;
$A = client();
$B = client();
login($A, $email);
login($B, $email);   // samme bruger på to enheder
call($A, 'PUT', 'me', ['name' => 'Test To', 'club' => 'Testklub']);

$now = (int)(microtime(true) * 1000);
[$s] = call($A, 'PUT', "meets/$mid", ['meta' => ['id' => $mid, 'name' => 'Samtidighed', 'electronicTiming' => true, 'updatedAt' => $now, 'createdAt' => $now, 'sessionOrder' => [$sid]]]);
check('opret stævne', $s === 200, "status $s");
$entries = [[1, 3, 'A', 2010, 0, ''], [1, 4, 'B', 2010, 0, '']];
[$s] = call($A, 'PUT', "meets/$mid/sessions/$sid", ['data' => ['id' => $sid, 'name' => 'Lørdag', 'clubs' => ['K'], 'updatedAt' => $now, 'events' => [
    ['id' => $e1, 'number' => 1, 'heats' => 1, 'lanes' => [3, 4], 'entries' => $entries, 'status' => 'open', 'reconciled' => false],
    ['id' => $e2, 'number' => 2, 'heats' => 1, 'lanes' => [3, 4], 'entries' => $entries, 'status' => 'done', 'reconciled' => true],   // gammelt format
]]]);
check('opret afsnit', $s === 200, "status $s");

$rec = fn(string $id, string $type, int $lane, array $x = []) => ['data' => array_merge(['id' => $id, 'meetId' => $mid, 'sessionId' => $sid, 'eventId' => $e1, 'heat' => 1, 'lane' => $lane, 'type' => $type, 'updatedAt' => (int)(microtime(true) * 1000)], $x)];

// --- el-tid: backuptid, >0,3 s og spot-on udelukker hinanden pr. bane ---
[$s] = call($A, 'PUT', "meets/$mid/records/ra$run", $rec("ra$run", 'BACKUP', 3, ['reason' => 'Manglende pladetid']));
check('A: backuptid på bane 3', $s === 200, "status $s");
[$s, $j] = call($B, 'PUT', "meets/$mid/records/rb$run", $rec("rb$run", 'SPOTON', 3));
check('B: spot-on på samme bane afvises (409 el_taken, type BACKUP)', $s === 409 && ($j['error'] ?? '') === 'el_taken' && ($j['type'] ?? '') === 'BACKUP', "status $s " . json_encode($j));
[$s] = call($B, 'PUT', "meets/$mid/records/rc$run", $rec("rc$run", 'BACKUP', 3, ['reason' => 'Andet']));
check('B: også samme type på samme bane afvises', $s === 409, "status $s");
[$s] = call($B, 'PUT', "meets/$mid/records/rd$run", $rec("rd$run", 'SPOTON', 4));
check('B: spot-on på bane 4 gemmes', $s === 200, "status $s");
[$s] = call($B, 'PUT', "meets/$mid/records/re$run", $rec("re$run", 'DSQ', 3, ['code' => '4.4']));
check('B: DSQ på bane 3 er ikke berørt af el-tidsreglen', $s === 200, "status $s");
[$s] = call($A, 'PUT', "meets/$mid/records/ra$run", $rec("ra$run", 'BACKUP', 3, ['reason' => 'Andet']));
check('A: kan rette sin egen backuptid', $s === 200, "status $s");
[$s] = call($A, 'PUT', "meets/$mid/records/ra$run", $rec("ra$run", 'BACKUP', 3, ['deleted' => true]));
check('A: sletter sin backuptid', $s === 200, "status $s");
[$s] = call($B, 'PUT', "meets/$mid/records/rb$run", $rec("rb$run", 'SPOTON', 3));
check('B: spot-on på bane 3 gemmes nu', $s === 200, "status $s");
[$s] = call($A, 'PUT', "meets/$mid/records/ra$run", $rec("ra$run", 'BACKUP', 3, ['reason' => 'Andet']));
check('A: fortryd sletning afvises, fordi B nu har banen', $s === 409, "status $s");

[$s] = call($A, 'PUT', "meets/$mid/records/rf$run", $rec("rf$run", 'UNDER01', 4, ['heat' => 1]));
check('A: under 0,1 s afvises, når bane 4 har spot-on', $s === 409, "status $s");
[$s] = call($A, 'PUT', "meets/$mid/records/rg$run", $rec("rg$run", 'NOBACKUP', 3, ['heat' => 2]));
check('A: manglende backuptid på bane 3 heat 2 gemmes', $s === 200, "status $s");
[$s, $j] = call($B, 'PUT', "meets/$mid/records/rh$run", $rec("rh$run", 'UNDER01', 3, ['heat' => 2]));
check('B: under 0,1 s afvises, når der mangler backuptid (type NOBACKUP)', $s === 409 && ($j['type'] ?? '') === 'NOBACKUP', "status $s");

// --- løbsstatus og afstemning som egne registreringer ---
[$s] = call($A, 'PUT', "meets/$mid/records/es$e1", $rec("es$e1", 'EVSTATE', 0, ['field' => 'status', 'value' => 'done', 'heat' => null, 'lane' => null]));
check('A: afslutter løb 1', $s === 200, "status $s");
[$s] = call($B, 'PUT', "meets/$mid/records/er$e1", $rec("er$e1", 'EVSTATE', 0, ['field' => 'reconciled', 'value' => true, 'heat' => null, 'lane' => null]));
check('B: afstemmer løb 1 samtidig', $s === 200, "status $s");
[$s, $j] = call($A, 'GET', "meets/$mid/full");
$byId = [];
foreach (($j['records'] ?? []) as $r) {
    $r = $r['data'] ?? $r;
    $byId[$r['id']] = $r;
}
check('begge ændringer findes (ingen overskrivning)', ($byId["es$e1"]['value'] ?? null) === 'done' && ($byId["er$e1"]['value'] ?? null) === true, json_encode(array_keys($byId)));
[, $pj] = call($A, 'POST', "meets/$mid/share");
$tok = $pj['publicToken'] ?? '';
[$s, $pub] = call(client(), 'GET', "public/$tok");
check('offentlig statistik tæller ikke løbsstatus med (BACKUP 0, SPOTON 2, DSQ 1)', $s === 200 && ($pub['total']['BACKUP'] ?? -1) === 0 && ($pub['total']['SPOTON'] ?? -1) === 2 && ($pub['total']['DSQ'] ?? -1) === 1, "status $s " . json_encode($pub['total'] ?? null));

// --- kun ejeren kan slette stævnet ---
$C = client();
$email2 = "conc2_$run@example.com";
[$s] = call($A, 'POST', "meets/$mid/access", ['email' => $email2]);
check('ejer inviterer bruger 2', $s === 200, "status $s");
login($C, $email2);
call($C, 'PUT', 'me', ['name' => 'Test Tre', 'club' => 'Testklub']);
[$s] = call($C, 'GET', "meets/$mid/full");
check('inviteret har adgang', $s === 200, "status $s");
[$s, $j] = call($C, 'DELETE', "meets/$mid");
check('inviteret kan ikke slette stævnet (403 owner_only)', $s === 403 && ($j['error'] ?? '') === 'owner_only', "status $s " . json_encode($j));
[$s] = call($A, 'GET', "meets/$mid/full");
check('stævnet findes stadig', $s === 200, "status $s");

// --- arkivering (alle med adgang); fjerner offentligt link; kun ejeren sletter, også arkiverede ---
[, $pj] = call($A, 'POST', "meets/$mid/share");
$tok = $pj['publicToken'] ?? '';
[$s] = call(client(), 'GET', "public/$tok");
check('offentligt link virker før arkivering', $s === 200, "status $s");
[$s, $j] = call($C, 'PUT', "meets/$mid/archive", ['archived' => true]);
check('inviteret arkiverer stævnet', $s === 200 && ($j['meet']['archived'] ?? null) === true && array_key_exists('publicToken', $j ?? []) && $j['publicToken'] === null, "status $s " . json_encode($j));
[$s] = call(client(), 'GET', "public/$tok");
check('offentligt link virker ikke efter arkivering (404)', $s === 404, "status $s");
[, $j] = call($A, 'GET', 'meets');
$mine = array_values(array_filter($j['meets'] ?? [], fn($x) => ($x['id'] ?? '') === $mid));
check('ejerens liste viser stævnet som arkiveret', ($mine[0]['archived'] ?? null) === true, json_encode($mine));
[$s, $j] = call($A, 'POST', "meets/$mid/share");
check('deling afvises for arkiveret stævne (409 archived)', $s === 409 && ($j['error'] ?? '') === 'archived', "status $s");
[$s, $j] = call($A, 'PUT', "meets/$mid", ['meta' => ['id' => $mid, 'name' => 'Samtidighed', 'archived' => false, 'updatedAt' => (int)(microtime(true) * 1000), 'sessionOrder' => [$sid]]]);
check('metadata kan ikke tage stævnet ud af arkivet', $s === 200 && ($j['meet']['archived'] ?? null) === true, "status $s " . json_encode($j['meet'] ?? null));
[$s, $j] = call($A, 'PUT', "meets/$mid/archive", ['archived' => false]);
check('ejer tager stævnet ud af arkivet; linket forbliver slået fra', $s === 200 && ($j['meet']['archived'] ?? null) === false && array_key_exists('publicToken', $j ?? []) && $j['publicToken'] === null, "status $s " . json_encode($j));
[$s] = call($A, 'POST', "meets/$mid/share");
check('deling virker igen efter genåbning', $s === 200, "status $s");
[$s] = call($A, 'PUT', "meets/$mid/archive", ['archived' => true]);
check('arkivér igen før sletning', $s === 200, "status $s");
[$s] = call($C, 'DELETE', "meets/$mid");
check('inviteret kan heller ikke slette et arkiveret stævne', $s === 403, "status $s");

// --- oprydning ---
[$s] = call($A, 'DELETE', "meets/$mid");
check('ejer sletter det arkiverede stævne', $s === 200, "status $s");

echo "\n$pass bestået, $failN fejlet\n";
exit($failN === 0 ? 0 : 1);
