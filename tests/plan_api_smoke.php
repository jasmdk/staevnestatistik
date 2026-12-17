<?php
declare(strict_types=1);

/**
 * Røgtest af Stævneplan-API'et over HTTP.
 *   php tests/plan_api_smoke.php http://localhost/aarhusswim/staevneplan
 * Kører KUN mod en testdatabase: db-prefix skal starte med "sst_" (ss-shared/config.php eller
 * staevneplan/config.php, fx ['db' => ['prefix' => 'sst_']] lokalt)
 * (samme sikring som concurrency_test.php). Kræver mail.mode='log' (devCode i svar).
 * Opretter tre testbrugere og ét stævne, som slettes til sidst.
 */

if ($argc < 2) {
    fwrite(STDERR, "Brug: php plan_api_smoke.php <base-url>\n");
    exit(2);
}
$cfg = require __DIR__ . '/../ss-shared/config.php';
$appCfg = __DIR__ . '/../staevneplan/config.php';
if (is_file($appCfg)) {
    $cfg = array_replace_recursive($cfg, (array)(require $appCfg)); // samme fletning som cfg()
}
if (!str_starts_with((string)($cfg['db']['prefix'] ?? ''), 'sst_')) {
    fwrite(STDERR, "Afbrudt: hverken ss-shared/config.php eller staevneplan/config.php peger på et testprefix (sst_...). Testen opretter og sletter data.\n");
    exit(2);
}
unset($cfg);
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
$email1 = "plan1_$run@example.com";
$email2 = "plan2_$run@example.com";
$email3 = "plan3_$run@example.com";
$mid = 'pln' . $run;
$sid = 'ses' . $run;
$now = (int)(microtime(true) * 1000);
$A = client();
$B = client();
$C = client();

// --- Login og rolle ---
[$s, $j] = call($A, 'GET', 'me');
check('GET me uden login giver 401 login_required', $s === 401 && ($j['error'] ?? '') === 'login_required', "status $s");
if (!login($A, $email1, 'bruger 1')) {
    exit(1);
}
[$s, $j] = call($A, 'GET', 'me');
check('GET me: app_role er null for ny bruger', $s === 200 && array_key_exists('app_role', $j['user'] ?? []) && $j['user']['app_role'] === null, json_encode($j));
[$s, $j] = call($A, 'PUT', 'me', ['name' => 'Forælder Én', 'club' => 'Testklubben', 'app_role' => 'parent']);
check('PUT me sætter app_role parent', $s === 200 && ($j['user']['app_role'] ?? '') === 'parent', json_encode($j));
[$s, $j] = call($A, 'PUT', 'me', ['name' => 'Forælder Én', 'club' => 'Testklubben', 'app_role' => 'admin']);
check('PUT me med ugyldig app_role giver 400', $s === 400, "status $s");
[$s, $j] = call($A, 'PUT', 'me', ['name' => 'Forælder Én', 'club' => 'Testklubben']);
check('PUT me uden app_role bevarer rollen', $s === 200 && ($j['user']['app_role'] ?? '') === 'parent', json_encode($j));
[$s, $j] = call($A, 'PUT', 'me', ['name' => 'Forælder Én', 'club' => 'Testklubben', 'app_role' => 'coach']);
check('PUT me kan skifte til coach', $s === 200 && ($j['user']['app_role'] ?? '') === 'coach', json_encode($j));

// --- Ikke-eksponerede ruter ---
foreach ([['GET', 'admin/users'], ['GET', 'public/abc'], ['PUT', "meets/$mid/records/r1"], ['POST', "meets/$mid/share"], ['PUT', "meets/$mid/archive"]] as [$m, $p]) {
    [$s] = call($A, $m, $p, $m === 'GET' ? null : []);
    check("$m $p findes ikke i Stævneplan (404)", $s === 404, "status $s");
}

// --- Stævne + afsnit ---
$meta = ['id' => $mid, 'name' => 'Plan-stævne', 'venue' => 'Testhallen', 'poolLength' => 25, 'updatedAt' => $now, 'sessionOrder' => [$sid], 'createdAt' => $now];
[$s, $j, $raw] = call($A, 'PUT', "meets/$mid", ['meta' => $meta]);
check('PUT meets/{mid} opretter stævne', $s === 200 && ($j['meet']['id'] ?? '') === $mid, "status $s: $raw");
$session = ['id' => $sid, 'name' => 'Afsnit 1', 'date' => '2026-03-14', 'updatedAt' => $now, 'events' => [['id' => 'ev1', 'number' => 1, 'name' => '100 m Fri', 'gender' => 'Damer', 'entries' => [[1, 3, 'Svømmer Test', 2010, 0, '1:02.33']]]]];
[$s, $j, $raw] = call($A, 'PUT', "meets/$mid/sessions/$sid", ['data' => $session]);
check('PUT session', $s === 200, "status $s: $raw");

// --- Deltagerliste-afsnit (kind entries): heat og bane er null ---
$sidE = 's' . substr($sid, 1) . 'e';
$sidE = substr(preg_replace('/[^A-Za-z0-9_-]/', '', $sidE), 0, 40);
$entries = ['id' => $sidE, 'name' => 'Deltagerliste', 'kind' => 'entries', 'date' => '2026-03-14', 'dateIso' => '2026-03-14', 'updatedAt' => $now,
    'events' => [['id' => 'ev9', 'number' => 9, 'name' => '50 m Ryg', 'gender' => 'Damer', 'heats' => 0, 'start' => '10:31', 'entries' => [[null, null, 'Svømmer Test', 2010, 0, '31.24']]]], 'clubs' => ['Testklubben']];
[$s, $j, $raw] = call($A, 'PUT', "meets/$mid/sessions/$sidE", ['data' => $entries]);
check('PUT entries-afsnit med null heat/bane', $s === 200, "status $s: $raw");
[$s, $j, $raw] = call($A, 'GET', "meets/$mid/full");
$eS = null;
foreach (($j['sessions'] ?? []) as $x) { if (($x['id'] ?? '') === $sidE) { $eS = $x; } }
check('full: entries-afsnit kommer tilbage med kind, null heat/bane og starttid', $eS !== null && ($eS['kind'] ?? '') === 'entries' && array_key_exists(0, $eS['events'][0]['entries'][0] ?? []) && $eS['events'][0]['entries'][0][0] === null && $eS['events'][0]['entries'][0][1] === null && ($eS['events'][0]['start'] ?? '') === '10:31', substr($raw, 0, 400));
[$s] = call($A, 'DELETE', "meets/$mid/sessions/$sidE");
check('DELETE entries-afsnit (opgradering til startliste)', $s === 200, "status $s");
[$s, $j, $raw] = call($A, 'GET', "meets/$mid/full");
check('full: efter sletning kun det første afsnit', $s === 200 && count($j['sessions'] ?? []) === 1, substr($raw, 0, 300));

// --- Meet full / changes uden registreringer ---
[$s, $j, $raw] = call($A, 'GET', "meets/$mid/full");
check('full: meta + 1 afsnit', $s === 200 && ($j['meta']['id'] ?? '') === $mid && count($j['sessions'] ?? []) === 1, substr($raw, 0, 300));
check('full: ingen records, seq eller publicToken', !array_key_exists('records', $j ?? []) && !array_key_exists('seq', $j ?? []) && !array_key_exists('publicToken', $j ?? []), implode(',', array_keys($j ?? [])));
[$s, $j, $raw] = call($A, 'GET', "meets/$mid/changes?since=0");
check('changes: ingen records, deleted:false', $s === 200 && ($j['records'] ?? null) === [] && ($j['deleted'] ?? null) === false && ($j['metaUpdatedAt'] ?? 0) > 0, $raw);

// --- Egne dokumenter ---
[$s, $j, $raw] = call($A, 'GET', "meets/$mid/mine");
check('mine: tom ved start', $s === 200 && ($j['docs'] ?? null) === [] && ($j['seq'] ?? -1) === 0, $raw);
$fcId = 'fc:' . $run;
[$s, $j, $raw] = call($A, 'PUT', "meets/$mid/mine/$fcId", ['fields' => ['name' => ['v' => 'Anna', 't' => 1000], 'color' => ['v' => 'red', 't' => 1000]]]);
$seq1 = (int)($j['seq'] ?? 0);
check('PUT mine/fc opretter dokument', $s === 200 && $seq1 > 0 && ($j['doc']['fields']['name']['v'] ?? '') === 'Anna' && ($j['doc']['deleted'] ?? true) === false, $raw);
[$s, $j, $raw] = call($A, 'PUT', "meets/$mid/mine/$fcId", ['fields' => ['name' => ['v' => 'Gammel', 't' => 500], 'color' => ['v' => 'blue', 't' => 2000], 'note' => ['v' => 'x', 't' => 10]]]);
check('flet: ældre felt ignoreres, nyere vinder, nyt tilføjes', $s === 200 && ($j['doc']['fields']['name']['v'] ?? '') === 'Anna' && ($j['doc']['fields']['color']['v'] ?? '') === 'blue' && ($j['doc']['fields']['note']['v'] ?? '') === 'x', $raw);
$seq2 = (int)($j['seq'] ?? 0);
check('seq stiger ved ændring', $seq2 > $seq1, "$seq1 -> $seq2");
[$s, $j, $raw] = call($A, 'PUT', "meets/$mid/mine/$fcId", ['fields' => ['name' => ['v' => 'Tie', 't' => 1000]]]);
check('flet: lige t, det indkomne vinder', $s === 200 && ($j['doc']['fields']['name']['v'] ?? '') === 'Tie', $raw);
$seq3 = (int)($j['seq'] ?? 0);
[$s, $j, $raw] = call($A, 'PUT', "meets/$mid/mine/$fcId", ['fields' => ['name' => ['v' => 'Ignoreret', 't' => 1]]]);
check('PUT med kun ældre felter ændrer ikke seq', $s === 200 && ($j['seq'] ?? 0) === $seq3 && ($j['doc']['fields']['name']['v'] ?? '') === 'Tie', $raw);
[$s, $j] = call($A, 'PUT', "meets/$mid/mine/zz:1", ['fields' => ['a' => ['v' => 1, 't' => 1]]]);
check('ukendt dokumenttype giver 400', $s === 400, "status $s");
[$s, $j] = call($A, 'PUT', "meets/$mid/mine/fc:" . rawurlencode('blå'), ['fields' => ['a' => ['v' => 1, 't' => 1]]]);
check('ugyldigt id giver 400', $s === 400, "status $s");
[$s, $j] = call($A, 'PUT', "meets/$mid/mine/$fcId", ['fields' => ['a' => ['v' => 1]]]);
check('felt uden t giver 400', $s === 400, "status $s");
[$s, $j] = call($A, 'PUT', "meets/$mid/mine/$fcId", []);
check('tom body giver 400', $s === 400, "status $s");

$rpId = 'rp:' . $run;
[$s, $j, $raw] = call($A, 'PUT', "meets/$mid/mine/$rpId", ['fields' => ['title' => ['v' => 'Min plan', 't' => 3000], 'items' => ['v' => [['ev' => 'ev1']], 't' => 3000]]]);
check('PUT mine/rp', $s === 200, $raw);
[$s, $j, $raw] = call($A, 'GET', "meets/$mid/mine");
$maxSeq = (int)($j['seq'] ?? 0);
check('mine: 2 dokumenter + seq', $s === 200 && count($j['docs'] ?? []) === 2 && $maxSeq >= $seq3, $raw);

[$s, $j, $raw] = call($A, 'GET', "meets/$mid/mine/changes?since=$seq3");
check('mine/changes?since: kun det nye dokument', $s === 200 && count($j['docs'] ?? []) === 1 && ($j['docs'][0]['id'] ?? '') === $rpId && ($j['seq'] ?? 0) === $maxSeq, $raw);
[$s, $j, $raw] = call($A, 'GET', "meets/$mid/mine/changes?since=$maxSeq");
check('mine/changes?since=seq: ingen nye', $s === 200 && ($j['docs'] ?? null) === [] && ($j['seq'] ?? 0) === $maxSeq, $raw);

[$s, $j, $raw] = call($A, 'PUT', "meets/$mid/mine/$fcId", ['deleted' => true, 't' => 9000]);
check('sletning: deleted:true i svaret', $s === 200 && ($j['doc']['deleted'] ?? false) === true, $raw);
[$s, $j, $raw] = call($A, 'GET', "meets/$mid/mine");
check('mine udelader slettede dokumenter', $s === 200 && count($j['docs'] ?? []) === 1 && ($j['docs'][0]['id'] ?? '') === $rpId, $raw);
[$s, $j, $raw] = call($A, 'GET', "meets/$mid/mine/changes?since=$maxSeq");
check('mine/changes indeholder gravsten', $s === 200 && count($j['docs'] ?? []) === 1 && ($j['docs'][0]['deleted'] ?? false) === true, $raw);
[$s, $j] = call($A, 'PUT', "meets/$mid/mine/$fcId", ['fields' => ['name' => ['v' => 'Gammel', 't' => 100]]]);
check('ældre skrivning efter sletning genopretter ikke', $s === 200 && ($j['doc']['deleted'] ?? false) === true, json_encode($j));

// --- Adgang + plan-deling ---
[$s, $j] = call($A, 'POST', "meets/$mid/access", ['email' => $email2]);
check('invitér bruger 2', $s === 200, "status $s");
login($B, $email2, 'bruger 2');
login($C, $email3, 'bruger 3');
[$s, $j, $raw] = call($B, 'GET', "meets/$mid/plans");
check('plans: tom når ingen deler', $s === 200 && ($j['plans'] ?? null) === [], $raw);
[$s] = call($C, 'GET', "meets/$mid/plans");
check('plans: bruger uden adgang får 403', $s === 403, "status $s");
[$s] = call($C, 'GET', "meets/$mid/mine");
check('mine: bruger uden adgang får 403', $s === 403, "status $s");
[$s] = call($C, 'PUT', "meets/$mid/mine/$rpId", ['fields' => ['a' => ['v' => 1, 't' => 1]]]);
check('PUT mine: bruger uden adgang får 403', $s === 403, "status $s");
[$s, $j] = call($B, 'GET', "meets/$mid/mine");
check('bruger 2 ser ikke bruger 1s dokumenter', $s === 200 && ($j['docs'] ?? null) === [], json_encode($j));

[$s, $j, $raw] = call($A, 'PUT', "meets/$mid/mine/prefs", ['fields' => ['sharePlans' => ['v' => false, 't' => 4000]]]);
check('PUT prefs sharePlans:false', $s === 200, $raw);
[$s, $j] = call($B, 'GET', "meets/$mid/plans");
check('plans: ikke synlig med sharePlans:false', $s === 200 && ($j['plans'] ?? null) === [], json_encode($j));
call($A, 'PUT', "meets/$mid/mine/prefs", ['fields' => ['sharePlans' => ['v' => true, 't' => 5000]]]);
[$s, $j, $raw] = call($B, 'GET', "meets/$mid/plans");
check('plans: synlig for bruger 2 med sharePlans:true, med ejerens navn', $s === 200 && count($j['plans'] ?? []) === 1 && ($j['plans'][0]['id'] ?? '') === $rpId && ($j['plans'][0]['ownerName'] ?? '') === 'Forælder Én' && ($j['plans'][0]['fields']['title']['v'] ?? '') === 'Min plan', $raw);
check('plans: ingen e-mail og kun rp-dokumenter', !str_contains($raw, $email1) && !str_contains($raw, '"prefs"') && !str_contains($raw, $fcId), $raw);
[$s, $j] = call($A, 'GET', "meets/$mid/plans");
check('plans: man ser ikke sine egne', $s === 200 && ($j['plans'] ?? null) === [], json_encode($j));
[$s] = call($C, 'GET', "meets/$mid/plans");
check('plans: bruger uden adgang får stadig 403', $s === 403, "status $s");
call($A, 'PUT', "meets/$mid/mine/$rpId", ['deleted' => true, 't' => 6000]);
[$s, $j] = call($B, 'GET', "meets/$mid/plans");
check('plans: slettet plan vises ikke', $s === 200 && ($j['plans'] ?? null) === [], json_encode($j));
call($A, 'PUT', "meets/$mid/mine/$rpId", ['deleted' => false, 't' => 7000]);
[$s, $j] = call($B, 'GET', "meets/$mid/plans");
check('plans: gendannet plan vises igen', $s === 200 && count($j['plans'] ?? []) === 1, json_encode($j));
// --- Svømmernote (sn) deles sammen med raceplanerne ---
$snId = 'sn:' . $run;
[$s, $j, $raw] = call($A, 'PUT', "meets/$mid/mine/$snId", ['fields' => ['note' => ['v' => 'lige kommet over en skulderskade', 't' => 8000], 'swimmerName' => ['v' => 'Svømmer Test', 't' => 8000], 'club' => ['v' => 'Testklubben', 't' => 8000], 'birthYear' => ['v' => 2010, 't' => 8000]]]);
check('PUT mine/sn (svømmernote) accepteres', $s === 200 && ($j['doc']['kind'] ?? '') === 'sn' && ($j['doc']['fields']['note']['v'] ?? '') === 'lige kommet over en skulderskade', $raw);
[$s, $j, $raw] = call($A, 'PUT', "meets/$mid/mine/$snId", ['fields' => ['note' => ['v' => 'gammel', 't' => 100], 'extra' => ['v' => 1, 't' => 8100]]]);
check('sn: felt for felt (ældre note ignoreres, nyt felt tilføjes)', $s === 200 && ($j['doc']['fields']['note']['v'] ?? '') === 'lige kommet over en skulderskade' && ($j['doc']['fields']['extra']['v'] ?? 0) === 1, $raw);
[$s, $j, $raw] = call($B, 'GET', "meets/$mid/plans");
$kinds = [];
foreach (($j['plans'] ?? []) as $p) { $kinds[] = strtok((string)$p['id'], ':'); }
sort($kinds);
check('plans: sn-dokumentet følger med raceplanen til bruger 2 (samme regel)', $s === 200 && $kinds === ['rp', 'sn'], $raw);
check('plans: sn-dokumentet har ejerens navn, felter og ingen e-mail', str_contains($raw, 'lige kommet over en skulderskade') && !str_contains($raw, $email1), $raw);
[$s, $j] = call($A, 'GET', "meets/$mid/plans");
check('plans: man ser ikke sine egne noter', $s === 200 && ($j['plans'] ?? null) === [], json_encode($j));
call($A, 'PUT', "meets/$mid/mine/prefs", ['fields' => ['sharePlans' => ['v' => false, 't' => 9000]]]);
[$s, $j] = call($B, 'GET', "meets/$mid/plans");
check('plans: uden sharePlans deles noten heller ikke', $s === 200 && ($j['plans'] ?? null) === [], json_encode($j));
call($A, 'PUT', "meets/$mid/mine/prefs", ['fields' => ['sharePlans' => ['v' => true, 't' => 9100]]]);
call($A, 'PUT', "meets/$mid/mine/$snId", ['deleted' => true, 't' => 9200]);
[$s, $j] = call($B, 'GET', "meets/$mid/plans");
check('plans: slettet note vises ikke', $s === 200 && count($j['plans'] ?? []) === 1 && strtok((string)$j['plans'][0]['id'], ':') === 'rp', json_encode($j));
call($A, 'DELETE', "meets/$mid/access?email=" . urlencode($email2));
[$s] = call($B, 'GET', "meets/$mid/plans");
check('plans: fjernet adgang giver 403', $s === 403, "status $s");

// --- Oprydning ---
[$s, $j] = call($A, 'DELETE', "meets/$mid");
check('DELETE stævne', $s === 200, "status $s");
[$s] = call($A, 'GET', "meets/$mid/mine");
check('mine på slettet stævne giver 404', $s === 404, "status $s");
call($A, 'POST', 'auth/logout', []);
[$s] = call($A, 'GET', 'me');
check('logout → me giver 401', $s === 401, "status $s");

echo "\n$pass bestået, $failN fejlet\n";
exit($failN > 0 ? 1 : 0);
