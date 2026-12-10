<?php
declare(strict_types=1);

/**
 * Laver PNG-udgaver af staevnestatistik/icon.svg (samme motiv: blå flade, stiplede banetove, tre søjler).
 * Bruges af beskeder/iOS (apple-touch-icon), browsere uden SVG-favicon og manifestet.
 *   php tools/make_icons.php
 */

$out = dirname(__DIR__) . '/staevnestatistik/';
$sizes = ['apple-touch-icon.png' => [180, false], 'icon-192.png' => [192, true], 'icon-512.png' => [512, true], 'favicon-32.png' => [32, true]];

foreach ($sizes as $file => [$px, $rounded]) {
    $ss = 4;                          // tegn i 4x og skalér ned for bløde kanter
    $S = $px * $ss;
    $k = $S / 512;
    $im = imagecreatetruecolor($S, $S);
    imagesavealpha($im, true);
    imagealphablending($im, false);
    imagefill($im, 0, 0, imagecolorallocatealpha($im, 0, 0, 0, 127));
    imagealphablending($im, true);
    $blue = imagecolorallocate($im, 0x0a, 0x5a, 0x91);
    $white = imagecolorallocate($im, 255, 255, 255);
    $dot = imagecolorallocatealpha($im, 255, 255, 255, (int)round(127 * 0.45));

    // Baggrund: afrundet hjørne (rx 96) eller fuld flade (iOS afrunder selv apple-touch-icon)
    $rect = function (float $x, float $y, float $w, float $h, float $r, int $c) use ($im, $k): void {
        [$x, $y, $w, $h, $r] = [$x * $k, $y * $k, $w * $k, $h * $k, $r * $k];
        imagefilledrectangle($im, (int)($x + $r), (int)$y, (int)($x + $w - $r), (int)($y + $h), $c);
        imagefilledrectangle($im, (int)$x, (int)($y + $r), (int)($x + $w), (int)($y + $h - $r), $c);
        foreach ([[$x + $r, $y + $r], [$x + $w - $r, $y + $r], [$x + $r, $y + $h - $r], [$x + $w - $r, $y + $h - $r]] as [$cx, $cy]) {
            imagefilledellipse($im, (int)$cx, (int)$cy, (int)(2 * $r), (int)(2 * $r), $c);
        }
    };
    if ($rounded) {
        $rect(0, 0, 512, 512, 96, $blue);
    } else {
        imagefilledrectangle($im, 0, 0, $S, $S, $blue);
    }
    // Banetove: prikker hver 32. enhed fra x=64 til 448 på fire linjer
    if ($px >= 64) {
        foreach ([150, 232, 314, 396] as $y) {
            for ($x = 64; $x <= 448; $x += 32) {
                imagefilledellipse($im, (int)($x * $k), (int)($y * $k), (int)(14 * $k), (int)(14 * $k), $dot);
            }
        }
    }
    // Søjler
    $rect(112, 268, 64, 120, 12, $white);
    $rect(224, 196, 64, 192, 12, $white);
    $rect(336, 116, 64, 272, 12, $white);

    $dst = imagecreatetruecolor($px, $px);
    imagesavealpha($dst, true);
    imagealphablending($dst, false);
    imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127));
    imagecopyresampled($dst, $im, 0, 0, 0, 0, $px, $px, $S, $S);
    imagepng($dst, $out . $file, 9);
    echo $file, ' ', filesize($out . $file), " bytes\n";
}
