<?php
declare(strict_types=1);

/**
 * Røgtest af hele API-flowet over HTTP.
 *   php tests/api_smoke.php http://localhost/aarhusswim/staevnestatistik
 * Kræver config mail.mode='log' (devCode i svar) og dev-database. Opretter to testbrugere og ét stævne, som slettes til sidst.
 */

if ($argc < 2) {
    fwrite(STDERR, "Brug: php api_smoke.php <base-url>\n");
    exit(2);
}
$base = rtrim($argv[1], '/');
$pass = 0;
$failN = 0;

function client(): array
{
    return ['jar' => tempnam(sys_get_temp_dir(), 'ssjar')];
}

function call(array $c, string $method, string $path, ?array $body = null, array $headers = ['X-SS: 1']): array
{
    global $base;
    $ch = curl_init($base . '/api/' . $path);
    $h = array_merge($headers, ['Accept: application/json']);
    $opt = [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_COOKIEFILE => $c['jar'],
        CURLOPT_COOKIEJAR => $c['jar'],
        CURLOPT_TIMEOUT => 30,
    ];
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

function check(string $name, bool $ok, string $info = ''): bool
{
    global $pass, $failN;
    if ($ok) {
        $pass++;
        echo "PASS  $name\n";
    } else {
        $failN++;
        echo "FAIL  $name" . ($info !== '' ? "  -> $info" : '') . "\n";
    }
    return $ok;
}

function skip(string $name, string $why): void
{
    echo "SKIP  $name ($why)\n";
}

function login(array $c, string $email, string $label): ?array
{
    [$s, $j, $raw] = call($c, 'POST', 'auth/request', ['email' => $email]);
    $code = $j['devCode'] ?? null;
    if (!check("$label: auth/request giver devCode", $s === 200 && is_string($code), "status $s: $raw")) {
        return null;
    }
    [$s, $j, $raw] = call($c, 'POST', 'auth/verify', ['email' => $email, 'code' => $code]);
    check("$label: auth/verify", $s === 200 && isset($j['user']['id']), "status $s: $raw");
    return $j['user'] ?? null;
}

$run = substr(bin2hex(random_bytes(4)), 0, 8);
$email1 = "smoke1_$run@example.com";
$email2 = "smoke2_$run@example.com";
$mid = 'smk' . $run;
$sid = 'ses' . $run;
$swimmer = 'Zorro Testesen' . $run;
$note = 'hemmeligNote' . $run;

$A = client();
$B = client();

// --- Basis: CSRF-header og login-krav ---
[$s] = call($A, 'POST', 'auth/request', ['email' => $email1], []);
check('POST uden X-SS giver 403', $s === 403, "status $s");
[$s, $j] = call($A, 'GET', 'me');
check('GET me uden login giver 401 login_required', $s === 401 && ($j['error'] ?? '') === 'login_required', "status $s");
[$s] = call($A, 'POST', 'auth/request', ['email' => 'ikke-en-mail']);
check('Ugyldig e-mail giver 400', $s === 400, "status $s");

// --- Login + profil ---
$u1 = login($A, $email1, 'bruger 1');
if (!$u1) {
    echo "Kan ikke fortsætte uden login.\n";
    exit(1);
}
[$s, $j] = call($A, 'GET', 'me');
check('GET me: needsProfile true for ny bruger', $s === 200 && ($j['user']['needsProfile'] ?? null) === true, json_encode($j));
[$s, $j] = call($A, 'PUT', 'me', ['name' => 'Smoke Én', 'club' => 'Testklubben']);
check('PUT me opdaterer profil', $s === 200 && ($j['user']['name'] ?? '') === 'Smoke Én' && ($j['user']['needsProfile'] ?? null) === false, json_encode($j));

// --- Stævne, afsnit, registreringer ---
$now = (int)(microtime(true) * 1000);
$meta = ['id' => $mid, 'name' => 'Smoke-stævne', 'venue' => 'Testhallen', 'poolLength' => 25, 'electronicTiming' => true, 'updatedAt' => $now, 'sessionOrder' => [$sid], 'createdAt' => $now];
[$s, $j, $raw] = call($A, 'PUT', "meets/$mid", ['meta' => $meta]);
check('PUT meets/{mid} opretter stævne', $s === 200 && ($j['meet']['id'] ?? '') === $mid && ($j['meet']['isOwner'] ?? false) === true, "status $s: $raw");
[$s, $j] = call($A, 'PUT', "meets/$mid", ['meta' => array_merge($meta, ['name' => 'Gammel', 'updatedAt' => $now - 5000])]);
check('PUT meta med ældre updatedAt giver stale:true', $s === 200 && ($j['stale'] ?? false) === true && ($j['meet']['name'] ?? '') === 'Smoke-stævne', json_encode($j));

$session = [
    'id' => $sid, 'name' => 'Afsnit 1', 'date' => '2026-03-14', 'updatedAt' => $now, 'clubs' => ['Hemmelig Klub'],
    'events' => [
        ['id' => 'ev1', 'number' => 1, 'name' => '100 m Fri', 'gender' => 'Damer', 'entries' => [[1, 3, $swimmer, 2010, 0, '1:02.33']]],
        ['id' => 'ev2', 'number' => 2, 'name' => '50 m Bryst', 'gender' => 'Herrer', 'entries' => [[1, 4, 'Anden Svømmer' . $run, 2009, 0, '']]],
    ],
];
[$s, $j, $raw] = call($A, 'PUT', "meets/$mid/sessions/$sid", ['data' => $session]);
check('PUT session', $s === 200 && ($j['ok'] ?? false) === true, "status $s: $raw");

$big = $session;
$big['pad'] = str_repeat('x', 1100000);
[$s, $j] = call($A, 'PUT', "meets/$mid/sessions/{$sid}big", ['data' => $big]);
check('PUT session > 1 MB giver 413', $s === 413, "status $s");

$recs = [
    ['id' => 'rec' . $run . 'a', 'type' => 'DSQ', 'sessionId' => $sid, 'eventId' => 'ev1', 'code' => '7.7-2', 'swimmer' => $swimmer, 'lane' => 3, 'heat' => 1, 'note' => $note, 'updatedAt' => $now],
    ['id' => 'rec' . $run . 'b', 'type' => 'DSQ', 'sessionId' => $sid, 'eventId' => 'ev2', 'code' => '4.1.3-2', 'swimmer' => 'Anden Svømmer' . $run, 'updatedAt' => $now],
    ['id' => 'rec' . $run . 'c', 'type' => 'DNS', 'sessionId' => $sid, 'eventId' => 'ev1', 'swimmer' => $swimmer, 'updatedAt' => $now],
    ['id' => 'rec' . $run . 'd', 'type' => 'BACKUP', 'sessionId' => $sid, 'eventId' => 'ev1', 'reason' => 'Manglende pladetid', 'swimmer' => $swimmer, 'updatedAt' => $now],
];
$seq1 = 0;
foreach ($recs as $r) {
    [$s, $j, $raw] = call($A, 'PUT', "meets/$mid/records/{$r['id']}", ['data' => $r]);
    $seq1 = max($seq1, (int)($j['seq'] ?? 0));
    check("PUT record {$r['type']}", $s === 200 && ($j['ok'] ?? false) === true && ($j['seq'] ?? 0) > 0, "status $s: $raw");
}
[$s] = call($A, 'PUT', "meets/$mid/records/rec{$run}z", ['data' => ['type' => 'DSQ', 'updatedAt' => $now, 'pad' => str_repeat('y', 17000)]]);
check('PUT record > 16 KB giver 413', $s === 413, "status $s");
[$s, $j] = call($A, 'PUT', "meets/$mid/records/rec{$run}a", ['data' => array_merge($recs[0], ['code' => '9.9', 'updatedAt' => $now - 1000])]);
check('Ældre record ignoreres (sidste skrivning vinder)', $s === 200, "status $s");

[$s, $j, $raw] = call($A, 'GET', "meets/$mid/full");
$full = $j;
check('GET full: meta, 1 afsnit, 4 records, seq', $s === 200 && ($j['meta']['id'] ?? '') === $mid && count($j['sessions'] ?? []) === 1 && count($j['records'] ?? []) === 4 && ($j['seq'] ?? 0) >= $seq1, "status $s: " . substr($raw, 0, 300));
check('GET full: afsnit er pakket (entries som arrays)', is_array($j['sessions'][0]['events'][0]['entries'][0] ?? null) && ($j['sessions'][0]['events'][0]['entries'][0][2] ?? '') === $swimmer);
$recA = null;
foreach ($j['records'] ?? [] as $r) {
    if (($r['id'] ?? '') === "rec{$run}a") {
        $recA = $r;
    }
}
check('Ældre record overskrev ikke den nyere', ($recA['code'] ?? '') === '7.7-2');
check('GET full: ejeren står i access', ($j['access'][0]['isOwner'] ?? false) === true && ($j['access'][0]['email'] ?? '') === $email1);

[$s, $j] = call($A, 'GET', "meets/$mid/changes?since=$seq1");
check('changes?since=seq giver ingen nye', $s === 200 && count($j['records'] ?? [1]) === 0 && ($j['deleted'] ?? true) === false, json_encode($j));
[$s, $j] = call($A, 'GET', "meets/$mid/changes?since=0");
check('changes?since=0 giver alle 4', $s === 200 && count($j['records'] ?? []) === 4, json_encode($j));
$tomb = array_merge($recs[2], ['deleted' => true, 'updatedAt' => $now + 10]);
[$s, $j] = call($A, 'PUT', "meets/$mid/records/{$recs[2]['id']}", ['data' => $tomb]);
$seq2 = (int)($j['seq'] ?? 0);
[$s, $j] = call($A, 'GET', "meets/$mid/changes?since=$seq1");
check('Tombstone dukker op i changes', $s === 200 && count($j['records'] ?? []) === 1 && ($j['records'][0]['deleted'] ?? false) === true && ($j['seq'] ?? 0) === $seq2, json_encode($j));

[$s, $j] = call($A, 'GET', 'meets');
check('GET meets viser stævnet', $s === 200 && count(array_filter($j['meets'] ?? [], fn($m) => ($m['id'] ?? '') === $mid)) === 1, json_encode($j));

// --- Invitation + andenbruger ---
[$s, $j, $raw] = call($A, 'POST', "meets/$mid/access", ['email' => strtoupper($email2)]);
check('POST access inviterer (e-mail gøres lowercase)', $s === 200 && count($j['access'] ?? []) === 2 && ($j['access'][1]['email'] ?? '') === $email2 && ($j['access'][1]['pending'] ?? null) === true, "status $s: $raw");

$u2 = login($B, $email2, 'bruger 2');
[$s, $j] = call($B, 'GET', 'meets');
check('Bruger 2 ser det delte stævne efter login', $s === 200 && count(array_filter($j['meets'] ?? [], fn($m) => ($m['id'] ?? '') === $mid)) === 1 && ($j['meets'][0]['isOwner'] ?? true) === false, json_encode($j));
[$s, $j] = call($B, 'GET', "meets/$mid/full");
check('Bruger 2 kan hente full', $s === 200 && !(($j['access'][1]['pending'] ?? true)), "status $s");

// Adgangskontrol: en tredje bruger uden adgang
$C = client();
$email3 = "smoke3_$run@example.com";
login($C, $email3, 'bruger 3');
[$s] = call($C, 'GET', "meets/$mid/full");
check('Bruger uden adgang: full giver 403', $s === 403, "status $s");
[$s] = call($C, 'PUT', "meets/$mid/records/rec{$run}q", ['data' => ['type' => 'DNS', 'updatedAt' => $now]]);
check('Bruger uden adgang: PUT record giver 403', $s === 403, "status $s");
[$s] = call($C, 'DELETE', "meets/$mid");
check('Bruger uden adgang: DELETE stævne giver 403', $s === 403, "status $s");
[$s] = call($C, 'GET', 'admin/users');
check('Almindelig bruger: admin/users giver 403', $s === 403, "status $s");
[$s] = call($A, 'DELETE', "meets/$mid/access?email=" . urlencode($email1));
check('Ejeren kan ikke fjernes (400)', $s === 400, "status $s");

// --- Offentligt link ---
[$s, $j, $raw] = call($B, 'POST', "meets/$mid/share");
$token = $j['publicToken'] ?? '';
check('share on giver publicToken', $s === 200 && preg_match('/^[a-f0-9]{32}$/', $token) === 1, "status $s: $raw");
[$s, $j, $raw] = call(client(), 'GET', "public/$token", null, []);
check('public/{token} uden login (200)', $s === 200 && ($j['meet']['name'] ?? '') === 'Smoke-stævne' && count($j['sessions'] ?? []) === 1, "status $s: " . substr($raw, 0, 300));
check('public: ingen svømmernavne/noter/klub i svaret', !str_contains($raw, $swimmer) && !str_contains($raw, 'Anden Svømmer') && !str_contains($raw, $note) && !str_contains($raw, 'Hemmelig Klub') && !str_contains($raw, 'Zorro'));
check('public: tal stemmer (DSQ 2, DNS 0 pga. tombstone, BACKUP 1)', ($j['total']['DSQ'] ?? -1) === 2 && ($j['total']['DNS'] ?? -1) === 0 && ($j['total']['BACKUP'] ?? -1) === 1 && ($j['total']['backupPlade'] ?? -1) === 1
    && ($j['total']['gender']['Damer'] ?? -1) === 1 && ($j['total']['gender']['Herrer'] ?? -1) === 1 && ($j['total']['byCode']['7.7-2']['total'] ?? -1) === 1 && isset($j['total']['byGroup']), json_encode($j['total'] ?? null));
$tok1 = $token;
[$s, $j] = call($A, 'POST', "meets/$mid/share");
$tok2 = $j['publicToken'] ?? '';
[$s] = call(client(), 'GET', "public/$tok1", null, []);
check('Nyt link gør det gamle ugyldigt (404)', $tok2 !== '' && $tok2 !== $tok1 && $s === 404, "status $s");
[$s] = call($A, 'DELETE', "meets/$mid/share");
[$s2] = call(client(), 'GET', "public/$tok2", null, []);
check('share off: link giver 404', $s === 200 && $s2 === 404, "status $s / $s2");

// --- Administration ---
[$s, $j, $raw] = call($A, 'GET', 'admin/users');
if ($s === 200) {
    $users = $j['users'];
    $admins = array_values(array_filter($users, fn($x) => $x['isAdmin']));
    check('admin/users liste', count($users) >= 2 && isset($users[0]['meetsCreated'], $users[0]['lastLoginAt'], $users[0]['createdAt']), $raw);
    if (count($admins) === 1 && $admins[0]['email'] === $email1) {
        [$s, $j] = call($A, 'PUT', 'admin/users/' . $u1['id'], ['isAdmin' => false]);
        check('Sidste admin kan ikke fjernes (409 last_admin)', $s === 409 && ($j['error'] ?? '') === 'last_admin', "status $s");
        [$s, $j] = call($A, 'PUT', 'admin/users/' . $u2['id'], ['isAdmin' => true]);
        check('Gør bruger 2 til admin', $s === 200, "status $s");
        [$s, $j] = call($A, 'PUT', 'admin/users/' . $u1['id'], ['isAdmin' => false]);
        check('Nu kan bruger 1 fjernes som admin', $s === 200, "status $s");
        [$s, $j] = call($B, 'PUT', 'admin/users/' . $u2['id'], ['isAdmin' => false]);
        check('Bruger 2 er nu sidste admin: 409', $s === 409, "status $s");
        call($B, 'PUT', 'admin/users/' . $u1['id'], ['isAdmin' => true]); // gendan: bruger 1 admin igen
        call($B, 'PUT', 'admin/users/' . $u2['id'], ['isAdmin' => false]);
    } else {
        skip('last-admin 409', 'testbruger 1 er ikke eneste administrator i denne database (ikke tom)');
    }
} else {
    check('Bruger 1 er admin (tom database)', false, "status $s");
}

// --- Fjern adgang, slet stævne ---
[$s, $j] = call($A, 'DELETE', "meets/$mid/access?email=" . urlencode($email2));
check('DELETE access fjerner bruger 2', $s === 200 && count($j['access'] ?? []) === 1, json_encode($j));
[$s] = call($B, 'GET', "meets/$mid/full");
check('Bruger 2 har ikke længere adgang (403)', $s === 403, "status $s");

[$s, $j, $raw] = call($A, 'DELETE', "meets/$mid");
check('DELETE stævne', $s === 200 && ($j['ok'] ?? false) === true, "status $s: $raw");
[$s, $j] = call($A, 'GET', "meets/$mid/changes?since=0");
check('changes melder deleted:true', $s === 200 && ($j['deleted'] ?? false) === true, json_encode($j));
[$s, $j] = call($A, 'GET', 'meets');
check('Slettet stævne ikke på listen', $s === 200 && count(array_filter($j['meets'] ?? [], fn($m) => ($m['id'] ?? '') === $mid)) === 0);
[$s] = call($A, 'GET', "meets/$mid/full");
check('full på slettet stævne giver 404', $s === 404, "status $s");

// --- Logout ---
[$s] = call($A, 'POST', 'auth/logout', []);
[$s2] = call($A, 'GET', 'me');
check('logout → me giver 401', $s === 200 && $s2 === 401, "status $s / $s2");

echo "\n$pass bestået, $failN fejlet\n";
exit($failN > 0 ? 1 : 0);
