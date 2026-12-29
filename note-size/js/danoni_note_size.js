'use strict';
/**
 * Dancing☆Onigiri カスタムjs - ノートの大きさ (note-size) v1.0.0
 *
 * ノート（矢印・フリーズアロー）とステップゾーンの大きさを、「レーンの幅の何％」で決める。
 * 横に長い作品を、タブレットで画面いっぱいに縮めて遊ぶと、ノートが小さく見える。
 * そういう作品はレーンの間隔が広い（作品の指定・本体 Ver 53 の LaneSpread の Wide / Wider）ので、
 * ノートをレーンの幅に合わせて大きくすると、見た目の大きさをほかの作品にそろえられる。
 *
 *   - レーンの幅 = キーの同じ段の、隣のレーンとの間隔（いちばん狭い所）。ふつうの作品は 55px で、ノートは 50px（約 91%）。
 *   - 大きくするのは見た目だけ。判定・ノートの流れる位置・速さは変わらない（部品を、それぞれの中心から CSS の scale で広げる）。
 *   - 本体の部品は作り替えない。本体が書く transform（回転・本体のアニメーション）とは別の値（scale）なので、ぶつからない。
 *   - 本体 Ver 27 以降の部品の名前（arrowTop・frzTop・frzBar・stepRoot など）に合わせてある。
 *
 *   - 広げないもの: Flat（ステップゾーンの代わりの線）・リングノート。タップの当たる範囲も変わらない（本体が決める）。
 *
 * ■ ランチャー（_launcher）が要る
 *   既定は「使う: OFF」（入れただけでは、作品の見た目を変えない）。ON にするのは、ランチャーの画面か、
 *   作品の作者の指定（g_danoniPluginPreset['note-size']。指定を読むのはランチャー）。ランチャーが無いページでは何もしない。
 *
 * 【使い方】
 *   作品に入れる: |customjs=danoni_launcher.js,danoni_note_size.js|
 *   遊ぶ人が足す: ダンおに＋（拡張機能）の設定の「ユーザー追加のカスタムJS」に、このファイルを追加する。
 */
(() => {

    const STYLE_ID = `danoniNoteSizeStyle`;

    // ---- ランチャーの規格: 宣言と登録 ----
    const def = {
        id: `note-size`,
        name: { ja: `ノートの大きさ`, en: `Note size` },
        version: `1.0.0`,
        description: {
            ja: `ノートとステップゾーンを、レーンの幅に合わせた大きさにします。`,
            en: `Sizes notes and step zones to match the lane width.`,
        },
        settings: [
            { key: `enabled`, type: `toggle`, label: { ja: `使う`, en: `Enable` }, default: false },
            {
                key: `percent`, type: `number`, label: { ja: `レーンの幅に対する大きさ`, en: `Size vs. lane width` },
                min: 50, max: 120, step: 5, default: 90, unit: `%`,
                note: { ja: `ふつうの作品では、90% で元の大きさです`, en: `90% keeps the usual size in most works` },
            },
            {
                key: `shrink`, type: `toggle`, label: { ja: `小さくもする`, en: `Allow smaller notes` }, default: false,
                note: { ja: `レーンが狭い作品で、元より小さくします`, en: `Makes notes smaller in works with narrow lanes` },
            },
            {
                key: `limit`, type: `select`, label: { ja: `大きくする上限`, en: `Max enlargement` }, default: `2`,
                options: [
                    { value: `1.5`, label: { ja: `1.5 倍`, en: `1.5x` } },
                    { value: `2`, label: { ja: `2 倍`, en: `2x` } },
                    { value: `3`, label: { ja: `3 倍`, en: `3x` } },
                    { value: `none`, label: { ja: `上限なし`, en: `No limit` } },
                ],
            },
        ],
        values: { enabled: false, percent: 90, shrink: false, limit: `2` },
    };
    const list = (window.g_danoniPlugins ??= []);
    if (list.some(p => p.id === def.id)) {
        return;
    }
    list.push(def);

    /* ---------------- 使えるか ---------------- */

    const scaleOk = (() => {
        try {
            return typeof CSS !== `undefined` && CSS !== null && typeof CSS.supports === `function` && CSS.supports(`scale`, `2`);
        } catch {
            return false;
        }
    })();
    const hooksOk = (() => {
        try {
            return typeof g_customJsObj === `object` && g_customJsObj !== null && Array.isArray(g_customJsObj.main)
                && typeof g_workObj === `object` && g_workObj !== null;
        } catch {
            return false;
        }
    })();
    if (!scaleOk) {
        def.unsupported = { ja: `このブラウザでは使えません`, en: `Not supported in this browser` };
    } else if (!hooksOk) {
        def.unsupported = { ja: `プレイの開始のフックがある本体が要ります`, en: `Needs an engine version with the play-start hook` };
    }

    /* ---------------- 値 ---------------- */

    const num = (_v, _min, _max, _def) => (Number.isFinite(Number(_v)) ? Math.min(Math.max(Number(_v), _min), _max) : _def);

    /** 本体のノートの大きさ（どの版も 50） */
    const arrowWidth = () => {
        try {
            if (typeof C_ARW_WIDTH === `number` && C_ARW_WIDTH > 0) {
                return C_ARW_WIDTH;
            }
        } catch {
            // 下へ
        }
        return 50;
    };

    /** いまプレイ中か（g_currentPage の無い古い本体では、プレイ画面の部品があるかで決める） */
    const isPlaying = () => {
        try {
            if (typeof g_currentPage !== `undefined`) {
                return g_currentPage === `main`;
            }
        } catch {
            // 下へ
        }
        return document.getElementById(`mainSprite`) !== null;
    };

    /**
     * レーンの幅: キーの同じ段の、隣のレーンとの間隔の、いちばん狭い所（px・本体の座標）。分からなければ null。
     *   本体 Ver 53 の LaneSpread（Wide / Wider）で広げた間隔も、ここに入る（ステップゾーンの位置から測るため）。
     *   段（上段・下段）は、キーの定義（pos が div を超えるか）で分ける。本体のレイヤー（g_workObj.dividePos）で分けると、
     *   Scroll の Alternate・StepArea の Alt-Crossing などで隣のレーンが別のレイヤーに分かれ、間隔が 2 倍に測られる
     */
    const lanePitch = () => {
        let stepX = null;
        let posList = null;
        let divideCnt = NaN;
        try {
            stepX = g_workObj.stepX;
            const ptn = `${g_keyObj.currentKey}_${g_keyObj.currentPtn}`;
            posList = g_keyObj[`pos${ptn}`];
            divideCnt = Number(g_keyObj[`div${ptn}`]) - 1;
        } catch {
            return null;
        }
        if (!Array.isArray(stepX) || stepX.length === 0) {
            return null;
        }
        const byRow = new Map();
        stepX.forEach((x, j) => {
            if (!Number.isFinite(x)) {
                return;
            }
            const row = Array.isArray(posList) && Number.isFinite(divideCnt) && Number(posList[j]) > divideCnt ? 1 : 0;
            (byRow.get(row) ?? byRow.set(row, new Set()).get(row)).add(x);
        });
        let pitch = Infinity;
        byRow.forEach(xs => {
            const sorted = [...xs].sort((a, b) => a - b);
            sorted.slice(1).forEach((x, i) => {
                const d = x - sorted[i];
                if (d > 1 && d < pitch) {
                    pitch = d;
                }
            });
        });
        if (Number.isFinite(pitch)) {
            return pitch;
        }
        // レーンが 1 つしか無いときは、本体の決めた間隔
        try {
            const blank = Number(g_keyObj.blank);
            return blank > 0 ? blank : null;
        } catch {
            return null;
        }
    };

    /** いまの設定とレーンの幅から、元の大きさの何倍にするか（1 なら変えない） */
    const scaleOf = () => {
        const v = def.values;
        if (v.enabled !== true || def.unsupported !== undefined) {
            return { scale: 1, pitch: null };
        }
        const pitch = lanePitch();
        if (pitch === null) {
            return { scale: 1, pitch: null };
        }
        let k = pitch * num(v.percent, 50, 120, 90) / 100 / arrowWidth();
        if (v.shrink !== true) {
            k = Math.max(k, 1);
        }
        if (v.limit !== `none`) {
            k = Math.min(k, num(v.limit, 1, 10, 2));
        }
        k = Math.min(Math.max(k, 0.3), 10);
        // 小数 3 桁まで（ほぼ 1 なら変えない）
        k = Math.round(k * 1000) / 1000;
        return { scale: Math.abs(k - 1) < 0.005 ? 1 : k, pitch };
    };

    /* ---------------- 広げる（CSS の scale） ---------------- */

    // 部品は、それぞれの中心から広げる（scale の起点は、既定で要素の中心）。
    // 入れ物（Ver 50 以降の frzTopRoot など）と中身の両方を広げると 2 重になるので、中身（枠・塗り）だけを選ぶ。
    const prefix = _sels => _sels.map(s => `#mainSprite ${s}`).join(`,\n`);
    const SEL_FULL = prefix([
        // 矢印（枠・塗り）。dummy は作品が置く飾りの矢印
        `[id^="arrowTop"]`, `[id^="arrowShadow"]`, `[id^="dummyArrowTop"]`, `[id^="dummyArrowShadow"]`,
        // フリーズアローの始点・終点（枠・塗り）
        `[id^="frzTop"]:not([id*="Root"])`, `[id^="frzBtm"]:not([id*="Root"])`,
        `[id^="dummyFrzTop"]:not([id*="Root"])`, `[id^="dummyFrzBtm"]:not([id*="Root"])`,
        // フリーズアローを押している間の光
        `[id^="frzHitTop"]`, `[id^="frzHitShadow"]`,
        // ステップゾーン（枠・塗り・空押し・ヒットの光）
        `[id^="stepRoot"] > *`,
    ]);
    // フリーズアローの帯は、幅だけ広げる（長さはそのまま）
    const SEL_BAR = prefix([`[id^="frzBar"]`, `[id^="dummyFrzBar"]`]);

    const state = { scale: 1, pitch: null };

    const apply = () => {
        const r = scaleOf();
        state.scale = r.scale;
        state.pitch = r.pitch;
        let style = document.getElementById(STYLE_ID);
        if (r.scale === 1) {
            style?.remove();
            return;
        }
        if (style === null) {
            style = document.createElement(`style`);
            style.id = STYLE_ID;
            (document.head || document.documentElement).appendChild(style);
        }
        style.textContent = `${SEL_FULL} { scale: ${r.scale}; }\n${SEL_BAR} { scale: ${r.scale} 1; }\n`;
    };

    if (def.unsupported === undefined) {
        // プレイのたびに、その譜面のレーンの幅で決め直す（ステップゾーンを作ったあと・最初の描画の前に呼ばれる）
        g_customJsObj.main.push(apply);
        // プレイの途中で読み込まれたとき（ブックマークレット）
        if (isPlaying()) {
            apply();
        }
    }

    def.onChange = () => {
        // プレイ中なら、すぐに反映する（ほかの画面では、次のプレイの始めに決める）
        if (def.unsupported === undefined && (isPlaying() || def.values.enabled !== true)) {
            apply();
        }
    };

    /** 調べもの用 */
    window.g_noteSizeObj = {
        get scale() {
            return state.scale;
        },
        get pitch() {
            return state.pitch;
        },
        apply,
    };
})();
