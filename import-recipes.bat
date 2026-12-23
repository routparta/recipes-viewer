@echo off
setlocal
cd /d "%~dp0"

set "FIREBASE_PROJECT_ID=recipes-viewer-ee2de"

where node >nul 2>&1
if errorlevel 1 (
  echo ERROR: Node.js is not installed or is not on PATH.
  goto :failed
)

for /f "tokens=1 delims=v." %%V in ('node --version') do set "NODE_MAJOR=%%V"
if not defined NODE_MAJOR (
  echo ERROR: Could not determine the Node.js version.
  goto :failed
)
if %NODE_MAJOR% LSS 22 (
  echo ERROR: Node.js 22 or later is required. Installed version: %NODE_MAJOR%.
  goto :failed
)

where gcloud >nul 2>&1
if errorlevel 1 (
  echo ERROR: Google Cloud CLI is not installed or is not on PATH.
  goto :failed
)

echo Installing project dependencies...
call npm install
if errorlevel 1 goto :failed

gcloud auth application-default print-access-token >nul 2>&1
if errorlevel 1 (
  echo Google Cloud authentication is needed. A browser window will open.
  gcloud auth application-default login
  if errorlevel 1 goto :failed
)

echo.
echo This will import recipes into Firebase project %FIREBASE_PROJECT_ID%.
echo Existing Firestore documents with matching IDs will be overwritten.
choice /c YN /n /m "Continue? [Y/N] "
if errorlevel 2 goto :cancelled

echo.
call npm run import-recipes -- ./recipes --images ./recipe-images
if errorlevel 1 goto :failed

echo.
echo Import completed successfully.
goto :end

:cancelled
echo Import cancelled.
goto :end

:failed
echo.
echo The import did not complete. Check the messages above.

:end
echo.
pause
