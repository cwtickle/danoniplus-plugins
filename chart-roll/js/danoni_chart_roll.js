'use strict';
/**
 * Dancing☆Onigiri カスタムjs - 譜面ロール (chart-roll) v1.0.1
 *
 * 設定画面の「譜面の詳細」（i）にある MiniMap を、画面いっぱいの大きさで見られるようにする。
 * 小節線・拍の線を引き、ノートを「拍のどこにあるか」（4 分・8 分・16 分・3 連 など）で色分けする。
 * ノートは、プレイと同じ画像（設定画面で選んでいる ImgType・キーごとの向きと形）で描く。横棒にもできる。
 *
 * ■ BPM の推定とグリッドへの当てはめ
 *   譜面のノートの時刻（フレーム）から、BPM と拍の位置を推定する。曲の途中で BPM が変わる譜面は、区間に分ける。
 *   ほとんどのノートは 32 分か 48 分までの位置にある、という前提で当てはめる（それより細かいノートは「外れたノート」）。
 *   自動で合わないときは、手で直せる（BPM・拍の位置・拍子・区間の分け方）。直した値は、このページのこの譜面ごとに
 *   ブラウザに保存する（localStorage の danoni-chart-roll）。譜面が変わったら（ノートの並びが違えば）使わない。
 *
 * ■ 開き方
 *   設定画面で i（譜面の詳細）を開いて MiniMap の画面にすると、左の列に「ChartRoll」のボタンが出る
 *   （ほかの画面では出さない）。ランチャーのボタンからも開ける。
 *   Esc か「×」で閉じる。開いている間のキーは本体に渡さない。
 *
 * ■ 使える本体
 *   譜面の詳細に MiniMap のある本体（Ver 50 ごろから）。それより前の本体では何もしない。
 *
 * ■ ランチャー（_launcher）が無いとき
 *   下の values のまま（ボタンを出す・拍の位置で色分け）で動く。
 *   作品の作者は、ランチャーがあるページでは、g_danoniPluginPreset['chart-roll'] で値を決めたり固定したりできる（指定を読むのはランチャー）。
 *
 * 【使い方】
 *   作品に入れる: |customjs=danoni_chart_roll.js|
 *   遊ぶ人が足す: ダンおに＋（拡張機能）の設定の「ユーザー追加のカスタムJS」に、このファイルを追加する。
 */
(() => {

	const settings = [
		{ key: `enabled`, type: `toggle`, label: { ja: `使う`, en: `Enable` }, default: true },
		{
			key: `button`, type: `toggle`, label: { ja: `譜面の詳細にボタンを出す`, en: `Show a button in the chart details` }, default: true,
			note: { ja: `設定画面の i の中の「ChartRoll」`, en: `"ChartRoll" in the i (details) pane of the settings screen` },
		},
		{
			key: `color`, type: `select`, label: { ja: `ノートの色`, en: `Note color` }, default: `quant`,
			options: [
				{ value: `quant`, label: { ja: `拍の位置で色分け`, en: `By beat position` } },
				{ value: `lane`, label: { ja: `レーンの色`, en: `Lane color` } },
			],
		},
		{
			key: `look`, type: `select`, label: { ja: `ノートの見た目`, en: `Note appearance` }, default: `image`,
			note: { ja: `「プレイと同じ」は、設定画面で選んでいる ImgType の画像で描きます`, en: `"As in play" uses the images of the ImgType chosen on the settings screen` },
			options: [
				{ value: `image`, label: { ja: `プレイと同じ`, en: `As in play` } },
				{ value: `bar`, label: { ja: `横棒`, en: `Bars` } },
			],
		},
		{
			key: `dir`, type: `select`, label: { ja: `時間の向き`, en: `Time direction` }, default: `down`,
			options: [
				{ value: `down`, label: { ja: `上から下へ`, en: `Top to bottom` } },
				{ value: `up`, label: { ja: `下から上へ`, en: `Bottom to top` } },
			],
		},
	];

	// ---- ランチャーの規格: 宣言と登録 ----
	const def = {
		id: `chart-roll`,
		name: { ja: `譜面ロール`, en: `Chart roll` },
		version: `1.0.1`,
		description: {
			ja: `譜面を画面いっぱいの大きさで、小節線と拍の位置の色分けつきで見られます。BPM を推定し、手でも直せます。`,
			en: `Shows the chart full-screen with bar lines and notes colored by beat position. Estimates the BPM, which you can also correct by hand.`,
		},
		settings,
		values: Object.fromEntries(settings.map(s => [s.key, s.default])),
		actions: [{
			key: `open`, label: { ja: `譜面ロールを開く`, en: `Open the chart roll` },
			screens: [`option`, `scoreDetail`, `difSelector`], run: () => openRoll(),
		}],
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
	/** 譜面の詳細に MiniMap のある本体か */
	const isSupported = () => {
		try {
			return hasHooks && typeof g_detailObj === `object` && g_detailObj !== null
				&& typeof g_detailObj.miniMapParams === `object` && g_detailObj.miniMapParams !== null;
		} catch {
			return false;
		}
	};
	Object.defineProperty(def, `unsupported`, {
		enumerable: true,
		get: () => (isSupported() ? undefined
			: { ja: `譜面の詳細に MiniMap のある本体（Ver 50 ごろから）が要ります`, en: `Needs an engine with the MiniMap in the chart details (around Ver 50+)` }),
	});
	list.push(def);
	if (!hasHooks) {
		return;
	}

	const TAG = `[chart-roll]`;
	const BTN_ID = `lnkChartRoll`;
	const ROOT_ID = `chartRollOverlay`;
	const STORE_KEY = `danoni-chart-roll`;
	const STORE_MAX = 300;

	/* ============================================================
	 * 文字
	 * ============================================================ */

	const isJa = () => {
		try {
			return typeof g_localeObj === `undefined` || g_localeObj.val !== `En`;
		} catch {
			return true;
		}
	};
	const T = {
		title: [`譜面ロール`, `Chart roll`],
		close: [`閉じる（Esc）`, `Close (Esc)`],
		noData: [`この譜面のデータがまだありません。設定画面で譜面を選び直してから開いてください。`, `No data for this chart yet. Select the chart again in Settings, then open this.`],
		estimating: [`BPM を推定しています…`, `Estimating the BPM...`],
		fewNotes: [`ノートが少ないので推定できませんでした（BPM 120 にしています）`, `Too few notes to estimate (using BPM 120)`],
		auto: [`自動で推定した値`, `Estimated automatically`],
		manual: [`手で直した値（このブラウザに保存）`, `Corrected by hand (saved in this browser)`],
		unsaved: [`手で直した値（保存できませんでした。閉じると消えます）`, `Corrected by hand (could not be saved; lost when closed)`],
		stillSaved: [`前に直した値を消せませんでした（次に開くと戻ります）`, `The saved correction could not be removed (it will come back next time)`],
		segMax: [`区間が多いため、これ以上は分けられません`, `Too many sections to split further`],
		sections: [`区間`, `Sections`],
		section: [`区間`, `Section`],
		bpm: [`BPM`, `BPM`],
		anchor: [`拍の位置`, `Beat position`],
		beat1: [`1 拍`, `1 beat`],
		meter: [`拍子`, `Meter`],
		refit: [`合わせ直す`, `Fine-tune`],
		refitNote: [`いまの区間のノートに、BPM と拍の位置を細かく合わせ直します`, `Fine-tunes the BPM and beat position to the notes in this section`],
		reestimate: [`この区間を推定し直す`, `Re-estimate this section`],
		remove: [`区間を消す`, `Delete section`],
		cursor: [`カーソル`, `Cursor`],
		cursorHint: [`ロールをクリックすると、その時刻にカーソルを置きます`, `Click the roll to place the cursor`],
		split: [`ここで区間を分ける`, `Split here`],
		moveStart: [`区間の始まりをここに`, `Start section here`],
		offgrid: [`外れたノート`, `Off-grid notes`],
		prev: [`◀ 前`, `◀ Prev`],
		next: [`次 ▶`, `Next ▶`],
		view: [`表示`, `View`],
		colorQuant: [`拍の位置`, `Beat pos.`],
		colorLane: [`レーンの色`, `Lane color`],
		lookImage: [`プレイと同じ`, `As in play`],
		lookBar: [`横棒`, `Bars`],
		sub: [`補助線`, `Guides`],
		sub16: [`16 分`, `16th`],
		sub12: [`3 連`, `Triplet`],
		subNone: [`なし`, `None`],
		dirDown: [`上から下へ`, `Down`],
		dirUp: [`下から上へ`, `Up`],
		zoom: [`拡大`, `Zoom`],
		reset: [`推定に戻す`, `Back to estimate`],
		resetNote: [`手で直した値を消して、自動の推定に戻します`, `Discards your corrections and goes back to the estimate`],
		measure: [`小節`, `Bar`],
		beatOf: [`拍目`, `beat`],
		frames: [`フレーム`, `frames`],
		notes: [`ノート`, `notes`],
		legend: [`色`, `Colors`],
		off: [`外れ`, `Off`],
		keysHelp: [`↑↓ PgUp PgDn Home End: 動かす　＋ −: 拡大・縮小　Esc: 閉じる`, `↑↓ PgUp PgDn Home End: scroll   + -: zoom   Esc: close`],
		button: [`ChartRoll`, `ChartRoll`],
	};
	const tx = _k => T[_k][isJa() ? 0 : 1];

	/* ============================================================
	 * 譜面のデータ
	 * ============================================================ */

	const fps = () => {
		try {
			return typeof g_fps === `number` && g_fps > 0 ? g_fps : 60;
		} catch {
			return 60;
		}
	};
	const beatLen = _bpm => fps() * 60 / _bpm;
	const toBpm = _len => fps() * 60 / _len;

	/** 文字の中の最初の色（#rgb・#rrggbb） */
	const firstHex = _str => {
		const m = typeof _str === `string` ? _str.match(/#([0-9a-f]{6}|[0-9a-f]{3})\b/i) : null;
		if (m === null) {
			return null;
		}
		const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join(``) : m[1];
		return `#${h.toLowerCase()}`;
	};

	/** いま選んでいる譜面の、ノートの時刻（フレーム）とレーンの情報 */
	const readChart = (_scoreId = g_stateObj.scoreId) => {
		const scoreId = _scoreId;
		const params = g_detailObj.miniMapParams?.[scoreId];
		if (params === undefined || params === null || typeof params._scoreObj !== `object`) {
			return null;
		}
		const so = params._scoreObj;
		const keyNum = Number(params._keyNum) || (so.arrowData?.length ?? 0);
		const kPtn = params._keyCtrlPtn;
		const num = _v => Number.parseFloat(_v);
		const lanes = [];
		for (let j = 0; j < keyNum; j++) {
			const notes = (so.arrowData?.[j] ?? []).map(num).filter(Number.isFinite).sort((a, b) => a - b);
			const frzRaw = (so.frzData?.[j] ?? []).map(num);
			const frz = [];
			for (let k = 0; k + 1 < frzRaw.length; k += 2) {
				if (Number.isFinite(frzRaw[k]) && Number.isFinite(frzRaw[k + 1])) {
					frz.push([Math.min(frzRaw[k], frzRaw[k + 1]), Math.max(frzRaw[k], frzRaw[k + 1])]);
				}
			}
			let color = null;
			let label = `${j + 1}`;
			// ノートの画像（本体の createColorObject2 と同じ決まり）: stepRtn が数なら矢印をその角度に回す。
			// 文字なら「名前」か「名前:角度」（onigiri・giko・iyo・c・morara・monar・作品が足した画像）。塗りは名前＋Shadow
			let chara = `arrow`;
			let rot = 0;
			let shadow = ``;
			// フリーズアローの色（本体の frzColor＝[矢印, 帯, ヒット中の矢印, ヒット中の帯]・frzShadowColor＝[塗り, ヒット中の塗り]）
			let frzNormal = null;
			let frzBar = null;
			let frzShadow = ``;
			try {
				// `_0` の付かないほうが、キーコンフィグで選んでいるカラーグループ（プレイで使われる色）
				const cIdx = g_keyObj[`color${kPtn}`]?.[j] ?? g_keyObj[`color${kPtn}_0`]?.[j];
				color = firstHex(g_headerObj.setColor?.[cIdx]) ?? firstHex(g_dfColorObj?.setColorType2?.[cIdx]);
				shadow = typeof g_headerObj.setShadowColor?.[cIdx] === `string` ? g_headerObj.setShadowColor[cIdx] : ``;
				frzNormal = firstColor(g_headerObj.frzColor?.[cIdx]?.[0]);
				frzBar = firstColor(g_headerObj.frzColor?.[cIdx]?.[1]);
				const fsh = g_headerObj.frzShadowColor?.[cIdx]?.[0];
				frzShadow = typeof fsh === `string` ? fsh : ``;
			} catch {
				// 色が分からなければ灰色
			}
			try {
				const r = g_keyObj[`stepRtn${kPtn}`]?.[j];
				if (Number.isFinite(Number.parseFloat(r))) {
					rot = Number.parseFloat(r);
				} else if (typeof r === `string` && r !== ``) {
					const [name, deg] = r.split(`:`);
					chara = name;
					rot = Number.parseFloat(deg) || 0;
				}
			} catch {
				// 矢印のまま
			}
			try {
				const code = g_keyObj[`keyCtrl${kPtn}`]?.[j]?.[0];
				const name = typeof g_kCd === `object` ? g_kCd[code] : undefined;
				if (typeof name === `string` && name !== ``) {
					label = name.split(` `).join(``);
				}
			} catch {
				// 番号のまま
			}
			// 始点はノートとして並べる（色分けの対象）。
			// 本体は譜面の難易度を計算するとき（calcLevel）に、MiniMap に渡すのと同じ譜面データの矢印の並びへフリーズの始点を足す。
			// そのまま読むと始点を 2 回数える（凡例の数・推定の重み・外れたノートの数）ので、同じレーンのフリーズの始点と同じ時刻の矢印は除く
			// （同じレーン・同じ時刻に、矢印とフリーズの始点が両方あることは無い）
			const startSet = new Set(frz.map(f => f[0]));
			const taps = startSet.size > 0 ? notes.filter(t => !startSet.has(t)) : notes;
			lanes.push({
				notes: taps, frz, starts: frz.map(f => f[0]), color: color ?? `#aaaaaa`, label: label.slice(0, 6),
				chara, rot, shadow,
				frzNormal: frzNormal ?? color ?? `#aaaaaa`, frzBar: frzBar ?? frzNormal ?? color ?? `#aaaaaa`, frzShadow,
			});
		}
		const rings = [];
		try {
			const cols = Number(typeof g_ringObj === `object` ? g_ringObj.cols : 0);
			if (Array.isArray(so.ringData) && cols > 0) {
				for (let k = 0; k < so.ringData.length; k += cols) {
					const f = num(so.ringData[k]);
					if (Number.isFinite(f)) {
						rings.push(f);
					}
				}
			}
		} catch {
			// リングは無いものとする
		}
		rings.sort((a, b) => a - b);

		// 推定に使う時刻（同じ時刻はまとめ、同時に押す数を数える）
		const count = new Map();
		const add = _t => count.set(_t, (count.get(_t) ?? 0) + 1);
		lanes.forEach(l => {
			l.notes.forEach(add);
			l.starts.forEach(add);
		});
		rings.forEach(add);
		const times = [...count.keys()].sort((a, b) => a - b);
		const ends = lanes.flatMap(l => l.frz.map(f => f[1]));
		const all = times.concat(ends);
		// Math.min(...all) は、ノートがとても多いと（10 万ほど）引数の上限を超えて落ちる
		const first = all.reduce((a, b) => Math.min(a, b), all[0] ?? 0);
		const last = all.reduce((a, b) => Math.max(a, b), all[0] ?? 0);

		let title = ``;
		try {
			const name = g_headerObj.musicTitles?.[g_headerObj.musicNos?.[scoreId] ?? 0] ?? g_headerObj.musicTitle ?? ``;
			title = `${name} / ${g_headerObj.keyLabels?.[scoreId] ?? keyNum}key ${g_headerObj.difLabels?.[scoreId] ?? ``}`.trim();
		} catch {
			title = ``;
		}
		// 譜面の見分け（ノートの数・長さ・時刻の和）。保存した補正を、違う譜面に当てないため。
		// 時刻は、最初のノートからの差で見る。本体は、遊ぶ人の Adjustment（整数の分）を全部のノートのフレームに足すので、
		// そのままの時刻で見分けると、Adjustment を変えただけで「違う譜面」になり、保存した値が出なくなる
		// 和だけだと、時刻を少し変えた譜面が同じ値になることがあるので、並びごと混ぜる
		let h1 = 5381;
		let h2 = 52711;
		let sumAbs = 0;
		times.forEach((t, i) => {
			const d = Math.round((t - first) * 10);
			h1 = (Math.imul(h1, 33) ^ d) | 0;
			h2 = (Math.imul(h2, 65599) + d) | 0;
			sumAbs = (sumAbs + Math.round(t * 10) * ((i % 97) + 1)) % 1000000007;
		});
		const sig = `n${times.length}-${Math.round(last - first)}-${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}`;
		// 1.0.0 の見分け（そのままの時刻）。1.0.0 で保存した値を読むためだけに使う
		const sigAbs = `${times.length}-${Math.round(first)}-${Math.round(last)}-${sumAbs}`;
		return { scoreId, keyNum, lanes, rings, times, count, first, last, title, sig, sigAbs };
	};

	/* ============================================================
	 * BPM の推定
	 * ============================================================
	 * 1 拍の中の位置を、粗い順に「級」に分ける（その点がほかの粗い級に含まれないもの）。
	 * 各級に「ノートがそこに来やすさ」を決め、ノートの時刻の当てはまり（対数尤度）で BPM と拍の位置を比べる。
	 * ほとんどのノートは 32 分か 48 分までにある、という前提（それより細かい位置は「外れ」）。
	 */
	const CLASSES = [
		{ L: 1, pts: [0], m: 0.30 },
		{ L: 2, pts: [1 / 2], m: 0.25 },
		{ L: 4, pts: [1 / 4, 3 / 4], m: 0.25 },
		{ L: 3, pts: [1 / 3, 2 / 3], m: 0.06 },
		{ L: 6, pts: [1 / 6, 5 / 6], m: 0.03 },
		{ L: 8, pts: [1 / 8, 3 / 8, 5 / 8, 7 / 8], m: 0.06 },
		{ L: 12, pts: [1 / 12, 5 / 12, 7 / 12, 11 / 12], m: 0.03 },
	];
	const POINTS = CLASSES.flatMap(c => c.pts.map(p => ({ p, w: c.m / c.pts.length })));
	const EPS = 0.02;
	const SIGMA = 0.5;
	const NORM = 1 / (SIGMA * Math.sqrt(2 * Math.PI));

	/** 1 つのノートの当てはまり（拍の長さ _len フレーム・拍の位置 _phi） */
	const noteLL = (_t, _len, _phi) => {
		let u = (_t - _phi) / _len;
		u -= Math.floor(u);
		let lr = EPS;
		for (const pt of POINTS) {
			let d = Math.abs(u - pt.p);
			if (d > 0.5) {
				d = 1 - d;
			}
			const r = d * _len;
			if (r < 3 * SIGMA) {
				lr += pt.w * _len * NORM * Math.exp(-r * r / (2 * SIGMA * SIGMA));
			}
		}
		return Math.log(lr);
	};
	const sumLL = (_ts, _len, _phi) => _ts.reduce((s, t) => s + noteLL(t, _len, _phi), 0);

	/** 間隔（となりどうし〜6 つ先）から、BPM の候補を挙げる（拍の位置に関係なく比べられる） */
	const bpmCandidates = _ts => {
		// 同じ間隔はまとめて数える（時刻は整数フレームなので、間隔の種類は少ない）
		const hist = new Map();
		for (let i = 0; i < _ts.length; i++) {
			for (let j = i + 1; j < Math.min(i + 7, _ts.length) && _ts[j] - _ts[i] <= 200; j++) {
				const d = _ts[j] - _ts[i];
				hist.set(d, (hist.get(d) ?? 0) + 1);
			}
		}
		if (hist.size === 0) {
			return [];
		}
		const ds = [...hist.entries()];
		const LV = [[1, 1], [2, 0.8], [4, 0.6], [3, 0.35], [6, 0.25]];
		const scores = [];
		for (let bpm = 60; bpm <= 300.001; bpm += 0.2) {
			const len = beatLen(bpm);
			let s = 0;
			for (const [d, c] of ds) {
				let best = 0;
				for (const [L, w] of LV) {
					const g = len / L;
					const k = Math.round(d / g);
					if (k >= 1) {
						const r = d - k * g;
						const v = w * Math.exp(-r * r / 0.72);
						if (v > best) {
							best = v;
						}
					}
				}
				s += c * best;
			}
			scores.push([bpm, s]);
		}
		const peaks = scores.filter((v, i) => (i === 0 || v[1] >= scores[i - 1][1]) && (i === scores.length - 1 || v[1] > scores[i + 1][1]));
		return peaks.sort((a, b) => b[1] - a[1]).slice(0, 6).map(p => p[0]);
	};

	/** 拍の長さを決めて、いちばん当てはまる拍の位置を探す */
	const bestPhase = (_ts, _len) => {
		const sample = _ts.length > 400 ? _ts.filter((_, i) => i % Math.ceil(_ts.length / 400) === 0) : _ts;
		const steps = Math.max(Math.ceil(_len / 0.2), 8);
		let best = { phi: 0, ll: -Infinity };
		for (let k = 0; k < steps; k++) {
			const phi = _ts[0] + k * _len / steps;
			const ll = sumLL(sample, _len, phi);
			if (ll > best.ll) {
				best = { phi, ll };
			}
		}
		return best.phi;
	};

	/**
	 * 割り当ての許容（フレーム）。4 分・8 分・16 分は広め（2 フレームまで）にして、序盤だけ整数の拍の長さ
	 * （例: 128.5 BPM の譜面で 28 フレーム）がぴったり合ってしまう所から抜け出せるようにする
	 */
	const assignTol = (_len, _L) => ([1, 2, 4].includes(_L) ? Math.min(2, _len / _L / 4) : Math.min(1, _len / _L / 4));

	/** ノートを近い拍の位置（16 分・3 連まで）に割り当てて、拍の長さと位置を最小二乗で合わせ直す */
	const refine = (_ts, _len, _phi, _iters = 3) => {
		let len = _len;
		let phi = _phi + _len * Math.floor((_ts[0] - _phi) / _len);
		for (let it = 0; it < _iters + 2; it++) {
			// 最後の 2 回は狭い許容で（合わせ終わったあとは、ほかの拍のノートを混ぜない）
			const tight = it >= _iters;
			const xs = [];
			const ys = [];
			for (const t of _ts) {
				const u = (t - phi) / len;
				const base = Math.floor(u);
				const f = u - base;
				for (const L of [1, 2, 4, 3, 6]) {
					const b = Math.round(f * L) / L;
					if (Math.abs(f - b) * len <= (tight ? Math.min(0.75, len / L / 4) : assignTol(len, L))) {
						xs.push(base + b);
						ys.push(t);
						break;
					}
				}
			}
			if (xs.length < 4) {
				break;
			}
			const n = xs.length;
			const mx = xs.reduce((a, b) => a + b, 0) / n;
			const my = ys.reduce((a, b) => a + b, 0) / n;
			let sxx = 0;
			let sxy = 0;
			for (let i = 0; i < n; i++) {
				sxx += (xs[i] - mx) ** 2;
				sxy += (xs[i] - mx) * (ys[i] - my);
			}
			if (sxx < 1) {
				break;
			}
			const newLen = sxy / sxx;
			if (!(newLen > 0) || Math.abs(newLen - len) / len > 0.02) {
				break;
			}
			len = newLen;
			phi = my - newLen * mx;
		}
		return { len, phi };
	};

	/** 拍の位置だけを合わせ直す（拍の長さは決まっているとき） */
	const refinePhase = (_ts, _len, _phi) => {
		let phi = _phi;
		for (let it = 0; it < 2; it++) {
			let s = 0;
			let n = 0;
			for (const t of _ts) {
				const u = (t - phi) / _len;
				const base = Math.floor(u);
				const f = u - base;
				for (const L of [1, 2, 4, 3, 6]) {
					const b = Math.round(f * L) / L;
					if (Math.abs(f - b) * _len <= assignTol(_len, L)) {
						s += t - (base + b) * _len;
						n++;
						break;
					}
				}
			}
			if (n === 0) {
				break;
			}
			const est = s / n;
			phi = est + _len * Math.round((phi - est) / _len);
		}
		return phi;
	};

	/**
	 * 区切りのよい BPM（整数・0.5・0.25・0.1）で同じくらい当てはまるなら、そちらにする。
	 * 整数フレームに丸めた譜面では、最小二乗の答えが丸めのぎざぎざに引っぱられて少しずれる（0.05 BPM ほど）ので、
	 * 1 ノートあたり少しの当てはまりの差なら、区切りのよいほうを取る
	 */
	const SNAP_ALLOW = { 1: 0.06, 0.5: 0.05, 0.25: 0.04, 0.1: 0.03 };
	const snapBpm = (_ts, _len, _phi) => {
		const bpm = toBpm(_len);
		const ll = sumLL(_ts, _len, _phi);
		for (const unit of [1, 0.5, 0.25, 0.1]) {
			const allow = Math.max(2, SNAP_ALLOW[unit] * _ts.length);
			const s = Math.round(bpm / unit) * unit;
			if (Math.abs(s - bpm) > 0.06 || s <= 0) {
				continue;
			}
			const len = beatLen(s);
			const phi = refinePhase(_ts, len, _phi);
			if (sumLL(_ts, len, phi) >= ll - allow) {
				return { len, phi };
			}
		}
		return { len: _len, phi: _phi };
	};

	const FAMILY = [1, 2, 1 / 2, 3 / 2, 2 / 3, 4 / 3, 3 / 4];
	/** BPM のなりやすさ（150 を中心に、1 オクターブを幅とする）。1 ノートあたりの重み */
	const logPrior = _bpm => -((Math.log2(_bpm / 150)) ** 2) / 2;
	const PRIOR_W = 2;

	/** いくつかのノートから、いちばん当てはまる BPM と拍の位置 */
	const bestFit = _ts => {
		if (_ts.length < 6) {
			return null;
		}
		const cands = [];
		bpmCandidates(_ts).forEach(b => FAMILY.forEach(f => {
			const v = b * f;
			if (v >= 40 && v <= 400 && !cands.some(c => Math.abs(c - v) / v < 0.003)) {
				cands.push(v);
			}
		}));
		let best = null;
		for (const bpm of cands) {
			const len0 = beatLen(bpm);
			const r = refine(_ts, len0, bestPhase(_ts, len0));
			// 半分・倍の BPM はノートの位置だけでは見分けにくいので、よくある BPM（150 の近く）を少し優先する
			const ll = sumLL(_ts, r.len, r.phi) + _ts.length * PRIOR_W * logPrior(toBpm(r.len));
			if (best === null || ll > best.ll) {
				best = { len: r.len, phi: r.phi, ll };
			}
		}
		if (best === null) {
			return null;
		}
		// 遅すぎる BPM は倍にする（8 分までの譜面は、半分の BPM でも同じくらい当てはまるため）
		while (toBpm(best.len) < 90) {
			best.len /= 2;
		}
		return best;
	};

	const meanLL = (_ts, _i0, _i1, _len, _phi) => {
		let s = 0;
		for (let i = _i0; i < _i1; i++) {
			s += noteLL(_ts[i], _len, _phi);
		}
		return _i1 > _i0 ? s / (_i1 - _i0) : 0;
	};

	/**
	 * 新しい拍が、前の拍の仲間か（仲間なら区切りではない）。
	 * 拍の長さの比が 1・2・4・3・3/2・4/3（とその逆数）のどれかで、新しい拍が前の拍の 16 分・3 連の位置に乗るとき
	 */
	const RATIOS = [1, 2, 1 / 2, 4, 1 / 4, 3, 1 / 3, 3 / 2, 2 / 3, 4 / 3, 3 / 4];
	const compatible = (_len, _phi, _len2, _phi2, _t0, _t1) => {
		if (!RATIOS.some(r => Math.abs(_len2 / _len - r) / r < 0.003)) {
			return false;
		}
		// ほぼ同じ BPM でも、拍の位置が 16 分・3 連の位置からずれていれば区切り（曲の途中で拍の位置だけがずれる譜面がある）。
		// BPM が少しずれていただけのときは、この前に合わせ直しで直っている。直らずに区切っても、あとでまとめる
		const k0 = Math.ceil((_t0 - _phi2) / _len2);
		const k1 = Math.min(Math.floor((_t1 - _phi2) / _len2), k0 + 64);
		let ok = 0;
		let all = 0;
		for (let k = k0; k <= k1; k++) {
			const t = _phi2 + k * _len2;
			let u = (t - _phi) / _len;
			u -= Math.floor(u);
			const d = Math.min(...[0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1].map(p => Math.abs(u - p))) * _len;
			if (d <= 0.75) {
				ok++;
			}
			all++;
		}
		return all === 0 || ok / all >= 0.9;
	};

	/** これより下の当てはまりのノートは「外れ」（拍の点から 1.5 フレームほど離れている） */
	const BAD_LL = Math.log(EPS) + 1;

	/** 粗い位置（既定は 4 分・8 分・16 分・3 連）にあるか */
	const onCoarse = (_t, _len, _phi, _Ls = [1, 2, 4, 3]) => {
		const u = (_t - _phi) / _len;
		const f = u - Math.floor(u);
		const tol = Math.min(0.75, _len / 24);
		return _Ls.some(L => Math.abs(f - Math.round(f * L) / L) * _len <= tol);
	};

	/**
	 * 区切りの位置: _lo〜_hi のノートを、そこまでを前の拍・そこからを新しい拍で数えて、合計がいちばん当てはまる所。
	 * 新しい拍は、区切りから後のノートで合わせ直して、もう一度探す（短い窓で決めた拍の長さを遠くまで延ばすとずれるため）
	 */
	const splitAt = (_ts, _lo, _hi, _len, _phi, _alt) => {
		let alt = { len: _alt.len, phi: _alt.phi };
		let bestK = _hi;
		for (let it = 0; it < 2; it++) {
			const m = _hi - _lo;
			// pre[j]: _lo から j 個を前の拍で数えた合計。suf[j]: j 個目から後を新しい拍で数えた合計
			const pre = new Array(m + 1).fill(0);
			const suf = new Array(m + 1).fill(0);
			for (let j = 0; j < m; j++) {
				pre[j + 1] = pre[j] + noteLL(_ts[_lo + j], _len, _phi);
			}
			for (let j = m - 1; j >= 0; j--) {
				suf[j] = suf[j + 1] + noteLL(_ts[_lo + j], alt.len, alt.phi);
			}
			let bestS = -Infinity;
			for (let j = 0; j <= m; j++) {
				if (pre[j] + suf[j] > bestS) {
					bestS = pre[j] + suf[j];
					bestK = _lo + j;
				}
			}
			if (it === 0 && _hi - bestK >= 6) {
				alt = refine(_ts.slice(bestK, _hi), alt.len, alt.phi);
			}
		}
		return bestK;
	};

	/** 推定の窓: 最大 48 個・900 フレーム（少なくとも 12 個） */
	const windowEnd = (_ts, _i0) => {
		let i = _i0;
		while (i < _ts.length && (i - _i0 < 12 || (i - _i0 < 48 && _ts[i] - _ts[_i0] <= 900))) {
			i++;
		}
		return i;
	};

	/** 小節の頭: 拍の頭のノート（同時押しは数を重く）が多い位置を 1 拍目にする */
	const pickBar = (_chart, _ts, _len, _phi, _beats) => {
		const w = new Array(_beats).fill(0);
		for (const t of _ts) {
			const u = (t - _phi) / _len;
			const k = Math.round(u);
			if (Math.abs(u - k) * _len <= 0.8) {
				w[((k % _beats) + _beats) % _beats] += _chart.count.get(t) ?? 1;
			}
		}
		const best = w.indexOf(Math.max(...w));
		let anchor = _phi + best * _len;
		const bar = _len * _beats;
		// 最初のノートを含む小節の頭へ
		anchor += bar * Math.floor((_ts[0] - anchor + 1) / bar);
		return anchor;
	};

	/**
	 * 区間を延ばしながらの合わせ直しと当てはまりは、直前の FIT_MAX 個だけで見る。それより長くなったら、合わせ直しは FIT_STEP 個ごと。
	 * 毎回、区間の頭から全部を数えると、ノートの数の 2 乗で重くなり、とても長い譜面で画面が止まる
	 */
	const FIT_MAX = 4096;
	const FIT_STEP = 256;

	/** 譜面全体を推定する。返すのは区間の並び { from, anchor, bpm, beats } */
	const estimate = _chart => {
		const ts = _chart.times;
		const n = ts.length;
		const fallback = [{ from: null, anchor: ts[0] ?? 0, bpm: 120, beats: 4 }];
		if (n < 6) {
			return { segs: fallback, ok: false };
		}
		const parts = [];
		let i0 = 0;
		while (i0 < n) {
			const w1 = windowEnd(ts, i0);
			const fit = w1 - i0 >= 6 ? bestFit(ts.slice(i0, w1)) : null;
			if (fit === null) {
				// 最後の少しのノートは、前の区間のまま
				if (parts.length === 0) {
					return { segs: fallback, ok: false };
				}
				parts[parts.length - 1].i1 = n;
				break;
			}
			let { len, phi } = refine(ts.slice(i0, w1), fit.len, fit.phi);
			let end = w1;
			let next = n;
			let fitAt = end;
			const from = _end => Math.max(i0, _end - FIT_MAX);
			// 比べる基準: 当てはまりのよかった所の平均（合わないノートを取り込んで下がった平均では比べない）
			let ref = meanLL(ts, i0, end, len, phi);
			// 区切りでなかったあとは、しばらく調べ直さない（推定し直しが重いため）。曲の最後のかたまりだけは必ず調べる
			let cool = 0;
			while (end < n) {
				let cEnd = Math.min(end + 16, n);
				// 最後の少しのノートは、前のかたまりに入れて調べる（曲の終わりの BPM の変化を見落とさない）
				if (n - cEnd < 8) {
					cEnd = n;
				}
				const cm = meanLL(ts, end, cEnd, len, phi);
				if (cm >= ref - 0.9) {
					ref = Math.max(ref, meanLL(ts, from(cEnd), cEnd, len, phi));
				} else if (cEnd - end >= 8 && (cool-- <= 0 || cEnd === n)) {
					// まず、BPM が少しずれていただけか（ここまでを合わせ直すと、前を崩さずにこのかたまりも合う）
					const r = refine(ts.slice(from(cEnd), cEnd), len, phi);
					if (meanLL(ts, end, cEnd, r.len, r.phi) >= ref - 0.9
						&& meanLL(ts, from(end), end, r.len, r.phi) >= meanLL(ts, from(end), end, len, phi) - 0.2) {
						({ len, phi } = r);
						end = cEnd;
						fitAt = end;
						continue;
					}
					const w2 = windowEnd(ts, end);
					const alt = bestFit(ts.slice(end, w2));
					// 前の拍で外れのノートが多いなら、仲間の BPM（4/3 倍など）でも区切る
					let bad = 0;
					for (let i = end; i < cEnd; i++) {
						if (noteLL(ts[i], len, phi) < BAD_LL) {
							bad++;
						}
					}
					let related = bad < 0.25 * (cEnd - end) && alt !== null
						&& compatible(len, phi, alt.len, alt.phi, ts[end], ts[w2 - 1]);
					const same = alt !== null && Math.abs(alt.len / len - 1) < 0.003;
					if (related && (same || [4 / 3, 3 / 4, 3 / 2, 2 / 3].some(r => Math.abs(alt.len / len - r) / r < 0.003))) {
						// 4/3・3/2 の仲間は、この先（64 個まで）で新しい拍のほうが粗い位置（4 分・8 分・16 分・3 連）の
						// ノートがはっきり多いなら区切る（例: 191 → 143.25 → 191 の戻り。191 の 8 分は 143.25 の 32 分の位置になる）。
						// 同じ BPM（拍の位置だけがずれる）は、3 連を除いて数える（1/3 拍ずれると、前の拍では 3 連の位置に乗るため）。
						// 倍・3 倍は調べない（32 分・6 連の連打を、BPM の変化と取り違えないため）
						const Ls = same ? [1, 2, 4] : [1, 2, 4, 3];
						const e2 = Math.min(n, end + 64);
						const ax = refine(ts.slice(end, e2), alt.len, alt.phi);
						let cOld = 0;
						let cAlt = 0;
						for (let i = end; i < e2; i++) {
							cOld += onCoarse(ts[i], len, phi, Ls) ? 1 : 0;
							cAlt += onCoarse(ts[i], ax.len, ax.phi, Ls) ? 1 : 0;
						}
						if (cAlt - cOld >= 0.3 * (e2 - end)) {
							related = false;
						}
					}
					if (alt !== null && !related && meanLL(ts, end, cEnd, alt.len, alt.phi) > cm + 0.8) {
						next = Math.max(splitAt(ts, Math.max(i0 + 4, end - 64), cEnd, len, phi, alt), i0 + 4);
						break;
					}
					// 別の BPM の候補があったのに決めきれなかった（かたまりの途中で変わったなど）ときは、次のかたまりでも調べる
					cool = alt !== null && !related ? 0 : 3;
				}
				end = cEnd;
				if (end - i0 <= FIT_MAX || end - fitAt >= FIT_STEP) {
					({ len, phi } = refine(ts.slice(from(end), end), len, phi));
					fitAt = end;
				}
			}
			const i1 = Math.min(next, n);
			if (i1 - i0 > FIT_MAX) {
				// 最後に一度だけ、区間の全部で合わせる
				({ len, phi } = refine(ts.slice(i0, i1), len, phi));
			}
			parts.push({ i0, i1, len, phi });
			i0 = i1;
		}
		// 同じ BPM で拍もそろう、となりの区間はまとめる（区切りの見立て違い。まとめたほうが BPM も細かく合う）
		const merged = [];
		for (const p of parts) {
			const q = merged[merged.length - 1];
			if (q !== undefined && Math.abs(q.len - p.len) / q.len < 0.003) {
				const both = ts.slice(q.i0, p.i1);
				const r = refine(both, q.len, q.phi, 6);
				const apart = sumLL(ts.slice(q.i0, q.i1), q.len, q.phi) + sumLL(ts.slice(p.i0, p.i1), p.len, p.phi);
				if (sumLL(both, r.len, r.phi) >= apart - Math.max(2, 0.02 * both.length)) {
					merged[merged.length - 1] = { i0: q.i0, i1: p.i1, len: r.len, phi: r.phi };
					continue;
				}
			}
			merged.push(p);
		}
		parts.length = 0;
		// push(...merged) は、区間がとても多いと引数の上限を超えて落ちる
		merged.forEach(p => parts.push(p));
		// 倍・半分の BPM を、区間のノート全体で比べ直す（BPM は最初の窓で決まるので、序盤がまばらな譜面で迷うことがある）
		parts.forEach(p => {
			const ts2 = ts.slice(p.i0, p.i1);
			const score = (_len, _phi) => sumLL(ts2, _len, _phi) + ts2.length * PRIOR_W * logPrior(toBpm(_len));
			let best = { len: p.len, phi: p.phi, s: score(p.len, p.phi) };
			for (const [len, phi] of [[p.len / 2, p.phi], [p.len * 2, p.phi], [p.len * 2, p.phi + p.len]]) {
				const bpm = toBpm(len);
				if (bpm >= 90 && bpm <= 400) {
					const s = score(len, phi);
					if (s > best.s) {
						best = { len, phi, s };
					}
				}
			}
			p.len = best.len;
			p.phi = best.phi;
		});
		const segs = parts.map((p, s) => {
			const ts2 = ts.slice(p.i0, p.i1);
			const snapped = snapBpm(ts2, p.len, p.phi);
			const beats = 4;
			const anchor = pickBar(_chart, ts2, snapped.len, snapped.phi, beats);
			let from = null;
			if (s > 0) {
				// 前の区間の最後のノートより後で、この区間の最初のノート以前の拍。無ければ間
				const prev = ts[p.i0 - 1];
				const cur = ts[p.i0];
				const beat = snapped.phi + snapped.len * Math.floor((cur - snapped.phi) / snapped.len + 1e-6);
				from = beat > prev + 0.5 ? beat : (prev + cur) / 2;
			}
			return { from, anchor, bpm: toBpm(snapped.len), beats };
		});
		return { segs, ok: true };
	};

	/** 推定の控え（譜面の見分けごと。小節の頭は同時押しの数で決めるので、時刻が同じでも数が違えば別に控える） */
	const estCache = new Map();
	const estimateCached = _chart => {
		const key = _chart.times.map(t => `${t}:${_chart.count.get(t) ?? 1}`).join(`,`);
		if (!estCache.has(key)) {
			estCache.set(key, estimate(_chart));
		}
		return estCache.get(key);
	};

	/** 外れ（0）と、細かい位置（32 分・48 分・24 分）のノートの数 */
	const gridStats = (_segs, _ts) => {
		let off = 0;
		let fine = 0;
		_ts.forEach(t => {
			const L = classify(_segs, t).L;
			if (L === 0) {
				off++;
			} else if (L === 8 || L === 12 || L === 6) {
				fine++;
			}
		});
		return { off, fine };
	};

	/**
	 * 同じ曲のほかの譜面と合わせる。同じ曲でいちばんノートの多い譜面の推定で、この譜面のノートも
	 * 外れや細かい位置を増やさずに説明できるなら、そちらを使う（ノートの少ない譜面は、半分・3/4 の BPM と見分けにくいため。
	 * 難易度・キーどうしで BPM と小節の番号もそろう）
	 */
	const estimateBest = _chart => {
		const own = estimateCached(_chart);
		let ids = [];
		try {
			const music = g_headerObj.musicNos?.[_chart.scoreId];
			ids = Object.keys(g_detailObj.miniMapParams).map(Number)
				.filter(id => id !== _chart.scoreId && (music === undefined || g_headerObj.musicNos?.[id] === music));
		} catch {
			ids = [];
		}
		const big = ids.map(id => {
			try {
				return readChart(id);
			} catch {
				return null;
			}
		}).filter(c => c !== null && c.times.length >= 40
			&& (c.times.length > _chart.times.length || (c.times.length === _chart.times.length && c.scoreId < _chart.scoreId)))
			.sort((a, b) => b.times.length - a.times.length || a.scoreId - b.scoreId)[0];
		if (big === undefined) {
			return own;
		}
		const other = estimateCached(big);
		if (!other.ok) {
			return own;
		}
		const n = _chart.times.length;
		const a = gridStats(own.segs, _chart.times);
		const b = gridStats(other.segs, _chart.times);
		if (b.off <= Math.max(a.off, Math.ceil(0.02 * n)) && b.fine <= a.fine + Math.ceil(0.05 * n)) {
			return { segs: other.segs.map(x => ({ ...x })), ok: true, fromId: big.scoreId };
		}
		return own;
	};

	/* ============================================================
	 * 区間（BPM・拍の位置・拍子）
	 * ============================================================ */

	const segLen = _s => beatLen(_s.bpm);
	const segIndexAt = (_segs, _t) => {
		let idx = 0;
		for (let i = 1; i < _segs.length; i++) {
			if (_segs[i].from <= _t) {
				idx = i;
			}
		}
		return idx;
	};
	const segEnd = (_segs, _i) => (_i + 1 < _segs.length ? _segs[_i + 1].from : Infinity);
	const segStart = (_segs, _i) => (_i === 0 ? -Infinity : _segs[_i].from);

	/** 時刻の、拍の中の位置の級（1・2・4・3・8・6・12。外れは 0） */
	const ORDER = [1, 2, 4, 3, 8, 6, 12];
	const classify = (_segs, _t) => {
		const s = _segs[segIndexAt(_segs, _t)];
		const len = segLen(s);
		const u = (_t - s.anchor) / len;
		const base = Math.floor(u);
		const f = u - base;
		for (const L of ORDER) {
			const k = Math.round(f * L);
			if (Math.abs(f - k / L) * len <= Math.min(0.75, len / L / 3)) {
				return { L, beat: base + k / L };
			}
		}
		return { L: 0, beat: u };
	};

	/** 小節の番号（区間ごとに小節を数え直さず、続けて数える） */
	const barNumbering = _segs => {
		const info = [];
		_segs.forEach((s, i) => {
			const bar = segLen(s) * s.beats;
			if (i === 0) {
				info.push({ n0: 0, first: 1 });
				return;
			}
			const p = _segs[i - 1];
			const pBar = segLen(p) * p.beats;
			const nLast = Math.ceil((s.from - p.anchor) / pBar - 1e-9) - 1;
			const lastNo = info[i - 1].first + (nLast - info[i - 1].n0);
			info.push({ n0: Math.ceil((s.from - s.anchor) / bar - 1e-9), first: lastNo + 1 });
		});
		return info;
	};

	const normalizeSegs = _segs => {
		const out = _segs.filter((s, i) => i === 0 || Number.isFinite(s.from)).map(s => ({ ...s }));
		out[0].from = null;
		const rest = out.slice(1).sort((a, b) => a.from - b.from);
		const res = [out[0]];
		rest.forEach(s => {
			const prev = res[res.length - 1];
			if (prev.from === null || s.from > prev.from + 0.5) {
				res.push(s);
			}
		});
		return res;
	};

	/* ============================================================
	 * 保存（このページのこの譜面ごと・手で直した値だけ）
	 * ============================================================ */

	const storeKey = _chart => `${location.pathname}#${_chart.scoreId}#${_chart.sig}`;
	const storeKeyOld = _chart => `${location.pathname}#${_chart.scoreId}#${_chart.sigAbs}`;
	/** 保存した値のフレームの上限（これより外は、壊れた値として捨てる。とても大きい値は、線を引く繰り返しが終わらなくなる） */
	const FRAME_LIMIT = 1e7;
	const readStore = () => {
		try {
			const raw = JSON.parse(localStorage.getItem(STORE_KEY) ?? `{}`);
			// 配列だと、名前で入れた値が JSON に残らず、保存したつもりで消える
			return raw !== null && typeof raw === `object` && raw.items !== null && typeof raw.items === `object` && !Array.isArray(raw.items) ? raw : { v: 1, items: {} };
		} catch {
			return { v: 1, items: {} };
		}
	};
	/** 保存できる区間の数（読むときも、これより多いものは壊れた値として捨てる） */
	const SEG_MAX = 1000;
	const cleanSegs = _raw => {
		if (!Array.isArray(_raw) || _raw.length === 0 || _raw.length > SEG_MAX) {
			return null;
		}
		const segs = [];
		for (const [i, s] of _raw.entries()) {
			if (s === null || typeof s !== `object`) {
				return null;
			}
			const bpm = Number(s.bpm);
			const anchor = Number(s.anchor);
			const beats = Number(s.beats);
			const from = i === 0 ? null : Number(s.from);
			if (!(bpm >= 10 && bpm <= 2000) || !(Math.abs(anchor) <= FRAME_LIMIT) || !Number.isInteger(beats) || beats < 1 || beats > 16
				|| (i > 0 && !(Math.abs(from) <= FRAME_LIMIT))) {
				return null;
			}
			segs.push({ from, anchor, bpm, beats });
		}
		return normalizeSegs(segs);
	};
	/**
	 * 保存した値を読む。フレームは保存したときのもの（そのときの最初のノートの位置 base と一緒に残す）なので、
	 * いまの最初のノートの位置との差だけずらす（Adjustment を変えても、同じ拍の位置に出す）
	 */
	const loadSaved = _chart => {
		const items = readStore().items;
		const item = items[storeKey(_chart)];
		if (item === null || typeof item !== `object`) {
			// 1.0.0 の保存（Adjustment が同じなら、そのまま当たる）
			return cleanSegs(items[storeKeyOld(_chart)]?.segs);
		}
		const base = Number(item.base);
		const shift = Number.isFinite(base) && Math.abs(base) <= FRAME_LIMIT ? _chart.first - base : 0;
		if (!Array.isArray(item.segs) || shift === 0) {
			return cleanSegs(item.segs);
		}
		return cleanSegs(item.segs.map(s => (s === null || typeof s !== `object` ? s
			: { ...s, anchor: Number(s.anchor) + shift, from: s.from === null || s.from === undefined ? s.from : Number(s.from) + shift })));
	};
	/** 保存する（_segs が null なら消す）。保存できたら true */
	const writeSaved = (_chart, _segs) => {
		if (_segs !== null && _segs.length > SEG_MAX) {
			return false;
		}
		try {
			const st = readStore();
			delete st.items[storeKeyOld(_chart)];
			if (_segs === null) {
				delete st.items[storeKey(_chart)];
			} else {
				st.items[storeKey(_chart)] = {
					at: Date.now(),
					base: Math.round(_chart.first * 1000) / 1000,
					segs: _segs.map(s => ({ from: s.from, anchor: Math.round(s.anchor * 1000) / 1000, bpm: Math.round(s.bpm * 10000) / 10000, beats: s.beats })),
				};
			}
			const keys = Object.keys(st.items);
			if (keys.length > STORE_MAX) {
				keys.sort((a, b) => (st.items[a].at ?? 0) - (st.items[b].at ?? 0)).slice(0, keys.length - STORE_MAX).forEach(k => delete st.items[k]);
			}
			localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, items: st.items }));
			return true;
		} catch (e) {
			console.warn(`${TAG} 保存できませんでした`, e);
			return false;
		}
	};

	/* ============================================================
	 * 画面
	 * ============================================================ */

	const QCOLOR = { 1: `#ff4d4d`, 2: `#4d8dff`, 4: `#ffd84d`, 3: `#c065ff`, 8: `#ff9a3c`, 6: `#ff8ad0`, 12: `#3fd8b8`, 0: `#8a8a8a` };
	const QNAME = {
		1: [`4 分`, `4th`], 2: [`8 分`, `8th`], 4: [`16 分`, `16th`], 3: [`12 分（3 連）`, `12th`],
		8: [`32 分`, `32nd`], 6: [`24 分`, `24th`], 12: [`48 分`, `48th`], 0: [`外れ`, `Off-grid`],
	};
	const AXIS_W = 64;
	const HEAD_H = 24;
	const PAD = 48;
	/** 右の BPM の欄 */
	const BPM_W = 64;
	/** レーンの幅の下限・操作の欄の幅 */
	const LANE_MIN = 12;
	const PANEL_W = 340;

	const ui = {
		root: null, body: null, scroller: null, spacer: null, canvas: null, panel: null,
		chart: null, segs: [], auto: [], autoOk: true, autoFrom: null, manual: false, saveFailed: false, renderSoon: false, pressing: false, sel: 0, cursor: null,
		zoom: 2.5, dir: `down`, color: `quant`, look: `image`, sub: `16`, frzShadowBase: `#000000`,
		laneW: 30, ringW: 0, t0: 0, t1: 0, q: [], qRing: [], offTimes: [], qCount: {},
		raf: 0, onKey: null, onResize: null, onRelease: null,
	};

	const el = (_tag, _style = {}, _text = null) => {
		const e = document.createElement(_tag);
		Object.assign(e.style, _style);
		if (_text !== null) {
			e.textContent = _text;
		}
		return e;
	};
	const BTN_STYLE = {
		font: `inherit`, fontSize: `12px`, padding: `3px 8px`, margin: `2px 3px 2px 0`, border: `1px solid #3a4560`,
		borderRadius: `5px`, background: `#1b2232`, color: `#dfe6f5`, cursor: `pointer`,
	};
	const button = (_text, _fn, _title = ``) => {
		const b = el(`button`, BTN_STYLE, _text);
		b.type = `button`;
		if (_title !== ``) {
			b.title = _title;
		}
		b.addEventListener(`click`, ev => {
			ev.preventDefault();
			_fn();
		});
		return b;
	};
	const row = (..._children) => {
		const r = el(`div`, { display: `flex`, flexWrap: `wrap`, alignItems: `center`, margin: `2px 0` });
		_children.filter(c => c !== null && c !== undefined).forEach(c => r.appendChild(typeof c === `string` ? el(`span`, { marginRight: `6px` }, c) : c));
		return r;
	};
	const heading = _text => el(`div`, { margin: `12px 0 4px`, fontWeight: `bold`, color: `#ffffff`, borderBottom: `1px solid #2c3550`, paddingBottom: `2px` }, _text);

	const fmtTime = _f => {
		// 先に 1/100 秒へ丸めてから分と秒に分ける（分けてから丸めると、0:60.00 のような表示が出る）
		const cs = Math.round(Math.max(_f, 0) / fps() * 100);
		const m = Math.floor(cs / 6000);
		return `${m}:${((cs - m * 6000) / 100).toFixed(2).padStart(5, `0`)}`;
	};
	const fmtBpm = _b => (Math.abs(_b - Math.round(_b * 100) / 100) < 1e-6 ? _b.toFixed(2) : _b.toFixed(3));

	/** 色分けの計算（区間を変えるたび） */
	const classifyAll = () => {
		const segs = ui.segs;
		ui.qCount = { 1: 0, 2: 0, 4: 0, 3: 0, 8: 0, 6: 0, 12: 0, 0: 0 };
		const off = new Set();
		ui.q = ui.chart.lanes.map(l => {
			const qn = l.notes.map(t => classify(segs, t).L);
			const qs = l.starts.map(t => classify(segs, t).L);
			qn.forEach((L, i) => {
				ui.qCount[L]++;
				if (L === 0) {
					off.add(l.notes[i]);
				}
			});
			qs.forEach((L, i) => {
				ui.qCount[L]++;
				if (L === 0) {
					off.add(l.starts[i]);
				}
			});
			return { qn, qs };
		});
		ui.qRing = ui.chart.rings.map(t => {
			const L = classify(segs, t).L;
			ui.qCount[L]++;
			if (L === 0) {
				off.add(t);
			}
			return L;
		});
		ui.offTimes = [...off].sort((a, b) => a - b);
	};

	const totalHeight = () => (ui.t1 - ui.t0) * ui.zoom + PAD * 2;
	const yAbs = _t => (ui.dir === `down` ? (_t - ui.t0) * ui.zoom : (ui.t1 - _t) * ui.zoom) + PAD;
	const tAbs = _y => (ui.dir === `down` ? ui.t0 + (_y - PAD) / ui.zoom : ui.t1 - (_y - PAD) / ui.zoom);

	const scrollToTime = _t => {
		ui.scroller.scrollTop = Math.max(yAbs(_t) - ui.scroller.clientHeight / 2, 0);
		requestDraw();
	};
	const centerTime = () => tAbs(ui.scroller.scrollTop + ui.scroller.clientHeight / 2);

	const requestDraw = () => {
		if (ui.raf !== 0) {
			return;
		}
		ui.raf = requestAnimationFrame(() => {
			ui.raf = 0;
			draw();
		});
	};

	/** ロールの大きさ（レーンの幅）を画面に合わせる */
	const layout = () => {
		if (ui.root === null) {
			return;
		}
		const keyNum = Math.max(ui.chart.keyNum, 1);
		ui.ringW = ui.chart.rings.length > 0 ? 30 : 0;
		// 横に並べると全部のレーンが入らない縦長の画面（スマホなど）では、操作の欄を下に回す
		const stack = ui.body.clientWidth - PANEL_W < AXIS_W + LANE_MIN * keyNum + ui.ringW + BPM_W && ui.body.clientHeight >= 420;
		ui.body.style.flexDirection = stack ? `column` : `row`;
		Object.assign(ui.panel.style, stack
			? { width: `100%`, flex: `0 0 42%`, borderLeft: `none`, borderTop: `1px solid #2c3550` }
			: { width: `${PANEL_W}px`, flex: `0 0 ${PANEL_W}px`, borderLeft: `1px solid #2c3550`, borderTop: `none` });
		const area = ui.scroller.clientWidth;
		ui.laneW = Math.max(LANE_MIN, Math.min(44, Math.floor((area - AXIS_W - ui.ringW - BPM_W - 16) / keyNum)));
		const w = AXIS_W + ui.laneW * keyNum + ui.ringW + BPM_W;
		// 入りきらない幅なら、横にもスクロールできる（横のスクロールバーが出たあとの高さで描く）
		ui.canvas.style.width = `${w}px`;
		const h = ui.scroller.clientHeight;
		const dpr = window.devicePixelRatio || 1;
		ui.canvas.width = Math.round(w * dpr);
		ui.canvas.height = Math.round(h * dpr);
		ui.canvas.style.height = `${h}px`;
		ui.spacer.style.height = `${Math.max(totalHeight() - h, 0)}px`;
		requestDraw();
	};

	const setZoom = _z => {
		const c = centerTime();
		ui.zoom = Math.min(Math.max(_z, 0.4), 16);
		layout();
		scrollToTime(c);
		renderPanel();
	};

	/* ---- ノートの画像（見た目「プレイと同じ」） ---- */

	/** 画像の URL → { img, state: loading / ok / ng }。ImgType を変えると URL が変わるので、URL で控える */
	const imgCache = new Map();
	/** 色を付けた画像（画像・色・角度・大きさごと）。大きさが変わったら作り直す */
	const sprites = new Map();
	let spritePx = 0;

	/** 本体の g_imgObj にある画像（無い・読めなかったら null） */
	const noteImg = _key => {
		let url;
		try {
			url = typeof g_imgObj === `object` ? g_imgObj[_key] : undefined;
		} catch {
			url = undefined;
		}
		if (typeof url !== `string` || url === ``) {
			return null;
		}
		let entry = imgCache.get(url);
		if (entry === undefined) {
			const img = new Image();
			entry = { img, state: `loading` };
			imgCache.set(url, entry);
			img.onload = () => {
				entry.state = `ok`;
				requestDraw();
			};
			img.onerror = () => {
				entry.state = `ng`;
				requestDraw();
			};
			img.src = url;
		}
		return entry.state === `ok` ? entry : null;
	};

	/** 文字の中の最初の色（#rgb・#rgba・#rrggbb・#rrggbbaa をそのまま） */
	const firstColor = _str => {
		const m = typeof _str === `string` ? _str.match(/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})\b/i) : null;
		return m === null ? null : m[0];
	};

	/** 矢印の塗りの色: 本体と同じく、空なら塗らない・Default は枠と同じ色を半分の濃さで */
	const shadowFill = (_shadow, _frameColor) => {
		if (_shadow === `Default`) {
			return { color: _frameColor, alpha: 0.5 };
		}
		const c = firstColor(_shadow);
		return c === null ? null : { color: c, alpha: 1 };
	};

	/**
	 * フリーズアローの矢印の塗りの色: 本体と同じく、Default は矢印と同じ色・空ならスキンの色（--main-objFrzShadow・既定のスキンは黒）。
	 * 本体はフリーズアローの塗りの要素をいつも作り、空のときは css の class の色になる
	 */
	const frzShadowFill = (_shadow, _normalColor) => {
		if (_shadow === `Default`) {
			return { color: _normalColor, alpha: 1 };
		}
		return { color: firstColor(_shadow) ?? ui.frzShadowBase, alpha: 1 };
	};

	/**
	 * 画像の形に色を流し込んだ小さなキャンバス（作れなければ null）
	 * 斜めに回すときは、回した画像の角が切れないよう、キャンバスを √2 倍にする（本体は要素ごと回すので角は切れない）。
	 * 画像の 1 辺はいつも _px で、キャンバスの幅との比で置く大きさを決める
	 */
	const tinted = (_entry, _color, _rot, _px) => {
		const key = `${_entry.img.src}|${_color}|${_rot}`;
		let sp = sprites.get(key);
		if (sp === undefined) {
			sp = null;
			try {
				const side = _rot % 90 === 0 ? _px : Math.ceil(_px * Math.SQRT2);
				const cv = document.createElement(`canvas`);
				cv.width = side;
				cv.height = side;
				const c = cv.getContext(`2d`);
				c.translate(side / 2, side / 2);
				c.rotate(_rot * Math.PI / 180);
				c.drawImage(_entry.img, -_px / 2, -_px / 2, _px, _px);
				c.setTransform(1, 0, 0, 1, 0, 0);
				c.globalCompositeOperation = `source-in`;
				c.fillStyle = _color;
				c.fillRect(0, 0, side, side);
				sp = cv;
			} catch {
				_entry.state = `ng`;
			}
			sprites.set(key, sp);
		}
		return sp;
	};

	/** ノートの画像の大きさ（px）。拡大に合わせて大きくし、レーンの幅を超えない */
	const noteSize = () => Math.max(10, Math.min(ui.laneW - 4, ui.zoom * 8));

	const draw = () => {
		if (ui.root === null) {
			return;
		}
		const ctx = ui.canvas.getContext(`2d`);
		const dpr = window.devicePixelRatio || 1;
		const W = ui.canvas.width / dpr;
		const H = ui.canvas.height / dpr;
		const top = ui.scroller.scrollTop;
		const keyNum = ui.chart.keyNum;
		const laneW = ui.laneW;
		const lanesR = AXIS_W + laneW * keyNum;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.fillStyle = `#0b0e15`;
		ctx.fillRect(0, 0, W, H);
		if (ui.segs.length === 0) {
			// 推定が済むまで
			return;
		}
		const y = _t => yAbs(_t) - top;
		// 画面の外のノートも、はみ出す分だけは描く（画像のノートは斜めに回すと 1 辺の √2 倍まで広がる）
		const over = Math.max(20, Math.ceil(noteSize() * Math.SQRT2 / 2) + 2);
		const tA = Math.min(tAbs(top - over), tAbs(top + H + over));
		const tB = Math.max(tAbs(top - over), tAbs(top + H + over));

		// レーンの背景
		for (let j = 0; j < keyNum; j++) {
			ctx.fillStyle = j % 2 === 0 ? `#11151f` : `#0e121b`;
			ctx.fillRect(AXIS_W + j * laneW, 0, laneW, H);
		}
		if (ui.ringW > 0) {
			ctx.fillStyle = `#161a24`;
			ctx.fillRect(lanesR + 4, 0, ui.ringW - 4, H);
		}

		// 線（補助線・拍・小節）と小節の番号
		const segs = ui.segs;
		const numbering = barNumbering(segs);
		ctx.font = `11px sans-serif`;
		ctx.textBaseline = `middle`;
		segs.forEach((s, i) => {
			const len = segLen(s);
			const lo = Math.max(segStart(segs, i), tA, ui.t0 - len * 8);
			const hi = Math.min(segEnd(segs, i), tB);
			if (!(hi > lo)) {
				return;
			}
			const sub = ui.sub === `16` ? 4 : ui.sub === `12` ? 3 : 1;
			if (sub > 1 && len / sub * ui.zoom >= 5) {
				ctx.strokeStyle = `#1d2331`;
				ctx.lineWidth = 1;
				ctx.beginPath();
				for (let k = Math.ceil((lo - s.anchor) / len * sub); k <= Math.floor((hi - s.anchor) / len * sub); k++) {
					if (k % sub === 0) {
						continue;
					}
					const yy = Math.round(y(s.anchor + k * len / sub)) + 0.5;
					ctx.moveTo(AXIS_W, yy);
					ctx.lineTo(lanesR, yy);
				}
				ctx.stroke();
			}
			for (let k = Math.ceil((lo - s.anchor) / len - 1e-9); k <= Math.floor((hi - s.anchor) / len + 1e-9); k++) {
				const t = s.anchor + k * len;
				if (t < segStart(segs, i) - 1e-6 || t >= segEnd(segs, i) - 1e-6) {
					continue;
				}
				const yy = Math.round(y(t)) + 0.5;
				const isBar = ((k % s.beats) + s.beats) % s.beats === 0;
				ctx.strokeStyle = isBar ? `#7d879d` : `#323a4d`;
				ctx.lineWidth = isBar ? 1.5 : 1;
				ctx.beginPath();
				ctx.moveTo(isBar ? AXIS_W - 10 : AXIS_W, yy);
				ctx.lineTo(lanesR, yy);
				ctx.stroke();
				if (isBar) {
					const n = Math.floor(k / s.beats);
					const no = numbering[i].first + (n - numbering[i].n0);
					ctx.fillStyle = `#aab3c7`;
					ctx.textAlign = `right`;
					ctx.fillText(`${no}`, AXIS_W - 14, yy);
				}
			}
			// 区間の始まり
			if (i > 0 && s.from >= tA && s.from <= tB) {
				const yy = Math.round(y(s.from)) + 0.5;
				ctx.strokeStyle = i === ui.sel ? `#ffc14d` : `#c98a2a`;
				ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.moveTo(0, yy);
				ctx.lineTo(W, yy);
				ctx.stroke();
			}
		});
		// 区間の BPM（区間の始まりか、画面の上端）
		segs.forEach((s, i) => {
			const st = Math.max(segStart(segs, i), ui.t0);
			const en = segEnd(segs, i);
			if (en < tA || st > tB) {
				return;
			}
			const yy = Math.min(Math.max(y(i === 0 ? ui.chart.first : st), HEAD_H + 8), H - 8);
			ctx.fillStyle = i === ui.sel ? `#ffc14d` : `#d9a54a`;
			ctx.textAlign = `left`;
			ctx.fillText(`${fmtBpm(s.bpm)}`, lanesR + ui.ringW + 6, yy + (ui.dir === `down` ? 8 : -8));
		});

		// 見た目「プレイと同じ」: 本体と同じ画像を、塗り（Shadow）→ 枠の順に重ねる。画像が無い・読めないレーンは横棒
		const size = noteSize();
		const px = Math.max(1, Math.round(size * dpr));
		if (px !== spritePx) {
			sprites.clear();
			spritePx = px;
		}
		let rotateEnabled = true;
		try {
			rotateEnabled = g_stateObj.rotateEnabled !== false;
		} catch {
			// 回す
		}
		/** そのレーンを画像で描くか */
		const imageLane = _lane => ui.look === `image` && noteImg(_lane.chara) !== null;
		/** 画像のノートを 1 つ置く（置けなかったら false＝横棒で描く） */
		const putImage = (_lane, _x, _t, _fill, _sh) => {
			const img = ui.look === `image` ? noteImg(_lane.chara) : null;
			const rot = rotateEnabled ? _lane.rot : 0;
			const frame = img !== null ? tinted(img, _fill, rot, px) : null;
			if (frame === null) {
				return false;
			}
			const cx = _x + laneW / 2;
			const yy = y(_t);
			// 斜めに回した画像はキャンバスが大きいので、その分だけ大きく置く（画像そのものの大きさは size のまま）
			const put = _sp => {
				const s2 = size * _sp.width / px;
				ctx.drawImage(_sp, cx - s2 / 2, yy - s2 / 2, s2, s2);
			};
			const shImg = _sh !== null ? noteImg(`${_lane.chara}Shadow`) : null;
			const shSp = shImg !== null ? tinted(shImg, _sh.color, rot, px) : null;
			if (shSp !== null) {
				ctx.globalAlpha = _sh.alpha;
				put(shSp);
				ctx.globalAlpha = 1;
			}
			put(frame);
			return true;
		};

		// フリーズアロー
		// プレイと同じ: 本体と同じく、帯（作品の frzColor の 2 つ目・幅は矢印の 8 割・濃さ 0.75）と、終わりの矢印を描く。
		// 始点の矢印は、ノートと一緒にあとで描く（帯の上に出す）
		const lanes = ui.chart.lanes;
		lanes.forEach((l, j) => {
			const x = AXIS_W + j * laneW;
			const asImage = imageLane(l);
			l.frz.forEach(([s, e], k) => {
				if (e < tA || s > tB) {
					return;
				}
				const y1 = y(s);
				const y2 = y(e);
				const tp = Math.min(y1, y2);
				const h = Math.abs(y2 - y1);
				if (asImage) {
					const bw = size * 0.8;
					ctx.globalAlpha = 0.75;
					ctx.fillStyle = l.frzBar;
					ctx.fillRect(x + (laneW - bw) / 2, tp, bw, h);
					ctx.globalAlpha = 1;
					const fill = ui.color === `quant` ? QCOLOR[ui.q[j].qs[k]] : l.frzNormal;
					if (putImage(l, x, e, fill, frzShadowFill(l.frzShadow, fill))) {
						return;
					}
				}
				ctx.globalAlpha = 0.35;
				ctx.fillStyle = l.color;
				ctx.fillRect(x + laneW * 0.22, tp, laneW * 0.56, h);
				ctx.globalAlpha = 0.9;
				ctx.strokeStyle = l.color;
				ctx.lineWidth = 1;
				ctx.strokeRect(x + laneW * 0.22 + 0.5, tp + 0.5, laneW * 0.56 - 1, h);
				ctx.globalAlpha = 1;
				ctx.fillStyle = `#cfd6e6`;
				ctx.fillRect(x + laneW * 0.22, Math.round(y2) - 1, laneW * 0.56, 2);
			});
		});

		// ノート
		const nh = Math.min(Math.max(ui.zoom * 1.6, 4), 9);
		const lower = (_arr, _v) => {
			let a = 0;
			let b = _arr.length;
			while (a < b) {
				const m = (a + b) >> 1;
				if (_arr[m] < _v) {
					a = m + 1;
				} else {
					b = m;
				}
			}
			return a;
		};
		/** ノートを 1 つ描く。_start はフリーズアローの始点（プレイと同じでは、本体と同じくフリーズアローの色と塗り） */
		const drawNote = (_lane, _x, _t, _L, _start = false) => {
			const yy = y(_t);
			const quant = ui.color === `quant`;
			if (imageLane(_lane)) {
				const fill = quant ? QCOLOR[_L] : (_start ? _lane.frzNormal : _lane.color);
				const sh = _start ? frzShadowFill(_lane.frzShadow, fill) : shadowFill(_lane.shadow, fill);
				if (putImage(_lane, _x, _t, fill, sh)) {
					if (_L === 0) {
						ctx.strokeStyle = `#ff3030`;
						ctx.lineWidth = 2;
						ctx.strokeRect(_x + (laneW - size) / 2 - 1, yy - size / 2 - 1, size + 2, size + 2);
					}
					return;
				}
			}
			ctx.fillStyle = quant ? QCOLOR[_L] : _lane.color;
			ctx.fillRect(_x + 2, yy - nh / 2, laneW - 4, nh);
			if (_L === 0) {
				ctx.strokeStyle = `#ff3030`;
				ctx.lineWidth = 2;
				ctx.strokeRect(_x + 2, yy - nh / 2 - 1, laneW - 4, nh + 2);
			}
		};
		lanes.forEach((l, j) => {
			const x = AXIS_W + j * laneW;
			for (let k = lower(l.notes, tA); k < l.notes.length && l.notes[k] <= tB; k++) {
				drawNote(l, x, l.notes[k], ui.q[j].qn[k]);
			}
			for (let k = 0; k < l.starts.length; k++) {
				if (l.starts[k] >= tA && l.starts[k] <= tB) {
					drawNote(l, x, l.starts[k], ui.q[j].qs[k], true);
				}
			}
		});
		// リング
		if (ui.ringW > 0) {
			for (let k = lower(ui.chart.rings, tA); k < ui.chart.rings.length && ui.chart.rings[k] <= tB; k++) {
				const L = ui.qRing[k];
				ctx.fillStyle = ui.color === `quant` ? QCOLOR[L] : `#ffaa3c`;
				ctx.beginPath();
				ctx.arc(lanesR + 4 + (ui.ringW - 4) / 2, y(ui.chart.rings[k]), 4, 0, Math.PI * 2);
				ctx.fill();
				if (L === 0) {
					ctx.strokeStyle = `#ff3030`;
					ctx.lineWidth = 2;
					ctx.beginPath();
					ctx.arc(lanesR + 4 + (ui.ringW - 4) / 2, y(ui.chart.rings[k]), 6, 0, Math.PI * 2);
					ctx.stroke();
				}
			}
		}

		// カーソル
		if (ui.cursor !== null && ui.cursor >= tA && ui.cursor <= tB) {
			const yy = Math.round(y(ui.cursor)) + 0.5;
			ctx.strokeStyle = `#4fc3ff`;
			ctx.lineWidth = 1;
			ctx.setLineDash([5, 4]);
			ctx.beginPath();
			ctx.moveTo(0, yy);
			ctx.lineTo(W, yy);
			ctx.stroke();
			ctx.setLineDash([]);
		}

		// 上のキーの名前
		ctx.fillStyle = `#0b0e15ee`;
		ctx.fillRect(0, 0, W, HEAD_H);
		ctx.fillStyle = `#9aa3b5`;
		ctx.textAlign = `center`;
		ctx.font = `${Math.min(11, Math.max(laneW / 3, 8))}px sans-serif`;
		lanes.forEach((l, j) => {
			ctx.fillStyle = l.color;
			ctx.fillRect(AXIS_W + j * laneW + 3, HEAD_H - 4, laneW - 6, 2);
			ctx.fillStyle = `#c4cbda`;
			ctx.fillText(l.label, AXIS_W + j * laneW + laneW / 2, HEAD_H / 2 - 1);
		});
		ctx.font = `10px sans-serif`;
		ctx.fillStyle = `#7d879d`;
		ctx.fillText(tx(`measure`), AXIS_W / 2, HEAD_H / 2 - 1);
	};

	/* ---------------- 横の欄（区間・カーソル・表示） ---------------- */

	/** _fromField は、入力欄の確定（change）から */
	const commit = (_keepAuto = false, _fromField = false) => {
		ui.segs = normalizeSegs(ui.segs);
		ui.sel = Math.min(ui.sel, ui.segs.length - 1);
		if (!_keepAuto) {
			ui.manual = true;
			ui.saveFailed = !writeSaved(ui.chart, ui.segs);
		}
		classifyAll();
		if (_fromField) {
			renderPanelSoon();
		} else {
			renderPanel();
		}
		requestDraw();
	};

	const segNotes = _i => {
		const ts = ui.chart.times;
		const a = segStart(ui.segs, _i);
		const b = segEnd(ui.segs, _i);
		return ts.filter(t => t >= a && t < b);
	};

	/** いまの区間を合わせ直す（拍の頭の位置は保つ） */
	const refitSel = () => {
		const s = ui.segs[ui.sel];
		const ts = segNotes(ui.sel);
		if (ts.length < 4) {
			return;
		}
		const r = refine(ts, segLen(s), s.anchor, 5);
		const sn = snapBpm(ts, r.len, r.phi);
		// 1 拍目の位置: 合わせ直した拍のうち、前の 1 拍目にいちばん近いもの
		const anchor = sn.phi + sn.len * Math.round((s.anchor - sn.phi) / sn.len);
		const bpm = toBpm(sn.len);
		if (!(bpm >= 10 && bpm <= 2000)) {
			// 範囲の外の値を保存すると、次に開いたとき、この譜面の保存した値が丸ごと捨てられる
			return;
		}
		ui.segs[ui.sel] = { ...s, bpm, anchor };
		commit();
	};

	const reestimateSel = () => {
		const s = ui.segs[ui.sel];
		const ts = segNotes(ui.sel);
		const fit = bestFit(ts);
		if (fit === null) {
			return;
		}
		const r = refine(ts, fit.len, fit.phi, 5);
		const sn = snapBpm(ts, r.len, r.phi);
		ui.segs[ui.sel] = { ...s, bpm: toBpm(sn.len), anchor: pickBar(ui.chart, ts, sn.len, sn.phi, s.beats) };
		commit();
	};

	const setSel = (_fn, _fromField = false) => {
		const s = ui.segs[ui.sel];
		ui.segs[ui.sel] = { ...s, ..._fn(s) };
		commit(false, _fromField);
	};

	const splitAtCursor = () => {
		if (ui.cursor === null || ui.segs.length >= SEG_MAX) {
			return;
		}
		const i = segIndexAt(ui.segs, ui.cursor);
		const s = ui.segs[i];
		const len = segLen(s);
		const from = s.anchor + len * Math.round((ui.cursor - s.anchor) / len);
		if (from <= segStart(ui.segs, i) + 0.5 || from >= segEnd(ui.segs, i) - 0.5) {
			return;
		}
		const bar = len * s.beats;
		const anchor = s.anchor + bar * Math.floor((from - s.anchor) / bar + 1e-6);
		ui.segs.splice(i + 1, 0, { from, anchor, bpm: s.bpm, beats: s.beats });
		ui.sel = i + 1;
		commit();
	};

	const moveStartToCursor = () => {
		if (ui.cursor === null || ui.sel === 0) {
			return;
		}
		const s = ui.segs[ui.sel];
		const len = segLen(s);
		const from = s.anchor + len * Math.round((ui.cursor - s.anchor) / len);
		const lo = segStart(ui.segs, ui.sel - 1);
		const hi = segEnd(ui.segs, ui.sel);
		if (from <= lo + 0.5 || from >= hi - 0.5) {
			return;
		}
		ui.segs[ui.sel] = { ...s, from };
		commit();
	};

	const removeSel = () => {
		if (ui.sel === 0) {
			return;
		}
		ui.segs.splice(ui.sel, 1);
		ui.sel--;
		commit();
	};

	const resetToAuto = () => {
		ui.segs = ui.auto.map(s => ({ ...s }));
		ui.manual = false;
		ui.sel = 0;
		ui.saveFailed = !writeSaved(ui.chart, null) && loadSaved(ui.chart) !== null;
		commit(true);
	};

	const jumpOff = _dir => {
		const base = ui.cursor ?? centerTime();
		const list = ui.offTimes;
		const t = _dir > 0 ? list.find(v => v > base + 0.01) : [...list].reverse().find(v => v < base - 0.01);
		if (t !== undefined) {
			ui.cursor = t;
			scrollToTime(t);
			renderPanel();
		}
	};

	const cursorText = () => {
		if (ui.cursor === null) {
			return tx(`cursorHint`);
		}
		const segs = ui.segs;
		const i = segIndexAt(segs, ui.cursor);
		const s = segs[i];
		const c = classify(segs, ui.cursor);
		const beat = c.L > 0 ? c.beat : (ui.cursor - s.anchor) / segLen(s);
		const n = Math.floor(beat / s.beats + 1e-9);
		const info = barNumbering(segs)[i];
		const no = info.first + (n - info.n0);
		const inBar = beat - n * s.beats;
		const whole = Math.floor(inBar + 1e-9);
		const frac = inBar - whole;
		let fracText = ``;
		if (c.L > 1) {
			const k = Math.round(frac * c.L);
			const g = (a, b) => (b === 0 ? a : g(b, a % b));
			const d = g(k, c.L);
			fracText = k === 0 ? `` : ` + ${k / d}/${c.L / d}`;
		} else if (c.L === 0) {
			fracText = ` + ${frac.toFixed(3)}`;
		}
		const bar = isJa() ? `${tx(`measure`)} ${no}・${whole + 1} ${tx(`beatOf`)}${fracText}` : `${tx(`measure`)} ${no}, ${tx(`beatOf`)} ${whole + 1}${fracText}`;
		return `${bar}（${fmtTime(ui.cursor)}・${Math.round(ui.cursor * 10) / 10} ${tx(`frames`)}）`;
	};

	/** キーボードで選べる物（見えているもの） */
	const focusables = _root => [..._root.querySelectorAll(`button, input, select, [tabindex="0"]`)].filter(e => e.getClientRects().length > 0);
	/** Tab の移動。後ろに隠れている本体のほうへは出さない */
	const moveFocus = _dir => {
		const list = focusables(ui.root);
		if (list.length === 0) {
			return;
		}
		const i = list.indexOf(document.activeElement);
		list[i < 0 ? (_dir > 0 ? 0 : list.length - 1) : (i + _dir + list.length) % list.length].focus();
	};
	const focusName = _e => `${_e.tagName}/${_e.tagName === `BUTTON` || _e.tagName === `DIV` ? _e.textContent : ``}`;

	/**
	 * 横の欄を、いまの操作が済んでから作り直す。入力欄の確定（change）は、次のボタンを押し始めた途中で来るので、
	 * その場で作り直すと、押しているボタンが消えて、押したことにならない（Tab で次へ移る途中も同じ）
	 */
	const flushPanel = () => {
		if (ui.renderSoon && !ui.pressing) {
			renderPanel();
		}
	};
	const renderPanelSoon = () => {
		ui.renderSoon = true;
		setTimeout(flushPanel, 0);
	};

	const renderPanel = () => {
		ui.renderSoon = false;
		const p = ui.panel;
		// 区間が空なのは、推定が済むまで（開いてすぐ）
		if (p === null || ui.segs.length === 0) {
			return;
		}
		const keepScroll = p.scrollTop;
		// キーボードで選んでいた物は、作り直したあとも選んだままにする（マウスで押したボタンは、キーで続けて押されないように戻さない）
		const act = document.activeElement;
		const before = act !== null && p.contains(act) && act.matches(`:focus-visible`) ? { i: focusables(p).indexOf(act), name: focusName(act) } : null;
		p.replaceChildren();
		const segs = ui.segs;
		const s = segs[ui.sel];

		const unsaved = ui.manual && ui.saveFailed;
		p.appendChild(el(`div`, { fontSize: `12px`, color: unsaved ? `#ff7a7a` : (ui.manual ? `#ffc14d` : `#9aa3b5`) },
			ui.manual ? tx(unsaved ? `unsaved` : `manual`) : (ui.autoOk ? tx(`auto`) : tx(`fewNotes`))));
		if (!ui.manual && ui.saveFailed) {
			p.appendChild(el(`div`, { fontSize: `12px`, color: `#ff7a7a` }, tx(`stillSaved`)));
		}
		if (!ui.manual && ui.autoFrom !== null) {
			let name = ``;
			try {
				name = `${g_headerObj.keyLabels?.[ui.autoFrom] ?? ``}key ${g_headerObj.difLabels?.[ui.autoFrom] ?? ``}`.trim();
			} catch {
				name = ``;
			}
			p.appendChild(el(`div`, { fontSize: `12px`, color: `#9aa3b5` }, isJa()
				? `（同じ曲の「${name}」の推定に合わせました）`
				: `(Matched to the estimate of "${name}" of the same song)`));
		}

		// 区間の一覧
		p.appendChild(heading(`${tx(`sections`)}（${segs.length}）`));
		const listBox = el(`div`, { maxHeight: `150px`, overflowY: `auto`, border: `1px solid #232a3d`, borderRadius: `4px` });
		segs.forEach((g, i) => {
			const start = i === 0 ? ui.chart.first : g.from;
			const r = el(`div`, {
				padding: `2px 6px`, cursor: `pointer`, fontSize: `12px`,
				background: i === ui.sel ? `#2a3550` : `transparent`, color: i === ui.sel ? `#ffffff` : `#cfd6e6`,
			}, `${i + 1}. ${fmtTime(start)}〜　BPM ${fmtBpm(g.bpm)}　${g.beats}/4`);
			r.tabIndex = 0;
			r.setAttribute(`role`, `button`);
			r.addEventListener(`click`, () => {
				ui.sel = i;
				scrollToTime(start);
				renderPanel();
			});
			listBox.appendChild(r);
		});
		p.appendChild(listBox);

		// 選んだ区間
		p.appendChild(heading(`${tx(`section`)} ${ui.sel + 1}`));
		const bpmIn = el(`input`, { width: `86px`, font: `inherit`, fontSize: `13px`, background: `#0e121b`, color: `#ffffff`, border: `1px solid #3a4560`, borderRadius: `4px`, padding: `2px 4px` });
		bpmIn.type = `number`;
		bpmIn.step = `0.01`;
		bpmIn.min = `10`;
		bpmIn.max = `2000`;
		bpmIn.value = fmtBpm(s.bpm);
		bpmIn.addEventListener(`change`, () => {
			const v = Number(bpmIn.value);
			if (v >= 10 && v <= 2000) {
				setSel(() => ({ bpm: v }), true);
			}
		});
		p.appendChild(row(`${tx(`bpm`)}`, bpmIn));
		const addBpm = _d => () => setSel(g => ({ bpm: Math.min(Math.max(Math.round((g.bpm + _d) * 1000) / 1000, 10), 2000) }));
		p.appendChild(row(button(`−1`, addBpm(-1)), button(`−0.1`, addBpm(-0.1)), button(`−0.01`, addBpm(-0.01)),
			button(`+0.01`, addBpm(0.01)), button(`+0.1`, addBpm(0.1)), button(`+1`, addBpm(1))));
		p.appendChild(row(button(`×2`, () => setSel(g => ({ bpm: Math.min(g.bpm * 2, 2000) }))),
			button(`÷2`, () => setSel(g => ({ bpm: Math.max(g.bpm / 2, 10) }))),
			button(`×3/2`, () => setSel(g => ({ bpm: Math.min(g.bpm * 1.5, 2000) }))),
			button(`×2/3`, () => setSel(g => ({ bpm: Math.max(g.bpm * 2 / 3, 10) }))),
			// 3 連の多い譜面は 3/4 の BPM と見分けにくい（例: 3 連の多い 160 は、16 分の 120 と同じ並び）
			button(`×4/3`, () => setSel(g => ({ bpm: Math.min(g.bpm * 4 / 3, 2000) }))),
			button(`×3/4`, () => setSel(g => ({ bpm: Math.max(g.bpm * 3 / 4, 10) })))));
		const addAnchor = _d => () => setSel(g => ({ anchor: g.anchor + _d }));
		const beatShift = _d => () => setSel(g => ({ anchor: g.anchor + _d * segLen(g) }));
		p.appendChild(row(`${tx(`anchor`)}`, el(`span`, { color: `#9aa3b5`, fontSize: `12px` }, `${Math.round(s.anchor * 100) / 100} f`)));
		p.appendChild(row(button(`−${tx(`beat1`)}`, beatShift(-1)), button(`−1 f`, addAnchor(-1)), button(`−0.1 f`, addAnchor(-0.1)),
			button(`+0.1 f`, addAnchor(0.1)), button(`+1 f`, addAnchor(1)), button(`+${tx(`beat1`)}`, beatShift(1))));
		const meter = el(`select`, { font: `inherit`, fontSize: `12px`, background: `#0e121b`, color: `#ffffff`, border: `1px solid #3a4560`, borderRadius: `4px` });
		for (let b = 2; b <= 9; b++) {
			const o = el(`option`, {}, `${b}/4`);
			o.value = `${b}`;
			o.selected = b === s.beats;
			meter.appendChild(o);
		}
		meter.addEventListener(`change`, () => setSel(() => ({ beats: Number(meter.value) }), true));
		p.appendChild(row(`${tx(`meter`)}`, meter));
		p.appendChild(row(button(tx(`refit`), refitSel, tx(`refitNote`)), button(tx(`reestimate`), reestimateSel),
			ui.sel > 0 ? button(tx(`remove`), removeSel) : null));

		// カーソル
		p.appendChild(heading(tx(`cursor`)));
		p.appendChild(el(`div`, { fontSize: `12px`, color: `#cfd6e6`, minHeight: `18px` }, cursorText()));
		if (ui.cursor !== null) {
			p.appendChild(row(segs.length < SEG_MAX ? button(tx(`split`), splitAtCursor) : el(`span`, { color: `#9aa3b5`, fontSize: `12px` }, tx(`segMax`)), ui.sel > 0 ? button(tx(`moveStart`), moveStartToCursor) : null));
		}

		// 外れたノート
		// 数は凡例と同じ（同じ時刻に 2 つあれば 2）。前へ・次へは、時刻ごとに動く
		p.appendChild(heading(`${tx(`offgrid`)}: ${ui.qCount[0] ?? 0}`));
		if (ui.offTimes.length > 0) {
			p.appendChild(row(button(tx(`prev`), () => jumpOff(-1)), button(tx(`next`), () => jumpOff(1))));
		}

		// 色の見本
		p.appendChild(heading(tx(`legend`)));
		const legend = el(`div`, { display: `flex`, flexWrap: `wrap`, fontSize: `12px` });
		[1, 2, 4, 3, 8, 6, 12, 0].forEach(L => {
			const item = el(`span`, { display: `inline-flex`, alignItems: `center`, margin: `1px 8px 1px 0` });
			item.appendChild(el(`span`, { display: `inline-block`, width: `14px`, height: `8px`, background: QCOLOR[L], marginRight: `4px`, outline: L === 0 ? `2px solid #ff3030` : `none` }));
			item.appendChild(el(`span`, {}, `${QNAME[L][isJa() ? 0 : 1]} ${ui.qCount[L] ?? 0}`));
			legend.appendChild(item);
		});
		p.appendChild(legend);

		// 表示
		p.appendChild(heading(tx(`view`)));
		const toggle = (_cur, _opts, _set) => _opts.map(([v, label]) => {
			const b = button(label, () => {
				_set(v);
				renderPanel();
				requestDraw();
			});
			if (v === _cur) {
				Object.assign(b.style, { background: `#2f4a78`, borderColor: `#58aef5` });
			}
			return b;
		});
		p.appendChild(row(...toggle(ui.color, [[`quant`, tx(`colorQuant`)], [`lane`, tx(`colorLane`)]], v => {
			ui.color = v;
		})));
		p.appendChild(row(...toggle(ui.look, [[`image`, tx(`lookImage`)], [`bar`, tx(`lookBar`)]], v => {
			ui.look = v;
		})));
		p.appendChild(row(`${tx(`sub`)}`, ...toggle(ui.sub, [[`16`, tx(`sub16`)], [`12`, tx(`sub12`)], [`none`, tx(`subNone`)]], v => {
			ui.sub = v;
		})));
		p.appendChild(row(...toggle(ui.dir, [[`down`, tx(`dirDown`)], [`up`, tx(`dirUp`)]], v => {
			const c = centerTime();
			ui.dir = v;
			scrollToTime(c);
		})));
		p.appendChild(row(`${tx(`zoom`)}`, button(`−`, () => setZoom(ui.zoom / 1.25)), button(`＋`, () => setZoom(ui.zoom * 1.25))));
		if (ui.manual || ui.saveFailed) {
			p.appendChild(row(button(tx(`reset`), resetToAuto, tx(`resetNote`))));
		}
		p.appendChild(el(`div`, { fontSize: `11px`, color: `#7d879d`, marginTop: `10px` }, tx(`keysHelp`)));
		if (before !== null) {
			const list = focusables(p);
			const same = list[before.i] !== undefined && focusName(list[before.i]) === before.name ? list[before.i] : list.find(e => focusName(e) === before.name);
			(same ?? ui.root).focus({ preventScroll: true });
		}
		p.scrollTop = keepScroll;
	};

	/* ---------------- 開く・閉じる ---------------- */

	const closeRoll = () => {
		if (ui.root === null) {
			return;
		}
		ui.root.remove();
		ui.root = null;
		ui.panel = null;
		// 前のものを残すと、次に開いたのがノートの無い譜面のとき、キー操作が古い画面に働いて例外になる
		ui.scroller = null;
		ui.canvas = null;
		ui.segs = [];
		window.removeEventListener(`keydown`, ui.onKey, true);
		window.removeEventListener(`keyup`, ui.onKeyUp, true);
		window.removeEventListener(`resize`, ui.onResize);
		[`pointerup`, `pointercancel`, `blur`].forEach(type => window.removeEventListener(type, ui.onRelease, true));
		if (ui.raf !== 0) {
			cancelAnimationFrame(ui.raf);
			ui.raf = 0;
		}
	};

	const openRoll = () => {
		if (!isSupported() || def.values.enabled !== true) {
			return;
		}
		closeRoll();
		let chart = null;
		try {
			chart = readChart();
		} catch (e) {
			console.warn(`${TAG} 譜面を読めませんでした`, e);
		}
		const root = el(`div`, {
			position: `fixed`, inset: `0`, zIndex: `2147483000`, background: `#080a10`, color: `#dfe6f5`,
			font: `13px/1.5 "Hiragino Kaku Gothic ProN", "Yu Gothic UI", Meiryo, sans-serif`, display: `flex`, flexDirection: `column`,
		});
		root.id = ROOT_ID;
		root.tabIndex = -1;
		root.style.outline = `none`;
		const head = el(`div`, { display: `flex`, alignItems: `center`, padding: `6px 12px`, borderBottom: `1px solid #2c3550`, gap: `12px` });
		head.appendChild(el(`div`, { fontWeight: `bold`, fontSize: `15px`, color: `#ffffff` }, tx(`title`)));
		head.appendChild(el(`div`, { flex: `1`, color: `#aab3c7`, overflow: `hidden`, whiteSpace: `nowrap`, textOverflow: `ellipsis` }, chart?.title ?? ``));
		head.appendChild(button(`×`, closeRoll, tx(`close`)));
		root.appendChild(head);
		document.body.appendChild(root);
		ui.root = root;
		// 開くのに使ったボタンを選んだままだと、Enter などがそちらに働く
		root.focus({ preventScroll: true });

		ui.onKey = ev => {
			const inside = ev.target instanceof HTMLElement && ui.root?.contains(ev.target);
			const inField = inside && [`INPUT`, `SELECT`].includes(ev.target.tagName);
			ev.stopImmediatePropagation();
			// 押し続けの繰り返しは数えない（開く前から押していたキーは、繰り返ししか届かない。数えると、その「離した」も止めてしまう）
			if (!ev.repeat) {
				ui.downCodes.add(ev.code);
			}
			if (ev.key === `Escape`) {
				ev.preventDefault();
				closeRoll();
				return;
			}
			if (ev.key === `Tab` && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
				ev.preventDefault();
				moveFocus(ev.shiftKey ? -1 : 1);
				return;
			}
			if (inside && (ev.key === `Enter` || ev.key === ` `)) {
				if (ev.target.tagName === `BUTTON`) {
					// ボタンは、ブラウザのふつうの動きで押される
					return;
				}
				if (ev.target.getAttribute(`role`) === `button`) {
					ev.preventDefault();
					ev.target.click();
					return;
				}
			}
			if (inField || ui.scroller === null || ui.scroller === undefined) {
				return;
			}
			const sc = ui.scroller;
			const page = sc.clientHeight * 0.85;
			const moves = { ArrowDown: 40, ArrowUp: -40, PageDown: page, PageUp: -page };
			if (moves[ev.key] !== undefined) {
				ev.preventDefault();
				sc.scrollTop += moves[ev.key];
			} else if (ev.key === `Home` || ev.key === `End`) {
				ev.preventDefault();
				sc.scrollTop = (ev.key === `Home`) === (ui.dir === `down`) ? 0 : sc.scrollHeight;
			} else if (ev.key === `+` || ev.key === `;` || ev.key === `=`) {
				ev.preventDefault();
				setZoom(ui.zoom * 1.25);
			} else if (ev.key === `-`) {
				ev.preventDefault();
				setZoom(ui.zoom / 1.25);
			} else if (!ev.ctrlKey && !ev.metaKey) {
				// 本体の設定画面の操作（Enter でプレイ など）を起こさない
				ev.preventDefault();
			}
		};
		// 開く前から押していたキー（Shift を押したままクリックで開いた など）の「離した」は、本体へ通す。
		// 止めると、本体は、そのキーを押したままと覚える（Shift つきのショートカットとして働く）
		ui.downCodes = new Set();
		ui.onKeyUp = ev => {
			if (ui.downCodes.delete(ev.code)) {
				ev.stopImmediatePropagation();
			}
		};
		window.addEventListener(`keydown`, ui.onKey, true);
		window.addEventListener(`keyup`, ui.onKeyUp, true);

		if (chart === null || chart.times.length === 0) {
			root.appendChild(el(`div`, { padding: `24px`, color: `#ffc14d` }, tx(`noData`)));
			return;
		}
		ui.chart = chart;
		ui.color = def.values.color === `lane` ? `lane` : `quant`;
		ui.look = def.values.look === `bar` ? `bar` : `image`;
		try {
			const base = getComputedStyle(document.documentElement).getPropertyValue(`--main-objFrzShadow`).trim();
			ui.frzShadowBase = base !== `` ? base : `#000000`;
		} catch {
			ui.frzShadowBase = `#000000`;
		}
		ui.dir = def.values.dir === `up` ? `up` : `down`;
		ui.cursor = null;
		ui.sel = 0;
		// 前に開いた譜面のものを残さない（推定が済むまでは空）
		ui.segs = [];
		ui.manual = false;
		ui.saveFailed = false;

		const body = el(`div`, { flex: `1`, display: `flex`, minHeight: `0` });
		const scroller = el(`div`, { flex: `1`, overflowY: `auto`, overflowX: `auto`, position: `relative`, overscrollBehavior: `contain`, minWidth: `0`, minHeight: `0` });
		const canvas = el(`canvas`, { position: `sticky`, top: `0`, display: `block`, cursor: `crosshair` });
		const spacer = el(`div`, {});
		scroller.appendChild(canvas);
		scroller.appendChild(spacer);
		const panel = el(`div`, { width: `${PANEL_W}px`, flex: `0 0 ${PANEL_W}px`, overflowY: `auto`, padding: `6px 12px 16px`, borderLeft: `1px solid #2c3550`, boxSizing: `border-box` });
		body.appendChild(scroller);
		body.appendChild(panel);
		root.appendChild(body);
		Object.assign(ui, { body, scroller, canvas, spacer, panel });

		const margin = beatLen(120) * 2;
		ui.t0 = chart.first - margin;
		ui.t1 = chart.last + margin;

		panel.appendChild(el(`div`, { color: `#9aa3b5`, marginTop: `8px` }, tx(`estimating`)));
		scroller.addEventListener(`scroll`, requestDraw, { passive: true });
		scroller.addEventListener(`wheel`, ev => {
			if (ev.ctrlKey) {
				ev.preventDefault();
				setZoom(ui.zoom * (ev.deltaY < 0 ? 1.15 : 1 / 1.15));
			}
		}, { passive: false });
		canvas.addEventListener(`click`, ev => {
			if (ui.segs.length === 0) {
				return;
			}
			const r = canvas.getBoundingClientRect();
			ui.cursor = tAbs(ev.clientY - r.top + scroller.scrollTop);
			// いちばん近いノートが 6 px 以内なら、そのノートの時刻にする
			const near = chart.times.reduce((best, t) => (Math.abs(t - ui.cursor) < Math.abs(best - ui.cursor) ? t : best), chart.times[0]);
			if (Math.abs(near - ui.cursor) * ui.zoom <= 6) {
				ui.cursor = near;
			}
			ui.sel = segIndexAt(ui.segs, ui.cursor);
			renderPanel();
			requestDraw();
		});
		ui.onResize = () => layout();
		window.addEventListener(`resize`, ui.onResize);
		// 横の欄を押している間は、作り直しを待つ
		ui.pressing = false;
		ui.renderSoon = false;
		panel.addEventListener(`pointerdown`, () => {
			ui.pressing = true;
		}, true);
		ui.onRelease = ev => {
			// 欄の中の部品の blur も届く（入力欄からボタンへ移るとき）。離したのは、ウィンドウの外へ移ったときだけ
			if (ev.type === `blur` && ev.target !== window) {
				return;
			}
			ui.pressing = false;
			setTimeout(flushPanel, 0);
		};
		[`pointerup`, `pointercancel`, `blur`].forEach(type => window.addEventListener(type, ui.onRelease, true));

		// 推定は少し重いので、画面を出してから
		setTimeout(() => {
			if (ui.root !== root) {
				return;
			}
			let est;
			try {
				est = estimateBest(chart);
			} catch (e) {
				console.warn(`${TAG} 推定できませんでした`, e);
				est = { segs: [{ from: null, anchor: chart.times[0], bpm: 120, beats: 4 }], ok: false };
			}
			ui.auto = est.segs;
			ui.autoOk = est.ok;
			ui.autoFrom = est.fromId ?? null;
			const saved = loadSaved(chart);
			ui.manual = saved !== null;
			ui.segs = (saved ?? est.segs).map(s => ({ ...s }));
			classifyAll();
			layout();
			if (ui.dir === `down`) {
				scroller.scrollTop = 0;
			} else {
				scroller.scrollTop = scroller.scrollHeight;
			}
			renderPanel();
			requestDraw();
		}, 30);
	};

	/* ============================================================
	 * 本体へのつなぎ: 譜面の詳細（i）にボタン
	 * ============================================================ */

	/** ボタンは、譜面の詳細で MiniMap を見ているときだけ出す（ほかの画面では、左の列の数字に重なるため） */
	const syncButton = () => {
		const b = document.getElementById(BTN_ID);
		if (b === null) {
			return;
		}
		const mm = document.getElementById(`detailMiniMap`);
		const show = mm === null || mm.style.visibility !== `hidden`;
		b.style.display = show ? (b.dataset.chartRollDisp ?? ``) : `none`;
	};

	const placeButton = () => {
		try {
			const old = document.getElementById(BTN_ID);
			old?.chartRollMo?.disconnect();
			old?.remove();
			const detail = document.getElementById(`scoreDetail`);
			if (detail === null || def.values.enabled !== true || def.values.button !== true || !isSupported()) {
				return;
			}
			const rev = document.getElementById(`lnkMiniMapRev`);
			let btn;
			if (typeof makeDifLblCssButton === `function`) {
				const h = rev !== null ? (parseFloat(rev.style.height) || 20) : 20;
				const w = rev !== null ? (parseFloat(rev.style.width) || undefined) : undefined;
				const y = rev !== null ? (parseFloat(rev.style.top) || h * 8) + h + 2 : h * 9;
				btn = makeDifLblCssButton(BTN_ID, tx(`button`), 9, openRoll, { h, y, ...(w !== undefined ? { w } : {}) });
			} else {
				btn = createCss2Button(BTN_ID, tx(`button`), openRoll, { x: 0, y: 180, w: 110, h: 20, siz: 12 }, g_cssObj?.button_Default ?? `button_Default`);
			}
			btn.title = isJa() ? `譜面を大きく見る（小節線・拍の位置の色分け・BPM の推定）` : `View the chart large (bar lines, beat-position colors, BPM estimate)`;
			detail.appendChild(btn);
			btn.dataset.chartRollDisp = btn.style.display;
			// 本体は、見ている画面の切り替えで detailMiniMap の visibility を変える
			const mm = document.getElementById(`detailMiniMap`);
			if (mm !== null && typeof MutationObserver === `function`) {
				btn.chartRollMo = new MutationObserver(syncButton);
				btn.chartRollMo.observe(mm, { attributes: true, attributeFilter: [`style`] });
			}
			syncButton();
		} catch (e) {
			console.warn(`${TAG} ボタンを置けませんでした`, e);
		}
	};

	/** 譜面の詳細（scoreDetail）を見張って、ボタンを置き直す */
	const watchDetail = () => {
		{
			// MapScroll のボタン（lnkMiniMapRev）は、MiniMap を初めて開いたときに作られるので、その後に置き直す
			const detail = document.getElementById(`scoreDetail`);
			if (detail !== null && detail.dataset.chartRollWatch !== `1` && typeof MutationObserver === `function`) {
				detail.dataset.chartRollWatch = `1`;
				const mo = new MutationObserver(() => {
					const rev = document.getElementById(`lnkMiniMapRev`);
					const btn = document.getElementById(BTN_ID);
					if (rev !== null && (btn === null || btn.dataset.chartRollAfterRev !== `1`)) {
						placeButton();
						const b = document.getElementById(BTN_ID);
						if (b !== null) {
							b.dataset.chartRollAfterRev = `1`;
						}
					}
				});
				mo.observe(detail, { childList: true });
				// 画面が変わったら（scoreDetail ごと消えたら）見張りもやめる
				const stop = new MutationObserver(() => {
					if (!document.body.contains(detail)) {
						mo.disconnect();
						stop.disconnect();
					}
				});
				stop.observe(document.getElementById(`divRoot`) ?? document.body, { childList: true });
			}
		}
	};
	if (Array.isArray(g_customJsObj.option)) {
		g_customJsObj.option.push(() => {
			closeRoll();
			placeButton();
			watchDetail();
		});
	}
	/** いま設定画面にいれば、ボタンを置く（置けないとき・出さない設定のときは、外す） */
	const refreshButton = () => {
		try {
			if (document.getElementById(`scoreDetail`) === null) {
				return;
			}
			placeButton();
			const b = document.getElementById(BTN_ID);
			if (b !== null && document.getElementById(`lnkMiniMapRev`) !== null) {
				b.dataset.chartRollAfterRev = `1`;
			}
			watchDetail();
		} catch (e) {
			console.warn(`${TAG} ボタンを置けませんでした`, e);
		}
	};
	// ランチャーで「使う」「ボタンを出す」を変えたとき、設定画面を出したままでも合わせる
	def.onChange = () => refreshButton();
	// 設定画面のあとから読み込まれたとき（拡張機能から入れた など）
	refreshButton();
	[`main`, `title`, `result`].forEach(name => {
		if (Array.isArray(g_customJsObj[name])) {
			g_customJsObj[name].push(closeRoll);
		}
	});

	/** 調べもの・試験用 */
	window.g_chartRollObj = {
		open: () => openRoll(),
		close: () => closeRoll(),
		estimate: () => {
			const c = readChart();
			return c === null ? null : estimate(c);
		},
		/** 推定と、拍の位置の級ごとの数（譜面の番号を渡せる） */
		analyze: (_scoreId = g_stateObj.scoreId) => {
			const c = readChart(_scoreId);
			if (c === null) {
				return null;
			}
			const est = estimateBest(c);
			const counts = { 1: 0, 2: 0, 4: 0, 3: 0, 8: 0, 6: 0, 12: 0, 0: 0 };
			c.times.forEach(t => counts[classify(est.segs, t).L]++);
			return { n: c.times.length, ok: est.ok, segs: est.segs, counts, fromId: est.fromId ?? null };
		},
		get state() {
			return { open: ui.root !== null, segs: ui.segs.map(s => ({ ...s })), manual: ui.manual, offgrid: ui.offTimes.length, counts: { ...ui.qCount } };
		},
	};
})();
