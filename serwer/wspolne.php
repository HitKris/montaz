<?php
// Montaż — serwer paczek (TrueNAS do testów, potem Hostinger). Wspólne: baza SQLite i ustawienia w dane/ (zamknięte .htaccess).
// Paczki przypisane do montażysty; montażysta wchodzi kluczem z linku (nagłówek X-Montazysta), Projektant wysyła kluczem
// wysyłania (X-Klucz), panel (admin.php) — hasłem ustawionym przy pierwszym wejściu.
declare(strict_types=1);
const DANE = __DIR__ . '/dane';
const DNI_PRZECHOWANIA = 90;          // paczki starsze są usuwane
const MAX_PACZKA = 60 * 1024 * 1024;  // bajty

function ustawienia(): ?array {
  $f = DANE . '/ustawienia.json';
  $j = is_file($f) ? json_decode((string)file_get_contents($f), true) : null;
  return is_array($j) ? $j : null;
}
function zapiszUstawienia(array $u): void {
  file_put_contents(DANE . '/ustawienia.json', json_encode($u, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
}
function db(): PDO {
  static $db = null;
  if ($db) return $db;
  if (!is_dir(DANE . '/paczki')) mkdir(DANE . '/paczki', 0777, true);
  if (!is_file(DANE . '/.htaccess')) file_put_contents(DANE . '/.htaccess', "Require all denied\n");
  $db = new PDO('sqlite:' . DANE . '/montaz.sqlite', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
  $db->exec('PRAGMA foreign_keys=ON');
  $db->exec('CREATE TABLE IF NOT EXISTS montazysci(id INTEGER PRIMARY KEY, imie TEXT NOT NULL, token TEXT NOT NULL UNIQUE,
    aktywny INTEGER NOT NULL DEFAULT 1, utworzono TEXT NOT NULL)');
  $db->exec('CREATE TABLE IF NOT EXISTS paczki(id INTEGER PRIMARY KEY, montazysta INTEGER NOT NULL REFERENCES montazysci(id) ON DELETE CASCADE,
    nazwa TEXT NOT NULL, plik TEXT NOT NULL, rozmiar INTEGER NOT NULL, wyslano TEXT NOT NULL, pobrano TEXT)');
  return $db;
}
function teraz(): string { return gmdate('Y-m-d\TH:i:s\Z'); }
function nowyToken(): string { return bin2hex(random_bytes(20)); }
function usunPaczke(array $p): void {
  @unlink(DANE . '/paczki/' . basename($p['plik']));
  db()->prepare('DELETE FROM paczki WHERE id=?')->execute([$p['id']]);
}
// stare paczki znikają same (dane klientów nie leżą na serwerze dłużej niż trzeba)
function sprzatnij(): void {
  $q = db()->prepare('SELECT * FROM paczki WHERE wyslano < ?');
  $q->execute([gmdate('Y-m-d\TH:i:s\Z', time() - DNI_PRZECHOWANIA * 86400)]);
  foreach ($q->fetchAll() as $p) usunPaczke($p);
}
function h($s): string { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }
