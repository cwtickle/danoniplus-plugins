'use strict';
/**
 * Dancing☆Onigiri カスタムjs - タップのマーカー (tap-marker) v1.0.0
 *
 * タッチで遊んでいるとき、指が触れている所に印（マーカー）を出す。
 * 指を置いている間は付いて動き、離すと薄れて消える。画面の録画に、どこをたたいたかが残る。
 *
 *   - 本体 Ver 53 のタッチ入力でも、「タップでプレイ」（tap.js）で遊ぶ古い本体でも出る。
 *   - 入力のじゃまはしない: 指の位置を見るだけ（window の capture で聞く・passive）。イベントは止めない。印は pointer-events: none。
 *   - 印は、ページのいちばん手前の層（position: fixed）に置く。本体の部品は動かさない・作り替えない。
 *   - 出すのは「指が触れた画面上の位置」だけ。レーンやキーの入力とは結び付けない
 *     （一時停止中のボタンのタップにも出る。キーボードの入力・オートプレイ・リプレイの再生の入力には出ない）。
 *
 * ■ ランチャー（_launcher）が無いとき
 *   下の values のまま（使う: ON・プレイ中だけ・光の輪つきの丸）。
 *   作品の作者は、ランチャーがあるページでは、g_danoniPluginPreset['tap-marker'] で値を決めたり固定したりできる（指定を読むのはランチャー）。
 *
 * 【使い方】
 *   作品に入れる: |customjs=danoni_tap_marker.js|
 *   遊ぶ人が足す: ダンおに＋（拡張機能）の設定の「ユーザー追加のカスタムJS」に、このファイルを追加する。
 */
(() => {

    const ROOT_ID = `danoniTapMarkerRoot`;
    const DEFAULT_COLOR = `#4aa8ffcc`;
    /** 同時に出す印の上限（指の数。念のため） */
    const MAX_MARKERS = 20;

    // ---- ランチャーの規格: 宣言と登録 ----
    const def = {
        id: `tap-marker`,
        name: { ja: `タップのマーカー`, en: `Tap marker` },
        version: `1.0.0`,
        description: {
            ja: `タッチした位置に印を出します。`,
            en: `Shows a marker where you touch the screen.`,
        },
        settings: [
            { key: `enabled`, type: `toggle`, label: { ja: `使う`, en: `Enable` }, default: true },
            {
                key: `scope`, type: `select`, label: { ja: `表示する画面`, en: `Screens` }, default: `play`,
                options: [
                    { value: `play`, label: { ja: `プレイ中だけ`, en: `During play only` } },
                    { value: `all`, label: { ja: `すべての画面`, en: `All screens` } },
                ],
            },
            {
                key: `shape`, type: `select`, label: { ja: `形`, en: `Shape` }, default: `dot`,
                options: [
                    { value: `dot`, label: { ja: `丸（光の輪つき）`, en: `Dot with glow` } },
                    { value: `ring`, label: { ja: `輪`, en: `Ring` } },
                    { value: `disc`, label: { ja: `丸`, en: `Disc` } },
                ],
            },
            { key: `color`, type: `color`, alpha: true, label: { ja: `色`, en: `Color` }, default: DEFAULT_COLOR },
            { key: `size`, type: `number`, label: { ja: `大きさ`, en: `Size` }, min: 30, max: 200, step: 10, default: 80, unit: `px` },
            {
                key: `fade`, type: `number`, label: { ja: `消えるまで`, en: `Fade-out time` }, min: 0, max: 1000, step: 50, default: 250, unit: `ms`,
                note: { ja: `指を離してから消えるまでの時間`, en: `Time to fade out after the finger is lifted` },
            },
            {
                key: `mouse`, type: `toggle`, label: { ja: `マウスでも表示`, en: `Show for mouse too` }, default: false,
                note: { ja: `マウスのボタンを押している間も印を出す`, en: `Also show the marker while a mouse button is held` },
            },
        ],
        values: { enabled: true, scope: `play`, shape: `dot`, color: DEFAULT_COLOR, size: 80, fade: 250, mouse: false },
    };
    const list = (window.g_danoniPlugins ??= []);
    if (list.some(p => p.id === def.id)) {
        return;
    }
    list.push(def);

    /* ---------------- 値 ---------------- */

    /** #rrggbbaa を [r, g, b, a(0〜1)] に。形が違えば既定の色 */
    const rgbaOf = _v => {
        const s = typeof _v === `string` && /^#[0-9a-f]{8}$/i.test(_v) ? _v : DEFAULT_COLOR;
        return [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)).concat(parseInt(s.slice(7, 9), 16) / 255);
    };
    const css = ([r, g, b, a], _mul = 1) => `rgba(${r}, ${g}, ${b}, ${Math.min(Math.max(a * _mul, 0), 1).toFixed(3)})`;
    const num = (_v, _min, _max, _def) => (Number.isFinite(Number(_v)) ? Math.min(Math.max(Number(_v), _min), _max) : _def);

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

    const isActive = () => def.values.enabled === true && (def.values.scope === `all` || isPlaying());

    /* ---------------- 印を置く層 ---------------- */

    /** 印を置く層（ページのいちばん手前。全画面表示のときは、その要素の中） */
    const getRoot = () => {
        const parent = document.fullscreenElement ?? document.webkitFullscreenElement ?? document.documentElement;
        let root = document.getElementById(ROOT_ID);
        if (root === null) {
            root = document.createElement(`div`);
            root.id = ROOT_ID;
            root.setAttribute(`aria-hidden`, `true`);
            Object.assign(root.style, {
                position: `fixed`, left: `0px`, top: `0px`, width: `100%`, height: `100%`, margin: `0`, padding: `0`,
                overflow: `hidden`, pointerEvents: `none`, zIndex: `2147483647`, contain: `strict`,
            });
        }
        if (root.parentNode !== parent) {
            parent.appendChild(root);
        }
        return root;
    };

    /** 印を 1 つ作る */
    const makeMarker = () => {
        const v = def.values;
        const size = num(v.size, 30, 200, 80);
        const color = rgbaOf(v.color);
        const el = document.createElement(`div`);
        Object.assign(el.style, {
            position: `absolute`, left: `0px`, top: `0px`, width: `${size}px`, height: `${size}px`,
            marginLeft: `${-size / 2}px`, marginTop: `${-size / 2}px`, borderRadius: `50%`, boxSizing: `border-box`,
            pointerEvents: `none`, willChange: `transform, opacity`,
        });
        if (v.shape === `ring`) {
            const w = Math.max(Math.round(size * 0.08), 2);
            Object.assign(el.style, {
                border: `${w}px solid ${css(color)}`,
                boxShadow: `0 0 ${Math.round(size * 0.18)}px ${css(color, 0.7)}, inset 0 0 ${Math.round(size * 0.12)}px ${css(color, 0.5)}`,
            });
        } else if (v.shape === `disc`) {
            el.style.background = css(color);
        } else {
            // 光の輪: 外へ向かって薄くなる丸の中に、明るい芯を置く
            el.style.background = `radial-gradient(circle, ${css(color, 0.9)} 0%, ${css(color, 0.55)} 34%, ${css(color, 0.28)} 58%, ${css(color, 0)} 72%)`;
            const core = document.createElement(`div`);
            const c = size * 0.3;
            Object.assign(core.style, {
                position: `absolute`, left: `50%`, top: `50%`, width: `${c}px`, height: `${c}px`,
                marginLeft: `${-c / 2}px`, marginTop: `${-c / 2}px`, borderRadius: `50%`,
                background: `rgba(255, 255, 255, ${(color[3] > 0 ? Math.min(color[3] + 0.15, 1) : 0).toFixed(3)})`,
                boxShadow: `0 0 ${Math.round(size * 0.14)}px ${css(color)}`,
            });
            el.appendChild(core);
        }
        return el;
    };

    /* ---------------- 指を追う ---------------- */

    /** 指の番号 → { el: 印, type: 入力の種類（touch・pen・mouse） } */
    const markers = new Map();

    // 位置は left・top で決める（transform は、出る・消えるときの拡大に使う。
    // 位置を transform の translate で決めて scale を動かすと、移動の量まで拡大されて、印が左上から飛んでくる）
    const place = (_el, _x, _y) => {
        _el.style.left = `${_x}px`;
        _el.style.top = `${_y}px`;
    };

    /**
     * @param {string} _id 指の番号
     * @param {number} _x
     * @param {number} _y
     * @param {string} _type 入力の種類（touch・pen・mouse）
     * @param {boolean} _primary その種類の 1 本目か
     */
    const down = (_id, _x, _y, _type, _primary) => {
        if (!isActive()) {
            // 出さない画面に移ったあとは、残っている印も片付ける
            clearAll();
            return;
        }
        if (!Number.isFinite(_x) || !Number.isFinite(_y)) {
            return;
        }
        if (_primary) {
            // その種類の 1 本目なら、同じ種類のほかの指は置かれていないはず。
            // 「離した」合図が届かずに残った印があれば、ここで片付ける（残ると、上限まで溜まって新しい印が出なくなる）
            [...markers].forEach(([id, m]) => {
                if (m.type === _type) {
                    up(id, true);
                }
            });
        }
        up(_id, true);
        if (markers.size >= MAX_MARKERS) {
            return;
        }
        const el = makeMarker();
        place(el, _x, _y);
        getRoot().appendChild(el);
        markers.set(_id, { el, type: _type });
        try {
            el.animate([{ opacity: 0.35, transform: `scale(0.6)` }, { opacity: 1, transform: `scale(1)` }], { duration: 90, easing: `ease-out` });
        } catch {
            // アニメーションの無いブラウザでは、そのまま出す
        }
    };

    const move = (_id, _x, _y) => {
        const m = markers.get(_id);
        if (m !== undefined && Number.isFinite(_x) && Number.isFinite(_y)) {
            place(m.el, _x, _y);
        }
    };

    /** 指を離した: 薄れて消える（_now なら、その場で消す） */
    const up = (_id, _now = false) => {
        const m = markers.get(_id);
        if (m === undefined) {
            return;
        }
        const el = m.el;
        markers.delete(_id);
        const fade = _now ? 0 : num(def.values.fade, 0, 1000, 250);
        if (fade <= 0) {
            el.remove();
            return;
        }
        // 薄れている間の印も、まとめて片付けられるように控える
        fading.add(el);
        const drop = () => {
            fading.delete(el);
            el.remove();
        };
        let anim = null;
        try {
            anim = el.animate([{ opacity: 1, transform: `scale(1)` }, { opacity: 0, transform: `scale(1.25)` }], { duration: fade, easing: `ease-out`, fill: `forwards` });
        } catch {
            anim = null;
        }
        if (anim !== null) {
            anim.onfinish = drop;
            anim.oncancel = drop;
        }
        // アニメーションが動かなかったときも、必ず消す
        setTimeout(drop, fade + 200);
    };

    /** 薄れている途中の印 */
    const fading = new Set();
    const clearAll = () => {
        [...markers.keys()].forEach(id => up(id, true));
        [...fading].forEach(el => el.remove());
        fading.clear();
    };

    /* ---------------- 入力を聞く（見るだけ。止めない） ---------------- */

    const LISTEN = { capture: true, passive: true };
    /**
     * ペンが画面に触れているか。浮かせたままサイドボタンを押しても「押した」合図は来るし、押したまま浮かせると「離した」合図は来ない。
     * 触れている印は、ペン先（1）か消しゴム（32）のボタン。機種によってはサイドボタンの印だけになるので、筆圧も見る
     * （筆圧の無いペンは、浮かせていても、ボタンを押すとちょうど 0.5 と届く決まり。その値は数えない）
     */
    const penTouches = _ev => (_ev.buttons & (1 | 32)) !== 0 || (_ev.buttons !== 0 && _ev.pressure > 0 && _ev.pressure !== 0.5);
    const wantsPointer = _ev => _ev.pointerType === `touch` || (_ev.pointerType === `pen` && penTouches(_ev))
        || (_ev.pointerType === `mouse` && def.values.mouse === true && _ev.button === 0);

    // ポインターのイベントで追う（このファイルを読めるブラウザには、どれにもある）
    if (typeof window.PointerEvent === `function`) {
        window.addEventListener(`pointerdown`, ev => {
            if (wantsPointer(ev)) {
                down(`p${ev.pointerId}`, ev.clientX, ev.clientY, ev.pointerType, ev.isPrimary === true);
            }
        }, LISTEN);
        window.addEventListener(`pointermove`, ev => {
            const id = `p${ev.pointerId}`;
            if (markers.has(id) && !isActive()) {
                // 指を置いたまま、出さない画面に移った
                up(id, true);
                return;
            }
            // マウスは、全部のボタンを離すまで「離した」合図が来ない。左を離していたら、ここで消す
            if (ev.pointerType === `mouse` && (ev.buttons & 1) === 0) {
                up(id);
                return;
            }
            // 逆に、ほかのボタンを押したまま左を押したときは、「押した」合図が来ない（動いた合図で届く）
            if (ev.pointerType === `mouse` && def.values.mouse === true && !markers.has(id)) {
                down(id, ev.clientX, ev.clientY, ev.pointerType, ev.isPrimary === true);
                return;
            }
            if (ev.pointerType === `pen` && penTouches(ev) !== markers.has(id)) {
                // サイドボタンを押したまま、触れた・離れた（合図が来ないので、動いた合図で合わせる）
                if (markers.has(id)) {
                    up(id);
                } else {
                    down(id, ev.clientX, ev.clientY, ev.pointerType, ev.isPrimary === true);
                }
                return;
            }
            move(id, ev.clientX, ev.clientY);
        }, LISTEN);
        [`pointerup`, `pointercancel`].forEach(type =>
            window.addEventListener(type, ev => up(`p${ev.pointerId}`), LISTEN));
    } else {
        def.unsupported = { ja: `このブラウザでは使えません`, en: `Not supported in this browser` };
    }
    // 離した合図が来ないまま残らないように（タブを替えた・画面が切り替わった）
    window.addEventListener(`blur`, clearAll);
    document.addEventListener(`visibilitychange`, () => {
        if (document.hidden) {
            clearAll();
        }
    });
    // 指を置いたまま画面が変わったら、出さない画面には残さない（指を動かさなければ、動いた合図も来ない）
    if (typeof g_customJsObj === `object` && g_customJsObj !== null) {
        [`result`, `title`, `option`].forEach(name => {
            if (Array.isArray(g_customJsObj[name])) {
                g_customJsObj[name].push(() => {
                    if (!isActive()) {
                        clearAll();
                    }
                });
            }
        });
    }
    // 指を置いたまま全画面表示が切り替わったら、印の層も移す（全画面の要素の外に残ると、その裏に隠れる）
    [`fullscreenchange`, `webkitfullscreenchange`].forEach(type => document.addEventListener(type, () => {
        if (document.getElementById(ROOT_ID) !== null) {
            getRoot();
        }
    }));
    def.onChange = key => {
        if (key === `enabled` || key === `scope` || key === `mouse`) {
            clearAll();
        }
    };

    /** 調べもの用 */
    window.g_tapMarkerObj = {
        get count() {
            return markers.size;
        },
        clear: clearAll,
    };
})();
