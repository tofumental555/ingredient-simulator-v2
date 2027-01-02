<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>個体値チェッカー｜ポケモンスリープ攻略</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@500;700;900&display=swap');
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Zen Maru Gothic',sans-serif;background:#1d1638;color:#ece6fa;padding:20px 14px 60px}
main{max-width:520px;margin:0 auto}
h1{font-size:21px;margin-bottom:12px}
.box{background:#2a2050;border:1px solid rgba(169,142,232,.3);border-radius:16px;padding:14px;margin-bottom:12px}
label{display:block;font-size:11px;color:#b3a8d8;margin:8px 0 3px}
select,input[type=text]{width:100%;padding:9px;border-radius:9px;background:#161029;color:#ece6fa;border:1px solid rgba(169,142,232,.4);font-size:14px}
.row{display:grid;grid-template-columns:1fr 1fr;gap:8px}
button{width:100%;padding:13px;border:0;border-radius:12px;background:#ffd166;color:#2a1f4d;font-weight:900;font-size:15px}
.big{font-size:40px;font-weight:900;color:#7fd9a8}
.note{font-size:11px;color:#9b8fc2;line-height:1.8}
a{color:#ffd166}
.chips{display:flex;gap:4px;margin:8px 0}
.chips button{padding:8px 2px;font-size:12px;background:#161029;color:#b3a8d8}
.chips button.on{background:#ffd166;color:#2a1f4d}
#list,.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;max-height:300px;overflow-y:auto}
#list button,.grid button{background:#161029;color:#ece6fa;font-size:11px;padding:8px 2px;border:2px solid transparent}
#list button.on,.grid button.on{border-color:#ffd166;background:#3a2d6b}
.ico{display:flex;align-items:center;justify-content:center;width:40px;height:40px;margin:0 auto 4px;border-radius:50%;font-size:19px;border:2px solid rgba(255,255,255,.35)}
.chk{display:flex;gap:14px;flex-wrap:wrap;font-size:13px}
</style>
</head>
<body>
<main>
<div style="display:flex;align-items:center;gap:8px;font-size:11px;font-weight:800;letter-spacing:0.12em;color:#ffd166;margin-bottom:8px;">✦ POKEMON SLEEP TOOLS</div>
<div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-bottom:20px;">
  <a href="index.html" style="padding:8px 16px;border-radius:8px;font-family:'Zen Maru Gothic',sans-serif;font-size:13px;text-decoration:none;box-shadow:0 2px 4px rgba(0,0,0,0.2);background:#ff9f1c;color:#2a1f4d;font-weight:800;">← 食材シミュレーター</a>
  <a href="optimizer.html" style="padding:8px 16px;border-radius:8px;font-family:'Zen Maru Gothic',sans-serif;font-size:13px;text-decoration:none;box-shadow:0 2px 4px rgba(0,0,0,0.2);background:#6a4cff;color:#fff;font-weight:700;">エナジー最適化</a>
  <a href="https://www.tofumentalpapa.com/entry/pksl_homepage" style="padding:8px 16px;border-radius:8px;font-family:'Zen Maru Gothic',sans-serif;font-size:13px;text-decoration:none;box-shadow:0 2px 4px rgba(0,0,0,0.2);background:#00a86b;color:#fff;font-weight:700;">ブログ</a>
</div>
<h1>🔍 個体値チェッカー</h1>
<div class="box">
  <input type="text" id="q" placeholder="🔍 ポケモン名で検索（例：ピカ）">
  <div class="chips" id="spec"></div>
  <div id="list"></div>
  <div id="sel" style="margin-top:8px;font-weight:900;color:#ffd166"></div>
  <div class="row"><div><label>性格↑</label><select id="nu"></select></div><div><label>性格↓</label><select id="nd"></select></div></div>
  <label>食材配列（全配列＝配列の違いを平均して比べる）</label><select id="pat"></select>
  <div class="row"><div><label>スキルレベル</label><select id="slm"><option value="max">最大</option><option value="evo">進化分のみ</option></select></div>
  <div><label>進化回数（進化分のみの場合）</label><select id="evo"><option value="0">0回（Lv1）</option><option value="1">1回（Lv2）</option><option value="2">2回（Lv3）</option></select></div></div>
  <div id="subs" class="row"></div>
  <div class="row">
    <div><label>評価基準</label><select id="key"><option value="energy">エナジー（きのみ＋食材＋スキル）</option><option value="ing">食材数</option><option value="skill">スキル発動回数</option></select></div>
    <div><label>評価レベル（ポケモンごと）</label><input type="number" id="lv" min="1" max="100" value="50" inputmode="numeric" style="width:100%;padding:9px;border-radius:9px;background:#161029;color:#ece6fa;border:1px solid rgba(169,142,232,.4);font-size:16px"></div>
  </div>
  <div class="chips" id="lvs"><button type="button" data-v="10">Lv10</button><button type="button" data-v="25">Lv25</button><button type="button" data-v="50">Lv50</button><button type="button" data-v="60">Lv60</button><button type="button" data-v="70">Lv70</button><button type="button" data-v="80">Lv80</button></div>
  <div class="row" id="bulk" style="margin-bottom:6px">
    <button type="button" data-all="same" style="padding:9px;font-size:12px"></button>
    <button type="button" data-all="now" style="padding:9px;font-size:12px">全部 現在レベルにする</button></div>
  <div class="note" id="lvNote"></div>
  <div id="ingBox" style="display:none"><label>食材の集計方法</label><select id="imode"><option value="count">全食材の個数</option><option value="one">特定の食材の個数</option><option value="energy">全食材のエナジー</option></select>
  <div id="oneBox" style="display:none"><label>集計する食材</label><select id="ingName"></select></div></div>
  <label>チームのおてぼ（自分以外の4体のうち何体が持っているか）</label><select id="team"><option value="0">0体</option><option value="1">1体</option><option value="2">2体</option><option value="3">3体</option><option value="4">4体</option></select>
  <label><input type="checkbox" id="tap"> 睡眠中も毎分タップする</label>
  <label style="margin-top:12px">サブスキル抽選前提：金スキル確定にする枠</label>
  <div class="chk"><span><input type="checkbox" class="gold" value="0"> Lv10</span><span><input type="checkbox" class="gold" value="1"> Lv25</span><span><input type="checkbox" class="gold" value="2"> Lv50</span></div>
</div>
<div class="box">
  <div style="font-weight:900;font-size:14px;margin-bottom:8px">📂 登録ポケモンを比較に追加</div>
  <input type="text" id="sq" placeholder="🔍 ポケモン名・保存名で検索">
  <div class="chips" id="sspec"></div>
  <div id="saved" class="grid"></div>
</div>
<button type="button" id="add" style="background:#a98ee8;margin-bottom:8px">＋ この個体を比較に追加</button>
<div id="cmp"></div>
<button id="go" disabled>読み込み中…</button>
<div id="out" style="margin-top:12px"></div>
<p class="note">
・1日（起床15.5時間＋睡眠8.5時間）、げんき81以上で計算した目安です。キャンプチケットとフィールドボーナスは含みません。<br>
・エナジーは、きのみと食材の基礎エナジーの合計です。料理の倍率は含みません。スキルは、エナジー獲得系・食材獲得系・きのみバースト系（自分の分のみ）・きのみゾーンの固定エナジーを加算します。回復、料理チャンス、鍋拡張、おてつだい系は加算しません。<br>
・「進化分のみ」は、1＋進化回数＋スキルレベルアップのサブスキルで計算します。<br>
・サブスキルの出現率は、白12.5％・青6％・金2％（1種あたり）とし、取得済みを除いて枠ごとに抽選します。金確定の枠は、残りの金スキル（全7種）から均等に抽選します。<br>
・性格25種と食材配列は、それぞれ均等に出る仮定です。順位は、確率で重み付けしない組み合わせの数で数えます。
</p>
</main>
<script src="calc.js?v=7.0"></script>
<script>
const $ = id => document.getElementById(id);
const SLOTS = [10, 25, 50, 70, 80];
const RATE = { gold: 2, blue: 6, white: 12.5 }, COUNT = { gold: 7, blue: 6, white: 4 };
const TYPES = "ノーマル ほのお みず でんき くさ こおり かくとう どく じめん ひこう エスパー むし いわ ゴースト ドラゴン あく はがね フェアリー".split(" ");
const TCOL = "#9a9a8a #e8663c #4c8fe0 #e5b800 #55a84a #5cc3cf #c9503f #9d55b5 #b98d4a #7f9fe0 #e8608e #8ea52a #a99a5c #6c5a9e #5a64d6 #6a554c #6f97a8 #e88bc0".split(" ");
const SPEC = { "きのみ": "🍒", "食材": "🍳", "スキル": "⚡", "オール": "⭐" };
let chosen = "", spec = "", LIST = [];
let DB = [], EN = null;
const opt = (v, l) => `<option value="${v}">${l}</option>`;
const kana = t => t.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96));
const species = () => DB.find(p => p.name === chosen);
const patterns = p => ["aaa", "aab", "aac", "abb", "aba", "abc"].filter(x => p.ingredientC || !x.endsWith("c"));
const LVUP = ["スキルレベルアップM", "スキルレベルアップS"];
const allSubs = () => PKS.SUB_SKILLS.concat(LVUP.filter(x => !PKS.SUB_SKILLS.some(y => y.replace("アップ", "") === x.replace("アップ", ""))));

function fill() {
  const q = kana($("q").value.trim());
  $("list").innerHTML = DB.filter(p => kana(p.name).includes(q) && (!spec || p.category === spec)).map(p =>
    `<button type="button" data-n="${p.name}" class="${p.name === chosen ? "on" : ""}"><span class="ico" style="background:${TCOL[TYPES.indexOf(p.type)] || "#777"}">${SPEC[p.category] || "⭐"}</span>${p.name}</button>`).join("") || "該当なし";
}
function onSpecies(name) {
  chosen = name;
  const p = species(), cur = $("pat").value;
  if (!p) return;
  $("sel").textContent = `選択中：${p.name}（${p.type}・${p.category}）`;
  $("pat").innerHTML = opt("all", "全配列") + patterns(p).map(x => opt(x, x)).join("");
  $("pat").value = p.category !== "食材" ? "all" : (patterns(p).includes(cur) ? cur : "aaa");
  $("out").innerHTML = "";
  fill();
}

// スキル1回あたりのエナジー（エナジーに直結しないスキルは0）
const STOCK = [[600,1020,1500,2040,2640,3300,4020,4920,6480,8880,12120],[853,1450,2132,2900,3753,4691,5715,6995,9213,12625,17231],[1177,2001,2943,4002,5179,6474,7886,9652,12712,17420,23776],[1625,2763,4063,5526,7151,8939,10889,13327,17552,24052,32827],[2243,3813,5607,7626,9869,12336,15028,18393,24225,33197,45309],[3099,5268,7747,10536,13635,17044,20763,25412,33469,45865,62600],[4502,7653,11255,15307,19809,24761,30163,36916,48621,66629,90940]];
const ING6 = [6,8,11,14,17,21,24];
function skillEnergy(p, sl, berry) {
  const SE = EN.skillEnergy, N = SE.names.jp, t = p.skillType || "", at = a => a[Math.min(sl, a.length) - 1];
  const ingAvg = EN.ingredients.reduce((a, i) => a + i.base, 0) / EN.ingredients.length;
  if (p.skillIngredients && p.skillIngredients.length && p.skillIngCount > 0)
    return p.skillIngCount * p.skillIngredients.reduce((a, n) => a + ((EN.ingredients.find(i => i.jp === n) || {}).base || 0), 0) / p.skillIngredients.length;
  if (p.name === "ミュウツー") return at([1408,2002,2762,3813,5264,7274]);
  if (p.name === "ミミッキュ") return at([8,10,15,17,19,21]) * 1.36 * berry;
  if (t === "りゅうせいぐん") return at([12,21,29,38,43,48]) * berry;
  if (t === "みかづきのいのり") return at([5,9,13,17,21,25]) * berry;
  if (t === SE.berryBurst.jp) return at(SE.berryBurst.own) * berry;
  if (t === "食材ゲットS") return ingAvg * (p.name === "デリバード" ? at([4,6,8,10,12,15,17]) : /プラスル|ハイなすがた/.test(p.name) ? at([5,7,9,11,13,16,18]) : at(ING6));
  if (t === "ビルドアップ") return ingAvg * at(ING6);
  if (t === "ナイトメア") return at([2640,3753,5178,7149,9870,13638,18515]);
  if (t === "たくわえる") {
    let norm = 0, ev = 0;
    for (let k = 0; k <= 9; k++) { const w = Math.pow(0.75, k); norm += w; ev += w * (k < 9 ? 0.25 : 1) * at(STOCK)[k]; }
    return ev / norm;
  }
  if (t === N.S) return at(SE.charge_S);
  if (t === N.M) return at(SE.charge_M);
  if (t === N.S_random) return (at(SE.charge_S_random_min) + at(SE.charge_S_random_max)) / 2;
  return 0;
}

// 夜にためられる回数の期待値：上限（1回か2回）を超える分は消えるので、E[min(発動回数, 上限)] で計算する
function cappedSkill(n, p, cap) {
  if (n <= 0 || p <= 0) return 0;
  const p0 = Math.pow(1 - p, n), p1 = n >= 1 ? n * p * Math.pow(1 - p, n - 1) : n * p;
  return cap === 1 ? 1 - p0 : 2 - 2 * p0 - p1;
}

// 1個体の1日あたりの成績
function evaluate(p, ind, key, tap, evo) {
  const st = PKS.pokemonStats(p, ind, { camp: false, campSpeed: 1, campInv: 1, timeMult: 1, ingPlus: 0, invPlus: 0, skillRateMult: 1, extraPerHelp: 0 });
  const n = st.cnt;
  const speed = Math.min(n("おてスピM") * 0.14 + n("おてスピS") * 0.07 + (n("おてぼ") + Number($("team").value)) * 0.05, 0.35);
  const perHour = 3600 / (st.baseTime * (1 - speed) * 0.45);
  const awake = 15.5 * perHour, night = 8.5 * perHour;
  const nightOk = tap ? night : Math.min(night, st.helpsUntilFull);
  const ingHelps = awake + nightOk;
  const cap = p.category === "スキル" || p.category === "オール" ? 2 : 1;
  const trig = awake * st.skillRate + (tap ? nightOk * st.skillRate : cappedSkill(nightOk, st.skillRate, cap));
  if (key === "skill") return trig;
  if (key === "ing") {
    const mode = $("imode").value;
    return ingHelps * st.fr * st.ingList.reduce((a, x) => a + (mode === "one" && x[0] !== $("ingName").value ? 0
      : x[1] * (mode === "energy" ? ((EN.ingredients.find(i => i.jp === x[0]) || {}).base || 0) : 1)), 0);
  }
  const b = (EN.berry.types.find(t => t.jp === p.type) || {}).base || 0;
  const berry = Math.max(b + ind.lv - 1, Math.round(b * Math.pow(1.025, ind.lv - 1)));
  const ingE = st.ingList.reduce((a, x) => a + x[1] * ((EN.ingredients.find(i => i.jp === x[0]) || {}).base || 0), 0);
  const k = SLOTS.filter(x => x <= ind.lv).length;
  const up = ind.subs.slice(0, k).reduce((a, x) => a + (/スキルレベル.*M/.test(x) ? 2 : /スキルレベル.*S/.test(x) ? 1 : 0), 0);
  const sl = evo === null ? 7 : Math.min(7, 1 + evo + up);
  return (ingHelps * (1 - st.fr) + (night - nightOk)) * st.bp * berry + ingHelps * st.fr * ingE + trig * skillEnergy(p, sl, berry);
}

// 性格25種を、計算上の↑↓の組にまとめる（EXPは影響なし）
function natures() {
  const kinds = [["speedUp", "speedDown"], ["healUp", "healDown"], ["foodUp", "foodDown"], ["skillUp", "skillDown"], ["other", "other"]];
  const m = new Map();
  kinds.forEach((u, i) => kinds.forEach((d, j) => {
    const key = i === j ? "other,other" : `${u[0]},${d[1]}`;
    if (i === j && m.has(key) && i > 4) return;
    m.set(key, (m.get(key) || 0) + 1 / 25);
  }));
  return [...m].map(([k, w]) => ({ nu: k.split(",")[0], nd: k.split(",")[1], w }));
}

// サブスキルの希少度
const rarity = n => /きのみの数|おてぼ|睡眠|げんき|かけら|リサーチ|レベル.*M/.test(n) ? "gold" : /レベル/.test(n) ? "blue" : /S$/.test(n) ? "white" : "blue";
// k枠ぶんを順に抽選した確率。影響しないスキルは希少度ごとの個数だけ持つ
function subSets(k, goldSlots) {
  const rel = allSubs().filter(s => s !== "その他");
  let states = new Map([["|0,0,0", 1]]);
  const R = ["gold", "blue", "white"];
  const other = R.map(r => COUNT[r] - rel.filter(s => rarity(s) === r).length);
  for (let slot = 0; slot < k; slot++) {
    const next = new Map(), gold = goldSlots.includes(slot);
    for (const [key, w] of states) {
      const [a, b] = key.split("|"), set = a ? a.split(",") : [], used = b.split(",").map(Number);
      const cand = [];
      rel.forEach(s => { if (!set.includes(s)) cand.push([rarity(s), s]); });
      R.forEach((r, i) => { for (let n = used[i]; n < other[i]; n++) cand.push([r, null, i]); });
      const ok = cand.filter(c => !gold || c[0] === "gold");
      const total = ok.reduce((t, c) => t + (gold ? 1 : RATE[c[0]]), 0);
      for (const [r, name, i] of ok) {
        const u = used.slice(); if (!name) u[i]++;
        const id = (name ? set.concat(name).sort() : set).join(",") + "|" + u.join(",");
        next.set(id, (next.get(id) || 0) + w * (gold ? 1 : RATE[r]) / total);
      }
    }
    states = next;
  }
  const merged = new Map(), choose = (n, r) => { let x = 1; for (let i = 1; i <= r; i++) x = x * (n - r + i) / i; return x; };
  for (const [key, w] of states) {
    const [a, b] = key.split("|"), c = b.split(",").reduce((t, u, i) => t * choose(other[i], Number(u)), 1);
    const m = merged.get(a) || { w: 0, c: 0 };
    merged.set(a, { w: m.w + w, c: m.c + c });
  }
  return [...merged].map(([a, m]) => { const set = a ? a.split(",") : []; return { subs: [0, 1, 2, 3, 4].map(i => set[i] || "その他"), w: m.w, c: m.c }; });
}

function judge(c) {
  const p = DB.find(x => x.name === c.name), key = $("key").value, lv = c.lv, tap = $("tap").checked;
  
  const k = SLOTS.filter(x => x <= lv).length;
  const base = { p: p.name, lv, sl: 6 }, evo = $("slm").value === "evo" ? c.evo : null;
  const sel = c.pat, pats = sel === "all" ? patterns(p) : [sel];
  const avg = ind => pats.reduce((a, pat) => a + evaluate(p, Object.assign({}, ind, { pat }), key, tap, evo), 0) / pats.length;
  const mine = avg(Object.assign({}, base, { nu: c.nu, nd: c.nd, subs: c.subs.map((x, i) => i < k ? x : "その他") }));
  const sets = subSets(k, [...document.querySelectorAll(".gold:checked")].map(x => Number(x.value))), nats = natures();
  let max = -1, best = null, prob = 0, better = 0, total = 0;
  for (const s of sets) for (const n of nats) {
    const ind = Object.assign({}, base, { nu: n.nu, nd: n.nd, subs: s.subs });
    const v = avg(ind), count = s.c * Math.round(n.w * 25);
    if (v > max) { max = v; best = ind; }
    total += count;
    if (v > mine * (1 + 1e-9)) better += count;
    if (v >= mine * (1 - 1e-9)) prob += s.w * n.w;
  }
  // 最高個体のうち、外しても成績が変わらない枠は「何でも可」にする（スキルレベル系から先に確認）
  if (best) {
    const subs = best.subs.slice();
    [...Array(k).keys()].sort((a, b) => /スキルレベル/.test(subs[b]) - /スキルレベル/.test(subs[a])).forEach(i => {
      const t = subs.slice(); t[i] = "その他";
      if (avg(Object.assign({}, best, { subs: t })) >= max * (1 - 1e-12)) subs[i] = "その他";
    });
    best = Object.assign({}, best, { subs });
  }
  // 比較対象にない構成になっていないかを確認する
  const open_ = c.subs.slice(0, k).filter(x => x !== "その他"), warn = [];
  if (new Set(open_).size < open_.length) warn.push("同じサブスキルが2枠以上に入っています");
  const badGold = [...document.querySelectorAll(".gold:checked")].map(x => Number(x.value)).filter(i => i < k && c.subs[i] !== "その他" && rarity(c.subs[i]) !== "gold");
  if (badGold.length) warn.push(`金スキル確定にしたLv${badGold.map(i => SLOTS[i]).join("・")}の枠が、金スキルではありません`);
  if (mine > max * (1 + 1e-9) && !warn.length) warn.push("原因不明で最高個体を上回りました。この画面を開発者に共有してください");
  const label = (list, v) => (list.find(x => x[0] === v) || [])[1] || v;
  const fmt = v => key === "energy" || (key === "ing" && $("imode").value === "energy") ? Math.round(v).toLocaleString("ja-JP") : key === "skill" ? `${v.toFixed(2)}回/日` : `${v.toFixed(1)}個/日`;
  const pct = x => x >= 0.01 ? (x * 100).toFixed(1) : (x * 100).toPrecision(2);
  const html = `<div class="box">
    <div style="font-weight:900;color:#ffd166">${title(c)}　Lv${lv}（サブスキル${k}個）</div>
    ${warn.length ? `<div style="color:#ff9e9e;font-size:12px;margin-bottom:6px">⚠ ${warn.join("／")}</div>` : ""}<div class="note">最高個体に対して</div><div class="big">${max > 0 ? (mine / max * 100).toFixed(1) : "0"}%</div>
    <div>あなたの個体：${fmt(mine)} ／ 最高：${fmt(max)}</div>
    <div style="margin-top:10px;font-size:18px">順位：<b style="color:#ffd166">${(better + 1).toLocaleString("ja-JP")}位</b> ／ ${total.toLocaleString("ja-JP")}通り中（<b style="color:#ffd166">上位${topPct(better + 1, total)}%</b>）</div>
    <div style="margin-top:8px">この個体以上が出る確率${sel === "all" ? "" : `（${sel}の中で）`}：<b style="color:#ffd166">${pct(prob)}%</b>${prob > 0 ? `（約${Math.max(1, Math.round(1 / prob)).toLocaleString("ja-JP")}匹に1匹）` : ""}</div>
    ${sel === "all" ? "" : `<div>配列の出現率も含めると：<b>${pct(prob / patterns(p).length)}%</b></div>`}
    <div class="note" style="margin-top:10px;color:#ece6fa">あなたの個体：食材配列 ${sel === "all" ? "全配列の平均" : sel}／性格↑ ${label(PKS.NATURES_UP, c.nu)}／性格↓ ${label(PKS.NATURES_DOWN, c.nd)}<br>サブ ${c.subs.slice(0, k).map((x, i) => `Lv${SLOTS[i]} ${x}`).join("・") || "なし"}</div>
    <div class="note" style="margin-top:10px">最高個体の例：食材配列 ${sel === "all" ? "全配列の平均" : sel}／性格↑ ${label(PKS.NATURES_UP, best.nu)}／性格↓ ${label(PKS.NATURES_DOWN, best.nd)}<br>サブ ${best.subs.slice(0, k).filter(x => x !== "その他").concat(best.subs.slice(0, k).includes("その他") ? [`残り${best.subs.slice(0, k).filter(x => x === "その他").length}枠は何でも可`] : []).join("・")}</div></div>`;
  return { c, mine, none: max <= 0, ratio: max > 0 ? mine / max : 0, rank: better + 1, total, fmt: fmt(mine), html };
}

const current = () => ({ name: chosen, pat: $("pat").value, nu: $("nu").value, nd: $("nd").value, subs: [0, 1, 2, 3, 4].map(i => $("s" + i).value), evo: Number($("evo").value), lv: level() });
const title = c => c.label && c.label !== c.name ? `${c.name}（${c.label}）` : c.name;
const level = () => Math.min(100, Math.max(1, Math.round(Number($("lv").value)) || 50));
function showLevel() {
  const n = SLOTS.filter(x => x <= level()).length;
  $("lvNote").textContent = `Lv${level()}で解放されるサブスキル：${n ? n + "個（" + SLOTS.slice(0, n).map(x => "Lv" + x).join("・") + "の枠）" : "なし"}`;
  $("bulk").firstElementChild.textContent = `全部 Lv${level()} にする`;
  [...$("lvs").children].forEach(b => b.classList.toggle("on", Number(b.dataset.v) === level()));
}
// 順位を上位%に（0.1%未満は有効数字2桁）
const topPct = (rank, total) => { const x = rank / total * 100; return x >= 0.1 ? x.toFixed(1) : x.toPrecision(2); };
function drawList() {
  $("cmp").innerHTML = LIST.length ? `<div class="box">${LIST.map((c, i) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;font-size:13px">
    <span><b>${i + 1}. ${title(c)}</b><br><span class="note">${c.pat === "all" ? "全配列" : c.pat}／${c.subs.filter(x => x !== "その他").join("・") || "サブなし"}</span></span>
    <label style="margin:0">Lv<input type="number" class="rowLv" data-i="${i}" min="1" max="100" value="${c.lv}" inputmode="numeric" style="width:64px;margin-left:4px;padding:6px;border-radius:8px;background:#161029;color:#ece6fa;border:1px solid rgba(169,142,232,.4);font-size:16px"></label>
    <button type="button" data-i="${i}" style="width:64px;padding:8px;font-size:12px">削除</button></div>`).join("")}</div>` : "";
  $("go").textContent = LIST.length ? `${LIST.length}体を比較する` : "判定する";
}
async function run() {
  const targets = LIST.length ? LIST : [current()], res = [];
  for (const c of targets) {
    $("go").textContent = `計算中…（${res.length + 1}/${targets.length}）`;
    await new Promise(ok => setTimeout(ok, 30));
    res.push(judge(c));
  }
  res.sort((a, b) => b.mine - a.mine);
  const key = $("key").value;
  const top = Math.max(1e-9, res[0].mine);
  const table = res.length < 2 ? "" : `<div class="box"><b>ランキング（${$("key").selectedOptions[0].textContent}${key === "ing" ? "・" + $("imode").selectedOptions[0].textContent + ($("imode").value === "one" ? "：" + $("ingName").value : "") : ""}）</b>${res.map((r, i) => `<div style="margin-top:10px;font-size:13px">
    <b>${i + 1}位　${title(r.c)}（Lv${r.c.lv}）</b>　${r.fmt}
    <div style="height:10px;border-radius:5px;background:#161029"><div style="height:100%;border-radius:5px;background:#7fd9a8;width:${r.mine / top * 100}%"></div></div>
    ${key === "energy" ? `<span class="note">同種内：最高の${(r.ratio * 100).toFixed(1)}%・${r.rank.toLocaleString("ja-JP")}位／${r.total.toLocaleString("ja-JP")}通り（上位${topPct(r.rank, r.total)}%）</span>` : ""}</div>`).join("")}</div>`;
  $("out").innerHTML = table + res.map(r => r.none ? `<div class="box">${title(r.c)}：この基準の食材は持ってきません</div>` : r.html).join("");
}

async function init() {
  try {
    DB = PKS.normalizeDB(await (await fetch("pokemon_data.json")).json()).filter(p => p.helpTime > 0 && !p.mewIngredients);
    EN = await (await fetch("energy_data.json")).json();
    PKS.deepNorm(EN);
    $("nu").innerHTML = PKS.NATURES_UP.map(x => opt(x[0], x[1])).join("");
    $("nd").innerHTML = PKS.NATURES_DOWN.map(x => opt(x[0], x[1])).join("");
    $("subs").innerHTML = SLOTS.map((l, i) => `<div><label>サブスキル Lv${l}</label><select id="s${i}">${allSubs().map(s => opt(s, s)).join("")}</select></div>`).join("");
    for (let i = 0; i < 5; i++) $("s" + i).value = "その他";
    const chips = [["", "すべて"], ["きのみ", "🍒きのみ"], ["食材", "🍳食材"], ["スキル", "⚡スキル"], ["オール", "⭐オール"]];
    $("spec").innerHTML = chips.map(([v, l]) => `<button type="button" data-v="${v}" class="${v ? "" : "on"}">${l}</button>`).join("");
    $("spec").onclick = e => { const b = e.target.closest("button"); if (!b) return; spec = b.dataset.v; [...$("spec").children].forEach(x => x.classList.toggle("on", x === b)); fill(); };
    $("list").onclick = e => { const b = e.target.closest("button"); if (!b) return; const top = $("list").scrollTop; onSpecies(b.dataset.n); $("list").scrollTop = top; };
    $("q").oninput = fill;
    onSpecies(DB[0].name);
    $("ingName").innerHTML = EN.ingredients.map(i => opt(i.jp, i.jp)).join("");
    const show = () => { $("ingBox").style.display = $("key").value === "ing" ? "" : "none"; $("oneBox").style.display = $("imode").value === "one" ? "" : "none"; };
    $("key").onchange = $("imode").onchange = show;
    show();
    // 最適化ツール・食材シミュレーターで保存したポケモン
    const mine = (PKS.loadSaved().list || []).filter(v => DB.some(p => p.name === v.p));
    let sspec = "";
    const drawSaved = () => {
      const q = kana($("sq").value.trim()), top = $("saved").scrollTop;
      $("saved").innerHTML = mine.map((v, i) => {
        const p = DB.find(x => x.name === v.p);
        if (!kana(v.p + " " + v.label).includes(q) || (sspec && p.category !== sspec)) return "";
        const added = LIST.some(c => c.sid === v.id);
        return `<button type="button" data-i="${i}" class="${added ? "on" : ""}"><span class="ico" style="background:${TCOL[TYPES.indexOf(p.type)] || "#777"}">${SPEC[p.category] || "⭐"}</span>${PKS.esc(v.label)}<br><small>${added ? "✓追加済み" : `${v.p} Lv${v.lv}`}</small></button>`;
      }).join("") || `<span class="note">${mine.length ? "該当なし" : "登録ポケモンがありません"}</span>`;
      $("saved").scrollTop = top;
    };
    $("sspec").innerHTML = chips.map(([v, l]) => `<button type="button" data-v="${v}" class="${v ? "" : "on"}">${l}</button>`).join("");
    $("sspec").onclick = e => { const b = e.target.closest("button"); if (!b) return; sspec = b.dataset.v; [...$("sspec").children].forEach(x => x.classList.toggle("on", x === b)); drawSaved(); };
    $("sq").oninput = drawSaved;
    $("saved").onclick = e => {   // タップで追加、もう一度タップで外す
      const b = e.target.closest("button"); if (!b) return;
      const v = mine[Number(b.dataset.i)], at = LIST.findIndex(c => c.sid === v.id);
      if (at >= 0) LIST.splice(at, 1);
      else {
        if (LIST.length >= 10) return;
        const p = DB.find(x => x.name === v.p);
        LIST.push({ sid: v.id, name: v.p, label: PKS.esc(v.label), pat: p.category === "食材" && patterns(p).includes(v.pat) ? v.pat : "all",
          nu: v.nu, nd: v.nd, subs: v.subs.slice(), evo: Number($("evo").value), lv: level(), rlv: v.lv });
      }
      drawList(); drawSaved();
    };
    drawSaved();
    document.addEventListener("cmpchange", drawSaved);
    $("lvs").onclick = e => { const b = e.target.closest("button"); if (b) { $("lv").value = b.dataset.v; showLevel(); drawList(); } };
    $("lv").oninput = () => { showLevel(); drawList(); };
    showLevel();
    $("bulk").onclick = e => {   // 比較リスト全員のレベルを一括で設定（手入力の個体は「現在レベル」では変えない）
      const b = e.target.closest("button"); if (!b) return;
      if (!LIST.length) { $("lvNote").textContent = "先にポケモンを比較に追加してください"; return; }
      LIST.forEach(c => { c.lv = b.dataset.all === "same" ? level() : Math.min(100, c.rlv || c.lv); });
      drawList();
      $("lvNote").textContent = `比較リストの${LIST.length}体のレベルを変更しました`;
    };
    $("cmp").onchange = e => {   // 比較リストの各ポケモンのレベルを変更
      if (!e.target.classList.contains("rowLv")) return;
      const c = LIST[Number(e.target.dataset.i)];
      c.lv = Math.min(100, Math.max(1, Math.round(Number(e.target.value)) || c.lv));
      e.target.value = c.lv;
    };
    $("add").onclick = () => { if (LIST.length >= 10) return; LIST.push(current()); drawList(); };
    $("cmp").onclick = e => { const b = e.target.closest("button"); if (!b) return;
      LIST.splice(Number(b.dataset.i), 1); drawList(); document.dispatchEvent(new Event("cmpchange")); };
    $("go").onclick = async () => {
      $("go").disabled = $("add").disabled = true;
      try { await run(); } catch (e) { $("out").textContent = "計算エラー：" + e.message; }
      $("go").disabled = $("add").disabled = false;
      drawList();
    };
    $("go").disabled = false;
    $("go").textContent = "判定する";
  } catch (e) {
    $("go").textContent = "データを読み込めませんでした";
    $("out").textContent = e.message;
  }
}
init();
</script>
</body>
</html>
