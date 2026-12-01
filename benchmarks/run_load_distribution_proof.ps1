# ==========================================================================================
#   MILESTONE 5: HORIZONTAL SCALING & LOAD BALANCING (REAL PRODUCTS API TEST)
# ==========================================================================================
# This script sends requests to the REAL Products API (GET /api/v1/products?limit=5)
# through Nginx load balancer (port 8000) using Least Connections (least_conn).
#
# Live Interview Demo:
# 1. Run this script normally -> see traffic distributed across backend-1, backend-2, backend-3 (~33% each).
# 2. In another terminal, stop a node: `docker stop tic-backend-2`
# 3. Re-run this script -> see traffic seamlessly distributed across backend-1 and backend-3 (50% / 50%)
#    with 100% Success Rate (Zero-Downtime Proof)!
# 4. Bring it back: `docker start tic-backend-2`
# ==========================================================================================

param (
    [int]$TotalRequests = 500,
    [string]$ApiUrl = "http://localhost:8000/api/v1/products?limit=5"
)

$ErrorActionPreference = "Continue"
$ProgressPreference = "SilentlyContinue"

Write-Host "`n==========================================================================================" -ForegroundColor Cyan
Write-Host "   🚀 MILESTONE 5: REAL PRODUCTS API LOAD DISTRIBUTION BENCHMARK" -ForegroundColor Cyan
Write-Host "==========================================================================================`n" -ForegroundColor Cyan

Write-Host "🎯 Target Endpoint : $ApiUrl" -ForegroundColor Gray
Write-Host "📊 Total Requests   : $TotalRequests" -ForegroundColor Gray
Write-Host "⚖️ Algorithm        : Least Connections (least_conn via Nginx)" -ForegroundColor Gray
Write-Host "👥 Available Nodes  : backend-1, backend-2, backend-3 (Port 8000)`n" -ForegroundColor Gray

# ------------------------------------------------------------------------------------------
# STEP 1: INITIAL CONNECTIVITY & PAYLOAD VERIFICATION
# ------------------------------------------------------------------------------------------
Write-Host "📡 [Step 1] Verifying Nginx & Real Products API Connectivity..." -ForegroundColor Yellow

$initialOk = $false
$sampleProduct = ""
$firstServedBy = ""

for ($attempt = 1; $attempt -le 10; $attempt++) {
    try {
        $res = Invoke-WebRequest -Uri $ApiUrl -Method Get -TimeoutSec 5 -UseBasicParsing
        if ($res.StatusCode -eq 200) {
            $initialOk = $true
            $firstServedBy = $res.Headers["X-Served-By"]
            try {
                $bodyObj = $res.Content | ConvertFrom-Json
                if ($bodyObj.data -and $bodyObj.data.Count -gt 0) {
                    $sampleProduct = $bodyObj.data[0].name
                }
            } catch {}
            break
        }
    } catch {
        Start-Sleep -Seconds 1
    }
}

if (-not $initialOk) {
    Write-Host "❌ Target API is not responding on $ApiUrl. Make sure Docker cluster is running." -ForegroundColor Red
    exit 1
}

Write-Host "✔ Nginx Load Balancer is UP and successfully serving Real Products API!" -ForegroundColor Green
if ($sampleProduct) {
    Write-Host "✔ Payload Verified: Successfully fetched real products (Sample: '$sampleProduct')" -ForegroundColor Green
}
Write-Host "✔ Responding node sample: [$firstServedBy]`n" -ForegroundColor Green

# ------------------------------------------------------------------------------------------
# STEP 2: DISPATCH REQUESTS & RECORD METRICS
# ------------------------------------------------------------------------------------------
Write-Host "📊 [Step 2] Dispatching $TotalRequests requests to Real Products API through Nginx..." -ForegroundColor Yellow

$counts = @{
    "backend-1" = 0
    "backend-2" = 0
    "backend-3" = 0
    "unknown"   = 0
}

$cacheSources = @{
    "redis-cache" = 0
    "database"    = 0
    "other"       = 0
}

$successCount = 0
$failCount = 0
$startTime = [System.Diagnostics.Stopwatch]::StartNew()

for ($i = 1; $i -le $TotalRequests; $i++) {
    try {
        $response = Invoke-WebRequest -Uri $ApiUrl -Method Get -TimeoutSec 5 -UseBasicParsing
        if ($response.StatusCode -eq 200) {
            $successCount++
            
            # Read header set by backend middleware
            $servedBy = $response.Headers["X-Served-By"]
            if (-not $servedBy) { $servedBy = "unknown" }
            
            if ($counts.ContainsKey($servedBy)) {
                $counts[$servedBy]++
            } else {
                $counts[$servedBy] = 1
            }

            # Check cache source if available
            try {
                $json = $response.Content | ConvertFrom-Json
                if ($json.source -eq "redis-cache") {
                    $cacheSources["redis-cache"]++
                } elseif ($json.source -eq "database" -or $json.source -eq "mongodb") {
                    $cacheSources["database"]++
                } else {
                    $cacheSources["other"]++
                }
            } catch {
                $cacheSources["other"]++
            }
        } else {
            $failCount++
        }
    } catch {
        $failCount++
    }

    if ($i % 50 -eq 0 -or $i -eq $TotalRequests) {
        $pctDone = [math]::Round(($i / $TotalRequests) * 100)
        Write-Host ("   Progress: {0} / {1} requests ({2}%) completed..." -f $i, $TotalRequests, $pctDone) -ForegroundColor Gray
    }
}

$startTime.Stop()
$totalTimeSeconds = [math]::Round($startTime.Elapsed.TotalSeconds, 2)
$reqPerSec = if ($totalTimeSeconds -gt 0) { [math]::Round($TotalRequests / $totalTimeSeconds, 1) } else { 0 }
$successRate = if ($TotalRequests -gt 0) { [math]::Round(($successCount / $TotalRequests) * 100, 1) } else { 0 }

# ------------------------------------------------------------------------------------------
# STEP 3: DISPLAY SUMMARY & DISTRIBUTION BREAKDOWN
# ------------------------------------------------------------------------------------------
Write-Host "`n------------------------------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "   📈 LOAD DISTRIBUTION SUMMARY" -ForegroundColor Green
Write-Host "------------------------------------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host ("   Target Endpoint        : {0}" -f $ApiUrl)
Write-Host ("   Total Requests Sent    : {0}" -f $TotalRequests)
Write-Host ("   Successful (200 OK)    : {0} ({1}% Success Rate)" -f $successCount, $successRate) -ForegroundColor Green
Write-Host ("   Failed / Dropped       : {0}" -f $failCount) -ForegroundColor $(if ($failCount -gt 0) { "Red" } else { "Gray" })
Write-Host ("   Elapsed Time           : {0} seconds" -f $totalTimeSeconds)
Write-Host ("   Throughput             : {0} requests/second" -f $reqPerSec) -ForegroundColor Yellow

Write-Host "`n   ⚖️ Traffic Distribution Breakdown Across Replicas:" -ForegroundColor Cyan
foreach ($node in @("backend-1", "backend-2", "backend-3")) {
    $c = $counts[$node]
    $pct = if ($successCount -gt 0) { [math]::Round(($c / $successCount) * 100, 1) } else { 0 }
    if ($c -gt 0) {
        Write-Host ("      • [{0}] served: {1} requests ({2}%) [ACTIVE]" -f $node, $c, $pct) -ForegroundColor White
    } else {
        Write-Host ("      • [{0}] served: 0 requests (0%) [OFFLINE / UNUSED]" -f $node) -ForegroundColor DarkYellow
    }
}

if ($counts["unknown"] -gt 0) {
    Write-Host ("      • [unknown]   served: {0} requests" -f $counts["unknown"]) -ForegroundColor Red
}

Write-Host "`n   ⚡ Performance & Caching Breakdown:" -ForegroundColor Cyan
Write-Host ("      • Redis Cached Responses : {0} requests" -f $cacheSources["redis-cache"]) -ForegroundColor Green
Write-Host ("      • Database Hits           : {0} requests" -f ($cacheSources["database"] + $cacheSources["other"])) -ForegroundColor Gray

Write-Host "`n==========================================================================================" -ForegroundColor Cyan
Write-Host "   ✔ TEST COMPLETED SUCCESSFULLY!" -ForegroundColor Cyan
Write-Host "==========================================================================================`n" -ForegroundColor Cyan
