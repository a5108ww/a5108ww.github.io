---
layout: post
title: ".NET 8 接上 OpenTelemetry 與 Grafana"
date: 2026-09-02
last_modified_at: 2026-12-04 14:00:00 +0800
categories: [後端開發]
tags: [dotnet, 可觀測性, tracing]
description: "OpenTelemetry 三種訊號 Metrics、Traces、Logs 的差異，以及用 Docker 架起 Collector、Prometheus、Tempo、Loki、Grafana，讓 .NET 8 應用程式把三種資料送進 Grafana 的完整設定。"
---

OpenTelemetry（簡稱 OTel）是一套開放標準，讓應用程式用同一種方式產生 Metrics、Traces、Logs 三種資料，再送到任何支援的後端。本篇先說明三種訊號的差異，再用 Docker 架起 Grafana Stack，最後讓 .NET 8 應用程式把資料送進去。

所有設定都實際架設、送資料確認過，使用的版本如下：

| 元件 | 版本 |
|---|---|
| .NET | 8 |
| OpenTelemetry .NET 套件 | 1.15.0 |
| OpenTelemetry Collector（contrib） | 0.166.0 |
| Prometheus | 3.16.0 |
| Tempo | 3.0.0 |
| Loki | 3.7.11 |
| Grafana | 13.3.2 |

## 一、三種訊號

### 1. Metrics

數值型的時間序列資料。

常見用途：

- CPU / Memory 使用率
- 每秒請求數（QPS）
- 錯誤率（Error Rate）
- 延遲（Latency / Response Time）

特性：

- 聚合後的數據，不是每個請求一筆
- 體積小、適合長期儲存
- 適合做 Dashboard 與告警

常見 Metric 類型：

| 類型 | 說明 |
| --- | --- |
| Counter | 只會遞增（例如：請求數） |
| Gauge | 可上可下（例如：記憶體用量） |
| Histogram | 分布（例如：請求延遲） |

### 2. Traces

追蹤「單一請求」在系統中經過哪些服務、每一段花了多久。

核心概念：

- Trace：一次完整請求
- Span：請求中的一個步驟（例如一次 DB 查詢、一次呼叫外部 API）

特性：

- 每筆請求都有自己的 Trace ID，跨服務時會一路傳下去
- 資料量比 Metrics 大，通常會抽樣，只留一部分
- 適合做效能分析與除錯

### 3. Logs

事件紀錄。

常見用途：

- 錯誤訊息（Exception / Stack trace）
- 業務流程紀錄
- 除錯資訊

特性：

- 最詳細，但資料量也最大
- 沒有結構時很難查

傳統上 Log 和 Metrics、Traces 各自收集、互不相關。OpenTelemetry 會在 Log 上自動帶入當下的 Trace ID，在 Grafana 可以從一筆錯誤 Log 直接找到那次請求的完整 Trace，這是整合三種訊號最大的好處。

## 二、架構

```text
.NET 8 App（內含 OpenTelemetry SDK）
  │
  │ OTLP gRPC（:4317）
  ▼
OpenTelemetry Collector
  ├─ Metrics → Prometheus（:9090，Prometheus 定時來抓）
  ├─ Traces  → Tempo（:3200）
  └─ Logs    → Loki（:3100）

Grafana（:3000）→ 查詢 Prometheus、Tempo、Loki 並呈現
```

- **OpenTelemetry SDK** 是裝在應用程式裡的套件，負責產生資料，再用 OTLP 協定送出。
- **Collector** 是獨立的服務，負責接收、批次處理，再轉送到各個後端。
- **Prometheus / Tempo / Loki** 分別儲存 Metrics、Traces、Logs，**Grafana** 本身不存資料，只負責查詢與呈現。

> [!TIP]
> 應用程式只送到 Collector，不要直接送到各個後端。Collector 可以統一處理批次、重試、過濾與抽樣，之後要換後端（例如改用雲端服務）只要改 Collector 設定，應用程式不用重新部署。

## 三、Server 環境建置

### 1. 目錄結構

```text
otel-grafana-stack/
├─ docker-compose.yml
├─ .env
├─ otel-collector-config.yml
├─ prometheus.yml
├─ tempo.yml
├─ loki.yml
└─ grafana-datasources.yml
```

### 2. docker-compose.yml

```yaml
services:
  otel-collector:
    image: otel/opentelemetry-collector-contrib:0.166.0
    command: ["--config=/etc/otelcol/config.yml"]
    volumes:
      - ./otel-collector-config.yml:/etc/otelcol/config.yml:ro
    ports:
      - "4317:4317"   # OTLP gRPC（App 送這裡）
      - "4318:4318"   # OTLP HTTP
    depends_on:
      - tempo
      - loki

  prometheus:
    image: prom/prometheus:v3.16.0
    command: ["--config.file=/etc/prometheus/prometheus.yml"]
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml:ro
      - prometheus-data:/prometheus
    ports:
      - "9090:9090"

  tempo:
    image: grafana/tempo:3.0.0
    command: ["-config.file=/etc/tempo/tempo.yml"]
    volumes:
      - ./tempo.yml:/etc/tempo/tempo.yml:ro
      - tempo-data:/var/tempo
    ports:
      - "3200:3200"

  loki:
    image: grafana/loki:3.7.11
    command: ["-config.file=/etc/loki/loki.yml"]
    volumes:
      - ./loki.yml:/etc/loki/loki.yml:ro
      - loki-data:/loki
    ports:
      - "3100:3100"

  grafana:
    image: grafana/grafana:13.3.2
    environment:
      - GF_SECURITY_ADMIN_USER=admin
      - GF_SECURITY_ADMIN_PASSWORD=${GRAFANA_ADMIN_PASSWORD}
      - TZ=Asia/Taipei
    volumes:
      - ./grafana-datasources.yml:/etc/grafana/provisioning/datasources/datasources.yml:ro
      - grafana-data:/var/lib/grafana
    ports:
      - "3000:3000"
    depends_on:
      - prometheus
      - tempo
      - loki

volumes:
  prometheus-data:
  tempo-data:
  loki-data:
  grafana-data:
```

- 映像檔都指定版號，不要用 `latest`。這幾個專案改版很快，`latest` 哪天換了大版本，設定可能就失效。
- 每個服務都掛了 volume，容器刪掉重建後資料還在。

### 3. .env

Grafana 管理員密碼放在 `.env`，不要直接寫進 `docker-compose.yml`：

```text
GRAFANA_ADMIN_PASSWORD=[password]
```

`docker compose` 會自動讀取同目錄的 `.env`。如果這個目錄有用 Git 管理，記得把 `.env` 加進 `.gitignore`。

### 4. otel-collector-config.yml

```yaml
receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
      http:
        endpoint: 0.0.0.0:4318

processors:
  batch: {}

exporters:
  # Traces → Tempo（OTLP gRPC）
  otlp_grpc/tempo:
    endpoint: tempo:4317
    tls:
      insecure: true

  # Logs → Loki（Loki 3 起原生支援 OTLP）
  otlp_http/loki:
    endpoint: http://loki:3100/otlp

  # Metrics → 開一個 /metrics 端點給 Prometheus 來抓
  prometheus:
    endpoint: 0.0.0.0:8889

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [batch]
      exporters: [otlp_grpc/tempo]
    metrics:
      receivers: [otlp]
      processors: [batch]
      exporters: [prometheus]
    logs:
      receivers: [otlp]
      processors: [batch]
      exporters: [otlp_http/loki]
```

- `receivers` 收資料、`processors` 處理、`exporters` 送出，`service.pipelines` 把三者依訊號種類串起來。
- `otlp_grpc/tempo` 斜線後面是自訂名稱，同一種 exporter 要送到多個地方時用來區分。

> [!NOTE]
> 舊版教學的 exporter 名稱是 `otlp` 與 `otlphttp`。Collector 新版改名為 `otlp_grpc` 與 `otlp_http`，舊名稱目前還能用，但啟動時會出現棄用警告。

### 5. prometheus.yml

```yaml
global:
  scrape_interval: 15s

scrape_configs:
  # 抓 Collector 轉出來的 Metrics
  - job_name: otel-collector
    # 保留 Collector 帶來的 job（= service.name），不要被 otel-collector 覆蓋
    honor_labels: true
    static_configs:
      - targets: ["otel-collector:8889"]
```

沒加 `honor_labels: true` 的話，所有 Metrics 的 `job` 都會變成 `otel-collector`，服務名稱被改放到 `exported_job`。加上之後，查詢時就能直接用 `job="服務名稱"` 篩選。

### 6. tempo.yml

```yaml
stream_over_http_enabled: true

server:
  http_listen_port: 3200

distributor:
  receivers:
    otlp:
      protocols:
        grpc:
          endpoint: 0.0.0.0:4317

storage:
  trace:
    backend: local
    wal:
      path: /var/tempo/wal
    local:
      path: /var/tempo/blocks
```

這是單機版的最小設定，Trace 存在本機磁碟。啟動後 log 會不斷出現 `no jobs found`，那是背景工作沒有待處理項目時的正常訊息，不是錯誤。

### 7. loki.yml

```yaml
auth_enabled: false

server:
  http_listen_port: 3100

common:
  instance_addr: 127.0.0.1
  path_prefix: /loki
  storage:
    filesystem:
      chunks_directory: /loki/chunks
      rules_directory: /loki/rules
  replication_factor: 1
  ring:
    kvstore:
      store: inmemory

schema_config:
  configs:
    - from: 2024-01-01
      store: tsdb
      object_store: filesystem
      schema: v13
      index:
        prefix: index_
        period: 24h

limits_config:
  # OTLP 送來的 Log 屬性（例如 trace_id）會存成 structured metadata
  allow_structured_metadata: true
```

用 OTLP 寫入 Loki 需要 `tsdb` + `v13` 的 schema，並開啟 `allow_structured_metadata`。

### 8. grafana-datasources.yml

Data Source 用 provisioning 檔案自動建立，不用每次手動到 Grafana 介面設定：

```yaml
apiVersion: 1

datasources:
  - name: Prometheus
    type: prometheus
    uid: prometheus
    url: http://prometheus:9090
    isDefault: true

  - name: Tempo
    type: tempo
    uid: tempo
    url: http://tempo:3200

  - name: Loki
    type: loki
    uid: loki
    url: http://loki:3100
```

URL 的主機名稱是 `docker-compose.yml` 裡的服務名稱，容器之間透過 Docker 網路互相連線，所以不是 `localhost`。

### 9. 啟動

```bash
docker compose up -d
```

啟動後打開 `http://localhost:3000`，用 `.env` 設定的密碼登入，到 Connections → Data sources 應該會看到三個 Data Source，各自按「Test」都會顯示連線成功。

## 四、Application 端設定

### 1. 安裝套件

```bash
dotnet add package OpenTelemetry.Extensions.Hosting
dotnet add package OpenTelemetry.Exporter.OpenTelemetryProtocol
dotnet add package OpenTelemetry.Instrumentation.AspNetCore
dotnet add package OpenTelemetry.Instrumentation.Http
dotnet add package OpenTelemetry.Instrumentation.Runtime
```

| 套件 | 用途 |
|---|---|
| `OpenTelemetry.Extensions.Hosting` | 註冊到 DI，會一併裝入核心套件 `OpenTelemetry`（Logs 功能也包含在內） |
| `OpenTelemetry.Exporter.OpenTelemetryProtocol` | 用 OTLP 協定送出資料 |
| `OpenTelemetry.Instrumentation.AspNetCore` | 自動記錄收到的 HTTP 請求 |
| `OpenTelemetry.Instrumentation.Http` | 自動記錄 `HttpClient` 發出的請求 |
| `OpenTelemetry.Instrumentation.Runtime` | GC、執行緒池等 .NET 執行階段指標 |

> [!WARNING]
> 不要指定舊版號，直接裝最新版。實測 `OpenTelemetry.Exporter.OpenTelemetryProtocol` 1.15.0 建置時會出現 3 則已知弱點警告（NU1902）。

### 2. appsettings.json

```json
{
  "OpenTelemetry": {
    "Endpoint": "http://localhost:4317",
    "SamplingRatio": 0.1
  }
}
```

- `Endpoint`：Collector 的 OTLP gRPC 位址。
- `SamplingRatio`：Trace 抽樣比例，`0.1` 是 10%、`1.0` 是全部保留。開發時可以設 `1.0`，每個請求都看得到。

### 3. Program.cs

```csharp
using System.Diagnostics;
using OpenTelemetry.Logs;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

var builder = WebApplication.CreateBuilder(args);

const string serviceName = "otel-demo";

var otlpEndpoint = new Uri(builder.Configuration["OpenTelemetry:Endpoint"] ?? "http://localhost:4317");
var samplingRatio = builder.Configuration.GetValue("OpenTelemetry:SamplingRatio", 1.0);

// 自訂 Span 的來源，名稱要和下面 AddSource 一致
var activitySource = new ActivitySource(serviceName);

builder.Services.AddOpenTelemetry()
    // 三種訊號共用同一組 Resource，在 Grafana 才會歸在同一個服務底下
    .ConfigureResource(resource => resource
        .AddService(serviceName: serviceName, serviceVersion: "1.0.0")
        .AddAttributes(new Dictionary<string, object>
        {
            ["deployment.environment.name"] = builder.Environment.EnvironmentName
        }))
    .WithTracing(tracing => tracing
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddSource(serviceName)
        // 上游已決定抽樣就沿用，沒有上游時才依比例抽樣
        .SetSampler(new ParentBasedSampler(new TraceIdRatioBasedSampler(samplingRatio)))
        .AddOtlpExporter(o => o.Endpoint = otlpEndpoint))
    .WithMetrics(metrics => metrics
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddRuntimeInstrumentation()
        .AddOtlpExporter(o => o.Endpoint = otlpEndpoint))
    .WithLogging(
        logging => logging.AddOtlpExporter(o => o.Endpoint = otlpEndpoint),
        options =>
        {
            options.IncludeFormattedMessage = true;
            options.IncludeScopes = true;
        });

var app = builder.Build();

app.MapGet("/ok", (ILogger<Program> logger) =>
{
    logger.LogInformation("Hello OpenTelemetry!");
    return Results.Ok("OK");
});

app.MapGet("/trace-test", async () =>
{
    // 手動建立一個 Span，會掛在這次請求的 Trace 底下
    using var activity = activitySource.StartActivity("manual-span");
    activity?.SetTag("demo.step", "sleep");
    await Task.Delay(100);
    return "ok";
});

app.MapGet("/error", (ILogger<Program> logger) =>
{
    try
    {
        throw new InvalidOperationException("模擬的錯誤");
    }
    catch (Exception ex)
    {
        logger.LogError(ex, "This is a test error");
    }
    return Results.Problem("Boom");
});

app.Run();
```

設定的幾個重點：

- **三種訊號寫在同一串 `AddOpenTelemetry()` 裡**：`.WithLogging()` 會沿用 `ConfigureResource` 的服務名稱。如果 Logs 另外用 `builder.Logging.AddOpenTelemetry()` 加上 `SetResourceBuilder()` 設定不同的名稱，Logs 和 Traces 在 Grafana 會變成兩個服務，無法互相對照。
- **不用 `ClearProviders()`**：`.WithLogging()` 是在原本的 Console 等 provider 之外再加一個 OpenTelemetry provider，本機開發時主控台照樣看得到 Log。
- **`ParentBasedSampler`**：只用 `TraceIdRatioBasedSampler` 的話，每個服務各自抽樣，上游留下的 Trace 可能被下游丟掉，跨服務時整條 Trace 就斷了。包一層 `ParentBasedSampler` 後，有上游時沿用上游的決定。
- **Metrics 不受抽樣影響**：抽樣只作用在 Traces，Metrics 每個請求都會計入。
- **`AddSource` 的名稱要和 `ActivitySource` 一致**，否則手動建立的 Span 不會送出。
- **Endpoint 從設定檔讀取**：不要把 `localhost:4317` 寫死在程式裡，部署到不同環境時只要改 appsettings 或環境變數。

### 4. Service Name 命名

服務名稱建議用「系統-服務」的結構，例如 `backoffice-web`。環境（prod、staging）不要放進服務名稱，改用 `deployment.environment.name` 屬性區分（上面的程式碼已經帶入 `builder.Environment.EnvironmentName`）。這樣同一個服務在不同環境的資料可以放在同一張圖上比較，切換環境時只要改篩選條件。

## 五、在 Grafana 查看資料

啟動應用程式並呼叫幾次 `/ok`、`/trace-test`、`/error` 後，到 Grafana 的 Explore 選擇 Data Source 查詢。Metrics 預設每 60 秒送出一次，剛呼叫完要等一下才查得到。

| Data Source | 查詢範例 | 說明 |
|---|---|---|
| Prometheus | `sum by (http_route) (rate(http_server_request_duration_seconds_count{job="otel-demo"}[5m]))` | 各路由每秒請求數 |
| Tempo | `{resource.service.name="otel-demo"}` | 這個服務的所有 Trace |
| Loki | `{service_name="otel-demo"}` | 這個服務的所有 Log |

實測呼叫 85 次後的結果：

- **Prometheus**：`http_server_request_duration_seconds_count` 依路由與狀態碼分開計數，`/trace-test` 60 次、`/error`（500）5 次，數字與實際呼叫完全一致。
- **Tempo**：抽樣 10% 之下留下 5 筆 Trace；`/trace-test` 的 Trace 底下可以看到手動建立的 `manual-span`。
- **Loki**：每筆 Log 都帶有 `trace_id`、`span_id`，`/error` 那筆還有 `exception_type`、`exception_message` 與完整的 `exception_stacktrace`。服務名稱與 Traces 相同，都是 `otel-demo`。

## 參考資料

- [OpenTelemetry：.NET 官方文件](https://opentelemetry.io/docs/languages/dotnet/)
- [OpenTelemetry Collector：設定說明](https://opentelemetry.io/docs/collector/configuration/)
- [Grafana Loki：用 OpenTelemetry 寫入 Loki](https://grafana.com/docs/loki/latest/send-data/otel/)
- [Grafana Tempo：文件](https://grafana.com/docs/tempo/latest/)
