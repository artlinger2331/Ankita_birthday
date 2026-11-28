$file = "C:\Users\Pritam Mondal\Desktop\Ankita_birthday\src\App.jsx"
$content = [System.IO.File]::ReadAllText($file, [System.Text.Encoding]::UTF8)

$content = $content -replace [regex]::Escape("â¤ï¸"), "❤️"
$content = $content -replace [regex]::Escape("âœ¨"), "✨"
$content = $content -replace [regex]::Escape("ðŸ•¯ï¸"), "🕯️"
$content = $content -replace [regex]::Escape("ðŸ•¯"), "🕯"
$content = $content -replace [regex]::Escape("âœ""), "✔"
$content = $content -replace [regex]::Escape("âœ•"), "✕"
$content = $content -replace [regex]::Escape("â†º"), "↺"
$content = $content -replace [regex]::Escape("Â·"), "·"
$content = $content -replace [regex]::Escape("ðŸŽ‚"), "🎂"
$content = $content -replace [regex]::Escape("â˜…"), "★"

[System.IO.File]::WriteAllText($file, $content, [System.Text.Encoding]::UTF8)
Write-Host "Fixed App.jsx"
