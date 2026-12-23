$ErrorActionPreference = "Stop"
$exitCode = 0
$env:FIREBASE_PROJECT_ID = "recipes-viewer-ee2de"
Set-Location -LiteralPath $PSScriptRoot

try {
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        throw "Node.js is not installed or is not on PATH."
    }

    $nodeVersion = (& node --version).Trim()
    if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch "^v?(\d+)\.") {
        throw "Could not determine the Node.js version."
    }
    $nodeMajor = [int]$Matches[1]
    if ($nodeMajor -lt 22) {
        throw "Node.js 22 or later is required. Installed version: $nodeVersion."
    }

    if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
        throw "npm is not installed or is not on PATH."
    }
    if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
        throw "Google Cloud CLI is not installed or is not on PATH."
    }

    Write-Host "Installing project dependencies..."
    & npm.cmd install
    if ($LASTEXITCODE -ne 0) {
        throw "npm install failed with exit code $LASTEXITCODE."
    }

    & gcloud auth application-default print-access-token *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "Google Cloud authentication is needed. A browser window will open."
        & gcloud auth application-default login
        if ($LASTEXITCODE -ne 0) {
            throw "Google Cloud authentication failed with exit code $LASTEXITCODE."
        }
    }

    Write-Host ""
    Write-Host "This will import recipes into Firebase project $env:FIREBASE_PROJECT_ID."
    Write-Host "Existing Firestore documents with matching IDs will be overwritten."
    $answer = Read-Host "Continue? [Y/N]"

    if ($answer -match "^y(es)?$") {
        Write-Host ""
        & npm.cmd run import-recipes -- ./recipes --images ./recipe-images
        if ($LASTEXITCODE -ne 0) {
            throw "Recipe import failed with exit code $LASTEXITCODE."
        }

        Write-Host ""
        Write-Host "Import completed successfully."
    }
    else {
        Write-Host "Import cancelled."
    }
}
catch {
    $exitCode = 1
    Write-Host ""
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "The import did not complete. Check the messages above."
}
finally {
    Write-Host ""
    Write-Host "Press any key to close this window..."
    try {
        $null = $Host.UI.RawUI.ReadKey("NoEcho,IncludeKeyDown")
    }
    catch {
        $null = Read-Host "Press Enter to close"
    }
}

exit $exitCode
