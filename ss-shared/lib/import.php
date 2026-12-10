<?php
declare(strict_types=1);

/**
 * Import fra svømmetider.dk (docs/API.md "Import fra svømmetider.dk").
 * Parseren (ss_sv_parse_html) er ren og kan testes uden net: tests/import_test.php.
 */

const SV_HOST = 'xn--svmmetider-1cb.dk';
const SV_SITE_URL = 'https://xn--svmmetider-1cb.dk';
const SV_MAX_PAGE = 2 * 1024 * 1024;
const SV_MAX_FILE = 20 * 1024 * 1024;
const SV_CACHE_SECONDS = 600;
const SV_UA = 'Staevnestatistik/1.0';

/** Kanonisk værtsnavn (punycode) hvis værten er svømmetider.dk (evt. www./kontoret.), ellers null. */
function ss_sv_host(string $host): ?string
{
    $h = function_exists('mb_strtolower') ? mb_strtolower(trim($host), 'UTF-8') : strtolower(trim($host));
    $h = rtrim($h, '.');
    $h = preg_replace('/:\d+$/', '', $h) ?? $h;
    foreach (['www.', 'kontoret.'] as $p) {
        if (str_starts_with($h, $p)) {
            $h = substr($h, strlen($p));
        }
    }
    return ($h === SV_HOST || $h === 'svømmetider.dk') ? SV_HOST : null;
}

/** Stævne-id ud fra link eller rent tal; null hvis linket ikke er et svømmetider.dk-stævne. */
function ss_sv_parse_id(string $input): ?int
{
    $in = trim($input);
    if ($in === '') {
        return null;
    }
    if (preg_match('/^\d{1,9}$/', $in)) {
        return (int)$in > 0 ? (int)$in : null;
    }
    if (!preg_match('~^(?:https?://)?([^/?#\s]+)([^#\s]*)~iu', $in, $m)) {
        return null;
    }
    if (ss_sv_host($m[1]) === null) {
        return null;
    }
    $rest = $m[2];
    $q = strpos($rest, '?');
    $query = $q === false ? '' : substr($rest, $q + 1);
    if (preg_match('/(?:^|&)id=(\d{1,9})(?:&|$)/', $query, $mm)) {
        return (int)$mm[1] > 0 ? (int)$mm[1] : null;
    }
    if (preg_match('/^(\d{1,9})(?:[\/&=]|$)/', $query, $mm)) {
        return (int)$mm[1] > 0 ? (int)$mm[1] : null;
    }
    return null;
}

/**
 * Hent en URL på svømmetider.dk. Max 3 redirects, kun til samme (kanoniske) vært. Returnerer [status, content-type, body].
 * Kaster ApiError ved netværksfejl, for stor fil eller redirect til anden vært.
 */
function ss_sv_http_get(string $url, int $timeout, int $maxBytes): array
{
    $cur = $url;
    for ($hop = 0; $hop <= 3; $hop++) {
        $p = parse_url($cur);
        if (!$p || ($p['scheme'] ?? '') !== 'https' || ss_sv_host((string)($p['host'] ?? '')) === null) {
            fail(502, 'server_error', 'Svømmetider.dk svarede med en ugyldig videresendelse.');
        }
        [$status, $headers, $body, $err] = function_exists('curl_init')
            ? ss_sv_http_once_curl($cur, $timeout, $maxBytes)
            : ss_sv_http_once_stream($cur, $timeout, $maxBytes);
        if ($err === 'too_large') {
            fail(413, 'too_large', 'Filen fra svømmetider.dk er for stor.');
        }
        if ($err !== '' || $status === 0) {
            fail(502, 'server_error', 'Kunne ikke få forbindelse til svømmetider.dk. Prøv igen om lidt.');
        }
        if (in_array($status, [301, 302, 303, 307, 308], true) && isset($headers['location'])) {
            $loc = $headers['location'];
            if (preg_match('~^https?://~i', $loc)) {
                $cur = $loc;
            } elseif (str_starts_with($loc, '/')) {
                $cur = 'https://' . ($p['host'] ?? SV_HOST) . $loc;
            } else {
                $cur = 'https://' . ($p['host'] ?? SV_HOST) . '/' . $loc;
            }
            $cur = preg_replace('~^http://~i', 'https://', $cur) ?? $cur;
            $cur = preg_replace('~^(https://)(?:www\.)?svømmetider\.dk~iu', '${1}' . SV_HOST, $cur) ?? $cur;
            continue;
        }
        return [$status, $headers['content-type'] ?? '', $body];
    }
    fail(502, 'server_error', 'For mange videresendelser fra svømmetider.dk.');
}

/**
 * CA-bundle til TLS-verifikation, når PHP ikke selv har et (typisk lokal WAMP): valgfri config-nøgle 'cainfo'
 * med stien til en CA-fil (fx cacert.pem). Webhoteller har normalt PHP sat op med CA-certifikater.
 * Verifikation slås aldrig fra.
 */
function ss_sv_cainfo(): ?string
{
    $c = [];
    try {
        if (!empty(cfg()['cainfo'])) {
            $c[] = (string)cfg()['cainfo'];
        }
    } catch (Throwable) {
    }
    foreach ($c as $f) {
        if (is_file($f)) {
            return $f;
        }
    }
    return null;
}

function ss_sv_http_once_curl(string $url, int $timeout, int $maxBytes, bool $useCa = false): array
{
    $r = ss_sv_http_once_curl_inner($url, $timeout, $maxBytes, $useCa);
    if (!$useCa && $r[3] !== '' && $r[3] !== 'too_large' && ss_sv_cainfo() !== null && stripos($r[3], 'certificate') !== false) {
        return ss_sv_http_once_curl_inner($url, $timeout, $maxBytes, true);
    }
    return $r;
}

function ss_sv_http_once_curl_inner(string $url, int $timeout, int $maxBytes, bool $useCa): array
{
    $headers = [];
    $body = '';
    $tooBig = false;
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => false,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_USERAGENT => SV_UA,
        CURLOPT_CONNECTTIMEOUT => min(10, $timeout),
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_HTTPHEADER => ['Accept: text/html,application/pdf,*/*;q=0.5'],
        CURLOPT_HEADERFUNCTION => function ($c, string $line) use (&$headers): int {
            $t = trim($line);
            if (str_starts_with($t, 'HTTP/')) {
                $headers = [];
            } elseif (($i = strpos($t, ':')) !== false) {
                $headers[strtolower(trim(substr($t, 0, $i)))] = trim(substr($t, $i + 1));
            }
            return strlen($line);
        },
        CURLOPT_WRITEFUNCTION => function ($c, string $chunk) use (&$body, &$tooBig, $maxBytes): int {
            $body .= $chunk;
            if (strlen($body) > $maxBytes) {
                $tooBig = true;
                return 0;
            }
            return strlen($chunk);
        },
    ]);
    if ($useCa && ($ca = ss_sv_cainfo()) !== null) {
        curl_setopt($ch, CURLOPT_CAINFO, $ca);
    }
    $ok = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($tooBig) {
        return [$status, $headers, '', 'too_large'];
    }
    return [$status, $headers, $body, $ok === false ? ($err !== '' ? $err : 'curl') : ''];
}

function ss_sv_http_once_stream(string $url, int $timeout, int $maxBytes): array
{
    $opts = ['http' => [
        'method' => 'GET', 'timeout' => $timeout, 'follow_location' => 0, 'ignore_errors' => true,
        'header' => "User-Agent: " . SV_UA . "\r\nAccept: text/html,application/pdf,*/*;q=0.5\r\n",
    ]];
    if (!is_file((string)ini_get('openssl.cafile')) && ($ca = ss_sv_cainfo()) !== null) {
        $opts['ssl'] = ['cafile' => $ca, 'verify_peer' => true, 'verify_peer_name' => true];
    }
    $ctx = stream_context_create($opts);
    $fp = @fopen($url, 'rb', false, $ctx);
    if (!$fp) {
        return [0, [], '', 'open'];
    }
    stream_set_timeout($fp, $timeout);
    $body = '';
    while (!feof($fp)) {
        $chunk = fread($fp, 65536);
        if ($chunk === false || $chunk === '') {
            break;
        }
        $body .= $chunk;
        if (strlen($body) > $maxBytes) {
            fclose($fp);
            return [0, [], '', 'too_large'];
        }
    }
    $meta = stream_get_meta_data($fp);
    fclose($fp);
    $status = 0;
    $headers = [];
    foreach ((array)($meta['wrapper_data'] ?? []) as $line) {
        $t = trim((string)$line);
        if (str_starts_with($t, 'HTTP/')) {
            $headers = [];
            $status = (int)substr($t, 9, 3);
        } elseif (($i = strpos($t, ':')) !== false) {
            $headers[strtolower(trim(substr($t, 0, $i)))] = trim(substr($t, $i + 1));
        }
    }
    return [$status, $headers, $body, ''];
}

/* ---------------------------------------------------------------- parser */

function ss_sv_month(string $name): ?int
{
    static $map = ['jan' => 1, 'feb' => 2, 'mar' => 3, 'apr' => 4, 'maj' => 5, 'jun' => 6, 'jul' => 7, 'aug' => 8, 'sep' => 9, 'okt' => 10, 'nov' => 11, 'dec' => 12];
    $k = mb_substr(mb_strtolower(trim($name), 'UTF-8'), 0, 3, 'UTF-8');
    return $map[$k] ?? null;
}

/** "23. Oktober 2026" (eller "23. okt. 2026") → "2026-10-23". */
function ss_sv_date(string $s): ?string
{
    if (preg_match('/(\d{1,2})\.?\s*([A-Za-zÆØÅæøå]+)\.?\s+(\d{4})/u', $s, $m)) {
        $mo = ss_sv_month($m[2]);
        if ($mo !== null && checkdate($mo, (int)$m[1], (int)$m[3])) {
            return sprintf('%04d-%02d-%02d', (int)$m[3], $mo, (int)$m[1]);
        }
    }
    return null;
}

/** "21-10-2026" → "2026-10-21". */
function ss_sv_date_dmy(string $s): ?string
{
    if (preg_match('/(\d{1,2})[-.\/](\d{1,2})[-.\/](\d{4})/', $s, $m) && checkdate((int)$m[2], (int)$m[1], (int)$m[3])) {
        return sprintf('%04d-%02d-%02d', (int)$m[3], (int)$m[2], (int)$m[1]);
    }
    return null;
}

/** Tekst af en node med <br> og blok-elementer som linjeskift. */
function ss_sv_text(DOMNode $n): string
{
    $out = '';
    foreach ($n->childNodes as $c) {
        if ($c instanceof DOMText) {
            $out .= $c->nodeValue;
        } elseif ($c instanceof DOMElement) {
            $t = strtolower($c->nodeName);
            if (in_array($t, ['script', 'style', 'iframe'], true)) {
                continue;
            }
            if ($t === 'br') {
                $out .= "\n";
            } elseif (in_array($t, ['p', 'div', 'tr', 'li', 'table', 'h1', 'h2', 'h3', 'h4'], true)) {
                $out .= "\n" . ss_sv_text($c) . "\n";
            } else {
                $out .= ss_sv_text($c);
            }
        }
    }
    return $out;
}

/** Ikke-tomme, trimmede linjer. */
function ss_sv_lines(DOMNode $n): array
{
    $lines = [];
    foreach (preg_split('/\R/u', ss_sv_text($n)) ?: [] as $l) {
        $l = trim(preg_replace('/[\s\x{00A0}]+/u', ' ', $l) ?? $l);
        if ($l !== '') {
            $lines[] = $l;
        }
    }
    return $lines;
}

function ss_sv_label(array $lines, string $label): ?string
{
    foreach ($lines as $l) {
        if (preg_match('/^' . preg_quote($label, '/') . '\s*:\s*(.*)$/iu', $l, $m)) {
            return trim($m[1]) === '' ? null : trim($m[1]);
        }
    }
    return null;
}

function ss_sv_event(string $txt): ?array
{
    // "200 Fri - Herrer", "4 x 50 HM - Mix", "1.500 Fri - Herrer"
    if (!preg_match('/^\s*(?:(\d+)\s*[x×]\s*)?(\d[\d.]*)\s+(\S+)\s*-\s*(.+?)\s*$/iu', $txt, $m)) {
        return null;
    }
    $legs = $m[1] !== '' ? (int)$m[1] : 1;
    $dist = (int)str_replace('.', '', $m[2]);
    if ($dist <= 0 || $legs <= 0) {
        return null;
    }
    $strokes = ['fri' => 'Frisvømning', 'ryg' => 'Rygsvømning', 'bryst' => 'Brystsvømning', 'fly' => 'Butterfly', 'im' => 'Medley', 'hm' => 'Medley'];
    $k = mb_strtolower($m[3], 'UTF-8');
    $genders = ['herrer' => 'Herrer', 'damer' => 'Damer', 'mix' => 'Mix'];
    $g = mb_strtolower($m[4], 'UTF-8');
    return [
        'distance' => $dist * $legs,
        'legs' => $legs,
        'stroke' => $strokes[$k] ?? $m[3],
        'gender' => $genders[$g] ?? $m[4],
    ];
}

/** Filnavn fra href: kun /filer/staevner/{id}/uploads/{f}; returnerer [id, afkodet filnavn] eller null. */
function ss_sv_file_from_href(string $href): ?array
{
    if (!preg_match('~/filer/staevner/(\d+)/uploads/([^?#]+)~u', $href, $m)) {
        return null;
    }
    $f = rawurldecode($m[2]);
    if (!ss_sv_valid_filename($f)) {
        return null;
    }
    return [(int)$m[1], $f];
}

function ss_sv_valid_filename(string $f): bool
{
    return $f !== '' && strlen($f) <= 255 && !preg_match('~[/\\\\\x00-\x1f]~', $f) && !str_contains($f, '..') && !str_starts_with($f, '.');
}

function ss_sv_file_url(int $id, string $f): string
{
    return SV_SITE_URL . '/filer/staevner/' . $id . '/uploads/' . rawurlencode($f);
}

/** Parser HTML fra stævnesiden. Kaster ApiError 404 hvis der ikke findes en titel. */
function ss_sv_parse_html(string $html, int $id): array
{
    libxml_use_internal_errors(true);
    $doc = new DOMDocument();
    $doc->loadHTML('<?xml encoding="UTF-8">' . $html, LIBXML_NOWARNING | LIBXML_NOERROR);
    libxml_clear_errors();
    $xp = new DOMXPath($doc);

    $title = '';
    foreach (["//*[contains(concat(' ',normalize-space(@class),' '),' k-content__head-title ')]", '//h1', '//title'] as $q) {
        $n = $xp->query($q)->item(0);
        if ($n && trim($n->textContent) !== '') {
            $title = trim(preg_replace('/\s+/u', ' ', $n->textContent) ?? '');
            break;
        }
    }
    if ($title === '') {
        fail(404, 'not_found', 'Stævnet blev ikke fundet på svømmetider.dk');
    }

    // Portlets efter overskrift
    $portlets = [];
    foreach ($xp->query("//div[contains(concat(' ',normalize-space(@class),' '),' k-portlet ')]") as $pl) {
        $h = $xp->query("(.//h3)[1]", $pl)->item(0);
        $b = $xp->query(".//div[contains(concat(' ',normalize-space(@class),' '),' k-portlet__body ')]", $pl)->item(0);
        if ($h && $b) {
            $key = mb_strtolower(trim($h->textContent), 'UTF-8');
            if (!isset($portlets[$key])) {
                $portlets[$key] = $b;
            }
        }
    }
    $find = function (string $prefix) use ($portlets): ?DOMNode {
        foreach ($portlets as $k => $b) {
            if (str_starts_with($k, $prefix)) {
                return $b;
            }
        }
        return null;
    };

    $meet = ['name' => $title, 'startDate' => null, 'endDate' => null, 'poolLength' => null,
             'organizer' => null, 'localOrganizer' => null,
             'venue' => ['name' => null, 'address' => null, 'postcode' => null, 'city' => null]];

    if ($info = $find('information')) {
        $lines = ss_sv_lines($info);
        $meet['startDate'] = ss_sv_date((string)ss_sv_label($lines, 'Stævnestart'));
        $meet['endDate'] = ss_sv_date((string)ss_sv_label($lines, 'Stævneslut')) ?? $meet['startDate'];
        $bassin = (string)ss_sv_label($lines, 'Bassin');
        if (preg_match('/(\d{2})\s*m/iu', $bassin, $m) && in_array((int)$m[1], [25, 50], true)) {
            $meet['poolLength'] = (int)$m[1];
        } elseif (stripos($bassin, 'kortbane') !== false) {
            $meet['poolLength'] = 25;
        } elseif (stripos($bassin, 'langbane') !== false) {
            $meet['poolLength'] = 50;
        }
    }
    if ($org = $find('arrangør')) {
        // Kun de to navngivne felter; kontaktpersonblokkene (navne, e-mails, telefon) læses aldrig.
        $lines = ss_sv_lines($org);
        $meet['organizer'] = ss_sv_label($lines, 'Arrangør');
        $meet['localOrganizer'] = ss_sv_label($lines, 'Lokalarrangør');
    }
    if ($pl = $find('placering')) {
        $lines = ss_sv_lines($pl);
        $v = &$meet['venue'];
        if ($lines) {
            $v['name'] = $lines[0];
            $pc = null;
            foreach ($lines as $i => $l) {
                if ($i > 0 && preg_match('/^(\d{4})\s+(.+)$/u', $l, $m)) {
                    $pc = $i;
                    $v['postcode'] = $m[1];
                    $v['city'] = $m[2];
                    break;
                }
            }
            $addr = array_slice($lines, 1, $pc === null ? null : $pc - 1);
            $addr = array_values(array_filter($addr, fn($l) => mb_strtolower($l, 'UTF-8') !== 'danmark'));
            $v['address'] = $addr ? implode(', ', $addr) : null;
        }
        unset($v);
    }

    if ($meet['startDate'] === null) {
        // Ukendt id giver en tom skabelon (HTTP 200) uden datoer
        fail(404, 'not_found', 'Stævnet blev ikke fundet på svømmetider.dk');
    }

    // Filer
    $files = [];
    if ($fl = $find('filer')) {
        foreach ($xp->query('.//tr', $fl) as $tr) {
            $tds = $xp->query('./td', $tr);
            if ($tds->length < 2) {
                continue;
            }
            $a = $xp->query('.//a[@href]', $tds->item(1))->item(0);
            if (!$a) {
                continue;
            }
            $ff = ss_sv_file_from_href((string)$a->getAttribute('href'));
            if (!$ff || $ff[0] !== $id) {
                continue;
            }
            $name = trim($a->textContent);
            $base = preg_replace('/\.[A-Za-z0-9]{1,5}$/', '', $ff[1]) ?? $ff[1];
            $files[] = [
                'type' => trim($tds->item(0)->textContent),
                'name' => $name !== '' ? preg_replace('/\s+/u', ' ', $name) : $base, // "Filnavn" som vist i Filer-tabellen
                'url' => ss_sv_file_url($id, $ff[1]),
                'date' => $tds->length > 2 ? ss_sv_date_dmy($tds->item(2)->textContent) : null,
            ];
        }
    }

    // Resultater → dage og løb
    $days = [];
    if ($rs = $find('resultater')) {
        $cur = null;
        foreach ($xp->query('.//tr', $rs) as $tr) {
            $tds = $xp->query('./td|./th', $tr);
            if ($tds->length === 0) {
                continue;
            }
            $first = trim(preg_replace('/\s+/u', ' ', $tds->item(0)->textContent) ?? '');
            if ($tds->length === 1 || $tds->item(0)->hasAttribute('colspan')) {
                $date = ss_sv_date($first);
                if ($date !== null || str_contains($first, ':')) {
                    $label = '';
                    if (preg_match('/:\s*(.+)$/u', $first, $m)) {
                        $label = trim($m[1]);
                    }
                    $days[] = ['date' => $date, 'label' => $label, 'events' => []];
                    $cur = count($days) - 1;
                }
                continue;
            }
            if ($tds->length < 2 || !preg_match('/^\d+$/', $first)) {
                continue;
            }
            $ev = ss_sv_event(trim($tds->item(1)->textContent));
            if (!$ev) {
                continue;
            }
            if ($cur === null) {
                $days[] = ['date' => null, 'label' => '', 'events' => []];
                $cur = 0;
            }
            $days[$cur]['events'][] = array_merge(['number' => (int)$first], $ev, [
                'round' => $tds->length > 2 ? trim($tds->item(2)->textContent) : '',
            ]);
        }
    }

    return [
        'source' => ['site' => 'svommetider', 'id' => $id, 'url' => 'https://svømmetider.dk/staevne/?' . $id],
        'meet' => $meet,
        'days' => $days,
        'files' => $files,
    ];
}

/** Hent + parse (10 minutters filcache i var/cache/). */
function ss_sv_import(int $id): array
{
    $dir = var_dir() . '/cache';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $cf = $dir . '/sv_' . $id . '.json';
    if (is_file($cf) && time() - (int)filemtime($cf) < SV_CACHE_SECONDS) {
        $c = json_decode((string)@file_get_contents($cf), true);
        if (is_array($c) && isset($c['meet'])) {
            return $c;
        }
    }
    [$status, , $html] = ss_sv_http_get(SV_SITE_URL . '/staevne/?' . $id, 15, SV_MAX_PAGE);
    if ($status === 404 || $status === 410) {
        fail(404, 'not_found', 'Stævnet blev ikke fundet på svømmetider.dk');
    }
    if ($status !== 200) {
        fail(502, 'server_error', 'Svømmetider.dk svarede med fejl (' . $status . '). Prøv igen om lidt.');
    }
    $res = ss_sv_parse_html($html, $id);
    if (is_dir($dir)) {
        $tmp = $cf . '.' . bin2hex(random_bytes(4)) . '.tmp';
        if (@file_put_contents($tmp, ss_json($res)) !== false) {
            @rename($tmp, $cf);
            @unlink($tmp);
        }
    }
    return $res;
}

/* ---------------------------------------------------------------- handlers */

function h_import_svommetider(): never
{
    require_user();
    $b = read_body();
    $url = is_string($b->url ?? null) ? trim($b->url) : '';
    $id = ss_sv_parse_id($url);
    if ($id === null) {
        fail(400, 'bad_request', 'Linket skal være til et stævne på svømmetider.dk');
    }
    send_json(ss_sv_import($id));
}

function h_import_svommetider_file(): never
{
    require_user();
    $idRaw = (string)($_GET['id'] ?? '');
    $f = (string)($_GET['f'] ?? '');
    if (!preg_match('/^\d{1,9}$/', $idRaw) || !ss_sv_valid_filename($f)) {
        fail(400, 'bad_request', 'Ugyldigt fil-link.');
    }
    $id = (int)$idRaw;
    [$status, $ctype, $body] = ss_sv_http_get(ss_sv_file_url($id, $f), 20, SV_MAX_FILE);
    if ($status === 404 || $status === 410) {
        fail(404, 'not_found', 'Filen blev ikke fundet på svømmetider.dk.');
    }
    if ($status !== 200) {
        fail(502, 'server_error', 'Svømmetider.dk svarede med fejl (' . $status . ').');
    }
    $mime = strtolower(trim(explode(';', $ctype)[0]));
    if ($mime !== 'application/pdf') {
        fail(415, 'bad_request', 'Filen er ikke en PDF.');
    }
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    http_response_code(200);
    header('Content-Type: application/pdf');
    header('Content-Length: ' . strlen($body));
    header('Cache-Control: private, max-age=600');
    header('X-Content-Type-Options: nosniff');
    echo $body;
    exit;
}
