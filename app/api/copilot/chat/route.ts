import { NextResponse } from 'next/server'

/**
 * ضغط ذكي لبيانات مساحة العمل مع إعطاء الأولوية للملف الذي يسأل عنه المستخدم
 * وتضمين قائمة جميع الملفات في المساحة دون تجاوز حد التوكنز (TPM) على Groq.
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
        !['ملف', 'بيانات', 'تحليل', 'ماذا', 'حدث', 'file', 'data', 'what', 'about'].includes(w)
    )

  const isFileMentioned = (fileObj: any): boolean => {
    if (keywords.length === 0) return false
    const searchable = `${fileObj?.name || ''} ${fileObj?.fileName || ''} ${fileObj?.title || ''}`.toLowerCase()
    return keywords.some((kw) => searchable.includes(kw))
  }

  const compact: Record<string, any> = {
    workspaceName: workspaceContext.workspaceName || workspaceContext.name || 'Workspace',
    totalFiles:
      workspaceContext.totalFiles ||
      (Array.isArray(workspaceContext.files) ? workspaceContext.files.length : 0),
    totalRows: workspaceContext.totalRows || 0,
  }

  // 1. الملف النشط حالياً في لوحة التحكم
  if (workspaceContext.activeFile) {
    const af = workspaceContext.activeFile
    compact.activeFile = {
      name: af.name || af.fileName || af.title,
      rowCount: af.rowCount,
      columns: Array.isArray(af.columns) ? af.columns.slice(0, 20) : af.columnNames?.slice(0, 20),
      kpis: af.kpis,
      insights: Array.isArray(af.insights) ? af.insights.slice(0, 5) : undefined,
      sampleRows: Array.isArray(af.actualDataRows || af.sampleRows)
        ? (af.actualDataRows || af.sampleRows).slice(0, 5)
        : undefined,
    }
  }

  // 2. ترتيب جميع الملفات بحيث يكون الملف المذكور في سؤال المستخدم هو الأول دائماً
  if (Array.isArray(workspaceContext.files)) {
    const sortedFiles = [...workspaceContext.files].sort((a, b) => {
      const aMatch = isFileMentioned(a) ? 1 : 0
      const bMatch = isFileMentioned(b) ? 1 : 0
      return bMatch - aMatch
    })

    compact.allFilesSummary = sortedFiles.map((f: any, idx: number) => {
      const matched = isFileMentioned(f)
      const isDetailed = matched || idx < 2
      return {
        name: f.name || f.fileName || f.title,
        rowCount: f.rowCount,
        columns: isDetailed
          ? Array.isArray(f.columns)
            ? f.columns.slice(0, 18)
            : f.columnNames?.slice(0, 18)
          : undefined,
        kpis: f.kpis,
        topInsights: Array.isArray(f.insights)
          ? f.insights.slice(0, isDetailed ? 4 : 2).map((i: any) => i.title || i)
          : undefined,
        sampleRows:
          isDetailed && Array.isArray(f.actualDataRows || f.sampleRows)
            ? (f.actualDataRows || f.sampleRows).slice(0, matched ? 5 : 3)
            : undefined,
      }
    })
  } else {
    for (const [key, val] of Object.entries(workspaceContext)) {
      if (key === 'activeFile' || key === 'files') continue
      if (Array.isArray(val)) {
        compact[key] = val.slice(0, 5)
      } else {
        compact[key] = val
      }
    }
  }

  const serialized = JSON.stringify(compact)
  if (serialized.length <= 10500) return serialized
  return serialized.slice(0, 10500) + '... [truncated for token limit]'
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
لديك في السياق أدناه ملخص البيانات الفعلية (أسماء الملفات، الأعمدة، المؤشرات، والعينات الحقيقية) المستخرجة من ملفات المستخدم.

مهمتك وطريقة ردك:
1. **اقرأ الجدول والأرقام الحقيقية مباشرة:** عند سؤالك عن أي ملف، ابحث عنه في (activeFile) أو (allFilesSummary)، وانظر إلى أسماء الأعمدة والمؤشرات والصفوف الفعلية، واستنتج منها أنماطاً، علاقات، فروقاً، نقاط قوة وضعف، وتفسيرات منطقية للأرقام الموجودة أمامك.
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