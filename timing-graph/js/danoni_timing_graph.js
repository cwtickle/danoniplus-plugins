'use strict';
/**
 * Dancing☆Onigiri カスタムjs - 判定のずれのグラフ (timing-graph) v1.0.1
 *
 * リザルトに、判定のずれ（早い・遅い）の棒グラフを出す。
 *   - 横軸＝正しいタイミングからのずれ（中央が 0。片側が FAST＝早い、もう片側が SLOW＝遅い）
 *   - 棒の高さ＝そのずれで取った判定の数。色＝判定の種類（イイ・シャキン・マターリ・ショボーン・フリーズの押し始め）
 *   - 右上に FAST・ぴったり・SLOW の数、下に、ずれの平均とばらつき、見逃しとフリーズ（キター・イクナイ）の数を出す
 * グラフが片側に寄っていれば、Adjustment を動かす目安になる。
 *
 * ■ 数え方
 *   本体の判定のフック（g_customJsObj.judg_ii など）に来る「ノートまでのフレーム数」（正なら早い）を、判定 1 つごとに控える。
 *   数えるのは、押して取った判定（イイ〜ショボーンと、フリーズの押し始め）。見逃し（ウワァン）・フリーズの終わり（キター・イクナイ）は、数だけ。
 *   フリーズの始点も矢印と同じに判定する作品（frzStartjdgUse）では、押し始めはイイ〜ショボーンのほうに入るので、二重には数えない。
 *   フリーズの押し始めは、成功したものだけ（大きくずれて失敗した押し始めは、本体のフックに来ない）。リングノートは入れない。
 *   右上の FAST・SLOW の数は、本体のリザルトの Fast・Slow と同じ数え方: 本体が Fast・Slow に数えない幅
 *   （g_headerObj.justFrames。ふつうの作品ページでは ±1 フレーム・手元やデバッグのページでは 0）の中は「ぴったり」に数える。
 *
 * ■ 刻み
 *   1 フレームごと … 本体の判定そのまま（60fps なら 1 本 16.7 ミリ秒）
 *   細かく        … キー・タッチの入力の時刻から、フレームより細かいずれを求める（4 ミリ秒ごと）。
 *                    入力の時刻が取れなかった判定（リプレイの再生 など）は、フレームのずれのまま入れる。
 *                    本体の判定の区切りに合うよう、半フレームぶんずらして数える（フレームの「0」が、0 ミリ秒を中心にした 1 本になる）
 *
 * ■ 置き場所
 *   リザルトのゲージ推移（i）と同じ場所・同じ大きさの窓に出す。どれかを開くと、ほかは閉じる（密度と判定のグラフ j とも同じ）。
 *   ほかのカスタムjsの窓とは、document の `danoniResultPanelOpen`（detail.id = 開いた窓の id）で知らせ合う。
 *   ボタン「t」は、i・j のボタンの下。ランチャーの「グラフを開く／閉じる」でも開け閉めできる。
 *
 * ■ ランチャーが無いとき
 *   下の values のまま（使う: ON・リザルトで開いておく: ON・ボタン: ON・1 フレームごと・左が FAST）。
 *
 * 【使い方】
 *   作品に入れる: |customjs=danoni_timing_graph.js|
 *   遊ぶ人が足す: ダンおに＋（拡張機能）の設定の「ユーザー追加のカスタムJS」に、このファイルを追加する。
 */
(() => {

    const BTN_ID = `btnTimingGraph`;
    const WIN_ID = `timingGraphWindow`;
    /** リザルトの同じ場所に窓を出すカスタムjsどうしの合図（開いた窓の id を detail.id で知らせる） */
    const PANEL_EVENT = `danoniResultPanelOpen`;
    const MAX_RECORDS = 100000;
    /** 細かい刻みの幅（ミリ秒） */
    const FINE_MS = 4;

    /** 判定の種類（並びが、控えの番号。4 = フリーズの押し始め） */
    const KINDS = [`ii`, `shakin`, `matari`, `shobon`, `frz`];
    /** 色（判定分布グラフ・ダンおに＋ の記録画面と同じ。本体の色の彩度を落としたもの） */
    const COLORS = { ii: `#63b8c7`, shakin: `#8cc48c`, matari: `#cc8f6b`, shobon: `#a3a3c9`, frz: `#d9c36a` };

    const T = {
        title: { ja: `判定のずれ`, en: `Timing offsets` },
        button: { ja: `判定のずれ`, en: `Timing offsets` },
        fast: { ja: `FAST`, en: `FAST` },
        slow: { ja: `SLOW`, en: `SLOW` },
        just: { ja: `ぴったり`, en: `Exact` },
        avg: { ja: `平均`, en: `Avg` },
        spread: { ja: `ばらつき`, en: `Spread` },
        miss: { ja: `見逃し`, en: `Miss` },
        frzOk: { ja: `キター`, en: `O.K.` },
        frzNg: { ja: `イクナイ`, en: `N.G.` },
        lean: { ja: ` 寄り`, en: `` },
        none: { ja: `このプレイには、押して取った判定がありません`, en: `No hit judgments in this play` },
        notRecorded: { ja: `「使う」が OFF のプレイだったので、記録がありません`, en: `Not recorded: this was turned off during the play` },
        estimated: { ja: `入力の時刻からの推定`, en: `Estimated from input timestamps` },
        names: {
            ja: { ii: `Ii`, shakin: `Shakin`, matari: `Matari`, shobon: `Shobon`, frz: `フリーズ始点` },
            en: { ii: `Perfect`, shakin: `Great`, matari: `Good`, shobon: `Bad`, frz: `Freeze start` },
        },
    };
    const isJa = () => {
        try {
            return typeof g_localeObj === `undefined` || g_localeObj.val !== `En`;
        } catch {
            return true;
        }
    };
    const tx = _t => (isJa() ? _t.ja : _t.en);

    // ---- ランチャーの規格: 宣言と登録 ----
    const def = {
        id: `timing-graph`,
        name: { ja: `判定のずれのグラフ`, en: `Timing graph` },
        version: `1.0.1`,
        description: {
            ja: `リザルトに、判定のずれ（早い・遅い）の棒グラフを出します。`,
            en: `Shows a bar chart of timing offsets (early / late) on the result screen.`,
        },
        settings: [
            { key: `enabled`, type: `toggle`, label: { ja: `使う`, en: `Enable` }, default: true },
            {
                key: `auto`, type: `toggle`, label: { ja: `リザルトで開いておく`, en: `Open on the result screen` }, default: true,
                note: { ja: `OFF のときは、ボタンを押すまで出さない`, en: `When OFF, it stays closed until you press the button` },
            },
            { key: `button`, type: `toggle`, label: { ja: `リザルトにボタンを表示`, en: `Show the button on the result screen` }, default: true },
            {
                key: `bins`, type: `select`, label: { ja: `刻み`, en: `Bar width` }, default: `frame`,
                options: [
                    { value: `frame`, label: { ja: `1 フレームごと`, en: `1 frame` } },
                    { value: `fine`, label: { ja: `細かく（4 ミリ秒）`, en: `Fine (4 ms)` } },
                ],
                note: { ja: `「細かく」は、入力の時刻からの推定`, en: `"Fine" is estimated from input timestamps` },
            },
            {
                key: `side`, type: `select`, label: { ja: `向き`, en: `Direction` }, default: `fastLeft`,
                options: [
                    { value: `fastLeft`, label: { ja: `左が FAST`, en: `FAST on the left` } },
                    { value: `slowLeft`, label: { ja: `左が SLOW`, en: `SLOW on the left` } },
                ],
            },
        ],
        values: { enabled: true, auto: true, button: true, bins: `frame`, side: `fastLeft` },
        actions: [
            { key: `open`, label: { ja: `グラフを開く／閉じる`, en: `Open / close the graph` }, screens: [`result`], run: () => toggle() },
        ],
        onChange: () => redraw(),
    };
    const list = (window.g_danoniPlugins ??= []);
    if (list.some(p => p.id === def.id)) {
        return;
    }
    const hooksOk = (() => {
        try {
            return typeof g_customJsObj === `object` && [`main`, `result`, `judg_ii`, `judg_shakin`, `judg_matari`, `judg_shobon`]
                .every(n => Array.isArray(g_customJsObj[n])) && typeof g_scoreObj === `object` && typeof g_resultObj === `object`;
        } catch {
            return false;
        }
    })();
    if (!hooksOk) {
        def.unsupported = { ja: `判定のフックがある本体が要ります`, en: `Needs an engine version with the judgment hooks` };
        list.push(def);
        return;
    }
    list.push(def);

    /* ============================================================
     * プレイ中の控え
     * ============================================================ */

    /** いまのプレイの控え（リザルトで使う） */
    let data = null;

    const frameMsNow = () => {
        try {
            return 1000 / (typeof g_fps === `number` && g_fps > 0 ? g_fps : 60);
        } catch {
            return 1000 / 60;
        }
    };

    /* ---- フレームより細かいずれ（入力の時刻から） ---- */
    const timing = { last: null, anchors: [], base: null, count: 0, jump: 0 };
    /** フレームの時刻がこれより大きく（ミリ秒）飛んだまま、この数だけ続いたら、基準を取り直す（一時停止から戻ったとき） */
    const JUMP_MS = 100;
    const JUMP_FRAMES = 10;
    [`keydown`, `pointerdown`, `touchstart`, `mousedown`].forEach(type =>
        window.addEventListener(type, ev => {
            if (type === `keydown` && ev.repeat) {
                return;
            }
            const at = ev.timeStamp;
            timing.last = at;
            // その入力の処理が済んだら捨てる。残すと、空押しの時刻を、あとの（入力によらない）判定に使ってしまう。
            // 1 回の入力で 2 つ以上のレーンが判定されること（同じキーを割り当てたレーン）はあるので、処理の途中では捨てない
            setTimeout(() => {
                if (timing.last === at) {
                    timing.last = null;
                }
            }, 0);
        }, { capture: true, passive: true }));

    /** フレーム 0 の時刻（フレームごとの「いまの時刻 − フレーム数 × 1 フレーム」の中央の値） */
    const baseTime = () => {
        if (timing.anchors.length < 10) {
            return null;
        }
        if (timing.base === null) {
            const sorted = timing.anchors.slice().sort((a, b) => a - b);
            timing.base = sorted[Math.floor(sorted.length / 2)];
        }
        return timing.base;
    };

    /**
     * その判定の、遅れ（ミリ秒。正なら遅い）。入力の時刻が取れなければ null
     * ノートの着くフレーム = baseFrame − 1 + ずれ（本体は、フレームの処理の終わりに baseFrame を進めるため）。
     * 本体の「ずれ 0」は、そのフレームから次のフレームまでの間の入力なので、半フレームぶん先を中心にする
     */
    const measureLateMs = _difFrame => {
        const last = timing.last;
        if (last === null || performance.now() - last > 50) {
            return null;
        }
        const base = baseTime();
        const frame = Number(g_scoreObj.baseFrame);
        if (base === null || !Number.isFinite(frame)) {
            return null;
        }
        const fm = data.frameMs;
        const late = last - (base + (frame - 1 + _difFrame + 0.5) * fm);
        // フレームのずれと 1 フレームより大きく食い違う値は使わない（時刻の見積もりが外れている）
        return Math.abs(late - (-_difFrame * fm)) <= fm * 1.5 ? late : null;
    };

    const record = (_kind, _difFrame) => {
        try {
            if (data === null || def.values.enabled !== true || data.taps.length >= MAX_RECORDS) {
                return;
            }
            const dif = Math.round(Number(_difFrame));
            if (!Number.isFinite(dif) || Math.abs(dif) > 120) {
                return;
            }
            data.taps.push([_kind, -dif, measureLateMs(dif)]);
        } catch {
            // 控えられなくても、プレイは止めない
        }
    };

    const pushHook = (_name, _func) => {
        if (Array.isArray(g_customJsObj[_name])) {
            g_customJsObj[_name].push(_func);
        }
    };

    pushHook(`main`, () => {
        let startJudged = false;
        let windows = [2, 4, 6, 8];
        try {
            startJudged = Boolean(g_headerObj.frzStartjdgUse);
            const j = g_judgObj.arrowJ;
            if (Array.isArray(j) && j.slice(0, 4).every(n => Number.isFinite(Number(n)))) {
                windows = j.slice(0, 4).map(Number);
            }
        } catch {
            // 既定の幅のまま
        }
        data = {
            /** [種類, 遅れ（フレーム。正なら遅い）, 遅れ（ミリ秒）か null] */
            taps: [],
            /** 「使う」が ON のプレイだったか（リザルトで ON にしたときの文を分ける） */
            recorded: def.values.enabled === true,
            frameMs: frameMsNow(), startJudged, windows,
            /** 本体が Fast・Slow に数えない幅（フレーム）。読めない本体では 0 */
            justFrames: (() => {
                try {
                    const n = Number(g_headerObj.justFrames);
                    return Number.isFinite(n) && n >= 0 ? n : 0;
                } catch {
                    return 0;
                }
            })(),
        };
        timing.anchors = [];
        timing.base = null;
        timing.last = null;
        timing.count = 0;
        timing.jump = 0;
    });

    pushHook(`mainEnterFrame`, () => {
        const frame = Number(g_scoreObj?.baseFrame);
        if (data === null || !Number.isFinite(frame)) {
            return;
        }
        const anchor = performance.now() - frame * data.frameMs;
        // 一時停止から戻ると、止まっていた時間だけ基準がずれる。一瞬のひっかかり（すぐ元に戻る）では取り直さない
        const base = baseTime();
        timing.jump = base !== null && Math.abs(anchor - base) > JUMP_MS ? timing.jump + 1 : 0;
        if (timing.jump >= JUMP_FRAMES) {
            timing.anchors = timing.anchors.slice(1 - JUMP_FRAMES);
            timing.base = null;
            timing.jump = 0;
        }
        timing.anchors.push(anchor);
        if (timing.anchors.length > 120) {
            timing.anchors.shift();
        }
        // 中央の値は、ときどき求め直す（毎フレームは並べ替えない）
        if (++timing.count % 30 === 0) {
            timing.base = null;
        }
    });

    [`ii`, `shakin`, `matari`, `shobon`].forEach((name, kind) => pushHook(`judg_${name}`, _dif => record(kind, _dif)));
    pushHook(`judg_frzHit`, _dif => {
        if (data !== null && !data.startJudged) {
            record(4, _dif);
        }
    });

    /* ============================================================
     * 集計
     * ============================================================ */

    /**
     * 棒の並びを作る
     * @returns {{ bins: number[][], centers: number[], unit: string, half: number, stats: object } | null}
     */
    const summarize = () => {
        if (data === null || data.taps.length === 0) {
            return null;
        }
        const fm = data.frameMs;
        const fine = def.values.bins === `fine`;
        const maxWin = Math.max(...data.windows, 1);
        // 横軸の端: ショボーンの幅まで。それより外の判定があれば、そこまで広げる（上限あり）
        const maxLate = data.taps.reduce((m, t) => Math.max(m, Math.abs(t[1])), 0);
        const halfFrames = Math.min(Math.max(maxWin, maxLate), 20);
        const step = fine ? FINE_MS : fm;
        const half = fine ? Math.ceil((halfFrames + 0.5) * fm / FINE_MS) : halfFrames;   // 片側の棒の数
        const n = half * 2 + 1;
        const bins = Array.from({ length: n }, () => KINDS.map(() => 0));
        let sum = 0;
        let sq = 0;
        let fast = 0;
        let slow = 0;
        let just = 0;
        let measured = 0;
        data.taps.forEach(([kind, lateF, lateMs]) => {
            const ms = lateMs ?? lateF * fm;
            if (lateMs !== null) {
                measured++;
            }
            const pos = fine ? Math.round(ms / FINE_MS) : lateF;
            const i = Math.min(Math.max(pos + half, 0), n - 1);
            bins[i][kind]++;
            // 数と平均は、本体の判定（フレーム）で数える
            sum += lateF;
            sq += lateF * lateF;
            // 本体のリザルトの Fast・Slow と同じ数え方（justFrames の幅の中は、どちらにも数えない）
            if (lateF < -data.justFrames) {
                fast++;
            } else if (lateF > data.justFrames) {
                slow++;
            } else {
                just++;
            }
        });
        const count = data.taps.length;
        const avg = sum / count;
        const sd = Math.sqrt(Math.max(sq / count - avg * avg, 0));
        return {
            bins, half, step, fine, frameMs: fm, windows: data.windows,
            stats: { count, fast, slow, just, avg, sd, measured, justFrames: data.justFrames },
        };
    };

    /* ============================================================
     * リザルトの窓
     * ============================================================ */

    const SVG_NS = `http://www.w3.org/2000/svg`;
    const svgEl = (_tag, _attrs) => {
        const node = document.createElementNS(SVG_NS, _tag);
        Object.entries(_attrs).forEach(([name, value]) => node.setAttribute(name, String(value)));
        return node;
    };
    /** 絶対位置の div（文字は textContent で入れる） */
    const box = (_style, _text) => {
        const div = document.createElement(`div`);
        Object.assign(div.style, { position: `absolute`, ..._style });
        if (_text !== undefined) {
            div.textContent = _text;
        }
        return div;
    };
    /** 本体が置いた部品の位置（px）。読めなければ null */
    const rectOf = _el => {
        if (_el === null || _el === undefined) {
            return null;
        }
        const r = [`left`, `top`, `width`, `height`].map(name => parseFloat(_el.style[name]));
        return r.every(Number.isFinite) ? { x: r[0], y: r[1], w: r[2], h: r[3] } : null;
    };
    const signed = (_v, _digits) => `${_v > 0 ? `+` : (_v < 0 ? `−` : `±`)}${Math.abs(_v).toFixed(_digits)}`;

    /** 棒グラフ（SVG） */
    const chartSvg = (_s, _w, _h) => {
        const flip = def.values.side === `slowLeft`;
        const n = _s.bins.length;
        const bw = _w / n;
        const max = Math.max(..._s.bins.map(b => b.reduce((a, c) => a + c, 0)), 1);
        const svg = svgEl(`svg`, { width: _w, height: _h, viewBox: `0 0 ${_w} ${_h}` });
        Object.assign(svg.style, { position: `absolute`, left: `0px`, top: `0px` });
        // 横の位置: 遅れ（単位は棒 1 本）→ px。左が FAST（遅れが負）か、左が SLOW か
        const xOf = _pos => (flip ? _s.half - _pos : _pos + _s.half) * bw;
        // 判定の幅の帯（イイ・シャキン・マターリ・ショボーン。外側ほど暗く）
        const perFrame = _s.fine ? _s.frameMs / _s.step : 1;
        [..._s.windows].reverse().forEach((win, k) => {
            const halfW = (win + 0.5) * perFrame * bw;
            const cx = xOf(0) + bw / 2;
            svg.append(svgEl(`rect`, {
                x: Math.max(cx - halfW, 0).toFixed(2), y: 0, width: Math.min(halfW * 2, _w).toFixed(2), height: _h,
                fill: `#ffffff`, 'fill-opacity': (0.025 + 0.02 * k).toFixed(3),
            }));
        });
        // 棒（下から イイ → シャキン → マターリ → ショボーン → フリーズ始点）
        _s.bins.forEach((bin, i) => {
            const pos = i - _s.half;
            let y = _h;
            bin.forEach((count, kind) => {
                if (count <= 0) {
                    return;
                }
                const h = (count / max) * (_h - 4);
                y -= h;
                svg.append(svgEl(`rect`, {
                    x: (xOf(pos) + Math.min(bw * 0.1, 1)).toFixed(2), y: y.toFixed(2),
                    width: Math.max(bw - Math.min(bw * 0.2, 2), 1).toFixed(2), height: h.toFixed(2), fill: COLORS[KINDS[kind]],
                }));
            });
        });
        // 中央の線（ずれ 0）
        const cx = xOf(0) + bw / 2;
        svg.append(svgEl(`line`, { x1: cx, y1: 0, x2: cx, y2: _h, stroke: `#ffffff`, 'stroke-opacity': 0.35, 'stroke-width': 1, 'stroke-dasharray': `3 3` }));
        svg.append(svgEl(`line`, { x1: 0, y1: _h - 0.5, x2: _w, y2: _h - 0.5, stroke: `#9aa0b8`, 'stroke-opacity': 0.6, 'stroke-width': 1 }));
        return svg;
    };

    /** リザルトの部品の状態 */
    const ui = { win: null, open: false, busy: false };

    const gaugeOpen = () => {
        try {
            return g_stateObj.gaugeTransitionViewFlg === true;
        } catch {
            return false;
        }
    };
    /** 同じ場所に出るほかのカスタムjsの窓（密度と判定のグラフなど）が開いているか */
    const otherPanelOpen = () => [`densityGraphWindow`, `judgDistWindow`].some(id => {
        const w = document.getElementById(id);
        return w !== null && w.style.visibility === `visible`;
    });

    const setOpen = _open => {
        if (ui.win === null || !document.body.contains(ui.win)) {
            ui.open = false;
            return;
        }
        ui.busy = true;
        try {
            if (_open) {
                // 同じ場所に出るほかの窓: ゲージ推移はそのボタンで、カスタムjsの窓は合図で閉じてもらう
                if (gaugeOpen()) {
                    document.getElementById(`btnGaugeTransition`)?.click();
                }
                // 密度のグラフの前の版（danoni_judgdist.js）は合図を受け取らないので、そのボタンで閉じる
                if (document.getElementById(`judgDistWindow`)?.style.visibility === `visible`) {
                    document.getElementById(`btnJudgDist`)?.click();
                }
                document.dispatchEvent(new CustomEvent(PANEL_EVENT, { detail: { id: WIN_ID } }));
            }
        } catch {
            // 閉じられなくても、こちらは手前に出る
        }
        ui.busy = false;
        ui.open = _open;
        ui.win.style.visibility = _open ? `visible` : `hidden`;
        const resultWindow = document.getElementById(`resultWindow`);
        if (resultWindow !== null) {
            resultWindow.style.opacity = (_open || gaugeOpen() || otherPanelOpen()) ? `0.3` : `1`;
        }
    };
    const toggle = () => setOpen(!ui.open);

    /** ほかの窓が開いたとき、こちらを隠す（結果の表示の濃さは、開いた側に任せる） */
    const hideForOther = () => {
        if (!ui.busy && ui.open && ui.win !== null) {
            ui.open = false;
            ui.win.style.visibility = `hidden`;
        }
    };
    /** ほかのカスタムjsの窓が開いたら、こちらは閉じる */
    document.addEventListener(PANEL_EVENT, ev => {
        if (ev?.detail?.id !== WIN_ID) {
            hideForOther();
        }
    });

    /** 見逃し・フリーズの数（本体のリザルトの値） */
    const missCounts = () => {
        const parts = [];
        try {
            parts.push(`${tx(T.miss)} ${g_resultObj.uwan | 0}`);
            if ((g_resultObj.kita | 0) + (g_resultObj.iknai | 0) > 0) {
                parts.push(`${tx(T.frzOk)} ${g_resultObj.kita | 0}`, `${tx(T.frzNg)} ${g_resultObj.iknai | 0}`);
            }
        } catch {
            // 数が読めなければ出さない
        }
        return parts;
    };

    /** 窓の中身を作る */
    const buildWindow = _win => {
        const s = summarize();
        const pad = 6;
        const text = { fontSize: `12px`, lineHeight: `14px`, color: `#c8cce0`, whiteSpace: `nowrap` };
        const winDiv = box({
            left: `${_win.x}px`, top: `${_win.y}px`, width: `${_win.w}px`, height: `${_win.h}px`,
            visibility: `hidden`, pointerEvents: `none`, background: `rgba(25, 29, 44, 0.96)`, overflow: `hidden`,
        });
        try {
            if (typeof getBasicFont === `function`) {
                winDiv.style.fontFamily = getBasicFont();
            }
        } catch {
            // 既定のフォントのまま
        }
        winDiv.id = WIN_ID;
        winDiv.append(box({ left: `${pad}px`, top: `3px`, ...text }, tx(T.title)));
        if (s === null) {
            winDiv.append(box({ left: `0px`, top: `${_win.h / 2 - 8}px`, width: `${_win.w}px`, textAlign: `center`, ...text, color: `#9aa0b8` }, tx(data !== null && !data.recorded ? T.notRecorded : T.none)));
            // グラフにする判定が無くても（全部見逃したときなど）、見逃しとフリーズの数は出す
            winDiv.append(box({ left: `0px`, top: `${_win.h / 2 + 12}px`, width: `${_win.w}px`, textAlign: `center`, ...text, color: `#9aa0b8` }, missCounts().join(`   ·   `)));
            return winDiv;
        }
        const st = s.stats;
        const flip = def.values.side === `slowLeft`;
        // 上の行（右寄せ）: FAST・ぴったり・SLOW の数
        // 「ぴったり」に幅があるとき（ふつうの作品ページでは ±1 フレーム）は、その幅も出す
        const justLabel = st.justFrames > 0 ? `${tx(T.just)}(±${st.justFrames}F)` : tx(T.just);
        const counts = [`${tx(T.fast)} ${st.fast}`, `${justLabel} ${st.just}`, `${tx(T.slow)} ${st.slow}`];
        winDiv.append(box({ right: `${pad}px`, top: `3px`, ...text }, (flip ? counts.reverse() : counts).join(`  ·  `)));

        // グラフ
        const gy = 22;
        const gw = _win.w - pad * 2;
        const gh = Math.max(_win.h - gy - 76, 40);
        const graph = box({ left: `${pad}px`, top: `${gy}px`, width: `${gw}px`, height: `${gh}px` });
        graph.append(chartSvg(s, gw, gh));
        winDiv.append(graph);

        // 横軸の目盛り（フレームの数で。細かい刻みのときも、フレームの位置に打つ）
        const axisY = gy + gh + 2;
        const small = { ...text, fontSize: `10px`, lineHeight: `12px`, color: `#9aa0b8` };
        const n = s.bins.length;
        const bw = gw / n;
        const perFrame = s.fine ? s.frameMs / s.step : 1;
        const halfFrames = Math.floor(s.half / perFrame);
        const tickStep = halfFrames > 12 ? 5 : (halfFrames > 6 ? 4 : 2);
        for (let f = -Math.floor(halfFrames / tickStep) * tickStep; f <= halfFrames; f += tickStep) {
            const pos = f * perFrame;
            const x = pad + ((flip ? s.half - pos : pos + s.half) + 0.5) * bw;
            const label = f === 0 ? `0` : `${f > 0 ? `+` : `−`}${Math.abs(f)}f`;
            winDiv.append(box({ left: `${x - 20}px`, top: `${axisY}px`, width: `40px`, textAlign: `center`, ...small }, label));
        }
        winDiv.append(box({ left: `${pad}px`, top: `${axisY + 12}px`, ...small, color: `#c8cce0` }, `← ${tx(flip ? T.slow : T.fast)}`));
        winDiv.append(box({ right: `${pad}px`, top: `${axisY + 12}px`, ...small, color: `#c8cce0` }, `${tx(flip ? T.fast : T.slow)} →`));

        // 平均・ばらつき・見逃し・フリーズ
        const fm = s.frameMs;
        const lean = Math.abs(st.avg) < 0.05 ? `` : `・${st.avg > 0 ? tx(T.slow) : tx(T.fast)}${tx(T.lean)}`;
        const line1 = [
            `${tx(T.avg)} ${signed(st.avg, 2)}f（${signed(st.avg * fm, 1)}ms${lean}）`,
            `${tx(T.spread)} ±${st.sd.toFixed(2)}f`,
        ];
        const line2 = missCounts();
        if (s.fine) {
            line2.push(`${tx(T.estimated)} ${st.measured}/${st.count}`);
        }
        winDiv.append(box({ left: `0px`, top: `${axisY + 26}px`, width: `${_win.w}px`, textAlign: `center`, ...text }, line1.join(`   `)));
        winDiv.append(box({ left: `0px`, top: `${axisY + 40}px`, width: `${_win.w}px`, textAlign: `center`, ...small }, line2.join(`   ·   `)));

        // 凡例（数のある種類だけ）
        const legend = box({ left: `0px`, bottom: `3px`, width: `${_win.w}px`, textAlign: `center`, ...small });
        const totals = KINDS.map((_, kind) => s.bins.reduce((a, b) => a + b[kind], 0));
        const names = isJa() ? T.names.ja : T.names.en;
        KINDS.forEach((key, kind) => {
            if (totals[kind] <= 0) {
                return;
            }
            const item = document.createElement(`span`);
            item.style.margin = `0 5px`;
            const chip = document.createElement(`span`);
            Object.assign(chip.style, { display: `inline-block`, width: `8px`, height: `8px`, marginRight: `3px`, background: COLORS[key] });
            item.append(chip, document.createTextNode(`${names[key]} ${totals[kind]}`));
            legend.append(item);
        });
        winDiv.append(legend);
        return winDiv;
    };

    /** 前に置いたボタンを外す（設定を変えて描き直すたびに、本体が控えている受け口が残らないように） */
    const removeButton = () => {
        const old = document.getElementById(BTN_ID);
        if (old === null) {
            return;
        }
        try {
            g_handler.removeByContainer(old);
        } catch {
            // 控えの無い古い本体では、要素と一緒に消える
        }
        old.remove();
    };

    /** リザルトに窓とボタンを置く（置き直す） */
    const draw = _autoOpen => {
        const root = document.getElementById(`divRoot`);
        // 開いたままにするのは、いまのリザルトの窓を置き直すとき（設定を変えたとき）だけ。
        // 前のリザルトで開いたまま次のプレイへ進んだときは、「リザルトで開いておく」の設定に従う
        const wasOpen = ui.open && ui.win !== null && document.body.contains(ui.win);
        if (wasOpen) {
            // 薄くした結果の表示を戻してから外す（「使う」を OFF にしたときも、薄いまま残らない）。開いたままなら、下でまた開く
            setOpen(false);
        }
        document.getElementById(WIN_ID)?.remove();
        removeButton();
        ui.win = null;
        ui.open = false;
        if (root === null || data === null || def.values.enabled !== true) {
            return;
        }
        let width = 600;
        try {
            width = typeof g_sWidth === `number` ? g_sWidth : 600;
        } catch {
            width = 600;
        }
        const gaugeBtn = document.getElementById(`btnGaugeTransition`);
        const gaugeWin = document.getElementById(`gaugeTransitionWindow`);
        const distBtn = document.getElementById(`btnDensityGraph`) ?? document.getElementById(`btnJudgDist`);
        // 窓は、ゲージ推移と同じ場所・同じ大きさ
        const win = rectOf(gaugeWin) ?? { x: width / 2 - 215, y: 185, w: 430, h: 210 };
        ui.win = buildWindow(win);
        root.appendChild(ui.win);

        // ボタンは、i・j のボタンの下
        if (def.values.button === true && typeof createCss2Button === `function`) {
            const gBtn = rectOf(gaugeBtn);
            let btn = { x: width / 2 - 250, y: 290, w: 30, h: 30 };
            if (gBtn !== null) {
                btn = { x: gBtn.x, y: gBtn.y + gBtn.h + 5, w: gBtn.w, h: gBtn.h };
                // ゲージ推移を開くと出る「<」「>」（i の真下）とは重ねない
                [`btnGaugeTrL`, `btnGaugeTrR`].forEach(id => {
                    const el = document.getElementById(id);
                    const tr = rectOf(el);
                    if (tr !== null && gaugeWin !== null && gaugeWin.contains(el)) {
                        btn.y = Math.max(btn.y, win.y + tr.y + tr.h + 5);
                    }
                });
            }
            const dBtn = rectOf(distBtn);
            if (dBtn !== null) {
                btn.y = Math.max(btn.y, dBtn.y + dBtn.h + 5);
            }
            let cssObj = {};
            let siz = 20;
            try {
                cssObj = typeof g_cssObj === `object` && g_cssObj !== null ? g_cssObj : {};
                siz = g_limitObj?.jdgCharaSiz ?? 20;
            } catch {
                // 既定のまま
            }
            try {
                root.appendChild(createCss2Button(BTN_ID, `t`, toggle, {
                    x: btn.x, y: btn.y, w: btn.w, h: btn.h, siz, title: tx(T.button), cxtFunc: toggle,
                }, cssObj.button_Mini ?? `button_Mini`));
            } catch (e) {
                console.warn(`[timing-graph] ボタンを置けませんでした`, e);
            }
        }
        // ほかの窓を開いたら、こちらは閉じる（それぞれの処理のあとに呼ばれる）
        [gaugeBtn, distBtn].forEach(b => {
            if (b !== null && b.dataset.timingGraphBound !== `1`) {
                b.dataset.timingGraphBound = `1`;
                b.addEventListener(`click`, hideForOther);
                b.addEventListener(`contextmenu`, hideForOther);
            }
        });
        if (_autoOpen || wasOpen) {
            setOpen(true);
        }
    };

    const isAutoAll = () => {
        try {
            return (g_stateObj.autoAll ?? (g_stateObj.autoPlay === `ALL` ? `ON` : `OFF`)) !== `OFF`;
        } catch {
            return false;
        }
    };
    const onResultPage = () => {
        try {
            // g_currentPage の無い本体では、本体のリザルトの箱があるかで見分ける
            return typeof g_currentPage === `undefined` ? document.getElementById(`resultWindow`) !== null : g_currentPage === `result`;
        } catch {
            return false;
        }
    };

    /** 設定が変わったとき: リザルトにいれば、その場で描き直す */
    const redraw = () => {
        try {
            if (onResultPage()) {
                draw(false);
            }
        } catch (e) {
            console.warn(`[timing-graph] 描き直せませんでした`, e);
        }
    };

    pushHook(`result`, () => {
        // ほかのカスタムjs（判定分布グラフ）のボタンが置かれてから、その下に置く
        setTimeout(() => {
            try {
                if (!onResultPage() && typeof g_currentPage !== `undefined`) {
                    return;
                }
                const auto = def.values.auto === true && data !== null && data.taps.length > 0 && !isAutoAll();
                draw(auto);
            } catch (e) {
                console.warn(`[timing-graph] グラフを描けませんでした`, e);
            }
        }, 0);
    });

    /** 調べもの用 */
    window.g_timingGraphObj = {
        get taps() {
            return data === null ? null : data.taps.map(t => [...t]);
        },
        summary: () => summarize(),
        get open() {
            return ui.open;
        },
        toggle,
    };
})();
