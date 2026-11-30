import test from 'node:test';
import assert from 'node:assert/strict';
import C from './load-calc.mjs';

const W = (weekStart, prices) => ({ weekStart, ...prices });
const db = (o={}) => ({ priceDays: [], priceWeeks: [], seasonPrices: null, lockedWeeks: [], routes: [], ...o });

test('الأسبوع بيبدأ السبت (بتوقيت القاهرة)', () => {
  assert.equal(C.getWeekStart('2026-11-21'), '2026-11-21');
  assert.equal(C.getWeekStart('2026-11-27'), '2026-11-21');
  assert.equal(C.getWeekStart('2026-11-28'), '2026-11-28');
});
test('أسابيع قديمة متسجلة يوم جمعة بتتحول للسبت', () => {
  assert.equal(C.normalizeWeekStart('2026-11-20'), '2026-11-21');
  assert.equal(C.normalizeWeekStart('2026-11-21'), '2026-11-21');
});
test('مفيش أسعار افتراضية في الحساب: من غير تسعير العملية بدون سعر', () => {
  const ps = C.getPriceSetForDate(db(), '2026-11-23');
  assert.equal(ps.__source, 'none');
  const e = { date:'2026-11-23', kuz:100, unit:'كوز', itemType:'بلدي', price:'' };
  const t = C.calcJalabEntry(e, ps, null);
  assert.equal(t, 0);
  assert.equal(C.isMissingPrice(e, t), true);
});
test('أولوية الأسعار: يوم ← أسبوع ← آخر أسبوع قبله ← موسمي', () => {
  const d = db({ priceWeeks:[W('2026-11-07',{jalabPerKuz:3}), W('2026-11-21',{jalabPerKuz:5})], seasonPrices:{jalabPerKuz:9}, priceDays:[{day:'2026-11-24', jalabPerKuz:7}] });
  assert.equal(C.getPriceSetForDate(d,'2026-11-24').jalabPerKuz, 7);
  assert.equal(C.getPriceSetForDate(d,'2026-11-23').jalabPerKuz, 5);
  assert.equal(C.getPriceSetForDate(d,'2026-11-16').jalabPerKuz, 3);
  assert.equal(C.getPriceSetForDate(d,'2026-11-16').__source, 'carry');
  assert.equal(C.getPriceSetForDate(d,'2026-11-01').jalabPerKuz, 9);
});
test('الجلابة: سعر يدوي ← تسعير الجلاب (النوع ثم عام) ← العام، والطن', () => {
  const ps = C.getPriceSetForDate(db({priceWeeks:[W('2026-11-21',{jalabPerKuz:2, jalabPerTon:800})]}), '2026-11-23');
  const p = { weeklyPrices:[{weekStart:'2026-11-21', prices:{'بلدي':5,'عام':3,'طن':950}}] };
  const e = o => ({ date:'2026-11-23', kuz:10, unit:'كوز', itemType:'بلدي', price:'', ...o });
  assert.equal(C.calcJalabEntry(e({}), ps, p), 50);
  assert.equal(C.calcJalabEntry(e({itemType:'فرنساوي'}), ps, p), 30);
  assert.equal(C.calcJalabEntry(e({price:7}), ps, p), 70);
  assert.equal(C.calcJalabEntry(e({}), ps, null), 20);
  assert.equal(C.calcJalabEntry(e({unit:'طن', kuz:2}), ps, p), 1900);
  assert.equal(C.calcJalabEntry(e({unit:'طن', kuz:2}), ps, null), 1600);
});
test('تسعير الشخص مايتطبقش على أسابيع قبله', () => {
  const p = { weeklyPrices:[{weekStart:'2026-11-21', prices:{'بلدي':5}}] };
  assert.equal(C.getPersonWeeklyConfig(p, '2026-11-14'), null);
  assert.equal(C.getPersonWeeklyConfig(p, '2026-12-01').weekStart, '2026-11-21');
});
test('المبيعات: الدرجة والخصم والأخضر', () => {
  const ps = C.getPriceSetForDate(db({priceWeeks:[W('2026-11-21',{sales:{'قطع (أولى)':35,'قطع (ثانية)':25,'أخضر':2}})]}), '2026-11-23');
  const base = { date:'2026-11-23', kind:'مصنع', itemType:'قطع', grade:'درجة أولى', quantity:100, price:'', discount:'' };
  assert.equal(C.calcSalesEntry(base, ps, null), 3500);
  assert.equal(C.calcSalesEntry({...base, grade:'درجة ثانية'}, ps, null), 2500);
  assert.equal(C.calcSalesEntry({...base, discount:10}, ps, null), 3150);
  assert.equal(C.calcSalesEntry({...base, kind:'أخضر', itemType:'بلدي', quantity:1000}, ps, null), 2000);
  const p = { weeklyPrices:[{weekStart:'2026-11-21', prices:{'قطع (أولى)':40}, discount:5}] };
  assert.equal(C.calcSalesEntry(base, ps, p), 3800);
});
test('المشتريات ماتاخدش أسعار البيع', () => {
  const ps = C.getPriceSetForDate(db({priceWeeks:[W('2026-11-21',{sales:{'قطع (أولى)':35}})]}), '2026-11-23');
  const d = C.getEntryPricingDetails({ date:'2026-11-23', kind:'مصنع', itemType:'قطع', grade:'درجة أولى', quantity:100 }, ps, null, 'purchase');
  assert.equal(d.netTotal, 0);
  assert.equal(d.missingPrice, true);
});
test('النوالات والتخريط والأنفار', () => {
  const ps = C.getPriceSetForDate(db({priceWeeks:[W('2026-11-21',{niswan:{'هارت':{withPeel:140, withoutPeel:190}}, takhrit:{'قطع':100}, workerDailyWage:150})]}), '2026-11-23');
  assert.equal(C.calcSakinaEntry({itemType:'هارت', pieces:5000, tookPeel:false}, ps), 950);
  assert.equal(C.calcSakinaEntry({itemType:'هارت', pieces:5000, tookPeel:true}, ps), 700);
  assert.equal(C.calcTakhritEntry({barrelType:'قطع', barrels:3, price:''}, ps), 300);
  assert.equal(C.calcTakhritEntry({barrelType:'قطع', barrels:3, price:120}, ps), 360);
  assert.equal(C.calcWorkerEntry({present:true}, ps), 150);
  assert.equal(C.calcWorkerEntry({present:false}, ps), 0);
});
test('العربيات: المشوار الثابت بياخد سعره الحالي إلا لو له سعر خاص', () => {
  const routes = [{from_location:'النوالة', to_location:'مصنع', price:350}];
  const ps = C.getPriceSetForDate(db({routes}), '2026-11-23');
  assert.equal(C.calcTransportEntry({fromLocation:'النوالة', toLocation:'مصنع', price:300, priceManual:false}, ps), 350);
  assert.equal(C.calcTransportEntry({fromLocation:'النوالة', toLocation:'مصنع', price:500, priceManual:true}, ps), 500);
  assert.equal(C.calcTransportEntry({fromLocation:'النوالة', toLocation:'مكان', price:450, priceManual:true}, ps), 450);
});
test('الأرصدة: رصيد أول الموسم + المستحق − المدفوع، وفترة الكشف', () => {
  const ps = db({priceWeeks:[W('2026-11-14',{jalabPerKuz:2})]});
  const p = { openingBalance: 100, weeklyPrices:[], entries:[{date:'2026-11-16', kuz:100, unit:'كوز'}, {date:'2026-11-23', kuz:50, unit:'كوز'}], payments:[{date:'2026-11-23', amount:120}] };
  const t = C.personTotals(p, C.calcJalabEntry, ps);
  assert.deepEqual([t.earned, t.paid, t.opening, t.remaining], [300, 120, 100, 280]);
  const r = C.personTotals(p, C.calcJalabEntry, ps, {from:'2026-11-21'});
  assert.deepEqual([r.earned, r.paid, r.remaining], [100, 120, -20]);
});
test('ملخص الأسابيع برصيد تراكمي', () => {
  const ps = db({priceWeeks:[W('2026-11-14',{jalabPerKuz:2})]});
  const p = { openingBalance: 100, entries:[{date:'2026-11-16', kuz:100}, {date:'2026-11-23', kuz:50}], payments:[{date:'2026-11-23', amount:120}] };
  const w = C.weekSummaries(p, C.calcJalabEntry, ps);
  assert.deepEqual(JSON.parse(JSON.stringify(w.map(x=>[x.weekStart, x.earned, x.paid, x.balance]))), [['2026-11-14',200,0,300],['2026-11-21',100,120,280]]);
});
test('اتجاه الرصيد: ليه/ليك', () => {
  assert.equal(C.balanceInfo(500, 'payable').short, 'ليه');
  assert.equal(C.balanceInfo(-50, 'payable').short, 'ليك');
  assert.equal(C.balanceInfo(500, 'receivable').short, 'ليك');
  assert.equal(C.balanceInfo(-50, 'receivable').short, 'ليه');
  assert.equal(C.balanceInfo(0.001, 'payable').short, 'خالص');
});
test('قراءة بيانات قديمة: tons/price_per_ton وأخطاء إملائية', () => {
  const e = C.mapEntryFromServer({id:'1', entry_date:'2026-11-23', kind:'أحضر', item_type:'بلدي', tons:500, price_per_ton:3}, C.SECTION_FIELDS.factories);
  assert.equal(e.quantity, 500); assert.equal(e.price, 3); assert.equal(e.kind, 'أخضر');
  const j = C.mapEntryFromServer({id:'2', entry_date:'2026-11-23', kuz:10, item_type:'غيرذلك'}, C.SECTION_FIELDS.jalaba);
  assert.equal(j.unit, 'كوز'); assert.equal(j.itemType, 'غير ذلك');
});
test('الأرقام السالبة بتتعزل عشان علامة السالب تفضل قبل الرقم', () => {
  assert.equal(C.num(-1560), '⁦-1,560⁩');
});

test('النوالات: سعر واحد ثابت لكل الأسابيع (الموسمي أولاً)', () => {
  const d = db({
    priceWeeks:[W('2026-11-07',{niswan:{'هارت':{withPeel:100, withoutPeel:150}}}), W('2026-11-21',{niswan:{'هارت':{withPeel:120, withoutPeel:170}}})],
    seasonPrices:{ niswan:{'هارت':{withPeel:140, withoutPeel:190}} },
    priceDays:[{day:'2026-11-24', niswan:{'هارت':{withPeel:999, withoutPeel:999}}}],
  });
  const e = date => ({ date, pieces:1000, itemType:'هارت', tookPeel:false });
  for(const date of ['2026-11-08','2026-11-23','2026-11-24']){
    assert.equal(C.calcSakinaEntry(e(date), C.getPriceSetForDate(d, date)), 190);
  }
});
test('النوالات: من غير سعر موسمي بتاخد آخر أسبوع متسعّر لكل الأسابيع', () => {
  const d = db({ priceWeeks:[W('2026-11-07',{niswan:{'هارت':{withPeel:100, withoutPeel:150}}}), W('2026-11-21',{niswan:{'هارت':{withPeel:120, withoutPeel:170}}})] });
  const e = { date:'2026-11-08', pieces:2000, itemType:'هارت', tookPeel:true };
  assert.equal(C.calcSakinaEntry(e, C.getPriceSetForDate(d, e.date)), 240);
  assert.equal(C.sakinaSeasonNiswan(d).source, 'week');
  assert.equal(C.sakinaSeasonNiswan(db()).source, 'none');
});
test('النوالات: الشغل والسلف أسبوع بأسبوع مع الإجمالي', () => {
  const w = C.sakinaWeeks({ entries:[{date:'2026-11-08', pieces:500},{date:'2026-11-09', pieces:300},{date:'2026-11-22', pieces:1000}], payments:[{date:'2026-11-12', amount:200},{date:'2026-11-25', amount:100}] });
  assert.equal(w.length, 2);
  assert.deepEqual([w[0].pieces, w[0].paid, w[1].piecesTotal, w[1].paidTotal], [800, 200, 1800, 300]);
});

test('الجلابة: العملية من غير وحدة بتتسجل بالكوز', () => {
  const o = C.mapEntryToServer({ date:'2026-11-30', kuz:'500', itemType:'فرنساوي', price:'' }, C.SECTION_FIELDS.jalaba);
  assert.equal(o.unit, 'كوز');
  assert.equal(o.kuz, 500);
});

test('الجلابة: نسبة الخصم في التوريد، وإلا خصم الجلاب الأسبوعي', () => {
  const d = db({ priceWeeks:[W('2026-11-28',{jalabPerKuz:4})] });
  const ps = C.getPriceSetForDate(d, '2026-11-30');
  const person = { weeklyPrices:[{ weekStart:'2026-11-28', prices:{}, discount:10 }] };
  assert.equal(C.calcJalabEntry({ date:'2026-11-30', kuz:100, itemType:'فرنساوي' }, ps, null), 400);
  assert.equal(C.calcJalabEntry({ date:'2026-11-30', kuz:100, itemType:'فرنساوي' }, ps, person), 360);
  assert.equal(C.calcJalabEntry({ date:'2026-11-30', kuz:100, itemType:'فرنساوي', discount:5 }, ps, person), 380);
});
test('المبيعات: الخصم المكتوب بيتطبق على الأخضر كمان، وخصم التاجر لأ', () => {
  const ps = C.getPriceSetForDate(db(), '2026-11-30');
  const person = { weeklyPrices:[{ weekStart:'2026-11-28', prices:{'فرنساوي':2}, discount:10 }] };
  const g = { date:'2026-11-30', kind:'أخضر', itemType:'فرنساوي', quantity:100 };
  assert.equal(C.calcSalesEntry(g, ps, person), 200);
  assert.equal(C.calcSalesEntry({...g, discount:5}, ps, person), 190);
});

test('المشتريات: سعر صفحة التسعير ← بعد سعر البائع الخاص والسعر المكتوب', () => {
  const d = db({ priceWeeks:[W('2026-11-28',{ purchases:{ 'فرنساوي':1.8, 'قطع (أولى)':25 } })] });
  const ps = C.getPriceSetForDate(d, '2026-11-30');
  const g = { date:'2026-11-30', kind:'أخضر', itemType:'فرنساوي', quantity:100 };
  assert.equal(C.calcRaseefEntry(g, ps, null), 180);
  assert.equal(C.calcRaseefEntry({ date:'2026-11-30', kind:'مصنع', itemType:'قطع', grade:'درجة أولى', quantity:10 }, ps, null), 250);
  const seller = { weeklyPrices:[{ weekStart:'2026-11-28', prices:{ 'فرنساوي':2 }, discount:0 }] };
  assert.equal(C.calcRaseefEntry(g, ps, seller), 200);
  assert.equal(C.calcRaseefEntry({...g, price:1.5}, ps, seller), 150);
  assert.equal(C.isMissingPrice({...g, itemType:'بلدي'}, C.calcRaseefEntry({...g, itemType:'بلدي'}, ps, null)), true);
});
