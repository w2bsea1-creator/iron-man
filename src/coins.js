// Arc Coins economy (SEA Presents addition): patrol suits unlock with coins
// earned from patrol incidents, enemy defeats and completed flight tricks.
// Coins are earned only through play. Progress is stored on this device.
export const SUIT_PRICES={
  Vector:300,Specter:300,Squall:300,
  Kestrel:600,Vesper:600,Aurora:600,Manta:600,
  Bastion:1000,Ronin:1000,Atlas:1000,Forge:1000,
  Nacre:1600,Fathom:1600,Onyx:1600,Warden:1600,Halcyon:1600,Barrage:1600,
  Pulsar:2400,Comet:2400,Helios:2400,Citadel:2400,Prism:2400,Seraph:2400,
  Flux:3500,Stratos:3500,Eclipse:3500
}
const storageKey='ironman.coins.v1'
const TRICK_VALUE={'Vertical loop':5,'Corkscrew':6,'Wall kick':4}
const KILL_VALUE=4
const num=n=>Number.isFinite(n)&&n>=0&&n<1e9?Math.floor(n):0
const pad=n=>String(n).padStart(2,'0')

export function createCoins({onChange=()=>{},onPopup=()=>{}}={}){
  let store=null
  try{store=globalThis.localStorage}catch{}
  let state={coins:0,unlocked:['IRONMAN'],lifetime:0,day:'',firstPaid:false,incidentsToday:0,missionPaid:false}
  function load(){
    if(!store)return
    try{
      const d=JSON.parse(store.getItem(storageKey))
      if(d&&typeof d==='object'){
        state.coins=num(d.coins);state.lifetime=num(d.lifetime)
        if(Array.isArray(d.unlocked))state.unlocked=d.unlocked.filter(t=>typeof t==='string')
        if(!state.unlocked.includes('IRONMAN'))state.unlocked.unshift('IRONMAN')
        state.day=typeof d.day==='string'?d.day:'';state.firstPaid=!!d.firstPaid
        state.incidentsToday=num(d.incidentsToday);state.missionPaid=!!d.missionPaid
      }
    }catch{store=null}
  }
  function save(){
    if(!store)return
    try{store.setItem(storageKey,JSON.stringify(state))}catch{store=null}
  }
  load()
  const today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
  function rollDay(){
    const t=today()
    if(state.day!==t){state.day=t;state.firstPaid=false;state.incidentsToday=0;state.missionPaid=false}
  }
  rollDay()
  const priceOf=title=>SUIT_PRICES[title]||0
  const owns=title=>priceOf(title)===0||state.unlocked.includes(title)
  function award(n){
    n=Math.floor(n)
    if(!(n>0))return
    state.coins+=n;state.lifetime+=n;save();onChange(state.coins);onPopup(n)
  }
  function unlock(title){
    const price=priceOf(title)
    if(!price||owns(title)||state.coins<price)return false
    state.coins-=price;state.unlocked.push(title);save();onChange(state.coins)
    return true
  }

  let clock=0,pollAt=0,prevKills=null,prevClears=null,wasActive=false,startAt=0,collapsesAtStart=0
  let lastClearAt=-99,pendingLandUntil=-1,prevTrick='',prevPhase=0,chain=0,chainAt=-99,styleStart=0,styleSum=0

  function update(dt,snap){
    if(!(dt>0&&dt<=.25)||!snap)return
    clock+=dt;rollDay()

    // Completed flight tricks pay style coins, capped per minute.
    const name=snap.trick||''
    if(prevTrick&&!name&&TRICK_VALUE[prevTrick]&&prevPhase>=.98){
      if(clock-chainAt>3.5)chain=0
      chain=Math.min(chain+1,3);chainAt=clock
      if(clock-styleStart>=60){styleStart=clock;styleSum=0}
      const amount=Math.min(TRICK_VALUE[prevTrick]*chain,Math.max(0,50-styleSum))
      if(amount>0){styleSum+=amount;award(amount)}
    }
    if(name)prevPhase=snap.phase||0
    prevTrick=name

    // Gentle landing shortly after a clear pays a small bonus.
    if(pendingLandUntil>=0){
      if(snap.landed){award(10);pendingLandUntil=-1}
      else if(clock>pendingLandUntil)pendingLandUntil=-1
    }

    // Patrol kills/clears, polled at 10 Hz like the statistics sampler.
    pollAt-=dt
    if(pollAt>0)return
    pollAt=.1
    const p=snap.patrol()
    if(!p)return
    const kills=num(p.kills),clears=num(p.clears)
    if(prevKills===null)prevKills=kills
    if(prevClears===null)prevClears=clears
    if(kills<prevKills)prevKills=kills
    if(clears<prevClears)prevClears=clears
    const killDelta=kills-prevKills;prevKills=kills
    if(killDelta>0)award(killDelta*KILL_VALUE)
    if(p.active&&!wasActive){startAt=clock;collapsesAtStart=num(snap.collapses)}
    wasActive=!!p.active
    const clearDelta=clears-prevClears;prevClears=clears
    if(clearDelta>0){
      let reward=40
      if(startAt&&clock-startAt<=60)reward+=20
      if(num(snap.collapses)<=collapsesAtStart)reward+=15
      if(clock-lastClearAt<20)reward=Math.ceil(reward/2)
      lastClearAt=clock
      award(reward)
      pendingLandUntil=clock+20
      rollDay()
      state.incidentsToday++
      if(!state.firstPaid){state.firstPaid=true;award(50)}
      if(state.incidentsToday>=3&&!state.missionPaid){state.missionPaid=true;award(100)}
      save()
    }
  }

  return {balance:()=>state.coins,owns,priceOf,unlock,award,update,
    get lifetime(){return state.lifetime}}
}
