$address = 'http://127.0.0.1:8708/'

$chrome = Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'
if (-not (Test-Path -LiteralPath $chrome)) {
    $chrome = Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'
}
if (-not (Test-Path -LiteralPath $chrome)) {
    $chrome = Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe'
}
if (-not (Test-Path -LiteralPath $chrome)) {
    throw 'Google Chrome was not found.'
}

try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri $address -TimeoutSec 3
    if ($response.StatusCode -ne 200 -or $response.Content -notmatch 'CEF remote debugging') {
        throw 'The response is not Premiere CEP remote debugging.'
    }
} catch {
    throw "Premiere CEP remote debugging is not available at $address. Start Premiere Pro and open the CEP panel first. Details: $($_.Exception.Message)"
}

Start-Process -FilePath $chrome -ArgumentList $address
