# 🎯 الدليل الشامل لتقييم المتطلب الرابع: المعالجة غير المتزامنة والتحديثات اللحظية
**(Asynchronous Queues & Real-Time Updates)**

هذا الدليل مخصص للإجابة على أي سؤال قد يُطرح في التقييم حول: **"أين طبّقتم هذا المفهوم في الكود؟"** و **"ماذا تفعل كل تعليمة برمجية؟"**، مع ربط مباشر بكل شريحة من شرائح العرض التقديمي.

---

## 🗺️ خريطة الملفات المسؤولة عن المتطلب الرابع

| المكون | المسار في المشروع | الوظيفة |
|---|---|---|
| **إعدادات RabbitMQ والـ Topology** | `backend/config/rabbitmq.js` | الاتصال بـ RabbitMQ وتعريف الـ Exchanges والطوابير والـ DLQ |
| **ناشر المهام (Producer)** | `backend/queues/emailQueue.js` | إرسال مهمة البريد للطابور بشكل غير متزامن ومقاوم للأعطال |
| **العامل في الخلفية (Worker)** | `backend/workers/emailWorker.js` | سحب الرسائل، إرسال البريد، إعادة المحاولة (3 مرات)، والتحويل للـ DLQ |
| **مرسل البريد الحقيقي** | `backend/utils/sendEmail.js` | الاتصال بخدمة SMTP الخارجية (Gmail) عبر Nodemailer |
| **منطق الطلبات** | `backend/modules/order/orderService.js` | إنشاء الطلب، استدعاء الـ Queue بالخلفية، وبث أحداث Soketi |
| **إعدادات Pusher / Soketi** | `backend/config/pusher.js` | تهيئة مكتبة Pusher للاتصال بحاوية Soketi المحلية |
| **توثيق وصلاحيات القنوات** | `backend/routes/pusherRoute.js` | التحقق من الهوية والصلاحية قبل السماح بالاشتراك في أي قناة خاصة |
| **عميل Soketi في الواجهة** | `frontend/src/apiServices/pusherClient.ts` | فتح اتصال WebSocket مع Soketi على المنفذ `6001` |
| **لوحة المسؤول اللحظية** | `frontend/src/features/Admin/components/AdminOrder.tsx` | استقبال الطلبات الجديدة وتحديثات الحالة فوراً (`private-admin`) |
| **صفحة متابعة الطلب** | `frontend/src/features/Order/OrderDetailsPage.tsx` | استقبال تغير حالة الطلب أو فشل البريد فوراً (`private-order-{id}`) |
| **صفحة طلباتي** | `frontend/src/features/Order/MyOrdersPage.tsx` | استقبال إشعارات الزبون الشخصية (`private-user-{userId}`) |
| **البنية التحتية والحاويات** | `docker-compose.yml` | تشغيل `rabbitmq` و`soketi` و`email-worker` كحاويات مستقلة |

---

# 🐇 القسم الأول: الطوابير والمعالجة غير المتزامنة (RabbitMQ + Worker + DLQ)

---

## ❓ س1: أين يظهر أن التطبيق لا ينتظر إرسال البريد عند إنشاء الطلب؟ (شريحة 4، 5، 6)

**📍 الموقع:** `backend/modules/order/orderService.js` (الأسطر `188–213`)

```js
// 8. Asynchronous Processing: Dispatch Order Confirmation Email to RabbitMQ
(async () => {
  try {
    const userDoc = await userRepository.findById(userId);
    const userEmail = userDoc ? userDoc.email : 'customer@example.com';
    const userName = userDoc ? userDoc.name : 'Valued Customer';

    await sendOrderConfirmationJob({
      orderId: order._id.toString(),
      userId: userId.toString(),
      userEmail,
      userName,
      totalPrice: order.totalOrderPrice,
      orderItems: processedOrderItems.map((item) => ({ ... })),
      createdAt: order.createdAt,
    });
  } catch (jobErr) {
    console.error('⚠️ [OrderService] Failed to dispatch RabbitMQ email job:', jobErr.message);
  }
})();

return order; // ⬅️ يعيد الطلب للزبون فوراً دون انتظار!
```

### 🔍 شرح التعليمات:
- **`(async () => { ... })()` (IIFE - Immediately Invoked Function Expression بدون `await`):**
  نطلق دالة غير متزامنة في الخلفية **دون وضع `await` قبلها**. هذا يعني أن `createOrder` لا يتوقف لينتظر جلب بيانات المستخدم أو نشر الرسالة، بل يصل فوراً إلى `return order;` ويرد على المتصفح بـ `201 Created`.
- **تشبيه المطعم (شريحة 5):**
  - **الكاشير (التطبيق):** `orderService.js` يحفظ الطلب في MongoDB ثم يعلّق الورقة ويرد على الزبون فوراً.
  - **الورقة المعلّقة (الرسالة في الطابور):** كائن JSON يحتوي `orderId, userEmail, totalPrice, orderItems` ينتظر في `order_email_queue`.
  - **المطبخ (العامل):** `emailWorker.js` يشتغل في حاوية منفصلة (`tic-email-worker`) يأخذ الرسالة ويرسل البريد.

---

## ❓ س2: أين يتم إعداد Exchange والطابور وDead Letter Exchange في الكود؟ (شريحة 7)

**📍 الموقع:** `backend/config/rabbitmq.js` (الأسطر `13–66`)

```js
const TOPOLOGY = {
  EXCHANGE: 'orders.exchange',
  ROUTING_KEY: 'order.created',
  QUEUE: 'order_email_queue',
  DLX_EXCHANGE: 'orders.dlx',
  DLX_ROUTING_KEY: 'order.email.dead',
  DLQ_QUEUE: 'orders_email_dlq',
};

// 1. تعريف طابور الرسائل الميتة (DLX + DLQ)
await channel.assertExchange(TOPOLOGY.DLX_EXCHANGE, 'direct', { durable: true });
await channel.assertQueue(TOPOLOGY.DLQ_QUEUE, { durable: true });
await channel.bindQueue(TOPOLOGY.DLQ_QUEUE, TOPOLOGY.DLX_EXCHANGE, TOPOLOGY.DLX_ROUTING_KEY);

// 2. تعريف الطابور الرئيسي وربطه بـ DLX
await channel.assertExchange(TOPOLOGY.EXCHANGE, 'direct', { durable: true });
await channel.assertQueue(TOPOLOGY.QUEUE, {
  durable: true,
  arguments: {
    'x-dead-letter-exchange': TOPOLOGY.DLX_EXCHANGE,
    'x-dead-letter-routing-key': TOPOLOGY.DLX_ROUTING_KEY,
  },
});
await channel.bindQueue(TOPOLOGY.QUEUE, TOPOLOGY.EXCHANGE, TOPOLOGY.ROUTING_KEY);
```

### 🔍 شرح كل تعليمة ومعامل:
- **`assertExchange(name, 'direct', { durable: true })`:**
  - ينشئ Exchange من نوع **`direct`** (يوجه الرسالة للطابور الذي يطابق الـ `routingKey` تماماً).
  - **`durable: true`**: يضمن بقاء الـ Exchange محفوظاً على القرص حتى لو أُعيد تشغيل حاوية RabbitMQ.
- **`assertQueue(TOPOLOGY.QUEUE, { durable: true, arguments: { ... } })`:**
  - **`durable: true`**: الطابور نفسه لا يُحذف إذا انطفأ RabbitMQ.
  - **`'x-dead-letter-exchange': 'orders.dlx'`**: هذه هي التعليمة السحرية لـ RabbitMQ؛ تعني: *"أي رسالة تُرفض من هذا الطابور بـ `nack(..., false)`، لا تحذفها، بل وجّهها فوراً إلى Exchange اسمه `orders.dlx`"*.
  - **`'x-dead-letter-routing-key': 'order.email.dead'`**: المفتاح الذي يستخدمه `orders.dlx` لتوجيه الرسالة الميتة إلى طابور `orders_email_dlq`.
- **`bindQueue(queue, exchange, routingKey)`:**
  - يربط الطابور بالـ Exchange بحيث أي رسالة تصل لـ `orders.exchange` بالمفتاح `order.created` تدخل إلى `order_email_queue`.

---

## ❓ س3: كيف تنشرون الرسالة وتضمنون عدم ضياعها حتى لو انطفأ السيرفر؟ (شريحة 6، 7، 11)

**📍 الموقع:** `backend/queues/emailQueue.js` (الأسطر `16–43`)

```js
const published = channel.publish(
  TOPOLOGY.EXCHANGE,
  TOPOLOGY.ROUTING_KEY,
  messageBuffer,
  {
    persistent: true, // Guarantees message is written to disk by RabbitMQ
    contentType: 'application/json',
    timestamp: Date.now(),
    headers: {
      'x-retry-count': 0,
    },
  }
);
```

### 🔍 شرح كل تعليمة ومعامل:
- **`Buffer.from(JSON.stringify(payload))`**: RabbitMQ يتعامل مع البيانات الثنائية (Buffers)، لذلك نحول كائن JSON إلى Buffer.
- **`persistent: true`**: تكتب الرسالة على **القرص الصلب (Disk)** داخل RabbitMQ وليس في الذاكرة (RAM) فقط. وبالتالي لو أوقفنا `tic-email-worker` أو أعدنا تشغيل `tic-rabbitmq`، **لن تضيع أي رسالة**.
- **`headers: { 'x-retry-count': 0 }`**: ترويسة مخصصة نضعها لنعدّ بها عدد مرات إعادة المحاولة في الـ Worker.
- **مقاومة الأعطال (`try / catch` بدون `throw`):**
  في الأسطر `38–42`: إذا وقع RabbitMQ نفسه، الدالة تطبع تحذيراً وترجع `false` **ولا ترمي Error**، وبالتالي عملية إنشاء الطلب في `orderService.js` لا تتأثر وتنجح.

---

## ❓ س4: كيف يضمن العامل (Worker) عدم ضياع الرسالة أثناء المعالجة؟ وما قصة ACK و NACK وإعادة المحاولة؟ (شريحة 7 و 11)

**📍 الموقع:** `backend/workers/emailWorker.js` (الأسطر `12` و `157–242`)

```js
const MAX_RETRIES = 3;

// تحديد عدد الرسائل التي يستلمها العامل في نفس الوقت
await channel.prefetch(1);

// الاستماع للطابور مع إجبار التأكيد اليدوي (noAck: false)
channel.consume(
  TOPOLOGY.QUEUE,
  async (msg) => {
    // ... قراءة payload و headers['x-retry-count']
    try {
      await sendEmail({ ... });

      // ✅ التأكيد بعد النجاح الفعلي فقط!
      channel.ack(msg);
    } catch (err) {
      if (retryCount + 1 < MAX_RETRIES) {
        // 🔄 إعادة المحاولة: نشر نسخة جديدة بزيادة العداد ثم ack للنسخة الحالية
        channel.publish(TOPOLOGY.EXCHANGE, TOPOLOGY.ROUTING_KEY, msg.content, {
          persistent: true,
          contentType: 'application/json',
          headers: { ...headers, 'x-retry-count': retryCount + 1, 'x-last-error': err.message },
        });
        channel.ack(msg);
      } else {
        // 💀 استنفاد المحاولات الثلاث -> طابور الرسائل الميتة DLQ
        channel.nack(msg, false, false);

        // ⚡ تنبيه المستخدم لحظياً دون إلغاء الطلب
        notifyEmailDeliveryFailure(orderId, userEmail);
      }
    }
  },
  { noAck: false }
);
```

### 🔍 شرح التعليمات بالتفصيل:
1. **`await channel.prefetch(1)`**:
   تعني: *"لا تعطِ هذا العامل أكثر من رسالة واحدة قبل أن يؤكد انتهاءه من الرسالة الحالية"*. هذا يمنع تراكم الرسائل داخل ذاكرة عامل واحد ويضمن التوزيع العادل (Fair Dispatch) إذا شغّلنا عدة عمال.
2. **`{ noAck: false }` (Manual Acknowledgment)**:
   تعني أن RabbitMQ **لن يحذف الرسالة** من الطابور بمجرد تسليمها للعامل، بل تبقى محجوزة (`Unacked`) حتى يرد العامل صراحةً. لو أوقفنا `tic-email-worker` فجأة أثناء إرسال البريد، سيعيد RabbitMQ الرسالة فوراً لحالة `Ready` لتُعالج عند إعادة التشغيل!
3. **`channel.ack(msg)`**:
   تُنفَّذ **فقط** بعد نجاح `await sendEmail(...)`. عندها فقط يحذف RabbitMQ الرسالة نهائياً.
4. **استراتيجية إعادة المحاولة (`Retry`):**
   إذا فشل الإرسال وكان `retryCount + 1 < 3`: نعيد نشر الرسالة بنفس المحتوى مع زيادة `'x-retry-count'` بمقدار `1` وتسجيل سبب الخطأ في `'x-last-error'`، ثم نعمل `ack` للنسخة القديمة.
5. **`channel.nack(msg, false, false)`**:
   أهم تعليمة في الـ DLQ!
   - المعامل الأول `msg`: الرسالة الفاشلة.
   - المعامل الثاني `allUpTo = false`: رفض هذه الرسالة فقط وليس كل الرسائل السابقة.
   - المعامل الثالث `requeue = false`: **لا تُرجعها للطابور الرئيسي**! وبسبب `x-dead-letter-exchange` المُعرّف على الطابور، يقوم RabbitMQ تلقائياً بتحويلها إلى `orders.dlx` ثم إلى `orders_email_dlq`.
6. **أين بيانات البريد الحقيقي؟ (ملاحظة الشريحة 7: "بيانات الدخول في ملف الإعدادات لا داخل الكود"):**
   في `backend/utils/sendEmail.js` (الأسطر `9–17`):
   ```js
   const transporter = nodemailer.createTransport({
     host: process.env.EMAIL_HOST,
     port: process.env.EMAIL_PORT,
     secure: true,
     auth: {
       user: process.env.EMAIL_USER,
       pass: process.env.EMAIL_PASSWORD,
     },
   });
   ```
   البيانات مقروءة من `process.env` (ملف `backend/config.env`) وليست مكتوبة بشكل صريح (Hardcoded) داخل الكود.

---

# ⚡ القسم الثاني: التحديثات اللحظية (WebSocket / Soketi / Pusher)

---

## ❓ س5: كيف شغّلتم خادم WebSocket جاهز بدل كتابته من الصفر؟ (شريحة 8)

**📍 الموقع:** `docker-compose.yml` (الأسطر `127–137`) + `backend/config/pusher.js`

```yaml
# docker-compose.yml
soketi:
  image: quay.io/soketi/soketi:1.4-16-alpine
  container_name: tic-soketi
  ports:
    - "6001:6001"
  environment:
    - SOKETI_DEFAULT_APP_ID=app-id
    - SOKETI_DEFAULT_APP_KEY=app-key
    - SOKETI_DEFAULT_APP_SECRET=app-secret
```

```js
// backend/config/pusher.js
const pusher = new Pusher({
  appId: process.env.PUSHER_APP_ID || "app-id",
  key: process.env.PUSHER_APP_KEY || "app-key",
  secret: process.env.PUSHER_APP_SECRET || "app-secret",
  host: process.env.PUSHER_HOST || "soketi",
  port: process.env.PUSHER_PORT || "6001",
  useTLS: false,
});
```

### 🔍 شرح التعليمات:
- استخدمنا **Soketi** (خادم WebSockets مفتوح المصدر متوافق مع بروتوكول Pusher v7) يعمل كحاوية Docker على المنفذ `6001`.
- الباك إند يتصل به عبر مكتبة `pusher` (من اسم الشبكة الداخلية `soketi:6001`)، والفرونت إند يتصل به عبر مكتبة `pusher-js` (من `localhost:6001`).

---

## ❓ س6: ما هي القنوات الموجودة؟ وكيف تتحققون من هوية المستخدم وصلاحيته قبل السماح بالاشتراك؟ (شريحة 9)

**📍 الموقع:** `backend/routes/pusherRoute.js` (الأسطر `16–81`)

### 🔍 شرح آلية المصادقة والتفويض:
عندما يشترك الفرونت إند في قناة تبدأ بـ **`private-`**، ترسل مكتبة `pusher-js` تلقائياً طلب `POST` إلى:
`http://localhost:8000/api/v1/pusher/auth` مع `socket_id` و `channel_name` و `Authorization: Bearer <JWT>`.

1. **التحقق من الهوية (Authentication):**
   يمر الطلب أولاً على `protect` (من `authService.js`) لفك تشفير الـ JWT والتأكد من وجود المستخدم (`req.user`).
2. **التحقق من الصلاحية (Authorization) حسب القناة:**
   - **القناة 1: `private-admin` (لوحة المسؤول)** — الأسطر `38–44`:
     ```js
     if (channelName === 'private-admin') {
       return allowedTo('admin', 'manager')(req, res, (err) => {
         if (err) return next(err);
         const authResponse = pusher.authorizeChannel(socketId, channelName);
         return res.send(authResponse);
       });
     }
     ```
     تستدعي `allowedTo('admin', 'manager')`؛ إذا كان المستخدم زبوناً (`user`) يُرفض بـ `403 Forbidden`.
   - **القناة 2: `private-order-<orderId>` (صفحة متابعة الطلب)** — الأسطر `47–61`:
     ```js
     const order = await orderRepository.findById(orderId, true);
     const isOwner = orderOwnerId === req.user._id.toString();
     const isAdmin = ['admin', 'manager'].includes(req.user.role);
     if (!isOwner && !isAdmin) {
       return next(new ApiError("Forbidden: You cannot track another customer's order", 403));
     }
     ```
     تمنع أي زبون من التنصت على طلب زبون آخر (Ownership Check).
   - **القناة 3: `private-user-<userId>` (إشعارات المستخدم الشخصية)** — الأسطر `64–72`:
     تسمح فقط لصاحب الـ `userId` نفسه أو للـ Admin.
3. **إصدار توقيع الاشتراك:**
   ```js
   const authResponse = pusher.authorizeChannel(socketId, channelName);
   return res.send(authResponse);
   ```
   يولّد الباك إند توقيعاً مشفراً باستخدام `PUSHER_APP_SECRET`، وتتحقق منه حاوية Soketi قبل قبول الاشتراك.

---

## ❓ س7: كيف تتم الحلقة الكاملة بين متصفح الزبون ومتصفح المسؤول بدون تحديث الصفحة؟ (شريحة 10)

### 1️⃣ الخطوة 1 & 2: الزبون ينشئ طلباً ← يظهر فوراً في لوحة المسؤول
- **في الباك إند** (`backend/modules/order/orderService.js` الأسطر `169–186`):
  ```js
  pusher.trigger('private-admin', 'NEW_ORDER_CREATED', {
    type: 'NEW_ORDER_CREATED',
    message: `New order #${order._id} received`,
    order,
  });
  ```
- **في متصفح المسؤول** (`frontend/src/features/Admin/components/AdminOrder.tsx` الأسطر `148–167`):
  ```ts
  const pusher = getPusherClient();
  const adminChannel = pusher.subscribe("private-admin");

  adminChannel.bind("NEW_ORDER_CREATED", (payload: any) => {
    // يضيف الطلب فوراً لقائمة الطلبات في شاشة المسؤول دون Reload
  });
  ```

### 2️⃣ الخطوة 3 & 4: المسؤول يوافق على الطلب ← تتغير الحالة فوراً في صفحة الزبون
- **في الباك إند** (`backend/modules/order/orderService.js` الأسطر `287–298`):
  ```js
  pusher.trigger(`private-order-${currentOrder._id.toString()}`, 'ORDER_STATUS_UPDATED', payload);
  pusher.trigger(`private-user-${ownerId}`, 'ORDER_STATUS_UPDATED', payload);
  pusher.trigger('private-admin', 'ORDER_STATUS_UPDATED', payload);
  ```
- **في متصفح الزبون** (`frontend/src/features/Order/OrderDetailsPage.tsx` الأسطر `77–105`):
  ```ts
  const pusher = getPusherClient();
  const orderChannel = pusher.subscribe(`private-order-${orderId}`);

  orderChannel.bind("ORDER_STATUS_UPDATED", (payload: any) => {
    // يحدّث حالة الطلب في الواجهة فوراً (مثلاً من pending إلى ready)
  });
  ```
- **تنظيف الاشتراك عند مغادرة الصفحة (`Cleanup`):**
  ```ts
  return () => {
    orderChannel.unbind_all();
    pusher.unsubscribe(`private-order-${orderId}`);
  };
  ```
  *(نقطة احترافية تُسأل كثيراً: نلغي الربط `unbind_all` ونغلق الاشتراك `unsubscribe` داخل `useEffect` cleanup لمنع تسرب الذاكرة وتكرار الأحداث).*

---

## ❓ س8: كيف يشعر الزبون إذا فشل إرسال البريد ودخل للـ DLQ؟

**📍 الموقع:** `backend/workers/emailWorker.js` (الأسطر `31–69`) + `OrderDetailsPage.tsx` (الأسطر `84–95`)

عندما تفشل المحاولات الـ 3 وتُرسل الرسالة لـ `orders_email_dlq`، يستدعي العامل دالة `notifyEmailDeliveryFailure(orderId, userEmail)` التي ترسل حدث `EMAIL_DELIVERY_FAILED` عبر Soketi إلى القنوات الثلاث (`private-order-{id}`, `private-user-{id}`, `private-admin`) لإظهار تنبيه فوري للزبون بتحديث بريده الإلكتروني — **دون إلغاء الطلب أو إرجاع المخزون**.

---

# 🧪 القسم الثالث: خطوات الإثبات العملي في التقييم (شريحة 11)

جهّز 3 نوافذ مفتوحة أمام المقيّم:
1. **متصفح 1 (الزبون):** مسجل بحساب زبون (أو `trigger-dlq@shopease.com` لاختبار الـ DLQ).
2. **متصفح 2 (المسؤول):** مسجل بحساب `admin@shopease.com` (`Admin@123456`) ومفتوح على لوحة الطلبات `/admin/orders`.
3. **لوحة RabbitMQ:** `http://localhost:15672` (`admin` / `admin`) على تبويب **Queues**.

### تسلسل العرض المقترح:
1. **الحلقة اللحظية:** أنشئ طلباً من متصفح الزبون ← أظهر للمقيّم ظهوره فوراً في متصفح المسؤول بدون Refresh ← وافق على الطلب من متصفح المسؤول (`ready`) ← أظهر تغيّر الحالة فوراً في صفحة تتبع الطلب عند الزبون.
2. **إثبات عدم ضياع البريد (شريحة 11):**
   - أوقف حاوية العامل: `docker stop tic-email-worker`
   - أنشئ طلباً جديداً ← أظهر في لوحة RabbitMQ أن الرسالة محفوظة في `order_email_queue` (`Ready = 1`).
   - أعد تشغيل العامل: `docker start tic-email-worker` ← الرسالة تُسحب فوراً (`Ready = 0`) والبريد يصل للزبون!
3. **إثبات الـ DLQ:**
   - أنشئ طلباً بحساب `trigger-dlq@shopease.com` ← بعد 3 محاولات فاشلة، أظهر الرسالة داخل `orders_email_dlq` والتنبيه اللحظي على الشاشة.
