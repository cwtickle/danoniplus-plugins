'use strict';
/**
 * Dancing☆Onigiri カスタムjs - レーンカバーの拡張 (cover-plus) v1.1.0
 *
 * Hidden+ / Sudden+ / Hid&Sud+ のレーンカバー（本体では PgUp / PgDn で動かすもの）に、次の 2 つを足す。
 * （1.0.0 は「Shift + PgUp / PgDn で速く動かす」だった。Shift + PgUp / PgDn は本体が使っているので、1.1.0 で「動かす幅」に変えた）
 *
 * ■ つけ外し
 *   Ctrl（または Shift）を押しながら、決めたレーンのキーを押すと、カバーを外す（0% にする）。
 *   もう一度押すと、外す前の位置に戻す。外している間は、カバーの線と % の表示も隠す。
 *   このときのレーンのキーは本体に渡さない（判定は起きない）。
 *   「はじめは外しておく」を ON にすると、カバーを外した状態でプレイが始まる。
 *   本体の「ロック」が ON でも、つけ外しはできる（動かすのはロックどおりできない）。
 *
 * ■ 動かす幅
 *   PgUp / PgDn を 1 回押したときに動く幅を、決めた幅（既定 5%）にする（本体は 1% ずつ）。押し続けたときも、この幅ずつ動く。
 *   幅を 1% にすると、本体にそのまま任せる。
 *   本体の「ロック」が ON のときは動かさない（本体と同じ）。
 *   Shift などを押しながらの PgUp / PgDn には触らない（Shift + PgUp / PgDn は、本体が「表示するフィルターバーの層を
 *   切り替える」のに使う）。
 *
 * ■ ブラウザが先に使うキー
 *   Ctrl + W・T・N・Tab・PgUp・PgDn は、ブラウザがタブを閉じる・開く・切り替えるのに使い、ページからは止められない。
 *   このキーは、つけ外しに使わない（そのキーしか無いレーンを選んだときは、つけ外しは働かない）。
 *
 * ■ 何もしないとき
 *   Hidden+ / Sudden+ / Hid&Sud+ 以外のとき・リプレイの再生中（カバーの動きはリプレイが再現する）。
 *   Hidden+ / Sudden+ の無い古い本体では何もしない（ランチャーには「この本体では使えません」と出る）。
 *
 * ■ ランチャー（_launcher）が無いとき
 *   下の values のまま（Ctrl + 1 番目のレーンのキーでつけ外し・PgUp / PgDn は 5% ずつ）で動く。
 *   作品の作者は、ランチャーがあるページでは、g_danoniPluginPreset['cover-plus'] で値を決めたり固定したりできる（指定を読むのはランチャー）。
 *
 * 【使い方】
 *   作品に入れる: |customjs=danoni_cover_plus.js|
 *   遊ぶ人が足す: ダンおに＋（拡張機能）の設定の「ユーザー追加のカスタムJS」に、このファイルを追加する。
 */
(() => {

	const settings = [
		{ key: `enabled`, type: `toggle`, label: { ja: `使う`, en: `Enable` }, default: true },
		{
			key: `swKey`, type: `select`, label: { ja: `つけ外しのキー`, en: `Cover on/off key` }, default: `lane`,
			options: [
				{ value: `lane`, label: { ja: `決めたレーンのキー`, en: `Key of the chosen lane` } },
				{ value: `any`, label: { ja: `どのレーンのキーでも`, en: `Any lane key` } },
				{ value: `off`, label: { ja: `使わない`, en: `Off` } },
			],
		},
		{
			key: `swLane`, type: `number`, label: { ja: `レーンの番号`, en: `Lane number` }, min: 1, max: 99, step: 1, default: 1,
			note: {
				ja: `本体のキーの並び順（多くのキーでは左から 1, 2, 3 …）。レーンの数より大きいときは最後のレーン`,
				en: `In the engine's key order (for most keys, 1, 2, 3 ... from the left). Larger than the lane count = last lane`,
			},
			when: { key: `swKey`, is: `lane` },
		},
		{
			key: `swMod`, type: `select`, label: { ja: `いっしょに押すキー`, en: `Hold with` }, default: `ctrl`,
			options: [
				{ value: `ctrl`, label: { ja: `Ctrl`, en: `Ctrl` } },
				{ value: `shift`, label: { ja: `Shift`, en: `Shift` } },
			],
			note: {
				ja: `Ctrl + W・T・N・Tab はブラウザが使うので、つけ外しには使いません`,
				en: `Ctrl + W, T, N and Tab are used by the browser and are not used for on/off`,
			},
			when: { key: `swKey`, is: [`lane`, `any`] },
		},
		{
			key: `startOff`, type: `toggle`, label: { ja: `はじめは外しておく`, en: `Start with the cover off` }, default: false,
			note: { ja: `つけるときは、設定画面で決めた位置になります`, en: `When turned on, it goes to the position set in Settings` },
		},
		{
			key: `step`, type: `number`, label: { ja: `PgUp / PgDn で動かす幅`, en: `PgUp / PgDn step` }, min: 1, max: 50, step: 1, default: 5, unit: `%`,
			note: { ja: `1 回押したときに動く幅。本体は 1%`, en: `How far one press moves the cover. The engine's own step is 1%` },
		},
	];

	// ---- ランチャーの規格: 宣言と登録 ----
	const def = {
		id: `cover-plus`,
		name: { ja: `レーンカバーの拡張`, en: `Lane cover plus` },
		version: `1.1.0`,
		description: {
			ja: `Hidden+ / Sudden+ のカバーを、Ctrl + レーンのキーでつけ外しし、PgUp / PgDn で動かす幅を変えられるようにします。`,
			en: `Turns the Hidden+ / Sudden+ cover on and off with Ctrl + a lane key, and lets you set how far PgUp / PgDn moves it.`,
		},
		settings,
		values: Object.fromEntries(settings.map(s => [s.key, s.default])),
	};
	const list = (window.g_danoniPlugins ??= []);
	if (list.some(p => p.id === def.id)) {
		return;
	}
	const hasHooks = (() => {
		try {
			return typeof g_customJsObj === `object` && Array.isArray(g_customJsObj.main);
		} catch {
			return false;
		}
	})();
	/** レーンカバー（Hidden+ / Sudden+）を持つ本体か */
	const isSupported = () => {
		try {
			return hasHooks && Array.isArray(g_appearanceRanges) && typeof changeAppearanceFilter === `function`
				&& typeof g_hidSudObj === `object` && typeof g_hidSudObj.pgDown === `object` && typeof g_hidSudObj.pgUp === `object`;
		} catch {
			return false;
		}
	};
	Object.defineProperty(def, `unsupported`, {
		enumerable: true,
		get: () => (isSupported() ? undefined
			: { ja: `Hidden+ / Sudden+ のある本体が要ります`, en: `Needs an engine version with Hidden+ / Sudden+` }),
	});
	list.push(def);
	if (!hasHooks) {
		return;
	}

	const TAG = `[cover-plus]`;
	const MAX_POS = 100;
	/** Ctrl と組み合わせると、ブラウザが先に取ってしまうキー（ページから止められない） */
	const CTRL_RESERVED = new Set([`KeyW`, `KeyT`, `KeyN`, `Tab`, `PageUp`, `PageDown`]);
	const MOD_CODES = {
		ctrl: [`ControlLeft`, `ControlRight`],
		shift: [`ShiftLeft`, `ShiftRight`],
	};

	/* ---------------- プレイごとの状態 ---------------- */

	/** つけ外しに使うキー（evt.code） */
	let swCodes = new Set();
	/** 外す前の位置（外していないときは null） */
	let offSaved = null;
	/** プレイを始めたときの位置（はじめから 0% で、外す前の位置が無いときに戻す先） */
	let startPos = null;
	/** レーン・一時停止・リトライ・タイトルバックのキー（PgUp / PgDn がこれらに割り当ててあれば、動かす幅は使わず、本体に渡す） */
	let engineCodes = new Set();
	/** 隠した線と % の表示の、もとの visibility */
	let hidden = new Map();
	/** 本体に渡さなかった keydown（対になる keyup も渡さない） */
	const swallowed = new Set();

	const safe = (_fn, _def) => {
		try {
			return _fn();
		} catch {
			return _def;
		}
	};

	const isReplaying = () => safe(() => {
		const ir = window.g_instantReplayObj?.state;
		if (ir !== undefined && (ir.active === true || ir.pending === true)) {
			return true;
		}
		const r = window.g_replayObj;
		return r !== undefined && r !== null && (r.playData != null || r.active === true);
	}, false);

	/** いまプレイ画面で、カバーのある見え方か */
	const isActive = () => def.values.enabled === true && isSupported() && safe(() =>
		document.getElementById(`filterView`) !== null
		&& g_appearanceRanges.includes(g_stateObj.appearance)
		&& (typeof g_currentPage === `undefined` || g_currentPage === `main`), false) && !isReplaying();

	const maxPos = () => (g_stateObj.appearance === `Hid&Sud+` ? MAX_POS / 2 : MAX_POS);
	const clampPos = _n => Math.min(Math.max(Math.round(_n), 0), maxPos());

	/** カバーの位置を変える（Ver 27 ごろの本体は見え方も渡す形） */
	const applyPos = _n => {
		if (changeAppearanceFilter.length >= 1) {
			changeAppearanceFilter(g_stateObj.appearance, _n);
		} else {
			changeAppearanceFilter(_n);
		}
	};

	const hideBars = () => {
		document.querySelectorAll(`[id^="filterBar"], #filterView`).forEach(el => {
			if (!hidden.has(el)) {
				hidden.set(el, el.style.visibility);
			}
			el.style.visibility = `hidden`;
		});
	};
	const showBars = () => {
		hidden.forEach((vis, el) => {
			el.style.visibility = vis;
		});
		hidden = new Map();
	};

	/** つけ外し */
	const toggleCover = () => {
		const pos = g_hidSudObj.filterPos;
		if (offSaved !== null && pos === 0) {
			const back = offSaved;
			offSaved = null;
			showBars();
			applyPos(clampPos(back));
		} else if (pos > 0) {
			offSaved = pos;
			applyPos(0);
			hideBars();
		} else {
			// はじめから 0% だったとき: プレイを始めたときの位置、それも 0% なら 30%
			offSaved = null;
			showBars();
			applyPos(clampPos(startPos > 0 ? startPos : 30));
		}
	};

	/** 決めた幅だけ動かす */
	const moveCover = _delta => {
		const next = clampPos(g_hidSudObj.filterPos + _delta);
		if (offSaved !== null) {
			if (next === 0) {
				// 外している間に、0% より下げる側を押した。位置は変わらないので、外したまま（外す前の位置も覚えたまま）
				return;
			}
			offSaved = null;
			showBars();
		}
		applyPos(next);
	};

	/** 一時停止中（再開のカウントダウンも）。本体は、その間 PgUp / PgDn を受けない */
	const isPaused = () => safe(() => document.getElementById(`divRoot`)?.classList.contains(`gamePaused`) === true, false);

	/**
	 * 外したままプレイを終えたとき、本体の持つ位置（g_hidSudObj.filterPos）を、外す前の位置に戻す。
	 * 本体はこの位置を次のプレイへ持ち越し、ダンおに＋ のオプション引き継ぎは、次のプレイの読み込みの始めにこの位置を保存する。
	 * 0% のままにすると、次に開いた作品が 0% で始まり、外す前の位置が分からなくなる
	 */
	const restoreAfterPlay = () => {
		try {
			if (offSaved !== null && g_hidSudObj.filterPos === 0) {
				g_hidSudObj.filterPos = offSaved;
				offSaved = null;
			}
		} catch (e) {
			console.warn(`${TAG} 位置を戻せませんでした`, e);
		}
	};
	[`result`, `title`].forEach(name => {
		if (Array.isArray(g_customJsObj[name])) {
			g_customJsObj[name].push(restoreAfterPlay);
		}
	});
	// プレイ中のリトライは、リザルトもタイトルも通らない。読み込みの始めのフックの先頭に入れる（引き継ぎの保存より前に戻す）
	if (Array.isArray(g_customJsObj.preloading)) {
		g_customJsObj.preloading.unshift(restoreAfterPlay);
	}

	/** そのキーだけをいっしょに押しているか（ほかの修飾キーも押していたら、別の操作）。`none` は、どれも押していない */
	const modHeld = (_evt, _mod) => [`shift`, `ctrl`, `alt`, `meta`].every(m => _evt[`${m}Key`] === (m === _mod));

	const block = _evt => {
		_evt.preventDefault();
		_evt.stopImmediatePropagation();
		// 押しっぱなしの繰り返しで、押し始めを本体に渡していたキー（先にキーを押し、あとから Ctrl などを押した）は、
		// 離すほうを本体に渡す（渡さないと、本体はそのキーを押したままだと思い続ける）
		if (!_evt.repeat) {
			swallowed.add(_evt.code);
		}
	};

	window.addEventListener(`keydown`, evt => {
		// 新しい押し始め＝前に止めたキーはもう離れている。別のウィンドウで離すなどして「離した」が届かないと、覚えが残り、
		// このあとの「離した」まで止めて、本体ではレーンが押されたままになる
		if (!evt.repeat) {
			swallowed.delete(evt.code);
		}
		if (!isActive()) {
			// 止めたキーを押したままリザルトなどへ移ったときの繰り返し。渡すと、「離した」は止めるため、本体では押されたままになる
			if (evt.repeat && swallowed.has(evt.code)) {
				block(evt);
			}
			return;
		}
		try {
			const v = def.values;
			const code = evt.code;

			// つけ外し（そのレーンのキーは本体に渡さない）
			if (v.swKey !== `off` && swCodes.has(code) && modHeld(evt, v.swMod)) {
				block(evt);
				if (!evt.repeat) {
					toggleCover();
				}
				return;
			}

			const app = g_stateObj.appearance;
			const rev = g_stateObj.reverse;
			const down = g_hidSudObj.pgDown[app]?.[rev];
			const up = g_hidSudObj.pgUp[app]?.[rev];

			// 決めた幅だけ動かす（1% なら本体に任せる。本体の「ロック」が ON なら、本体と同じく動かさない）。
			// 押し続けたときの繰り返しも、本体と同じく 1 回ずつ動かす。Shift などを押しているときは本体に渡す
			const step = Math.min(Math.max(Math.round(Number(v.step) || 5), 1), MAX_POS / 2);
			if (step > 1 && (code === down || code === up) && modHeld(evt, `none`)
				&& g_stateObj.filterLock === C_FLG_OFF && !engineCodes.has(code) && !isPaused()) {
				block(evt);
				moveCover(code === down ? step : -step);
				return;
			}

			// 押し始めを止めたキーの繰り返しは、途中で Shift などを離しても本体に渡さない（PgUp などは繰り返しも本体が受けるので、
			// 渡すとレーンの判定が出て、「離した」は止めるため押されたままになる）
			if (evt.repeat && swallowed.has(code)) {
				block(evt);
				return;
			}

			// 外している間に本体の PgUp / PgDn で動いたら、隠した線を戻す
			if (offSaved !== null && (code === down || code === up)) {
				setTimeout(() => {
					if (offSaved !== null && safe(() => g_hidSudObj.filterPos, 0) !== 0) {
						offSaved = null;
						showBars();
					}
				}, 0);
			}
		} catch (e) {
			console.warn(`${TAG} キーの処理で例外`, e);
		}
	}, true);

	window.addEventListener(`keyup`, evt => {
		if (swallowed.has(evt.code)) {
			swallowed.delete(evt.code);
			evt.stopImmediatePropagation();
		}
	}, true);

	/** プレイの始め: つけ外しのキーを決める・はじめは外しておく */
	g_customJsObj.main.push(() => {
		// 前のプレイを、カバーを外したまま終えた（リトライ・リザルト・途中で戻る）ときの、外す前の位置。
		// 本体はカバーの位置（g_hidSudObj.filterPos）を次のプレイへ持ち越すので、0% のまま始まってしまう
		const carried = offSaved;
		swCodes = new Set();
		engineCodes = new Set();
		offSaved = null;
		hidden = new Map();
		// swallowed は空にしない（押したままリトライしたとき、繰り返しがレーンの判定になる）。古い覚えは、次の押し始めと「離した」で消える
		startPos = null;
		try {
			if (carried !== null && safe(() => g_hidSudObj.filterPos, 0) === 0) {
				if (isReplaying()) {
					// 再生はプレイのときの位置で始まり、済んだら前の位置（0%）に戻る。次のふつうのプレイで戻す
					offSaved = carried;
					return;
				}
				if (isActive()) {
					applyPos(clampPos(carried));
				} else {
					g_hidSudObj.filterPos = carried;
				}
			}
			if (!isActive()) {
				return;
			}
			startPos = g_hidSudObj.filterPos;
			const v = def.values;
			// 割り当ての無い所は「- - -」などになっているので、キーの名前（英数字）だけを拾う
			const lanes = (g_workObj.keyCtrlN ?? []).map(keys =>
				(Array.isArray(keys) ? keys : []).filter(k => typeof k === `string` && /^[A-Za-z][A-Za-z0-9]*$/.test(k) && k !== `Unknown`));
			engineCodes = new Set(lanes.flat());
			[`keyPause`, `keyRetry`, `keyTitleBack`].forEach(name => {
				const c = safe(() => g_kCdN[g_headerObj[name]], undefined);
				if (typeof c === `string`) {
					engineCodes.add(c);
				}
			});
			if (v.swKey !== `off` && lanes.length > 0) {
				const mod = v.swMod === `shift` ? `shift` : `ctrl`;
				// いっしょに押すキーそのものがレーンのキーなら、つけ外しは使わない（押しながら叩くたびに外れてしまう）
				if (lanes.some(keys => keys.some(k => MOD_CODES[mod].includes(k)))) {
					console.info(`${TAG} ${mod === `ctrl` ? `Ctrl` : `Shift`} がレーンのキーなので、このプレイではつけ外しを使いません`);
				} else {
					const n = Math.min(Math.max(Math.round(Number(v.swLane) || 1), 1), lanes.length);
					const picked = v.swKey === `any` ? lanes.flat() : lanes[n - 1];
					const usable = picked.filter(k => mod !== `ctrl` || !CTRL_RESERVED.has(k));
					swCodes = new Set(usable);
					if (usable.length < picked.length) {
						console.warn(`${TAG} Ctrl + ${picked.filter(k => !usable.includes(k)).join(`・`)} はブラウザが使うので、つけ外しに使いません`);
					}
				}
			}
			if (v.startOff === true && g_hidSudObj.filterPos > 0) {
				offSaved = g_hidSudObj.filterPos;
				applyPos(0);
				hideBars();
			}
		} catch (e) {
			console.warn(`${TAG} 始めの準備で例外`, e);
		}
	});
})();
