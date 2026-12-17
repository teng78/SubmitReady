import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'

const formats = {
  extensions: ['.v', '.zip', '.py', '.cpp', '.ts', '.cts', '.sh', '.mk', '.asm'],
  max_bytes: 20971520,
  max_source_bytes: 524288,
  rewritable: ['.v', '.py', '.cpp', '.ts', '.cts', '.sh', '.mk'],
  filenames: { makefile: '.mk' },
  languages: [
    { name: 'C++', refactors: ['inline', 'update', 'choice'], extensions: ['.cpp'], example: 'int sum=3+4;', formatting: true, naming: true },
    { name: 'Python', refactors: ['inline', 'range', 'collect'], extensions: ['.py'], example: 'x=3+4', formatting: true, naming: true },
    { name: 'Verilog', refactors: ['slice', 'repeat'], extensions: ['.v'], example: 'module m; endmodule', formatting: true, naming: true },
    { name: 'TypeScript', extensions: ['.ts', '.cts'], example: 'const x=3+4', formatting: true, naming: true },
    { name: 'Bash', extensions: ['.sh'], example: '# Step 1: test', formatting: false, naming: false },
    { name: 'Make', extensions: ['.mk'], example: '# Step 1: test', formatting: false, naming: false },
  ],
}

function mount(post: (init: RequestInit) => Promise<Response>, path = '/') {
  vi.stubGlobal('fetch', vi.fn((path: string, init: RequestInit) =>
    path === '/api/rewrite/formats' ? Promise.resolve(Response.json(formats)) : post(init)))
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
  return screen.findByLabelText('选择代码文件或 ZIP 压缩包')
}

function success(request: RequestInit) {
  const file = (request.body as FormData).get('file') as File
  return new Response(new Uint8Array(file.size + 3), {
    headers: { 'X-Code-Files': '1', 'X-Rewrite-Mode': 'rules', 'X-Output-Size': String(file.size+3), 'X-Changed-Files':'1',
      'X-Skipped-Files':'0', 'X-Source-Encoding':'utf-8', 'Content-Type': 'application/octet-stream' },
  })
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('代码风格改写', () => {
  it('导航和隐私说明不再展示提交检查', async () => {
    await mount(vi.fn())
    expect(screen.getByRole('navigation')).not.toHaveTextContent('提交检查')
    await userEvent.click(screen.getByRole('button', { name: '隐私说明' }))
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/检查台|检查历史/)
  })

  it.each(['/check', '/new', '/history', '/rules', '/runs/old', '/runs/old/report'])(
    '旧地址 %s 返回改写工作台，不请求检查接口', async path => {
      const otherRequests = vi.fn()
      await mount(otherRequests, path)
      expect(screen.getByRole('button', { name: '开始处理' })).toBeEnabled()
      expect(otherRequests).not.toHaveBeenCalled()
    },
  )

  it('未知地址显示独立的 404 页面', () => {
    render(<MemoryRouter initialEntries={['/not-found']}><App /></MemoryRouter>)
    expect(screen.getByRole('heading', { name: '页面不存在' })).toBeVisible()
    expect(screen.getByRole('link', { name: '返回首页' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('navigation')).toBeNull()
  })

  it('提交选择的参数并提供同名下载，替换时释放原文件', async () => {
    const post = vi.fn<(request: RequestInit) => Promise<Response>>(async request => success(request))
    const input = await mount(post)
    expect(screen.getByText(/支持 7 种源码扩展名/)).toBeVisible()
    const file = new File(['module top; endmodule'], '顶层.v')
    await userEvent.upload(input, file)
    expect(post).not.toHaveBeenCalled()
    await userEvent.selectOptions(screen.getByRole('combobox', {name:'代码注释'}), 'remove')
    await userEvent.click(screen.getByRole('radio', { name: '深度' }))
    await userEvent.click(screen.getByRole('switch', { name: '优化变量命名' }))
    await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
    const link = await screen.findByRole('link', { name: '下载文件' })
    expect(link).toHaveAttribute('download', file.name)
    expect(link).toHaveAttribute('href', 'blob:test')
    const data = post.mock.calls[0][0].body as FormData
    expect(data.get('file')).toBe(file)
    expect(data.get('strength')).toBe('deep')
    expect(data.get('naming')).toBe('false')
    expect(data.get('comment_mode')).toBe('remove')
    expect(data.get('formatting')).toBe('true')
    expect(screen.getByRole('button',{ name:'查看改动' })).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '移除文件' }))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test')
    expect(screen.queryByRole('link', { name: '下载文件' })).not.toBeInTheDocument()
  })

  it('拖入多个文件、错误类型和超限文件时不提交', async () => {
    const post = vi.fn()
    await mount(post)
    const area = screen.getByRole('button', { name: /点击上传/ })
    for (const files of [[new File(['x'], 'test.pdf')], [new File(['a'], 'a.py'), new File(['b'], 'b.cpp')], [new File([new Uint8Array(20971521)], 'big.zip')]]) {
      fireEvent.drop(area, { dataTransfer: { files } })
      expect(screen.getByRole('alert')).toBeVisible()
    }
    expect(post).not.toHaveBeenCalled()
  })

  it('使用示例并在校验失败后允许重试', async () => {
    const post = vi.fn().mockResolvedValueOnce(Response.json({ error: { message: '文件读取失败' } }, { status: 400 }))
      .mockImplementationOnce(async (request: RequestInit) => success(request))
    await mount(post)
    await userEvent.click(screen.getByRole('button', { name: '使用示例' }))
    expect(screen.getByText('example.cpp')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('文件读取失败')
    await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
    expect(await screen.findByRole('link', { name: '下载文件' })).toHaveAttribute('download', 'example.cpp')
    await userEvent.click(screen.getByRole('radio', { name: '轻度' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: '下载文件' })).toBeNull())
    await userEvent.click(screen.getByRole('button', { name: '重置' }))
    expect(screen.getByRole('radio', { name: '标准' })).toBeChecked()
  })

  it('拒绝不完整的下载，避免将错误响应保存为代码', async () => {
    await mount(async () => new Response('x', {
      headers: { 'X-Code-Files': '1', 'X-Rewrite-Mode': 'rules', 'X-Output-Size':'500', 'X-Changed-Files':'1', 'X-Skipped-Files':'0' },
    }))
    await userEvent.click(screen.getByRole('button', { name: '使用示例' }))
    await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('文件传输不完整')
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('切换常用示例，正确展示跳过的文件', async () => {
    await mount(async () => new Response('a', {
      headers: { 'X-Code-Files':'1', 'X-Rewrite-Mode':'rules', 'X-Output-Size':'1', 'X-Changed-Files':'0', 'X-Skipped-Files':'1', 'X-Rewrite-Reason':'syntax' },
    }))
    await userEvent.click(screen.getByRole('button',{ name:'使用示例' }))
    await userEvent.click(screen.getByRole('button',{ name:'Python' }))
    expect(screen.getByText('example.py')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button',{ name:'Verilog' }))
    expect(screen.getByText('example.v')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button',{ name:'开始处理' }))
    expect(await screen.findByText(/解析失败/)).toBeVisible()
    expect(screen.queryByRole('button',{ name:'查看改动' })).toBeNull()
  })

  it('处理期间阻止重复提交并允许取消', async () => {
    const post = vi.fn(() => new Promise<Response>(() => {}))
    await mount(post)
    await userEvent.click(screen.getByRole('button', { name: '使用示例' }))
    await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
    expect(screen.getByRole('button', { name: '处理中' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.getByRole('button', { name: '开始处理' })).toBeEnabled()
    expect(post).toHaveBeenCalledTimes(1)
  })
})

it('按扩展名查找语言并直接使用示例', async () => {
  await mount(async request => success(request))
  await userEvent.click(screen.getByRole('button', { name: '更多格式' }))
  const search = screen.getByRole('searchbox')
  await userEvent.type(search, '.CTS')
  expect(screen.getByText('TypeScript')).toBeVisible()
  expect(screen.queryByText('Bash')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: '试用 TypeScript 示例' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('example.ts')).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
  expect(await screen.findByRole('link', { name: '下载文件' })).toHaveAttribute('download', 'example.ts')
})

it('按当前语言限制设置，更换 ZIP 后恢复原有选项', async () => {
  const input = await mount(async request => success(request))
  fireEvent.drop(screen.getByRole('button', { name: /点击上传/ }), { dataTransfer: { files: [new File(['# Step 1: test'], 'Makefile')] } })
  expect(screen.getByText('Makefile')).toBeVisible()
  for (const control of screen.getAllByRole('switch')) {
    expect(control).toBeDisabled()
    expect(control).not.toBeChecked()
  }
  expect(screen.getByRole('radio', { name: '深度' })).toBeDisabled()
  expect(screen.getByRole('combobox', { name: '代码注释' })).toBeEnabled()
  await userEvent.upload(input, new File(['test'], 'all.zip'))
  for (const control of screen.getAllByRole('switch')) {
    expect(control).toBeEnabled()
    expect(control).toBeChecked()
  }
})

it('格式查询支持特殊文件名和无匹配结果', async () => {
  await mount(async request => success(request))
  await userEvent.click(screen.getByRole('button', { name: '更多格式' }))
  const search = screen.getByRole('searchbox')
  await userEvent.type(search, 'Makefile')
  expect(screen.getByText('Make')).toBeVisible()
  await userEvent.clear(search)
  await userEvent.type(search, 'notalanguage')
  expect(screen.getByText(/没有匹配的格式/)).toBeVisible()
})

it('按语言与强度展示可选的结构规则，提交所选规则并显示改写数量', async () => {
  const post = vi.fn(async (request: RequestInit) => {
    const response = success(request)
    response.headers.set('X-Refactor-Counts', '{"range":2,"collect":1}')
    response.headers.set('X-Refactor-Lines', '[[2,"range"],[6,"range"],[10,"collect"]]')
    return response
  })
  const input = await mount(post)
  await userEvent.upload(input, new File(['print(1)'], 'test.py'))
  const toggle = screen.getByRole('switch', { name: '优化代码结构' })
  expect(toggle).toBeChecked()
  await userEvent.click(screen.getByRole('radio', { name: '轻度' }))
  expect(toggle).toBeDisabled()
  expect(toggle).not.toBeChecked()
  await userEvent.click(screen.getByRole('radio', { name: '标准' }))
  await userEvent.click(screen.getByRole('button', { name: '选择结构规则' }))
  expect(screen.queryByText('合并连续位段')).toBeNull()
  expect(screen.getByRole('checkbox', { name: '生成列表推导式' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: '切换到深度' }))
  expect(screen.getByRole('checkbox', { name: '生成列表推导式' })).toBeChecked()
  await userEvent.click(screen.getByRole('checkbox', { name: '直接返回表达式' }))
  await userEvent.click(screen.getByRole('button', { name: '完成' }))
  await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
  const selected = (post.mock.calls[0][0].body as FormData).get('refactors')
  expect(String(selected).split(',').sort()).toEqual(['collect', 'range'])
  expect(await screen.findByText('3 处结构改写')).toBeVisible()
  await userEvent.click(toggle)
  expect(screen.queryByRole('link', { name: '下载文件' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
  expect((post.mock.calls[1][0].body as FormData).get('refactors')).toBe('off')
})

it('ZIP 显示结构改写分类统计，兼容没有新响应头的服务', async () => {
  const input = await mount(async request => {
    const response = success(request)
    response.headers.set('X-Refactor-Counts','{"slice":2,"inline":3}')
    return response
  })
  await userEvent.upload(input, new File(['zip'], 'all.zip'))
  await userEvent.click(screen.getByRole('button', { name: '开始处理' }))
  expect(await screen.findByText('5 处结构改写')).toBeVisible()
  expect(screen.getByText('合并连续位段 × 2')).toBeVisible()
  expect(screen.getByText('直接返回表达式 × 3')).toBeVisible()
  expect(screen.queryByRole('button', {name:'查看改动'})).toBeNull()
})
