<?php
declare(strict_types=1);

/** Enhedstest af Open Graph-hjælpefunktioner uden DB/HTTP: php tests/og_test.php */

require __DIR__ . '/../staevnestatistik/lib/og.php';

$fail = 0;
function eq(string $name, mixed $got, mixed $want): void
{
    global $fail;
    if ($got === $want) {
        echo "PASS  $name\n";
    } else {
        $fail++;
        echo "FAIL  $name\n  got:  " . json_encode($got, JSON_UNESCAPED_UNICODE) . "\n  want: " . json_encode($want, JSON_UNESCAPED_UNICODE) . "\n";
    }
}

eq('dato: enkelt dag', og_format_date_range('2026-12-06', '2026-12-06'), '6. dec. 2026');
eq('dato: kun start', og_format_date_range('2026-12-06', null), '6. dec. 2026');
eq('dato: kun slut', og_format_date_range(null, '2026-05-01'), '1. maj 2026');
eq('dato: samme måned', og_format_date_range('2026-10-23', '2026-10-25'), '23.–25. okt. 2026');
eq('dato: forskellige måneder', og_format_date_range('2026-11-30', '2026-12-02'), '30. nov.–2. dec. 2026');
eq('dato: forskellige år', og_format_date_range('2026-12-30', '2027-01-02'), '30. dec. 2026–2. jan. 2027');
eq('dato: byttet om', og_format_date_range('2026-10-25', '2026-10-23'), '23.–25. okt. 2026');
eq('dato: mangler', og_format_date_range(null, null), '');
eq('dato: ugyldig', og_format_date_range('2026-13-40', 'abc'), '');

eq('tal: 1681', og_format_int(1681), '1.681');
eq('tal: 0', og_format_int(0), '0');
eq('tal: 1234567', og_format_int(1234567), '1.234.567');

eq('starter: normal', og_starts(['entInd' => 100, 'dnsInd' => 10, 'entRelay' => 20, 'dnsRelay' => 5]), 105);
eq('starter: aldrig negativ', og_starts(['entInd' => 1, 'dnsInd' => 10]), 0);
eq('starter: tom', og_starts([]), 0);

$meet = ['name' => 'Aarhus Swim', 'venue' => 'Aarhus Svømmestadion', 'startDate' => '2026-10-23', 'endDate' => '2026-10-25'];
$total = ['entInd' => 1700, 'dnsInd' => 40, 'entRelay' => 30, 'dnsRelay' => 9, 'DSQ' => 12, 'DNS' => 49];
eq('tekst: komplet', og_text($meet, $total), [
    'title' => 'Aarhus Swim – statistik',
    'description' => 'Aarhus Svømmestadion · 23.–25. okt. 2026 · 1.681 starter · 12 DSQ · 49 DNS',
]);
eq('tekst: kun navn', og_text(['name' => 'X'], $total)['description'], '1.681 starter · 12 DSQ · 49 DNS');
eq('tekst: uden navn', og_text(['name' => ''], $total)['title'], 'Stævnestatistik');
eq('tekst: uden venue/dato', og_text(['name' => 'X', 'venue' => null], $total)['description'], '1.681 starter · 12 DSQ · 49 DNS');
eq('tekst: kun venue, ingen tal', og_text(['venue' => 'Hal'], null)['description'], 'Hal');
eq('tekst: tom meet uden tal', og_text([], null), ['title' => 'Stævnestatistik', 'description' => OG_GENERIC_DESC]);
eq('tekst: generisk', og_text(null, null), ['title' => 'Stævnestatistik', 'description' => 'Statistik fra et svømmestævne: starter, diskvalifikationer og el-tid.']);
eq('tekst: kort nok', mb_strlen(og_text(['name' => 'X', 'venue' => str_repeat('å', 500)], $total)['description']) <= 200, true);

$t = og_text(['name' => 'A & B "<x>"', 'venue' => "O'Hall <b>"], $total);
$head = og_head($t['title'], $t['description'], 'http://h/s.html?t=1&x="', 'http://h/og-image.png');
eq('escape: navn', str_contains($head, 'A &amp; B &quot;&lt;x&gt;&quot; – statistik'), true);
eq('escape: venue', str_contains($head, 'O&#039;Hall &lt;b&gt;'), true);
eq('escape: url', str_contains($head, 'content="http://h/s.html?t=1&amp;x=&quot;"'), true);
eq('escape: ingen rå <x>', str_contains($head, '<x>') || str_contains($head, '<b>'), false);
foreach (['og:title', 'og:description', 'og:url', 'og:image', 'og:image:width', 'og:image:height', 'og:image:alt', 'og:type', 'og:site_name', 'og:locale'] as $p) {
    eq("head: $p", str_contains($head, 'property="' . $p . '"'), true);
}
foreach (['description', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image'] as $p) {
    eq("head: $p", str_contains($head, 'name="' . $p . '"'), true);
}

$page = "<head>\n<title>Stævnestatistik</title>\n<meta name=\"robots\" content=\"noindex, nofollow\">\n</head>";
$out = og_inject($page, og_head('T $1', 'D', 'u', 'i'));
eq('inject: titel erstattet én gang', substr_count($out, '<title>'), 1);
eq('inject: titeltekst (med $)', str_contains($out, '<title>T $1</title>'), true);
eq('inject: robots bevaret', str_contains($out, 'content="noindex, nofollow"'), true);

exit($fail ? 1 : 0);
