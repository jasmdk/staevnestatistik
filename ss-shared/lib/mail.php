<?php
declare(strict_types=1);

require_once __DIR__ . '/http.php';

function mail_clean(string $s): string
{
    return trim(str_replace(["\r", "\n", "\0"], ' ', $s));
}

function mail_encode_header(string $s): string
{
    return preg_match('/^[\x20-\x7e]*$/', $s) ? $s : '=?UTF-8?B?' . base64_encode($s) . '?=';
}

/** Send en tekst-mail. Returnerer true ved succes; kaster ApiError(500) ved fejl. */
function send_mail(string $to, string $subject, string $body): bool
{
    $m = cfg()['mail'] ?? [];
    $mode = (string)($m['mode'] ?? 'log');
    $from = mail_clean((string)($m['from'] ?? 'noreply@example.dk'));
    // Afsendernavn: appens navn, medmindre config sætter et andet end standardnavnet.
    $fromName = (string)($m['from_name'] ?? '');
    $fromName = mail_clean($fromName === '' || $fromName === 'Stævnestatistik' ? app_name() : $fromName);
    $to = mail_clean($to);
    $subject = mail_clean($subject);

    if ($mode === 'log') {
        $line = "=== " . gmdate('c') . " ===\nTo: $to\nFrom: $fromName <$from>\nSubject: $subject\n\n$body\n\n";
        @file_put_contents(var_dir() . '/mail.log', $line, FILE_APPEND | LOCK_EX);
        return true;
    }

    $headers = [
        'Date: ' . gmdate('r'),
        'From: ' . mail_encode_header($fromName) . ' <' . $from . '>',
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: base64',
    ];
    $encBody = chunk_split(base64_encode(str_replace(["\r\n", "\r"], "\n", $body)), 76, "\r\n");

    if ($mode === 'mail') {
        $ok = @mail($to, mail_encode_header($subject), $encBody, implode("\r\n", $headers), '-f' . $from);
        if (!$ok) {
            fail(500, 'server_error', 'Mailen kunne ikke sendes.');
        }
        return true;
    }

    if ($mode === 'smtp') {
        try {
            smtp_send($m['smtp'] ?? [], $from, $to, array_merge(
                $headers,
                ['To: ' . $to, 'Subject: ' . mail_encode_header($subject)]
            ), $encBody);
        } catch (RuntimeException $e) {
            error_log(app_name() . ' SMTP: ' . $e->getMessage());
            fail(500, 'server_error', 'Mailen kunne ikke sendes.' . (cfg_dev() ? ' (' . $e->getMessage() . ')' : ''));
        }
        return true;
    }
    fail(500, 'server_error', 'Ukendt mail.mode i config.php.');
}

/** Læs et (evt. flerlinjet) SMTP-svar; returnerer [kode, tekst]. */
function smtp_read($fp): array
{
    $text = '';
    while (($line = fgets($fp, 1024)) !== false) {
        $text .= $line;
        if (strlen($line) < 4 || $line[3] !== '-') {
            return [(int)substr($line, 0, 3), $text];
        }
    }
    throw new RuntimeException('SMTP: forbindelsen blev afbrudt');
}

function smtp_cmd($fp, ?string $cmd, array $expect): string
{
    if ($cmd !== null) {
        if (fwrite($fp, $cmd . "\r\n") === false) {
            throw new RuntimeException('SMTP: kunne ikke skrive');
        }
    }
    [$code, $text] = smtp_read($fp);
    if (!in_array($code, $expect, true)) {
        $shown = ($cmd !== null && stripos($cmd, 'AUTH') !== 0 && !preg_match('/^[A-Za-z0-9+\/=]+$/', $cmd)) ? $cmd : '(skjult)';
        throw new RuntimeException("SMTP: uventet svar $code på $shown: " . trim($text));
    }
    return $text;
}

function smtp_send(array $s, string $from, string $to, array $headers, string $encodedBody): void
{
    $host = (string)($s['host'] ?? '');
    $port = (int)($s['port'] ?? 587);
    $secure = strtolower((string)($s['secure'] ?? 'tls'));
    if ($host === '') {
        throw new RuntimeException('SMTP: host mangler i config');
    }
    $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'SNI_enabled' => true, 'peer_name' => $host]]);
    $fp = @stream_socket_client(($secure === 'ssl' ? 'ssl://' : 'tcp://') . $host . ':' . $port, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
    if (!$fp) {
        throw new RuntimeException("SMTP: kan ikke forbinde ($errstr)");
    }
    stream_set_timeout($fp, 20);
    try {
        smtp_cmd($fp, null, [220]);
        $me = preg_replace('/[^A-Za-z0-9.\-]/', '', (string)($_SERVER['SERVER_NAME'] ?? 'localhost')) ?: 'localhost';
        smtp_cmd($fp, "EHLO $me", [250]);
        if ($secure === 'tls') {
            smtp_cmd($fp, 'STARTTLS', [220]);
            if (!@stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
                throw new RuntimeException('SMTP: STARTTLS mislykkedes');
            }
            smtp_cmd($fp, "EHLO $me", [250]);
        }
        $user = (string)($s['user'] ?? '');
        if ($user !== '') {
            smtp_cmd($fp, 'AUTH LOGIN', [334]);
            smtp_cmd($fp, base64_encode($user), [334]);
            smtp_cmd($fp, base64_encode((string)($s['pass'] ?? '')), [235]);
        }
        smtp_cmd($fp, 'MAIL FROM:<' . $from . '>', [250]);
        smtp_cmd($fp, 'RCPT TO:<' . $to . '>', [250, 251]);
        smtp_cmd($fp, 'DATA', [354]);
        $msg = implode("\r\n", $headers) . "\r\n\r\n" . $encodedBody;
        $msg = preg_replace('/^\./m', '..', $msg);
        fwrite($fp, rtrim((string)$msg, "\r\n") . "\r\n.\r\n");
        smtp_cmd($fp, null, [250]);
        @fwrite($fp, "QUIT\r\n");
    } finally {
        @fclose($fp);
    }
}

/** $lang: 'da' | 'en' | null (null = forespørgslens sprog). */
function mail_login_code(string $email, string $code, ?string $lang = null): void
{
    $app = app_name();
    if (($lang ?? req_lang()) === 'en') {
        send_mail($email, "Your login code for $app",
            "Hello\n\nYour login code for $app is:\n\n    $code\n\nThe code expires in 15 minutes.\n\n"
            . "If you did not request a code, you can safely ignore this email.\n\n" . app_url() . "\n");
        return;
    }
    send_mail($email, "Din login-kode til $app",
        "Hej\n\nDin login-kode til $app er:\n\n    $code\n\nKoden udløber om 15 minutter.\n\n"
        . "Har du ikke bedt om en kode, kan du bare se bort fra denne mail.\n\n" . app_url() . "\n");
}

/** $lang: modtagerens sprog ('da' | 'en'); null = forespørgslens sprog (fx hvis modtageren ikke har en bruger endnu). */
function mail_invitation(string $email, string $inviterName, string $meetName, bool $existingUser, ?string $lang = null): void
{
    $en = ($lang ?? req_lang()) === 'en';
    $who = $inviterName !== '' ? $inviterName : ($en ? 'A user' : 'En bruger');
    $meet = $meetName !== '' ? $meetName : ($en ? 'a meet' : 'et stævne');
    $url = app_url();
    $app = app_name();
    if ($en) {
        if ($existingUser) {
            $txt = "Hello\n\n$who has given you access to the meet \"$meet\" in $app.\n\nLog in here to open it:\n$url\n";
        } else {
            $txt = "Hello\n\n$who has invited you to the meet \"$meet\" in $app.\n\n"
                . "Open the app and log in with this email address ($email) – you will then get access to the meet automatically:\n$url\n\n"
                . "You will receive a one-time code by email when you log in.\n";
        }
        send_mail($email, "$who has given you access to \"$meet\" in $app", $txt);
        return;
    }
    if ($existingUser) {
        $txt = "Hej\n\n$who har givet dig adgang til stævnet \"$meet\" i $app.\n\nLog ind her for at åbne det:\n$url\n";
    } else {
        $txt = "Hej\n\n$who har inviteret dig til stævnet \"$meet\" i $app.\n\n"
            . "Åbn appen og log ind med denne e-mailadresse ($email) – så får du automatisk adgang til stævnet:\n$url\n\n"
            . "Du får tilsendt en engangskode på mail, når du logger ind.\n";
    }
    send_mail($email, "$who har givet dig adgang til \"$meet\" i $app", $txt);
}