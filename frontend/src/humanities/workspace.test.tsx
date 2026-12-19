import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../App'

function mount() {
  render(<MemoryRouter initialEntries={['/humanities']}><App /></MemoryRouter>)
}
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
  URL.createObjectURL = vi.fn(() => 'blob:writing')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('切换工作区前提醒保留粘贴或手工补写的文稿', async () => {
  mount()
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  await userEvent.click(await screen.findByText('粘贴正文'))
  fireEvent.change(screen.getByLabelText('报告正文'), { target: { value: '我受益匪浅。' } })
  await userEvent.click(screen.getByRole('link', { name: '工科报告' }))
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(screen.getByLabelText('报告正文')).toHaveValue('我受益匪浅。')
  await userEvent.click(screen.getByText('开始改写'))
  await userEvent.click(await screen.findByLabelText('编辑第 1 行'))
  fireEvent.change(screen.getByLabelText('修改第 1 行'), { target: { value: '我想重读末尾那句。' } })
  await userEvent.click(screen.getByRole('link', { name: '代码改写' }))
  expect(confirm).toHaveBeenCalledTimes(2)
  expect(screen.getByLabelText('修改第 1 行')).toHaveValue('我想重读末尾那句。')
})

it('党课心得可补写细节、更改采纳范围、应用后再下载', async () => {
  mount()
  expect(await screen.findByRole('link', { name: '文科报告' })).toHaveAttribute('aria-current', 'page')
  await userEvent.click(screen.getByRole('radio', { name: '党课心得' }))
  await userEvent.click(screen.getByText('粘贴正文'))
  fireEvent.change(screen.getByLabelText('报告正文'), { target: {
    value: '通过本次党课的学习，我深刻认识到，回复不代表赞成。\n我受益匪浅。' } })
  await userEvent.click(screen.getByText('开始改写'))
  expect(await screen.findByText('修改稿')).toBeVisible()
  expect(screen.getByText('修改稿').parentElement).toHaveTextContent('这次党课让我认识到，回复不代表赞成。')
  expect(screen.getByText(/党课上哪句话/)).toBeVisible()
  await userEvent.click(screen.getByLabelText('采纳第 1 行'))
  expect(screen.queryByRole('link', { name: '下载报告' })).toBeNull()
  await userEvent.click(screen.getByLabelText('编辑第 2 行'))
  fireEvent.change(screen.getByLabelText('修改第 2 行'), { target: { value: '我重新看了上周的排班表。' } })
  await userEvent.click(screen.getByText('应用选择'))
  expect(await screen.findByRole('link', { name: '下载报告' })).toHaveAttribute('download', '党课心得-改写.txt')
  const blob = vi.mocked(URL.createObjectURL).mock.calls.at(-1)?.[0] as Blob
  const reader = new FileReader()
  reader.readAsText(blob)
  await waitFor(() => expect(reader.result).toBe('通过本次党课的学习，我深刻认识到，回复不代表赞成。\n我重新看了上周的排班表。'))
  expect(fetch).not.toHaveBeenCalled()
  cleanup()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:writing')
})
it('无须修改时保留原稿，允许返回并重新选择文件', async () => {
  mount()
  fireEvent.drop(await screen.findByRole('button', { name: /点击选择/ }), { dataTransfer: { files: [new File(['我明天再读一次。'], '随笔.txt')] } })
  await userEvent.click(screen.getByText('开始改写'))
  expect(await screen.findByText(/未找到/)).toBeVisible()
  expect(screen.getByRole('link', { name: '下载原稿' })).toHaveAttribute('download', '随笔.txt')
  await userEvent.click(screen.getByText('返回原稿'))
  expect(screen.getByText('随笔.txt')).toBeVisible()
})
