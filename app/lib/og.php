<?php
declare(strict_types=1);

/** Open Graph-tags til den offentlige statistikside. Rene funktioner uden DB. */

const OG_GENERIC_TITLE = 'Stævnestatistik';
const OG_GENERIC_DESC = 'Statistik fra et svømmestævne: starter, diskvalifikationer og el-tid.';

/** 1681 → "1.681" */
function og_format_int(int $n): string
{
    return number_format($n, 0, ',', '.');
}

/** Starter = (entInd - dnsInd) + (entRelay - dnsRelay), aldrig negativ. */
function og_starts(array $st): int
{
    $n = ((int)($st['entInd'] ?? 0) - (int)($st['dnsInd'] ?? 0)) + ((int)($st['entRelay'] ?? 0) - (int)($st['dnsRelay'] ?? 0));
    return max(0, $n);
}

/** @return array{0:int,1:int,2:int}|null [år, måned, dag] */
function og_parse_date(mixed $s): ?array
{
    if (!is_string($s) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $s, $m)) {
        return null;
    }
    [$y, $mo, $d] = [(int)$m[1], (int)$m[2], (int)$m[3]];
    return checkdate($mo, $d, $y) ? [$y, $mo, $d] : null;
}

/** "6. dec. 2026", "23.–25. okt. 2026", "30. nov.–2. dec. 2026", "30. dec. 2026–2. jan. 2027"; '' hvis ingen gyldig dato. */
function og_format_date_range(mixed $start, mixed $end): string
{
    static $mon = ['', 'jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'];
    $a = og_parse_date($start);
    $b = og_parse_date($end);
    if (!$a && !$b) {
        return '';
    }
    $a ??= $b;
    $b ??= $a;
    if ($a > $b) {
        [$a, $b] = [$b, $a];
    }
    $full = fn(array $d): string => $d[2] . '. ' . $mon[$d[1]] . ' ' . $d[0];
    if ($a === $b) {
        return $full($a);
    }
    if ($a[0] === $b[0] && $a[1] === $b[1]) {
        return $a[2] . '.–' . $b[2] . '. ' . $mon[$b[1]] . ' ' . $b[0];
    }
    if ($a[0] === $b[0]) {
        return $a[2] . '. ' . $mon[$a[1]] . '–' . $full($b);
    }
    return $full($a) . '–' . $full($b);
}

/** Titel og beskrivelse. $meet/$total kan være null (generisk). */
function og_text(?array $meet, ?array $total): array
{
    if ($meet === null) {
        return ['title' => OG_GENERIC_TITLE, 'description' => OG_GENERIC_DESC];
    }
    $name = trim((string)($meet['name'] ?? ''));
    $title = $name === '' ? OG_GENERIC_TITLE : $name . ' – statistik';
    $parts = [];
    $venue = trim((string)($meet['venue'] ?? ''));
    if ($venue !== '') {
        $parts[] = $venue;
    }
    $dates = og_format_date_range($meet['startDate'] ?? null, $meet['endDate'] ?? null);
    if ($dates !== '') {
        $parts[] = $dates;
    }
    if ($total !== null) {
        $parts[] = og_format_int(og_starts($total)) . ' starter';
        $parts[] = og_format_int((int)($total['DSQ'] ?? 0)) . ' DSQ';
        $parts[] = og_format_int((int)($total['DNS'] ?? 0)) . ' DNS';
    }
    $desc = implode(' · ', $parts);
    if (mb_strlen($desc) > 200) {
        $desc = mb_substr($desc, 0, 199) . '…';
    }
    return ['title' => $title, 'description' => $desc !== '' ? $desc : OG_GENERIC_DESC];
}

function og_esc(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
}

/** HTML for <title> + meta-tags (uden indledende/afsluttende linjeskift). Alle værdier escapes. */
function og_head(string $title, string $description, string $url, string $image): string
{
    $t = og_esc($title);
    $d = og_esc($description);
    $u = og_esc($url);
    $i = og_esc($image);
    $alt = og_esc('Stævnestatistik – starter, DSQ, el-tid og afstemning');
    $p = fn(string $k, string $v): string => '<meta property="' . $k . '" content="' . $v . '">';
    $n = fn(string $k, string $v): string => '<meta name="' . $k . '" content="' . $v . '">';
    return implode("\n", [
        '<title>' . $t . '</title>',
        $n('description', $d),
        $p('og:type', 'website'),
        $p('og:site_name', 'Stævnestatistik'),
        $p('og:locale', 'da_DK'),
        $p('og:title', $t),
        $p('og:description', $d),
        $p('og:url', $u),
        $p('og:image', $i),
        $p('og:image:width', '1200'),
        $p('og:image:height', '630'),
        $p('og:image:alt', $alt),
        $n('twitter:card', 'summary_large_image'),
        $n('twitter:title', $t),
        $n('twitter:description', $d),
        $n('twitter:image', $i),
    ]);
}

/** Erstat første <title>…</title> i siden med $head (som selv indeholder <title>). */
function og_inject(string $html, string $head): string
{
    $r = preg_replace_callback('~<title>.*?</title>~s', fn() => $head, $html, 1, $count);
    if ($r === null || $count === 0) {
        return preg_replace_callback('~</head>~i', fn() => $head . "\n</head>", $html, 1) ?? $html;
    }
    return $r;
}
