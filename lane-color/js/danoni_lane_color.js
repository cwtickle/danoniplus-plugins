'use strict';
/**
 * Dancing☆Onigiri カスタムjs - レーンの背景色 (lane-color) v1.0.1
 *
 * プレイ画面のレーンの背景に色を付ける。色は「矢印の色の番号」ごとに決める
 * （本体のキーコンフィグの、矢印の色の並び順。色 1 = 1 番目の色）。
 * 元は 17key 用の danoni_custom_17key_lanecolor.js。どのキーでも、どの向きのレーンでも使えるように広げた。
 *
 * ■ 色の決め方（色の番号ごと）
 *   矢印の色から … その色の番号の矢印の色から作る（彩度・明るさを何 % に落とすか・不透明度は共通の設定）
 *   色を指定     … 色コードで決める（不透明度も色コードに含める #rrggbbaa）
 *   塗らない
 *
 * ■ 縦の範囲
 *   矢印が流れてくる側 … ステップゾーンから、矢印が出てくる側の端まで（長さを % で縮められる）。ステップゾーンより奥は塗らない
 *   レーン全体         … 上の端から下の端まで
 *   どちらも「遠いほど薄く」にできる（ステップゾーンの所がいちばん濃い）。
 *   レーンごとに向きを見る（リバース・2 段のキー・Scroll で向きが混ざっていても、そのレーンの向きで塗る）。
 *
 * ■ 塗るレーン（0.2.0）
 *   向きで選べる: すべて・上から下に流れるレーンだけ・下から上に流れるレーンだけ。
 *   「向きが混ざるときは塗らない」: そのプレイで 2 つ以上の向きに流れるとき（上下 2 段のキー・Scroll）は、どのレーンも塗らない。
 *
 * ■ 置き方
 *   全部のレイヤーの下（mainSprite のいちばん奥）に置く。レイヤーごとの動き（StepArea・スクロールの変化 など）は、
 *   そのレイヤーの transform を写して合わせる（本体の部品は動かさない・作り替えない）。
 *   レイヤーを持たない古い本体では、mainSprite の奥にそのまま置く。
 *
 * ■ ランチャー（_launcher）が無いとき
 *   下の values のまま（使う: ON・矢印の色から・すべてのレーン）で塗る。
 *   作品の作者は、ランチャーがあるページでは、g_danoniPluginPreset['lane-color'] で値を決めたり固定したりできる（指定を読むのはランチャー）。
 *
 * 【使い方】
 *   作品に入れる: |customjs=danoni_lane_color.js|
 *   遊ぶ人が足す: ダンおに＋（拡張機能）の設定の「ユーザー追加のカスタムJS」に、このファイルを追加する。
 */
(() => {

	const SET_LABEL = n => ({ ja: `色 ${n}`, en: `Color ${n}` });
	const MODE_OPTIONS = [
		{ value: `arrow`, label: { ja: `矢印の色から`, en: `From arrow color` } },
		{ value: `color`, label: { ja: `色を指定`, en: `Custom color` } },
		{ value: `off`, label: { ja: `塗らない`, en: `None` } },
	];
	/**
	 * 色の番号ごとの設定（色 1〜5 と、色 6 以降をまとめたもの）
	 * 「色を指定」の既定の色 1〜3 は、元の 17key 用（外側が青・内側が灰色・おにぎりが赤・不透明度 60%）。
	 * 17key の矢印の色の並びは、内側が色 1・外側が色 2・おにぎりが色 3 なので、3 つを「色を指定」にすると元と同じ色になる
	 */
	const GROUPS = [
		{ n: 1, label: SET_LABEL(1), color: `#4a4a4a99` },
		{ n: 2, label: SET_LABEL(2), color: `#2a375499` },
		{ n: 3, label: SET_LABEL(3), color: `#542a2a99` },
		{ n: 4, label: SET_LABEL(4), color: `#4a4a2a99` },
		{ n: 5, label: SET_LABEL(5), color: `#2a4a3a99` },
		{ n: 6, label: { ja: `色 6 以降`, en: `Color 6+` }, color: `#3a3a3a99` },
	];

	const settings = [
		{ key: `enabled`, type: `toggle`, label: { ja: `使う`, en: `Enable` }, default: true },
		{
			key: `dir`, type: `select`, label: { ja: `塗るレーン`, en: `Lanes to color` }, default: `all`,
			options: [
				{ value: `all`, label: { ja: `すべて`, en: `All lanes` } },
				{ value: `down`, label: { ja: `上から下に流れる`, en: `Arrows moving down` } },
				{ value: `up`, label: { ja: `下から上に流れる`, en: `Arrows moving up` } },
			],
			note: { ja: `矢印が流れる向き`, en: `Direction the arrows move` },
		},
		{
			key: `mixed`, type: `toggle`, label: { ja: `向きが混ざるときは塗らない`, en: `Don't color if directions are mixed` }, default: false,
			note: {
				ja: `上下 2 段のキーや、Scroll で 2 つ以上の向きに流れるとき`,
				en: `When arrows move in 2 or more directions (e.g. upper/lower key rows, Scroll option)`,
			},
		},
	];
	GROUPS.forEach((g, i) => {
		settings.push({
			key: `g${g.n}`, type: `select`, label: g.label, default: `arrow`, options: MODE_OPTIONS,
			note: i === 0 ? { ja: `キーコンフィグの矢印の色の並び順`, en: `Numbered in Key Config arrow color order` } : undefined,
		});
		settings.push({
			key: `c${g.n}`, type: `color`, alpha: true, label: { ja: `${g.label.ja} の色`, en: `${g.label.en} value` },
			default: g.color, when: { key: `g${g.n}`, is: `color` },
		});
	});
	settings.push(
		{
			key: `sat`, type: `number`, label: { ja: `彩度`, en: `Saturation` }, min: 0, max: 100, step: 5, default: 40, unit: `%`,
			note: { ja: `「矢印の色から」の色に使う（矢印の色の何 % か）`, en: `Used for "From arrow color" (% of the arrow color)` },
		},
		{
			key: `light`, type: `number`, label: { ja: `明るさ`, en: `Lightness` }, min: 0, max: 100, step: 5, default: 35, unit: `%`,
			note: { ja: `「矢印の色から」の色に使う（矢印の色の何 % か）`, en: `Used for "From arrow color" (% of the arrow color)` },
		},
		{
			key: `opacity`, type: `number`, label: { ja: `不透明度`, en: `Opacity` }, min: 0, max: 100, step: 5, default: 60, unit: `%`,
			note: { ja: `「矢印の色から」の色に使う`, en: `Used for "From arrow color"` },
		},
		{
			key: `range`, type: `select`, label: { ja: `縦の範囲`, en: `Vertical range` }, default: `come`,
			options: [
				{ value: `come`, label: { ja: `矢印が流れてくる側`, en: `Toward incoming arrows` } },
				{ value: `all`, label: { ja: `レーン全体`, en: `Whole lane` } },
			],
		},
		{
			key: `length`, type: `number`, label: { ja: `長さ`, en: `Length` }, min: 10, max: 100, step: 5, default: 100, unit: `%`,
			note: { ja: `ステップゾーンから測る`, en: `Measured from the step zone` }, when: { key: `range`, is: `come` },
		},
		{
			key: `fade`, type: `select`, label: { ja: `濃さの変化`, en: `Gradient` }, default: `none`,
			options: [
				{ value: `none`, label: { ja: `なし`, en: `None` } },
				{ value: `far`, label: { ja: `遠いほど薄く`, en: `Fade with distance` } },
			],
		},
		{ key: `gap`, type: `number`, label: { ja: `レーンのすき間`, en: `Gap between lanes` }, min: 0, max: 10, step: 1, default: 0, unit: `px` },
	);

	// ---- ランチャーの規格: 宣言と登録 ----
	const def = {
		id: `lane-color`,
		name: { ja: `レーンの背景色`, en: `Lane background color` },
		version: `1.0.1`,
		description: {
			ja: `プレイ画面のレーンの背景に、矢印の色の番号ごとに色を付けます。`,
			en: `Colors each lane's background on the play screen by arrow color number.`,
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
	/** レーンの位置と向きを本体から読めるか（ステップゾーンの縦位置・矢印の幅・リバースの位置） */
	const isSupported = () => {
		try {
			return hasHooks && typeof C_STEP_Y === `number` && typeof C_ARW_WIDTH === `number`
				&& typeof g_posObj === `object` && typeof g_posObj.reverseStepY === `number`;
		} catch {
			return false;
		}
	};
	Object.defineProperty(def, `unsupported`, {
		enumerable: true,
		get: () => (isSupported() ? undefined
			: { ja: `レーンの位置と向きを読める本体が要ります`, en: `Needs an engine version that has lane positions and directions` }),
	});
	list.push(def);
	if (!hasHooks) {
		return;
	}

	const C_ID = `laneColorSprite`;

	/* ---------------- 色 ---------------- */

	/** 文字の中の最初の色（#rgb〜#rrggbbaa・rgb()・rgba()）を [r, g, b]（0〜255）にする。無ければ null */
	const firstRgb = _str => {
		if (typeof _str !== `string`) {
			return null;
		}
		const hex = _str.match(/#([0-9a-f]{3,8})\b/i);
		if (hex !== null && [3, 4, 6, 8].includes(hex[1].length)) {
			const s = hex[1].length <= 4 ? [...hex[1]].map(c => c + c).join(``) : hex[1];
			return [0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16));
		}
		const fn = _str.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
		return fn !== null ? [fn[1], fn[2], fn[3]].map(v => Math.min(Math.max(Number(v), 0), 255)) : null;
	};

	const rgbToHsl = ([_r, _g, _b]) => {
		const [r, g, b] = [_r / 255, _g / 255, _b / 255];
		const max = Math.max(r, g, b);
		const min = Math.min(r, g, b);
		const l = (max + min) / 2;
		if (max === min) {
			return [0, 0, l];
		}
		const d = max - min;
		const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
		const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
		return [h * 60, s, l];
	};

	const clampPct = (_v, _def) => (Number.isFinite(Number(_v)) ? Math.min(Math.max(Number(_v), 0), 100) : _def) / 100;

	/** 矢印の色から、背景の色を作る（彩度と明るさを何 % かに落とし、不透明度を付ける） */
	const fromArrow = _arrowColor => {
		const rgb = firstRgb(_arrowColor) ?? [136, 136, 136];
		const [h, s, l] = rgbToHsl(rgb);
		const v = def.values;
		const sat = s * clampPct(v.sat, 40) * 100;
		const light = l * clampPct(v.light, 35) * 100;
		const alpha = clampPct(v.opacity, 60);
		return `hsla(${h.toFixed(1)}, ${sat.toFixed(1)}%, ${light.toFixed(1)}%, ${alpha.toFixed(3)})`;
	};

	/** 色を指定したときの値（#rrggbbaa の形だけを通す。形が違えば塗らない） */
	const customColor = _v => (typeof _v === `string` && /^#[0-9a-f]{8}$/i.test(_v) ? _v : null);

	/** 色の番号（0 から）に対する設定の番号（1〜6） */
	const slotOf = _colorIdx => Math.min(Math.max(Math.trunc(_colorIdx), 0), 5) + 1;

	/* ---------------- レーン ---------------- */

	/** フリーズの色の並び（本体の frzColor の中の順） */
	const FRZ_COLORS = [`Normal`, `NormalBar`, `Hit`, `HitBar`];

	const keyCtrlPtn = () => `${g_keyObj.currentKey}_${g_keyObj.currentPtn}`;

	/**
	 * レーン j の色の番号（0 から）
	 * Camoufrage の Color で矢印の色が入れ替わっているときは、見えている矢印の色の番号に合わせる。
	 * 本体は、どう入れ替えたかを外に出さないが、矢印・影・フリーズの色を同じ並びで入れ替えるので、その組で見分ける
	 * （矢印の色だけだと、同じ矢印色の番号が 2 つあるときに取り違える）。組まで同じ番号が残ったら、自分の番号を使う
	 */
	const colorIdxOf = (_j, _colors) => {
		const base = Number(_colors?.[_j] ?? 0) || 0;
		try {
			if (String(g_stateObj.camoufrage ?? ``).includes(`Color`)) {
				const w = g_workObj;
				const h = g_headerObj;
				let list = [...new Set((_colors ?? []).map(c => Number(c) || 0))].sort((a, b) => a - b)
					.filter(k => h.setColor?.[k] === w.arrowColors?.[_j]);
				[
					k => (h.setShadowColor?.[k] || ``) === (w.arrowShadowColors?.[_j] || ``),
					...FRZ_COLORS.map((name, i) => k => (h.frzColor?.[k]?.[i] || ``) === (w[`frz${name}Colors`]?.[_j] || ``)),
					...[`Normal`, `Hit`].map((name, i) => k => (h.frzShadowColor?.[k]?.[i] || ``) === (w[`frz${name}ShadowColors`]?.[_j] || ``)),
				].forEach(match => {
					const rest = list.filter(match);
					// 1 つも合わないもの（その色を持たない本体など）は、見分けに使わない
					list = rest.length > 0 ? rest : list;
				});
				return list.length === 0 || list.includes(base) ? base : list[0];
			}
		} catch {
			// Camoufrage の無い本体
		}
		return base;
	};

	/** レーン j の背景の色（塗らないときは null） */
	const laneColorOf = (_j, _colors) => {
		const idx = colorIdxOf(_j, _colors);
		const n = slotOf(idx);
		const mode = def.values[`g${n}`];
		if (mode === `color`) {
			return customColor(def.values[`c${n}`]);
		}
		if (mode === `arrow`) {
			let arrow = null;
			try {
				arrow = g_workObj.arrowColors?.[_j] ?? g_headerObj.setColor?.[idx] ?? null;
			} catch {
				arrow = null;
			}
			return fromArrow(arrow);
		}
		return null;
	};

	/**
	 * レーン j の矢印が流れる向き（`down` = 上から下・`up` = 下から上）
	 * 本体は、レイヤーの番号が奇数のレーンを、ステップゾーンが下（リバースの側）になるように置く。
	 * 2Step・X-Flower などでレイヤーを移すときも、向きが変わるレーンは奇数・偶数が入れ替わる
	 * （StepArea でレイヤーを上下に裏返すものは無い。Mismatched は少し傾けるだけ）。
	 * プレイの途中で向きが変わる譜面では、プレイを始めたときの向きで決める
	 */
	const dirOf = (_j, _dividePos) => ((Number(_dividePos[_j]) || 0) % 2 === 1 ? `down` : `up`);

	/* ---------------- 描く ---------------- */

	let observers = [];
	const stopWatching = () => {
		observers.forEach(o => o.disconnect());
		observers = [];
	};

	/** 本体の部品の位置・大きさ・動き（transform）を、写しの部品にそろえ、変わったら追いかける */
	const mirror = (_src, _dst) => {
		const copy = () => {
			const s = _src.style;
			Object.assign(_dst.style, {
				left: s.left, top: s.top, width: s.width, height: s.height,
				transform: s.transform, transformOrigin: s.transformOrigin,
				// 個別の変形（なめらか描画などが使うことがある）と、レイヤーごとの見え方も合わせる
				translate: s.translate, rotate: s.rotate, scale: s.scale,
				opacity: s.opacity, display: s.display, visibility: s.visibility,
			});
		};
		copy();
		const o = new MutationObserver(copy);
		o.observe(_src, { attributes: true, attributeFilter: [`style`] });
		observers.push(o);
	};

	const box = _id => {
		const d = document.createElement(`div`);
		d.id = _id;
		d.style.position = `absolute`;
		d.style.pointerEvents = `none`;
		return d;
	};

	const draw = () => {
		stopWatching();
		document.getElementById(C_ID)?.remove();
		const v = def.values;
		if (v.enabled !== true || !isSupported()) {
			return;
		}
		const mainSprite = document.getElementById(`mainSprite`);
		const stepX = g_workObj?.stepX;
		const dividePos = g_workObj?.dividePos;
		if (mainSprite === null || !Array.isArray(stepX) || !Array.isArray(dividePos) || stepX.length === 0) {
			return;
		}
		// リングノートだけの譜面（本体 53.4.0 以降）は、本体がステップゾーンを隠し、矢印も流れないので、塗らない
		if (g_workObj.ringOnlyFlg === true) {
			return;
		}
		const colors = g_keyObj[`color${keyCtrlPtn()}`];
		const height = Number(g_posObj.arrowHeight) || Number(g_headerObj.playingHeight) || 500;
		const len = v.range === `come` ? clampPct(v.length, 100) : 1;
		const gap = Math.min(Math.max(Number(v.gap) || 0, 0), 10);

		// 向きが混ざるとき（上下 2 段のキー・Scroll で 2 つ以上の向き）は、どのレーンも塗らない
		const dirs = new Set(stepX.map((x, j) => (Number.isFinite(x) ? dirOf(j, dividePos) : null)).filter(d => d !== null));
		if (v.mixed === true && dirs.size > 1) {
			return;
		}

		// レイヤーごとに、レーンを左から並べる（レーンの幅 = キーの同じ段の、隣のレーンとの間隔）
		// 幅は、塗らないレーンも入れたその段の全部のレーンで測る（塗るレーンだけで測ると、1 つおきに塗らないとき、
		// 間隔が 2 倍になって、塗らないレーンまで 1 枚の帯で塗ってしまう）。
		// レイヤーごとに測らないのは、Scroll の Alternate・StepArea の Alt-Crossing などで、隣のレーンが別のレイヤーに
		// 分かれるため（レイヤーの中では 1 つおきになり、間隔が 2 倍に見える）。Scroll の Flat では逆に、上下の段が
		// 同じレイヤーに入る（半レーンずれた位置が混ざり、間隔が半分に見える）
		const posList = g_keyObj[`pos${keyCtrlPtn()}`];
		const divideCnt = Number(g_keyObj[`div${keyCtrlPtn()}`]) - 1;
		const rowOf = _j => (Array.isArray(posList) && Number.isFinite(divideCnt) && Number(posList[_j]) > divideCnt ? 1 : 0);
		// Swapping は位置だけを入れ替え、Flat では上下の段をまたぐことがある。間隔は入れ替える前の位置（stepX_df）で測り、
		// レーンの段は、入れ替えた先の位置の段にする
		const orgX = Array.isArray(g_workObj.stepX_df) && g_workObj.stepX_df.length === stepX.length ? g_workObj.stepX_df : stepX;
		const rowAt = (_x, _j) => {
			const own = rowOf(_j);
			const rows = orgX.flatMap((v, k) => (Math.abs(v - _x) < 0.01 ? [rowOf(k)] : []));
			return rows.length === 0 || rows.includes(own) ? own : rows[0];
		};
		const byLayer = new Map();
		const xsByRow = new Map();
		orgX.forEach((x, j) => {
			if (Number.isFinite(x)) {
				const row = rowOf(j);
				(xsByRow.get(row) ?? xsByRow.set(row, []).get(row)).push(x);
			}
		});
		stepX.forEach((x, j) => {
			const layer = Number(dividePos[j]) || 0;
			const row = rowAt(x, j);
			if (v.dir !== `all` && dirOf(j, dividePos) !== v.dir) {
				return;
			}
			const color = laneColorOf(j, colors);
			if (color === null || !Number.isFinite(x)) {
				return;
			}
			(byLayer.get(layer) ?? byLayer.set(layer, []).get(layer)).push({ x, color, row });
		});
		if (byLayer.size === 0) {
			return;
		}
		const pitchOf = _xs => {
			const diffs = _xs.slice(1).map((x, i) => x - _xs[i]).filter(d => d > 1);
			return diffs.length > 0 ? Math.min(...diffs) : null;
		};
		// 1 レーンだけの段は、本体のレーンの間隔（キーの設定 × LaneSpread）を使う。
		// 上下の段を合わせて測ると、半レーンのずれを間隔と取り違えて、幅が半分になる
		let spread = 1;
		try {
			spread = typeof getLaneSpreadRate === `function` ? Number(getLaneSpreadRate(keyCtrlPtn(), g_headerObj.playingWidth)) || 1 : 1;
		} catch {
			spread = 1;
		}
		const fallbackPitch = (Number(g_keyObj.blank) || C_ARW_WIDTH + 5) * spread;
		const pitchByRow = new Map([...xsByRow].map(([row, xs]) =>
			[row, pitchOf([...new Set(xs)].sort((a, b) => a - b)) ?? fallbackPitch]));

		const root = box(C_ID);
		Object.assign(root.style, { left: `0px`, top: `0px` });

		byLayer.forEach((lanes, layer) => {
			lanes.sort((a, b) => a.row - b.row || a.x - b.x);
			const reverse = layer % 2 === 1;
			const stepTop = C_STEP_Y + g_posObj.reverseStepY * (reverse ? 1 : 0);

			// 縦の範囲（そのレイヤーの座標）と、ステップゾーンの所の位置（濃さの変化の起点）
			let y0;
			let y1;
			if (v.range === `all`) {
				[y0, y1] = [0, height];
			} else if (!reverse) {
				[y0, y1] = [stepTop, stepTop + (height - stepTop) * len];
			} else {
				y1 = stepTop + C_ARW_WIDTH;
				y0 = y1 - y1 * len;
			}
			if (!(y1 - y0 > 0)) {
				return;
			}
			let background = null;
			if (v.fade === `far`) {
				// ステップゾーンの所まではそのまま、そこから遠い端へ向かって薄くする
				const edge = reverse ? (stepTop + C_ARW_WIDTH - y0) / (y1 - y0) : (stepTop - y0) / (y1 - y0);
				const at = Math.min(Math.max(edge, 0), 1) * 100;
				background = reverse
					? c => `linear-gradient(to top, ${c} 0%, ${c} ${(100 - at).toFixed(2)}%, transparent 100%)`
					: c => `linear-gradient(to bottom, ${c} 0%, ${c} ${at.toFixed(2)}%, transparent 100%)`;
			}

			// 同じ色が隙間なく続くレーンは、1 枚の帯にまとめる（継ぎ目の細い筋が出ないように）
			const bands = [];
			lanes.forEach(l => {
				const pitch = pitchByRow.get(l.row) ?? fallbackPitch;
				const last = bands[bands.length - 1];
				if (gap === 0 && last !== undefined && last.color === l.color && last.row === l.row
					&& Math.abs(l.x - last.right - pitch) < 0.5) {
					last.right = l.x;
				} else {
					bands.push({ color: l.color, left: l.x, right: l.x, row: l.row, pitch });
				}
			});

			// 写しの部品: レイヤー（mainSprite○）→ ステップゾーンの層（stepSprite○）
			const layerSrc = document.getElementById(`mainSprite${layer}`);
			const stepSrc = document.getElementById(`stepSprite${layer}`);
			let target = root;
			if (layerSrc !== null && stepSrc !== null) {
				const lay = box(`${C_ID}L${layer}`);
				const stp = box(`${C_ID}S${layer}`);
				mirror(layerSrc, lay);
				mirror(stepSrc, stp);
				lay.appendChild(stp);
				root.appendChild(lay);
				target = stp;
			}
			bands.forEach((b, k) => {
				const d = box(`${C_ID}${layer}_${k}`);
				// stepX はレーンの左端なので、矢印の幅の半分だけ右がレーンの中心
				const left = b.left + C_ARW_WIDTH / 2 - b.pitch / 2 + gap / 2;
				Object.assign(d.style, {
					left: `${left}px`, top: `${y0}px`,
					width: `${Math.max(b.right - b.left + b.pitch - gap, 0)}px`, height: `${y1 - y0}px`,
					background: background !== null ? background(b.color) : b.color,
				});
				target.appendChild(d);
			});
		});

		// いちばん奥（どのレイヤーの矢印・ステップゾーンよりも後ろ）に置く
		mainSprite.insertBefore(root, mainSprite.firstChild);
	};

	g_customJsObj.main.push(() => {
		try {
			draw();
		} catch (e) {
			console.error(`[lane-color] 描けませんでした`, e);
		}
	});
	// プレイ画面を出たら、追いかけるのをやめる（部品は本体が画面ごと消す）
	// 途中でタイトルへ戻るときは、リザルトを通らない
	[`result`, `title`].forEach(name => {
		if (Array.isArray(g_customJsObj[name])) {
			g_customJsObj[name].push(stopWatching);
		}
	});
})();
