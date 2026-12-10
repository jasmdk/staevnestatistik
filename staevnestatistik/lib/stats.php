<?php
declare(strict_types=1);

/** Regelgruppe for en DQ-kode ("Uden kode" hvis ukendt). */
function dq_group(string $code, ?array $map = null): string
{
    static $default = null;
    if ($map === null) {
        $default ??= require __DIR__ . '/dqcodes.php';
        $map = $default;
    }
    return $map[$code] ?? 'Uden kode';
}

/**
 * Beregn statistik (som prototypens calcStats). Ren funktion uden DB.
 *
 * @param array $records      afkodede registreringer (assoc-arrays); slettede (deleted=true) ignoreres
 * @param array $eventGender  event-id => 'Damer'|'Herrer'|'Mix'
 * @param array|null $sessionIds  kun registreringer med sessionId i listen (null = alle)
 * @param array|null $dqMap   kode => gruppe (null = lib/dqcodes.php)
 * @return array med gender/byCode/byGroup som almindelige arrays (brug stats_json() til output)
 */
function calc_stats(array $records, array $eventGender, ?array $sessionIds = null, ?array $dqMap = null, ?array $sessionDocs = null): array
{
    $st = ['DSQ' => 0, 'DNS' => 0, 'BACKUP' => 0, 'OVER03' => 0, 'SPOTON' => 0, 'UNDER01' => 0, 'NOBACKUP' => 0, 'backupPlade' => 0, 'backupAndet' => 0,
        'gender' => ['Damer' => 0, 'Herrer' => 0, 'Mix' => 0], 'byCode' => [], 'byGroup' => [],
        'entInd' => 0, 'entRelay' => 0, 'dnsInd' => 0, 'dnsRelay' => 0, 'dsqInd' => 0, 'dsqRelay' => 0];
    $types = ['DSQ', 'DNS', 'BACKUP', 'OVER03', 'SPOTON', 'UNDER01', 'NOBACKUP'];
    $relay = [];
    foreach (($sessionDocs ?? []) as $sid => $s) {
        $inScope = $sessionIds === null || in_array((string)$sid, $sessionIds, true);
        foreach ((is_array($s) ? ($s['events'] ?? []) : []) as $e) {
            if (!is_array($e)) {
                continue;
            }
            $isRelay = !empty($e['relay']) && (int)($e['legs'] ?? 1) > 1;
            $relay[(string)($e['id'] ?? '')] = $isRelay;
            if (!$inScope) {
                continue;
            }
            // Starter på startlisten: én pr. besat bane og heat (holdkap: ét pr. hold)
            $seen = [];
            foreach (($e['entries'] ?? []) as $x) {
                if (is_array($x)) {
                    $h = $x['heat'] ?? $x[0] ?? null;
                    $l = $x['lane'] ?? $x[1] ?? null;
                    if (is_scalar($h) && is_scalar($l)) {
                        $seen[$h . ':' . $l] = true;
                    }
                }
            }
            $st[$isRelay ? 'entRelay' : 'entInd'] += count($seen);
        }
    }
    foreach ($records as $r) {
        if (!is_array($r) || !empty($r['deleted'])) {
            continue;
        }
        if ($sessionIds !== null && !in_array($r['sessionId'] ?? null, $sessionIds, true)) {
            continue;
        }
        $type = $r['type'] ?? null;
        if (!is_string($type) || !in_array($type, $types, true)) {
            continue;
        }
        $st[$type]++;
        if ($type === 'DNS' || $type === 'DSQ') {
            $st[strtolower($type) . (!empty($relay[(string)($r['eventId'] ?? '')]) ? 'Relay' : 'Ind')]++;
        }
        if ($type === 'BACKUP') {
            if (($r['reason'] ?? '') === 'Manglende pladetid') {
                $st['backupPlade']++;
            } else {
                $st['backupAndet']++;
            }
        }
        if ($type === 'DSQ') {
            $g = $eventGender[$r['eventId'] ?? ''] ?? 'Mix';
            if (!isset($st['gender'][$g])) {
                $g = 'Mix';
            }
            $st['gender'][$g]++;
            $code = isset($r['code']) && is_scalar($r['code']) && (string)$r['code'] !== '' ? mb_substr((string)$r['code'], 0, 32) : '(uden kode)';
            $grp = dq_group($code, $dqMap);
            foreach ([['byCode', $code], ['byGroup', $grp]] as [$k, $key]) {
                $key = (string)$key;
                if (!isset($st[$k][$key])) {
                    $st[$k][$key] = ['Damer' => 0, 'Herrer' => 0, 'Mix' => 0, 'total' => 0];
                }
                $st[$k][$key][$g]++;
                $st[$k][$key]['total']++;
            }
        }
    }
    return $st;
}

/** Gør byCode/byGroup/gender til objekter, så tomme maps serialiseres som {} (ikke []). */
function stats_json(array $st): array
{
    $st['gender'] = (object)$st['gender'];
    $st['byCode'] = (object)$st['byCode'];
    $st['byGroup'] = (object)$st['byGroup'];
    return $st;
}

/** event-id => køn ud fra pakkede afsnit (assoc-arrays). */
function event_genders(array $sessionDocs): array
{
    $m = [];
    foreach ($sessionDocs as $s) {
        foreach (($s['events'] ?? []) as $e) {
            if (is_array($e) && isset($e['id'])) {
                $m[(string)$e['id']] = (string)($e['gender'] ?? 'Mix');
            }
        }
    }
    return $m;
}

/**
 * Slå et offentligt stævne op på token. Null hvis token er ugyldigt, ukendt, slettet eller arkiveret.
 * Returnerer kun aggregater (ingen navne): ['meet' => [...], 'sessions' => [...], 'total' => stats].
 * meet indeholder også startDate/endDate (bruges af link-forhåndsvisningen, ikke af public/{token}).
 */
function public_meet_data(string $token): ?array
{
    require_once dirname(__DIR__, 2) . '/ss-shared/lib/db.php';
    if (!preg_match('/^[a-f0-9]{32}$/', $token)) {
        return null;
    }
    $m = q_row('SELECT id, meta FROM {p}meets WHERE public_token = ? AND deleted_at IS NULL AND archived_at IS NULL', [$token]);
    if (!$m) {
        return null;
    }
    $meta = json_decode((string)$m['meta'], true) ?: [];
    $rows = q_all('SELECT id, data FROM {p}sessions WHERE meet_id = ?', [$m['id']]);
    $docs = [];
    foreach ($rows as $r) {
        $d = json_decode((string)$r['data'], true);
        if (is_array($d)) {
            $docs[(string)$r['id']] = $d;
        }
    }
    $recs = [];
    foreach (q_all('SELECT data FROM {p}records WHERE meet_id = ?', [$m['id']]) as $r) {
        $d = json_decode((string)$r['data'], true);
        if (is_array($d)) {
            $recs[] = $d;
        }
    }
    $order = is_array($meta['sessionOrder'] ?? null) ? array_map('strval', $meta['sessionOrder']) : [];
    $ids = array_values(array_unique(array_merge(array_values(array_filter($order, fn($i) => isset($docs[$i]))), array_keys($docs))));
    $gender = event_genders($docs);
    $sessions = [];
    foreach ($ids as $id) {
        $d = $docs[$id];
        $sessions[] = [
            'id' => (string)$id,
            'name' => (string)($d['name'] ?? ''),
            'date' => $d['date'] ?? null,
            'stats' => stats_json(calc_stats($recs, $gender, [(string)$id], null, $docs)),
        ];
    }
    return [
        'meet' => [
            'name' => (string)($meta['name'] ?? ''),
            'venue' => $meta['venue'] ?? null,
            'poolLength' => $meta['poolLength'] ?? null,
            'electronicTiming' => (bool)($meta['electronicTiming'] ?? false),
            'startDate' => $meta['startDate'] ?? null,
            'endDate' => $meta['endDate'] ?? null,
        ],
        'sessions' => $sessions,
        'total' => stats_json(calc_stats($recs, $gender, null, null, $docs)),
    ];
}

/** GET public/{token} */
function h_public(string $token): never
{
    $d = public_meet_data($token);
    if ($d === null) {
        fail(404, 'not_found', 'Linket findes ikke eller er slået fra.');
    }
    unset($d['meet']['startDate'], $d['meet']['endDate']);
    $d['generatedAt'] = gmdate('c');
    send_json($d);
}
