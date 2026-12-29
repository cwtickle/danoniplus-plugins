'use strict';
/**
 * Dancing☆Onigiri カスタムjs - 直前のプレイのリプレイ (instant-replay) v1.1.1
 *
 * いま終わったプレイを、リザルトからもう一度そのまま再生する。
 * 良いプレイが出たあとで、画面の録画を始めてから再生すれば、そのプレイの動画を残せる。
 *
 *   - プレイ中、判定（どのレーンを・どのフレームで・どれだけずれて取ったか）を控える。
 *   - リザルトで、ランチャーの「直前のプレイを再生」を押すと、同じ設定・同じ並びで譜面を始め、控えた判定のとおりにキーを押す。
 *   - 再生したプレイは、ハイスコアにもランキングにも残さない。
 *   - 控えは、ページを開いている間だけ（次のプレイが終わると、そのプレイに置き換わる。再生では置き換わらない）。
 *
 * ■ 再生の仕組み（ダンおに＋ のリプレイ再生 danoni_replay.js と同じ）
 *   記録 [種別, baseFrame, レーン, ずれ] から「押す・押し続ける・離す」のフレームの表を作り、フレームごとの処理で
 *   本体のキー入力の入れ物（g_inputKeyBuffer）に書いて、本体の判定（judgeArrow）を呼ぶ。判定とゲージは本体が計算する。
 *   ランダム系のシャッフルは、プレイのときの乱数のシードを控えておき、同じシードで本体に並べさせる。
 *
 * ■ ダンおに＋ のリプレイ再生があるページ（window.g_replayObj.setLive がある）
 *   控えた記録を、その再生の口（setLive）に渡して再生してもらう（設定の固定・記録を送らない、まで向こうが受け持つ）。
 *   無いページでは、この js が自分で再生する。
 *
 * ■ プレイ中の速度変更（本体 Ver 54 から。設定の「曲中変更」が ON のとき、Home / End で速度を変えられる）
 *   速度が変わったフレームと、その速度（×100 の整数）を控える。再生では、そのフレームで本体のキーの処理に Home / End を渡して、
 *   控えた速度にそろえる（本体の速度変更は、画面上のノートの残りの距離を換算し直す処理がプレイの中に閉じていて、外から呼べないため）。
 *   速度は見た目だけに効く（判定のフレームは変わらない）ので、そろえられなくても判定は記録どおり。
 *   Home / End がレーン・一時停止・リトライ・タイトルバックのキーと同じときは、押すと判定まで起きるので、そろえない。
 *   ダンおに＋ のリプレイ再生に渡すときは、記録の speeds（[baseFrame, 速度×100] の並び）として渡す。
 *
 * ■ 再生できないプレイ
 *   オートプレイ（一部のレーンのオートも）・判定のフックにレーンの番号が来ない本体（Ver 48 より前）のプレイ・
 *   リングノートのある譜面（マウスの位置で取るノート。キーの入力では再現できない）。
 *
 * ■ 控えないもの（再生で変わりうる所）
 *   判定の出なかった押下（どのノートにも届かない空押し。Excessive が OFF のとき）。フリーズの始点を、判定の幅の外で
 *   押して失敗にした押下（始点の判定を出さない作品。イクナイは、押下ではなく枠の外で出る＝数は同じでフレームがずれる）。
 *
 * ■ ランチャーが無いとき
 *   記録はするが、再生を始めるボタンが無い（window.g_instantReplayObj.play() で始められる）。
 *
 * 【使い方】
 *   作品に入れる: |customjs=danoni_instant_replay.js|（再生を始めるボタンはランチャー _launcher に出る）
 *   遊ぶ人が足す: ダンおに＋（拡張機能）の設定の「ユーザー追加のカスタムJS」に、このファイルを追加する。
 */
(() => {

    /** 判定の種別（並びが、記録の種別の番号 0〜6。ランキングの記録と同じ） */
    const JUDGE_NAMES = [`ii`, `shakin`, `matari`, `shobon`, `uwan`, `kita`, `iknai`];
    const KIND = { tapMax: 3, uwan: 4, kita: 5, iknai: 6, frzHit: 7, excessive: 8, filterPos: 9 };
    const PRESS_KINDS = [0, 1, 2, 3, 7, 8];
    const MAX_EVENTS = 100000;
    /** 再生のときに、記録の値へ合わせる設定（Adjustment・Volume は、いまの値のまま） */
    const ENFORCED_KEYS = [
        `shuffle`, `swapping`, `excessive`, `judgRange`, `gauge`, `fadein`,
        `lifeRcv`, `lifeDmg`, `lifeMode`, `lifeBorder`, `lifeInit`, `lifeVariable`,
        `speed`, `motion`, `reverse`, `scroll`, `hitPosition`, `appearance`, `opacity`,
        `filterLock`, `playWindow`, `playWindowType`, `stepArea`, `frzReturn`, `frzReturnType`,
        `shaking`, `effect`, `camoufrage`, `camoufrageType`,
        // プレイ中の速度変更の可否（OFF だと、本体が Home / End を受け付けない）
        `speedChange`,
    ];
    const RECORDED_KEYS = [`autoPlay`, ...ENFORCED_KEYS, `adjustment`, `volume`, `autoRetry`];
    /** 速度変更の記録の上限（ダンおに＋ のランキングの記録・サーバーと同じ。超えたぶんは残さない） */
    const MAX_SPEEDS = 1000;
    /**
     * 速度変更の再現で、1 フレームに本体へ渡すキーの回数の上限（速度の上限・下限で止まらない本体でも回り続けない）。
     * 上限・下限を回って戻る道（下の applySpeed）でも足りる数（初期速度 10 倍でも、下限から上限まで 40 回）
     */
    const SPEED_MAX_PRESS = 256;
    const MARK_ID = `lblInstantReplayMark`;
    const STOP_ID = `btnInstantReplayStop`;
    const RESULT_ID = `lblInstantReplayResult`;

    const T = {
        none: { ja: `再生できるプレイが、まだありません`, en: `No play to replay yet` },
        got: { ja: `直前のプレイを控えています: `, en: `Last play recorded: ` },
        judges: { ja: ` 判定`, en: ` judgments` },
        noLane: { ja: `この本体の版では、どのレーンを押したかを控えられないため、再生できません（本体 Ver 48 以降が要ります）`, en: `Cannot replay on this engine version (lane numbers are not recorded; needs Ver 48 or later)` },
        noSeed: { ja: `ランダム系のシャッフルの並びを控えられなかったため、再生できません`, en: `Cannot replay: the random arrangement was not recorded` },
        notResult: { ja: `リザルトの画面で押してください`, en: `Use this on the result screen` },
        busy: { ja: `ほかのリプレイを再生しているため、始められません`, en: `Another replay is active` },
        retryBusy: { ja: `リザルトの送信が済んでから押してください`, en: `Wait until the result has been sent` },
        oldReplay: { ja: `このページのリプレイ再生の js が古いため、再生できません`, en: `The replay script on this page is too old` },
        ring: { ja: `リングノートのある譜面は、再生できません`, en: `Charts with ring notes cannot be replayed` },
        noStart: { ja: `再生を始められませんでした（Retry が動きませんでした）`, en: `Could not start the replay (Retry did not run)` },
        aborted: { ja: `途中で終えたプレイは、再生できません`, en: `A play that was ended midway cannot be replayed` },
        noArrange: { ja: `プレイのときの並びを再現できなかったため、再生をやめました`, en: `Replay stopped: the arrangement could not be reproduced` },
        changed: { ja: `プレイのときと譜面・キーが違うため、再生できません`, en: `Cannot replay: the chart or key mode has changed` },
        mark: { ja: `REPLAY`, en: `REPLAY` },
        stop: { ja: `■ 停止`, en: `■ Stop` },
        result: { ja: `REPLAY · このリザルトは、保存も送信もされません`, en: `REPLAY · This result is not saved or submitted` },
        label: { ja: `リプレイ`, en: `Replay` },
    };
    const isJa = () => {
        try {
            return typeof g_localeObj === `undefined` || g_localeObj.val !== `En`;
        } catch {
            return true;
        }
    };
    const tx = _t => (isJa() ? _t.ja : _t.en);

    /** 直前のプレイの記録（無ければ null） */
    let last = null;

    // ---- ランチャーの規格: 宣言と登録 ----
    const def = {
        id: `instant-replay`,
        name: { ja: `リプレイ`, en: `Instant replay` },
        version: `1.1.1`,
        settings: [
            { key: `enabled`, type: `toggle`, label: { ja: `使う`, en: `Enable` }, default: true },
            {
                key: `mark`, type: `toggle`, label: { ja: `再生中の印を出す`, en: `Show the replay mark` }, default: true,
                note: { ja: `OFF にすると、プレイのときと同じ画面で再生する（録画向け）`, en: `Turn OFF to replay with the same look as the original play (for recording)` },
            },
        ],
        values: { enabled: true, mark: true },
        actions: [
            { key: `play`, label: { ja: `直前のプレイを再生`, en: `Replay the last play` }, screens: [`result`], run: () => startReplay() },
        ],
    };
    // 説明は、見に来るたびに作る（控えがあるかどうかを出す）
    Object.defineProperty(def, `description`, {
        enumerable: true,
        get: () => {
            if (last === null) {
                return { ja: T.none.ja, en: T.none.en };
            }
            const n = last.events.filter(e => e[0] <= KIND.iknai).length;
            return {
                ja: `${T.got.ja}${last.key} key・${n}${T.judges.ja}`,
                en: `${T.got.en}${last.key} key, ${n}${T.judges.en}`,
            };
        },
    });
    const list = (window.g_danoniPlugins ??= []);
    if (list.some(p => p.id === def.id)) {
        return;
    }

    /* ============================================================
     * シードの土台（ここから「土台ここまで」までは、random-seed と instant-replay で同じ文。直すときは両方）
     *
     * 本体は、譜面を読み込むたびに Math.random でシャッフルの並びを決める（preloading フック → シャッフル → loading フック。
     * この間は途中で止まらずに進む）。そこで、preloading から loading までの間だけ、Math.random を「シードから決まる乱数」に差し替える。
     * 同じシードなら、同じ並びになる。
     *
     * シードは 32 ビットの数。人が打つのは 6 桁までの数（コード 0〜999999）で、そこから seedOfCode() で 32 ビットのシードを作る。
     *
     * ランキングの記録（danoni_custom_ranking.js。拡張機能・サイト）も同じことをしている: preloading で
     *   seed = (Math.random() * 4294967296) >>> 0;  Math.random = mulberry32(seed);
     * こちらの乱数と二重にならないよう、次の形にする。
     *   - こちらの preloading は、いちばん前に置く（始まり）。終わりの合図を、いちばん後ろに置く。
     *   - 始まりから終わりの合図までの間（ほかのフックが動く間）の 1 回目の Math.random には、シード ÷ 2^32 を返す
     *     → ランキングの記録の seed が、こちらのシードと同じ数になり、ランキングの記録が自分で同じ乱数（mulberry32）に差し替える。
     *       ランキングに残るリプレイも、そのシードで同じ並びになる。
     *     （シードは 32 ビットに広げてあるので、この値は 0〜1 にばらける。ほかのカスタムjs が先にこの値を受け取っても、偏らない）
     *   - 終わりの合図のあと（シャッフルの間）は、mulberry32(シード) の乱数を返す → ランキングの記録が無くても、同じ並び。
     *   - リプレイの再生（window.g_replayObj.playData がある）のときと、すでにほかの js が Math.random を差し替えているときは、何もしない。
     *
     * 使う側は core.users に { before(), wants(), seed(), loaded(last) } を入れる（どれも省ける）。
     *   before() … 読み込みのいちばん始めに呼ぶ（ほかのどのフックよりも先に片付けたいもの用）
     *   wants()  … いま使うか（1 つも true が無ければ、土台は何もしない）
     *   seed()   … 次の読み込みで使うシード。{ code }（0〜999999）か { seed, code }（seed は 32 ビットの数そのまま）。
     *              決めないなら null。前に入れたものから順に聞く
     *   loaded() … シャッフルが済んだときに呼ぶ。last = { seed, code, fixed, sure, shuffle, group }（シードを使えなかったら null）
     * ============================================================ */
    const seedCore = (() => {
        const CORE_VERSION = 2;
        const made = window.g_danoniSeedCore;
        if (made !== undefined && made !== null && typeof made === `object` && Array.isArray(made.users) && made.version === CORE_VERSION) {
            return made;
        }
        const hooksOf = _name => {
            try {
                return typeof g_customJsObj === `object` && Array.isArray(g_customJsObj[_name]) ? g_customJsObj[_name] : null;
            } catch {
                return null;
            }
        };
        const core = {
            version: CORE_VERSION,
            // 版の違う土台が先に居るページでは、使わない（フックを二重に入れない）
            supported: (made === undefined || made === null) && hooksOf(`preloading`) !== null && hooksOf(`loading`) !== null,
            users: [],
            last: null,
            /** シードから決まる乱数（ランキングの記録・リプレイと同じ式） */
            mulberry32: _seed => {
                let s = _seed >>> 0;
                return () => {
                    s = (s + 0x6D2B79F5) | 0;
                    let t = Math.imul(s ^ (s >>> 15), 1 | s);
                    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
                    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
                };
            },
            /** こちらで作るコードの大きさ（0〜999999。画面で打ち直せる桁数にする） */
            SEED_SPAN: 1000000,
            /** コード（小さな数）を、32 ビットのシードに広げる（ビットを混ぜるだけ。同じコードなら同じシード） */
            seedOfCode: _code => {
                let x = ((_code >>> 0) + 0x9E3779B9) | 0;
                x = Math.imul(x ^ (x >>> 16), 0x85EBCA6B);
                x = Math.imul(x ^ (x >>> 13), 0xC2B2AE35);
                return (x ^ (x >>> 16)) >>> 0;
            },
        };
        if (made !== undefined && made !== null) {
            return core;
        }
        window.g_danoniSeedCore = core;
        if (!core.supported) {
            return core;
        }

        // この js を読み込んだときの Math.random を「ふだんの乱数」とみなす（読み込みは、本体の preloading〜loading の
        // 間には挟まらない）。ページがはじめから別の乱数に替えていれば、それがふだんの乱数で、シャッフルが済んだらそれに戻す
        const native = Math.random;
        /** 差し替えている間の状態（phase: hooks = ほかのフックが動く間 / shuffle = シャッフルの間） */
        let st = null;
        const seeded = () => {
            if (st === null) {
                return native();
            }
            if (st.phase === `hooks`) {
                st.handed++;
                return st.handed === 1 ? st.seed / 4294967296 : native();
            }
            return st.gen();
        };
        const call = (_user, _name, ..._args) => {
            try {
                return typeof _user?.[_name] === `function` ? _user[_name](..._args) : undefined;
            } catch (e) {
                console.warn(`[seed] ${_name} で例外`, e);
                return undefined;
            }
        };
        const isCode = _v => Number.isInteger(_v) && _v >= 0 && _v < core.SEED_SPAN;
        const isSeed = _v => Number.isInteger(_v) && _v >= 0 && _v <= 0xffffffff;
        /** 差し替えをやめる（本来の乱数に戻す） */
        const release = () => {
            st = null;
            if (Math.random === seeded) {
                Math.random = native;
            }
        };

        const begin = () => {
            release();   // 前の読み込みが途中で止まっていたとき
            core.last = null;
            core.users.forEach(u => call(u, `before`));
            let replaying = false;
            try {
                replaying = window.g_replayObj?.playData != null;
            } catch {
                replaying = false;
            }
            if (replaying || Math.random !== native) {
                return;
            }
            const users = core.users.filter(u => call(u, `wants`) === true);
            if (users.length === 0) {
                return;
            }
            let seed = null;
            let code = null;
            for (const u of users) {
                const s = call(u, `seed`);
                if (s === null || typeof s !== `object`) {
                    continue;
                }
                if (isSeed(s.seed)) {
                    seed = s.seed;
                    // コードは、そのシードを作り直せるものだけ控える（食い違う組を渡されたら、コードは無いものとする）
                    code = isCode(s.code) && core.seedOfCode(s.code) === s.seed ? s.code : null;
                    break;
                }
                if (isCode(s.code)) {
                    code = s.code;
                    seed = core.seedOfCode(code);
                    break;
                }
            }
            const fixed = seed !== null;
            if (!fixed) {
                code = Math.floor(native() * core.SEED_SPAN);
                seed = core.seedOfCode(code);
            }
            st = { seed, code, fixed, gen: core.mulberry32(seed), phase: `hooks`, handed: 0, taken: false };
            Math.random = seeded;
            // 終わりの合図を、いちばん後ろへ（あとから登録されたフックが済んでから、シャッフルに入る）
            const hooks = hooksOf(`preloading`);
            const i = hooks.indexOf(endHooks);
            if (i >= 0 && i !== hooks.length - 1) {
                hooks.splice(i, 1);
                hooks.push(endHooks);
            }
        };
        const endHooks = () => {
            if (st === null || st.phase !== `hooks`) {
                return;
            }
            // ほかの js が乱数を差し替えた（1 回目の値を種にしていれば、こちらのシードと同じ並びになる）
            st.taken = Math.random !== seeded;
            st.phase = `shuffle`;
        };
        const end = () => {
            if (st === null) {
                return;
            }
            let last = null;
            // 乱数を 1 回も聞かずに差し替えた js があったときは、こちらのシードは使われていない
            if (!st.taken || st.handed >= 1) {
                let shuffle = ``;
                let group = null;
                try {
                    shuffle = String(g_stateObj.shuffle ?? ``);
                    const g = g_keyObj[`shuffle${g_keyObj.currentKey}_${g_keyObj.currentPtn}`];
                    group = Array.isArray(g) ? [...g] : null;
                } catch {
                    // 読めない本体では、空のまま
                }
                last = { seed: st.seed, code: st.code, fixed: st.fixed, sure: !st.taken || st.handed === 1, shuffle, group };
            }
            release();
            core.last = last;
            core.users.forEach(u => call(u, `loaded`, last));
        };
        /** 始まりをいちばん前に、終わりの合図をいちばん後ろに並べ直す（フックの並ぶ順は、読み込みの順で変わるため） */
        const reorder = () => {
            const hooks = hooksOf(`preloading`);
            if (hooks === null) {
                return;
            }
            const rest = hooks.filter(f => f !== begin && f !== endHooks);
            hooks.length = 0;
            hooks.push(begin, ...rest, endHooks);
        };
        reorder();
        hooksOf(`loading`).push(end);
        // プレイの前に通る画面で並べ直す。読み込みが途中で止まっていたら、乱数も戻す
        [`title`, `option`, `settingsDisplay`, `keyconfig`, `result`].forEach(name => hooksOf(name)?.push(() => {
            release();
            reorder();
        }));
        hooksOf(`main`)?.push(release);
        return core;
    })();
    /* ---- 土台ここまで ---- */

    /** 記録と再生に要る本体の部品があるか */
    const isSupported = () => {
        try {
            return seedCore.supported
                && [`main`, `mainEnterFrame`, `result`, ...JUDGE_NAMES.map(n => `judg_${n}`)].every(n => Array.isArray(g_customJsObj[n]))
                && typeof judgeArrow === `function` && typeof g_inputKeyBuffer === `object`
                && typeof g_judgObj === `object` && typeof g_workObj === `object` && typeof g_scoreObj === `object`;
        } catch {
            return false;
        }
    };
    if (!isSupported()) {
        def.unsupported = { ja: `判定と読み込みのフックがある本体が要ります`, en: `Needs an engine version with the judgment and loading hooks` };
        list.push(def);
        return;
    }
    list.push(def);

    /** 画面の下に、短い知らせを出す（本体の部品。無ければコンソール） */
    const info = _text => {
        try {
            if (typeof makeInfoWindow === `function`) {
                makeInfoWindow(_text, `leftToRightFade`);
                return;
            }
        } catch {
            // 下へ
        }
        console.info(`[instant-replay] ${_text}`);
    };

    const pushHook = (_name, _func) => {
        if (Array.isArray(g_customJsObj[_name])) {
            g_customJsObj[_name].push(_func);
        }
    };

    /* ============================================================
     * 再生の状態
     * ============================================================ */

    /**
     * pending … 再生を頼んである（次の読み込みから、リザルトかタイトルに出るまで）
     * mode    … own = この js が再生する / ext = ダンおに＋ のリプレイ再生に渡す
     * armed   … 読み込みの前の確かめが済んだ（own）
     * active  … 再生中（own）
     */
    const rp = {
        pending: false, mode: null, armed: false, active: false, reason: null, schedule: null, state: null, installed: false, extGuard: false,
        /** 読み込みが始まったか（Retry を押したあと、本体の preloading まで進んだか） */
        started: false,
        /** 再生を頼んだ回の番号（前の回の見張りのタイマーが、次の回をやめさせないように） */
        ticket: 0,
        /** 再生がリザルトまで済んだ（合図と設定を戻すのを待っている間） */
        finished: false,
        /** 速度変更の予定表（baseFrame → 速度×100。無ければ null） */
        speedAt: null,
        /** 差し替える前の、本体のキーの処理（速度変更の再現で、Home / End を渡す） */
        engineKeyDown: null,
    };
    /** 再生の間だけ変える設定の控え */
    let savedState = null;
    let savedGroup = null;
    /** g_stateObj の外にある設定の控え（自動リトライの番号・レーンカバーの位置） */
    let savedExtra = null;
    /**
     * 本体の「設定画面に戻ったら、保存したキーコンフィグを読み直す」ための印の控え
     *
     * 本体は、保存 ON のプレイを始めるときに、キーの割り当てを保存して、メモリの上のそのパターンを既定へ戻し、
     * 「次に設定画面へ戻ったら保存から読み直す」印（g_keyObj.prevKey = Dummy・g_canLoadDifInfoFlg = true）を立てる。
     * 再生は保存 OFF で読み込むので、本体がこの印を下ろす（prevKey = いまのキー・g_canLoadDifInfoFlg = false）。
     * そのままだと、再生のあと設定画面に戻ったときに読み直されず、既定のキーが出て、次のプレイで保存が既定で上書きされる
     * （既定のパターンの上でキーを変えた直後のプレイ → 再生 → 設定画面、で起きるのを実物で確かめた）。
     * 再生の前の印を控えて、再生が済んだら戻す。ダンおに＋ のリプレイ再生に渡すときも、向こうが保存 OFF にするので同じ
     */
    let savedKeyLoad = null;
    const keepKeyLoad = () => {
        if (savedKeyLoad !== null) {
            return;
        }
        try {
            savedKeyLoad = {
                prevKey: g_keyObj.prevKey,
                canLoad: typeof g_canLoadDifInfoFlg !== `undefined` ? g_canLoadDifInfoFlg : undefined,
            };
        } catch {
            savedKeyLoad = null;
        }
    };
    const restoreKeyLoad = () => {
        if (savedKeyLoad === null) {
            return;
        }
        try {
            g_keyObj.prevKey = savedKeyLoad.prevKey;
            if (savedKeyLoad.canLoad !== undefined && typeof g_canLoadDifInfoFlg !== `undefined`) {
                g_canLoadDifInfoFlg = savedKeyLoad.canLoad;
            }
        } catch {
            // 何もしない
        }
        savedKeyLoad = null;
    };
    /** ランキングの記録・プレイ記録に「リプレイの再生中」と伝える入れ物（ダンおに＋ のリプレイ再生が無いページ用） */
    let stub = null;

    /** ダンおに＋（またはサイト）のリプレイ再生が、いま別のリプレイを持っているか */
    const foreignReplayBusy = () => {
        try {
            const r = window.g_replayObj;
            return r !== undefined && r !== null && r !== stub && (r.playData != null || r.active === true) && !rp.pending;
        } catch {
            return false;
        }
    };
    /** いま、何かの再生中か（記録しない） */
    const isReplaying = () => {
        if (rp.pending || rp.active) {
            return true;
        }
        try {
            const r = window.g_replayObj;
            return r !== undefined && r !== null && (r.playData != null || r.active === true);
        } catch {
            return false;
        }
    };
    const isAutoPlay = () => {
        try {
            return (g_stateObj.autoPlay ?? `OFF`) !== `OFF` || (g_stateObj.autoAll ?? `OFF`) !== `OFF`;
        } catch {
            return true;
        }
    };

    /* ============================================================
     * 記録
     * ============================================================ */

    /** いまのプレイの記録（記録していなければ null） */
    let rec = null;

    const record = (_kind, _difFrame, _j) => {
        try {
            if (rec === null || def.values.enabled !== true) {
                return;
            }
            if (rec.events.length >= MAX_EVENTS) {
                rec.overflow = true;
                return;
            }
            const lane = Number.isInteger(_j) && _j >= 0 ? _j : -1;
            const dif = Math.round(Number(_difFrame) || 0);
            rec.events.push([_kind, g_scoreObj.baseFrame, lane, dif]);
            if (lane >= 0) {
                if (_kind === KIND.frzHit) {
                    rec.holding.set(lane, true);
                } else if (_kind === KIND.kita || _kind === KIND.iknai) {
                    rec.holding.delete(lane);
                }
            }
        } catch {
            // 記録できなくても、プレイは止めない
        }
    };
    JUDGE_NAMES.forEach((name, kind) => pushHook(`judg_${name}`, (_difFrame, _j) => record(kind, _difFrame, _j)));
    pushHook(`judg_frzHit`, (_difFrame, _j) => record(KIND.frzHit, _difFrame, _j));
    pushHook(`judg_excessive`, (_difFrame, _j) => record(KIND.excessive, _difFrame, _j));
    // レーンカバーの位置の変更（プレイ中の PgUp / PgDn）
    pushHook(`appearanceFilter`, () => {
        try {
            if (rec === null || rec.filterPos === null || typeof g_hidSudObj === `undefined`) {
                return;
            }
            const pos = g_hidSudObj.filterPos;
            if (pos !== rec.filterPos) {
                rec.filterPos = pos;
                record(KIND.filterPos, pos, -1);
            }
        } catch {
            // 何もしない
        }
    });

    /** そのレーンのキーを、いま押しているか */
    // 本体は、フレームの頭でキーとタッチの押下状態を g_workObj.keyHitFlg に読み、フリーズを離したかはそれで決める。
    // 記録もそれを見る（本体 Ver 53 のタッチは g_inputKeyBuffer に入らないので、キーの入れ物だけを見ると「離した」になる）
    const isLaneDown = _j => {
        const flg = g_workObj.keyHitFlg?.[_j];
        if (Array.isArray(flg)) {
            return flg.some(v => v === true);
        }
        return (g_workObj.keyCtrlN?.[_j] ?? []).some(code => g_inputKeyBuffer[code] === true);
    };

    /**
     * フリーズを押している間の、キーの上げ下げを控える（フレームごと）
     * 途中で離したフリーズのイクナイは、離してから何フレームかあとに出る（その数え方は本体の版で 1 フレーム違う）。
     * 判定の記録から逆算せずに、離したフレームそのものを控えておけば、どの版でも同じフレームで離せる
     */
    const sampleHolds = () => {
        if (rec === null || rec.holding.size === 0) {
            return;
        }
        rec.holding.forEach((held, j) => {
            const now = isLaneDown(j);
            if (now !== held) {
                rec.holding.set(j, now);
                if (rec.holds.length < MAX_EVENTS) {
                    rec.holds.push([g_scoreObj.baseFrame, j, now ? 1 : 0]);
                }
            }
        });
    };

    /**
     * いまの速度×100（プレイ中の速度変更の無い本体では null）
     * 本体は速度を 0.01 単位に丸めて決めるので、初期速度×倍率×100 を丸めれば整数に戻る（ダンおに＋ のランキングの記録と同じ式）
     */
    const currentSpeed = () => {
        try {
            const rate = g_workObj.userSpeedRate;
            const speed = g_stateObj.speed;
            if (typeof rate !== `number` || !Number.isFinite(rate) || typeof speed !== `number` || !Number.isFinite(speed)) {
                return null;
            }
            const value = Math.round(speed * rate * 100);
            return value >= 1 && value <= 9999 ? value : null;
        } catch {
            return null;
        }
    };

    /**
     * 速度の変化を控える（フレームごと。変わったときだけ）
     * 本体はキーを押したとき（フレームの間）に速度を変える。それを次のフレームのこのフックで見て、そのフレームで控える。
     * 一時停止の間に変えた速度は、再開したあとの最初のフレームで控える
     */
    const sampleSpeed = () => {
        if (rec === null || rec.lastSpeed === null) {
            return;
        }
        const speed = currentSpeed();
        const frame = g_scoreObj.baseFrame;
        if (speed === null || speed === rec.lastSpeed || !Number.isInteger(frame)) {
            return;
        }
        rec.lastSpeed = speed;
        if (rec.speeds.length < MAX_SPEEDS) {
            rec.speeds.push([frame, speed]);
        }
    };

    /** いまの譜面（シャッフルのあと）の印。読めなければ null */
    const chartSignature = () => {
        try {
            const text = JSON.stringify([g_scoreObj.arrowData, g_scoreObj.frzData]);
            let h = 5381;
            for (let i = 0; i < text.length; i++) {
                h = (Math.imul(h, 33) ^ text.charCodeAt(i)) | 0;
            }
            return `${text.length}:${h >>> 0}`;
        } catch {
            return null;
        }
    };

    const startRecording = () => {
        rec = null;
        if (def.values.enabled !== true || isReplaying() || isAutoPlay()) {
            return;
        }
        const options = {};
        RECORDED_KEYS.forEach(key => {
            const val = g_stateObj[key];
            if ([`string`, `number`, `boolean`].includes(typeof val)) {
                options[key] = val;
            }
        });
        let filterPos = null;
        try {
            if (typeof g_hidSudObj !== `undefined` && g_appearanceRanges.includes(g_stateObj.appearance)) {
                filterPos = g_hidSudObj.filterPos;
                options.filterPos = filterPos;
            }
        } catch {
            filterPos = null;
        }
        // 並びを決めた乱数のシード（土台が差し替えたもの。無ければ、ダンおに＋ のランキングの記録が控えたもの）
        let seed = null;
        let code = null;
        let group = null;
        if (seedCore.last !== null && seedCore.last.sure) {
            seed = seedCore.last.seed;
            code = seedCore.last.code;
            group = seedCore.last.group;
        } else {
            try {
                const r = window.g_extRankingObj?.recorder;
                if (Number.isInteger(r?.seed)) {
                    seed = r.seed;
                    group = Array.isArray(r.shuffleGroup) ? [...r.shuffleGroup] : null;
                }
            } catch {
                seed = null;
            }
        }
        rec = {
            scoreId: g_stateObj.scoreId, key: g_keyObj.currentKey, keyPtn: g_keyObj.currentPtn,
            keyPtnBase: g_keyObj.currentPtn === -1 ? (Number.isInteger(g_keyObj.storagePtn) ? g_keyObj.storagePtn : 0) : g_keyObj.currentPtn,
            options, seed, code, group, filterPos, events: [], overflow: false,
            /** 並びの印（シャッフルのあとの譜面から作る。再生のときに、同じ並びになったかを確かめる） */
            sig: chartSignature(),
            /** 途中で終えたプレイか（リザルトで決める） */
            aborted: false,
            /** リングノートのある譜面か（マウスの位置で取るノート。レーンのキーでは再現できない） */
            ring: (() => {
                try {
                    return (g_scoreObj.ringData?.length ?? 0) > 0;
                } catch {
                    return false;
                }
            })(),
            /** フリーズを押している間の、キーの上げ下げ [baseFrame, レーン, 1 = 押し直した / 0 = 離した] */
            holds: [],
            /** いまフリーズを押しているレーン → キーを押しているか */
            holding: new Map(),
            /** プレイ中の速度変更 [baseFrame, 速度×100]（変わったときだけ） */
            speeds: [],
            /** 最後に見た速度×100（速度変更の無い本体では null＝控えない） */
            lastSpeed: currentSpeed(),
        };
    };

    /**
     * ふつうのプレイがリザルトに出た: その回の記録を「直前のプレイ」にする
     * 控えられなかった回（オートプレイ・使う: OFF・判定が 1 つも無い）は、前の記録を消す
     * （「直前のプレイを再生」が、もっと前のプレイを再生しないように）
     */
    const finishRecording = () => {
        last = rec !== null && !rec.overflow && rec.events.length > 0 ? rec : null;
        rec = null;
        if (last !== null) {
            // Shift＋タイトルバックで途中のリザルトへ出たプレイ。
            // 終えた操作は控えていないので、再生すると最後まで見逃しで進んでしまう。
            // 本体は、そのとき（とライフ 0 で終わったとき）だけ g_finishFlg を下ろす。ライフ 0 で終わったプレイは再生できる。
            // 譜面の終わり（endFrame）のあとにノートがある作品は、判定していないノートが残っても、ふつうの終わり（g_finishFlg は上がったまま）
            //   - ライフ 0 で終わるのは、ノルマの無いゲージ（lifeBorder が 0）だけ。ノルマのあるゲージ（Border）はライフが 0 でも続くので、
            //     ライフ 0 のまま Shift＋タイトルバックで出たプレイは「途中で終えた」
            //   - 全部のノートを判定したあと（ノルマに届かないまま）Shift＋タイトルバックで後奏を飛ばしたプレイは、最後まで再生できる
            try {
                if (typeof g_finishFlg === `boolean`) {
                    const lifeOut = Number(g_workObj.lifeVal) <= 0 && !(Number(g_workObj.lifeBorder) > 0);
                    const allJudged = typeof g_currentArrows !== `undefined` && typeof g_fullArrows !== `undefined`
                        && g_currentArrows === g_fullArrows;
                    last.aborted = g_finishFlg === false && !lifeOut && !allJudged;
                } else {
                    last.aborted = typeof g_currentArrows !== `undefined` && typeof g_fullArrows !== `undefined`
                        && g_currentArrows !== g_fullArrows && Number(g_workObj.lifeVal) > 0;
                }
            } catch {
                last.aborted = false;
            }
        }
    };

    /** その記録を再生できない理由（できるなら null） */
    const blockReasonOf = _rec => {
        if (_rec === null) {
            return tx(T.none);
        }
        if (_rec.ring === true) {
            return tx(T.ring);
        }
        if (_rec.aborted === true) {
            return tx(T.aborted);
        }
        if (_rec.events.some(e => PRESS_KINDS.includes(e[0]) && e[2] < 0)) {
            return tx(T.noLane);
        }
        const shuffle = String(_rec.options.shuffle ?? `OFF`);
        if (![`OFF`, `Mirror`, `X-Mirror`, `Asym-Mirror`].includes(shuffle) && !(Number.isInteger(_rec.seed) && Array.isArray(_rec.group))) {
            return tx(T.noSeed);
        }
        return null;
    };

    /* ============================================================
     * 再生を始める・やめる
     * ============================================================ */

    const removeStub = () => {
        if (stub !== null) {
            try {
                if (window.g_replayObj === stub) {
                    delete window.g_replayObj;
                }
            } catch {
                // 消せなくても、active を下ろしておく
            }
            stub.active = false;
            stub = null;
        }
    };

    /** 再生の間だけ変えた設定を戻す */
    const restoreState = () => {
        if (savedState !== null) {
            try {
                Object.keys(savedState).forEach(key => {
                    g_stateObj[key] = savedState[key];
                });
            } catch {
                // 何もしない
            }
            savedState = null;
        }
        if (savedExtra !== null) {
            try {
                if (savedExtra.autoRetryNum !== undefined) {
                    g_settings.autoRetryNum = savedExtra.autoRetryNum;
                }
                if (savedExtra.filterPos !== undefined) {
                    g_hidSudObj.filterPos = savedExtra.filterPos;
                }
            } catch {
                // 何もしない
            }
            savedExtra = null;
        }
        restoreGroup();
    };
    const restoreGroup = () => {
        if (savedGroup !== null) {
            try {
                g_keyObj[savedGroup.key] = savedGroup.value;
            } catch {
                // 何もしない
            }
            savedGroup = null;
        }
    };

    const blockers = [];
    const removeBlockers = () => {
        blockers.splice(0).forEach(([type, fn]) => window.removeEventListener(type, fn, true));
        document.getElementById(MARK_ID)?.remove();
        document.getElementById(STOP_ID)?.remove();
    };

    /** 再生をやめて、ふつうのプレイに戻す（リザルト・タイトル・設定画面に出たとき） */
    const endReplay = () => {
        const mode = rp.mode;
        const wasPending = rp.pending;
        rp.pending = false;
        rp.active = false;
        rp.armed = false;
        rp.mode = null;
        rp.schedule = null;
        rp.state = null;
        rp.installed = false;
        rp.started = false;
        rp.finished = false;
        rp.speedAt = null;
        rp.engineKeyDown = null;
        removeBlockers();
        if (wasPending && mode === `ext`) {
            try {
                window.g_replayObj?.clearLive?.();
            } catch (e) {
                console.warn(`[instant-replay] リプレイ再生を戻せませんでした`, e);
            }
        }
        restoreState();
        restoreKeyLoad();
        removeStub();
    };

    /**
     * ダンおに＋ のリプレイ再生に渡す判定の並び
     * 向こうは、途中で離したフリーズを「イクナイのフレーム − frzAttempt − 1」で離す（離したフレームの記録を持たないため）。
     * こちらは離したフレームを控えているので、そのフレームで離すことになるように、イクナイのフレームを書き換えて渡す
     * （向こうがイクナイのフレームを使うのは、離すフレームを決める所だけ）
     */
    const eventsForExt = _rec => {
        const attempt = Number.isInteger(g_headerObj?.frzAttempt) ? g_headerObj.frzAttempt : 5;
        const events = _rec.events.map(e => [...e]);
        const hitAt = new Map();   // レーン → 押し始めたフレーム
        events.forEach(e => {
            const [kind, frame, lane] = e;
            if (lane < 0) {
                return;
            }
            if (kind === KIND.frzHit) {
                hitAt.set(lane, frame);
            } else if (kind === KIND.kita) {
                hitAt.delete(lane);
            } else if (kind === KIND.iknai && hitAt.has(lane)) {
                // 押し始めからイクナイまでの間の、最後の上げ下げが「離した」なら、そのフレームで離させる
                const from = hitAt.get(lane);
                const moves = _rec.holds.filter(h => h[1] === lane && h[0] >= from && h[0] <= frame);
                const lastMove = moves[moves.length - 1];
                if (lastMove !== undefined && lastMove[2] === 0) {
                    // 本体は、離していたフレームの数を、押し直しても 0 に戻さずに足していく。向こうは 1 回だけ離すので、
                    // 前に離していたぶんだけ早く離させて、同じフレームで失敗にする
                    let before = 0;
                    for (let i = 0; i + 1 < moves.length; i++) {
                        if (moves[i][2] === 0 && moves[i + 1][2] === 1) {
                            before += moves[i + 1][0] - moves[i][0];
                        }
                    }
                    e[1] = lastMove[0] - before + attempt + 1;
                }
                hitAt.delete(lane);
            }
        });
        return events;
    };

    /** ボタンの文字を、見える文字だけにする（本体は文字を innerHTML で描くので、作品が HTML で飾っていることがある） */
    const plainLabel = _html => {
        const text = new DOMParser().parseFromString(String(_html), `text/html`).body.textContent ?? ``;
        return text.replace(/\s+/g, ` `).trim();
    };

    const startReplay = () => {
        try {
            if (typeof g_currentPage !== `undefined` && g_currentPage !== `result`) {
                info(tx(T.notResult));
                return false;
            }
            const retry = document.getElementById(`btnRetry`);
            if (retry === null) {
                info(tx(T.notResult));
                return false;
            }
            // サイトのランキングの js が、リザルトの送信の間 Retry を止めている・送信に失敗して Retry を「送り直す」に差し替えている間は、
            // 押さない（止まっている間は何も起きず、差し替えの間は、再生ではなく送り直しが走る）
            let retryBusy = false;
            try {
                retryBusy = (typeof g_btnDeleteFlg === `object` && g_btnDeleteFlg !== null && g_btnDeleteFlg.btnRetry === true)
                    || (typeof g_lblNameObj.b_retry === `string`
                        && !(retry.textContent ?? ``).replace(/\s+/g, ` `).includes(plainLabel(g_lblNameObj.b_retry)));
            } catch {
                retryBusy = false;
            }
            if (retryBusy) {
                info(tx(T.retryBusy));
                return false;
            }
            if (rp.finished) {
                endReplay();
            }
            if (rp.pending || foreignReplayBusy()) {
                info(tx(T.busy));
                return false;
            }
            const reason = blockReasonOf(last);
            if (reason !== null) {
                info(reason);
                return false;
            }
            const ext = window.g_replayObj;
            if (ext !== undefined && ext !== null && typeof ext.setLive === `function` && typeof ext.clearLive === `function`) {
                // ダンおに＋ のリプレイ再生に渡す
                const options = { ...last.options };
                if (Number.isInteger(last.keyPtn)) {
                    options.keyPtn = last.keyPtn;
                    options.keyPtnBase = last.keyPtnBase;
                }
                const playData = { scoreId: last.scoreId, key: last.key, options, events: eventsForExt(last) };
                if (Number.isInteger(last.seed) && Array.isArray(last.group)) {
                    playData.seed = last.seed;
                    playData.shuffleGroup = [...last.group];
                }
                // 速度変更（ランキングの記録の play_data.speeds と同じ形。受け取らない版のリプレイ再生では、速度は最初のまま）
                if (last.speeds.length > 0) {
                    playData.speeds = last.speeds.map(s => [...s]);
                }
                ext.setLive(playData, tx(T.label));
                rp.mode = `ext`;
            } else if (ext !== undefined && ext !== null) {
                // setLive の無い古いリプレイ再生があるページ。「再生中」と伝える方法が無いので、始めない
                info(tx(T.oldReplay));
                return false;
            } else {
                stub = { active: true, playData: null, instantReplay: true };
                window.g_replayObj = stub;
                rp.mode = `own`;
            }
            keepKeyLoad();
            rp.pending = true;
            rp.armed = false;
            rp.reason = null;
            rp.started = false;
            const ticket = ++rp.ticket;
            retry.click();
            // 作品のカスタムjs が Retry の動きを止めていると、リザルトのまま読み込みが始まらない。
            // そのままにすると「再生中」が残り、次の再生もふつうのプレイの記録もできなくなるので、やめる
            setTimeout(() => {
                let onResult = false;
                try {
                    onResult = typeof g_currentPage !== `undefined` && g_currentPage === `result`;
                } catch {
                    onResult = false;
                }
                if (rp.pending && rp.ticket === ticket && !rp.started && onResult) {
                    endReplay();
                    info(tx(T.noStart));
                }
            }, 1500);
            return true;
        } catch (e) {
            console.error(`[instant-replay] 再生を始められませんでした`, e);
            endReplay();
            return false;
        }
    };

    // 土台に、再生のときのシードを渡す（ほかの使う側より先に聞かれるよう、前に入れる）
    seedCore.users.unshift({
        // 再生がリザルトまで済んでいたら、次の読み込みのいちばん始めに片付ける
        // （ほかの js の preloading が「再生中」の合図を見るより前に。次の読み込みは、ふつうのプレイ）
        before: () => {
            if (rp.finished) {
                endReplay();
            }
        },
        wants: () => def.values.enabled === true,
        seed: () => (rp.pending && rp.mode === `own` && last !== null && Number.isInteger(last.seed)
            ? { seed: last.seed, code: last.code } : null),
    });

    /* ============================================================
     * 読み込みの前後（この js が再生するとき）
     * ============================================================ */

    pushHook(`preloading`, () => {
        rp.armed = false;
        if (rp.finished) {
            endReplay();
        }
        if (!rp.pending) {
            // ふつうのプレイ。前の再生で変えた設定が残っていれば戻す
            restoreState();
            removeStub();
            return;
        }
        rp.started = true;
        if (rp.mode !== `own`) {
            return;
        }
        if (last === null || g_stateObj.scoreId !== last.scoreId || g_keyObj.currentKey !== last.key || g_keyObj.currentPtn !== last.keyPtn) {
            rp.reason = tx(T.changed);
            return;
        }
        // 記録のときの設定へ合わせる（この本体がそのプレイで使った値なので、そのまま入れる）
        if (savedState === null) {
            savedState = { dataSaveFlg: g_stateObj.dataSaveFlg, autoRetry: g_stateObj.autoRetry };
            ENFORCED_KEYS.forEach(key => {
                if (key in last.options) {
                    savedState[key] = g_stateObj[key];
                }
            });
        }
        ENFORCED_KEYS.forEach(key => {
            if (key in last.options && typeof g_stateObj[key] === typeof last.options[key]) {
                g_stateObj[key] = last.options[key];
            }
        });
        // ハイスコアを書き換えない・途中でやり直さない
        g_stateObj.dataSaveFlg = false;
        g_stateObj.autoRetry = `OFF`;
        if (savedExtra === null) {
            savedExtra = {};
        }
        try {
            // 本体の自動リトライは、設定の番号（g_settings.autoRetryNum）を見る。0 = OFF
            if (typeof g_settings !== `undefined` && Number.isInteger(g_settings.autoRetryNum)) {
                if (savedExtra.autoRetryNum === undefined) {
                    savedExtra.autoRetryNum = g_settings.autoRetryNum;
                }
                g_settings.autoRetryNum = 0;
            }
            // レーンカバーは、プレイを始めたときの位置から（本体は、いまの位置＝前のプレイの終わりの位置で始める）
            // （last.filterPos は、記録の途中で動かした最後の位置。始めたときの位置は options.filterPos）
            if (Number.isInteger(last.options.filterPos) && typeof g_hidSudObj !== `undefined`) {
                if (savedExtra.filterPos === undefined) {
                    savedExtra.filterPos = g_hidSudObj.filterPos;
                }
                g_hidSudObj.filterPos = Math.min(Math.max(last.options.filterPos, 0), 100);
            }
        } catch {
            // その設定の無い本体
        }
        // シャッフルグループ（並びはグループでも変わる。シャッフルが済んだら戻す）
        if (Array.isArray(last.group)) {
            const key = `shuffle${g_keyObj.currentKey}_${g_keyObj.currentPtn}`;
            if (savedGroup === null) {
                savedGroup = { key, value: Array.isArray(g_keyObj[key]) ? [...g_keyObj[key]] : g_keyObj[key] };
            }
            g_keyObj[key] = [...last.group];
        }
        rp.armed = true;
    });

    pushHook(`loading`, restoreGroup);

    /* ============================================================
     * 再生（この js が再生するとき。ダンおに＋ の danoni_replay.js と同じやり方）
     * ============================================================ */

    /**
     * 記録から、「押す・押し続ける・離す」のフレームの表を作る
     *
     * 本体は、1 回の押下で 1 つのノートを判定する（judgeArrow）。記録の 1 件を 1 回の押下に戻す:
     *   矢印の判定（イイ〜ショボーン）・空押し … 1 回押す
     *   フリーズの押し始め … 始点の判定を出す作品（frzStartjdgUse）では、同じ押下の矢印の判定が先に記録されているので、
     *                          押すのはそちら。押し始めの記録は「押し続ける」の印だけ。出さない作品では、ここで押す
     * 同じレーンを 1 フレームのうちに 2 回押した記録（1 レーンに割り当てた 2 つのキー・2 本の指）は、2 回押す。
     * 押す順は、記録の順。
     */
    const buildSchedule = (_events, _holds) => {
        const acts = new Map();      // フレーム → [{ j, press, hold }]
        const ends = new Map();      // フリーズの判定が出た次のフレーム（押し続けていたキーを離す）
        const ups = new Map();       // 押している途中で離したフレーム（控えたもの）
        const reholds = new Map();
        const filters = new Map();
        let startJudged = false;
        try {
            startJudged = Boolean(g_headerObj.frzStartjdgUse);
        } catch {
            startJudged = false;
        }
        const add = (_map, _frame, _j) => {
            if (!_map.has(_frame)) {
                _map.set(_frame, new Set());
            }
            _map.get(_frame).add(_j);
        };
        const act = (_frame, _a) => {
            if (!acts.has(_frame)) {
                acts.set(_frame, []);
            }
            acts.get(_frame).push(_a);
        };
        [..._events].sort((a, b) => a[1] - b[1]).forEach(([kind, frame, lane, dif]) => {
            if (kind === KIND.filterPos) {
                filters.set(frame, Math.min(Math.max(dif, 0), 100));
                return;
            }
            if (lane < 0) {
                return;
            }
            if (kind <= KIND.tapMax || kind === KIND.excessive) {
                act(frame, { j: lane, press: true, hold: false, paired: false });
            } else if (kind === KIND.frzHit) {
                // 始点の判定を出す作品では、同じフレーム・同じレーンの押下の記録（まだ相手の決まっていないもの）が、この押し始めの押下。
                // 見つからなければ、ここで押す
                const mate = startJudged
                    ? (acts.get(frame) ?? []).find(a => a.j === lane && a.press && !a.hold && !a.paired) : undefined;
                if (mate !== undefined) {
                    mate.paired = true;
                }
                act(frame, { j: lane, press: mate === undefined, hold: true, paired: true });
            } else if (kind === KIND.kita || kind === KIND.iknai) {
                // フリーズの判定が出たら、次のフレームで離す（途中で離したフレームは、下の控えから）
                add(ends, frame + 1, lane);
            }
            // 見逃し（uwan）は、押さないでおけば本体が出す
        });
        // フリーズを押している間に、キーを離した・押し直したフレーム
        _holds.forEach(([frame, lane, down]) => add(down === 1 ? reholds : ups, frame, lane));
        return { acts, ends, ups, reholds, filters };
    };

    /**
     * 再生で、そのレーンを押したことにするのに使うキー
     * ほかのレーンにも割り当ててあるキーを使うと、そちらを押し続けている間、離したはずのこのレーンも押されていることになる。
     * このレーンだけのキーがあればそれを、無ければ 1 つ目を使う（どれも共有なら、元のプレイでも一緒に押されている）
     */
    const laneCodes = { from: null, codes: [] };
    const codeOf = _j => {
        const lanes = g_workObj.keyCtrlN;
        if (!Array.isArray(lanes)) {
            return undefined;
        }
        if (laneCodes.from !== lanes) {
            laneCodes.from = lanes;
            laneCodes.codes = lanes.map((keys, j) => (Array.isArray(keys)
                ? keys.find(key => key !== undefined && lanes.every((other, i) => i === j || !Array.isArray(other) || !other.includes(key))) ?? keys[0]
                : undefined));
        }
        return laneCodes.codes[_j];
    };

    /**
     * レーンのキーを押した・離したことにする
     * 本体は、フレームの頭で押下状態を g_workObj.keyHitFlg に読んでから、このフックを呼び、そのあとでフリーズを
     * 離したかを keyHitFlg で決める。本物のキーはフレームの間に届くので、その変化は次のフレームの頭で読まれている。
     * フックの中で変えるこちらは、keyHitFlg も一緒に合わせる（合わせないと、変化が 1 フレーム遅れて見える）
     */
    const setLane = (_j, _down) => {
        const code = codeOf(_j);
        if (code === undefined) {
            return false;
        }
        g_inputKeyBuffer[code] = _down;
        const flg = g_workObj.keyHitFlg?.[_j];
        if (Array.isArray(flg)) {
            (g_workObj.keyCtrlN[_j] ?? []).forEach((key, m) => {
                flg[m] = g_inputKeyBuffer[key] === true;
            });
        }
        return true;
    };

    const pressLane = _j => {
        if (!setLane(_j, true)) {
            return;
        }
        if (!g_judgObj.lockFlgs[_j]) {
            g_judgObj.lockFlgs[_j] = true;
            judgeArrow(_j);
            g_judgObj.lockFlgs[_j] = false;
        }
    };

    const releaseLane = _j => {
        if (!setLane(_j, false)) {
            return;
        }
        try {
            if (g_workObj.keyCtrlN[_j].find(key => g_inputKeyBuffer[key]) === undefined) {
                document.getElementById(`stepDiv${_j}`).style.display = `none`;
            }
        } catch {
            // 見た目だけなので、無ければそのまま
        }
    };

    /** 押し続けているレーンを押し直す（本体は、一時停止で押しているキーを全部「離した」ことにするため） */
    const keepHeld = () => {
        rp.state.held.forEach(_j => {
            const code = codeOf(_j);
            // 同じキーを割り当てたレーンが 2 つ押されていると、1 つ目を押し直した時点でキーは「押している」に戻る。
            // 2 つ目の押下状態（keyHitFlg）も合わせるため、レーンごとの控えも見る
            const flg = g_workObj.keyHitFlg?.[_j];
            const released = Array.isArray(flg) && !flg.includes(true);
            if (code !== undefined && (g_inputKeyBuffer[code] !== true || released)) {
                setLane(_j, true);
            }
        });
    };

    /**
     * 押下の状態（本体がフリーズを離したかを見る keyHitFlg）を、再生の予定どおりにそろえる（フレームごと）
     * 本体はフレームの頭で、キーの状態から全部のレーンの分を読み直す。キーが全部同じレーンどうしだと（タッチで遊べば
     * 別々に離せる）、片方を押し続けている間、離したはずのもう片方も押していることになるため、レーンごとに決め直す
     */
    const syncHitFlags = _frame => {
        const tapped = rp.state.tapRelease.get(_frame + 1);
        g_workObj.keyHitFlg?.forEach((flg, j) => {
            if (Array.isArray(flg)) {
                flg.fill(rp.state.held.has(j) || tapped?.has(j) === true);
            }
        });
    };

    const feedFrame = _frame => {
        const { acts, ends, ups, reholds, filters } = rp.schedule;
        const state = rp.state;

        // 0. レーンカバーの位置
        const filterPos = filters.get(_frame);
        try {
            if (filterPos !== undefined && g_appearanceRanges.includes(g_stateObj.appearance)) {
                changeAppearanceFilter(filterPos);
            }
        } catch {
            // レーンカバーの無い本体
        }
        // 1. 前のフレームに押した矢印を離す（押し続けているレーンは離さない）
        state.tapRelease.get(_frame)?.forEach(j => {
            if (!state.held.has(j)) {
                releaseLane(j);
            }
        });
        state.tapRelease.delete(_frame);
        // 1'. 判定の済んだフリーズのキーを離す。押すより前に済ませる
        //     （同じレーンの次のフリーズを、このフレームに押し始めた記録があっても、それを離さない）
        ends.get(_frame)?.forEach(j => {
            if (state.held.delete(j)) {
                releaseLane(j);
            }
        });
        // 2. 押す（記録の順。フリーズの押し始めは、押し続ける）
        const tapped = new Set();
        acts.get(_frame)?.forEach(a => {
            if (a.hold) {
                state.held.add(a.j);
            }
            if (a.press) {
                pressLane(a.j);
                tapped.add(a.j);
            } else {
                setLane(a.j, true);
            }
        });
        tapped.forEach(j => {
            if (state.held.has(j)) {
                return;
            }
            if (!state.tapRelease.has(_frame + 1)) {
                state.tapRelease.set(_frame + 1, new Set());
            }
            state.tapRelease.get(_frame + 1).add(j);
        });
        // 3. フリーズを離す（押していないレーンは、そのまま。押し始めと同じフレームに離した記録も、ここで離す）
        ups.get(_frame)?.forEach(j => {
            if (state.held.delete(j)) {
                releaseLane(j);
            }
        });
        // 4. 離したフリーズを、判定が出る前に押し直す
        reholds.get(_frame)?.forEach(j => {
            if (setLane(j, true)) {
                state.held.add(j);
            }
        });
    };

    /** 本体のプレイのタイマーを止める（本体 50.5 以降は g_timerHandler が持つ） */
    const clearEngineTimer = _id => {
        if (typeof g_timerHandler !== `undefined` && typeof g_timerHandler?.clearTimeout === `function`) {
            g_timerHandler.clearTimeout(_id);
        } else {
            clearTimeout(_id);
        }
    };

    /** 再生を途中でやめて、タイトルへ戻る */
    const stopToTitle = () => {
        try {
            g_audio.pause();
            clearEngineTimer(g_timeoutEvtId);
            titleInit();
        } catch (e) {
            console.warn(`[instant-replay] 止められませんでした`, e);
        }
    };

    /**
     * 速度変更の再現（記録のフレームで、本体のキーの処理に Home / End を渡して、記録の速度にそろえる）
     *
     * 本体の速度変更は、画面上の矢印・フリーズの残りの距離を新旧の倍率で換算し直す（判定のフレームは変わらない）。
     * その処理はプレイの中に閉じていて外から呼べないので、本体のキーの処理を通す。g_workObj.userSpeedRate を直接書くと
     * 換算が起きず、画面上の矢印の位置がずれる（見た目だけ）。
     * 記録は「そのフレームのフックで見えた速度」なので、ここも同じフレームのフック（矢印を動かす前）でそろえる。
     * Home / End がレーン・一時停止・リトライ・タイトルバックのキーと同じときは、押すと判定や画面の移動まで起きるので何もしない
     *
     * 本体の速度は、0.25 ずつ上げ下げし、下限（最初の速度）と上限（最初の速度の 2 倍）で止める。止めた所から動くと、
     * 刻みの並びがずれる（最初の速度 1.10 なら、上げていくと 1.35・1.60…2.10・上限の 2.20、上限から下げると 1.95・1.70…）。
     * 一時停止の間などに、1 つのフレームの間で上限・下限を回って変えた速度は、近づくだけではそろわない（飛び越える）。
     * そのときは、上限まで上げてから下げる → それでもそろわなければ、下限まで下げてから上げる
     */
    const applySpeed = _frame => {
        const target = rp.speedAt?.get(_frame);
        const handler = rp.engineKeyDown;
        if (target === undefined || typeof handler !== `function`) {
            return;
        }
        try {
            if (typeof g_workObj.userSpeedRate !== `number` || typeof g_keycons?.speedChangeKeys !== `object`) {
                return;
            }
            const codes = { 1: g_kCdN[g_keycons.speedChangeKeys.Up], [-1]: g_kCdN[g_keycons.speedChangeKeys.Down] };
            const reserved = [g_headerObj.keyPause, g_headerObj.keyRetry, g_headerObj.keyTitleBack].map(num => g_kCdN[num]);
            const usable = _code => typeof _code === `string` && _code !== `` && !reserved.includes(_code)
                && !(g_workObj.keyCtrlN ?? []).some(keys => Array.isArray(keys) && keys.includes(_code));
            if (!usable(codes[1]) || !usable(codes[-1])) {
                return;
            }
            let budget = SPEED_MAX_PRESS;
            /** 本体に 1 回押させる。速度が変わったか（変わらない＝上限・下限・押せる回数の終わり） */
            const press = _dir => {
                if (budget <= 0) {
                    return false;
                }
                budget--;
                const code = codes[_dir];
                const before = g_workObj.userSpeedRate;
                try {
                    // 本体のキーの処理は async（速度変更は最初の await より前に同期で済む）。失敗を拾って外に出さない
                    const ret = handler.call(document, new KeyboardEvent(`keydown`, { code, key: code }));
                    ret?.catch?.(() => { });
                } finally {
                    // 離した扱い（再生中は、本体のキーを離す処理を外している）
                    g_inputKeyBuffer[code] = false;
                }
                return g_workObj.userSpeedRate !== before;
            };
            /** 記録の値へ近づける。そろったら true（変わらない・飛び越えた・値が読めないときは false） */
            const approach = () => {
                for (; ;) {
                    const now = currentSpeed();
                    if (now === null) {
                        return false;
                    }
                    if (now === target) {
                        return true;
                    }
                    const dir = target > now ? 1 : -1;
                    if (!press(dir)) {
                        return false;
                    }
                    const after = currentSpeed();
                    if (after === null || (dir > 0 ? after > target : after < target)) {
                        return false;
                    }
                }
            };
            /** 上限（1）・下限（-1）まで動かす */
            const toEnd = _dir => {
                while (press(_dir)) {
                    // 変わらなくなるまで
                }
            };
            if (approach()) {
                return;
            }
            toEnd(1);
            if (approach()) {
                return;
            }
            toEnd(-1);
            approach();
        } catch (e) {
            console.warn(`[instant-replay] 速度をそろえられませんでした`, e);
        }
    };

    /** 再生中のキー操作: 本体の判定には渡さず、一時停止・リトライ・タイトルバックだけを通す */
    const installKeyHandlers = () => {
        // 本体のキーの処理を控える（速度変更の再現で、本体の速度変更を本体のキーの処理から起こすため）
        rp.engineKeyDown = typeof document.onkeydown === `function` ? document.onkeydown : null;
        document.onkeydown = evt => {
            evt.preventDefault();
            let setCode;
            try {
                setCode = transCode(evt);
            } catch {
                setCode = undefined;
            }
            if (typeof setCode !== `string`) {
                try {
                    setCode = transCode(evt.code);
                } catch {
                    setCode = evt.code;
                }
            }
            const block = () => {
                try {
                    return blockCode(setCode);
                } catch {
                    return false;
                }
            };
            if (evt.repeat) {
                return block();
            }
            try {
                if (setCode === g_kCdN[g_headerObj.keyPause] && typeof g_timelineHooks !== `undefined`) {
                    const paused = document.getElementById(`divRoot`)?.classList.contains(`gamePaused`) === true;
                    paused ? g_timelineHooks.resume(true) : g_timelineHooks.pause(true);
                } else if (setCode === g_kCdN[g_headerObj.keyRetry]) {
                    // Mac・iPad のキーボードは、本体が「Shift＋リトライのキー」をタイトルバックにしている
                    if (evt.shiftKey && typeof g_isMac !== `undefined` && g_isMac) {
                        stopToTitle();
                    } else if (typeof executeRetry === `function`) {
                        executeRetry(`Retry`);
                    } else {
                        // Ver 50 より前の本体には executeRetry が無い。本体のキーの処理と同じことをする
                        g_audio.pause();
                        clearTimeout(g_timeoutEvtId);
                        clearWindow();
                        musicAfterLoaded();
                    }
                } else if (setCode === g_kCdN[g_headerObj.keyTitleBack]) {
                    stopToTitle();
                }
            } catch (e) {
                console.warn(`[instant-replay] キーの処理で例外`, e);
            }
            return block();
        };
        document.onkeyup = () => { };
    };

    /** 再生中のタップ・クリックを、本体の判定に渡さない（「停止」のボタンだけ通す） */
    const installBlockers = () => {
        removeBlockers();
        const stopEvent = evt => {
            const target = evt.target;
            if (!(target instanceof Element) || target.closest(`#${STOP_ID}`) !== null) {
                return;
            }
            if (document.getElementById(`divRoot`)?.contains(target)) {
                evt.stopImmediatePropagation();
            }
        };
        [`pointerdown`, `pointerup`, `pointermove`, `pointercancel`, `touchstart`, `touchend`, `touchmove`, `mousedown`, `mouseup`].forEach(type => {
            window.addEventListener(type, stopEvent, true);
            blockers.push([type, stopEvent]);
        });
    };

    /**
     * 再生中の印と「停止」のボタン
     * @param {boolean} [_withMark] 印も出すか（ダンおに＋ に再生を任せたときは、印は向こうが出すので、ボタンだけ）
     */
    const drawMark = (_withMark = true) => {
        const root = document.getElementById(`divRoot`);
        if (root === null || def.values.mark !== true) {
            return;
        }
        if (!_withMark) {
            if (document.getElementById(STOP_ID) === null) {
                const only = document.createElement(`button`);
                only.id = STOP_ID;
                only.type = `button`;
                only.textContent = tx(T.stop);
                Object.assign(only.style, {
                    position: `absolute`, left: `50%`, top: `3px`, marginLeft: `6px`, fontSize: `12px`, lineHeight: `16px`, padding: `1px 8px`, whiteSpace: `nowrap`,
                    color: `#ffcc66`, background: `rgba(0, 0, 0, 0.5)`, border: `1px solid #ffcc66`, borderRadius: `10px`, cursor: `pointer`,
                });
                only.addEventListener(`click`, stopToTitle);
                root.append(only);
            }
            return;
        }
        // 左上は、本体のフレーム数とゲージの名前がある。上の中央に置く
        const mark = document.createElement(`div`);
        mark.id = MARK_ID;
        mark.textContent = tx(T.mark);
        Object.assign(mark.style, {
            position: `absolute`, right: `50%`, top: `3px`, marginRight: `6px`, fontSize: `14px`, lineHeight: `18px`,
            color: `#ffcc66`, pointerEvents: `none`, whiteSpace: `nowrap`,
        });
        const stop = document.createElement(`button`);
        stop.id = STOP_ID;
        stop.type = `button`;
        stop.textContent = tx(T.stop);
        Object.assign(stop.style, {
            position: `absolute`, left: `50%`, top: `3px`, marginLeft: `6px`, fontSize: `12px`, lineHeight: `16px`, padding: `1px 8px`, whiteSpace: `nowrap`,
            color: `#ffcc66`, background: `rgba(0, 0, 0, 0.5)`, border: `1px solid #ffcc66`, borderRadius: `10px`, cursor: `pointer`,
        });
        stop.addEventListener(`click`, stopToTitle);
        root.append(mark, stop);
    };

    /* ============================================================
     * プレイの画面
     * ============================================================ */

    pushHook(`main`, () => {
        rp.active = false;
        rp.installed = false;
        rp.extGuard = false;
        rp.schedule = null;
        rp.state = null;
        rp.speedAt = null;
        rp.engineKeyDown = null;
        removeBlockers();

        if (!rp.pending) {
            startRecording();
            return;
        }
        rec = null;
        // 並びがプレイのときと同じかを確かめる（シードで並べ直せなかった・譜面が変わった、を再生の前に止める）
        if (last !== null && last.sig !== null && chartSignature() !== last.sig) {
            rp.reason = tx(T.noArrange);
            rp.armed = false;
            info(rp.reason);
            setTimeout(() => {
                if (rp.pending) {
                    stopToTitle();
                }
            }, 0);
            return;
        }
        if (rp.mode !== `own`) {
            return;
        }
        if (!rp.armed) {
            // 確かめに通らなかった。ふつうのプレイとして続ける（記録はしない・この回は残さない）
            info(rp.reason ?? tx(T.changed));
            return;
        }
        rp.schedule = buildSchedule(last.events, last.holds);
        rp.speedAt = last.speeds.length > 0 ? new Map(last.speeds) : null;
        rp.state = { held: new Set(), tapRelease: new Map(), lastFrame: null };
        rp.active = true;
        if (stub !== null) {
            stub.active = true;
        }
        installBlockers();
        drawMark();
    });

    pushHook(`mainEnterFrame`, () => {
        if (rp.pending && rp.mode === `ext` && !rp.installed) {
            // ダンおに＋ のリプレイ再生が出す印（「印を出す」が OFF のときは消す）
            rp.installed = true;
            if (def.values.mark !== true) {
                document.getElementById(`lblReplayMark`)?.remove();
            }
            return;
        }
        if (rp.pending && rp.mode === `ext`) {
            // ダンおに＋ に再生を任せている間も、タップを本体の判定に渡さない（向こうはキーだけを差し替える）。
            // 向こうが再生している間だけ止める（再生に入らなかった・途中でやめたときは、ふつうのプレイなので止めない）
            let extOn = false;
            try {
                extOn = window.g_replayObj?.active === true;
            } catch {
                extOn = false;
            }
            if (extOn && !rp.extGuard) {
                installBlockers();
                drawMark(false);
                rp.extGuard = true;
            } else if (!extOn && rp.extGuard) {
                removeBlockers();
                rp.extGuard = false;
            }
        }
        if (!rp.active) {
            sampleHolds();
            sampleSpeed();
            return;
        }
        // 本体がプレイ画面のキー操作を決めたあと（最初のフレーム）で差し替える
        if (!rp.installed) {
            installKeyHandlers();
            rp.installed = true;
        }
        keepHeld();
        const frame = g_scoreObj.baseFrame;
        if (frame === rp.state.lastFrame) {
            syncHitFlags(frame);
            return;
        }
        rp.state.lastFrame = frame;
        applySpeed(frame);
        feedFrame(frame);
        syncHitFlags(frame);
    });

    pushHook(`result`, () => {
        if (!rp.pending) {
            finishRecording();
            return;
        }
        // 再生が終わった（途中でリザルトに出たときも）
        const mode = rp.mode;
        const played = rp.active || mode === `ext`;
        rp.active = false;
        removeBlockers();
        if (mode === `own` && played && def.values.mark === true) {
            const root = document.getElementById(`divRoot`);
            if (root !== null) {
                document.getElementById(RESULT_ID)?.remove();
                const lbl = document.createElement(`div`);
                lbl.id = RESULT_ID;
                lbl.textContent = tx(T.result);
                Object.assign(lbl.style, {
                    position: `absolute`, left: `0px`, top: `0px`, width: `100%`, textAlign: `center`,
                    fontSize: `14px`, lineHeight: `18px`, color: `#ffcc66`, pointerEvents: `none`,
                });
                root.appendChild(lbl);
            }
        }
        // 本体は、このフックのあとでハイスコアを保存する。ランキングの記録は、送るかどうかを、リザルトのフックの中で仕掛けた
        // タイマー（0 ミリ秒）の中で決める（作品のカスタムjs がスコアを書き換えるのを待つため）。こちらのフックが先に並ぶこともあるので、
        // 「再生中」の合図をここや同じ段のタイマーで消すと、再生がふつうのプレイとして送られてしまう。
        // そこで、合図と設定を戻すのは、タイマーの中で仕掛け直したタイマー（＝リザルトのフックで仕掛けられたどのタイマーよりも後）にする。
        // それより前に次の読み込み・タイトル・設定画面に進んだら、そこで戻す（土台の before・それぞれのフック）
        rp.finished = true;
        const ticket = rp.ticket;
        setTimeout(() => {
            if (mode === `ext` && def.values.mark !== true) {
                document.getElementById(`lblReplayResult`)?.remove();
            }
            setTimeout(() => {
                if (rp.finished && rp.ticket === ticket) {
                    endReplay();
                }
            }, 250);
        }, 0);
    });

    // タイトル・設定画面に出たら、再生をやめる
    [`title`, `option`].forEach(name => pushHook(name, () => {
        if (rp.pending || rp.active || savedState !== null || stub !== null) {
            endReplay();
        }
        rec = null;
    }));

    /** ランチャーの無いページ・調べもの用 */
    window.g_instantReplayObj = {
        play: () => startReplay(),
        get last() {
            return last;
        },
        get state() {
            return { pending: rp.pending, mode: rp.mode, active: rp.active, armed: rp.armed };
        },
    };
})();
