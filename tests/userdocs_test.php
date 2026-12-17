<?php
declare(strict_types=1);

/** Enhedstest af Stævneplans dokumentmodel (flet, id-validering) uden database: php tests/userdocs_test.php */

require __DIR__ . '/../ss-shared/lib/http.php';
require __DIR__ . '/../staevneplan/lib/userdocs.php';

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
function throws(string $name, callable $fn): void
{
    global $fail;
    try {
        $fn();
        $fail++;
        echo "FAIL  $name (ingen exception)\n";
    } catch (InvalidArgumentException) {
        echo "PASS  $name\n";
    }
}
function f(mixed $v, int $t): array
{
    return ['v' => $v, 't' => $t];
}

// --- Flet ---
$old = ['a' => f(1, 100), 'b' => f('x', 100)];
eq('nyere felt vinder', ud_merge($old, ['a' => f(2, 200)])['a'], f(2, 200));
eq('ældre felt ignoreres', ud_merge($old, ['a' => f(2, 50)])['a'], f(1, 100));
eq('lige t: det indkomne vinder', ud_merge($old, ['a' => f(9, 100)])['a'], f(9, 100));
eq('felter flettes uafhængigt', ud_merge($old, ['a' => f(2, 200), 'b' => f('y', 10)]), ['a' => f(2, 200), 'b' => f('x', 100)]);
eq('nyt felt tilføjes', array_keys(ud_merge($old, ['c' => f(true, 1)])), ['a', 'b', 'c']);
eq('merge på tomt dokument', ud_merge([], ['a' => f(1, 5)]), ['a' => f(1, 5)]);
eq('merge ændrer ikke input', $old, ['a' => f(1, 100), 'b' => f('x', 100)]);
eq('uændret når alt er ældre (stabil kodning)', ud_encode(ud_merge($old, ['a' => f(0, 1)])), ud_encode($old));

// --- Sletning ---
$d = ud_merge($old, ['_deleted' => f(true, 300)]);
eq('sletning: _deleted v:true', ud_is_deleted($d), true);
eq('ikke slettet uden _deleted', ud_is_deleted($old), false);
$d2 = ud_merge($d, ['_deleted' => f(false, 400)]);
eq('nyere _deleted:false genopretter', ud_is_deleted($d2), false);
eq('ældre _deleted:false genopretter ikke', ud_is_deleted(ud_merge($d, ['_deleted' => f(false, 200)])), true);
$b = ud_body_fields((object)['deleted' => true, 't' => 777]);
eq('body {deleted,t} bliver felt _deleted', $b, ['_deleted' => f(true, 777)]);
throws('deleted uden t afvises', fn() => ud_body_fields((object)['deleted' => true]));
throws('tom body afvises', fn() => ud_body_fields((object)[]));
eq('max t', ud_max_t($d), 300);

// --- Parsing ---
$p = ud_parse_fields(json_decode('{"a":{"v":{"x":[1,2]},"t":5},"b":{"t":6}}'));
eq('parse: v bevares som objekt, manglende v = null', [$p['a']['t'], $p['a']['v'] instanceof stdClass, $p['b']['v']], [5, true, null]);
throws('parse: manglende t afvises', fn() => ud_parse_fields(json_decode('{"a":{"v":1}}')));
throws('parse: t som tekst afvises', fn() => ud_parse_fields(json_decode('{"a":{"v":1,"t":"5"}}')));
throws('parse: negativt t afvises', fn() => ud_parse_fields(json_decode('{"a":{"v":1,"t":-1}}')));
throws('parse: ugyldigt feltnavn afvises', fn() => ud_parse_fields(json_decode('{"a b":{"v":1,"t":1}}')));
throws('parse: liste afvises', fn() => ud_parse_fields(json_decode('[1,2]')));
eq('encode/decode rundtur (tomt objekt bevares)', ud_encode(ud_decode('{"fields":{"a":{"v":{},"t":3}}}')), '{"fields":{"a":{"v":{},"t":3}}}');
eq('decode af skrald giver tomt', ud_decode('ikke json'), []);

// --- Id og slags ---
eq('kind fc', ud_kind('fc:abc-123'), 'fc');
eq('kind fs', ud_kind('fs:x'), 'fs');
eq('kind rp', ud_kind('rp:2026-03-14.1'), 'rp');
eq('kind sn (svømmernote)', ud_kind('sn:aWRhfHRlc3Q'), 'sn');
eq('kind snx afvises', ud_kind('snx:1'), null);
eq('kind prefs (uden kolon)', ud_kind('prefs'), 'prefs');
eq('kind prefs med kolon', ud_kind('prefs:me'), 'prefs');
eq('ukendt slags afvises', ud_kind('zz:1'), null);
eq('slags skal matche hele præfikset', ud_kind('fcx:1'), null);
eq('tomt id afvises', ud_kind(''), null);
eq('id med mellemrum afvises', ud_valid_id('fc:a b'), false);
eq('id med / afvises', ud_valid_id('fc:a/b'), false);
eq('id med | afvises', ud_valid_id('fc:a|b'), false);
eq('id med æ afvises (klienten skal base64url-kode)', ud_valid_id('fc:blå'), false);
eq('id med linjeskift afvises', ud_valid_id("fc:a\n"), false);
eq('id på 120 tegn ok', ud_valid_id('fc:' . str_repeat('a', 117)), true);
eq('id på 121 tegn afvises', ud_valid_id('fc:' . str_repeat('a', 118)), false);
eq('base64url-id ok', ud_valid_id('fs:Zm9v-_Ba.9'), true);

echo $fail === 0 ? "\nAlle test bestået\n" : "\n$fail test fejlede\n";
exit($fail === 0 ? 0 : 1);
