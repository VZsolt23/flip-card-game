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
              mode={mode}
              setMode={(m) => patch({ mode: m })}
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

function RoundEntry({ players, mode, setMode, roundNo, onSubmit }) {
  const [entries, setEntries] = useState(() =>
    Object.fromEntries(players.map((p) => [p.id, { chips: [], draft: '', mode }]))
  )
  const [doubleId, setDoubleId] = useState(null)
  const refs = useRef({})

  const upd = (id, f) => setEntries((e) => ({ ...e, [id]: { ...e[id], ...f(e[id]) } }))
  const num = (s) => {
    const n = parseInt(s, 10)
    return Number.isFinite(n) ? n : 0
  }
  const rawOf = (id) => {
    const e = entries[id]
    return e.mode === 'total' ? num(e.draft) : e.chips.reduce((a, b) => a + b, 0) + num(e.draft)
  }
  const valueOf = (id) => (doubleId === id && entries[id].mode === 'sum' ? rawOf(id) * 2 : rawOf(id))

  const setPlayerMode = (id, m) => {
    upd(id, () => ({ mode: m }))
    if (m === 'total' && doubleId === id) setDoubleId(null)
  }

  const setAll = (m) => {
    setMode(m)
    setEntries((e) => Object.fromEntries(Object.entries(e).map(([id, v]) => [id, { ...v, mode: m }])))
    if (m === 'total') setDoubleId(null)
  }

  const addChip = (id) => {
    const n = num(entries[id].draft)
    upd(id, (cur) => ({ chips: [...cur.chips, n], draft: '' }))
  }

  const focusNext = (idx) => {
    const next = players[idx + 1]
    if (next) refs.current[next.id]?.focus()
  }

  const onKey = (e, p, idx) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (entries[p.id].mode === 'sum' && entries[p.id].draft.trim() !== '') addChip(p.id)
      else focusNext(idx)
    }
  }

  const submit = (e) => {
    e.preventDefault()
    const scores = {}
    players.forEach((p) => (scores[p.id] = valueOf(p.id)))
    onSubmit(scores)
  }

  const allMode = players.every((p) => entries[p.id].mode === 'total')
    ? 'total'
    : players.every((p) => entries[p.id].mode === 'sum')
      ? 'sum'
      : null

  return (
    <form className="card" onSubmit={submit}>
      <div className="card-head">
        <h2>{roundNo}. kör</h2>
        <div className="seg" title="Mindenkinek egyszerre">
          <button type="button" className={allMode === 'total' ? 'on' : ''} onClick={() => setAll('total')}>
            Összeg
          </button>
          <button type="button" className={allMode === 'sum' ? 'on' : ''} onClick={() => setAll('sum')}>
            Összeadás
          </button>
        </div>
      </div>
      <p className="hint">
        Játékosonként választhatod, hogy összeget írsz be, vagy egyesével összeadod a pontokat (Enter = hozzáad). Az
        összeadásnál egy játékosra, egyszer jelölhető 2×.
      </p>

      <div className="entries">
        {players.map((p, idx) => {
          const e = entries[p.id]
          const isSum = e.mode === 'sum'
          const isDouble = doubleId === p.id && isSum
          const doubleTaken = doubleId !== null && doubleId !== p.id
          return (
            <div className={`entry ${isDouble ? 'doubled' : ''}`} key={p.id} style={{ '--c': p.color }}>
              <div className="entry-head">
                <div className="entry-name">
                  <span className="dot" />
                  {p.name}
                </div>
                <div className="seg mini-seg">
                  <button type="button" className={!isSum ? 'on' : ''} onClick={() => setPlayerMode(p.id, 'total')}>
                    Összeg
                  </button>
                  <button type="button" className={isSum ? 'on' : ''} onClick={() => setPlayerMode(p.id, 'sum')}>
                    Összeadás
                  </button>
                </div>
              </div>
              <div className="entry-input">
                {isSum && e.chips.length > 0 && (
                  <div className="added">
                    {e.chips.map((c, i) => (
                      <button
                        type="button"
                        key={i}
                        className="mini"
                        title="Eltávolítás"
                        onClick={() => upd(p.id, (cur) => ({ chips: cur.chips.filter((_, k) => k !== i) }))}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                )}
                <div className="row tight">
                  <input
                    ref={(el) => (refs.current[p.id] = el)}
                    className="input num"
                    type="number"
                    inputMode="numeric"
                    placeholder={isSum ? '+ pont' : 'Pont'}
                    value={e.draft}
                    onChange={(ev) => upd(p.id, () => ({ draft: ev.target.value }))}
                    onKeyDown={(ev) => onKey(ev, p, idx)}
                  />
                  {isSum && (
                    <>
                      <button
                        type="button"
                        className="btn icon"
                        disabled={e.draft.trim() === ''}
                        onClick={() => {
                          addChip(p.id)
                          refs.current[p.id]?.focus()
                        }}
                      >
                        +
                      </button>
                      <button
                        type="button"
                        className={`btn x2 ${isDouble ? 'on' : ''}`}
                        disabled={doubleTaken}
                        title={doubleTaken ? 'Ebben a körben már valaki használta a 2×-t' : 'Duplázó (2×)'}
                        onClick={() => setDoubleId(isDouble ? null : p.id)}
                      >
                        2×
                      </button>
                      <div className="sum">
                        = {isDouble ? `${rawOf(p.id)}×2 = ` : ''}
                        {valueOf(p.id)}
                      </div>
                    </>
                  )}
                </div>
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
