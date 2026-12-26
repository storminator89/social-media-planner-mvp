// One observation per post. The same goal definition is used in the report,
// in the encrypted history and in the planner, including media-only posts.
const day = 86400000;
export function metricScore(metrics, goal) {
  const values = goal === 'interactions' ? [metrics.reactions, metrics.comments] : [metrics[goal]];
  if (!values.every(n => Number.isSafeInteger(n) && n >= 0)) return null;
  const sum = values.reduce((a,b) => a+b, 0);
  return Number.isSafeInteger(sum) ? sum : null;
}

export function timingSamples(posts, goal, now, days) {
  const unique = new Map();
  for (const {id,date,metrics} of posts) {
    const at = Date.parse(date), value = metricScore(metrics,goal);
    if (id && value !== null && now-at >= day && now-at <= days*day) unique.set(id,{at,value});
  }
  return unique;
}

function median(values) {
  const sorted = [...values].sort((a,b) => a-b);
  return (sorted[Math.floor((sorted.length-1)/2)] + sorted[Math.floor(sorted.length/2)])/2;
}

export function recommendTimes(samples, zone) {
  const format = new Intl.DateTimeFormat('en-GB',{
    timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', hourCycle:'h23'
  });
  const rows = Array.from(samples, ({at,value}) => {
    const p = Object.fromEntries(format.formatToParts(at).map(({type,value}) => [type,value]));
    const date = Date.UTC(+p.year,+p.month-1,+p.day);
    return {date, weekday:new Date(date).getUTCDay(), minutes:60*Number(p.hour)+Number(p.minute), value};
  });
  const result = {count:rows.length, zone, suggestions:[]};
  if (rows.length < 6) return result;
  // Compare like weekdays first. A broad hour-of-day pattern is useful for
  // sparse accounts, but is labelled separately and never claims a best day.
  for (const byDay of [true,false]) {
    const key = row => (byDay ? row.weekday*12 : 0) + Math.floor(row.minutes/120);
    const groups = new Map();
    for (const row of rows) {
      if (!groups.has(key(row))) groups.set(key(row),[]);
      groups.get(key(row)).push(row);
    }
    for (const [id,group] of groups) {
      const other = rows.filter(row => key(row)!==id);
      if (new Set(group.map(r=>r.date)).size < 3 || new Set(other.map(r=>r.date)).size < 3) continue;
      const typical = median(group.map(r=>r.value)), baseline = median(other.map(r=>r.value));
      if (typical-baseline < 1 || typical < 1.25*baseline) continue;
      const wins = group.reduce((n,a)=>n+other.filter(b=>a.value>b.value).length,0);
      if (wins*3 < group.length*other.length*2) continue;
      const center = median(group.map(r=>r.minutes));
      // Choose a tested time, not an interpolated minute or an invented weekday.
      const best = group.filter(r=>r.value>=typical).sort((a,b)=>
        Math.abs(a.minutes-center)-Math.abs(b.minutes-center) || b.date-a.date)[0];
      const time = [Math.floor(best.minutes/60), best.minutes%60].map(n=>String(n).padStart(2,'0')).join(':');
      result.suggestions.push({byDay,weekday:best.weekday,time,typical,baseline,count:group.length,others:other.length});
    }
    if (result.suggestions.length) break;
  }
  result.suggestions.sort((a,b)=>b.typical-a.typical || b.count-a.count || a.weekday-b.weekday || a.time.localeCompare(b.time));
  result.suggestions = result.suggestions.slice(0,3);
  return result;
}
