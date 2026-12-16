/* ============================================================
   HypeRocket Funded-Rechner: Daten + Rechenlogik (ohne Oberfläche).
   Läuft im Browser (window.RXFunded) und in Node (Tests).
   ============================================================ */
(function(root){
  'use strict';

  var FACTORS = [3, 6, 11];
  var SPLIT = { investor:65, affiliate:20, company:10, trading:5 };

  /* Core Data Sheet 12/2026, Spalte "net" (nach Kosten), Juni 2025 bis Nov 2026.
     null = Monat liegt vor dem Start. */
  var CORE = {
    2025: [null,null,null,null,null,1.12,2.27,0.38,1.47,3.73,1.55,1.08],
    2026: [2.27,7.06,1.69,0.70,0.42,1.94,0.76,2.32,0.95,0.76,3.03,null]
  };
  /* Momentum Factsheet 12/2026, "Month by month", 1x nach Gebühren.
     Laut Factsheet eine Rückrechnung, keine Kontoergebnisse. */
  var MOMENTUM = {
    2021: [null,null,null,0.5,5.7,5.9,4.5,1.7,8.7,0.9,4.8,5.7],
    2022: [14.1,6.7,2.3,5.8,5.0,8.4,5.6,5.4,1.1,6.0,4.4,9.6],
    2023: [9.4,1.7,5.5,6.9,3.1,11.8,0.3,13.3,-1.2,10.9,2.5,5.0],
    2024: [8.8,1.8,2.8,15.0,2.8,6.7,13.2,12.8,3.0,6.2,6.9,1.8],
    2025: [9.3,12.0,4.8,8.2,6.2,9.5,5.0,3.2,6.4,9.9,6.7,4.9],
    2026: [10.3,3.5,2.9,-3.4,-0.4,8.0,-3.4,5.5,-1.1,1.3,1.3,null]
  };

  var SHEETS = {
    core: {
      name:'Konservativ (Core)', data:CORE, drawdown:-0.8, recent:18,
      note:'Core Data Sheet, Dezember 2026. Werte bei 1× nach Kosten. Ob sie aus einem Livekonto oder aus einer Rückrechnung stammen, lässt der Ausschnitt offen.'
    },
    momentum: {
      name:'Momentum', data:MOMENTUM, drawdown:-5.9, recent:12,
      note:'Momentum Factsheet, Dezember 2026. Werte bei 1× nach Gebühren. Laut Factsheet mit der aktuellen Version berechnet, keine Kontoergebnisse. Im Livehandel ist weniger zu erwarten.'
    }
  };

  /* Alle Monate eines Datenblatts, ältester zuerst. */
  function allMonths(sheetId){
    var data = SHEETS[sheetId].data, out = [];
    Object.keys(data).map(Number).sort().forEach(function(year){
      data[year].forEach(function(v, i){
        if(v !== null) out.push({ year:year, month:i, pct:v });
      });
    });
    return out;
  }

  function trade(basis, pct, factor){ return basis * pct / 100 * factor; }

  function split(profit){
    var d = Math.max(profit, 0);
    return {
      distributable:d,
      investor:d * SPLIT.investor / 100,
      affiliate:d * SPLIT.affiliate / 100,
      company:d * SPLIT.company / 100,
      trading:d * SPLIT.trading / 100
    };
  }

  /* base: 'total' = gesamter verteilbarer Gewinn, 'pool' = 20 % Affiliate-Anteil */
  function affiliate(o){
    var share = o.base === 'pool' ? SPLIT.affiliate / 100 : 1;
    var effective = share * o.rate / 100;
    if(effective > SPLIT.affiliate / 100 + 1e-12) return { error:true };
    var baseUsd = o.profit * share;
    var perCustomer = baseUsd * o.rate / 100;
    return {
      error:false, profit:o.profit, baseUsd:baseUsd, perCustomer:perCustomer,
      monthly:perCustomer * o.customers,
      total:perCustomer * o.customers * o.months
    };
  }

  /* Rechnet eine Folge von Monaten durch.
     Verluste werden erst aufgeholt, bevor wieder geteilt wird.
     compound = true (Zinseszins): der Anteil des Investors wird wieder
     angelegt und vergrößert die Basis des nächsten Monats.
     value = Stand des Investors: Einsatz + Gewinnanteil + offener Verlust. */
  function run(basis, factor, list, compound){
    var open = 0, trading = 0, cumDist = 0, low = 0;
    var rows = list.map(function(m){
      var base = compound ? basis + cumDist * SPLIT.investor / 100 : basis;
      var result = trade(base, m.pct, factor), distributable = 0;
      open += result;
      if(open > 0){ distributable = open; open = 0; }
      trading += result;
      cumDist += distributable;
      low = Math.min(low, open);
      var investor = cumDist * SPLIT.investor / 100;
      return { year:m.year, month:m.month, pct:m.pct, result:result,
               cumInvestor:investor, value:basis + investor + open };
    });
    var end = rows.length ? rows[rows.length - 1].value : basis;
    return { rows:rows, trading:trading, low:low, split:split(cumDist), end:end };
  }

  /* Team-Rechnung. UNGEFÄHRE WERTE, bis der Vergütungsplan vorliegt:
     Einnahme pro Partner und Ebene (Plan + Rebates) in Prozent des Monatsgewinns
     auf dem Konto dieses Partners. Ebene 1–3 zurückgerechnet aus einem fremden
     Zielrechner (1.000 $, 10×, 2 %: ca. 16 / 12,4 / 10,5 $), Ebene 4–7 angenähert.
     Mit dem echten Plan nur diese beiden Werte austauschen. */
  var TEAM = { rates:[8.2, 6.2, 5.3, 4, 2.5, 2.5, 2.5], planShare:0.35 };

  /* Füllt Ebene für Ebene auf (directs, directs², …), bis das Monatsziel erreicht ist. */
  function team(o){
    var levels = [], sum = 0, partners = 0;
    for(var i = 0; i < TEAM.rates.length && sum < o.goal - 1e-9; i++){
      var per = Math.max(o.profit, 0) * TEAM.rates[i] / 100;
      if(!(per > 0)) break;
      var n = Math.min(Math.pow(o.directs, i + 1), Math.ceil((o.goal - sum) / per - 1e-9));
      levels.push({ level:i + 1, partners:n, income:n * per });
      sum += n * per; partners += n;
    }
    return { reached:sum >= o.goal - 1e-9, levels:levels, partners:partners, income:sum };
  }

  /* Deutsche Eingaben: "1.000", "1,9", "-1". thousands = Punkt als Tausendertrenner. */
  function parse(text, thousands){
    var t = String(text).trim().replace(/−/g, '-').replace(/\s|%/g, '');
    if(t === '') return null;
    if(t.indexOf(',') !== -1) t = t.replace(/\./g, '').replace(',', '.');
    else if(thousands && /^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    return /^[-+]?(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN;
  }

  var api = { FACTORS:FACTORS, SPLIT:SPLIT, SHEETS:SHEETS, allMonths:allMonths, trade:trade,
              split:split, affiliate:affiliate, TEAM:TEAM, team:team, run:run, parse:parse };
  if(typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RXFunded = api;
})(this);
