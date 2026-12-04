if (typeof PKS === "undefined") {
document.body.insertAdjacentHTML("afterbegin", '<div style="position:relative;z-index:50;max-width:520px;margin:0 auto 14px;padding:10px 12px;border-radius:10px;border:1.5px solid rgba(255,126,126,0.6);background:rgba(255,126,126,0.12);color:#ffb3b3;font-size:12px;line-height:1.7;">calc.js を読み込めませんでした。calc.js が、このページと同じ場所にあるか確認してください。</div>');
  throw new Error("calc.js not loaded");
}
if (typeof PKS.refreshPatternSelect !== "function") {
document.body.insertAdjacentHTML("afterbegin", '<div style="position:relative;z-index:50;max-width:520px;margin:0 auto 14px;padding:10px 12px;border-radius:10px;border:1.5px solid rgba(255,126,126,0.6);background:rgba(255,126,126,0.12);color:#ffb3b3;font-size:12px;line-height:1.7;">calc.js が古いままです（v7.0 以降が必要です）。GitHub の calc.js を入れ替え、ブラウザのキャッシュを消して再読み込みしてください。</div>');
  throw new Error("calc.js is outdated");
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
const OPT_VERSION = "v7.3 1日フル稼働の目安に、自分のおてぼを反映（2026-12-03）";   // アップロードの確認用。コードを更新するたびに書き換える
// 料理優先モード：食材数がこの数以上の料理を作れた食事に、ボーナス点を足して探索する（ボーナスは探索用の点で、表示するエナジーには入れない）
const PRIO_MIN_COUNT = 100;
const PRIO_BONUS = 1e6;
function prioBonus(set, r) { return set.priority === "cook" && r.count >= PRIO_MIN_COUNT ? PRIO_BONUS : 0; }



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
const GIFT_VALUES = [4, 6, 8, 10, 12, 15, 17];   // プレゼント（デリバード）Lv1〜7。Lv7は17個（2026-12-03に16→17へ修正）
const DEFAULT_INGGET = {   // 食材ゲットS：ランダムな食材を獲得（リサーチノートに記録済みの食材から）
  jp: "食材ゲットS", en: "Ingredient Magnet S",
  values: [6, 8, 11, 14, 17, 21, 24],
  // 派生スキル（スキル名は同じ「食材ゲットS」なので、ポケモン名で見分ける）
  plusNames: { jp: ["プラスル", "ストリンダー（ハイなすがた）"], en: [] },   // プラス：ほかのプラス/マイナス持ちがいると、自分のLv1食材が追加
  plusBase: [5, 7, 9, 11, 13, 16, 18], plusExtra: [6, 7, 8, 9, 10, 11, 12],
  giftNames: { jp: ["デリバード"], en: [] },                                    // プレゼント（アメの追加効果はエナジーに無関係なので無視）
  giftValues: GIFT_VALUES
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
  // energy_data.json に古い値（デリバードのLv7=16個）が残っていても、17個に直す
  { const gv = ENERGY.skillEnergy.ingGet.giftValues; if (Array.isArray(gv) && gv.length >= 7 && gv[6] === 16) gv[6] = GIFT_VALUES[6]; }
  if (!ENERGY.skillEnergy.cookAssist) ENERGY.skillEnergy.cookAssist = DEFAULT_COOKASSIST;
  if (!ENERGY.skillEnergy.stockpile) ENERGY.skillEnergy.stockpile = DEFAULT_STOCKPILE;
  if (!ENERGY.skillEnergy.helpBoost) ENERGY.skillEnergy.helpBoost = DEFAULT_HELPBOOST;
  if (!ENERGY.skillEnergy.helpSupport) ENERGY.skillEnergy.helpSupport = DEFAULT_HELPSUPPORT;
  if (!ENERGY.genki.skills.healingPulse) ENERGY.genki.skills.healingPulse = DEFAULT_HEALPULSE;
}

function buildEnergyIndexes() {
  PKS.deepNorm(ENERGY);   // 食材名・スキル名の表記ゆれ（ふといながねぎ／おいしいシッポ／括弧前の空白など）を統一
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
    else if (e.kind === "extraDrop") { const idx = ING_BY_LANG[PKS.normName(e.ing)]; if (idx !== undefined) m.extra.push([idx, e.value]); }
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
  const base0 = st.baseTime, fr = st.fr, skillRate = st.skillRate, bp = st.bp, helpsUntilFull = st.helpsUntilFull;   // skillRate は天井を考慮した実質の発動率
  const healMult = st.healMult;   // 性格によるげんき回復量の倍率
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
  // 睡眠中にストックできるスキル発動の上限：スキルとくい・オールは最大2回、そのほかは最大1回
  const capNight = (pokemon.category === "スキル" || pokemon.category === "オール" || pokemon.category === "All") ? 2 : 1;

  const bBase = berryBaseOf(pokemon.type);
  const perBerry = bBase > 0 ? berryEnergyEach(bBase, level, set.field, m.favMult) : 0;
  return {
    name: pokemon.name, label: saved.label, pokemon, level,
    base0, ownSpeed: cnt("おてスピM") * 0.14 + cnt("おてスピS") * 0.07, otebo: cnt("おてぼ") * 0.05,
    fr, bp, ingList, extraList, helpsUntilFull, skillRate, healMult, kind, val, heal2, bbOwn, bbOther, bbGreat, grp, approx, helps, helpsL, latiosName, extra, firstIng, great, boostType, boostRow, ingSel, skTab, capNight, perBerry,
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
        // 起床時の回復：睡眠スコア100で+100（性格のげんき回復量の倍率がかかる）。上限は100
        const prev = sched[(st.d - 1) * 3 + 2];
        for (let q = 0; q < prev.length; q++) { const pi = prev[q]; if (e[pi] < 100) e[pi] = Math.min(100, e[pi] + 100 * C[pi].healMult); }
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
        let trig = ingHelps * c.skillRate;   // 睡眠中にタップなしで所持数が満タンになった後は、スキルも発動しない（食材シミュレーターと同じ扱い）。skillRate は天井を考慮した実質の発動率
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
      e[i] = Math.min(150, Math.max(0, e[i] - 6 * st.dt + add[i] * C[i].healMult));   // 回復量には、性格の倍率がかかる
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
  for (const b of (set.ingBoost || [])) { const bi = ING_BY_LANG[PKS.normName(b.ing)]; if (bi !== undefined) boostK[bi] *= b.m; }
  const Edish = R.map(r => {
    let bm = 1; for (let k = 0; k < KN; k++) if (r.need[k] > 0 && boostK[k] !== 1) bm *= boostK[k];
    return (r.lv0 + Math.round(r.lv0 * lvOf(r))) * bm;     // その食材を含む料理は、料理のエナジーに倍率
  });
  const xv = [];   // なべ容量に収まるレシピだけが、そのグループで作れる
  for (let c = 0; c < Cn; c++) for (let j = 0; j < R.length; j++) if (R[j].count <= classes[c].cap) xv.push([j, c]);
  const nx = xv.length, nu = KN * Cn, nv = nx + nu + KN;
  const mulC = classes.map(k => (1 + set.field) * set.dishMul * k.mu);
  const cc = new Array(nv).fill(0);
  for (let q = 0; q < nx; q++) cc[q] = (Edish[xv[q][0]] * mulC[xv[q][1]] + prioBonus(set, R[xv[q][0]])) / SC;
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
  for (const b of (set.ingBoost || [])) { const bi = ING_BY_LANG[PKS.normName(b.ing)]; if (bi !== undefined) boostK[bi] *= b.m; }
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
  for (const b of (set.ingBoost || [])) { const bi = ING_BY_LANG[PKS.normName(b.ing)]; if (bi !== undefined) boostK[bi] *= b.m; }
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
  return { R, Edish, boostK, mul, cap, cumSup, unit, order, mulOrder, cand, stockN: set.stockN, stockMode: set.stockMode, pen: 1500 * Math.max(1, maxMul) + (set.priority === "cook" ? 2 * PRIO_BONUS : 0), prio: Float64Array.from(R, r => prioBonus(set, r)) };
}

// P[m] = 食事mで作る料理（-1=作らない）。返り値 S = 必要な備蓄の数（これが備蓄の総数以下なら、時間的に矛盾のない献立）
function tlEval(P, T, detail) {
  const cum = new Float64Array(KN), def = new Float64Array(KN), needCum = new Float64Array(21 * KN);
  let energy = 0, bonus = 0;
  for (let m = 0; m < 21; m++) {
    const j = P[m], o = m * KN;
    if (j >= 0) { const nd = T.R[j].need; for (let k = 0; k < KN; k++) cum[k] += nd[k]; energy += T.Edish[j] * T.mul[m]; bonus += T.prio[j]; }
    for (let k = 0; k < KN; k++) { needCum[o + k] = cum[k]; const d = cum[k] - T.cumSup[o + k]; if (d > def[k]) def[k] = d; }
  }
  let S = 0; for (let k = 0; k < KN; k++) S += def[k];
  if (S > T.stockN + 1e-7) return { total: energy + bonus, energy, extraVal: 0, bonus, S };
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
  const out = { total: energy + extraVal + bonus, energy, extraVal, bonus, S };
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
                 recipeVal: det.energy, extraVal: det.extraVal, value: det.total - det.bonus, score: det.total };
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

/* ---------- 軽量な時系列評価（編成探索の後半で使う）---------- */
// 「その食事の時点までに集まった食材＋備蓄」で作れる献立を、LPや焼きなましを使わずに手早く作って評価する。
// ①欲張り法（時間順に、エナジーの高い料理から、備蓄で足りる範囲で選ぶ）か、直前の評価で使った献立のうち良いほうを出発点にする
// ②1食の差し替えと、2食の入れ替えを、数回だけ試す
let LITE_WARM = null;   // 直前の評価で使った献立（隣り合う編成は似ているので、出発点に使う）
function litePlan(T) {
  const R = T.R, nR = R.length;
  const ord = Array.from({ length: nR }, (_, j) => j).sort((a, b) => (T.prio[b] + T.Edish[b]) - (T.prio[a] + T.Edish[a]));
  const obj = P => { const r = tlEval(P, T); return r.total - T.pen * Math.max(0, r.S - T.stockN - 1e-7); };
  const capOk = (j, m) => j < 0 || (j < nR && R[j].count <= T.cap[m]);
  // 出発点①：欲張り法
  const G = new Array(21).fill(-1);
  const cum = new Float64Array(KN), def = new Float64Array(KN);
  for (let m = 0; m < 21; m++) {
    const o = m * KN;
    for (const j of ord) {
      if (R[j].count > T.cap[m]) continue;
      const nd = R[j].need;
      let S = 0;
      for (let k = 0; k < KN; k++) S += Math.max(def[k], cum[k] + nd[k] - T.cumSup[o + k]);
      if (S <= T.stockN + 1e-7) { G[m] = j; break; }
    }
    if (G[m] >= 0) {
      const nd = R[G[m]].need;
      for (let k = 0; k < KN; k++) { cum[k] += nd[k]; const d = cum[k] - T.cumSup[o + k]; if (d > def[k]) def[k] = d; }
    }
  }
  let P = G, v = obj(G);
  // 出発点②：直前の献立
  if (LITE_WARM && LITE_WARM.length === 21) {
    const W = LITE_WARM.map((j, m) => capOk(j, m) ? j : -1);
    const vw = obj(W);
    if (vw > v) { P = W; v = vw; }
  }
  // 差し替えの候補は、エナジーの高い上位の料理と「作らない」に絞る
  const topK = [];
  for (let m = 0; m < 21; m++) {
    const l = [-1];
    for (const j of ord) { if (R[j].count <= T.cap[m]) { l.push(j); if (l.length >= 7) break; } }
    topK.push(l);
  }
  for (let pass = 0; pass < 2; pass++) {
    let improved = false;
    for (let m = 0; m < 21; m++) {
      const old = P[m];
      let bj = old, bv = v;
      for (const j of topK[m]) {
        if (j === old) continue;
        P[m] = j;
        const x = obj(P);
        if (x > bv + 1e-6) { bv = x; bj = j; }
      }
      P[m] = bj;
      if (bj !== old) { v = bv; improved = true; }
    }
    for (let a = 0; a < 21; a++) for (let b = a + 1; b < 21; b++) {
      const ja = P[a], jb = P[b];
      if (ja === jb || !capOk(jb, a) || !capOk(ja, b)) continue;
      P[a] = jb; P[b] = ja;
      const x = obj(P);
      if (x > v + 1e-6) { v = x; improved = true; } else { P[a] = ja; P[b] = jb; }
    }
    if (!improved) break;
  }
  LITE_WARM = P.slice();
  return P;
}
function evaluateLite(sched, C, set, R) {
  const sim = simulate(sched, C, set, false);
  const gs = expectedGreatSuccess(sim.acc);
  const caps = mealCapacities(sim.accPot, set);
  const T = buildTimeline(sim, gs, caps, set, R);
  const P = litePlan(T);
  const r = tlEval(P, T);
  return { total: sim.berryE + sim.skillE + r.total };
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
const LITE_FRAC = 0.25;        // 時間帯ごとの入れ替え探索のうち、最後のこの割合を「軽量な時系列評価」で行う（0で従来どおり）
const ELITE_N = 5;             // 後半の探索で見つけた上位の編成を、この数だけ覚えておき、最後に厳しい評価で比べ直す

function createSearch(C, set, R, opts) {
  const n = C.length, size = Math.max(1, Math.min(set.teamSize || TEAM_SIZE, n)), rnd = makeRng(opts.seed || 20261110);
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const init = opts.init ? opts.init.slice() : idx.slice(0, size);
  let cur = Array.from({ length: 21 }, () => init.slice());
  let curEv = evaluatePlan(cur, C, set, R);
  const lateFrac = opts.lateFrac || 0;
  const score = (ev, sc) => ev.total * (1 - SWAP_PENALTY * changeCount(sc));
  const search = { phase: 1, iter: 0, cur, curEv, best: cur, bestEv: curEv, baseline: null, baselineSched: null, done: false,
                   p1: opts.phase1Iters, p2: opts.phase2Iters, evals: 1, curScore: score(curEv, cur), bestScore: score(curEv, cur),
                   lite: false, elite: [] };
  // 後半の探索で見つけた上位の編成を覚えておく（重複なし）
  search.pushElite = function (sc, s) {
    const el = this.elite;
    if (el.length >= ELITE_N && s <= el[el.length - 1].s) return;
    const key = JSON.stringify(sc);
    if (el.some(e => e.key === key)) return;
    el.push({ sc, s, key });
    el.sort((a, b) => b.s - a.s);
    if (el.length > ELITE_N) el.length = ELITE_N;
  };
  search.step = function (count) {
    for (let k = 0; k < count && !this.done; k++) {
      const total = this.phase === 1 ? this.p1 : this.p2;
      // 時間帯ごとの入れ替え探索の後半は、軽量な時系列評価に切り替える（それまでの最良の編成から続ける）
      if (this.phase === 2 && !this.lite && lateFrac > 0 && n > size && this.iter >= Math.floor(total * (1 - lateFrac))) {
        this.lite = true;
        this.cur = this.best;
        this.curEv = evaluateLite(this.cur, C, set, R);
        this.curScore = score(this.curEv, this.cur);
        this.best = this.cur; this.bestEv = this.curEv; this.bestScore = this.curScore;
        this.pushElite(this.cur, this.curScore);
      }
      const prog = this.iter / Math.max(1, total);
      const T = Math.max(1e-9, this.curEv.total * (0.02 * Math.pow(0.02, prog)));
      const cand = proposeMove(this.cur, n, size, rnd, this.phase === 1);
      this.iter++;
      if (cand) {
        const ev = this.lite ? evaluateLite(cand, C, set, R) : evaluatePlan(cand, C, set, R); this.evals++;
        const sc = score(ev, cand);
        if (this.lite) this.pushElite(cand, sc);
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
  PKS.refreshPatternSelect(pre, pokemonDB);   // 食材Cがないポケモンは、食材配列に aac・abc を出さない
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
  onPokemonChange(pre);   // 食材配列の選択肢も、このポケモンに合わせて整える
  const set = (suffix, val) => {
    const el = document.getElementById(`${pre}_${suffix}`);
    if (el) el.value = val;
  };
  set("lv", data.lv);
  set("sl", data.sl);
  set("sk", data.sk || "");
  [0, 1, 2].forEach(i => set("mi" + i, (data.mi && data.mi[i]) || ""));
  set("pat", PKS.coercePattern(pokemonDB.find(p => p.name === data.p), data.pat));   // 食材Cがないポケモンに aac・abc が保存されていた場合は、cをbに読み替える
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
    pat: PKS.coercePattern(pokemonDB.find(x => x.name === p), g("pat") || "aab"),   // 食材Cがないポケモンは、aac・abc では保存しない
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
// せいかく → [上昇, 下降]（s=おてスピ, e=げんき回復, f=食材確率, k=スキル確率, x=EXP）。wiki確認済み（2026-12-03）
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
  const alt = PKS.normName(name).replace(/\(/g, "（").replace(/\)/g, "）").replace(/\s+/g, "");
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
    const pickSlot = (ing0, allowC) => {
      const ing = PKS.normName(ing0);   // ふといながねぎ／おいしいシッポなどの表記ゆれを統一してから比べる
      if (!ing) return "a";
      if (ing === poke.ingredientA) return "a";
      if (ing === poke.ingredientB) return "b";
      if (allowC && poke.ingredientC && ing === poke.ingredientC) return "c";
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
        const up = { s: "speedUp", f: "foodUp", k: "skillUp", e: "healUp" }[eff[0]], dn = { s: "speedDown", f: "foodDown", k: "skillDown", e: "healDown" }[eff[1]];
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
    const raw = { p: poke.name, lv: g("レベル"), sl: g("スキルレベル") || 6, pat: PKS.coercePattern(poke, pat), nu, nd, subs, label: g("ニックネーム") };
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
// 実績は「その日が終わった時点の累計」を入力する。その日のエナジーは、当日の累計 − 前日の累計で自動計算する
const ACT_KEY = "pks_opt_actual_v2";   // 旧版（v1）は「その日の値」を保存していたので、別のキーにした
const COOK_KEY = "pks_opt_cooks_v1";   // 実際に作った料理（食事21回分。レシピ名。"__none__"=作らなかった）
function loadActuals() { try { const a = JSON.parse(localStorage.getItem(ACT_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function loadCooks() { try { const a = JSON.parse(localStorage.getItem(COOK_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
// 料理の選択肢は、今回の計算で使うレシピ（条件①で選んだジャンルだけ）に絞る
function cookOptionsHtml(RR) {
  const genres = [["カレー", "カレー・シチュー"], ["サラダ", "サラダ"], ["デザート", "デザート・ドリンク"]];
  const list = (RR && RR.length) ? RR : RECIPES;
  return `<option value="">未記録</option><option value="__none__">作らなかった</option>` + genres.map(([g, name]) => {
    const rs = list.filter(r => r.genre === g).sort((a, b) => b.count - a.count);
    return rs.length ? `<optgroup label="${esc(name)}">${rs.map(r => `<option value="${esc(r.jp)}">${esc(r.label)}（${r.count}個）</option>`).join("")}</optgroup>` : "";
  }).join("");
}
function dailyHtml(dayTot, P, RR) {
  let cum = 0;
  const th = "padding:4px 6px;text-align:right;color:var(--pks-text-dim);border-bottom:1px solid var(--pks-border);white-space:nowrap;";
  const td = "padding:4px 6px;text-align:right;color:var(--pks-text);border-bottom:1px solid rgba(169,142,232,0.12);white-space:nowrap;";
  const rows = dayTot.map((v, d) => {
    cum += v;
    return `<tr data-cum="${Math.round(cum)}"><td style="${td}text-align:left;">${DAY_NAMES[d]}</td><td style="${td}">${fmtE(v)}</td><td style="${td}font-weight:700;">${fmtE(cum)}</td>
      <td style="${td}"><input type="number" data-d="${d}" inputmode="numeric" placeholder="累計" oninput="onActualInput(this)" style="width:96px;padding:4px 6px;text-align:right;"></td>
      <td class="actDay" style="${td}"></td><td class="actDiff" style="${td}"></td></tr>`;
  }).join("");
  const opts = cookOptionsHtml(RR);
  const cookRows = DAY_NAMES.map((dn, d) => `<tr><td style="${td}text-align:left;vertical-align:top;">${dn}</td>${[0, 1, 2].map(b => {
    const m = 3 * d + b, j = P ? P[m] : -1, plan = (j >= 0 && RR) ? RR[j] : null;
    return `<td style="${td}text-align:left;white-space:normal;min-width:132px;"><select data-m="${m}" onchange="onCookInput(this)" style="width:100%;font-size:11px;">${opts}</select>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-top:2px;">
        <div class="cookHint" data-plan="${plan ? esc(plan.jp) : ""}" data-plan-label="${plan ? esc(plan.label) : ""}" style="font-size:10px;color:var(--pks-text-dim);">予定：${plan ? esc(plan.label) : "なし"}</div>
        <label style="font-size:10px;white-space:nowrap;color:var(--pks-text-dim);margin:0;cursor:pointer;"><input type="checkbox" class="cookGreat" data-m="${m}" onchange="onGreatInput(this)" style="width:auto;min-width:0;margin:0 2px 0 0;vertical-align:middle;">大成功</label>
      </div></td>`;
  }).join("")}</tr>`).join("");
  return `<div class="pks-result-section-title">曜日ごとのエナジー（予測）と実績</div>
    <div style="overflow-x:auto;"><table id="dailyTbl" style="border-collapse:collapse;font-size:11px;min-width:100%;">
    <thead><tr><th style="${th}text-align:left;">曜日</th><th style="${th}">その日<br>（予測）</th><th style="${th}">累計<br>（予測）</th><th style="${th}">累計<br>（実績を入力）</th><th style="${th}">その日<br>（実績・自動）</th><th style="${th}">累計との差</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="pks-note" style="margin:6px 0 0;">実績には、その日が終わった時点の週の累計エナジーを入力してください。その日の実績は「当日の累計 − 前日の累計」で自動計算します（前日が未入力の日は空欄）。実績はこの端末に保存されます。</p>
    <div class="pks-result-section-title">実際に作った料理の記録</div>
    <div id="cookSum" style="font-size:12px;line-height:1.8;color:var(--pks-text);margin-bottom:8px;"></div>
    <div style="overflow-x:auto;"><table id="cookTbl" style="border-collapse:collapse;font-size:11px;min-width:100%;">
    <thead><tr><th style="${th}text-align:left;">曜日</th><th style="${th}text-align:left;">朝</th><th style="${th}text-align:left;">昼</th><th style="${th}text-align:left;">夜</th></tr></thead><tbody>${cookRows}</tbody></table></div>
    <p class="pks-note" style="margin:6px 0 0;">料理を選ぶと、「大成功」にチェックを付けられます。選べる料理は、条件①で選んだジャンルだけです。</p>`;
}
function onActualInput(el) {
  const a = loadActuals();
  a[+el.dataset.d] = el.value;
  try { localStorage.setItem(ACT_KEY, JSON.stringify(a)); } catch (e) { /* 保存できなくても動作は続ける */ }
  syncActuals();
}
function syncActuals() {
  const a = loadActuals();
  const has = i => a[i] !== "" && a[i] != null && Number.isFinite(Number(a[i]));
  document.querySelectorAll("#dailyTbl tbody tr").forEach((tr, d) => {
    const inp = tr.querySelector("input"), v = a[d];
    const dayCell = tr.querySelector(".actDay"), dd = tr.querySelector(".actDiff");
    if (!inp || !dayCell || !dd) return;
    if (document.activeElement !== inp) inp.value = v ?? "";
    if (has(d)) {
      const c = Number(v), diff = c - Number(tr.dataset.cum);
      dd.textContent = (diff >= 0 ? "+" : "") + fmtE(diff);
      dd.style.color = diff >= 0 ? "var(--pks-green)" : "var(--pks-red)";
      dayCell.textContent = (d === 0 || has(d - 1)) ? fmtE(c - (d === 0 ? 0 : Number(a[d - 1]))) : "";
    } else {
      dayCell.textContent = "";
      dd.textContent = "";
    }
  });
  syncCooks();
}
const GREAT_KEY = "pks_opt_great_v1";   // 料理実績で大成功だった食事（食事21回分。true/false）
function loadGreat() { try { const a = JSON.parse(localStorage.getItem(GREAT_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function onCookInput(el) {
  const a = loadCooks();
  a[+el.dataset.m] = el.value;
  try { localStorage.setItem(COOK_KEY, JSON.stringify(a)); } catch (e) { /* 保存できなくても動作は続ける */ }
  syncCooks();
}
function onGreatInput(el) {
  const a = loadGreat();
  a[+el.dataset.m] = !!el.checked;
  try { localStorage.setItem(GREAT_KEY, JSON.stringify(a)); } catch (e) { /* 保存できなくても動作は続ける */ }
  syncCooks();
}
// 料理の記録を画面に反映し、予定21食に対する進み具合（作成済み・あと作る予定・予定と違う記録）をまとめる
function syncCooks() {
  const a = loadCooks(), gr = loadGreat();
  const big = new Set(RECIPES.filter(r => r.count >= PRIO_MIN_COUNT).map(r => r.jp));
  const labelOf = jp => { const r = RECIPES.find(x => x.jp === jp); return r ? r.label : jp; };
  let made = 0, none = 0, unrec = 0, same = 0, great = 0, nBig = 0, remainN = 0;
  const remain = new Map(), off = [];
  document.querySelectorAll("#cookTbl select").forEach(sel => {
    const m = +sel.dataset.m, v = a[m] || "";
    if (v && v !== "__none__" && ![...sel.options].some(o => o.value === v)) {   // 選べるジャンルを変えたあとでも、記録済みの料理は消さない
      const op = document.createElement("option"); op.value = v; op.textContent = labelOf(v); sel.appendChild(op);
    }
    sel.value = [...sel.options].some(o => o.value === v) ? v : "";
    const hint = sel.parentElement.querySelector(".cookHint");
    const plan = hint ? hint.dataset.plan : "", planLabel = hint ? hint.dataset.planLabel : "";
    const cb = sel.parentElement.querySelector(".cookGreat");
    const cooked = sel.value !== "" && sel.value !== "__none__";
    if (cb) { cb.disabled = !cooked; cb.checked = cooked && !!gr[m]; }
    const match = sel.value !== "" && (sel.value === "__none__" ? plan === "" : sel.value === plan);
    const who = DAY_NAMES[Math.floor(m / 3)] + MEAL_NAMES[m % 3];
    if (sel.value === "") {
      unrec++;
      if (plan) { remainN++; remain.set(planLabel, (remain.get(planLabel) || 0) + 1); }
    } else if (cooked) {
      made++;
      if (big.has(sel.value)) nBig++;
      if (cb && cb.checked) great++;
      if (match) same++; else off.push(`${who}：${labelOf(sel.value)}（予定：${planLabel || "なし"}）`);
    } else {
      none++;
      if (plan) off.push(`${who}：作らなかった（予定：${planLabel}）`);
    }
    if (hint) hint.style.color = match ? "var(--pks-green)" : "var(--pks-text-dim)";
  });
  const el = document.getElementById("cookSum");
  if (!el) return;
  const remainList = [...remain].sort((x, y) => y[1] - x[1]).map(([n, c]) => `・${esc(n)} ×${c}`).join("<br>");
  el.innerHTML = `<div><b>作成済み ${made}/21食</b>（予定どおり ${same}食 ／ 予定と違う ${off.length}食）　作らなかった ${none}食 ／ 未記録 ${unrec}食</div>
    <div>大成功 ${great}/${made}食 ／ 食材数${PRIO_MIN_COUNT}個以上の料理 ${nBig}食</div>
    <div style="margin-top:4px;"><b>あと作る予定の料理</b>（未記録の予定 ${remainN}食）<br>${remainList || "なし"}</div>
    <div style="margin-top:4px;"><b>予定と違う記録</b><br>${off.length ? off.map(t => "・" + esc(t)).join("<br>") : "なし"}</div>`;
}

/* ===== 最適化結果の保持 ===== */
const RESULT_KEY = "pks_opt_result_v2";   // 実績欄の形式を変えたので、旧版の保存結果は読み込まない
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
const COND_FIELDS = ["enMode", "enMain", "enSub1", "enSub2", "enExBuff", "enField", "enPot", "enE0", "enGenre", "enStock", "enStockMode", "enEffort", "enScope", "enStockInput", "enCarryBoost", "enCarryPot", "enCarryCC", "enPriority"];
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
      eventEffects = o.list.filter(e => EV_KINDS[e.kind]).map(e => ({ kind: e.kind, target: e.target || "all", value: Number(e.value), ing: PKS.normName(e.ing || "") }));   // 食材名の表記ゆれ（ふといながねぎ等）を統一して読む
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
      if (o.map && typeof o.map === "object") for (const [k, v] of Object.entries(o.map)) recipeLvMap[PKS.normName(k)] = clampLv(v);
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

/* ===== レシピレベルのバックアップ（書き出し・読み込み）===== */
// 画面のHTMLを書き換えなくていいように、バックアップ用のボタン類はここで自動的に差し込む
function ensureRecipeBackupUI() {
  if (document.getElementById("recipeBkBox")) return;
  const anchor = document.getElementById("recipeLvBox")
    || document.getElementById("enRecipeMode")?.closest(".field");
  if (!anchor) return;
  const box = document.createElement("div");
  box.id = "recipeBkBox";
  box.className = "field";
  box.style.marginTop = "10px";
  box.innerHTML = `
    <label>レシピレベルのバックアップ</label>
    <div class="pks-row2">
      <button class="pks-btn-secondary" type="button" onclick="recipeLvExportDownload()" style="margin-top:0">ファイルに書き出す</button>
      <button class="pks-btn-secondary" type="button" onclick="recipeLvExportCopy()" style="margin-top:0">JSONをコピーする</button>
    </div>
    <textarea id="recipeLvExportText" class="pks-hidden" rows="5" readonly style="width:100%;margin-top:6px;"></textarea>
    <label style="margin-top:10px;">読み込み（現在のレシピレベルは上書きされます）</label>
    <input type="file" accept=".json,application/json" onchange="recipeLvImportFile(this)">
    <textarea id="recipeLvImportText" rows="3" placeholder="JSONを貼り付け" style="width:100%;margin-top:6px;"></textarea>
    <button class="pks-btn-secondary" type="button" onclick="recipeLvImportTextarea()">貼り付けたJSONを読み込む</button>
    <div class="pks-save-msg" id="recipeBkMsg"></div>`;
  anchor.insertAdjacentElement("afterend", box);
}

function buildRecipeLvJSON() {
  return JSON.stringify({
    app: "pokesleep-energy-optimizer",
    type: "recipe-levels",
    version: 1,
    exportedAt: new Date().toISOString(),
    mode: recipeLvMode,
    uniform: uniformLv(),
    map: recipeLvMap
  }, null, 2);
}

function recipeLvExportDownload() {
  try {
    const blob = new Blob([buildRecipeLvJSON()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    a.href = url;
    a.download = `pokesleep_recipe_levels_${ymd}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showMsg("recipeBkMsg", "ファイルを書き出しました。保存されない場合は「JSONをコピーする」をお試しください", true, 7000);
  } catch (e) {
    console.warn(e);
    showMsg("recipeBkMsg", "ファイルの書き出しに失敗しました。「JSONをコピーする」をお試しください", false, 7000);
  }
}

async function recipeLvExportCopy() {
  const json = buildRecipeLvJSON();
  const ta = document.getElementById("recipeLvExportText");
  try {
    await navigator.clipboard.writeText(json);
    showMsg("recipeBkMsg", "JSONをコピーしました。メモ帳などに貼り付けて保管してください", true, 7000);
  } catch (e) {
    // クリップボードが使えない環境用：テキストを表示して手動コピー
    if (ta) {
      ta.value = json;
      ta.classList.remove("pks-hidden");
      ta.focus();
      ta.select();
    }
    showMsg("recipeBkMsg", "自動コピーできませんでした。下のテキストを全選択してコピーしてください", false, 9000);
  }
}

function recipeLvImportText(text) {
  let o;
  try { o = JSON.parse(text); }
  catch (e) { showMsg("recipeBkMsg", "JSONとして読み込めませんでした。内容をご確認ください", false, 7000); return false; }
  if (!o || typeof o !== "object" || Array.isArray(o) || (o.map == null && o.uniform == null)) {
    showMsg("recipeBkMsg", "対応していない形式のデータです", false, 7000);
    return false;
  }
  // レシピ名がデータにあるものだけ取り込む
  const known = new Set(RECIPES.map(r => r.jp));
  const map = {};
  let added = 0, unknown = 0;
  if (o.map && typeof o.map === "object") {
    for (const [k0, v] of Object.entries(o.map)) {
      const k = PKS.normName(k0);
      if (!known.has(k)) { unknown++; continue; }
      map[k] = clampLv(v);
      added++;
    }
  }
  recipeLvMap = map;
  recipeLvMode = o.mode === "each" ? "each" : "uniform";
  if (o.uniform != null) {
    const el = document.getElementById("enRecipeLv");
    if (el) el.value = clampLv(o.uniform);
  }
  const sel = document.getElementById("enRecipeMode");
  if (sel) sel.value = recipeLvMode;
  document.getElementById("recipeLvBox")?.classList.toggle("pks-hidden", recipeLvMode !== "each");
  renderRecipeLvList();
  persistRecipeLv();
  saveCond();

  const parts = [`レシピ${added}件のレベルを読み込みました`];
  if (unknown) parts.push(`データにないレシピ${unknown}件はスキップ`);
  showMsg("recipeBkMsg", parts.join("／"), true, 9000);
  return true;
}

function recipeLvImportFile(input) {
  const f = input.files && input.files[0];
  if (!f) return;
  if (f.size > 1024 * 1024) {
    showMsg("recipeBkMsg", "ファイルが大きすぎます（1MBまで）", false);
    input.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => { recipeLvImportText(String(reader.result)); input.value = ""; };
  reader.onerror = () => { showMsg("recipeBkMsg", "ファイルを読み込めませんでした", false); input.value = ""; };
  reader.readAsText(f);
}

function recipeLvImportTextarea() {
  const ta = document.getElementById("recipeLvImportText");
  const text = (ta?.value || "").trim();
  if (!text) { showMsg("recipeBkMsg", "JSONを貼り付けてください", false); return; }
  if (recipeLvImportText(text) && ta) ta.value = "";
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
    priority: val("enPriority") === "cook" ? "cook" : "energy",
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

// 最適化の方針（エナジー最大／料理優先）の選択欄。画面のHTMLを書き換えなくていいように、ここで自動的に差し込む
function ensurePriorityUI() {
  if (document.getElementById("enPriority")) return;
  const anchor = document.getElementById("enEffort")?.closest(".field") || document.getElementById("enScope")?.closest(".field");
  if (!anchor) return;
  const box = document.createElement("div");
  box.className = "field";
  box.innerHTML = `<label for="enPriority">最適化の方針</label>
    <div class="pks-sw"><select id="enPriority">
      <option value="energy">エナジー最大（標準）</option>
      <option value="cook">料理優先（食材数${PRIO_MIN_COUNT}個以上の料理を作り続ける）</option>
    </select></div>
    <p class="pks-note" style="margin:4px 0 0;">料理優先：食材数${PRIO_MIN_COUNT}個以上の料理を、できるだけ多くの食事で作る編成を探します。その食数を最大にしたうえで、残りの枠は、週のエナジーが最大になるように（きのみ要員か料理チャンスの役かなどを）選びます。</p>`;
  anchor.insertAdjacentElement("afterend", box);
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
  ensureRecipeBackupUI();   // レシピレベルのバックアップ用ボタンを差し込む
  ensurePriorityUI();       // 最適化の方針の選択欄を差し込む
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
/* ===== 1日フル稼働した場合の1匹あたりの目安（結果の「ポケモン別」に表示）===== */
// 前提：1日（起床15.5時間＋睡眠8.5時間）ずっとチームにいて、げんきは常に81以上（お手伝い時間×0.45）。
// 自分以外のポケモンの効果（おてぼ・おてつだいブースト／サポートなどの即完了）は無視する。自分のおてスピ・おてぼは反映する。
// きのみ＝お手伝いで拾うきのみのエナジー（きのみバースト等のスキル分は含まない）、食材＝お手伝いで拾う食材の数（スキルで得る食材は含まない）
function dailyStats(c) {
  const interval = c.base0 * (1 - Math.min(c.ownSpeed + c.otebo, 0.35)) * genkiMult(150);   // 自分のおてぼ（チーム全員にかかるので自分にも効く）も反映
  const awake = 15.5 * 3600 / interval, sleep = 8.5 * 3600 / interval;
  const sleepIng = (!sleepTap && c.helpsUntilFull < Infinity) ? Math.min(sleep, c.helpsUntilFull) : sleep;   // 睡眠中にタップしないと、所持数が満タンで食材を取れない
  const helps = awake + sleep, ingHelps = awake + sleepIng;
  const berryE = (ingHelps * (1 - c.fr) * c.bp + (helps - ingHelps) * c.bp) * c.perBerry;
  const perIng = c.ingList.reduce((a, x) => a + x[1], 0) + c.extraList.reduce((a, x) => a + x[1], 0);
  const ing = ingHelps * c.fr * c.ingList.reduce((a, x) => a + x[1], 0) + ingHelps * c.extraList.reduce((a, x) => a + x[1], 0);
  let sleepTrig = sleepIng * c.skillRate;
  if (!sleepTap) sleepTrig = Math.min(sleepTrig, c.capNight);   // 睡眠中にためられるスキル発動の上限
  const trig = awake * c.skillRate + sleepTrig;
  return { helps, berryE, ing, trig };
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
  html += dailyHtml(dayTot, dish.P, dish.R);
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
      ${(() => { const d = dailyStats(r.c); return `<div style="border-top:1px solid rgba(169,142,232,0.12);margin-top:4px;padding-top:4px;">
        <div class="pks-pb-row"><span class="pks-pb-ing">1日フル稼働：お手伝い回数</span><span class="pks-pb-val">${d.helps.toFixed(1)}回</span></div>
        <div class="pks-pb-row"><span class="pks-pb-ing">お手伝い時のきのみ確率</span><span class="pks-pb-val">${((1 - r.c.fr) * 100).toFixed(1)}%</span></div>
        <div class="pks-pb-row"><span class="pks-pb-ing">お手伝い時の食材確率</span><span class="pks-pb-val">${(r.c.fr * 100).toFixed(1)}%</span></div>
        <div class="pks-pb-row"><span class="pks-pb-ing">きのみ1個あたりのエナジー</span><span class="pks-pb-val">${fmtE(r.c.perBerry)}</span></div>
        <div class="pks-pb-row"><span class="pks-pb-ing">1日フル稼働：きのみエナジー</span><span class="pks-pb-val">${fmtE(d.berryE)}</span></div>
        <div class="pks-pb-row"><span class="pks-pb-ing">1日フル稼働：食材数</span><span class="pks-pb-val">${d.ing.toFixed(1)}個</span></div>
        <div class="pks-pb-row"><span class="pks-pb-ing">1日フル稼働：スキル回数</span><span class="pks-pb-val">${d.trig.toFixed(2)}回</span></div></div>`; })()}
    </div>`).join("");
  html += `<p class="pks-note" style="margin:6px 0 0;">「1日フル稼働」は、1日ずっと編成され、げんきが常に81以上（お手伝い時間×0.45）だった場合の目安です。自分以外のポケモンの効果（おてぼ・おてつだいの即完了など）は無視し、自分のおてスピ・おてぼは反映しています。きのみはお手伝いで拾う分（きのみバーストは含まない）、食材はお手伝いで拾う分（スキルで得る食材は含まない）、スキル回数は天井・睡眠中の上限を反映しています。</p>`;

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
    "げんきは、チームにいる間10分ごとに1減り、ボックスでは減りません。起床時に回復するのは睡眠中にチームにいたポケモンだけ（睡眠スコア100）という前提です。げんき回復量の性格（↑×1.2／↓×0.88）は、睡眠・スキルによる回復に反映しています",
    "げんきの帯ごとの速度倍率は、設定した値（0.45／0.52／0.58／0.66／0で1.0）を使っています",
    "なべ容量は「(基本容量×日曜2倍＋料理パワーアップS)×キャンプチケット1.5倍」で計算し、容量を超える食材数のレシピは作れません。料理パワーアップSは次の料理だけに効き、料理のたびにリセットされます（期待値で計算）",
    "最終エナジーは「(レシピ画面のエナジー＋追加食材の基礎エナジー)×フィールドボーナス×イベントボーナス」で、大成功は2倍（日曜3倍）がかかります。食材の数ボーナスとレシピレベルは、レシピ食材だけにかかります",
    "回復スキル・料理チャンスS・料理パワーアップS・エナジーチャージ・食材セレクト・きのみバースト系（ばけのかわ・りゅうせいぐん・みかづきのいのり含む）を反映しています。ミミッキュは大成功（3倍）が18%で起きる前提の期待値、ラティオスはドラゴンタイプの種類数とラティアスの編成、クレセリアはエスパータイプの種類数で獲得数が増えます。それ以外のスキル（保留中のゆびをふる・オールマイティー・きのみゾーンを含む）は含めていません（ページ下部の一覧を参照）。バリヤード・メタモンは、チームの他のポケモンからランダムにコピーする期待値（スキルレベルは自身の値）で計算しています",
    "スキルの発動率には「天井」（一定回数のお手伝いでスキルが出なければ、次で確定）を反映しています。上限は、スキルとくい・オールが「142000÷元のお手伝い時間（秒）」回（小数点以下は切り捨て）、それ以外が78回です",
    "ごはんは、起床後1時間・7時間・13時間に作る想定です。その時点までに集まった食材（期待値）と週末備蓄の合計が、それまでに使う食材の合計以上になるように、料理を決めています。月曜の朝は、集まった食材が少ないため、備蓄がないと作れないことがあります。最終日（日曜）の夜に集めた食材は、料理に使えません",
    "睡眠中にストックできるスキル発動は、スキルとくい・オールが最大2回、それ以外は最大1回として計算しています（睡眠中もタップする設定のときは制限しません）",
    "編成の探索は、前半は食材が集まる時間を考えない近似、後半は時間を簡易的に考えた評価で行い、上位の候補と最終案を厳しい評価で比べ直しています。そのため、編成は最適とは限りません",
    "食材ゲットSなどランダムな食材は期待値のため、実際の獲得数とはずれることがあります",
    "結果は目安です。実際のゲームとは差が出る場合があります",
    "計算バージョン：" + OPT_VERSION
  ];
  if (set.ex.mode !== "normal") notes.push(`EXモード（${set.ex.mode === "cyan" ? "シアンの砂浜EX" : "ワカクサ本島EX"}）：メイン=${set.ex.main}、サブ=${set.ex.sub1}・${set.ex.sub2}。好物以外のポケモンはお手伝い時間が長くなります`);
  if (set.priority === "cook") {
    const bigN = dish.P.filter(j => j >= 0 && dish.R[j].count >= PRIO_MIN_COUNT).length;
    notes.push(`料理優先モード：食材数${PRIO_MIN_COUNT}個以上の料理を、21食中${bigN}食で作る提案です。探索では、この食数にボーナス点を付けて最大にしたうえで、エナジーが最大になる編成を選んでいます。表示しているエナジーにはボーナスを含めていません。エナジー最大モードより、週合計が下がることがあります`);
  }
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
    return tl.sim.berryE + tl.sim.skillE + tl.dish.score;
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

/* ===== 編成の探索（固定編成の山登り → 有力候補に絞った組み合わせ探索 → 上位候補の比べ直し → 仕上げ）===== */
// 候補が多いと、ランダムな入れ替えだけでは、よい組み合わせにたどり着きにくい。
// ①まず、5体固定の編成を「全部の入れ替え」から一番よいものを選ぶ山登りで求める（複数回）
// ②その編成と、入れ替えると効果が高い候補だけに絞って、時間帯ごとの入れ替えを探す
//    （前半は簡易な評価、後半は食材が集まる時間を考えた軽量な評価。後半に見つけた上位の編成を覚えておく）
// ③覚えておいた上位の編成を、厳しい評価で比べ直して、一番よいものを選ぶ
// ④最後に、厳しい評価で、1体ずつ入れ替えを試す（仕上げ）
// 主要な役：好物のきのみ・食材とくい・料理チャンス・げんき回復（オール／みかづきのいのり）
function isCoreRole(c, set) {
  return (c.category === "きのみ" && c.isFav) || c.category === "食材" || c.kind === "cc" || c.kind === "all" || (c.kind === "bbGroup" && c.val > 0);
}
function* fullGen(C, set, R, effort, out) {
  const nAll = C.length, size = Math.max(1, Math.min(set.teamSize || TEAM_SIZE, nAll));
  LITE_WARM = null;   // 軽量評価の出発点をリセット
  // 探索の範囲：主要な役の候補が5体以上いれば、まず「固定の5体」をその候補だけから選ぶ。そのあとの入れ替えの探索は、全候補を対象にする
  let base = C.map((_, i) => i);
  out.coreCount = 0;
  if (set.scope !== "all") {
    const core = base.filter(i => isCoreRole(C[i], set));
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
  const sp = createSearch(Cp, set, R, { init: team.map((_, k) => k), phase1Iters: Math.max(1, Math.round(100 * effort)), phase2Iters: Math.max(1, Math.round(1500 * effort)), seed: 20261110, lateFrac: LITE_FRAC });
  while (!sp.done) {
    sp.step(sp.lite ? 1 : 3);   // 軽量な時系列評価は1回が重いので、1回ずつ進める
    yield { p: 0.4 + 0.32 * sp.progress(), msg: sp.lite ? "食材が集まる時間を考えて、編成を磨いています…" : "時間帯ごとの入れ替えを探しています…" };
  }
  // 後半の探索で見つけた上位の編成を、厳しい評価で比べ直して、一番よいものを選ぶ
  const toFull = sc => sc.map(b => b.map(k => poolIdx[k]));
  let bestFull = toFull(sp.best);
  if (sp.elite.length) {
    const keyOf = sc => JSON.stringify(sc);
    const lists = sp.elite.map(e => toFull(e.sc));
    if (!lists.some(sc => keyOf(sc) === keyOf(bestFull))) lists.push(bestFull);
    let bs = -Infinity;
    for (let i = 0; i < lists.length; i++) {
      yield { p: 0.72 + 0.08 * (i / lists.length), msg: "上位の編成を、厳しい評価で比べています…" };
      const v = strictTotal(lists[i], C, set, R);
      if (v > bs) { bs = v; bestFull = lists[i]; }
    }
  }
  out.best = bestFull;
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
  return tl.sim.berryE + tl.sim.skillE + tl.dish.score;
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
  if (set.priority === "cook") {
    if (!R.some(r => r.count >= PRIO_MIN_COUNT)) warnings.push(`料理優先モードですが、食材数${PRIO_MIN_COUNT}個以上のレシピが選べる範囲（料理ジャンルの設定）にありません`);
    const baseCap = Math.round((set.pot + set.potAdd) * set.potMult * (campTicket ? ENERGY.pot.ticketMult : 1));
    if (baseCap < PRIO_MIN_COUNT) warnings.push(`なべ容量が約${baseCap}個（平日・料理パワーアップSなどで増える分を除く）のため、食材数${PRIO_MIN_COUNT}個以上の料理は、なべ容量を増やすスキルがないと作れません`);
  }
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
    pokemonDB = PKS.normalizeDB(data);   // 食材名・スキル名の表記ゆれの統一、ミュウのメインスキル名の変更
    try { localStorage.setItem(POKEMON_CACHE_KEY, text); } catch (e) { /* 保存できなくても動作は続ける */ }
    return true;
  } catch (e) {
    console.warn("pokemon_data.json読み込みエラー:", e);
    const line = text ? guessJsonLine(text) : 0;
    const where = line ? `（${line}行目付近：カンマの付け忘れ・余分なカンマの可能性があります）` : "";
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(POKEMON_CACHE_KEY) || "null"); } catch (_) { cached = null; }
    if (Array.isArray(cached) && cached.length) {
      pokemonDB = PKS.normalizeDB(cached);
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
  if (nb) { nb.innerHTML = `<div class="pks-pokemon-card">${pokemonFormHTML("newcard", null)}</div>`; onPokemonChange("newcard"); }
  renderSavedManager();      // 候補の一覧も更新される
  renderEnergySettings();
  restoreResult();
}

function showVersionBadge() {
  if (document.getElementById("optVersionBadge")) return;
  const el = document.createElement("div");
  el.id = "optVersionBadge";
  el.style.cssText = "position:relative;z-index:5;max-width:520px;margin:0 auto 8px;text-align:right;font-size:10px;color:#a98ee8;opacity:0.85;";
  el.textContent = "計算バージョン：" + OPT_VERSION;
  document.body.insertBefore(el, document.body.firstChild);
  console.log("エナジー最適化 " + OPT_VERSION);
}
showVersionBadge();
initTabs();
loadDB();
