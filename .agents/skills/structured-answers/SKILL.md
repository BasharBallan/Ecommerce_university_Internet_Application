---
name: structured-answers
description: >-
  Use this skill when explaining code, answering technical questions, writing
  evaluation guides, or responding to "وين في الكود", "كيف عملتوه", "اشرحلي".
  Enforces a strict structure: file path → real code snippet → step-by-step
  explanation → real-world analogy → interview answer. Never answer without
  locating the actual code first.
---

# Structured Code Explanation Pattern

When asked to explain a feature, answer a code question, or create an evaluation guide,
**always follow this exact sequence**:

## Step 1 — Locate the Code First

Before writing any explanation:
1. Read the actual file (use `read_file` tool)
2. Find the exact lines
3. Report: `📍 الملف: path/to/file.js — السطر N–M`

**Never explain code you haven't read. Never invent line numbers.**

---

## Step 2 — Show the Real Code Snippet

Extract and show ONLY the relevant lines (10–30 lines max).
Add Arabic comments on the key lines like this:

```js
// ✅ هذا هو المنطق الأساسي — يُنفَّذ في الخلفية دون انتظار
(async () => {
  await sendOrderConfirmationJob(payload); // إرسال للطابور
})(); // ← لاحظ: لا يوجد await هنا = عدم الانتظار

return order; // ← يرد فوراً على المستخدم
```

---

## Step 3 — Step-by-Step Explanation

Format each point as: `**`التعليمة`**: الشرح`

```
1. **`channel.prefetch(1)`**: يُخبر RabbitMQ ألا يرسل لهذا العامل أكثر من رسالة واحدة
   في وقت واحد. بدونها قد يحتكر عامل سريع الطابور كله.

2. **`noAck: false`**: المصادقة اليدوية — الرسالة لا تُحذف حتى يرسل العامل `ack`.
   هذا يضمن عدم ضياع أي مهمة حتى لو مات العامل في منتصف معالجتها.
```

---

## Step 4 — Real-World Analogy (Always Include)

Pick an analogy from daily life the user knows:

**قالب التشبيه:**
```
تخيل [سياق يومي مألوف]:
• بدون [الميزة]: [سيناريو مشكلة]
• مع [الميزة]: [السيناريو المحسّن]
```

**أمثلة جيدة:**
- مطعم ماكدونالدز: كاشير + مطبخ منفصل
- بنك: شبابيك + موظف استقبال
- سوبرماركت: كاشيرات متعددة + طابور واحد
- توصيل بضائع: شاحنة واحدة vs أسطول

---

## Step 5 — Interview Answer Box

**Always end with** a ready-to-say answer for the student:

```
🎯 إجابة المقابلة:
"[اسم الميزة] تعمل عن طريق [شرح جملة واحدة]. في مشروعنا طبّقناها في
[اسم الملف] عن طريق [التعليمة البرمجية] لأن [السبب والفائدة]."
```

---

## Anti-Patterns to Avoid

❌ **لا تفعل هذا:**
- إجابة بدون قراءة الملف أولاً
- شرح عام نظري بدون ربط بكود المشروع
- ذكر رقم سطر بدون التحقق منه
- كتابة كود مزيف/مخترع لإكمال الشرح

✅ **افعل هذا دائماً:**
- اقرأ الملف → اقتبس السطور الحقيقية → اشرحها
- إذا لم تجد الكود: قل "دعني أبحث عنه أولاً" واستخدم أداة البحث

---

## Section Organization Pattern

عند إنشاء دليل تقييم كامل، قسّم المحتوى هكذا:

```
📌 Header: العنوان + الشارات والتصنيفات
─────────────────────────────────────
📍 Topic 1: [الفكرة الأولى] — [اسم الشريحة]
  └─ Q1: السؤال الأول + كود + شرح + تشبيه + إجابة
  └─ Q2: السؤال الثاني + ...

📍 Topic 2: [الفكرة الثانية] — [اسم الشريحة]
  └─ Q3: ...

📍 القسم النظري: مفاهيم مبسطة (شبكة 2 عمود)
  └─ Card 1: السؤال + التشبيه + الإجابة المختصرة
─────────────────────────────────────
🖨️ Footer: بيانات المشروع والجامعة
```

**قواعد الترتيب:**
1. رتّب الأسئلة بترتيب الشرائح (Slide 3 → Slide 4 → ...)
2. اجمع الأسئلة المتشابهة تحت نفس الموضوع
3. الأسئلة البرمجية أولاً، المفاهيم النظرية آخراً
4. كل موضوع يبدأ بـ `section-header` ملوّن
