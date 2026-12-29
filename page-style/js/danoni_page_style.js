'use strict';
/**
 * Dancing☆Onigiri カスタムjs - ページの見た目 (page-style) v1.0.1
 *
 * 作品ページ（プレイ画面の外）の見た目を、遊びやすく変える。どれも、ページの作りそのもの（HTML）は書き換えない。
 *
 * ■ ページの下に余白を足す
 *   body の margin-bottom に 1 画面分（100vh）を足す。プレイ画面がページのいちばん下にあっても、
 *   ウィンドウの上のほうまでスクロールして遊べる。OFF にすると、もとの値に戻す。
 *
 * ■ プレイ画面を左右の中央に置く
 *   プレイ画面（#canvas-frame）を、ウィンドウの幅の中央へずらす（left で動かす。ページのほかの部分の並びは変えない）。
 *   ウィンドウより広いときは左端に合わせる。プレイ画面を包む要素がはみ出しを隠す作りのときは、その中でだけ動かす。
 *   プレイ画面の横に文や画像がある作品ページでは、それに重なることがある。
 *   本体の全画面表示（疑似フルスクリーン）と、ダンおに＋の「タップでプレイ」の縦横いっぱいの間は、そちらに任せる。
 *   動かしたときは resize を送り、プレイ画面に合わせて置く部品（ダンおに＋のグラフなど）に置き直してもらう。
 *
 * ■ プレイ画面の外を暗くする
 *   プレイ画面の外に、黒い半透明の幕をかける。プレイ画面そのものの色は変えない。
 *   「プレイ中だけ」は、読み込みの画面からリザルトの手前まで。
 *   色の反転（filter: invert）にしなかったのは、次のため:
 *     - ページ全体を反転してプレイ画面だけ戻すと、色がもとに戻りきらない（ノートやスキンの色が少し変わる）
 *     - ページ全体に filter をかけると、プレイ中の描画が毎フレーム重くなる
 *     - filter をかけた要素の中では、position: fixed で置く部品（本体の全画面表示など）の位置がずれる
 *   幕はプレイ画面の上には重ならないので、プレイ中の描画の重さは変わらない。
 *   幕の重なりの順は 9990（ダンおに＋のグラフ 9999 より下）。それより手前に置かれたページの部品は暗くならない。
 *
 * ■ ランチャー（_launcher）が無いとき
 *   下の values のまま（3 つとも使う・暗くするのはプレイ中だけ・暗さ 80%）で動く。
 *   作品の作者は、ランチャーがあるページでは、g_danoniPluginPreset['page-style'] で値を決めたり固定したりできる（指定を読むのはランチャー）。
 *
 * 【使い方】
 *   作品に入れる: |customjs=danoni_page_style.js|
 *   遊ぶ人が足す: ダンおに＋（拡張機能）の設定の「ユーザー追加のカスタムJS」に、このファイルを追加する。
 */
(() => {

	const settings = [
		{ key: `enabled`, type: `toggle`, label: { ja: `使う`, en: `Enable` }, default: true },
		{
			key: `bottomSpace`, type: `toggle`, label: { ja: `ページの下に 1 画面分の余白を足す`, en: `Add one screen of space below the page` }, default: true,
			note: {
				ja: `プレイ画面がページの下のほうにあっても、ウィンドウの上のほうまでスクロールできます`,
				en: `Lets you scroll the play screen up the window even when it is near the bottom of the page`,
			},
		},
		{
			key: `center`, type: `toggle`, label: { ja: `プレイ画面を左右の中央に置く`, en: `Center the play screen` }, default: true,
			note: {
				ja: `プレイ画面の横に文や画像がある作品ページでは、それに重なることがあります`,
				en: `On pages with text or images beside the play screen, it may cover them`,
			},
		},
		{
			key: `dim`, type: `select`, label: { ja: `プレイ画面の外を暗くする`, en: `Darken around the play screen` }, default: `play`,
			options: [
				{ value: `off`, label: { ja: `しない`, en: `Off` } },
				{ value: `play`, label: { ja: `プレイ中だけ`, en: `During play` } },
				{ value: `always`, label: { ja: `いつも`, en: `Always` } },
			],
			note: { ja: `プレイ画面そのものの色は変えません`, en: `The play screen itself keeps its colors` },
		},
		{
			key: `dimLevel`, type: `number`, label: { ja: `暗さ`, en: `Darkness` }, min: 10, max: 100, step: 5, default: 80, unit: `%`,
			when: { key: `dim`, is: [`play`, `always`] },
		},
	];

	/** 値が変わったときに効かせ直す（登録の途中で呼ばれても困らないよう、用意ができてから入れる） */
	let onValues = null;

	// ---- ランチャーの規格: 宣言と登録 ----
	const def = {
		id: `page-style`,
		name: { ja: `ページの見た目`, en: `Page style` },
		version: `1.0.1`,
		description: {
			ja: `作品ページの下に 1 画面分の余白を足し、プレイ画面を左右の中央に置き、プレイ中はプレイ画面の外を暗くします。`,
			en: `Adds one screen of space below the page, centers the play screen, and darkens the page around it during play.`,
		},
		settings,
		values: Object.fromEntries(settings.map(s => [s.key, s.default])),
		onChange: () => onValues?.(),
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
	Object.defineProperty(def, `unsupported`, {
		enumerable: true,
		get: () => (hasHooks ? undefined
			: { ja: `ダンおにの作品ページで使います`, en: `For Dancing☆Onigiri pages` }),
	});
	list.push(def);
	if (!hasHooks) {
		return;
	}

	const TAG = `[page-style]`;
	/** 中央に置く間、html に付ける class と、ずらす量の変数 */
	const CENTER_CLASS = `danoni-page-style-center`;
	const STYLE_ID = `danoniPageStyleCss`;
	const DIM_ID = `danoniPageStyleDim`;
	/** プレイ画面を position: fixed で置き直す表示（本体の全画面表示・ダンおに＋の「タップでプレイ」の縦横いっぱい）。この間はそちらに任せる */
	const FULL_CLASSES = [`danoni-pseudo-fullscreen`, `dnt-on`];
	/** 幕の重なりの順（ダンおに＋のグラフ 9999 より下） */
	const DIM_Z = 9990;
	/** 幕を出す・消すときの時間（秒） */
	const FADE = 0.3;
	/** プレイ中とみなす画面（ここに入ったら暗くする）と、プレイの外の画面（ここに入ったら戻す） */
	const PLAY_HOOKS = [`preloading`, `loading`, `main`];
	const OUT_HOOKS = [`title`, `option`, `settingsDisplay`, `exSetting`, `keyconfig`, `result`, `musicSelect`, `dataMgt`, `precondition`];

	const root = document.documentElement;
	const frameEl = () => document.getElementById(`canvas-frame`);
	const isFull = () => FULL_CLASSES.some(c => root.classList.contains(c));
	const isOn = _key => def.values.enabled === true && def.values[_key] === true;

	/** いま効かせている、ずらす量（px） */
	let shift = 0;
	/**
	 * css（中央に置く規則・全画面の間は幕を隠す規則）を入れる。まだ無いか、中身が変わったときだけ書く。
	 * ずらす量は、html のスタイル変数（--*）に置かない。本体は読み込みのときに html の変数を全部控え、
	 * 画面が変わるたびに書き戻すので、控えたあとに位置が変わると、古い位置に戻されてしまう
	 */
	const ensureStyle = () => {
		const notFull = FULL_CLASSES.map(c => `:not(.${c})`).join(``);
		const css =
			`html.${CENTER_CLASS}${notFull} #canvas-frame { left: ${shift}px !important; }\n` +
			`${FULL_CLASSES.map(c => `html.${c} #${DIM_ID}`).join(`, `)} { display: none !important; }\n`;
		let st = document.getElementById(STYLE_ID);
		if (st === null) {
			st = document.createElement(`style`);
			st.id = STYLE_ID;
			(document.head ?? root).appendChild(st);
		}
		if (st.textContent !== css) {
			st.textContent = css;
		}
	};

	/* ---------------- ページの下の余白 ---------------- */

	/** 足す前の body の margin-bottom（インラインの値と !important）。足していないときは null */
	let marginSaved = null;

	const updateMargin = () => {
		const body = document.body;
		if (body === null) {
			return;
		}
		const want = isOn(`bottomSpace`);
		if (want && marginSaved === null) {
			marginSaved = {
				value: body.style.getPropertyValue(`margin-bottom`),
				priority: body.style.getPropertyPriority(`margin-bottom`),
			};
			const base = getComputedStyle(body).marginBottom || `0px`;
			body.style.setProperty(`margin-bottom`, `calc(${base} + 100vh)`, `important`);
		} else if (!want && marginSaved !== null) {
			// もとがインラインに無かったときは、空の値で消える
			body.style.setProperty(`margin-bottom`, marginSaved.value, marginSaved.priority);
			marginSaved = null;
		}
	};

	/* ---------------- プレイ画面を中央に ---------------- */

	/** 自分で送った resize の間（自分の受け口では何もしない） */
	let ownResize = false;

	/** プレイ画面が動いたことを、ほかの部品に知らせる（本体の画面づくりの途中で呼ばないよう、いまの処理が済んでから） */
	const announce = () => {
		setTimeout(() => {
			ownResize = true;
			try {
				window.dispatchEvent(new Event(`resize`));
			} catch (e) {
				console.warn(TAG, e);
			} finally {
				ownResize = false;
			}
		}, 0);
	};

	/**
	 * html の class を、変わるときだけ付け外す（変えたら true）。
	 * classList.add / remove は、値が変わらなくても属性を書き直すので、class の監視が動いて測り直しが毎フレーム続いてしまう
	 */
	const setCenterClass = _on => {
		if (root.classList.contains(CENTER_CLASS) === _on) {
			return false;
		}
		root.classList.toggle(CENTER_CLASS, _on);
		return true;
	};

	/** ずらす量を変える（変えたら true） */
	const setShift = _px => {
		if (_px === shift) {
			return false;
		}
		shift = _px;
		ensureStyle();
		return true;
	};

	/**
	 * 中央に置く・やめる（_px: ずらす量。null なら、いまの量のまま）。どちらかが変わったら、まとめて 1 回知らせる。
	 * ずらす量が 0 のままでも、作品ページの css が left を決めていると、class の付け外しだけでプレイ画面が動く
	 */
	const applyCenter = (_on, _px) => {
		const classChanged = setCenterClass(_on);
		const shiftChanged = _px !== null && setShift(_px);
		if (classChanged || shiftChanged) {
			announce();
		}
	};

	/** 要素の中の 1px が、画面の何 px か（transform などで拡大・縮小されていなければ 1） */
	const scaleOf = _el => {
		const w = _el !== null ? _el.offsetWidth : 0;
		const k = w > 0 ? _el.getBoundingClientRect().width / w : 1;
		return !Number.isFinite(k) || k < 0.05 || Math.abs(k - 1) < 0.002 ? 1 : k;
	};

	/** 中央に置くために、いまの場所からずらす量を測る（いまは測れない＝null・動かさない＝undefined） */
	const measureShift = _frame => {
		const cs = getComputedStyle(_frame);
		// 本体の css では relative。ほかの置き方に変えている作品ページでは、left の意味が変わるので動かさない
		if (cs.position !== `relative`) {
			return undefined;
		}
		const r = _frame.getBoundingClientRect();
		if (r.width <= 0) {
			return null;
		}
		// プレイ画面を包む要素が拡大・縮小されている（body に transform: scale など）と、left の 1px は画面の 1px ではない。
		// 画面で測った量を、その倍率で割って left に直す（割らないと、中央からずれ、測り直すたびに少しずつ動く）
		const k = scaleOf(_frame.parentElement);
		// left でずらす前の場所（いまの left を引く。作品ページの css が left を決めていても、ここで打ち消す）
		const curLeft = parseFloat(cs.left);
		const natural = r.left - (Number.isFinite(curLeft) ? curLeft : 0) * k;
		// ページの左端からの位置で比べる（横にスクロールしていても、スクロールしていないときの中央に置く）
		const target = Math.max(0, (root.clientWidth - r.width) / 2);
		const want = (target - (natural + window.scrollX)) / k;
		// はみ出しを隠す要素（body と html は除く）の中では、その内側に収まる範囲でだけ動かす
		let lo = -Infinity;
		let hi = Infinity;
		for (let p = _frame.parentElement; p !== null && p !== document.body && p !== root; p = p.parentElement) {
			if (getComputedStyle(p).overflowX === `visible`) {
				continue;
			}
			// clientLeft・clientWidth は拡大・縮小の前の値なので、画面での長さに直してから比べる
			const pk = scaleOf(p);
			const inner = p.getBoundingClientRect().left + p.clientLeft * pk;
			lo = Math.max(lo, inner - natural);
			hi = Math.min(hi, inner + p.clientWidth * pk - r.width - natural);
		}
		// 範囲も left の長さ（倍率で割った値）に直してから収める。画面での長さのまま収めて、あとで割って丸めると、端が少しはみ出す。
		// 誤差のぶん（画面の 0.04px。ブラウザは 1/64〜1/60 px 刻みで返す）は、いまの量で足りているかを見るときに広げる
		const wide = [(lo - 0.04) / k, (hi + 0.04) / k];
		if (wide[0] > wide[1]) {
			return 0;
		}
		const inWide = v => v >= wide[0] && v <= wide[1];
		// 整数の量を、誤差を入れない範囲から先に選ぶ
		for (const [min, max] of [[lo / k, hi / k], wide]) {
			const [from, to] = [Math.ceil(min), Math.floor(max)];
			if (from <= to) {
				// いまの量で足りていれば変えない（ちょうど境目のとき、誤差で、となりの量との間を行き来しないように）
				const best = Math.min(max, Math.max(min, want));
				if (Number.isInteger(shift) && inWide(shift) && Math.abs(best - shift) <= (best === want ? 0.55 : 1.1)) {
					return shift;
				}
				// || 0 は、-0 を 0 にするため
				return Math.min(to, Math.max(from, Math.round(want))) || 0;
			}
		}
		// 幅がほとんど同じで、範囲に整数が無い: 動かさずに済むか、いまの量で収まっていれば、そのまま
		return [0, shift].find(inWide) ?? Math.round((lo + hi) / k * 32) / 64;
	};

	const updateCenter = () => {
		const frame = frameEl();
		if (!isOn(`center`) || frame === null) {
			applyCenter(false, 0);
			return;
		}
		// 全画面の間は、プレイ画面の場所を測れない（戻ったら測り直す）
		if (isFull()) {
			return;
		}
		const next = measureShift(frame);
		if (next === undefined) {
			applyCenter(false, 0);
			return;
		}
		applyCenter(true, next);
	};

	/* ---------------- プレイ画面の外を暗くする ---------------- */

	/** プレイ中（読み込みの画面からリザルトの手前まで） */
	let inPlay = false;
	/** 幕（プレイ画面と同じ大きさの透明な箱。外側に影を広げて暗くする） */
	let dimEl = null;

	const dimWanted = () => {
		if (def.values.enabled !== true) {
			return false;
		}
		return def.values.dim === `always` || (def.values.dim === `play` && inPlay);
	};

	const makeDim = () => {
		const el = document.createElement(`div`);
		el.id = DIM_ID;
		el.setAttribute(`aria-hidden`, `true`);
		el.style.cssText = `all:initial;display:block;position:fixed;left:0;top:0;width:0;height:0;margin:0;padding:0;border:0;` +
			`background:transparent;pointer-events:none;z-index:${DIM_Z};` +
			`opacity:0;visibility:hidden;transition:opacity ${FADE}s,visibility 0s linear ${FADE}s;`;
		// body の外（html の直下）に置く。body に transform（拡大・縮小も）・filter などがあっても、幕の基準が画面のままになる
		root.appendChild(el);
		return el;
	};

	/** 幕の場所をプレイ画面に合わせる（幕を出しているときだけ） */
	/** 幕の濃さ（0〜1）と、消え始めてから見えなくなるまでの期限（performance.now） */
	let dimLevel = 0;
	let dimLeaveUntil = 0;
	/** 幕が見えているか（薄れて消えるまでの間も含む） */
	const dimSeen = () => dimEl !== null && dimEl.isConnected
		&& (dimEl.style.visibility === `visible` || performance.now() < dimLeaveUntil);
	/**
	 * 影の広がりは画面の長いほうの 2 倍（幕は fixed なので、いつも画面を覆える）。
	 * html が縮小されていると影も一緒に縮むので、その倍率で割る
	 */
	const paintDim = _k => {
		dimEl.style.boxShadow = `0 0 0 ${_k > 0 && _k < 0.999 ? Math.ceil(200 / _k) : 200}vmax rgba(0,0,0,${dimLevel})`;
	};
	const placeDim = () => {
		if (!dimSeen()) {
			return;
		}
		const frame = frameEl();
		if (frame === null) {
			return;
		}
		const r = frame.getBoundingClientRect();
		// プレイ画面が画面の外へ遠く離れたとき（「いつも」で、縦に長いページをスクロールした）は、幕の箱を画面のすぐ外で止める。
		// 影の広がり（画面の長いほうの 2 倍）は箱から測るので、箱が離れすぎると、画面の端まで影が届かなくなる
		const x = Math.min(Math.max(r.left, -r.width), root.clientWidth);
		const y = Math.min(Math.max(r.top, -r.height), root.clientHeight);
		dimEl.style.left = `${x}px`;
		dimEl.style.top = `${y}px`;
		dimEl.style.width = `${r.width}px`;
		dimEl.style.height = `${r.height}px`;
		// それでも fixed の基準が画面でないとき（html に transform などがあるとき）は、置いてから測って、ずれた分だけ戻す。
		// html が拡大・縮小されていると、幕の 1px も画面の 1px ではないので、大きさと戻す量をその倍率で割る
		// （全画面の間は幕を隠しているので測れない＝そのまま。戻ったら置き直す）
		const d = dimEl.getBoundingClientRect();
		if (d.width <= 0 || d.height <= 0) {
			return;
		}
		const kx = d.width / r.width;
		const ky = d.height / r.height;
		if (Math.abs(d.width - r.width) > 0.5 || Math.abs(d.height - r.height) > 0.5) {
			dimEl.style.width = `${r.width / kx}px`;
			dimEl.style.height = `${r.height / ky}px`;
			paintDim(Math.min(kx, ky));
		}
		if (Math.abs(d.left - x) > 0.5 || Math.abs(d.top - y) > 0.5) {
			dimEl.style.left = `${x + (x - d.left) / kx}px`;
			dimEl.style.top = `${y + (y - d.top) / ky}px`;
		}
	};

	const updateDim = () => {
		const want = dimWanted() && frameEl() !== null;
		if (!want) {
			if (dimEl !== null) {
				// 消えるまでの間も、穴をプレイ画面に合わせておく（消えるのと同時にプレイ画面が動くことがある）
				placeDim();
				if (dimEl.style.visibility === `visible`) {
					dimLeaveUntil = performance.now() + FADE * 1000 + 50;
				}
				dimEl.style.transition = `opacity ${FADE}s,visibility 0s linear ${FADE}s`;
				dimEl.style.opacity = `0`;
				dimEl.style.visibility = `hidden`;
			}
			return;
		}
		if (dimEl === null || !dimEl.isConnected) {
			dimEl = makeDim();
		}
		dimLevel = Math.min(100, Math.max(0, Number(def.values.dimLevel) || 0)) / 100;
		paintDim(1);
		dimEl.style.transition = `opacity ${FADE}s`;
		dimEl.style.visibility = `visible`;
		placeDim();
		dimEl.style.opacity = `1`;
	};

	/* ---------------- まとめて効かせる ---------------- */

	const update = () => {
		try {
			ensureStyle();
			updateMargin();
			updateCenter();
			updateDim();
		} catch (e) {
			console.warn(TAG, e);
		}
	};

	/**
	 * 次の描画の前に、まとめて 1 回だけ（_full: 全部やり直すか。false なら幕の場所だけ合わせる）
	 * 本体が画面を作っている途中は、プレイ画面の幅が一時的に変わることがある（設定画面へ進むときに、いったん 600px に戻るなど）。
	 * その途中で測ると、まちがった場所に置いたままになる（幅が元に戻るので ResizeObserver も知らせない）。
	 * そのため、画面が変わったときも、その場では測らず、本体の処理が済んでから測る
	 */
	let pending = 0;
	let pendingFull = false;
	const schedule = (_full = false) => {
		pendingFull ||= _full;
		if (pending !== 0) {
			return;
		}
		pending = requestAnimationFrame(() => {
			pending = 0;
			const full = pendingFull;
			pendingFull = false;
			if (full) {
				update();
				// 測ったあと、同じフレームの中で本体が幅を戻すと、大きさの変化としては届かない（前に届いた大きさと同じため）。
				// フレームが済んでから幅を見比べて、違っていれば測り直す
				const width = frameEl()?.offsetWidth;
				setTimeout(() => {
					if (frameEl()?.offsetWidth !== width) {
						schedule(true);
					}
				}, 0);
				return;
			}
			try {
				placeDim();
			} catch (e) {
				console.warn(TAG, e);
			}
		});
	};

	// ウィンドウの大きさ・スクロール（幕は fixed なので、スクロールしたら合わせ直す）
	window.addEventListener(`resize`, () => {
		if (!ownResize) {
			schedule(true);
		}
	});
	window.addEventListener(`scroll`, () => {
		if (dimSeen()) {
			schedule(false);
		}
	}, { passive: true, capture: true });

	// プレイ画面の幅（画面ごとに変わることがある）・ページの幅（スクロールバーの出入り）
	let observed = null;
	const ro = typeof ResizeObserver === `function` ? new ResizeObserver(() => schedule(true)) : null;
	const observeFrame = () => {
		const frame = frameEl();
		if (ro === null || frame === null || frame === observed) {
			return;
		}
		if (observed !== null) {
			ro.unobserve(observed);
		}
		ro.observe(frame);
		observed = frame;
	};
	if (ro !== null) {
		ro.observe(root);
	}
	// 全画面の出入り（html の class が変わる）
	if (typeof MutationObserver === `function`) {
		new MutationObserver(() => schedule(true)).observe(root, { attributes: true, attributeFilter: [`class`] });
	}

	// 画面が変わったとき
	const hook = (_name, _inPlay) => {
		if (!Array.isArray(g_customJsObj[_name])) {
			return;
		}
		g_customJsObj[_name].push(() => {
			inPlay = _inPlay;
			observeFrame();
			schedule(true);
		});
	};
	PLAY_HOOKS.forEach(n => hook(n, true));
	OUT_HOOKS.forEach(n => hook(n, false));

	// 設定が一度にいくつも変わると、その数だけ呼ばれる。次の描画の前に、まとめて 1 回にする
	onValues = () => schedule(true);
	observeFrame();
	// 余白は、いますぐ（測らないので、本体の途中でもよい）。中央と幕は、本体の処理が済んでから
	try {
		ensureStyle();
		updateMargin();
	} catch (e) {
		console.warn(TAG, e);
	}
	schedule(true);
	if (document.readyState !== `complete`) {
		window.addEventListener(`load`, () => schedule(true), { once: true });
	}
})();
