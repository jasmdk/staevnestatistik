<?php
declare(strict_types=1);

/**
 * Laver PNG-udgaver af staevneplan/icon.svg (blågrøn flade, stopur med orange viser).
 * Bruges af beskeder/iOS (apple-touch-icon), browsere uden SVG-favicon og manifestet.
 *   php tools/make_plan_icons.php
 */

$out = dirname(__DIR__) . '/staevneplan/';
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
    $teal = imagecolorallocate($im, 0x0f, 0x76, 0x6e);
    $white = imagecolorallocate($im, 255, 255, 255);
    $amber = imagecolorallocate($im, 0xff, 0xb0, 0x20);

    $rect = function (float $x, float $y, float $w, float $h, float $r, int $c) use ($im, $k): void {
        [$x, $y, $w, $h, $r] = [$x * $k, $y * $k, $w * $k, $h * $k, $r * $k];
        imagefilledrectangle($im, (int)($x + $r), (int)$y, (int)($x + $w - $r), (int)($y + $h), $c);
        imagefilledrectangle($im, (int)$x, (int)($y + $r), (int)($x + $w), (int)($y + $h - $r), $c);
        foreach ([[$x + $r, $y + $r], [$x + $w - $r, $y + $r], [$x + $r, $y + $h - $r], [$x + $w - $r, $y + $h - $r]] as [$cx, $cy]) {
            imagefilledellipse($im, (int)$cx, (int)$cy, (int)(2 * $r), (int)(2 * $r), $c);
        }
    };
    $circle = function (float $cx, float $cy, float $r, int $c) use ($im, $k): void {
        imagefilledellipse($im, (int)($cx * $k), (int)($cy * $k), (int)(2 * $r * $k), (int)(2 * $r * $k), $c);
    };
    // Tyk linje med runde ender: firkant langs linjen + cirkler i enderne
    $line = function (float $x1, float $y1, float $x2, float $y2, float $w, int $c) use ($im, $k, $circle): void {
        $dx = $x2 - $x1; $dy = $y2 - $y1; $len = sqrt($dx * $dx + $dy * $dy);
        $nx = -$dy / $len * $w / 2; $ny = $dx / $len * $w / 2;
        imagefilledpolygon($im, [(int)(($x1 + $nx) * $k), (int)(($y1 + $ny) * $k), (int)(($x2 + $nx) * $k), (int)(($y2 + $ny) * $k),
            (int)(($x2 - $nx) * $k), (int)(($y2 - $ny) * $k), (int)(($x1 - $nx) * $k), (int)(($y1 - $ny) * $k)], $c);
        $circle($x1, $y1, $w / 2, $c);
        $circle($x2, $y2, $w / 2, $c);
    };

    if ($rounded) {
        $rect(0, 0, 512, 512, 96, $teal);
    } else {
        imagefilledrectangle($im, 0, 0, $S, $S, $teal);
    }
    // Stopur: knap og skaft, orange sidetast (roteret firkant), skive
    $rect(216, 52, 80, 40, 10, $white);
    imagefilledrectangle($im, (int)(240 * $k), (int)(88 * $k), (int)(272 * $k), (int)(128 * $k), $white);
    $line(386, 104, 414, 132, 30, $amber);
    $circle(256, 296, 170, $white);
    $circle(256, 296, 136, $teal);
    // Streger ved 12, 3, 6 og 9
    $rect(244, 386, 24, 30, 6, $white);
    $rect(136, 284, 30, 24, 6, $white);
    $rect(346, 284, 30, 24, 6, $white);
    // Visere
    $line(256, 296, 256, 214, 22, $white);
    $line(256, 296, 322, 336, 22, $amber);
    $circle(256, 296, 16, $white);

    $dst = imagecreatetruecolor($px, $px);
    imagesavealpha($dst, true);
    imagealphablending($dst, false);
    imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127));
    imagecopyresampled($dst, $im, 0, 0, 0, 0, $px, $px, $S, $S);
    imagepng($dst, $out . $file, 9);
    echo $file, ' ', filesize($out . $file), " bytes\n";
}
