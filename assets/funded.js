/* Oberfläche des HypeRocket Funded-Rechners. Rechnen: funded-calc.js */
(function(){
  'use strict';
  var F = window.RXFunded;
  var $ = function(id){ return document.getElementById(id); };
  var all = function(sel){ return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var nf = new Intl.NumberFormat('de-DE', { minimumFractionDigits:2, maximumFractionDigits:2 });
  var nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits:0 });
  var nf1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits:2 });
  var usd = function(n){ return nf.format(Math.abs(n) < 0.005 ? 0 : n) + ' USD'; };
  var signed = function(n){ return (n >= 0.005 ? '+' : '') + usd(n); };
  var MONTHS = ['Jan','Feb','Mär','Apr','Mai','Jun','Jul','Aug','Sep','Okt','Nov','Dez'];
  var SHORT = function(m){ return MONTHS[m.month] + ' ' + m.year; };
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var state = { strategy:'core', data:'hist', factor:11, compound:true, base:'total', affMode:'want', directs:5, tab:'inv' };
  var playTimer = null, chartData = null;

  /* ---------- Eingaben ---------- */
  function readShared(){
    var errors = [], own = state.data === 'avg';
    var basis = F.parse($('basis').value, true);
    var p = F.parse($('pct').value);
    var badBasis = basis === null || !(basis > 0) || basis > 1e9;
    var badPct = own && (p === null || !isFinite(p) || p < -100 || p > 100);
    if(badBasis && state.tab === 'inv') errors.push('Bitte als Einsatz einen Betrag über 0 eingeben, z. B. 1.000.');
    if(badPct) errors.push('Bitte als Monatsergebnis eine Zahl zwischen −100 und 100 eingeben.');
    $('basis').setAttribute('aria-invalid', badBasis);
    $('pct').setAttribute('aria-invalid', badPct);
    return { errors:errors, basis:badBasis ? null : basis, pct:badPct ? null : p, months:+$('monate').value };
  }
  function showError(id, list){
    $(id).hidden = !list.length;
    $(id).textContent = list.join(' ');
  }
  function press(sel, test){
    all(sel).forEach(function(b){ b.setAttribute('aria-pressed', String(!!test(b))); });
  }

  /* Die Monatswerte, die der Reihe nach abgespielt werden. */
  function cycle(){
    var list = F.allMonths(state.strategy);
    return state.strategy === 'core' ? list : list.slice(-12);
  }
  function selection(v){
    var months = [], i;
    if(state.data === 'avg'){
      if(v.pct === null) return null;
      for(i = 0; i < v.months; i++) months.push({ pct:v.pct });
    } else {
      var list = cycle();
      for(i = 0; i < v.months; i++) months.push(list[i % list.length]);
    }
    return { months:months };
  }
  /* Schnitt der abgespielten Monate, auf eine Nachkommastelle: Vorgabe für „Fester Durchschnitt“. */
  function average(){
    var list = cycle();
    return Math.round(list.reduce(function(s, m){ return s + m.pct; }, 0) / list.length * 10) / 10;
  }
  function setPct(x){ $('pct').value = String(x).replace('-', '−').replace('.', ','); }
  function monthsText(n){ return n === 1 ? '1 Monat' : n + ' Monate'; }

  /* ---------- Erklärgrafik Funded Account ---------- */
  function renderFunded(){
    var box = $('blocks');
    while(box.children.length < state.factor){
      var b = document.createElement('i');
      b.style.animationDelay = (box.children.length * 40) + 'ms';
      box.appendChild(b);
    }
    while(box.children.length > state.factor) box.removeChild(box.lastChild);
    $('accountSize').textContent = nf0.format(1000 * state.factor) + ' $';
  }

  /* ---------- Strategie-Kurven (aufsummierte Monatswerte) ---------- */
  function drawCurve(id, sheet){
    var sum = 0, pts = [0];
    F.allMonths(sheet).forEach(function(m){ sum += m.pct; pts.push(sum); });
    var max = Math.max.apply(null, pts);
    var d = pts.map(function(v, i){ return (i ? 'L' : 'M') + (i / (pts.length - 1) * 400).toFixed(1) + ' ' + (116 - v / max * 108).toFixed(1); }).join('');
    $(id).innerHTML = '<path class="area" d="' + d + 'L400 120L0 120Z"/><path class="line" vector-effect="non-scaling-stroke" d="' + d + '"/>';
  }

  /* ---------- Wachstumsgrafik ---------- */
  function drawChart(basis, z, p){
    var seriesZ = [basis].concat(z.rows.map(function(r){ return r.value; }));
    var seriesP = [basis].concat(p.rows.map(function(r){ return r.value; }));
    var values = seriesZ.concat(seriesP);
    var lo = Math.min.apply(null, values), hi = Math.max.apply(null, values);
    var pad = (hi - lo || basis * 0.2) * 0.08;
    lo = lo >= basis ? Math.max(0, basis - pad) : lo - pad;
    hi += pad;
    var n = seriesZ.length - 1;
    var X = function(i){ return (i / n * 1000).toFixed(1); };
    var Y = function(v){ return (340 - (v - lo) / (hi - lo) * 340).toFixed(1); };
    var line = function(s){ return s.map(function(v, i){ return (i ? 'L' : 'M') + X(i) + ' ' + Y(v); }).join(''); };
    var main = state.compound ? seriesZ : seriesP;

    var grid = '', labels = '';
    var raw = (hi - lo) / 4, mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var step = [1, 2, 2.5, 5, 10].filter(function(f){ return f * mag >= raw; })[0] * mag;
    var ticks = [];
    for(var t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);
    ticks.forEach(function(v){
      grid += '<line class="grid" x1="0" x2="1000" y1="' + Y(v) + '" y2="' + Y(v) + '"/>';
      labels += '<span style="top:' + (Y(v) / 3.4) + '%">' + nf0.format(v) + '</span>';
    });
    $('chartSvg').innerHTML =
      '<defs><linearGradient id="frFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F2C95C" stop-opacity=".45"/><stop offset="1" stop-color="#F2C95C" stop-opacity="0"/></linearGradient>' +
      '<clipPath id="frClip"><rect id="frClipRect" x="0" y="-10" width="1000" height="360"/></clipPath></defs>' + grid +
      '<line class="start" x1="0" x2="1000" y1="' + Y(basis) + '" y2="' + Y(basis) + '"/>' +
      '<g clip-path="url(#frClip)">' +
        '<path class="area" d="' + line(main) + 'L1000 340L0 340Z"/>' +
        '<path class="payout' + (state.compound ? '' : ' active') + '" vector-effect="non-scaling-stroke" d="' + line(seriesP) + '"/>' +
        '<path class="compound' + (state.compound ? ' active' : '') + '" vector-effect="non-scaling-stroke" d="' + line(seriesZ) + '"/>' +
      '</g>';
    $('chartLabels').innerHTML = labels;
    chartData = { z:seriesZ, p:seriesP, rows:(state.compound ? z : p).rows, basis:basis };
  }
  function pointAt(clientX){
    if(!chartData) return;
    var box = $('chart').getBoundingClientRect();
    var n = chartData.rows.length;
    var i = Math.max(0, Math.min(n, Math.round((clientX - box.left) / box.width * n)));
    var when = i === 0 ? 'Start' : 'Monat ' + i;
    $('cursor').hidden = false;
    $('cursor').style.left = (i / n * 100) + '%';
    $('readout').textContent = when + ': mit Zinseszins ' + usd(chartData.z[i]) + ' · ausgezahlt ' + usd(chartData.p[i]);
  }

  /* ---------- Hochzählen (Endwert steht auch ohne Animation sicher da) ---------- */
  var shown = 0, countTimer = null;
  function countTo(el, to){
    var from = shown, start = null;
    shown = to;
    clearTimeout(countTimer);
    el.textContent = usd(to);
    if(document.hidden || reduced || Math.abs(to - from) < 0.01) return;
    function step(ts){
      if(shown !== to) return;
      if(start === null) start = ts;
      var k = Math.min(1, (ts - start) / 450);
      el.textContent = usd(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if(k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
    countTimer = setTimeout(function(){ el.textContent = usd(to); }, 600);
  }

  /* ---------- Auswahl ---------- */
  function setFill(input){
    input.style.setProperty('--p', ((input.value - input.min) / (input.max - input.min) * 100) + '%');
  }
  function renderPickers(v){
    var own = state.data === 'avg';
    press('#dataChips button', function(b){ return b.getAttribute('data-d') === state.data; });
    $('avgChip').textContent = 'Schnitt ' + nf1.format(average()) + ' %';
    press('#stratChips button', function(b){ return b.getAttribute('data-s') === state.strategy; });
    press('#modeChips button', function(b){ return (b.getAttribute('data-z') === '1') === state.compound; });
    $('ownScenario').hidden = !own;
    $('repeatNote').textContent = own
      ? 'Beispielrechnung: so, als käme jeden Monat dasselbe Ergebnis heraus.'
      : 'Beispielrechnung: so, als würden sich die bisherigen Monatswerte wiederholen.';
    $('basisWrap').hidden = state.tab !== 'inv';
    $('kundeWrap').hidden = state.tab !== 'aff';
    var aff = state.tab === 'aff', box = $('sharedInputs'), slot = $(aff ? 'affInputSlot' : 'invInputSlot');
    if(slot.nextElementSibling !== box && box.parentNode !== slot){
      if(aff) slot.appendChild(box); else slot.parentNode.insertBefore(box, slot.nextSibling);
    }
    $('affModes').hidden = !aff;
    $('calcTitle').textContent = aff ? 'So verdienst du als Affiliate' : 'So wächst dein Investment';
    $('stratLegend').textContent = aff ? 'Strategie deiner Partner' : 'Strategie';
    $('factorLegend').textContent = aff ? 'Faktor deiner Partner' : 'Faktor';
    press('#scenarios button', function(b){ var x = b.getAttribute('data-pct'); return (x === 'avg' ? average() : +x) === v.pct; });
    all('.js-months-label').forEach(function(el){ el.textContent = monthsText(v.months); });
    all('.js-months').forEach(function(el){ el.value = v.months; setFill(el); });
  }

  function renderTiles(basis, n){
    if(state.data === 'avg') return;
    var list = cycle();
    var max = Math.max.apply(null, list.map(function(m){ return Math.abs(m.pct); }));
    $('tiles').innerHTML = list.map(function(m, i){
      var alpha = (0.14 + 0.46 * Math.sqrt(Math.abs(m.pct) / max)).toFixed(2);
      return '<div class="' + (m.pct < 0 ? 'neg' : 'pos') + (i < n ? '' : ' off') + '" style="--a:' + alpha + '">' +
        '<span>' + SHORT(m) + '</span><b>' + (m.pct < 0 ? '−' : '+') + Math.abs(m.pct).toFixed(state.strategy === 'core' ? 2 : 1).replace('.', ',') + ' %</b>' +
        '<small>' + signed(F.trade(basis, m.pct, state.factor)) + '</small></div>';
    }).join('');
    $('tilesNote').textContent = 'Handelsergebnis je Monat bei deinem Einsatz und Faktor ' + state.factor + '×.' +
      (n > list.length ? ' Ab Monat ' + (list.length + 1) + ' beginnt die Reihe von vorn.' : '');
  }

  /* ---------- Investor ---------- */
  function renderInvestor(v){
    clearInterval(playTimer);
    var sel = v.basis === null ? null : selection(v);
    $('invResult').hidden = !sel;
    if(!sel) return;
    var z = F.run(v.basis, state.factor, sel.months, true);
    var p = F.run(v.basis, state.factor, sel.months, false);
    var cur = state.compound ? z : p;
    var n = sel.months.length;
    var span = n === 1 ? 'nach 1 Monat' : 'in ' + n + ' Monaten';
    var gain = cur.end - v.basis;

    $('invResult').classList.toggle('loss', gain < -0.005);
    $('bigCap').textContent = 'Aus ' + usd(v.basis) + ' werden ' + span;
    countTo($('bigValue'), cur.end);
    $('bigSub').textContent = gain < -0.005
      ? signed(gain) + ' bei Faktor ' + state.factor + '×'
      : signed(gain) + ' für dich bei Faktor ' + state.factor + '×';

    drawChart(v.basis, z, p);
    $('cursor').hidden = true;
    $('readout').textContent = 'Über die Grafik fahren oder tippen für einzelne Monate.';
    $('axisFrom').textContent = 'Start';
    $('axisTo').textContent = 'Monat ' + n;
    $('endZ').textContent = usd(z.end);
    $('endP').textContent = usd(p.end);
    $('hugeNote').hidden = !(cur.end > v.basis * 20);

    $('sInv').textContent = usd(cur.split.investor);
    $('sAff').textContent = usd(cur.split.affiliate);
    $('sCom').textContent = usd(cur.split.company);
    $('sTra').textContent = usd(cur.split.trading);

    var values = F.FACTORS.map(function(f){ return F.run(v.basis, f, sel.months, state.compound).end; });
    var ref = Math.max.apply(null, values.map(Math.abs)) || 1;
    $('compare').innerHTML = F.FACTORS.map(function(f, i){
      return '<button type="button" data-f="' + f + '" aria-pressed="' + (f === state.factor) + '">' +
        '<span class="v">' + usd(values[i]) + '</span>' +
        '<span class="up"><i style="height:' + Math.max(0, values[i] / ref * 100) + '%"></i></span>' +
        '<span class="f">' + f + '×</span></button>';
    }).join('');

    $('foldMonths').hidden = state.data === 'avg';
    renderTiles(v.basis, n);
  }

  /* Die Grafik Monat für Monat aufbauen, die große Zahl läuft mit. */
  function play(){
    render();
    if(!chartData || chartData.rows.length < 2) return;
    var d = chartData, n = d.rows.length, i = 0;
    var series = state.compound ? d.z : d.p;
    var clip = document.getElementById('frClipRect');
    clearTimeout(countTimer);
    shown = series[0];
    $('bigValue').textContent = usd(series[0]);
    clip.setAttribute('width', 0);
    playTimer = setInterval(function(){
      i++;
      clip.setAttribute('width', i / n * 1000);
      $('bigValue').textContent = usd(series[i]);
      shown = series[i];
      var r = d.rows[i - 1];
      $('readout').textContent = 'Monat ' + i + ': ' + usd(series[i]);
      if(i >= n) clearInterval(playTimer);
    }, Math.max(60, Math.min(450, 5000 / n)));
  }

  /* ---------- Affiliate ---------- */
  var PERSON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="4.4"/><path d="M3.5 22c0-5 3.8-8.4 8.5-8.4s8.5 3.4 8.5 8.4z"/></svg>';
  /* Der Monatsschnitt kommt immer aus 12 Monaten; die Zeitleiste ändert nur die Summe. */
  var AFF_MONTHS = 12;
  var partner = function(x){ return nf0.format(x) + ' Partner'; };
  var mitPartnern = function(x){ return nf0.format(x) + (x === 1 ? ' Partner' : ' Partnern'); };
  var round = function(n){ return nf0.format(n) + ' USD'; };
  var WAYS = [2, 3, 5, 7, 10];
  function renderTeam(v){
    var errors = [];
    var stake = F.parse($('kunde').value, true), goal = F.parse($('teamZiel').value, true);
    var badStake = stake === null || !(stake > 0) || stake > 1e9;
    var badGoal = goal === null || !(goal > 0) || goal > 1e9;
    $('kunde').setAttribute('aria-invalid', badStake);
    $('teamZiel').setAttribute('aria-invalid', badGoal);
    if(badStake) errors.push('Bitte als Einsatz je Partner einen Betrag über 0 eingeben.');
    if(badGoal) errors.push('Bitte als Wunschverdienst einen Betrag über 0 eingeben.');
    if(!badGoal) $('teamZielSlider').value = goal;
    setFill($('teamZielSlider'));
    press('#directChips button', function(b){ return +b.getAttribute('data-n') === state.directs; });

    var sel = selection({ pct:v.pct, months:AFF_MONTHS });
    if(!sel) errors.push('Bitte zuerst das Monatsergebnis prüfen.');
    showError('affError', errors);
    $('teamResult').hidden = !!errors.length;
    if(errors.length) return;

    var profit = F.run(stake, state.factor, sel.months, false).split.distributable / AFF_MONTHS;
    var calc = function(d){ return F.team({ profit:profit, directs:d, goal:goal }); };
    var out = calc(state.directs), depth = out.levels.length;
    var ebenen = function(n){ return n === 1 ? '1 Ebene' : n + ' Ebenen'; };
    if(out.reached){
      $('teamCap').textContent = 'Dafür brauchst du ungefähr';
      $('teamBig').textContent = partner(out.partners);
      $('teamSub').textContent = 'auf ' + ebenen(depth) + ', mit je ' + usd(stake) + ' Einsatz';
    } else {
      $('teamCap').textContent = profit > 0 ? 'Dafür braucht es' : '';
      $('teamBig').textContent = profit > 0 ? 'mehr als 7 Ebenen' : '—';
      $('teamSub').textContent = profit > 0 ? 'Wähle mehr Partner pro Person oder ein kleineres Ziel.' : 'In diesem Szenario gibt es keine Provision.';
    }
    $('teamLevels').innerHTML = out.reached ? out.levels.map(function(l){
      return '<li><span>Ebene ' + l.level + (l.level === 1 ? '<small>deine Direkten</small>' : '') + '</span><b>' + partner(l.partners) + '</b><em>ca. ' + round(l.income) + '</em></li>';
    }).join('') : '';
    $('teamMix').hidden = !out.reached;
    var plan = Math.round(out.income * F.TEAM.planShare);
    $('teamPlan').textContent = 'ca. ' + round(plan);
    $('teamRebate').textContent = 'ca. ' + round(Math.round(out.income) - plan);
    $('teamWays').innerHTML = WAYS.map(function(d){
      var w = calc(d), on = d === state.directs;
      return '<tr' + (on ? ' class="on"' : '') + '><th scope="row"><button type="button" data-n="' + d + '" aria-pressed="' + on + '">' + partner(d) + '</button></th>' +
        (w.reached ? '<td>' + w.levels.length + '</td><td>' + nf0.format(w.partners) + '</td>'
                   : '<td colspan="2">' + (profit > 0 ? 'mehr als 7 Ebenen' : '—') + '</td>') + '</tr>';
    }).join('');
  }

  function renderAffiliate(v){
    var team = state.affMode === 'team';
    press('#affModes button', function(b){ return b.getAttribute('data-a') === state.affMode; });
    all('.js-direct-only').forEach(function(el){ el.hidden = team; });
    if(team){ $('affResult').hidden = true; renderTeam(v); return; }
    $('teamResult').hidden = true;
    var errors = [];
    var want = state.affMode === 'want';
    var stake = F.parse($('kunde').value, true);
    var ownRaw = F.parse($('own').value, true);
    var k = F.parse($('kunden').value, true);
    var goal = F.parse($('ziel').value, true);
    var rate = F.parse($('rate').value);
    var badStake = stake === null || !(stake > 0) || stake > 1e9;
    var badOwn = ownRaw !== null && (!(ownRaw >= 0) || ownRaw > 1e9);
    var badK = !want && (k === null || !(k >= 0) || k !== Math.floor(k) || k > 1e6);
    var badGoal = want && (goal === null || !(goal > 0) || goal > 1e9);
    var badRate = rate === null || !(rate >= 0 && rate <= 100);
    $('kunde').setAttribute('aria-invalid', badStake);
    $('own').setAttribute('aria-invalid', badOwn);
    $('kunden').setAttribute('aria-invalid', badK);
    $('ziel').setAttribute('aria-invalid', badGoal);
    $('rate').setAttribute('aria-invalid', badRate);
    if(badStake) errors.push('Bitte als Einsatz je Partner einen Betrag über 0 eingeben.');
    if(badOwn) errors.push('Bitte als Gewinn je Partner 0 oder einen positiven Betrag eingeben.');
    if(badK) errors.push('Bitte eine ganze Zahl von Partnern ab 0 eingeben.');
    if(badGoal) errors.push('Bitte als Wunschverdienst einen Betrag über 0 eingeben.');
    if(badRate) errors.push('Bitte als Satz eine Zahl zwischen 0 und 100 eingeben.');
    $('rateNote').textContent = rate === 4 ? '4 % laut Vergütungsplan' : 'Eigene Annahme';

    $('haveWrap').hidden = want;
    $('wantWrap').hidden = !want;
    if(!badK && k !== null) $('kundenSlider').value = k;
    if(!badGoal && goal !== null) $('zielSlider').value = goal;
    setFill($('kundenSlider'));
    setFill($('zielSlider'));

    var sel = selection({ pct:v.pct, months:AFF_MONTHS }), out = null;
    if(!errors.length && sel){
      var profit = ownRaw !== null ? ownRaw : F.run(stake, state.factor, sel.months, false).split.distributable / AFF_MONTHS;
      out = F.affiliate({ profit:profit, rate:rate, base:state.base, customers:1, months:1 });
      if(out.error){ errors.push('Dieser Satz läge über dem gesamten Affiliate-Anteil von 20 %. Bitte einen kleineren Satz wählen.'); out = null; }
    } else if(!sel){
      errors.push('Bitte zuerst das Monatsergebnis prüfen.');
    }
    showError('affError', errors);
    $('affResult').hidden = !out;
    if(!out) return;

    var per = out.perCustomer, n = v.months;
    var customers = want ? (per > 0 ? Math.ceil(goal / per - 1e-9) : null) : k;
    if(want){
      $('affCap').textContent = 'Dafür brauchst du';
      $('affBig').textContent = customers === null ? '—' : partner(customers);
      $('affSub').textContent = customers === null ? 'In diesem Szenario gibt es keine Provision.' : 'mit je ' + usd(stake) + ' Einsatz';
    } else {
      $('affCap').textContent = 'Du verdienst im Schnitt';
      $('affBig').textContent = usd(per * customers);
      $('affSub').textContent = 'im Monat, mit ' + mitPartnern(customers) + ' und je ' + usd(stake) + ' Einsatz';
    }
    var shownPeople = Math.min(customers || 0, 60);
    $('people').innerHTML = new Array(shownPeople + 1).join(PERSON) + (customers > 60 ? '<b>+ ' + nf0.format(customers - 60) + '</b>' : '');

    if(ownRaw !== null){
      $('c1a').textContent = 'Ein Partner macht Gewinn';
      $('c1c').textContent = 'im Monat (deine Annahme)';
    } else {
      $('c1a').textContent = 'Ein Partner setzt ' + usd(stake) + ' ein. Sein Konto macht';
      $('c1c').textContent = 'Gewinn im Monat, bevor geteilt wird';
    }
    $('c1b').textContent = usd(out.profit);
    $('c2a').textContent = 'Davon bekommst du ' + nf1.format(rate) + ' %' + (state.base === 'pool' ? ' vom Affiliate-Anteil' : '');
    $('c2b').textContent = usd(per);
    $('c2c').textContent = 'im Monat, pro Partner';
    $('c3a').textContent = customers === null ? 'Deine Partner' : 'Mal ' + partner(customers);
    $('c3b').textContent = customers === null ? '—' : usd(per * customers);
    $('c3c').textContent = 'im Monat für dich';
    $('affTotal').textContent = customers === null ? '' : 'In ' + (n === 1 ? '1 Monat' : n + ' Monaten') + ' sind das ' + usd(per * customers * n);
  }

  function render(){
    var v = readShared();
    showError('error', v.errors);
    press('#factors button, #factorsTop button', function(b){ return +b.getAttribute('data-f') === state.factor; });
    press('#baseChips button', function(b){ return b.getAttribute('data-base') === state.base; });
    renderFunded();
    renderPickers(v);
    renderInvestor(v);
    renderAffiliate(v);
  }

  /* ---------- Bedienung ---------- */
  function onClick(id, attr, fn){
    $(id).addEventListener('click', function(e){
      var b = e.target.closest('button[' + attr + ']');
      if(b) fn(b.getAttribute(attr), b);
    });
  }
  /* Nach dem Neuzeichnen den Fokus auf dem gewählten Knopf halten (Tastatur). */
  function refocus(sel){ var b = document.querySelector(sel); if(b) b.focus({ preventScroll:true }); }
  function useStrategy(s){
    state.strategy = s;
    if(state.data === 'avg') setPct(average());
    render();
  }

  ['factors','factorsTop'].forEach(function(id){
    $(id).innerHTML = F.FACTORS.map(function(f){ return '<button type="button" data-f="' + f + '">' + f + '×</button>'; }).join('');
    onClick(id, 'data-f', function(x){ state.factor = +x; render(); });
  });
  onClick('compare', 'data-f', function(x){ state.factor = +x; render(); refocus('#compare button[data-f="' + x + '"]'); });
  onClick('stratChips', 'data-s', useStrategy);
  all('[data-use]').forEach(function(b){
    b.addEventListener('click', function(){
      useStrategy(b.getAttribute('data-use'));
      $('rechner').scrollIntoView({ behavior:reduced ? 'auto' : 'smooth' });
    });
  });
  onClick('modeChips', 'data-z', function(x){ state.compound = x === '1'; render(); });
  onClick('scenarios', 'data-pct', function(x){ setPct(x === 'avg' ? average() : x); render(); });
  onClick('dataChips', 'data-d', function(x){
    if(x === state.data) return;
    state.data = x;
    if(x === 'avg') setPct(average());
    render();
  });
  $('zielSlider').addEventListener('input', function(){ $('ziel').value = nf0.format(+this.value); render(); });
  onClick('affModes', 'data-a', function(x){ state.affMode = x; render(); });
  onClick('directChips', 'data-n', function(x){ state.directs = +x; render(); });
  onClick('teamWays', 'data-n', function(x){ state.directs = +x; render(); refocus('#teamWays button[data-n="' + x + '"]'); });
  $('teamZielSlider').addEventListener('input', function(){ $('teamZiel').value = nf0.format(+this.value); render(); });
  onClick('baseChips', 'data-base', function(x){ state.base = x; render(); });
  $('monate2').addEventListener('input', function(){ $('monate').value = this.value; render(); });
  $('kundenSlider').addEventListener('input', function(){ $('kunden').value = this.value; render(); });
  ['basis','pct','monate','kunde','own','kunden','ziel','teamZiel','rate'].forEach(function(id){ $(id).addEventListener('input', render); });
  $('play').addEventListener('click', play);
  $('chart').addEventListener('pointermove', function(e){ pointAt(e.clientX); });
  $('chart').addEventListener('pointerdown', function(e){ pointAt(e.clientX); });

  function setTab(t, focus){
    state.tab = t;
    [['inv','tabInv','panelInv'], ['aff','tabAff','panelAff']].forEach(function(x){
      var on = x[0] === t;
      $(x[1]).setAttribute('aria-selected', on);
      $(x[1]).tabIndex = on ? 0 : -1;
      $(x[2]).hidden = !on;
      if(on && focus) $(x[1]).focus();
    });
    render();
  }
  $('tabInv').addEventListener('click', function(){ setTab('inv'); });
  $('tabAff').addEventListener('click', function(){ setTab('aff'); });
  ['tabInv','tabAff'].forEach(function(id){
    $(id).addEventListener('keydown', function(e){
      if(e.key === 'ArrowRight' || e.key === 'ArrowLeft'){ e.preventDefault(); setTab(state.tab === 'inv' ? 'aff' : 'inv', true); }
    });
  });

  /* Video-Modus: ohne Menü und Fußzeile, größer. Esc beendet. */
  function setVideo(on){
    document.body.classList.toggle('fr-video', on);
    $('videoMode').setAttribute('aria-pressed', on);
    $('videoMode').textContent = on ? 'Video-Modus beenden (Esc)' : 'Video-Modus';
  }
  $('videoMode').addEventListener('click', function(){ setVideo(!document.body.classList.contains('fr-video')); });
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape') setVideo(false); });

  /* Szenario im Link: ?basis=1000&strategie=momentum&faktor=11&monate=12&zins=0&tab=aff */
  $('copyLink').addEventListener('click', function(){
    var q = new URLSearchParams({ basis:$('basis').value, strategie:state.strategy, faktor:state.factor, monate:$('monate').value, zins:state.compound ? 1 : 0, tab:state.tab });
    if(state.data === 'avg'){ q.set('daten', 'avg'); q.set('pct', $('pct').value); }
    if(state.tab === 'aff'){ q.set('kunde', $('kunde').value); q.set('kunden', $('kunden').value); q.set('ziel', $('ziel').value); q.set('modus', state.affMode); if(state.affMode === 'team'){ q.set('teamZiel', $('teamZiel').value); q.set('direkte', state.directs); } }
    var url = location.origin + location.pathname + '?' + q.toString() + '#rechner';
    var done = function(t){ $('copyLink').textContent = t; setTimeout(function(){ $('copyLink').textContent = 'Link kopieren'; }, 2500); };
    var fallback = function(){ history.replaceState(null, '', url); done('Link steht in der Adresszeile'); };
    if(navigator.clipboard) navigator.clipboard.writeText(url).then(function(){ done('Link kopiert'); }, fallback);
    else fallback();
  });
  var q = new URLSearchParams(location.search);
  ['basis','pct','monate','kunde','kunden','ziel','teamZiel'].forEach(function(k){ if(q.has(k)) $(k).value = q.get(k).slice(0, 14); });
  if(F.FACTORS.indexOf(+q.get('faktor')) !== -1) state.factor = +q.get('faktor');
  if(q.get('zins') === '0') state.compound = false;
  if(['want','have','team'].indexOf(q.get('modus')) !== -1) state.affMode = q.get('modus');
  if(WAYS.indexOf(+q.get('direkte')) !== -1) state.directs = +q.get('direkte');
  if(['core','momentum'].indexOf(q.get('strategie')) !== -1) state.strategy = q.get('strategie');
  if(q.get('daten') === 'avg' || q.get('strategie') === 'own'){ state.data = 'avg'; if(!q.has('pct')) setPct(average()); }
  if(q.get('tab') === 'aff') setTab('aff');

  /* Hilfetexte am Fragezeichen: Maus darüber, Tastatur oder antippen. */
  var tip = document.createElement('div'), tipFor = null, tipPinned = false;
  tip.className = 'fr-tip'; tip.id = 'frTip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true;
  document.querySelector('.fr').appendChild(tip);
  function hideTip(){
    if(tipFor){ tipFor.setAttribute('aria-expanded', 'false'); tipFor.removeAttribute('aria-describedby'); }
    tip.hidden = true; tipFor = null; tipPinned = false;
  }
  function showTip(b){
    if(tipFor !== b) hideTip();
    tipFor = b;
    tip.textContent = b.getAttribute('data-help');
    tip.hidden = false;
    b.setAttribute('aria-expanded', 'true'); b.setAttribute('aria-describedby', 'frTip');
    var r = b.getBoundingClientRect(), vw = document.documentElement.clientWidth;
    var zoom = tip.getBoundingClientRect().width / tip.offsetWidth || 1;
    var w = tip.getBoundingClientRect().width, h = tip.getBoundingClientRect().height;
    var left = Math.max(10, Math.min(r.left + r.width / 2 - w / 2, vw - w - 10));
    var top = r.bottom + 8;
    if(top + h > window.innerHeight - 10) top = Math.max(10, r.top - h - 8);
    tip.style.left = (left / zoom) + 'px'; tip.style.top = (top / zoom) + 'px';
  }
  all('.fr-help').forEach(function(b){
    b.addEventListener('pointerenter', function(e){ if(e.pointerType === 'mouse') showTip(b); });
    b.addEventListener('pointerleave', function(e){ if(e.pointerType === 'mouse' && !tipPinned) hideTip(); });
    b.addEventListener('focus', function(){ if(b.matches(':focus-visible')) showTip(b); });
    b.addEventListener('blur', function(){ if(tipFor === b) hideTip(); });
    b.addEventListener('click', function(e){
      e.preventDefault();
      if(tipFor === b && tipPinned){ hideTip(); return; }
      showTip(b); tipPinned = true;
    });
  });
  document.addEventListener('pointerdown', function(e){ if(tipFor && !e.target.closest('.fr-help')) hideTip(); });
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape') hideTip(); });
  window.addEventListener('scroll', function(){ if(tipFor) hideTip(); }, { passive:true });

  drawCurve('curveCore', 'core');
  drawCurve('curveMom', 'momentum');
  render();
})();
