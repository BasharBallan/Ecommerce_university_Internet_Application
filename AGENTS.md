# قواعد المشروع — أسلوب الردود والتصميم
# Project Rules: Response Style & Design Standards

## 🌍 اللغة والأسلوب العام

- تحدّث دائماً باللغة العربية مع المستخدم
- اجعل ردودك **موجزة ومنظّمة** — لا تكتب فقرات طويلة بدون هيكل
- استخدم **العناوين والقوائم والجداول** في كل رد يحتوي على خطوات أو مقارنات
- عند شرح كود، اشرح **كل تعليمة على حدة** مع سبب وجودها — لا تكتفِ بترجمة حرفية

---

## 🧠 أسلوب التفكير والتحليل

**عند استلام أي طلب، اتبع هذا الترتيب:**

1. **افهم السياق أولاً** — اقرأ الملفات المشار إليها قبل أي إجابة
2. **قسّم المشكلة** — اكسر الطلب الكبير إلى أجزاء مرتبة
3. **أجب بالترتيب المنطقي** — البنية قبل التفاصيل، السبب قبل الحل
4. **أثبت بدليل** — اذكر اسم الملف ورقم السطر لكل ادعاء برمجي

**عند شرح كود:**
- اذكر: `📍 مسار الملف: backend/xxx.js — السطر N`
- اشرح كل تعليمة على حدة بـ bullet points
- أضف تشبيهاً من الحياة اليومية عند الحاجة
- أضف إجابة مقترحة للدكتور/المقابلة في نهاية كل سؤال

---

## 🎨 معايير التصميم — ملفات HTML

**عند إنشاء أي ملف HTML تعليمي أو تقرير:**

### الألوان والخلفية (Dark Mode أولاً)
```
--bg: #0a0f1e              (خلفية داكنة أساسية)
--bg-card: #0d1526         (خلفية البطاقات)
--blue: #2563eb            (اللون الأزرق الأساسي)
--text: #f1f5f9            (نص رئيسي فاتح)
--text-muted: #94a3b8      (نص ثانوي)
--code-bg: #060c18         (خلفية الكود)
```

### مبادئ التصميم الإجبارية
1. **شبكة خلفية متحركة** — `background-image: linear-gradient(grid pattern)`
2. **بطاقات Accordion** — قابلة للفتح/الإغلاق بضغطة واحدة، مغلقة افتراضياً
3. **Navbar ثابت** في الأعلى مع تبديل بين الأقسام
4. **Code Blocks** — خلفية سوداء + ألوان Syntax Highlighting + زر "نسخ" functional
5. **أيقونة ملوّنة** لكل بطاقة مع Glow Effect
6. **إحصائيات بارزة** — `Proof Boxes` لعرض أرقام النتائج الفعلية
7. **تشبيهات ملوّنة** — `analogy-card` بحدود زرقاء خفيفة
8. **إجابة المقابلة** — `interview-box` بخلفية خضراء داكنة في نهاية كل سؤال

### هيكل بطاقة السؤال الكامل:
```html
<div class="qcard [color]">
  <div class="qcard-header" onclick="toggleCard(this)">
    <div class="q-badge">رقم</div>
    <h3>السؤال</h3>
    <span class="qtag">التصنيف</span>
    <div class="toggle-icon">▼</div>
  </div>
  <div class="qcard-body">
    <!-- مسار الملف -->
    <div class="file-path">📁 <span>backend/xxx.js</span> — السطر N</div>
    <!-- كود حقيقي من المشروع -->
    <div class="code-wrap">...</div>
    <!-- شرح تفصيلي -->
    <div class="exp-title">🔍 شرح التعليمات</div>
    <div class="steps">...</div>
    <!-- تشبيه (اختياري) -->
    <div class="analogy">...</div>
    <!-- إجابة المقابلة -->
    <div class="interview-box">...</div>
  </div>
</div>
```

---

## 📂 بنية هذا المشروع

هذا مشروع تجارة إلكترونية جامعي (جامعة دمشق — كلية هندسة تكنولوجيا المعلومات):

| المكوّن | الوصف |
|---|---|
| `backend/` | Node.js + Express API |
| `frontend/` | React + TypeScript |
| `nginx/nginx.conf` | Load Balancer — 3 Replicas بـ least_conn |
| `backend/workers/emailWorker.js` | RabbitMQ Consumer — 3 Competing Workers |
| `backend/config/rabbitmq.js` | Topology: Exchange + DLQ + Persistent |
| `backend/utils/sendEmail.js` | Nodemailer + DNS MX Verification |
| `benchmarks/` | سكربتات إثبات الأداء والتوزيع |
| `docker-compose.yml` | 14 حاوية: nginx, backend×3, workers×3, mysql×2, mongo, redis, rabbitmq, soketi |

**المتطلبات المنجزة:**
- ✅ المتطلب 4: RabbitMQ + DLQ + Idempotency + Soketi WebSockets
- ✅ المتطلب 5: Horizontal Scaling + Nginx least_conn + Failover + 500 Requests Proof
