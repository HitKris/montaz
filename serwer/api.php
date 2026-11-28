<?php
// API paczek montażu. Wywołania (a=…):
//   montazysci  GET   X-Klucz        → [{id, imie}] aktywnych montażystów (lista w Projektancie)
//   wyslij      POST  X-Klucz, m=id  treść = paczka JSON → {id}; ta sama nazwa projektu u tego montażysty zastępuje starą paczkę
//   moje        GET   X-Montazysta   → {imie, paczki:[{id, nazwa, wyslano, rozmiar, nowa}]}
//   paczka      GET   X-Montazysta, id → paczka JSON (oznacza jako pobraną)
// Klucze tylko w nagłówkach (nie w adresie — nie trafiają do logów). CORS otwarty: bez klucza nic się nie da zrobić.
declare(strict_types=1);
require __DIR__ . '/wspolne.php';

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, X-Klucz, X-Montazysta');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }

function odp($d, int $kod = 200): void {
  http_response_code($kod);
  header('Content-Type: application/json; charset=utf-8');
  echo json_encode($d, JSON_UNESCAPED_UNICODE);
  exit;
}
function blad(string $msg, int $kod): void { odp(['blad' => $msg], $kod); }
function naglowek(string $n): string { return trim((string)($_SERVER['HTTP_' . strtoupper(str_replace('-', '_', $n))] ?? '')); }

function projektant(): void {
  $u = ustawienia();
  $k = naglowek('X-Klucz');
  if (!$u || $k === '' || !hash_equals((string)$u['klucz'], $k)) blad('Zły klucz wysyłania — sprawdź ustawienia serwera w Projektancie', 401);
}
function montazysta(): array {
  $t = naglowek('X-Montazysta');
  if ($t === '') blad('Brak klucza montażysty', 401);
  $q = db()->prepare('SELECT * FROM montazysci WHERE token=?');
  $q->execute([$t]);
  $m = $q->fetch();
  if (!$m || !$m['aktywny']) blad('To urządzenie nie ma już dostępu — poproś o nowy link', 403);
  return $m;
}

try {
  $a = (string)($_GET['a'] ?? '');
  if ($a === 'montazysci') {
    projektant();
    odp(db()->query('SELECT id, imie FROM montazysci WHERE aktywny=1 ORDER BY imie')->fetchAll());
  }
  if ($a === 'wyslij') {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') blad('Tylko POST', 405);
    projektant();
    $q = db()->prepare('SELECT * FROM montazysci WHERE id=? AND aktywny=1');
    $q->execute([(int)($_GET['m'] ?? 0)]);
    $m = $q->fetch();
    if (!$m) blad('Nie ma takiego montażysty', 404);
    $txt = (string)file_get_contents('php://input');
    if ($txt === '') blad('Pusta paczka (za duża dla serwera?)', 400);
    if (strlen($txt) > MAX_PACZKA) blad('Paczka za duża', 413);
    $p = json_decode($txt, true);
    if (!is_array($p) || ($p['format'] ?? '') !== 'montaz-paczka') blad('To nie jest paczka Montażu', 400);
    $nazwa = mb_substr(trim((string)($p['projekt']['name'] ?? '')) ?: 'Projekt', 0, 200);
    sprzatnij();
    $plik = nowyToken() . '.json';
    file_put_contents(DANE . '/paczki/' . $plik, $txt, LOCK_EX);
    $st = db()->prepare('SELECT * FROM paczki WHERE montazysta=? AND nazwa=?');
    $st->execute([$m['id'], $nazwa]);
    foreach ($st->fetchAll() as $stara) usunPaczke($stara);
    db()->prepare('INSERT INTO paczki(montazysta, nazwa, plik, rozmiar, wyslano) VALUES(?,?,?,?,?)')
      ->execute([$m['id'], $nazwa, $plik, strlen($txt), teraz()]);
    odp(['id' => (int)db()->lastInsertId(), 'imie' => $m['imie']]);
  }
  if ($a === 'moje') {
    $m = montazysta();
    $q = db()->prepare('SELECT id, nazwa, wyslano, rozmiar, pobrano IS NULL AS nowa FROM paczki WHERE montazysta=? ORDER BY wyslano DESC');
    $q->execute([$m['id']]);
    $l = array_map(function ($r) { $r['id'] = (int)$r['id']; $r['rozmiar'] = (int)$r['rozmiar']; $r['nowa'] = (bool)$r['nowa']; return $r; }, $q->fetchAll());
    odp(['imie' => $m['imie'], 'paczki' => $l]);
  }
  if ($a === 'paczka') {
    $m = montazysta();
    $q = db()->prepare('SELECT * FROM paczki WHERE id=? AND montazysta=?');
    $q->execute([(int)($_GET['id'] ?? 0), $m['id']]);
    $p = $q->fetch();
    $f = $p ? DANE . '/paczki/' . basename($p['plik']) : '';
    if (!$p || !is_file($f)) blad('Tej paczki już nie ma na serwerze', 404);
    db()->prepare('UPDATE paczki SET pobrano=? WHERE id=? AND pobrano IS NULL')->execute([teraz(), $p['id']]);
    header('Content-Type: application/json; charset=utf-8');
    header('Content-Length: ' . filesize($f));
    readfile($f);
    exit;
  }
  blad('Nieznane wywołanie', 400);
} catch (Throwable $e) {
  error_log('montaz-api: ' . $e->getMessage());
  blad('Błąd serwera', 500);
}
