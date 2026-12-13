import { NextResponse } from 'next/server'

/**
 * ضغط ذكي لبيانات مساحة العمل حتى لا تتجاوز حد التوكنز (TPM) على Groq
 * مع الحفاظ على أسماء الأعمدة، المؤشرات (KPIs)، التوصيات، وعينة مركزة من البيانات.
 */
function buildCompactContext(workspaceContext: any): string {
  if (!workspaceContext || typeof workspaceContext !== 'object') return '{}'

  const compact: Record<string, any> = {
    workspaceName: workspaceContext.workspaceName || workspaceContext.name || 'Workspace',
    totalFiles: workspaceContext.totalFiles || (Array.isArray(workspaceContext.files) ? workspaceContext.files.length : 0),
    totalRows: workspaceContext.totalRows || 0,
  }

  // إذا كان هناك ملف نشط محدد حالياً نعطيه الأولوية
  if (workspaceContext.activeFile) {
    const af = workspaceContext.activeFile
    compact.activeFile = {
      name: af.name || af.fileName,
      rowCount: af.rowCount,
      columns: Array.isArray(af.columns) ? af.columns.slice(0, 20) : af.columnNames?.slice(0, 20),
      kpis: af.kpis,
      insights: Array.isArray(af.insights) ? af.insights.slice(0, 5) : undefined,
      sampleRows: Array.isArray(af.actualDataRows || af.sampleRows)
        ? (af.actualDataRows || af.sampleRows).slice(0, 5)
        : undefined,
    }
  }

  // تلخيص باقي الملفات في المساحة (بحد أقصى 8 ملفات وبدون إرسال عشرات الصفوف لكل ملف)
  if (Array.isArray(workspaceContext.files)) {
    compact.files = workspaceContext.files.slice(0, 8).map((f: any, idx: number) => ({
      name: f.name || f.fileName,
      rowCount: f.rowCount,
      columns: Array.isArray(f.columns) ? f.columns.slice(0, 15) : f.columnNames?.slice(0, 15),
      kpis: f.kpis,
      topInsights: Array.isArray(f.insights)
        ? f.insights.slice(0, 3).map((i: any) => i.title || i)
        : undefined,
      // إرسال 3 صفوف فقط لأحدث 3 ملفات لتوفير التوكنز
      sampleRows:
        idx < 3 && Array.isArray(f.actualDataRows || f.sampleRows)
          ? (f.actualDataRows || f.sampleRows).slice(0, 3)
          : undefined,
    }))
  } else {
    // في حال كانت بنية workspaceContext مختلفة، ننسخ الحقول الأساسية ونقص المصفوفات الطويلة
    for (const [key, val] of Object.entries(workspaceContext)) {
      if (key === 'activeFile' || key === 'files') continue
      if (Array.isArray(val)) {
        compact[key] = val.slice(0, 5)
      } else {
        compact[key] = val
      }
    }
  }

  // ضمان صارم ألا يتعدى النص 9,500 حرف (~2,800 توكن) مهما كبر حجم الملفات
  const serialized = JSON.stringify(compact)
  if (serialized.length <= 9500) return serialized
  return serialized.slice(0, 9500) + '... [truncated for token limit]'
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
      // تجاهل خطأ جلب قائمة الموديلات واستخدم القائمة الافتراضية
    }

    // ترتيب الموديلات الأعلى في حد التوكنز (TPM) والأكثر استقراراً وسرعة على Groq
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

    const compactContextStr = buildCompactContext(workspaceContext)

    const systemPrompt = `أنت مستشار ذكاء اصطناعي ومحلل بيانات خبير مستقل (بمستوى ChatGPT / Claude).
لديك في السياق أدناه ملخص البيانات الفعلية (أسماء الأعمدة، المؤشرات، والعينات الحقيقية) المستخرجة من ملفات المستخدم.

مهمتك وطريقة ردك:
1. **اقرأ الجدول والأرقام الحقيقية مباشرة:** عند سؤالك عن أي ملف، انظر إلى أسماء الأعمدة والمؤشرات والصفوف الفعلية، واستنتج منها أنماطاً، علاقات، فروقاً، نقاط قوة وضعف، وتفسيرات منطقية للأرقام الموجودة أمامك.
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