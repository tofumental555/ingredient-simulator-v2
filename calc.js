/* =====================================================================
 * calc.js — 食材シミュレーター（index.html）とエナジー最適化ツール（optimizer.html）の共通部分
 *  v7.0（2026-12-03）
 *
 *  ・ポケモン1匹の基本性能（お手伝い時間・食材確率・スキル確率・食材スロット・最大所持数・きのみの数）
 *  ・保存ポケモンの検証・読み書き（localStorage）。2つのツールは同じ保存データを使う
 *  ・ミュウの食材／メインスキルの差し替え
 *  ・名前の表記ゆれの統一（normName / normalizeDB / deepNorm）
 *  ・食材Cを持たないポケモンの食材配列の制限（patternsFor / coercePattern / refreshPatternSelect）
 *
 *  式を直すときは、このファイルだけを直せば、両方のツールに反映されます。
 *
 *  v7.0 の変更点
 *   - 性格：スキル確率 ↑×1.2／↓×0.8（旧 ×1.1／×0.9）。げんき回復↑×1.2／↓×0.88 を追加
 *   - スキル確率の「天井」（一定回数発動しないと次で確定）を反映
 *   - いいキャンプチケットの最大所持数×1.2は、小数点以下を切り上げ
 *   - 食材Cがnullのポケモンは、食材配列に aac・abc を選べない
 *   - 食材名・スキル名の表記ゆれを統一。ミュウのメインスキル名を「オールマイティー」に
 * ===================================================================== */
(function (root) {
  "use strict";
  const PKS = {};

  /* ---------- 定数 ---------- */
  PKS.SUB_SKILLS   = ["その他","きのみの数S","おてスピM","おてスピS","おてぼ","食材確率M","食材確率S","スキル確率M","スキル確率S","最大所持数アップS","最大所持数アップM","最大所持数アップL"];
  PKS.PATTERNS     = ["aaa","aab","aac","aba","abb","abc"];
  PKS.NATURES_UP   = [["other","その他（補正なし）"],["speedUp","おてスピ↑"],["foodUp","食材確率↑"],["skillUp","スキル確率↑"],["healUp","げんき回復↑"]];
  PKS.NATURES_DOWN = [["other","その他（補正なし）"],["speedDown","おてスピ↓"],["foodDown","食材確率↓"],["skillDown","スキル確率↓"],["healDown","げんき回復↓"]];
  PKS.SUB_IDS      = ["sub10","sub25","sub50","sub70","sub80"];
  PKS.SUB_LABELS   = ["Lv10","Lv25","Lv50","Lv70","Lv80"];
  PKS.SUB_UNLOCK   = [10, 25, 50, 70, 80];
  PKS.WEEK_SECONDS = 7 * 86400;
  PKS.LEVEL_TIME_COEF = 0.002;
  PKS.GENKI_TOP_MULT = 0.45;                          // げんき81以上のお手伝い時間の倍率
  PKS.CAMP = { speed: 1.2, inventory: 1.2 };          // いいキャンプチケット：お手伝いスピード・最大所持数
  PKS.MEW_NAMES = ["ミュウ"];
  PKS.SAVED_KEY = "pks_ing_sim_saved_pokemon_v1";
  PKS.SAVED_MAX = 200;

  // 性格の補正（wiki確認済み 2026-12-03）
  //  おてつだいスピード：↑でお手伝い時間×0.9／↓で×1.075、食材確率：↑×1.2／↓×0.8
  //  スキル確率：↑×1.2／↓×0.8、げんき回復量：↑×1.2／↓×0.88
  PKS.NATURE = { speedUpTime: 0.9, speedDownTime: 1.075, foodUp: 1.2, foodDown: 0.8, skillUp: 1.2, skillDown: 0.8, healUp: 1.2, healDown: 0.88 };

  // スキル確率の天井：一定回数のお手伝いでスキルが発動しないと、次のお手伝いで確定する
  //  スキルとくい・オール：142000 ÷ 元のお手伝い時間（秒）回（小数点以下は切り捨て）／それ以外：78回
  PKS.SKILL_CEIL = { skillSpecialistSeconds: 142000, other: 78 };

  /* ---------- 名前の表記ゆれの統一 ---------- */
  // 食材名：「ふといナガネギ」「おいしいしっぽ」などに統一
  PKS.NAME_ALIAS = {
    "ふといながねぎ": "ふといナガネギ", "ふといネギ": "ふといナガネギ", "太いナガネギ": "ふといナガネギ",
    "おいしいシッポ": "おいしいしっぽ", "おいしいしっポ": "おいしいしっぽ",
    "あまいみつ": "あまいミツ", "とくせんりんご": "とくせんリンゴ"
  };
  // 括弧の前の空白（半角・全角）を消し、別名を正式名に直す。文字列以外はそのまま返す
  PKS.normName = function (s) {
    if (typeof s !== "string") return s;
    const t = s.replace(/[\s\u3000]+(?=[(（])/g, "").trim();
    return Object.prototype.hasOwnProperty.call(PKS.NAME_ALIAS, t) ? PKS.NAME_ALIAS[t] : t;
  };
  // オブジェクト／配列の中の文字列（キーも）を、すべて normName にかける（energy_data.json 用）
  PKS.deepNorm = function deepNorm(o) {
    if (typeof o === "string") return PKS.normName(o);
    if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) o[i] = deepNorm(o[i]); return o; }
    if (o && typeof o === "object") {
      for (const k of Object.keys(o)) {
        const nk = PKS.normName(k), v = deepNorm(o[k]);
        if (nk !== k) delete o[k];
        o[nk] = v;
      }
    }
    return o;
  };
  // ミュウのメインスキル名（旧名 → 新名）
  PKS.MEW_SKILL_RENAME = { "ゆびをふる": "オールマイティー" };
  // pokemon_data.json の中身を正規化する（読み込み直後に1回呼ぶ）
  PKS.normalizeDB = function (list) {
    if (!Array.isArray(list)) return list;
    for (const p of list) {
      if (!p || typeof p !== "object") continue;
      for (const k of ["name", "skillType", "ingredientA", "ingredientB", "ingredientC"]) if (typeof p[k] === "string") p[k] = PKS.normName(p[k]);
      if (Array.isArray(p.skillIngredients)) p.skillIngredients = p.skillIngredients.map(PKS.normName);
      if (Array.isArray(p.mewIngredients)) p.mewIngredients = p.mewIngredients.map(pool => {
        const o = {}; for (const [n, c] of Object.entries(pool || {})) o[PKS.normName(n)] = c; return o;
      });
      if (p.mewSkills && typeof p.mewSkills === "object") {
        const o = {};
        for (const [n, v] of Object.entries(p.mewSkills)) { const nn = PKS.normName(n); o[PKS.MEW_SKILL_RENAME[nn] || nn] = v; }
        p.mewSkills = o;
        if (typeof p.skillType === "string" && PKS.MEW_SKILL_RENAME[p.skillType]) p.skillType = PKS.MEW_SKILL_RENAME[p.skillType];
      }
    }
    return list;
  };

  /* ---------- 食材配列（食材Cを持たないポケモンは、aac・abc を選べない）---------- */
  PKS.hasC = function (pokemon) { return !!(pokemon && pokemon.ingredientC); };
  PKS.patternsFor = function (pokemon) {
    return PKS.hasC(pokemon) ? PKS.PATTERNS.slice() : PKS.PATTERNS.filter(x => !x.includes("c"));
  };
  // 使えない配列は、cをbに読み替える（aac→aab、abc→abb）
  PKS.coercePattern = function (pokemon, pat) {
    if (!PKS.PATTERNS.includes(pat)) pat = "aab";
    return PKS.hasC(pokemon) ? pat : pat.replace(/c/g, "b");
  };
  // 画面の「食材配列」の選択肢を、選んだポケモンに合わせる（使えない配列は無効にして隠す）
  PKS.refreshPatternSelect = function (pre, db) {
    const doc = root.document;
    if (!doc) return;
    const pSel = doc.getElementById(pre + "_p"), patSel = doc.getElementById(pre + "_pat");
    if (!pSel || !patSel) return;
    let list = db;
    if (!Array.isArray(list)) { try { list = pokemonDB; } catch (e) { list = null; } }   // 各ページのグローバル変数 pokemonDB
    if (!Array.isArray(list)) return;
    const pk = list.find(x => x.name === pSel.value);
    if (!pk) return;
    const ok = new Set(PKS.patternsFor(pk));
    for (const o of patSel.options) { const bad = !ok.has(o.value); o.disabled = bad; o.hidden = bad; }
    if (!ok.has(patSel.value)) patSel.value = PKS.coercePattern(pk, patSel.value);
  };

  /* ---------- 小物 ---------- */
  PKS.esc = function (s) {
    return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  };
  PKS.newSavedId = function () {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  };

  /* ---------- 保存ポケモン ---------- */
  // 保存・読み込み時の値検証（不正なJSONが混ざっても壊れないようにする）。
  // sl=スキルレベル、sk=ミュウのメインスキル、mi=ミュウの食材（3枠）。知らない項目は消えないよう、ここで通す
  PKS.sanitizeSaved = function (raw) {
    if (!raw || typeof raw !== "object") return null;
    const p = String(raw.p ?? "").trim().slice(0, 60);
    if (!p) return null;
    let lv = Math.round(Number(raw.lv));
    if (!Number.isFinite(lv)) lv = 50;
    lv = Math.min(100, Math.max(1, lv));
    const pat = PKS.PATTERNS.includes(raw.pat) ? raw.pat : "aab";
    const nu = PKS.NATURES_UP.some(([v]) => v === raw.nu) ? raw.nu : "other";
    const nd = PKS.NATURES_DOWN.some(([v]) => v === raw.nd) ? raw.nd : "other";
    const subsIn = Array.isArray(raw.subs) ? raw.subs : [];
    const subs = PKS.SUB_IDS.map((_, i) => PKS.SUB_SKILLS.includes(subsIn[i]) ? subsIn[i] : "その他");
    const label = String(raw.label ?? "").trim().slice(0, 40) || `${p} Lv${lv}`;
    const id = (typeof raw.id === "string" && /^[a-z0-9]{4,24}$/i.test(raw.id)) ? raw.id : PKS.newSavedId();
    let sl = Math.round(Number(raw.sl));
    if (!Number.isFinite(sl)) sl = 6;
    sl = Math.min(7, Math.max(1, sl));
    let sk = typeof raw.sk === "string" ? PKS.normName(raw.sk.trim().slice(0, 40)) : "";
    if (sk && PKS.MEW_NAMES.includes(p) && PKS.MEW_SKILL_RENAME[sk]) sk = PKS.MEW_SKILL_RENAME[sk];   // 旧データ：ミュウの「ゆびをふる」→「オールマイティー」
    const mi = Array.isArray(raw.mi) ? [0, 1, 2].map(i => PKS.normName(String(raw.mi[i] ?? "").trim().slice(0, 20))) : [];
    const out = { id, label, p, lv, pat, nu, nd, subs, sl };
    if (sk) out.sk = sk;
    if (mi.some(Boolean)) out.mi = mi;
    return out;
  };
  PKS.sameContent = function (a, b) {
    return a.p === b.p && a.lv === b.lv && a.pat === b.pat && a.nu === b.nu && a.nd === b.nd && a.sl === b.sl
      && (a.sk || "") === (b.sk || "") && (a.mi || []).join("|") === (b.mi || []).join("|")
      && a.subs.join("|") === b.subs.join("|");
  };
  PKS.uniqueLabel = function (list, base) {
    let label = base, n = 2;
    while (list.some(s => s.label === label)) label = `${base} (${n++})`;
    return label;
  };
  PKS.loadSaved = function () {
    try {
      const raw = root.localStorage.getItem(PKS.SAVED_KEY);
      if (!raw) return { list: [], ok: true };
      const arr = JSON.parse(raw);
      return { list: (Array.isArray(arr) ? arr : []).map(PKS.sanitizeSaved).filter(Boolean).slice(0, PKS.SAVED_MAX), ok: true };
    } catch (e) {
      console.warn("保存データの読み込みに失敗:", e);
      return { list: [], ok: false };
    }
  };
  PKS.persistSaved = function (list) {
    try { root.localStorage.setItem(PKS.SAVED_KEY, JSON.stringify(list)); return true; }
    catch (e) { console.warn("保存データの書き込みに失敗:", e); return false; }
  };

  /* ---------- ミュウ：選んだ食材・メインスキルに差し替える ---------- */
  // 返り値：{ pokemon: 差し替え後のポケモンデータ, saved: 食材の並び(pat)を直した保存データ }
  PKS.resolvePokemon = function (pokemon, saved) {
    if (pokemon.mewIngredients || pokemon.mewSkills) {
      const ov = {};
      const pools = pokemon.mewIngredients;
      if (pools && saved.mi && saved.mi.some(Boolean)) {
        const pick = i => (saved.mi[i] && pools[i] && pools[i][saved.mi[i]] != null) ? saved.mi[i] : null;
        const m0 = pick(0), m1 = pick(1), m2 = pick(2);
        if (m0) { ov.ingredientA = m0; ov["1a"] = pools[0][m0]; }
        if (m1) { ov.ingredientB = m1; ov["2b"] = pools[1][m1]; }
        if (m2) { ov.ingredientC = m2; ov["3c"] = pools[2][m2]; }
        saved = Object.assign({}, saved, { pat: "a" + (m1 ? "b" : "a") + (m2 ? "c" : "a") });   // 1・2・3枠目をそれぞれ別の食材として扱う
      }
      const skName = saved.sk || pokemon.skillType;
      if (saved.sk) ov.skillType = saved.sk;
      if (pokemon.mewSkills && Object.prototype.hasOwnProperty.call(pokemon.mewSkills, skName)) ov.skillRate = pokemon.mewSkills[skName];   // ミュウは、スキルごとに発動確率が違う
      pokemon = Object.assign({}, pokemon, ov);
    } else if (saved.sk) {
      pokemon = Object.assign({}, pokemon, { skillType: saved.sk });
    }
    return { pokemon, saved };
  };

  /* ---------- ポケモン1匹の基本性能 ----------
   * pokemon: pokemon_data.json の1件（ミュウは resolvePokemon を通した後のもの）
   * saved  : { lv, pat, nu, nd, subs }
   * opt    : { camp, campSpeed, campInv, timeMult, ingPlus, invPlus, skillRateMult, extraPerHelp }
   *          camp=いいキャンプチケット使用／timeMult=お手伝い時間の倍率（EXなど）／ingPlus=食材獲得数の追加
   *          invPlus=最大所持数の追加／skillRateMult=スキル確率の倍率／extraPerHelp=1回のお手伝いで追加で拾う食材数
   * 返り値：baseTime=げんき・おてスピ補正前のお手伝い時間（秒）。実際の間隔=baseTime×(1−おてスピ)×げんき倍率
   *         skillRate=天井を考慮した、1回のお手伝いあたりの実質のスキル発動率（skillRateRaw=天井を考慮する前の確率）
   *         healMult=性格によるげんき回復量の倍率
   */
  PKS.pokemonStats = function (pokemon, saved, opt) {
    opt = opt || {};
    const NT = PKS.NATURE;
    const level = saved.lv, subs = saved.subs;
    const pattern = PKS.coercePattern(pokemon, saved.pat);   // 食材Cがないポケモンは、cをbに読み替える
    const act = subs.filter((_, i) => level >= PKS.SUB_UNLOCK[i]);
    const cnt = s => act.filter(x => x === s).length;

    // お手伝い時間
    let tf = 1.0;
    if (saved.nu === "speedUp") tf *= NT.speedUpTime;
    if (saved.nd === "speedDown") tf *= NT.speedDownTime;
    const levelCoef = 1 - (level - 1) * PKS.LEVEL_TIME_COEF;
    const campCoef = opt.camp ? (1 / (opt.campSpeed || PKS.CAMP.speed)) : 1.0;
    const baseTime = pokemon.helpTime * levelCoef * tf * campCoef * (opt.timeMult ?? 1);
    const ownSpeed = cnt("おてスピM") * 0.14 + cnt("おてスピS") * 0.07;
    const otebo = cnt("おてぼ") * 0.05;

    // 食材確率（基礎×(1＋サブスキル加算)×性格）
    let fr = (pokemon.ingredientFindRate ?? 0) / 100;
    fr *= (1 + 0.36 * cnt("食材確率M") + 0.18 * cnt("食材確率S"));
    if (saved.nu === "foodUp") fr *= NT.foodUp;
    if (saved.nd === "foodDown") fr *= NT.foodDown;
    fr = Math.max(0, Math.min(1, fr));

    // スキル確率
    let skillRateRaw = (pokemon.skillRate ?? 0) / 100;
    skillRateRaw *= (1 + 0.36 * cnt("スキル確率M") + 0.18 * cnt("スキル確率S"));
    if (saved.nu === "skillUp") skillRateRaw *= NT.skillUp;
    if (saved.nd === "skillDown") skillRateRaw *= NT.skillDown;
    skillRateRaw = Math.max(0, skillRateRaw * (opt.skillRateMult ?? 1));

    // スキル確率の天井：N回のお手伝いでスキルが出なければ、次のお手伝いで確定する。
    // 発動から次の発動までのお手伝い回数の期待値は (1−(1−p)^N)/p なので、1回あたりの実質の発動率は p/(1−(1−p)^N)
    const isSkillType = pokemon.category === "スキル" || pokemon.category === "オール" || pokemon.category === "All";
    const ceilN = isSkillType && pokemon.helpTime > 0
      ? Math.max(1, Math.floor(PKS.SKILL_CEIL.skillSpecialistSeconds / pokemon.helpTime))
      : PKS.SKILL_CEIL.other;
    const q = Math.min(1, skillRateRaw);
    const skillRate = q > 0 ? q / (1 - Math.pow(1 - q, ceilN)) : 0;

    // げんき回復量（性格）
    const healMult = (saved.nu === "healUp" ? NT.healUp : 1) * (saved.nd === "healDown" ? NT.healDown : 1);

    // 食材スロット（Lv30で2枠目、Lv60で3枠目が解放）。sp=スロットの配分（解放済みの枠で等分）
    const slots = level < 30 ? [1] : level < 60 ? [1, 2] : [1, 2, 3];
    const sp = 1 / slots.length;
    const slotIng = [];
    const ingList = [];
    let avgIng = 0;
    const ingPlus = opt.ingPlus || 0;
    for (const slot of slots) {
      let ing = null, c = 0;
      if (slot === 1) { ing = pokemon.ingredientA; c = pokemon["1a"] ?? 0; }
      else if (slot === 2) {
        const t = pattern[1];
        ing = t === "a" ? pokemon.ingredientA : pokemon.ingredientB;
        c = t === "a" ? (pokemon["2a"] ?? 0) : (pokemon["2b"] ?? 0);
      } else {
        const t = pattern[2];
        if (t === "a") { ing = pokemon.ingredientA; c = pokemon["3a"] ?? 0; }
        else if (t === "b") { ing = pokemon.ingredientB; c = pokemon["3b"] ?? 0; }
        else { ing = pokemon.ingredientC; c = pokemon["3c"] ?? 0; }
      }
      if (ing && c > 0) c += ingPlus;
      if (ing && c > 0) {
        slotIng.push({ slot, ing, cnt: c, sp });
        ingList.push([ing, c * sp]);
        avgIng += c * sp;
      }
    }

    // きのみの数・最大所持数・満タンまでのお手伝い回数
    const bp = (pokemon.berryCount ?? (pokemon.category === "きのみ" ? 2 : 1)) + cnt("きのみの数S");   // berryCount：きのみの数を個別に指定するポケモン（ミュウなど）
    const invMult = opt.camp ? (opt.campInv || PKS.CAMP.inventory) : 1;
    // いいキャンプチケットの最大所持数は、小数点以下を切り上げ（浮動小数点の誤差で1個増えないよう、1e-9を引いてから切り上げる）
    const maxInv = (pokemon.maxInventory != null)
      ? Math.ceil((pokemon.maxInventory + cnt("最大所持数アップS") * 6 + cnt("最大所持数アップM") * 12 + cnt("最大所持数アップL") * 18 + (opt.invPlus || 0)) * invMult - 1e-9) : null;
    const avgPerHelp = (1 - fr) * bp + fr * avgIng + (opt.extraPerHelp || 0);
    const helpsUntilFull = (maxInv && maxInv > 0 && avgPerHelp > 0) ? maxInv / avgPerHelp : Infinity;

    return { level, cnt, baseTime, ownSpeed, otebo, fr, skillRate, skillRateRaw, skillCeil: ceilN, healMult, slotIng, ingList, avgIng, bp, maxInv, avgPerHelp, helpsUntilFull };
  };

  /* ---------- 画面側のフック（index.html・optimizer.html 共通）---------- */
  // ポケモンを選び直したとき・カードが追加されたときに、食材配列の選択肢を自動で整える
  if (root.document) {
    root.document.addEventListener("change", e => {
      const t = e.target;
      if (t && t.tagName === "SELECT" && typeof t.id === "string" && /_p$/.test(t.id)) PKS.refreshPatternSelect(t.id.slice(0, -2));
    });
    const startObserver = () => {
      if (!root.MutationObserver || !root.document.body) return;
      new root.MutationObserver(muts => {
        for (const m of muts) for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          const sels = (n.matches && n.matches("select[id$='_pat']")) ? [n] : (n.querySelectorAll ? [...n.querySelectorAll("select[id$='_pat']")] : []);
          sels.forEach(s => PKS.refreshPatternSelect(s.id.slice(0, -4)));
        }
      }).observe(root.document.body, { childList: true, subtree: true });
    };
    if (root.document.readyState === "loading") root.document.addEventListener("DOMContentLoaded", startObserver);
    else startObserver();
  }

  if (typeof module !== "undefined" && module.exports) module.exports = PKS;
  else root.PKS = PKS;
})(typeof window !== "undefined" ? window : globalThis);
