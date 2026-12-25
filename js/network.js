// PeerJS Cloud handles discovery. Keep its built-in STUN/TURN configuration.
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const prefix = 'durak-v1-'
const timeout = 14_000

export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join('')
}

export const hostRoom = (code, handlers) => session(code, handlers, true)
export const joinRoom = (code, handlers) => session(code, handlers, false)

function session(code, handlers, hosting) {
  let peer, stopped = false, online = false
  let watchdog, retry, deadline, attempts = 0
  const links = new Set()

  function dispose() {
    const previous = peer
    peer = null
    clearTimeout(watchdog)
    for (const link of links) link.close()
    previous?.destroy()
  }

  function close() {
    if (stopped) return
    stopped = true
    clearTimeout(retry)
    clearTimeout(deadline)
    dispose()
  }

  function fail(text) {
    if (stopped) return
    close()
    handlers.error?.(text, true)
  }

  function recover(reason) {
    if (stopped || retry) return
    // Once a room is live, losing the signalling socket needn't end a game.
    // Guests only need a new Peer when the data channel itself goes away.
    if (!hosting && online) return
    clearTimeout(watchdog)
    const delay = Math.min(1500 * 2 ** attempts, 6000)
    retry = setTimeout(start, delay)
    if (!hosting || !online) dispose()
    if (attempts++ === 0) handlers.error?.(reason, false)
  }

  function start() {
    retry = null
    if (stopped) return
    if (!window.Peer) return fail('Не удалось загрузить PeerJS. Обновите страницу.')
    if (!online && !deadline) {
      const reason = hosting
        ? 'Не удалось открыть комнату. Проверьте сеть и повторите попытку.'
        : 'Нет связи с ведущим. Проверьте код, вкладку ведущего и сеть.'
      deadline = setTimeout(() => fail(reason), hosting ? 30_000 : 45_000)
    }
    watchdog = setTimeout(() => {
      if (peer?.open && (hosting || online)) return
      if (hosting && online) peer?.disconnect()
      recover('Сервер не отвечает. Пробуем снова…')
    }, timeout)

    if (hosting && peer && !peer.destroyed) {
      try {
        if (!peer.disconnected) return
        peer.reconnect()
      } catch {
        recover('Восстанавливаем связь с сервером…')
      }
      return
    }

    try {
      peer = new window.Peer(prefix + (hosting ? code : newCode() + newCode()))
    } catch {
      return fail('Не удалось запустить WebRTC. Попробуйте другой браузер.')
    }
    const current = peer
    peer.on('open', () => {
      if (current !== peer) return
      if (hosting) {
        online = true
        reset()
        handlers.ready?.()
      } else {
        try {
          const conn = current.connect(prefix + code, { reliable: true, serialization: 'raw' })
          if (conn) attach(conn)
          else recover('Не удалось подключиться. Пробуем снова…')
        } catch {
          recover('Не удалось подключиться. Пробуем снова…')
        }
      }
    })
    peer.on('connection', conn => {
      if (current === peer && hosting && conn.serialization === 'raw' && links.size < 12) attach(conn)
      else conn.close()
    })
    peer.on('error', err => {
      if (current !== peer) return
      if (err.type === 'browser-incompatible') return fail('Браузер не поддерживает WebRTC.')
      if (hosting && !online && err.type === 'unavailable-id') return fail('Код занят. Создайте комнату ещё раз.')
      if (!hosting || !online) recover(err.type === 'peer-unavailable'
        ? 'Комната пока недоступна. Пробуем снова…'
        : 'Связь прервалась. Пробуем снова…')
    })
    const lost = () => {
      if (current === peer) recover('Восстанавливаем связь с сервером…')
    }
    peer.on('disconnected', lost)
    peer.on('close', lost)
  }

  function reset() {
    clearTimeout(watchdog)
    clearTimeout(deadline)
    clearTimeout(retry)
    deadline = retry = null
    attempts = 0
  }

  function attach(conn) {
    let opened = false, heartbeat, missed = 0
    const link = {
      send: value => send(JSON.stringify(value)),
      close: end
    }
    links.add(link)
    const opening = setTimeout(end, timeout)

    function send(raw) {
      if (!links.has(link) || !opened) return false
      try {
        conn.send(raw)
        return conn.open
      } catch {
        end()
        return false
      }
    }

    function end() {
      if (!links.delete(link)) return
      clearTimeout(opening)
      clearInterval(heartbeat)
      conn.close()
      if (stopped) return
      if (!hosting) online = false
      if (opened) handlers.disconnect?.(link)
      if (!hosting) recover('Восстанавливаем связь с ведущим…')
    }

    conn.on('open', () => {
      if (opened || !links.has(link)) return
      clearTimeout(opening)
      opened = true
      if (!hosting) {
        online = true
        reset()
      }
      // Count unanswered probes, not elapsed wall time after a tab sleeps.
      heartbeat = setInterval(() => {
        if (missed++ >= 5) end()
        else send('?')
      }, 8000)
      handlers.connect?.(link)
    })
    conn.on('data', raw => {
      if (!opened || !links.has(link)) return
      missed = 0
      if (raw === '?') return send('!')
      if (raw === '!') return
      if (typeof raw !== 'string' || raw.length > 32768) return end()
      let data
      try { data = JSON.parse(raw) } catch { return end() }
      if (data && typeof data === 'object' && !Array.isArray(data)) handlers.message?.(link, data)
    })
    conn.on('close', end)
    conn.on('error', end)
  }

  queueMicrotask(start)
  return { close }
}
