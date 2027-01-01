# Jalankan Database Lokal (MariaDB Portabel) + Backend Express + Frontend React JS
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$mariaBin = Get-ChildItem "$root\.local-db" -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'mariadb-*' } | Select-Object -First 1

if ($mariaBin) {
  $mysqld = Join-Path $mariaBin.FullName "bin\mariadbd.exe"
  $dataDir = Join-Path $root ".local-db\data"
  Write-Host "Menyalakan Database Lokal di 127.0.0.1:3306..." -ForegroundColor Cyan
  Start-Process -FilePath $mysqld -ArgumentList "--datadir=`"$dataDir`" --port=3306 --bind-address=127.0.0.1" -WindowStyle Minimized
  Start-Sleep -Seconds 2
} else {
  Write-Host "Database portabel tidak ditemukan di .local-db, memakai MySQL lokal yang sudah berjalan." -ForegroundColor Yellow
}

Write-Host "Menyalakan Backend API (http://localhost:5000)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\backend'; npm run dev"

Write-Host "Menyalakan Frontend React JS (http://localhost:5173)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root\frontend'; npm run dev"

Write-Host "Selesai! Buka browser ke http://localhost:5173" -ForegroundColor Green
