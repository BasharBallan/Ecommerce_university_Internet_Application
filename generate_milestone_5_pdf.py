# -*- coding: utf-8 -*-
import sys
import os
import shutil
import re
import arabic_reshaper
from bidi.algorithm import get_display

from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT, TA_CENTER, TA_LEFT
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether, HRFlowable
)
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

# Register TrueType fonts for Arabic & Unicode support
pdfmetrics.registerFont(TTFont('Arial', 'C:/Windows/Fonts/arial.ttf'))
pdfmetrics.registerFont(TTFont('Arial-Bold', 'C:/Windows/Fonts/arialbd.ttf'))

def ar(text):
    """
    Reshapes Arabic text and applies the Unicode Bidirectional (BiDi) algorithm
    while strictly preserving inline HTML tags (<b>, </b>, <code>, </code>, etc.).
    """
    if not text:
        return text

    parts = re.split(r'(<[^>]+>)', text)
    processed_parts = []
    for part in parts:
        if part.startswith('<') and part.endswith('>'):
            processed_parts.append(part)
        else:
            if any('\u0600' <= char <= '\u06FF' for char in part):
                reshaped = arabic_reshaper.reshape(part)
                bidi_text = get_display(reshaped)
                processed_parts.append(bidi_text)
            else:
                processed_parts.append(part)
    return "".join(processed_parts)


class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_decorations(num_pages)
            super().showPage()
        super().save()

    def draw_page_decorations(self, page_count):
        self.saveState()
        self.setFont("Arial", 8)
        self.setFillColor(colors.HexColor("#718096"))

        # Header (pages > 1)
        if self._pageNumber > 1:
            header_right = ar("جامعة دمشق - بنية متجر التجارة الإلكترونية الموزع")
            header_left = "Milestone 5: Scalability & Load Distribution"
            self.drawRightString(558, 755, header_right)
            self.drawString(54, 755, header_left)
            self.setStrokeColor(colors.HexColor("#CBD5E0"))
            self.setLineWidth(0.5)
            self.line(54, 747, 558, 747)

        # Footer (all pages)
        self.setStrokeColor(colors.HexColor("#CBD5E0"))
        self.setLineWidth(0.5)
        self.line(54, 45, 558, 45)
        
        footer_right = ar("تقرير معماري وتوثيق عملي شامل (المتطلب الخامس)")
        page_str = ar(f"الصفحة {self._pageNumber} من {page_count}")
        self.drawRightString(558, 32, footer_right)
        self.drawString(54, 32, page_str)
        self.restoreState()


def build_pdf(filename="Milestone_5_Comprehensive_Report.pdf"):
    doc = SimpleDocTemplate(
        filename,
        pagesize=letter,
        leftMargin=54,
        rightMargin=54,
        topMargin=54,
        bottomMargin=54
    )

    styles = getSampleStyleSheet()

    PRIMARY = colors.HexColor("#1A365D")   # Deep Navy
    SECONDARY = colors.HexColor("#2B6CB0") # Cobalt Blue
    ACCENT = colors.HexColor("#2C7A7B")    # Teal Accent
    DARK_TEXT = colors.HexColor("#2D3748") # Charcoal Text
    LIGHT_BG = colors.HexColor("#F7FAFC")  # Light Gray
    SUCCESS = colors.HexColor("#276749")   # Deep Green
    BORDER_COLOR = colors.HexColor("#CBD5E0")

    # Typography Styles - RTL Aligned
    title_style = ParagraphStyle(
        'DocTitleAr',
        parent=styles['Heading1'],
        fontName='Arial-Bold',
        fontSize=20,
        leading=25,
        alignment=TA_RIGHT,
        textColor=PRIMARY,
        spaceAfter=5
    )

    subtitle_style = ParagraphStyle(
        'DocSubTitleAr',
        parent=styles['Normal'],
        fontName='Arial-Bold',
        fontSize=11,
        leading=15,
        alignment=TA_RIGHT,
        textColor=SECONDARY,
        spaceAfter=12
    )

    h1_style = ParagraphStyle(
        'SectionH1Ar',
        parent=styles['Heading2'],
        fontName='Arial-Bold',
        fontSize=13,
        leading=17,
        alignment=TA_RIGHT,
        textColor=PRIMARY,
        spaceBefore=12,
        spaceAfter=6,
        keepWithNext=True
    )

    h2_style = ParagraphStyle(
        'SectionH2Ar',
        parent=styles['Heading3'],
        fontName='Arial-Bold',
        fontSize=10.5,
        leading=14,
        alignment=TA_RIGHT,
        textColor=SECONDARY,
        spaceBefore=8,
        spaceAfter=4,
        keepWithNext=True
    )

    body_style = ParagraphStyle(
        'BodyDarkAr',
        parent=styles['Normal'],
        fontName='Arial',
        fontSize=8.8,
        leading=13.5,
        alignment=TA_RIGHT,
        textColor=DARK_TEXT,
        spaceAfter=5
    )

    body_bold = ParagraphStyle(
        'BodyDarkBoldAr',
        parent=body_style,
        fontName='Arial-Bold'
    )

    table_header_style = ParagraphStyle(
        'TableHeaderAr',
        parent=styles['Normal'],
        fontName='Arial-Bold',
        fontSize=8.5,
        leading=12,
        alignment=TA_CENTER,
        textColor=colors.white
    )

    table_cell_style = ParagraphStyle(
        'TableCellAr',
        parent=styles['Normal'],
        fontName='Arial',
        fontSize=8,
        leading=11.5,
        alignment=TA_RIGHT,
        textColor=DARK_TEXT
    )

    table_cell_center = ParagraphStyle(
        'TableCellCenter',
        parent=table_cell_style,
        alignment=TA_CENTER
    )

    qa_q_style = ParagraphStyle(
        'QA_QuestionAr',
        parent=styles['Normal'],
        fontName='Arial-Bold',
        fontSize=9.5,
        leading=14,
        alignment=TA_RIGHT,
        textColor=PRIMARY,
        spaceBefore=7,
        spaceAfter=3,
        keepWithNext=True
    )

    qa_a_style = ParagraphStyle(
        'QA_AnswerAr',
        parent=styles['Normal'],
        fontName='Arial',
        fontSize=8.5,
        leading=13,
        alignment=TA_RIGHT,
        textColor=DARK_TEXT,
        spaceAfter=6
    )

    code_block_style = ParagraphStyle(
        'CodeBlockStyle',
        parent=styles['Code'],
        fontName='Arial',
        fontSize=7.5,
        leading=10.5,
        alignment=TA_LEFT,
        textColor=colors.HexColor("#1A202C")
    )

    story = []

    # =========================================================================
    # HEADER / TITLE BLOCK
    # =========================================================================
    story.append(Paragraph(ar("جامعة دمشق - كلية الهندسة المعلوماتية وتكنولوجيا المعلومات"), subtitle_style))
    story.append(Paragraph(ar("مشروع متجر التجارة الإلكترونية الموزع (Distributed E-Commerce Platform)"), subtitle_style))
    story.append(Paragraph(ar("تقرير المتطلب الخامس الشامل: التوسع وتوزيع الأحمال (Scalability & Load Distribution)"), title_style))
    story.append(Paragraph(ar("توثيق معماري ودليل مناقشة للمشاريع الموزعة (Nginx Load Balancer & Competing Workers)"), subtitle_style))
    story.append(HRFlowable(width="100%", thickness=2, color=PRIMARY, spaceAfter=10, spaceBefore=0))

    # Meta Info Table
    meta_data = [
        [Paragraph(ar("<b>المتطلب:</b> الخامس (التوسع وتوزيع الأحمال)"), body_style),
         Paragraph(ar("<b>التاريخ:</b> تشرين الثاني 2026"), body_style)],
        [Paragraph(ar("<b>الدور الهندسي:</b> مهندس نظم موزعة (Senior Architect)"), body_style),
         Paragraph(ar("<b>حالة التحقق:</b> ناجح بنسبة 100% (500 طلب + Failover)"), body_style)],
        [Paragraph(ar("<b>طوبولوجيا النظام:</b> 13 حاوية مايكروسيرفيس"), body_style),
         Paragraph("<b>Gateway Port:</b> http://localhost:8000", body_style)],
    ]
    meta_table = Table(meta_data, colWidths=[260, 244])
    meta_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), LIGHT_BG),
        ('BOX', (0,0), (-1,-1), 1, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
    ]))
    story.append(meta_table)
    story.append(Spacer(1, 10))

    # =========================================================================
    # SECTION 1: ملخص تنفيذي وهندسة البنية الموزعة
    # =========================================================================
    story.append(Paragraph(ar("1. ملخص تنفيذي وهندسة البنية الموزعة (Cluster Topology)"), h1_style))
    story.append(Paragraph(
        ar("تم بحمد الله إنجاز وتثبيت المتطلب الخامس (Scalability & Load Distribution) بنجاح هندسي كامل وفق أعلى معايير النظم الموزعة السحابية (Cloud-Native Architecture). يحقق النظام التوسع الأفقي العالي والتسامح الكامل مع الأخطاء دون وجود أي نقطة فشل مفردة (No Single Point of Failure)."),
        body_style
    ))
    story.append(Paragraph(
        ar("<b>القرار المعماري الاستراتيجي (أين ولماذا تم تطبيق التوسع الأفقي؟):</b><br/>"
           "استناداً إلى <b>السلايد رقم 5 من ملف متطلبات المشروع</b>، تم تصنيف <b>خدمة المستودع (Laravel Inventory Microservice)</b> "
           "صراحةً ضمن <b>الخدمات المشتركة (Shared Services)</b> إلى جانب قواعد البيانات ووسيط الرسائل (MongoDB, Redis, RabbitMQ, Soketi). "
           "لذلك، تم تطبيق التوسع الأفقي (Scale-Out) على الطبقات الأكثر استهلاكاً لحركة المرور والمعالجة التراكمية:<br/>"
           "• <b>بوابة الدخول وموزع الأحمال (Nginx Reverse Proxy):</b> يعمل كمدخل وبوابة وحيدة على المنفذ 8000 لتوزيع الطلبات.<br/>"
           "• <b>عنقود خوادم التطبيق (Node.js API Cluster):</b> 3 نسخ متطابقة (<code>backend-1</code>, <code>backend-2</code>, <code>backend-3</code>) "
           "لمعالجة طلبات REST API وتفويض عمليات المستودع داخلياً عبر gRPC.<br/>"
           "• <b>عنقود معالجة المهام الخلفية (Background Workers Cluster):</b> 3 نسخ مستقلة (<code>email-worker-1</code>, <code>email-worker-2</code>, "
           "<code>email-worker-3</code>) تتنافس على طابور RabbitMQ لمعالجة وتأكيد إرسال البريد الإلكتروني دون تكرار."),
        body_style
    ))

    # Container Table (13 Containers)
    cluster_nodes = [
        [Paragraph(ar("نمط التوسع"), table_header_style), Paragraph(ar("المنفذ والشبكة"), table_header_style), Paragraph(ar("الدور والوظيفة في النظام"), table_header_style), Paragraph(ar("اسم الحاوية"), table_header_style)],
        [Paragraph(ar("بوابة دخول موحدة"), table_cell_center), Paragraph("0.0.0.0:8000 -> 80", table_cell_center), Paragraph(ar("موازن أحمال وبوابة عكسية Nginx 1.31"), table_cell_style), Paragraph("<code>tic-nginx</code>", table_cell_style)],
        [Paragraph(ar("توسع أفقي (Stateless)"), table_cell_center), Paragraph(ar("داخلي: 8000"), table_cell_center), Paragraph(ar("نسخة تطبيق Node.js الأولى"), table_cell_style), Paragraph("<code>tic-backend-1</code>", table_cell_style)],
        [Paragraph(ar("توسع أفقي (Stateless)"), table_cell_center), Paragraph(ar("داخلي: 8000"), table_cell_center), Paragraph(ar("نسخة تطبيق Node.js الثانية"), table_cell_style), Paragraph("<code>tic-backend-2</code>", table_cell_style)],
        [Paragraph(ar("توسع أفقي (Stateless)"), table_cell_center), Paragraph(ar("داخلي: 8000"), table_cell_center), Paragraph(ar("نسخة تطبيق Node.js الثالثة"), table_cell_style), Paragraph("<code>tic-backend-3</code>", table_cell_style)],
        [Paragraph(ar("عمال متنافسون"), table_cell_center), Paragraph("AMQP internal", table_cell_center), Paragraph(ar("عامل معالجة البريد الأول"), table_cell_style), Paragraph("<code>tic-email-worker-1</code>", table_cell_style)],
        [Paragraph(ar("عمال متنافسون"), table_cell_center), Paragraph("AMQP internal", table_cell_center), Paragraph(ar("عامل معالجة البريد الثاني"), table_cell_style), Paragraph("<code>tic-email-worker-2</code>", table_cell_style)],
        [Paragraph(ar("عمال متنافسون"), table_cell_center), Paragraph("AMQP internal", table_cell_center), Paragraph(ar("عامل معالجة البريد الثالث"), table_cell_style), Paragraph("<code>tic-email-worker-3</code>", table_cell_style)],
        [Paragraph(ar("خدمة مشتركة (Slide 5)"), table_cell_center), Paragraph("50051 / 8001", table_cell_center), Paragraph(ar("خدمة المستودع Laravel gRPC"), table_cell_style), Paragraph("<code>tic-inventory</code>", table_cell_style)],
        [Paragraph(ar("خدمة مشتركة (كاش وأقفال)"), table_cell_center), Paragraph("6379", table_cell_center), Paragraph(ar("ذاكرة الكاش المركزية والأقفال Redis"), table_cell_style), Paragraph("<code>tic-redis</code>", table_cell_style)],
        [Paragraph(ar("خدمة مشتركة (وسيط رسائل)"), table_cell_center), Paragraph("5672 / 15672", table_cell_center), Paragraph(ar("وسيط الرسائل RabbitMQ ولوحة التحكم"), table_cell_style), Paragraph("<code>tic-rabbitmq</code>", table_cell_style)],
        [Paragraph(ar("خدمة مشتركة (Realtime)"), table_cell_center), Paragraph("6001", table_cell_center), Paragraph(ar("خادم WebSockets عبر Pusher Protocol"), table_cell_style), Paragraph("<code>tic-soketi</code>", table_cell_style)],
        [Paragraph(ar("خدمة مشتركة (بيانات)"), table_cell_center), Paragraph("27017", table_cell_center), Paragraph(ar("قاعدة بيانات المستندات MongoDB"), table_cell_style), Paragraph("<code>tic-mongo</code>", table_cell_style)],
    ]
    t_cluster = Table(cluster_nodes, colWidths=[105, 105, 180, 114])
    t_cluster.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), SECONDARY),
        ('BOX', (0,0), (-1,-1), 1, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, LIGHT_BG]),
        ('TOPPADDING', (0,0), (-1,-1), 3),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3),
        ('LEFTPADDING', (0,0), (-1,-1), 5),
        ('RIGHTPADDING', (0,0), (-1,-1), 5),
    ]))
    story.append(t_cluster)
    story.append(Spacer(1, 10))

    # =========================================================================
    # SECTION 2: موازنة الأحمال وسياسات التحمل
    # =========================================================================
    story.append(Paragraph(ar("2. موازنة الأحمال وسياسات التحمل (Load Balancing & High Availability)"), h1_style))
    story.append(Paragraph(
        ar("يعمل Nginx كنقطة دخول وحيدة، حيث يستقبل طلبات الـ HTTP ويوجهها وفق استراتيجيات موازنة مدروسة مع رصد حي لحالة الخوادم:"),
        body_style
    ))

    # Strategies Table
    strat_data = [
        [Paragraph(ar("العيوب والمخاطر"), table_header_style), Paragraph(ar("الميزات والملاءمة الهندسية"), table_header_style), Paragraph(ar("آلية العمل"), table_header_style), Paragraph(ar("الخوارزمية"), table_header_style)],
        [Paragraph(ar("لا يراعي تفاوت ثقل زمن معالجة الطلبات."), table_cell_style),
         Paragraph(ar("توزيع متكافئ وعادل 100% للطلبات المتشابهة في النظم Stateless."), table_cell_style),
         Paragraph(ar("توزيع دوري متسلسل متساوٍ (1 -> 2 -> 3 -> 1)."), table_cell_style),
         Paragraph(ar("<b>Round-Robin</b><br/>(الافتراضي)"), table_cell_center)],
        [Paragraph(ar("في أوقات الخمول التام قد يفضل الخادم الأول."), table_cell_style),
         Paragraph(ar("الأمثل لبيئات Node.js عند تفاوت أزمنة المعالجة لمنع اختناق الـ Event Loop."), table_cell_style),
         Paragraph(ar("توجيه الطلب للنسخة الأقل بالاتصالات النشطة الحالية."), table_cell_style),
         Paragraph(ar("<b>Least Connections</b><br/><code>least_conn</code>"), table_cell_center)],
        [Paragraph(ar("<b>خطر الـ NAT:</b> يوجه جميع مستخدمي الجامعة أو الشركة لنفس الخادم ويغرقه!"), table_cell_style),
         Paragraph(ar("مفيد فقط في الخوادم القديمة ذات الجلسات التخزينية Stateful."), table_cell_style),
         Paragraph(ar("ربط الـ IP الخاص بالعميل بنسخة خادم ثابتة."), table_cell_style),
         Paragraph(ar("<b>IP Hash</b><br/><code>ip_hash</code>"), table_cell_center)],
    ]
    t_strat = Table(strat_data, colWidths=[130, 154, 120, 100])
    t_strat.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), PRIMARY),
        ('BOX', (0,0), (-1,-1), 1, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, LIGHT_BG]),
        ('TOPPADDING', (0,0), (-1,-1), 3),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3),
        ('LEFTPADDING', (0,0), (-1,-1), 5),
        ('RIGHTPADDING', (0,0), (-1,-1), 5),
    ]))
    story.append(t_strat)
    story.append(Spacer(1, 8))

    story.append(Paragraph(
        ar("<b>إعدادات التحمل الفائق في Nginx (Zero-Downtime Directives):</b><br/>"
           "تم تضمين توجيهات Nginx المتقدمة لضمان الاستمرارية التامة:<br/>"
           "• <code>max_fails=1 fail_timeout=5s;</code>: عزل فوري لأي خادم لا يستجيب من أول محاولة لمدة 5 ثوانٍ.<br/>"
           "• <code>proxy_next_upstream error timeout http_500 http_502 http_503 http_504;</code>: تحويل الطلب فوراً وبشكل شفاف لنسخة سليمة في حال فشل الاتصال.<br/>"
           "• <code>keepalive 32;</code>: الحفاظ على اتصالات TCP مفتوحة لتسريع الأداء وتقليل زمن الـ Handshake."),
        body_style
    ))
    story.append(Spacer(1, 8))

    # =========================================================================
    # SECTION 3: معالجة الجلسات والمهام الخلفية دون تكرار
    # =========================================================================
    story.append(Paragraph(ar("3. معالجة الجلسات والمهام الخلفية دون تكرار (Stateless & SAGA Idempotency)"), h1_style))
    story.append(Paragraph(
        ar("<b>أ. الجلسات في بيئة موزعة (Stateless Sessions):</b><br/>"
           "النظام <b>Stateless بالكامل</b>. لا تُخزن جلسات المستخدمين في ذاكرة خادم Node محلي، بل نعتمد على <b>Stateless JWT Tokens</b> "
           "المشفرة رقمياً والمحفوظة لدى العميل، مع تخزين الكاش والرموز الملغاة (Blacklist) في <b>Redis مشترك</b> تصل إليه جميع نسخ الـ Backend بالتساوي. "
           "هذا يلغي الحاجة لـ Sticky Sessions ويسمح لأي نسخة بالرد على أي مستخدم في أي لحظة دون فقدان تسجيل الدخول.<br/>"
           "<b>ب. نمط العمال المتنافسين (Competing Consumers Pattern):</b><br/>"
           "تتصل النسخ الثلاث من العمال (<code>worker-1/2/3</code>) بطابور واحد في RabbitMQ (<code>order_email_queue</code>). "
           "وبتفعيل <code>channel.prefetch(1)</code>، يسلم RabbitMQ كل رسالة لعامل واحد فقط ينتظر تأكيده اليدوي (ACK).<br/>"
           "<b>ج. قفل الـ Idempotency لمنع التكرار (Zero-Duplicate Emails):</b><br/>"
           "قبل استدعاء مزود البريد، يفحص العامل وجود المفتاح <code>email:sent:${orderId}</code> في Redis. "
           "إذا وُجد المفتاح، يتم تجاهل الإرسال المكرر فوراً وتأكيد الرسالة. وعند نجاح الإرسال، يُخزن المفتاح بـ TTL لمدة 24 ساعة (86,400 ثانية)."),
        body_style
    ))
    story.append(Spacer(1, 8))

    # =========================================================================
    # SECTION 4: النتائج التجريبية المؤتمتة بالأرقام
    # =========================================================================
    story.append(Paragraph(ar("4. النتائج التجريبية المؤتمتة بالأرقام (Empirical Benchmarks)"), h1_style))

    proof_data = [
        [Paragraph(ar("اختبار السقوط والـ Failover (60 طلباً)"), table_header_style), Paragraph(ar("اختبار توزيع الأحمال (500 طلب)"), table_header_style), Paragraph(ar("المؤشر التجريبي"), table_header_style)],
        [Paragraph("<b>60 requests</b>", table_cell_center), Paragraph("<b>500 requests</b>", table_cell_center), Paragraph(ar("إجمالي الطلبات المرسلة"), table_cell_style)],
        [Paragraph(ar("<b>60 / 60 (نجاح 100% Zero-Downtime)</b>"), table_cell_center), Paragraph(ar("<b>500 / 500 (نجاح 100%)</b>"), table_cell_center), Paragraph(ar("الطلبات الناجحة (200 OK)"), table_cell_style)],
        [Paragraph(ar("<b>0 (صفر طلب ساقط)</b>"), table_cell_center), Paragraph(ar("<b>0 (صفر طلب ساقط)</b>"), table_cell_center), Paragraph(ar("الطلبات المفقودة أو الساقطة"), table_cell_style)],
        [Paragraph("1.98s (30.3 req/sec)", table_cell_center), Paragraph("13.37s (37.4 req/sec)", table_cell_center), Paragraph(ar("زمن التنفيذ والإنتاجية"), table_cell_style)],
        [Paragraph(ar("<b>29 طلباً (48.3%)</b>"), table_cell_center), Paragraph(ar("<b>167 طلباً (33.4%)</b>"), table_cell_center), Paragraph("<code>backend-1</code> " + ar("الطلبات المخدومة من"), table_cell_style)],
        [Paragraph(ar("<b>0 طلبات (Offline - تم تجاوزه)</b>"), table_cell_center), Paragraph(ar("<b>166 طلباً (33.2%)</b>"), table_cell_center), Paragraph("<code>backend-2</code> " + ar("الطلبات المخدومة من"), table_cell_style)],
        [Paragraph(ar("<b>31 طلباً (51.7%)</b>"), table_cell_center), Paragraph(ar("<b>167 طلباً (33.4%)</b>"), table_cell_center), Paragraph("<code>backend-3</code> " + ar("الطلبات المخدومة من"), table_cell_style)],
    ]
    t_proof = Table(proof_data, colWidths=[177, 177, 150])
    t_proof.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), SUCCESS),
        ('BOX', (0,0), (-1,-1), 1, BORDER_COLOR),
        ('INNERGRID', (0,0), (-1,-1), 0.5, BORDER_COLOR),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, LIGHT_BG]),
        ('TOPPADDING', (0,0), (-1,-1), 3),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3),
        ('LEFTPADDING', (0,0), (-1,-1), 5),
        ('RIGHTPADDING', (0,0), (-1,-1), 5),
    ]))
    story.append(t_proof)
    story.append(Spacer(1, 8))

    story.append(Paragraph(
        ar("<b>نتائج اختبار العمال والـ Idempotency:</b><br/>"
           "• <b>التوزيع العادل:</b> تم توزيع 6 مهام بالتساوي: <code>worker-1</code>: مهمتان، <code>worker-2</code>: مهمتان، <code>worker-3</code>: مهمتان.<br/>"
           "• <b>قفل الـ Idempotency:</b> عند إعادة إرسال الطلب المكرر <code>M5_ORDER_1</code>، تصدى له <code>worker-3</code> وتعرف على المفتاح في Redis ومنع الإرسال المكرر مسجلاً في السجل:<br/>"
           "<i>'🛡️ [EmailWorker:worker-3] Order #M5_ORDER_1 email was ALREADY delivered! Skipping duplicate delivery.'</i>"),
        body_style
    ))

    # =========================================================================
    # SECTION 5: دليل المناقشة الشامل للأسئلة الشفوية المتوقعة
    # =========================================================================
    story.append(PageBreak())
    story.append(Paragraph(ar("5. دليل المناقشة الشامل للأسئلة الشفوية المتوقعة (Senior Defense Q&A)"), h1_style))
    story.append(Paragraph(
        ar("دليل شامل للأسئلة المتوقعة من لجنة المناقشة بالجامعة مع الصياغة الهندسية الاحترافية المعتمدة على السلايدات:"),
        body_style
    ))
    story.append(Spacer(1, 4))

    qas = [
        (ar("س1: ما هو الفرق الجوهري بين التوسع الرأسي (Vertical Scaling) والتوسع الأفقي (Horizontal Scaling)؟ ولماذا اخترتم التوسع الأفقي؟"),
         ar("<b>الإجابة الهندسية:</b> التوسع الرأسي (Scale-Up) يعني زيادة موارد الخادم نفسه (CPU/RAM). عيوبه: وجود سقف عتادي لا يمكن تجاوزه (Hardware Limit)، التكلفة الباهظة طردياً، وحتمية انقطاع الخدمة (Downtime) أثناء الترقية، مع بقاء الخادم كنقطة فشل وحيدة (SPOF). أما التوسع الأفقي (Scale-Out) فيعني إضافة نسخ خوادم جديدة (Replicas) تعمل بالتوازي. مزاياه: مرونة لانهائية، تشغيل على عتاد اقتصادي، واستمرارية النظام بنسبة 100% دون توقف عند سقوط أي نسخة.")),

        (ar("س2: لماذا تم تطبيق التوسع الأفقي على مشروع Node.js والـ Workers دون خدمة Laravel Inventory؟"),
         ar("<b>الإجابة الهندسية:</b> وفقاً للمخطط المعتمد في السلايد رقم 5 من ملف متطلبات المشروع، تم تصنيف 'خدمة المستودع' (Inventory Microservice) صراحةً ضمن 'الخدمات المشتركة' (Shared Services) التي تخدم النظام ككل، تماماً مثل MongoDB و Redis و RabbitMQ. الـ Node.js API هي الواجهة العامة التي تستقبل حركة المرور العالية من آلاف المستخدمين (High Ingress Traffic)، والـ Workers يعالجون طوابير البريد التراكمية، بينما خدمة المستودع تتصل بقاعدة MySQL منفصلة وتستقبل نداءات gRPC داخلية سريعة وخفيفة.")),

        (ar("س3: ما هي خوارزمية موازنة الحمل المستخدمة في Nginx؟ وما سبب تفضيلها؟"),
         ar("<b>الإجابة الهندسية:</b> يدعم Nginx خوارزميات Round-Robin و Least-Connections و IP-Hash. في اختباراتنا الموزعة استخدمنا Round-Robin لضمان التوزيع المتكافئ التام (33.3% لكل نسخة) على الطلبات السريعة المتتالية. بينما في بيئات الإنتاج الفعلية التي تتفاوت فيها أزمنة المعالجة (Heavy vs Light endpoints)، تُعد خوارزمية least_conn الأفضل لأنها توجه الطلب للنسخة الأقل انشغالاً بالاتصالات النشطة، مما يمنع اختناق الـ Event Loop في Node.js. كما تجنبنا ip_hash لأنها في بيئة الجامعات أو الشركات (حيث يخرج مئات المستخدمين من نفس الـ NAT IP) ستقوم بتوجيه جميع الطلاب لنفس النسخة وإغراقها!")),

        (ar("س4: كيف يتعامل النظام الموزع مع جلسات المستخدمين (Session Management) دون فقدان تسجيل الدخول؟"),
         ar("<b>الإجابة الهندسية:</b> تم بناء النظام ليكون <b>Stateless بالكامل</b>. جلسة المستخدم لا تُخزن محلياً في ذاكرة الخادم (RAM) إطلاقاً، بل نعتمد على <b>Stateless JWT Tokens</b> المشفرة رقمياً والمحفوظة لدى العميل، مع تخزين الكاش والرموز الملغاة في <b>Redis Cache مشترك</b> تصل إليه جميع نسخ الـ Backend بالتساوي. هذا يلغي الحاجة لـ Sticky Sessions ويسمح لأي نسخة بالرد على أي مستخدم في أي لحظة.")),

        (ar("س5: عند تشغيل 3 Workers على نفس الطابور، كيف نضمن عدم إرسال نفس البريد الإلكتروني للمستخدم مرتين؟"),
         ar("<b>الإجابة الهندسية:</b> نطبق استراتيجية الأمان الثنائي (Two-Tier Guard):<br/>"
            "1. <b>Competing Consumers Pattern في RabbitMQ:</b> عند تفعيل channel.prefetch(1)، يسلم وسيط الرسائل كل رسالة لعامل واحد حصراً وينتظر تأكيده (ACK).<br/>"
            "2. <b>SAGA Idempotency عبر Redis:</b> يقوم العامل قبل الإرسال بالتحقق من وجود المفتاح email:sent:${orderId} في Redis. إذا وُجد، يتجاهل العامل الرسالة فوراً. وعند نجاح الإرسال، يُسجل المفتاح بـ TTL لمدة 24 ساعة، مما يضمن معالجة الرسالة مرة واحدة فقط حتى في حالات إعادة الإرسال.")),

        (ar("س6: كيف يحقق Nginx التسامح مع الأخطاء (Fault Tolerance) وماذا يحدث عند سقوط حاوية فجأة؟"),
         ar("<b>الإجابة الهندسية:</b> نستخدم توجيهات Nginx التالية داخل الـ upstream:<br/>"
            "<code>max_fails=1 fail_timeout=5s;</code> و <code>proxy_next_upstream error timeout http_502 http_503 http_504;</code>.<br/>"
            "عند توقف حاوية (مثل tic-backend-2)، يرصد Nginx فشل أول محاولة في أجزاء من الثانية، ويقوم فوراً وبشكل شفاف للمستخدم بإعادة توجيه نفس الطلب إلى نسخة سليمة أخرى، محققاً Zero Downtime بنسبة نجاح 100% كما أثبتت التجربة العملية على 60 طلباً.")),

        (ar("س7: كيف نمنع ضياع مهام البريد في حال توقف جميع خوادم الـ Workers فجأة؟"),
         ar("<b>الإجابة الهندسية:</b> نستخدم نمط <b>Message Durability & Manual ACK</b>. الرسائل تُنشر بخاصية persistent: true لتُكتب على قرص تخزين RabbitMQ، والطابور مُعرّف كـ durable: true. والأهم أن العامل لا يُرسل إشعار الاستلام (ACK) إلا بعد اكتمال إرسال البريد بنجاح عبر SMTP. إذا مات العامل أثناء المعالجة، يُعيد RabbitMQ طرح الرسالة في الطابور تلقائياً ليلتقطها عامل آخر.")),

        (ar("س8: ماذا يحدث إذا كان بريد المستخدم غير صالح ومرفوض نهائياً من مزود الـ SMTP؟"),
         ar("<b>الإجابة الهندسية:</b> يدخل نظام <b>Dead Letter Queue (DLQ)</b>. يحاول العامل إرسال البريد لـ 3 محاولات (Retries) مع تتبع x-retry-count. عند استنفاد المحاولات، يُرسل العامل أمر nack(requeue: false) ليقوم وسيط RabbitMQ بنقل الرسالة تلقائياً عبر orders.dlx إلى طابور الرسائل الميتة orders_email_dlq، مع إرسال إشعار للمستخدم، ودون التراجع عن كميات المستودع المحجوزة لأن الطلب التجاري ناجح.")),

        (ar("س9: ما هي الأدوات المستخدمة في إثبات الأداء عملياً وما هي نتائج الـ 500 طلب؟"),
         ar("<b>الإجابة الهندسية:</b> تم بناء سكربت اختباري مؤتمت بالكامل (PowerShell & REST API) أرسل 500 طلب عبر منفذ موازن الأحمال (8000).<br/>"
            "النتائج المسجلة:<br/>"
            "• معدل النجاح: 500 من 500 بنسبة 100% دون أي طلب ساقط.<br/>"
            "• التوزيع: النسخة الأولى 167 (33.4%)، النسخة الثانية 166 (33.2%)، النسخة الثالثة 167 (33.4%).<br/>"
            "• الإنتاجية: 37.4 طلب/ثانية بزمن إجمالي 13.37 ثانية.")),

        (ar("س10: لو أردنا التوسع في المستقبل إلى 10 خوادم Backend، ما الذي نحتاجه برمجياً؟"),
         ar("<b>الإجابة الهندسية:</b> بفضل التصميم المعماري (Containerized & Stateless)، لا نحتاج لتعديل سطر واحد في كود التطبيق! كل ما يتطلبه الأمر هو إضافة أسطر النسخ الجديدة في ملف docker-compose.yml وتحديث قائمة upstream في nginx.conf، أو استخدام أداة أوركسترا مثل Kubernetes / Docker Swarm بالأمر البسيط: docker compose up --scale backend=10."))
    ]

    for q, a in qas:
        story.append(Paragraph(q, qa_q_style))
        story.append(Paragraph(a, qa_a_style))
        story.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#E2E8F0"), spaceAfter=5, spaceBefore=3))

    doc.build(story, canvasmaker=NumberedCanvas)
    print(f"PDF Report successfully built: {filename}")

    # Copy to Brain Artifacts directory
    brain_dir = r"C:\Users\micha\.gemini\antigravity\brain\7de8adfa-bd14-4c6b-9ebf-202234315ca5"
    if os.path.exists(brain_dir):
        dest_pdf = os.path.join(brain_dir, os.path.basename(filename))
        shutil.copyfile(filename, dest_pdf)
        print(f"Copied PDF to artifact directory: {dest_pdf}")

if __name__ == "__main__":
    out_pdf = "Milestone_5_Comprehensive_Report.pdf"
    if len(sys.argv) > 1:
        out_pdf = sys.argv[1]
    build_pdf(out_pdf)
