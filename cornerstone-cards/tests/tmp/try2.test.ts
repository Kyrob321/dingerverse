import { test } from 'vitest';
import { runGame } from '../../src/bots/runGame';
import { strategyByName } from '../../src/bots/strategies';
test('try2', () => {
  const agg: any = { pot:0, vis:0, buy:0, days:0, rev:{}, units:{}, so:{}, walks:0, aband:0, gnP:0, gn:0, gnProfit:0, tour:0, tourP:0, tourProfit:0, wait:0, served:0 };
  let rep: number[] = [];
  const r = runGame('seed2', 'normal', strategyByName('reasonable'), 'full', (s) => {
    const st = s.lastStats!; agg.days++; agg.pot += st.potential; agg.vis += st.visitors; agg.buy += st.buyers; agg.walks += st.priceWalks; agg.aband += st.abandons;
    agg.wait += st.waitTotal; agg.served += st.served;
    for (const [k,v] of Object.entries(st.revenue)) agg.rev[k] = (agg.rev[k]??0)+v;
    for (const [k,v] of Object.entries(st.unitsBySku)) { const kk = k.split(':')[0]; agg.units[kk] = (agg.units[kk]??0)+v; }
    for (const [k,v] of Object.entries(st.stockouts)) { const kk = k.split(':')[0]; agg.so[kk] = (agg.so[kk]??0)+v; }
    if (st.gameNight?.ran) { agg.gn++; agg.gnP += st.gameNight.players; agg.gnProfit += st.gameNight.profit; }
    if (st.tournament?.ran) { agg.tour++; agg.tourP += st.tournament.players; agg.tourProfit += st.tournament.profit; }
    if (s.day % 28 === 27) rep.push(Math.round(s.shop.reputation));
  });
  const d = agg.days;
  console.log('per day: potential', (agg.pot/d).toFixed(1), 'visitors', (agg.vis/d).toFixed(1), 'buyers', (agg.buy/d).toFixed(1), 'walks', (agg.walks/d).toFixed(1), 'abandons', (agg.aband/d).toFixed(2), 'avgwait', (agg.wait/Math.max(1,agg.served)).toFixed(2));
  console.log('rev/day', JSON.stringify(Object.fromEntries(Object.entries(agg.rev).map(([k,v]:any)=>[k,(v/d/100).toFixed(0)]))));
  console.log('units/day', JSON.stringify(Object.fromEntries(Object.entries(agg.units).map(([k,v]:any)=>[k,(v/d).toFixed(1)]))));
  console.log('stockouts/day', JSON.stringify(Object.fromEntries(Object.entries(agg.so).map(([k,v]:any)=>[k,(v/d).toFixed(1)]))));
  console.log('gn', agg.gn, (agg.gnP/agg.gn).toFixed(1), 'profit/night', (agg.gnProfit/agg.gn/100).toFixed(0), 'tour', agg.tour, (agg.tourP/Math.max(1,agg.tour)).toFixed(1), (agg.tourProfit/Math.max(1,agg.tour)/100).toFixed(0));
  console.log('rep', rep.join(','), 'profit', r.cumProfit/100);
  console.log('opex', r.monthly.map(m=>Math.round(m.opex/100)).join(','));
  console.log('cashDelta', r.monthly.map(m=>Math.round(m.cashDelta/100)).join(','));
  console.log('net', r.monthly.map(m=>Math.round(m.net/100)).join(','));
});
