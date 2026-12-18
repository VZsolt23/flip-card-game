import { useEffect, useMemo, useRef, useState } from 'react'

const TARGET = 200
const STORAGE_KEY = 'flip-scoreboard-v1'
const COLORS = ['#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#38d9a9', '#4dabf7', '#9775fa', '#f783ac']

const uid = () => Math.random().toString(36).slice(2, 9)

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (raw && Array.isArray(raw.players)) return raw
  } catch {}
  return { players: [], rounds: [], started: false, mode: 'total' }
}

async function api(path, opts) {
  const r = await fetch('/api/session' + path, opts)
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

const JSON_HDR = { 'content-type': 'application/json' }

function fromUrl(saved) {
  const code = new URLSearchParams(location.search).get('s')?.trim().toUpperCase()
  if (!code) return saved
  history.replaceState(null, '', location.pathname)
  if (saved.session?.code === code) return saved
  return { players: [], rounds: [], started: false, mode: saved.mode, view: saved.view, session: { code } }
}

export default function App() {
  const [state, setState] = useState(() => fromUrl(load()))
  const [sync, setSync] = useState('ok')
  const [retry, setRetry] = useState(0)
  const { players, rounds, started, mode, session } = state
  const view = state.view || 'cards'
  const isHost = !!session?.hostKey
  const viewer = !!session && !isHost

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  const patch = (p) => setState((s) => ({ ...s, ...p }))

  // Házigazda: minden változást feltölt a szerverre.
  useEffect(() => {
    if (!isHost) return
    const t = setTimeout(() => {
      api('/' + session.code, {
        method: 'PUT',
        headers: { ...JSON_HDR, 'x-host-key': session.hostKey },
        body: JSON.stringify({ players, rounds, started }),
      })
        .then(() => setSync('ok'))
        .catch((e) => {
          setSync(e.message === '404' ? 'notfound' : 'error')
          if (e.message !== '404') setTimeout(() => setRetry((n) => n + 1), 5000)
        })
    }, 300)
    return () => clearTimeout(t)
  }, [players, rounds, started, isHost, session?.code, session?.hostKey, retry])

  // Néző: 2 másodpercenként lekérdezi az aktuális állást.
  useEffect(() => {
    if (!viewer) return
    let stop = false
    let version = -1
    const tick = async () => {
      try {
        const d = await api(`/${session.code}?v=${version}`)
        if (stop) return
        setSync('ok')
        if (!d.unchanged) {
          version = d.version
          setState((s) => ({ ...s, ...d.state }))
        }
      } catch (e) {
        if (!stop) setSync(e.message === '404' ? 'notfound' : 'error')
      }
    }
    tick()
    const id = setInterval(tick, 2000)
    return () => {
      stop = true
      clearInterval(id)
    }
  }, [viewer, session?.code])

  const startSession = async () => {
    try {
      const d = await api('', {
        method: 'POST',
        headers: JSON_HDR,
        body: JSON.stringify({ players, rounds, started }),
      })
      setSync('ok')
      patch({ session: { code: d.code, hostKey: d.hostKey } })
    } catch {
      alert('Nem sikerült elindítani a sessiont. (Az online megosztás csak a kitelepített Netlify oldalon, vagy "netlify dev" alatt működik.)')
    }
  }

  const joinSession = (code) =>
    setState((s) => ({ players: [], rounds: [], started: false, mode: s.mode, view: s.view, session: { code } }))

  const leaveSession = () => {
    if (isHost) {
      if (!confirm('Leállítod a megosztást? A játék nálad megmarad, de a csatlakozók nem látják tovább.')) return
      patch({ session: null })
    } else {
      setState((s) => ({ players: [], rounds: [], started: false, mode: s.mode, view: s.view, session: null }))
    }
  }

  const totals = useMemo(() => {
    const t = {}
    players.forEach((p) => (t[p.id] = 0))
    rounds.forEach((r) => players.forEach((p) => (t[p.id] += r[p.id] || 0)))
    return t
  }, [players, rounds])

  const winner = useMemo(() => {
    const reached = players.filter((p) => totals[p.id] >= TARGET)
    if (!reached.length) return null
    const max = Math.max(...reached.map((p) => totals[p.id]))
    const top = players.filter((p) => totals[p.id] === max)
    return top.length === 1 ? top[0] : { tie: true, players: top }
  }, [players, totals])

  const newGame = () => {
    if (rounds.length && !confirm('Biztosan új játékot kezdesz? A jelenlegi állás elvész.')) return
    setState({ players: [], rounds: [], started: false, mode, view, session })
  }

  const rematch = () => patch({ rounds: [] })
  const undo = viewer ? null : () => patch({ rounds: rounds.slice(0, -1) })
  const deleteRound = viewer ? null : (i) => patch({ rounds: rounds.filter((_, idx) => idx !== i) })

  return (
    <div className="app">
      <header className="top">
        <div className="logo">
          <span className="logo-card">F</span>
          <div>
            <h1>Flip</h1>
            <p>Pontszámláló · cél: {TARGET} pont</p>
          </div>
        </div>
        {started && !viewer && (
          <button className="btn ghost" onClick={newGame}>
            Új játék
          </button>
        )}
      </header>

      <SessionBar
        session={session}
        isHost={isHost}
        sync={sync}
        onStart={startSession}
        onLeave={leaveSession}
      />

      {!started ? (
        viewer ? (
          <WaitingCard players={players} sync={sync} />
        ) : (
          <>
            <Setup players={players} onChange={(p) => patch({ players: p })} onStart={() => patch({ started: true })} />
            {!session && <JoinCard onJoin={joinSession} />}
          </>
        )
      ) : (
        <>
          {winner && (
            <WinnerBanner
              winner={winner}
              totals={totals}
              onRematch={viewer ? null : rematch}
              onNew={viewer ? null : newGame}
            />
          )}
          <div className="seg view-seg">
            <button className={view === 'cards' ? 'on' : ''} onClick={() => patch({ view: 'cards' })}>
              Kártyák
            </button>
            <button className={view === 'table' ? 'on' : ''} onClick={() => patch({ view: 'table' })}>
              Táblázat
            </button>
          </div>
          {view === 'cards' ? (
            <Scoreboard players={players} totals={totals} rounds={rounds} winner={winner} onUndo={undo} />
          ) : (
            <ScoreTable
              players={players}
              totals={totals}
              rounds={rounds}
              winner={winner}
              onUndo={undo}
              onDelete={deleteRound}
            />
          )}
          {!viewer && !(winner && !winner.tie) && (
            <RoundEntry
              key={rounds.length}
              players={players}
              roundNo={rounds.length + 1}
              onSubmit={(scores) => patch({ rounds: [...rounds, scores] })}
            />
          )}
          {view === 'cards' && <History players={players} rounds={rounds} onDelete={deleteRound} />}
        </>
      )}
    </div>
  )
}

function SessionBar({ session, isHost, sync, onStart, onLeave }) {
  if (!session) {
    return (
      <button className="btn ghost live-start" onClick={onStart}>
        📡 Élő session indítása (megosztás másokkal)
      </button>
    )
  }
  const link = `${location.origin}/?s=${session.code}`
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      alert('Link kimásolva!')
    } catch {
      prompt('Másold ki a linket:', link)
    }
  }
  const status =
    sync === 'ok' ? { t: 'Élő', c: 'ok' } : sync === 'notfound' ? { t: 'Session nem található', c: 'bad' } : { t: 'Nincs kapcsolat…', c: 'warn' }
  return (
    <div className="sessionbar">
      <span className={`status ${status.c}`}>
        <i /> {status.t}
      </span>
      <div className="code-wrap">
        <span className="muted">{isHost ? 'Session kód' : 'Csatlakozva'}</span>
        <strong className="code">{session.code}</strong>
      </div>
      <div className="row tight">
        {isHost && (
          <button className="btn small" onClick={copy}>
            🔗 Link másolása
          </button>
        )}
        <button className="btn ghost small" onClick={onLeave}>
          {isHost ? 'Megosztás leállítása' : 'Kilépés'}
        </button>
      </div>
    </div>
  )
}

function JoinCard({ onJoin }) {
  const [code, setCode] = useState('')
  const submit = (e) => {
    e.preventDefault()
    if (code.trim()) onJoin(code.trim().toUpperCase())
  }
  return (
    <form className="card" onSubmit={submit}>
      <h2>Csatlakozás sessionhöz</h2>
      <p className="hint">Ha valaki már indított egy élő sessiont, add meg a kódját, és követheted az állást.</p>
      <div className="row">
        <input
          className="input code-input"
          placeholder="KÓD"
          maxLength={8}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
        <button className="btn primary" type="submit" disabled={!code.trim()}>
          Csatlakozás
        </button>
      </div>
    </form>
  )
}

function WaitingCard({ players, sync }) {
  return (
    <section className="card">
      <h2>{sync === 'notfound' ? 'A session nem található' : 'Várakozás a játék indítására…'}</h2>
      {players.length > 0 && (
        <ul className="chips">
          {players.map((p) => (
            <li key={p.id} className="player-chip" style={{ '--c': p.color }}>
              <span className="dot" />
              {p.name}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Setup({ players, onChange, onStart }) {
  const [name, setName] = useState('')
  const inputRef = useRef(null)

  const add = (e) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    onChange([...players, { id: uid(), name: n, color: COLORS[players.length % COLORS.length] }])
    setName('')
    inputRef.current?.focus()
  }

  return (
    <section className="card">
      <h2>Játékosok</h2>
      <form className="row" onSubmit={add}>
        <input
          ref={inputRef}
          className="input"
          placeholder="Játékos neve…"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
        <button className="btn primary" type="submit">
          Hozzáadás
        </button>
      </form>

      {players.length > 0 && (
        <ul className="chips">
          {players.map((p) => (
            <li key={p.id} className="player-chip" style={{ '--c': p.color }}>
              <span className="dot" />
              {p.name}
              <button aria-label="Törlés" onClick={() => onChange(players.filter((x) => x.id !== p.id))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      <button className="btn primary big" disabled={players.length < 2} onClick={onStart}>
        {players.length < 2 ? 'Legalább 2 játékos kell' : 'Játék indítása'}
      </button>
    </section>
  )
}

function Scoreboard({ players, totals, rounds, winner, onUndo }) {
  const sorted = [...players].sort((a, b) => totals[b.id] - totals[a.id])
  const leaderScore = sorted.length ? totals[sorted[0].id] : 0
  const winnerIds = winner ? (winner.tie ? winner.players.map((p) => p.id) : [winner.id]) : []

  return (
    <section className="card">
      <div className="card-head">
        <h2>Állás</h2>
        <div className="row tight">
          <span className="muted">{rounds.length} kör lejátszva</span>
          {rounds.length > 0 && onUndo && (
            <button className="btn ghost small" onClick={onUndo}>
              ↩ Utolsó kör visszavonása
            </button>
          )}
        </div>
      </div>
      <ol className="board">
        {sorted.map((p, i) => {
          const score = totals[p.id]
          const pct = Math.max(0, Math.min(100, (score / TARGET) * 100))
          const isWin = winnerIds.includes(p.id)
          const lead = !winner && rounds.length > 0 && score === leaderScore
          return (
            <li key={p.id} className={`pl ${isWin ? 'win' : ''}`} style={{ '--c': p.color }}>
              <span className="rank">{isWin ? '🏆' : i + 1}</span>
              <div className="pl-main">
                <div className="pl-top">
                  <span className="pl-name">
                    {p.name}
                    {lead && <em className="tag">vezet</em>}
                  </span>
                  <span className="pl-score">
                    {score}
                    <small>/{TARGET}</small>
                  </span>
                </div>
                <div className="bar">
                  <div className="fill" style={{ width: pct + '%' }} />
                </div>
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function WinnerBanner({ winner, totals, onRematch, onNew }) {
  return (
    <section className="winner">
      {winner.tie ? (
        <>
          <div className="trophy">🤝</div>
          <h2>Döntetlen az élen!</h2>
          <p>
            {winner.players.map((p) => p.name).join(' és ')} – {totals[winner.players[0].id]} pont. Játsszatok még egy
            kört!
          </p>
        </>
      ) : (
        <>
          <div className="trophy">🏆</div>
          <h2>{winner.name} nyert!</h2>
          <p>{totals[winner.id]} ponttal elérte a {TARGET}-at.</p>
          {onRematch && (
            <div className="row center">
              <button className="btn primary" onClick={onRematch}>
                Visszavágó (ugyanazok)
              </button>
              <button className="btn ghost" onClick={onNew}>
                Új játék
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}

const NUMBERS = Array.from({ length: 13 }, (_, i) => i)
const MODS = ['+2', '+4', '+6', '+8', '+10']
const FLIP7_BONUS = 15

function scoreOf(e) {
  if (e.bust) return { total: 0, base: 0, bonus: 0, flip7: false }
  const sum = e.nums.reduce((a, b) => a + b, 0)
  const base = e.mods.includes('x2') ? sum * 2 : sum
  const plus = e.mods.filter((m) => m !== 'x2').reduce((a, m) => a + parseInt(m, 10), 0)
  const flip7 = e.nums.length >= 7
  return { total: base + plus + (flip7 ? FLIP7_BONUS : 0), base, bonus: plus, flip7 }
}

function RoundEntry({ players, roundNo, onSubmit }) {
  const [entries, setEntries] = useState(() =>
    Object.fromEntries(players.map((p) => [p.id, { nums: [], mods: [], bust: false }]))
  )

  const upd = (id, f) => setEntries((all) => ({ ...all, [id]: { ...all[id], ...f(all[id]) } }))
  const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])

  // Minden módosító kártyából csak 1 db van a pakliban → körönként 1 játékosé lehet.
  const modOwner = {}
  players.forEach((p) => entries[p.id].mods.forEach((m) => (modOwner[m] = p.id)))

  const submit = (e) => {
    e.preventDefault()
    const scores = {}
    players.forEach((p) => (scores[p.id] = scoreOf(entries[p.id]).total))
    onSubmit(scores)
  }

  return (
    <form className="card" onSubmit={submit}>
      <div className="card-head">
        <h2>{roundNo}. kör</h2>
        <span className="muted">Jelöld a játékosok kártyáit – a pont automatikus</span>
      </div>

      <div className="entries">
        {players.map((p) => {
          const e = entries[p.id]
          const sc = scoreOf(e)
          const full = e.nums.length >= 7
          return (
            <div className={`entry ${e.bust ? 'bust' : ''} ${sc.flip7 ? 'flip7' : ''}`} key={p.id} style={{ '--c': p.color }}>
              <div className="entry-head">
                <div className="entry-name">
                  <span className="dot" />
                  {p.name}
                </div>
                <div className="entry-score">
                  {sc.flip7 && <span className="badge gold">FLIP 7 +{FLIP7_BONUS}</span>}
                  {e.bust && <span className="badge red">BUST</span>}
                  <strong>{sc.total}</strong>
                </div>
              </div>

              <div className="cards">
                {NUMBERS.map((n) => (
                  <button
                    type="button"
                    key={n}
                    className={`card-btn ${e.nums.includes(n) ? 'on' : ''}`}
                    disabled={e.bust || (full && !e.nums.includes(n))}
                    onClick={() => upd(p.id, (cur) => ({ nums: toggle(cur.nums, n) }))}
                  >
                    {n}
                  </button>
                ))}
              </div>

              <div className="cards mods">
                {MODS.map((m) => {
                  const taken = modOwner[m] && modOwner[m] !== p.id
                  return (
                    <button
                      type="button"
                      key={m}
                      className={`card-btn mod ${e.mods.includes(m) ? 'on' : ''}`}
                      disabled={e.bust || taken}
                      title={taken ? 'Ezt a kártyát már más kapta ebben a körben' : ''}
                      onClick={() => upd(p.id, (cur) => ({ mods: toggle(cur.mods, m) }))}
                    >
                      {m}
                    </button>
                  )
                })}
                {(() => {
                  const taken = modOwner['x2'] && modOwner['x2'] !== p.id
                  return (
                    <button
                      type="button"
                      className={`card-btn mod x2 ${e.mods.includes('x2') ? 'on' : ''}`}
                      disabled={e.bust || taken}
                      title={taken ? 'A ×2 kártyát már más kapta ebben a körben' : ''}
                      onClick={() => upd(p.id, (cur) => ({ mods: toggle(cur.mods, 'x2') }))}
                    >
                      ×2
                    </button>
                  )
                })()}
                <button
                  type="button"
                  className={`card-btn bust-btn ${e.bust ? 'on' : ''}`}
                  onClick={() => upd(p.id, (cur) => ({ bust: !cur.bust }))}
                >
                  Bust
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <button className="btn primary big" type="submit">
        Kör mentése
      </button>
    </form>
  )
}

function History({ players, rounds, onDelete }) {
  if (!rounds.length) return null
  return (
    <section className="card">
      <h2>Körök</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              {players.map((p) => (
                <th key={p.id} style={{ color: p.color }}>
                  {p.name}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {rounds.map((r, i) => (
              <tr key={i}>
                <td className="muted">{i + 1}</td>
                {players.map((p) => (
                  <td key={p.id}>{r[p.id] || 0}</td>
                ))}
                <td>
                  {onDelete && (
                    <button className="del" title="Kör törlése" onClick={() => onDelete(i)}>
                      ×
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function ScoreTable({ players, totals, rounds, winner, onUndo, onDelete }) {
  const winnerIds = winner ? (winner.tie ? winner.players.map((p) => p.id) : [winner.id]) : []
  const running = {}
  players.forEach((p) => (running[p.id] = 0))
  const rows = rounds.map((r) => {
    const cells = players.map((p) => {
      running[p.id] += r[p.id] || 0
      return { score: r[p.id] || 0, total: running[p.id] }
    })
    return cells
  })
  const max = Math.max(...players.map((p) => totals[p.id]))

  return (
    <section className="card">
      <div className="card-head">
        <h2>Pontlap</h2>
        {rounds.length > 0 && onUndo && (
          <button className="btn ghost small" onClick={onUndo}>
            ↩ Utolsó kör visszavonása
          </button>
        )}
      </div>
      <div className="table-wrap">
        <table className="sheet">
          <thead>
            <tr>
              <th>Kör</th>
              {players.map((p) => (
                <th key={p.id} style={{ '--c': p.color }}>
                  <span className="dot" /> {p.name}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((cells, i) => (
              <tr key={i}>
                <td className="muted">{i + 1}</td>
                {cells.map((c, k) => (
                  <td key={players[k].id}>
                    <div className="cell-score">{c.score}</div>
                    <div className="cell-total">{c.total}</div>
                  </td>
                ))}
                <td>
                  {onDelete && (
                    <button className="del" title="Kör törlése" onClick={() => onDelete(i)}>
                      ×
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={players.length + 2} className="muted">
                  Még nincs lejátszott kör.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td>Össz.</td>
              {players.map((p) => (
                <td
                  key={p.id}
                  className={`sum-cell ${winnerIds.includes(p.id) ? 'win' : ''} ${
                    !winner && rounds.length > 0 && totals[p.id] === max ? 'lead' : ''
                  }`}
                  style={{ '--c': p.color }}
                >
                  {winnerIds.includes(p.id) && '🏆 '}
                  {totals[p.id]}
                  <small>/{TARGET}</small>
                </td>
              ))}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="hint">Nagy szám: a kör pontja · kis szám: addigi összeg.</p>
    </section>
  )
}
