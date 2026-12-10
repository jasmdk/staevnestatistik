<?php
declare(strict_types=1);

/** Enhedstest af calc_stats() uden database: php tests/stats_test.php */

require __DIR__ . '/../staevnestatistik/lib/stats.php';

$fail = 0;
function eq(string $name, mixed $got, mixed $want): void
{
    global $fail;
    if ($got === $want) {
        echo "PASS  $name\n";
    } else {
        $fail++;
        echo "FAIL  $name\n  got:  " . json_encode($got) . "\n  want: " . json_encode($want) . "\n";
    }
}

$sessions = [
    ['id' => 's1', 'events' => [['id' => 'e1', 'gender' => 'Damer', 'entries' => [[1, 1, 'X', 2010, 0, '']]], ['id' => 'e2', 'gender' => 'Herrer']]],
    ['id' => 's2', 'events' => [['id' => 'e3', 'gender' => 'Mix'], ['id' => 'e4', 'gender' => 'Ukendt']]],
];
$g = event_genders($sessions);
eq('event_genders', $g, ['e1' => 'Damer', 'e2' => 'Herrer', 'e3' => 'Mix', 'e4' => 'Ukendt']);

$recs = [
    ['type' => 'DSQ', 'sessionId' => 's1', 'eventId' => 'e1', 'code' => '4.1.3-2'],           // Start, Damer
    ['type' => 'DSQ', 'sessionId' => 's1', 'eventId' => 'e1', 'code' => '4.1.3-2'],           // Start, Damer
    ['type' => 'DSQ', 'sessionId' => 's1', 'eventId' => 'e2', 'code' => '4.1.3-2'],           // Start, Herrer
    ['type' => 'DSQ', 'sessionId' => 's2', 'eventId' => 'e3', 'code' => 'FINDESIKKE'],        // Uden kode, Mix
    ['type' => 'DSQ', 'sessionId' => 's2', 'eventId' => 'e4'],                                 // ukendt køn -> Mix, (uden kode)
    ['type' => 'DSQ', 'sessionId' => 's2', 'eventId' => 'nope', 'code' => '4.1.3-2'],         // ukendt event -> Mix
    ['type' => 'DSQ', 'sessionId' => 's1', 'eventId' => 'e1', 'code' => '4.1.3-2', 'deleted' => true], // ignoreres
    ['type' => 'DNS', 'sessionId' => 's1', 'eventId' => 'e1'],
    ['type' => 'DNS', 'sessionId' => 's2', 'eventId' => 'e3'],
    ['type' => 'BACKUP', 'sessionId' => 's1', 'eventId' => 'e1', 'reason' => 'Manglende pladetid'],
    ['type' => 'BACKUP', 'sessionId' => 's1', 'eventId' => 'e1', 'reason' => 'Andet'],
    ['type' => 'OVER03', 'sessionId' => 's1', 'eventId' => 'e1'],
    ['type' => 'SPOTON', 'sessionId' => 's2', 'eventId' => 'e3'],
    ['type' => 'SPOTON', 'sessionId' => 's2', 'eventId' => 'e3', 'deleted' => true],
    ['type' => 'byCode', 'sessionId' => 's1'],                                                 // ugyldig type ignoreres
    ['type' => 'NOTE', 'sessionId' => 's1'],
];

$all = calc_stats($recs, $g);
eq('total DSQ', $all['DSQ'], 6);
eq('total DNS', $all['DNS'], 2);
eq('total BACKUP', $all['BACKUP'], 2);
eq('backupPlade / backupAndet', [$all['backupPlade'], $all['backupAndet']], [1, 1]);
eq('OVER03 / SPOTON (slettet tælles ikke)', [$all['OVER03'], $all['SPOTON']], [1, 1]);
eq('gender', $all['gender'], ['Damer' => 2, 'Herrer' => 1, 'Mix' => 3]);
eq('byCode 4.1.3-2', $all['byCode']['4.1.3-2'], ['Damer' => 2, 'Herrer' => 1, 'Mix' => 1, 'total' => 4]);
eq('byCode ukendt kode', $all['byCode']['FINDESIKKE'], ['Damer' => 0, 'Herrer' => 0, 'Mix' => 1, 'total' => 1]);
eq('byCode (uden kode)', $all['byCode']['(uden kode)']['total'], 1);
eq('byGroup Start', $all['byGroup']['Start'], ['Damer' => 2, 'Herrer' => 1, 'Mix' => 1, 'total' => 4]);
eq('byGroup Uden kode', $all['byGroup']['Uden kode'], ['Damer' => 0, 'Herrer' => 0, 'Mix' => 2, 'total' => 2]);

$s1 = calc_stats($recs, $g, ['s1']);
eq('afsnit s1 DSQ/DNS', [$s1['DSQ'], $s1['DNS'], $s1['BACKUP']], [3, 1, 2]);
$s2 = calc_stats($recs, $g, ['s2']);
eq('afsnit s2 DSQ/DNS/SPOTON', [$s2['DSQ'], $s2['DNS'], $s2['SPOTON']], [3, 1, 1]);

$empty = stats_json(calc_stats([], []));
eq('tom statistik serialiseres med {} for maps', json_encode($empty), '{"DSQ":0,"DNS":0,"BACKUP":0,"OVER03":0,"SPOTON":0,"UNDER01":0,"NOBACKUP":0,"backupPlade":0,"backupAndet":0,"gender":{"Damer":0,"Herrer":0,"Mix":0},"byCode":{},"byGroup":{},"entInd":0,"entRelay":0,"dnsInd":0,"dnsRelay":0,"dsqInd":0,"dsqRelay":0}');

// Starter: besatte baner fra startlisten (pakket og upakket), holdkap tæller ét pr. hold
$docs = [
    'a1' => ['events' => [
        ['id' => 'i1', 'gender' => 'Damer', 'entries' => [[1, 1, 'A', 2010, 0, ''], [1, 2, 'B', 2010, 0, ''], [2, 1, 'C', 2010, 0, ''], [2, 1, 'C dublet', 2010, 0, '']]],
        ['id' => 'r1', 'gender' => 'Mix', 'relay' => true, 'legs' => 4, 'entries' => [['heat' => 1, 'lane' => 3, 'name' => 'Hold 1'], ['heat' => 1, 'lane' => 4, 'name' => 'Hold 2']]],
    ]],
    'a2' => ['events' => [
        ['id' => 'i2', 'gender' => 'Herrer', 'relay' => true, 'legs' => 1, 'entries' => [[1, 5, 'D', 2010, 0, '']]],
    ]],
];
$srecs = [
    ['type' => 'DNS', 'sessionId' => 'a1', 'eventId' => 'i1'],
    ['type' => 'DSQ', 'sessionId' => 'a1', 'eventId' => 'i1', 'code' => '4.4'],
    ['type' => 'DSQ', 'sessionId' => 'a1', 'eventId' => 'r1', 'code' => '10.4.4'],
    ['type' => 'DNS', 'sessionId' => 'a2', 'eventId' => 'i2'],
];
$sa = calc_stats($srecs, event_genders(array_values($docs)), null, null, $docs);
eq('starter hele stævnet', [$sa['entInd'], $sa['entRelay'], $sa['dnsInd'], $sa['dnsRelay'], $sa['dsqInd'], $sa['dsqRelay']], [4, 2, 2, 0, 1, 1]);
$s1 = calc_stats($srecs, event_genders(array_values($docs)), ['a1'], null, $docs);
eq('starter afsnit a1', [$s1['entInd'], $s1['entRelay'], $s1['dnsInd']], [3, 2, 1]);
eq('uden afsnitsdata: ingen starter', calc_stats($srecs, [])['entInd'], 0);

$nr = calc_stats([['type' => 'UNDER01', 'sessionId' => 's1', 'eventId' => 'e1'], ['type' => 'UNDER01', 'sessionId' => 's1', 'eventId' => 'e1'], ['type' => 'NOBACKUP', 'sessionId' => 's1', 'eventId' => 'e1']], $g);
eq('UNDER01 / NOBACKUP tælles', [$nr['UNDER01'], $nr['NOBACKUP']], [2, 1]);

$codes = require __DIR__ . '/../staevnestatistik/lib/dqcodes.php';
eq('dqcodes: 89 koder', count($codes), 89);
eq('dqcodes: grupper kendte', array_diff(array_unique(array_values($codes)), ['Start', 'Fri', 'Ryg', 'Bryst', 'Butterfly', 'Medley', 'Svømning', 'Holdkap', 'Udstyr', 'Stævnereglement']), []);

echo $fail === 0 ? "\nAlle test bestået\n" : "\n$fail test fejlede\n";
exit($fail === 0 ? 0 : 1);
