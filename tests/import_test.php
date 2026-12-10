<?php
declare(strict_types=1);

/**
 * Test af svømmetider.dk-parseren mod en gemt kopi af en rigtig stævneside (kontaktpersoner anonymiseret).
 *   php tests/import_test.php
 */

require_once dirname(__DIR__) . '/ss-shared/lib/http.php';
require_once dirname(__DIR__) . '/ss-shared/lib/import.php';

$pass = 0;
$bad = 0;
function ok(string $name, bool $cond, string $info = ''): void
{
    global $pass, $bad;
    if ($cond) {
        $pass++;
        echo "PASS  $name\n";
    } else {
        $bad++;
        echo "FAIL  $name" . ($info !== '' ? "  -> $info" : '') . "\n";
    }
}
function eq(string $name, mixed $got, mixed $want): void
{
    ok($name, $got === $want, 'fik ' . json_encode($got, JSON_UNESCAPED_UNICODE) . ', forventede ' . json_encode($want, JSON_UNESCAPED_UNICODE));
}

// ---- id-udtræk ----
$idCases = [
    'https://svømmetider.dk/staevne/?13601/regionsmesterskaber_2026,_region_midtjylland' => 13601,
    'https://xn--svmmetider-1cb.dk/staevne/?13601/x' => 13601,
    'http://www.svømmetider.dk/staevne/?13601' => 13601,
    'https://kontoret.svømmetider.dk/staevne/info?id=13601' => 13601,
    'https://kontoret.xn--svmmetider-1cb.dk/staevne/info?id=13601' => 13601,
    ' 13601 ' => 13601,
    'https://example.com/staevne/?13601' => null,
    'https://svømmetider.dk.evil.com/staevne/?13601' => null,
    'https://evil.com/?svømmetider.dk/staevne/?13601' => null,
    'https://svømmetider.dk/staevne/' => null,
    '' => null,
    'abc' => null,
];
foreach ($idCases as $in => $want) {
    eq('id: ' . $in, ss_sv_parse_id((string)$in), $want);
}
ok('filnavn: afviser ..', !ss_sv_valid_filename('../x') && !ss_sv_valid_filename('a/b.pdf') && !ss_sv_valid_filename('a\\b.pdf') && ss_sv_valid_filename('StartlisteSøndag.pdf'));

// ---- parser ----
$html = (string)file_get_contents(__DIR__ . '/fixtures/svommetider_13601.html');
$r = ss_sv_parse_html($html, 13601);
$m = $r['meet'];

eq('source', $r['source'], ['site' => 'svommetider', 'id' => 13601, 'url' => 'https://svømmetider.dk/staevne/?13601']);
eq('navn', $m['name'], 'Regionsmesterskaber 2026, region Midtjylland');
eq('startdato', $m['startDate'], '2026-10-23');
eq('slutdato', $m['endDate'], '2026-10-25');
eq('bassin', $m['poolLength'], 25);
eq('arrangør', $m['organizer'], 'SvømDanmark - Region Midtjylland');
eq('lokalarrangør', $m['localOrganizer'], 'Holstebro Svømme Club');
eq('sted', $m['venue'], ['name' => 'Holstebro Svømmecenter', 'address' => 'Jeppe Schous Gade 14', 'postcode' => '7500', 'city' => 'Holstebro']);

$sl = array_values(array_filter($r['files'], fn($f) => $f['type'] === 'Startliste'));
eq('antal filer i alt', count($r['files']), 15);
eq('antal startlister', count($sl), 3);
eq('startliste-navne', array_column($sl, 'name'), ['StartlisteSøndag', 'StartlisteLørdag', 'StartlisteFredag']);
eq('startliste-dato', $sl[0]['date'], '2026-10-21');
eq('startliste-url (punycode, kodet)', $sl[0]['url'], 'https://xn--svmmetider-1cb.dk/filer/staevner/13601/uploads/StartlisteS%C3%B8ndag.pdf');
$withSpace = array_values(array_filter($r['files'], fn($f) => str_contains($f['url'], 'Holdleder')));
eq('mellemrum i filnavn kodes', $withSpace[0]['url'] ?? '', 'https://xn--svmmetider-1cb.dk/filer/staevner/13601/uploads/Holdleder-Mappe%20-1.docx');

eq('antal dage', count($r['days']), 3);
eq('dag 1', [$r['days'][0]['date'], $r['days'][0]['label'], count($r['days'][0]['events'])], ['2026-10-23', 'Fredag', 6]);
eq('dag 2', [$r['days'][1]['date'], $r['days'][1]['label'], count($r['days'][1]['events'])], ['2026-10-24', 'Lørdag', 18]);
eq('dag 3', [$r['days'][2]['date'], $r['days'][2]['label'], count($r['days'][2]['events'])], ['2026-10-25', 'Søndag', 14]);
$ev = array_merge(...array_column($r['days'], 'events'));
eq('antal løb', count($ev), 38);
eq('løb 1', $ev[0], ['number' => 1, 'distance' => 200, 'legs' => 1, 'stroke' => 'Frisvømning', 'gender' => 'Herrer', 'round' => 'Direkte finale']);
eq('1.500 Fri', [$ev[12]['number'], $ev[12]['distance'], $ev[12]['stroke']], [13, 1500, 'Frisvømning']);
eq('4 x 50 HM Mix', [$ev[36]['number'], $ev[36]['legs'], $ev[36]['distance'], $ev[36]['stroke'], $ev[36]['gender']], [37, 4, 200, 'Medley', 'Mix']);
eq('4 x 100 Fri Mix', [$ev[23]['legs'], $ev[23]['distance']], [4, 400]);
eq('100 IM', [$ev[4]['stroke'], $ev[4]['distance']], ['Medley', 100]);
eq('50 Fly Damer', [$ev[19]['stroke'], $ev[19]['gender']], ['Butterfly', 'Damer']);

// ingen persondata i resultatet
$json = json_encode($r, JSON_UNESCAPED_UNICODE);
ok('ingen kontaktpersoner i svar', !preg_match('/example\.test|Kontakt [A-D]|00000000|@/', (string)$json));

// ugyldig side → 404
try {
    ss_sv_parse_html('<html><body></body></html>', 1);
    ok('tom side giver 404', false);
} catch (ApiError $e) {
    eq('tom side giver 404', $e->status, 404);
}

echo "\n$pass bestået, $bad fejlede\n";
exit($bad === 0 ? 0 : 1);
