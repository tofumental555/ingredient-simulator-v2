/* エナジー最適化ツール v8.6 追加分：きのみゾーン／月曜3食モード
   optimizer.js (v8.2) の「後」に読み込む */
(() => {
const ZE = [1408, 2002, 2762, 3813, 5264, 7274];   // サイコブレイクのエナジー Lv1〜6
const ZP = [0.6, 0.8, 1.0, 1.2, 1.6, 2.0];         // きのみゾーン上昇％ Lv1〜6
const ZMAX = 24;
const TYPES = "ノーマル ほのお みず でんき くさ こおり かくとう どく じめん ひこう エスパー むし いわ ゴースト ドラゴン あく はがね フェアリー".split(" ");
const KEY = "pks_opt_addon_v83";
let st = { monday3: false, type: "エスパー", zone: 0 };
try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };

const _settings = getSettings;
getSettings = () => Object.assign(_settings(), {
  monday3: st.monday3, zoneType: st.type,
  carryZone: Math.min(ZMAX, Math.max(0, Number(st.zone) || 0))
});

/* ---- きのみゾーン ---- */
const _detect = detectSkillKind;
detectSkillKind = p => p.name === "ミュウツー" ? "berryZone" : _detect(p);
const _params = skillParams;
skillParams = (p, kind, L, m) => {
  const P = _params(p, kind, L, m);
  if (kind === "berryZone") { const i = Math.min(6, L) - 1; P.val = ZE[i]; P.step = ZP[i]; P.zType = p.type; }
  return P;
};
const _prep = prepCandidate;
prepCandidate = (s, set) => {
  const c = _prep(s, set);
  if (c && c.kind === "berryZone") { c.noCopy = true; c.step = c.skTab[c.slEff].step; c.zType = c.pokemon.type; }
  return c;
};
let run = null;   // シミュレーション中のゾーンの状態
const boost = type => run.C.forEach((c, i) => {
  if (c.pokemon.type === type) c.perBerry = run.base[i] * (1 + run.zone[type] / 100);
});
const _apply = applySkill;
applySkill = (P, trig, i, T, C, s, set, X) => {
  if (P.kind !== "berryZone") return _apply(P, trig, i, T, C, s, set, X);
  X.skillE += trig * P.val * (1 + set.field);
  run.zone[P.zType] = Math.min(ZMAX, (run.zone[P.zType] || 0) + trig * P.step);
  boost(P.zType);
};
const _sim = simulate;
simulate = (sched, C, set, track, opts) => {
  run = { C, base: C.map(c => c.perBerry), zone: {} };
  if (set.carryZone > 0) { run.zone[set.zoneType] = set.carryZone; boost(set.zoneType); }
  try { const r = _sim(sched, C, set, track, opts); r.zone = run.zone; return r; }
  finally { C.forEach((c, i) => c.perBerry = run.base[i]); }
};
const _core = isCoreRole;
isCoreRole = (c, set) => c.kind === "berryZone" || _core(c, set);

/* ミュウツーの編成を月曜朝から1区切りずつ伸ばして比べる */
const _refine = refineGen;
refineGen = function* (search, C, set, R) {
  yield* _refine(search, C, set, R);
  search.zoneTable = [];
  if (C.length <= set.teamSize) return;
  const zs = C.map((c, i) => c.kind === "berryZone" && !c.pinned ? i : -1).filter(i => i >= 0);
  for (const x of zs) {
    const start = search.best;
    const mates = C.map((c, i) => i).filter(i => i !== x && C[i].pokemon.type === C[x].pokemon.type)
      .sort((a, b) => C[b].soloVal - C[a].soloVal).slice(0, 3);
    let best = start, bv = strictTotal(start, C, set, R);
    const table = [];
    // K＝編成する区切りの数（0＝使わない、1＝月曜の朝〜昼まで … 21＝週末まで）
    for (let K = 0; K <= 21; K++) {
      const vars = new Map();
      for (const y of [null, ...mates]) for (let q = 0; q < set.teamSize; q++) {
        const sc = start.map((blk, b) => {
          const t = blk.slice();
          if (b < K) { if (!t.includes(x) && !C[t[q]].pinned) t[q] = x; }
          else if (t.includes(x)) {
            const sub = [y, start[b][q], ...mates, ...C.keys()].find(z => z !== null && z !== x && !t.includes(z));
            if (sub !== undefined) t[t.indexOf(x)] = sub;
          }
          return t;
        });
        if (schedOk(sc, C)) vars.set(JSON.stringify(sc), sc);
      }
      const ranked = [];
      for (const sc of vars.values()) {
        ranked.push({ sc, v: evaluatePlan(sc, C, set, R).total });
        if (ranked.length % 4 === 0) yield 1;
      }
      ranked.sort((a, b) => b.v - a.v);
      let top = -Infinity;
      for (const r of ranked.slice(0, 2)) {
        const v = strictTotal(r.sc, C, set, R);
        if (v > top) top = v;
        if (v > bv) { bv = v; best = r.sc; }
        yield 1;
      }
      if (top > -Infinity) table.push({ K, v: top });
    }
    search.zoneTable.push({ name: C[x].label, table });
    if (best !== start) { search.best = best; search.bestEv = evaluatePlan(best, C, set, R); }
  }
};

/* ---- 月曜3食：備蓄＋月曜に集まる食材（期待値）で作れる最大の3品。月曜の朝〜昼・昼〜夜の5体も一緒に選ぶ ---- */
function fixMon(sched, C, team) {
  const t = team.map(c => C.indexOf(c));
  return sched.map((blk, b) => b < 2 ? t.slice() : blk);
}
// この編成で作れる、合計エナジー最大の3品（near＝1つ上の候補に足りない食材数）
function bestTriple(sim, set, R, E, order) {
  const caps = mealCapacities(sim.accPot, set);
  const have = [new Float64Array(KN), new Float64Array(KN), new Float64Array(KN)];
  for (let m = 0; m < 3; m++) for (let k = 0; k < KN; k++)
    have[m][k] = (m ? have[m - 1][k] : (set.stockVec ? set.stockVec[k] : 0)) + sim.supBy[m * KN + k];
  const stock = set.stockVec ? 0 : set.stockN;
  const short = (t) => {   // t品目まで作るのに必要な備蓄の超過分
    const cum = new Float64Array(KN), def = new Float64Array(KN);
    t.forEach((j, m) => { for (let k = 0; k < KN; k++) { cum[k] += R[j].need[k]; def[k] = Math.max(def[k], cum[k] - have[m][k]); } });
    return def.reduce((a, b) => a + b, 0) - stock;
  };
  const list = [0, 1, 2].map(m => order.filter(j => R[j].count <= caps[m]));
  if (list.some(l => !l.length)) return null;
  const mx = list.map(l => E[l[0]]);
  let best = null, v = 0, near = Infinity;
  for (const a of list[0]) {
    if (E[a] + mx[1] + mx[2] <= v) break;
    if (short([a]) > 1e-7) continue;
    for (const b of list[1]) {
      if (E[a] + E[b] + mx[2] <= v) break;
      if (short([a, b]) > 1e-7) continue;
      for (const c of list[2]) {
        const x = E[a] + E[b] + E[c];
        if (x <= v) break;
        const sh = short([a, b, c]);
        if (sh <= 1e-7) { v = x; best = [a, b, c]; break; }
        near = Math.min(near, sh);
      }
    }
  }
  return best && { v, near, names: best.map(j => R[j].jp) };
}
function monPlan(C, set, R) {
  const { Edish } = recipeEnergy(R, set);
  const order = R.map((r, j) => j).sort((a, b) => Edish[b] - Edish[a]);
  const size = Math.min(set.teamSize, C.length), seen = new Map();
  const score = team => {
    const key = team.slice().sort((a, b) => a - b).join();
    if (seen.has(key)) return seen.get(key);
    let r = null;
    if (teamOk(team, C) && pinOk(team, C)) {
      const sim = _simZ(Array.from({ length: 21 }, () => team), C, set, false);
      const t = bestTriple(sim, set, R, Edish, order);
      if (t) r = Object.assign(t, { team, e: sim.berryE + sim.skillE });
    }
    seen.set(key, r);
    return r;
  };
  const better = (a, b) => a && (!b || a.v > b.v || (a.v === b.v && (a.near < b.near - 0.5 || (Math.abs(a.near - b.near) <= 0.5 && a.e > b.e))));
  const ings = c => c.fr * c.ingList.reduce((s, x) => s + x[1], 0) / c.base0;
  const all = C.map((c, i) => i);
  const seeds = [
    all.slice().sort((a, b) => ings(C[b]) - ings(C[a])),
    all.slice().sort((a, b) => (C[b].isPot - C[a].isPot) || ings(C[b]) - ings(C[a])),
    all.slice().sort((a, b) => C[b].soloVal - C[a].soloVal)
  ];
  let best = null;
  for (const seed of seeds) {
    let cur = score(makeValidTeam(seed, C, size));
    let team = cur ? cur.team : makeValidTeam(seed, C, size);
    for (let pass = 0; pass < 8; pass++) {
      let next = cur;
      for (let q = 0; q < size; q++) for (const y of all) {
        if (team.includes(y)) continue;
        const t = team.slice(); t[q] = y;
        const r = score(t);
        if (better(r, next)) next = r;
      }
      if (next === cur) break;
      cur = next; team = next.team;
    }
    if (better(cur, best)) best = cur;
  }
  return best && { team: best.team.map(i => C[i]), names: best.names };
}
const _full = fullGen;
fullGen = function* (C, set, R, ...rest) { if (set.monday3) set.mon = monPlan(C, set, R); yield* _full(C, set, R, ...rest); };
const _both = bothGen;
bothGen = function* (C, set, R, ...rest) { if (set.monday3) set.mon = monPlan(C, set, R); yield* _both(C, set, R, ...rest); };
const _simZ = simulate;
simulate = (sched, C, set, track, opts) => {
  const h = set.monday3 && set.mon ? set.mon.team : null;
  if (!h) return _simZ(sched, C, set, track, opts);
  const C2 = C.concat(h.filter(x => !C.includes(x)));   // 絞り込み中の探索にも月曜の5体を含める
  return _simZ(fixMon(sched, C2, h), C2, set, track, opts);
};
// 月曜は食材を集めるため、鍋拡張役の途中交代はしない
const _targets = potTargets;
potTargets = (P, R, set) => { const t = _targets(P, R, set); if (set.monday3 && set.mon) t[1] = t[2] = Infinity; return t; };
const _build = buildTimeline;
buildTimeline = (sim, gs, caps, set, R) => {
  const T = _build(sim, gs, caps, set, R);
  const f = set.monday3 && set.mon ? set.mon.names.map(n => R.findIndex(r => r.jp === n)) : null;
  if (f && f.every(j => j >= 0)) {
    const P = new Array(21).fill(-1); f.forEach((j, m) => P[m] = j);
    if (tlEval(P, T).S <= T.stockN + 1e-7) {   // 材料がそろう場合だけ固定する
      T.fixed3 = f; T.allow0 = [f[0]];
      for (let m = 0; m < 3; m++) T.cand[m] = [f[m]];
    }
  }
  return T;
};
const _eval = tlEval;
tlEval = (P, T, detail) => {
  if (T.fixed3) for (let m = 0; m < 3; m++) P[m] = T.fixed3[m];
  return _eval(P, T, detail);
};
const _stock = stockGen;   // 備蓄計算は専用の「月曜朝の大型料理」を使うため対象外
stockGen = function* (C, set, ...rest) { set.monday3 = false; yield* _stock(C, set, ...rest); };

const _render = renderOptResult;
renderOptResult = (search, C, set, R, warnings, compact) => {
  if (set.monday3 && !set.mon) warnings.push("月曜3食モード：備蓄と月曜の食材で3食分を作れないため、適用していません。備蓄か持ち越しを増やしてください");
  if (set.monday3 && set.mon) {
    search.best = fixMon(search.best, C, set.mon.team);
    const caps = mealCapacities(simulate(search.best, C, set, false).accPot, set);
    warnings.push("月曜3食：" + set.mon.names.map((n, m) => {
      const r = R.find(x => x.jp === n);
      return `${"朝昼夜"[m]}：${r.label}（${r.count}個／鍋${Math.round(caps[m])}個）`;
    }).join("、"));
    warnings.push("月曜の朝〜昼・昼〜夜の編成：" + set.mon.team.map(c => c.label).join("、") + "。食材と鍋拡張は期待値のため、引きが悪いと作れない場合があります");
  }
  const z = simulate(search.best, C, set, false).zone;
  const txt = Object.entries(z).map(([t, v]) => `${t} +${v.toFixed(1)}%`).join("、");
  if (txt) warnings.push("週末時点のきのみゾーン（期待値）：" + txt);
  if (set.priority !== "cook") for (const z of search.zoneTable || []) {
    if (!z.table.length) continue;
    const top = Math.max(...z.table.map(r => r.v));
    const label = K => K === 0 ? "使わない" : `${DAY_NAMES[Math.floor((K - 1) / 3)]}の${BLOCK_LABELS[(K - 1) % 3]}まで`;
    warnings.push(`${z.name}の編成期間の比較（最良との差）：` + z.table.map(r => `${label(r.K)} ${r.v === top ? "★最良" : "−" + fmtE(top - r.v)}`).join("／"));
  }
  const out = _render(search, C, set, R, warnings, compact);
  const el = document.getElementById("optResult");
  if (!compact && el) el.innerHTML = el.innerHTML.replace("・きのみゾーンを含む", "を含む");
  return out;
};

/* ---- 画面 ---- */
const panel = document.querySelector("#tab_cond .pks-panel");
panel.insertAdjacentHTML("beforeend", `<div style="display:flex;align-items:center;justify-content:space-between;margin-top:14px;">
  <div><div style="font-size:13px;font-weight:700;">月曜3食は最強料理を確定で作る</div>
  <div style="font-size:11px;color:var(--pks-text-dim);">週末備蓄＋月曜に集まる食材で作れる最大の3食を選び、月曜の編成も合わせて決めます</div></div>
  <div class="pks-toggle-wrap${st.monday3 ? " on" : ""}" id="m3Toggle"><div class="pks-toggle"></div></div></div>`);
const m3 = document.getElementById("m3Toggle");
m3.onclick = () => { st.monday3 = !st.monday3; m3.classList.toggle("on", st.monday3); save(); };
document.getElementById("enCarryCC").closest(".field").insertAdjacentHTML("afterend",
  `<div class="pks-row2"><div class="field"><label for="zType">きのみゾーン：タイプ</label><div class="pks-sw"><select id="zType">${TYPES.map(t => `<option>${t}</option>`).join("")}</select></div></div>
   <div class="field"><label for="zVal">持ち越す倍率（％・最大24）</label><input type="number" id="zVal" min="0" max="24" step="0.1" inputmode="decimal"></div></div>`);
const zt = document.getElementById("zType"), zv = document.getElementById("zVal");
zt.value = st.type; zv.value = st.zone;
zt.onchange = () => { st.type = zt.value; save(); };
zv.oninput = () => { st.zone = zv.value; save(); };
document.getElementById("verStamp").textContent = "ver. 2026-12-29 エナジー最適化ツール v8.6";
if (ENERGY && pokemonDB.length) renderUnsupportedSkills();
// 説明タブ：古い注意書きを直し、追加内容を記載する
const oldNote = [...document.querySelectorAll("#tab_info div")].find(d => !d.children.length && d.textContent.trim().startsWith("※ ゆびをふる"));
if (oldNote) {
  oldNote.textContent = oldNote.textContent.replace("・きのみゾーン（サイコブレイク・ミュウツー）", "");
  oldNote.insertAdjacentHTML("afterend", `<div style="margin:10px 0;"><div style="font-weight:800;color:var(--pks-star-soft);">🆕 v8.6の追加内容</div>
  ・ きのみゾーン（ミュウツー）に対応しました。スキル発動ごとに、エスパータイプのきのみエナジーが上がります（Lv1〜6で0.6／0.8／1.0／1.2／1.6／2.0％、上限24％）。固定エナジーも加算します<br>
  ・ 日曜からの持ち越しに、きのみゾーンのタイプと倍率を追加しました<br>
  ・ ミュウツーの編成期間を、月曜の朝〜昼から1区切りずつ伸ばして比較し、結果に表示します（料理優先モードでは非表示）<br>
  ・ 「月曜3食は最強料理を確定で作る」モードを追加しました。週末備蓄＋月曜に集まる食材で作れる最大の3食と、月曜の編成を選びます。食材と鍋拡張は期待値のため、発動しないと作れない場合があります（備蓄計算には適用しません）</div>`);
}
})();
