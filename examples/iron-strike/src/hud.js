// DOM overlay: bars, counters, hit markers, kill feed and the end screens.
// All writes are guarded by the previous value so a quiet frame touches no DOM.

export class HUD {
  constructor() {
    const $ = id => document.getElementById(id)
    this.el = {
      wave: $('wave'), hostiles: $('hostiles'), score: $('score'), combo: $('combo'),
      shieldBar: $('shieldbar'), healthBar: $('healthbar'), heatBar: $('heatbar'),
      shieldNum: $('shieldnum'), healthNum: $('healthnum'), heatNum: $('heatnum'),
      heattrack: $('heattrack'), healthRow: document.querySelector('.bar.health'),
      crosshair: $('crosshair'), hitmark: $('hitmark'), feed: $('feed'),
      banner: $('banner'), bannerTitle: $('bannertitle'), bannerText: $('bannertext'),
      bossbar: $('bossbar'), bossfill: $('bossfill'),
      hurt: $('hurt'), lowhp: $('lowhp'),
      rscore: $('rscore'), rwave: $('rwave'), rkills: $('rkills'),
      raccuracy: $('raccuracy'), rtime: $('rtime'), rcombo: $('rcombo'),
      mute: $('mute')
    }
    this.last = {}
    this.bannerTimer = 0
    this.comboTimer = 0
  }

  screen(name) {
    document.body.dataset.screen = name
    for (const id of ['boot', 'pause', 'dead']) {
      const element = document.getElementById(id)
      if (element) element.hidden = id !== name
    }
  }

  set(key, element, value, apply) {
    if (this.last[key] === value) return
    this.last[key] = value
    apply(element, value)
  }

  vitals(player) {
    const shield = Math.max(0, Math.round(player.shield))
    const health = Math.max(0, Math.round(player.health))
    const heat = Math.round(player.heat)
    this.set('shield', this.el.shieldBar, shield, (el, v) => { el.style.transform = `scaleX(${v / 100})` })
    this.set('shieldNum', this.el.shieldNum, shield, (el, v) => { el.textContent = v })
    this.set('health', this.el.healthBar, health, (el, v) => { el.style.transform = `scaleX(${v / 100})` })
    this.set('healthNum', this.el.healthNum, health, (el, v) => { el.textContent = v })
    this.set('heat', this.el.heatBar, heat, (el, v) => { el.style.transform = `scaleX(${v / 100})` })
    this.set('healthLow', this.el.healthRow, health < 35, (el, on) => el.classList.toggle('low', on))
    this.set('overheated', this.el.heattrack, player.overheated, (el, on) => el.classList.toggle('over', on))
    const heatLabel = player.overheated ? 'VENT' : heat > 78 ? 'HOT' : heat > 30 ? 'WARM' : 'READY'
    this.set('heatLabel', this.el.heatNum, heatLabel, (el, v) => { el.textContent = v })
    this.set('lowhp', this.el.lowhp, health < 30 && player.health > 0, (el, on) => el.classList.toggle('on', on))
  }

  weapon(charge, spread) {
    this.set('spread', this.el.crosshair, Math.round(spread * 100), (el, value) => {
      el.style.setProperty('--spread', (7 + value * 0.16).toFixed(1) + 'px')
    })
    this.set('over', this.el.crosshair, charge > 0.55, (el, on) => el.classList.toggle('over', on))
  }

  wave(wave, hostiles) {
    this.set('wave', this.el.wave, wave, (el, v) => { el.textContent = v })
    this.set('hostiles', this.el.hostiles, hostiles, (el, v) => { el.textContent = v })
  }

  score(score, combo) {
    this.set('score', this.el.score, score, (el, v) => { el.textContent = v.toLocaleString('en-US') })
    if (this.last.combo !== combo) {
      this.last.combo = combo
      this.el.combo.textContent = '×' + combo
      this.el.combo.classList.remove('bump')
      void this.el.combo.offsetWidth
      this.el.combo.classList.add('bump')
    }
  }

  hit(killed, weak) {
    const el = this.el.hitmark
    el.classList.remove('hit', 'kill')
    void el.offsetWidth
    el.classList.add(killed ? 'kill' : 'hit')
  }

  push(text, tone = '') {
    const item = document.createElement('div')
    if (tone) item.className = tone
    item.textContent = text
    this.el.feed.appendChild(item)
    while (this.el.feed.childElementCount > 5) this.el.feed.firstElementChild.remove()
    setTimeout(() => item.remove(), 3200)
  }

  banner(title, text = '', warn = false, time = 2000) {
    this.el.bannerTitle.textContent = title
    this.el.bannerText.textContent = text
    this.el.banner.classList.toggle('warn', warn)
    this.el.banner.classList.add('show')
    clearTimeout(this.bannerTimer)
    this.bannerTimer = setTimeout(() => this.el.banner.classList.remove('show'), time)
  }

  boss(enemy) {
    if (!enemy) {
      this.el.bossbar.hidden = true
      return
    }
    this.el.bossbar.hidden = false
    const ratio = Math.max(0, enemy.hp / enemy.maxHp)
    this.set('bossfill', this.el.bossfill, Math.round(ratio * 200), (el, v) => {
      el.style.transform = `scaleX(${v / 200})`
    })
  }

  damage(amount) {
    const el = this.el.hurt
    el.style.transition = 'none'
    el.style.opacity = String(Math.min(0.95, 0.18 + amount / 22))
    void el.offsetWidth
    el.style.transition = 'opacity .35s ease-out'
    el.style.opacity = '0'
  }

  results({ score, wave, kills, shots, hits, time, combo }) {
    this.el.rscore.textContent = score.toLocaleString('en-US')
    this.el.rwave.textContent = wave
    this.el.rkills.textContent = kills
    this.el.raccuracy.textContent = (shots ? Math.round((hits / shots) * 100) : 0) + '%'
    const minutes = Math.floor(time / 60)
    const seconds = Math.floor(time % 60).toString().padStart(2, '0')
    this.el.rtime.textContent = minutes + ':' + seconds
    this.el.rcombo.textContent = '×' + combo
  }

  muteLabel(muted) {
    this.el.mute.textContent = 'Sound: ' + (muted ? 'off' : 'on')
  }
}
