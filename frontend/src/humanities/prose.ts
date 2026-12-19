import type { Change, Options } from '../lab/style'
import { ContextReview } from './context'

export type Course = 'reading' | 'party' | 'practice' | 'general'
type Rule = [RegExp, string]

// Book titles and other protected spans are single opaque tokens while rules run.
const book = '\uE000', protectedSpan = '\uE001'
const pairs = new Map(Object.entries({ '“': '”', '‘': '’', '「': '」', '『': '』', '《': '》', '〈': '〉', '"': '"' }))
const starters: Rule[] = [
  [/(^|[。！？；]\s*|\n\s*)(?:综上所述|总而言之|总的来说|概括而言|总的来看|由此可见的是|值得(?:我们)?注意的是|值得一提的是|需要指出的是|不得不说的是|毋庸置疑的是|众所周知|正如前文所述)[，,：:]\s*(?=[^，。！？；\s])/gu, '$1'],
  [/(^|[。！？；]\s*|\n\s*)在我个人看来[，,]/gu, '$1在我看来，'],
]
const lessons: Record<Course, Rule[]> = {
  reading: [
    [/读完(\uE000)这(?:本书|篇文章|部作品)(?:之|以)?后[，,]/gu, '读完$1，'],
    [/(我(?:们)?)对([^，。！？；、\s]{1,14})有了更深层次的理解(?=[。！？；]|$)/gu, '$1更理解$2了'],
    [/(?:令|让)我印象最为深刻的是/gu, '我印象最深的是'],
    [/当我(?:第一次|初次)读到([^，。！？；\n]{1,18})的时候/gu, '我第一次读到$1时'],
    [/在(?:仔细)?品读(\uE000)的过程当中/gu, '品读$1时'],
    [/我(?:在)?读完(\uE000)之后[，,]我/gu, '读完$1，我'],
    [/这(?:本书|篇文章)中最打动我的地方在于/gu, '其中最打动我的是'],
    [/在(?:认真|仔细)?阅读(\uE000)(?:这(?:本书|篇文章|部作品))?的过程中/gu, '读$1时'],
    [/(?:通过|经过)对(\uE000)的(?:深入)?阅读[，,]\s*(我(?:们)?)(?=发现|注意到|意识到|认识到|体会到)/gu, '读$1时，$2'],
    [/通过阅读(\uE000)(?:这本书|这篇文章)?[，,]\s*(?:使|让)?(我(?:们)?)(?:深刻地?)?(认识到|意识到|体会到|感受到|发现|注意到)/gu, '读$1时，$2$3'],
    [/(\uE000)这(?:本书|篇文章|部作品)给我留下了(?:极为|非常|十分)?深刻的印象/gu, '$1让我印象很深'],
    [/给我留下了(?:极为|非常|十分)深刻的印象/gu, '让我印象很深'],
    [/作者通过对([^，。！？；、\s]{1,12}?)的?(动作|神态|表情|语言|心理)的细致描写[，,]\s*(?:生动形象地|生动地)?(展现|表现|刻画)了/gu, '作者细写$1的$2，$3了'],
    [/作者通过对([^，。！？；\s]{1,18})的(?:细致|细腻)描写[，,]\s*生动形象地展现了/gu, '作者细写$1，展现了'],
    [/作者在(?:这本书|这篇文章|这部作品)当中/gu, '作者在文中'],
    [/书中所描绘的/gu, '书中描绘的'],
    [/在字里行间之中/gu, '在字里行间'],
    [/我不禁陷入了深深的思考/gu, '我陷入了沉思'],
    [/通过(?:本次|此次|这次)悦读课(?:的)?学习[，,]\s*(?:使|让)?我(?:深刻地?|更加深刻地?)?(认识到|意识到|体会到)/gu, '这次悦读课让我$1'],
  ],
  party: [
    [/(?:通过|经过)?(?:本次|此次|这次)党课(?:的)?学习(?:使|让)我(?:更加)?深刻地?(认识到|意识到|体会到|感受到)/gu, '这次党课让我$1'],
    [/在认真聆听了([^，。！？；\n]{1,18})的讲解之后/gu, '认真听完$1的讲解后'],
    [/(我(?:们)?(?:将|会|要))不断加强自身的理论学习/gu, '$1持续加强理论学习'],
    [/在今后的工作和学习当中[，,]\s*(我(?:们)?(?:将|会|要|打算))/gu, '今后的工作和学习中，$1'],
    [/(我(?:们)?)要时刻牢记在心的是/gu, '$1要牢记的是'],
    [/通过此次专题学习[，,]\s*(?:让我|使我|我)更加深刻地认识到/gu, '这次专题学习让我认识到'],
    [/(?:通过|经过)(?:本次|此次|这次)党课(?:的)?学习[，,]\s*(?:使|让)?我(?:更加)?(?:深刻地?)?(认识到|意识到|体会到|感受到)/gu, '这次党课让我$1'],
    [/(?:通过|经过)(?:本次|此次|这次)党课(?:的)?学习[，,]\s*(?:使|让)?我对([^，。！？；\n]{1,28})有了(?:更加|更为|更)?深刻的理解(?=[，。！？；]|$)/gu, '这次党课让我更理解$1'],
    [/在(?:本次|此次|这次)党课(?:的)?学习过程中/gu, '在这次党课上'],
    [/在今后的学习和生活中[，,]\s*(我(?:们)?(?:将|会|要|打算))/gu, '今后，$1'],
    [/(我(?:们)?(?:将|会|要))以实际行动践行(承诺|诺言)/gu, '$1践行$2'],
    [/(我(?:们)?(?:将|会|要))以实际行动来/gu, '$1用行动'],
    [/将理论知识与实际行动紧密地结合起来/gu, '把理论知识与行动结合起来'],
    [/把所学到的知识运用到实际工作当中去/gu, '把所学用于实际工作'],
  ],
  practice: [
    [/在(?:本次|此次|这次)(社会实践|志愿服务|实地调研|走访|访谈)(?:活动)?的过程中/gu, '这次$1中'],
    [/(我(?:们)?|小组|团队)对(\s*(?:\d+\s*|[零一二两三四五六七八九十百多]+)(?:名|位|户|家|个)[^，。！？；\s]{1,10})进行了(访谈|走访|采访|调查)(?=[，。！？；]|$)/gu, '$1$3了$2'],
    [/(我(?:们)?|小组|团队)对([^，。！？；\s]{1,18})进行了(深入|详细|认真|系统)的(分析|整理|研究|观察|记录|讨论)(?=[，。！？；]|$)/gu, '$1$3$4了$2'],
    [/(我(?:们)?|小组|团队)对(数据|调查结果|问卷|访谈记录|资料|样本)进行了(分析|整理|归纳|分类|统计|汇总)(?=[，。！？；]|$)/gu, '$1$3了$2'],
    [/通过实地走访的方式/gu, '通过实地走访'],
    [/在与([^，。！？；\s]{1,12})进行交流的过程中/gu, '与$1交流时'],
    [/以问卷调查的形式进行调研/gu, '用问卷调研'],
  ],
  general: [
    [/在(?:本次|此次|这次)课程(?:的)?学习过程中/gu, '在这门课上'],
    [/通过(?:本次|此次|这次)(学习|课程|讨论|课堂讨论)[，,]\s*(?:使|让)?我(?:深刻地?)?(认识到|意识到|体会到|感受到)/gu, '这次$1让我$2'],
    [/在与同学们进行讨论的过程中/gu, '和同学们讨论时'],
  ],
}
const common: Rule[] = [
  [/(我(?:们)?也?)深刻地(认识到|意识到|感受到|体会到)/gu, '$1$2'],
  [/(我(?:们)?)(?:更加|更为)深刻地(认识到|意识到|感受到|体会到)/gu, '$1更$2'],
  [/(我(?:们)?)在这个过程中逐渐地意识到/gu, '$1在这个过程中逐渐意识到'],
  [/使得我不得不重新审视/gu, '让我不得不重新审视'],
  [/从这个意义上来说/gu, '从这个意义上说'],
  [/这使得我开始反思/gu, '这让我开始反思'],
  [/就我个人的经历而言/gu, '以我的经历来看'],
  [/不可忽视的重要作用/gu, '不可忽视的作用'],
  [/(我(?:们)?)不禁开始思考/gu, '$1开始思考'],
  [/(我(?:们)?)对于这个问题的看法/gu, '$1对这个问题的看法'],
  [/(我(?:们)?)对([^。！？，、；\s]{1,15})有了一个全新的认识(?=[，。！？；]|$)/gu, '$1重新认识了$2'],
  [/对于我个人而言/gu, '对我而言'],
  [/从我个人的角度来看/gu, '在我看来'],
  [/这一点是我以前从来没有想到过的/gu, '这一点我以前没想过'],
  [/之所以([^，。；！？\s]{1,16})的原因[，,]是因为/gu, '之所以$1，是因为'],
  [/在这个过程当中/gu, '在这个过程中'],
  [/在日常的学习和生活当中/gu, '在日常学习和生活中'],
  [/在一定程度上来说/gu, '在一定程度上'],
  [/有着密不可分的联系/gu, '密不可分'],
  [/进行了深入的思考/gu, '作了深入思考'],
  [/起到了至关重要的作用/gu, '起了关键作用'],
  [/在很大程度上取决于/gu, '很大程度上取决于'],
]
const focus: Record<Course, string> = {
  reading: '书中哪处细节让你停下来？可写出原文位置和重读前后的不同理解。',
  party: '党课上哪句话或哪次讨论让你有了这个判断？可以对照自己当时的想法。',
  practice: '现场记录里有哪个动作、原话或数字支持这个感受？注意隐去受访者身份。',
  general: '回想课堂中的一个具体片段，写清它怎样影响了你原先的判断。',
}
// In “不断加强” and “不禁想起”, 不 does not negate the following verb.
const anchors = (text: string) => text.match(/[\uE000\uE001]|[a-zA-Z0-9]+|不(?!禁|断加强)|[未无否没]|也许|或许|可能|似乎|我将|我认为/gu)?.join('|')

export class HumanitiesEditor {
  private context = new ContextReview()
  private closing: string[] = []
  private openings = new Map<string, number>()
  private references = false
  private terms: string[]
  private options: Options
  private course: Course

  constructor(options: Options, course: Course) {
    this.options = options
    this.course = course
    this.terms = (options.protectedTerms ?? []).filter(Boolean).sort((a,b) => b.length - a.length)
  }

  get hasOpenQuote() { return this.closing.length > 0 }

  // Keep the quote stack for the whole document, including across TeX commands.
  private shield(source: string) {
    const spans: string[] = []
    let masked = ''
    const token = /(?:https?:\/\/[^\s，。！？；“”《》]+|\[[\d ,，\-–]+\]|【[^】\n]{1,100}】)/uy
    for (let i = 0; i < source.length;) {
      const start = i
      const title = !this.hasOpenQuote && source[i] === '《'
      token.lastIndex = i
      const literal = !this.hasOpenQuote && (this.terms.find(t => source.startsWith(t, i)) || token.exec(source)?.[0])
      if (literal) i += literal.length
      else if (this.hasOpenQuote || pairs.has(source[i])) {
        do {
          const c = source[i++]
          if (c === this.closing.at(-1)) this.closing.pop()
          else if (pairs.has(c)) this.closing.push(pairs.get(c)!)
        } while (i < source.length && this.hasOpenQuote)
      } else { masked += source[i++]; continue }
      spans.push(source.slice(start, i))
      masked += title ? book : protectedSpan
    }
    return { masked, spans }
  }

  polish(before: string, glyphs?: Set<string>, where = '前文'): Change {
    const empty = { before, after: before, people: 0, reasons: [], notes: [] }
    if (!this.hasOpenQuote && /^\s*(?:参考文献|参考资料|引用文献|References)[：:]?\s*$/iu.test(before)) this.references = true
    if (this.references || !before.trim() || (!this.hasOpenQuote && /^\s*>/u.test(before))) return empty
    const { masked, spans } = this.shield(before)
    if (/[\uE000\uE001]/u.test(before)) return empty
    const hints: { broad?: string; feeling?: string; plan?: string } = {}
    const notes = new Set<string>(), reasons = new Set<string>()
    const options = this.options
    const voices: string[] = masked.match(/(?<![自忘你敌])我(?:们(?!党|国|军)|(?!(?:们|国|党|军|方|校|院|系|班|省|市|县|村)))/gu) ?? []
    if (options.person !== 'keep' && voices.includes('我') && voices.includes('我们'))
      notes.add('段内切换了第一人称。核对哪些是自己的想法，哪些是小组的共同判断。')
    if (options.evidence) {
      const opening = masked.trimStart().match(/^[\u3400-\u9fff]{5}/u)?.[0]
      if (opening) {
        const count = (this.openings.get(opening) ?? 0) + 1
        this.openings.set(opening, count)
        if (count >= 3) notes.add('已有 ' + count + ' 段以“' + opening + '”开头。可以直接从这段独有的细节写起。')
      }
      const feeling = masked.match(/受益匪浅|获益良多|收获(?:满满|颇丰|良多)|感触颇深|深受(?:启发|感动|鼓舞)|引人深思|发人深省|意味深长|陷入了(?:深深的思考|沉思)|深刻的印象|印象很深|让我久久不能平静|使我懂得了许多|具有.{0,8}意义|宝贵的精神财富|心灵的洗礼|思想(?:上)?得到.{0,6}升华|思想觉悟|坚定了.{0,6}理想信念|理论与实践相结合|重要的一课|提升了.{0,8}能力/u)?.[0]
      if (feeling && !/[\uE000\uE001]/u.test(feeling)) {
        const detail = masked.slice(masked.indexOf(feeling) + feeling.length)
        if (this.course === 'reading' && /再读|后来|注意到|我想|下周|原来|第一次|假如/u.test(detail))
          notes.add('“' + feeling + '”后已有具体内容。试着直接从后面的阅读细节或问题写起。')
        else {
          hints.feeling = '“' + feeling + '”说的是哪一点？' + focus[this.course]
          notes.add(hints.feeling)
        }
      }
      if (/不仅.{0,38}(?:更|还|也).{0,18}(?:视野|意义|魅力|精神|力量|能力|道理)/u.test(masked))
        notes.add('“不仅……更……”并列了两层感想。各自有依据吗？可以挑最有把握的一点展开。')
      if (/随着.{1,20}不断发展|在当今.{0,8}时代|在这个.{1,12}的时代|在新时代的浪潮中/u.test(masked))
        notes.add('这句从时代背景写起。试着先写与课程主题直接相关的事件，再判断背景是否必要。')
      if (this.course === 'reading' && /作者(?:显然|无疑|一定|必然)|作者的本意|作者想要(?:告诉|表达)|充分体现了/u.test(masked))
        notes.add('区分作者的原话和自己的解读。哪句话支持你对作者意图的判断？')
      if (/我(?:们)?(?:一定|决心|将|会|要|打算).{0,20}(?:实际行动|付诸行动|不断提升|严格要求自己|努力奋斗|践行|贡献.{0,5}力量|从自身做起|服务同学|知行合一)/u.test(masked))
        if (/下周|下个月|明天|(?:周|星期)[一二三四五六日天]|\d+\s*[年月日天]/u.test(masked)) notes.add('这段已有具体时间。可以直接写计划，检查前面的表态是否重复。')
        else {
          hints.plan = '核对行动计划。准备何时、为谁做哪件事？尚未发生的事请保留将来时。'
          notes.add(hints.plan)
        }
      if (/(?<!并非|不是|没有|未能|不能|不足以)(?:绝大多数|所有人都|充分证明|大家一致(?:认为|支持)|大家都认为|受访者一致认为|全体受访者认为|毫无疑问|必然导致|唯一的正确|普遍认为|据(?:有关|相关)?(?:数据|统计|报道|调查)(?:显示|表明)?)/u.test(masked)) {
        hints.broad = this.course === 'practice' ? '这里的判断适用于哪些人？核对调查人数、样本范围和记录日期。' : '请核对判断的依据和适用范围。引用他人的观点时可补充出处。'
        notes.add(hints.broad)
      }
      if (/作为.{0,4}(?:AI|语言模型)|希望.{0,8}对你有所帮助|以下是.{0,15}(?:心得|报告|读后感)|如有(?:任何|其他)问题/u.test(masked))
        notes.add('这一句像对话回复，请确认是否属于报告正文。')
    }

    const indent = masked.match(/^\s*/u)![0]
    let text = masked.slice(indent.length)
    const apply = (rules: Rule[], reason: string) => {
      for (const [pattern, replacement] of rules) {
        const next = text.replace(pattern, replacement)
        if (next === text || anchors(next) !== anchors(text)) continue
        if (glyphs && [...next].some(c => c !== book && c !== protectedSpan && !/\s/u.test(c) && !glyphs.has(c))) {
          notes.add('原 PDF 字体缺少新字形，保留了相应的措辞。')
          continue
        }
        text = next
        reasons.add(reason)
      }
    }
    if (options.filler) {
      apply(starters, '精简套话')
      if (reasons.size) apply(starters, '精简套话')
    }
    if (options.concise) {
      apply(lessons[this.course], '课程句式')
      apply(common, '精简措辞')
    }
    let index = 0
    const after = indent + text.replace(/[\uE000\uE001]/gu, () => spans[index++])
    const change = { before, after, people: voices.length, reasons: [...reasons], notes: [...notes] }
    if (options.evidence) this.context.observe(masked, where, this.course, change, hints)
    return change
  }
}
