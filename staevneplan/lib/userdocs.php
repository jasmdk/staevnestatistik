<?php
declare(strict_types=1);

/**
 * Stævneplan: brugerens egne dokumenter pr. stævne (tabellen user_docs).
 * Dokumentmodel: data = {"fields": {"<navn>": {"v": <værdi>, "t": <klient-ms>}}}.
 * Serveren fletter felt for felt: det felt med størst t vinder (ved lighed vinder det indkomne).
 * Sletning = feltet "_deleted" med v:true (og et t); stævnets dokument bliver stående som gravsten.
 */

const UD_KINDS = ['fc', 'fs', 'prefs', 'rp', 'sn'];
const UD_MAX_DATA = 65536;     // maks. størrelse på ét dokuments JSON
const UD_MAX_FIELDS = 200;
const UD_MAX_DOCS = 2000;      // pr. bruger pr. stævne
const UD_ID_RE = '/^[A-Za-z0-9:_.\-]{1,120}\z/';
const UD_FIELD_RE = '/^[A-Za-z0-9_.\-]{1,64}\z/';

// ---------- Rene funktioner (ingen database) ----------

function ud_valid_id(string $id): bool
{
    return preg_match(UD_ID_RE, $id) === 1;
}

/** Slags = tekst før første ':' (eller hele id'et uden kolon). Null hvis id eller slags er ugyldigt. */
function ud_kind(string $id): ?string
{
    if (!ud_valid_id($id)) {
        return null;
    }
    $pos = strpos($id, ':');
    $kind = $pos === false ? $id : substr($id, 0, $pos);
    return in_array($kind, UD_KINDS, true) ? $kind : null;
}

/**
 * Valider og normalisér indkomne felter (objekt/array navn => {v,t}) til [navn => ['v'=>..., 't'=>int]].
 * Kaster InvalidArgumentException ved ugyldigt format.
 */
function ud_parse_fields(mixed $fields): array
{
    if (is_array($fields) && $fields !== [] && array_is_list($fields)) {
        throw new InvalidArgumentException('fields skal være et objekt.');
    }
    if (is_object($fields)) {
        $fields = get_object_vars($fields);
    }
    if (!is_array($fields)) {
        throw new InvalidArgumentException('fields skal være et objekt.');
    }
    if (count($fields) > UD_MAX_FIELDS) {
        throw new InvalidArgumentException('For mange felter.');
    }
    $out = [];
    foreach ($fields as $name => $f) {
        $name = (string)$name;
        if (preg_match(UD_FIELD_RE, $name) !== 1) {
            throw new InvalidArgumentException('Ugyldigt feltnavn.');
        }
        $arr = is_object($f) ? get_object_vars($f) : $f;
        if (!is_array($arr) || !array_key_exists('t', $arr) || (!is_int($arr['t']) && !is_float($arr['t'])) || $arr['t'] < 0 || $arr['t'] > 9.0e15) {
            throw new InvalidArgumentException('Feltet "' . $name . '" mangler et gyldigt t (ms).');
        }
        $out[$name] = ['v' => $arr['v'] ?? null, 't' => (int)$arr['t']];
    }
    return $out;
}

/** Flet felter: pr. felt vinder største t; ved lighed vinder det indkomne. Rent og uden bivirkninger. */
function ud_merge(array $existing, array $incoming): array
{
    $out = $existing;
    foreach ($incoming as $name => $f) {
        if (!isset($out[$name]) || $f['t'] >= $out[$name]['t']) {
            $out[$name] = $f;
        }
    }
    return $out;
}

function ud_is_deleted(array $fields): bool
{
    return isset($fields['_deleted']) && $fields['_deleted']['v'] === true;
}

function ud_max_t(array $fields): int
{
    $m = 0;
    foreach ($fields as $f) {
        $m = max($m, $f['t']);
    }
    return $m;
}

/** Hent felter fra gemt JSON. */
function ud_decode(string $json): array
{
    $d = json_decode($json, false, 64);
    try {
        return is_object($d) && isset($d->fields) ? ud_parse_fields($d->fields) : [];
    } catch (InvalidArgumentException) {
        return [];
    }
}

function ud_encode(array $fields): string
{
    return ss_json(['fields' => (object)$fields]);
}

/**
 * Tolk PUT-body: {fields:{...}} eller {deleted:bool, t:ms} (kan kombineres). Returnerer indkomne felter.
 * Kaster InvalidArgumentException ved ugyldigt format.
 */
function ud_body_fields(object $b): array
{
    $in = [];
    if (isset($b->fields)) {
        $in = ud_parse_fields($b->fields);
    }
    if (property_exists($b, 'deleted')) {
        if (!is_bool($b->deleted) || !isset($b->t) || (!is_int($b->t) && !is_float($b->t))) {
            throw new InvalidArgumentException('deleted kræver en boolsk værdi og t (ms).');
        }
        $in = array_merge($in, ud_parse_fields((object)['_deleted' => (object)['v' => $b->deleted, 't' => $b->t]]));
    }
    if ($in === []) {
        throw new InvalidArgumentException('fields eller deleted mangler.');
    }
    return $in;
}

// ---------- Handlers ----------

function ud_doc_out(string $id, string $kind, array $fields, int $updatedAt, int $seq): array
{
    return ['id' => $id, 'kind' => $kind, 'fields' => (object)$fields, 'deleted' => ud_is_deleted($fields), 'updatedAt' => $updatedAt, 'seq' => $seq];
}

function ud_row_out(array $r): array
{
    return ud_doc_out((string)$r['id'], (string)$r['kind'], ud_decode((string)$r['data']), (int)$r['updated_at'], (int)$r['server_seq']);
}

function ud_doc_id(string $id): string
{
    if (!ud_valid_id($id)) {
        fail(400, 'bad_request', 'Ugyldigt dokument-id.');
    }
    if (ud_kind($id) === null) {
        fail(400, 'bad_request', 'Ukendt dokumenttype (tilladt: ' . implode(', ', UD_KINDS) . ').');
    }
    return $id;
}

/** GET meets/{mid}/mine → alle mine levende dokumenter i stævnet + højeste seq. */
function h_mine_get(string $mid): never
{
    $u = require_user();
    meet_for($mid, $u);
    $rows = q_all('SELECT id, kind, data, updated_at, server_seq, deleted FROM {p}user_docs WHERE meet_id = ? AND user_id = ? ORDER BY server_seq', [$mid, $u['id']]);
    $docs = [];
    $seq = 0;
    foreach ($rows as $r) {
        $seq = max($seq, (int)$r['server_seq']);
        if (!(int)$r['deleted']) {
            $docs[] = ud_row_out($r);
        }
    }
    send_json(['docs' => $docs, 'seq' => $seq]);
}

/** GET meets/{mid}/mine/changes?since= → dokumenter (også gravsten) med seq > since. */
function h_mine_changes(string $mid): never
{
    $u = require_user();
    meet_for($mid, $u);
    $since = max(0, (int)($_GET['since'] ?? 0));
    $docs = [];
    $seq = $since;
    foreach (q_all('SELECT id, kind, data, updated_at, server_seq, deleted FROM {p}user_docs WHERE meet_id = ? AND user_id = ? AND server_seq > ? ORDER BY server_seq LIMIT 5000', [$mid, $u['id'], $since]) as $r) {
        $docs[] = ud_row_out($r);
        $seq = max($seq, (int)$r['server_seq']);
    }
    send_json(['docs' => $docs, 'seq' => $seq]);
}

/** PUT meets/{mid}/mine/{docId} body {fields} eller {deleted:true, t} → {doc, seq} (det flettede dokument). */
function h_mine_put(string $mid, string $docId): never
{
    $u = require_user();
    meet_for($mid, $u);
    $docId = ud_doc_id($docId);
    $kind = (string)ud_kind($docId);
    try {
        $in = ud_body_fields(read_body());
    } catch (InvalidArgumentException $e) {
        fail(400, 'bad_request', $e->getMessage());
    }
    $uid = (int)$u['id'];
    [$fields, $seq] = tx(function () use ($mid, $uid, $docId, $kind, $in) {
        $row = q_row('SELECT data, server_seq FROM {p}user_docs WHERE meet_id = ? AND user_id = ? AND id = ? FOR UPDATE', [$mid, $uid, $docId]);
        $old = $row ? ud_decode((string)$row['data']) : [];
        $merged = ud_merge($old, $in);
        if ($row && ud_encode($merged) === ud_encode($old)) {
            return [$old, (int)$row['server_seq']]; // intet nyt (alle indkomne felter var ældre)
        }
        $json = ud_encode($merged);
        if (strlen($json) > UD_MAX_DATA) {
            fail(413, 'too_large', 'Dokumentet er for stort.');
        }
        if (!$row && (int)q_val('SELECT COUNT(*) FROM {p}user_docs WHERE meet_id = ? AND user_id = ?', [$mid, $uid]) >= UD_MAX_DOCS) {
            fail(413, 'too_large', 'For mange dokumenter i stævnet.');
        }
        // Seq-rækken låses først efter dokumentet og holdes til commit, så seq-rækkefølge = commit-rækkefølge.
        $n = next_seq();
        q('INSERT INTO {p}user_docs (meet_id, user_id, id, kind, data, updated_at, server_seq, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = VALUES(updated_at), server_seq = VALUES(server_seq), deleted = VALUES(deleted)',
            [$mid, $uid, $docId, $kind, $json, ud_max_t($merged), $n, ud_is_deleted($merged) ? 1 : 0]);
        return [$merged, $n];
    });
    send_json(['doc' => ud_doc_out($docId, $kind, $fields, ud_max_t($fields), $seq), 'seq' => $seq]);
}

/**
 * GET meets/{mid}/plans → løbsplaner ('rp:') og svømmernoter ('sn:') fra ANDRE brugere med adgang til stævnet, hvis prefs-dokument
 * har sharePlans = true. Skrivebeskyttet; inkluderer ejerens visningsnavn (ikke e-mail).
 */
function h_plans_get(string $mid): never
{
    $u = require_user();
    meet_for($mid, $u);
    $rows = q_all('SELECT d.user_id, d.id, d.kind, d.data, d.updated_at, d.deleted, usr.name
        FROM {p}user_docs d JOIN {p}users usr ON usr.id = d.user_id
        WHERE d.meet_id = ? AND d.user_id <> ? AND d.kind IN (\'prefs\', \'rp\', \'sn\')
          AND d.user_id IN (SELECT owner_id FROM {p}meets WHERE id = ? UNION SELECT user_id FROM {p}meet_access WHERE meet_id = ? AND user_id IS NOT NULL)
        ORDER BY d.user_id, d.id', [$mid, $u['id'], $mid, $mid]);
    $sharing = [];
    foreach ($rows as $r) {
        if ($r['kind'] === 'prefs' && !(int)$r['deleted']) {
            $f = ud_decode((string)$r['data']);
            if (isset($f['sharePlans']) && $f['sharePlans']['v'] === true) {
                $sharing[(int)$r['user_id']] = true;
            }
        }
    }
    $plans = [];
    foreach ($rows as $r) {
        if (!in_array($r['kind'], ['rp', 'sn'], true) || (int)$r['deleted'] || !isset($sharing[(int)$r['user_id']])) {
            continue;
        }
        $f = ud_decode((string)$r['data']);
        if (ud_is_deleted($f)) {
            continue;
        }
        $plans[] = [
            'id' => (string)$r['id'],
            'userId' => (int)$r['user_id'],
            'ownerName' => (string)$r['name'],
            'fields' => (object)$f,
            'updatedAt' => (int)$r['updated_at'],
        ];
    }
    send_json(['plans' => $plans]);
}
