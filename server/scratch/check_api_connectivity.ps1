# Extracts every api.<verb>('<path>') call from the client and every server route,
# then reports which client calls have no matching server route.
$files = Get-ChildItem client\src -Recurse -Include *.jsx,*.js
$calls = @()
foreach ($f in $files) {
  $text = Get-Content $f.FullName -Raw
  $ms = [regex]::Matches($text, "api\.(get|post|patch|put|delete)\((['`""])([^'`""?]+)\2")
  foreach ($m in $ms) { $calls += "$($m.Groups[1].Value.ToUpper()) $($m.Groups[3].Value)" }
}

$serverRoutes = @()
$modules = @{}
foreach ($f in (Get-ChildItem server\src\modules -Recurse -Filter *.routes.js)) {
  $mod = $f.BaseName -replace '\.routes',''
  $text = Get-Content $f.FullName -Raw
  # strip commented lines to avoid false positives
  $text = ($text -split "`n" | Where-Object { $_ -notmatch '^\s*//' }) -join "`n"
  $ms = [regex]::Matches($text, "router\.(get|post|patch|put|delete|use)\(\s*'([^']+)'")
  foreach ($m in $ms) {
    $path = $m.Groups[2].Value
    $verb = $m.Groups[1].Value.ToUpper()
    if ($verb -eq 'USE') { $modules[$mod] = $path; continue }
    # combine nested router mounts e.g. admin.routes mounts safetyRoutes at '/'
    $base = if ($modules.ContainsKey($mod)) { $modules[$mod] } else { '' }
    $full = if ($path -eq '/') { "/api/$mod$base" } else { "/api/$mod$base/$($path.TrimStart('/'))" }
    $full = $full -replace '/+','/'
    $serverRoutes += "$verb $full"
  }
}

$verbs = @('GET','POST','PUT','PATCH','DELETE')
# for dynamic /:id calls, also add normalized variants
$expanded = @()
foreach ($c in $calls) {
  $parts = $c -split ' ',2
  $expanded += $c
  $norm = $parts[1] -replace '\$\{[^}]+\}',':id'
  $expanded += "$($parts[0]) $norm"
}

$missing = @()
foreach ($c in ($expanded | Sort-Object -Unique)) {
  $parts = $c -split ' ',2
  $verb = $parts[0]; $path = $parts[1] -replace '/+','/'
  $match = $serverRoutes | Where-Object { $_ -like "$verb*" -and $_.Substring($verb.Length+1) -eq $path }
  if (-not $match) {
    # try matching with :param wildcards on both sides
    $pathRegex = [regex]::Escape($path) -replace '\\:\\w+','[^/]+'
    $match = $serverRoutes | Where-Object {
      $_ -like "$verb*" -and ($_ -replace ':[^/]+','[^/]+') -match "^$([regex]::Escape($verb)) [^/]+$"
    }
    if (-not $match) { $missing += $c }
  }
}

Write-Output "=== CLIENT CALLS WITH NO SERVER ROUTE ==="
$missing | Sort-Object -Unique
Write-Output ""
Write-Output "=== TOTAL client calls: $($expanded.Count | Sort-Object -Unique), server routes: $($serverRoutes.Count) ==="
