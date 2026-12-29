'use strict';
/**
 * Dancing☆Onigiri カスタムjs - 区間ごとの密度と判定のグラフ (density-graph) v1.0.1
 *
 * リザルト画面に、ゲージ推移の「i」ボタンと同じ形の「j」ボタンを足す（ショートカットは J キー）。
 * 押すと「区間ごとのノーツ密度と判定」のグラフを出す。
 *   - 横軸＝時間（最初のノーツから最後のノーツまでを 512 区間に分ける）
 *   - 棒の高さ＝その区間の譜面のノーツ数
 *   - 色＝その区間で取った判定の割合（下から Ii・Kita / Shakin / Matari / Shobon / Uwan・Iknai）
 *   - 灰色＝判定を 1 つも取っていない区間（途中で終わった・まだ届いていない）
 * ダンおに＋（拡張機能）の記録画面の密度グラフと同じ数え方・同じ色。拡張機能が無くても動く。
 *
 * 【使い方】
 *   作品に入れる: js フォルダ（danoni_main.js と同じ場所）に置き、customjs に足す。
 *     |customjs=danoni_custom.js,danoni_density_graph.js|
 *   遊ぶ人が足す: ダンおに＋（拡張機能）の設定の「ユーザー追加のカスタムJS」に、このファイルを追加する。
 *   ランチャー（_launcher）があれば、「j」ボタンを出すかどうかを選べる。無ければ「j」ボタンで動く。
 *
 * 【数え方】（ダンおに＋ の記録画面の密度グラフと同じ）
 *   - ノーツ: 矢印とフリーズアローの始点を、譜面の時刻で区間に数える
 *   - 矢印の判定（始点も判定する作品のフリーズの始点も）: 判定のフックに来る「ノーツまでのフレーム数」から
 *     ノーツの時刻を出して、その区間に足す（早押し・遅押しで隣の区間に入らないように）。
 *     キー入力で出た判定は 1 フレームずれるので直す（本体 Ver 38 以降の決まり）
 *   - フリーズの判定（Kita・Iknai）: そのレーンでまだ判定していないフリーズのうち、いちばん前のものの始点の区間に足す
 *   - 判定の数そのものは g_resultObj の増分で数える（フックは区間を決めるだけ）
 *
 * 【ほかの窓との関係】ゲージ推移・判定のずれのグラフ（timing-graph）と同じ場所に出るので、どれかを開くとほかは閉じる。
 *   開いたときに document へ `danoniResultPanelOpen`（detail.id = 開いた窓の id）を出し、ほかの窓の分を受けて閉じる。
 */
(() => {

    // ---- ランチャーの規格（試作）: 宣言と登録 ----
    /** グラフを開く・閉じる（リザルトを描くたびに入れ直す。グラフが無いときは null） */
    let toggleGraph = null;
    const def = {
        id: `density-graph`,
        name: { ja: `密度と判定のグラフ`, en: `Density and judgment graph` },
        version: `1.0.1`,
        description: {
            ja: `リザルトで、区間ごとのノーツ密度と判定をグラフで見られます。`,
            en: `Shows note density and judgments per section on the result screen.`,
        },
        settings: [{
            key: `button`, type: `toggle`, label: { ja: `リザルトに「j」ボタンを出す`, en: `Show the "j" button on the result screen` }, default: true,
            note: { ja: `OFF にしても、下のボタンから開けます`, en: `When off, open it with the button below` },
        }],
        actions: [{
            key: `graph`, label: { ja: `グラフを開く／閉じる`, en: `Open / close the graph` }, screens: [`result`],
            run: () => toggleGraph?.(),
        }],
        values: { button: true },
        // リザルトを出している間に切り替えたら、その場でボタンを出し直す
        onChange: () => {
            try {
                drawResult();
            } catch {
                // 次にリザルトを開いたときに反映される
            }
        },
    };
    const list = (window.g_danoniPlugins ??= []);

    if (window.g_densityGraphObj !== undefined || list.some(p => p.id === def.id)) {
        console.warn(`[density-graph] すでに読み込まれているため、2回目の読み込みをスキップしました。`);
        return;
    }
    // 名前を変える前の版（danoni_judgdist.js）が同じページにあるときは、そちらに任せる。
    // 両方が動くと、同じ場所に「j」ボタンと窓が 2 つずつ重なる（旧版は、窓を閉じ合う合図を出さない）
    if (window.g_judgDistObj !== undefined) {
        console.warn(`[density-graph] 前の版（danoni_judgdist.js）が読み込まれているため、こちらは動かしません。`);
        def.unsupported = { ja: `前の版（danoni_judgdist.js）が入っているページでは動かしません`, en: `Not used on pages that already load the older version (danoni_judgdist.js)` };
        def.settings = [];
        def.actions = [];
        delete def.onChange;
        list.push(def);
        return;
    }

    const g_densityGraphObj = {
        version: `v1.0.1`,
        registered: false,
    };
    window.g_densityGraphObj = g_densityGraphObj;

    try {
        if (typeof g_customJsObj === `undefined` || !Array.isArray(g_customJsObj.main)
            || !Array.isArray(g_customJsObj.mainEnterFrame) || !Array.isArray(g_customJsObj.result)
            || typeof g_resultObj === `undefined` || typeof g_scoreObj === `undefined`) {
            console.warn(`[density-graph] この本体バージョンには対応していません。`);
            def.unsupported = { ja: `判定のフックがある本体が要ります`, en: `Needs an engine version with judgment hooks` };
            list.push(def);
            return;
        }
    } catch {
        return;
    }
    list.push(def);

    /** ボタン・窓の id（ショートカットの表示は `btn` + g_btnPatterns の名前で探されるため、この形にする） */
    const BTN_NAME = `DensityGraph`;
    const BTN_ID = `btn${BTN_NAME}`;
    const WIN_ID = `densityGraphWindow`;
    /** リザルトの同じ場所に窓を出すカスタムjsどうしの合図（開いた窓の id を detail.id で知らせる） */
    const PANEL_EVENT = `danoniResultPanelOpen`;

    /** 区間の数（ダンおに＋の記録と同じ） */
    const SECTIONS = 512;
    /** 判定の並び（g_resultObj の名前） */
    const JUDG_ORDER = [`ii`, `shakin`, `matari`, `shobon`, `uwan`, `kita`, `iknai`];
    const FRZ_JUDGES = [`kita`, `iknai`];

    /**
     * 判定の色（ダンおに＋の記録画面と同じ。本体の色の彩度を落としたもの）
     * フリーズの成功（Kita）は Ii と、失敗（Iknai）は Uwan と同じ色
     */
    const COLORS = {
        ii: `#63b8c7`,
        shakin: `#8cc48c`,
        matari: `#cc8f6b`,
        shobon: `#a3a3c9`,
        uwan: `#c98484`,
        kita: `#63b8c7`,
        iknai: `#c98484`,
    };
    const NO_JUDGE_COLOR = `#4a5068`;
    /** 下から積む順（良い判定を下に、取りこぼしを上に） */
    const STACK_ORDER = [`ii`, `kita`, `shakin`, `matari`, `shobon`, `uwan`, `iknai`];

    const isJa = () => {
        try {
            return typeof g_localeObj === `undefined` || g_localeObj.val !== `En`;
        } catch {
            return true;
        }
    };
    const TEXT = {
        Ja: {
            title: `区間ごとのノーツ密度と判定`,
            button: `判定の分布`,
            noJudge: `判定なし`,
            names: { ii: `Ii`, kita: `Kita`, shakin: `Shakin`, matari: `Matari`, shobon: `Shobon`, uwan: `Uwan`, iknai: `Iknai` },
        },
        En: {
            title: `Note density and judgments`,
            button: `Judgment distribution`,
            noJudge: `Not judged`,
            names: { ii: `Perfect`, kita: `O.K.`, shakin: `Great`, matari: `Good`, shobon: `Bad`, uwan: `Miss`, iknai: `N.G.` },
        },
    };
    const text = () => TEXT[isJa() ? `Ja` : `En`];

    /* ============================================================
     * プレイ中の集計
     * ============================================================ */

    const g_density = {
        /** main フックのあと、最初のフレームで区間を決める（作品のカスタムjsが main で譜面を変えても拾えるように） */
        needInit: false,
        start: 0, span: 0, notes: null, judges: null, prev: null,
        /** レーンごとのフリーズ { s: 始点, e: 終点, done: 判定が済んだ, hit: 取ったときのずれ（取っていなければ null） }（判定のフレーム）と、まだ過ぎていない先頭の番号 */
        frz: [], head: [],
        /** レーンごとの、ノーツの判定のフレーム（判定を、どのノーツのものか確かめるのに使う） */
        laneFrames: [],
        /** フックが決めた区間（判定の種類ごと。次のフレームで g_resultObj の増分と突き合わせる） */
        pending: null,
    };

    /** そのフレームが何区間目か */
    const sectionOf = (_frame, _first, _span) =>
        Math.max(0, Math.min(SECTIONS - 1, Math.floor((_frame - _first) / _span)));

    /** 区間を決め、譜面のノーツを区間ごとに数える */
    const startDensity = () => {
        g_density.needInit = false;
        try {
            const adj = Number.isInteger(g_stateObj?.intAdjustment) ? g_stateObj.intAdjustment : 0;
            // 判定のフレームにそろえる（譜面データは intAdjustment ぶん先にある）
            const frames = [];
            /** レーンごとの、ノーツ（矢印とフリーズの始点）の判定のフレーム */
            const laneFrames = [];
            (g_scoreObj?.arrowData ?? []).forEach((lane, j) => {
                laneFrames[j] = new Set();
                (lane ?? []).forEach(frame => {
                    frames.push(frame - adj);
                    laneFrames[j].add(frame - adj);
                });
            });
            // フリーズは [開始, 終了] の並び。ノーツとして数えるのは開始のほう
            const frz = (g_scoreObj?.frzData ?? []).map(lane => {
                const pairs = [];
                for (let i = 0; i + 1 < (lane ?? []).length; i += 2) {
                    pairs.push({ s: lane[i] - adj, e: lane[i + 1] - adj, done: false, hit: null });
                }
                return pairs.sort((a, b) => a.s - b.s);
            });
            frz.forEach((pairs, j) => pairs.forEach(({ s }) => {
                frames.push(s);
                (laneFrames[j] ??= new Set()).add(s);
            }));
            // リングノート（本体 53.4.0 以降）: 何個かずつで 1 つ分。先頭が、着くフレーム
            const ring = g_scoreObj?.ringData;
            if (Array.isArray(ring) && ring.length > 0) {
                const cols = (() => {
                    try {
                        return Number.isInteger(g_ringObj.cols) && g_ringObj.cols > 0 ? g_ringObj.cols : 7;
                    } catch {
                        return 7;
                    }
                })();
                for (let i = 0; i < ring.length; i += cols) {
                    if (Number.isFinite(ring[i])) {
                        frames.push(ring[i] - adj);
                    }
                }
            }
            if (frames.length === 0) {
                g_density.notes = null;
                return;
            }
            // Math.min(...frames) は、ノートがとても多いと（10 万ほど）引数の上限を超えて落ちる
            let first = Infinity;
            let last = -Infinity;
            frames.forEach(frame => {
                first = Math.min(first, frame);
                last = Math.max(last, frame);
            });
            const span = Math.max(0.001, (last - first + 1) / SECTIONS);
            const notes = new Array(SECTIONS).fill(0);
            frames.forEach(frame => notes[sectionOf(frame, first, span)]++);
            g_density.start = first;
            g_density.span = span;
            g_density.notes = notes;
            g_density.judges = Array.from({ length: SECTIONS }, () => JUDG_ORDER.map(() => 0));
            // 始まる前の数を起点にする（コースなどで g_resultObj が 0 から始まらない場合も、このプレイのぶんだけ数える）
            g_density.prev = JUDG_ORDER.map(key => g_resultObj[key] | 0);
            g_density.frz = frz;
            g_density.laneFrames = laneFrames;
            g_density.head = frz.map(() => 0);
            g_density.pending = JUDG_ORDER.map(() => []);
        } catch {
            g_density.notes = null;
        }
    };

    /** フリーズの始点を取れる幅（フレーム。本体の frzJ の 2 つ目） */
    const frzHitWidth = () => {
        try {
            const w = Number(g_judgObj.frzJ[g_judgPosObj.sfsf]);
            return Number.isFinite(w) ? w : 4;
        } catch {
            return 4;
        }
    };

    /**
     * いまの前後にあるフリーズから、条件に合ういちばん前のものを選ぶ（レーンが分かれば、そのレーンだけから）
     * @param {number} _now いまのフレーム
     * @param {number|undefined} _j レーン（本体 Ver 48 から）
     * @param {function} _match 条件
     */
    const pickFreeze = (_now, _j, _match) => {
        const known = Number.isInteger(_j) && _j >= 0 && _j < g_density.frz.length;
        let found = null;
        g_density.frz.forEach((pairs, j) => {
            // 終わりから 30 フレーム過ぎたものは、もう判定が来ない（キターは終わりで、イクナイは押し損ねた始めか離したときに出る）
            while (g_density.head[j] < pairs.length && pairs[g_density.head[j]].e + 30 < _now) {
                g_density.head[j]++;
            }
            if (known && j !== _j) {
                return;
            }
            for (let i = g_density.head[j]; i < pairs.length && pairs[i].s <= _now + 30; i++) {
                if (_match(pairs[i])) {
                    if (found === null || pairs[i].s < found.s) {
                        found = pairs[i];
                    }
                    return;
                }
            }
        });
        return found;
    };

    /** フリーズの始点を取った: どのフリーズかを覚える（離して失敗したときに、それと分かるように） */
    const onFreezeHit = (_difFrame, _j) => {
        const now = Number(g_scoreObj?.baseFrame);
        const dif = Number(_difFrame);
        if (g_density.notes === null || !Number.isFinite(now) || !Number.isFinite(dif)) {
            return;
        }
        const pair = pickFreeze(now, _j, p => p.hit === null && !p.done && Math.abs(p.s - (now + dif)) <= 1);
        if (pair !== null) {
            pair.hit = dif;
        }
    };

    /**
     * フリーズの判定（Kita・Iknai）を充てるフリーズを決め、その始点の区間を返す（決められなければ null）
     * 前から順に充てるだけだと、Fadein で流れなかったフリーズや、レーンの分からない本体で押し続けている
     * ほかのレーンのフリーズに付いてしまうので、時刻で見分ける
     * @param {string} _key kita / iknai
     * @param {number} _now いまのフレーム
     * @param {number|undefined} _j レーン（本体 Ver 48 から）
     * @param {number} _dif 本体が渡すずれ
     */
    const freezeSectionOf = (_key, _now, _j, _dif) => {
        const pick = _match => pickFreeze(_now, _j, p => !p.done && _match(p));
        const flowing = p => p.s - 10 <= _now && _now <= p.e + 10;
        let pair = null;
        if (_key === `kita`) {
            // 終点のフレームで出る。離した失敗を取り違えて、もう済みにしてしまったもの（レーンの分からない本体）でも、時刻が合えばそれにする
            const ends = p => Math.abs(p.e - _now) <= 1;
            pair = pick(p => p.hit !== null && ends(p)) ?? pick(ends) ?? pickFreeze(_now, _j, ends);
        } else if (Math.abs(_dif) > frzHitWidth()) {
            // 押し損ね: 「いま＋ずれ」が始点（始点を取れる幅より大きく外れている）
            pair = pick(p => p.hit === null && Math.abs(p.s - (_now + _dif)) <= 1);
        } else {
            // 途中で離した: 取ったときのずれが、そのまま渡ってくる
            pair = pick(p => p.hit !== null && p.hit === _dif && flowing(p)) ?? pick(p => p.hit !== null && flowing(p));
        }
        pair ??= pick(flowing) ?? pick(() => true);
        if (pair === null) {
            return null;
        }
        pair.done = true;
        return sectionOf(pair.s, g_density.start, g_density.span);
    };

    /**
     * 判定のフック: その判定を足す区間を決めて控える（数は tickDensity が g_resultObj の増分で数える）
     * @param {number} _i 判定の種類（JUDG_ORDER の番号）
     * @param {number} _difFrame ノーツまでのフレーム数（正なら早い）
     * @param {number} [_j] レーン（本体 Ver 48 から）
     */
    const onJudge = (_i, _difFrame, _j) => {
        if (g_density.notes === null || g_density.pending === null) {
            return;
        }
        const now = Number(g_scoreObj?.baseFrame);
        if (!Number.isFinite(now)) {
            return;
        }
        let section = null;
        if (FRZ_JUDGES.includes(JUDG_ORDER[_i])) {
            section = freezeSectionOf(JUDG_ORDER[_i], now, _j, Number(_difFrame));
        } else {
            const dif = Number(_difFrame);
            // 矢印の時刻＝いま＋ノーツまでのフレーム数（大きく外れた値は使わない）。
            // キー・タッチの入力（イベントの処理中）で出た判定は、フレームの間に出る。本体はそのとき baseFrame を
            // 先に 1 進めていて、矢印の残りフレームはまだ前のフレームのままなので、足すと 1 フレーム後ろになる。
            // フレームの処理の中で出た判定（見逃し・オート）はずれない（Ver 50.2.0 で実測: 2026-11-10）
            const late = (typeof window.event === `object` && window.event !== null) ? 1 : 0;
            let at = now;
            if (Number.isFinite(dif) && Math.abs(dif) <= 600) {
                at = now + dif - late;
                // リプレイの再生（仮のキー入力）は、イベントの外から本体の判定を呼ぶので、上の見分けが効かない（1 フレーム後ろになる）。
                // そのレーンの譜面に、そのフレームのノーツが無く、1 フレームずらした所にあるなら、そちらにする
                const set = Number.isInteger(_j) && _j >= 0 ? g_density.laneFrames[_j] : undefined;
                if (set !== undefined && !set.has(at)) {
                    const other = now + dif - (1 - late);
                    if (set.has(other)) {
                        at = other;
                    }
                }
            }
            section = sectionOf(at, g_density.start, g_density.span);
        }
        if (section !== null) {
            g_density.pending[_i].push(section);
        }
    };

    /** 毎フレーム: 増えた判定を区間へ足す（フックが決めた区間があればそこ、無ければそのときの区間） */
    const tickDensity = () => {
        if (g_density.needInit) {
            startDensity();
        }
        if (g_density.notes === null) {
            return;
        }
        try {
            const at = sectionOf(g_scoreObj.baseFrame, g_density.start, g_density.span);
            JUDG_ORDER.forEach((key, i) => {
                const now = g_resultObj[key] | 0;
                const pending = g_density.pending[i];
                if (now !== g_density.prev[i]) {
                    let rest = now - g_density.prev[i];
                    while (rest > 0 && pending.length > 0) {
                        g_density.judges[pending.shift()][i]++;
                        rest--;
                    }
                    if (rest > 0) {
                        g_density.judges[at][i] += rest;
                    }
                    g_density.prev[i] = now;
                }
                // 増分に結び付かなかった控え（カスタムjsが判定を取り消した等）は捨てる
                pending.length = 0;
            });
        } catch {
            g_density.notes = null;   // 読めない本体では黙ってやめる（プレイには影響させない）
        }
    };

    /* ============================================================
     * リザルト画面
     * ============================================================ */

    const SVG_NS = `http://www.w3.org/2000/svg`;
    const svgEl = (_tag, _attrs) => {
        const node = document.createElementNS(SVG_NS, _tag);
        Object.entries(_attrs).forEach(([name, value]) => node.setAttribute(name, String(value)));
        return node;
    };

    /** 絶対位置の div（中身は textContent で入れる） */
    const box = (_style, _className = ``) => {
        const div = document.createElement(`div`);
        if (_className !== ``) {
            div.className = _className;
        }
        Object.assign(div.style, { position: `absolute`, ..._style });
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

    /**
     * 密度グラフの SVG（ダンおに＋の記録画面の densitySvg と同じ描き方）
     * @returns {SVGElement|null}
     */
    const densitySvg = (_w, _h) => {
        const notes = g_density.notes;
        const max = Math.max(...notes);
        if (!(max > 0)) {
            return null;
        }
        const got = (_section, _key) => g_density.judges[_section][JUDG_ORDER.indexOf(_key)];
        const step = _w / notes.length;
        const svg = svgEl(`svg`, {
            width: _w, height: _h, viewBox: `0 0 ${_w} ${_h}`, preserveAspectRatio: `none`,
        });
        svg.style.position = `absolute`;
        svg.style.left = `0px`;
        svg.style.top = `0px`;
        notes.forEach((count, i) => {
            if (count <= 0) {
                return;
            }
            const x = i * step;
            // リザルトの窓は記録画面より狭く、1 区間が 1px に満たない。細すぎてかすれないよう 1px は取る
            const w = Math.max(1, step);
            const barH = (count / max) * (_h - 2);
            const total = STACK_ORDER.reduce((sum, key) => sum + got(i, key), 0);
            if (total <= 0) {
                svg.append(svgEl(`rect`, {
                    x: x.toFixed(2), y: (_h - barH).toFixed(2),
                    width: w.toFixed(2), height: barH.toFixed(2), fill: NO_JUDGE_COLOR,
                }));
                return;
            }
            let y = _h;
            STACK_ORDER.forEach(key => {
                const value = got(i, key);
                if (value <= 0) {
                    return;
                }
                const h = barH * value / total;
                y -= h;
                svg.append(svgEl(`rect`, {
                    x: x.toFixed(2), y: y.toFixed(2),
                    width: w.toFixed(2), height: h.toFixed(2), fill: COLORS[key],
                }));
            });
        });
        return svg;
    };

    /** 凡例（同じ色の判定は 1 つにまとめる） */
    const legend = _w => {
        const t = text();
        const row = box({ left: `0px`, bottom: `4px`, width: `${_w}px`, textAlign: `center`, fontSize: `12px`, lineHeight: `14px`, color: `#9aa0b8` });
        const groups = [];
        STACK_ORDER.forEach(key => {
            const same = groups.find(g => g.color === COLORS[key]);
            if (same !== undefined) {
                same.keys.push(key);
            } else {
                groups.push({ color: COLORS[key], keys: [key] });
            }
        });
        const item = (_color, _label) => {
            const span = document.createElement(`span`);
            span.style.whiteSpace = `nowrap`;
            span.style.margin = `0 5px`;
            const chip = document.createElement(`span`);
            Object.assign(chip.style, {
                display: `inline-block`, width: `9px`, height: `9px`, marginRight: `3px`, background: _color,
            });
            span.append(chip, document.createTextNode(_label));
            return span;
        };
        groups.forEach(g => row.append(item(g.color, g.keys.map(key => t.names[key]).join(`・`))));
        row.append(item(NO_JUDGE_COLOR, t.noJudge));
        return row;
    };

    /** 前に置いたボタンと、ゲージ推移のボタンに足した受け口を片付ける（設定を変えて描き直すたびに、古い受け口が残らないように） */
    let cleanResult = null;
    const removeButton = () => {
        const old = document.getElementById(BTN_ID);
        if (old === null) {
            return;
        }
        try {
            // 本体が控えている受け口も外す（控えの無い古い本体では、要素と一緒に消える）
            g_handler.removeByContainer(old);
        } catch {
            // 控えの無い本体
        }
        old.remove();
    };

    /** リザルト画面にボタンとグラフの窓を足す */
    const drawResult = () => {
        cleanResult?.();
        cleanResult = null;
        if (typeof g_currentPage !== `undefined` && g_currentPage !== `result`) {
            return;
        }
        const root = document.getElementById(`divRoot`);
        if (root === null || typeof createCss2Button !== `function`) {
            return;
        }
        // いまのリザルトで開いていた窓を置き直す（設定を変えたとき）なら、開いたままにする
        const oldWin = document.getElementById(WIN_ID);
        const wasOpen = oldWin !== null && oldWin.style.visibility === `visible`;
        removeButton();
        oldWin?.remove();
        toggleGraph = null;
        if (wasOpen) {
            // 薄くした結果の表示を、いったん戻す（窓を置けなかったときに、薄いまま残らないように）
            const rw = document.getElementById(`resultWindow`);
            const gaugeIsOpen = typeof g_stateObj !== `undefined` && g_stateObj.gaugeTransitionViewFlg === true;
            if (rw !== null && !gaugeIsOpen) {
                rw.style.opacity = `1`;
            }
        }
        // 前の版（danoni_judgdist.js）があとから読み込まれていたら、ここで任せる（読み込みの順によらず、描くのは片方だけ）
        if (window.g_judgDistObj !== undefined) {
            return;
        }
        if (g_density.notes === null || !(Math.max(...g_density.notes) > 0)) {
            return;
        }

        const t = text();
        const css = typeof g_cssObj === `object` && g_cssObj !== null ? g_cssObj : {};
        const width = typeof g_sWidth === `number` ? g_sWidth : 600;
        const gaugeBtn = document.getElementById(`btnGaugeTransition`);
        const gaugeWin = document.getElementById(`gaugeTransitionWindow`);
        const resultWindow = document.getElementById(`resultWindow`);

        // 窓はゲージ推移と同じ場所・同じ大きさ
        const win = rectOf(gaugeWin) ?? { x: width / 2 - 215, y: 185, w: 430, h: 210 };
        // ボタンはゲージ推移のボタンの下。ゲージ推移を開くと出る「<」「>」（ボタンの真下）とは重ねない
        const gBtn = rectOf(gaugeBtn);
        let btn = { x: width / 2 - 250, y: 255, w: 30, h: 30 };
        if (gBtn !== null) {
            btn = { x: gBtn.x, y: gBtn.y + gBtn.h + 5, w: gBtn.w, h: gBtn.h };
            [`btnGaugeTrL`, `btnGaugeTrR`].forEach(id => {
                const tr = rectOf(document.getElementById(id));
                if (tr !== null && gaugeWin !== null && gaugeWin.contains(document.getElementById(id))) {
                    btn.y = Math.max(btn.y, win.y + tr.y + tr.h + 5);
                }
            });
        }

        // 作品の背景や薄くした結果の文字に埋もれないよう、拡張の記録画面と同じ暗い下地に描く（文字の色も固定）
        const winDiv = box({
            left: `${win.x}px`, top: `${win.y}px`, width: `${win.w}px`, height: `${win.h}px`,
            visibility: `hidden`, pointerEvents: `none`, background: `rgba(25, 29, 44, 0.96)`,
            fontFamily: typeof getBasicFont === `function` ? getBasicFont() : ``,
        }, css.result_PlayDataWindow ?? `result_PlayDataWindow`);
        winDiv.id = WIN_ID;

        const title = box({ left: `6px`, top: `3px`, width: `${win.w - 12}px`, fontSize: `12px`, lineHeight: `14px`, textAlign: `left`, color: `#c8cce0` });
        title.textContent = t.title;

        const [gx, gy, gw, gh] = [6, 22, win.w - 12, win.h - 22 - 24];
        const graph = box({ left: `${gx}px`, top: `${gy}px`, width: `${gw}px`, height: `${gh}px` });
        const svg = densitySvg(gw, gh);
        if (svg === null) {
            return;
        }
        graph.append(svg);
        winDiv.append(title, graph, legend(win.w));
        root.appendChild(winDiv);

        let open = false;
        const gaugeOpen = () => typeof g_stateObj !== `undefined` && g_stateObj.gaugeTransitionViewFlg === true;
        const setOpen = _open => {
            open = _open;
            winDiv.style.visibility = open ? `visible` : `hidden`;
            if (open) {
                // 同じ場所に出るほかのカスタムjsの窓（判定のずれのグラフなど）に、閉じてもらう
                document.dispatchEvent(new CustomEvent(PANEL_EVENT, { detail: { id: WIN_ID } }));
            }
            if (open && gaugeOpen() && gaugeWin !== null) {
                // ゲージ推移が開いていれば閉じる（同じ場所に重ねない）
                gaugeWin.style.visibility = `hidden`;
                g_stateObj.gaugeTransitionViewFlg = false;
            }
            if (resultWindow !== null) {
                resultWindow.style.opacity = (open || gaugeOpen()) ? `0.3` : `1`;
            }
        };
        const toggle = () => setOpen(!open);
        toggleGraph = toggle;   // ランチャーのボタンから呼ばれる

        // 「j」ボタンは、設定で出さないこともできる（置き場所をランチャーに任せる）
        if (def.values.button) {
            root.appendChild(createCss2Button(BTN_ID, `j`, toggle, {
                x: btn.x, y: btn.y, w: btn.w, h: btn.h,
                siz: (typeof g_limitObj !== `undefined` ? g_limitObj?.jdgCharaSiz : undefined) ?? 20,
                title: t.button, cxtFunc: toggle,
            }, css.button_Mini ?? `button_Mini`));
        }

        // ゲージ推移を開いたら、こちらは閉じる（本体の処理のあとに呼ばれる）
        const onGauge = () => {
            if (open && gaugeOpen()) {
                open = false;
                winDiv.style.visibility = `hidden`;
            }
        };
        gaugeBtn?.addEventListener(`click`, onGauge);
        gaugeBtn?.addEventListener(`contextmenu`, onGauge);
        cleanResult = () => {
            gaugeBtn?.removeEventListener(`click`, onGauge);
            gaugeBtn?.removeEventListener(`contextmenu`, onGauge);
        };
        closeOnOther = () => {
            if (open) {
                open = false;
                winDiv.style.visibility = `hidden`;
            }
        };
        if (wasOpen) {
            setOpen(true);
        }
    };

    /** ほかのカスタムjsの窓が開いたら、こちらは閉じる（リザルトを描くたびに入れ直す） */
    let closeOnOther = null;
    document.addEventListener(PANEL_EVENT, ev => {
        if (ev?.detail?.id !== WIN_ID && document.getElementById(WIN_ID) !== null) {
            closeOnOther?.();
        }
    });

    /* ============================================================
     * フック登録
     * ============================================================ */

    // ショートカット（J キー）とその表示。ほかのカスタムjsが J を使っていれば足さない
    try {
        if (typeof g_shortcutObj !== `undefined` && g_shortcutObj.result !== undefined
            && g_shortcutObj.result.KeyJ === undefined) {
            g_shortcutObj.result.KeyJ = { id: BTN_ID };
            if (typeof g_btnPatterns !== `undefined` && g_btnPatterns.result !== undefined) {
                g_btnPatterns.result[BTN_NAME] = -15;
            }
        }
    } catch {
        // ショートカットが無くてもボタンは使える
    }

    g_customJsObj.main.push(() => {
        g_density.notes = null;
        g_density.pending = null;
        g_density.needInit = true;
    });

    JUDG_ORDER.forEach((key, i) => {
        const hooks = g_customJsObj[`judg_${key}`];
        if (Array.isArray(hooks)) {
            hooks.push((_difFrame, _j) => {
                try {
                    onJudge(i, _difFrame, _j);
                } catch {
                    // 区間が決められなくても判定の数は数える
                }
            });
        }
    });

    // フリーズの始点を取ったとき（レーンは本体 Ver 48 から）
    if (Array.isArray(g_customJsObj.judg_frzHit)) {
        g_customJsObj.judg_frzHit.push((_difFrame, _j) => {
            try {
                onFreezeHit(_difFrame, _j);
            } catch {
                // 覚えられなくても、時刻だけで見分ける
            }
        });
    }

    // リングノートの判定（本体 53.4.0 以降。フレームの処理の中で出て、レーンは -1 で来る）
    JUDG_ORDER.forEach((key, i) => {
        const hooks = g_customJsObj[`judg_ring_${key}`];
        if (Array.isArray(hooks)) {
            hooks.push(_difFrame => {
                try {
                    onJudge(i, _difFrame, -1);
                } catch {
                    // 区間が決められなくても判定の数は数える
                }
            });
        }
    });

    g_customJsObj.mainEnterFrame.push(() => tickDensity());

    g_customJsObj.result.push(() => {
        // ゲージ切れの瞬間の最後の判定を足してから描く
        try {
            tickDensity();
        } catch {
        }
        try {
            drawResult();
        } catch (e) {
            console.warn(`[density-graph] グラフを描けませんでした。`, e);
        }
    });

    /** 調べもの用: いまのプレイの区間ごとのノーツ数と判定 */
    g_densityGraphObj.data = () => g_density.notes === null ? null : {
        start: g_density.start, span: g_density.span,
        notes: g_density.notes.slice(),
        judges: Object.fromEntries(JUDG_ORDER.map((key, i) => [key, g_density.judges.map(section => section[i])])),
    };

    g_densityGraphObj.registered = true;
})();
