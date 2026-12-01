if (typeof PKS === "undefined") {
  document.body.insertAdjacentHTML("afterbegin", '<div style="position:relative;z-index:50;max-width:520px;margin:0 auto 14px;padding:10px 12px;border-radius:10px;border:1.5px solid rgba(255,126,126,0.6);background:rgba(255,126,126,0.12);color:#ffb3b3;font-size:12px;line-height:1.7;">calc.js を読み込めませんでした。calc.js が、このページと同じ場所にあるか確認してください。</div>');
  throw new Error("calc.js not loaded");
}
/* ===== 定数 ===== */
// 2つのツール共通の定数は calc.js（PKS）から読む
const { SUB_SKILLS, PATTERNS, NATURES_UP, NATURES_DOWN, SUB_IDS, SUB_LABELS, WEEK_SECONDS, LEVEL_TIME_COEF } = PKS;
const SLOT_CONFIG = [
  { key:"berry",  label:"きのみ",       emoji:"🍒", cls:"berry",  category:"きのみ" },
  { key:"ing",    label:"食材",         emoji:"🍳", cls:"ing",    category:"食材"   },
  { key:"skill",  label:"スキル",       emoji:"⚡", cls:"skill",  category:"スキル" }
];


const TEAM_SIZE = 5;               // 編成枠は5固定



/* ===== エナジー最適化の計算コア ===== */
// 前提：週の始まり=月曜。1日=起床15.5時間+睡眠8.5時間。編成は5枠で、時間帯ごとに入れ替え可能。
//  ・チームにいる間はげんきが10分ごとに1減る（ボックス内は減らない）
//  ・起床時に回復するのは「睡眠中にチームにいたポケモン」だけ（睡眠スコア100→げんき100）
//  ・げんきの帯でお手伝い時間が変わる。回復スキル・料理チャンスS・料理パワーアップS・エナジーチャージ・食材セレクト・きのみバースト系を反映
const ENERGY_JSON_URL = "https://simulator.tofumentalpapa.com/energy_data.json";
const LANG = "jp";                 // 英語版は "en"
let ENERGY = null;
let ING_NAMES = [], ING_BASE = [], ING_BY_LANG = {}, ING_BY_JP = {}, KN = 0, TYPE_NAMES = [];
let RECIPES = [];
let MULT_TABLE = [];

/* energy_data.json が古い場合の保険（新しいJSONならそちらの値を優先） */
const DEFAULT_RECIPE_LV_EXTRA = [177,183,190,197,203,209,215,221,227,234,239,243,248,252,258];   // Lv56〜70
const DEFAULT_BB = {
  disguise: {
    names: { jp: ["ミミッキュ"], en: ["Mimikyu"] },
    own: [8, 10, 15, 17, 19, 21], others: [1, 2, 2, 3, 4, 5],
    greatRate: 0.18, greatMult: 3
  },
  meteor: {
    jp: "りゅうせいぐん", en: "Draco Meteor",
    typeName: { jp: "ドラゴン", en: "Dragon" }, latiasName: { jp: "ラティアス", en: "Latias" },
    own: [[12,14,18,18,20],[21,24,29,30,33],[29,29,35,37,41],[38,39,42,45,49],[43,44,48,49,53],[48,50,55,55,58]],
    others: [[1,1,1,2,2],[1,1,1,2,2],[1,2,2,3,3],[1,2,3,4,4],[2,3,4,5,5],[3,4,4,5,5]],
    latias: [2, 4, 6, 8, 9, 10]
  },
  lunar: {
    jp: "みかづきのいのり", en: "Lunar Blessing",
    typeName: { jp: "エスパー", en: "Psychic" },
    heal: [3, 4, 5, 7, 9, 11],
    own: [[5,7,9,12,14],[9,12,15,16,19],[13,17,18,20,24],[17,19,25,28,29],[21,24,27,28,30],[25,29,30,31,32]],
    others: [[1,1,1,1,2],[1,1,1,2,3],[1,1,2,3,4],[1,2,2,3,5],[1,2,3,5,7],[1,2,4,6,9]]
  }
};
const DEFAULT_INGGET = {   // 食材ゲットS：ランダムな食材を獲得（リサーチノートに記録済みの食材から）
  jp: "食材ゲットS", en: "Ingredient Magnet S",
  values: [6, 8, 11, 14, 17, 21, 24],
  // 派生スキル（スキル名は同じ「食材ゲットS」なので、ポケモン名で見分ける）
  plusNames: { jp: ["プラスル", "ストリンダー（ハイなすがた）"], en: [] },   // プラス：ほかのプラス/マイナス持ちがいると、自分のLv1食材が追加
  plusBase: [5, 7, 9, 11, 13, 16, 18], plusExtra: [6, 7, 8, 9, 10, 11, 12],
  giftNames: { jp: ["デリバード"], en: [] },                                    // プレゼント（アメの追加効果はエナジーに無関係なので無視）
  giftValues: [4, 6, 8, 10, 12, 15, 16]
};
const DEFAULT_COOKASSIST = {   // ビルドアップ（料理アシストS・ヘラクロス）：ランダムな食材＋料理の大成功率アップ（大成功まで持続）
  jp: "ビルドアップ", en: "Cooking Assist S",
  ing: [6, 8, 11, 14, 17, 21, 24], greatPercent: [1, 2, 2, 3, 3, 4, 5]
};
const DEFAULT_STOCKPILE = {   // たくわえる（エナジーチャージS・フワライド）：行=スキルLv1〜7、列=たくわえた数0〜10の「はきだす」エナジー（wiki）
  jp: "たくわえる", en: "Stockpile Charge",
  table: [
    [600, 1020, 1500, 2040, 2640, 3300, 4020, 4920, 6480, 8880, 12120],
    [853, 1450, 2132, 2900, 3753, 4691, 5715, 6995, 9213, 12625, 17231],
    [1177, 2001, 2943, 4002, 5179, 6474, 7886, 9652, 12712, 17420, 23776],
    [1625, 2763, 4063, 5526, 7151, 8939, 10889, 13327, 17552, 24052, 32827],
    [2243, 3813, 5607, 7626, 9869, 12336, 15028, 18393, 24225, 33197, 45309],
    [3099, 5268, 7747, 10536, 13635, 17044, 20763, 25412, 33469, 45865, 62600],
    [4502, 7653, 11255, 15307, 19809, 24761, 30163, 36916, 48621, 66629, 90940]
  ],
  releaseProb: 0.25,   // 発動のたびに「はきだす」が選ばれる確率
  forceAt: 9           // たくわえた数がこの値のとき、次の発動は必ず「はきだす」
};
const DEFAULT_HELPBOOST = {   // おてつだいブースト（でんき／ほのお／みず）：チーム全員のおてつだいを即完了。行=スキルLv1〜6、列=チームの同タイプの異なる種類数1〜5での完了回数
  prefix: "おてつだいブースト",
  table: [
    [2, 2, 3, 4, 6],
    [3, 3, 4, 5, 7],
    [3, 3, 5, 6, 8],
    [4, 4, 6, 7, 9],
    [4, 5, 7, 8, 10],
    [5, 6, 8, 9, 11]
  ]
};
const DEFAULT_HELPSUPPORT = {  // おてつだいサポートS：チームのランダムな1匹のおてつだいをN回すぐに完了
  jp: "おてつだいサポートS", en: "Helper Boost S",
  values: [6, 7, 8, 9, 10, 11, 12]
};
const DEFAULT_HEALPULSE = {   // いやしのはどう（ラティアス）：ランダムな2匹のげんき回復＋おてつだい即完了
  jp: "いやしのはどう", en: "Healing Pulse",
  heal: [6, 8, 10, 13, 17, 22],
  helps: [1, 2, 2, 3, 4, 4],
  helpsLatios: [2, 3, 4, 5, 6, 7],
  latiosName: { jp: "ラティオス", en: "Latios" }
};
function ensureEnergyDefaults() {
  const t = ENERGY.recipeLevelBonusPercent;
  if (Array.isArray(t) && t.length < 70) {
    // Lv55(+171%)まで入っている古いJSONに、Lv56〜70を補う
    while (t.length < 55) t.push(t[t.length - 1]);
    for (const v of DEFAULT_RECIPE_LV_EXTRA) t.push(v);
  }
  const BB = ENERGY.skillEnergy.berryBurst;
  for (const k of ["disguise", "meteor", "lunar"]) if (!BB[k]) BB[k] = DEFAULT_BB[k];
  ENERGY.skillEnergy.ingGet = Object.assign({}, DEFAULT_INGGET, ENERGY.skillEnergy.ingGet || {});
  if (!ENERGY.skillEnergy.cookAssist) ENERGY.skillEnergy.cookAssist = DEFAULT_COOKASSIST;
  if (!ENERGY.skillEnergy.stockpile) ENERGY.skillEnergy.stockpile = DEFAULT_STOCKPILE;
  if (!ENERGY.skillEnergy.helpBoost) ENERGY.skillEnergy.helpBoost = DEFAULT_HELPBOOST;
  if (!ENERGY.skillEnergy.helpSupport) ENERGY.skillEnergy.helpSupport = DEFAULT_HELPSUPPORT;
  if (!ENERGY.genki.skills.healingPulse) ENERGY.genki.skills.healingPulse = DEFAULT_HEALPULSE;
}

function buildEnergyIndexes() {
  ensureEnergyDefaults();
  const ings = ENERGY.ingredients;
  KN = ings.length;
  ING_NAMES = ings.map(x => x[LANG]);
  ING_BASE = ings.map(x => x.base);
  ING_BY_LANG = {}; ING_BY_JP = {};
  ings.forEach((x, i) => { ING_BY_LANG[x[LANG]] = i; ING_BY_JP[x.jp] = i; });
  TYPE_NAMES = ENERGY.berry.types.map(t => t[LANG]);
  RECIPES = [];
  for (const [jp, r] of Object.entries(ENERGY.recipes)) {
    if (!r.ingredients) continue;
    const need = new Float64Array(KN);
    for (const [name, cnt] of Object.entries(r.ingredients)) {
      const idx = ING_BY_JP[name];
      if (idx !== undefined) need[idx] = cnt;
    }
    const label = LANG === "jp" ? jp : ((r.en && r.en[0]) || jp);
    RECIPES.push({ jp, label, genre: r.genre, lv0: r.lv0, count: r.count, need, estimated: !!r.estimated });
  }
  MULT_TABLE = ENERGY.genki.speedMultiplier.slice().sort((a, b) => b.min - a.min);
  buildSteps();
}

// げんき→お手伝い時間の倍率
function genkiMult(e) {
  for (const row of MULT_TABLE) if (e >= row.min) return row.mult;
  return 1.0;
}

/* ---------- 時間刻み ---------- */
const SIM_BLOCKS = [{ len: 7.75, sleep: false }, { len: 7.75, sleep: false }, { len: 8.5, sleep: true }];
const MEAL_T = [1, 7, 13];   // 朝・昼・夜の料理の時刻（起床後の時間）
let STEP_LIST = [];
function buildSteps() {
  STEP_LIST = [];
  for (let d = 0; d < 7; d++) {
    let t0 = 0;
    SIM_BLOCKS.forEach((b, bi) => {
      const n = Math.ceil(b.len / 0.5), dt = b.len / n;
      for (let s = 0; s < n; s++) {
        const start = t0 + s * dt, mid = start + dt / 2;
        let meal;
        if (mid < MEAL_T[0]) meal = 3 * d;
        else if (mid < MEAL_T[1]) meal = 3 * d + 1;
        else if (mid < MEAL_T[2]) meal = 3 * d + 2;
        else meal = d < 6 ? 3 * (d + 1) : -1;
        let cookK = -1;
        for (let k = 0; k < MEAL_T.length; k++) if (MEAL_T[k] >= start - 1e-9 && MEAL_T[k] < start + dt - 1e-9) cookK = k;
        STEP_LIST.push({ d, bi, dt, sleep: b.sleep, meal, cookK, first: s === 0 });
      }
      t0 += b.len;
    });
  }
}

/* ---------- バフの対象判定（イベント・EX共通）---------- */
// target: "all" / "spec:きのみ|食材|スキル"（オールのポケモンは3種すべての対象）/ "type:タイプ名"
function targetMatch(pokemon, target) {
  if (!target || target === "all") return true;
  if (target.startsWith("spec:")) {
    const k = target.slice(5);
    return pokemon.category === k || pokemon.category === "オール" || pokemon.category === "All";
  }
  if (target.startsWith("type:")) return pokemon.type === target.slice(5);
  return false;
}

// 1体に適用されるバフをまとめる
function modsFor(pokemon, set) {
  const m = { ingPlus: 0, invPlus: 0, skillRate: 1, ingSel: 1, extra: [], timeMult: 1, lvPlus: 0, favMult: 1, isFav: false, isMain: false };
  for (const e of set.effects) {
    if (!targetMatch(pokemon, e.target)) continue;
    if (e.kind === "ingPlus") m.ingPlus += e.value;
    else if (e.kind === "invPlus") m.invPlus += e.value;
    else if (e.kind === "skillRate") m.skillRate *= e.value;
    else if (e.kind === "ingSel") m.ingSel *= e.value;
    else if (e.kind === "skillLv") m.lvPlus += Math.round(e.value);
    else if (e.kind === "extraDrop") { const idx = ING_BY_LANG[e.ing]; if (idx !== undefined) m.extra.push([idx, e.value]); }
  }
  const ex = set.ex;
  if (ex && ex.mode !== "normal") {
    const P = ENERGY.exFields[ex.mode];
    const t = pokemon.type;
    m.isMain = t === ex.main;
    m.isFav = m.isMain || t === ex.sub1 || t === ex.sub2;
    if (m.isMain) { m.timeMult *= (1 - P.mainTimeCut); m.lvPlus += P.mainSkillLv; m.invPlus += P.mainInv; }
    if (!m.isFav) m.timeMult *= (1 + P.nonFavTimePenalty);
    if (m.isFav) {
      m.favMult = 2;
      const B = ENERGY.exFields.buffs;
      if (ex.buff === "berry") m.favMult = B.berry.favBerryEnergyMult;
      else if (ex.buff === "ing") m.ingPlus += (pokemon.category === "食材" ? B.ing.ingPlusSpecialist : B.ing.ingPlus);
      else if (ex.buff === "skill") m.skillRate *= B.skill.skillRateMult;
    }
  } else {
    m.isFav = set.favs.includes(pokemon.type);
    m.favMult = m.isFav ? 2 : 1;
  }
  return m;
}

/* ---------- 候補ポケモンの下準備 ---------- */
function berryEnergyEach(base, level, field, favMult) {
  const lvE = Math.max(base + (level - 1), Math.round(base * Math.pow(1.025, level - 1)));
  const e = Math.ceil(lvE * (1 + field));
  return favMult === 2 ? e * 2 : (favMult === 1 ? e : Math.round(e * favMult));
}
function berryBaseOf(type) {
  const f = ENERGY.berry.types.find(x => x[LANG] === type);
  return f ? f.base : 0;
}

/* ---------- スキルの種類を判定（エナジー計算に含められるスキルだけ値を返す）---------- */
function detectSkillKind(p) {
  const G = ENERGY.genki.skills, SE = ENERGY.skillEnergy, PW = ENERGY.pot.skills, BB = SE.berryBurst;
  const t = p.skillType;
  if (t && t.includes("スキルコピー")) return "copy";                            // バリヤード（ものまね）・メタモン（へんしん）
  if (p.skillIngredients && p.skillIngredients.length > 0 && p.skillIngCount > 0) return "ingsel";
  const HP = G.healingPulse, IG = SE.ingGet;
  if (HP && t === HP[LANG]) return "heal2";                                     // ラティアス
  if (IG && t === IG[LANG]) {                                                   // 食材ゲットS（標準／プラス／プレゼント）
    if (IG.plusNames[LANG].includes(p.name)) return "plus";
    if (IG.giftNames[LANG].includes(p.name)) return "gift";
    return "ingGet";
  }
  if (SE.cookAssist && t === SE.cookAssist[LANG]) return "assist";              // ヘラクロス
  if (SE.helpBoost && t.startsWith(SE.helpBoost.prefix)) return "boost";        // ライコウ・エンテイ・スイクン
  if (SE.stockpile && t === SE.stockpile[LANG]) return "stock";                 // フワライド
  if (SE.helpSupport && t === SE.helpSupport[LANG]) return "helpSup";           // ウインディ・エルレイドなど
  if (t === G.charge[LANG]) return "charge";
  if (BB.lunar && t === BB.lunar[LANG]) return "lunar";                         // クレセリア（げんきオール＋きのみバースト）
  if (t === G.all[LANG] || (G.all.aliases && G.all.aliases[LANG].includes(t))) return "all";
  if (BB.meteor && t === BB.meteor[LANG]) return "meteor";                      // ラティオス
  if (BB.disguise && BB.disguise.names[LANG].includes(p.name)) return "bbDisguise";   // ミミッキュ
  if (t === BB[LANG]) return "bb";                                              // ジュカイン・ウォーグル・ゴウカザル
  if (t === G.cheer[LANG]) return "cheer";
  if (t === ENERGY.cookingChance[LANG]) return "cc";
  if (t === PW.powerup[LANG]) return "pot";
  if (t === SE.names[LANG].S) return "eS";
  if (t === SE.names[LANG].M) return "eM";
  if (t === SE.names[LANG].S_random) return "eSR";
  return null;
}

/* ---------- スキルのレベル別の効果（コピーでは、コピー役のレベルで他のポケモンのスキルを使うため、全レベル分を用意する）---------- */
function skillParams(pokemon, kind0, L, m) {
  const G = ENERGY.genki.skills, SE = ENERGY.skillEnergy, PW = ENERGY.pot.skills, BB = SE.berryBurst;
  const t = pokemon.skillType;
  const lv6 = Math.min(6, L), lv7 = L;
  const minus = PW.minus.names[LANG].includes(pokemon.name);
  const P = { kind: kind0, val: 0, ingSel: null, heal2: 0, bbOwn: 0, bbOther: 0, bbGreat: 1, grp: null, approx: false, helps: 0, helpsL: 0, latiosName: null, extra: 0, firstIng: -1, great: 0, boostType: "", boostRow: null };
  switch (kind0) {
    case "ingsel": {
      P.ingSel = [];
      const per = pokemon.skillIngCount * m.ingSel / pokemon.skillIngredients.length;
      for (const nm of pokemon.skillIngredients) { const idx = ING_BY_LANG[nm]; if (idx !== undefined) P.ingSel.push([idx, per]); }
      break;
    }
    case "ingGet": P.val = SE.ingGet.values[lv7 - 1]; break;
    case "gift": P.val = SE.ingGet.giftValues[lv7 - 1]; break;
    case "plus": {
      P.val = SE.ingGet.plusBase[lv7 - 1]; P.extra = SE.ingGet.plusExtra[lv7 - 1];
      const fi = ING_BY_LANG[pokemon.ingredientA]; P.firstIng = fi === undefined ? -1 : fi;
      break;
    }
    case "assist": P.val = SE.cookAssist.ing[lv7 - 1]; P.great = SE.cookAssist.greatPercent[lv7 - 1] / 100; break;
    case "helpSup": P.val = SE.helpSupport.values[lv7 - 1]; break;
    case "boost": {   // おてつだいブースト：スキル名の（タイプ）で、チームの同タイプの異なる種類数を数える
      const m2 = t.match(/[(（]([^)）]+)[)）]/);
      P.boostType = m2 ? m2[1] : "";
      P.boostRow = SE.helpBoost.table[lv6 - 1];
      break;
    }
    case "stock": {   // たくわえる：「たくわえる」「はきだす」が確率で選ばれる。たくわえた数(0〜10)の定常分布で、1回あたりの期待エナジーを求める
      const D = SE.stockpile, tbl = D.table[lv7 - 1], rP = D.releaseProb, fA = D.forceAt, sP = 1 - rP;
      let norm = 0, ev = 0;
      for (let k = 0; k <= fA; k++) { const w = Math.pow(sP, k); norm += w; ev += w * (k < fA ? rP : 1) * tbl[k]; }
      P.val = ev / norm;
      P.kind = "eS";   // 以降は、エナジーチャージSと同じ扱い（フィールドボーナスがかかる）
      break;
    }
    case "heal2": {
      const H = G.healingPulse;
      P.val = H.heal[lv6 - 1]; P.helps = H.helps[lv6 - 1]; P.helpsL = H.helpsLatios[lv6 - 1]; P.latiosName = H.latiosName[LANG];
      break;
    }
    case "charge": P.val = G.charge.values[lv6 - 1]; break;
    case "all": P.val = G.all.values[lv6 - 1]; P.approx = t !== G.all[LANG]; break;
    case "lunar": {   // クレセリア：チーム全員のげんき回復＋きのみバースト（エスパータイプの種類数で増える）
      const D = BB.lunar;
      P.val = D.heal[lv6 - 1];
      P.grp = { type: D.typeName[LANG], own: D.own[lv6 - 1], others: D.others[lv6 - 1], latias: 0, latiasName: null };
      P.kind = "bbGroup"; break;
    }
    case "meteor": {  // ラティオス：ドラゴンタイプの種類数・ラティアスの編成で増える
      const D = BB.meteor;
      P.grp = { type: D.typeName[LANG], own: D.own[lv6 - 1], others: D.others[lv6 - 1], latias: D.latias[lv6 - 1], latiasName: D.latiasName[LANG] };
      P.kind = "bbGroup"; break;
    }
    case "bbDisguise": {  // ミミッキュ：大成功(3倍)が18%で起きる前提の期待値
      const D = BB.disguise;
      P.bbOwn = D.own[lv6 - 1]; P.bbOther = D.others[lv6 - 1];
      P.bbGreat = 1 + D.greatRate * (D.greatMult - 1);
      P.kind = "bb"; break;
    }
    case "bb": P.bbOwn = BB.own[lv6 - 1]; P.bbOther = BB.others[lv6 - 1]; break;
    case "cheer": P.val = G.cheer.values[lv6 - 1]; break;
    case "cc": P.val = ENERGY.cookingChance.valuesPercent[lv6 - 1] / 100; break;
    case "pot":
      P.val = (minus ? PW.minus.values : PW.powerup.values)[lv7 - 1];
      if (minus) P.heal2 = PW.minus.heal[lv7 - 1];
      break;
    case "eS": P.val = SE.charge_S[lv7 - 1]; break;
    case "eM": P.val = SE.charge_M[lv7 - 1]; break;
    case "eSR": P.val = (SE.charge_S_random_min[lv7 - 1] + SE.charge_S_random_max[lv7 - 1]) / 2; break;
  }
  return P;
}

function prepCandidate(saved, set) {
  let pokemon = pokemonDB.find(p => p.name === saved.p);
  if (!pokemon) return null;
  ({ pokemon, saved } = PKS.resolvePokemon(pokemon, saved));   // ミュウ：選んだ食材・メインスキルに差し替える
  const m = modsFor(pokemon, set);
  // 追加で拾う食材（1回のお手伝いごと）
  const extraList = m.extra.slice();
  const extraTotal = extraList.reduce((a, x) => a + x[1], 0);
  // 基本性能（お手伝い時間・食材確率・スキル確率・食材スロット・最大所持数・きのみの数）は、食材シミュレーターと共通の計算
  const st = PKS.pokemonStats(pokemon, saved, {
    camp: campTicket, campSpeed: ENERGY.pot.ticketSpeedMult, campInv: ENERGY.pot.ticketInventoryMult,
    timeMult: m.timeMult, ingPlus: m.ingPlus, invPlus: m.invPlus, skillRateMult: m.skillRate, extraPerHelp: extraTotal
  });
  const level = saved.lv, cnt = st.cnt;
  const base0 = st.baseTime, fr = st.fr, skillRate = st.skillRate, bp = st.bp, helpsUntilFull = st.helpsUntilFull;
  const ingList = st.ingList.map(([n, c]) => [ING_BY_LANG[n], c]).filter(x => x[0] !== undefined);

  // スキル（コピー役以外は、レベル1〜7それぞれの効果を用意しておく）
  const PW = ENERGY.pot.skills;
  const Lraw = Math.min(7, Math.max(1, Math.round(Number(saved.sl)) || 6));
  const L = Math.max(1, Math.min(7, Lraw + m.lvPlus));
  const t = pokemon.skillType;
  const kind0 = detectSkillKind(pokemon);
  let skTab = null, P0;
  if (kind0 && kind0 !== "copy") {
    skTab = [null];
    for (let l = 1; l <= 7; l++) skTab.push(skillParams(pokemon, kind0, l, m));
    P0 = skTab[L];
  } else {
    P0 = { kind: kind0, val: 0, ingSel: null, heal2: 0, bbOwn: 0, bbOther: 0, bbGreat: 1, grp: null, approx: false, helps: 0, helpsL: 0, latiosName: null, extra: 0, firstIng: -1, great: 0, boostType: "", boostRow: null };
  }
  const { kind, val, ingSel, heal2, bbOwn, bbOther, bbGreat, grp, approx, helps, helpsL, latiosName, extra, firstIng, great, boostType, boostRow } = P0;
  const capNight = (pokemon.category === "スキル") ? 2 : 1;

  const bBase = berryBaseOf(pokemon.type);
  const perBerry = bBase > 0 ? berryEnergyEach(bBase, level, set.field, m.favMult) : 0;
  return {
    name: pokemon.name, label: saved.label, pokemon, level,
    base0, ownSpeed: cnt("おてスピM") * 0.14 + cnt("おてスピS") * 0.07, otebo: cnt("おてぼ") * 0.05,
    fr, bp, ingList, extraList, helpsUntilFull, skillRate, kind, val, heal2, bbOwn, bbOther, bbGreat, grp, approx, helps, helpsL, latiosName, extra, firstIng, great, boostType, boostRow, ingSel, skTab, capNight, perBerry,
    category: pokemon.category, skillType: t, sl: Lraw, slEff: L,
    dataMissing: pokemon.ingredientFindRate == null || pokemon.skillRate == null,
    plusMinus: PW.plusMinusGroup[LANG].includes(pokemon.name), isFav: m.isFav, isMain: m.isMain
  };
}

/* ---------- スキル効果の適用（直接の発動と、コピーの両方で使う）---------- */
// P=スキルの効果、trig=発動回数（コピーでは確率で按分済み）、i=発動したポケモン（コピーではコピー役）
function applySkill(P, trig, i, T, C, st, set, X) {
  const c = C[i];
  switch (P.kind) {
    case "charge": X.add[i] += trig * P.val; break;
    case "all": for (let r = 0; r < T.length; r++) X.add[T[r]] += trig * P.val; break;
    case "cheer": if (T.length > 1) for (let r = 0; r < T.length; r++) if (T[r] !== i) X.add[T[r]] += trig * P.val / (T.length - 1); break;
    case "gift":     // プレゼント（デリバード）：ランダムな食材N個（全食材に均等配分）
      for (let k = 0; k < KN; k++) X.supply[k] += trig * P.val / KN;
      break;
    case "plus":     // プラス：ランダムな食材＋（ほかのプラス/マイナス持ちがチームにいれば）自分のLv1食材を追加
      for (let k = 0; k < KN; k++) X.supply[k] += trig * P.val / KN;
      if (X.hasPM > 1 && P.firstIng >= 0) X.supply[P.firstIng] += trig * P.extra;
      break;
    case "assist":   // ビルドアップ（料理アシストS）：ランダムな食材＋料理の大成功率アップ
      for (let k = 0; k < KN; k++) X.supply[k] += trig * P.val / KN;
      if (st.meal >= 0) X.acc[st.meal] += trig * P.great;
      break;
    case "boost": {  // おてつだいブースト：チーム全員（自分を含む）のおてつだいを即完了。回数はチームの同タイプの異なる種類数で増える
      const seen = new Set();
      for (let r = 0; r < T.length; r++) { const o = C[T[r]]; if (o.pokemon.type === P.boostType) seen.add(o.name); }
      const nH = P.boostRow[Math.min(5, Math.max(1, seen.size)) - 1];
      for (let r = 0; r < T.length; r++) X.extraH[T[r]] += trig * nH;
      break;
    }
    case "helpSup":  // おてつだいサポートS：チームのランダムな1匹（自分を含む）のおてつだいをN回すぐに完了
      for (let r = 0; r < T.length; r++) X.extraH[T[r]] += trig * P.val / T.length;
      break;
    case "ingGet":   // 食材ゲットS：ランダムな食材N個。全食材に均等に配分する近似
      for (let k = 0; k < KN; k++) X.supply[k] += trig * P.val / KN;
      break;
    case "heal2": {  // いやしのはどう：ランダムな2匹（自分以外）のげんき回復＋おてつだい即完了
      const others = T.length - 1;
      if (others <= 0) break;
      const share = Math.min(2, others) / others;
      let hasLatios = false;
      for (let r = 0; r < T.length; r++) if (C[T[r]].name === P.latiosName) hasLatios = true;
      const nH = hasLatios ? P.helpsL : P.helps;
      for (let r = 0; r < T.length; r++) {
        const j = T[r];
        if (j === i) continue;
        X.add[j] += trig * P.val * share;
        X.extraH[j] += trig * nH * share;
      }
      break;
    }
    case "cc": if (st.meal >= 0) X.acc[st.meal] += trig * P.val; break;
    case "pot":
      if (st.meal >= 0) X.accPot[st.meal] += trig * P.val;
      if (P.heal2 > 0 && c.plusMinus && X.hasPM > 1 && T.length > 1)
        for (let r = 0; r < T.length; r++) if (T[r] !== i) X.add[T[r]] += trig * P.heal2 / (T.length - 1);
      break;
    case "bb": {   // きのみバースト：自分のきのみ＋チームの他のポケモンのきのみ（ミミッキュはbbGreat=大成功込みの期待倍率）
      let g = P.bbOwn * c.perBerry;
      for (let r = 0; r < T.length; r++) if (T[r] !== i) g += P.bbOther * C[T[r]].perBerry;
      X.berryE += trig * P.bbGreat * g;
      break;
    }
    case "bbGroup": {   // りゅうせいぐん（ラティオス）・みかづきのいのり（クレセリア）
      const G2 = P.grp, seen = new Set();
      let hasLatias = false;
      for (let r = 0; r < T.length; r++) {
        const o = C[T[r]];
        if (o.pokemon.type === G2.type) seen.add(o.name);
        if (G2.latiasName && o.name === G2.latiasName) hasLatias = true;
      }
      const nTypes = Math.min(5, Math.max(1, seen.size));
      let g = (G2.own[nTypes - 1] + (hasLatias ? G2.latias : 0)) * c.perBerry;
      for (let r = 0; r < T.length; r++) if (T[r] !== i) g += G2.others[nTypes - 1] * C[T[r]].perBerry;
      X.berryE += trig * g;
      if (P.val > 0) for (let r = 0; r < T.length; r++) X.add[T[r]] += trig * P.val;   // クレセリアのげんき回復（全員）
      break;
    }
    case "eS": case "eM": case "eSR": X.skillE += trig * P.val * (1 + set.field); break;
    case "ingsel": for (let z = 0; z < P.ingSel.length; z++) X.supply[P.ingSel[z][0]] += trig * P.ingSel[z][1]; break;
  }
}

/* ---------- 1週間のシミュレーション ---------- */
function simulate(sched, C, set, track) {
  const n = C.length;
  const e = new Float64Array(n).fill(set.e0);
  const acc = new Float64Array(21), accPot = new Float64Array(21);
  const supply = new Float64Array(KN);
  const onHours = new Float64Array(n), eSum = new Float64Array(n), helpsTot = new Float64Array(n);
  const nightHelps = new Float64Array(n), nightTrig = new Float64Array(n);
  const add = new Float64Array(n);
  let berryE = set.carryBoostE || 0;   // 三犬おてつだいブーストの持ち越し（月曜に加算）
  const extraH = new Float64Array(n);
  const by = track ? Array.from({ length: n }, () => new Float64Array(KN)) : null;   // 個体ごとの食材獲得量（結果の集計表用）
  const snap = track ? new Float64Array(KN) : null;
  const stepSnap = new Float64Array(KN), supBy = new Float64Array(22 * KN);   // 食事ごとに、その食事の前に集まった食材
  const X = { berryE: 0, skillE: 0, add, acc, accPot, supply, hasPM: 0, extraH };
  acc[0] += set.carryCC || 0;                      // 月曜朝の大成功率アップの持ち越し
  const dayE = new Float64Array(7); let lastD = 0, lastE = 0;   // 曜日ごとのきのみ・スキルのエナジー
  for (const st of STEP_LIST) {
    stepSnap.set(supply);
    { const cur = berryE + X.berryE + X.skillE; dayE[lastD] += cur - lastE; lastE = cur; lastD = st.d; }
    const T = sched[st.d * 3 + st.bi];
    if (st.first) {
      if (st.bi === 0 && st.d > 0) {
        const prev = sched[(st.d - 1) * 3 + 2];
        for (let q = 0; q < prev.length; q++) if (e[prev[q]] < 100) e[prev[q]] = 100;
      }
      if (st.sleep) { nightHelps.fill(0); nightTrig.fill(0); }
    }
    let tb = 0, hasPM = 0;
    for (let q = 0; q < T.length; q++) { tb += C[T[q]].otebo; if (C[T[q]].plusMinus) hasPM++; }
    X.hasPM = hasPM;
    for (let q = 0; q < T.length; q++) add[T[q]] = 0;
    if (st.cookK >= 0 && set.cookHeal > 0) for (let q = 0; q < T.length; q++) add[T[q]] += set.cookHeal;
    for (let q = 0; q < T.length; q++) {
      const i = T[q], c = C[i];
      if (track) snap.set(supply);
      const bonus = Math.min(c.ownSpeed + tb, 0.35);
      const interval = c.base0 * (1 - bonus) * genkiMult(e[i]);
      const helps = st.dt * 3600 / interval;
      helpsTot[i] += helps; onHours[i] += st.dt; eSum[i] += e[i] * st.dt;
      let ingHelps = helps;
      if (!sleepTap && st.sleep && c.helpsUntilFull < Infinity) {
        ingHelps = Math.max(0, Math.min(helps, c.helpsUntilFull - nightHelps[i]));
        nightHelps[i] += helps;
      }
      berryE += (ingHelps * (1 - c.fr) * c.bp + (helps - ingHelps) * c.bp) * c.perBerry;
      if (ingHelps > 0) {
        const f = ingHelps * c.fr;
        for (let z = 0; z < c.ingList.length; z++) supply[c.ingList[z][0]] += f * c.ingList[z][1];
        for (let z = 0; z < c.extraList.length; z++) supply[c.extraList[z][0]] += ingHelps * c.extraList[z][1];
      }
      if (c.kind) {
        let trig = ingHelps * c.skillRate;   // 睡眠中にタップなしで所持数が満タンになった後は、スキルも発動しない（食材シミュレーターと同じ扱い）
        if (!sleepTap && st.sleep) {
          const room = Math.max(0, c.capNight - nightTrig[i]);
          trig = Math.min(trig, room); nightTrig[i] += trig;
        }
        if (c.kind === "copy") {
          // バリヤード・メタモン：チームの他のポケモンからランダムに1体のスキルをコピー（期待値）。
          // 効果はコピー役自身のスキルレベルで計算。計算に含まれないスキルやコピー系の仲間は効果なし
          if (T.length > 1) {
            const w = trig / (T.length - 1);
            for (let r = 0; r < T.length; r++) {
              const j = T[r];
              if (j === i) continue;
              const tab = C[j].skTab;
              if (tab) applySkill(tab[c.slEff], w, i, T, C, st, set, X);
            }
          }
        } else applySkill(c, trig, i, T, C, st, set, X);
      }
      if (track && st.meal >= 0) for (let k = 0; k < KN; k++) by[i][k] += supply[k] - snap[k];
    }
    // いやしのはどうで即完了したおてつだい（きのみ・食材のみ。そこでのスキル発動は数えない）
    for (let q = 0; q < T.length; q++) {
      const i = T[q], x = extraH[i];
      if (x <= 0) continue;
      const c = C[i];
      if (track) snap.set(supply);
      berryE += x * (1 - c.fr) * c.bp * c.perBerry;
      const f = x * c.fr;
      for (let z = 0; z < c.ingList.length; z++) supply[c.ingList[z][0]] += f * c.ingList[z][1];
      for (let z = 0; z < c.extraList.length; z++) supply[c.extraList[z][0]] += x * c.extraList[z][1];
      extraH[i] = 0;
      if (track && st.meal >= 0) for (let k = 0; k < KN; k++) by[i][k] += supply[k] - snap[k];
    }
    for (let q = 0; q < T.length; q++) {
      const i = T[q];
      e[i] = Math.min(150, Math.max(0, e[i] - 6 * st.dt + add[i]));
    }
    // 最後の食事（日曜の夜）のあとに集めた食材は、料理に使えないので数えない
    if (st.meal < 0) { for (let k = 0; k < KN; k++) supply[k] = stepSnap[k]; }
    else { const o = st.meal * KN; for (let k = 0; k < KN; k++) supBy[o + k] += supply[k] - stepSnap[k]; }
  }
  dayE[lastD] += berryE + X.berryE + X.skillE - lastE;
  return { dayE, berryE: berryE + X.berryE, skillE: X.skillE, supply, acc, accPot, onHours, eSum, helpsTot, by, supBy };
}

/* ---------- 料理チャンス＋大成功（21食）---------- */
// 返り値: mu=期待倍率, p=大成功の期待確率
function expectedGreatSuccess(acc) {
  const G = ENERGY.greatSuccess, cap = ENERGY.cookingChance.capPercent / 100, step = 0.005;
  const S = Math.round(cap / step) + 1;
  let P = new Float64Array(S); P[0] = 1;
  const mu = new Float64Array(21), pe = new Float64Array(21);
  for (let m = 0; m < 21; m++) {
    const sunday = Math.floor(m / 3) === 6;
    const shift = acc[m] / step;
    if (shift > 1e-12) {
      const Q = new Float64Array(S), lo = Math.floor(shift), fr = shift - lo;
      for (let s = 0; s < S; s++) {
        if (P[s] === 0) continue;
        Q[Math.min(S - 1, s + lo)] += P[s] * (1 - fr);
        Q[Math.min(S - 1, s + lo + 1)] += P[s] * fr;
      }
      P = Q;
    }
    const p0 = sunday ? G.sundayRate : G.baseRate, mult = sunday ? G.sundayMultiplier : G.multiplier;
    const R = new Float64Array(S);
    let ev = 0, succ = 0;
    for (let s = 0; s < S; s++) {
      if (P[s] === 0) continue;
      const p = Math.min(1, p0 + s * step);
      ev += P[s] * (1 + p * (mult - 1)); succ += P[s] * p; R[s] = P[s] * (1 - p);
    }
    R[0] += succ; mu[m] = ev; pe[m] = succ; P = R;
  }
  return { mu, p: pe };
}

// 各食事のなべ容量 = Round[ ((基本容量 × 日曜2倍) + 料理パワーアップ) × キャンプチケット1.5倍 ]
function mealCapacities(accPot, set) {
  const P = ENERGY.pot;
  const base = (set.pot + set.potAdd) * set.potMult;
  const tk = campTicket ? P.ticketMult : 1;
  const caps = new Float64Array(21);
  for (let m = 0; m < 21; m++) {
    const sun = Math.floor(m / 3) === 6;
    caps[m] = Math.round((base * (sun ? P.weekendMult : 1) + accPot[m] + (m === 0 ? (set.carryPot || 0) : 0)) * tk);   // 鍋拡張の持ち越しは月曜1食目だけ
  }
  return caps;
}

/* ---------- 単体の線形計画法（二段階シンプレックス法）---------- */
function lpMaximize(A, b, c) {
  const EPS = 1e-9;
  const m = b.length, n = c.length;
  const D = Array.from({length: m + 2}, () => new Float64Array(n + 2));
  const B = new Array(m), N = new Array(n + 1);
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) D[i][j] = A[i][j];
  for (let i = 0; i < m; i++) { B[i] = n + i; D[i][n] = -1; D[i][n + 1] = b[i]; }
  for (let j = 0; j < n; j++) { N[j] = j; D[m][j] = -c[j]; }
  N[n] = -1; D[m + 1][n] = 1;
  function pivot(r, s) {
    const inv = 1 / D[r][s];
    for (let i = 0; i < m + 2; i++) if (i !== r) {
      const f = D[i][s] * inv;
      if (f !== 0) for (let j = 0; j < n + 2; j++) if (j !== s) D[i][j] -= D[r][j] * f;
    }
    for (let j = 0; j < n + 2; j++) if (j !== s) D[r][j] *= inv;
    for (let i = 0; i < m + 2; i++) if (i !== r) D[i][s] *= -inv;
    D[r][s] = inv;
    const t = B[r]; B[r] = N[s]; N[s] = t;
  }
  function simplex(phase) {
    const x = phase === 1 ? m + 1 : m;
    for (let iter = 0; iter < 20000; iter++) {
      let s = -1;
      for (let j = 0; j <= n; j++) {
        if (phase === 2 && N[j] === -1) continue;
        if (s === -1 || D[x][j] < D[x][s] || (D[x][j] === D[x][s] && N[j] < N[s])) s = j;
      }
      if (s === -1 || D[x][s] > -EPS) return true;
      let r = -1;
      for (let i = 0; i < m; i++) {
        if (D[i][s] < EPS) continue;
        if (r === -1) { r = i; continue; }
        const q = D[i][n + 1] / D[i][s], p = D[r][n + 1] / D[r][s];
        if (q < p || (q === p && B[i] < B[r])) r = i;
      }
      if (r === -1) return false;
      pivot(r, s);
    }
    return false;
  }
  let r = 0;
  for (let i = 1; i < m; i++) if (D[i][n + 1] < D[r][n + 1]) r = i;
  if (m > 0 && D[r][n + 1] < -EPS) {
    pivot(r, n);
    if (!simplex(1) || D[m + 1][n + 1] < -EPS) return { status: "infeasible" };
    for (let i = 0; i < m; i++) if (B[i] === -1) {
      let s = -1;
      for (let j = 0; j <= n; j++) if (s === -1 || D[i][j] < D[i][s] || (D[i][j] === D[i][s] && N[j] < N[s])) s = j;
      pivot(i, s);
    }
  }
  if (!simplex(2)) return { status: "unbounded" };
  const x = new Array(n).fill(0);
  for (let i = 0; i < m; i++) if (B[i] < n) x[B[i]] = D[i][n + 1];
  return { status: "optimal", value: D[m][n + 1], x };
}

/* ---------- 食事のグループ分け ---------- */
// 月〜土の18食は大成功率の低い順に6食ずつ3グループ、日曜の3食は別グループ（なべ容量2倍・大成功3倍）
function buildMealClasses(gs, caps) {
  const avg = (arr, idx) => idx.reduce((a, i) => a + arr[i], 0) / idx.length;
  const weekday = []; for (let m = 0; m < 18; m++) weekday.push(m);
  weekday.sort((a, b) => gs.mu[a] - gs.mu[b]);
  const groups = [weekday.slice(0, 6), weekday.slice(6, 12), weekday.slice(12, 18), [18, 19, 20]];
  return groups.map(g => ({ meals: g, n: g.length, mu: avg(gs.mu, g), p: avg(gs.p, g), cap: Math.floor(avg(caps, g) + 1e-9), sunday: g[0] >= 18 }));
}

/* ---------- 料理の選択（21食をエナジー最大に）---------- */
function solveDishes(supply, classes, set, R) {
  const Cn = classes.length, SC = 1000;
  const lvOf = r => {   // レシピごとのレベルボーナス（個別設定がなければ一律のレベル）
    const lv = clampLv(set.recipeLvMap && set.recipeLvMap[r.jp] != null ? set.recipeLvMap[r.jp] : set.recipeLv);
    return ENERGY.recipeLevelBonusPercent[lv - 1] / 100;
  };
  const boostK = new Float64Array(KN).fill(1);      // イベント：特定食材のエナジー倍率
  for (const b of (set.ingBoost || [])) { const bi = ING_BY_LANG[b.ing]; if (bi !== undefined) boostK[bi] *= b.m; }
  const Edish = R.map(r => {
    let bm = 1; for (let k = 0; k < KN; k++) if (r.need[k] > 0 && boostK[k] !== 1) bm *= boostK[k];
    return (r.lv0 + Math.round(r.lv0 * lvOf(r))) * bm;     // その食材を含む料理は、料理のエナジーに倍率
  });
  const xv = [];   // なべ容量に収まるレシピだけが、そのグループで作れる
  for (let c = 0; c < Cn; c++) for (let j = 0; j < R.length; j++) if (R[j].count <= classes[c].cap) xv.push([j, c]);
  const nx = xv.length, nu = KN * Cn, nv = nx + nu + KN;
  const mulC = classes.map(k => (1 + set.field) * set.dishMul * k.mu);
  const cc = new Array(nv).fill(0);
  for (let q = 0; q < nx; q++) cc[q] = Edish[xv[q][0]] * mulC[xv[q][1]] / SC;
  for (let k = 0; k < KN; k++) for (let c = 0; c < Cn; c++) cc[nx + k * Cn + c] = ING_BASE[k] * boostK[k] * mulC[c] / SC;
  const A = [], b = [];
  const row = () => new Array(nv).fill(0);
  for (let c = 0; c < Cn; c++) { const r = row(); for (let q = 0; q < nx; q++) if (xv[q][1] === c) r[q] = 1; A.push(r); b.push(classes[c].n); }
  for (let k = 0; k < KN; k++) {
    const r = row();
    for (let q = 0; q < nx; q++) r[q] = R[xv[q][0]].need[k];
    for (let c = 0; c < Cn; c++) r[nx + k * Cn + c] = 1;
    r[nx + nu + k] = -1;
    A.push(r); b.push(supply[k]);
  }
  for (let c = 0; c < Cn; c++) {      // 追加食材は、なべの余り枠まで
    const r = row();
    for (let k = 0; k < KN; k++) r[nx + k * Cn + c] = 1;
    for (let q = 0; q < nx; q++) if (xv[q][1] === c) r[q] = -(classes[c].cap - R[xv[q][0]].count);
    A.push(r); b.push(0);
  }
  { const r = row(); for (let k = 0; k < KN; k++) r[nx + nu + k] = 1; A.push(r); b.push(set.stockN); }
  if (set.stockMode === "recipe") {   // 備蓄は、作る料理のレシピで実際に使う食材だけ（量も、その料理で使う分まで）。すきま食材には使えない
    for (let k = 0; k < KN; k++) {
      const r = row();
      for (let q = 0; q < nx; q++) r[q] = -R[xv[q][0]].need[k];
      r[nx + nu + k] = 1;
      A.push(r); b.push(0);
    }
  }
  const res = lpMaximize(A, b, cc);
  if (res.status !== "optimal") return { value: 0, status: res.status, classes };
  const x = res.x;
  let recipeVal = 0, extraVal = 0;
  const xs = [];
  for (let q = 0; q < nx; q++) { const [j, c] = xv[q]; if (x[q] > 1e-9) { xs.push({ j, c, v: x[q] }); recipeVal += x[q] * Edish[j] * mulC[c]; } }
  const extra = new Array(KN).fill(0), stock = new Array(KN).fill(0);
  for (let k = 0; k < KN; k++) {
    for (let c = 0; c < Cn; c++) { extra[k] += x[nx + k * Cn + c]; extraVal += x[nx + k * Cn + c] * ING_BASE[k] * boostK[k] * mulC[c]; }
    stock[k] = x[nx + nu + k];
  }
  return { value: res.value * SC, status: "optimal", xs, extra, stock, classes, recipeVal, extraVal, R, Edish };
}

/* ---------- 料理の整数化（集める食材＋備蓄 ≧ 使用必須 を必ず成り立たせる）---------- */
// 料理を固定して、すきま食材と備蓄だけを解き直す
function solveExtrasFixed(counts, supply, classes, set, R, boostK) {
  const Cn = classes.length, SC = 1000;
  const need = new Float64Array(KN), slots = new Array(Cn).fill(0);
  for (let c = 0; c < Cn; c++) for (const [j, n] of counts[c]) {
    for (let k = 0; k < KN; k++) need[k] += n * R[j].need[k];
    slots[c] += n * (classes[c].cap - R[j].count);
  }
  const mulC = classes.map(k => (1 + set.field) * set.dishMul * k.mu);
  const nu = KN * Cn, nv = nu + KN;
  const A = [], b = [], row = () => new Array(nv).fill(0);
  for (let c = 0; c < Cn; c++) { const r = row(); for (let k = 0; k < KN; k++) r[k * Cn + c] = 1; A.push(r); b.push(slots[c]); }
  for (let k = 0; k < KN; k++) {
    const r = row(); for (let c = 0; c < Cn; c++) r[k * Cn + c] = 1; r[nu + k] = -1;
    A.push(r); b.push(supply[k] - need[k]);
  }
  { const r = row(); for (let k = 0; k < KN; k++) r[nu + k] = 1; A.push(r); b.push(set.stockN); }
  if (set.stockMode === "recipe") for (let k = 0; k < KN; k++) { const r = row(); r[nu + k] = 1; A.push(r); b.push(need[k]); }
  const cc = new Array(nv).fill(0);
  for (let k = 0; k < KN; k++) for (let c = 0; c < Cn; c++) cc[k * Cn + c] = ING_BASE[k] * boostK[k] * mulC[c] / SC;
  return { res: lpMaximize(A, b, cc), mulC, nu, SC };
}

// 食材が足りないとき、「失うエナジー÷減る不足数」が最小になる料理の差し替えを選ぶ
function pickSwap(counts, supply, classes, R, Edish, mulC) {
  const Cn = counts.length, need = new Float64Array(KN);
  for (let c = 0; c < Cn; c++) for (const [j, n] of counts[c]) for (let k = 0; k < KN; k++) need[k] += n * R[j].need[k];
  let T0 = 0; for (let k = 0; k < KN; k++) T0 += Math.max(0, need[k] - supply[k]);
  let best = null;
  for (let c = 0; c < Cn; c++) for (const j of counts[c].keys()) {
    for (let j2 = 0; j2 < R.length; j2++) {
      if (j2 === j || R[j2].count > classes[c].cap) continue;
      let T1 = 0;
      for (let k = 0; k < KN; k++) T1 += Math.max(0, need[k] - R[j].need[k] + R[j2].need[k] - supply[k]);
      const red = T0 - T1;
      if (red <= 1e-9) continue;
      const score = (Edish[j] - Edish[j2]) * mulC[c] / red;
      if (!best || score < best.score) best = { c, from: j, to: j2, score };
    }
  }
  return best;
}

function finalizeDishes(dish, supply, set) {
  if (dish.status !== "optimal") return dish;
  const { classes, R, Edish, xs } = dish, Cn = classes.length;
  const boostK = new Float64Array(KN).fill(1);
  for (const b of (set.ingBoost || [])) { const bi = ING_BY_LANG[b.ing]; if (bi !== undefined) boostK[bi] *= b.m; }
  const counts = classes.map(() => new Map());
  for (let c = 0; c < Cn; c++) {   // ① 整数に丸める
    const list = xs.filter(x => x.c === c), ints = roundToSum(list.map(x => x.v));
    list.forEach((x, q) => { if (ints[q] > 0) counts[c].set(x.j, (counts[c].get(x.j) || 0) + ints[q]); });
  }
  let fx = solveExtrasFixed(counts, supply, classes, set, R, boostK);
  for (let it = 0; it < 100 && fx.res.status !== "optimal"; it++) {   // ③ 足りなければ、料理を差し替える
    const sw = pickSwap(counts, supply, classes, R, Edish, fx.mulC);
    if (!sw) break;
    const m = counts[sw.c], n = m.get(sw.from);
    if (n <= 1) m.delete(sw.from); else m.set(sw.from, n - 1);
    m.set(sw.to, (m.get(sw.to) || 0) + 1);
    fx = solveExtrasFixed(counts, supply, classes, set, R, boostK);
  }
  if (fx.res.status !== "optimal") return Object.assign({}, dish, { integer: false });
  const x = fx.res.x, mulC = fx.mulC;
  const extra = new Array(KN).fill(0), stock = new Array(KN).fill(0);
  let extraVal = 0, recipeVal = 0;
  for (let k = 0; k < KN; k++) {
    for (let c = 0; c < Cn; c++) { const v = x[k * Cn + c]; extra[k] += v; extraVal += v * ING_BASE[k] * boostK[k] * mulC[c]; }
    stock[k] = x[fx.nu + k];
  }
  const xs2 = [];
  for (let c = 0; c < Cn; c++) for (const [j, n] of counts[c]) { xs2.push({ j, c, v: n }); recipeVal += n * Edish[j] * mulC[c]; }
  return Object.assign({}, dish, { xs: xs2, extra, stock, recipeVal, extraVal, value: recipeVal + extraVal, integer: true });
}

// どの食事に、どの料理を作るか：大成功の期待値が高い食事に、エナジーの高い料理を回す
function assignMeals(dish, gs) {
  const meals = new Array(21).fill(null);
  dish.classes.forEach((k, c) => {
    const slots = k.meals.slice().sort((a, b) => (gs.mu[b] - gs.mu[a]) || (a - b));
    const list = [];
    dish.xs.filter(x => x.c === c).sort((a, b) => dish.Edish[b.j] - dish.Edish[a.j])
      .forEach(x => { for (let q = 0; q < Math.round(x.v); q++) list.push(x.j); });
    slots.forEach((m, i) => { meals[m] = i < list.length ? list[i] : null; });
  });
  return meals;
}

/* ---------- 食材が集まる時間を考えた献立（その食事の時点までに集まった食材＋備蓄だけで作る）---------- */
// 食事は1日3回（起床後1・7・13時間）。月曜の朝から数えて、食事 m = 0〜20。
// 各食事の前に集まった食材（simulate の supBy）を足していき、「ここまでに使った食材 ≦ 備蓄＋ここまでに集まった食材」を全食事で守る
function recipeEnergy(R, set) {
  const lvOf = r => {
    const lv = clampLv(set.recipeLvMap && set.recipeLvMap[r.jp] != null ? set.recipeLvMap[r.jp] : set.recipeLv);
    return ENERGY.recipeLevelBonusPercent[lv - 1] / 100;
  };
  const boostK = new Float64Array(KN).fill(1);
  for (const b of (set.ingBoost || [])) { const bi = ING_BY_LANG[b.ing]; if (bi !== undefined) boostK[bi] *= b.m; }
  const Edish = R.map(r => {
    let bm = 1; for (let k = 0; k < KN; k++) if (r.need[k] > 0 && boostK[k] !== 1) bm *= boostK[k];
    return (r.lv0 + Math.round(r.lv0 * lvOf(r))) * bm;
  });
  return { Edish, boostK };
}

function buildTimeline(sim, gs, caps, set, R) {
  const { Edish, boostK } = recipeEnergy(R, set);
  const mul = new Float64Array(21), cap = new Float64Array(21), cumSup = new Float64Array(21 * KN);
  let maxMul = 0;
  for (let m = 0; m < 21; m++) {
    mul[m] = (1 + set.field) * set.dishMul * gs.mu[m]; cap[m] = caps[m]; if (mul[m] > maxMul) maxMul = mul[m];
    for (let k = 0; k < KN; k++) cumSup[m * KN + k] = (m ? cumSup[(m - 1) * KN + k] : 0) + sim.supBy[m * KN + k] + (m === 0 && set.stockVec ? set.stockVec[k] : 0);
  }
  const unit = new Float64Array(KN);
  for (let k = 0; k < KN; k++) unit[k] = ING_BASE[k] * boostK[k];
  const order = Array.from({ length: KN }, (_, k) => k).sort((a, b) => unit[b] - unit[a]);
  const mulOrder = Array.from({ length: 21 }, (_, m) => m).sort((a, b) => mul[b] - mul[a]);
  const cand = [];
  for (let m = 0; m < 21; m++) {
    const l = [-1];
    for (let j = 0; j < R.length; j++) if (R[j].count <= cap[m]) l.push(j);
    cand.push(l);
  }
  return { R, Edish, boostK, mul, cap, cumSup, unit, order, mulOrder, cand, stockN: set.stockN, stockMode: set.stockMode, pen: 1500 * Math.max(1, maxMul) };
}

// P[m] = 食事mで作る料理（-1=作らない）。返り値 S = 必要な備蓄の数（これが備蓄の総数以下なら、時間的に矛盾のない献立）
function tlEval(P, T, detail) {
  const cum = new Float64Array(KN), def = new Float64Array(KN), needCum = new Float64Array(21 * KN);
  let energy = 0;
  for (let m = 0; m < 21; m++) {
    const j = P[m], o = m * KN;
    if (j >= 0) { const nd = T.R[j].need; for (let k = 0; k < KN; k++) cum[k] += nd[k]; energy += T.Edish[j] * T.mul[m]; }
    for (let k = 0; k < KN; k++) { needCum[o + k] = cum[k]; const d = cum[k] - T.cumSup[o + k]; if (d > def[k]) def[k] = d; }
  }
  let S = 0; for (let k = 0; k < KN; k++) S += def[k];
  if (S > T.stockN + 1e-7) return { total: energy, energy, extraVal: 0, S };
  // 余った食材は、なべの余り枠に「すきま食材」として入れる（あとの食事の材料を食べてしまわない範囲で）
  const free = new Float64Array(21 * KN);
  for (let k = 0; k < KN; k++) {
    let mn = Infinity;
    for (let m = 20; m >= 0; m--) { const a = def[k] + T.cumSup[m * KN + k] - needCum[m * KN + k]; if (a < mn) mn = a; free[m * KN + k] = mn; }
  }
  const used = new Float64Array(KN), slotsLeft = new Float64Array(21);
  const ex = detail ? new Float64Array(21 * KN) : null;
  let extraVal = 0;
  for (let m = 0; m < 21; m++) {
    const j = P[m]; let slots = j >= 0 ? T.cap[m] - T.R[j].count : 0;
    if (slots > 0) for (const k of T.order) {
      if (slots <= 1e-9) break;
      const f = free[m * KN + k] - used[k];
      if (f <= 1e-9) continue;
      const t = Math.min(slots, f);
      used[k] += t; slots -= t; extraVal += t * T.unit[k] * T.mul[m];
      if (ex) ex[m * KN + k] += t;
    }
    slotsLeft[m] = Math.max(0, slots);
  }
  const stockVec = detail ? Array.from(def) : null;
  let spare = T.stockN - S;   // 使い道のない備蓄の枠は、すきま食材に回す
  if (spare > 1e-9) {
    for (const k of T.order) {
      let capk = T.stockMode === "recipe" ? Math.max(0, cum[k] - def[k]) : Infinity;
      for (const m of T.mulOrder) {
        if (spare <= 1e-9 || capk <= 1e-9) break;
        if (slotsLeft[m] <= 1e-9) continue;
        const t = Math.min(spare, capk, slotsLeft[m]);
        spare -= t; capk -= t; slotsLeft[m] -= t; extraVal += t * T.unit[k] * T.mul[m];
        if (detail) { ex[m * KN + k] += t; stockVec[k] += t; }
      }
      if (spare <= 1e-9) break;
    }
  }
  const out = { total: energy + extraVal, energy, extraVal, S };
  if (detail) {
    out.ex = ex; out.stockVec = stockVec; out.needTot = cum;
    out.mealE = Array.from({ length: 21 }, (_, m) => {   // 食事ごとのエナジー（レシピ＋すきま食材）
      let e = P[m] >= 0 ? T.Edish[P[m]] * T.mul[m] : 0;
      for (let k = 0; k < KN; k++) e += ex[m * KN + k] * T.unit[k] * T.mul[m];
      return e;
    });
  }
  return out;
}

function planTimeline(T, P0, iters) {
  const PEN = 1e7;
  const objHard = P => { const r = tlEval(P, T); return r.total - PEN * Math.max(0, r.S - T.stockN - 1e-7); };
  const capOk = (j, m) => j < 0 || T.R[j].count <= T.cap[m];
  const climb = (P, f) => {   // 1食だけ変える・2食を入れ替える、のうち一番よくなる変更を、よくならなくなるまで繰り返す
    let cur = f(P);
    for (let pass = 0; pass < 80; pass++) {
      let bestV = cur, mv = null;
      for (let m = 0; m < 21; m++) {
        const old = P[m];
        for (const j of T.cand[m]) {
          if (j === old) continue;
          P[m] = j; const v = f(P);
          if (v > bestV + 1e-6) { bestV = v; mv = { m, j }; }
        }
        P[m] = old;
      }
      for (let a = 0; a < 21; a++) for (let b = a + 1; b < 21; b++) {
        const ja = P[a], jb = P[b];
        if (ja === jb || !capOk(jb, a) || !capOk(ja, b)) continue;
        P[a] = jb; P[b] = ja; const v = f(P); P[a] = ja; P[b] = jb;
        if (v > bestV + 1e-6) { bestV = v; mv = { a, b }; }
      }
      if (!mv) break;
      if (mv.a !== undefined) { const x = P[mv.a]; P[mv.a] = P[mv.b]; P[mv.b] = x; } else P[mv.m] = mv.j;
      cur = bestV;
    }
    return cur;
  };
  let P = P0.slice();
  climb(P, objHard);                       // まず、時間的に矛盾のない献立にする
  let bestP = P.slice(), bestV = objHard(P);
  const rnd = makeRng(20261128);
  let cur = P.slice(), curV = bestV;
  const scale = Math.max(1, bestV);
  for (let it = 0; it < iters; it++) {     // 焼きなまし：食材の足りなさを軽い罰にして、よい献立を探す
    const temp = scale * 0.01 * Math.pow(0.01, it / iters);
    const cand = cur.slice();
    if (rnd() < 0.7) { const m = Math.floor(rnd() * 21), l = T.cand[m]; cand[m] = l[Math.floor(rnd() * l.length)]; }
    else {
      const a = Math.floor(rnd() * 21), b = Math.floor(rnd() * 21);
      if (a === b || cand[a] === cand[b] || !capOk(cand[b], a) || !capOk(cand[a], b)) continue;
      const x = cand[a]; cand[a] = cand[b]; cand[b] = x;
    }
    const r = tlEval(cand, T);
    const v = r.total - T.pen * Math.max(0, r.S - T.stockN - 1e-7);
    if (v >= curV || rnd() < Math.exp((v - curV) / temp)) {
      cur = cand; curV = v;
      if (r.S <= T.stockN + 1e-7 && v > bestV) { bestV = v; bestP = cand.slice(); }
    }
  }
  climb(bestP, objHard);
  return bestP;
}

function timelinePlan(sched, C, set, R, ev0, iters) {
  const sim = simulate(sched, C, set, true);
  const gs = ev0.gs, caps = ev0.caps;
  const T = buildTimeline(sim, gs, caps, set, R);
  const P0 = new Array(21).fill(-1);
  const fin = finalizeDishes(ev0.dish, withStock(ev0.sim.supply, set), set);   // 出発点：時間を考えない最適解
  if (fin.status === "optimal" && fin.integer) {
    const mi = assignMeals(fin, gs);
    for (let m = 0; m < 21; m++) if (mi[m] != null && R[mi[m]].count <= caps[m]) P0[m] = mi[m];
  }
  let P = planTimeline(T, P0, iters);
  let det = tlEval(P, T, true);
  if (!det.ex) { P = new Array(21).fill(-1); det = tlEval(P, T, true); }
  const extra = new Array(KN).fill(0);
  for (let m = 0; m < 21; m++) for (let k = 0; k < KN; k++) extra[k] += det.ex[m * KN + k];
  const dish = { status: "optimal", integer: true, timeline: true, P, R, Edish: T.Edish, gs, caps, extra, stock: set.stockVec ? set.stockVec.slice() : det.stockVec, mealE: det.mealE,
                 recipeVal: det.energy, extraVal: det.extraVal, value: det.total };
  return { sim, dish };
}

function evaluatePlan(sched, C, set, R) {
  const sim = simulate(sched, C, set);
  const gs = expectedGreatSuccess(sim.acc);
  const caps = mealCapacities(sim.accPot, set);
  const classes = buildMealClasses(gs, caps);
  const dish = solveDishes(withStock(sim.supply, set), classes, set, R);
  return { total: sim.berryE + sim.skillE + dish.value, sim, gs, caps, dish };
}

/* ---------- 編成の探索（焼きなまし法）---------- */
function makeRng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function proposeMove(sched, n, size, rnd, weekOnly) {
  const s2 = sched.map(a => a.slice());
  const mode = weekOnly ? 2 : (rnd() < 0.55 ? 0 : rnd() < 0.55 ? 1 : 2);
  if (mode === 0) {
    const b = Math.floor(rnd() * 21), pos = Math.floor(rnd() * size);
    const pool = []; for (let i = 0; i < n; i++) if (!s2[b].includes(i)) pool.push(i);
    if (!pool.length) return null;
    s2[b][pos] = pool[Math.floor(rnd() * pool.length)];
    return s2;
  }
  const blocks = [];
  if (mode === 1) { const d = Math.floor(rnd() * 7); blocks.push(3 * d, 3 * d + 1, 3 * d + 2); }
  else for (let b = 0; b < 21; b++) blocks.push(b);
  const ref = s2[blocks[Math.floor(rnd() * blocks.length)]];
  const X = ref[Math.floor(rnd() * size)];
  const Y = Math.floor(rnd() * n);
  if (Y === X) return null;
  let changed = false;
  for (const b of blocks) {
    const ix = s2[b].indexOf(X);
    if (ix >= 0 && !s2[b].includes(Y)) { s2[b][ix] = Y; changed = true; }
  }
  return changed ? s2 : null;
}

// 入れ替えの多さにごく小さなペナルティを付ける（効果が小さい入れ替えを避け、提案を見やすくする）
function changeCount(sched) {
  let c = 0;
  for (let b = 1; b < sched.length; b++) {
    const prev = sched[b - 1], cur = sched[b];
    for (let q = 0; q < cur.length; q++) if (!prev.includes(cur[q])) c++;
  }
  return c;
}
const SWAP_PENALTY = 0.0003;   // 入れ替え1回あたり、合計エナジーの0.03%

function createSearch(C, set, R, opts) {
  const n = C.length, size = Math.max(1, Math.min(set.teamSize || TEAM_SIZE, n)), rnd = makeRng(opts.seed || 20261110);
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const init = opts.init ? opts.init.slice() : idx.slice(0, size);
  let cur = Array.from({ length: 21 }, () => init.slice());
  let curEv = evaluatePlan(cur, C, set, R);
  const score = (ev, sc) => ev.total * (1 - SWAP_PENALTY * changeCount(sc));
  const search = { phase: 1, iter: 0, cur, curEv, best: cur, bestEv: curEv, baseline: null, baselineSched: null, done: false,
                   p1: opts.phase1Iters, p2: opts.phase2Iters, evals: 1, curScore: score(curEv, cur), bestScore: score(curEv, cur) };
  search.step = function (count) {
    for (let k = 0; k < count && !this.done; k++) {
      const total = this.phase === 1 ? this.p1 : this.p2;
      const prog = this.iter / Math.max(1, total);
      const T = Math.max(1e-9, this.curEv.total * (0.02 * Math.pow(0.02, prog)));
      const cand = proposeMove(this.cur, n, size, rnd, this.phase === 1);
      this.iter++;
      if (cand) {
        const ev = evaluatePlan(cand, C, set, R); this.evals++;
        const sc = score(ev, cand);
        const dlt = sc - this.curScore;
        if (dlt >= 0 || rnd() < Math.exp(dlt / T)) { this.cur = cand; this.curEv = ev; this.curScore = sc; }
        if (this.curScore > this.bestScore) { this.best = this.cur; this.bestEv = this.curEv; this.bestScore = this.curScore; }
      }
      if (this.iter >= total) {
        if (this.phase === 1) {
          this.baseline = this.bestEv; this.baselineSched = this.best;
          this.phase = 2; this.iter = 0; this.cur = this.best; this.curEv = this.bestEv;
          this.curScore = score(this.curEv, this.cur); this.bestScore = this.curScore;
          if (n <= size) this.done = true;
        } else this.done = true;
      }
    }
  };
  search.progress = function () {
    const tot = this.p1 + this.p2;
    return Math.min(1, ((this.phase === 1 ? this.iter : this.p1 + this.iter)) / tot);
  };
  return search;
}

/* ===== ポケモンフォームHTML ===== */
function optsPokemon(category) {
  if (!pokemonDB.length) return `<option value="">（データなし）</option>`;
  let filtered;
  if (category === "selIng") {
    // 食材セレクト枠: skillIngredientsを持つポケモンのみ
    filtered = pokemonDB.filter(p => p.skillIngredients && p.skillIngredients.length > 0);
  } else if (category) {
    filtered = pokemonDB.filter(p => p.category === category);
  } else {
    filtered = pokemonDB;
  }
  const types = [...new Set(filtered.map(p => p.type))].sort();
  return types.map(type => {
    const group = filtered.filter(p => p.type === type);
    return `<optgroup label="${type}">${group.map(p => `<option value="${p.name}">${p.name}</option>`).join("")}</optgroup>`;
  }).join("");
}
function optsSub() {
  return SUB_SKILLS.map(s => `<option value="${s}">${s}</option>`).join("");
}
function optsNature(list) {
  return list.map(([v,l]) => `<option value="${v}">${l}</option>`).join("");
}
function optsPattern() {
  return PATTERNS.map(p => `<option value="${p}">${p}</option>`).join("");
}

// ミュウだけは、食材（3枠）とメインスキルを選べる。選べる内容はpokemon_data.jsonのミュウの項目（mewIngredients・mewSkills）から読む
const MEW_NAMES = ["ミュウ"];
function mewEntry() { return pokemonDB.find(p => MEW_NAMES.includes(p.name)) || null; }
function optsMewSkill() {
  const m = mewEntry();
  const types = m && m.mewSkills ? Object.keys(m.mewSkills) : [...new Set(pokemonDB.map(p => p.skillType).filter(Boolean))].sort();
  return `<option value="">（データのスキルのまま）</option>` + types.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
}
function optsMewIng(i) {
  const m = mewEntry();
  const pool = m && m.mewIngredients ? m.mewIngredients[i] : null;
  if (!pool) return `<option value="">（データのまま）</option>`;
  return `<option value="">（選ばない）</option>` + Object.entries(pool).map(([n, c]) => `<option value="${esc(n)}">${esc(n)} ×${c}</option>`).join("");
}
function onPokemonChange(pre) {
  const name = document.getElementById(`${pre}_p`)?.value;
  document.getElementById(`${pre}_skwrap`)?.classList.toggle("pks-hidden", !MEW_NAMES.includes(name));
}

function pokemonFormHTML(pre, category) {
  return `
    <div class="pks-saved-bar">
      <div class="pks-sw">
        <select id="${pre}_saved" data-saved-cat="${category || ""}" onchange="onSavedSelect('${pre}')">${optsSaved(category)}</select>
      </div>
    </div>
    <div class="field">
      <label>ポケモン</label>
      <div class="pks-sw"><select id="${pre}_p" onchange="onPokemonChange('${pre}')">${optsPokemon(category)}</select></div>
    </div>
    <div class="pks-row2">
      <div class="field">
        <label>レベル</label>
        <input type="number" id="${pre}_lv" min="1" max="60" value="50">
      </div>
      <div class="field">
        <label>食材配列</label>
        <div class="pks-sw"><select id="${pre}_pat">${optsPattern()}</select></div>
      </div>
    </div>
    <div class="pks-row2">
      <div class="field">
        <label>スキルレベル（1〜7）</label>
        <input type="number" id="${pre}_sl" min="1" max="7" value="6">
      </div>
      <div class="field"></div>
    </div>
    <div class="field pks-hidden" id="${pre}_skwrap">
      <label>ミュウ：メインスキル</label>
      <div class="pks-sw"><select id="${pre}_sk">${optsMewSkill()}</select></div>
      <label style="margin-top:8px;">ミュウ：食材（1枠目 / 2枠目 / 3枠目）</label>
      <div class="pks-sw" style="margin-bottom:5px;"><select id="${pre}_mi0">${optsMewIng(0)}</select></div>
      <div class="pks-sw" style="margin-bottom:5px;"><select id="${pre}_mi1">${optsMewIng(1)}</select></div>
      <div class="pks-sw"><select id="${pre}_mi2">${optsMewIng(2)}</select></div>
    </div>
    <button class="pks-accordion-btn" type="button" onclick="toggleAccordion('${pre}_detail')">
      <span>性格・サブスキルを設定</span><span id="${pre}_detail_arrow">▼</span>
    </button>
    <div class="pks-accordion-body" id="${pre}_detail">
      <div class="pks-row2">
        <div class="field">
          <label>性格↑</label>
          <div class="pks-sw"><select id="${pre}_nu">${optsNature(NATURES_UP)}</select></div>
        </div>
        <div class="field">
          <label>性格↓</label>
          <div class="pks-sw"><select id="${pre}_nd">${optsNature(NATURES_DOWN)}</select></div>
        </div>
      </div>
      <div class="field">
        <label>サブスキル（${SUB_LABELS.join(" / ")}）</label>
        <div class="pks-subs">
          ${SUB_IDS.map(sid => `<div class="pks-sw"><select id="${pre}_${sid}">${optsSub()}</select></div>`).join("")}
        </div>
      </div>
    </div>
    <div class="pks-save-row">
      <input type="text" id="${pre}_label" maxlength="40" placeholder="保存名（任意）">
      <button class="pks-save-btn" type="button" onclick="saveCurrentPokemon('${pre}')">💾 保存</button>
    </div>
    <div class="pks-save-msg" id="${pre}_msg"></div>
  `;
}

function toggleAccordion(id) {
  const body = document.getElementById(id);
  const arrow = document.getElementById(id + '_arrow');
  if (!body) return;
  const isOpen = body.classList.toggle('open');
  if (arrow) arrow.textContent = isOpen ? '▲' : '▼';
}



/* ===== 保存ポケモン（localStorage）・書き出し・読み込み ===== */
const SAVED_MAX = PKS.SAVED_MAX;
let savedPokemon = []; // [{id,label,p,lv,pat,nu,nd,subs,sl,(sk,mi)}]
// 検証・読み書きは calc.js に共通化（食材シミュレーターと同じ保存データを使うため）
const esc = PKS.esc, newSavedId = PKS.newSavedId, sanitizeSaved = PKS.sanitizeSaved, sameContent = PKS.sameContent;
function uniqueLabel(base) { return PKS.uniqueLabel(savedPokemon, base); }
function loadSavedFromStorage() { const r = PKS.loadSaved(); savedPokemon = r.list; return r.ok; }
function persistSaved() { return PKS.persistSaved(savedPokemon); }

const msgTimers = {};
function showMsg(id, text, ok = true, ms = 4000) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.style.color = ok ? "var(--pks-green)" : "var(--pks-red)";
  clearTimeout(msgTimers[id]);
  msgTimers[id] = setTimeout(() => { el.textContent = ""; }, ms);
}

// 枠のカテゴリ（きのみ/食材/スキル）に合うポケモンだけを呼び出し候補にする
function savedForCategory(category) {
  if (!category) return savedPokemon;
  return savedPokemon.filter(s => {
    const p = pokemonDB.find(x => x.name === s.p);
    return p && p.category === category;
  });
}

function optsSaved(category) {
  const list = savedForCategory(category);
  const head = `<option value="">📂 保存済みから呼び出す${list.length ? `（${list.length}件）` : "（なし）"}</option>`;
  return head + list.map(s => {
    const extra = s.label.includes(s.p) ? "" : `｜${s.p} Lv${s.lv}`;
    return `<option value="${esc(s.id)}">${esc(s.label + extra)}</option>`;
  }).join("");
}

function refreshAllSavedSelects() {
  document.querySelectorAll("select[data-saved-cat]").forEach(el => {
    el.innerHTML = optsSaved(el.dataset.savedCat || "");
  });
}

// 保存データをフォームへ反映
function applyPokemonData(pre, data) {
  const pEl = document.getElementById(`${pre}_p`);
  if (!pEl) return false;
  if (![...pEl.options].some(o => o.value === data.p)) return false;
  pEl.value = data.p;
  onPokemonChange(pre);
  const set = (suffix, val) => {
    const el = document.getElementById(`${pre}_${suffix}`);
    if (el) el.value = val;
  };
  set("lv", data.lv);
  set("sl", data.sl);
  set("sk", data.sk || "");
  [0, 1, 2].forEach(i => set("mi" + i, (data.mi && data.mi[i]) || ""));
  set("pat", data.pat);
  set("nu", data.nu);
  set("nd", data.nd);
  SUB_IDS.forEach((sid, i) => set(sid, data.subs[i]));
  const hasDetail = data.nu !== "other" || data.nd !== "other" || data.subs.some(s => s !== "その他");
  if (hasDetail) {
    document.getElementById(`${pre}_detail`)?.classList.add("open");
    const arrow = document.getElementById(`${pre}_detail_arrow`);
    if (arrow) arrow.textContent = "▲";
  }
  return true;
}

function onSavedSelect(pre) {
  const sel = document.getElementById(`${pre}_saved`);
  if (!sel) return;
  const id = sel.value;
  if (!id) return;
  sel.value = "";
  const data = savedPokemon.find(s => s.id === id);
  if (!data) { showMsg(`${pre}_msg`, "保存データが見つかりません", false); return; }
  if (applyPokemonData(pre, data)) {
    const lab = document.getElementById(`${pre}_label`);
    if (lab) lab.value = data.label;
    showMsg(`${pre}_msg`, `「${data.label}」を呼び出しました`);
  } else {
    showMsg(`${pre}_msg`, "このポケモンはこの枠では選べません", false);
  }
}

function saveCurrentPokemon(pre) {
  const g = s => document.getElementById(`${pre}_${s}`)?.value;
  const p = g("p");
  if (!p) { showMsg(`${pre}_msg`, "ポケモンを選んでください", false); return; }
  let lv = Math.round(Number(g("lv"))) || 50;
  lv = Math.min(100, Math.max(1, lv));
  let sl = Math.round(Number(g("sl"))) || 6;
  sl = Math.min(7, Math.max(1, sl));
  const entry = {
    p, lv, sl,
    ...(MEW_NAMES.includes(p) && g("sk") ? { sk: g("sk") } : {}),
    ...(MEW_NAMES.includes(p) && [g("mi0"), g("mi1"), g("mi2")].some(Boolean) ? { mi: [g("mi0") || "", g("mi1") || "", g("mi2") || ""] } : {}),
    pat: g("pat") || "aab",
    nu: g("nu") || "other",
    nd: g("nd") || "other",
    subs: SUB_IDS.map(sid => g(sid) || "その他")
  };

  const typed = (g("label") || "").trim().slice(0, 40);
  let label = typed;
  let idx = -1;
  if (typed) {
    idx = savedPokemon.findIndex(s => s.label === typed); // 同名なら上書き
  } else {
    label = uniqueLabel(`${p} Lv${lv}`);                  // 名前なしなら自動で連番
  }

  let overwrote = false;
  if (idx >= 0) {
    savedPokemon[idx] = { ...entry, id: savedPokemon[idx].id, label };
    overwrote = true;
  } else {
    if (savedPokemon.length >= SAVED_MAX) {
      showMsg(`${pre}_msg`, `保存できるのは${SAVED_MAX}件までです。不要なものを削除してください`, false);
      return;
    }
    savedPokemon.push({ ...entry, id: newSavedId(), label });
  }

  const labEl = document.getElementById(`${pre}_label`);
  if (labEl) labEl.value = label;

  const ok = persistSaved();
  refreshAllSavedSelects();
  renderSavedManager();
  if (ok) {
    showMsg(`${pre}_msg`, overwrote ? `「${label}」を上書き保存しました` : `「${label}」を保存しました`);
  } else {
    showMsg(`${pre}_msg`, "この端末には保存できませんでした（ブラウザの設定を確認してください）。「書き出し」でバックアップしてください", false, 8000);
  }
}

// 削除確認はconfirm()を使わず画面内で行う（アプリ内ブラウザやiframeでconfirm()が無効でも動くように）
let pendingDeleteId = null;
let pendingDeleteAll = false;
let pendingDeleteSel = false;
let selDel = new Set();      // 選択削除で選んだポケモンのID

function renderSavedManager() {
  const box = document.getElementById("savedList");
  if (!box) return;
  if (!savedPokemon.length) {
    pendingDeleteId = null;
    pendingDeleteAll = false;
    box.innerHTML = `<div class="pks-saved-empty">まだ保存されたポケモンはありません。各カードの「💾 保存」で登録できます。</div>`;
  } else {
    box.innerHTML = savedPokemon.map(s => {
      const meta = `${esc(s.p)} / Lv${s.lv} / スキルLv${s.sl} / ${esc(s.pat)}${s.sk ? " / " + esc(s.sk) : ""}`;
      if (s.id === pendingDeleteId) {
        return `
          <div class="pks-saved-item confirming">
            <div class="pks-saved-main">
              <div class="pks-saved-name">${esc(s.label)}</div>
              <div class="pks-saved-meta" style="color:var(--pks-red);">削除しますか？</div>
            </div>
            <div class="pks-saved-actions">
              <button class="pks-del-btn danger" type="button" onclick="confirmDeleteSaved('${esc(s.id)}')">削除する</button>
              <button class="pks-del-btn cancel" type="button" onclick="cancelDeleteSaved()">やめる</button>
            </div>
          </div>`;
      }
      return `
        <div class="pks-saved-item">
          <label style="display:flex;align-items:center;gap:8px;flex:1;min-width:0;margin:0;cursor:pointer;">
            <input type="checkbox" style="width:18px;height:18px;accent-color:var(--pks-purple);flex-shrink:0;" ${selDel.has(s.id) ? "checked" : ""} onchange="onSelDelToggle('${esc(s.id)}', this.checked)">
            <div class="pks-saved-main">
              <div class="pks-saved-name">${esc(s.label)}</div>
              <div class="pks-saved-meta">${meta}</div>
            </div>
          </label>
          <button class="pks-del-btn" type="button" onclick="askDeleteSaved('${esc(s.id)}')">削除</button>
        </div>`;
    }).join("");
  }
  renderDeleteAllBox();
  renderSelBar();
}

/* --- 選択削除 --- */
function renderSelBar() {
  const el = document.getElementById("savedSelBar");
  if (!el) return;
  if (!savedPokemon.length) { selDel = new Set(); pendingDeleteSel = false; el.innerHTML = ""; return; }
  selDel = new Set([...selDel].filter(id => savedPokemon.some(s => s.id === id)));
  const n = selDel.size;
  if (pendingDeleteSel && n > 0) {
    el.innerHTML = `
      <div class="pks-delall-confirm" style="margin-bottom:8px;">
        <p>選んだ${n}件を削除します。元に戻せません。よろしいですか？</p>
        <div class="pks-saved-actions">
          <button class="pks-del-btn danger" type="button" onclick="confirmDeleteSel()">削除する</button>
          <button class="pks-del-btn cancel" type="button" onclick="cancelDeleteSel()">やめる</button>
        </div>
      </div>`;
    return;
  }
  pendingDeleteSel = false;
  el.innerHTML = `
    <div class="pks-row2" style="margin-bottom:6px;">
      <button class="pks-btn-secondary" type="button" onclick="selDelAll(true)" style="margin-top:0">すべて選ぶ</button>
      <button class="pks-btn-secondary" type="button" onclick="selDelAll(false)" style="margin-top:0">選択を外す</button>
    </div>
    <button class="pks-del-btn" type="button" onclick="askDeleteSel()" style="width:100%;margin-bottom:8px;${n ? "" : "opacity:0.4;"}" ${n ? "" : "disabled"}>選んだ${n}件を削除</button>`;
}
function onSelDelToggle(id, on) {
  if (on) selDel.add(id); else selDel.delete(id);
  pendingDeleteSel = false;
  renderSelBar();
}
function selDelAll(flag) {
  selDel = flag ? new Set(savedPokemon.map(s => s.id)) : new Set();
  pendingDeleteSel = false;
  renderSavedManager();
}
function askDeleteSel() {
  if (!selDel.size) return;
  pendingDeleteSel = true; pendingDeleteId = null; pendingDeleteAll = false;
  renderSavedManager();
}
function cancelDeleteSel() { pendingDeleteSel = false; renderSelBar(); }
function confirmDeleteSel() {
  const n = selDel.size;
  savedPokemon = savedPokemon.filter(s => !selDel.has(s.id));
  selDel = new Set(); pendingDeleteSel = false;
  const ok = persistSaved();
  refreshAllSavedSelects();
  renderSavedManager();
  showMsg("savedMsg", ok ? `${n}件を削除しました` : "削除しましたが、この端末への保存に失敗しました", ok);
}

function renderDeleteAllBox() {
  const el = document.getElementById("savedDeleteAllBox");
  if (!el) return;
  if (!savedPokemon.length) { el.innerHTML = ""; return; }
  if (pendingDeleteAll) {
    el.innerHTML = `
      <div class="pks-delall-confirm">
        <p>保存済みの${savedPokemon.length}件をすべて削除します。元に戻せません。よろしいですか？</p>
        <div class="pks-saved-actions">
          <button class="pks-del-btn danger" type="button" onclick="confirmDeleteAllSaved()">すべて削除する</button>
          <button class="pks-del-btn cancel" type="button" onclick="cancelDeleteAllSaved()">やめる</button>
        </div>
      </div>`;
  } else {
    el.innerHTML = `<div class="pks-delall-box"><button class="pks-danger-link" type="button" onclick="askDeleteAllSaved()">保存データをすべて削除</button></div>`;
  }
}

function askDeleteSaved(id) {
  pendingDeleteId = id;
  pendingDeleteAll = false;
  renderSavedManager();
}
function cancelDeleteSaved() {
  pendingDeleteId = null;
  renderSavedManager();
}
function confirmDeleteSaved(id) {
  const target = savedPokemon.find(s => s.id === id);
  pendingDeleteId = null;
  if (!target) { renderSavedManager(); return; }
  savedPokemon = savedPokemon.filter(s => s.id !== id);
  const ok = persistSaved();
  refreshAllSavedSelects();
  renderSavedManager();
  showMsg("savedMsg", ok ? `「${target.label}」を削除しました` : "削除しましたが、この端末への保存に失敗しました", ok);
}

function askDeleteAllSaved() {
  pendingDeleteAll = true;
  pendingDeleteId = null;
  renderSavedManager();
}
function cancelDeleteAllSaved() {
  pendingDeleteAll = false;
  renderSavedManager();
}
function confirmDeleteAllSaved() {
  pendingDeleteAll = false;
  pendingDeleteId = null;
  savedPokemon = [];
  const ok = persistSaved();
  refreshAllSavedSelects();
  renderSavedManager();
  showMsg("savedMsg", ok ? "すべて削除しました" : "削除しましたが、この端末への保存に失敗しました", ok);
}

/* --- 書き出し --- */
function buildExportJSON() {
  return JSON.stringify({
    app: "pokesleep-ingredient-simulator",
    version: 1,
    exportedAt: new Date().toISOString(),
    pokemon: savedPokemon
  }, null, 2);
}

function exportDownload() {
  if (!savedPokemon.length) { showMsg("savedMsg", "書き出すデータがありません", false); return; }
  try {
    const blob = new Blob([buildExportJSON()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    a.href = url;
    a.download = `pokesleep_saved_pokemon_${ymd}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showMsg("savedMsg", "ファイルを書き出しました。保存されない場合は「JSONをコピーする」をお試しください", true, 7000);
  } catch (e) {
    console.warn(e);
    showMsg("savedMsg", "ファイルの書き出しに失敗しました。「JSONをコピーする」をお試しください", false, 7000);
  }
}

async function exportCopy() {
  if (!savedPokemon.length) { showMsg("savedMsg", "コピーするデータがありません", false); return; }
  const json = buildExportJSON();
  const ta = document.getElementById("exportText");
  try {
    await navigator.clipboard.writeText(json);
    showMsg("savedMsg", "JSONをコピーしました。メモ帳などに貼り付けて保管してください", true, 7000);
  } catch (e) {
    // クリップボードが使えない環境用：テキストを表示して手動コピー
    if (ta) {
      ta.value = json;
      ta.classList.remove("pks-hidden");
      ta.focus();
      ta.select();
    }
    showMsg("savedMsg", "自動コピーできませんでした。下のテキストを全選択してコピーしてください", false, 9000);
  }
}

/* --- 読み込み --- */
function importFromText(text) {
  let data;
  try { data = JSON.parse(text); }
  catch (e) { showMsg("savedMsg", "JSONとして読み込めませんでした。内容をご確認ください", false, 7000); return false; }

  const arr = Array.isArray(data) ? data : (data && Array.isArray(data.pokemon) ? data.pokemon : null);
  if (!arr) { showMsg("savedMsg", "対応していない形式のデータです", false, 7000); return false; }

  let added = 0, dup = 0, invalid = 0, unknown = 0, over = 0;
  for (const raw of arr) {
    const s = sanitizeSaved(raw);
    if (!s) { invalid++; continue; }
    if (pokemonDB.length && !pokemonDB.some(p => p.name === s.p)) { unknown++; continue; }
    if (savedPokemon.some(x => sameContent(x, s))) { dup++; continue; }
    if (savedPokemon.length >= SAVED_MAX) { over++; continue; }
    s.id = newSavedId();
    s.label = uniqueLabel(s.label);
    savedPokemon.push(s);
    added++;
  }

  const ok = persistSaved();
  refreshAllSavedSelects();
  renderSavedManager();

  const parts = [`${added}件を追加`];
  if (dup)     parts.push(`同じ内容${dup}件はスキップ`);
  if (unknown) parts.push(`データにないポケモン${unknown}件はスキップ`);
  if (invalid) parts.push(`不正なデータ${invalid}件はスキップ`);
  if (over)    parts.push(`上限超過${over}件はスキップ`);
  if (!ok)     parts.push("※この端末には保存できませんでした");
  showMsg("savedMsg", parts.join("／"), ok && added > 0, 9000);
  return true;
}

function importFromFile(input) {
  const f = input.files && input.files[0];
  if (!f) return;
  if (f.size > 1024 * 1024) {
    showMsg("savedMsg", "ファイルが大きすぎます（1MBまで）", false);
    input.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => { importFromText(String(reader.result)); input.value = ""; };
  reader.onerror = () => { showMsg("savedMsg", "ファイルを読み込めませんでした", false); input.value = ""; };
  reader.readAsText(f);
}

function importFromTextarea() {
  const ta = document.getElementById("importText");
  const text = (ta?.value || "").trim();
  if (!text) { showMsg("savedMsg", "JSONを貼り付けてください", false); return; }
  if (importFromText(text) && ta) ta.value = "";
}



/* --- にとよんツールのCSV読み込み --- */
// せいかく → [上昇, 下降]（s=おてスピ, e=げんき回復, f=食材確率, k=スキル確率, x=EXP）。本編と同じ並びで、こうげき=s／ぼうぎょ=e／とくこう=f／とくぼう=k／すばやさ=x
const NATURE_EFFECT = {
  "さみしがり":["s","e"],"いじっぱり":["s","f"],"やんちゃ":["s","k"],"ゆうかん":["s","x"],
  "ずぶとい":["e","s"],"わんぱく":["e","f"],"のうてんき":["e","k"],"のんき":["e","x"],
  "ひかえめ":["f","s"],"おっとり":["f","e"],"おおっとり":["f","e"],"うっかりや":["f","k"],"うっとりや":["f","k"],"れいせい":["f","x"],
  "おだやか":["k","s"],"おとなしい":["k","e"],"しんちょう":["k","f"],"なまいき":["k","x"],
  "おくびょう":["x","s"],"せっかち":["x","e"],"ようき":["x","f"],"むじゃき":["x","k"],
  "がんばりや":[],"すなお":[],"きまぐれ":[],"てれや":[],"まじめ":[]
};
const SUB_NAME_MAP = {
  "おてつだいスピードM":"おてスピM","おてつだいスピードS":"おてスピS","おてつだいボーナス":"おてぼ",
  "食材確率アップM":"食材確率M","食材確率アップS":"食材確率S","スキル確率アップM":"スキル確率M","スキル確率アップS":"スキル確率S"
};
function parseCsv(text, delim) {
  text = text.replace(/^\uFEFF/, "");
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); cur = ""; rows.push(row); row = []; }
    else cur += ch;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ""));
}
function findPokemonByName(name) {
  let p = pokemonDB.find(x => x.name === name);
  if (p) return p;
  const alt = name.replace(/\(/g, "（").replace(/\)/g, "）").replace(/\s+/g, "");
  return pokemonDB.find(x => x.name.replace(/\s+/g, "") === alt) || null;
}
function importCsvText(text) {
  const first = text.split(/\r?\n/)[0] || "";
  const delim = (first.includes("\t") && !first.includes(",")) ? "\t" : ",";
  const rows = parseCsv(text, delim);
  if (rows.length < 2) { showMsg("savedMsg", "CSVのデータ行が見つかりません", false, 7000); return false; }
  const head = rows[0].map(h => h.trim());
  const col = n => head.indexOf(n);
  if (col("ポケモン") < 0 || col("レベル") < 0) { showMsg("savedMsg", "CSVの見出し（ポケモン・レベル）が見つかりません。にとよんツールの形式か確認してください", false, 8000); return false; }
  const getter = row => n => { const i = col(n); return i >= 0 ? String(row[i] ?? "").trim() : ""; };
  let added = 0, dup = 0, over = 0, ingMiss = 0, lvUpSub = 0;
  const unknownNames = [], unknownNature = new Set();
  for (const row of rows.slice(1)) {
    const g = getter(row);
    const name = g("ポケモン");
    const poke = name ? findPokemonByName(name) : null;
    if (!poke) { if (name) unknownNames.push(name); continue; }
    // 食材の並び：食材2・3が、そのポケモンの食材A/B/Cのどれかを見て、aab・abcなどに直す
    const pickSlot = (ing, allowC) => {
      if (!ing) return "a";
      if (ing === poke.ingredientA) return "a";
      if (ing === poke.ingredientB) return "b";
      if (allowC && ing === poke.ingredientC) return "c";
      ingMiss++; return "a";
    };
    const pat = "a" + pickSlot(g("食材2"), false) + pickSlot(g("食材3"), true);
    // せいかく
    const nat = g("せいかく");
    let nu = "other", nd = "other";
    if (nat) {
      const eff = NATURE_EFFECT[nat];
      if (!eff) unknownNature.add(nat);
      else if (eff.length) {
        const up = { s: "speedUp", f: "foodUp", k: "skillUp" }[eff[0]], dn = { s: "speedDown", f: "foodDown", k: "skillDown" }[eff[1]];
        if (up) nu = up;
        if (dn) nd = dn;
      }
    }
    // サブスキル（Lv10・25・50・70・80）
    const subs = ["Lv10", "Lv25", "Lv50", "Lv70", "Lv80"].map(h => {
      const n = g(h).replace(/\s/g, "");
      if (!n) return "その他";
      if (n.includes("スキルレベルアップ")) lvUpSub++;
      if (SUB_SKILLS.includes(n)) return n;
      return SUB_NAME_MAP[n] || "その他";
    });
    const raw = { p: poke.name, lv: g("レベル"), sl: g("スキルレベル") || 6, pat, nu, nd, subs, label: g("ニックネーム") };
    const entry = sanitizeSaved(raw);
    if (!entry) continue;
    if (savedPokemon.some(x => sameContent(x, entry))) { dup++; continue; }
    if (savedPokemon.length >= SAVED_MAX) { over++; continue; }
    entry.id = newSavedId();
    entry.label = uniqueLabel(entry.label);
    savedPokemon.push(entry);
    added++;
  }
  const ok = persistSaved();
  refreshAllSavedSelects();
  renderSavedManager();
  const parts = [`${added}件を追加`];
  if (dup) parts.push(`同じ内容${dup}件はスキップ`);
  if (over) parts.push(`上限超過${over}件はスキップ`);
  if (unknownNames.length) parts.push(`データにないポケモン${unknownNames.length}件はスキップ（${[...new Set(unknownNames)].slice(0, 5).join("、")}${new Set(unknownNames).size > 5 ? "…" : ""}）`);
  if (ingMiss) parts.push(`食材がデータと合わない${ingMiss}か所は「a」として登録`);
  if (unknownNature.size) parts.push(`不明なせいかく（${[...unknownNature].join("、")}）は補正なしで登録`);
  if (lvUpSub) parts.push(`スキルレベルアップ系のサブスキル${lvUpSub}件は未対応のため「その他」として登録（スキルレベルを確認してください）`);
  if (!ok) parts.push("※この端末には保存できませんでした");
  showMsg("savedMsg", parts.join("／"), ok && added > 0, 14000);
  return true;
}
function importCsvFromFile(input) {
  const f = input.files && input.files[0];
  if (!f) return;
  if (f.size > 2 * 1024 * 1024) { showMsg("savedMsg", "ファイルが大きすぎます（2MBまで）", false); input.value = ""; return; }
  const reader = new FileReader();
  reader.onload = () => { importCsvText(String(reader.result)); input.value = ""; };
  reader.onerror = () => { showMsg("savedMsg", "ファイルを読み込めませんでした", false); input.value = ""; };
  reader.readAsText(f);
}
function importCsvFromTextarea() {
  const ta = document.getElementById("csvText");
  const text = (ta?.value || "").trim();
  if (!text) { showMsg("savedMsg", "CSVを貼り付けてください", false); return; }
  if (importCsvText(text) && ta) ta.value = "";
}

/* ===== タブ ===== */
const TAB_KEY = "pks_opt_tab_v1";
function showTab(id) {
  document.querySelectorAll(".pks-tab").forEach(el => el.classList.toggle("pks-hidden", el.id !== id));
  document.querySelectorAll(".pks-tabbtn").forEach(b => b.classList.toggle("active", b.dataset.tab === id));
  try { localStorage.setItem(TAB_KEY, id); } catch (e) { /* 保存できなくても動作は続ける */ }
  window.scrollTo({ top: 0 });
}
function initTabs() {
  let id = "tab_cond";
  try { const t = localStorage.getItem(TAB_KEY); if (t && document.getElementById(t)) id = t; } catch (e) { /* 何もしない */ }
  showTab(id);
}

/* ===== 状態 ===== */
let pokemonDB = [];
let campTicket = false;
let sleepTap = false;   // 睡眠中も毎分タップ（初期値OFF）

function toggleCamp() {
  campTicket = !campTicket;
  document.getElementById("campToggleWrap").classList.toggle("on", campTicket);
  saveCond();
}
function toggleSleepTap() {
  sleepTap = !sleepTap;
  document.getElementById("sleepTapToggleWrap").classList.toggle("on", sleepTap);
  saveCond();
}

/* ===== 週末備蓄の手動入力 ===== */
const STOCK_MAX = 800;
function renderStockInputs() {
  const box = document.getElementById("stockManualList");
  if (!box) return;
  box.innerHTML = ING_NAMES.map((n, k) => {
    const id = "stk_" + k;
    if (!COND_FIELDS.includes(id)) COND_FIELDS.push(id);   // 条件の保存対象にする
    return `<div class="field"><label for="${id}">${esc(n)}</label><input type="number" id="${id}" min="0" step="1" value="0" inputmode="numeric" oninput="updateStockTotal()"></div>`;
  }).join("");
  updateStockTotal();
}
function stockManualSum() {
  return ING_NAMES.reduce((a, _, k) => a + Math.max(0, Math.floor(Number(document.getElementById("stk_" + k)?.value) || 0)), 0);
}
function updateStockTotal() {
  const el = document.getElementById("stockManualTotal");
  if (!el) return;
  const s = stockManualSum();
  el.textContent = `合計 ${s} / ${STOCK_MAX} 個` + (s > STOCK_MAX ? "（上限を超えています）" : "");
  el.className = "pks-total-line " + (s > STOCK_MAX ? "ng" : "ok");
}
function onStockInputChange() {
  const m = document.getElementById("enStockInput")?.value === "manual";
  document.getElementById("stockManualBox")?.classList.toggle("pks-hidden", !m);
  ["enStock", "enStockMode"].forEach(id => document.getElementById(id)?.closest(".field")?.classList.toggle("pks-hidden", m));
  updateStockTotal();
}
// 手動の備蓄を、集めた食材に足す
function withStock(sup, set) {
  if (!set.stockVec) return sup;
  const o = new Float64Array(KN);
  for (let k = 0; k < KN; k++) o[k] = sup[k] + set.stockVec[k];
  return o;
}

/* ===== 曜日ごとのエナジーと実績 ===== */
const ACT_KEY = "pks_opt_actual_v1";
function loadActuals() { try { return JSON.parse(localStorage.getItem(ACT_KEY) || "[]"); } catch (e) { return []; } }
function dailyHtml(dayTot) {
  let cum = 0;
  const th = "padding:4px 6px;text-align:right;color:var(--pks-text-dim);border-bottom:1px solid var(--pks-border);white-space:nowrap;";
  const td = "padding:4px 6px;text-align:right;color:var(--pks-text);border-bottom:1px solid rgba(169,142,232,0.12);white-space:nowrap;";
  const rows = dayTot.map((v, d) => {
    cum += v;
    return `<tr data-cum="${Math.round(cum)}"><td style="${td}text-align:left;">${DAY_NAMES[d]}</td><td style="${td}">${fmtE(v)}</td><td style="${td}font-weight:700;">${fmtE(cum)}</td>
      <td style="${td}"><input type="number" data-d="${d}" inputmode="numeric" oninput="onActualInput(this)" style="width:84px;padding:4px 6px;text-align:right;"></td>
      <td class="actCum" style="${td}"></td><td class="actDiff" style="${td}"></td></tr>`;
  }).join("");
  return `<div class="pks-result-section-title">曜日ごとのエナジー（予測）と実績</div>
    <div style="overflow-x:auto;"><table id="dailyTbl" style="border-collapse:collapse;font-size:11px;min-width:100%;">
    <thead><tr><th style="${th}text-align:left;">曜日</th><th style="${th}">その日</th><th style="${th}">累計</th><th style="${th}">実績（その日）</th><th style="${th}">実績累計</th><th style="${th}">累計との差</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="pks-note" style="margin:6px 0 0;">実績はこの端末に保存されます。入力が途切れた日以降の累計は空欄になります。</p>`;
}
function onActualInput(el) {
  const a = loadActuals();
  a[+el.dataset.d] = el.value;
  try { localStorage.setItem(ACT_KEY, JSON.stringify(a)); } catch (e) { /* 保存できなくても動作は続ける */ }
  syncActuals();
}
function syncActuals() {
  const a = loadActuals();
  let c = 0, ok = true;
  document.querySelectorAll("#dailyTbl tbody tr").forEach((tr, d) => {
    const inp = tr.querySelector("input"), v = a[d];
    if (document.activeElement !== inp) inp.value = v ?? "";
    const has = v !== "" && v != null && Number.isFinite(Number(v));
    if (!has) ok = false;
    if (ok) {
      c += Number(v);
      const diff = c - Number(tr.dataset.cum);
      tr.querySelector(".actCum").textContent = fmtE(c);
      const dd = tr.querySelector(".actDiff");
      dd.textContent = (diff >= 0 ? "+" : "") + fmtE(diff);
      dd.style.color = diff >= 0 ? "var(--pks-green)" : "var(--pks-red)";
    } else {
      tr.querySelector(".actCum").textContent = "";
      tr.querySelector(".actDiff").textContent = "";
    }
  });
}

/* ===== 最適化結果の保持 ===== */
const RESULT_KEY = "pks_opt_result_v1";
function saveResult(html) { try { localStorage.setItem(RESULT_KEY, JSON.stringify({ t: Date.now(), html })); } catch (e) { /* 保存できなくても動作は続ける */ } }
function restoreResult() {
  try {
    const o = JSON.parse(localStorage.getItem(RESULT_KEY) || "null");
    if (!o || !o.html) return;
    document.getElementById("optResult").innerHTML =
      `<p class="pks-note">前回の計算結果（${new Date(o.t).toLocaleString("ja-JP")}）を表示しています。条件を変えたら、もう一度「最適化する」を押してください。</p>` + o.html;
    syncActuals();
  } catch (e) { /* 何もしない */ }
}

/* ===== ①条件の保存・復元（前回の入力を次回も使う）===== */
const COND_KEY = "pks_opt_cond_v1";
const COND_FIELDS = ["enMode", "enMain", "enSub1", "enSub2", "enExBuff", "enField", "enPot", "enE0", "enGenre", "enStock", "enStockMode", "enEffort", "enScope", "enStockInput", "enCarryBoost", "enCarryPot", "enCarryCC"];
let condReady = false;
function saveCond() {
  if (!condReady) return;
  try {
    const f = {};
    for (const id of COND_FIELDS) { const el = document.getElementById(id); if (el) f[id] = el.value; }
    const favs = [...document.querySelectorAll("#enFavs input:checked")].map(x => x.value);
    localStorage.setItem(COND_KEY, JSON.stringify({ camp: campTicket, sleepTap, favs, f }));
  } catch (e) { /* 保存できなくても動作は続ける */ }
}
function loadCond() {
  let o = null;
  try { o = JSON.parse(localStorage.getItem(COND_KEY) || "null"); } catch (e) { o = null; }
  if (o && typeof o === "object") {
    campTicket = !!o.camp;
    sleepTap = !!o.sleepTap;
    for (const [id, v] of Object.entries(o.f || {})) {
      const el = document.getElementById(id);
      if (!el || !COND_FIELDS.includes(id)) continue;
      if (el.tagName === "SELECT" && ![...el.options].some(op => op.value === v)) continue;
      el.value = v;
    }
    const fs = new Set(Array.isArray(o.favs) ? o.favs : []);
    document.querySelectorAll("#enFavs input").forEach(x => { x.checked = fs.has(x.value); });
  }
  document.getElementById("campToggleWrap")?.classList.toggle("on", campTicket);
  document.getElementById("sleepTapToggleWrap")?.classList.toggle("on", sleepTap);
  onModeChange();
  onStockInputChange();
  if (!condReady) {
    condReady = true;
    const h = e => { if (e.target.closest && e.target.closest("#tab_cond, #tab_run")) saveCond(); };
    document.addEventListener("change", h);
    document.addEventListener("input", h);
  }
}

/* ===== イベントバフ（効果の一覧を自由に組み合わせる）===== */
// 効果の種類。target=true の効果は「対象（全員／とくいなもの／タイプ）」を選べる
const EV_KINDS = {
  dishMult:  { label: "料理エナジー ×倍",                 target: false, def: 1.5, step: 0.1 },
  potAdd:    { label: "鍋の容量 ＋個",                    target: false, def: 30,  step: 1 },
  potMult:   { label: "鍋の容量 ×倍（日曜の2倍に重なる）", target: false, def: 1.5, step: 0.1 },
  skillLv:   { label: "メインスキルレベル ＋（レベル）", target: true, def: 1, step: 1, tdef: "all" },
  ingPlus:   { label: "食材獲得数 ＋個",                  target: true,  def: 1,   step: 1,   tdef: "spec:食材" },
  invPlus:   { label: "最大所持数 ＋個",                  target: true,  def: 10,  step: 1,   tdef: "spec:食材" },
  skillRate: { label: "スキル発生確率 ×倍",               target: true,  def: 1.25, step: 0.05, tdef: "spec:スキル" },
  extraDrop: { label: "追加で拾う食材（1回のお手伝いごと・個数）", target: true, def: 1, step: 1, tdef: "spec:食材", ing: true },
  ingSel:    { label: "食材セレクトの食材数 ×倍",         target: true,  def: 1.5, step: 0.1, tdef: "all" },
  cookHeal:  { label: "料理のたびに全員のげんき回復 ＋",   target: false, def: 5,   step: 1 },
  ingBoost:  { label: "特定の食材のエナジー ×倍（その食材を含む料理と、追加分）", target: false, def: 1.5, step: 0.1, ing: true }
};
let eventBuffOn = false;
let eventEffects = [];       // { kind, target, value, ing }
const EV_KEY = "pks_opt_events_v1";

function toggleEventBuff() {
  eventBuffOn = !eventBuffOn;
  document.getElementById("eventBuffToggleWrap").classList.toggle("on", eventBuffOn);
  document.getElementById("eventBuffBody").classList.toggle("off", !eventBuffOn);
  persistEvents();
}
function persistEvents() {
  try { localStorage.setItem(EV_KEY, JSON.stringify({ on: eventBuffOn, list: eventEffects })); } catch (e) { /* 保存できなくても動作は続ける */ }
}
function loadEvents() {
  try {
    const o = JSON.parse(localStorage.getItem(EV_KEY) || "null");
    if (o && Array.isArray(o.list)) {
      eventEffects = o.list.filter(e => EV_KINDS[e.kind]).map(e => ({ kind: e.kind, target: e.target || "all", value: Number(e.value), ing: e.ing || "" }));
      eventBuffOn = !!o.on;
    }
  } catch (e) { eventEffects = []; }
  document.getElementById("eventBuffToggleWrap")?.classList.toggle("on", eventBuffOn);
  document.getElementById("eventBuffBody")?.classList.toggle("off", !eventBuffOn);
}
function targetOptionsHtml(sel) {
  const opt = (v, l) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(l)}</option>`;
  let h = opt("all", "全員");
  h += ["きのみ", "食材", "スキル"].map(k => opt("spec:" + k, "とくいなもの：" + k)).join("");
  h += TYPE_NAMES.map(t => opt("type:" + t, "タイプ：" + t)).join("");
  return h;
}
function renderEventList() {
  const box = document.getElementById("evList");
  if (!box) return;
  if (!eventEffects.length) { box.innerHTML = `<div class="pks-saved-empty">効果がまだありません。「＋ 効果を追加」から追加してください。</div>`; return; }
  box.innerHTML = eventEffects.map((e, i) => {
    const K = EV_KINDS[e.kind];
    const kindSel = `<select onchange="onEvKind(${i}, this.value)">${Object.entries(EV_KINDS).map(([k, v]) => `<option value="${k}"${k === e.kind ? " selected" : ""}>${esc(v.label)}</option>`).join("")}</select>`;
    const tgt = K.target ? `<div class="pks-sw"><select onchange="onEvField(${i}, 'target', this.value)">${targetOptionsHtml(e.target)}</select></div>` : "";
    const ing = K.ing ? `<div class="pks-sw"><select onchange="onEvField(${i}, 'ing', this.value)">${ING_NAMES.map(n => `<option value="${esc(n)}"${n === e.ing ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></div>` : "";
    return `<div class="pks-ev-row">
      <div class="pks-sw">${kindSel}</div>
      ${tgt}${ing}
      <div class="pks-ev-val"><input type="number" step="${K.step}" value="${Number.isFinite(e.value) ? e.value : ""}" onchange="onEvField(${i}, 'value', this.value)" inputmode="decimal">
        <button class="pks-del-btn" type="button" onclick="delEvent(${i})" style="min-width:48px;">削除</button></div>
    </div>`;
  }).join("");
}
function newEffect(kind) {
  const K = EV_KINDS[kind];
  return { kind, target: K.tdef || "all", value: K.def, ing: K.ing ? (ING_NAMES[ING_BY_JP[kind === "ingBoost" ? "ひとくちナッツ" : "とくせんリンゴ"]] || ING_NAMES[0]) : "" };
}
function addEventEffect() { eventEffects.push(newEffect("dishMult")); persistEvents(); renderEventList(); }
function onEvKind(i, kind) { eventEffects[i] = newEffect(kind); persistEvents(); renderEventList(); }
function onEvField(i, f, v) {
  if (f === "value") { const n = Number(v); eventEffects[i].value = Number.isFinite(n) ? n : NaN; }
  else eventEffects[i][f] = v;
  persistEvents();
}
function delEvent(i) { eventEffects.splice(i, 1); persistEvents(); renderEventList(); }
/* ===== レシピレベル（一律／個別）===== */
const RECIPE_LV_KEY = "pks_opt_recipelv_v1";
let recipeLvMode = "uniform";
let recipeLvMap = {};      // { レシピ名(jp): レベル }
function clampLv(v) { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(70, Math.max(1, n)) : 30; }
function uniformLv() { return clampLv(document.getElementById("enRecipeLv")?.value); }
function persistRecipeLv() {
  try { localStorage.setItem(RECIPE_LV_KEY, JSON.stringify({ mode: recipeLvMode, uniform: uniformLv(), map: recipeLvMap })); } catch (e) { /* 保存できなくても動作は続ける */ }
}
function loadRecipeLv() {
  try {
    const o = JSON.parse(localStorage.getItem(RECIPE_LV_KEY) || "null");
    if (o) {
      recipeLvMode = o.mode === "each" ? "each" : "uniform";
      recipeLvMap = {};
      if (o.map && typeof o.map === "object") for (const [k, v] of Object.entries(o.map)) recipeLvMap[k] = clampLv(v);
      if (o.uniform != null) { const el = document.getElementById("enRecipeLv"); if (el) el.value = clampLv(o.uniform); }
    }
  } catch (e) { recipeLvMode = "uniform"; recipeLvMap = {}; }
  const sel = document.getElementById("enRecipeMode"); if (sel) sel.value = recipeLvMode;
  document.getElementById("recipeLvBox")?.classList.toggle("pks-hidden", recipeLvMode !== "each");
}
function onRecipeModeChange() {
  recipeLvMode = document.getElementById("enRecipeMode")?.value === "each" ? "each" : "uniform";
  document.getElementById("recipeLvBox")?.classList.toggle("pks-hidden", recipeLvMode !== "each");
  if (recipeLvMode === "each") renderRecipeLvList();
  persistRecipeLv();
}
function onUniformLvChange() {
  const el = document.getElementById("enRecipeLv"); if (el) el.value = uniformLv();
  if (recipeLvMode === "each") renderRecipeLvList();
  persistRecipeLv();
}
function onRecipeLvInput(el) {
  const jp = el.dataset.jp;
  if (el.value === "") { delete recipeLvMap[jp]; }   // 空にすると、一律のレベルに戻る
  else { recipeLvMap[jp] = clampLv(el.value); }
  persistRecipeLv();
}
function applyUniformToAll() {
  const lv = uniformLv();
  recipeLvMap = {};
  for (const r of RECIPES) recipeLvMap[r.jp] = lv;
  renderRecipeLvList(); persistRecipeLv();
}
function renderRecipeLvList() {
  const box = document.getElementById("recipeLvList");
  if (!box) return;
  const u = uniformLv();
  const genres = [["カレー", "カレー・シチュー"], ["サラダ", "サラダ"], ["デザート", "デザート・ドリンク"]];
  box.innerHTML = genres.map(([g, name]) => {
    const rows = RECIPES.filter(r => r.genre === g).map(r =>
      `<div class="pks-rlv-row"><span>${esc(r.label)}</span><input type="number" min="1" max="70" step="1" inputmode="numeric" data-jp="${esc(r.jp)}" value="${recipeLvMap[r.jp] ?? ""}" placeholder="${u}" oninput="onRecipeLvInput(this)"></div>`).join("");
    return `<div class="pks-rlv-genre">${esc(name)}</div>${rows}`;
  }).join("");
}

/* ===== 設定の読み取り ===== */
function getSettings() {
  const num = (id, def) => {
    const raw = document.getElementById(id)?.value;
    if (raw === "" || raw == null) return def;
    const v = Number(raw);
    return Number.isFinite(v) ? v : def;
  };
  const val = id => document.getElementById(id)?.value || "";
  const list = eventBuffOn ? eventEffects.filter(e => Number.isFinite(e.value)) : [];
  const prod = k => list.filter(e => e.kind === k).reduce((a, e) => a * (e.value > 0 ? e.value : 1), 1);
  const sum = k => list.filter(e => e.kind === k).reduce((a, e) => a + e.value, 0);
  const mode = val("enMode") || "normal";
  const exMode = (mode === "wakakusa" || mode === "cyan") ? mode : "normal";   // EXステージだけ、メイン・サブの設定が別になる
  const ex = { mode: exMode, main: val("enMain"), sub1: val("enSub1"), sub2: val("enSub2"), buff: val("enExBuff") || "berry" };
  return {
    field: Math.max(0, num("enField", 0)) / 100,
    pot: Math.max(0, Math.floor(num("enPot", 15))),
    recipeLv: Math.min(70, Math.max(1, Math.round(num("enRecipeLv", 30)))),
    favs: exMode !== "normal" ? [ex.main, ex.sub1, ex.sub2] : (FIELD_FAVS[mode] || [...document.querySelectorAll("#enFavs input:checked")].map(x => x.value)),
    e0: Math.min(150, Math.max(0, num("enE0", 100))),
    genre: val("enGenre"),
    stockManual: val("enStockInput") === "manual",
    stockVec: val("enStockInput") === "manual" ? ING_NAMES.map((_, k) => Math.max(0, Math.floor(num("stk_" + k, 0)))) : null,
    stockTotal: val("enStockInput") === "manual" ? stockManualSum() : Math.max(0, Math.floor(num("enStock", 0))),
    stockN: val("enStockInput") === "manual" ? 0 : Math.max(0, Math.floor(num("enStock", 0))),
    carryBoostE: Math.max(0, num("enCarryBoost", 0)),
    carryPot: Math.max(0, Math.floor(num("enCarryPot", 0))),
    carryCC: Math.min(100, Math.max(0, num("enCarryCC", 0))) / 100,
    stockMode: val("enStockMode") || "all",
    recipeLvMap: recipeLvMode === "each" ? Object.assign({}, recipeLvMap) : null,
    teamSize: TEAM_SIZE,
    scope: val("enScope") || "both",
    ex, effects: list,
    dishMul: prod("dishMult"), potAdd: sum("potAdd"), potMult: prod("potMult"), cookHeal: sum("cookHeal"),
    ingBoost: list.filter(e => e.kind === "ingBoost" && e.ing).map(e => ({ ing: e.ing, m: e.value > 0 ? e.value : 1 }))
  };
}

// フィールドごとの好物のきのみ（選ぶと自動で確定する）
const FIELD_FAVS = {
  f_sian:  ["みず", "ひこう", "フェアリー"],
  f_tope:  ["じめん", "いわ", "ほのお"],
  f_uno:   ["こおり", "あく", "ノーマル"],
  f_lapis: ["くさ", "かくとう", "エスパー"],
  f_gold:  ["でんき", "はがね", "ゴースト"],
  f_amber: ["ドラゴン", "どく", "むし"]
};
function onModeChange() {
  const mode = document.getElementById("enMode")?.value || "normal";
  const isEx = mode === "wakakusa" || mode === "cyan";
  const fixed = FIELD_FAVS[mode];
  document.getElementById("exBox")?.classList.toggle("pks-hidden", !isEx);
  document.getElementById("normalFavBox")?.classList.toggle("pks-hidden", mode !== "normal");
  const note = document.getElementById("fieldFavNote");
  if (note) {
    note.classList.toggle("pks-hidden", !fixed);
    note.textContent = fixed ? "好物のきのみ：" + fixed.join("・") + "（自動で設定されます）" : "";
  }
}

function renderEnergySettings() {
  const fail = document.getElementById("energyLoadFail");
  if (!ENERGY) { if (fail) fail.classList.remove("pks-hidden"); return; }
  if (fail) fail.classList.add("pks-hidden");
  const favs = document.getElementById("enFavs");
  if (favs) favs.innerHTML = TYPE_NAMES.map(t => `<label class="pks-fav"><input type="checkbox" value="${esc(t)}"> ${esc(t)}</label>`).join("");
  const opts = TYPE_NAMES.map((t, i) => `<option value="${esc(t)}">${esc(t)}</option>`).join("");
  [["enMain", 0], ["enSub1", 1], ["enSub2", 2]].forEach(([id, i]) => {
    const el = document.getElementById(id);
    if (el) { el.innerHTML = opts; el.value = TYPE_NAMES[i]; }
  });
  onModeChange();
  loadEvents();
  renderEventList();
  loadRecipeLv();
  renderRecipeLvList();
  renderStockInputs();
  loadCond();
}

/* ===== エナジー計算に含まれないスキルの一覧（pokemon_data.json から自動生成）===== */
function renderUnsupportedSkills() {
  const el = document.getElementById("unsupportedSkills");
  if (!el) return;
  if (!ENERGY || !pokemonDB.length) { el.textContent = ""; return; }
  const energyGroups = new Map(), shardGroups = new Map();
  for (const p of pokemonDB) {
    if (!p.skillType || detectSkillKind(p)) continue;
    const g = p.skillType.includes("ゆめのかけら") ? shardGroups : energyGroups;
    if (!g.has(p.skillType)) g.set(p.skillType, []);
    g.get(p.skillType).push(p.name);
  }
  const line = ([s, names]) => `<div style="margin-bottom:5px;"><b style="color:var(--pks-text);">${esc(s)}</b>：${names.map(esc).join("、")}</div>`;
  let html = [...energyGroups].map(line).join("");
  if (shardGroups.size) html += `<div style="margin:8px 0 3px;">▼ ゆめのかけらを増やすスキル（エナジーに直結しないため計算対象外）</div>` + [...shardGroups].map(line).join("");
  el.innerHTML = html;
}

/* ===== 候補ポケモン ===== */
const DESEL_KEY = "pks_opt_deselected_v1";
function getDeselected() {
  try { return new Set(JSON.parse(localStorage.getItem(DESEL_KEY) || "[]")); } catch (e) { return new Set(); }
}
function setDeselected(set) {
  try { localStorage.setItem(DESEL_KEY, JSON.stringify([...set])); } catch (e) { /* 保存できなくても動作は続ける */ }
}
function getSelectedSaved() {
  const des = getDeselected();
  return savedPokemon.filter(s => !des.has(s.id) && pokemonDB.some(p => p.name === s.p));
}
function onCandToggle(id, checked) {
  const des = getDeselected();
  if (checked) des.delete(id); else des.add(id);
  setDeselected(des);
  updateCandCount();
}
function candSelectAll(flag) {
  setDeselected(flag ? new Set() : new Set(savedPokemon.map(s => s.id)));
  renderCandidateList();
}
function updateCandCount() {
  const el = document.getElementById("candCount");
  if (el) el.textContent = `候補 ${getSelectedSaved().length} 体 / 保存 ${savedPokemon.length} 体`;
}
function editCandidate(id) {
  const data = savedPokemon.find(s => s.id === id);
  if (!data) return;
  if (!applyPokemonData("newcard", data)) { showMsg("newcard_msg", "このポケモンはデータにありません", false); return; }
  const lab = document.getElementById("newcard_label");
  if (lab) lab.value = data.label;
  const box = document.getElementById("newCardBox");
  box?.classList.add("open");
  const ar = document.getElementById("newCardBox_arrow"); if (ar) ar.textContent = "▲";
  showMsg("newcard_msg", `「${data.label}」を編集中です。変更して「💾 保存」を押すと上書きされます`);
  document.getElementById("addPanel")?.scrollIntoView({ behavior: "smooth", block: "start" });
}
function renderCandidateList() {
  const box = document.getElementById("candList");
  if (!box) return;
  if (!savedPokemon.length) {
    box.innerHTML = `<div class="pks-saved-empty">まだポケモンが登録されていません。下の「ポケモンを追加・編集」から追加してください（食材シミュレーターで保存したポケモンも使えます）。</div>`;
  } else {
    const des = getDeselected();
    box.innerHTML = savedPokemon.map(s => `
      <div class="pks-cand">
        <label style="display:flex;align-items:center;gap:8px;flex:1;min-width:0;margin:0;cursor:pointer;">
          <input type="checkbox" ${des.has(s.id) ? "" : "checked"} onchange="onCandToggle('${esc(s.id)}', this.checked)">
          <span style="font-size:12.5px;color:var(--pks-text);font-weight:700;">${esc(s.label)}</span>
          <small>${esc(s.p)} Lv${s.lv} / スキルLv${s.sl}${s.sk ? " / " + esc(s.sk) : ""}</small>
        </label>
        <button class="pks-del-btn cancel" type="button" onclick="editCandidate('${esc(s.id)}')" style="min-width:52px;">編集</button>
      </div>`).join("");
  }
  updateCandCount();
}
// 保存データが変わったら、候補の一覧も更新する
{
  const _orig = renderSavedManager;
  renderSavedManager = function () { _orig(); renderCandidateList(); };
}

/* ===== 結果の表示 ===== */
const DAY_NAMES = ["月", "火", "水", "木", "金", "土", "日"];
const BLOCK_LABELS = ["朝〜昼", "昼〜夜", "睡眠中"];
function fmtE(v) { return Math.round(v).toLocaleString("ja-JP"); }
function roundToSum(vals) {
  const total = Math.round(vals.reduce((a, b) => a + b, 0));
  const fl = vals.map(v => Math.floor(v + 1e-9));
  let rem = total - fl.reduce((a, b) => a + b, 0);
  const fr = vals.map((v, i) => [v - fl[i], i]).sort((a, b) => b[0] - a[0]);
  for (let q = 0; q < rem && q < fr.length; q++) fl[fr[q][1]]++;
  return fl;
}
function roleTags(c) {
  const t = [];
  if (c.kind) t.push("スキルLv" + c.slEff);
  if (c.kind === "charge") t.push("自己回復");
  if (c.kind === "all") t.push(c.approx ? "全体回復（近似）" : "全体回復");
  if (c.kind === "bb") t.push(c.bbGreat > 1 ? "きのみバースト（大成功の期待値込み）" : "きのみバースト");
  if (c.kind === "bbGroup") t.push(c.skillType + "（きのみバースト" + (c.val > 0 ? "＋全体回復" : "") + "）");
  if (c.kind === "copy") t.push("スキルコピー");
  if (c.kind === "ingGet" || c.kind === "gift" || c.kind === "plus") t.push("食材ゲット");
  if (c.kind === "assist") t.push("食材ゲット＋大成功率");
  if (c.kind === "helpSup") t.push("おてつだい即完了");
  if (c.kind === "boost") t.push("全員のおてつだい即完了");
  if (c.skillType === "たくわえる") t.push("たくわえる（期待値）");
  if (c.kind === "heal2") t.push("2匹回復＋おてつだい完了");
  if (c.kind === "cheer") t.push("味方回復");
  if (c.kind === "cc") t.push("料理チャンス");
  if (c.kind === "pot") t.push("鍋容量アップ");
  if (c.kind === "ingsel") t.push("食材セレクト");
  if (c.kind === "eS" || c.kind === "eM" || c.kind === "eSR") t.push("エナジーチャージ");
  if (c.category === "食材") t.push("食材");
  if (c.category === "きのみ") t.push("きのみ");
  if (c.isMain) t.push("EXメイン");
  else if (c.isFav) t.push("好物");
  return t.join("・");
}

// 曜日ごとの編成の中に、朝・昼・夜の献立を入れて表示する
const MEAL_NAMES = ["朝", "昼", "夜"];
function scheduleHtml(sched, C, P, RR) {
  let html = "";
  for (let d = 0; d < 7; d++) {
    const parts = [];
    for (let b = 0; b < 3; b++) {
      const m = 3 * d + b, j = P ? P[m] : -1;
      parts.push(`<div class="pks-sched-line" style="color:var(--pks-star-soft);"><b>🍽 ${MEAL_NAMES[b]}</b>${j >= 0 ? esc(RR[j].label) : "なし（食材が足りない）"}</div>`);
      parts.push(`<div class="pks-sched-line"><b>${BLOCK_LABELS[b]}</b>${sched[m].map(i => esc(C[i].label)).join("、")}</div>`);
    }
    html += `<div class="pks-pb-card" style="margin-top:6px;"><div class="pks-pb-name">${DAY_NAMES[d]}</div>${parts.join("")}</div>`;
  }
  return `<div class="pks-sched-grid">${html}</div>`;
}

/* ===== 食材の集計表（どの個体が、どの食材を1週間で何個集めるか）===== */
function ingTableHtml(search, C, set, dish, plan) {
  if (dish.status !== "optimal") return "";
  const simT = simulate(search.best, C, set, true);
  const cols = C.map((c, i) => i).filter(i => simT.onHours[i] > 0);
  const useStock = set.stockTotal > 0 && dish.stock;
  const usedR = new Float64Array(KN), usedE = new Float64Array(KN);   // 使用：レシピ食材（必須）／すきま食材（なべの余り枠）
  for (const pl of plan) for (let k = 0; k < KN; k++) usedR[k] += pl.n * dish.R[pl.j].need[k];   // 表示している21食を作るのに、最低限必要な個数
  for (let k = 0; k < KN; k++) usedE[k] += dish.extra[k];
  const rows = [];
  for (let k = 0; k < KN; k++) {
    const per = cols.map(i => simT.by[i][k]);
    const st = useStock ? dish.stock[k] : 0;
    const total = per.reduce((a, b) => a + b, 0) + st;
    if (total < 0.5 && usedR[k] + usedE[k] < 0.5) continue;
    rows.push({ k, per, st, total, usedR: usedR[k], usedE: usedE[k], short: usedR[k] - total });
  }
  if (!rows.length) return "";
  rows.sort((a, b) => b.total - a.total);
  const f = v => v < 0.5 ? "–" : Math.round(v).toLocaleString("ja-JP");
  const stk = "position:sticky;left:0;z-index:1;background:#2b2152;box-shadow:1px 0 0 rgba(169,142,232,0.3);min-width:84px;";
  const th = "padding:4px 6px;text-align:right;font-weight:700;color:var(--pks-text-dim);border-bottom:1px solid var(--pks-border);white-space:nowrap;vertical-align:bottom;";
  const td = "padding:4px 6px;text-align:right;color:var(--pks-text);border-bottom:1px solid rgba(169,142,232,0.12);white-space:nowrap;";
  const colTot = cols.map((i, ci) => rows.reduce((a, r) => a + r.per[ci], 0));
  const stTot = rows.reduce((a, r) => a + r.st, 0);
  let h = `<div class="pks-result-section-title">食材の集計（1週間・個）</div>
    <div style="overflow-x:auto;"><table style="border-collapse:separate;border-spacing:0;font-size:11px;min-width:100%;">
    <thead><tr><th style="${th}text-align:left;${stk}z-index:2;">食材</th>${cols.map(i => `<th style="${th}max-width:84px;white-space:normal;">${esc(C[i].label)}</th>`).join("")}${useStock ? `<th style="${th}">備蓄</th>` : ""}<th style="${th}">合計</th><th style="${th}">使用<br>必須</th><th style="${th}">使用<br>すきま</th></tr></thead><tbody>`;
  for (const r of rows) {
    h += `<tr><td style="${td}text-align:left;${stk}">${esc(ING_NAMES[r.k])}</td>${r.per.map(v => `<td style="${td}">${f(v)}</td>`).join("")}${useStock ? `<td style="${td}color:var(--pks-purple);">${f(r.st)}</td>` : ""}<td style="${td}color:${r.short > 0.5 ? "var(--pks-red)" : "var(--pks-green)"};font-weight:700;">${f(r.total)}</td><td style="${td}color:var(--pks-text-dim);">${f(r.usedR)}</td><td style="${td}color:var(--pks-text-dim);">${f(r.usedE)}</td></tr>`;
  }
  h += `<tr><td style="${td}text-align:left;font-weight:700;${stk}">計</td>${colTot.map(v => `<td style="${td}font-weight:700;">${f(v)}</td>`).join("")}${useStock ? `<td style="${td}font-weight:700;color:var(--pks-purple);">${f(stTot)}</td>` : ""}<td style="${td}font-weight:700;color:var(--pks-green);">${f(rows.reduce((a, r) => a + r.total, 0))}</td><td style="${td}font-weight:700;color:var(--pks-text-dim);">${f(rows.reduce((a, r) => a + r.usedR, 0))}</td><td style="${td}font-weight:700;color:var(--pks-text-dim);">${f(rows.reduce((a, r) => a + r.usedE, 0))}</td></tr>`;
  h += `</tbody></table></div>
    ${rows.some(r => r.short > 0.5) ? `<p class="pks-note" style="margin:6px 0 0;color:var(--pks-red);">⚠ 合計が赤い食材は、使用 必須より、集める数・備蓄が足りません：${rows.filter(r => r.short > 0.5).map(r => `${esc(ING_NAMES[r.k])}（あと${Math.ceil(r.short - 1e-9)}個）`).join("、")}。</p>` : ""}
    <p class="pks-note" style="margin:6px 0 0;">「使用 必須」は、上に表示した21食（整数）のレシピを作るのに必要な数です。「合計」（集める数＋備蓄）が必ずこれ以上になるように、料理を決めています。「使用 すきま」は、なべの余り枠に追加食材（すきま食材）として入れる数です。「合計」より使用の合計が少ない分は余ります。おてつだいの即完了で得た食材は、おてつだいを受けたポケモンの欄に入れています。食材ゲットSなどのランダムな食材は、全食材に均等に配分する近似です。</p>`;
  return h;
}

function renderOptResult(search, C, set, R, warnings) {
  const host = document.getElementById("optResult");
  const best = search.bestEv, base0 = search.baseline || search.bestEv;
  // 食材が集まる時間を考えて、「その食事の時点までに集まった食材（＋備蓄）」だけで作れる献立にする
  const tl = timelinePlan(search.best, C, set, R, best, 30000);
  const tlBase = (search.baselineSched && search.baselineSched !== search.best) ? timelinePlan(search.baselineSched, C, set, R, base0, 8000) : tl;
  const sim = tl.sim, dish = tl.dish;
  const bestTotal = sim.berryE + sim.skillE + dish.value;
  const baseTotal = tlBase.sim.berryE + tlBase.sim.skillE + tlBase.dish.value;
  const gain = baseTotal > 0 ? (bestTotal / baseTotal - 1) * 100 : 0;
  let html = `<div class="pks-panel">
    <div class="pks-panel-title">⚡ 提案結果</div>
    <div class="pks-surplus">
      <div class="pks-surplus-label">週間エナジー（提案どおりに進めた場合の目安）</div>
      <div class="pks-surplus-val">${fmtE(bestTotal)}</div>
      <div class="pks-surplus-desc">最も良い「${set.teamSize}体固定の編成」 ${fmtE(baseTotal)} に対して ${gain >= 0 ? "+" : ""}${gain.toFixed(1)}%</div>
    </div>
    <div class="pks-result-section-title">内訳</div>
    <div class="pks-pb-row"><span class="pks-pb-ing">きのみ</span><span class="pks-pb-val">${fmtE(sim.berryE)}</span></div>
    <div class="pks-pb-row"><span class="pks-pb-ing">スキル（エナジーチャージ）</span><span class="pks-pb-val">${fmtE(sim.skillE)}</span></div>
    <div class="pks-pb-row"><span class="pks-pb-ing">料理（レシピ食材）</span><span class="pks-pb-val">${fmtE(dish.recipeVal || 0)}</span></div>
    <div class="pks-pb-row"><span class="pks-pb-ing">追加食材（なべの余り枠）</span><span class="pks-pb-val">${fmtE(dish.extraVal || 0)}</span></div>`;

  const dayTot = DAY_NAMES.map((_, d) => sim.dayE[d] + dish.mealE[3 * d] + dish.mealE[3 * d + 1] + dish.mealE[3 * d + 2]);
  html += dailyHtml(dayTot);
  html += `<div class="pks-result-section-title">曜日ごとの編成と献立（${set.teamSize}枠・同じ時間帯のポケモンは同時に編成）</div>
    <p class="pks-note" style="margin:0 0 4px;">各ごはんは、その時点までに集まった食材（と週末備蓄）だけで作れます。ごはんの下の編成が集めた食材は、次のごはん以降に使います。</p>
    ${scheduleHtml(search.best, C, dish.P, dish.R)}`;

  const rows = C.map((c, i) => ({ c, h: sim.onHours[i], e: sim.onHours[i] > 0 ? sim.eSum[i] / sim.onHours[i] : 0, n: sim.helpsTot[i] }))
    .filter(r => r.h > 0).sort((a, b) => b.h - a.h);
  html += `<div class="pks-result-section-title">ポケモン別（週の編成時間・げんき・お手伝い）</div>`;
  html += rows.map(r => `<div class="pks-pb-card" style="margin-top:6px;">
      <div class="pks-pb-name">${esc(r.c.label)}<span style="font-size:10px;color:var(--pks-text-dim);margin-left:6px;">${esc(roleTags(r.c))}</span></div>
      <div class="pks-pb-row"><span class="pks-pb-ing">編成時間</span><span class="pks-pb-val">${r.h.toFixed(0)}時間（週の${(r.h / 168 * 100).toFixed(0)}%）</span></div>
      <div class="pks-pb-row"><span class="pks-pb-ing">編成中の平均げんき</span><span class="pks-pb-val">${r.e.toFixed(0)}</span></div>
      <div class="pks-pb-row"><span class="pks-pb-ing">お手伝い回数</span><span class="pks-pb-val">${Math.round(r.n)}回</span></div>
    </div>`).join("");

  {
    const RR = dish.R, P = dish.P;
    const cnt = new Map();
    P.forEach(j => { if (j >= 0) cnt.set(j, (cnt.get(j) || 0) + 1); });
    const plan = [...cnt].map(([j, n]) => ({ j, n }));   // 食材の集計表の「使用 必須」は、この整数の献立から数える
    const planned = P.filter(j => j >= 0).length;
    const grp = (ms, head) => {
      const c = new Map();
      ms.forEach(m => { if (P[m] >= 0) c.set(P[m], (c.get(P[m]) || 0) + 1); });
      const lines = [...c].sort((a, b) => dish.Edish[b[0]] - dish.Edish[a[0]]).map(([j, n]) => `${esc(RR[j].label)} ×${n}`);
      const p = ms.reduce((a, m) => a + dish.gs.p[m], 0) / ms.length, cap = ms.reduce((a, m) => a + dish.caps[m], 0) / ms.length;
      return `<div class="pks-pb-card" style="margin-top:6px;">
        <div class="pks-pb-name">${head}</div>
        <div style="font-size:11px;color:var(--pks-text-dim);margin-bottom:4px;">大成功率 約${(p * 100).toFixed(0)}% ／ なべ容量 約${Math.round(cap)}個</div>
        <div style="font-size:12px;line-height:1.8;color:var(--pks-text);">${lines.length ? lines.join("<br>") : "作れる料理がありません（なべ容量や食材が不足）"}</div></div>`;
    };
    html += `<div class="pks-result-section-title">作る料理（21食）</div>${grp([18, 19, 20], "日曜の3食（大成功で3倍）")}${grp(Array.from({ length: 18 }, (_, m) => m), "月〜土の18食")}`;
    html += ingTableHtml(search, C, set, dish, plan);
    const fmtList = arr => arr.map((v, k) => [v, k]).filter(x => x[0] >= 0.5).sort((a, b) => b[0] - a[0]).map(x => `${esc(ING_NAMES[x[1]])} ${Math.round(x[0])}個`).join("、");
    const exList = fmtList(dish.extra), stList = fmtList(dish.stock);
    if (exList) html += `<div class="pks-result-section-title">追加食材として入れる食材（なべの余り枠）</div><div class="pks-extra-item">${exList}</div>`;
    if (set.stockTotal > 0 && !set.stockManual) html += `<div class="pks-result-section-title">週末備蓄（${set.stockN}個）の内訳の提案</div><div class="pks-extra-item">${stList || "備蓄は使いません"}</div>`;
    if (planned < 20.5) warnings.push(`その食事の時点までに集まった食材が足りず、${planned}食分しか作れません。週末備蓄を増やすか、食材を集める編成・なべ容量を見直してください`);
  }

  const notes = [
    "げんきは、チームにいる間10分ごとに1減り、ボックスでは減りません。起床時に回復するのは睡眠中にチームにいたポケモンだけ（睡眠スコア100）という前提です",
    "げんきの帯ごとの速度倍率は、設定した値（0.45／0.52／0.58／0.66／0で1.0）を使っています",
    "なべ容量は「(基本容量×日曜2倍＋料理パワーアップS)×キャンプチケット1.5倍」で計算し、容量を超える食材数のレシピは作れません。料理パワーアップSは次の料理だけに効き、料理のたびにリセットされます（期待値で計算）",
    "最終エナジーは「(レシピ画面のエナジー＋追加食材の基礎エナジー)×フィールドボーナス×イベントボーナス」で、大成功は2倍（日曜3倍）がかかります。食材の数ボーナスとレシピレベルは、レシピ食材だけにかかります",
    "回復スキル・料理チャンスS・料理パワーアップS・エナジーチャージ・食材セレクト・きのみバースト系（ばけのかわ・りゅうせいぐん・みかづきのいのり含む）を反映しています。ミミッキュは大成功（3倍）が18%で起きる前提の期待値、ラティオスはドラゴンタイプの種類数とラティアスの編成、クレセリアはエスパータイプの種類数で獲得数が増えます。それ以外のスキル（保留中のゆびをふる・きのみゾーンを含む）は含めていません（ページ下部の一覧を参照）。バリヤード・メタモンは、チームの他のポケモンからランダムにコピーする期待値（スキルレベルは自身の値）で計算しています",
    "ごはんは、起床後1時間・7時間・13時間に作る想定です。その時点までに集まった食材（期待値）と週末備蓄の合計が、それまでに使う食材の合計以上になるように、料理を決めています。月曜の朝は、集まった食材が少ないため、備蓄がないと作れないことがあります。最終日（日曜）の夜に集めた食材は、料理に使えません",
    "編成の探索は、食材が集まる時間を考えない近似で行い、そのあとで、時間を考えた献立を作っています。そのため、編成は最適とは限りません",
    "食材ゲットSなどランダムな食材は期待値のため、実際の獲得数とはずれることがあります",
    "結果は目安です。実際のゲームとは差が出る場合があります"
  ];
  if (set.ex.mode !== "normal") notes.push(`EXモード（${set.ex.mode === "cyan" ? "シアンの砂浜EX" : "ワカクサ本島EX"}）：メイン=${set.ex.main}、サブ=${set.ex.sub1}・${set.ex.sub2}。好物以外のポケモンはお手伝い時間が長くなります`);
  const all = notes.concat(warnings);
  html += `<div class="pks-extra-item" style="margin-top:12px;">${all.map(n => "・" + esc(n)).join("<br>")}</div></div>`;
  host.innerHTML = html;
  saveResult(html); syncActuals();
  host.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ===== 仕上げ：使われているポケモンを1体ずつ別の候補に入れ替えて、厳しい評価で比べ直す ===== */
// 探索は「週に集めた食材をどの食事にも使える」という簡易な評価で編成を選ぶため、最終の献立（その食事の時点までに集まった食材だけで作る）では
// かえって弱い編成になることがある。そこで、最後に厳しい評価で入れ替えを試し、上がるものだけを採用する
function* refineGen(search, C, set, R) {
  const n = C.length;
  const size = Math.max(1, Math.min(set.teamSize || TEAM_SIZE, n));
  if (n <= size) return;
  const strict = sc => {
    const ev = evaluatePlan(sc, C, set, R);
    const tl = timelinePlan(sc, C, set, R, ev, 1200);
    return tl.sim.berryE + tl.sim.skillE + tl.dish.value;
  };
  const swapAll = (sc, x, y, filler) => sc.map(blk => {
    const b = blk.slice(), ix = b.indexOf(x);
    if (ix < 0) return b;
    if (!b.includes(y)) { b[ix] = y; return b; }
    const f = filler.find(z => z !== x && !b.includes(z));
    if (f !== undefined) b[ix] = f;
    return b;
  });
  const sameSched = (a, b) => a.every((blk, i) => blk.every((v, q) => v === b[i][q]));
  let cur = search.best.map(a => a.slice());
  let curS = strict(cur);
  const startS = curS;
  yield 0;
  for (let round = 0; round < 3; round++) {
    const use = new Array(n).fill(0);
    for (const blk of cur) for (const i of blk) use[i]++;
    const used = [], filler = [];
    for (let i = 0; i < n; i++) if (use[i] > 0) used.push(i);
    for (let i = 0; i < n; i++) filler.push(i);
    filler.sort((a, b) => use[b] - use[a] || a - b);
    const variants = [];
    for (let u = 0; u < used.length; u++) {
      const x = used[u], cheap = [];
      for (let y = 0; y < n; y++) {
        if (y === x) continue;
        const sc = swapAll(cur, x, y, filler);
        if (sameSched(sc, cur)) continue;
        cheap.push({ sc, t: evaluatePlan(sc, C, set, R).total });
        if (cheap.length % 4 === 0) yield (round + (u / used.length) * 0.5) / 3;
      }
      cheap.sort((a, b) => b.t - a.t);
      for (const v of cheap.slice(0, 2)) variants.push(v.sc);
      yield (round + ((u + 1) / used.length) * 0.5) / 3;
    }
    let bestSc = null, bestS = curS;
    for (let v = 0; v < variants.length; v++) {
      const s = strict(variants[v]);
      if (s > bestS) { bestS = s; bestSc = variants[v]; }
      yield (round + 0.5 + ((v + 1) / variants.length) * 0.5) / 3;
    }
    if (!bestSc || bestS < curS * 1.0005) break;   // 上がり幅が小さいなら採用しない
    cur = bestSc; curS = bestS;
  }
  if (curS > startS * 1.0005) {
    search.best = cur;
    search.bestEv = evaluatePlan(cur, C, set, R);
    search.refinedGain = (curS / startS - 1) * 100;
  }
}

/* ===== 編成の探索（固定編成の山登り → 有力候補に絞った組み合わせ探索 → 仕上げ）===== */
// 候補が多いと、ランダムな入れ替えだけでは、よい組み合わせにたどり着きにくい。
// ①まず、5体固定の編成を「全部の入れ替え」から一番よいものを選ぶ山登りで求める（複数回）
// ②その編成と、入れ替えると効果が高い候補だけに絞って、時間帯ごとの入れ替えを探す
// ③最後に、厳しい評価で、1体ずつ入れ替えを試す（仕上げ）
// 主要な役：好物のきのみ・食材とくい・料理チャンス・げんき回復（オール／みかづきのいのり）
function isCoreRole(c) {
  return (c.category === "きのみ" && c.isFav) || c.category === "食材" || c.kind === "cc" || c.kind === "all" || (c.kind === "bbGroup" && c.val > 0);
}
function* fullGen(C, set, R, effort, out) {
  const nAll = C.length, size = Math.max(1, Math.min(set.teamSize || TEAM_SIZE, nAll));
  // 探索の範囲：主要な役の候補が5体以上いれば、まず「固定の5体」をその候補だけから選ぶ。そのあとの入れ替えの探索は、全候補を対象にする
  let base = C.map((_, i) => i);
  out.coreCount = 0;
  if (set.scope !== "all") {
    const core = base.filter(i => isCoreRole(C[i]));
    if (core.length >= size && core.length < nAll) { base = core; out.coreCount = core.length; }
  }
  const n = base.length;
  const rnd = makeRng(20261110);
  const fixed = team => Array.from({ length: 21 }, () => team.slice());
  const evalTeam = team => evaluatePlan(fixed(team), C, set, R).total;   // team は全候補の番号
  let team, teamV, evals = 0;
  if (n <= size) {
    team = base.slice(0, size);
    teamV = evalTeam(team);
  } else {
    const restarts = Math.max(1, Math.round(2 * effort));
    const est = restarts * 4 * (n - size) * size + (nAll - size) * size;
    for (let r = 0; r < restarts; r++) {
      const idx = base.slice();
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      let t = idx.slice(0, size), v = evalTeam(t);
      for (let pass = 0; pass < 15; pass++) {
        let bv = v, bm = null;
        for (let pos = 0; pos < size; pos++) for (const y of base) {
          if (t.includes(y)) continue;
          const t2 = t.slice(); t2[pos] = y;
          const v2 = evalTeam(t2); evals++;
          if (v2 > bv * (1 + 1e-9)) { bv = v2; bm = [pos, y]; }
          if (evals % 3 === 0) yield { p: Math.min(0.3, 0.3 * evals / est), msg: out.coreCount ? "主要な役の候補で、固定の5体を探しています…" : "固定の5体を探しています…" };
        }
        if (!bm) break;
        t[bm[0]] = bm[1]; v = bv;
      }
      if (!team || v > teamV) { team = t.slice(); teamV = v; }
    }
  }
  // 各候補（全候補）を、いまの5体の誰かと入れ替えたときの、一番よい値
  const scoreY = new Array(nAll).fill(-Infinity);
  if (nAll > size) {
    for (let pos = 0; pos < size; pos++) for (let y = 0; y < nAll; y++) {
      if (team.includes(y)) continue;
      const t2 = team.slice(); t2[pos] = y;
      const v2 = evalTeam(t2); evals++;
      if (v2 > scoreY[y]) scoreY[y] = v2;
      if (evals % 3 === 0) yield { p: Math.min(0.38, 0.3 + 0.08 * Math.min(1, evals / (evals + 1))), msg: "有力な候補を選んでいます…" };
    }
  }
  const others = [];
  for (let y = 0; y < nAll; y++) if (!team.includes(y)) others.push(y);
  others.sort((a, b) => scoreY[b] - scoreY[a]);
  others.length = Math.min(others.length, Math.max(8, Math.ceil(nAll * 0.25)));
  const poolIdx = team.concat(others);
  const Cp = poolIdx.map(i => C[i]);
  const sp = createSearch(Cp, set, R, { init: team.map((_, k) => k), phase1Iters: Math.max(1, Math.round(100 * effort)), phase2Iters: Math.max(1, Math.round(1500 * effort)), seed: 20261110 });
  while (!sp.done) {
    sp.step(3);
    yield { p: 0.4 + 0.4 * sp.progress(), msg: "時間帯ごとの入れ替えを探しています…" };
  }
  out.best = sp.best.map(b => b.map(k => poolIdx[k]));
  out.bestEv = evaluatePlan(out.best, C, set, R);
  out.baselineSched = fixed(team);
  out.baseline = evaluatePlan(out.baselineSched, C, set, R);
  const g = refineGen(out, C, set, R);   // 仕上げ：厳しい評価で、全候補との1体ずつの入れ替えを試す
  for (let r = g.next(); !r.done; r = g.next()) yield { p: 0.8 + 0.2 * Math.min(1, r.value), msg: "仕上げ：全候補で入れ替えを試しています…" };
  out.done = true;
}

// 「両方試す」：主要な役から始める探索と、全候補から始める探索を両方行い、厳しい評価でよいほうを採用する
function strictTotal(sc, C, set, R) {
  const ev = evaluatePlan(sc, C, set, R);
  const tl = timelinePlan(sc, C, set, R, ev, 1200);
  return tl.sim.berryE + tl.sim.skillE + tl.dish.value;
}
function* bothGen(C, set, R, effort, out) {
  const a = {}, b = {};
  for (const r of fullGen(C, Object.assign({}, set, { scope: "core" }), R, effort, a)) yield { p: r.p * 0.48, msg: "（1/2）" + r.msg };
  for (const r of fullGen(C, Object.assign({}, set, { scope: "all" }), R, effort, b)) yield { p: 0.48 + r.p * 0.48, msg: "（2/2）" + r.msg };
  const w = strictTotal(a.best, C, set, R) >= strictTotal(b.best, C, set, R) ? a : b;
  yield { p: 0.99, msg: "よいほうを選んでいます…" };
  Object.assign(out, w);
  out.done = true;
}

/* ===== スクリーンショット／テキストから、レシピレベルと備蓄食材を読み込む ===== */
// 文字認識（Tesseract.js）はこの端末のブラウザ内で動く。画像はどこにも送らない（認識用のプログラムとデータだけ、CDNから読み込む）
// 画面全体を読むのではなく、色で料理カード・食材のマスを見つけて、1つずつ切り出して読む（読み間違いを減らすため）
const OCR_JS_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
function ocrNorm(s) {
  return String(s || "").normalize("NFKC")
    .replace(/[\u30A1-\u30F6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))   // カタカナ→ひらがな
    .replace(/[—―－−一‐-]/g, "ー").replace(/[\s・.,，、。:：_~〜'’"“”()（）\[\]]/g, "").toLowerCase();
}
function ocrLev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
// 名前の候補の中から、いちばん近いものを探す。途中で切れた名前（2行に分かれた名前の1行目）も、前方一致として扱う
function ocrBestMatch(text, names) {
  const nt = ocrNorm(text);
  if (nt.length < 3) return null;
  let best = null;
  names.forEach((name, i) => {
    const nn = ocrNorm(name);
    let sc = 1 - ocrLev(nt, nn) / Math.max(nt.length, nn.length);
    if (nt.length >= 4 && nn.length > nt.length && nn.startsWith(nt)) sc = Math.max(sc, 0.85);
    if (nn.length >= 5 && nt.length > nn.length && nt.includes(nn)) sc = Math.max(sc, 0.9);
    if (!best || sc > best.score || (sc === best.score && nn.length < best.len)) best = { i, score: sc, len: nn.length };
  });
  return best && best.score >= 0.72 ? best : null;
}
function ocrDigits(s) { return String(s).replace(/[Oo〇]/g, "0").replace(/[lI|｜]/g, "1"); }

// ===== 画像の中から、料理カード・食材のマスを見つける（色で探す。文字は読まない）=====
function ocrBlobs(px, W, H, pred) {
  const N = W * H, mask = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const o = i * 4; if (pred(px[o], px[o + 1], px[o + 2])) mask[i] = 1; }
  const seen = new Uint8Array(N), boxes = [], stack = [];
  for (let s = 0; s < N; s++) {
    if (!mask[s] || seen[s]) continue;
    let x0 = W, y0 = H, x1 = 0, y1 = 0, area = 0;
    stack.length = 0; stack.push(s); seen[s] = 1;
    while (stack.length) {
      const p = stack.pop(), x = p % W, y = (p - x) / W;
      area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack.push(p - 1); }
      if (x < W - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack.push(p + 1); }
      if (y > 0 && mask[p - W] && !seen[p - W]) { seen[p - W] = 1; stack.push(p - W); }
      if (y < H - 1 && mask[p + W] && !seen[p + W]) { seen[p + W] = 1; stack.push(p + W); }
    }
    boxes.push({ x0, y0, x1: x1 + 1, y1: y1 + 1, area });
  }
  return boxes;
}
// 料理カード：左上のオレンジ色の「Lv.○○」タグを手がかりに、名前・エナジーの位置を決める
function ocrDetectRecipeCards(px, W, H) {
  const s = W / 750;
  const tags = ocrBlobs(px, W, H, (r, g, b) => Math.abs(r - 254) < 9 && Math.abs(g - 187) < 16 && Math.abs(b - 68) < 26)
    .filter(t => { const w = t.x1 - t.x0, h = t.y1 - t.y0; return w >= 50 * s && w <= 110 * s && h >= 20 * s && h <= 44 * s && t.x0 < 0.4 * W && t.area > 0.45 * w * h; })
    .sort((a, b) => a.y0 - b.y0);
  // 画面の端で切れているカード（下の縁が見えない）は、名前もエナジーも欠けているので、読まない
  const complete = tags.filter(t => {
    const x = Math.round(0.53 * W);
    for (let y = Math.round(t.y0 + 120 * s); y <= Math.round(t.y0 + 146 * s) && y < H; y++) {
      const o = (y * W + x) * 4;
      if (px[o] > 225 && px[o + 1] >= 150 && px[o + 1] <= 205 && px[o + 2] < 95) return true;
    }
    return false;
  });
  return complete.map(t => {
    // エナジーのタグ：左の炎マークの右端から、数字を読む（桁数が多いと、数字が炎のすぐ近くから始まるため、固定の位置では1桁目が欠ける）
    const ex0 = Math.round(0.73 * W), ex1 = Math.round(0.896 * W), ey0 = Math.round(t.y0 + 2 * s), ey1 = Math.round(t.y0 + 38 * s);
    const cols = [];
    for (let x = ex0; x < ex1; x++) {
      let hit = false;
      for (let y = ey0; y < ey1 && !hit; y++) { const o = (y * W + x) * 4; if (Math.min(px[o], px[o + 1], px[o + 2]) > 215) hit = true; }
      cols.push(hit);
    }
    const runs = []; let st = -1, last = -10;
    for (let i = 0; i < cols.length; i++) {
      if (!cols[i]) continue;
      if (st < 0) st = i; else if (i - last > 3) { runs.push([st, last]); st = i; }
      last = i;
    }
    if (st >= 0) runs.push([st, last]);
    const flame = runs.find(r => r[0] + ex0 >= ex0 + 8 * s);   // 左端のタグの縁を飛ばして、最初の白いかたまり＝炎
    const dx0 = flame ? ex0 + flame[1] + Math.round(3 * s) : Math.round(0.742 * W + 33 * s);
    return {
      lv: { x0: t.x0, y0: t.y0, x1: t.x1, y1: t.y1 },
      name: { x0: Math.round(t.x1 + 18 * s), y0: Math.round(t.y0 + 14 * s), x1: Math.round(0.73 * W), y1: Math.round(t.y0 + 86 * s) },
      energy: { x0: dx0, y0: ey0, x1: ex1, y1: ey1 }
    };
  });
}
// 食材のマス：薄い黄色の丸を手がかりに、個数（丸の右下）と名前（丸の下）の位置を決める
function ocrDetectBagCells(px, W, H) {
  const s = W / 750;
  const circles = ocrBlobs(px, W, H, (r, g, b) => r >= 246 && g >= 236 && g <= 254 && b >= 200 && b <= 234 && r - b >= 16)
    .filter(c => { const w = c.x1 - c.x0, h = c.y1 - c.y0; return w >= 100 * s && w <= 165 * s && h >= 100 * s && h <= 165 * s && Math.abs(w - h) < 25 * s; })
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  return circles.map(c => {
    const w = c.x1 - c.x0;
    return {
      circle: { x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 },
      count: { x0: Math.round(c.x0 + 0.56 * w), y0: Math.round(c.y1 - 0.34 * w), x1: Math.round(c.x1 + 0.12 * w), y1: Math.round(c.y1 + 0.02 * w) },
      name: { x0: Math.round(c.x0 - 0.17 * w), y0: Math.round(c.y1 + 0.06 * w), x1: Math.round(c.x1 + 0.17 * w), y1: Math.round(c.y1 + 0.78 * w) }
    };
  });
}

// 料理は、エナジー（レベルとレシピで決まる）から特定する。名前の読み取りと、Lvの読み取りは、補助に使う。
// 1桁くらい読み間違えても、レベルが分かっていれば、いちばん近い（料理, レベル）を探せる
function ocrExpectedEnergy(r, lv) { return r.lv0 + Math.round(r.lv0 * ENERGY.recipeLevelBonusPercent[lv - 1] / 100); }
function ocrIdentifyRecipe(rec, recNames, energy, nameText, lvNum) {
  const nbRaw = nameText ? ocrBestMatch(nameText, recNames) : null;
  const nb = nbRaw && nbRaw.score >= 0.8 ? nbRaw : null;            // 名前は、かなり似ているときだけ信用する
  const hasE = energy >= 300, es = String(energy);
  const lvOk = lvNum >= 1 && lvNum <= 70;
  const exact = (r, tol) => {                                       // その料理で、エナジーが合うレベル
    let best = null;
    for (let lv = 1; lv <= 70; lv++) {
      const d = Math.abs(ocrExpectedEnergy(rec[r], lv) - energy);
      if (d <= tol && (!best || d < best.d)) best = { lv, d };
    }
    return best ? best.lv : null;
  };
  if (hasE) {
    if (nb) { const lv = exact(nb.i, 1); if (lv) return { r: nb.i, lv, how: "名前＋エナジー", sure: true }; }
    let cands = [];
    for (const tol of [0, 1]) {                                     // まず、ぴったり。なければ1ずれまで
      for (let r = 0; r < rec.length; r++) { const lv = exact(r, tol); if (lv) cands.push({ r, lv }); }
      if (cands.length) break;
    }
    if (cands.length) {
      const byLv = lvOk ? cands.filter(c => c.lv === lvNum) : [];
      const pick = byLv.length ? byLv : cands;
      if (new Set(pick.map(c => c.r)).size === 1) return { r: pick[0].r, lv: pick[0].lv, how: "エナジー", sure: true };
      if (nb && pick.some(c => c.r === nb.i)) return { r: nb.i, lv: pick.find(c => c.r === nb.i).lv, how: "エナジー＋名前", sure: true };
    }
    // 数字を1桁読み間違えていても、レベルが分かっていれば探せる
    if (lvOk && es.length >= 3) {
      const near = [];
      for (let r = 0; r < rec.length; r++) {
        const d = ocrLev(String(ocrExpectedEnergy(rec[r], lvNum)), es);
        if (d <= 1) near.push({ r, d });
      }
      near.sort((a, b) => a.d - b.d);
      if (near.length === 1 || (near.length > 1 && near[0].d < near[1].d)) return { r: near[0].r, lv: lvNum, how: "エナジー（1桁の読み違いを補正）", sure: false };
      if (nb && near.some(c => c.r === nb.i)) return { r: nb.i, lv: lvNum, how: "名前＋エナジー（補正）", sure: false };
    }
  }
  if (nb && lvOk && !hasE) return { r: nb.i, lv: lvNum, how: "名前＋Lv", sure: false };   // エナジーが読めなかったときだけ
  return null;
}
// 特定できなかったカードの、おすすめの料理（レベルが分かっていて、エナジーが5%以内で近いもの）
function ocrSuggest(rec, energy, lvNum) {
  if (!(energy >= 300) || !(lvNum >= 1 && lvNum <= 70)) return -1;
  let best = -1, bd = Infinity;
  for (let r = 0; r < rec.length; r++) {
    const d = Math.abs(ocrExpectedEnergy(rec[r], lvNum) - energy) / energy;
    if (d < bd) { bd = d; best = r; }
  }
  return bd <= 0.05 ? best : -1;
}

/* --- 切り出し・文字認識 --- */
// 切り出した範囲を、文字が黒・背景が白の2値画像にして、拡大する（読み取りやすくするため）
function ocrCropCanvas(px, W, box, mode, targetH) {
  const w = Math.max(1, box.x1 - box.x0), h = Math.max(1, box.y1 - box.y0);
  const src = document.createElement("canvas"); src.width = w; src.height = h;
  const sctx = src.getContext("2d"), id = sctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = ((box.y0 + y) * W + box.x0 + x) * 4, r = px[o], g = px[o + 1], b = px[o + 2];
    const dark = mode === "dark" ? (0.299 * r + 0.587 * g + 0.114 * b < 140) : !(Math.min(r, g, b) > 215);
    const v = dark ? 0 : 255, q = (y * w + x) * 4;
    id.data[q] = id.data[q + 1] = id.data[q + 2] = v; id.data[q + 3] = 255;
  }
  sctx.putImageData(id, 0, 0);
  const f = Math.max(1, targetH / h), pad = 14;
  const out = document.createElement("canvas");
  out.width = Math.round(w * f) + pad * 2; out.height = Math.round(h * f) + pad * 2;
  const octx = out.getContext("2d");
  octx.fillStyle = "#fff"; octx.fillRect(0, 0, out.width, out.height);
  octx.imageSmoothingEnabled = true;
  octx.drawImage(src, pad, pad, Math.round(w * f), Math.round(h * f));
  return out;
}
async function ocrLoadPixels(file) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("画像を開けませんでした")); im.src = url; });
  const c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const cx = c.getContext("2d"); cx.drawImage(img, 0, 0);
  URL.revokeObjectURL(url);
  return { px: cx.getImageData(0, 0, c.width, c.height).data, W: c.width, H: c.height };
}

/* --- 画面 --- */
let ocrState = { recipes: {}, stock: {}, debug: [], unknown: [] };
function setOcrMsg(t, ok = true) { const el = document.getElementById("ocrMsg"); if (el) { el.textContent = t; el.style.color = ok ? "var(--pks-green)" : "var(--pks-red)"; } }
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = OCR_JS_URL; s.onload = res;
    s.onerror = () => rej(new Error("文字認識のプログラムを読み込めませんでした（ネットワークをご確認ください）"));
    document.head.appendChild(s);
  });
}
async function runOcr() {
  const files = [...(document.getElementById("ocrFiles")?.files || [])];
  if (!files.length) { setOcrMsg("スクリーンショットを選んでください", false); return; }
  if (!ENERGY) { setOcrMsg("エナジーデータを読み込めていません。ページを再読み込みしてください", false); return; }
  const btn = document.getElementById("ocrBtn");
  btn.disabled = true;
  ocrState = { recipes: {}, stock: {}, debug: [], unknown: [] };
  const recNames = RECIPES.map(r => r.jp);
  let wEng = null, wJpn = null;
  try {
    setOcrMsg("文字認識の準備をしています（初回は数MBの読み込みがあります）…");
    await loadTesseract();
    wEng = await Tesseract.createWorker("eng");
    await wEng.setParameters({ tessedit_pageseg_mode: "7", tessedit_char_whitelist: "0123456789xX×,.Lv" });
    wJpn = await Tesseract.createWorker("jpn");
    await wJpn.setParameters({ tessedit_pageseg_mode: "6" });
    const digits = async (px, W, box, mode) => (await wEng.recognize(ocrCropCanvas(px, W, box, mode, 90))).data.text.trim();
    const jtext = async (px, W, box) => (await wJpn.recognize(ocrCropCanvas(px, W, box, "dark", 80))).data.text.replace(/\s+/g, "");
    let unknown = 0, found = 0;
    for (let i = 0; i < files.length; i++) {
      setOcrMsg(`${i + 1}/${files.length}枚目を読み取っています…`);
      const { px, W, H } = await ocrLoadPixels(files[i]);
      const cards = ocrDetectRecipeCards(px, W, H);
      const cells = ocrDetectBagCells(px, W, H);
      if (!cards.length && !cells.length) ocrState.debug.push(`${i + 1}枚目：料理カードも食材のマスも見つかりませんでした（画像 ${W}×${H}）`);
      for (let k = 0; k < cards.length; k++) {
        const c = cards[k];
        setOcrMsg(`${i + 1}/${files.length}枚目：料理 ${k + 1}/${cards.length}`);
        const lvT = await digits(px, W, c.lv, "white"), enT = await digits(px, W, c.energy, "white"), nmT = await jtext(px, W, c.name);
        const lvM = lvT.replace(/[^0-9]/g, ""), lvNum = lvM.length >= 1 && lvM.length <= 2 ? parseInt(lvM, 10) : 0;
        const energy = parseInt(enT.replace(/[^0-9]/g, ""), 10) || 0;
        const hit = ocrIdentifyRecipe(RECIPES, recNames, energy, nmT, lvNum);
        ocrState.debug.push(`料理：Lv「${lvT}」 名前「${nmT}」 エナジー「${enT}」 → ${hit ? recNames[hit.r] + " Lv" + hit.lv + "（" + hit.how + (hit.sure ? "" : "・要確認") + "）" : "特定できず"}`);
        if (hit && hit.sure) { ocrState.recipes[recNames[hit.r]] = hit.lv; found++; }
        else {   // 確実でないものは、おすすめを選んだ状態で、確認してもらう
          unknown++;
          ocrState.unknown.push({ lv: hit ? hit.lv : lvNum, energy, sugg: hit ? hit.r : ocrSuggest(RECIPES, energy, lvNum) });
        }
      }
      for (let k = 0; k < cells.length; k++) {
        const c = cells[k];
        setOcrMsg(`${i + 1}/${files.length}枚目：食材 ${k + 1}/${cells.length}`);
        const ctT = await digits(px, W, c.count, "dark"), nmT = await jtext(px, W, c.name);
        const n = parseInt(ctT.replace(/[^0-9]/g, ""), 10);
        const b = ocrBestMatch(nmT, ING_NAMES);
        ocrState.debug.push(`食材：個数「${ctT}」 名前「${nmT}」 → ${b && Number.isFinite(n) ? ING_NAMES[b.i] + " ×" + n : "特定できず"}`);
        if (b && Number.isFinite(n)) { ocrState.stock[b.i] = n; found++; } else unknown++;
      }
    }
    setOcrMsg(found ? `読み取りました（${found}件）${unknown ? "／確認が必要な項目" + unknown + "件" : ""}。内容を確認して、反映してください` : "読み取れる項目が見つかりませんでした。画面全体が写っているか確認してください", found > 0);
  } catch (e) {
    console.warn(e);
    setOcrMsg("読み取りに失敗しました：" + (e && e.message ? e.message : e), false);
  } finally {
    for (const w of [wEng, wJpn]) if (w) { try { await w.terminate(); } catch (e) { /* 何もしない */ } }
    btn.disabled = false;
    renderOcrPreview();
  }
}

// テキスト入力：「料理名 レベル」「食材名 個数」を1行ずつ
function parseTextImport(text, ingNames, recNames) {
  const stock = {}, recipes = {}, bad = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.normalize("NFKC").match(/^(.+?)[\s,:=\t]*(?:[Ll][Vv]\.?)?\s*[xX×]?\s*(\d+)\s*(?:個|こ)?$/);
    if (!m) { bad.push(line); continue; }
    const bi = ocrBestMatch(m[1], ingNames), br = ocrBestMatch(m[1], recNames), n = parseInt(m[2], 10);
    if (br && (!bi || br.score >= bi.score)) recipes[br.i] = Math.min(70, Math.max(1, n));
    else if (bi) stock[bi.i] = n;
    else bad.push(line);
  }
  return { stock, recipes, bad };
}

function importOcrText() {
  const ta = document.getElementById("ocrText");
  if (!ENERGY) { setOcrMsg("エナジーデータを読み込めていません", false); return; }
  const recNames = RECIPES.map(r => r.jp);
  const r = parseTextImport(ta?.value || "", ING_NAMES, recNames);
  ocrState = { recipes: {}, stock: r.stock };
  for (const [k, v] of Object.entries(r.recipes)) ocrState.recipes[recNames[k]] = v;
  const ns = Object.keys(r.stock).length, nr = Object.keys(r.recipes).length;
  setOcrMsg(ns + nr ? `読み込みました（レシピ${nr}件・食材${ns}件）${r.bad.length ? "／読めなかった行" + r.bad.length + "件" : ""}。内容を確認して、反映してください` : "読み込める行がありませんでした（「料理名 レベル」「食材名 個数」の形で、1行に1つ）", ns + nr > 0);
  renderOcrPreview();
}
function renderOcrPreview() {
  const box = document.getElementById("ocrPreview");
  if (!box) return;
  const rk = Object.keys(ocrState.recipes), sk = Object.keys(ocrState.stock).map(Number).sort((a, b) => a - b);
  const unk = ocrState.unknown || [];
  if (!rk.length && !sk.length && !unk.length) {
    box.innerHTML = ocrState.debug && ocrState.debug.length ? `<hr class="pks-divider"><div class="pks-note" style="word-break:break-all;">読み取った文字（確認用）<br>${ocrState.debug.map(esc).join("<br>")}</div>` : "";
    return;
  }
  const row = (kind, key, label, val, max) => `<div class="pks-rlv-row"><span>${esc(label)}</span><input type="number" min="0" max="${max}" step="1" inputmode="numeric" data-ocr="${kind}" data-key="${esc(String(key))}" value="${val}"></div>`;
  let h = `<hr class="pks-divider"><div class="pks-panel-title" style="font-size:12px;margin-bottom:6px;">読み取り結果（間違いは直せます）</div>`;
  if (rk.length) h += `<div class="pks-rlv-genre">レシピレベル（${rk.length}件）</div>` + rk.map(n => row("r", n, n, ocrState.recipes[n], 70)).join("");
  if (unk.length) {
    const opts = sel => `<option value="">（料理を選ぶ）</option>` + RECIPES.map((r, i) => `<option value="${i}"${i === sel ? " selected" : ""}>${esc(r.label)}</option>`).join("");
    h += `<div class="pks-rlv-genre" style="color:var(--pks-red);">確認が必要なカード（${unk.length}件）：料理とレベルを確認してください</div>` +
      unk.map((u, i) => `<div class="pks-ev-row"><div class="pks-note" style="margin:0;">読み取った値：Lv${u.lv || "？"}・エナジー${u.energy ? u.energy.toLocaleString("ja-JP") : "？"}${u.sugg >= 0 ? "（近い料理を選んであります）" : ""}</div><div class="pks-sw"><select data-un="${i}">${opts(u.sugg)}</select></div><div class="pks-ev-val"><input type="number" min="1" max="70" step="1" inputmode="numeric" data-unlv="${i}" value="${u.lv || ""}" placeholder="レベル"></div></div>`).join("");
  }
  if (sk.length) h += `<div class="pks-rlv-genre">備蓄食材（${sk.length}件）</div>` + sk.map(k => row("s", k, ING_NAMES[k], ocrState.stock[k], 800)).join("");
  h += `<label style="display:flex;align-items:center;gap:8px;margin:10px 0 0;font-size:12px;color:var(--pks-text);"><input type="checkbox" id="ocrZero" style="width:16px;height:16px;accent-color:var(--pks-purple);"> 読み取れなかった食材は0にする（備蓄を丸ごと入れ替えるとき）</label>
    <button class="pks-btn-primary" type="button" onclick="applyOcr()" style="margin-top:10px;">この内容を反映する</button>`;
  if (ocrState.debug && ocrState.debug.length) h += `<button class="pks-accordion-btn" type="button" onclick="toggleAccordion('ocrDebugBox')"><span>読み取った文字（確認用）</span><span id="ocrDebugBox_arrow">▼</span></button><div class="pks-accordion-body" id="ocrDebugBox"><div class="pks-note" style="margin-top:8px;word-break:break-all;">${ocrState.debug.map(esc).join("<br>")}</div></div>`;
  box.innerHTML = h;
}
function applyOcr() {
  const inputs = [...document.querySelectorAll("#ocrPreview input[data-ocr]")];
  let nr = 0, ns = 0;
  const stockVals = {};
  for (const el of inputs) {
    if (el.value === "") continue;
    const v = Math.max(0, Math.floor(Number(el.value)));
    if (!Number.isFinite(v)) continue;
    if (el.dataset.ocr === "r") { recipeLvMap[el.dataset.key] = clampLv(v); nr++; }
    else { stockVals[el.dataset.key] = v; ns++; }
  }
  for (const sel of document.querySelectorAll("#ocrPreview select[data-un]")) {   // 特定できなかったカードを、手で選んだ分
    if (sel.value === "") continue;
    const lvEl = document.querySelector(`#ocrPreview input[data-unlv="${sel.dataset.un}"]`);
    const lv = Math.floor(Number(lvEl?.value));
    if (!(lv >= 1 && lv <= 70)) continue;
    recipeLvMap[RECIPES[Number(sel.value)].jp] = clampLv(lv); nr++;
  }
  if (nr) {
    recipeLvMode = "each";
    const sel = document.getElementById("enRecipeMode"); if (sel) sel.value = "each";
    document.getElementById("recipeLvBox")?.classList.remove("pks-hidden");
    renderRecipeLvList(); persistRecipeLv();
  }
  if (ns) {
    const sel = document.getElementById("enStockInput"); if (sel) sel.value = "manual";
    const zero = document.getElementById("ocrZero")?.checked;
    for (let k = 0; k < KN; k++) {
      const el = document.getElementById("stk_" + k);
      if (!el) continue;
      if (stockVals[k] != null) el.value = stockVals[k]; else if (zero) el.value = 0;
    }
    onStockInputChange(); updateStockTotal();
  }
  saveCond();
  const over = ns && stockManualSum() > STOCK_MAX;
  setOcrMsg(`反映しました（レシピ${nr}件・食材${ns}件）` + (over ? `。備蓄の合計が${STOCK_MAX}個を超えています。確認してください` : ""), !over);
}

/* --- 読み込んだ情報の削除（誤操作を防ぐため、2回押すと実行）--- */
const ocrPending = {};
function ocrAsk(id, fn) {
  const b = document.getElementById(id);
  if (!b) return;
  if (ocrPending[id]) { clearTimeout(ocrPending[id]); ocrPending[id] = null; b.textContent = b.dataset.label; fn(); return; }
  if (!b.dataset.label) b.dataset.label = b.textContent;
  b.textContent = "もう一度押すと消します";
  ocrPending[id] = setTimeout(() => { ocrPending[id] = null; b.textContent = b.dataset.label; }, 4000);
}
function clearRecipeLevels() {
  recipeLvMap = {};
  recipeLvMode = "uniform";
  const sel = document.getElementById("enRecipeMode"); if (sel) sel.value = "uniform";
  document.getElementById("recipeLvBox")?.classList.add("pks-hidden");
  renderRecipeLvList(); persistRecipeLv();
  setOcrMsg("レシピレベルの個別設定を消しました（上の一律のレベルに戻りました）");
}
function clearStockValues() {
  for (let k = 0; k < KN; k++) { const el = document.getElementById("stk_" + k); if (el) el.value = 0; }
  updateStockTotal(); saveCond();
  setOcrMsg("備蓄食材の入力を、すべて0に戻しました");
}
function clearOcrResult() {
  ocrState = { recipes: {}, stock: {}, debug: [], unknown: [] };
  renderOcrPreview();
  const f = document.getElementById("ocrFiles"); if (f) f.value = "";
  setOcrMsg("");
}

/* ===== 実行 ===== */
let optRunning = false;
function setOptMsg(t, ok) {
  const el = document.getElementById("optMsg");
  if (!el) return;
  el.textContent = t; el.style.color = ok ? "var(--pks-green)" : "var(--pks-red)";
}
function runOptimizer() {
  if (optRunning) return;
  setOptMsg("", true);
  if (!ENERGY) { setOptMsg("energy_data.json を読み込めていません。ページを再読み込みしてください", false); return; }
  const set = getSettings();
  if (set.stockTotal > STOCK_MAX) { setOptMsg(`週末備蓄の合計が${STOCK_MAX}個を超えています（${set.stockTotal}個）。①条件で減らしてください`, false); return; }
  if (set.ex.mode !== "normal") {
    const ts = [set.ex.main, set.ex.sub1, set.ex.sub2];
    if (new Set(ts).size < 3) { setOptMsg("EXモードのメイン・サブのきのみは、3つとも違うタイプにしてください", false); return; }
  }
  let saved = getSelectedSaved();
  const warnings = [];
  if (!saved.length) { setOptMsg("候補にするポケモンを選んでください", false); return; }
  const C = saved.map(s => prepCandidate(s, set)).filter(Boolean);
  if (!C.length) { setOptMsg("候補のポケモンがデータにありません", false); return; }
  if (C.length < set.teamSize) warnings.push(`候補が${C.length}体のため、${C.length}体で編成します（${set.teamSize}体以上を登録すると提案の幅が広がります）`);
  const missing = C.filter(c => c.dataMissing).map(c => c.label);
  if (missing.length) warnings.push("食材確率またはスキル確率のデータが未登録のため、0として計算しています：" + missing.join("、"));
  const unsupported = C.filter(c => !c.kind && c.skillType).map(c => `${c.label}（${c.skillType}）`);
  if (unsupported.length) warnings.push("スキル効果を反映していない候補（実際より弱く評価されます）：" + unsupported.join("、"));
  const R = RECIPES.filter(r => !set.genre || r.genre === set.genre);   // 概算値のレシピも常に候補に入れる
  if (R.some(r => r.estimated)) warnings.push("概算値のレシピ（" + R.filter(r => r.estimated).map(r => r.label).join("、") + "）は、基本エナジーを食材数から推定した値です。ゲーム内の値と違う場合は教えてください");
  const effort = { fast: 0.4, normal: 1, deep: 3 }[document.getElementById("enEffort")?.value] || 1;
  const search = { done: false };
  const gen = (set.scope === "both" ? bothGen : fullGen)(C, set, R, effort, search);
  optRunning = true;
  const btn = document.getElementById("btnRun"), bar = document.getElementById("optBar"), wrap = document.getElementById("optProgress");
  btn.disabled = true; wrap.classList.remove("pks-hidden"); bar.style.width = "0%";
  document.getElementById("optResult").innerHTML = "";
  let lastMsg = "";
  const tick = () => {
    const t0 = performance.now();
    let fin = false;
    try {
      while (performance.now() - t0 < 30) {
        const r = gen.next();
        if (r.done) { fin = true; break; }
        bar.style.width = Math.round(r.value.p * 100) + "%";
        if (r.value.msg !== lastMsg) { lastMsg = r.value.msg; setOptMsg(r.value.msg, true); }
      }
    } catch (e) {
      console.warn(e);
      optRunning = false; btn.disabled = false; wrap.classList.add("pks-hidden");
      setOptMsg("最適化の途中でエラーが出ました", false);
      return;
    }
    if (!fin) { setTimeout(tick, 0); return; }
    setOptMsg("", true);
    if (search.coreCount) warnings.push(`固定の5体は、主要な役（好物のきのみ・食材・料理チャンス・げんきオール）の${search.coreCount}体から選び、そのあとの入れ替えは全候補で探しました`);
    if (search.refinedGain > 0) warnings.push(`仕上げの比較で、ポケモンの入れ替えにより、週合計が約${search.refinedGain.toFixed(1)}%上がりました`);
    optRunning = false; btn.disabled = false; wrap.classList.add("pks-hidden");
    try { renderOptResult(search, C, set, R, warnings); }
    catch (e) { console.warn(e); setOptMsg("結果の表示でエラーが出ました", false); }
  };
  setTimeout(tick, 20);
}

/* ===== 起動 ===== */
const POKEMON_JSON_URL = "https://simulator.tofumentalpapa.com/pokemon_data.json";
/* ===== ポケモンデータの読み込み（失敗しても前回のデータで動くようにする）===== */
const POKEMON_CACHE_KEY = "pks_pokemon_db_cache_v1";
function showDataError(msg) {
  let el = document.getElementById("dataErrorBanner");
  if (!el) {
    el = document.createElement("div");
    el.id = "dataErrorBanner";
    el.style.cssText = "position:relative;z-index:5;max-width:520px;margin:0 auto 14px;padding:10px 12px;border-radius:10px;border:1.5px solid rgba(255,126,126,0.6);background:rgba(255,126,126,0.12);color:#ffb3b3;font-size:12px;line-height:1.7;";
    document.body.insertBefore(el, document.body.firstChild);
  }
  el.textContent = msg;
}
// JSONの「カンマの付け忘れ・余分なカンマ」がありそうな行を探す
function guessJsonLine(text) {
  const lines = text.split("\n");
  const nextNonEmpty = i => { for (let j = i + 1; j < lines.length; j++) { const t = lines[j].trim(); if (t) return t; } return ""; };
  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i].trim(); if (!cur) continue;
    const nxt = nextNonEmpty(i);
    if (/["\d\]}]$|true$|false$|null$/.test(cur) && nxt.startsWith('"')) return i + 1;            // 次の項目の前にカンマが無い
    if (cur.endsWith(",") && (nxt.startsWith("]") || nxt.startsWith("}"))) return i + 1;            // 最後の項目の後ろに余分なカンマ
  }
  return 0;
}
async function loadPokemonDB() {
  let text = "";
  try {
    const res = await fetch(POKEMON_JSON_URL);
    text = await res.text();
    const data = JSON.parse(text);
    if (!Array.isArray(data) || !data.length) throw new Error("データが空です");
    pokemonDB = data;
    try { localStorage.setItem(POKEMON_CACHE_KEY, text); } catch (e) { /* 保存できなくても動作は続ける */ }
    return true;
  } catch (e) {
    console.warn("pokemon_data.json読み込みエラー:", e);
    const line = text ? guessJsonLine(text) : 0;
    const where = line ? `（${line}行目付近：カンマの付け忘れ・余分なカンマの可能性があります）` : "";
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(POKEMON_CACHE_KEY) || "null"); } catch (_) { cached = null; }
    if (Array.isArray(cached) && cached.length) {
      pokemonDB = cached;
      showDataError(`pokemon_data.json を読み込めませんでした${where}。前回読み込めたデータを使っています。ファイルの内容を確認してください。（${e.message}）`);
    } else {
      pokemonDB = [];
      showDataError(`pokemon_data.json を読み込めませんでした${where}。ファイルの内容を確認してください。（${e.message}）`);
    }
    return false;
  }
}

async function loadDB() {
  await loadPokemonDB();
  try { ENERGY = await (await fetch(ENERGY_JSON_URL)).json(); buildEnergyIndexes(); }
  catch (e) { console.warn("energy_data.json読み込みエラー:", e); ENERGY = null; }
  loadSavedFromStorage();
  renderUnsupportedSkills();
  const nb = document.getElementById("newCardBox");
  if (nb) nb.innerHTML = `<div class="pks-pokemon-card">${pokemonFormHTML("newcard", null)}</div>`;
  renderSavedManager();      // 候補の一覧も更新される
  renderEnergySettings();
  restoreResult();
}

initTabs();
loadDB();
