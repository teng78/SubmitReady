import { HumanitiesEditor, type Course } from '../humanities/prose'
import type { Insight } from '../humanities/context'
import { assertsCertainty, inspectLine, QuoteGuard, type LineContext } from './evidence'

export type Options = {
  person: 'edit' | 'check' | 'keep'
  filler: boolean
  concise: boolean
  evidence: boolean
  course?: Course
  protectedTerms?: string[]
  edits?: Record<number, string>
  adopted?: number[]
}

export const defaults: Options = { person: 'edit', filler: true, concise: true, evidence: true }

export type Change = {
  before: string
  after: string
  people: number
  reasons: string[]
  notes: string[]
  insight?: Insight
  withdrawn?: boolean
}
export type Row = Change & { id: number; where: string }
export type Output = { bytes: Uint8Array; rows: Row[]; warnings: string[] }

type Rule = [RegExp, string]
const fillerRules: Rule[] = [
  [/(^|[。？！；：]\s*)(?:综上所述|总而言之|总的来说|总的来看|综上可知|总体而言|整体而言|简而言之|概括而言|由此可见|不难发现|不难看出|显而易见|毫无疑问|毋庸置疑|众所周知|值得(?:特别|格外)?(?:注意|一提|指出)的是|需要(?:特别|额外)?(?:强调|指出|说明|注意)的是|不可否认的是|可以肯定的是|事实上|在此基础之上)[，,]\s*(?=[^。？！；，,\s])/gu, '$1'],
  [/(^|[。？！；：]\s*)(?:在(?:本次|此次|这次)实验(?:的过程)?中|在实验过程当中|通过(?:本次|此次|这次)实验)[，,]\s*(?=[^。？！；，,\s])/gu, '$1'],
  [/(^|[。？！；：]\s*)(?:从整体上来看|从总体上来看|从实验结果来看|从上述分析中可以看出)[，,]\s*(?=[^。？！；，,\s])/gu, '$1'],
  [/(实验结果|测量结果|仿真结果|测试结果|实验数据|上述数据)(?:清晰地|清楚地|直观地|充分地?|明确地|有力地|很好地)(表明|说明|显示|反映)/gu, '$1$2'],
  [/(^|[。？！；，：]\s*)可以(?:非常|十分|较为)?(?:清晰|清楚|明显|直观)地?(?:看到|看出|发现|观察到)[，,]\s*(?=[^。？！；，,\s])/gu, '$1'],
  [/(在(?:测量|测试|充电|放电|采样|调试|仿真|加热|运行|接线|实验))(?:的过程当中|的过程中)/gu, '$1时'],
]

// Limit object inversion to known operations and short technical noun phrases.
// Numbers, units, comparative/negative terms and causal qualifiers stay in place.
const conciseRules: Rule[] = [
  [/(?:由|根据|从)(实验结果|实验数据|测量结果|仿真结果|测试结果)(?:中)?(?:可|可以)得出(?:如下|以下)?结论[，：:]/gu, '$1表明，'],
  [/通过对(实验数据|实验结果|测量数据|测试数据|输出波形|输入波形|波形|曲线|误差|仿真结果)(?:进行|的)(分析|对比|比较|观察|测量)(?:可|可以)?发现[，,]/gu, '$2$1发现，'],
  [/(?:在|于)(?:本次|这次|此次)实验中(?=使用|采用|测量|利用|记录|观察|通过|选用|将)/gu, ''],
  [/通过对(实验数据|实验结果|测量数据|仿真结果)的分析(?:可|可以)看出[，,]/gu, '分析$1可知，'],
  [/(实验结果|测量结果|测试数据|仿真结果)(?:与|和)(理论值|实测值|理论计算结果)(基本|大致|较为)?相吻合/gu, '$1与$2$3吻合'],
  [/误差产生的(?:主要)?原因之一是/gu, '误差来源之一是'],
  [/(本次实验|本实验|此次实验)(?:的)?(?:主要)?目的(?:在于|是)(?:为了)?(?=验证|测量|研究|探究|观察|掌握|了解|分析|熟悉|学习|测试|考察|设计|确定)/gu, '$1旨在'],
  [/(?:经过|通过)(?:上述|以上)?分析可以得出(?:如下|以下)?结论[，,]/gu, '分析表明，'],
  [/(?:由|从)(图|表|式)([ \d.一二三四五六七八九十（）()~-]{1,16})(?:中)?可以(?:清楚|清晰|明显|直观)?地?看出/gu, '由$1$2可见'],
  [/(?:从|由)(实验数据|实验结果|测量结果|仿真结果|测试结果|波形图|图中|表中|上图|上表)(?:中)?(?:可|可以)(?:清楚|清晰|明显|直观)?地?(?:观察到|看出|看到|发现)/gu, '由$1可见'],
  [/(?<=^|[。！？：、；，,\s]|请勿|需要|可以|能够|应当|先|再|随后|依次|分别|我们|本组|示波器|万用表|仪|传感器)对(?!照|比|应|称|象|于)((?:(?!使用|采用|通过|进行|针对)[A-Za-z0-9\u4e00-\u9fa5]){0,12}(?:电压|电流|电阻|温度|频率|周期|增益|幅值|相位|波形|数据|结果|信号|参数|电路|模型|误差|系统|特性|曲线|样品|样本|性能|响应|功率|转速|位移|速度|质量|长度|压力|时间常数|传感器|示波器))进行(了?)(测量|分析|记录|观察|比较|对比|绘制|仿真|测试|验证|计算|处理|拟合|采集|校准|标定|调试|检查)(?=[，。；：、\s]|$)/gu, '$3$2$1'],
  [/(?:利用|使用)([^。；，、\s]{1,12}(?:表|仪|示波器|传感器))来(?=测量|记录|观察|采集|读取|测试|检查)/gu, '用$1'],
  [/(?:所得到的|所获得的)(数据|结果|波形|曲线|读数|参数|图像)/gu, '得到的$1'],
  [/(实验|测量|计算|仿真)(所得到的|得到的)(结果|数据|波形|曲线)/gu, '$1$3'],
  [/(电压|电流|温度|频率|电阻|误差|幅值|增益|功率|转速|压力)(?:呈现出|呈现)(逐渐|缓慢|明显|持续|线性|快速)?(增大|减小|上升|下降|升高|降低)的趋势/gu, '$1呈$2$3趋势'],
  [/(?:产生这一现象|造成该现象|出现这种现象)的(?:主要)?原因可能是由于/gu, '这一现象可能是由于'],
  [/原因是由于/gu, '原因是'],
  [/在相同的实验条件下/gu, '在相同实验条件下'],
  [/在(?:本次|此次)实验的过程(?:当)?中/gu, '在本次实验中'],
  [/通过对比分析可以发现[，,]/gu, '对比发现，'],
]

const personRules: Rule[] = [
  [/(^|[。？！；：，,]\s*)(?:我们|本人|我|笔者|本小组|本组)(?:可以|能够|能)(?:很|非常|十分|较为)?(?:清晰|清楚|明显|直观)?地?(?:看出|看到|发现|观察到)[，,]\s*(?=[^。？！；，,\s])/gu, '$1'],
  [/(^|[。？！；：，,]\s*)(?:我们|本人|我|笔者|本小组|本组)(?:可以|能够|能)(?:很|非常|十分|较为)?(?:清晰|清楚|明显|直观)?地?(?:看出|看到|观察到|发现)(?=[^。，；：、\s])/gu, '$1可见'],
  [/(^|[。？！；：，,]\s*)(?:我们|本人|我|笔者)(?:认为|觉得|推测)[，,]?\s*(?=[^。，；：、\s])/gu, '$1推测'],
  [/(^|[。？！；：，,]\s*)(?:我们|本人|我|笔者|本小组|本组)(?:发现|注意到|看到)了?[，,]?\s*(?=[^。，；：、\s])/gu, '$1观察到'],
  [/(^|[。？！；：，,]\s*)(?:我们|本人|我|笔者|本小组|本组)(?=(?:首先|随后|先|再|分别|依次|还|共|最后|接着|进一步)?(?:在(?:本次|这次|此次)实验中|从(?:图|表|实验数据)|使用|利用|采用|用|将|把|选用|选择|选取|测得|测量|测出|记录|读取|读出|观察|计算|得到|绘制|连接|接通|断开|搭建|调节|调整|设定|设置|输入|输出|采集|比较|对比|分析|验证|测试|检查|完成|进行了|设计|实现|求得|求出|得出|推导|仿真|编写|运行|重复|改变|保持|导入|导出|对[^。；，]{1,18}进行|通过|根据|按照|在实验中))/gu, '$1'],
]
const person = /(?<![自忘无])我(?:们|(?![国校院系方党司省市军厂站]))|本人|笔者|本小组|本组(?!数据|实验数据|样本|参数|结果|试验数据)/gu

export function polish(before: string, options: Options, glyphs?: Set<string>, context?: LineContext): Change {
  if (options.course) return new HumanitiesEditor(options, options.course).polish(before, glyphs)
  const scope = context ?? inspectLine(before, options.evidence)
  const reasons = new Set<string>()
  const notes = new Set<string>(scope.notes)
  let people = 0
  function prose(text: string) {
    const indent = text.match(/^[ \t\u3000]+/)?.[0] ?? ''
    text = text.slice(indent.length)
    const original = text
    const apply = (rules: Rule[], label: string) => {
      const start = text
      for (const [expression, replacement] of rules) {
        const candidate = text.replace(expression, replacement)
        if (candidate === text) continue
        if (glyphs && [...candidate].some(ch => !glyphs.has(ch))) {
          notes.add('原 PDF 字体缺少部分改写用字，相关表述已保留。')
          continue
        }
        text = candidate
      }
      if (start !== text) reasons.add(label)
    }
    if (options.person !== 'keep') people += original.match(person)?.length ?? 0
    if (options.filler) {
      apply(fillerRules, '套话')
      if (text !== original) apply(fillerRules, '套话')
    }
    if (options.person === 'edit' && !scope.keepSpeaker) apply(personRules, '第一人称')
    if (options.concise) apply(conciseRules, '实验措辞')
    if (options.person !== 'keep' && text.match(person)) notes.add(scope.keepSpeaker
      ? '这里有不同的操作主体，已保留人称，以免混淆分工或读数归属。'
      : '含第一人称，请按课程要求核对人称和分工。')
    if (options.evidence) {
      if (/受益匪浅|获益良多|收获颇丰|深刻(?:地)?(?:理解|认识|体会|感受)|加深了.{0,14}理解|奠定了.{0,10}基础|具有.{0,6}意义|动手能力|理论与实践相结合|理论联系实际|起着.{0,8}作用/.test(original))
        notes.add('总结较笼统，可结合实际读数、异常现象或调试步骤说明。')
      if (assertsCertainty(original))
        notes.add('请对照误差范围、仪器精度或重复测量结果，核实结论强度。')
      if (/作为.{0,5}(?:AI|语言模型)|希望.{0,6}对.{0,4}有所帮助|以下是.{0,16}实验报告|如有(?:任何|其他)问题/.test(original))
        notes.add('可能含有对话式说明，请确认是否属于正文。')
    }
    return indent + text
  }
  // Keep quoted source material intact.
  const after = before.split(/(“[^“”]*”|「[^「」]*」|『[^『』]*』|‘[^‘’]*’|"[^"]*"|《[^《》]*》)/gu)
    .map((part, index) => index % 2 ? part : prose(part)).join('')
  return { before, after, people, reasons: [...reasons], notes: [...notes] }
}

export class Review {
  rows: Row[] = []
  warnings: string[] = []
  private excluded: Set<number>
  private adopted: Set<number>
  private editor?: HumanitiesEditor
  private verifier?: HumanitiesEditor
  private quotes = new QuoteGuard()
  constructor(readonly options: Options, excluded: number[] = []) {
    this.excluded = new Set(excluded)
    this.adopted = new Set(options.adopted)
    if (options.course) this.editor = new HumanitiesEditor(options, options.course)
    if (options.course && options.edits && Object.keys(options.edits).length)
      this.verifier = new HumanitiesEditor(options, options.course)
  }

  polish(text: string, glyphs?: Set<string>, context?: LineContext, where?: string) {
    if (this.editor) return this.editor.polish(text, glyphs, where)
    if (this.quotes.spansBoundary(text)) return { before: text, after: text, people: 0, reasons: [], notes: [] }
    return polish(text, this.options, glyphs, context)
  }

  record(change: Change, where: string) {
    if (change.before === change.after && !change.notes.length && !change.insight && (!change.people || this.editor)) {
      const fresh = this.verifier?.polish(change.before, undefined, where)
      if (fresh?.notes.length && this.warnings.length < 50) this.warnings.push(where + ' · ' + fresh.notes.join(' '))
      return false
    }
    if (this.rows.length >= 3000) throw new Error('改写或复核项超过 3000 处，请按章节拆分报告。')
    const id = this.rows.length
    // Assign ids from the original analysis, before applying any author edits.
    const custom = this.editor && !this.excluded.has(id) ? this.options.edits?.[id] : undefined
    if (custom !== undefined && (!custom.trim() || /[\r\n]/u.test(custom) || custom.includes('\0')))
      throw new Error('每处修改请保留一段有效文字。')

    // Re-evaluate each original claim against the author's current evidence, not
    // against a conclusion generated from a previous version of that evidence.
    const accepted = custom !== undefined && this.adopted.has(id)
    const manual = custom !== undefined && !accepted
    const verified = this.verifier?.polish(manual ? custom : change.before, undefined, where)
    const current = verified?.insight
    const stale = accepted && custom !== current?.suggestion && custom !== current?.summary
    const unsafe = !manual && !accepted && verified &&
      change.before !== change.after && change.after !== verified.after
    if (stale || unsafe) {
      change.after = change.before
      change.reasons = []
      change.withdrawn = true
      this.warnings.push(where + ' · 上下文已变化，已撤回原建议并保留原句。请重新核对。')
    } else if (custom !== undefined) {
      change.after = custom
      change.reasons = [accepted ? '按记录修改' : '手动修改']
      if (accepted && verified) {
        verified.insight = undefined
        verified.notes = []
      }
    }
    // Keep object identity so a later paragraph can complete a pending plan.
    this.rows.push(Object.assign(verified ?? change, {
      id, where, before: change.before, after: change.after, reasons: change.reasons,
      withdrawn: change.withdrawn,
    }))
    return change.before !== change.after && !this.excluded.has(id)
  }

  output(bytes: Uint8Array): Output {
    if ((this.verifier ?? this.editor)?.hasOpenQuote || this.quotes.open)
      this.warnings.push('有引号或书名号未闭合，请核对引文范围。')
    return { bytes, rows: this.rows, warnings: this.warnings }
  }
}
