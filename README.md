| المطلوب في الشريحة | أين طُبّق (الملف والأسطر) | ماذا يحتوي الملف؟ |
| --- | --- | --- |
| قياس عدد الطلبات وزمن الاستجابة في التطبيق | backend/config/metrics.js | يعرّف `Registry` مع وسم `instance: INSTANCE_ID`، ومقياس `httpRequestsTotal` (Counter لعد الطلبات والأخطاء `status_code` لكل نسخة)، ومقياس `httpRequestDurationSeconds` (Histogram لحساب p95)، والوسيط `metricsMiddleware` (يستثني `/metrics` من العد) |
| تفعيل القياس وتعريض `/metrics` | backend/app.js | تركيب `app.use(metricsMiddleware)` (`L86`) ثم فتح مسار `app.get("/metrics", ...)` (`L132-L135`) لإرجاع بيانات Prometheus |
| مقاييس RabbitMQ (حجم الطابور) | monitoring/rabbitmq/enabled_plugins و docker-compose.yml | تفعيل إضافة `rabbitmq_prometheus` وفتح المنفذ `15692` في حاوية `tic-rabbitmq` |
| جمع الأرقام بـ Prometheus كل 5 ثوانٍ | monitoring/prometheus/prometheus.yml | ضبط `scrape_interval: 5s` و`evaluation_interval: 5s`، وسحب `/metrics` مباشرة من `tic-backend-1:8000` و`tic-backend-2:8000` و`tic-backend-3:8000` ومن `tic-rabbitmq:15692` |
| ربط Prometheus بـ Grafana تلقائياً | monitoring/grafana/provisioning/datasources/datasource.yml و dashboard.yml | تعريف مصدر البيانات `http://prometheus:9090` ومجلد لوحات Grafana للتحميل التلقائي عند الإقلاع |
| لوحة واحدة فيها المؤشرات الـ 4 (شريحة 5) | monitoring/grafana/provisioning/dashboards/ecommerce-observability.json | 6 لوحات: حالة النسخ (`up`)، التنبيهات النشطة (`ALERTS`)، عدد الطلبات لكل نسخة (`rate(http_requests_total[1m])`)، زمن الاستجابة p95 (`histogram_quantile(0.95, ...)`), أخطاء `5xx`, وحجم طابور RabbitMQ (`rabbitmq_queue_messages`) |
| تشغيل Prometheus و Grafana في Docker | docker-compose.yml | تعريف حاويتي `tic-prometheus` (`:9090`) و`tic-grafana` (`:3000`) وربط مجلدات الإعداد |

| المطلوب في الشريحة | أين طُبّق (الملف والأسطر) | ماذا يحتوي الملف؟ |
| --- | --- | --- |
| تنبيه توقف خدمة (`BackendInstanceDown`) | monitoring/prometheus/alert_rules.yml | `up{job="ecommerce-backend"} == 0` لمدة `for: 10s` (بدرجة `critical`) لتجنب الإنذار عند ومضات الشبكة |
| تنبيه ارتفاع الأخطاء (`HighHttpErrorRate`) | monitoring/prometheus/alert_rules.yml | نسبة أخطاء `5xx` إلى مجمل الطلبات `&gt; 0.05` (5%) لمدة `for: 15s` مع `clamp_min(..., 0.001)` لمنع القسمة على صفر |
| تنبيه امتلاء الطابور (`RabbitMQQueueBacklog`) | monitoring/prometheus/alert_rules.yml | `sum(rabbitmq_queue_messages_ready{queue="order_email_queue"}) &gt; 20` لمدة `for: 30s` |
| إرسال رسالة التنبيه عبر Alertmanager | monitoring/alertmanager/alertmanager.yml، prometheus.yml، و docker-compose.yml | حاوية `tic-alertmanager` (`:9093`) ترسل Webhook (`firing` و`send_resolved: true`) عبر Nginx إلى `/api/v1/monitoring/alert-webhook` |
| استقبال التنبيه وبثه بالصوت والإشعار | backend/routes/monitoringRoute.js، routes/index.js، و AdminLayout.tsx | يسجل التنبيه في `backend/logs/` وRedis (`/api/v1/monitoring/alerts-history`) ويبث `SYSTEM_ALERT` عبر Soketi، لتعرض واجهة الأدمن شريط التنبيه الأحمر/الأخضر وتُصدر نغمة عبر Web Audio API |

| المطلوب في الشريحة | أين طُبّق (الملف والأسطر) | ماذا يحتوي الملف؟ |
| --- | --- | --- |
| منسّق JSON المركزي + الحفظ في `backend/logs/` | backend/utils/logger.js | يحول كل سجل عبر `jsonLogFormat` إلى كائن JSON يحوي `timestamp, level, service, instance, correlation_id, message` ويكتبه في الكونسول وفي ملفات يومية منفصلة لكل نسخة/عامل (`backend-1..3-app/error` و `worker-1..3-app/error`) داخل `backend/logs/` |
| تسجيل طلبات HTTP والأخطاء بصيغة JSON | requestLogger.js و errorLogger.js و app.js | يسجل `method, url, status, duration_ms, user_id, ip, correlation_id` (ويستثني `/metrics`) مع تعطيل `morgan('dev')` النصي افتراضياً |
| تسجيل باقي عمليات النظام في Node كـ JSON | orderService.js، cacheService.js، rabbitmq.js، sendEmail.js | تسجيل إنشاء/إلغاء الطلب، إبطال الكاش، اتصالات RabbitMQ، وإرسال/فشل الإيميل بصيغة JSON موحدة |
| تحويل سجلات خدمة المستودع (Laravel) إلى JSON | inventory-service/config/logging.php و inventory-service/.env | ضبط `Monolog\Formatter\JsonFormatter::class` لقناتي `single` (`laravel.log`) و`stderr` (`docker logs tic-inventory`) وتفعيل `LOG_STACK=single,stderr` |

| المحطة في الشريحة 8 | أين طُبّق (الملف والأسطر) | آلية التمرير والتسجيل |
| --- | --- | --- |
| 1. الحافة (Nginx Load Balancer) | nginx/nginx.conf و L79 | يستخدم `map` لتمرير `X-Correlation-ID` أو توليد `$request_id`، يسجله في `access.log` ويمرره للباك إند |
| 2. التطبيق (Express + `AsyncLocalStorage`) | backend/middlewares/correlationId.js و app.js و logger.js | يقرأ/يولّد المعرّف، يضعه في استجابة HTTP (`X-Correlation-ID`)، ويحفظه في `AsyncLocalStorage` لتسحبه جميع الطبقات و`logger` تلقائياً |
| 3. خدمة المستودع (gRPC + HTTP) | grpcInventoryClient.js، productService.js، و InventoryGrpcService.php | يرسل Node المعرّف داخل `grpc.Metadata` (`x-correlation-id`) وترويسة `axios`، وتستخرجه Laravel عبر `$ctx-&gt;getValue('x-correlation-id')` وتكتبه في `CheckStock`, `ReserveStock`, `ReleaseStock`, `GetProduct` |
| 4. الطابور (RabbitMQ Producer) | backend/queues/emailQueue.js | يسحب المعرّف من `AsyncLocalStorage` ويضعه في `payload.correlationId` وفي ترويسة الرسالة `headers['x-correlation-id']` |
| 5. العامل (Email Worker) | backend/workers/emailWorker.js | يستخرج المعرّف من `headers['x-correlation-id']` أو `payload` ويسجله في الاستلام والنجاح وإعادة المحاولة والـ DLQ وإشعار الفشل |

| المطلوب في الشريحة 9 | أين طُبّق (الملف والأسطر) | ماذا يحتوي الملف؟ |
| --- | --- | --- |
| حجب كلمات المرور والتوكنات والمفاتيح تلقائياً | backend/utils/logger.js | قائمة `SENSITIVE_KEYS` (`password`, `confirmPassword`, `newPasswordConfirm`, `resetCode`, `otp`, `token`, `accessToken`, `refreshToken`, `authorization`, `cookie`, `secret`, `jwt`, `smtp_pass`, `apikey`, `creditcard`) + دالة عودية `maskSensitive` تغلف الحقول المتداخلة كـ `req.body` بـ `***REDACTED***` + Regex يحجب نصوص `Bearer ...` وأي JWT يبدأ بـ `eyJ...` |
| عدم طباعة كلمة المرور أو التوكن في مسارات Auth | backend/modules/user/authService.js و L486 و L595-L620 و L1418 | في `login` لا يُمرّر `password` إلى `logger`؛ في `AdminSignup` يُمسح `adminUser.password`؛ في `protect` يُسجّل `hasToken: !!token` فقط دون التوكن؛ وفي Google OAuth أُزيل `?token=${accessToken}` من سجل `redirect` |
| تأمين بيانات خدمات البريد والـ SMTP | backend/utils/sendEmail.js | تم استبدال طباعة كائن الخطأ الكامل (`err`) بتسجيل `err.message` و`recipient_domain` فقط، وتبقى كلمات سر SMTP والـ JWT داخل متغيرات البيئة (`config.env` / `.env`) دون أي طباعة |


| الإثبات المطلوب في شريحة 10 | الملف / الرابط المستخدم في العرض | كيف يثبته عملياً؟ |
| --- | --- | --- |
| 1. اللوحة تحت الضغط | benchmarks/run_load_distribution.js مع `http://localhost:3000` | يرسل 500 طلب حقيقي على `/api/v1/products` فترسم Grafana توازن الطلبات على النسخ الثلاث، زمن `p95`، وحالة الأخطاء `5xx` |
| 2. تنبيه ينطلق عند إيقاف خدمة | `docker stop tic-backend-2` مع `http://localhost:9090/alerts` و AdminLayout.tsx | بعد 10–15 ثانية ينطلق `BackendInstanceDown` في Prometheus ← Alertmanager ← Backend Webhook ← يظهر الإشعار مع الصوت في واجهة الأدمن ويُسجّل في backend/logs/ و`/api/v1/monitoring/alerts-history` |
| 3. تتبع طلب واحد بمعرّف واحد (+ فحص الأسرار) | backend/logs/ + inventory-service/storage/logs/laravel.log | البحث بنفس `correlation_id` يُظهر رحلة الطلب كاملة (`HTTP Request` → `gRPC GetProduct/ReserveStock` → `Order created` → `RabbitMQ dispatched` → `EmailWorker received`) مع اختفاء أي كلمة مرور أو JWT |