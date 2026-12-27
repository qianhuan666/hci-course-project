import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { complete, deepSeek, endpoint, type Config } from './client'
import { keys, scopes, type Scope } from './summary'
import type { Session } from './Assistant'
import css from './Assistant.module.css'

export function Choices({
  options = keys,
  selected,
  change,
}: {
  options?: Scope[]
  selected: Scope[]
  change: (list: Scope[]) => void
}) {
  return (
    <div className={css.choices}>
      {options.map((k) => (
        <label key={k}>
          <input
            type="checkbox"
            checked={selected.includes(k)}
            onChange={(e) =>
              change(e.target.checked ? [...selected, k] : selected.filter((item) => item !== k))
            }
          />
          {scopes[k]}
        </label>
      ))}
    </div>
  )
}

export default function Setup({
  session,
  apply,
}: {
  session: Session
  apply: (s: Session, done: boolean) => void
}) {
  const { config } = session
  const [enabled, enable] = useState(!!config)
  const [custom, setCustom] = useState(!!config && config.url !== deepSeek)
  const [url, setUrl] = useState(config?.url ?? deepSeek)
  const [model, setModel] = useState(config?.model ?? 'deepseek-flash')
  const [key, setKey] = useState(config?.key ?? '')
  const [show, reveal] = useState(false)
  const [grants, allow] = useState(session.grants)
  const [tested, accept] = useState(!!config)
  const [failed, fail] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const call = useRef<AbortController | null>(null)
  useEffect(() => () => call.current?.abort(), [])
  const host = endpoint(url)?.host
  const details: Config = { url: url.trim(), model: model.trim(), key: key.trim() }
  function invalidate() {
    fail(false)
    accept(false)
    setMessage('')
  }
  function forget() {
    setKey('')
    reveal(false)
    allow([])
    invalidate()
    apply({ turns: [], grants: [] }, false)
  }
  function changeAddress(next: string) {
    if (config || key) forget()
    setUrl(next)
    invalidate()
  }
  async function test() {
    if (call.current) return
    const controller = new AbortController()
    call.current = controller
    invalidate()
    setBusy(true)
    try {
      await complete(details, [{ role: 'user', content: '只回复 OK' }], controller)
      accept(true)
      setMessage('连接成功。确认配置后即可对话。')
    } catch (e) {
      fail(true)
      setMessage((e as Error).message)
    } finally {
      call.current = null
      setBusy(false)
    }
  }
  return (
    <div className={css.setup}>
      <h3>
        <ShieldCheck size={20} /> 模型配置
      </h3>
      <p>
        问题与选定的数据将直接发给服务商，可能产生费用。密钥只在当前页面内存中使用，刷新或重启后需重填。请使用个人限额密钥。
      </p>
      {!window.isSecureContext && (
        <div role="alert">
          当前页面不安全，请使用 HTTPS、电脑本机 localhost 或安卓安装包。本地查询仍可用。
        </div>
      )}
      <label className={css.check}>
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy || !window.isSecureContext}
          onChange={(e) => {
            enable(e.target.checked)
            if (!e.target.checked) forget()
          }}
        />
        启用 AI 助手
      </label>
      {enabled && (
        <>
          <fieldset className={css.form} disabled={busy}>
            <h3>1 · 选择服务商</h3>
            <label>
              模型服务商
              <select
                value={custom ? 'custom' : 'deepseek'}
                onChange={(e) => {
                  const next = e.target.value === 'custom'
                  setCustom(next)
                  changeAddress(next ? '' : deepSeek)
                  setModel(next ? '' : 'deepseek-flash')
                }}
              >
                <option value="deepseek">DeepSeek</option>
                <option value="custom">自定义 · 兼容 Chat Completions</option>
              </select>
            </label>
            <details className={css.advanced} open={custom} key={String(custom)}>
              <summary>{custom ? '自定义接口' : '高级设置 · ' + model}</summary>
              <label>
                API 地址
                <input
                  type="url"
                  readOnly={!custom}
                  value={url}
                  placeholder="https://example.com/v1/chat/completions"
                  onChange={(e) => changeAddress(e.target.value)}
                />
              </label>
              {custom && (
                <small>
                  请输入可信的完整 HTTPS
                  接口地址，密钥将交给该服务商。更换地址会清除现有密钥和对话。
                </small>
              )}
              <label>
                模型名称
                <input
                  value={model}
                  maxLength={100}
                  onChange={(e) => {
                    setModel(e.target.value)
                    invalidate()
                  }}
                />
              </label>
            </details>
            <h3>2 · 验证连接</h3>
            <div>
              <label htmlFor="aiKey">API Key</label>
              <div className={css.inline}>
                <input
                  id="aiKey"
                  autoComplete="off"
                  spellCheck={false}
                  type={show ? 'text' : 'password'}
                  value={key}
                  maxLength={1024}
                  disabled={!host}
                  onChange={(e) => {
                    setKey(e.target.value)
                    invalidate()
                  }}
                />
                <button
                  type="button"
                  className={css.icon}
                  aria-label={show ? '隐藏密钥' : '显示密钥'}
                  onClick={() => reveal(!show)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </div>
            <small>
              {host ? '接收方 · ' + host : '请先填写有效的 HTTPS 接口地址'}
              。测试只发送固定短句，不含个人记录。
            </small>
            <div className={css.inline}>
              <button
                type="button"
                disabled={!host || !details.model || !details.key}
                className="secondary"
                onClick={() => void test()}
              >
                {busy ? '正在测试…' : '测试连接'}
              </button>
              <button
                type="button"
                className={css.link}
                onClick={() => {
                  forget()
                  setMessage('已清除密钥、授权与会话。')
                }}
              >
                清除密钥
              </button>
            </div>
            {message && (
              <small role="status">
                {failed ? '连接异常 · ' : ''}
                {message}
              </small>
            )}
            {failed && (
              <button type="button" className={css.link} onClick={() => apply(session, true)}>
                返回对话，查本机记录
              </button>
            )}
            {tested && (
              <>
                <h3>3 · 数据授权（可选）</h3>
                <p>
                  默认不附带记录。勾选后，每次发送前仍可调整。修改授权或配置会清空之前的对话，已发送的内容无法撤回。
                </p>
                <Choices selected={grants} change={allow} />
                <button
                  type="button"
                  disabled={!tested}
                  onClick={() =>
                    apply(
                      {
                        config: details,
                        grants,
                        turns:
                          config === undefined ||
                          config.url !== url ||
                          config.model !== model ||
                          config.key !== key ||
                          grants !== session.grants
                            ? []
                            : session.turns,
                      },
                      true,
                    )
                  }
                >
                  确认配置
                </button>
              </>
            )}
          </fieldset>
        </>
      )}
      {!enabled && (
        <p>关闭时可以查询本机记录。关闭会立即清除密钥、授权和本次对话，保留手动保存的复盘。</p>
      )}
    </div>
  )
}
