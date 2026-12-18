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

export default function App() {
  const [state, setState] = useState(load)
  const { players, rounds, started, mode } = state
  const view = state.view || 'cards'

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  const patch = (p) => setState((s) => ({ ...s, ...p }))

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
    setState({ players: [], rounds: [], started: false, mode, view })
  }

  const rematch = () => patch({ rounds: [] })
  const undo = () => patch({ rounds: rounds.slice(0, -1) })
  const deleteRound = (i) => patch({ rounds: rounds.filter((_, idx) => idx !== i) })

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
        {started && (
          <button className="btn ghost" onClick={newGame}>
            Új játék
          </button>
        )}
      </header>

      {!started ? (
        <Setup players={players} onChange={(p) => patch({ players: p })} onStart={() => patch({ started: true })} />
      ) : (
        <>
          {winner && <WinnerBanner winner={winner} totals={totals} onRematch={rematch} onNew={newGame} />}
          <div className="seg view-seg">
            <button className={view === 'cards' ? 'on' : ''} onClick={() => patch({ view: 'cards' })}>
              Kártyák
            </button>
            <button className={view === 'table' ? 'on' : ''} onClick={() => patch({ view: 'table' })}>
              Táblázat
            </button>
          </div>
          {view === 'cards' ? (
            <Scoreboard
              players={players}
              totals={totals}
              rounds={rounds}
              winner={winner}
              onUndo={undo}
            />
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
          {!(winner && !winner.tie) && (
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
          {rounds.length > 0 && (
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
          <div className="row center">
            <button className="btn primary" onClick={onRematch}>
              Visszavágó (ugyanazok)
            </button>
            <button className="btn ghost" onClick={onNew}>
              Új játék
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function RoundEntry({ players, mode, setMode, roundNo, onSubmit }) {
  const [entries, setEntries] = useState(() =>
    Object.fromEntries(players.map((p) => [p.id, { chips: [], draft: '' }]))
  )
  const refs = useRef({})

  const upd = (id, f) => setEntries((e) => ({ ...e, [id]: { ...e[id], ...f(e[id]) } }))
  const num = (s) => {
    const n = parseInt(s, 10)
    return Number.isFinite(n) ? n : 0
  }
  const valueOf = (id) => {
    const e = entries[id]
    return mode === 'total' ? num(e.draft) : e.chips.reduce((a, b) => a + b, 0) + num(e.draft)
  }

  const focusNext = (idx) => {
    const next = players[idx + 1]
    if (next) refs.current[next.id]?.focus()
  }

  const onKey = (e, p, idx) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (mode === 'sum' && entries[p.id].draft.trim() !== '') {
        const n = num(entries[p.id].draft)
        upd(p.id, (cur) => ({ chips: [...cur.chips, n], draft: '' }))
      } else {
        focusNext(idx)
      }
    }
  }

  const submit = (e) => {
    e.preventDefault()
    const scores = {}
    players.forEach((p) => (scores[p.id] = valueOf(p.id)))
    onSubmit(scores)
  }

  return (
    <form className="card" onSubmit={submit}>
      <div className="card-head">
        <h2>{roundNo}. kör</h2>
        <div className="seg">
          <button type="button" className={mode === 'total' ? 'on' : ''} onClick={() => setMode('total')}>
            Összeg
          </button>
          <button type="button" className={mode === 'sum' ? 'on' : ''} onClick={() => setMode('sum')}>
            Összeadás
          </button>
        </div>
      </div>
      <p className="hint">
        {mode === 'total'
          ? 'Írd be a játékosok körönkénti összpontszámát.'
          : 'Írd be egyesével a pontokat, Enter-rel adod hozzá – az összeg automatikus.'}
      </p>

      <div className="entries">
        {players.map((p, idx) => {
          const e = entries[p.id]
          return (
            <div className="entry" key={p.id} style={{ '--c': p.color }}>
              <div className="entry-name">
                <span className="dot" />
                {p.name}
              </div>
              <div className="entry-input">
                {mode === 'sum' && e.chips.length > 0 && (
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
                    placeholder={mode === 'total' ? 'Pont' : '+ pont'}
                    value={e.draft}
                    onChange={(ev) => upd(p.id, () => ({ draft: ev.target.value }))}
                    onKeyDown={(ev) => onKey(ev, p, idx)}
                  />
                  {mode === 'sum' && (
                    <button
                      type="button"
                      className="btn icon"
                      disabled={e.draft.trim() === ''}
                      onClick={() => {
                        const n = num(e.draft)
                        upd(p.id, (cur) => ({ chips: [...cur.chips, n], draft: '' }))
                        refs.current[p.id]?.focus()
                      }}
                    >
                      +
                    </button>
                  )}
                  {mode === 'sum' && <div className="sum">= {valueOf(p.id)}</div>}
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
                  <button className="del" title="Kör törlése" onClick={() => onDelete(i)}>
                    ×
                  </button>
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
        {rounds.length > 0 && (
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
                  <button className="del" title="Kör törlése" onClick={() => onDelete(i)}>
                    ×
                  </button>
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
