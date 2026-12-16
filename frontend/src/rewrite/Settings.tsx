import { Braces, CaseSensitive, MessageSquareText, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { defaults, type Options } from './client'

const levels = [
  ['light', '轻度'],
  ['standard', '标准'],
  ['deep', '深度'],
] as const

const switches = [
  ['naming', '优化变量命名', CaseSensitive],
  ['comments', '精简代码注释', MessageSquareText],
  ['structure', '调整代码结构', Braces],
] as const

type Props = { value: Options; disabled: boolean; onChange: (value: Options) => void }

export default function Settings({ value, disabled, onChange }: Props) {
  return <>
    <div className="cs-heading">
      <h2><SlidersHorizontal />改写设置</h2>
      <button type="button" className="cs-text" disabled={disabled} onClick={() => onChange(defaults)}>
        <RotateCcw />重置
      </button>
    </div>
    <fieldset className="cs-level" disabled={disabled}>
      <legend>改写强度</legend>
      <div>
        {levels.map(([key, label], index) => <label key={key}>
          <input type="radio" name="strength" value={key} checked={value.strength === key}
            onChange={() => onChange({ ...value, strength: key })} />
          <span>
            <svg width="17" height="16" viewBox="0 0 17 16" aria-hidden="true">
              {[0, 1, 2].map(i => <rect key={i} x={1 + i * 5.5} y={9 - 3.5 * i} width="3.3" height={6 + 3.5 * i}
                rx="1.3" fill="currentColor" opacity={i > index ? '.25' : '1'} />)}
            </svg>{label}
          </span>
        </label>)}
      </div>
    </fieldset>
    <div className="cs-switches">
      {switches.map(([key, label, Icon]) =>
        <label key={key}>
          <Icon />{label}
          <input type="checkbox" role="switch" disabled={disabled} checked={value[key]}
            onChange={() => onChange({ ...value, [key]: !value[key] })} />
          <span className="cs-track"><span /></span>
        </label>)}
    </div>
  </>
}
