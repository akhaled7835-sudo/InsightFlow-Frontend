import { NextResponse } from 'next/server'

/**
 * استخراج ذكي وشامل لجميع الملفات/المشاريع داخل workspaceContext مهما كان اسم المصفوفة أو الحقول
 * مع تقديم الملف الذي يسأل عنه المستخدم وإدراج ملخص جميع الملفات دون تجاوز حد التوكنز.
 */
function buildCompactContext(workspaceContext: any, userMessage: string = ''): string {
  if (!workspaceContext || typeof workspaceContext !== 'object') return '{}'

  const msgLower = userMessage.toLowerCase()
  const keywords = msgLower
    .replace(/[^\w\u0600-\u06FF\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (w) =>
        w.length >= 3 &&
        !['ملف', 'بيانات', 'تحليل', 'ماذا', 'حدث', 'file', 'data', 'what', 'about', 'sales'].includes(w)
    )

  const getLabel = (obj: any): string => {
    if (!obj || typeof obj !== 'object') return ''
    return String(
      obj.projectName || obj.title || obj.name || obj.fileName || obj.datasetName || obj.label || ''
    )
  }

  const isMentioned = (obj: any): boolean => {
    if (keywords.length === 0) return false
    const str = JSON.stringify(obj).slice(0, 400).toLowerCase()
    return keywords.some((kw) => str.includes(kw))
  }

  const formatItem = (item: any, detailed: boolean) => {
    if (!item || typeof item !== 'object') return item
    const cols = item.columns || item.columnNames || item.headers
    const rows = item.actualDataRows || item.sampleRows || item.rows || item.previewRows
    const ins = item.insights || item.recommendations

    return {
      title: getLabel(item) || undefined,
      fileName: item.fileName || item.name || undefined,
      rowCount: item.rowCount || item.totalRows || undefined,
      columns: detailed && Array.isArray(cols) ? cols.slice(0, 20) : undefined,
      kpis: item.kpis || item.metrics || undefined,
      insights: Array.isArray(ins)
        ? ins.slice(0, detailed ? 4 : 2).map((i: any) => (typeof i === 'string' ? i : i.title || i))
        : undefined,
      sampleRows: detailed && Array.isArray(rows) ? rows.slice(0, 4) : undefined,
    }
  }

  const compact: Record<string, any> = {}

  for (const [key, val] of Object.entries(workspaceContext)) {
    if (Array.isArray(val)) {
      // ترتيب عناصر المصفوفة بحيث يكون العنصر المطابق لسؤال المستخدم أولاً
      const sorted = [...val].sort((a, b) => (isMentioned(b) ? 1 : 0) - (isMentioned(a) ? 1 : 0))
      compact[key] = sorted.map((item, idx) => {
        const matched = isMentioned(item)
        return formatItem(item, matched || idx < 2)
      })
    } else if (val && typeof val === 'object') {
      compact[key] = formatItem(val, true)
    } else {
      compact[key] = val
    }
  }

  const serialized = JSON.stringify(compact)
  if (serialized.length <= 11500) return serialized
  return serialized.slice(0, 11500) + '... [truncated]'
}

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GROQ_API_KEY
    if (!apiKey) {
      return NextResponse.json(
        { error: 'مفتاح GROQ_API_KEY غير مضاف في إعدادات البيئة.' },
        { status: 500 }
      )
    }

    const { message, history = [], workspaceContext } = await req.json()

    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'الرسالة مطلوبة.' }, { status: 400 })
    }

    let availableIds: string[] = []
    try {
      const modelsRes = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
      })
      if (modelsRes.ok) {
        const modelsData = await modelsRes.json()
        availableIds = (modelsData?.data || [])
          .map((m: any) => m.id)
          .filter(
            (id: string) =>
              id &&
              !id.includes('whisper') &&
              !id.includes('guard') &&
              !id.includes('tts') &&
              !id.includes('orpheus') &&
              !id.includes('safeguard')
          )
      }
    } catch {
      // تجاهل
    }

    const preferredOrder = [
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
      'qwen/qwen3-32b',
      'gemma2-9b-it',
      'groq/compound-mini',
      'groq/compound',
    ]

    const prioritizedModels = [
      ...preferredOrder.filter((id) => availableIds.includes(id)),
      ...availableIds.filter((id) => !preferredOrder.includes(id)),
    ]

    const modelsToTry =
      prioritizedModels.length > 0
        ? prioritizedModels.slice(0, 4)
        : ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant']

    const compactContextStr = buildCompactContext(workspaceContext, message)

    const systemPrompt = `أنت مستشار ذكاء اصطناعي ومحلل بيانات خبير مستقل (بمستوى ChatGPT / Claude).
لديك في السياق أدناه ملخص البيانات الفعلية (أسماء المشاريع والملفات، الأعمدة، المؤشرات، والعينات الحقيقية) المستخرجة من مساحة عمل المستخدم.

مهمتك وطريقة ردك:
1. **اقرأ الجدول والأرقام الحقيقية مباشرة:** عند سؤالك عن أي ملف أو مشروع، ابحث عنه في السياق أدناه (سواء في عنوان المشروع title أو اسم الملف fileName)، وانظر إلى أسماء الأعمدة والمؤشرات (kpis) والتوصيات والصفوف الفعلية، واستنتج منها أنماطاً، علاقات، فروقاً، نقاط قوة وضعف، وتفسيرات منطقية للأرقام الموجودة أمامك.
2. **تصرّف كخبير مستقل:** لا تشرح للمستخدم كيفية استخدام أزرار الموقع أو القوائم (لا تقل "اذهب لصفحة كذا" أو "ارفع الملف")، ولا تكرر نصوص التقارير التلقائية الجامدة. أجب مباشرة في صميم البيانات والموضوع كمحلل محترف.
3. **التنسيق:** لا تستخدم جداول Markdown عريضة (Tables). استخدم فقرات قصيرة ونقاطاً مرقمة واضحة باللغة العربية، واجعل الإجابة مركزة ومكتملة (150 - 250 كلمة).

البيانات الفعلية لملفات المستخدم:
${compactContextStr}`

    const formattedMessages = [
      { role: 'system', content: systemPrompt },
      ...history
        .filter((m: any) => m.id !== 'welcome')
        .slice(-4)
        .map((m: any) => ({
          role: m.sender === 'user' ? 'user' : 'assistant',
          content: String(m.text || '').slice(0, 1000),
        })),
      { role: 'user', content: message.slice(0, 1500) },
    ]

    let data: any = null
    let okResponse = false
    let lastStatus = 500

    for (const modelName of modelsToTry) {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: modelName,
          messages: formattedMessages,
          temperature: 0.4,
          max_tokens: 1000,
        }),
      })

      data = await response.json()
      lastStatus = response.status

      if (response.ok) {
        okResponse = true
        break
      }
    }

    if (!okResponse) {
      console.error('Groq API Error:', data)
      return NextResponse.json(
        { error: data?.error?.message || 'حدث خطأ أثناء الاتصال بالمساعد الذكي.' },
        { status: lastStatus }
      )
    }

    const choice = data?.choices?.[0]?.message
    const rawContent: string = choice?.content || ''
    const cleanedReply = rawContent.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()

    const sources: Array<{ title: string; url: string }> = []
    const seenUrls = new Set<string>()
    const executedTools = choice?.executed_tools || []

    for (const tool of executedTools) {
      const results = tool?.search_results?.results || []
      for (const r of results) {
        if (r?.url && !seenUrls.has(r.url)) {
          seenUrls.add(r.url)
          sources.push({
            title: r.title || r.url,
            url: r.url,
          })
        }
      }
    }

    return NextResponse.json({
      reply: cleanedReply || 'لم أتمكن من صياغة إجابة، حاول مرة أخرى.',
      sources: sources.slice(0, 4),
    })
  } catch (error: any) {
    console.error('Copilot route error:', error)
    return NextResponse.json({ error: 'حدث خطأ داخلي في الخادم.' }, { status: 500 })
  }
}