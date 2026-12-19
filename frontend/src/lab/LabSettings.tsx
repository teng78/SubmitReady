import { ClipboardCheck, Eraser, PenLine, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { defaults, type Options } from './style'

const choices = [['edit', '自动改写'], ['check', '仅标记'], ['keep', '保留']] as const
const switches = [
  ['filler', '精简套话', '去掉“综上所述”等重复引导语', Eraser],
  ['concise', '简化实验措辞', '将“对电压进行测量”改为“测量电压”', PenLine],
  ['evidence', '标记待核实的结论', '提示缺少依据的表述，保留原句', ClipboardCheck],
] as const

type Props = { value: Options; disabled: boolean; onChange: (value: Options) => void }

export default function LabSettings({ value, disabled, onChange }: Props) {
  return <>
    <div className="cs-heading">
      <h2><SlidersHorizontal />报告改写设置</h2>
      <button type="button" className="cs-text" disabled={disabled} onClick={() => onChange(defaults)}><RotateCcw />重置</button>
    </div>
    <fieldset className="cs-level" disabled={disabled}>
      <legend>第一人称</legend>
      <div>{choices.map(([key, label]) => <label key={key}>
        <input type="radio" name="person" value={key} checked={value.person === key}
          onChange={() => onChange({ ...value, person: key })} />
        <span>{label}</span>
      </label>)}</div>
    </fieldset>
    <div className="cs-switches lab-switches">
      {switches.map(([key, label, hint, Icon]) => <label key={key}>
        <Icon /><span>{label}<small>{hint}</small></span>
        <input type="checkbox" role="switch" aria-label={label} disabled={disabled}
          checked={value[key]} onChange={() => onChange({ ...value, [key]: !value[key] })} />
        <span className="cs-track"><span /></span>
      </label>)}
    </div>
  </>
}
